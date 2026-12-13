// Database schema, applied at every startup by db.migrate().
//
// Every statement is idempotent (IF NOT EXISTS), so running it again on a
// database that already has the tables changes nothing. Later schema changes
// must be added the same way, e.g. ALTER TABLE ... ADD COLUMN IF NOT EXISTS.
//
// Traceability chain: project -> epic -> requirement -> test case -> step -> result.
// Statuses (test passed/failed, requirement verified/failed/...) are NOT stored:
// they are derived from step_results every time they are shown.
module.exports = `
CREATE TABLE IF NOT EXISTS projects (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  archived    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS epics (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  priority    TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS requirements (
  id                  SERIAL PRIMARY KEY,
  epic_id             INTEGER NOT NULL REFERENCES epics(id) ON DELETE CASCADE,
  title               TEXT NOT NULL,
  description         TEXT NOT NULL DEFAULT '',
  acceptance_criteria TEXT NOT NULL DEFAULT '',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sprints (
  id         SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  goal       TEXT NOT NULL DEFAULT '',
  start_date DATE,
  end_date   DATE,
  state      TEXT NOT NULL DEFAULT 'planned' CHECK (state IN ('planned', 'active', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A requirement can be planned into a sprint (many-to-many).
CREATE TABLE IF NOT EXISTS sprint_requirements (
  sprint_id      INTEGER NOT NULL REFERENCES sprints(id) ON DELETE CASCADE,
  requirement_id INTEGER NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
  PRIMARY KEY (sprint_id, requirement_id)
);

CREATE TABLE IF NOT EXISTS test_cases (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A test case can cover one or more requirements (many-to-many).
CREATE TABLE IF NOT EXISTS test_case_requirements (
  test_case_id   INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
  requirement_id INTEGER NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
  PRIMARY KEY (test_case_id, requirement_id)
);

-- "position" gives the steps their order inside a test case (1, 2, 3, ...).
CREATE TABLE IF NOT EXISTS test_steps (
  id           SERIAL PRIMARY KEY,
  test_case_id INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
  position     INTEGER NOT NULL,
  action       TEXT NOT NULL,
  expected     TEXT NOT NULL DEFAULT ''
);

-- One execution of a test case. finished_at stays NULL while it is running.
CREATE TABLE IF NOT EXISTS test_runs (
  id           SERIAL PRIMARY KEY,
  test_case_id INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ
);

-- One row per step of a run. The step text is copied in when the run starts,
-- so the history stays correct even if the test case is edited afterwards.
-- result is NULL until the QA analyst sets pass or fail.
CREATE TABLE IF NOT EXISTS step_results (
  id           SERIAL PRIMARY KEY,
  run_id       INTEGER NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
  position     INTEGER NOT NULL,
  action       TEXT NOT NULL,
  expected     TEXT NOT NULL DEFAULT '',
  result       TEXT CHECK (result IN ('pass', 'fail')),
  note         TEXT NOT NULL DEFAULT '',
  evidence_url TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS epics_project_idx        ON epics(project_id);
CREATE INDEX IF NOT EXISTS requirements_epic_idx    ON requirements(epic_id);
CREATE INDEX IF NOT EXISTS sprints_project_idx      ON sprints(project_id);
CREATE INDEX IF NOT EXISTS test_cases_project_idx   ON test_cases(project_id);
CREATE INDEX IF NOT EXISTS test_steps_case_idx      ON test_steps(test_case_id, position);
CREATE INDEX IF NOT EXISTS test_runs_case_idx       ON test_runs(test_case_id, started_at DESC);
CREATE INDEX IF NOT EXISTS step_results_run_idx     ON step_results(run_id, position);
`;
