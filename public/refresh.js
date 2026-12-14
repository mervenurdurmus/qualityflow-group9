// Keeps a part of the page up to date without reloading it (FR-23).
//
// Used on two pages: the sprint board and the project list. The part that
// refreshes carries a data-refresh-url attribute with the address that returns
// only that part (GET /sprints/:id/board, GET /projects/list). Every 5 seconds
// this script asks for it and puts the answer in place of the old content.
// When a tester records a result in another window, the card moves to its new
// column and the project's bar changes colour by themselves.
//
// The server sends finished HTML that it has already escaped, the same HTML
// it puts into the full page, so it is safe to insert as it is.
const REFRESH_MS = 5000;

const target = document.querySelector('[data-refresh-url]');

async function refresh() {
  try {
    const response = await fetch(target.dataset.refreshUrl);
    if (response.ok) {
      target.innerHTML = await response.text();
    }
  } catch {
    // Server not reachable for a moment: keep what is shown and try again
    // at the next tick.
  }
}

if (target) {
  setInterval(refresh, REFRESH_MS);
}
