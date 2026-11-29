/**
 * Imports a TypeScript module of this repository at run time.
 *
 * Why not a plain import in vite.config.ts: Vite bundles the config file
 * before it runs a line of it, and the bundle follows every import, so
 * whatever restaurants/active/ pointed at in that moment is baked in. A build
 * started as `RESTAURANT=fixture vite build` in a checkout switched to another
 * pack then wrote the fixture's app with the other pack's pages, sitemap and manifest:
 * the config only switches restaurants/active/ to the fixture as it runs
 * (ensureActivePack), after the bundling. Whatever reads a pack at build time
 * is loaded through here instead, after the switch.
 *
 * The module and its relative imports are bundled with esbuild (as Vite does
 * a config file: packages stay external) into node_modules/.cache/tableflow/
 * and imported from there. JSON is bundled; nothing else needs a loader.
 * Plain JavaScript modules (.mjs) are not bundled but imported where they
 * are: they find the repository from their own address (./active.mjs, ROOT),
 * which inside a bundle would be the cache folder's.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { ROOT } from './active.mjs';

const CACHE = path.join(ROOT, 'node_modules', '.cache', 'tableflow');

/** The module at `file` (relative to the repository root), freshly bundled. */
export async function importTs(file) {
  const entry = path.resolve(ROOT, file);
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node18',
    packages: 'external',
    write: false,
    logLevel: 'silent',
    absWorkingDir: ROOT,
    plugins: [{
      name: 'mjs-in-place',
      setup(b) {
        b.onResolve({ filter: /\.mjs$/ }, (args) => (args.path.startsWith('.')
          ? { path: pathToFileURL(path.resolve(args.resolveDir, args.path)).href, external: true }
          : undefined));
      },
    }],
  });
  const code = result.outputFiles[0].text;
  mkdirSync(CACHE, { recursive: true });
  const out = path.join(CACHE, `${path.basename(entry).replace(/\.[^.]+$/, '')}-${createHash('sha1').update(code).digest('hex').slice(0, 12)}.mjs`);
  writeFileSync(out, code);
  return import(pathToFileURL(out).href);
}
