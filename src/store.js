// All SQL of the app lives in this file. Routes call these functions and never
// write SQL themselves.
//
// createStore(db) takes the object from src/db.js. Tests pass a fake one.
//
// Every value that comes from a user goes in as a parameter ($1, $2, ...) and
// is sent to PostgreSQL separately from the SQL text. User input is never
// glued into the SQL string, which is what prevents SQL injection.
function createStore(db) {
  // Runs a query and returns all rows.
  async function all(sql, params) {
    const result = await db.query(sql, params);
    return result.rows;
  }

  // Runs a query and returns the first row, or null when there is none.
  async function one(sql, params) {
    const rows = await all(sql, params);
    return rows[0] ?? null;
  }

  return {
    // ---------- Projects ----------

    // Every project, newest first. "archived" tells the page which list it
    // belongs in (FR-03).
    listProjects() {
      return all('SELECT id, name, description, archived FROM projects ORDER BY id DESC');
    },

    getProject(id) {
      return one('SELECT id, name, description, archived FROM projects WHERE id = $1', [id]);
    },

    updateProject(id, { name, description }) {
      return all('UPDATE projects SET name = $2, description = $3 WHERE id = $1', [id, name, description]);
    },

    // Archiving hides a project from the main list. Nothing is deleted, so it
    // can be restored (archived = false) with everything still in place.
    setProjectArchived(id, archived) {
      return all('UPDATE projects SET archived = $2 WHERE id = $1', [id, archived]);
    },

    // Returns the id of the new project.
    async createProject({ name, description }) {
      const row = await one(
        'INSERT INTO projects (name, description) VALUES ($1, $2) RETURNING id',
        [name, description],
      );
      return row.id;
    },

    // ---------- Epics ----------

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

    // Deleting an epic also deletes its requirements: the tables are declared
    // with ON DELETE CASCADE (src/schema.js), so PostgreSQL does it by itself.
    deleteEpic(id) {
      return all('DELETE FROM epics WHERE id = $1', [id]);
    },

    // ---------- Requirements ----------

    // Every requirement of a project. A requirement belongs to an epic and the
    // epic belongs to the project, hence the JOIN.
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

    // One requirement together with the names of its epic and project, which
    // the page needs for the "Projects / project / epic" trail.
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

    // ---------- Test cases ----------

    // step_count is counted by a small query inside the query. count() gives a
    // 64-bit number, which pg hands over as text, hence the ::int.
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

    // Makes a copy of a test case with its steps and its requirement links,
    // and returns the id of the copy (FR-13). Runs are not copied: the copy
    // has never been run. left(..., $2) keeps the new title within the limit.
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

    // ---------- Steps ----------

    listSteps(testCaseId) {
      return all(
        `SELECT id, position, action, expected
           FROM test_steps
          WHERE test_case_id = $1
          ORDER BY position`,
        [testCaseId],
      );
    },

    // Adds the step at the end. The new position is worked out inside the
    // INSERT itself: highest position so far + 1, or 1 for the first step
    // (MAX of nothing is NULL, COALESCE turns that into 0).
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

    // Gives the steps the positions 1, 2, 3, ... in the order of the given ids.
    // unnest(...) WITH ORDINALITY turns the list [7, 5, 9] into the rows
    // (7, 1), (5, 2), (9, 3): each id with its place in the list. The UPDATE
    // then copies that place into the step with the same id.
    setStepOrder(testCaseId, stepIds) {
      return all(
        `UPDATE test_steps s
            SET position = o.position
           FROM unnest($2::int[]) WITH ORDINALITY AS o(id, position)
          WHERE s.id = o.id AND s.test_case_id = $1`,
        [testCaseId, stepIds],
      );
    },

    // ---------- Links between test cases and requirements ----------

    // Ids of the requirements this test case covers.
    async listLinkedRequirementIds(testCaseId) {
      const rows = await all(
        'SELECT requirement_id FROM test_case_requirements WHERE test_case_id = $1',
        [testCaseId],
      );
      return rows.map((row) => row.requirement_id);
    },

    // Makes the test case cover exactly the given requirements.
    //   1. remove the links that are no longer ticked
    //   2. add the ticked ones that are missing
    // The JOINs in step 2 only find requirements of the test case's own
    // project, so an id from another project is silently ignored.
    // ANY($2::int[]) means "is one of the ids in this list".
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

    // The test cases that cover one requirement (FR-08).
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

    // Every (requirement, test case) pair of a project.
    listLinks(projectId) {
      return all(
        `SELECT link.requirement_id, link.test_case_id
           FROM test_case_requirements link
           JOIN test_cases t ON t.id = link.test_case_id
          WHERE t.project_id = $1`,
        [projectId],
      );
    },

    // ---------- Test runs ----------

    // Starts a run of a test case and returns its id (FR-18).
    // The steps are copied into step_results, with no result yet. Because the
    // run has its own copy, editing the test case later does not change what
    // an old run shows.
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

    // Records pass or fail for one step of a run (FR-19). "AND run_id = $1"
    // makes sure the step really belongs to that run. Returns false when no
    // such step exists.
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

    // The runs of one test case, newest first (FR-24).
    listRuns(testCaseId) {
      return all(
        `SELECT id, started_at
           FROM test_runs
          WHERE test_case_id = $1
          ORDER BY id DESC`,
        [testCaseId],
      );
    },

    // The step results of all those runs, one row per step.
    listRunStepResults(testCaseId) {
      return all(
        `SELECT s.run_id, s.result
           FROM step_results s
           JOIN test_runs r ON r.id = s.run_id
          WHERE r.test_case_id = $1`,
        [testCaseId],
      );
    },

    // For every test case of a project: the step results of its LATEST run,
    // one row per step. The latest run is the one with the highest id. Test
    // cases that were never run give no rows.
    // This is the raw material for all statuses (see src/status.js).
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

    // ---------- Sprints ----------

    // Dates are read as text ('2026-12-31') with to_char. Left alone, pg turns
    // a DATE into a JavaScript Date with a time zone, which can show the day
    // before; plain text avoids that.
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

    // A new sprint starts in the state 'planned' (the column's default).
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

    // The requirements planned into a sprint.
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

    // Puts a requirement into a sprint (FR-15). Same idea as linking a test
    // case: the JOINs only find a requirement of the sprint's own project, and
    // adding one that is already there changes nothing.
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

    // Every (sprint, requirement) pair of a project, for the sprint filter.
    listSprintLinks(projectId) {
      return all(
        `SELECT sr.sprint_id, sr.requirement_id
           FROM sprint_requirements sr
           JOIN sprints s ON s.id = sr.sprint_id
          WHERE s.project_id = $1`,
        [projectId],
      );
    },

    // Takes a requirement out of a sprint (FR-16). The requirement itself stays.
    removeSprintRequirement(sprintId, requirementId) {
      return all(
        'DELETE FROM sprint_requirements WHERE sprint_id = $1 AND requirement_id = $2',
        [sprintId, requirementId],
      );
    },
  };
}

module.exports = createStore;
