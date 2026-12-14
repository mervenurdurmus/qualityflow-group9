const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const createApp = require('../app');

const db = { ping: async () => {} };

// A store that keeps everything in arrays instead of PostgreSQL. It has the
// same functions as src/store.js, so the routes cannot tell the difference.
function fakeStore() {
  const projects = [];
  const epics = [];
  const requirements = [];
  let nextId = 1;

  return {
    projects,
    epics,
    requirements,

    listProjects: async () => projects,
    getProject: async (id) => projects.find((p) => p.id === id) ?? null,
    createProject: async (values) => {
      const id = nextId++;
      projects.push({ id, ...values });
      return id;
    },

    listEpics: async (projectId) => epics.filter((e) => e.project_id === projectId),
    getEpic: async (id) => epics.find((e) => e.id === id) ?? null,
    createEpic: async (projectId, values) => {
      const id = nextId++;
      epics.push({ id, project_id: projectId, ...values });
      return id;
    },

    listRequirements: async (projectId) =>
      requirements.filter((r) => epics.some((e) => e.id === r.epic_id && e.project_id === projectId)),
    getRequirement: async (id) => {
      const requirement = requirements.find((r) => r.id === id);
      if (!requirement) return null;
      const epic = epics.find((e) => e.id === requirement.epic_id);
      const project = projects.find((p) => p.id === epic.project_id);
      return { ...requirement, epic_title: epic.title, project_id: project.id, project_name: project.name };
    },
    createRequirement: async (epicId, values) => {
      const id = nextId++;
      requirements.push({ id, epic_id: epicId, ...values });
      return id;
    },
  };
}

// Sends a form the way a browser does.
function postForm(app, path, fields) {
  return request(app).post(path).type('form').send(fields);
}

// A store that already has one project (id 1) with one epic (id 2).
async function storeWithEpic() {
  const store = fakeStore();
  const projectId = await store.createProject({ name: 'Mobile banking', description: '' });
  await store.createEpic(projectId, { title: 'Login', description: '', priority: 'high' });
  return store;
}

// ---------- FR-01: create project ----------

test('projects page says so when there are no projects', async () => {
  const r = await request(createApp(db, fakeStore())).get('/projects');
  assert.equal(r.status, 200);
  assert.match(r.text, /No projects yet/);
});

test('creating a project saves it and redirects to its page', async () => {
  const store = fakeStore();
  const app = createApp(db, store);

  const created = await postForm(app, '/projects', { name: '  Mobile banking ', description: 'New app' });
  assert.equal(created.status, 303);
  assert.equal(created.headers.location, '/projects/1');
  assert.deepEqual(store.projects, [{ id: 1, name: 'Mobile banking', description: 'New app' }]);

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

test('text typed by a user is shown as text, never as HTML', async () => {
  const store = fakeStore();
  const app = createApp(db, store);
  await postForm(app, '/projects', { name: '<script>alert(1)</script>' });

  const r = await request(app).get('/projects');
  assert.doesNotMatch(r.text, /<script>alert/);
  assert.match(r.text, /&lt;script&gt;alert/);
});

// ---------- Project page ----------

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

// ---------- FR-04: epics with a priority ----------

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

// ---------- FR-05: requirements under an epic ----------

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
  assert.match(r.text, /Mobile banking/); // the project page is shown again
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
