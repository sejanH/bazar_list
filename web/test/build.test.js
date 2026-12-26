// The production build: bundle + generated service worker.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { WEB_ROOT, loadScripts } from './helpers.js';

const APP = path.join(WEB_ROOT, 'static/dist/app.js');
const SW = path.join(WEB_ROOT, 'static/sw.js');

before(() => {
  execFileSync(process.execPath, ['build.mjs'], { cwd: WEB_ROOT, stdio: 'pipe' });
});

test('bundle is written', () => {
  assert.ok(fs.statSync(APP).size > 0);
});

test('service worker precaches the bundle under a content-hashed cache name', () => {
  const sw = fs.readFileSync(SW, 'utf8');
  assert.ok(sw.includes("'/dist/app.js'"));
  assert.ok(!sw.includes('__BUILD_HASH__'));
  assert.match(sw, /bazarlist-shell-[0-9a-f]{10}/);
});

test('service worker precache bypasses the HTTP cache', () => {
  assert.ok(fs.readFileSync(SW, 'utf8').includes("cache: 'reload'"));
});

test('bundle defines the data-layer globals', () => {
  const { win } = loadScripts(['static/dist/app.js']);
  assert.ok(win.appDB, 'appDB');
  assert.ok(win.syncEngine, 'syncEngine');
  assert.ok(win.liveClient, 'liveClient');
});

test('bundle exposes the router factory', () => {
  const { win } = loadScripts(['static/dist/app.js']);
  assert.equal(typeof win.createAppRouter, 'function');
});

// Runs the generated service worker's fetch handler with the network down.
async function offlineNavigation(cacheEntries) {
  const listeners = {};
  const ctx = {
    self: { addEventListener: (t, cb) => { listeners[t] = cb; } },
    caches: { match: async (url) => cacheEntries[url] },
    fetch: async () => { throw new TypeError('Failed to fetch'); },
    URL, Request: class { constructor(u) { this.url = u; } }, Promise, console,
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SW, 'utf8'), ctx);
  let responded;
  listeners.fetch({
    request: { url: 'http://localhost/#/lists', mode: 'navigate' },
    respondWith: (p) => { responded = p; },
  });
  return responded;
}

test('offline navigation serves the cached shell, not the redirected /index.html', async () => {
  // Go's FileServer answers /index.html with a 301 to /, so that cache entry is redirected;
  // browsers reject a redirected response for a navigation (net::ERR_FAILED).
  const res = await offlineNavigation({
    '/index.html': { redirected: true, body: 'redirected' },
    '/': { redirected: false, body: 'shell' },
  });
  assert.equal(res && res.body, 'shell');
});

// Runs the generated service worker's fetch handler for one request.
async function swFetch(url, { network, cached = {} }) {
  const listeners = {};
  const put = [];
  const ctx = {
    self: { addEventListener: (t, cb) => { listeners[t] = cb; } },
    caches: {
      match: async (req) => cached[typeof req === 'string' ? req : new URL(req.url).pathname],
      open: async () => ({ put: async (req, res) => put.push(res) }),
    },
    fetch: async () => network,
    URL, Request: class { constructor(u) { this.url = u; } }, Promise, console,
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SW, 'utf8'), ctx);
  let responded;
  listeners.fetch({ request: { url, mode: 'cors', clone() { return this; } }, respondWith: (p) => { responded = p; } });
  return { res: await responded, put };
}

test('bundle is served from the network when online so a release never runs a stale app.js', async () => {
  const network = { status: 200, type: 'basic', body: 'new', clone() { return this; } };
  const { res } = await swFetch('http://localhost/dist/app.js', { network, cached: { '/dist/app.js': { body: 'old' } } });
  assert.equal(res.body, 'new');
});

test('bundle falls back to the cached copy offline', async () => {
  const listeners = {};
  const ctx = {
    self: { addEventListener: (t, cb) => { listeners[t] = cb; } },
    caches: { match: async () => ({ body: 'cached' }), open: async () => ({ put: async () => {} }) },
    fetch: async () => { throw new TypeError('Failed to fetch'); },
    URL, Request: class { constructor(u) { this.url = u; } }, Promise, console,
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SW, 'utf8'), ctx);
  let responded;
  listeners.fetch({ request: { url: 'http://localhost/dist/app.js', mode: 'cors' }, respondWith: (p) => { responded = p; } });
  assert.equal((await responded).body, 'cached');
});
