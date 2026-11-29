/**
 * Makes a restaurant's look from a handful of choices: writes its block of
 * restaurants/<pack>/theme.css, every colour token the app reads, scoped to
 * the venue (:root[data-venue='<slug>'], which <VenueTheme> sets), with the
 * text on every surface checked against WCAG AA.
 *
 *   node scripts/pack/theme.mjs --venue zelena-basta --primary "#b4532a" \
 *     --accent "#8a6a1f" --background warm --font fraunces --radius soft --look classic
 *
 *   --venue       the venue's slug (its pack is found from it; --pack <id> to say)
 *   --primary     the restaurant's colour: buttons, links, the band at the top of the menu
 *   --accent      what must catch the eye: allergens, "popular", warnings
 *   --background  warm | neutral | cool | tinted (paper tinted with the primary's hue)
 *   --font        the heading face: an id from src/lib/heading-fonts.json
 *   --radius      square | soft | round, or a length like 0.5rem
 *   --look        classic | ristorante (as the venue's `look` in pack.ts; the
 *                 ristorante look gets the extra tokens its pages use)
 *   --dry-run     print the block instead of writing it
 *   --file        write to this theme.css instead of restaurants/<pack>/theme.css
 *                 (a pack being made somewhere else: scripts/pack/new.mjs's tests)
 *
 * A pack with several venues has one block per venue in its theme.css; a run
 * replaces that venue's block and leaves the rest of the file as it is.
 *
 * Contrast: body text, muted text, the primary as text and as a button, the
 * accent and the sale colour, white text on the band. A chosen colour that is
 * too light to read is darkened in its own hue until it reads (the script
 * says so, with both values); one that would have to change past recognition
 * stops the script with a sentence instead.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RESTAURANTS = path.join(ROOT, 'restaurants');

/* ---- colour ------------------------------------------------------------- */

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`"${hex}" is not a colour like #b4532a`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

function hslToRgb({ h, s, l }) {
  s /= 100; l /= 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)].map((v) => Math.round(clamp(v, 0, 1) * 255));
}

const hex = (c) => `#${hslToRgb(c).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const round = (n) => Math.round(n);
/** The token's value as the app writes it: "17 60% 38%". */
const token = (c) => `${round(((c.h % 360) + 360) % 360)} ${round(c.s)}% ${round(c.l)}%`;
/** Rounded the way the token will be, so what is checked is what is shipped. */
const snap = (c) => ({ h: round(((c.h % 360) + 360) % 360), s: round(clamp(c.s, 0, 100)), l: round(clamp(c.l, 0, 100)) });
const hsl = (h, s, l) => snap({ h, s, l });

function luminance(c) {
  const [r, g, b] = hslToRgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const WHITE = hsl(0, 0, 100);

/**
 * The colour, darkened in its own hue until `ok` holds. Returns it and how
 * far it moved; null when even near-black does not do.
 */
function darkenUntil(c, ok) {
  let x = snap(c);
  while (!ok(x)) {
    if (x.l <= 4) return null;
    x = snap({ ...x, l: x.l - 1 });
  }
  return { colour: x, moved: snap(c).l - x.l };
}

/* ---- choices ------------------------------------------------------------ */

const args = process.argv.slice(2);
const flag = (name) => { const at = args.indexOf(`--${name}`); return at === -1 ? null : args[at + 1]; };
const fail = (sentence) => { console.error(`theme.mjs: ${sentence}`); process.exit(1); };

const venue = flag('venue');
if (!venue) fail('say which venue with --venue <slug> (its slug in pack.ts).');

function findPack() {
  const named = flag('pack');
  if (named) return named;
  const ids = readdirSync(RESTAURANTS).filter((id) => existsSync(path.join(RESTAURANTS, id, 'pack.ts')) && !id.startsWith('_') && id !== 'active');
  const found = ids.filter((id) => new RegExp(`slug:\\s*['"]${venue}['"]`).test(readFileSync(path.join(RESTAURANTS, id, 'pack.ts'), 'utf8')));
  if (found.length === 1) return found[0];
  fail(found.length
    ? `the venue "${venue}" is in several packs (${found.join(', ')}); say which with --pack <id>.`
    : `no pack here has a venue with the slug "${venue}" (packs: ${ids.join(', ')}). Add it to its pack.ts first, or say --pack <id>.`);
  return '';
}
const packId = findPack();

const fonts = JSON.parse(readFileSync(path.join(ROOT, 'src', 'lib', 'heading-fonts.json'), 'utf8'));
const fontId = flag('font') ?? 'lora';
const font = fonts.find((f) => f.id === fontId);
if (!font) fail(`no heading font "${fontId}". Choose one of: ${fonts.map((f) => `${f.id} (${f.character})`).join(', ')}.`);

const RADII = { square: '0.25rem', soft: '0.5rem', round: '0.75rem' };
const radiusChoice = flag('radius') ?? 'round';
const radius = RADII[radiusChoice] ?? (/^\d+(\.\d+)?(rem|px)$/.test(radiusChoice) ? radiusChoice : null);
if (!radius) fail(`--radius is square, soft, round or a length like 0.5rem, not "${radiusChoice}".`);

const look = flag('look') ?? 'classic';
if (!['classic', 'ristorante'].includes(look)) fail(`--look is classic or ristorante, not "${look}".`);

const tone = flag('background') ?? 'warm';
if (!['warm', 'neutral', 'cool', 'tinted'].includes(tone)) fail(`--background is warm, neutral, cool or tinted, not "${tone}".`);

const primaryArg = (flag('primary') ?? fail('say the restaurant\'s colour with --primary "#rrggbb".')).toLowerCase();
const accentArg = (flag('accent') ?? '#a8741a').toLowerCase();
let chosenPrimary; let chosenAccent;
try {
  chosenPrimary = snap(rgbToHsl(hexToRgb(primaryArg)));
  chosenAccent = snap(rgbToHsl(hexToRgb(accentArg)));
} catch (e) { fail(`${e.message}.`); }

/* ---- the palette -------------------------------------------------------- */

const notes = [];
const P = chosenPrimary;

// Paper: the page, the cards on it, the quieter surfaces.
const paperHue = { warm: 40, neutral: P.h, cool: 210, tinted: P.h }[tone];
const paperSat = { warm: 33, neutral: 6, cool: 22, tinted: 28 }[tone];
const background = hsl(paperHue, paperSat, 97);
const card = hsl(paperHue, tone === 'neutral' ? 0 : Math.min(paperSat, 40), 100);
const secondary = hsl(paperHue, Math.round(paperSat * 0.75), 92);
const muted = hsl(paperHue, Math.round(paperSat * 0.45), 94);
const border = hsl(paperHue, Math.round(paperSat * 0.4), 89);
const input = hsl(paperHue, Math.round(paperSat * 0.4), 85);

// Ink: near-black in the primary's hue, so the text belongs to the colour.
const foreground = hsl(P.h, Math.min(P.s, 18), 13);
const secondaryForeground = hsl(P.h, Math.min(P.s, 14), 20);

function readable(name, colour, surfaces, minimum = 4.5, maxMove = 30) {
  const ok = (c) => surfaces.every((s) => contrast(c, s) >= minimum);
  const result = darkenUntil(colour, ok);
  if (!result || result.moved > maxMove) {
    const worst = Math.min(...surfaces.map((s) => contrast(colour, s)));
    fail(`${name} ${hex(colour)} reads at ${worst.toFixed(2)}:1, and it would have to be made ${result ? `${result.moved} points darker` : 'black'} to reach ${minimum}:1, past recognition. Choose a deeper colour.`);
  }
  if (result.moved > 0) {
    const before = Math.min(...surfaces.map((s) => contrast(colour, s)));
    const after = Math.min(...surfaces.map((s) => contrast(result.colour, s)));
    notes.push(`${name} ${hex(colour)} reads at ${before.toFixed(2)}:1; darkened in its own hue to ${hex(result.colour)} (${after.toFixed(2)}:1).`);
  }
  return result.colour;
}

// The primary is a button with white text on it, and text on every paper.
const primary = readable('the primary colour', P, [WHITE, background, card]);
const primaryDark = snap({ ...primary, l: primary.l - 9 });
// The band at the top of the menu carries white text (the name, "Menu", the table): it must read too.
const band = readable('the band colour (the primary as a fill)', P, [WHITE], 4.5);
const bandDark = snap({ ...band, l: band.l - 10 });
const bandLight = snap({ ...band, l: Math.min(band.l + 10, 92) });
const tint = hsl(P.h, Math.min(P.s, 24), 85);

const A = chosenAccent;
const accent = readable('the accent colour', A, [WHITE, background, card]);
const gold = A;
const goldLight = snap({ ...A, s: Math.max(A.s - 10, 0), l: Math.min(A.l + 20, 85) });

// A sale is never the colour of every button: terracotta, or olive when the primary or accent is already red-orange.
const near = (c, h) => Math.min(Math.abs(c.h - h), 360 - Math.abs(c.h - h)) < 30 && c.s > 25;
const saleBase = near(P, 15) || near(A, 15) ? hsl(62, 28, 32) : hsl(12, 65, 45);
const sale = readable('the sale colour', saleBase, [WHITE, background, card]);

// Muted text: the primary's hue, almost grey, dark enough to read small on every surface it sits on.
const mutedForeground = readable('the muted text', hsl(P.h, 7, 42), [background, card, muted, secondary]);
const bodyCheck = Math.min(contrast(foreground, background), contrast(foreground, card));
if (bodyCheck < 7) notes.push(`body text reads at ${bodyCheck.toFixed(2)}:1.`);

const lines = [
  ['--background', background, 'paper'],
  ['--foreground', foreground, 'ink'],
  ['--card', card],
  ['--card-foreground', foreground],
  ['--popover', card],
  ['--popover-foreground', foreground],
  ['--primary', primary, `buttons and links: ${contrast(primary, WHITE).toFixed(1)}:1 with white, ${contrast(primary, background).toFixed(1)}:1 on paper`],
  ['--primary-foreground', WHITE],
  ['--secondary', secondary],
  ['--secondary-foreground', secondaryForeground],
  ['--muted', muted],
  ['--muted-foreground', mutedForeground, `${contrast(mutedForeground, background).toFixed(1)}:1 on paper`],
  ['--accent', accent, `allergens, "popular", warnings: ${contrast(accent, background).toFixed(1)}:1 on paper`],
  ['--accent-foreground', WHITE],
  ['--sale', sale, `${contrast(sale, WHITE).toFixed(1)}:1 with white`],
  ['--sale-foreground', WHITE],
  ['--border', border],
  ['--input', input],
  ['--ring', primary],
  null,
  ['--hero-sage', band, `the band: ${contrast(band, WHITE).toFixed(1)}:1 with white`],
  ['--hero-sage-dark', bandDark],
  ['--hero-sage-light', bandLight],
  ['--sage', band],
  ['--sage-dark', primaryDark, 'a button\'s hover'],
  ['--sage-light', tint],
  ['--gold', gold],
  ['--gold-light', goldLight],
  ['--cream', background],
  ['--cream-dark', secondary],
  ['--charcoal', foreground],
  ['--shadow-tint', foreground],
  ['--shadow-tint-strong', hsl(P.h, 14, 30)],
  ['--hero-shade', hsl(band.h, Math.min(band.s, 20), 18)],
];

if (look === 'ristorante') {
  lines.push(null,
    ['--vi-stone', hsl(paperHue, Math.max(paperSat - 6, 0), 86), 'the ristorante look: stone behind a missing photograph'],
    ['--vi-walnut', hsl(P.h, Math.min(P.s, 30), 20)],
    ['--vi-espresso', hsl(P.h, Math.min(P.s, 24), 11), 'its dark footer'],
    ['--vi-terracotta', accent],
    ['--vi-olive', sale],
    ['--vi-ochre', snap({ ...A, l: clamp(A.l, 40, 55) })],
    ['--vi-brass', snap({ ...A, s: Math.min(A.s, 45), l: 52 }), 'the hairlines'],
    ['--vi-glow', hsl(paperHue, 100, 96)],
  );
}

const pad = (s) => s.padEnd(22);
const body = lines.map((line) => {
  if (!line) return '';
  const [name, colour, note] = line;
  return `    ${pad(`${name}:`)} ${token(colour)};${note ? `  /* ${note} */` : ''}`;
}).join('\n');

const BEGIN = `/* theme.mjs: ${venue} — begin */`;
const END = `/* theme.mjs: ${venue} — end */`;
// Faces whose figures are old-style by default ('2' at x-height): a price reads evenly in lining ones.
// Cormorant's small x-height also reads a size smaller than the screens were drawn for.
const OLD_STYLE_FIGURES = { cormorant: '0.46', playfair: null };
const fontRule = font.id in OLD_STYLE_FIGURES
  ? `\n  :root[data-venue='${venue}'] :is(h1, h2, h3, h4, h5, h6, .font-serif) { ${OLD_STYLE_FIGURES[font.id] ? `font-size-adjust: ${OLD_STYLE_FIGURES[font.id]}; ` : ''}font-variant-numeric: lining-nums; }\n  :root[data-venue='${venue}'] .tabular-nums { --tw-numeric-figure: lining-nums; }`
  : '';

const block = `${BEGIN}
/*
 * Made by scripts/pack/theme.mjs on ${new Date().toISOString().slice(0, 10)} from:
 *   --primary ${primaryArg} --accent ${accentArg} --background ${tone} --font ${font.id} --radius ${radiusChoice} --look ${look}
 * Run it again to change them; edit by hand only what it cannot say.
 */
@layer base {
  :root[data-venue='${venue}'] {
${body}

    --radius: ${radius};
    /* ${font.family}: ${font.character}. Fetched only on this venue's pages. */
    --font-serif: '${font.family}';
  }${fontRule}
}
${END}`;

/* ---- write -------------------------------------------------------------- */

const file = flag('file') ? path.resolve(flag('file')) : path.join(RESTAURANTS, packId, 'theme.css');
const HEADER = `/*
 * The look of this pack's restaurants (restaurants/README.md, "theme.css"):
 * the colour tokens the app reads, for each venue, scoped by the slug that
 * <VenueTheme> puts on <html>. Each venue's block is written by
 * scripts/pack/theme.mjs; the command that made it is in the block.
 */
`;

if (args.includes('--dry-run')) {
  console.log(block);
} else {
  const current = existsSync(file) ? readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : HEADER;
  const start = current.indexOf(BEGIN);
  const end = current.indexOf(END);
  const next = start !== -1 && end > start
    ? `${current.slice(0, start)}${block}${current.slice(end + END.length)}`
    : `${current.replace(/\n*$/, '\n')}\n${block}\n`;
  writeFileSync(file, next);
  console.log(`Wrote ${path.relative(ROOT, file).replace(/\\/g, '/')}: ${venue} in ${font.family}, primary ${hex(primary)}, ${look} look.`);
}
for (const note of notes) console.log(`  note: ${note}`);
if (packId && !args.includes('--dry-run')) {
  console.log(`  Its pages preload the heading font named in pack.ts (brand.headingFont): set it to ${font.files[0]}.`);
}
