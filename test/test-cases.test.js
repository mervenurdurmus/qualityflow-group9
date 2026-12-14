const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const createApp = require('../app');
const fakeStore = require('./helpers/fake-store');

const db = { ping: async () => {} };

// Sends a form the way a browser does.
function postForm(app, path, fields) {
  return request(app).post(path).type('form').send(fields);
}

// A project (id 1) with one epic (id 2) and two requirements (ids 3 and 4).
async function storeWithRequirements() {
  const store = fakeStore();
  const projectId = await store.createProject({ name: 'Mobile banking', description: '' });
  const epicId = await store.createEpic(projectId, { title: 'Login', description: '', priority: 'high' });
  await store.createRequirement(epicId, { title: 'Log in with e-mail', description: '', acceptance_criteria: 'x' });
  await store.createRequirement(epicId, { title: 'Reset password', description: '', acceptance_criteria: 'x' });
  return store;
}

// The same, plus one test case (id 5).
async function storeWithTestCase() {
  const store = await storeWithRequirements();
  await store.createTestCase(1, { title: 'Valid login', description: '' });
  return store;
}

// ---------- FR-09: create test case ----------

test('test cases page says so when the project has none', async () => {
  const store = await storeWithRequirements();
  const r = await request(createApp(db, store)).get('/projects/1/tests');
  assert.equal(r.status, 200);
  assert.match(r.text, /No test cases yet/);
});

test('creating a test case saves it and opens its page', async () => {
  const store = await storeWithRequirements();
  const r = await postForm(createApp(db, store), '/projects/1/tests', { title: ' Valid login ', description: 'Happy path' });

  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/tests/5');
  assert.deepEqual(store.testCases, [{ id: 5, project_id: 1, title: 'Valid login', description: 'Happy path' }]);
});

test('a test case without a title is rejected and nothing is saved', async () => {
  const store = await storeWithRequirements();
  const r = await postForm(createApp(db, store), '/projects/1/tests', { title: '' });

  assert.equal(r.status, 400);
  assert.match(r.text, /Title is required\./);
  assert.equal(store.testCases.length, 0);
});

test('test case routes of an unknown project give the 404 page', async () => {
  const store = fakeStore();
  const app = createApp(db, store);
  assert.equal((await request(app).get('/projects/9/tests')).status, 404);
  assert.equal((await postForm(app, '/projects/9/tests', { title: 'x' })).status, 404);
  assert.equal(store.testCases.length, 0);
});

test('the list shows how many steps each test case has', async () => {
  const store = await storeWithTestCase();
  await store.addStep(5, { action: 'Open the app', expected: '' });

  const one = await request(createApp(db, store)).get('/projects/1/tests');
  assert.match(one.text, /\b1 step\s/);

  await store.addStep(5, { action: 'Type the password', expected: '' });
  const two = await request(createApp(db, store)).get('/projects/1/tests');
  assert.match(two.text, /\b2 steps\s/);
});

// ---------- FR-11: ordered steps ----------

test('a new test case has no steps', async () => {
  const store = await storeWithTestCase();
  const r = await request(createApp(db, store)).get('/tests/5');
  assert.equal(r.status, 200);
  assert.match(r.text, /Valid login/);
  assert.match(r.text, /No steps yet/);
});

test('steps are added at the end and numbered 1, 2, 3', async () => {
  const store = await storeWithTestCase();
  const app = createApp(db, store);

  for (const action of ['Open the app', 'Type e-mail and password', 'Press Log in']) {
    const r = await postForm(app, '/tests/5/steps', { action, expected: 'It works' });
    assert.equal(r.status, 303);
    assert.equal(r.headers.location, '/tests/5');
  }
  assert.deepEqual(store.steps.map((s) => [s.position, s.action]), [
    [1, 'Open the app'],
    [2, 'Type e-mail and password'],
    [3, 'Press Log in'],
  ]);

  // On the page they appear in that order.
  const page = (await request(app).get('/tests/5')).text;
  const positions = ['Open the app', 'Type e-mail and password', 'Press Log in'].map((action) => page.indexOf(action));
  assert.deepEqual(positions, positions.toSorted((a, b) => a - b));
});

test('a step without an action is rejected and nothing is saved', async () => {
  const store = await storeWithTestCase();
  const r = await postForm(createApp(db, store), '/tests/5/steps', { action: '  ', expected: 'x' });

  assert.equal(r.status, 400);
  assert.match(r.text, /Action is required\./);
  assert.equal(store.steps.length, 0);
});

// ---------- FR-10: link a test case to requirements ----------

test('the test case page offers every requirement of the project, none ticked at first', async () => {
  const store = await storeWithTestCase();
  const r = await request(createApp(db, store)).get('/tests/5');

  assert.match(r.text, /Log in with e-mail/);
  assert.match(r.text, /Reset password/);
  assert.doesNotMatch(r.text, /checked/);
});

test('one test case can be linked to several requirements', async () => {
  const store = await storeWithTestCase();
  const app = createApp(db, store);

  const r = await postForm(app, '/tests/5/requirements', { requirement_ids: ['3', '4'] });
  assert.equal(r.status, 303);
  assert.deepEqual(store.links, [
    { test_case_id: 5, requirement_id: 3 },
    { test_case_id: 5, requirement_id: 4 },
  ]);

  // Both boxes are ticked when the page is shown again.
  const page = (await request(app).get('/tests/5')).text;
  assert.equal(page.match(/ checked/g).length, 2);
});

test('saving again replaces the links: unticked requirements are removed', async () => {
  const store = await storeWithTestCase();
  const app = createApp(db, store);

  await postForm(app, '/tests/5/requirements', { requirement_ids: ['3', '4'] });
  await postForm(app, '/tests/5/requirements', { requirement_ids: '4' }); // one box: arrives as text
  assert.deepEqual(store.links, [{ test_case_id: 5, requirement_id: 4 }]);

  await postForm(app, '/tests/5/requirements', {}); // no box ticked
  assert.deepEqual(store.links, []);
});

test('ids that are not requirements of this project are ignored', async () => {
  const store = await storeWithTestCase();
  // A second project with its own requirement (id 8).
  const otherProject = await store.createProject({ name: 'Other', description: '' });
  const otherEpic = await store.createEpic(otherProject, { title: 'E', description: '', priority: 'low' });
  const foreignId = await store.createRequirement(otherEpic, { title: 'Foreign', description: '', acceptance_criteria: 'x' });

  await postForm(createApp(db, store), '/tests/5/requirements', {
    requirement_ids: ['3', String(foreignId), 'abc', '999'],
  });
  assert.deepEqual(store.links, [{ test_case_id: 5, requirement_id: 3 }]);
});

test('unknown test case gives the 404 page everywhere', async () => {
  const app = createApp(db, fakeStore());
  assert.equal((await request(app).get('/tests/77')).status, 404);
  assert.equal((await request(app).get('/tests/abc')).status, 404);
  assert.equal((await postForm(app, '/tests/77/steps', { action: 'x' })).status, 404);
  assert.equal((await postForm(app, '/tests/77/requirements', { requirement_ids: '1' })).status, 404);
});

// ---------- FR-08: tests linked to a requirement ----------

test('requirement page lists the test cases that cover it', async () => {
  const store = await storeWithTestCase();
  const app = createApp(db, store);

  const before = await request(app).get('/requirements/3');
  assert.match(before.text, /No test case covers this requirement yet/);

  await postForm(app, '/tests/5/requirements', { requirement_ids: '3' });

  const after = await request(app).get('/requirements/3');
  assert.match(after.text, /href="\/tests\/5">Valid login</);

  // The other requirement is still uncovered.
  const other = await request(app).get('/requirements/4');
  assert.match(other.text, /No test case covers this requirement yet/);
});
