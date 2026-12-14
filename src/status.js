function testResult(stepResults) {
  if (stepResults.includes('fail')) {
    return 'fail';
  }
  if (stepResults.length > 0 && stepResults.every((result) => result === 'pass')) {
    return 'pass';
  }
  return 'not_run';
}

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

function testResultsByTestCase(rows) {
  const stepsByTestCase = new Map();
  for (const row of rows) {
    const steps = stepsByTestCase.get(row.test_case_id) ?? [];
    steps.push(row.result);
    stepsByTestCase.set(row.test_case_id, steps);
  }

  const results = new Map();
  for (const [testCaseId, steps] of stepsByTestCase) {
    results.set(testCaseId, testResult(steps));
  }
  return results;
}

function resultOf(testResults, testCaseId) {
  return testResults.get(testCaseId) ?? testResult([]);
}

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

function requirementStatusInfo(key) {
  return REQUIREMENT_STATUSES.find((status) => status.key === key);
}

function testResultInfo(key) {
  return TEST_RESULTS.find((result) => result.key === key);
}

function filterRequirements(requirements, { epicId, status, sprintId }) {
  return requirements.filter(
    (requirement) =>
      (epicId === null || requirement.epic_id === epicId) &&
      (status === null || requirement.status === status) &&
      (sprintId === null || requirement.sprint_ids.includes(sprintId)),
  );
}

function boardColumns(requirements) {
  return REQUIREMENT_STATUSES.map((column) => ({
    ...column,
    requirements: requirements.filter((requirement) => requirement.status === column.key),
  }));
}

function nextSprintState(state) {
  if (state === 'planned') {
    return 'active';
  }
  if (state === 'active') {
    return 'closed';
  }
  return null;
}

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
