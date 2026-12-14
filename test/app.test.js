const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const createApp = require('../app');

// Stand-ins for src/db.js so these tests need no PostgreSQL server
// (same idea as FakeRedis in HW-3).
const readyDb = { ping: async () => {} };
const downDb = {
  ping: async () => {
    throw new Error('connection refused');
  },
};

test('healthz is 200 even when the database is down', async () => {
  const r = await request(createApp(downDb)).get('/healthz');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { status: 'ok' });
});

test('readyz is 200 when the database answers', async () => {
  const r = await request(createApp(readyDb)).get('/readyz');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { status: 'ready' });
});

test('readyz is 503 when the database is down', async () => {
  const r = await request(createApp(downDb)).get('/readyz');
  assert.equal(r.status, 503);
  assert.deepEqual(r.body, { status: 'not ready' });
});

test('health endpoints are registered before the middleware', async () => {
  // The security-header middleware runs for pages but not for the probes,
  // which proves /healthz and /readyz are answered before any middleware.
  const app = createApp(readyDb);
  const page = await request(app).get('/');
  assert.ok(page.headers['content-security-policy']);

  for (const path of ['/healthz', '/readyz']) {
    const probe = await request(app).get(path);
    assert.equal(probe.headers['content-security-policy'], undefined);
  }
});

test('the root address leads to the project list, which is the start page', async () => {
  const r = await request(createApp(readyDb)).get('/');
  assert.equal(r.status, 302);
  assert.equal(r.headers.location, '/projects');
});

test('pages send security headers and hide the framework', async () => {
  const r = await request(createApp(readyDb)).get('/');
  assert.match(r.headers['content-security-policy'], /default-src 'self'/);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal(r.headers['x-frame-options'], 'DENY');
  assert.equal(r.headers['x-powered-by'], undefined);
});

test('stylesheet is served from public/', async () => {
  const r = await request(createApp(readyDb)).get('/style.css');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /text\/css/);
});

test('fonts are served from public/, so the CSP needs no outside address', async () => {
  const r = await request(createApp(readyDb)).get('/fonts/ibm-plex-sans-latin-400-normal.woff2');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /font\/woff2/);
});

test('unknown path gives a 404 page with the app name and the version', async () => {
  const r = await request(createApp(readyDb)).get('/no-such-page');
  assert.equal(r.status, 404);
  assert.match(r.text, /Page not found/);
  assert.match(r.text, /<a class="wordmark" href="\/projects">/);
  assert.match(r.text, /CENG413 · Group 9 · v\d+\.\d+\.\d+/);
});

test('an unexpected error gives a generic 500 page without details', async (t) => {
  t.mock.method(console, 'error', () => {}); // keep the test output clean
  // The store fails in a way the route does not expect, so the error reaches
  // the error handler.
  const brokenStore = {
    listProjects: async () => {
      throw new Error('secret internal detail');
    },
  };
  const r = await request(createApp(readyDb, brokenStore)).get('/projects');
  assert.equal(r.status, 500);
  assert.match(r.text, /Something went wrong/);
  assert.doesNotMatch(r.text, /secret internal detail/);
});
