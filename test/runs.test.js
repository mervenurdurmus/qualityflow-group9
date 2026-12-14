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

// Project 1 > epic 2 > requirement 3 ("Log in with e-mail"), covered by
// test case 4 ("Valid login") with two steps (ids 5 and 6).
async function storeWithLinkedTest() {
  const store = fakeStore();
  const projectId = await store.createProject({ name: 'Mobile banking', description: '' });
  const epicId = await store.createEpic(projectId, { title: 'Login', description: '', priority: 'high' });
  const requirementId = await store.createRequirement(epicId, {
    title: 'Log in with e-mail',
    description: '',
    acceptance_criteria: 'x',
  });
  const testCaseId = await store.createTestCase(projectId, { title: 'Valid login', description: '' });
  await store.addStep(testCaseId, { action: 'Type e-mail and password', expected: '' });
  await store.addStep(testCaseId, { action: 'Press Log in', expected: 'Home page opens' });
  await store.setTestCaseRequirements(testCaseId, [requirementId]);
  return store;
}

// Starts a run of test case 4 and returns its id and the ids of its two steps.
async function startRun(app, store) {
  const r = await request(app).post('/tests/4/runs');
  const runId = Number(r.headers.location.split('/').pop());
  const stepIds = store.stepResults.filter((s) => s.run_id === runId).map((s) => s.id);
  return { runId, stepIds };
}

// The status badge shown on the requirement page.
async function requirementStatus(app) {
  const page = (await request(app).get('/requirements/3')).text;
  return page.match(/<span class="badge badge-[a-z]+">([^<]+)<\/span>/)[1];
}

// ---------- FR-18: start a test run ----------

test('starting a run copies the steps into it and opens the run page', async () => {
  const store = await storeWithLinkedTest();
  const app = createApp(db, store);

  const r = await request(app).post('/tests/4/runs');
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/runs/7');
  assert.deepEqual(
    store.stepResults.map((s) => [s.run_id, s.position, s.action, s.result]),
    [[7, 1, 'Type e-mail and password', null], [7, 2, 'Press Log in', null]],
  );

  const page = await request(app).get('/runs/7');
  assert.equal(page.status, 200);
  assert.match(page.text, /Valid login/);
  assert.match(page.text, /0 of 2 steps done/);
  assert.match(page.text, /Press Log in/);
});

test('a test case without steps cannot be run', async () => {
  const store = fakeStore();
  await store.createProject({ name: 'Mobile banking', description: '' });
  await store.createTestCase(1, { title: 'Empty', description: '' });
  const app = createApp(db, store);

  const r = await request(app).post('/tests/2/runs');
  assert.equal(r.status, 400);
  assert.match(r.text, /has no steps yet/);
  assert.equal(store.runs.length, 0);

  // The page does not offer the button either.
  const page = await request(app).get('/tests/2');
  assert.doesNotMatch(page.text, /Start test run/);
});

test('a run keeps its own copy of the steps', async () => {
  const store = await storeWithLinkedTest();
  const app = createApp(db, store);
  const { runId } = await startRun(app, store);

  await store.addStep(4, { action: 'Added after the run started', expected: '' });

  const page = await request(app).get(`/runs/${runId}`);
  assert.doesNotMatch(page.text, /Added after the run started/);
  assert.match(page.text, /0 of 2 steps done/);
});

// ---------- FR-19: pass or fail per step ----------

test('pass and fail are saved per step, with a note', async () => {
  const store = await storeWithLinkedTest();
  const app = createApp(db, store);
  const { runId, stepIds } = await startRun(app, store);

  const first = await postForm(app, `/runs/${runId}/steps/${stepIds[0]}`, { result: 'pass' });
  assert.equal(first.status, 303);
  assert.equal(first.headers.location, `/runs/${runId}#step-${stepIds[0]}`);

  await postForm(app, `/runs/${runId}/steps/${stepIds[1]}`, { result: 'fail', note: 'Nothing happens' });
  assert.deepEqual(store.stepResults.map((s) => [s.result, s.note]), [['pass', ''], ['fail', 'Nothing happens']]);

  const page = await request(app).get(`/runs/${runId}`);
  assert.match(page.text, /2 of 2 steps done/);
  assert.match(page.text, /value="Nothing happens"/);
});

test('a result other than pass or fail is rejected and nothing changes', async () => {
  const store = await storeWithLinkedTest();
  const app = createApp(db, store);
  const { runId, stepIds } = await startRun(app, store);

  const r = await postForm(app, `/runs/${runId}/steps/${stepIds[0]}`, { result: 'skipped' });
  assert.equal(r.status, 400);
  assert.match(r.text, /Choose pass or fail\./);
  assert.equal(store.stepResults[0].result, null);
});

test('a step of another run cannot be changed through this run', async () => {
  const store = await storeWithLinkedTest();
  const app = createApp(db, store);
  const first = await startRun(app, store);
  const second = await startRun(app, store);

  const r = await postForm(app, `/runs/${second.runId}/steps/${first.stepIds[0]}`, { result: 'fail' });
  assert.equal(r.status, 404);
  assert.equal(store.stepResults.find((s) => s.id === first.stepIds[0]).result, null);
});

test('unknown runs and steps give the 404 page', async () => {
  const app = createApp(db, await storeWithLinkedTest());
  assert.equal((await request(app).get('/runs/99')).status, 404);
  assert.equal((await request(app).post('/tests/99/runs')).status, 404);
  assert.equal((await postForm(app, '/runs/99/steps/1', { result: 'pass' })).status, 404);
  assert.equal((await postForm(app, '/runs/abc/steps/xyz', { result: 'pass' })).status, 404);
});

// ---------- FR-20: the test result follows from the steps ----------

test('the run is Failed as soon as one step fails, Passed only when all steps pass', async () => {
  const store = await storeWithLinkedTest();
  const app = createApp(db, store);
  const { runId, stepIds } = await startRun(app, store);
  const runResult = async () =>
    (await request(app).get(`/runs/${runId}`)).text.match(/steps done\s*<span class="badge badge-[a-z]+">([^<]+)</)[1];

  assert.equal(await runResult(), 'Not run');

  await postForm(app, `/runs/${runId}/steps/${stepIds[0]}`, { result: 'pass' });
  assert.equal(await runResult(), 'Not run'); // one step still open

  await postForm(app, `/runs/${runId}/steps/${stepIds[1]}`, { result: 'fail' });
  assert.equal(await runResult(), 'Failed');

  await postForm(app, `/runs/${runId}/steps/${stepIds[1]}`, { result: 'pass' }); // corrected
  assert.equal(await runResult(), 'Passed');
});

// ---------- FR-21: the requirement status follows from the tests ----------

test('demo flow: no tests -> waiting -> failed -> waiting (new run) -> verified', async () => {
  const store = await storeWithLinkedTest();
  const app = createApp(db, store);

  // Unlink first: a requirement nobody tests.
  await store.setTestCaseRequirements(4, []);
  assert.equal(await requirementStatus(app), 'No tests');

  // Linked to a test case that was never run.
  await store.setTestCaseRequirements(4, [3]);
  assert.equal(await requirementStatus(app), 'Waiting for tests');

  // First run: the second step fails.
  const first = await startRun(app, store);
  await postForm(app, `/runs/${first.runId}/steps/${first.stepIds[0]}`, { result: 'pass' });
  await postForm(app, `/runs/${first.runId}/steps/${first.stepIds[1]}`, { result: 'fail' });
  assert.equal(await requirementStatus(app), 'Failed');

  // The bug is fixed and the test is run again: only the latest run counts.
  const second = await startRun(app, store);
  assert.equal(await requirementStatus(app), 'Waiting for tests');

  await postForm(app, `/runs/${second.runId}/steps/${second.stepIds[0]}`, { result: 'pass' });
  await postForm(app, `/runs/${second.runId}/steps/${second.stepIds[1]}`, { result: 'pass' });
  assert.equal(await requirementStatus(app), 'Verified');
});

test('a requirement with two tests is verified only when both pass', async () => {
  const store = await storeWithLinkedTest();
  const app = createApp(db, store);
  // A second test case (id 7) with one step, covering the same requirement.
  const otherTest = await store.createTestCase(1, { title: 'Wrong password', description: '' });
  await store.addStep(otherTest, { action: 'Type a wrong password', expected: 'Error is shown' });
  await store.setTestCaseRequirements(otherTest, [3]);

  const first = await startRun(app, store);
  await postForm(app, `/runs/${first.runId}/steps/${first.stepIds[0]}`, { result: 'pass' });
  await postForm(app, `/runs/${first.runId}/steps/${first.stepIds[1]}`, { result: 'pass' });
  assert.equal(await requirementStatus(app), 'Waiting for tests'); // the other test has not run

  const otherRun = await request(app).post(`/tests/${otherTest}/runs`);
  const otherRunId = Number(otherRun.headers.location.split('/').pop());
  const otherStepId = store.stepResults.find((s) => s.run_id === otherRunId).id;
  await postForm(app, `/runs/${otherRunId}/steps/${otherStepId}`, { result: 'pass' });
  assert.equal(await requirementStatus(app), 'Verified');
});

test('the project page and the test list show the same derived results', async () => {
  const store = await storeWithLinkedTest();
  const app = createApp(db, store);
  const { runId, stepIds } = await startRun(app, store);
  await postForm(app, `/runs/${runId}/steps/${stepIds[0]}`, { result: 'fail' });

  const project = await request(app).get('/projects/1');
  assert.match(project.text, /Log in with e-mail<\/a>\s*<span class="badge badge-failed">Failed</);

  const tests = await request(app).get('/projects/1/tests');
  assert.match(tests.text, /<span class="badge badge-failed">Failed</);

  const requirement = await request(app).get('/requirements/3');
  assert.match(requirement.text, /Valid login<\/a>\s*<span class="badge badge-failed">Failed</);
});

// ---------- FR-24: run history ----------

test('the test case page lists its runs, newest first, each with its own result', async () => {
  const store = await storeWithLinkedTest();
  const app = createApp(db, store);

  const first = await startRun(app, store);
  await postForm(app, `/runs/${first.runId}/steps/${first.stepIds[0]}`, { result: 'fail' });
  const second = await startRun(app, store);
  await postForm(app, `/runs/${second.runId}/steps/${second.stepIds[0]}`, { result: 'pass' });
  await postForm(app, `/runs/${second.runId}/steps/${second.stepIds[1]}`, { result: 'pass' });

  const page = (await request(app).get('/tests/4')).text;
  const newer = page.indexOf(`Run #${second.runId}`);
  const older = page.indexOf(`Run #${first.runId}`);
  assert.ok(newer !== -1 && older !== -1 && newer < older, 'newest run is listed first');

  // The old run still says Failed; the test case itself counts as Passed.
  assert.match(page.slice(older), /badge-failed">Failed</);
  assert.match(page, /<h2>Runs<\/h2>\s*<span class="badge badge-verified">Passed</);
});
