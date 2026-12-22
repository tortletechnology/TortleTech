'use strict';

const { openDatabase } = require('./src/db');
const { createPool } = require('./src/pool');
const { createApp } = require('./src/app');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const discoveryEnabled = process.env.DISCOVERY !== '0';

async function main() {
  const db = await openDatabase(process.env.NODE_ENV === 'production' ? ':memory:' : 'local');
  const pool = createPool(db, { discoveryEnabled });
  const app = createApp({ db, pool, discoveryEnabled });

  const server = app.listen(PORT, HOST, () => {
    process.stdout.write(`Random Site listening on http://${HOST}:${PORT}\n`);
    pool.start();
  });

  function shutdown() {
    pool.stop();
    server.close(() => {
      db.close().finally(() => process.exit(0));
    });
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error}\n`);
  process.exit(1);
});
