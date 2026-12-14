const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  LIMITS,
  toId,
  readProjectForm,
  readEpicForm,
  readRequirementForm,
  readTestCaseForm,
  readStepForm,
  readRequirementIds,
  readStepResultForm,
  readSprintForm,
  readRequirementFilter,
} = require('../src/forms');
const { PRIORITIES, isPriority, sortByPriority } = require('../src/priority');

// ---------- Ids from the URL ----------

test('toId accepts positive whole numbers', () => {
  assert.equal(toId('1'), 1);
  assert.equal(toId('42'), 42);
  assert.equal(toId('2147483647'), 2147483647);
});

test('toId rejects everything that is not a valid id', () => {
  const invalid = ['0', '-1', '1.5', 'abc', '12abc', '', ' 1', '1; DROP TABLE projects', '2147483648', '9'.repeat(40)];
  for (const value of invalid) {
    assert.equal(toId(value), null, `"${value}" should not be an id`);
  }
});

// ---------- Project form ----------

test('project form trims its fields', () => {
  const { values, error } = readProjectForm({ name: '  Mobile banking  ', description: ' New app \n' });
  assert.equal(error, null);
  assert.deepEqual(values, { name: 'Mobile banking', description: 'New app' });
});

test('project form needs a name', () => {
  assert.equal(readProjectForm({ name: '   ' }).error, 'Name is required.');
  assert.equal(readProjectForm({}).error, 'Name is required.');
  assert.equal(readProjectForm(undefined).error, 'Name is required.'); // request without a body
});

test('project form rejects text that is too long', () => {
  const longName = 'a'.repeat(LIMITS.title + 1);
  assert.match(readProjectForm({ name: longName }).error, /Name must be at most 120 characters/);

  const longText = 'a'.repeat(LIMITS.text + 1);
  assert.match(readProjectForm({ name: 'ok', description: longText }).error, /Description must be at most/);
});

test('a field sent twice arrives as an array and counts as empty', () => {
  assert.equal(readProjectForm({ name: ['a', 'b'] }).error, 'Name is required.');
});

// ---------- Epic form ----------

test('epic form accepts the three priorities', () => {
  for (const priority of ['high', 'medium', 'low']) {
    const { values, error } = readEpicForm({ title: 'Login', priority });
    assert.equal(error, null);
    assert.deepEqual(values, { title: 'Login', description: '', priority });
  }
});

test('epic form rejects a missing or unknown priority', () => {
  assert.equal(readEpicForm({ title: 'Login' }).error, 'Priority must be high, medium or low.');
  assert.equal(readEpicForm({ title: 'Login', priority: 'urgent' }).error, 'Priority must be high, medium or low.');
});

test('epic form needs a title', () => {
  assert.equal(readEpicForm({ priority: 'high' }).error, 'Title is required.');
});

// ---------- Requirement form ----------

test('requirement form keeps the line breaks inside the acceptance criteria', () => {
  const { values, error } = readRequirementForm({
    title: 'Log in with e-mail',
    acceptance_criteria: 'Valid password opens the home page\nWrong password shows an error\n',
  });
  assert.equal(error, null);
  assert.deepEqual(values, {
    title: 'Log in with e-mail',
    description: '',
    acceptance_criteria: 'Valid password opens the home page\nWrong password shows an error',
  });
});

test('requirement form needs a title and acceptance criteria', () => {
  assert.equal(readRequirementForm({ acceptance_criteria: 'x' }).error, 'Title is required.');
  assert.equal(readRequirementForm({ title: 'x' }).error, 'Acceptance criteria is required.');
});

// ---------- Test case and step forms ----------

test('test case form needs a title, the description is optional', () => {
  assert.deepEqual(readTestCaseForm({ title: ' Valid login ' }), {
    values: { title: 'Valid login', description: '' },
    error: null,
  });
  assert.equal(readTestCaseForm({ description: 'x' }).error, 'Title is required.');
});

test('step form needs an action, the expected result is optional', () => {
  assert.deepEqual(readStepForm({ action: ' Press Log in ', expected: ' Home page opens ' }), {
    values: { action: 'Press Log in', expected: 'Home page opens' },
    error: null,
  });
  assert.equal(readStepForm({ action: 'Press Log in' }).error, null);
  assert.equal(readStepForm({ expected: 'x' }).error, 'Action is required.');
});

// ---------- Ticked requirement checkboxes ----------

test('readRequirementIds handles no box, one box and several boxes', () => {
  assert.deepEqual(readRequirementIds({}), []);
  assert.deepEqual(readRequirementIds(undefined), []);
  assert.deepEqual(readRequirementIds({ requirement_ids: '7' }), [7]);
  assert.deepEqual(readRequirementIds({ requirement_ids: ['7', '9'] }), [7, 9]);
});

test('readRequirementIds drops everything that is not an id', () => {
  assert.deepEqual(readRequirementIds({ requirement_ids: ['7', 'abc', '0', '-3', '1 OR 1=1'] }), [7]);
});

// ---------- Pass / Fail of one step ----------

test('step result form accepts pass and fail, with an optional note', () => {
  assert.deepEqual(readStepResultForm({ result: 'pass' }), { values: { result: 'pass', note: '' }, error: null });
  assert.deepEqual(readStepResultForm({ result: 'fail', note: ' Button does nothing ' }), {
    values: { result: 'fail', note: 'Button does nothing' },
    error: null,
  });
});

test('step result form rejects anything other than pass or fail', () => {
  for (const result of ['', 'PASS', 'skipped', 'not_run']) {
    assert.equal(readStepResultForm({ result }).error, 'Choose pass or fail.');
  }
  assert.equal(readStepResultForm({}).error, 'Choose pass or fail.');
});

// ---------- Sprint form ----------

test('sprint form needs a name; goal and dates are optional', () => {
  assert.deepEqual(readSprintForm({ name: ' Sprint 1 ' }), {
    values: { name: 'Sprint 1', goal: '', start_date: null, end_date: null },
    error: null,
  });
  assert.equal(readSprintForm({ goal: 'x' }).error, 'Name is required.');
});

test('sprint form accepts real dates and keeps them as text', () => {
  const { values, error } = readSprintForm({ name: 'S', start_date: '2026-12-01', end_date: '2026-12-14' });
  assert.equal(error, null);
  assert.equal(values.start_date, '2026-12-01');
  assert.equal(values.end_date, '2026-12-14');

  // The same day for start and end is fine, and so is a leap day.
  assert.equal(readSprintForm({ name: 'S', start_date: '2028-02-29', end_date: '2028-02-29' }).error, null);
});

test('sprint form rejects dates that are malformed or do not exist', () => {
  for (const bad of ['14.12.2026', '2026-13-01', '2026-02-31', '2027-02-29', '1999-01-01', 'tomorrow', "2026-12-01'; --"]) {
    assert.equal(readSprintForm({ name: 'S', start_date: bad }).error, 'Start date must be a valid date.', bad);
  }
  assert.equal(readSprintForm({ name: 'S', end_date: '2026-00-10' }).error, 'End date must be a valid date.');
});

test('sprint form rejects an end date before the start date', () => {
  const { error } = readSprintForm({ name: 'S', start_date: '2026-12-14', end_date: '2026-12-01' });
  assert.equal(error, 'End date cannot be before the start date.');
});

// ---------- Requirement filters from the address ----------

test('filters are read from the query string', () => {
  assert.deepEqual(readRequirementFilter({ epic: '3', status: 'failed', sprint: '2' }), {
    epicId: 3,
    status: 'failed',
    sprintId: 2,
  });
});

test('a missing, empty or invalid filter means "do not filter"', () => {
  const none = { epicId: null, status: null, sprintId: null };
  assert.deepEqual(readRequirementFilter({}), none);
  assert.deepEqual(readRequirementFilter(undefined), none);
  assert.deepEqual(readRequirementFilter({ epic: '', status: '', sprint: '' }), none);
  assert.deepEqual(readRequirementFilter({ epic: 'abc', status: 'done', sprint: '1 OR 1=1' }), none);
  assert.deepEqual(readRequirementFilter({ epic: ['1', '2'], status: ['failed'] }), none); // sent twice
});

// ---------- Priorities ----------

test('isPriority knows only the listed priorities', () => {
  assert.deepEqual(PRIORITIES.map((p) => p.value), ['high', 'medium', 'low']);
  assert.equal(isPriority('high'), true);
  assert.equal(isPriority('HIGH'), false);
  assert.equal(isPriority(''), false);
});

test('sortByPriority puts high first and keeps creation order inside a priority', () => {
  const epics = [
    { id: 1, priority: 'low' },
    { id: 2, priority: 'high' },
    { id: 3, priority: 'medium' },
    { id: 4, priority: 'high' },
  ];
  assert.deepEqual(sortByPriority(epics).map((e) => e.id), [2, 4, 3, 1]);
});

test('sortByPriority does not change the list it was given', () => {
  const epics = [{ id: 1, priority: 'low' }, { id: 2, priority: 'high' }];
  sortByPriority(epics);
  assert.deepEqual(epics.map((e) => e.id), [1, 2]);
});
