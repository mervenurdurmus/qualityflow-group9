// Works out the current statuses of one project.
//
// Two small queries fetch the raw facts; the rules in src/status.js turn them
// into results and statuses. Nothing is stored: this runs every time a page
// that shows a status is opened, so the page always matches the latest run.
//
// Returns two Maps:
//   testResults: test case id   -> 'pass' | 'fail' | 'not_run'   (read with resultOf)
//   statuses:    requirement id -> 'verified' | 'failed' | ...   (read with statusOf)
const { testResultsByTestCase, statusByRequirement } = require('./status');

async function loadProjectStatus(store, projectId) {
  const stepRows = await store.listLatestStepResults(projectId);
  const links = await store.listLinks(projectId);

  const testResults = testResultsByTestCase(stepRows);
  const statuses = statusByRequirement(links, testResults);
  return { testResults, statuses };
}

module.exports = loadProjectStatus;
