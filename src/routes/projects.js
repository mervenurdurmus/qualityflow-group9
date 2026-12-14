// Pages for projects, epics and requirements.
//
//   GET  /projects                       list of projects + "new project" form   (FR-01)
//   POST /projects                       create a project                        (FR-01)
//   GET  /projects/:projectId            one project: its epics and requirements
//   POST /projects/:projectId/epics      create an epic with a priority          (FR-04)
//   POST /epics/:epicId/requirements     create a requirement under an epic      (FR-05)
//   POST /projects/:projectId/edit       change name and description             (FR-02)
//   POST /projects/:projectId/archive    hide the project from the list          (FR-03)
//   POST /projects/:projectId/restore    bring an archived project back          (FR-03)
//   POST /epics/:epicId/edit             change title, description, priority     (FR-04)
//   POST /epics/:epicId/delete           delete an epic and its requirements     (FR-04)
// The pages of a single requirement are in routes/requirements.js.
//
// Every POST follows the same three steps:
//   1. read and check the form (src/forms.js)
//   2. if something is wrong, show the page again with the message (status 400)
//   3. otherwise save, then redirect to a page (status 303)
// The redirect matters: without it, pressing refresh would send the form again
// and create the same thing twice.
const express = require('express');
const { toId, readProjectForm, readEpicForm, readRequirementForm } = require('../forms');
const { PRIORITIES, sortByPriority } = require('../priority');
const { statusOf } = require('../status');
const loadProjectStatus = require('../project-status');

function projectRoutes(store) {
  const router = express.Router();

  // ---------- Projects ----------

  async function renderProjectList(res, { status = 200, error = null } = {}) {
    const projects = await store.listProjects();
    res.status(status).render('projects', {
      title: 'Projects',
      projects: projects.filter((project) => !project.archived),
      archived: projects.filter((project) => project.archived),
      error,
    });
  }

  router.get('/projects', async (req, res) => {
    await renderProjectList(res);
  });

  router.post('/projects', async (req, res) => {
    const { values, error } = readProjectForm(req.body);
    if (error) {
      return renderProjectList(res, { status: 400, error });
    }
    const id = await store.createProject(values);
    res.redirect(303, `/projects/${id}`);
  });

  // ---------- One project ----------

  // Loads what the project page shows and renders it.
  async function renderProject(res, project, { status = 200, error = null } = {}) {
    const epics = await store.listEpics(project.id);
    const requirements = await store.listRequirements(project.id);
    const { statuses } = await loadProjectStatus(store, project.id);

    // Most important epics first, each one with its own requirements. Every
    // requirement gets its current status (FR-21), derived from the test runs.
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
      return next(); // no such project: continue to the 404 page in app.js
    }
    await renderProject(res, project);
  });

  // Finds the project named in the URL, or returns null.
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

  // ---------- Epics ----------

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

  // ---------- Requirements ----------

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
    // "#epic-3" makes the browser scroll back to the epic that was just used.
    res.redirect(303, `/projects/${epic.project_id}#epic-${epic.id}`);
  });

  return router;
}

module.exports = projectRoutes;
