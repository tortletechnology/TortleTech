'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const pg = require('pg');
const { websiteKey } = require('./urls');

const migrationsDir = path.join(__dirname, '..', 'migrations');

function databaseUrl() {
  return process.env.DATABASE_URL?.trim() ?? '';
}

function isPublished() {
  return (process.env.CURSOR_APP_ID?.trim() ?? '') !== '';
}

async function applyMigrations(db) {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)');
  const done = new Set(
    (await db.query('SELECT name FROM schema_migrations')).rows.map((row) => row.name),
  );
  const files = fs.readdirSync(migrationsDir).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await db.exec(sql);
    await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
  }
}

async function openDatabase(dbPath = ':memory:') {
  const url = databaseUrl();
  const published = isPublished();
  const building =
    process.env.npm_lifecycle_event === 'build' ||
    process.env.NEXT_PHASE === 'phase-production-build';

  if (url !== '') {
    const pool = new pg.Pool({ connectionString: url, max: 5 });
    const db = wrapPg(pool);
    await applyMigrations(db);
    return db;
  }

  if (published && !building) {
    throw new Error('DATABASE_URL is not set: declare the database in cursor-app.json and publish again');
  }

  const memory = !dbPath || dbPath === ':memory:';
  const dataDir = memory
    ? undefined
    : process.env.NODE_ENV === 'production'
      ? undefined
      : path.join(__dirname, '..', '.pglite');
  if (dataDir) fs.mkdirSync(dataDir, { recursive: true });
  const pglite = new PGlite(dataDir);
  const db = wrapPglite(pglite);
  await applyMigrations(db);
  return db;
}

function wrapPg(pool) {
  return {
    kind: 'pg',
    async query(text, params = []) {
      return pool.query(text, params);
    },
    async exec(text) {
      return pool.query(text);
    },
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({
          query: (text, params = []) => client.query(text, params),
        });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch { /* ignore */ }
        throw error;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

function wrapPglite(pglite) {
  return {
    kind: 'pglite',
    async query(text, params = []) {
      return pglite.query(text, params);
    },
    async exec(text) {
      return pglite.exec(text);
    },
    async transaction(fn) {
      return pglite.transaction(async (tx) => fn({
        query: (text, params = []) => tx.query(text, params),
      }));
    },
    async close() {
      await pglite.close();
    },
  };
}

async function insertCandidate(db, url, source) {
  await db.query(
    `INSERT INTO candidates (url, source, added_at)
     VALUES ($1, $2, $3)
     ON CONFLICT (url) DO NOTHING`,
    [url, source || 'unknown', Date.now()],
  );
}

async function takeCandidates(db, limit) {
  const result = await db.query(
    `SELECT url, source FROM candidates
     WHERE url NOT IN (SELECT url FROM sites)
       AND url NOT IN (SELECT url FROM rejected)
     ORDER BY added_at ASC
     LIMIT $1`,
    [limit],
  );
  return result.rows;
}

async function deleteCandidate(db, url) {
  await db.query('DELETE FROM candidates WHERE url = $1', [url]);
}

async function upsertSite(db, site) {
  const host = websiteKey(site.url);
  await db.query(
    `INSERT INTO sites (url, host, title, source, verified_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (url) DO UPDATE SET
       host = excluded.host,
       title = excluded.title,
       source = excluded.source,
       verified_at = excluded.verified_at`,
    [site.url, host, site.title || '', site.source || 'unknown', Date.now()],
  );
  await deleteCandidate(db, site.url);
  await db.query('DELETE FROM rejected WHERE url = $1', [site.url]);
}

async function rejectSite(db, url, reason) {
  await db.query(
    `INSERT INTO rejected (url, reason, rejected_at)
     VALUES ($1, $2, $3)
     ON CONFLICT (url) DO UPDATE SET
       reason = excluded.reason,
       rejected_at = excluded.rejected_at`,
    [url, reason || 'rejected', Date.now()],
  );
  await deleteCandidate(db, url);
}

async function siteCount(db) {
  const result = await db.query('SELECT COUNT(*)::int AS n FROM sites');
  return Number(result.rows[0].n);
}

async function unseenCount(db, ip) {
  const result = await db.query(
    `SELECT COUNT(DISTINCT host)::int AS n FROM sites
     WHERE host <> ''
       AND host NOT IN (SELECT host FROM seen WHERE ip = $1)`,
    [ip],
  );
  return Number(result.rows[0].n);
}

async function pickRandomUnseen(db, ip) {
  return db.transaction(async (tx) => {
    const picked = await tx.query(
      `SELECT url, title, source, host FROM sites
       WHERE host <> ''
         AND host NOT IN (SELECT host FROM seen WHERE ip = $1)
       ORDER BY random()
       LIMIT 1`,
      [ip],
    );
    const row = picked.rows[0];
    if (row) {
      await tx.query(
        `INSERT INTO seen (ip, host, url, seen_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (ip, host) DO NOTHING`,
        [ip, row.host, row.url, Date.now()],
      );
    }
    return row || null;
  });
}

async function markSeen(db, ip, url) {
  const host = websiteKey(url);
  if (!host) return;
  await db.query(
    `INSERT INTO seen (ip, host, url, seen_at)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (ip, host) DO NOTHING`,
    [ip, host, url, Date.now()],
  );
}

async function seenUrls(db, ip) {
  const result = await db.query(
    'SELECT url FROM seen WHERE ip = $1 ORDER BY seen_at ASC',
    [ip],
  );
  return result.rows.map((row) => row.url);
}

async function seenHosts(db, ip) {
  const result = await db.query(
    'SELECT host FROM seen WHERE ip = $1 ORDER BY seen_at ASC',
    [ip],
  );
  return result.rows.map((row) => row.host);
}

async function hasCandidateOrSite(db, url) {
  const site = await db.query('SELECT 1 AS n FROM sites WHERE url = $1', [url]);
  if (site.rows[0]) return true;
  const rejected = await db.query('SELECT 1 AS n FROM rejected WHERE url = $1', [url]);
  if (rejected.rows[0]) return true;
  const candidate = await db.query('SELECT 1 AS n FROM candidates WHERE url = $1', [url]);
  return Boolean(candidate.rows[0]);
}

module.exports = {
  openDatabase,
  insertCandidate,
  takeCandidates,
  deleteCandidate,
  upsertSite,
  rejectSite,
  siteCount,
  unseenCount,
  pickRandomUnseen,
  markSeen,
  seenUrls,
  seenHosts,
  hasCandidateOrSite,
};
