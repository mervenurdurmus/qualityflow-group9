const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  testResult,
  requirementStatus,
  testResultsByTestCase,
  statusByRequirement,
  statusOf,
  resultOf,
  requirementStatusInfo,
  testResultInfo,
  filterRequirements,
  boardColumns,
  nextSprintState,
  moveStep,
} = require('../src/status');

// ---------- testResult: steps -> test ----------

test('a test fails when any step fails', () => {
  assert.equal(testResult(['pass', 'fail', 'pass']), 'fail');
  assert.equal(testResult(['fail']), 'fail');
  assert.equal(testResult(['fail', 'fail']), 'fail');
});

test('a test passes only when every step passes', () => {
  assert.equal(testResult(['pass']), 'pass');
  assert.equal(testResult(['pass', 'pass', 'pass']), 'pass');
});

test('a test with steps still to execute is not run yet', () => {
  assert.equal(testResult([null, null]), 'not_run');
  assert.equal(testResult(['pass', null]), 'not_run');
});

test('a failed step decides the result even if other steps are not executed', () => {
  assert.equal(testResult(['pass', 'fail', null]), 'fail');
  assert.equal(testResult([null, 'fail']), 'fail');
});

test('a test that was never run (no step results) is not run', () => {
  assert.equal(testResult([]), 'not_run');
});

// ---------- requirementStatus: tests -> requirement ----------

test('a requirement with no tests has status no_tests', () => {
  assert.equal(requirementStatus([]), 'no_tests');
});

test('a requirement is verified when all of its tests pass', () => {
  assert.equal(requirementStatus(['pass']), 'verified');
  assert.equal(requirementStatus(['pass', 'pass']), 'verified');
});

test('a requirement is failed when any of its tests fails', () => {
  assert.equal(requirementStatus(['fail']), 'failed');
  assert.equal(requirementStatus(['pass', 'fail']), 'failed');
});

test('a failed test wins over a test that is not run yet', () => {
  assert.equal(requirementStatus(['fail', 'not_run']), 'failed');
  assert.equal(requirementStatus(['not_run', 'pass', 'fail']), 'failed');
});

test('a requirement waits for tests when one is not run and none failed', () => {
  assert.equal(requirementStatus(['not_run']), 'waiting');
  assert.equal(requirementStatus(['pass', 'not_run']), 'waiting');
});

// ---------- Database rows -> statuses ----------

test('testResultsByTestCase derives one result per test case', () => {
  // One row per step of the latest run, in any order.
  const results = testResultsByTestCase([
    { test_case_id: 1, result: 'pass' },
    { test_case_id: 2, result: 'pass' },
    { test_case_id: 1, result: 'pass' },
    { test_case_id: 2, result: 'fail' },
    { test_case_id: 4, result: 'pass' },
    { test_case_id: 4, result: null },
  ]);

  assert.equal(resultOf(results, 1), 'pass');
  assert.equal(resultOf(results, 2), 'fail');
  assert.equal(resultOf(results, 3), 'not_run'); // never run: no rows at all
  assert.equal(resultOf(results, 4), 'not_run'); // run started, a step is left
});

test('every status and result has a label and a badge colour', () => {
  assert.deepEqual(requirementStatusInfo('verified'), { key: 'verified', label: 'Verified', badge: 'badge-verified' });
  assert.deepEqual(requirementStatusInfo('waiting'), { key: 'waiting', label: 'Waiting for tests', badge: 'badge-waiting' });
  assert.deepEqual(testResultInfo('fail'), { key: 'fail', label: 'Failed', badge: 'badge-failed' });
  assert.deepEqual(testResultInfo('not_run'), { key: 'not_run', label: 'Not run', badge: 'badge-none' });
});

test('statusByRequirement combines the results of the linked tests', () => {
  const testResults = new Map([
    [1, 'pass'],
    [2, 'fail'],
    [3, 'not_run'],
  ]);
  const links = [
    { requirement_id: 10, test_case_id: 1 },
    { requirement_id: 20, test_case_id: 1 },
    { requirement_id: 20, test_case_id: 2 },
    { requirement_id: 30, test_case_id: 1 },
    { requirement_id: 30, test_case_id: 3 },
  ];

  const statuses = statusByRequirement(links, testResults);

  assert.equal(statusOf(statuses, 10), 'verified');
  assert.equal(statusOf(statuses, 20), 'failed');
  assert.equal(statusOf(statuses, 30), 'waiting');
  // Requirement 40 has no link at all.
  assert.equal(statusOf(statuses, 40), 'no_tests');
});

test('one test case can decide the status of several requirements', () => {
  const links = [
    { requirement_id: 1, test_case_id: 7 },
    { requirement_id: 2, test_case_id: 7 },
  ];

  const failed = statusByRequirement(links, new Map([[7, 'fail']]));
  assert.equal(statusOf(failed, 1), 'failed');
  assert.equal(statusOf(failed, 2), 'failed');

  const passed = statusByRequirement(links, new Map([[7, 'pass']]));
  assert.equal(statusOf(passed, 1), 'verified');
  assert.equal(statusOf(passed, 2), 'verified');
});

test('a linked test case with no known result counts as not run', () => {
  const statuses = statusByRequirement([{ requirement_id: 1, test_case_id: 99 }], new Map());
  assert.equal(statusOf(statuses, 1), 'waiting');
});

// The demo scenario, step by step, using only the rules.
test('demo flow: fail one step -> failed, rerun with all steps passing -> verified', () => {
  const links = [{ requirement_id: 1, test_case_id: 1 }];
  // results: the step results of the latest run of test case 1.
  const statusAfter = (results) => {
    const rows = results.map((result) => ({ test_case_id: 1, result }));
    return statusOf(statusByRequirement(links, testResultsByTestCase(rows)), 1);
  };

  assert.equal(statusAfter([]), 'waiting'); // test written, never run
  assert.equal(statusAfter([null, null, null]), 'waiting'); // run started
  assert.equal(statusAfter(['pass', 'fail', null]), 'failed'); // one step fails
  assert.equal(statusAfter([null, null, null]), 'waiting'); // new run started
  assert.equal(statusAfter(['pass', 'pass', 'pass']), 'verified'); // all steps pass
});

// ---------- Filtering requirements (FR-07) ----------

const REQUIREMENTS = [
  { id: 1, epic_id: 10, status: 'verified', sprint_ids: [100] },
  { id: 2, epic_id: 10, status: 'failed', sprint_ids: [100, 200] },
  { id: 3, epic_id: 20, status: 'failed', sprint_ids: [] },
  { id: 4, epic_id: 20, status: 'no_tests', sprint_ids: [200] },
];
const NO_FILTER = { epicId: null, status: null, sprintId: null };
const idsOf = (requirements) => requirements.map((requirement) => requirement.id);

test('without filters every requirement is shown', () => {
  assert.deepEqual(idsOf(filterRequirements(REQUIREMENTS, NO_FILTER)), [1, 2, 3, 4]);
});

test('each filter works on its own', () => {
  assert.deepEqual(idsOf(filterRequirements(REQUIREMENTS, { ...NO_FILTER, epicId: 20 })), [3, 4]);
  assert.deepEqual(idsOf(filterRequirements(REQUIREMENTS, { ...NO_FILTER, status: 'failed' })), [2, 3]);
  assert.deepEqual(idsOf(filterRequirements(REQUIREMENTS, { ...NO_FILTER, sprintId: 200 })), [2, 4]);
});

test('several filters together keep only what matches all of them', () => {
  assert.deepEqual(idsOf(filterRequirements(REQUIREMENTS, { epicId: 10, status: 'failed', sprintId: null })), [2]);
  assert.deepEqual(idsOf(filterRequirements(REQUIREMENTS, { epicId: 20, status: 'failed', sprintId: 200 })), []);
});

test('filtering does not change the list it was given', () => {
  filterRequirements(REQUIREMENTS, { ...NO_FILTER, epicId: 20 });
  assert.equal(REQUIREMENTS.length, 4);
});

// ---------- Board ----------

test('boardColumns puts each requirement in the column of its status', () => {
  const columns = boardColumns([
    { id: 1, status: 'verified' },
    { id: 2, status: 'failed' },
    { id: 3, status: 'failed' },
    { id: 4, status: 'no_tests' },
  ]);

  assert.deepEqual(
    columns.map((column) => column.key),
    ['no_tests', 'waiting', 'failed', 'verified'],
  );
  const idsIn = (key) => columns.find((column) => column.key === key).requirements.map((r) => r.id);
  assert.deepEqual(idsIn('no_tests'), [4]);
  assert.deepEqual(idsIn('waiting'), []);
  assert.deepEqual(idsIn('failed'), [2, 3]);
  assert.deepEqual(idsIn('verified'), [1]);
});

// ---------- Sprint state ----------

test('a sprint moves planned -> active -> closed and then stops', () => {
  assert.equal(nextSprintState('planned'), 'active');
  assert.equal(nextSprintState('active'), 'closed');
  assert.equal(nextSprintState('closed'), null);
});

// ---------- Step order ----------

test('moveStep moves a step one place up or down', () => {
  assert.deepEqual(moveStep([1, 2, 3], 2, 'up'), [2, 1, 3]);
  assert.deepEqual(moveStep([1, 2, 3], 2, 'down'), [1, 3, 2]);
});

test('moveStep leaves the order alone at the edges and for unknown ids', () => {
  assert.deepEqual(moveStep([1, 2, 3], 1, 'up'), [1, 2, 3]);
  assert.deepEqual(moveStep([1, 2, 3], 3, 'down'), [1, 2, 3]);
  assert.deepEqual(moveStep([1, 2, 3], 9, 'up'), [1, 2, 3]);
});

test('moveStep does not change the list it was given', () => {
  const original = [1, 2, 3];
  moveStep(original, 3, 'up');
  assert.deepEqual(original, [1, 2, 3]);
});
