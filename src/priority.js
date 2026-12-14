// Epic priorities (FR-04). The order of this list is the order on the page:
// high first, low last.
const PRIORITIES = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

// Position of a priority in the list above: 0 for high, 1 for medium, 2 for
// low, and -1 for anything that is not a priority.
function rank(priority) {
  return PRIORITIES.findIndex((p) => p.value === priority);
}

function isPriority(value) {
  return rank(value) !== -1;
}

// Returns a new list with the most important epics first. Epics with the same
// priority keep the order they were created in (lower id first).
function sortByPriority(epics) {
  return epics.toSorted((a, b) => rank(a.priority) - rank(b.priority) || a.id - b.id);
}

module.exports = { PRIORITIES, isPriority, sortByPriority };
