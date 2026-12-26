// Tiny hash router: gives each screen an address (#/summary, #/lists, #/cards,
// #/list/:id, #/login) so reload, back and forward land on the right screen.
// Screens stay in charge of rendering: they call record() when shown, and the
// router calls onRoute() only for navigation the app did not start itself.
// Each history entry the router writes carries { bz: depth }, the number of
// in-app screens before it, so back() knows whether there is one to return to.

const SIMPLE_ROUTES = new Set(['summary', 'lists', 'cards', 'login']);
const SUMMARY = () => ({ name: 'summary', params: {} });
const LOGIN = () => ({ name: 'login', params: {} });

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
  const depth = () => (win.history.state && win.history.state.bz) || 0;

  // Logged out, every screen is the login screen; remember where the user was going.
  function routeFor(hash) {
    const route = parseRoute(hash);
    if (!isLoggedIn()) {
      if (route.name !== 'login') pending = route;
      return LOGIN();
    }
    return route.name === 'login' ? SUMMARY() : route;
  }

  function handle() {
    const hash = win.location.hash;
    // popstate and hashchange can both fire for one navigation; handle it once.
    if (hash === lastHash) return;
    lastHash = hash;
    onRoute(routeFor(hash));
  }

  function replace(hash) {
    win.history.replaceState({ bz: depth() }, '', hash);
    lastHash = hash;
  }

  win.addEventListener('popstate', handle);
  win.addEventListener('hashchange', handle);

  return {
    start() {
      lastHash = win.location.hash;
      onRoute(routeFor(lastHash));
    },

    // A screen was shown: put its address in the URL without re-rendering.
    record(hash) {
      if (hash === lastHash) return;
      const current = lastHash === null ? null : parseRoute(lastHash);
      // Same screen under another spelling ('' vs '#/summary'), or leaving the login
      // screen: rewrite the entry instead of adding a Back step to it.
      if (current && (current.name === 'login' || sameRoute(parseRoute(hash), current))) {
        replace(hash);
        return;
      }
      win.history.pushState({ bz: depth() + 1 }, '', hash);
      lastHash = hash;
    },

    replace,

    // In-app "back": return to the previous screen if the app has one in history,
    // otherwise show the fallback in place (no new entry to bounce back into).
    back(fallbackHash) {
      if (depth() > 0) {
        win.history.back();
        return;
      }
      replace(fallbackHash);
      onRoute(routeFor(fallbackHash));
    },

    takePendingRoute() {
      const route = pending || SUMMARY();
      pending = null;
      return route;
    },
  };
}
