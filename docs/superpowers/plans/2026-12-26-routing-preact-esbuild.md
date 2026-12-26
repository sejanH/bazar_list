# Screen Routing + Preact/esbuild Frontend Build Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reload/back/forward keep the user on the right screen, with a Preact + esbuild frontend build that deletes `node_modules` afterwards.

**Architecture:** A new `web/` npm package bundles `web/src/main.js` with esbuild into one IIFE, `web/static/dist/app.js`. The bundle contains the existing `db.js`/`sync.js`/`live.js` (moved, unchanged, still setting `window.*`), a small hash router, and a Preact Cards list. The big inline script in `index.html` stays vanilla. It calls the router through `window.createAppRouter` and renders cards through `window.renderCardsList`. The build also generates `web/static/sw.js` from a template, with a content-hashed cache name.

**Tech Stack:** esbuild, preact, htm; tests use Node's built-in `node --test` with fake-indexeddb and preact-render-to-string as dev deps. Go server unchanged.

**Spec:** `docs/superpowers/specs/2026-12-26-routing-preact-esbuild-design.md`

## Global Constraints

- Routes: `#/summary` (default when logged in), `#/lists`, `#/cards`, `#/list/:id` (`:id` numeric → Number, or a `temp_…` string), `#/login`. Unknown → `#/summary`.
- No router library, no Vite/webpack/TypeScript. Runtime deps: `preact`, `htm` only.
- Bundle output: `web/static/dist/app.js`, format `iife`, minified, loaded with a plain `<script>` where the three `/js/*.js?v=17` tags are now (before the inline script).
- `web/static/dist/`, `web/static/sw.js`, and `web/node_modules/` are git-ignored generated output.
- `make build-frontend` = `cd web && npm ci && npm run build && rm -rf node_modules`. `make build-web` runs it, then `go build`.
- Lucide and html2canvas stay on their CDNs.
- The app must still open offline from the service worker cache.

## Review Focus

- Reload on `#/list/<id>` for a list that was deleted or isn't shared with you (API 403/404, nothing cached) → lands on the Lists screen, not a blank list. Test in Task 3, step 4 (manual check 4).
- Reload on `#/list/temp_…` after that list already synced (temp key gone from IndexedDB) → Lists screen. Task 3, step 4 (manual check 5).
- Offline reload on any route → the app opens from cache on that route. This needs `/dist/app.js` precached, fetched with `cache: 'reload'`. Task 1 build test.
- Logged-out user opens a deep link → login screen, then lands on that link after signing in. Task 2 router test.
- Back button from a list goes to the previous screen exactly once, with no double render and no extra history entries from re-recording the same route. Task 2 router tests (dedupe).

---

### Task 1: Frontend package, bundle, generated service worker, build targets

**Files:**
- Create: `web/package.json`, `web/package-lock.json` (from `npm install`), `web/build.mjs`, `web/src/main.js`, `web/src/sw.js`, `web/test/build.test.js`, `web/test/sync.test.js`
- Move (git mv, contents unchanged): `web/static/js/db.js` → `web/src/db.js`, `web/static/js/sync.js` → `web/src/sync.js`, `web/static/js/live.js` → `web/src/live.js`; `web/static/sw.js` → `web/src/sw.js`
- Modify: `web/static/index.html` (lines 34–36 script tags), `.gitignore`, `Makefile`, `QUICKSTART.md` (build section)

**Interfaces:**
- Produces: `npm run build` writes `web/static/dist/app.js` and `web/static/sw.js`. `npm test` runs `node --test test/`. `npm run dev` runs esbuild in watch mode (no sw regeneration needed). `main.js` side-effect-imports `./db.js`, `./sync.js`, `./live.js` in that order. Later tasks add exports onto `window` from `main.js`.

- [ ] **Step 1: Write `web/package.json`.** Scripts `build: node build.mjs`, `dev: node build.mjs --watch`, `test: node --test test/`. Dependencies `preact`, `htm`. devDependencies `esbuild`, `fake-indexeddb`, `preact-render-to-string`. Run `cd web && npm install` to produce the lockfile.
- [ ] **Step 2: Port the sync regression tests.** Write `web/test/sync.test.js`, porting `/tmp/claude-1000/s/227203239233/scratchpad/repro/repro.js` to `node:test`. Load `src/db.js` + `src/sync.js` in a `vm` context with fake-indexeddb and the fake server. Keep its checks as separate tests:
  - `getList finds list opened with string id after normalization`: drop the index.html eval; assert `getList(7)` finds a list saved with id `7`.
  - `item added to unsynced list reaches server after reload`
  - `local copy of new list keeps pending items`
  - `outbox drains`
  - `change queued mid-sync is sent without waiting for timer`
  - `string card_id is sent as number and not stuck`
- [ ] **Step 3: Write the failing test `web/test/build.test.js`.** Run `node build.mjs` via `child_process.execFileSync`, then assert:
  - `static/dist/app.js` exists and is non-empty.
  - `static/sw.js` contains `'/dist/app.js'`, has no `__BUILD_HASH__`, and matches `/bazarlist-shell-[0-9a-f]{10}/`.
  - `static/sw.js` contains `cache: 'reload'`.
  - Evaluated in a `vm` context with fake-indexeddb and stub `window`/`document`/`navigator`, the bundle defines `window.appDB`, `window.syncEngine` and `window.liveClient`.
- [ ] **Step 4: Run `cd web && npm test`.** Expected: sync tests PASS, build test FAIL (no build.mjs yet).
- [ ] **Step 5: Move the files and write the build.**
  - Do the git mv's.
  - In `web/src/sw.js`, set `const CACHE_NAME = 'bazarlist-shell-__BUILD_HASH__';`. Replace the six `/js/…` precache entries with `'/dist/app.js'`. Precache with `cache.addAll(PRECACHE_ASSETS.map(u => new Request(u, { cache: 'reload' })))`.
  - `web/build.mjs`:
    1. Run esbuild `{ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'es2019', outfile: 'static/dist/app.js' }`. Paths are relative to `web/`; resolve via `import.meta.dirname`.
    2. Hash the output: sha256, first 10 hex chars.
    3. Write `static/sw.js` from `src/sw.js` with `__BUILD_HASH__` replaced.
    4. With `--watch`, use `esbuild.context().watch()` and write sw.js once.
  - `web/src/main.js` imports the three moved files.
- [ ] **Step 6: Point the app at the bundle.**
  - `index.html`: replace the three `/js/*.js?v=17` script tags with `<script src="/dist/app.js"></script>`.
  - `.gitignore`: add `web/node_modules/`, `web/static/dist/`, `web/static/sw.js`.
  - `Makefile`: add `build-frontend` per Global Constraints. Make `build-web` depend on it. Add `test-frontend: cd web && npm ci && npm test`.
  - `QUICKSTART.md`: one short section. Building now needs Node 18+; `make build-web` builds everything and deletes `web/node_modules`; `cd web && npm run dev` for local work.
- [ ] **Step 7: Verify.**
  - `cd web && npm test`: expect all PASS.
  - `make build-web`, then `test ! -d web/node_modules && test -s web/static/dist/app.js && test -s web/static/sw.js && test -x build/bazarlist-web`: expect exit 0.
  - `git status --short`: shows no generated files.
- [ ] **Step 8: Commit.**

```bash
git add web/package.json web/package-lock.json web/build.mjs web/src web/test web/static/index.html .gitignore Makefile QUICKSTART.md
git commit -m "build: bundle frontend with esbuild, generate service worker"
```

### Task 2: Hash router module

**Files:**
- Create: `web/src/router.js`, `web/test/router.test.js`
- Modify: `web/src/main.js`

**Interfaces:**
- Produces (exported from `router.js`; `main.js` sets `window.createAppRouter = createRouter`):
  - `parseRoute(hash: string) -> { name: 'summary'|'lists'|'cards'|'list'|'login', params: { id?: number|string } }`
  - `createRouter({ onRoute: (route) => void, isLoggedIn: () => boolean, win = window }) -> { start(): void, record(hash: string): void, replace(hash: string): void, takePendingRoute(): route }`
    - `start()`: if logged out, remember the parsed route as pending and call `onRoute({name:'login'})`. If logged in, call `onRoute(parse(current hash))`, with `login` mapped to `summary`.
    - `record(hash)`: called by screens when they are shown. If `hash` differs from the last handled hash, `win.history.pushState(null, '', hash)` and set it as last handled. Never calls `onRoute`.
    - `replace(hash)`: `win.history.replaceState(null, '', hash)` and set it as last handled.
    - Listens to `popstate` and `hashchange`. Each calls `onRoute(parse(win.location.hash))` unless the hash equals the last handled one (dedupe, since both events can fire for one navigation).
    - `takePendingRoute()`: returns the pending route (login → summary) and clears it. With nothing pending it returns `{name:'summary', params:{}}`.

- [ ] **Step 1: Write the failing tests in `web/test/router.test.js`.** Use a fake `win` with `location.hash`, `history.pushState/replaceState` spies, and `addEventListener` capturing handlers.
  - `parseRoute`:
    - `''` / `'#/'` / `'#/summary'` / `'#/bogus'` / `'#/list/'` → `summary`
    - `'#/lists'` → `lists`; `'#/cards'` → `cards`; `'#/login'` → `login`
    - `'#/list/42'` → `{name:'list', params:{id:42}}` with `typeof id === 'number'`
    - `'#/list/temp_list_1_ab'` → id `'temp_list_1_ab'`
  - `start logged out keeps deep link as pending`: hash `#/list/42` → onRoute called once with `login`. `takePendingRoute()` deep-equals the list 42 route. A second call returns `summary`.
  - `start logged in renders current route`: `#/cards` → onRoute `cards`. Logged in with `#/login` → `summary`.
  - `record pushes once and suppresses its own hashchange`: `record('#/lists')` twice → pushState called once. Firing `hashchange` with hash `#/lists` → onRoute not called.
  - `back navigation renders previous route once`: set hash `#/cards`, fire `popstate` then `hashchange` → onRoute called exactly once, with `cards`.
  - `replace uses replaceState`: `replace('#/list/42')` → replaceState called, pushState not called.
- [ ] **Step 2: Run `cd web && node --test test/router.test.js`.** Expected: FAIL (module not found).
- [ ] **Step 3: Implement `web/src/router.js`** per Interfaces and expose it from `main.js`.
- [ ] **Step 4: Run `cd web && npm test`.** Expected: all PASS.
- [ ] **Step 5: Commit** `web/src/router.js web/src/main.js web/test/router.test.js` with message `feat: hash router for screen addresses`.

### Task 3: Wire the router into the app

**Files:**
- Modify: `web/static/index.html` (inline script only)

**Interfaces:**
- Consumes: `window.createAppRouter` and its `start/record/replace/takePendingRoute` (Task 2); `syncEngine.onIdRemap` (existing).
- Produces: inline `handleRoute(route)` and global `appRouter`.

- [ ] **Step 1: Add the route handler.** Add `handleRoute(route)`, a switch: `summary` → `showSummaryPage()`, `lists` → `showListsPage()`, `cards` → `showCardsPage()`, `list` → `showListPage(route.params.id)`, `login` → `showLoginPage()`. In the `DOMContentLoaded` handler, create `appRouter = window.createAppRouter({ onRoute: handleRoute, isLoggedIn: () => !!token })`. Replace `loadFxRate().then(() => showSummaryPage())` with `loadFxRate().then(() => appRouter.start())`, and the `showLoginPage()` else-branch with `appRouter.start()`.
- [ ] **Step 2: Make screens record their route.**
  - At the end of `showSummaryPage`/`showListsPage`/`showCardsPage`, call `appRouter.record('#/summary' | '#/lists' | '#/cards')`.
  - In `showListPage`, call `appRouter.record('#/list/' + listId)` (after the id normalization).
  - In `login()` and `register()`, replace `showSummaryPage()` with `handleRoute(appRouter.takePendingRoute())`.
  - In `logout()`, add `appRouter.replace('#/login')`.
  - In the existing `onIdRemap` callback branch `currentListId === tempId`, add `appRouter.replace('#/list/' + serverId)`.
- [ ] **Step 3: Handle missing lists.** In `loadListDetails`, if there was no cached list and either the id is a `temp_` id, or we're offline, or the API returns 403/404: call `goBack()`. Also `showToast('List not found')` for the 403/404 case.
- [ ] **Step 4: Verify manually.** Run `make build-web && ./run-web.sh`, log in, and check each item in the browser:
  1. Open Cards and reload: still on Cards. Same for Lists and Summary.
  2. Open a list and reload: same list. Press Back: Lists. Press Back again: the screen before that.
  3. Log out, open `/#/cards`, log in: lands on Cards.
  4. Open `/#/list/999999`: toast, then Lists.
  5. In DevTools, go offline. Create a list, open it (`#/list/temp_…`), go online and wait for sync: the URL becomes `#/list/<number>`.
  6. Go offline in DevTools and reload `#/lists`: the app opens on Lists from cache.
- [ ] **Step 5: Commit** `web/static/index.html` with message `feat: keep current screen across reload and back/forward`.

### Task 4: Cards list as a Preact component

**Files:**
- Create: `web/src/components/CardsList.js`, `web/test/cards-list.test.js`
- Modify: `web/src/main.js`, `web/static/index.html` (`displayCards`)

**Interfaces:**
- Produces:
  - `CardsList({ cards: Card[], brandMarkup: (brand) => string, maskedLabel: (card) => string, onEdit: (id) => void, onDelete: (id) => void })`, an htm/Preact component. It reproduces the current `displayCards` markup and classes exactly: the `empty-view` with "No payment cards yet" / "Tap + to add a card"; the `list-card` rows; the ⏳ `pending-sync-badge` for `temp_` ids; edit/delete `icon-btn`s. Brand markup goes in via `dangerouslySetInnerHTML`. Text is not pre-escaped, because Preact escapes it.
  - `renderCardsList(container: Element, props)`, exposed as `window.renderCardsList`. It calls `render(null, container)`, then `render(h(CardsList, props), container)`, then `window.lucide?.createIcons()`. The unmount comes first because lucide replaces `<i>` nodes Preact owns.

- [ ] **Step 1: Write the failing tests in `web/test/cards-list.test.js`.** Use `preact-render-to-string` with stub helpers.
  - `empty cards shows empty state`: `[]` → output contains `No payment cards yet` and `Tap + to add a card`.
  - `card row shows name and masked label`: output contains `Visa Gold` and the stubbed masked label.
  - `temp card shows pending badge`: id `temp_card_1` → contains `pending-sync-badge`. Numeric id → does not.
  - `card name is escaped`: name `<b>x</b>` → contains `&lt;b>x&lt;/b>`, not `<b>x</b>`.
  - `missing name falls back`: no name → contains `Payment Card`.
- [ ] **Step 2: Run `cd web && node --test test/cards-list.test.js`.** Expected: FAIL.
- [ ] **Step 3: Implement the component.** Write `CardsList.js` and expose `renderCardsList` from `main.js`. In `index.html`, `displayCards(cards)` keeps the count badge update. Its markup building becomes `window.renderCardsList(container, { cards, brandMarkup: cardBrandMarkup, maskedLabel: maskedCardLabel, onEdit: showEditCardModal, onDelete: <the existing delete handler> })`.
- [ ] **Step 4: Run `cd web && npm test`.** Expected: all PASS. Then `make build-web` and open Cards in the browser: rows, icons, edit, delete, empty state and the ⏳ badge (offline add) all look and work as before.
- [ ] **Step 5: Commit** `web/src/components web/src/main.js web/test/cards-list.test.js web/static/index.html` with message `feat: render cards list with Preact`.
