const express = require('express');
const { LIMITS, toId, readTestCaseForm, readStepForm, readRequirementIds } = require('../forms');
const { testResult, resultOf, moveStep } = require('../status');
const loadProjectStatus = require('../project-status');

function testCaseRoutes(store) {
  const router = express.Router();

  async function renderTestCaseList(res, project, { status = 200, error = null } = {}) {
    const { testResults } = await loadProjectStatus(store, project.id);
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
    res.redirect(303, `/tests/${testCaseId}`);
  });

  async function renderTestCase(res, testCase, { status = 200, error = null } = {}) {
    const steps = await store.listSteps(testCase.id);
    const requirements = await store.listRequirements(testCase.project_id);
    const linkedIds = await store.listLinkedRequirementIds(testCase.id);

    const choices = requirements.map((requirement) => ({
      ...requirement,
      linked: linkedIds.includes(requirement.id),
    }));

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

    await store.setTestCaseRequirements(testCase.id, readRequirementIds(req.body));
    res.redirect(303, `/tests/${testCase.id}`);
  });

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
    res.redirect(303, `/tests/${copyId}`);
  });

  router.post('/tests/:testCaseId/steps/:stepId/move', async (req, res, next) => {
    const id = toId(req.params.testCaseId);
    const stepId = toId(req.params.stepId);
    const testCase = id && (await store.getTestCase(id));
    if (!testCase || !stepId) {
      return next();
    }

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
    const remaining = (await store.listSteps(testCase.id)).map((step) => step.id);
    await store.setStepOrder(testCase.id, remaining);
    res.redirect(303, `/tests/${testCase.id}`);
  });

  return router;
}

module.exports = testCaseRoutes;
