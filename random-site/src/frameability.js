'use strict';

function headerValue(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return headers.get(name) || headers.get(name.toLowerCase()) || '';
  }
  const key = Object.keys(headers).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? String(headers[key] || '') : '';
}

function parseFrameAncestors(csp) {
  if (!csp) return null;
  const parts = String(csp).split(',');
  for (const part of parts) {
    const match = part.match(/frame-ancestors\s+([^;]+)/i);
    if (match) return match[1].trim();
  }
  const match = String(csp).match(/frame-ancestors\s+([^;]+)/i);
  return match ? match[1].trim() : null;
}

function frameAncestorsAllowEmbedding(directive) {
  if (directive == null) return true;
  const tokens = directive
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
  if (tokens.length === 0) return false;
  if (tokens.includes("'none'") || tokens.includes('none')) return false;
  if (tokens.includes('*')) return true;
  if (tokens.includes('https:') || tokens.includes('http:')) return true;
  return false;
}

function checkFrameHeaders(headers) {
  const xfo = headerValue(headers, 'x-frame-options').trim().toLowerCase();
  if (xfo) {
    if (xfo.includes('deny') || xfo.includes('sameorigin') || xfo.includes('allow-from')) {
      return { ok: false, reason: `x-frame-options:${xfo}` };
    }
  }

  const csp = headerValue(headers, 'content-security-policy');
  const ancestors = parseFrameAncestors(csp);
  if (!frameAncestorsAllowEmbedding(ancestors)) {
    return { ok: false, reason: `csp-frame-ancestors:${ancestors}` };
  }

  return { ok: true, reason: 'ok' };
}

function looksLikeHtml(contentType, bodySample) {
  const type = String(contentType || '').toLowerCase();
  if (type.includes('text/html') || type.includes('application/xhtml+xml')) return true;
  const sample = String(bodySample || '').slice(0, 512).toLowerCase();
  return sample.includes('<html') || sample.includes('<!doctype html') || sample.includes('<head') || sample.includes('<body');
}

module.exports = {
  checkFrameHeaders,
  parseFrameAncestors,
  frameAncestorsAllowEmbedding,
  looksLikeHtml,
  headerValue,
};
