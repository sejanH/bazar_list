// Tiny hash router: gives each screen an address (#/summary, #/lists, #/cards,
// #/list/:id, #/login) so reload, back and forward land on the right screen.
// Screens stay in charge of rendering: they call record() when shown, and the
// router calls onRoute() only for navigation the app did not start itself.

const SIMPLE_ROUTES = new Set(['summary', 'lists', 'cards', 'login']);
const SUMMARY = () => ({ name: 'summary', params: {} });

export function parseRoute(hash) {
  const parts = String(hash || '').replace(/^#\/?/, '').split('/');
  const [name, id] = parts;
  if (SIMPLE_ROUTES.has(name) && parts.length === 1) return { name, params: {} };
  if (name === 'list' && id && parts.length === 2) {
    return { name: 'list', params: { id: /^\d+$/.test(id) ? Number(id) : decodeURIComponent(id) } };
  }
  return SUMMARY();
}

function sameRoute(a, b) {
  return a.name === b.name && String(a.params.id) === String(b.params.id);
}

export function createRouter({ onRoute, isLoggedIn, win = window }) {
  let lastHash = null;
  let pending = null;

  function handle() {
    const hash = win.location.hash;
    // popstate and hashchange can both fire for one navigation; handle it once.
    if (hash === lastHash) return;
    lastHash = hash;
    const route = parseRoute(hash);
    onRoute(route.name === 'login' && isLoggedIn() ? SUMMARY() : route);
  }

  win.addEventListener('popstate', handle);
  win.addEventListener('hashchange', handle);

  return {
    start() {
      lastHash = win.location.hash;
      const route = parseRoute(lastHash);
      if (!isLoggedIn()) {
        pending = route;
        onRoute({ name: 'login', params: {} });
      } else {
        onRoute(route.name === 'login' ? SUMMARY() : route);
      }
    },

    // A screen was shown: put its address in the URL without re-rendering.
    record(hash) {
      if (hash === lastHash) return;
      // Same screen under another spelling (e.g. '' vs '#/summary'): no new history entry.
      const write = lastHash !== null && sameRoute(parseRoute(hash), parseRoute(lastHash))
        ? win.history.replaceState : win.history.pushState;
      write.call(win.history, null, '', hash);
      lastHash = hash;
    },

    replace(hash) {
      win.history.replaceState(null, '', hash);
      lastHash = hash;
    },

    takePendingRoute() {
      const route = pending && pending.name !== 'login' ? pending : SUMMARY();
      pending = null;
      return route;
    },
  };
}
