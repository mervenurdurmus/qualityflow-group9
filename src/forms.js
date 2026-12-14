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

module.exports = { LIMITS, toId, readProjectForm, readEpicForm, readRequirementForm };
