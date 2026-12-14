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

    listProjects() {
      return all(
        `SELECT id, name, description
           FROM projects
          WHERE NOT archived
          ORDER BY id DESC`,
      );
    },

    getProject(id) {
      return one('SELECT id, name, description FROM projects WHERE id = $1', [id]);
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

    // ---------- Requirements ----------

    // Every requirement of a project. A requirement belongs to an epic and the
    // epic belongs to the project, hence the JOIN.
    listRequirements(projectId) {
      return all(
        `SELECT r.id, r.epic_id, r.title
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
  };
}

module.exports = createStore;
