/**
 * Which restaurant pack is switched on, and the folder that says so to the code.
 *
 * A pack is restaurants/<id>/ (restaurants/README.md). The one switched on is,
 * in this order:
 *
 *   1. the RESTAURANT environment variable (a hosting build sets it);
 *   2. the .restaurant file at the repository root (`npm run use <id>` writes it);
 *   3. "default" in restaurants/packs.json.
 *
 * The code never names a pack. It imports restaurants/active/<part>, and this
 * script writes that folder: one small file per part, each pointing at the
 * pack's own file, or at restaurants/_base/<part> where the pack has none
 * (the defaults every pack starts from). Plain files and plain relative
 * imports, so the app, the tests, the build's scripts and the type checker
 * all resolve them the same way, with no alias to keep in step.
 *
 * restaurants/active/ is never committed. It is written after `npm install`,
 * before every dev server, build, type check and test run, and by
 * `npm run use`.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RESTAURANTS_DIR = path.join(ROOT, 'restaurants');
export const ACTIVE_DIR = path.join(RESTAURANTS_DIR, 'active');
export const BASE_DIR = path.join(RESTAURANTS_DIR, '_base');
const CHOICE_FILE = path.join(ROOT, '.restaurant');
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const PART = /^([A-Za-z0-9][A-Za-z0-9-]*)\.(ts|tsx|css)$/;

/** Every pack in the repository: a folder under restaurants/ with a pack.ts. */
export function packIds() {
  return readdirSync(RESTAURANTS_DIR)
    .filter((name) => ID.test(name) && name !== 'active' && existsSync(path.join(RESTAURANTS_DIR, name, 'pack.ts')))
    .sort();
}

function defaultPackId() {
  try {
    return String(JSON.parse(readFileSync(path.join(RESTAURANTS_DIR, 'packs.json'), 'utf8')).default ?? '').trim();
  } catch {
    return '';
  }
}

/** Where the choice came from, for messages. */
export function activePackChoice() {
  const fromEnv = (process.env.RESTAURANT ?? '').trim();
  if (fromEnv) return { id: fromEnv, from: 'the RESTAURANT environment variable' };
  if (existsSync(CHOICE_FILE)) {
    const fromFile = readFileSync(CHOICE_FILE, 'utf8').trim();
    if (fromFile) return { id: fromFile, from: 'the .restaurant file (npm run use)' };
  }
  return { id: defaultPackId(), from: 'restaurants/packs.json' };
}

/** The id of the pack switched on. Throws, with what to do, when it is not a pack. */
export function activePackId() {
  const { id, from } = activePackChoice();
  if (!ID.test(id) || !existsSync(path.join(RESTAURANTS_DIR, id, 'pack.ts'))) {
    throw new Error(
      `No restaurant pack "${id}" (from ${from}). Packs here: ${packIds().join(', ') || 'none'}. `
      + 'Switch one on with `npm run use <id>`, or make a new one with `npm run new -- <id>`.',
    );
  }
  return id;
}

/** restaurants/<id>/ of the pack switched on (or of the one named). */
export const packDir = (id = activePackId()) => path.join(RESTAURANTS_DIR, id);

/**
 * The pack's own static files, served at the site's root over the shared
 * ones in public/: restaurants/<id>/public/icons/icon-192.png is /icons/icon-192.png.
 */
export const packPublicDir = (id = activePackId()) => path.join(RESTAURANTS_DIR, id, 'public');

/**
 * A static file by its address on the site ("/icons/icon-192.png"): the
 * pack's if it has one, else the shared one in public/. Null when neither has it.
 */
export function publicFile(urlPath, id = activePackId()) {
  const rel = urlPath.replace(/^\/+/, '');
  for (const dir of [packPublicDir(id), path.join(ROOT, 'public')]) {
    const file = path.join(dir, rel);
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

/** The parts in a folder: name -> file name, for every top-level .ts, .tsx and .css that is not a test. */
function partsIn(dir) {
  const parts = new Map();
  if (!existsSync(dir)) return parts;
  for (const file of readdirSync(dir)) {
    const match = PART.exec(file);
    if (!match || /\.(test|spec|d)\.tsx?$/.test(file)) continue;
    const key = `${match[1]}.${match[2] === 'css' ? 'css' : 'ts'}`;
    if (parts.has(key)) throw new Error(`${path.relative(ROOT, dir)} has both ${parts.get(key)} and ${file}: one file per part.`);
    parts.set(key, file);
  }
  return parts;
}

const HEADER = (id) => `// Written by scripts/pack/active.mjs. Do not edit, do not commit. The pack switched on: ${id}.\n`;

function stubFor(id, key, fromDir, file) {
  const target = `../${fromDir}/${file.replace(/\.tsx?$/, '')}`;
  if (key.endsWith('.css')) return `/* Written by scripts/pack/active.mjs. Do not edit, do not commit. The pack switched on: ${id}. */\n@import '../${fromDir}/${file}';\n`;
  const source = readFileSync(path.join(RESTAURANTS_DIR, fromDir, file), 'utf8');
  const hasDefault = /^\s*export\s+default\b/m.test(source) || /\bexport\s*\{[^}]*\bas\s+default\b[^}]*\}/.test(source);
  return `${HEADER(id)}export * from '${target}';\n${hasDefault ? `export { default } from '${target}';\n` : ''}`;
}

/**
 * Writes restaurants/active/ for the pack switched on, touching only what
 * changed (a dev server watching it does not reload for nothing). Returns the id.
 */
export function ensureActivePack({ quiet = true } = {}) {
  const id = activePackId();
  const base = partsIn(BASE_DIR);
  const own = partsIn(packDir(id));
  const wanted = new Map();
  for (const [key, file] of base) wanted.set(key, stubFor(id, key, '_base', file));
  for (const [key, file] of own) wanted.set(key, stubFor(id, key, id, file));
  wanted.set('id.ts', `${HEADER(id)}/** The folder name of the pack this build is: restaurants/<PACK_ID>/. */\nexport const PACK_ID = ${JSON.stringify(id)};\n`);

  mkdirSync(ACTIVE_DIR, { recursive: true });
  let changed = 0;
  for (const existing of readdirSync(ACTIVE_DIR)) {
    if (!wanted.has(existing)) { rmSync(path.join(ACTIVE_DIR, existing), { recursive: true, force: true }); changed += 1; }
  }
  for (const [name, content] of wanted) {
    const file = path.join(ACTIVE_DIR, name);
    if (existsSync(file) && readFileSync(file, 'utf8') === content) continue;
    writeFileSync(file, content);
    changed += 1;
  }
  if (!quiet) console.log(`Restaurant pack: ${id} (${activePackChoice().from})${changed ? `, ${changed} file${changed === 1 ? '' : 's'} written to restaurants/active/` : ''}`);
  return id;
}

/** Remembers a choice for this checkout (the .restaurant file), then switches it on. */
export function usePack(id) {
  if (!ID.test(id) || !existsSync(path.join(RESTAURANTS_DIR, id, 'pack.ts'))) {
    throw new Error(`No restaurant pack "${id}". Packs here: ${packIds().join(', ') || 'none'}.`);
  }
  writeFileSync(CHOICE_FILE, `${id}\n`);
}
