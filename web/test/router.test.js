// Hash router: screen addresses for reload / back / forward.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, createRouter } from '../src/router.js';

const SUMMARY = { name: 'summary', params: {} };

function fakeWindow(hash = '') {
  const handlers = {};
  const win = {
    location: { hash },
    pushes: [],
    replaces: [],
    history: {
      pushState: (_s, _t, url) => { win.pushes.push(url); win.location.hash = url; },
      replaceState: (_s, _t, url) => { win.replaces.push(url); win.location.hash = url; },
    },
    addEventListener: (type, cb) => { (handlers[type] = handlers[type] || []).push(cb); },
    fire: (type) => (handlers[type] || []).forEach(cb => cb({ type })),
  };
  return win;
}

function setup({ hash = '', loggedIn = true } = {}) {
  const win = fakeWindow(hash);
  const routes = [];
  const router = createRouter({ onRoute: r => routes.push(r), isLoggedIn: () => loggedIn, win });
  return { win, routes, router };
}

test('parseRoute maps empty, root, summary and unknown hashes to summary', () => {
  for (const h of ['', '#', '#/', '#/summary', '#/bogus', '#/list/', '#/list']) {
    assert.deepEqual(parseRoute(h), SUMMARY, h);
  }
});

test('parseRoute recognizes lists, cards and login', () => {
  assert.deepEqual(parseRoute('#/lists'), { name: 'lists', params: {} });
  assert.deepEqual(parseRoute('#/cards'), { name: 'cards', params: {} });
  assert.deepEqual(parseRoute('#/login'), { name: 'login', params: {} });
});

test('parseRoute gives numeric list ids as numbers', () => {
  const r = parseRoute('#/list/42');
  assert.deepEqual(r, { name: 'list', params: { id: 42 } });
  assert.equal(typeof r.params.id, 'number');
});

test('parseRoute keeps temp list ids as strings', () => {
  assert.deepEqual(parseRoute('#/list/temp_list_1_ab'), { name: 'list', params: { id: 'temp_list_1_ab' } });
});

test('start logged out keeps deep link as pending', () => {
  const { routes, router } = setup({ hash: '#/list/42', loggedIn: false });
  router.start();
  assert.deepEqual(routes, [{ name: 'login', params: {} }]);
  assert.deepEqual(router.takePendingRoute(), { name: 'list', params: { id: 42 } });
  assert.deepEqual(router.takePendingRoute(), SUMMARY);
});

test('start logged in renders current route', () => {
  const { routes, router } = setup({ hash: '#/cards' });
  router.start();
  assert.deepEqual(routes, [{ name: 'cards', params: {} }]);
});

test('start logged in on login hash goes to summary', () => {
  const { routes, router } = setup({ hash: '#/login' });
  router.start();
  assert.deepEqual(routes, [SUMMARY]);
});

test('record pushes once and suppresses its own hashchange', () => {
  const { win, routes, router } = setup({ hash: '#/summary' });
  router.start();
  routes.length = 0;
  router.record('#/lists');
  router.record('#/lists');
  assert.deepEqual(win.pushes, ['#/lists']);
  win.fire('hashchange');
  assert.deepEqual(routes, []);
});

test('record of the route just started does not push', () => {
  const { win, router } = setup({ hash: '#/cards' });
  router.start();
  router.record('#/cards'); // showCardsPage() records its own route during start
  assert.deepEqual(win.pushes, []);
});

test('back navigation renders previous route once', () => {
  const { win, routes, router } = setup({ hash: '#/summary' });
  router.start();
  router.record('#/list/42');
  routes.length = 0;
  win.location.hash = '#/cards';
  win.fire('popstate');
  win.fire('hashchange');
  assert.deepEqual(routes, [{ name: 'cards', params: {} }]);
});

test('replace uses replaceState', () => {
  const { win, router } = setup({ hash: '#/list/temp_list_1' });
  router.start();
  router.replace('#/list/42');
  assert.deepEqual(win.replaces, ['#/list/42']);
  assert.deepEqual(win.pushes, []);
});

test('record of same screen under another spelling replaces instead of pushing', () => {
  const { win, router } = setup({ hash: '' }); // fresh load at /
  router.start();
  router.record('#/summary');
  assert.deepEqual(win.pushes, []);
  assert.deepEqual(win.replaces, ['#/summary']);
});
