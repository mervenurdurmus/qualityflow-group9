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

test('home page renders and shows the database as connected', async () => {
  const r = await request(createApp(readyDb)).get('/');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /text\/html/);
  assert.match(r.text, /QualityFlow/);
  assert.match(r.text, /Connected/);
  assert.match(r.text, /<a class="button" href="\/projects">Open projects<\/a>/);
});

test('home page still renders when the database is down', async () => {
  const r = await request(createApp(downDb)).get('/');
  assert.equal(r.status, 200);
  assert.match(r.text, /Not connected/);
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

test('unknown path gives a 404 page', async () => {
  const r = await request(createApp(readyDb)).get('/no-such-page');
  assert.equal(r.status, 404);
  assert.match(r.text, /Page not found/);
});

test('an unexpected error gives a generic 500 page without details', async (t) => {
  t.mock.method(console, 'error', () => {}); // keep the test output clean
  // ping() throws synchronously here, which the home route does not expect,
  // so the error reaches the error handler.
  const explodingDb = {
    ping() {
      throw new Error('secret internal detail');
    },
  };
  const r = await request(createApp(explodingDb)).get('/');
  assert.equal(r.status, 500);
  assert.match(r.text, /Something went wrong/);
  assert.doesNotMatch(r.text, /secret internal detail/);
});
