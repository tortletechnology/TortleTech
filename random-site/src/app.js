'use strict';

const path = require('node:path');
const express = require('express');
const { clientIp } = require('./ip');
const { pickRandomUnseen, unseenCount, siteCount } = require('./db');

function createApp({ db, pool, discoveryEnabled = true }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-src https:; connect-src 'self'; base-uri 'none'; form-action 'self'",
    );
    next();
  });

  app.use(express.static(path.join(__dirname, '..', 'public'), {
    extensions: ['html'],
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-store');
      }
    },
  }));

  app.get('/api/health', async (req, res) => {
    const ip = clientIp(req);
    try {
      if (pool && pool.refreshSiteCount) await pool.refreshSiteCount();
      res.json({
        ok: true,
        ipDetected: Boolean(ip),
        sites: await siteCount(db),
        unseenForYou: await unseenCount(db, ip),
        pool: pool ? pool.status() : { discoveryEnabled },
      });
    } catch (error) {
      res.status(500).json({ ok: false, error: 'health-failed' });
    }
  });

  app.get('/api/random', async (req, res) => {
    const ip = clientIp(req);
    try {
      let site = await pickRandomUnseen(db, ip);
      if (!site && pool && discoveryEnabled) {
        await pool.fill({ minSites: Math.max((await siteCount(db)) + 6, 8), maxHarvests: 6 });
        site = await pickRandomUnseen(db, ip);
      }
      if (!site) {
        res.status(503).json({
          ok: false,
          error: 'no-unseen-site',
          retry: true,
        });
        return;
      }
      if (!String(site.url).startsWith('https://')) {
        res.status(503).json({
          ok: false,
          error: 'invalid-site',
          retry: true,
        });
        return;
      }
      res.json({
        ok: true,
        url: site.url,
        title: site.title || '',
        source: site.source || '',
      });
    } catch (error) {
      res.status(500).json({
        ok: false,
        error: 'random-failed',
        retry: true,
      });
    }
  });

  return app;
}

module.exports = { createApp };
