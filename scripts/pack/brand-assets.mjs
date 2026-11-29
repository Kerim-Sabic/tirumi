/**
 * A pack's app icons and web manifests, made from its facts.
 *
 * Each venue's brand (restaurants/types.ts) names the files a phone asks for:
 * the icon on the Home Screen, and the apps "Add to Home Screen" installs for
 * guests, for waiters and for the manager, plus the TV menu's. A pack may
 * keep them as files in restaurants/<id>/public/ (the default restaurant's
 * were drawn by hand from its logo, scripts/gen-brand.mjs and
 * scripts/manager-icons.mjs). Whatever a pack lacks is made here:
 *
 *   icons      the pack's logo, restaurants/<id>/brand/logo.svg or logo.png
 *              (logo-<venue slug>.svg|png for one venue of several), centred
 *              on the venue's theme colour; without a logo, the venue's own
 *              icon if the pack keeps one; else the first letter of the
 *              venue's name, bold, on its theme colour.
 *   manifests  the fields the default restaurant's files have, with the
 *              venue's name, colour and menu address.
 *
 * The build serves what a pack lacks without writing it into the pack
 * (generatedBrandFiles). To keep the files instead, to look at, change and
 * commit:
 *
 *   node scripts/pack/brand-assets.mjs [--pack <id>] [--force] [--dry-run] [--out <dir>]
 *
 * It writes only the files the pack lacks (--force: all of them, over the
 * pack's own) into restaurants/<id>/public/ (--out: into another folder), and
 * never /manifest.webmanifest: the build writes that address (vite-plugin-pwa).
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ROOT, activePackId, packDir, packPublicDir, publicFile } from './active.mjs';
import { importTs } from './load-ts.mjs';

/** The admin's background; the manager's app opens on it. */
const MANAGER_GROUND = '#FAF8F5';
/** A dark ink for a mark on a light colour. */
const INK = '#1F2925';
const WHITE = '#FFFFFF';
/** Fonts every computer has one of; nothing is fetched. */
const FONT = 'Inter, Arial, Helvetica, sans-serif';
/** How much of the theme colour tints the white behind an opening app. */
const TINT = 0.06;
/** The address vite-plugin-pwa writes the installed app's manifest to as it builds. */
const PWA_MANIFEST = '/manifest.webmanifest';
/** The size the icons are drawn at before they are scaled down to each file. */
const MASTER = 1024;

/** The parts of a mark's icon, as fractions of its side: the box the mark fits in. */
const BOX = {
  letter: { full: 0.5, maskable: 0.4, tab: 0.66 },
  // Maskable: a 0.56 square fits inside the 80% circle every shape keeps.
  logo: { full: 0.72, maskable: 0.56, tab: 0.84 },
};

// ---- Colours -------------------------------------------------------------

const rgb = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
const toHex = (channels) => `#${channels.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** Relative luminance (WCAG 2): 0 for black, 1 for white. */
export function luminance(colour) {
  const [r, g, b] = rgb(colour).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two colours: 1 (none) to 21. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The colours a venue's icons and manifests use, from its theme colour alone.
 *
 *   app         the guests' and waiters' icon: a white mark on the theme
 *               colour where white reads on it at 3:1 or better (WCAG's
 *               least for a graphic), else a dark ink one: a yellow or a
 *               pale theme colour gets a dark mark.
 *   manager     the manager's icon, the same mark in other colours so it is
 *               told apart at a glance: the theme colour on the admin's light
 *               background (ink there when the theme colour is too pale to
 *               read on it, under 3:1); on a very light theme colour
 *               (relative luminance over 0.6), the theme colour on ink.
 *   background  behind the icon while an installed app opens: white with a
 *               faint tint of the theme colour; the theme colour itself when
 *               it is very light already.
 */
export function brandColours(themeColor) {
  const light = luminance(themeColor) > 0.6;
  const manager = light
    ? { ground: INK, mark: themeColor }
    : { ground: MANAGER_GROUND, mark: contrast(themeColor, MANAGER_GROUND) >= 3 ? themeColor : INK };
  return {
    app: { ground: themeColor, mark: contrast(themeColor, WHITE) >= 3 ? WHITE : INK },
    manager,
    background: light ? themeColor : toHex(rgb(themeColor).map((v) => 255 - (255 - v) * TINT)),
  };
}

// ---- Addresses -----------------------------------------------------------

function venueOf(pack, slug) {
  const venue = pack.venues[slug];
  if (!venue) throw new Error(`restaurants/${pack.id}: no venue "${slug}" (it has ${Object.keys(pack.venues).join(', ')})`);
  return venue;
}

/** The default venue first, then the others as the pack lists them. */
const venueOrder = (pack) => [pack.defaultVenue, ...Object.keys(pack.venues).filter((slug) => slug !== pack.defaultVenue)];

/** Every brand address of one venue, by kind. The icons brand.icon does not name sit beside it. */
function venueAddresses(pack, slug) {
  const { brand } = venueOf(pack, slug);
  const dir = path.posix.dirname(brand.icon);
  const beside = (name) => `${dir === '/' ? '' : dir}/${name}`;
  return {
    'icon-192': brand.icon,
    'icon-512': beside('icon-512.png'),
    'maskable-512': beside('maskable-512.png'),
    'apple-touch-icon': brand.appleTouchIcon,
    'manager-192': beside('manager-192.png'),
    'manager-512': beside('manager-512.png'),
    'manager-apple-touch-icon': brand.managerTouchIcon,
    manifest: brand.manifest,
    'waiter-manifest': brand.waiterManifest,
    'manager-manifest': brand.managerManifest,
    // The TV menu asks for this address (src/pages/TvMenu.tsx).
    'tv-manifest': `/manifest-tv-${slug}.webmanifest`,
  };
}

/**
 * The icon a venue's manifests offer as "maskable" (drawn to be cut to any
 * shape). A pack that keeps its own 512 px icon but no maskable one offers
 * that icon (the second restaurant of the default pack does); otherwise the
 * maskable icon, kept or made. A made one beside the pack's own would not match it.
 */
function maskableAddress(pack, slug, at = venueAddresses(pack, slug)) {
  if (!publicFile(at['maskable-512'], pack.id) && publicFile(at['icon-512'], pack.id)) return at['icon-512'];
  return at['maskable-512'];
}

/**
 * Every address the pack's venues need for their icons and manifests, each
 * once: [{ path: '/icons/icon-512.png', venue: 'zelena-basta', kind: 'icon-512' }].
 *
 * Kinds, per venue: icon-192, icon-512, maskable-512, apple-touch-icon,
 * manager-192, manager-512, manager-apple-touch-icon, manifest,
 * waiter-manifest, manager-manifest, tv-manifest; and 'favicon'
 * (/favicon.ico) once, under the default venue. The maskable icon is left
 * out where the manifests offer the venue's own 512 px icon instead
 * (maskableAddress). A file is missing when publicFile(path, pack.id) is null.
 */
export function brandFiles(pack) {
  const out = [];
  const seen = new Set();
  const add = (address, venue, kind) => {
    if (seen.has(address)) return;
    seen.add(address);
    out.push({ path: address, venue, kind });
  };
  for (const slug of venueOrder(pack)) {
    const at = venueAddresses(pack, slug);
    for (const [kind, address] of Object.entries(at)) {
      if (kind === 'maskable-512' && maskableAddress(pack, slug, at) !== address) continue;
      add(address, slug, kind);
    }
  }
  add('/favicon.ico', pack.defaultVenue, 'favicon');
  return out;
}

/**
 * The brand files to make for a pack: those it lacks (with `force`, all of
 * them), never /manifest.webmanifest, which the build itself writes.
 */
export function missingBrandFiles(pack, { force = false } = {}) {
  return brandFiles(pack).filter((file) => file.path !== PWA_MANIFEST && (force || publicFile(file.path, pack.id) === null));
}

// ---- Manifests -----------------------------------------------------------

const png = (src, size) => ({ src, sizes: `${size}x${size}`, type: 'image/png' });

/**
 * The four web manifests of a venue, shaped like the default restaurant's
 * files: { guest, waiter, manager, tv }, each a WebManifest
 * (restaurants/types-hosting.ts). The guest app opens the venue's menu, the
 * waiter's the waiter screen, the manager's the admin, the TV's the menu
 * board, full screen.
 */
export function venueManifests(pack, slug) {
  const venue = venueOf(pack, slug);
  const { name } = venue;
  const theme = venue.brand.themeColor;
  const at = venueAddresses(pack, slug);
  const { background } = brandColours(theme);
  const icons = () => [png(at['icon-192'], 192), png(at['icon-512'], 512), { ...png(maskableAddress(pack, slug, at), 512), purpose: 'maskable' }];
  const menu = `/menu/${slug}/`;
  return {
    guest: {
      id: menu, name, short_name: name, description: `${name} — order from your table`,
      theme_color: theme, background_color: background, display: 'standalone', start_url: menu, scope: '/', icons: icons(),
    },
    waiter: {
      id: '/waiter', name: `${name} Waiter`, short_name: 'Waiter',
      description: `${name} — the waiter's phone: tables, calls, bills and lock-screen alerts`,
      theme_color: theme, background_color: background, display: 'standalone', start_url: '/waiter', scope: '/', icons: icons(),
    },
    manager: {
      id: '/admin', name: `${name} Manager`, short_name: 'Manager',
      description: `${name} — the manager's phone: reservations to answer, today's numbers, the menu and orders`,
      theme_color: MANAGER_GROUND, background_color: MANAGER_GROUND, display: 'standalone', start_url: '/admin', scope: '/',
      icons: [png(at['manager-192'], 192), png(at['manager-512'], 512), { ...png(at['manager-512'], 512), purpose: 'maskable' }],
    },
    tv: {
      id: '/tv', name: `${name} TV menu`, short_name: `${name} TV`, description: `${name}'s menu board for a TV screen`,
      theme_color: theme, background_color: background, display: 'fullscreen', start_url: '/tv', scope: '/tv', icons: icons(),
    },
  };
}

/** A manifest as the pack's files write it: two-space indent, one line per icon, a newline at the end. */
export function manifestJson(manifest) {
  const field = ([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`;
  const lines = Object.entries(manifest).map(([key, value]) => {
    if (key !== 'icons') return `  ${field([key, value])}`;
    const icons = value.map((icon) => `    { ${Object.entries(icon).map(field).join(', ')} }`);
    return `  "icons": [\n${icons.join(',\n')}\n  ]`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

const MANIFEST_OF_KIND = { manifest: 'guest', 'waiter-manifest': 'waiter', 'manager-manifest': 'manager', 'tv-manifest': 'tv' };

// ---- Icons ---------------------------------------------------------------

/**
 * The letter an icon without a logo shows: the first letter (or digit) of
 * the name, in capitals, as one character a reader sees ("Š" stays "Š",
 * even when it was typed as S and a separate caron).
 */
export function firstLetter(name) {
  const graphemes = (text) => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)].map((part) => part.segment);
  const all = graphemes(name.normalize('NFC'));
  const first = all.find((g) => /[\p{L}\p{N}]/u.test(g)) ?? all.find((g) => g.trim()) ?? '?';
  const upper = first.toLocaleUpperCase();
  // "ß" in capitals is two letters; keep it as it is.
  return graphemes(upper).length === 1 ? upper : first;
}

const escapeXml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Cuts the empty (transparent) margin off a picture; the picture as it is when there is none to cut. */
async function trimmed(buffer) {
  try {
    return await sharp(buffer).trim().png().toBuffer();
  } catch {
    return buffer;
  }
}

/** Whether a picture has anything drawn in it. */
async function hasInk(buffer) {
  const { channels } = await sharp(buffer).ensureAlpha().stats();
  return channels[3].max > 0;
}

let warnedNoFont = false;

/** The letter, in `colour`, on nothing, cut to its own outline (so it can be centred exactly). */
async function letterMark(letter, colour) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200">`
    + `<text x="600" y="840" font-family="${FONT}" font-weight="700" font-size="800" fill="${colour}" text-anchor="middle">${escapeXml(letter)}</text></svg>`;
  const drawn = await sharp(Buffer.from(svg)).png().toBuffer();
  if (await hasInk(drawn)) return trimmed(drawn);
  // A computer with no font that has the letter: a ring, so the icon is still the restaurant's colour with a mark.
  if (!warnedNoFont) {
    warnedNoFont = true;
    console.warn(`brand-assets: no font here draws "${letter}"; the icons show a ring instead. Add a logo (restaurants/<id>/brand/logo.svg).`);
  }
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><circle cx="200" cy="200" r="160" fill="none" stroke="${colour}" stroke-width="64"/></svg>`))
    .png().toBuffer();
}

/** A logo file, drawn large enough for the biggest icon, cut to its own outline. Its colours stay. */
async function logoMark(file) {
  let image = sharp(file);
  if (/\.svg$/i.test(file)) {
    const { width = MASTER, height = MASTER } = await sharp(file).metadata();
    // SVG is drawn at 72 dpi by default: this draws its longer side at about 1600 px.
    image = sharp(file, { density: Math.min(2400, Math.max(72, (72 * 1600) / Math.max(width, height))) });
  }
  return trimmed(await image.ensureAlpha().png().toBuffer());
}

/** A square of `ground` with `mark` centred on it, fitted inside `box` (a fraction of the side). */
async function onGround(size, ground, mark, box) {
  const inner = Math.round(size * box);
  const art = await sharp(mark).resize(inner, inner, { fit: 'inside' }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: ground } })
    .composite([{ input: art, gravity: 'center' }])
    .png().toBuffer();
}

/** The colour of a picture's top left corner: the ground of an icon. */
async function cornerColour(buffer) {
  const { data } = await sharp(buffer).removeAlpha().extract({ left: 2, top: 2, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  return toHex([data[0], data[1], data[2]]);
}

/** The pack's own largest icon for the venue, when it keeps one (to make the sizes it lacks from). */
function ownIcon(pack, slug) {
  const at = venueAddresses(pack, slug);
  for (const kind of ['icon-512', 'icon-192', 'apple-touch-icon']) {
    const file = publicFile(at[kind], pack.id);
    if (file) return file;
  }
  return null;
}

/**
 * A logo for the pack's icons, when it has one: restaurants/<id>/brand/
 * logo-<slug>.svg or .png for one venue, else logo.svg or logo.png. Null: none.
 */
export function packLogo(id, slug) {
  const dir = path.join(packDir(id), 'brand');
  for (const name of [...(slug ? [`logo-${slug}`] : []), 'logo']) {
    for (const ext of ['svg', 'png']) {
      const file = path.join(dir, `${name}.${ext}`);
      if (existsSync(file)) return file;
    }
  }
  return null;
}

/** What a venue's icons are drawn from, in words (for the command's report). */
export function iconSource(pack, slug, logo = packLogo(pack.id, slug)) {
  if (logo) return path.relative(ROOT, logo).split(path.sep).join('/');
  const own = ownIcon(pack, slug);
  if (own) return `its own icon, ${path.relative(ROOT, own).split(path.sep).join('/')}`;
  return `the letter "${firstLetter(venueOf(pack, slug).name)}"`;
}

/**
 * The guests' icon, large, in three layouts: `full` (the Home Screen icon),
 * `maskable` (the mark inside the circle every shape keeps), `tab` (the mark
 * larger, for the browser tab's 16 px).
 */
async function iconArt(pack, slug, logo) {
  const { app } = brandColours(venueOf(pack, slug).brand.themeColor);
  const layouts = async (mark, box) => ({
    full: await onGround(MASTER, app.ground, mark, box.full),
    maskable: await onGround(MASTER, app.ground, mark, box.maskable),
    tab: await onGround(256, app.ground, mark, box.tab),
  });
  if (logo) return layouts(await logoMark(logo), BOX.logo);
  const own = ownIcon(pack, slug);
  if (own) {
    const full = await sharp(own).resize(MASTER, MASTER, { fit: 'cover' }).png().toBuffer();
    const ground = await cornerColour(full);
    return { full, maskable: await onGround(MASTER, ground, full, 0.8), tab: await sharp(full).resize(256, 256).png().toBuffer() };
  }
  return layouts(await letterMark(firstLetter(venueOf(pack, slug).name), app.mark), BOX.letter);
}

/**
 * The same icon in two other colours (as scripts/manager-icons.mjs makes the
 * default restaurant's manager icons). Each pixel lies somewhere between the
 * icon's ground (its corner) and the colour farthest from it; it keeps its
 * place between the two and moves to the new pair, so edges stay as smooth
 * as they were.
 */
async function redraw(icon, { ground, mark }) {
  const { data, info } = await sharp(icon).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const corner = (6 * info.width + 6) * 3;
  const from = [data[corner], data[corner + 1], data[corner + 2]];
  let far = from;
  let farthest = 0;
  for (let i = 0; i < data.length; i += 3) {
    const d = (data[i] - from[0]) ** 2 + (data[i + 1] - from[1]) ** 2 + (data[i + 2] - from[2]) ** 2;
    if (d > farthest) { farthest = d; far = [data[i], data[i + 1], data[i + 2]]; }
  }
  const axis = far.map((v, c) => v - from[c]);
  const to = rgb(ground);
  const ink = rgb(mark);
  const drawn = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 3) {
    const along = farthest === 0 ? 0
      : ((data[i] - from[0]) * axis[0] + (data[i + 1] - from[1]) * axis[1] + (data[i + 2] - from[2]) * axis[2]) / farthest;
    const t = Math.max(0, Math.min(1, along));
    for (let c = 0; c < 3; c += 1) drawn[i + c] = Math.round(to[c] + t * (ink[c] - to[c]));
  }
  return sharp(drawn, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
}

/** A square PNG of `size` px, without transparency (an iPhone shows transparency as black). */
const square = (icon, size) => sharp(icon).resize(size, size).removeAlpha().png().toBuffer();

/** A browser tab's icon: rounded corners, transparent outside them. */
async function tabIcon(art, size) {
  const sized = await sharp(art).resize(size, size).png().toBuffer();
  const r = Math.round(size * 0.22);
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" fill="#fff"/></svg>`);
  return sharp(sized).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
}

/**
 * An .ico file holding PNG pictures (every current browser reads them):
 * a 6-byte header, a 16-byte entry per picture, then the pictures.
 */
export function icoFile(pictures) {
  const header = Buffer.alloc(6 + 16 * pictures.length);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // 1: an icon
  header.writeUInt16LE(pictures.length, 4);
  let offset = header.length;
  pictures.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, at); // width; 0 means 256
    header.writeUInt8(size >= 256 ? 0 : size, at + 1); // height
    header.writeUInt16LE(1, at + 4); // colour planes
    header.writeUInt16LE(32, at + 6); // bits per pixel
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pictures.map((p) => p.data)]);
}

/**
 * Every icon of a venue, made: Map<address, Buffer> of PNGs, by the
 * addresses its brand names: icon-192, icon-512, maskable-512 and the
 * 180 px apple-touch-icon (the guests' and waiters' apps), manager-192,
 * manager-512 and the manager's 180 px apple-touch-icon (the manager's app,
 * its mark in other colours), and for the pack's default venue
 * /favicon.ico (16, 32 and 48 px). All of them, whether the pack keeps them
 * or not; generatedBrandFiles picks what is missing.
 *
 * `logo`: a logo file to draw them from; left out, the pack's own
 * (packLogo); null, none.
 */
export async function venueIcons(pack, slug, { logo } = {}) {
  const venue = venueOf(pack, slug);
  const at = venueAddresses(pack, slug);
  const art = await iconArt(pack, slug, logo === undefined ? packLogo(pack.id, slug) : logo);
  // The manager's icons are offered as maskable too, so they are drawn from the maskable layout.
  const manager = await redraw(art.maskable, brandColours(venue.brand.themeColor).manager);
  const icons = new Map();
  icons.set(at['icon-192'], await square(art.full, 192));
  icons.set(at['icon-512'], await square(art.full, 512));
  icons.set(at['maskable-512'], await square(art.maskable, 512));
  icons.set(at['apple-touch-icon'], await square(art.full, 180));
  icons.set(at['manager-192'], await square(manager, 192));
  icons.set(at['manager-512'], await square(manager, 512));
  icons.set(at['manager-apple-touch-icon'], await square(manager, 180));
  if (slug === pack.defaultVenue) {
    const sizes = [16, 32, 48];
    const pictures = await Promise.all(sizes.map(async (size) => ({ size, data: await tabIcon(art.tab, size) })));
    icons.set('/favicon.ico', icoFile(pictures));
  }
  return icons;
}

/** The files themselves for a list of brand files: Map<address, Buffer (icons) | string (manifests)>. */
async function makeBrandFiles(pack, files, logo) {
  const made = new Map();
  const iconsOf = new Map();
  for (const file of files) {
    const manifest = MANIFEST_OF_KIND[file.kind];
    if (manifest) {
      made.set(file.path, manifestJson(venueManifests(pack, file.venue)[manifest]));
      continue;
    }
    if (!iconsOf.has(file.venue)) iconsOf.set(file.venue, await venueIcons(pack, file.venue, { logo }));
    const icon = iconsOf.get(file.venue).get(file.path);
    if (icon) made.set(file.path, icon);
  }
  return made;
}

/**
 * Every brand file the pack lacks, made, for the build to serve and emit
 * without writing it into the pack: Map<address, Buffer | string>. Leaves
 * out /manifest.webmanifest (the build writes it). `logo` as in venueIcons.
 */
export async function generatedBrandFiles(pack, { logo } = {}) {
  return makeBrandFiles(pack, missingBrandFiles(pack), logo);
}

// ---- Loading a pack ------------------------------------------------------

/** A pack's facts, restaurants/<id>/pack.ts, read from a script (TypeScript, bundled by ./load-ts.mjs). */
export async function loadPack(id = activePackId()) {
  const file = path.join('restaurants', id, 'pack.ts');
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || !existsSync(path.join(ROOT, file))) {
    throw new Error(`No restaurant pack "${id}" (no restaurants/${id}/pack.ts).`);
  }
  return (await importTs(file)).default;
}

// ---- The command ---------------------------------------------------------

function parseArgs(argv) {
  const options = { pack: null, force: false, dryRun: false, out: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--force') options.force = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--pack' || arg === '--out') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`);
      options[arg.slice(2)] = value;
      i += 1;
    } else if (arg.startsWith('--pack=')) options.pack = arg.slice(7);
    else if (arg.startsWith('--out=')) options.out = arg.slice(6);
    else throw new Error(`Unknown argument "${arg}". Usage: node scripts/pack/brand-assets.mjs [--pack <id>] [--force] [--dry-run] [--out <dir>]`);
  }
  return options;
}

async function describe(address, content) {
  if (typeof content === 'string') return `${content.length} bytes`;
  if (address.endsWith('.ico')) return `${content.readUInt16LE(4)} sizes, ${content.length} bytes`;
  const { width, height } = await sharp(content).metadata();
  return `${width}x${height}, ${content.length} bytes`;
}

async function main(argv) {
  const options = parseArgs(argv);
  const id = options.pack ?? activePackId();
  const pack = await loadPack(id);
  const files = missingBrandFiles(pack, { force: options.force });
  const outDir = options.out ? path.resolve(options.out) : packPublicDir(id);
  const where = path.relative(ROOT, outDir).split(path.sep).join('/') || '.';
  if (files.length === 0) {
    console.log(`restaurants/${id}: every brand file is there; nothing to write.`);
    return;
  }
  const venues = [...new Set(files.filter((f) => !MANIFEST_OF_KIND[f.kind]).map((f) => f.venue))];
  for (const slug of venues) console.log(`${slug}: icons from ${iconSource(pack, slug)}`);
  const made = await makeBrandFiles(pack, files, undefined);
  for (const [address, content] of made) {
    const target = path.join(outDir, address.replace(/^\/+/, ''));
    const replacing = existsSync(target) ? ' (replaced)' : '';
    if (!options.dryRun) {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
    console.log(`${options.dryRun ? 'would write' : 'wrote'} ${where}${address}${replacing}  ${await describe(address, content)}`);
  }
  console.log(`${made.size} file${made.size === 1 ? '' : 's'}${options.dryRun ? ' to write (dry run: nothing written)' : ' written'}.`);
}

const invoked = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (invoked) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
