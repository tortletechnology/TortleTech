'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase, upsertSite } = require('../src/db');
const { createApp } = require('../src/app');
const { websiteKey } = require('../src/urls');

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

describe('random site endpoint', () => {
  let db;
  let server;
  let port;

  before(async () => {
    db = await openDatabase(':memory:');
    await upsertSite(db, { url: 'https://one.example/', title: 'One', source: 'test' });
    await upsertSite(db, { url: 'https://two.example/', title: 'Two', source: 'test' });
    await upsertSite(db, { url: 'https://three.example/', title: 'Three', source: 'test' });
    const app = createApp({ db, pool: null, discoveryEnabled: false });
    ({ server, port } = await listen(app));
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  });

  async function random(ip) {
    const response = await fetch(`http://127.0.0.1:${port}/api/random`, {
      headers: {
        Accept: 'application/json',
        'X-Forwarded-For': ip,
      },
    });
    const body = await response.json();
    return { status: response.status, body };
  }

  it('returns distinct HTTPS sites for consecutive requests from the same IP', async () => {
    const ip = '203.0.113.77';
    const urls = [];
    for (let i = 0; i < 3; i += 1) {
      const { status, body } = await random(ip);
      assert.equal(status, 200);
      assert.equal(body.ok, true);
      assert.match(body.url, /^https:\/\//);
      urls.push(body.url);
    }
    assert.equal(new Set(urls).size, 3);
  });

  it('does not repeat a site for the same IP after the pool is exhausted', async () => {
    const { status, body } = await random('203.0.113.77');
    assert.equal(status, 503);
    assert.equal(body.ok, false);
    assert.equal(body.retry, true);
  });

  it('serves the health endpoint', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.sites, 3);
  });

  it('serves the iOS app shell', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/`);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /viewport-fit=cover/);
    assert.match(html, /Find a new site/);
    assert.match(html, /Minimize/);
    assert.match(html, /id="tapCatcher"/);
  });
});

describe('website-level repeats', () => {
  let db;
  let server;
  let port;

  before(async () => {
    db = await openDatabase(':memory:');
    await upsertSite(db, { url: 'https://same.example/', title: 'Home', source: 'test' });
    await upsertSite(db, { url: 'https://same.example/about', title: 'About', source: 'test' });
    await upsertSite(db, { url: 'https://www.same.example/notes', title: 'Notes', source: 'test' });
    await upsertSite(db, { url: 'https://other.example/', title: 'Other', source: 'test' });
    const app = createApp({ db, pool: null, discoveryEnabled: false });
    ({ server, port } = await listen(app));
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  });

  it('does not show another page from a website the same IP already saw', async () => {
    const ip = '203.0.113.88';
    const first = await fetch(`http://127.0.0.1:${port}/api/random`, {
      headers: { Accept: 'application/json', 'X-Forwarded-For': ip },
    });
    const firstBody = await first.json();
    assert.equal(first.status, 200);

    const second = await fetch(`http://127.0.0.1:${port}/api/random`, {
      headers: { Accept: 'application/json', 'X-Forwarded-For': ip },
    });
    const secondBody = await second.json();
    assert.equal(second.status, 200);
    assert.notEqual(websiteKey(firstBody.url), websiteKey(secondBody.url));

    const third = await fetch(`http://127.0.0.1:${port}/api/random`, {
      headers: { Accept: 'application/json', 'X-Forwarded-For': ip },
    });
    assert.equal(third.status, 503);
  });
});
