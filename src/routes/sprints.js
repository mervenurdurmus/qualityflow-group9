// Sprints and the sprint board.
//
//   GET  /projects/:projectId/sprints                         sprints of a project + "new" form  (FR-14)
//   POST /projects/:projectId/sprints                         create a sprint                    (FR-14)
//   GET  /sprints/:sprintId                                   one sprint with its board          (FR-22)
//   GET  /sprints/:sprintId/board                             only the board, for the refresh    (FR-23)
//   POST /sprints/:sprintId/advance                           planned -> active -> closed        (FR-17)
//   POST /sprints/:sprintId/requirements                      add a requirement                  (FR-15)
//   POST /sprints/:sprintId/requirements/:requirementId/remove  take a requirement out           (FR-16)
//
// The board has one column per requirement status. The statuses come from the
// test runs (src/project-status.js), so the board is never edited by hand: a
// card moves when somebody records a test result.
const express = require('express');
const { toId, readSprintForm } = require('../forms');
const { statusOf, boardColumns, nextSprintState } = require('../status');
const loadProjectStatus = require('../project-status');

const CLOSED_MESSAGE = 'A closed sprint cannot be changed.';

function sprintRoutes(store) {
  const router = express.Router();

  // ---------- Sprints of a project ----------

  async function renderSprintList(res, project, { status = 200, error = null } = {}) {
    const sprints = await store.listSprints(project.id);
    res.status(status).render('sprints', { title: 'Sprints', project, sprints, error });
  }

  router.get('/projects/:projectId/sprints', async (req, res, next) => {
    const id = toId(req.params.projectId);
    const project = id && (await store.getProject(id));
    if (!project) {
      return next();
    }
    await renderSprintList(res, project);
  });

  router.post('/projects/:projectId/sprints', async (req, res, next) => {
    const id = toId(req.params.projectId);
    const project = id && (await store.getProject(id));
    if (!project) {
      return next();
    }

    const { values, error } = readSprintForm(req.body);
    if (error) {
      return renderSprintList(res, project, { status: 400, error });
    }
    const sprintId = await store.createSprint(project.id, values);
    res.redirect(303, `/sprints/${sprintId}`);
  });

  // ---------- One sprint ----------

  // The requirements of the sprint, each with its current status, grouped
  // into the board columns.
  async function loadBoard(sprint) {
    const requirements = await store.listSprintRequirements(sprint.id);
    const { statuses } = await loadProjectStatus(store, sprint.project_id);

    const withStatus = requirements.map((requirement) => ({
      ...requirement,
      status: statusOf(statuses, requirement.id),
    }));
    return { requirements, columns: boardColumns(withStatus) };
  }

  async function renderSprint(res, sprint, { status = 200, error = null } = {}) {
    const { requirements, columns } = await loadBoard(sprint);

    // The "add requirement" list offers what is not in the sprint yet.
    const inSprint = requirements.map((requirement) => requirement.id);
    const all = await store.listRequirements(sprint.project_id);
    const available = all.filter((requirement) => !inSprint.includes(requirement.id));

    res.status(status).render('sprint', {
      title: sprint.name,
      sprint,
      columns,
      available,
      nextState: nextSprintState(sprint.state),
      updatedAt: new Date(),
      error,
    });
  }

  // Finds the sprint named in the URL, or returns null.
  async function findSprint(req) {
    const id = toId(req.params.sprintId);
    return id ? store.getSprint(id) : null;
  }

  router.get('/sprints/:sprintId', async (req, res, next) => {
    const sprint = await findSprint(req);
    if (!sprint) {
      return next();
    }
    await renderSprint(res, sprint);
  });

  // Only the board, without the rest of the page. public/refresh.js asks for
  // this every few seconds and swaps it into the open page (FR-23).
  router.get('/sprints/:sprintId/board', async (req, res, next) => {
    const sprint = await findSprint(req);
    if (!sprint) {
      return next();
    }
    const { columns } = await loadBoard(sprint);
    res.render('partials/board', { sprint, columns, updatedAt: new Date() });
  });

  // ---------- Sprint state ----------

  router.post('/sprints/:sprintId/advance', async (req, res, next) => {
    const sprint = await findSprint(req);
    if (!sprint) {
      return next();
    }

    // The rule (planned -> active -> closed, never back) is in src/status.js.
    const nextState = nextSprintState(sprint.state);
    if (!nextState) {
      return renderSprint(res, sprint, { status: 400, error: CLOSED_MESSAGE });
    }
    await store.setSprintState(sprint.id, nextState);
    res.redirect(303, `/sprints/${sprint.id}`);
  });

  // ---------- Requirements in the sprint ----------

  router.post('/sprints/:sprintId/requirements', async (req, res, next) => {
    const sprint = await findSprint(req);
    if (!sprint) {
      return next();
    }
    if (sprint.state === 'closed') {
      return renderSprint(res, sprint, { status: 400, error: CLOSED_MESSAGE });
    }

    const requirementId = toId(req.body?.requirement_id ?? '');
    if (!requirementId) {
      return renderSprint(res, sprint, { status: 400, error: 'Choose a requirement to add.' });
    }
    await store.addSprintRequirement(sprint.id, requirementId);
    res.redirect(303, `/sprints/${sprint.id}`);
  });

  router.post('/sprints/:sprintId/requirements/:requirementId/remove', async (req, res, next) => {
    const sprint = await findSprint(req);
    const requirementId = toId(req.params.requirementId);
    if (!sprint || !requirementId) {
      return next();
    }
    if (sprint.state === 'closed') {
      return renderSprint(res, sprint, { status: 400, error: CLOSED_MESSAGE });
    }
    await store.removeSprintRequirement(sprint.id, requirementId);
    res.redirect(303, `/sprints/${sprint.id}`);
  });

  return router;
}

module.exports = sprintRoutes;
