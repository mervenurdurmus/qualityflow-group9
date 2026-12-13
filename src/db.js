// PostgreSQL access. The app is stateless: every piece of data lives here.
//
// createDb(pool) wraps a pg Pool in the small object the rest of the app uses.
// The pool is passed in, so tests can pass a fake one and need no database.
const { Pool } = require('pg');
const SCHEMA_SQL = require('./schema');

// Any fixed number works; all replicas just have to use the same one.
const MIGRATION_LOCK_ID = 413;

function createPool(connectionString) {
  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 2000,
  });

  // When the database restarts, idle connections in the pool break. Without
  // this listener pg would throw and crash the app; with it the broken
  // connection is dropped and the next query opens a fresh one.
  pool.on('error', (err) => {
    console.error('idle database connection lost:', err.message);
  });

  return pool;
}

function createDb(pool) {
  let schemaReady = false;

  return {
    query(text, params) {
      return pool.query(text, params);
    },

    // Creates the tables if they do not exist yet. Safe to run on every start.
    // The advisory lock makes two replicas starting together run it one after
    // the other instead of racing on CREATE TABLE.
    async migrate() {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID]);
        await client.query(SCHEMA_SQL);
        await client.query('COMMIT');
        schemaReady = true;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    // Used by /readyz: ready means the schema exists and Postgres answers.
    async ping() {
      if (!schemaReady) {
        throw new Error('database schema is not ready yet');
      }
      await pool.query('SELECT 1');
    },

    close() {
      return pool.end();
    },
  };
}

module.exports = { createPool, createDb };
