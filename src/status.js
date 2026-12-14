// Core rules of QualityFlow, written as pure functions: they take plain values
// and return plain values, with no database and no HTTP. That makes them easy
// to test (test/status.test.js) and easy to explain.
//
// Nothing here is stored. Statuses are worked out from the step results every
// time a page is shown, so the board can never disagree with the test runs.
//
//   step results  ->  test result  ->  requirement status

// ---------- Test result ----------

// stepResults: one entry per step of a run: 'pass', 'fail' or null (not executed yet).
//
//   any step failed            -> 'fail'
//   every step passed          -> 'pass'
//   otherwise (steps left, or
//   the test was never run)    -> 'not_run'
function testResult(stepResults) {
  if (stepResults.includes('fail')) {
    return 'fail';
  }
  if (stepResults.length > 0 && stepResults.every((result) => result === 'pass')) {
    return 'pass';
  }
  return 'not_run';
}

// ---------- Requirement status ----------

// testResults: the result of every test case linked to the requirement.
//
//   no linked tests            -> 'no_tests'
//   any test failed            -> 'failed'
//   every test passed          -> 'verified'
//   otherwise (a test not run) -> 'waiting'
function requirementStatus(testResults) {
  if (testResults.length === 0) {
    return 'no_tests';
  }
  if (testResults.includes('fail')) {
    return 'failed';
  }
  if (testResults.every((result) => result === 'pass')) {
    return 'verified';
  }
  return 'waiting';
}

// Board columns, left to right. label is shown to the user, badge is the CSS class.
const REQUIREMENT_STATUSES = [
  { key: 'no_tests', label: 'No tests', badge: 'badge-none' },
  { key: 'waiting', label: 'Waiting for tests', badge: 'badge-waiting' },
  { key: 'failed', label: 'Failed', badge: 'badge-failed' },
  { key: 'verified', label: 'Verified', badge: 'badge-verified' },
];

const TEST_RESULTS = [
  { key: 'not_run', label: 'Not run', badge: 'badge-none' },
  { key: 'fail', label: 'Failed', badge: 'badge-failed' },
  { key: 'pass', label: 'Passed', badge: 'badge-verified' },
];

// ---------- From database rows to statuses ----------

// rows: the step results of the latest run of every test case, one row per
// step: { test_case_id, result }. A test case that was never run has no rows.
// Returns a Map: test case id -> 'pass' | 'fail' | 'not_run'. Test cases
// without rows are not in the map; resultOf() below treats them as 'not_run'.
function testResultsByTestCase(rows) {
  // First collect the step results of each test case...
  const stepsByTestCase = new Map();
  for (const row of rows) {
    const steps = stepsByTestCase.get(row.test_case_id) ?? [];
    steps.push(row.result);
    stepsByTestCase.set(row.test_case_id, steps);
  }

  // ...then turn each list into one result.
  const results = new Map();
  for (const [testCaseId, steps] of stepsByTestCase) {
    results.set(testCaseId, testResult(steps));
  }
  return results;
}

function resultOf(testResults, testCaseId) {
  return testResults.get(testCaseId) ?? testResult([]);
}

// links: one per (requirement, test case) pair: { requirement_id, test_case_id }.
// Returns a Map: requirement id -> status. A requirement with no links is not
// in the map; statusOf() below treats it as 'no_tests'.
function statusByRequirement(links, testResults) {
  const resultsByRequirement = new Map();
  for (const link of links) {
    const results = resultsByRequirement.get(link.requirement_id) ?? [];
    results.push(resultOf(testResults, link.test_case_id));
    resultsByRequirement.set(link.requirement_id, results);
  }

  const statuses = new Map();
  for (const [requirementId, results] of resultsByRequirement) {
    statuses.set(requirementId, requirementStatus(results));
  }
  return statuses;
}

function statusOf(statuses, requirementId) {
  return statuses.get(requirementId) ?? requirementStatus([]);
}

// Label and badge colour for a status / result key, used by the templates.
function requirementStatusInfo(key) {
  return REQUIREMENT_STATUSES.find((status) => status.key === key);
}

function testResultInfo(key) {
  return TEST_RESULTS.find((result) => result.key === key);
}

// ---------- Filtering the requirement list (FR-07) ----------

// requirements: rows that already have .epic_id, .status and .sprint_ids.
// filters: { epicId, status, sprintId }; a filter that is null is not applied.
// A requirement is kept only when it matches every filter that is set.
function filterRequirements(requirements, { epicId, status, sprintId }) {
  return requirements.filter(
    (requirement) =>
      (epicId === null || requirement.epic_id === epicId) &&
      (status === null || requirement.status === status) &&
      (sprintId === null || requirement.sprint_ids.includes(sprintId)),
  );
}

// Groups requirements into the board columns.
// requirements: rows that already have a .status field.
function boardColumns(requirements) {
  return REQUIREMENT_STATUSES.map((column) => ({
    ...column,
    requirements: requirements.filter((requirement) => requirement.status === column.key),
  }));
}

// ---------- Sprint state ----------

// A sprint only moves forward: planned -> active -> closed.
// Returns the next state, or null when the sprint is already closed.
function nextSprintState(state) {
  if (state === 'planned') {
    return 'active';
  }
  if (state === 'active') {
    return 'closed';
  }
  return null;
}

// ---------- Test steps ----------

// Moves the step with the given id one place up or down and returns the ids
// in their new order. The list is returned unchanged when the step is already
// first (up) or last (down), or when the id is unknown.
function moveStep(stepIds, stepId, direction) {
  const from = stepIds.indexOf(stepId);
  const to = direction === 'up' ? from - 1 : from + 1;
  if (from === -1 || to < 0 || to >= stepIds.length) {
    return stepIds;
  }
  const reordered = [...stepIds];
  reordered.splice(from, 1);
  reordered.splice(to, 0, stepId);
  return reordered;
}

module.exports = {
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
  REQUIREMENT_STATUSES,
  TEST_RESULTS,
};
