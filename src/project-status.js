const { testResultsByTestCase, statusByRequirement } = require('./status');

async function loadProjectStatus(store, projectId) {
  const stepRows = await store.listLatestStepResults(projectId);
  const links = await store.listLinks(projectId);

  const testResults = testResultsByTestCase(stepRows);
  const statuses = statusByRequirement(links, testResults);
  return { testResults, statuses };
}

module.exports = loadProjectStatus;
