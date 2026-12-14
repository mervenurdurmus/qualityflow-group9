// The demo project of `npm run seed`: it must put a requirement in every
// status, because that is what the presentation shows on the sprint board.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const createApp = require('../app');
const fakeStore = require('./helpers/fake-store');
const loadProjectStatus = require('../src/project-status');
const { statusOf, boardColumns } = require('../src/status');
const { DEMO_PROJECT_NAME, createDemoProject } = require('../src/demo-data');

const db = { ping: async () => {} };

// "requirement title: status" for every requirement of the project.
async function statusByTitle(store, projectId) {
  const { statuses } = await loadProjectStatus(store, projectId);
  const requirements = await store.listRequirements(projectId);
  return new Map(requirements.map((requirement) => [requirement.title, statusOf(statuses, requirement.id)]));
}

test('the demo project has three epics, six requirements, five test cases and two sprints', async () => {
  const store = fakeStore();
  const { projectId, created } = await createDemoProject(store);

  assert.equal(created, true);
  assert.equal((await store.getProject(projectId)).name, DEMO_PROJECT_NAME);
  assert.equal((await store.listEpics(projectId)).length, 3);
  assert.equal((await store.listRequirements(projectId)).length, 6);
  assert.equal((await store.listTestCases(projectId)).length, 5);
  assert.deepEqual((await store.listSprints(projectId)).map((sprint) => sprint.state).sort(), ['active', 'planned']);
});

test('the demo requirements end up in every status, derived from the step results', async () => {
  const store = fakeStore();
  const { projectId } = await createDemoProject(store);

  assert.deepEqual(Object.fromEntries(await statusByTitle(store, projectId)), {
    'Log in with e-mail and password': 'verified', // both of its tests passed (one after a failed first run)
    'Lock the account after 5 wrong passwords': 'failed', // one test passed, one failed
    'Reset a forgotten password': 'waiting', // its run is not finished
    'Send money to a saved recipient': 'waiting', // its test was never run
    'Daily transfer limit': 'no_tests',
    'Notify the customer after each transfer': 'no_tests',
  });
});

test('the board of the active sprint has a card in every column', async () => {
  const store = fakeStore();
  const { projectId } = await createDemoProject(store);
  const sprint = (await store.listSprints(projectId)).find((s) => s.state === 'active');
  const statuses = await statusByTitle(store, projectId);

  const cards = (await store.listSprintRequirements(sprint.id)).map((requirement) => ({
    ...requirement,
    status: statuses.get(requirement.title),
  }));
  const counts = boardColumns(cards).map((column) => `${column.label}: ${column.requirements.length}`);
  assert.deepEqual(counts, ['No tests: 1', 'Waiting for tests: 2', 'Failed: 1', 'Verified: 1']);
});

test('"Valid login" keeps both runs in its history: first failed, then passed', async () => {
  const store = fakeStore();
  const { projectId } = await createDemoProject(store);
  const validLogin = (await store.listTestCases(projectId)).find((testCase) => testCase.title === 'Valid login');

  assert.equal((await store.listRuns(validLogin.id)).length, 2);
  const notes = store.stepResults.filter((row) => row.result === 'fail').map((row) => row.note);
  assert.deepEqual(notes, ['The home page stayed blank.', 'Login worked although the account was locked.']);
});

test('running the seed a second time changes nothing', async () => {
  const store = fakeStore();
  const first = await createDemoProject(store);
  const second = await createDemoProject(store);

  assert.deepEqual(second, { projectId: first.projectId, created: false });
  assert.equal(store.projects.length, 1);
  assert.equal(store.requirements.length, 6);
  assert.equal(store.runs.length, 5);
});

test('every page of the demo project opens', async () => {
  const store = fakeStore();
  const { projectId } = await createDemoProject(store);
  const app = createApp(db, store);
  const sprint = (await store.listSprints(projectId)).find((s) => s.state === 'active');

  const pages = [
    `/projects/${projectId}`,
    `/projects/${projectId}/requirements?status=failed`,
    `/projects/${projectId}/tests`,
    `/projects/${projectId}/sprints`,
    `/sprints/${sprint.id}`,
    `/requirements/${store.requirements[0].id}`,
    `/tests/${store.testCases[0].id}`,
    `/runs/${store.runs[0].id}`,
  ];
  for (const path of pages) {
    assert.equal((await request(app).get(path)).status, 200, path);
  }
});
