function createStore(db) {
  async function all(sql, params) {
    const result = await db.query(sql, params);
    return result.rows;
  }

  async function one(sql, params) {
    const rows = await all(sql, params);
    return rows[0] ?? null;
  }

  return {
    listProjects() {
      return all('SELECT id, name, description, archived FROM projects ORDER BY id DESC');
    },

    getProject(id) {
      return one('SELECT id, name, description, archived FROM projects WHERE id = $1', [id]);
    },

    updateProject(id, { name, description }) {
      return all('UPDATE projects SET name = $2, description = $3 WHERE id = $1', [id, name, description]);
    },

    setProjectArchived(id, archived) {
      return all('UPDATE projects SET archived = $2 WHERE id = $1', [id, archived]);
    },

    async createProject({ name, description }) {
      const row = await one(
        'INSERT INTO projects (name, description) VALUES ($1, $2) RETURNING id',
        [name, description],
      );
      return row.id;
    },

    listEpics(projectId) {
      return all(
        `SELECT id, title, description, priority
           FROM epics
          WHERE project_id = $1
          ORDER BY id`,
        [projectId],
      );
    },

    getEpic(id) {
      return one('SELECT id, project_id, title FROM epics WHERE id = $1', [id]);
    },

    async createEpic(projectId, { title, description, priority }) {
      const row = await one(
        `INSERT INTO epics (project_id, title, description, priority)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [projectId, title, description, priority],
      );
      return row.id;
    },

    updateEpic(id, { title, description, priority }) {
      return all(
        'UPDATE epics SET title = $2, description = $3, priority = $4 WHERE id = $1',
        [id, title, description, priority],
      );
    },

    deleteEpic(id) {
      return all('DELETE FROM epics WHERE id = $1', [id]);
    },

    listRequirements(projectId) {
      return all(
        `SELECT r.id, r.epic_id, r.title, e.title AS epic_title
           FROM requirements r
           JOIN epics e ON e.id = r.epic_id
          WHERE e.project_id = $1
          ORDER BY r.id`,
        [projectId],
      );
    },

    getRequirement(id) {
      return one(
        `SELECT r.id, r.title, r.description, r.acceptance_criteria,
                e.id AS epic_id, e.title AS epic_title,
                p.id AS project_id, p.name AS project_name
           FROM requirements r
           JOIN epics e ON e.id = r.epic_id
           JOIN projects p ON p.id = e.project_id
          WHERE r.id = $1`,
        [id],
      );
    },

    async createRequirement(epicId, { title, description, acceptance_criteria }) {
      const row = await one(
        `INSERT INTO requirements (epic_id, title, description, acceptance_criteria)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [epicId, title, description, acceptance_criteria],
      );
      return row.id;
    },

    updateRequirement(id, { title, description, acceptance_criteria }) {
      return all(
        `UPDATE requirements
            SET title = $2, description = $3, acceptance_criteria = $4, updated_at = now()
          WHERE id = $1`,
        [id, title, description, acceptance_criteria],
      );
    },

    listTestCases(projectId) {
      return all(
        `SELECT t.id, t.title,
                (SELECT count(*)::int FROM test_steps s WHERE s.test_case_id = t.id) AS step_count
           FROM test_cases t
          WHERE t.project_id = $1
          ORDER BY t.id`,
        [projectId],
      );
    },

    getTestCase(id) {
      return one(
        `SELECT t.id, t.title, t.description, t.project_id, p.name AS project_name
           FROM test_cases t
           JOIN projects p ON p.id = t.project_id
          WHERE t.id = $1`,
        [id],
      );
    },

    async createTestCase(projectId, { title, description }) {
      const row = await one(
        'INSERT INTO test_cases (project_id, title, description) VALUES ($1, $2, $3) RETURNING id',
        [projectId, title, description],
      );
      return row.id;
    },

    updateTestCase(id, { title, description }) {
      return all(
        'UPDATE test_cases SET title = $2, description = $3, updated_at = now() WHERE id = $1',
        [id, title, description],
      );
    },

    async copyTestCase(id, maxTitleLength) {
      const copy = await one(
        `INSERT INTO test_cases (project_id, title, description)
         SELECT project_id, left('Copy of ' || title, $2), description
           FROM test_cases
          WHERE id = $1
         RETURNING id`,
        [id, maxTitleLength],
      );
      await all(
        `INSERT INTO test_steps (test_case_id, position, action, expected)
         SELECT $2, position, action, expected FROM test_steps WHERE test_case_id = $1`,
        [id, copy.id],
      );
      await all(
        `INSERT INTO test_case_requirements (test_case_id, requirement_id)
         SELECT $2, requirement_id FROM test_case_requirements WHERE test_case_id = $1`,
        [id, copy.id],
      );
      return copy.id;
    },

    listSteps(testCaseId) {
      return all(
        `SELECT id, position, action, expected
           FROM test_steps
          WHERE test_case_id = $1
          ORDER BY position`,
        [testCaseId],
      );
    },

    addStep(testCaseId, { action, expected }) {
      return all(
        `INSERT INTO test_steps (test_case_id, position, action, expected)
         SELECT $1, COALESCE(MAX(position), 0) + 1, $2, $3
           FROM test_steps
          WHERE test_case_id = $1`,
        [testCaseId, action, expected],
      );
    },

    deleteStep(testCaseId, stepId) {
      return all('DELETE FROM test_steps WHERE test_case_id = $1 AND id = $2', [testCaseId, stepId]);
    },

    setStepOrder(testCaseId, stepIds) {
      return all(
        `UPDATE test_steps s
            SET position = o.position
           FROM unnest($2::int[]) WITH ORDINALITY AS o(id, position)
          WHERE s.id = o.id AND s.test_case_id = $1`,
        [testCaseId, stepIds],
      );
    },

    async listLinkedRequirementIds(testCaseId) {
      const rows = await all(
        'SELECT requirement_id FROM test_case_requirements WHERE test_case_id = $1',
        [testCaseId],
      );
      return rows.map((row) => row.requirement_id);
    },

    async setTestCaseRequirements(testCaseId, requirementIds) {
      await all(
        `DELETE FROM test_case_requirements
          WHERE test_case_id = $1 AND NOT (requirement_id = ANY($2::int[]))`,
        [testCaseId, requirementIds],
      );
      await all(
        `INSERT INTO test_case_requirements (test_case_id, requirement_id)
         SELECT t.id, r.id
           FROM test_cases t
           JOIN epics e ON e.project_id = t.project_id
           JOIN requirements r ON r.epic_id = e.id
          WHERE t.id = $1 AND r.id = ANY($2::int[])
         ON CONFLICT DO NOTHING`,
        [testCaseId, requirementIds],
      );
    },

    listTestCasesOfRequirement(requirementId) {
      return all(
        `SELECT t.id, t.title
           FROM test_cases t
           JOIN test_case_requirements link ON link.test_case_id = t.id
          WHERE link.requirement_id = $1
          ORDER BY t.id`,
        [requirementId],
      );
    },

    listLinks(projectId) {
      return all(
        `SELECT link.requirement_id, link.test_case_id
           FROM test_case_requirements link
           JOIN test_cases t ON t.id = link.test_case_id
          WHERE t.project_id = $1`,
        [projectId],
      );
    },

    async startRun(testCaseId) {
      const run = await one('INSERT INTO test_runs (test_case_id) VALUES ($1) RETURNING id', [testCaseId]);
      await all(
        `INSERT INTO step_results (run_id, position, action, expected)
         SELECT $1, position, action, expected
           FROM test_steps
          WHERE test_case_id = $2`,
        [run.id, testCaseId],
      );
      return run.id;
    },

    getRun(id) {
      return one(
        `SELECT r.id, r.started_at, r.test_case_id,
                t.title AS test_case_title, t.project_id, p.name AS project_name
           FROM test_runs r
           JOIN test_cases t ON t.id = r.test_case_id
           JOIN projects p ON p.id = t.project_id
          WHERE r.id = $1`,
        [id],
      );
    },

    listStepResults(runId) {
      return all(
        `SELECT id, position, action, expected, result, note
           FROM step_results
          WHERE run_id = $1
          ORDER BY position`,
        [runId],
      );
    },

    async setStepResult(runId, stepResultId, { result, note }) {
      const row = await one(
        `UPDATE step_results
            SET result = $3, note = $4
          WHERE run_id = $1 AND id = $2
          RETURNING id`,
        [runId, stepResultId, result, note],
      );
      return row !== null;
    },

    listRuns(testCaseId) {
      return all(
        `SELECT id, started_at
           FROM test_runs
          WHERE test_case_id = $1
          ORDER BY id DESC`,
        [testCaseId],
      );
    },

    listRunStepResults(testCaseId) {
      return all(
        `SELECT s.run_id, s.result
           FROM step_results s
           JOIN test_runs r ON r.id = s.run_id
          WHERE r.test_case_id = $1`,
        [testCaseId],
      );
    },

    listLatestStepResults(projectId) {
      return all(
        `SELECT r.test_case_id, s.result
           FROM step_results s
           JOIN test_runs r ON r.id = s.run_id
           JOIN test_cases t ON t.id = r.test_case_id
          WHERE t.project_id = $1
            AND r.id = (SELECT MAX(id) FROM test_runs WHERE test_case_id = r.test_case_id)`,
        [projectId],
      );
    },

    listSprints(projectId) {
      return all(
        `SELECT s.id, s.name, s.state,
                to_char(s.start_date, 'YYYY-MM-DD') AS start_date,
                to_char(s.end_date, 'YYYY-MM-DD') AS end_date,
                (SELECT count(*)::int FROM sprint_requirements sr WHERE sr.sprint_id = s.id) AS requirement_count
           FROM sprints s
          WHERE s.project_id = $1
          ORDER BY s.id DESC`,
        [projectId],
      );
    },

    getSprint(id) {
      return one(
        `SELECT s.id, s.name, s.goal, s.state, s.project_id, p.name AS project_name,
                to_char(s.start_date, 'YYYY-MM-DD') AS start_date,
                to_char(s.end_date, 'YYYY-MM-DD') AS end_date
           FROM sprints s
           JOIN projects p ON p.id = s.project_id
          WHERE s.id = $1`,
        [id],
      );
    },

    async createSprint(projectId, { name, goal, start_date, end_date }) {
      const row = await one(
        `INSERT INTO sprints (project_id, name, goal, start_date, end_date)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [projectId, name, goal, start_date, end_date],
      );
      return row.id;
    },

    setSprintState(sprintId, state) {
      return all('UPDATE sprints SET state = $2 WHERE id = $1', [sprintId, state]);
    },

    listSprintRequirements(sprintId) {
      return all(
        `SELECT r.id, r.title, e.title AS epic_title
           FROM sprint_requirements sr
           JOIN requirements r ON r.id = sr.requirement_id
           JOIN epics e ON e.id = r.epic_id
          WHERE sr.sprint_id = $1
          ORDER BY r.id`,
        [sprintId],
      );
    },

    addSprintRequirement(sprintId, requirementId) {
      return all(
        `INSERT INTO sprint_requirements (sprint_id, requirement_id)
         SELECT s.id, r.id
           FROM sprints s
           JOIN epics e ON e.project_id = s.project_id
           JOIN requirements r ON r.epic_id = e.id
          WHERE s.id = $1 AND r.id = $2
         ON CONFLICT DO NOTHING`,
        [sprintId, requirementId],
      );
    },

    listSprintLinks(projectId) {
      return all(
        `SELECT sr.sprint_id, sr.requirement_id
           FROM sprint_requirements sr
           JOIN sprints s ON s.id = sr.sprint_id
          WHERE s.project_id = $1`,
        [projectId],
      );
    },

    removeSprintRequirement(sprintId, requirementId) {
      return all(
        'DELETE FROM sprint_requirements WHERE sprint_id = $1 AND requirement_id = $2',
        [sprintId, requirementId],
      );
    },
  };
}

module.exports = createStore;
