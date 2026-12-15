const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const createApp = require('../app');
const fakeStore = require('./helpers/fake-store');

const db = { ping: async () => {} };

function postForm(app, path, fields) {
  return request(app).post(path).type('form').send(fields);
}

async function storeWithEpic() {
  const store = fakeStore();
  const projectId = await store.createProject({ name: 'Mobile banking', description: '' });
  await store.createEpic(projectId, { title: 'Login', description: '', priority: 'high' });
  return store;
}

test('the start page shows the app name, its purpose and the way to a new project', async () => {
  const r = await request(createApp(db, fakeStore())).get('/projects');
  assert.equal(r.status, 200);
  assert.match(r.text, /<h1 class="wordmark wordmark-hero">\s*QualityFlow/);
  assert.match(r.text, /Requirements, sprints and tests in one traceable flow\./);
  assert.match(r.text, /<a class="button" href="\/projects\/new">New project<\/a>/);
  assert.match(r.text, /No projects yet/);
  assert.doesNotMatch(r.text, /class="topbar"/);
});

async function storeWithOneTest() {
  const store = fakeStore();
  const projectId = await store.createProject({ name: 'Mobile banking', description: 'New app' });
  const epicId = await store.createEpic(projectId, { title: 'Login', description: '', priority: 'high' });
  const first = await store.createRequirement(epicId, { title: 'Log in with e-mail', description: '', acceptance_criteria: 'x' });
  await store.createRequirement(epicId, { title: 'Reset password', description: '', acceptance_criteria: 'x' });
  const testCaseId = await store.createTestCase(projectId, { title: 'Valid login', description: '' });
  await store.addStep(testCaseId, { action: 'Press Log in', expected: '' });
  await store.setTestCaseRequirements(testCaseId, [first]);
  return store;
}

const barBlocks = (html) => [...html.matchAll(/class="seg seg-([a-z_]+)" title=/g)].map((match) => match[1]);

test('each project row counts its requirements and draws one block per requirement', async () => {
  const store = await storeWithOneTest();
  const r = await request(createApp(db, store)).get('/projects');

  assert.match(r.text, /Mobile banking/);
  assert.match(r.text, /2 requirements/);
  assert.deepEqual(barBlocks(r.text), ['waiting', 'no_tests']);
  assert.match(r.text, /1 waiting for tests · 1 no tests/);
});

test('the list address returns only the list, and follows the test runs', async () => {
  const store = await storeWithOneTest();
  const app = createApp(db, store);

  const before = await request(app).get('/projects/list');
  assert.equal(before.status, 200);
  assert.doesNotMatch(before.text, /<html|<body|wordmark/);
  assert.deepEqual(barBlocks(before.text), ['waiting', 'no_tests']);

  const runId = await store.startRun(5);
  const [step] = await store.listStepResults(runId);
  await store.setStepResult(runId, step.id, { result: 'pass', note: '' });

  const after = await request(app).get('/projects/list');
  assert.deepEqual(barBlocks(after.text), ['verified', 'no_tests']);
  assert.match(after.text, /1 verified · 1 no tests/);
});

test('a project without requirements shows an empty bar', async () => {
  const store = fakeStore();
  await store.createProject({ name: 'Empty project', description: '' });

  const r = await request(createApp(db, store)).get('/projects/list');
  assert.match(r.text, /0 requirements/);
  assert.match(r.text, /class="bar bar-empty"/);
  assert.deepEqual(barBlocks(r.text), []);
});

test('the start page loads the refresh script and tells it where the list is', async () => {
  const page = (await request(createApp(db, fakeStore())).get('/projects')).text;
  assert.match(page, /data-refresh-url="\/projects\/list"/);
  assert.match(page, /<script src="\/refresh\.js" defer><\/script>/);
});

test('the new project page shows an empty form', async () => {
  const r = await request(createApp(db, fakeStore())).get('/projects/new');
  assert.equal(r.status, 200);
  assert.match(r.text, /<form class="form" method="post" action="\/projects">/);
  assert.match(r.text, /name="name" value=""/);
});

test('creating a project saves it and redirects to its page', async () => {
  const store = fakeStore();
  const app = createApp(db, store);

  const created = await postForm(app, '/projects', { name: '  Mobile banking ', description: 'New app' });
  assert.equal(created.status, 303);
  assert.equal(created.headers.location, '/projects/1');
  assert.deepEqual(store.projects, [{ id: 1, name: 'Mobile banking', description: 'New app', archived: false }]);

  const list = await request(app).get('/projects');
  assert.match(list.text, /Mobile banking/);
});

test('a project without a name is rejected and nothing is saved', async () => {
  const store = fakeStore();
  const r = await postForm(createApp(db, store), '/projects', { name: '   ' });

  assert.equal(r.status, 400);
  assert.match(r.text, /Name is required\./);
  assert.equal(store.projects.length, 0);
});

test('a rejected project form keeps what was typed', async () => {
  const r = await postForm(createApp(db, fakeStore()), '/projects', { name: '', description: 'Keep this text' });

  assert.equal(r.status, 400);
  assert.match(r.text, />Keep this text<\/textarea>/);
});

test('text typed by a user is shown as text, never as HTML', async () => {
  const store = fakeStore();
  const app = createApp(db, store);
  await postForm(app, '/projects', { name: '<script>alert(1)</script>' });

  const r = await request(app).get('/projects');
  assert.doesNotMatch(r.text, /<script>alert/);
  assert.match(r.text, /&lt;script&gt;alert/);
});

test('project page shows the project and its empty state', async () => {
  const store = fakeStore();
  await store.createProject({ name: 'Mobile banking', description: 'New app' });

  const r = await request(createApp(db, store)).get('/projects/1');
  assert.equal(r.status, 200);
  assert.match(r.text, /Mobile banking/);
  assert.match(r.text, /No epics yet/);
});

test('unknown or malformed project ids give the 404 page', async () => {
  const app = createApp(db, fakeStore());
  for (const path of ['/projects/999', '/projects/abc', '/projects/0', '/projects/1.5']) {
    const r = await request(app).get(path);
    assert.equal(r.status, 404, path);
    assert.match(r.text, /Page not found/);
  }
});

test('creating an epic saves it under the project and redirects back', async () => {
  const store = fakeStore();
  await store.createProject({ name: 'Mobile banking', description: '' });

  const r = await postForm(createApp(db, store), '/projects/1/epics', { title: 'Login', priority: 'high' });
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/projects/1');
  assert.deepEqual(store.epics, [{ id: 2, project_id: 1, title: 'Login', description: '', priority: 'high' }]);
});

test('epics are listed by priority: high, then medium, then low', async () => {
  const store = fakeStore();
  const app = createApp(db, store);
  await store.createProject({ name: 'Mobile banking', description: '' });
  await postForm(app, '/projects/1/epics', { title: 'Dark theme', priority: 'low' });
  await postForm(app, '/projects/1/epics', { title: 'Money transfer', priority: 'medium' });
  await postForm(app, '/projects/1/epics', { title: 'Login', priority: 'high' });

  const page = (await request(app).get('/projects/1')).text;
  const positions = ['Login', 'Money transfer', 'Dark theme'].map((title) => page.indexOf(`<h2>${title}</h2>`));
  assert.ok(positions.every((position) => position !== -1), 'all three epics are on the page');
  assert.deepEqual(positions, positions.toSorted((a, b) => a - b));
});

test('an epic with an unknown priority is rejected and nothing is saved', async () => {
  const store = fakeStore();
  await store.createProject({ name: 'Mobile banking', description: '' });

  const r = await postForm(createApp(db, store), '/projects/1/epics', { title: 'Login', priority: 'urgent' });
  assert.equal(r.status, 400);
  assert.match(r.text, /Priority must be high, medium or low\./);
  assert.equal(store.epics.length, 0);
});

test('an epic cannot be added to a project that does not exist', async () => {
  const store = fakeStore();
  const r = await postForm(createApp(db, store), '/projects/5/epics', { title: 'Login', priority: 'high' });
  assert.equal(r.status, 404);
  assert.equal(store.epics.length, 0);
});

test('creating a requirement saves it under the epic and redirects to that epic', async () => {
  const store = await storeWithEpic();
  const app = createApp(db, store);

  const r = await postForm(app, '/epics/2/requirements', {
    title: 'Log in with e-mail',
    acceptance_criteria: 'Valid password opens the home page',
  });
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/projects/1#epic-2');
  assert.deepEqual(store.requirements, [{
    id: 3,
    epic_id: 2,
    title: 'Log in with e-mail',
    description: '',
    acceptance_criteria: 'Valid password opens the home page',
  }]);

  const page = await request(app).get('/projects/1');
  assert.match(page.text, /href="\/requirements\/3">Log in with e-mail</);
});

test('a requirement without acceptance criteria is rejected and nothing is saved', async () => {
  const store = await storeWithEpic();
  const r = await postForm(createApp(db, store), '/epics/2/requirements', { title: 'Log in with e-mail' });

  assert.equal(r.status, 400);
  assert.match(r.text, /Acceptance criteria is required\./);
  assert.match(r.text, /Mobile banking/);
  assert.equal(store.requirements.length, 0);
});

test('a requirement cannot be added to an epic that does not exist', async () => {
  const store = fakeStore();
  const r = await postForm(createApp(db, store), '/epics/7/requirements', { title: 'x', acceptance_criteria: 'y' });
  assert.equal(r.status, 404);
  assert.equal(store.requirements.length, 0);
});

test('requirement page shows its criteria and the way back to the epic', async () => {
  const store = await storeWithEpic();
  await store.createRequirement(2, {
    title: 'Log in with e-mail',
    description: '',
    acceptance_criteria: 'Valid password opens the home page',
  });

  const r = await request(createApp(db, store)).get('/requirements/3');
  assert.equal(r.status, 200);
  assert.match(r.text, /Log in with e-mail/);
  assert.match(r.text, /Valid password opens the home page/);
  assert.match(r.text, /href="\/projects\/1#epic-2">Login</);
});

test('unknown requirement gives the 404 page', async () => {
  const r = await request(createApp(db, fakeStore())).get('/requirements/42');
  assert.equal(r.status, 404);
});

test('the start page offers the demo data until the demo project exists', async () => {
  const store = fakeStore();
  const app = createApp(db, store);

  const before = await request(app).get('/projects');
  assert.match(before.text, /<form method="post" action="\/projects\/demo">/);

  const r = await request(app).post('/projects/demo');
  assert.equal(r.status, 303);
  const projects = await store.listProjects();
  assert.equal(projects.length, 1);
  assert.equal(r.headers.location, `/projects/${projects[0].id}`);

  const after = await request(app).get('/projects');
  assert.doesNotMatch(after.text, /action="\/projects\/demo"/);
});

test('loading the demo data twice creates one demo project', async () => {
  const store = fakeStore();
  const app = createApp(db, store);

  const first = await request(app).post('/projects/demo');
  const second = await request(app).post('/projects/demo');

  assert.equal(second.status, 303);
  assert.equal(second.headers.location, first.headers.location);
  assert.equal((await store.listProjects()).length, 1);
});
