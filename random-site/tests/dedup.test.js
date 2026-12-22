'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase, upsertSite, pickRandomUnseen, seenUrls, seenHosts, unseenCount } = require('../src/db');
const { clientIp } = require('../src/ip');
const { websiteKey } = require('../src/urls');

describe('per-IP deduplication', () => {
  let db;

  beforeEach(async () => {
    db = await openDatabase(':memory:');
    await upsertSite(db, { url: 'https://alpha.example/', title: 'Alpha', source: 'test' });
    await upsertSite(db, { url: 'https://beta.example/', title: 'Beta', source: 'test' });
    await upsertSite(db, { url: 'https://gamma.example/', title: 'Gamma', source: 'test' });
  });

  afterEach(async () => {
    await db.close();
  });

  it('never returns the same URL twice for one IP', async () => {
    const first = await pickRandomUnseen(db, '203.0.113.10');
    const second = await pickRandomUnseen(db, '203.0.113.10');
    const third = await pickRandomUnseen(db, '203.0.113.10');
    const fourth = await pickRandomUnseen(db, '203.0.113.10');

    const urls = [first.url, second.url, third.url];
    assert.equal(new Set(urls).size, 3);
    assert.equal(fourth, null);
    assert.deepEqual((await seenUrls(db, '203.0.113.10')).sort(), urls.sort());
    assert.equal(await unseenCount(db, '203.0.113.10'), 0);
  });

  it('never returns another page from a website already shown to the same IP', async () => {
    await upsertSite(db, { url: 'https://alpha.example/about', title: 'Alpha About', source: 'test' });
    await upsertSite(db, { url: 'https://www.alpha.example/notes', title: 'Alpha Notes', source: 'test' });

    const first = await pickRandomUnseen(db, '203.0.113.10');
    const second = await pickRandomUnseen(db, '203.0.113.10');
    const third = await pickRandomUnseen(db, '203.0.113.10');
    const fourth = await pickRandomUnseen(db, '203.0.113.10');

    const hosts = [first, second, third].map((row) => websiteKey(row.url));
    assert.equal(new Set(hosts).size, 3);
    assert.equal(fourth, null);
    assert.deepEqual((await seenHosts(db, '203.0.113.10')).sort(), hosts.sort());
    assert.equal(await unseenCount(db, '203.0.113.10'), 0);
  });

  it('lets a different IP receive sites already seen by another IP', async () => {
    const seenByA = [
      (await pickRandomUnseen(db, '203.0.113.10')).url,
      (await pickRandomUnseen(db, '203.0.113.10')).url,
      (await pickRandomUnseen(db, '203.0.113.10')).url,
    ];
    const firstForB = await pickRandomUnseen(db, '198.51.100.20');
    assert.ok(firstForB);
    assert.ok(seenByA.includes(firstForB.url));
    assert.equal(await unseenCount(db, '198.51.100.20'), 2);
  });

  it('reads the client IP from X-Forwarded-For before the socket address', () => {
    const ip = clientIp({
      headers: { 'x-forwarded-for': '203.0.113.44, 10.0.0.2' },
      socket: { remoteAddress: '127.0.0.1' },
    });
    assert.equal(ip, '203.0.113.44');
  });

  it('falls back to the socket IP when no proxy header is present', () => {
    const ip = clientIp({
      headers: {},
      socket: { remoteAddress: '::ffff:192.0.2.9' },
    });
    assert.equal(ip, '192.0.2.9');
  });
});
