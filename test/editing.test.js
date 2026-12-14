// Editing, archiving, deleting, filtering, copying and reordering:
// FR-02, FR-03, FR-04, FR-06, FR-07, FR-11, FR-12, FR-13.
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

// Project 1
//   epic 2 "Login" (high):     requirement 4 "Log in with e-mail", requirement 5 "Reset password"
//   epic 3 "Transfers" (low):  requirement 6 "Send money"
// Test case 7 "Valid login" with steps 8, 9, 10, covering requirement 4.
// Sprint 11 contains requirements 4 and 6.
async function fullStore() {
  const store = fakeStore();
  const projectId = await store.createProject({ name: 'Mobile banking', description: 'Old description' });
  const login = await store.createEpic(projectId, { title: 'Login', description: '', priority: 'high' });
  const transfers = await store.createEpic(projectId, { title: 'Transfers', description: '', priority: 'low' });
  await store.createRequirement(login, { title: 'Log in with e-mail', description: '', acceptance_criteria: 'Old criteria' });
  await store.createRequirement(login, { title: 'Reset password', description: '', acceptance_criteria: 'x' });
  await store.createRequirement(transfers, { title: 'Send money', description: '', acceptance_criteria: 'x' });
  const testCaseId = await store.createTestCase(projectId, { title: 'Valid login', description: '' });
  await store.addStep(testCaseId, { action: 'Open the app', expected: '' });
  await store.addStep(testCaseId, { action: 'Type the password', expected: '' });
  await store.addStep(testCaseId, { action: 'Press Log in', expected: 'Home page opens' });
  await store.setTestCaseRequirements(testCaseId, [4]);
  const sprintId = await store.createSprint(projectId, { name: 'Sprint 1', goal: '', start_date: null, end_date: null });
  await store.addSprintRequirement(sprintId, 4);
  await store.addSprintRequirement(sprintId, 6);
  return store;
}

// Step actions of test case 7, in their current order.
const stepOrder = async (store) => (await store.listSteps(7)).map((step) => `${step.position}. ${step.action}`);

// ---------- FR-02: edit project ----------

test('editing a project changes its name and description', async () => {
  const store = await fullStore();
  const app = createApp(db, store);

  const r = await postForm(app, '/projects/1/edit', { name: ' Mobile banking 2 ', description: 'New description' });
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/projects/1');
  assert.equal(store.projects[0].name, 'Mobile banking 2');
  assert.equal(store.projects[0].description, 'New description');
});

test('the project settings form is filled with the current values', async () => {
  const page = (await request(createApp(db, await fullStore())).get('/projects/1')).text;
  assert.match(page, /name="name"[^>]*value="Mobile banking"/);
  assert.match(page, />Old description<\/textarea>/);
});

test('editing a project with an empty name is rejected and nothing changes', async () => {
  const store = await fullStore();
  const r = await postForm(createApp(db, store), '/projects/1/edit', { name: '' });
  assert.equal(r.status, 400);
  assert.match(r.text, /Name is required\./);
  assert.equal(store.projects[0].name, 'Mobile banking');
});

// ---------- FR-03: archive project ----------

test('archiving hides the project from the list; restoring brings it back', async () => {
  const store = await fullStore();
  const app = createApp(db, store);
  // The part of the start page above the folded "Archived" section.
  const activeList = async () => (await request(app).get('/projects')).text.split('<details class="archived">')[0];

  assert.match(await activeList(), /Mobile banking/);

  const archive = await request(app).post('/projects/1/archive');
  assert.equal(archive.status, 303);
  assert.equal(archive.headers.location, '/projects');
  assert.equal(store.projects[0].archived, true);
  assert.doesNotMatch(await activeList(), /Mobile banking/);

  // Still listed under "Archived", still reachable, and marked as archived.
  const list = (await request(app).get('/projects')).text;
  assert.match(list, /<summary>Archived \(1\)<\/summary>/);
  assert.match(list.split('<details class="archived">')[1], /Mobile banking/);
  const page = await request(app).get('/projects/1');
  assert.equal(page.status, 200);
  assert.match(page.text, /This project is archived/);

  const restore = await request(app).post('/projects/1/restore');
  assert.equal(restore.status, 303);
  assert.equal(store.projects[0].archived, false);
  assert.match(await activeList(), /Mobile banking/);
});

test('archiving deletes nothing', async () => {
  const store = await fullStore();
  await request(createApp(db, store)).post('/projects/1/archive');
  assert.equal(store.epics.length, 2);
  assert.equal(store.requirements.length, 3);
  assert.equal(store.testCases.length, 1);
});

// ---------- FR-04: edit and delete epics ----------

test('editing an epic changes its fields, and its priority changes its place', async () => {
  const store = await fullStore();
  const app = createApp(db, store);
  const order = async () => {
    const page = (await request(app).get('/projects/1')).text;
    return page.indexOf('<h2>Login</h2>') < page.indexOf('<h2>Money transfers</h2>') ? 'Login first' : 'Transfers first';
  };

  await postForm(app, '/epics/3/edit', { title: 'Money transfers', description: 'Send and receive', priority: 'low' });
  assert.deepEqual(store.epics[1], { id: 3, project_id: 1, title: 'Money transfers', description: 'Send and receive', priority: 'low' });
  assert.equal(await order(), 'Login first');

  // Make Login low and Money transfers high: the order on the page flips.
  await postForm(app, '/epics/2/edit', { title: 'Login', priority: 'low' });
  const r = await postForm(app, '/epics/3/edit', { title: 'Money transfers', priority: 'high' });
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/projects/1#epic-3');
  assert.equal(await order(), 'Transfers first');
});

test('editing an epic with a bad priority is rejected and nothing changes', async () => {
  const store = await fullStore();
  const r = await postForm(createApp(db, store), '/epics/2/edit', { title: 'Login', priority: 'urgent' });
  assert.equal(r.status, 400);
  assert.equal(store.epics[0].priority, 'high');
});

test('deleting an epic removes it together with its requirements', async () => {
  const store = await fullStore();
  const app = createApp(db, store);

  const r = await request(app).post('/epics/2/delete');
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/projects/1');
  assert.deepEqual(store.epics.map((e) => e.title), ['Transfers']);
  assert.deepEqual(store.requirements.map((req) => req.title), ['Send money']);

  // What pointed at the deleted requirements is gone too; the rest is intact.
  assert.deepEqual(store.links, []);
  assert.deepEqual(store.sprintRequirements, [{ sprint_id: 11, requirement_id: 6 }]);
  assert.equal((await request(app).get('/requirements/4')).status, 404);
  assert.equal((await request(app).get('/projects/1')).status, 200);
});

// ---------- FR-06: edit requirement ----------

test('editing a requirement changes its title, description and criteria', async () => {
  const store = await fullStore();
  const app = createApp(db, store);

  const r = await postForm(app, '/requirements/4/edit', {
    title: 'Log in with e-mail and password',
    description: 'For returning customers',
    acceptance_criteria: 'New criteria',
  });
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/requirements/4');

  const page = (await request(app).get('/requirements/4')).text;
  assert.match(page, /<h1>Log in with e-mail and password<\/h1>/);
  assert.match(page, /For returning customers/);
  assert.match(page, /New criteria/);
});

test('editing a requirement without criteria is rejected and nothing changes', async () => {
  const store = await fullStore();
  const r = await postForm(createApp(db, store), '/requirements/4/edit', { title: 'x', acceptance_criteria: '' });
  assert.equal(r.status, 400);
  assert.match(r.text, /Acceptance criteria is required\./);
  assert.equal(store.requirements[0].acceptance_criteria, 'Old criteria');
});

// ---------- FR-07: filter requirements ----------

// Titles in the table of the requirements page for the given query string.
async function filtered(app, query) {
  const page = (await request(app).get(`/projects/1/requirements${query}`)).text;
  return [...page.matchAll(/<td><a class="list-title" href="\/requirements\/\d+">([^<]+)</g)].map((m) => m[1]);
}

test('without filters the list shows every requirement of the project', async () => {
  const app = createApp(db, await fullStore());
  assert.deepEqual(await filtered(app, ''), ['Log in with e-mail', 'Reset password', 'Send money']);
});

test('requirements can be filtered by epic, by status and by sprint', async () => {
  const app = createApp(db, await fullStore());
  assert.deepEqual(await filtered(app, '?epic=2'), ['Log in with e-mail', 'Reset password']);
  assert.deepEqual(await filtered(app, '?status=waiting'), ['Log in with e-mail']); // has a test, never run
  assert.deepEqual(await filtered(app, '?status=no_tests'), ['Reset password', 'Send money']);
  assert.deepEqual(await filtered(app, '?sprint=11'), ['Log in with e-mail', 'Send money']);
});

test('filters combine, and the form remembers what was chosen', async () => {
  const app = createApp(db, await fullStore());
  assert.deepEqual(await filtered(app, '?epic=2&sprint=11'), ['Log in with e-mail']);
  assert.deepEqual(await filtered(app, '?epic=3&status=waiting'), []);

  const page = (await request(app).get('/projects/1/requirements?epic=2&status=waiting')).text;
  assert.match(page, /<option value="2" selected>Login</);
  assert.match(page, /<option value="waiting" selected>Waiting for tests</);
  assert.match(page, /Showing 1 of 3/);
});

test('the status filter follows the test runs', async () => {
  const store = await fullStore();
  const app = createApp(db, store);
  assert.deepEqual(await filtered(app, '?status=failed'), []);

  const run = await request(app).post('/tests/7/runs');
  await postForm(app, `${run.headers.location}/steps/${store.stepResults[0].id}`, { result: 'fail' });
  assert.deepEqual(await filtered(app, '?status=failed'), ['Log in with e-mail']);
});

test('invalid filter values are ignored', async () => {
  const app = createApp(db, await fullStore());
  assert.equal((await filtered(app, '?epic=abc&status=done&sprint=-1')).length, 3);
  assert.equal((await request(app).get('/projects/99/requirements')).status, 404);
});

// ---------- FR-12: edit test case ----------

test('editing a test case changes its title and description', async () => {
  const store = await fullStore();
  const r = await postForm(createApp(db, store), '/tests/7/edit', { title: 'Valid login (e-mail)', description: 'Happy path' });
  assert.equal(r.status, 303);
  assert.equal(store.testCases[0].title, 'Valid login (e-mail)');
  assert.equal(store.testCases[0].description, 'Happy path');
});

test('editing a test case without a title is rejected and nothing changes', async () => {
  const store = await fullStore();
  const r = await postForm(createApp(db, store), '/tests/7/edit', { title: '' });
  assert.equal(r.status, 400);
  assert.equal(store.testCases[0].title, 'Valid login');
});

// ---------- FR-13: copy test case ----------

test('copying a test case copies its steps and its requirement links, not its runs', async () => {
  const store = await fullStore();
  const app = createApp(db, store);
  await request(app).post('/tests/7/runs'); // the original has one run

  const r = await request(app).post('/tests/7/copy');
  assert.equal(r.status, 303);
  const copyId = Number(r.headers.location.split('/').pop());
  assert.notEqual(copyId, 7);

  const copy = (await request(app).get(`/tests/${copyId}`)).text;
  assert.match(copy, /<h1>Copy of Valid login<\/h1>/);
  assert.deepEqual((await store.listSteps(copyId)).map((s) => s.action), ['Open the app', 'Type the password', 'Press Log in']);
  assert.deepEqual(await store.listLinkedRequirementIds(copyId), [4]);
  assert.doesNotMatch(copy, /Run #/); // never run
});

test('the copy is independent: changing it leaves the original alone', async () => {
  const store = await fullStore();
  const app = createApp(db, store);
  const copyId = Number((await request(app).post('/tests/7/copy')).headers.location.split('/').pop());

  await postForm(app, `/tests/${copyId}/steps`, { action: 'Extra step only in the copy' });
  await postForm(app, `/tests/${copyId}/requirements`, {});

  assert.equal((await store.listSteps(7)).length, 3);
  assert.deepEqual(await store.listLinkedRequirementIds(7), [4]);
});

// ---------- FR-11: reorder and delete steps ----------

test('a step can be moved up and down', async () => {
  const store = await fullStore();
  const app = createApp(db, store);

  const up = await postForm(app, '/tests/7/steps/10/move', { direction: 'up' });
  assert.equal(up.status, 303);
  assert.deepEqual(await stepOrder(store), ['1. Open the app', '2. Press Log in', '3. Type the password']);

  await postForm(app, '/tests/7/steps/8/move', { direction: 'down' });
  assert.deepEqual(await stepOrder(store), ['1. Press Log in', '2. Open the app', '3. Type the password']);
});

test('moving the first step up or the last step down changes nothing', async () => {
  const store = await fullStore();
  const app = createApp(db, store);
  await postForm(app, '/tests/7/steps/8/move', { direction: 'up' });
  await postForm(app, '/tests/7/steps/10/move', { direction: 'down' });
  assert.deepEqual(await stepOrder(store), ['1. Open the app', '2. Type the password', '3. Press Log in']);
});

test('deleting a step closes the gap in the numbering', async () => {
  const store = await fullStore();
  const app = createApp(db, store);

  const r = await request(app).post('/tests/7/steps/9/delete');
  assert.equal(r.status, 303);
  assert.deepEqual(await stepOrder(store), ['1. Open the app', '2. Press Log in']);
});

test('a run that already started keeps its steps when the test case is changed', async () => {
  const store = await fullStore();
  const app = createApp(db, store);
  const run = await request(app).post('/tests/7/runs');

  await request(app).post('/tests/7/steps/9/delete');
  await postForm(app, '/tests/7/steps/10/move', { direction: 'up' });

  const page = (await request(app).get(run.headers.location)).text;
  assert.match(page, /0 of 3 steps done/);
  assert.match(page, /Type the password/);
});

test('the page offers no "up" on the first step and no "down" on the last', async () => {
  const page = (await request(createApp(db, await fullStore())).get('/tests/7')).text;
  assert.match(page, /aria-label="Move step 1 up" disabled/);
  assert.match(page, /aria-label="Move step 3 down" disabled/);
  assert.doesNotMatch(page, /aria-label="Move step 2 (up|down)" disabled/);
});

// ---------- Not found ----------

test('editing things that do not exist gives the 404 page', async () => {
  const app = createApp(db, await fullStore());
  const posts = [
    '/projects/99/edit', '/projects/99/archive', '/projects/99/restore',
    '/epics/99/edit', '/epics/99/delete', '/requirements/99/edit',
    '/tests/99/edit', '/tests/99/copy', '/tests/99/steps/8/move', '/tests/99/steps/8/delete',
    '/tests/7/steps/abc/move', '/tests/7/steps/abc/delete',
  ];
  for (const path of posts) {
    assert.equal((await postForm(app, path, { name: 'x', title: 'x' })).status, 404, path);
  }
});
