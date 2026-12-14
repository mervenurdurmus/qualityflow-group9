// Keeps the sprint board up to date without reloading the page (FR-23).
//
// Every 5 seconds it asks the server for the board alone
// (GET /sprints/:id/board, the address is in the data-board-url attribute)
// and puts the answer in place of the old board. When a tester records a
// result in another window, the card moves to its new column by itself.
//
// The server sends finished HTML that it has already escaped, the same HTML
// it puts into the full page, so it is safe to insert as it is.
const REFRESH_MS = 5000;

const board = document.querySelector('[data-board-url]');

async function refreshBoard() {
  try {
    const response = await fetch(board.dataset.boardUrl);
    if (response.ok) {
      board.innerHTML = await response.text();
    }
  } catch {
    // Server not reachable for a moment: keep the last board and try again
    // at the next tick.
  }
}

if (board) {
  setInterval(refreshBoard, REFRESH_MS);
}
