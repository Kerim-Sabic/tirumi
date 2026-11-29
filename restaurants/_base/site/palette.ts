/**
 * A website's colours from the one colour every pack gives, its venue's
 * brand colour (venue.brand.themeColor): a pale page tinted with its hue, a
 * deep ink of the same hue for headings, buttons and the dark bands, and the
 * colour itself as the accent, darkened where it is small text on the page
 * and lightened where it sits on the ink, until each reads (WCAG contrast).
 */
import type { ClassicPalette, RistorantePalette } from '../../types-site';

type Hsl = [number, number, number];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl([r, g, b]: [number, number, number]): Hsl {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === rr ? (gg - bb) / d + (gg < bb ? 6 : 0) : max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4;
  return [h * 60, s * 100, l * 100];
}

export function hsl(h: number, s: number, l: number): string {
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const ll = Math.max(0, Math.min(100, l)) / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = ss * Math.min(ll, 1 - ll);
  const f = (n: number) => ll - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return `#${[f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** The colour of this hue and saturation, moved darker (or lighter) until it reaches `ratio` against `ground`. */
function until(h: number, s: number, l: number, ground: string, ratio: number, step: number): string {
  let light = l;
  while (contrast(hsl(h, s, light), ground) < ratio && light > 0 && light < 100) light += step;
  return hsl(h, s, light);
}

export function classicPalette(themeColor: string): ClassicPalette {
  const [h, s, l] = rgbToHsl(hexToRgb(themeColor));
  // A grey or near-white brand colour still gets a warm page, not a cold one.
  const tint = Math.min(s, 34);
  const cream = hsl(h, tint, 96);
  const forest = hsl(h, Math.min(s, 32), 15);
  return {
    cream,
    paper: hsl(h, tint, 98.5),
    sand: hsl(h, Math.max(tint - 6, 0), 88),
    forest,
    forestSoft: hsl(h, Math.min(s, 30), 21),
    // The accent on the ink: the brand colour, lightened until it reads there.
    sage: until(h, s, Math.max(l, 45), forest, 4.5, 2),
    // The accent as small text on the page: darkened until it reads at 5:1.
    sageDeep: until(h, s, Math.min(l, 45), cream, 5, -2),
    grey: until(h, Math.min(s, 10), 40, cream, 7, -2),
  };
}

export function ristorantePalette(themeColor: string): RistorantePalette {
  const [h, s] = rgbToHsl(hexToRgb(themeColor));
  return {
    espresso: hsl(h, Math.min(s, 26), 11),
    glow: hsl(h, Math.min(Math.max(s, 40), 90), 96),
    brass: hsl(h, Math.min(Math.max(s, 30), 45), 55),
  };
}
