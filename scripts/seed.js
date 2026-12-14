const { createPool, createDb } = require('../src/db');
const createStore = require('../src/store');
const { DEMO_PROJECT_NAME, createDemoProject } = require('../src/demo-data');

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
    await db.migrate();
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
