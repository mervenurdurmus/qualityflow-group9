const { test } = require('node:test');
const assert = require('node:assert/strict');
const createStore = require('../src/store');

// A fake of src/db.js: records every query and answers with the given rows.
// These tests need no PostgreSQL; they check what the store sends to it.
function fakeDb(rows = []) {
  const queries = [];
  return {
    queries,
    query: async (sql, params) => {
      queries.push({ sql, params });
      return { rows };
    },
  };
}

test('createProject sends the values as parameters and returns the new id', async () => {
  const db = fakeDb([{ id: 7 }]);
  const id = await createStore(db).createProject({ name: 'Mobile banking', description: 'New app' });

  assert.equal(id, 7);
  assert.equal(db.queries.length, 1);
  assert.match(db.queries[0].sql, /INSERT INTO projects/);
  assert.deepEqual(db.queries[0].params, ['Mobile banking', 'New app']);
});

test('user text never becomes part of the SQL (no SQL injection)', async () => {
  const db = fakeDb([{ id: 1 }]);
  const store = createStore(db);
  const attack = "x'); DROP TABLE projects; --";

  await store.createProject({ name: attack, description: attack });
  await store.createEpic(1, { title: attack, description: attack, priority: 'high' });
  await store.createRequirement(1, { title: attack, description: attack, acceptance_criteria: attack });

  for (const { sql, params } of db.queries) {
    assert.doesNotMatch(sql, /DROP TABLE/);
    assert.ok(params.includes(attack));
  }
});

test('getProject returns the row, or null when there is none', async () => {
  const found = await createStore(fakeDb([{ id: 3, name: 'Shop' }])).getProject(3);
  assert.deepEqual(found, { id: 3, name: 'Shop' });

  const missing = await createStore(fakeDb([])).getProject(99);
  assert.equal(missing, null);
});

test('listProjects leaves archived projects out', async () => {
  const db = fakeDb([]);
  await createStore(db).listProjects();
  assert.match(db.queries[0].sql, /WHERE NOT archived/);
});

test('createEpic stores the epic under its project', async () => {
  const db = fakeDb([{ id: 5 }]);
  const id = await createStore(db).createEpic(2, { title: 'Login', description: '', priority: 'high' });

  assert.equal(id, 5);
  assert.deepEqual(db.queries[0].params, [2, 'Login', '', 'high']);
});

test('listEpics and listRequirements ask only for the given project', async () => {
  const db = fakeDb([]);
  const store = createStore(db);
  await store.listEpics(4);
  await store.listRequirements(4);

  assert.match(db.queries[0].sql, /WHERE project_id = \$1/);
  assert.match(db.queries[1].sql, /WHERE e\.project_id = \$1/);
  assert.deepEqual(db.queries.map((q) => q.params), [[4], [4]]);
});

test('createRequirement stores the requirement under its epic', async () => {
  const db = fakeDb([{ id: 9 }]);
  const id = await createStore(db).createRequirement(5, {
    title: 'Log in with e-mail',
    description: '',
    acceptance_criteria: 'Valid password opens the home page',
  });

  assert.equal(id, 9);
  assert.deepEqual(db.queries[0].params, [5, 'Log in with e-mail', '', 'Valid password opens the home page']);
});

test('getRequirement and getEpic look up by id', async () => {
  const db = fakeDb([]);
  const store = createStore(db);

  assert.equal(await store.getRequirement(11), null);
  assert.equal(await store.getEpic(12), null);
  assert.deepEqual(db.queries.map((q) => q.params), [[11], [12]]);
});
