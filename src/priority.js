const PRIORITIES = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

function rank(priority) {
  return PRIORITIES.findIndex((p) => p.value === priority);
}

function isPriority(value) {
  return rank(value) !== -1;
}

function sortByPriority(epics) {
  return epics.toSorted((a, b) => rank(a.priority) - rank(b.priority) || a.id - b.id);
}

module.exports = { PRIORITIES, isPriority, sortByPriority };
