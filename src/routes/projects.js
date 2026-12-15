const express = require('express');
const { toId, readProjectForm, readEpicForm, readRequirementForm } = require('../forms');
const { PRIORITIES, sortByPriority } = require('../priority');
const { statusOf, boardColumns, REQUIREMENT_STATUSES } = require('../status');
const loadProjectStatus = require('../project-status');
const { DEMO_PROJECT_NAME, createDemoProject } = require('../demo-data');

const BAR_STATUSES = [...REQUIREMENT_STATUSES].reverse();

function projectRoutes(store) {
  const router = express.Router();

  async function withStatusSummary(project) {
    const requirements = await store.listRequirements(project.id);
    const { statuses } = await loadProjectStatus(store, project.id);
    const withStatus = requirements.map((requirement) => ({
      ...requirement,
      status: statusOf(statuses, requirement.id),
    }));

    const columns = boardColumns(withStatus).reverse();
    const breakdown = columns
      .filter((column) => column.requirements.length > 0)
      .map((column) => `${column.requirements.length} ${column.label.toLowerCase()}`)
      .join(' · ');

    return { ...project, total: requirements.length, columns, breakdown };
  }

  async function loadOpenProjects(projects) {
    const open = projects.filter((project) => !project.archived);
    return Promise.all(open.map(withStatusSummary));
  }

  router.get('/projects', async (req, res) => {
    const projects = await store.listProjects();
    res.render('projects', {
      title: 'Projects',
      projects: await loadOpenProjects(projects),
      archived: projects.filter((project) => project.archived),
      statuses: BAR_STATUSES,
      hasDemo: projects.some((project) => project.name === DEMO_PROJECT_NAME),
    });
  });

  // Creates the Mobile Banking demo project (the same data as `npm run seed`).
  // Running it again creates nothing and opens the existing demo project.
  router.post('/projects/demo', async (req, res) => {
    const { projectId } = await createDemoProject(store);
    res.redirect(303, `/projects/${projectId}`);
  });

  router.get('/projects/list', async (req, res) => {
    const projects = await store.listProjects();
    res.render('partials/project-list', { projects: await loadOpenProjects(projects) });
  });

  const EMPTY_PROJECT = { name: '', description: '' };

  function renderNewProject(res, { status = 200, values = EMPTY_PROJECT, error = null } = {}) {
    res.status(status).render('project-new', { title: 'New project', values, error });
  }

  router.get('/projects/new', (req, res) => {
    renderNewProject(res);
  });

  router.post('/projects', async (req, res) => {
    const { values, error } = readProjectForm(req.body);
    if (error) {
      return renderNewProject(res, { status: 400, values, error });
    }
    const id = await store.createProject(values);
    res.redirect(303, `/projects/${id}`);
  });

  async function renderProject(res, project, { status = 200, error = null } = {}) {
    const epics = await store.listEpics(project.id);
    const requirements = await store.listRequirements(project.id);
    const { statuses } = await loadProjectStatus(store, project.id);

    const epicsWithRequirements = sortByPriority(epics).map((epic) => ({
      ...epic,
      requirements: requirements
        .filter((requirement) => requirement.epic_id === epic.id)
        .map((requirement) => ({ ...requirement, status: statusOf(statuses, requirement.id) })),
    }));

    res.status(status).render('project', {
      title: project.name,
      project,
      epics: epicsWithRequirements,
      priorities: PRIORITIES,
      error,
    });
  }

  router.get('/projects/:projectId', async (req, res, next) => {
    const id = toId(req.params.projectId);
    const project = id && (await store.getProject(id));
    if (!project) {
      return next();
    }
    await renderProject(res, project);
  });

  async function findProject(req) {
    const id = toId(req.params.projectId);
    return id ? store.getProject(id) : null;
  }

  router.post('/projects/:projectId/edit', async (req, res, next) => {
    const project = await findProject(req);
    if (!project) {
      return next();
    }

    const { values, error } = readProjectForm(req.body);
    if (error) {
      return renderProject(res, project, { status: 400, error });
    }
    await store.updateProject(project.id, values);
    res.redirect(303, `/projects/${project.id}`);
  });

  router.post('/projects/:projectId/archive', async (req, res, next) => {
    const project = await findProject(req);
    if (!project) {
      return next();
    }
    await store.setProjectArchived(project.id, true);
    res.redirect(303, '/projects');
  });

  router.post('/projects/:projectId/restore', async (req, res, next) => {
    const project = await findProject(req);
    if (!project) {
      return next();
    }
    await store.setProjectArchived(project.id, false);
    res.redirect(303, `/projects/${project.id}`);
  });

  router.post('/projects/:projectId/epics', async (req, res, next) => {
    const id = toId(req.params.projectId);
    const project = id && (await store.getProject(id));
    if (!project) {
      return next();
    }

    const { values, error } = readEpicForm(req.body);
    if (error) {
      return renderProject(res, project, { status: 400, error });
    }
    await store.createEpic(project.id, values);
    res.redirect(303, `/projects/${project.id}`);
  });

  router.post('/epics/:epicId/edit', async (req, res, next) => {
    const id = toId(req.params.epicId);
    const epic = id && (await store.getEpic(id));
    if (!epic) {
      return next();
    }

    const { values, error } = readEpicForm(req.body);
    if (error) {
      const project = await store.getProject(epic.project_id);
      return renderProject(res, project, { status: 400, error });
    }
    await store.updateEpic(epic.id, values);
    res.redirect(303, `/projects/${epic.project_id}#epic-${epic.id}`);
  });

  router.post('/epics/:epicId/delete', async (req, res, next) => {
    const id = toId(req.params.epicId);
    const epic = id && (await store.getEpic(id));
    if (!epic) {
      return next();
    }
    await store.deleteEpic(epic.id);
    res.redirect(303, `/projects/${epic.project_id}`);
  });

  router.post('/epics/:epicId/requirements', async (req, res, next) => {
    const id = toId(req.params.epicId);
    const epic = id && (await store.getEpic(id));
    if (!epic) {
      return next();
    }

    const { values, error } = readRequirementForm(req.body);
    if (error) {
      const project = await store.getProject(epic.project_id);
      return renderProject(res, project, { status: 400, error });
    }
    await store.createRequirement(epic.id, values);
    res.redirect(303, `/projects/${epic.project_id}#epic-${epic.id}`);
  });

  return router;
}

module.exports = projectRoutes;
