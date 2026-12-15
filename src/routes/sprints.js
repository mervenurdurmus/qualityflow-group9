const express = require("express");
const { toId, readSprintForm } = require("../forms");
const { statusOf, boardColumns, nextSprintState } = require("../status");
const loadProjectStatus = require("../project-status");

const CLOSED_MESSAGE = "A closed sprint cannot be changed.";

function sprintRoutes(store) {
  const router = express.Router();

  async function renderSprintList(
    res,
    project,
    { status = 200, error = null } = {},
  ) {
    const sprints = await store.listSprints(project.id);
    res
      .status(status)
      .render("sprints", { title: "Sprints", project, sprints, error });
  }

  router.get("/projects/:projectId/sprints", async (req, res, next) => {
    const id = toId(req.params.projectId);
    const project = id && (await store.getProject(id));
    if (!project) {
      return next();
    }
    await renderSprintList(res, project);
  });

  router.post("/projects/:projectId/sprints", async (req, res, next) => {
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

  async function loadBoard(sprint) {
    const requirements = await store.listSprintRequirements(sprint.id);
    const { statuses } = await loadProjectStatus(store, sprint.project_id);

    const withStatus = requirements.map((requirement) => ({
      ...requirement,
      status: statusOf(statuses, requirement.id),
    }));
    return { requirements, columns: boardColumns(withStatus) };
  }

  async function renderSprint(
    res,
    sprint,
    { status = 200, error = null } = {},
  ) {
    const { requirements, columns } = await loadBoard(sprint);

    const inSprint = requirements.map((requirement) => requirement.id);
    const all = await store.listRequirements(sprint.project_id);
    const available = all.filter(
      (requirement) => !inSprint.includes(requirement.id),
    );

    res.status(status).render("sprint", {
      // views/sprint.ejs
      title: sprint.name,
      sprint,
      columns,
      available,
      nextState: nextSprintState(sprint.state),
      error,
    });
  }

  async function findSprint(req) {
    const id = toId(req.params.sprintId);
    return id ? store.getSprint(id) : null;
  }

  router.get("/sprints/:sprintId", async (req, res, next) => {
    const sprint = await findSprint(req);
    if (!sprint) {
      return next();
    }
    await renderSprint(res, sprint);
  });

  router.get("/sprints/:sprintId/board", async (req, res, next) => {
    const sprint = await findSprint(req);
    if (!sprint) {
      return next();
    }
    const { columns } = await loadBoard(sprint);
    res.render("partials/board", { sprint, columns });
  });

  router.post("/sprints/:sprintId/advance", async (req, res, next) => {
    const sprint = await findSprint(req);
    if (!sprint) {
      return next();
    }

    const nextState = nextSprintState(sprint.state);
    if (!nextState) {
      return renderSprint(res, sprint, { status: 400, error: CLOSED_MESSAGE });
    }
    await store.setSprintState(sprint.id, nextState);
    res.redirect(303, `/sprints/${sprint.id}`);
  });

  router.post("/sprints/:sprintId/requirements", async (req, res, next) => {
    const sprint = await findSprint(req);
    if (!sprint) {
      return next();
    }
    if (sprint.state === "closed") {
      return renderSprint(res, sprint, { status: 400, error: CLOSED_MESSAGE });
    }

    const requirementId = toId(req.body?.requirement_id ?? "");
    if (!requirementId) {
      return renderSprint(res, sprint, {
        status: 400,
        error: "Choose a requirement to add.",
      });
    }
    await store.addSprintRequirement(sprint.id, requirementId);
    res.redirect(303, `/sprints/${sprint.id}`);
  });

  router.post(
    "/sprints/:sprintId/requirements/:requirementId/remove",
    async (req, res, next) => {
      const sprint = await findSprint(req);
      const requirementId = toId(req.params.requirementId);
      if (!sprint || !requirementId) {
        return next();
      }
      if (sprint.state === "closed") {
        return renderSprint(res, sprint, {
          status: 400,
          error: CLOSED_MESSAGE,
        });
      }
      await store.removeSprintRequirement(sprint.id, requirementId);
      res.redirect(303, `/sprints/${sprint.id}`);
    },
  );

  return router;
}

module.exports = sprintRoutes;
