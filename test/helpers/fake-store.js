// A store that keeps everything in arrays instead of PostgreSQL. It has the
// same functions as src/store.js, so the routes cannot tell the difference and
// the route tests need no database.
//
// Not a test file itself: `npm test` only runs files ending in .test.js.
function fakeStore() {
  const projects = [];
  const epics = [];
  const requirements = [];
  const testCases = [];
  const steps = [];
  const links = []; // { test_case_id, requirement_id }
  const runs = [];
  const stepResults = [];
  const sprints = [];
  const sprintRequirements = []; // { sprint_id, requirement_id }
  let nextId = 1;

  const epicOf = (requirement) => epics.find((e) => e.id === requirement.epic_id);
  const inProject = (requirement, projectId) => epicOf(requirement).project_id === projectId;

  return {
    // The arrays are exposed so a test can look at what was saved.
    projects,
    epics,
    requirements,
    testCases,
    steps,
    links,
    runs,
    stepResults,
    sprints,
    sprintRequirements,

    listProjects: async () => projects,
    getProject: async (id) => projects.find((p) => p.id === id) ?? null,
    createProject: async (values) => {
      const id = nextId++;
      projects.push({ id, ...values, archived: false });
      return id;
    },

    updateProject: async (id, values) => {
      Object.assign(projects.find((p) => p.id === id), values);
    },
    setProjectArchived: async (id, archived) => {
      projects.find((p) => p.id === id).archived = archived;
    },

    listEpics: async (projectId) => epics.filter((e) => e.project_id === projectId),
    getEpic: async (id) => epics.find((e) => e.id === id) ?? null,
    createEpic: async (projectId, values) => {
      const id = nextId++;
      epics.push({ id, project_id: projectId, ...values });
      return id;
    },

    updateEpic: async (id, values) => {
      Object.assign(epics.find((e) => e.id === id), values);
    },
    // Like ON DELETE CASCADE: the epic's requirements go with it, and so do
    // their links to test cases and sprints.
    deleteEpic: async (id) => {
      const gone = requirements.filter((r) => r.epic_id === id).map((r) => r.id);
      const keep = (list, test) => {
        const kept = list.filter(test);
        list.length = 0;
        list.push(...kept);
      };
      keep(links, (l) => !gone.includes(l.requirement_id));
      keep(sprintRequirements, (sr) => !gone.includes(sr.requirement_id));
      keep(requirements, (r) => r.epic_id !== id);
      keep(epics, (e) => e.id !== id);
    },

    listRequirements: async (projectId) =>
      requirements
        .filter((r) => inProject(r, projectId))
        .map((r) => ({ ...r, epic_title: epicOf(r).title })),
    getRequirement: async (id) => {
      const requirement = requirements.find((r) => r.id === id);
      if (!requirement) return null;
      const epic = epicOf(requirement);
      const project = projects.find((p) => p.id === epic.project_id);
      return { ...requirement, epic_title: epic.title, project_id: project.id, project_name: project.name };
    },
    createRequirement: async (epicId, values) => {
      const id = nextId++;
      requirements.push({ id, epic_id: epicId, ...values });
      return id;
    },

    updateRequirement: async (id, values) => {
      Object.assign(requirements.find((r) => r.id === id), values);
    },

    listTestCases: async (projectId) =>
      testCases
        .filter((t) => t.project_id === projectId)
        .map((t) => ({ ...t, step_count: steps.filter((s) => s.test_case_id === t.id).length })),
    getTestCase: async (id) => {
      const testCase = testCases.find((t) => t.id === id);
      if (!testCase) return null;
      const project = projects.find((p) => p.id === testCase.project_id);
      return { ...testCase, project_name: project.name };
    },
    createTestCase: async (projectId, values) => {
      const id = nextId++;
      testCases.push({ id, project_id: projectId, ...values });
      return id;
    },

    updateTestCase: async (id, values) => {
      Object.assign(testCases.find((t) => t.id === id), values);
    },
    copyTestCase: async (id, maxTitleLength) => {
      const original = testCases.find((t) => t.id === id);
      const copyId = nextId++;
      testCases.push({ ...original, id: copyId, title: `Copy of ${original.title}`.slice(0, maxTitleLength) });
      for (const step of steps.filter((s) => s.test_case_id === id)) {
        steps.push({ ...step, id: nextId++, test_case_id: copyId });
      }
      for (const link of links.filter((l) => l.test_case_id === id)) {
        links.push({ test_case_id: copyId, requirement_id: link.requirement_id });
      }
      return copyId;
    },

    deleteStep: async (testCaseId, stepId) => {
      const index = steps.findIndex((s) => s.test_case_id === testCaseId && s.id === stepId);
      if (index !== -1) steps.splice(index, 1);
    },
    setStepOrder: async (testCaseId, stepIds) => {
      stepIds.forEach((stepId, index) => {
        const step = steps.find((s) => s.test_case_id === testCaseId && s.id === stepId);
        if (step) step.position = index + 1;
      });
    },

    listSteps: async (testCaseId) =>
      steps.filter((s) => s.test_case_id === testCaseId).toSorted((a, b) => a.position - b.position),
    addStep: async (testCaseId, values) => {
      const position = steps.filter((s) => s.test_case_id === testCaseId).length + 1;
      steps.push({ id: nextId++, test_case_id: testCaseId, position, ...values });
    },

    listLinkedRequirementIds: async (testCaseId) =>
      links.filter((l) => l.test_case_id === testCaseId).map((l) => l.requirement_id),
    // Like the real store: replaces the links, ignoring requirements that do
    // not belong to the test case's project.
    setTestCaseRequirements: async (testCaseId, requirementIds) => {
      const testCase = testCases.find((t) => t.id === testCaseId);
      const allowed = requirements
        .filter((r) => requirementIds.includes(r.id) && inProject(r, testCase.project_id))
        .map((r) => r.id);

      const others = links.filter((l) => l.test_case_id !== testCaseId);
      links.length = 0;
      links.push(...others, ...allowed.map((id) => ({ test_case_id: testCaseId, requirement_id: id })));
    },
    listTestCasesOfRequirement: async (requirementId) =>
      links
        .filter((l) => l.requirement_id === requirementId)
        .map((l) => testCases.find((t) => t.id === l.test_case_id)),
    listLinks: async (projectId) =>
      links.filter((l) => testCases.find((t) => t.id === l.test_case_id).project_id === projectId),

    // Like the real store: the run gets its own copy of the steps.
    startRun: async (testCaseId) => {
      const id = nextId++;
      runs.push({ id, test_case_id: testCaseId, started_at: new Date('2026-12-14T10:00:00Z') });
      for (const step of steps.filter((s) => s.test_case_id === testCaseId)) {
        stepResults.push({
          id: nextId++,
          run_id: id,
          position: step.position,
          action: step.action,
          expected: step.expected,
          result: null,
          note: '',
        });
      }
      return id;
    },
    getRun: async (id) => {
      const run = runs.find((r) => r.id === id);
      if (!run) return null;
      const testCase = testCases.find((t) => t.id === run.test_case_id);
      const project = projects.find((p) => p.id === testCase.project_id);
      return { ...run, test_case_title: testCase.title, project_id: project.id, project_name: project.name };
    },
    listStepResults: async (runId) =>
      stepResults.filter((s) => s.run_id === runId).toSorted((a, b) => a.position - b.position),
    setStepResult: async (runId, stepResultId, { result, note }) => {
      const step = stepResults.find((s) => s.run_id === runId && s.id === stepResultId);
      if (!step) return false;
      step.result = result;
      step.note = note;
      return true;
    },
    listRuns: async (testCaseId) =>
      runs.filter((r) => r.test_case_id === testCaseId).toSorted((a, b) => b.id - a.id),
    listRunStepResults: async (testCaseId) =>
      stepResults.filter((s) => runs.find((r) => r.id === s.run_id).test_case_id === testCaseId),
    // Step results of the latest run (highest id) of every test case of the project.
    listLatestStepResults: async (projectId) => {
      const rows = [];
      for (const testCase of testCases.filter((t) => t.project_id === projectId)) {
        const ownRuns = runs.filter((r) => r.test_case_id === testCase.id);
        if (ownRuns.length === 0) continue;
        const latestId = Math.max(...ownRuns.map((r) => r.id));
        for (const step of stepResults.filter((s) => s.run_id === latestId)) {
          rows.push({ test_case_id: testCase.id, result: step.result });
        }
      }
      return rows;
    },

    listSprints: async (projectId) =>
      sprints
        .filter((s) => s.project_id === projectId)
        .map((s) => ({
          ...s,
          requirement_count: sprintRequirements.filter((sr) => sr.sprint_id === s.id).length,
        }))
        .toSorted((a, b) => b.id - a.id),
    getSprint: async (id) => {
      const sprint = sprints.find((s) => s.id === id);
      if (!sprint) return null;
      const project = projects.find((p) => p.id === sprint.project_id);
      return { ...sprint, project_name: project.name };
    },
    createSprint: async (projectId, values) => {
      const id = nextId++;
      sprints.push({ id, project_id: projectId, state: 'planned', ...values });
      return id;
    },
    setSprintState: async (sprintId, state) => {
      sprints.find((s) => s.id === sprintId).state = state;
    },
    listSprintRequirements: async (sprintId) =>
      sprintRequirements
        .filter((sr) => sr.sprint_id === sprintId)
        .map((sr) => requirements.find((r) => r.id === sr.requirement_id))
        .map((r) => ({ id: r.id, title: r.title, epic_title: epicOf(r).title })),
    // Like the real store: only a requirement of the sprint's own project,
    // and adding it twice changes nothing.
    addSprintRequirement: async (sprintId, requirementId) => {
      const sprint = sprints.find((s) => s.id === sprintId);
      const requirement = requirements.find((r) => r.id === requirementId);
      const already = sprintRequirements.some((sr) => sr.sprint_id === sprintId && sr.requirement_id === requirementId);
      if (requirement && inProject(requirement, sprint.project_id) && !already) {
        sprintRequirements.push({ sprint_id: sprintId, requirement_id: requirementId });
      }
    },
    listSprintLinks: async (projectId) =>
      sprintRequirements.filter((sr) => sprints.find((s) => s.id === sr.sprint_id).project_id === projectId),
    removeSprintRequirement: async (sprintId, requirementId) => {
      const index = sprintRequirements.findIndex((sr) => sr.sprint_id === sprintId && sr.requirement_id === requirementId);
      if (index !== -1) sprintRequirements.splice(index, 1);
    },
  };
}

module.exports = fakeStore;
