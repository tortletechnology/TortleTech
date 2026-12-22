'use strict';

const { checkFrameHeaders, looksLikeHtml } = require('./frameability');
const { normalizeCandidate, hostnameOf } = require('./urls');
const { assertPublicHostname } = require('./ssrf');

const USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 8000;
const MAX_BODY_BYTES = 65536;

function extractTitle(html) {
  const match = String(html || '').match(/<title[^>]*>([^<]{1,180})<\/title>/i);
  if (!match) return '';
  return match[1].replace(/\s+/g, ' ').trim();
}

async function readSample(response) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  while (received < MAX_BODY_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
  }
  try { await reader.cancel(); } catch { /* ignore */ }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
}

async function fetchOnce(url) {
  const parsed = new URL(url);
  await assertPublicHostname(parsed.hostname);
  const response = await fetch(url, {
    method: 'GET',
    redirect: 'manual',
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return response;
}

async function verifySite(rawUrl) {
  const start = normalizeCandidate(rawUrl);
  if (!start) {
    return { ok: false, reason: 'invalid-or-blocked-url' };
  }

  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response;
    try {
      response = await fetchOnce(current);
    } catch (error) {
      return { ok: false, reason: `fetch-failed:${error.message || error}` };
    }

    const status = response.status;
    if (status >= 300 && status < 400) {
      const location = response.headers.get('location');
      try { await response.body?.cancel(); } catch { /* ignore */ }
      if (!location) return { ok: false, reason: 'redirect-missing-location' };
      let next;
      try {
        next = new URL(location, current).toString();
      } catch {
        return { ok: false, reason: 'redirect-invalid' };
      }
      const normalized = normalizeCandidate(next);
      if (!normalized) return { ok: false, reason: 'redirect-blocked' };
      if (!normalized.startsWith('https://')) return { ok: false, reason: 'redirect-not-https' };
      current = normalized;
      continue;
    }

    if (status !== 200) {
      try { await response.body?.cancel(); } catch { /* ignore */ }
      return { ok: false, reason: `http-${status}` };
    }

    const finalUrl = normalizeCandidate(current);
    if (!finalUrl || !finalUrl.startsWith('https://')) {
      try { await response.body?.cancel(); } catch { /* ignore */ }
      return { ok: false, reason: 'final-not-https' };
    }

    const frame = checkFrameHeaders(response.headers);
    if (!frame.ok) {
      try { await response.body?.cancel(); } catch { /* ignore */ }
      return { ok: false, reason: frame.reason };
    }

    let sample = '';
    try {
      sample = await readSample(response);
    } catch (error) {
      return { ok: false, reason: `body-failed:${error.message || error}` };
    }

    const contentType = response.headers.get('content-type') || '';
    if (!looksLikeHtml(contentType, sample)) {
      return { ok: false, reason: 'not-html' };
    }

    return {
      ok: true,
      url: finalUrl,
      title: extractTitle(sample) || hostnameOf(finalUrl),
      reason: 'ok',
    };
  }

  return { ok: false, reason: 'too-many-redirects' };
}

module.exports = {
  verifySite,
  extractTitle,
  USER_AGENT,
};
