// The production build: bundle + generated service worker.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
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
