# Screen Routing + Preact/esbuild Frontend Build — Design

Date: 2026-12-26 · Status: approved (short design)

## Intent

Reloading the app always lands on the Summary screen, because screens are hidden `<div>`s toggled by
`show*Page()` functions and nothing records the current screen in the URL (`DOMContentLoaded` →
`showSummaryPage()` in `web/static/index.html`). The owner also wants a small frontend library so
the ~3,600-line vanilla `index.html` can grow more easily, and a build that frees VPS disk afterwards.

## Goals

- Every screen has an address; reload, back and forward land on the right screen.
- Preact + htm available for new/rewritten UI; esbuild bundles the frontend JS.
- `make build-web` installs deps, builds the frontend, builds Go, then deletes `node_modules`.
- The offline cache picks up each new build without hand-bumping `?v=` numbers.

## Non-goals

- Rewriting all screens in Preact now. Screens move over one at a time later.
- Changing the Go API, the data layer, or the offline sync behaviour.
- Putting month/page filters in the URL.

## Anti-goals

- Breaking offline use (the app must still open from cache with no network).
- A heavy toolchain (no Vite/webpack/TypeScript); keep `node_modules` small.

## Approaches

1. **Chosen — esbuild + Preact/htm, tiny custom hash router, incremental migration.** Smallest
   footprint; existing screens keep working; Preact used where code is new or rewritten.
2. Vite + Preact full rewrite. Nicer dev server, but larger toolchain and a rewrite of most of the UI.
3. No library, router only. Fixes reload but not the "easier to grow" goal.

Owner picked 1 ("go with preact + esbuild").

## Design

**Routes (hash-based):** `#/summary` (default when logged in), `#/lists`, `#/cards`, `#/list/:id`
(`:id` numeric or a `temp_…` id), `#/login`. Unknown route → `#/summary`. Logged out + any route →
login screen; after login, go to the route that was requested.

**Router:** a ~50-line module in the bundle (no router library). `navigate(path)` pushes a history
entry; `hashchange`/`popstate` calls the matching existing `show*Page()` function. Each `show*Page()`
records its route so in-app navigation updates the URL without double-rendering. When a temp list
syncs and gets its server id, the URL is replaced (`#/list/temp_…` → `#/list/42`) without a new
history entry. Startup calls the router instead of `showSummaryPage()`.

**Source layout:** `web/package.json`, `web/build.mjs`, `web/src/main.js` (entry). `db.js`,
`sync.js`, `live.js` move to `web/src/` and are imported by the entry, keeping their `window.*`
globals so the inline script in `index.html` keeps working. Output: `web/static/dist/app.js`,
loaded where the three `<script>` tags are now (same order: before the inline script).

**First Preact use:** the Cards screen list (`displayCards`) becomes a Preact component mounted into
its existing container, proving the setup; the rest stays vanilla.

**Offline cache:** `sw.js` becomes a generated file: source in `web/src/sw.js`, the build writes
`web/static/sw.js` with `CACHE_NAME` containing the build's content hash and the `dist/` files in the
precache list. Generated files (`web/static/dist/`, `web/static/sw.js`) are git-ignored.

**Build:** `make build-frontend` = `cd web && npm ci && npm run build && rm -rf node_modules`;
`make build-web` runs it, then `go build`. `npm run dev` = esbuild watch for local work.
Lucide and html2canvas stay on their CDNs.

## Left to the builder

Exact router code, how each `show*Page()` records its route, Preact component structure for Cards,
and the build script details, within the rules above.
