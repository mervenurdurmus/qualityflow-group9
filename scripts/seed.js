// Fills the database with the demo project:  npm run seed
//
// What is created is described in src/demo-data.js; this file only connects
// to the database, runs it and reports the result. It is safe to run twice:
// the second time it finds the demo project and changes nothing.
const { createPool, createDb } = require('../src/db');
const createStore = require('../src/store');
const { DEMO_PROJECT_NAME, createDemoProject } = require('../src/demo-data');

// Which database?
//   1. DATABASE_URL, when it is set.
//   2. Otherwise the local database of compose.yaml, with the password from
//      .env (`npm run seed` loads .env, see package.json).
// The connection string is never printed: it contains the password.
function databaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  if (process.env.POSTGRES_PASSWORD) {
    const password = encodeURIComponent(process.env.POSTGRES_PASSWORD);
    return `postgres://qualityflow:${password}@localhost:5432/qualityflow`;
  }
  return null;
}

async function main() {
  const url = databaseUrl();
  if (!url) {
    console.error('No database: set DATABASE_URL, or POSTGRES_PASSWORD in .env for the compose database.');
    process.exitCode = 1;
    return;
  }

  const db = createDb(createPool(url));
  try {
    await db.migrate(); // creates the tables if this is a fresh database
    const { projectId, created } = await createDemoProject(createStore(db));
    console.log(
      created
        ? `Created the demo project "${DEMO_PROJECT_NAME}": open /projects/${projectId}`
        : `The demo project "${DEMO_PROJECT_NAME}" is already there (/projects/${projectId}); nothing was changed.`,
    );
  } catch (err) {
    console.error(`Seeding failed: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}

main();
