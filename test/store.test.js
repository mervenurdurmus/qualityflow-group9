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

test('listProjects returns every project with its archived flag', async () => {
  const rows = [{ id: 2, name: 'B', archived: true }, { id: 1, name: 'A', archived: false }];
  const db = fakeDb(rows);
  assert.deepEqual(await createStore(db).listProjects(), rows);
  assert.match(db.queries[0].sql, /SELECT id, name, description, archived FROM projects/);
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

// ---------- Test cases, steps and links ----------

test('createTestCase stores the test case under its project', async () => {
  const db = fakeDb([{ id: 6 }]);
  const id = await createStore(db).createTestCase(2, { title: 'Valid login', description: '' });

  assert.equal(id, 6);
  assert.match(db.queries[0].sql, /INSERT INTO test_cases/);
  assert.deepEqual(db.queries[0].params, [2, 'Valid login', '']);
});

test('addStep lets the database work out the next position', async () => {
  const db = fakeDb([]);
  await createStore(db).addStep(6, { action: 'Press Log in', expected: 'Home page opens' });

  assert.match(db.queries[0].sql, /COALESCE\(MAX\(position\), 0\) \+ 1/);
  assert.deepEqual(db.queries[0].params, [6, 'Press Log in', 'Home page opens']);
});

test('listSteps returns the steps in order', async () => {
  const db = fakeDb([]);
  await createStore(db).listSteps(6);
  assert.match(db.queries[0].sql, /ORDER BY position/);
  assert.deepEqual(db.queries[0].params, [6]);
});

test('listLinkedRequirementIds returns plain ids', async () => {
  const db = fakeDb([{ requirement_id: 3 }, { requirement_id: 4 }]);
  assert.deepEqual(await createStore(db).listLinkedRequirementIds(6), [3, 4]);
});

test('setTestCaseRequirements removes the unticked links, then adds the missing ones', async () => {
  const db = fakeDb([]);
  await createStore(db).setTestCaseRequirements(6, [3, 4]);

  assert.equal(db.queries.length, 2);
  assert.match(db.queries[0].sql, /DELETE FROM test_case_requirements/);
  assert.match(db.queries[1].sql, /INSERT INTO test_case_requirements/);
  // Only requirements of the test case's own project can be linked.
  assert.match(db.queries[1].sql, /JOIN epics e ON e\.project_id = t\.project_id/);
  assert.deepEqual(db.queries.map((q) => q.params), [[6, [3, 4]], [6, [3, 4]]]);
});

test('test case lookups ask for the given id', async () => {
  const db = fakeDb([]);
  const store = createStore(db);

  assert.equal(await store.getTestCase(6), null);
  assert.deepEqual(await store.listTestCases(2), []);
  assert.deepEqual(await store.listTestCasesOfRequirement(3), []);
  assert.deepEqual(db.queries.map((q) => q.params), [[6], [2], [3]]);
});

// ---------- Test runs ----------

test('startRun creates the run and copies the steps of the test case into it', async () => {
  const db = fakeDb([{ id: 8 }]);
  const runId = await createStore(db).startRun(6);

  assert.equal(runId, 8);
  assert.match(db.queries[0].sql, /INSERT INTO test_runs/);
  assert.deepEqual(db.queries[0].params, [6]);
  assert.match(db.queries[1].sql, /INSERT INTO step_results[\s\S]*FROM test_steps/);
  assert.deepEqual(db.queries[1].params, [8, 6]); // into run 8, from test case 6
});

test('setStepResult only touches a step of the given run', async () => {
  const db = fakeDb([{ id: 31 }]);
  const saved = await createStore(db).setStepResult(8, 31, { result: 'fail', note: 'Button does nothing' });

  assert.equal(saved, true);
  assert.match(db.queries[0].sql, /WHERE run_id = \$1 AND id = \$2/);
  assert.deepEqual(db.queries[0].params, [8, 31, 'fail', 'Button does nothing']);
});

test('setStepResult says false when the step is not part of the run', async () => {
  const saved = await createStore(fakeDb([])).setStepResult(8, 999, { result: 'pass', note: '' });
  assert.equal(saved, false);
});

test('listLatestStepResults reads only the newest run of each test case', async () => {
  const db = fakeDb([]);
  await createStore(db).listLatestStepResults(2);

  assert.match(db.queries[0].sql, /SELECT MAX\(id\) FROM test_runs WHERE test_case_id = r\.test_case_id/);
  assert.deepEqual(db.queries[0].params, [2]);
});

test('run lookups ask for the given id', async () => {
  const db = fakeDb([]);
  const store = createStore(db);

  assert.equal(await store.getRun(8), null);
  assert.deepEqual(await store.listStepResults(8), []);
  assert.deepEqual(await store.listRuns(6), []);
  assert.deepEqual(await store.listRunStepResults(6), []);
  assert.deepEqual(await store.listLinks(2), []);
  assert.deepEqual(db.queries.map((q) => q.params), [[8], [8], [6], [6], [2]]);
  assert.match(db.queries[2].sql, /ORDER BY id DESC/); // newest run first
});

// ---------- Sprints ----------

test('createSprint stores the sprint under its project, dates may be empty', async () => {
  const db = fakeDb([{ id: 4 }]);
  const id = await createStore(db).createSprint(2, { name: 'Sprint 1', goal: '', start_date: '2026-12-01', end_date: null });

  assert.equal(id, 4);
  assert.match(db.queries[0].sql, /INSERT INTO sprints/);
  assert.deepEqual(db.queries[0].params, [2, 'Sprint 1', '', '2026-12-01', null]);
});

test('sprint dates are read as plain text', async () => {
  const db = fakeDb([]);
  const store = createStore(db);
  await store.getSprint(4);
  await store.listSprints(2);

  for (const { sql } of db.queries) {
    assert.match(sql, /to_char\(s\.start_date, 'YYYY-MM-DD'\) AS start_date/);
  }
  assert.deepEqual(db.queries.map((q) => q.params), [[4], [2]]);
});

test('setSprintState changes only the given sprint', async () => {
  const db = fakeDb([]);
  await createStore(db).setSprintState(4, 'active');
  assert.match(db.queries[0].sql, /UPDATE sprints SET state = \$2 WHERE id = \$1/);
  assert.deepEqual(db.queries[0].params, [4, 'active']);
});

test('addSprintRequirement only accepts a requirement of the sprint\'s own project', async () => {
  const db = fakeDb([]);
  await createStore(db).addSprintRequirement(4, 3);

  assert.match(db.queries[0].sql, /JOIN epics e ON e\.project_id = s\.project_id/);
  assert.match(db.queries[0].sql, /ON CONFLICT DO NOTHING/);
  assert.deepEqual(db.queries[0].params, [4, 3]);
});

test('removeSprintRequirement deletes the link, not the requirement', async () => {
  const db = fakeDb([]);
  const store = createStore(db);
  await store.removeSprintRequirement(4, 3);
  await store.listSprintRequirements(4);

  assert.match(db.queries[0].sql, /DELETE FROM sprint_requirements WHERE sprint_id = \$1 AND requirement_id = \$2/);
  assert.deepEqual(db.queries.map((q) => q.params), [[4, 3], [4]]);
});

// ---------- Editing, archiving, deleting, copying, reordering ----------

test('update functions change only the row with the given id', async () => {
  const db = fakeDb([]);
  const store = createStore(db);
  await store.updateProject(1, { name: 'N', description: 'D' });
  await store.updateEpic(2, { title: 'T', description: 'D', priority: 'low' });
  await store.updateRequirement(3, { title: 'T', description: 'D', acceptance_criteria: 'A' });
  await store.updateTestCase(4, { title: 'T', description: 'D' });

  for (const { sql } of db.queries) {
    assert.match(sql, /^\s*UPDATE [a-z_]+\s+SET [\s\S]*WHERE id = \$1$/);
  }
  assert.deepEqual(db.queries.map((q) => q.params), [
    [1, 'N', 'D'],
    [2, 'T', 'D', 'low'],
    [3, 'T', 'D', 'A'],
    [4, 'T', 'D'],
  ]);
});

test('archiving flips a flag and deletes nothing', async () => {
  const db = fakeDb([]);
  const store = createStore(db);
  await store.setProjectArchived(1, true);
  await store.setProjectArchived(1, false);

  assert.match(db.queries[0].sql, /UPDATE projects SET archived = \$2 WHERE id = \$1/);
  assert.deepEqual(db.queries.map((q) => q.params), [[1, true], [1, false]]);
});

test('deleteEpic deletes the epic row (the database cascades to its requirements)', async () => {
  const db = fakeDb([]);
  await createStore(db).deleteEpic(2);
  assert.deepEqual(db.queries, [{ sql: 'DELETE FROM epics WHERE id = $1', params: [2] }]);
});

test('copyTestCase copies the test case, then its steps, then its links', async () => {
  const db = fakeDb([{ id: 9 }]);
  const copyId = await createStore(db).copyTestCase(4, 120);

  assert.equal(copyId, 9);
  assert.match(db.queries[0].sql, /INSERT INTO test_cases[\s\S]*left\('Copy of ' \|\| title, \$2\)/);
  assert.match(db.queries[1].sql, /INSERT INTO test_steps[\s\S]*FROM test_steps WHERE test_case_id = \$1/);
  assert.match(db.queries[2].sql, /INSERT INTO test_case_requirements[\s\S]*WHERE test_case_id = \$1/);
  assert.deepEqual(db.queries.map((q) => q.params), [[4, 120], [4, 9], [4, 9]]);
});

test('deleteStep and setStepOrder only touch steps of the given test case', async () => {
  const db = fakeDb([]);
  const store = createStore(db);
  await store.deleteStep(4, 11);
  await store.setStepOrder(4, [12, 10]);

  assert.match(db.queries[0].sql, /DELETE FROM test_steps WHERE test_case_id = \$1 AND id = \$2/);
  assert.match(db.queries[1].sql, /WITH ORDINALITY/);
  assert.match(db.queries[1].sql, /s\.test_case_id = \$1/);
  assert.deepEqual(db.queries.map((q) => q.params), [[4, 11], [4, [12, 10]]]);
});

test('listSprintLinks asks for the links of one project', async () => {
  const db = fakeDb([]);
  await createStore(db).listSprintLinks(1);
  assert.match(db.queries[0].sql, /WHERE s\.project_id = \$1/);
  assert.deepEqual(db.queries[0].params, [1]);
});
