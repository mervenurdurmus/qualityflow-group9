// Running a test case step by step.
//
//   POST /tests/:testCaseId/runs              start a run                        (FR-18)
//   GET  /runs/:runId                         the run: every step with its result
//   POST /runs/:runId/steps/:stepResultId     record pass or fail for one step   (FR-19)
//
// The result of the run is never saved. It is worked out from the step results
// by testResult() in src/status.js every time the page is shown (FR-20).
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

    // A run of nothing could never pass or fail. The page hides the button in
    // this case; this check is for requests that do not come from the page.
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
    const results = steps.map((step) => step.result); // 'pass', 'fail' or null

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
      return next(); // that step is not part of this run
    }
    // "#step-12" scrolls back to the step that was just answered.
    res.redirect(303, `/runs/${run.id}#step-${stepResultId}`);
  });

  return router;
}

module.exports = runRoutes;
