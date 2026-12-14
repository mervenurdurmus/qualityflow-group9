const { isPriority } = require('./priority');
const { REQUIREMENT_STATUSES } = require('./status');

const LIMITS = { title: 120, text: 4000 };

const MAX_ID = 2_147_483_647;

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function toId(value) {
  if (!/^[0-9]+$/.test(value)) {
    return null;
  }
  const id = Number(value);
  return id >= 1 && id <= MAX_ID ? id : null;
}

function check(label, value, { required = false, max }) {
  if (required && value === '') {
    return `${label} is required.`;
  }
  if (value.length > max) {
    return `${label} must be at most ${max} characters.`;
  }
  return null;
}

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

function readRequirementIds(body = {}) {
  const ids = [].concat(body.requirement_ids ?? []).map(toId);
  return ids.filter((id) => id !== null);
}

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
    start_date: text(body.start_date) || null,
    end_date: text(body.end_date) || null,
  };
  const error =
    check('Name', values.name, { required: true, max: LIMITS.title }) ??
    check('Goal', values.goal, { max: LIMITS.text }) ??
    checkDate('Start date', values.start_date) ??
    checkDate('End date', values.end_date) ??
    (values.start_date && values.end_date && values.end_date < values.start_date
      ? 'End date cannot be before the start date.'
      : null);
  return { values, error };
}

function readRequirementFilter(query = {}) {
  const knownStatus = REQUIREMENT_STATUSES.some((status) => status.key === query.status);
  return {
    epicId: toId(query.epic ?? ''),
    status: knownStatus ? query.status : null,
    sprintId: toId(query.sprint ?? ''),
  };
}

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
