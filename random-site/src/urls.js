'use strict';

const BLOCKED_HOST_SUFFIXES = [
  '.onion',
  '.i2p',
  '.loki',
  '.localhost',
  '.local',
  '.internal',
  '.lan',
  '.home',
  '.corp',
];

const BLOCKED_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

const DIRECTORY_HOSTS = new Set([
  'wiby.me',
  'www.wiby.me',
  'neocities.org',
  'www.neocities.org',
  'marginalia-search.com',
  'www.marginalia-search.com',
  'marginalia.nu',
  'old-search.marginalia.nu',
  'about.marginalia-search.com',
  'git.marginalia.nu',
  'kagi.com',
  'www.kagi.com',
  'blogroll.org',
  'www.blogroll.org',
  'personalsit.es',
  'www.personalsit.es',
  'hotlinewebring.club',
  'www.hotlinewebring.club',
  'tildeverse.org',
  'www.tildeverse.org',
  'ooh.directory',
  'www.ooh.directory',
  'mwmbl.org',
  'www.mwmbl.org',
  'api.mwmbl.org',
  'webring.xxiivv.com',
  'web.archive.org',
  'archive.org',
  'creativecommons.org',
  'lite.ip2location.com',
]);

const MAINSTREAM_HOSTS = new Set([
  'google.com',
  'www.google.com',
  'youtube.com',
  'www.youtube.com',
  'facebook.com',
  'www.facebook.com',
  'twitter.com',
  'www.twitter.com',
  'x.com',
  'www.x.com',
  'instagram.com',
  'www.instagram.com',
  'reddit.com',
  'www.reddit.com',
  'wikipedia.org',
  'en.wikipedia.org',
  'amazon.com',
  'www.amazon.com',
  'apple.com',
  'www.apple.com',
  'microsoft.com',
  'www.microsoft.com',
  'github.com',
  'www.github.com',
  'linkedin.com',
  'www.linkedin.com',
]);

function hostnameOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function websiteKey(url) {
  const host = hostnameOf(url).replace(/\.$/, '');
  return host.replace(/^www\./, '');
}

function isBlockedHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (BLOCKED_HOSTS.has(host) || DIRECTORY_HOSTS.has(host) || MAINSTREAM_HOSTS.has(host)) {
    return true;
  }
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (host === 'wikipedia.org' || host.endsWith('.wikipedia.org')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  if (host.includes(':')) return true;
  return false;
}

function upgradeToHttps(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value) return null;
  if (value.startsWith('//')) value = `https:${value}`;
  if (value.startsWith('http://')) value = `https://${value.slice(7)}`;
  if (!/^https:\/\//i.test(value)) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    parsed.hash = '';
    parsed.hostname = parsed.hostname.toLowerCase();
    if (parsed.port === '443') parsed.port = '';
    let href = parsed.toString();
    if (href.endsWith('/') && parsed.pathname === '/' && !parsed.search) {
      href = href.slice(0, -1) + '/';
    }
    return href;
  } catch {
    return null;
  }
}

function normalizeCandidate(raw) {
  const httpsUrl = upgradeToHttps(raw);
  if (!httpsUrl) return null;
  const host = hostnameOf(httpsUrl);
  if (isBlockedHostname(host)) return null;
  return httpsUrl;
}

function extractUrls(text) {
  if (!text) return [];
  const found = new Set();
  const patterns = [
    /https?:\/\/[^\s"'<>\\)]+/gi,
    /(?:href|src|content|url)\s*=\s*["']([^"']+)["']/gi,
    /URL\s*=\s*([^\s"'<>]+)/gi,
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(text))) {
      const raw = match[1] || match[0];
      const cleaned = raw.replace(/[.,;]+$/, '');
      const normalized = normalizeCandidate(cleaned);
      if (normalized) found.add(normalized);
    }
  }
  return [...found];
}

module.exports = {
  normalizeCandidate,
  upgradeToHttps,
  extractUrls,
  isBlockedHostname,
  hostnameOf,
  websiteKey,
  DIRECTORY_HOSTS,
};
