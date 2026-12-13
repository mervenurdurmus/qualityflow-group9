// Entry point: reads settings from the environment, connects to PostgreSQL,
// starts the HTTP server and shuts down cleanly on SIGTERM.
//
// Settings (all from environment variables, nothing is hardcoded):
//   PORT          default 8080
//   DATABASE_URL  PostgreSQL connection string (injected by VibeHub / compose)
//   APP_VERSION   shown on the home page, default: version in package.json (read in app.js)
const createApp = require('./app');
const { createPool, createDb } = require('./src/db');

const PORT = Number(process.env.PORT ?? 8080);
const SHUTDOWN_TIMEOUT_MS = 20_000;
const MIGRATION_RETRY_MS = 3_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set: /readyz will answer 503 until a database is linked');
  }

  const db = createDb(createPool(process.env.DATABASE_URL));
  let shuttingDown = false;

  const server = createApp(db).listen(PORT, '0.0.0.0', (err) => {
    if (err) {
      console.error('could not start the server:', err.message);
      process.exit(1);
    }
    console.log(`listening on 0.0.0.0:${PORT}`);
  });

  // PostgreSQL may come up after the app (compose, Kubernetes). Instead of
  // crashing, keep trying; /healthz is 200 meanwhile and /readyz is 503.
  async function migrateUntilReady() {
    while (!shuttingDown) {
      try {
        await db.migrate();
        console.log('database schema is ready');
        return;
      } catch (err) {
        console.error(`database not ready, retrying in ${MIGRATION_RETRY_MS} ms: ${err.message}`);
        await sleep(MIGRATION_RETRY_MS);
      }
    }
  }
  migrateUntilReady();

  // Kubernetes (and `docker stop`) send SIGTERM first and kill the process
  // later. Stop accepting new requests, let running ones finish, close the
  // database pool, then exit. If that takes longer than 20 seconds, give up.
  function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down`);

    const forceExit = setTimeout(() => {
      console.error('graceful shutdown timed out, exiting');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    server.close(async () => {
      await db.close();
      process.exit(0);
    });
    // Keep-alive connections with no request in flight would hold close() open.
    server.closeIdleConnections();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main();
