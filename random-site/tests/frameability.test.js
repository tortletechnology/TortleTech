'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { checkFrameHeaders, parseFrameAncestors, looksLikeHtml } = require('../src/frameability');

describe('frameability header checking', () => {
  it('allows pages with no framing restrictions', () => {
    const result = checkFrameHeaders({
      'content-type': 'text/html',
    });
    assert.equal(result.ok, true);
  });

  it('rejects X-Frame-Options DENY', () => {
    const result = checkFrameHeaders({
      'X-Frame-Options': 'DENY',
    });
    assert.equal(result.ok, false);
    assert.match(result.reason, /x-frame-options/);
  });

  it('rejects X-Frame-Options SAMEORIGIN regardless of case', () => {
    const result = checkFrameHeaders({
      'x-frame-options': 'sameorigin',
    });
    assert.equal(result.ok, false);
  });

  it('rejects CSP frame-ancestors none', () => {
    const result = checkFrameHeaders({
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
    });
    assert.equal(result.ok, false);
    assert.match(result.reason, /csp-frame-ancestors/);
  });

  it('rejects CSP frame-ancestors self', () => {
    const result = checkFrameHeaders({
      'content-security-policy': "frame-ancestors 'self'",
    });
    assert.equal(result.ok, false);
  });

  it('rejects CSP frame-ancestors that lists only specific hosts', () => {
    const result = checkFrameHeaders({
      'content-security-policy': 'frame-ancestors https://trusted.example',
    });
    assert.equal(result.ok, false);
  });

  it('allows CSP frame-ancestors *', () => {
    const result = checkFrameHeaders({
      'content-security-policy': 'frame-ancestors *',
    });
    assert.equal(result.ok, true);
  });

  it('parses frame-ancestors from a combined CSP header', () => {
    assert.equal(
      parseFrameAncestors("script-src 'self'; frame-ancestors 'none'; img-src *"),
      "'none'",
    );
  });

  it('detects HTML documents from content type or markup', () => {
    assert.equal(looksLikeHtml('text/html; charset=utf-8', ''), true);
    assert.equal(looksLikeHtml('application/json', '{"ok":true}'), false);
    assert.equal(looksLikeHtml('text/plain', '<!doctype html><html></html>'), true);
  });
});
