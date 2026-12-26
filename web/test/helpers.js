// Shared test helpers: load the classic-script data layer into an isolated VM
// context backed by a fresh fake IndexedDB and an in-memory fake API server.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';

export const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function createFakeServer() {
  let nextListId = 100;
  let nextItemId = 500;
  const server = { lists: new Map(), calls: [], dropItemPost: false };

  server.fetch = async (url, opts = {}) => {
    const method = opts.method || 'GET';
    server.calls.push(`${method} ${url}`);
    const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
    let m;
    if (method === 'POST' && url === '/api/lists') {
      const b = JSON.parse(opts.body);
      const l = { id: nextListId++, user_id: 1, name: b.name, date: b.date + 'T00:00:00Z', items: [] };
      server.lists.set(l.id, l);
      return json(201, structuredClone(l));
    }
    if (method === 'POST' && (m = url.match(/^\/api\/lists\/([^/]+)\/items$/))) {
      if (server.dropItemPost) throw new TypeError('Failed to fetch');
      if (!/^\d+$/.test(m[1])) return json(400, { error: 'Invalid list ID' });
      const l = server.lists.get(Number(m[1]));
      if (!l) return json(404, { error: 'not found' });
      const it = { id: nextItemId++, list_id: l.id, ...JSON.parse(opts.body) };
      l.items.push(it);
      return json(201, structuredClone(it));
    }
    if (method === 'PUT' && (m = url.match(/^\/api\/lists\/(\d+)\/items\/(\d+)$/))) {
      const l = server.lists.get(Number(m[1]));
      const it = l && l.items.find(i => i.id === Number(m[2]));
      if (!it) return json(404, {});
      Object.assign(it, JSON.parse(opts.body));
      return json(200, structuredClone(it));
    }
    if (method === 'PUT' && (m = url.match(/^\/api\/lists\/(\d+)\/card$/))) {
      const b = JSON.parse(opts.body);
      // Go decodes card_id into a uint: a JSON string fails to decode.
      if (typeof b.card_id !== 'number') return json(400, { error: 'Invalid request body' });
      const l = server.lists.get(Number(m[1]));
      if (!l) return json(404, {});
      l.card_id = b.card_id || null;
      l.currency = b.currency;
      return json(200, structuredClone(l));
    }
    return json(404, {});
  };
  return server;
}

// Loads the given scripts (paths relative to web/) into a new browser-like context.
// Reusing `indexedDB` across calls simulates a page reload on the same device.
export function loadScripts(files, { server, indexedDB = new IDBFactory() } = {}) {
  const win = { addEventListener() {}, showToast() {} };
  const ctx = {
    window: win, indexedDB, IDBKeyRange, console: { ...console, warn() {} }, setInterval: () => 0, setTimeout, clearTimeout,
    fetch: server ? server.fetch : async () => { throw new TypeError('offline'); },
    navigator: { onLine: true },
    localStorage: { getItem: () => 'tok' },
    document: { addEventListener() {}, querySelectorAll: () => [] },
    structuredClone,
  };
  vm.createContext(ctx);
  for (const f of files) {
    vm.runInContext(fs.readFileSync(path.join(WEB_ROOT, f), 'utf8'), ctx, { filename: f });
  }
  return { win, ctx, indexedDB };
}
