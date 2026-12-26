// Regression tests for the offline outbox + sync engine (web/src/db.js, web/src/sync.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeServer, loadScripts } from './helpers.js';

const DATA_LAYER = ['src/db.js', 'src/sync.js'];

async function seedOfflineListWithItem(win) {
  const db = win.appDB;
  await db.saveList({ id: 'temp_list_1', user_id: 1, name: 'Groceries', date: '2026-12-26', items: [], _is_local_only: true });
  await db.queueOutbox('CREATE_LIST', { name: 'Groceries', date: '2026-12-26' }, 'temp_list_1');
  const list = await db.getList('temp_list_1');
  list.items.push({ id: 'temp_item_1', list_id: 'temp_list_1', name: 'Rice', price: 80, purchased: false });
  await db.saveList(list);
  await db.queueOutbox('CREATE_ITEM', { name: 'Rice', price: 80, purchased: false }, 'temp_item_1', 'temp_list_1');
}

// List POST succeeds, connection drops on the item POST, then the page reloads.
async function syncListThenReload(server) {
  const first = loadScripts(DATA_LAYER, { server });
  await seedOfflineListWithItem(first.win);
  server.dropItemPost = true;
  await first.win.syncEngine.sync();
  server.dropItemPost = false;
  const reloaded = loadScripts(DATA_LAYER, { server, indexedDB: first.indexedDB });
  await reloaded.win.syncEngine.sync();
  return reloaded.win;
}

test('getList finds list opened with string id after normalization', async () => {
  const { win } = loadScripts(DATA_LAYER);
  await win.appDB.saveList({ id: 7, user_id: 1, name: 'Synced', date: '2026-12-01', items: [] });
  // showListPage converts '7' (from the list card's onclick) to 7 before lookup.
  assert.ok(await win.appDB.getList(7));
});

test('item added to unsynced list reaches server after reload', async () => {
  const server = createFakeServer();
  await syncListThenReload(server);
  const list = [...server.lists.values()].find(l => l.name === 'Groceries');
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].name, 'Rice');
  assert.ok(!server.calls.some(c => c.includes('temp_list_')), 'never posts to a temp list id');
});

test('local copy of new list keeps pending items', async () => {
  const server = createFakeServer();
  const win = await syncListThenReload(server);
  const list = [...server.lists.values()].find(l => l.name === 'Groceries');
  const local = await win.appDB.getList(list.id);
  assert.ok(local.items.some(i => i.name === 'Rice'));
  const all = await win.appDB.getAllLists(1);
  assert.ok(!all.some(l => String(l.id).startsWith('temp_')), 'no ghost temp list');
});

test('outbox drains', async () => {
  const server = createFakeServer();
  const win = await syncListThenReload(server);
  assert.equal(await win.appDB.countOutbox(), 0);
});

test('change queued mid-sync is sent without waiting for timer', async () => {
  const server = createFakeServer();
  const win = await syncListThenReload(server);
  const list = [...server.lists.values()][0];
  await win.appDB.queueOutbox('UPDATE_ITEM', { name: 'Rice2', price: 1, purchased: false }, null, list.id, list.items[0].id);
  const running = win.syncEngine.sync();
  await win.appDB.queueOutbox('CREATE_ITEM', { name: 'Dal', price: 120, purchased: false }, 'temp_item_9', list.id);
  await win.syncEngine.sync(); // arrives while the first sync is in flight
  await running;
  await new Promise(r => setTimeout(r, 50));
  assert.ok(list.items.some(i => i.name === 'Dal'));
});

test('string card_id is sent as number and not stuck', async () => {
  const server = createFakeServer();
  const win = await syncListThenReload(server);
  const list = [...server.lists.values()][0];
  await win.appDB.queueOutbox('SET_CARD', { card_id: '3', currency: 'BDT' }, null, list.id);
  await win.syncEngine.sync();
  assert.equal(list.card_id, 3);
  assert.equal(await win.appDB.countOutbox(), 0);
});
