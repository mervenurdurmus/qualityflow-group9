const { Pool } = require('pg');
const SCHEMA_SQL = require('./schema');

const MIGRATION_LOCK_ID = 413;

function createPool(connectionString) {
  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 2000,
  });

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
