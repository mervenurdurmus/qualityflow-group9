const express = require('express');
const { toId, readStepResultForm } = require('../forms');
const { testResult } = require('../status');

function runRoutes(store) {
  const router = express.Router();

  router.post('/tests/:testCaseId/runs', async (req, res, next) => {
    const id = toId(req.params.testCaseId);
    const testCase = id && (await store.getTestCase(id));
    if (!testCase) {
      return next();
    }

    const steps = await store.listSteps(testCase.id);
    if (steps.length === 0) {
      return res.status(400).render('error', {
        title: 'Cannot start the run',
        message: 'This test case has no steps yet. Add at least one step first.',
      });
    }

    const runId = await store.startRun(testCase.id);
    res.redirect(303, `/runs/${runId}`);
  });

  async function renderRun(res, run, { status = 200, error = null } = {}) {
    const steps = await store.listStepResults(run.id);
    const results = steps.map((step) => step.result);

    res.status(status).render('run', {
      title: `Run #${run.id}`,
      run,
      steps,
      result: testResult(results),
      doneCount: results.filter((result) => result !== null).length,
      error,
    });
  }

  router.get('/runs/:runId', async (req, res, next) => {
    const id = toId(req.params.runId);
    const run = id && (await store.getRun(id));
    if (!run) {
      return next();
    }
    await renderRun(res, run);
  });

  router.post('/runs/:runId/steps/:stepResultId', async (req, res, next) => {
    const id = toId(req.params.runId);
    const stepResultId = toId(req.params.stepResultId);
    const run = id && (await store.getRun(id));
    if (!run || !stepResultId) {
      return next();
    }

    const { values, error } = readStepResultForm(req.body);
    if (error) {
      return renderRun(res, run, { status: 400, error });
    }

    const saved = await store.setStepResult(run.id, stepResultId, values);
    if (!saved) {
      return next();
    }
    res.redirect(303, `/runs/${run.id}#step-${stepResultId}`);
  });

  return router;
}

module.exports = runRoutes;
