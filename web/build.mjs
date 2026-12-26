// Builds the frontend: bundles src/main.js into static/dist/app.js and writes
// static/sw.js from src/sw.js with a cache name derived from the bundle's hash.
// Usage: node build.mjs [--watch]
import * as esbuild from 'esbuild';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// fileURLToPath rather than import.meta.dirname, which needs Node 20.11+.
const root = path.dirname(fileURLToPath(import.meta.url));
const outfile = path.join(root, 'static/dist/app.js');
const watch = process.argv.includes('--watch');

const options = {
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  format: 'iife',
  target: 'es2019',
  outfile,
  logLevel: 'info',
};

function writeServiceWorker() {
  // Hash every precached file that changes between releases, so any of them changing
  // installs a new service worker (the offline copy of index.html stays in step too).
  const h = createHash('sha256');
  for (const f of [outfile, path.join(root, 'static/index.html'), path.join(root, 'static/manifest.json')]) {
    h.update(fs.readFileSync(f));
  }
  const hash = h.digest('hex').slice(0, 10);
  const template = fs.readFileSync(path.join(root, 'src/sw.js'), 'utf8');
  fs.writeFileSync(path.join(root, 'static/sw.js'), template.replaceAll('__BUILD_HASH__', hash));
  return hash;
}

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.rebuild();
  writeServiceWorker();
  await ctx.watch();
} else {
  await esbuild.build(options);
  console.log(`service worker cache: bazarlist-shell-${writeServiceWorker()}`);
}
