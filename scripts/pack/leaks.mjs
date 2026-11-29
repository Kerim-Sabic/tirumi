/**
 * The white-label proof: nothing of one restaurant pack may show up in
 * another pack's site.
 *
 *   npm run leaks                    build the fixture and casademo packs and search each site for the other packs' traces
 *   npm run leaks -- --pack <id>     build and search only this pack
 *   npm run leaks -- --no-build      search what is already built (dist-<id>)
 *
 * What it looks for is read from the other packs' own pack.ts: their venues'
 * names and other names, slugs, taglines, addresses, phone numbers and site
 * domains. So adding a pack adds its traces, and nothing here names a
 * restaurant. The built site is the gate: it must have none, and the exit
 * code is 1 when it has.
 *
 * casademo is the offline demo's pack, and it is built as the demo is
 * (`vite build --mode demo`). Every other pack's build carries the demo
 * pack's made-up facts on purpose (src/demo/brand.ts is part of every app
 * bundle), so a restaurant's build is searched for every pack but the demo's.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { ROOT, packIds } from './active.mjs';
import { importTs } from './load-ts.mjs';

const args = process.argv.slice(2);
const flag = (name) => { const at = args.indexOf(name); return at === -1 ? null : args[at + 1]; };
const build = !args.includes('--no-build');
const targets = flag('--pack') ? [flag('--pack')] : ['fixture', 'casademo'];
const DEMO_PACK = 'casademo';

const TEXT = /\.(html|js|mjs|css|xml|txt|json|webmanifest|svg|md)$|(^|\/)_(redirects|headers)$/;
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every pack's facts, by id. */
const packs = new Map();
for (const id of packIds()) packs.set(id, (await importTs(`restaurants/${id}/pack.ts`)).default);

/** What gives a pack away: its facts, as case-insensitive patterns. Strings shorter than five letters are too common to tell. */
function tracesOf(pack) {
  const words = new Set();
  for (const venue of Object.values(pack.venues)) {
    for (const word of [venue.name, venue.slug, venue.tagline, venue.address, venue.phone, venue.phoneHref, ...(venue.alternateNames ?? [])]) {
      if (word && word.trim().length >= 5) words.add(word.trim());
    }
  }
  for (const site of Object.values(pack.sites ?? {})) {
    try { words.add(new URL(site.url).host); } catch { /* not an address */ }
  }
  return [...words].map((word) => ({ word, re: new RegExp(escape(word), 'i') }));
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file, out); else out.push(file);
  }
  return out;
}

function search(dir, traces) {
  const hits = [];
  for (const file of walk(dir)) {
    const name = path.relative(dir, file).replace(/\\/g, '/');
    if (!TEXT.test(name) || statSync(file).size > 8 * 1024 * 1024) continue;
    const text = readFileSync(file, 'utf8');
    for (const { word, re } of traces) {
      const at = text.search(re);
      if (at === -1) continue;
      hits.push({ name, word, sample: text.slice(Math.max(0, at - 50), at + 90).replace(/\s+/g, ' ').trim() });
    }
  }
  return hits;
}

let failed = 0;
for (const id of targets) {
  if (!packs.has(id)) { console.error(`No restaurant pack "${id}". Packs here: ${[...packs.keys()].join(', ')}.`); process.exit(2); }
  const out = path.join(ROOT, `dist-${id}`);
  if (build) {
    console.log(`Building the ${id} pack into dist-${id} …`);
    execSync(`npx vite build --mode ${id === DEMO_PACK ? 'demo' : 'e2e'} --outDir dist-${id}`, {
      cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, RESTAURANT: id, VITE_HOME_VENUE: '', VITE_PREVIEW_VENUES: '' },
    });
  }
  if (!existsSync(out)) { console.error(`Nothing built at dist-${id}.`); process.exit(2); }
  const own = new Set(tracesOf(packs.get(id)).map((t) => t.word.toLowerCase()));
  const traces = [...packs.entries()].filter(([other]) => other !== id && other !== DEMO_PACK)
    .flatMap(([, pack]) => tracesOf(pack)).filter((t) => !own.has(t.word.toLowerCase()));
  const hits = search(out, traces);
  console.log(`${id}: ${hits.length} trace${hits.length === 1 ? '' : 's'} of another pack in its site (${traces.length} looked for).`);
  for (const hit of hits.slice(0, 60)) console.log(`  dist-${id}/${hit.name}: "${hit.word}"\n        ${hit.sample}`);
  if (hits.length > 60) console.log(`  … and ${hits.length - 60} more`);
  failed += hits.length;
}
process.exit(failed ? 1 : 0);
