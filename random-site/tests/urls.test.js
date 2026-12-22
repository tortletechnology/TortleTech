'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeCandidate, extractUrls, websiteKey } = require('../src/urls');
const { isPrivateIp } = require('../src/ssrf');

describe('URL normalization and safety', () => {
  it('upgrades HTTP candidates to HTTPS', () => {
    assert.equal(normalizeCandidate('http://mikestone.me/'), 'https://mikestone.me/');
  });

  it('rejects onion and directory hosts', () => {
    assert.equal(normalizeCandidate('https://example.onion/'), null);
    assert.equal(normalizeCandidate('https://wiby.me/surprise/'), null);
    assert.equal(normalizeCandidate('https://neocities.org/browse'), null);
  });

  it('extracts neocities URLs from markup', () => {
    const urls = extractUrls('<a href="https://cloudydusk.neocities.org">site</a>');
    assert.deepEqual(urls, ['https://cloudydusk.neocities.org/']);
  });

  it('treats www and bare hosts as the same website', () => {
    assert.equal(websiteKey('https://www.alpha.example/about'), 'alpha.example');
    assert.equal(websiteKey('https://alpha.example/'), 'alpha.example');
  });

  it('treats loopback and RFC1918 addresses as private', () => {
    assert.equal(isPrivateIp('127.0.0.1'), true);
    assert.equal(isPrivateIp('10.1.2.3'), true);
    assert.equal(isPrivateIp('192.168.0.5'), true);
    assert.equal(isPrivateIp('8.8.8.8'), false);
  });

  it('blocks 198.18.0.0/15 intercept addresses in production', () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      assert.equal(isPrivateIp('198.18.0.1'), true);
      assert.equal(isPrivateIp('198.18.128.17'), true);
      assert.equal(isPrivateIp('198.19.255.255'), true);
      assert.equal(isPrivateIp('198.17.255.255'), false);
      assert.equal(isPrivateIp('198.20.0.1'), false);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});
