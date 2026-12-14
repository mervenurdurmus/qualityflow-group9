// Pages for test cases, their steps and the requirements they cover.
//
//   GET  /projects/:projectId/tests        test cases of a project + "new" form   (FR-09)
//   POST /projects/:projectId/tests        create a test case                     (FR-09)
//   GET  /tests/:testCaseId                one test case: steps and requirements
//   POST /tests/:testCaseId/steps          add a step at the end                  (FR-11)
//   POST /tests/:testCaseId/requirements   choose the requirements it covers      (FR-10)
//   POST /tests/:testCaseId/edit           change title and description           (FR-12)
//   POST /tests/:testCaseId/copy           copy it with steps and links           (FR-13)
//   POST /tests/:testCaseId/steps/:stepId/move     move a step up or down         (FR-11)
//   POST /tests/:testCaseId/steps/:stepId/delete   delete a step                  (FR-11)
// The test case page also lists its runs (FR-24); starting one is in routes/runs.js.
//
// Same three steps as in routes/projects.js: read and check the form, show the
// page again with a message when something is wrong, otherwise save and redirect.
const express = require('express');
const { LIMITS, toId, readTestCaseForm, readStepForm, readRequirementIds } = require('../forms');
const { testResult, resultOf, moveStep } = require('../status');
const loadProjectStatus = require('../project-status');

function testCaseRoutes(store) {
  const router = express.Router();

  // ---------- Test cases of a project ----------

  async function renderTestCaseList(res, project, { status = 200, error = null } = {}) {
    const { testResults } = await loadProjectStatus(store, project.id);
    // Each test case with the result of its latest run.
    const testCases = (await store.listTestCases(project.id)).map((testCase) => ({
      ...testCase,
      result: resultOf(testResults, testCase.id),
    }));
    res.status(status).render('test-cases', { title: 'Test cases', project, testCases, error });
  }

  router.get('/projects/:projectId/tests', async (req, res, next) => {
    const id = toId(req.params.projectId);
    const project = id && (await store.getProject(id));
    if (!project) {
      return next();
    }
    await renderTestCaseList(res, project);
  });

  router.post('/projects/:projectId/tests', async (req, res, next) => {
    const id = toId(req.params.projectId);
    const project = id && (await store.getProject(id));
    if (!project) {
      return next();
    }

    const { values, error } = readTestCaseForm(req.body);
    if (error) {
      return renderTestCaseList(res, project, { status: 400, error });
    }
    const testCaseId = await store.createTestCase(project.id, values);
    // Straight to the new test case, where the steps are added.
    res.redirect(303, `/tests/${testCaseId}`);
  });

  // ---------- One test case ----------

  async function renderTestCase(res, testCase, { status = 200, error = null } = {}) {
    const steps = await store.listSteps(testCase.id);
    const requirements = await store.listRequirements(testCase.project_id);
    const linkedIds = await store.listLinkedRequirementIds(testCase.id);

    // Every requirement of the project becomes a checkbox; "linked" decides
    // whether the box is ticked.
    const choices = requirements.map((requirement) => ({
      ...requirement,
      linked: linkedIds.includes(requirement.id),
    }));

    // Run history, newest first (FR-24). The result of each run is worked out
    // from its own step results.
    const runs = await store.listRuns(testCase.id);
    const runSteps = await store.listRunStepResults(testCase.id);
    const history = runs.map((run) => ({
      ...run,
      result: testResult(runSteps.filter((step) => step.run_id === run.id).map((step) => step.result)),
    }));

    res.status(status).render('test-case', {
      title: testCase.title,
      testCase,
      steps,
      choices,
      history,
      // The test case counts as whatever its latest run says.
      result: history.length > 0 ? history[0].result : 'not_run',
      error,
    });
  }

  router.get('/tests/:testCaseId', async (req, res, next) => {
    const id = toId(req.params.testCaseId);
    const testCase = id && (await store.getTestCase(id));
    if (!testCase) {
      return next();
    }
    await renderTestCase(res, testCase);
  });

  router.post('/tests/:testCaseId/steps', async (req, res, next) => {
    const id = toId(req.params.testCaseId);
    const testCase = id && (await store.getTestCase(id));
    if (!testCase) {
      return next();
    }

    const { values, error } = readStepForm(req.body);
    if (error) {
      return renderTestCase(res, testCase, { status: 400, error });
    }
    await store.addStep(testCase.id, values);
    res.redirect(303, `/tests/${testCase.id}`);
  });

  router.post('/tests/:testCaseId/requirements', async (req, res, next) => {
    const id = toId(req.params.testCaseId);
    const testCase = id && (await store.getTestCase(id));
    if (!testCase) {
      return next();
    }

    // No error case here: no ticked box simply means "covers nothing".
    await store.setTestCaseRequirements(testCase.id, readRequirementIds(req.body));
    res.redirect(303, `/tests/${testCase.id}`);
  });

  // ---------- Edit and copy ----------

  router.post('/tests/:testCaseId/edit', async (req, res, next) => {
    const id = toId(req.params.testCaseId);
    const testCase = id && (await store.getTestCase(id));
    if (!testCase) {
      return next();
    }

    const { values, error } = readTestCaseForm(req.body);
    if (error) {
      return renderTestCase(res, testCase, { status: 400, error });
    }
    await store.updateTestCase(testCase.id, values);
    res.redirect(303, `/tests/${testCase.id}`);
  });

  router.post('/tests/:testCaseId/copy', async (req, res, next) => {
    const id = toId(req.params.testCaseId);
    const testCase = id && (await store.getTestCase(id));
    if (!testCase) {
      return next();
    }
    const copyId = await store.copyTestCase(testCase.id, LIMITS.title);
    res.redirect(303, `/tests/${copyId}`); // open the copy
  });

  // ---------- Reorder and delete steps ----------

  router.post('/tests/:testCaseId/steps/:stepId/move', async (req, res, next) => {
    const id = toId(req.params.testCaseId);
    const stepId = toId(req.params.stepId);
    const testCase = id && (await store.getTestCase(id));
    if (!testCase || !stepId) {
      return next();
    }

    // The new order is worked out by the pure function moveStep() in
    // src/status.js; the store then renumbers the steps 1, 2, 3, ...
    const direction = req.body?.direction === 'up' ? 'up' : 'down';
    const stepIds = (await store.listSteps(testCase.id)).map((step) => step.id);
    await store.setStepOrder(testCase.id, moveStep(stepIds, stepId, direction));
    res.redirect(303, `/tests/${testCase.id}`);
  });

  router.post('/tests/:testCaseId/steps/:stepId/delete', async (req, res, next) => {
    const id = toId(req.params.testCaseId);
    const stepId = toId(req.params.stepId);
    const testCase = id && (await store.getTestCase(id));
    if (!testCase || !stepId) {
      return next();
    }

    await store.deleteStep(testCase.id, stepId);
    // Close the gap the deleted step left: 1, 3, 4 becomes 1, 2, 3.
    const remaining = (await store.listSteps(testCase.id)).map((step) => step.id);
    await store.setStepOrder(testCase.id, remaining);
    res.redirect(303, `/tests/${testCase.id}`);
  });

  return router;
}

module.exports = testCaseRoutes;
