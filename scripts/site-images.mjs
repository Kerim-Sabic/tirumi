#!/usr/bin/env node
/**
 * A restaurant's website photographs, as responsive WebP ladders.
 *
 *   node scripts/site-images.mjs                     every venue of the pack switched on that has a recipe
 *   node scripts/site-images.mjs --venue <slug>      one venue
 *   node scripts/site-images.mjs --og-only           only the link-preview image
 *   node scripts/site-images.mjs --out <dir>         write under <dir> instead (to check a run)
 *
 * What to build is the pack's, one recipe per venue:
 * restaurants/<pack>/site/<venue>-photos.json. Each image names its source file, the widths a browser can
 * choose from, a quality, and optionally a phone crop (the part a phone
 * shows of a tall photograph, as a file of its own) and a grade.
 *
 * Sources, first found wins, per image:
 *   1. restaurants/<pack>/assets/site/<venue>/takes/<name>-<n>.png, the newest
 *      take (a re-shoot), used as it is;
 *   2. restaurants/<pack>/assets/site/<venue>/<src>, the original, graded if
 *      the recipe says so;
 *   3. the recipe's `legacy` folders (where a pack kept them before);
 *   4. none: the image's largest WebP already built is the source, only
 *      missing widths are added and the rest is left as it is.
 * Sources are large and not committed (keep restaurants/<pack>/assets/ out of git).
 *
 * Writes:
 *   restaurants/<pack>/public/<dir>/<name>-<width>.webp   served at /<dir>/…
 *   restaurants/<pack>/public/<dir>/<name>-phone-<width>.webp
 *   restaurants/<pack>/public/<dir>/og.jpg               1200×630 link preview, when the recipe has `og`
 *   restaurants/<pack>/site/<venue>-images.json          sizes and a tiny blurred copy per image,
 *                                                         read through restaurants/<pack>/site-photos.ts
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { ROOT, activePackId, packDir, packPublicDir, publicFile } from './pack/active.mjs';

const args = process.argv.slice(2);
const flag = (name) => { const at = args.indexOf(name); return at === -1 ? null : args[at + 1]; };

/** The recipes of a pack: venue slug → recipe. */
export function recipes(pack = activePackId()) {
  const dir = path.join(packDir(pack), 'site');
  if (!existsSync(dir)) return {};
  return Object.fromEntries(readdirSync(dir)
    .map((f) => f.match(/^(.+)-photos\.json$/))
    .filter(Boolean)
    .map((m) => [m[1], JSON.parse(readFileSync(path.join(dir, m[0]), 'utf8'))]));
}

/** The hand grade a recipe may ask for an original: a touch brighter, warmer and crisper. */
const GRADES = {
  warm: (img) => img
    .modulate({ brightness: 1.05, saturation: 1.06 })
    .linear(1.05, -4)
    .recomb([[1.02, 0, 0], [0, 1, 0], [0, 0, 0.96]])
    .sharpen({ sigma: 0.8, m1: 0.5, m2: 1.4 }),
};

/** Where an image comes from: { file, kind: 'take' | 'original' | 'built' } or null. */
function sourceOf(pack, venue, recipe, img, findBuilt) {
  const base = path.join(packDir(pack), 'assets', 'site', venue);
  const takeDirs = [path.join(base, 'takes'), recipe.legacy?.takes && path.join(ROOT, recipe.legacy.takes)].filter(Boolean);
  for (const dir of takeDirs) {
    if (!existsSync(dir)) continue;
    const takes = readdirSync(dir).map((f) => f.match(new RegExp(`^${img.name}-(\\d+)\\.png$`))).filter(Boolean).map((m) => Number(m[1]));
    if (takes.length) return { file: path.join(dir, `${img.name}-${Math.max(...takes)}.png`), kind: 'take' };
  }
  for (const dir of [base, recipe.legacy?.originals && path.join(ROOT, recipe.legacy.originals)].filter(Boolean)) {
    const file = path.join(dir, img.src);
    if (existsSync(file)) return { file, kind: 'original' };
  }
  const built = findBuilt(img.name);
  return built ? { file: built, kind: 'built' } : null;
}

const qualityFor = (recipe, img, width) =>
  (recipe.largeQuality && width >= recipe.largeQuality.from ? recipe.largeQuality.quality : img.quality ?? recipe.quality ?? 76);

/** Builds one venue's photographs. Returns what it did, a line per image. */
export async function buildVenue({ pack = activePackId(), venue, recipe, out = null, ogOnly = false, log = console.log }) {
  const outDir = out ? path.join(out, recipe.dir) : path.join(packPublicDir(pack), recipe.dir);
  const manifestFile = out ? path.join(out, `${venue}-images.json`) : path.join(packDir(pack), 'site', `${venue}-images.json`);
  const known = path.join(packDir(pack), 'site', `${venue}-images.json`);
  const before = existsSync(known) ? JSON.parse(readFileSync(known, 'utf8')) : {};
  mkdirSync(outDir, { recursive: true });

  /** A file already built: in the output folder, else wherever the site serves it from (the pack's public/, the shared one). */
  const built = (name, width) => {
    const here = path.join(outDir, `${name}-${width}.webp`);
    if (existsSync(here)) return here;
    return publicFile(`/${recipe.dir}/${name}-${width}.webp`, pack);
  };
  const largestBuilt = (name) => {
    const widths = before[name]?.widths ?? [];
    for (const w of [...widths].sort((a, b) => b - a)) { const f = built(name, w); if (f) return f; }
    return null;
  };

  const write = async (input, name, width, quality, fresh) => {
    const file = path.join(outDir, `${name}-${width}.webp`);
    if (!fresh && built(name, width)) {
      // Not made from an original: an existing file stays as it is (copied into a check folder).
      if (out && !existsSync(file)) writeFileSync(file, readFileSync(built(name, width)));
      return;
    }
    await sharp(input).resize({ width }).webp({ quality, effort: 6, smartSubsample: true }).toFile(file);
  };
  const blurOf = async (input, name, fresh) => {
    if (!fresh && before[name]?.blur) return before[name].blur;
    const blur = await sharp(input).resize({ width: recipe.blurWidth ?? 16 }).webp({ quality: 40 }).toBuffer();
    return `data:image/webp;base64,${blur.toString('base64')}`;
  };

  const manifest = {};
  const sources = {};
  for (const img of recipe.images) {
    const source = sourceOf(pack, venue, recipe, img, largestBuilt);
    if (!source) throw new Error(`${venue}: no source and nothing built for ${img.name} (put ${img.src} in restaurants/${pack}/assets/site/${venue}/)`);
    sources[img.name] = source;
    if (ogOnly) continue;
    const fresh = source.kind !== 'built';
    let input = source.file;
    if (source.kind === 'original' && recipe.grade) input = await GRADES[recipe.grade](sharp(source.file)).png().toBuffer();
    const meta = await sharp(input).metadata();
    // Built from a WebP, the image keeps the size its original had.
    const size = fresh || !before[img.name] ? { width: meta.width, height: meta.height } : { width: before[img.name].width, height: before[img.name].height };
    const widths = img.widths.filter((w) => w <= size.width);
    for (const w of widths) await write(input, img.name, w, qualityFor(recipe, img, w), fresh);
    manifest[img.name] = { width: size.width, height: size.height, widths, blur: await blurOf(input, img.name, fresh) };
    log(`  ✓ ${venue}/${img.name}: ${widths.join(', ')} (${source.kind})`);

    if (img.phone) {
      const { aspect, y, widths: phoneWidths, quality } = img.phone;
      const name = `${img.name}-phone`;
      const height = Math.round(size.width / aspect);
      let crop = null;
      if (fresh) {
        const top = Math.round(y * (meta.height - height));
        // Lossless in between, so the crop is encoded once.
        crop = await sharp(input).extract({ left: 0, top, width: meta.width, height }).png().toBuffer();
      } else {
        const from = largestBuilt(name);
        if (from) crop = from;
        else {
          const top = Math.round(y * (meta.height - Math.round(meta.width / aspect)));
          crop = await sharp(input).extract({ left: 0, top, width: meta.width, height: Math.round(meta.width / aspect) }).png().toBuffer();
        }
      }
      const pw = phoneWidths.filter((w) => w <= size.width);
      for (const w of pw) await write(crop, name, w, quality, fresh);
      manifest[name] = { width: size.width, height, widths: pw, blur: await blurOf(crop, name, fresh) };
      log(`  ✓ ${venue}/${name}: ${pw.join(', ')}`);
    }
  }

  // The link-preview image: from the original only where the recipe says so, else from the largest WebP.
  const og = recipe.og;
  if (og) {
    const source = sources[og.from];
    const from = og.source === 'original' ? (source?.kind !== 'built' ? source?.file : null) : largestBuilt(og.from) ?? source?.file;
    if (from) {
      await ogImage({ from, og, outFile: path.join(outDir, 'og.jpg'), pack });
      log(`  ✓ ${venue}/og.jpg`);
    } else {
      log(`  · ${venue}/og.jpg left as it is (it is made from the original of ${og.from} only)`);
    }
  }

  if (!ogOnly) {
    writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
    log(`  ✓ ${path.relative(ROOT, manifestFile)}`);
  }
  return manifest;
}

/** 1200×630, the venue's mark on the photograph: WhatsApp, Facebook, iMessage and search engines read a JPEG. */
async function ogImage({ from, og, outFile, pack }) {
  const W = 1200;
  const H = 630;
  const photo = await sharp(from).resize(W, H, { fit: 'cover', position: og.position ?? 'centre' }).toBuffer();
  const layers = [];
  if (og.shade) {
    layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <radialGradient id="g" cx="50%" cy="50%" r="75%">
      <stop offset="0%" stop-color="${og.shade}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${og.shade}" stop-opacity="0.78"/>
    </radialGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
</svg>`) });
  }
  const markFile = og.mark && publicFile(og.mark, pack);
  if (markFile) {
    const mark = await sharp(markFile).resize({ width: og.markWidth }).toBuffer();
    const { height: mh = 0 } = await sharp(mark).metadata();
    const left = og.markAt === 'center' ? Math.round((W - og.markWidth) / 2) : og.left ?? 92;
    layers.push({ input: mark, left, top: Math.round((H - mh) / 2) });
  }
  await sharp(photo).composite(layers).jpeg({ quality: og.quality ?? 82, mozjpeg: true }).toFile(outFile);
}

async function main() {
  const pack = activePackId();
  const all = recipes(pack);
  const only = flag('--venue');
  const out = flag('--out') ? path.resolve(flag('--out')) : null;
  const venues = only ? [only] : Object.keys(all);
  if (only && !all[only]) { console.error(`restaurants/${pack}/site/${only}-photos.json: no such recipe.`); process.exit(1); }
  if (venues.length === 0) {
    console.log(`Pack "${pack}" has no website photographs to build (no restaurants/${pack}/site/<venue>-photos.json): its website is drawn without them.`);
    return;
  }
  for (const venue of venues) await buildVenue({ pack, venue, recipe: all[venue], out, ogOnly: args.includes('--og-only') });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
