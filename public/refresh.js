const REFRESH_MS = 5000;

const target = document.querySelector('[data-refresh-url]');

async function refresh() {
  const response = await fetch(target.dataset.refreshUrl).catch(() => null);
  if (response?.ok) {
    target.innerHTML = await response.text();
  }
}

if (target) {
  setInterval(refresh, REFRESH_MS);
}
