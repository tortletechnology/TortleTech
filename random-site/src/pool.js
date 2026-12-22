'use strict';

const {
  insertCandidate,
  takeCandidates,
  upsertSite,
  rejectSite,
  siteCount,
  hasCandidateOrSite,
} = require('./db');
const { nextSource } = require('./discover');
const { verifySite } = require('./verify');

const TARGET_SITES = 48;
const VERIFY_CONCURRENCY = 5;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function mapPool(items, concurrency, worker) {
  const results = [];
  let index = 0;
  async function run() {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await worker(items[current], current);
    }
  }
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => run());
  await Promise.all(runners);
  return results;
}

function createPool(db, options = {}) {
  const enabled = options.discoveryEnabled !== false;
  let sourceIndex = Math.floor(Math.random() * 20);
  let running = false;
  let stopped = false;
  let lastError = null;
  let harvests = 0;
  let verified = 0;
  let cachedSiteCount = 0;

  async function refreshSiteCount() {
    cachedSiteCount = await siteCount(db);
    return cachedSiteCount;
  }

  async function harvestOnce() {
    const source = nextSource(sourceIndex);
    sourceIndex += 1;
    const urls = await source.harvest();
    let added = 0;
    for (const url of urls) {
      if (!url || await hasCandidateOrSite(db, url)) continue;
      await insertCandidate(db, url, source.name);
      added += 1;
    }
    harvests += 1;
    return { source: source.name, found: urls.length, added };
  }

  async function verifyBatch(limit = 10) {
    const batch = await takeCandidates(db, limit);
    if (!batch.length) return { checked: 0, accepted: 0 };
    let accepted = 0;
    await mapPool(batch, VERIFY_CONCURRENCY, async (candidate) => {
      const result = await verifySite(candidate.url);
      if (result.ok) {
        await upsertSite(db, {
          url: result.url,
          title: result.title,
          source: candidate.source,
        });
        accepted += 1;
        verified += 1;
      } else {
        await rejectSite(db, candidate.url, result.reason);
      }
    });
    await refreshSiteCount();
    return { checked: batch.length, accepted };
  }

  async function fill({ minSites = TARGET_SITES, maxHarvests = 8 } = {}) {
    if (!enabled) return status();
    let harvestCount = 0;
    while (!stopped && (await refreshSiteCount()) < minSites && harvestCount < maxHarvests) {
      try {
        await harvestOnce();
        await verifyBatch(12);
        lastError = null;
      } catch (error) {
        lastError = error.message || String(error);
      }
      harvestCount += 1;
      await sleep(250);
    }
    while (!stopped && (await takeCandidates(db, 1)).length && (await refreshSiteCount()) < minSites + 16) {
      await verifyBatch(12);
    }
    return status();
  }

  async function loop() {
    if (!enabled || running) return;
    running = true;
    try {
      await fill({ minSites: 12, maxHarvests: 10 });
      while (!stopped) {
        try {
          if ((await refreshSiteCount()) < TARGET_SITES) {
            await harvestOnce();
            await verifyBatch(12);
          } else {
            await harvestOnce();
            await verifyBatch(6);
          }
          lastError = null;
        } catch (error) {
          lastError = error.message || String(error);
        }
        await sleep((await refreshSiteCount()) < TARGET_SITES ? 800 : 8000);
      }
    } finally {
      running = false;
    }
  }

  function start() {
    if (!enabled) return;
    loop().catch((error) => {
      lastError = error.message || String(error);
    });
  }

  function stop() {
    stopped = true;
  }

  function status() {
    return {
      discoveryEnabled: enabled,
      siteCount: cachedSiteCount,
      harvests,
      verified,
      lastError,
    };
  }

  return {
    start,
    stop,
    fill,
    harvestOnce,
    verifyBatch,
    status,
    refreshSiteCount,
  };
}

module.exports = { createPool, TARGET_SITES };
