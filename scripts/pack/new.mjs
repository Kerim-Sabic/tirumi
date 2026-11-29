#!/usr/bin/env node
/**
 * Starts a new restaurant: writes restaurants/<id>/, a pack with one venue,
 * from a handful of facts. restaurants/README.md says what a pack is;
 * docs/new-restaurant.md is the whole way from here to a live site.
 *
 *   npm run new -- <id>      in a terminal, asks for every fact not given as a flag
 *   npm run new -- <id> --name "Kafana Most" --city Mostar --address "Onešćukova 2" \
 *     --phone "+387 36 555 010" --primary "#1d4e5f" --yes
 *
 * The facts (a question each, in a terminal, when its flag is missing):
 *
 *   --name        the restaurant's name                                    required
 *   --tagline     a few words under the name ("Grill & Wine")             none
 *   --city        its city                                                 required
 *   --country     its country, two letters (ISO 3166: BA, HR, RS, AT)      BA
 *   --address     street and number                                        required
 *   --phone       as guests should read it ("+387 36 555 010")             required
 *   --hours       "Mon-Thu 10:00-22:00; Fri-Sun 10:00-24:00", "daily 8:00-23:00"
 *                                                                          none: the site shows none
 *   --languages   what guests may read: en, bs, ar; the first is the default   en,bs,ar
 *   --currency    ISO 4217 (BAM, EUR); the label and its place follow     BAM
 *   --primary     its colour: buttons, links, the band on the menu         required
 *   --accent      allergens, "popular", warnings                           #a8741a
 *   --font        the heading face: lora, cormorant, playfair, fraunces, outfit   lora
 *   --look        classic (café: cards, round corners) or ristorante (printed menu)   classic
 *   --url         its website's address                                    https://<id>.netlify.app
 *   --tables      how many tables, numbered from 1 (0: drawn in the admin)  10
 *   --logo        an SVG or PNG of its logo, for the app icons             none: its first letter
 *
 * And for whoever needs them: --slug (the menu's address, /menu/<slug>/; the
 * id when left out), --timezone (found from the country where it has one),
 * --currency-label, --currency-position before|after,
 * --background warm|neutral|cool|tinted, --radius square|soft|round,
 * --menu <file.csv|file.json> (the restaurant's own menu, when it is ready),
 * --no-menu (none: the owner types it in the admin), --reservations 12:00-21:00,
 * --menu-only, --postal-code, --instagram <url>, --facebook <url>.
 *
 *   --yes                    take the default for every fact not given; ask nothing
 *   --restaurants <folder>   make the pack there instead of in restaurants/ (the tests)
 *
 * It refuses an id that is taken or that the database would not take, and it
 * writes nothing until every fact has passed the checks the build makes later:
 * definePack() and defineLocale() (restaurants/types*.ts), the database setup
 * check (scripts/provision/check.ts) and the theme's contrast check
 * (scripts/pack/theme.mjs, which also writes theme.css). Its menu is made from
 * the spreadsheet template by the database tools' own importer
 * (scripts/provision/cli.mjs menu-import). Nothing here is a restaurant's: the
 * restaurant is whatever the facts say.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { ROOT, RESTAURANTS_DIR } from './active.mjs';
import { importTs } from './load-ts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const THEME = path.join(HERE, 'theme.mjs');
const PROVISION = path.join(ROOT, 'scripts', 'provision', 'cli.mjs');
const MENU_TEMPLATE = path.join(ROOT, 'scripts', 'provision', 'templates', 'menu.template.csv');
const FONTS = JSON.parse(readFileSync(path.join(ROOT, 'src', 'lib', 'heading-fonts.json'), 'utf8'));
/**
 * How the `source` line of a menu that is still the template's example dishes
 * starts. scripts/provision/cli.mjs warns about such a menu in `check` and `sql`.
 */
export const EXAMPLE_MENU = 'Example dishes from scripts/provision/templates, not this restaurant\'s menu.';

/** A sentence for the person at the terminal: what is wrong and what to do. */
export class NewPackError extends Error {}
const stop = (sentence) => { throw new NewPackError(sentence); };

/* ---- the facts, one by one ------------------------------------------------ */

/** The pack's folder name and, unless --slug says otherwise, the menu's address. */
const ID = /^[a-z0-9][a-z0-9-]{1,39}$/;
/**
 * Not an id or a slug: the generated folder, the defaults, and the app's own
 * first path segments, which a venue's address would clash with.
 */
export const RESERVED = new Set([
  'active', 'base', 'admin', 'menu', 'cart', 'tab', 'table', 'start', 'privacy', 'tv', 'reserve', 'reservation',
  'kitchen', 'waiter', 'en', 'bs', 'ar', 'site', 'api', 'demo', 'icons', 'fonts', 'assets',
]);

/** Why `id` cannot be a pack's id or a venue's slug, or null when it can. */
export function idProblem(id, what = 'id') {
  if (!id) return `say the new restaurant's ${what}: npm run new -- <${what}>, like "kafana-most".`;
  if (!ID.test(id)) {
    return `the ${what} "${id}" must be 2 to 40 lowercase letters, digits and hyphens, starting with a letter or digit (like "kafana-most"): `
      + 'it is a folder name and part of web addresses, and the database takes no other.';
  }
  if (RESERVED.has(id)) return `the ${what} "${id}" is a name the app keeps for itself. Choose another, like "${id}-restaurant".`;
  return null;
}

export const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY = Object.fromEntries(WEEK.flatMap((day) => [[day.toLowerCase(), day], [day.slice(0, 3).toLowerCase(), day]]));
Object.assign(DAY, { tues: 'Tuesday', wednes: 'Wednesday', thur: 'Thursday', thurs: 'Thursday' });
const TIME = /^([01]?\d|2[0-4]):([0-5]\d)$/;

/**
 * Opening hours as people write them, as the pack keeps them: runs of days
 * with an opening and a closing time, 24-hour. Null for "none" or nothing:
 * the website then shows no hours.
 *
 *   "Mon-Thu 10:00-22:00; Fri-Sun 10:00-24:00"   "daily 8:00-23:00"   "Mon, Wed 9-17"
 */
export function parseHours(text) {
  const written = (text ?? '').trim();
  if (!written || /^(none|-|unknown|later)$/i.test(written)) return null;
  const seen = new Map();
  const runs = written.split(/\s*[;\n]\s*/).filter(Boolean).map((part) => {
    const m = /^(.*?)\s*(\d{1,2}(?::\d{2})?)\s*(?:-|–|—|to)\s*(\d{1,2}(?::\d{2})?)$/i.exec(part);
    if (!m) stop(`opening hours "${part}" must be days and two times, like "Mon-Fri 08:00-22:00" or "daily 9:00-23:00".`);
    const [, daysText, opensText, closesText] = m;
    const time = (t) => {
      const full = t.includes(':') ? t : `${t}:00`;
      const tm = TIME.exec(full);
      if (!tm || (Number(tm[1]) === 24 && tm[2] !== '00')) stop(`"${t}" in "${part}" is not a time from 00:00 to 24:00.`);
      return `${tm[1].padStart(2, '0')}:${tm[2]}`;
    };
    const opens = time(opensText);
    const closes = time(closesText);
    if (opens === '24:00') stop(`"${part}": a day cannot open at 24:00.`);
    if (opens === closes) stop(`"${part}" opens and closes at the same time.`);
    const days = [];
    const dayOf = (word) => DAY[word.toLowerCase().replace(/\.$/, '')] ?? stop(`"${word}" in "${part}" is not a day. Write Mon, Tue, Wed, Thu, Fri, Sat, Sun, or "daily".`);
    if (/^(daily|every\s*day)$/i.test(daysText.trim())) days.push(...WEEK);
    else {
      if (!daysText.trim()) stop(`"${part}" says no days. Start it with them, like "Mon-Fri" or "daily".`);
      // "Mon - Thu, Sat" → ["Mon-Thu", "Sat"]: a run of days is two days with a dash between.
      for (const piece of daysText.replace(/\s*(?:-|–|—|\bto\b)\s*/gi, '-').split(/[\s,]+/).filter(Boolean)) {
        const range = piece.split('-');
        if (range.length === 1) { days.push(dayOf(range[0])); continue; }
        if (range.length !== 2 || !range[0] || !range[1]) stop(`"${piece}" in "${part}" is not a day or a run of days like "Mon-Fri".`);
        const from = WEEK.indexOf(dayOf(range[0]));
        const to = WEEK.indexOf(dayOf(range[1]));
        for (let i = from; ; i = (i + 1) % 7) { days.push(WEEK[i]); if (i === to) break; }
      }
    }
    for (const day of days) {
      if (seen.has(day)) stop(`${day} is in two runs of hours ("${seen.get(day)}" and "${part}"). Name each day once.`);
      seen.set(day, part);
    }
    return { days: WEEK.filter((d) => days.includes(d)), opens, closes };
  });
  return runs;
}

/** For a tel: link: the digits, with + for an international number ("00387…" becomes "+387…"). */
export function phoneHref(phone) {
  const digits = phone.replace(/\D/g, '');
  if (/^\s*\+/.test(phone)) return `+${digits}`;
  if (/^\s*00/.test(phone)) return `+${digits.slice(2)}`;
  return digits;
}

/** How a price is written in the common currencies; anything else shows its code after the amount. */
export const CURRENCIES = {
  BAM: { label: 'KM', position: 'after' },
  EUR: { label: '€', position: 'after' },
  RSD: { label: 'RSD', position: 'after' },
  CHF: { label: 'CHF', position: 'before' },
  GBP: { label: '£', position: 'before' },
  USD: { label: '$', position: 'before' },
  TRY: { label: '₺', position: 'after' },
  AED: { label: 'AED', position: 'before' },
  SAR: { label: 'SAR', position: 'before' },
};

/** The country's one time zone, or null where it has several or none is known. */
export function timeZoneOf(country) {
  try {
    const locale = new Intl.Locale(`und-${country}`);
    const zones = locale.getTimeZones?.() ?? locale.timeZones ?? [];
    return zones.length === 1 ? zones[0] : null;
  } catch {
    return null;
  }
}

const regionName = (code) => {
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }).of(code);
    return name && name !== code ? name : null;
  } catch {
    return null;
  }
};

const HEX = /^#[0-9a-f]{6}$/;
const URL_ORIGIN = /^https?:\/\/[^/\s]+$/;

/** The theme generator, run as itself. */
function theme(args) {
  const result = spawnSync(process.execPath, [THEME, ...args], { encoding: 'utf8' });
  if (result.status !== 0) stop((result.stderr || result.stdout).trim().replace(/^theme\.mjs: /, ''));
  return result.stdout;
}

/** The colours and face as theme.mjs takes them, for a check or for the file. */
const themeArgs = (f) => [
  '--pack', f.id, '--venue', f.slug, '--primary', f.primary, '--accent', f.accent, '--background', f.background,
  '--font', f.font, '--radius', f.radius, '--look', f.look,
];

/**
 * Every fact, in the order a terminal asks for them. `ask` false: a flag
 * only, never a question. `fallback(facts)`: the default, from what is known
 * so far. `check(text, facts)`: the value, or a NewPackError with a sentence.
 */
export const FACTS = [
  { key: 'name', question: "The restaurant's name", required: true,
    check: (v) => v.trim() || stop('a restaurant needs a name.') },
  { key: 'slug', ask: false, fallback: (f) => f.id,
    check: (v) => { const p = idProblem(v, 'slug'); if (p) stop(p); return v; } },
  { key: 'tagline', question: 'A few words under the name, like "Grill & Wine" (Enter for none)', fallback: () => '',
    check: (v) => v.trim() },
  { key: 'city', question: 'Its city', required: true, check: (v) => v.trim() || stop('a restaurant needs a city.') },
  { key: 'country', question: 'Its country, two letters (BA, HR, RS, SI, AT…)', fallback: () => 'BA',
    check: (v) => {
      const code = v.trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(code) || !regionName(code)) stop(`"${v}" is not a country's two-letter code (ISO 3166), like BA, HR or AT.`);
      return code;
    } },
  { key: 'address', question: 'Its street and number', required: true, check: (v) => v.trim() || stop('a restaurant needs an address.') },
  { key: 'postalCode', ask: false, fallback: () => null, check: (v) => v.trim() || null },
  { key: 'phone', question: 'Its phone, as guests should read it ("+387 36 555 010")', required: true,
    check: (v) => {
      const phone = v.trim();
      if (phone.replace(/\D/g, '').length < 6 || /[^\d\s+()./-]/.test(phone)) stop(`"${v}" is not a phone number: digits, spaces and a leading + (like "+387 36 555 010").`);
      return phone;
    } },
  { key: 'hours', question: 'Opening hours, like "Mon-Thu 10:00-22:00; Fri-Sun 10:00-24:00" (Enter for none yet)', fallback: () => null,
    check: (v) => parseHours(v) },
  { key: 'languages', question: 'Languages guests may read: en, bs, ar; the first is the default', fallback: () => ['en', 'bs', 'ar'],
    check: (v) => {
      const list = (Array.isArray(v) ? v : v.split(/[\s,]+/)).map((l) => l.trim().toLowerCase()).filter(Boolean);
      if (!list.length) stop('offer at least one language: en, bs or ar.');
      for (const lang of list) if (!['en', 'bs', 'ar'].includes(lang)) stop(`"${lang}" is not one of en, bs, ar: the menu has room for those three.`);
      if (new Set(list).size !== list.length) stop('a language is named twice.');
      return list;
    } },
  { key: 'currency', question: 'Its currency (ISO 4217: BAM, EUR…)', fallback: () => 'BAM',
    check: (v) => /^[A-Za-z]{3}$/.test(v.trim()) ? v.trim().toUpperCase() : stop(`"${v}" is not a currency code like BAM or EUR.`) },
  { key: 'currencyLabel', ask: false, fallback: (f) => CURRENCIES[f.currency]?.label ?? f.currency,
    check: (v) => v.trim() || stop('--currency-label must say what a price shows, like KM or €.') },
  { key: 'currencyPosition', ask: false, fallback: (f) => CURRENCIES[f.currency]?.position ?? 'after',
    check: (v) => ['before', 'after'].includes(v) ? v : stop(`--currency-position is before or after, not "${v}".`) },
  { key: 'timeZone', question: 'Its time zone (like Europe/Sarajevo)', fallback: (f) => timeZoneOf(f.country), askOnlyWithoutDefault: true,
    check: (v) => {
      try { new Intl.DateTimeFormat('en', { timeZone: v.trim() }); } catch { stop(`"${v}" is not a time zone like Europe/Sarajevo.`); }
      return v.trim();
    } },
  { key: 'primary', question: 'Its colour, for buttons, links and the band on the menu (#rrggbb)', required: true,
    check: (v, f) => {
      const colour = v.trim().toLowerCase();
      if (!HEX.test(colour)) stop(`"${v}" is not a colour like #1d4e5f.`);
      theme(['--dry-run', ...themeArgs({ ...f, primary: colour, accent: f.accent ?? '#a8741a', font: 'lora', radius: 'round', background: f.background ?? 'warm', look: 'classic' })]);
      return colour;
    } },
  { key: 'accent', question: 'A second colour, for allergens, "popular" and warnings (#rrggbb)', fallback: () => '#a8741a',
    check: (v, f) => {
      const colour = v.trim().toLowerCase();
      if (!HEX.test(colour)) stop(`"${v}" is not a colour like #a8741a.`);
      theme(['--dry-run', ...themeArgs({ ...f, accent: colour, font: 'lora', radius: 'round', background: f.background ?? 'warm', look: 'classic' })]);
      return colour;
    } },
  { key: 'font', question: `The headings' face: ${FONTS.map((font) => `${font.id} (${font.character})`).join(', ')}`, fallback: () => 'lora',
    check: (v) => FONTS.find((font) => font.id === v.trim().toLowerCase())?.id ?? stop(`no heading face "${v}". Choose one of: ${FONTS.map((font) => font.id).join(', ')}.`) },
  { key: 'look', question: 'Its look: classic (a café: photo cards, round corners) or ristorante (a printed menu: ivory, ink, square corners)', fallback: () => 'classic',
    check: (v) => ['classic', 'ristorante'].includes(v.trim().toLowerCase()) ? v.trim().toLowerCase() : stop(`the look is classic or ristorante, not "${v}".`) },
  { key: 'background', ask: false, fallback: () => 'warm',
    check: (v) => ['warm', 'neutral', 'cool', 'tinted'].includes(v) ? v : stop(`--background is warm, neutral, cool or tinted, not "${v}".`) },
  { key: 'radius', ask: false, fallback: (f) => (f.look === 'ristorante' ? 'square' : 'round'),
    check: (v) => ['square', 'soft', 'round'].includes(v) || /^\d+(\.\d+)?(rem|px)$/.test(v) ? v : stop(`--radius is square, soft, round or a length like 0.5rem, not "${v}".`) },
  { key: 'url', question: "Its website's address (Enter for a Netlify address until the domain is known)", fallback: (f) => `https://${f.id}.netlify.app`,
    check: (v) => {
      const url = v.trim().replace(/\/+$/, '').toLowerCase();
      return URL_ORIGIN.test(url) ? url : stop(`"${v}" must be an address without a path, like https://kafana-most.ba.`);
    } },
  { key: 'tables', question: 'How many tables, numbered from 1 (0: the owner draws the floor in the admin)', fallback: () => 10,
    check: (v) => {
      const n = Number(String(v).trim());
      return Number.isInteger(n) && n >= 0 && n <= 500 ? n : stop(`"${v}" is not a number of tables from 0 to 500.`);
    } },
  { key: 'logo', question: 'Its logo, an SVG or PNG file (Enter for none: the icons show its first letter)', fallback: () => null,
    check: (v) => {
      const file = v.trim().replace(/^"(.*)"$/, '$1');
      if (!file) return null;
      if (!/\.(svg|png)$/i.test(file)) stop(`the logo must be an .svg or .png file, not "${file}".`);
      if (!existsSync(path.resolve(file))) stop(`there is no file "${file}".`);
      return path.resolve(file);
    } },
  { key: 'menu', ask: false, fallback: () => 'example',
    check: (v) => {
      const file = v.trim();
      if (!/\.(csv|json)$/i.test(file)) stop(`--menu takes the restaurant's menu as a .csv (the spreadsheet template) or a .json file, not "${file}".`);
      if (!existsSync(path.resolve(file))) stop(`there is no file "${file}".`);
      return path.resolve(file);
    } },
  { key: 'reservations', ask: false, fallback: () => null,
    check: (v) => {
      const m = /^(\d{1,2}:\d{2})\s*(?:-|–|to)\s*(\d{1,2}:\d{2})$/.exec(v.trim());
      if (!m) stop(`--reservations is the first and the last time a table can be asked for, like 12:00-21:00, not "${v}".`);
      const pad = (t) => t.padStart(5, '0');
      return { open: pad(m[1]), close: pad(m[2]) };
    } },
  { key: 'instagram', ask: false, fallback: () => null, check: (v) => /^https:\/\/\S+$/.test(v.trim()) ? v.trim() : stop(`--instagram is the profile's address, like https://www.instagram.com/<name>, not "${v}".`) },
  { key: 'facebook', ask: false, fallback: () => null, check: (v) => /^https:\/\/\S+$/.test(v.trim()) ? v.trim() : stop(`--facebook is the page's address, like https://www.facebook.com/<name>, not "${v}".`) },
];

/** A flag's name for a fact: currencyLabel → --currency-label. */
export const flagOf = (key) => `--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
const BOOLEAN = ['--yes', '--no-menu', '--menu-only'];

/** The id, the flags as facts' texts, and the switches. */
export function readArgs(argv) {
  const values = {};
  const switches = new Set();
  let id = null;
  let restaurants = null;
  const known = new Map(FACTS.map((fact) => [flagOf(fact.key), fact.key]));
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (BOOLEAN.includes(arg)) { switches.add(arg); continue; }
    if (arg.startsWith('--')) {
      const [name, inline] = arg.split(/=(.*)/s);
      const value = inline ?? argv[i + 1];
      if (inline === undefined) i += 1;
      if (name === '--restaurants') { restaurants = value; continue; }
      if (!known.has(name)) stop(`"${name}" is not a flag of npm run new. scripts/pack/new.mjs lists them.`);
      if (value === undefined) stop(`${name} needs a value.`);
      values[known.get(name)] = value;
      continue;
    }
    if (id !== null) stop(`one id at a time: "${id}" or "${arg}"? Put a value with spaces in quotes, like --name "Kafana Most".`);
    id = arg;
  }
  return { id, values, switches, restaurants };
}

/* ---- the pack's files ---------------------------------------------------- */

const q = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const qOrNull = (s) => (s == null ? 'null' : q(s));
const today = () => new Date().toISOString().slice(0, 10);

/** The pack's first part, as an object: what definePack() checks. */
export function packOf(f, { firstVenueId, themeColor }) {
  const font = FONTS.find((face) => face.id === f.font);
  return {
    id: f.id,
    defaultVenue: f.slug,
    storagePrefix: f.slug,
    sites: { [f.slug]: { url: f.url, live: true } },
    venues: {
      [f.slug]: {
        slug: f.slug, dbId: firstVenueId, name: f.name, alternateNames: [], tagline: f.tagline,
        phone: f.phone, phoneHref: phoneHref(f.phone), address: f.address, city: f.city, country: f.country,
        geo: null, mapsUrl: '', hours: f.hours, instagram: f.instagram, facebook: f.facebook, reviewUrl: null, live: true,
        postalCode: f.postalCode, municipality: null, mapsListingUrl: null, amenities: null, look: f.look,
        brand: {
          themeColor, manifest: '/manifest.webmanifest', waiterManifest: '/manifest-waiter.webmanifest',
          managerManifest: '/manifest-manager.webmanifest', managerTouchIcon: '/icons/manager-apple-touch-icon.png',
          icon: '/icons/icon-192.png', appleTouchIcon: '/icons/apple-touch-icon.png', headingFont: font.files[0],
        },
      },
    },
  };
}

/** restaurants/<id>/pack.ts, written out from the object. */
export function packSource(pack, made = today()) {
  const v = pack.venues[pack.defaultVenue];
  const hours = v.hours
    ? `hours: [\n${v.hours.map((h) => `        { days: [${h.days.map(q).join(', ')}], opens: ${q(h.opens)}, closes: ${q(h.closes)} },`).join('\n')}\n      ],`
    : '// None until the owner confirms them: the website then shows none.\n      hours: null,';
  return `/**
 * ${v.name}, ${v.city}: who the restaurant is.
 *
 * Made by \`npm run new\` (scripts/pack/new.mjs) on ${made}; edited by hand
 * from here. restaurants/types.ts says what every field means, and
 * definePack() checks the file as the build loads it.
 */
import { definePack } from '../types';

export default definePack({
  id: ${q(pack.id)},
  defaultVenue: ${q(pack.defaultVenue)},
  // Starts the names of what phones keep about a visit. Never change it once the restaurant is open.
  storagePrefix: ${q(pack.storagePrefix)},
  // Its website. Change the address when its own domain answers (docs/new-restaurant.md, "Hosting").
  sites: {
    ${q(v.slug)}: { url: ${q(pack.sites[v.slug].url)}, live: true },
  },
  venues: {
    ${q(v.slug)}: {
      slug: ${q(v.slug)},
      // The first venue's row in a new database (the schema ships it with this id).
      dbId: ${q(v.dbId)},
      name: ${q(v.name)},
      // Other names guests and maps know it by.
      alternateNames: [],
      tagline: ${q(v.tagline)},
      phone: ${q(v.phone)},
      phoneHref: ${q(v.phoneHref)},
      address: ${q(v.address)},
      city: ${q(v.city)},
      country: ${q(v.country)},
      // Its pin and its Google Maps listing, once known: "Find us" and what search engines read use them.
      geo: null,
      mapsUrl: '',
      ${hours}
      instagram: ${qOrNull(v.instagram)},
      facebook: ${qOrNull(v.facebook)},
      reviewUrl: null,
      live: true,
      postalCode: ${qOrNull(v.postalCode)},
      municipality: null,
      mapsListingUrl: null,
      amenities: null,
      look: ${q(v.look)},
      // Its icons and installed apps are made by the build from this colour and
      // brand/logo.svg or .png, if the pack has one (scripts/pack/brand-assets.mjs).
      brand: {
        themeColor: ${q(v.brand.themeColor)}, manifest: '/manifest.webmanifest', waiterManifest: '/manifest-waiter.webmanifest',
        managerManifest: '/manifest-manager.webmanifest', managerTouchIcon: '/icons/manager-apple-touch-icon.png',
        icon: '/icons/icon-192.png', appleTouchIcon: '/icons/apple-touch-icon.png', headingFont: ${q(v.brand.headingFont)},
      },
    },
  },
});
`;
}

/** The locale part, as an object: what defineLocale() checks. */
export const localeOf = (f) => ({
  languages: f.languages,
  defaultLanguage: f.languages[0],
  currency: { code: f.currency, label: f.currencyLabel, position: f.currencyPosition },
  timeZone: f.timeZone,
});

export function localeSource(locale, name, made = today()) {
  return `/**
 * The languages and money of ${name}'s guest screens: the first language is
 * the one a guest sees before choosing. Made by \`npm run new\` on ${made};
 * restaurants/types-look.ts says what each field means.
 */
import { defineLocale } from '../types-look';

export default defineLocale({
  languages: [${locale.languages.map(q).join(', ')}],
  defaultLanguage: ${q(locale.defaultLanguage)},
  currency: { code: ${q(locale.currency.code)}, label: ${q(locale.currency.label)}, position: ${q(locale.currency.position)} },
  timeZone: ${q(locale.timeZone)},
});
`;
}

/** The setup part, as an object (the menu aside): what the database setup check reads. */
export function setupOf(f) {
  const venue = { mode: f.menuOnly ? 'menu-only' : 'ordering' };
  if (f.reservations) venue.reservations = f.reservations;
  if (f.tables) venue.floor = [{ name: f.languages[0] === 'bs' ? 'Sala' : 'Dining room', tables: Array.from({ length: f.tables }, (_, i) => i + 1) }];
  return { venues: { [f.slug]: venue } };
}

export function setupSource(setup, slug, name, { menu }, made = today()) {
  const v = setup.venues[slug];
  const floor = v.floor
    ? `      // The room: its tables get their QR codes in Admin → QR codes. Sections and tables are edited in Admin → Tables.
      floor: [
        { name: ${q(v.floor[0].name)}, tables: [${v.floor[0].tables.join(', ')}] },
      ],`
    : '      // No floor: the owner draws the room in Admin → Tables.';
  const reservations = v.reservations
    ? `      reservations: { open: ${q(v.reservations.open)}, close: ${q(v.reservations.close)} },`
    : "      // Online table requests: off. To take them, e.g. reservations: { open: '12:00', close: '21:00', maxParty: 8 },";
  const menuLine = menu
    ? `      // The menu: fill in menu/${slug}.csv and import it (docs/new-restaurant.md, "The menu").
      menu,`
    : '      // No menu: the owner types it in Admin → Menu.';
  return `/**
 * How ${name}'s database starts (docs/new-restaurant-database.md): how it
 * takes orders, its floor and its menu. Made by \`npm run new\` on ${made}.
 * restaurants/types-data.ts says what each field means. It is the start
 * only: once the restaurant is open, all of it is edited in the admin.
 */
import { defineSetup } from '../types-data';
${menu ? `import menu from './menu/${slug}.json';\n` : ''}
export default defineSetup({
  venues: {
    ${q(slug)}: {
      // 'ordering': guests order from the table. 'menu-only': the menu and nothing else.
      mode: ${q(v.mode)},
${reservations}
${floor}
${menuLine}
    },
  },
});
`;
}

/** The colour a phone's toolbar takes: the band's, which theme.mjs may have darkened to carry white text. */
export function themeColorFrom(primary, themeNotes) {
  const darkened = /the band colour[^\n]*?darkened in its own hue to (#[0-9a-f]{6})/i.exec(themeNotes);
  return darkened ? darkened[1] : primary;
}

/* ---- asking -------------------------------------------------------------- */

/** Asks on the terminal; an empty answer takes the default. */
export function terminalAsk() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  // Stopped while asking: nothing has been written yet, so there is nothing to undo.
  rl.on('SIGINT', () => { rl.close(); console.log('\nStopped. Nothing was written.'); process.exit(130); });
  const ask = async (question, fallback) => {
    const shown = fallback === null || fallback === undefined || fallback === '' ? '' : ` [${Array.isArray(fallback) ? fallback.join(',') : fallback}]`;
    return (await rl.question(`${question}${shown}: `)).trim();
  };
  ask.close = () => rl.close();
  return ask;
}

/**
 * Every fact: from its flag, else from the terminal, else its default. A
 * required fact with none of the three stops it, naming every flag missing.
 */
export async function gatherFacts(id, values, { ask, switches }) {
  const facts = { id, menuOnly: switches.has('--menu-only') };
  /** The facts that took their default: the person said nothing about them. */
  const defaulted = new Set();
  const missing = [];
  for (const fact of FACTS) {
    // A default is already a value, not a text to check.
    const fallback = fact.fallback?.(facts) ?? null;
    const needed = fact.required || (fact.key === 'timeZone' && fallback === null);
    if (values[fact.key] !== undefined) {
      try { facts[fact.key] = fact.check(String(values[fact.key]), facts); } catch (error) {
        if (error instanceof NewPackError) stop(`${flagOf(fact.key)}: ${error.message}`);
        throw error;
      }
      continue;
    }
    if (ask && fact.ask !== false && !(fact.askOnlyWithoutDefault && fallback !== null)) {
      for (let tries = 0; ; tries += 1) {
        const answer = await ask(fact.question, fallback);
        if (!answer && !needed) { facts[fact.key] = fallback; defaulted.add(fact.key); break; }
        try {
          if (!answer) stop('this one is needed.');
          facts[fact.key] = fact.check(answer, facts);
          break;
        } catch (error) {
          if (!(error instanceof NewPackError) || tries >= 4) throw error;
          console.log(`  ${error.message}`);
        }
      }
      continue;
    }
    if (needed) { missing.push(fact); continue; }
    facts[fact.key] = fallback;
    defaulted.add(fact.key);
  }
  if (missing.length) {
    const what = (fact) => (fact.key === 'timeZone'
      ? `${facts.country} has several time zones, or none is known`
      : fact.question.replace(/,.*$| \(.*$/, '').toLowerCase());
    stop(`missing: ${missing.map((fact) => `${flagOf(fact.key)} (${what(fact)})`).join(', ')}. Give them as flags, or run it in a terminal to be asked.`);
  }
  if (switches.has('--no-menu')) facts.menu = null;
  return { facts, defaulted };
}

/* ---- making it ----------------------------------------------------------- */

const relRoot = (file) => path.relative(ROOT, file).replace(/\\/g, '/');

function runTool(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: ROOT });
  return { ok: result.status === 0, out: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() };
}

/**
 * Makes the pack. Returns what it wrote and the notes for the person, or
 * throws a NewPackError with a sentence; on a failure after the folder was
 * made, the folder is removed again: it never leaves half a pack.
 */
export async function makePack(argv, { ask = null } = {}) {
  const { id, values, switches, restaurants } = readArgs(argv);
  const problem = idProblem(id);
  if (problem) stop(problem);
  const restaurantsDir = path.resolve(restaurants ?? RESTAURANTS_DIR);
  const dir = path.join(restaurantsDir, id);
  if (existsSync(dir)) stop(`restaurants/${id}/ is there already, and nothing was changed. Choose another id, or edit that pack's files by hand.`);

  const { facts, defaulted } = await gatherFacts(id, values, { ask: switches.has('--yes') ? null : ask, switches });

  // The checks the build makes, before a single file is written.
  const themeNotes = theme(['--dry-run', ...themeArgs(facts)]).split('\n').filter((line) => line.startsWith('  note: ')).join('\n');
  const [{ definePack }, { defineLocale }, { checkSetup, FIRST_VENUE_ID }] = await Promise.all([
    importTs('restaurants/types.ts'), importTs('restaurants/types-look.ts'), importTs('scripts/provision/check.ts'),
  ]);
  const pack = packOf(facts, { firstVenueId: FIRST_VENUE_ID, themeColor: themeColorFrom(facts.primary, themeNotes) });
  const locale = localeOf(facts);
  const setup = setupOf(facts);
  try {
    definePack(pack);
    defineLocale(locale);
  } catch (error) {
    stop(error.message);
  }
  const setupProblems = checkSetup(pack, setup);
  if (setupProblems.length) stop(setupProblems.join('\n'));

  const written = [];
  const write = (name, content) => {
    const file = path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
    written.push(name);
  };
  mkdirSync(dir, { recursive: true });
  try {
    write('pack.ts', packSource(pack));
    write('locale.ts', localeSource(locale, facts.name));
    write('setup.ts', setupSource(setup, facts.slug, facts.name, { menu: Boolean(facts.menu) }));

    theme([...themeArgs(facts), '--file', path.join(dir, 'theme.css')]);
    written.push('theme.css');

    if (facts.menu) {
      const json = path.join(dir, 'menu', `${facts.slug}.json`);
      const csv = path.join(dir, 'menu', `${facts.slug}.csv`);
      mkdirSync(path.dirname(json), { recursive: true });
      if (facts.menu === 'example' || /\.csv$/i.test(facts.menu)) {
        copyFileSync(facts.menu === 'example' ? MENU_TEMPLATE : facts.menu, csv);
        written.push(`menu/${facts.slug}.csv`);
        const imported = runTool(PROVISION, ['menu-import', csv, '--out', json]);
        if (!imported.ok) stop(imported.out);
        if (facts.menu === 'example') {
          const file = JSON.parse(readFileSync(json, 'utf8'));
          file.source = `${EXAMPLE_MENU} Fill in menu/${facts.slug}.csv and import it (docs/new-restaurant.md, "The menu").`;
          writeFileSync(json, `${JSON.stringify(file, null, 2)}\n`);
        }
      } else {
        const checked = runTool(PROVISION, ['menu-check', facts.menu]);
        if (!checked.ok) stop(checked.out);
        copyFileSync(facts.menu, json);
      }
      written.push(`menu/${facts.slug}.json`);
    }

    if (facts.logo) {
      const name = `brand/logo${path.extname(facts.logo).toLowerCase()}`;
      mkdirSync(path.join(dir, 'brand'), { recursive: true });
      copyFileSync(facts.logo, path.join(dir, name));
      written.push(name);
    }

    // The database tools read it back from the files: the proof the files say what was checked.
    if (restaurantsDir === path.resolve(RESTAURANTS_DIR)) {
      const checked = runTool(PROVISION, ['check', id]);
      if (!checked.ok) stop(`the new pack did not pass the database check:\n${checked.out}`);
    }
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }

  const notes = themeNotes ? themeNotes.split('\n').map((line) => line.replace(/^ {2}note: /, '')) : [];
  if (facts.currency !== 'BAM') {
    notes.push(`prices show "${facts.currencyLabel}" on the guest screens, but kitchen tickets, bills and card payments still say KM: the database and its functions have the convertible mark built in (docs/new-restaurant-database.md, "What is fixed").`);
  }
  if (facts.timeZone !== 'Europe/Sarajevo') {
    notes.push(`the guest screens keep ${facts.timeZone}'s clock, but the database's business day, reports and reservations keep Europe/Sarajevo's (docs/new-restaurant-database.md, "What is fixed").`);
  }
  if (defaulted.has('url')) notes.push(`its website's address is a guess, ${facts.url}: put the real one in pack.ts (sites) once it is known.`);
  return { id, dir, facts, written, notes };
}

/** What the person does next, in order, with the commands. */
export function nextSteps({ id, facts, written }) {
  const csv = `restaurants/${id}/menu/${facts.slug}.csv`;
  const json = `restaurants/${id}/menu/${facts.slug}.json`;
  const steps = [
    ['Look at it', [`npm run use ${id}`, 'npm run dev        then open http://localhost:8080; the menu fills in once the database is there']],
    ['Its menu', written.includes(`menu/${facts.slug}.csv`)
      ? [`fill in ${csv}`, '(scripts/provision/templates/README.md says what each column is), then', `node scripts/provision/cli.mjs menu-import ${csv} --out ${json}`]
      : [facts.menu ? `${json} is in place` : 'none in the pack: the owner types it in Admin → Menu']],
    ['Its logo', [facts.logo
      ? `restaurants/${id}/brand/logo${path.extname(facts.logo).toLowerCase()} is in place: the build makes the icons from it`
      : `optional: put it at restaurants/${id}/brand/logo.svg (or logo.png); the build makes the icons from it`]],
    ['Check it', [`npm run leaks -- --pack ${id}     must say "0 traces"`, 'npm run typecheck', `node scripts/provision/cli.mjs check ${id}`]],
    ['Its database', ['docs/new-restaurant-database.md, from "2. Create the project"']],
    ['Its website', [`RESTAURANT=${id} and the three VITE_SUPABASE_ values in the hosting settings (docs/new-restaurant.md, "Hosting")`]],
  ];
  return steps.map(([title, lines], i) => `  ${i + 1}. ${title}\n${lines.map((line) => `       ${line}`).join('\n')}`).join('\n');
}

async function main() {
  const interactive = process.stdin.isTTY && process.stdout.isTTY;
  const ask = interactive ? terminalAsk() : null;
  try {
    if (interactive && !process.argv.includes('--yes')) console.log('A new restaurant. Enter takes the value in [brackets].\n');
    const made = await makePack(process.argv.slice(2), { ask });
    const label = { 'pack.ts': 'who it is: name, address, phone, hours, website, colour', 'locale.ts': 'its languages, money and clock',
      'setup.ts': 'how its database starts: ordering, the floor, the menu', 'theme.css': 'its colours and heading face, text checked to WCAG AA' };
    console.log(`\nMade ${relRoot(made.dir)}/ for ${made.facts.name}, ${made.facts.city}:`);
    for (const name of made.written) {
      const what = label[name] ?? (name.endsWith('.csv') ? 'the menu as a spreadsheet' : name.endsWith('.json') ? (made.facts.menu === 'example' ? 'the menu the database is given: the example dishes until you import yours' : 'the menu the database is given') : 'its logo, for the app icons');
      console.log(`  ${name.padEnd(28)} ${what}`);
    }
    for (const note of made.notes) console.log(`  note: ${note}`);
    console.log(`\nNext (docs/new-restaurant.md has every step):\n${nextSteps(made)}`);
  } catch (error) {
    if (error instanceof NewPackError) {
      console.error(`npm run new: ${error.message}`);
      process.exitCode = 1;
    } else {
      throw error;
    }
  } finally {
    ask?.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
