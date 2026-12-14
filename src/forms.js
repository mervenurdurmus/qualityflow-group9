// Reading what the browser sends: ids in the URL and fields of a form.
//
// Everything arrives as text and none of it can be trusted, so every form has
// one function here that trims its fields and checks them. Each returns
//
//   { values, error }
//
// values: the cleaned fields, named like the database columns.
// error:  null when the form is fine, otherwise a message for the user.
const { isPriority } = require('./priority');
const { REQUIREMENT_STATUSES } = require('./status');

// Also used by the templates for the maxlength of the inputs (see app.js).
const LIMITS = { title: 120, text: 4000 };

const MAX_ID = 2_147_483_647; // largest value of a PostgreSQL INTEGER

// One field as trimmed text. A missing field counts as empty, and so does a
// repeated one (the body parser turns those into an array).
function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// The id from a URL such as /projects/12, or null when it is not a valid id.
// Routes answer 404 for null, so "/projects/abc" never reaches the database.
function toId(value) {
  if (!/^[0-9]+$/.test(value)) {
    return null;
  }
  const id = Number(value);
  return id >= 1 && id <= MAX_ID ? id : null;
}

// Checks one field. Returns a message, or null when the field is fine.
function check(label, value, { required = false, max }) {
  if (required && value === '') {
    return `${label} is required.`;
  }
  if (value.length > max) {
    return `${label} must be at most ${max} characters.`;
  }
  return null;
}

// `a ?? b` below means: the first message that is not null.

function readProjectForm(body = {}) {
  const values = {
    name: text(body.name),
    description: text(body.description),
  };
  const error =
    check('Name', values.name, { required: true, max: LIMITS.title }) ??
    check('Description', values.description, { max: LIMITS.text });
  return { values, error };
}

function readEpicForm(body = {}) {
  const values = {
    title: text(body.title),
    description: text(body.description),
    priority: text(body.priority),
  };
  const error =
    check('Title', values.title, { required: true, max: LIMITS.title }) ??
    check('Description', values.description, { max: LIMITS.text }) ??
    (isPriority(values.priority) ? null : 'Priority must be high, medium or low.');
  return { values, error };
}

function readRequirementForm(body = {}) {
  const values = {
    title: text(body.title),
    description: text(body.description),
    acceptance_criteria: text(body.acceptance_criteria),
  };
  const error =
    check('Title', values.title, { required: true, max: LIMITS.title }) ??
    check('Description', values.description, { max: LIMITS.text }) ??
    check('Acceptance criteria', values.acceptance_criteria, { required: true, max: LIMITS.text });
  return { values, error };
}

function readTestCaseForm(body = {}) {
  const values = {
    title: text(body.title),
    description: text(body.description),
  };
  const error =
    check('Title', values.title, { required: true, max: LIMITS.title }) ??
    check('Description', values.description, { max: LIMITS.text });
  return { values, error };
}

function readStepForm(body = {}) {
  const values = {
    action: text(body.action),
    expected: text(body.expected),
  };
  const error =
    check('Action', values.action, { required: true, max: LIMITS.text }) ??
    check('Expected result', values.expected, { max: LIMITS.text });
  return { values, error };
}

// The ticked checkboxes of the "covers requirements" form, as a list of ids.
// The browser sends nothing when no box is ticked, one text when one is
// ticked and a list when several are; [].concat() turns all three into a list.
// Anything that is not a valid id is dropped.
function readRequirementIds(body = {}) {
  const ids = [].concat(body.requirement_ids ?? []).map(toId);
  return ids.filter((id) => id !== null);
}

// A date typed into <input type="date"> arrives as text like 2026-12-31.
// Checks the shape, a sensible year, and that the day exists: an impossible
// day such as 2026-02-31 either fails to parse or rolls over into March, so
// turning it back into text no longer gives what was typed.
function isDate(value) {
  if (!/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function checkDate(label, value) {
  return value === null || isDate(value) ? null : `${label} must be a valid date.`;
}

function readSprintForm(body = {}) {
  const values = {
    name: text(body.name),
    goal: text(body.goal),
    // Dates are optional: an empty field is saved as NULL.
    start_date: text(body.start_date) || null,
    end_date: text(body.end_date) || null,
  };
  const error =
    check('Name', values.name, { required: true, max: LIMITS.title }) ??
    check('Goal', values.goal, { max: LIMITS.text }) ??
    checkDate('Start date', values.start_date) ??
    checkDate('End date', values.end_date) ??
    // Text in the form YYYY-MM-DD sorts like the dates themselves.
    (values.start_date && values.end_date && values.end_date < values.start_date
      ? 'End date cannot be before the start date.'
      : null);
  return { values, error };
}

// The filters of the requirement list, read from the address:
//   /projects/1/requirements?epic=3&status=failed&sprint=2
// Anything missing or not valid becomes null, which means "do not filter".
function readRequirementFilter(query = {}) {
  const knownStatus = REQUIREMENT_STATUSES.some((status) => status.key === query.status);
  return {
    epicId: toId(query.epic ?? ''),
    status: knownStatus ? query.status : null,
    sprintId: toId(query.sprint ?? ''),
  };
}

// The Pass / Fail buttons of one step in a run. Both buttons are named
// "result"; the browser sends the value of the one that was pressed.
function readStepResultForm(body = {}) {
  const values = {
    result: text(body.result),
    note: text(body.note),
  };
  const error =
    (['pass', 'fail'].includes(values.result) ? null : 'Choose pass or fail.') ??
    check('Note', values.note, { max: LIMITS.text });
  return { values, error };
}

module.exports = {
  LIMITS,
  toId,
  readProjectForm,
  readEpicForm,
  readRequirementForm,
  readTestCaseForm,
  readStepForm,
  readRequirementIds,
  readStepResultForm,
  readSprintForm,
  readRequirementFilter,
};
