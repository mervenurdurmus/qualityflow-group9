const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDb } = require('../src/db');
const SCHEMA_SQL = require('../src/schema');

// A fake pg Pool that records every statement instead of talking to PostgreSQL.
// failOn: make the statement containing this text throw.
function fakePool({ failOn } = {}) {
  const statements = [];
  let released = 0;

  async function query(text) {
    statements.push(text);
    if (failOn && text.includes(failOn)) {
      throw new Error('statement failed');
    }
    return { rows: [] };
  }

  return {
    statements,
    releasedCount: () => released,
    query,
    connect: async () => ({ query, release: () => { released += 1; } }),
  };
}

test('migrate runs the schema inside one locked transaction', async () => {
  const pool = fakePool();
  await createDb(pool).migrate();

  assert.deepEqual(pool.statements, [
    'BEGIN',
    'SELECT pg_advisory_xact_lock($1)',
    SCHEMA_SQL,
    'COMMIT',
  ]);
  assert.equal(pool.releasedCount(), 1);
});

test('migrate rolls back, rethrows and releases the client on failure', async () => {
  const pool = fakePool({ failOn: 'CREATE TABLE' });

  await assert.rejects(createDb(pool).migrate(), /statement failed/);
  assert.equal(pool.statements.at(-1), 'ROLLBACK');
  assert.ok(!pool.statements.includes('COMMIT'));
  assert.equal(pool.releasedCount(), 1);
});

test('ping fails until the schema has been migrated', async () => {
  const db = createDb(fakePool());

  await assert.rejects(db.ping(), /schema is not ready/);
  await db.migrate();
  await db.ping(); // does not throw any more
});

test('ping fails when PostgreSQL stops answering', async () => {
  const pool = fakePool();
  const db = createDb(pool);
  await db.migrate();

  pool.query = async () => {
    throw new Error('connection terminated');
  };
  await assert.rejects(db.ping(), /connection terminated/);
});

test('schema is idempotent: every CREATE uses IF NOT EXISTS', () => {
  const creates = SCHEMA_SQL.match(/^CREATE (TABLE|INDEX)\b.*$/gm);
  assert.ok(creates.length > 0);
  for (const line of creates) {
    assert.match(line, /^CREATE (TABLE|INDEX) IF NOT EXISTS /);
  }
});

test('schema has a table for every link of the traceability chain', () => {
  const tables = [...SCHEMA_SQL.matchAll(/^CREATE TABLE IF NOT EXISTS (\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(tables, [
    'projects',
    'epics',
    'requirements',
    'sprints',
    'sprint_requirements',
    'test_cases',
    'test_case_requirements',
    'test_steps',
    'test_runs',
    'step_results',
  ]);
});
