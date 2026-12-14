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

// Project 1 > epic 2 > requirements 3 and 4. Test case 5 (one step, id 6)
// covers requirement 3. Sprint 7 is planned and empty.
async function storeWithSprint() {
  const store = fakeStore();
  const projectId = await store.createProject({ name: 'Mobile banking', description: '' });
  const epicId = await store.createEpic(projectId, { title: 'Login', description: '', priority: 'high' });
  await store.createRequirement(epicId, { title: 'Log in with e-mail', description: '', acceptance_criteria: 'x' });
  await store.createRequirement(epicId, { title: 'Reset password', description: '', acceptance_criteria: 'x' });
  const testCaseId = await store.createTestCase(projectId, { title: 'Valid login', description: '' });
  await store.addStep(testCaseId, { action: 'Press Log in', expected: '' });
  await store.setTestCaseRequirements(testCaseId, [3]);
  await store.createSprint(projectId, { name: 'Sprint 1', goal: '', start_date: null, end_date: null });
  return store;
}

// The board as { 'No tests': [titles], 'Waiting for tests': [...], ... }.
function readBoard(html) {
  const columns = html.split('<div class="board-column">').slice(1).map((column) => {
    const label = column.match(/<span class="badge badge-[a-z]+">([^<]+)</)[1];
    const titles = [...column.matchAll(/href="\/requirements\/\d+">([^<]+)</g)].map((m) => m[1]);
    return [label, titles];
  });
  return Object.fromEntries(columns);
}

// ---------- FR-14: create sprint ----------

test('sprints page says so when the project has none', async () => {
  const store = fakeStore();
  await store.createProject({ name: 'Mobile banking', description: '' });
  const r = await request(createApp(db, store)).get('/projects/1/sprints');
  assert.equal(r.status, 200);
  assert.match(r.text, /No sprints yet/);
});

test('creating a sprint saves it as planned and opens its page', async () => {
  const store = fakeStore();
  await store.createProject({ name: 'Mobile banking', description: '' });
  const app = createApp(db, store);

  const r = await postForm(app, '/projects/1/sprints', {
    name: ' Sprint 1 ',
    goal: 'Customers can log in',
    start_date: '2026-12-01',
    end_date: '2026-12-14',
  });
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/sprints/2');
  assert.deepEqual(store.sprints, [{
    id: 2,
    project_id: 1,
    state: 'planned',
    name: 'Sprint 1',
    goal: 'Customers can log in',
    start_date: '2026-12-01',
    end_date: '2026-12-14',
  }]);

  const page = await request(app).get('/sprints/2');
  assert.match(page.text, /Sprint 1/);
  assert.match(page.text, /2026-12-01 → 2026-12-14/);
  assert.match(page.text, /badge-planned">planned</);
});

test('dates are optional', async () => {
  const store = fakeStore();
  await store.createProject({ name: 'Mobile banking', description: '' });
  await postForm(createApp(db, store), '/projects/1/sprints', { name: 'Sprint 1', start_date: '', end_date: '' });
  assert.equal(store.sprints[0].start_date, null);
  assert.equal(store.sprints[0].end_date, null);
});

test('a sprint with a bad name or bad dates is rejected and nothing is saved', async () => {
  const store = fakeStore();
  await store.createProject({ name: 'Mobile banking', description: '' });
  const app = createApp(db, store);

  const cases = [
    [{ name: '' }, /Name is required\./],
    [{ name: 'S', start_date: '14.12.2026' }, /Start date must be a valid date\./],
    [{ name: 'S', end_date: '2026-02-31' }, /End date must be a valid date\./],
    [{ name: 'S', start_date: '2026-12-14', end_date: '2026-12-01' }, /End date cannot be before the start date\./],
  ];
  for (const [fields, message] of cases) {
    const r = await postForm(app, '/projects/1/sprints', fields);
    assert.equal(r.status, 400);
    assert.match(r.text, message);
  }
  assert.equal(store.sprints.length, 0);
});

// ---------- FR-15 / FR-16: requirements in and out of a sprint ----------

test('a requirement can be added to a sprint and appears on the board', async () => {
  const store = await storeWithSprint();
  const app = createApp(db, store);

  const r = await postForm(app, '/sprints/7/requirements', { requirement_id: '3' });
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/sprints/7');
  assert.deepEqual(store.sprintRequirements, [{ sprint_id: 7, requirement_id: 3 }]);

  const page = (await request(app).get('/sprints/7')).text;
  assert.deepEqual(readBoard(page)['Waiting for tests'], ['Log in with e-mail']);
});

test('the add list only offers requirements that are not in the sprint yet', async () => {
  const store = await storeWithSprint();
  const app = createApp(db, store);
  const options = async () =>
    [...(await request(app).get('/sprints/7')).text.matchAll(/<option value="(\d+)"/g)].map((m) => m[1]);

  assert.deepEqual(await options(), ['3', '4']);
  await postForm(app, '/sprints/7/requirements', { requirement_id: '3' });
  assert.deepEqual(await options(), ['4']);
});

test('adding twice, or adding a requirement of another project, changes nothing', async () => {
  const store = await storeWithSprint();
  const app = createApp(db, store);
  const otherProject = await store.createProject({ name: 'Other', description: '' });
  const otherEpic = await store.createEpic(otherProject, { title: 'E', description: '', priority: 'low' });
  const foreignId = await store.createRequirement(otherEpic, { title: 'Foreign', description: '', acceptance_criteria: 'x' });

  await postForm(app, '/sprints/7/requirements', { requirement_id: '3' });
  await postForm(app, '/sprints/7/requirements', { requirement_id: '3' });
  await postForm(app, '/sprints/7/requirements', { requirement_id: String(foreignId) });
  assert.deepEqual(store.sprintRequirements, [{ sprint_id: 7, requirement_id: 3 }]);
});

test('adding without choosing a requirement is rejected', async () => {
  const store = await storeWithSprint();
  const r = await postForm(createApp(db, store), '/sprints/7/requirements', { requirement_id: 'abc' });
  assert.equal(r.status, 400);
  assert.match(r.text, /Choose a requirement to add\./);
});

test('a requirement can be removed from a sprint; the requirement itself stays', async () => {
  const store = await storeWithSprint();
  const app = createApp(db, store);
  await postForm(app, '/sprints/7/requirements', { requirement_id: '3' });

  const r = await request(app).post('/sprints/7/requirements/3/remove');
  assert.equal(r.status, 303);
  assert.deepEqual(store.sprintRequirements, []);
  assert.equal((await request(app).get('/requirements/3')).status, 200);
});

// ---------- FR-17: planned -> active -> closed ----------

test('a sprint moves planned -> active -> closed and then cannot move further', async () => {
  const store = await storeWithSprint();
  const app = createApp(db, store);

  const planned = (await request(app).get('/sprints/7')).text;
  assert.match(planned, /Start sprint/);

  assert.equal((await request(app).post('/sprints/7/advance')).status, 303);
  assert.equal(store.sprints[0].state, 'active');
  const active = (await request(app).get('/sprints/7')).text;
  assert.match(active, /Close sprint/);

  assert.equal((await request(app).post('/sprints/7/advance')).status, 303);
  assert.equal(store.sprints[0].state, 'closed');

  const again = await request(app).post('/sprints/7/advance');
  assert.equal(again.status, 400);
  assert.match(again.text, /A closed sprint cannot be changed\./);
  assert.equal(store.sprints[0].state, 'closed');
});

test('a closed sprint accepts no additions and no removals, and offers neither', async () => {
  const store = await storeWithSprint();
  const app = createApp(db, store);
  await postForm(app, '/sprints/7/requirements', { requirement_id: '3' });
  await request(app).post('/sprints/7/advance');
  await request(app).post('/sprints/7/advance');

  assert.equal((await postForm(app, '/sprints/7/requirements', { requirement_id: '4' })).status, 400);
  assert.equal((await request(app).post('/sprints/7/requirements/3/remove')).status, 400);
  assert.deepEqual(store.sprintRequirements, [{ sprint_id: 7, requirement_id: 3 }]);

  const page = (await request(app).get('/sprints/7')).text;
  assert.doesNotMatch(page, /Add to sprint/);
  assert.doesNotMatch(page, /Remove from sprint/);
  assert.match(page, /This sprint is closed/);
});

// ---------- FR-22: the board ----------

test('the board has one column per status, and each requirement sits in its own', async () => {
  const store = await storeWithSprint();
  const app = createApp(db, store);
  await postForm(app, '/sprints/7/requirements', { requirement_id: '3' }); // has a test, never run
  await postForm(app, '/sprints/7/requirements', { requirement_id: '4' }); // has no test

  const board = readBoard((await request(app).get('/sprints/7')).text);
  assert.deepEqual(board, {
    'No tests': ['Reset password'],
    'Waiting for tests': ['Log in with e-mail'],
    Failed: [],
    Verified: [],
  });
});

test('a card moves to another column when a test result is recorded', async () => {
  const store = await storeWithSprint();
  const app = createApp(db, store);
  await postForm(app, '/sprints/7/requirements', { requirement_id: '3' });

  const run = await request(app).post('/tests/5/runs');
  const stepId = store.stepResults[0].id;

  await postForm(app, `${run.headers.location}/steps/${stepId}`, { result: 'fail' });
  assert.deepEqual(readBoard((await request(app).get('/sprints/7')).text).Failed, ['Log in with e-mail']);

  await postForm(app, `${run.headers.location}/steps/${stepId}`, { result: 'pass' });
  const board = readBoard((await request(app).get('/sprints/7')).text);
  assert.deepEqual(board.Failed, []);
  assert.deepEqual(board.Verified, ['Log in with e-mail']);
});

// ---------- FR-23: the board refreshes itself ----------

test('the sprint page loads the refresh script and tells it where the board is', async () => {
  const store = await storeWithSprint();
  const app = createApp(db, store);

  const page = (await request(app).get('/sprints/7')).text;
  assert.match(page, /data-refresh-url="\/sprints\/7\/board"/);
  assert.match(page, /<script src="\/refresh\.js" defer><\/script>/);

  const script = await request(app).get('/refresh.js');
  assert.equal(script.status, 200);
  assert.match(script.headers['content-type'], /javascript/);
  assert.match(script.text, /setInterval\(refresh, REFRESH_MS\)/);
});

test('the board address returns only the board, with the current columns', async () => {
  const store = await storeWithSprint();
  const app = createApp(db, store);
  await postForm(app, '/sprints/7/requirements', { requirement_id: '3' });

  const before = await request(app).get('/sprints/7/board');
  assert.equal(before.status, 200);
  assert.doesNotMatch(before.text, /<html|<body|topbar/); // a fragment, not a page
  assert.deepEqual(readBoard(before.text)['Waiting for tests'], ['Log in with e-mail']);

  // Somebody records a result; the next refresh shows the new column.
  const run = await request(app).post('/tests/5/runs');
  await postForm(app, `${run.headers.location}/steps/${store.stepResults[0].id}`, { result: 'pass' });

  const after = await request(app).get('/sprints/7/board');
  assert.deepEqual(readBoard(after.text).Verified, ['Log in with e-mail']);
  assert.match(after.text, /Updated \d{2}:\d{2}:\d{2}/);
});

// ---------- Not found ----------

test('unknown sprints give the 404 page everywhere', async () => {
  const app = createApp(db, await storeWithSprint());
  assert.equal((await request(app).get('/sprints/99')).status, 404);
  assert.equal((await request(app).get('/sprints/99/board')).status, 404);
  assert.equal((await request(app).post('/sprints/99/advance')).status, 404);
  assert.equal((await postForm(app, '/sprints/99/requirements', { requirement_id: '3' })).status, 404);
  assert.equal((await request(app).post('/sprints/7/requirements/abc/remove')).status, 404);
  assert.equal((await request(app).get('/projects/99/sprints')).status, 404);
  assert.equal((await postForm(app, '/projects/99/sprints', { name: 'S' })).status, 404);
});
