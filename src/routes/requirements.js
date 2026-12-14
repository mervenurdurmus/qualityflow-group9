const express = require('express');
const { toId, readRequirementForm, readRequirementFilter } = require('../forms');
const { statusOf, resultOf, filterRequirements, REQUIREMENT_STATUSES } = require('../status');
const loadProjectStatus = require('../project-status');

function requirementRoutes(store) {
  const router = express.Router();

  router.get('/projects/:projectId/requirements', async (req, res, next) => {
    const id = toId(req.params.projectId);
    const project = id && (await store.getProject(id));
    if (!project) {
      return next();
    }

    const requirements = await store.listRequirements(project.id);
    const epics = await store.listEpics(project.id);
    const sprints = await store.listSprints(project.id);
    const sprintLinks = await store.listSprintLinks(project.id);
    const { statuses } = await loadProjectStatus(store, project.id);

    const rows = requirements.map((requirement) => {
      const sprintIds = sprintLinks
        .filter((link) => link.requirement_id === requirement.id)
        .map((link) => link.sprint_id);
      return {
        ...requirement,
        status: statusOf(statuses, requirement.id),
        sprint_ids: sprintIds,
        sprint_names: sprints.filter((sprint) => sprintIds.includes(sprint.id)).map((sprint) => sprint.name),
      };
    });

    const filters = readRequirementFilter(req.query);

    res.render('requirements', {
      title: 'Requirements',
      project,
      requirements: filterRequirements(rows, filters),
      total: rows.length,
      filters,
      epics,
      sprints,
      statuses: REQUIREMENT_STATUSES,
    });
  });

  async function renderRequirement(res, requirement, { status = 200, error = null } = {}) {
    const { testResults, statuses } = await loadProjectStatus(store, requirement.project_id);
    const linked = await store.listTestCasesOfRequirement(requirement.id);

    res.status(status).render('requirement', {
      title: requirement.title,
      requirement,
      status: statusOf(statuses, requirement.id),
      testCases: linked.map((testCase) => ({ ...testCase, result: resultOf(testResults, testCase.id) })),
      error,
    });
  }

  router.get('/requirements/:requirementId', async (req, res, next) => {
    const id = toId(req.params.requirementId);
    const requirement = id && (await store.getRequirement(id));
    if (!requirement) {
      return next();
    }
    await renderRequirement(res, requirement);
  });

  router.post('/requirements/:requirementId/edit', async (req, res, next) => {
    const id = toId(req.params.requirementId);
    const requirement = id && (await store.getRequirement(id));
    if (!requirement) {
      return next();
    }

    const { values, error } = readRequirementForm(req.body);
    if (error) {
      return renderRequirement(res, requirement, { status: 400, error });
    }
    await store.updateRequirement(requirement.id, values);
    res.redirect(303, `/requirements/${requirement.id}`);
  });

  return router;
}

module.exports = requirementRoutes;
