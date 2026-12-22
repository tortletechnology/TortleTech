'use strict';

const { extractUrls, normalizeCandidate } = require('./urls');
const { USER_AGENT } = require('./verify');

const WIBY_QUERIES = [
  'homepage', 'garden', 'radio', 'poem', 'linux', 'museum', 'cat', 'train',
  'weather', 'recipe', 'castle', 'ocean', 'pixel', 'diary', 'star', 'forest',
];

const MARGINALIA_QUERIES = [
  'personal homepage', 'handmade website', 'my garden notes', 'small web diary',
  'tilde user page', 'fan page shrine', 'hobby electronics', 'text only blog',
];

const MWMBL_QUERIES = [
  'homepage', 'personal site', 'notes', 'links', 'about me', 'weblog',
];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function fetchText(url, timeoutMs = 12000) {
  const response = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`source-http-${response.status}`);
  }
  return response.text();
}

function cap(urls, limit) {
  return shuffle(urls).slice(0, limit);
}

async function harvestMarginaliaExplore() {
  const html = await fetchText('https://marginalia-search.com/explore');
  return cap(extractUrls(html), 40);
}

async function harvestMarginaliaSearch() {
  const query = encodeURIComponent(pick(MARGINALIA_QUERIES));
  const html = await fetchText(`https://marginalia-search.com/search?query=${query}`);
  return cap(extractUrls(html).filter((url) => !url.includes('marginalia')), 40);
}

async function harvestNeocities(sortBy) {
  const html = await fetchText(`https://neocities.org/browse?sort_by=${sortBy}`);
  const urls = [];
  const matches = html.matchAll(/https:\/\/[a-z0-9-]+\.neocities\.org\/?/gi);
  for (const match of matches) {
    const normalized = normalizeCandidate(match[0]);
    if (normalized) urls.push(normalized);
  }
  return cap([...new Set(urls)], 50);
}

async function harvestWibySurprise() {
  const html = await fetchText('https://wiby.me/surprise/');
  const match = html.match(/URL\s*=\s*([^"'>\s]+)/i);
  if (!match) return extractUrls(html);
  const normalized = normalizeCandidate(match[1]);
  return normalized ? [normalized] : [];
}

async function harvestWibySearch() {
  const query = encodeURIComponent(pick(WIBY_QUERIES));
  const page = 1 + Math.floor(Math.random() * 4);
  const text = await fetchText(`https://wiby.me/json/?q=${query}&p=${page}`);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return cap(
    data.map((item) => normalizeCandidate(item.URL || item.url)).filter(Boolean),
    20,
  );
}

async function harvestMwmbl() {
  const query = encodeURIComponent(pick(MWMBL_QUERIES));
  const text = await fetchText(`https://api.mwmbl.org/api/v1/search/?s=${query}`);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return cap(
    data.map((item) => normalizeCandidate(item.url)).filter(Boolean),
    20,
  );
}

async function harvestDirectory(url, limit) {
  const html = await fetchText(url);
  return cap(extractUrls(html), limit);
}

async function harvestKagiSmallweb() {
  const urls = [];
  for (let i = 0; i < 3; i += 1) {
    try {
      const html = await fetchText('https://kagi.com/smallweb');
      urls.push(...extractUrls(html).filter((item) => !item.includes('kagi.com')));
    } catch {
      break;
    }
  }
  return cap([...new Set(urls)], 12);
}

const SOURCES = [
  { name: 'marginalia-explore', harvest: harvestMarginaliaExplore },
  { name: 'marginalia-search', harvest: harvestMarginaliaSearch },
  { name: 'neocities-random', harvest: () => harvestNeocities('random') },
  { name: 'neocities-oldest', harvest: () => harvestNeocities('oldest') },
  { name: 'wiby-surprise', harvest: harvestWibySurprise },
  { name: 'wiby-search', harvest: harvestWibySearch },
  { name: 'mwmbl', harvest: harvestMwmbl },
  { name: 'hotline-webring', harvest: () => harvestDirectory('https://hotlinewebring.club/', 40) },
  { name: 'personal-sites', harvest: () => harvestDirectory('https://personalsit.es/', 50) },
  { name: 'blogroll', harvest: () => harvestDirectory('https://blogroll.org/', 40) },
  { name: 'xxiivv-webring', harvest: () => harvestDirectory('https://webring.xxiivv.com/', 40) },
  { name: 'tildeverse', harvest: () => harvestDirectory('https://tildeverse.org/', 30) },
  { name: 'ooh-directory', harvest: () => harvestDirectory('https://ooh.directory/', 25) },
  { name: 'kagi-smallweb', harvest: harvestKagiSmallweb },
];

function nextSource(index) {
  return SOURCES[index % SOURCES.length];
}

module.exports = {
  SOURCES,
  nextSource,
  harvestWibySurprise,
  harvestNeocities,
  extractUrls,
};
