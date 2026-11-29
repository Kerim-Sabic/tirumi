import { describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';

/*
 * scripts/pack/theme.mjs: a few choices in, a theme out whose text reads to
 * WCAG AA on every surface; a colour that cannot be made readable is refused
 * with a sentence.
 */
const SCRIPT = path.resolve(__dirname, 'theme.mjs');
const run = (...args: string[]) => execFileSync(process.execPath, [SCRIPT, '--venue', 'zelena-basta', '--dry-run', ...args], { encoding: 'utf8' });

function luminance([h, s, l]: number[]) {
  s /= 100; l /= 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  const [r, g, b] = [f(0), f(8), f(4)].map((v) => Math.round(v * 255) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: number[], b: number[]) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function tokens(css: string) {
  const out: Record<string, number[]> = {};
  for (const m of css.matchAll(/--([\w-]+):\s+(\d+) (\d+)% (\d+)%;/g)) out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  return out;
}

describe('the theme generator', () => {
  it('writes every token the app reads, scoped to the venue, in the chosen font', () => {
    const css = run('--primary', '#b4532a', '--font', 'fraunces', '--radius', 'soft');
    expect(css).toContain(":root[data-venue='zelena-basta']");
    expect(css).toContain("--font-serif: 'Fraunces'");
    expect(css).toContain('--radius: 0.5rem');
    const t = tokens(css);
    for (const name of ['background', 'foreground', 'card', 'primary', 'primary-foreground', 'secondary', 'muted', 'muted-foreground',
      'accent', 'sale', 'border', 'input', 'ring', 'hero-sage', 'hero-sage-dark', 'sage', 'sage-dark', 'gold', 'cream', 'charcoal',
      'shadow-tint', 'hero-shade']) {
      expect(t[name], name).toBeDefined();
    }
  });

  it.each([['#b4532a'], ['#7e9b79'], ['#e8b4b8'], ['#1d4e5f'], ['#c9a227']])('keeps text readable to AA with the primary %s', (primary) => {
    const result = spawnSync(process.execPath, [SCRIPT, '--venue', 'zelena-basta', '--dry-run', '--primary', primary, '--background', 'tinted'], { encoding: 'utf8' });
    if (result.status !== 0) {
      // Refused: it says why, in a sentence.
      expect(result.stderr).toMatch(/reads at .* Choose a deeper colour\./);
      return;
    }
    const t = tokens(result.stdout);
    const white = [0, 0, 100];
    expect(ratio(t.primary, white)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t.primary, t.background)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t['hero-sage'], white)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t['muted-foreground'], t.background)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t['muted-foreground'], t.muted)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t.accent, t.background)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t.sale, white)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t.foreground, t.background)).toBeGreaterThanOrEqual(7);
  });

  it('refuses a colour too pale to read, with a sentence', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '--venue', 'zelena-basta', '--dry-run', '--primary', '#f5d76e'], { encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/the primary colour #f5d\w+ reads at 1\.\d+:1.*Choose a deeper colour\./);
  });

  it('gives the ristorante look the tokens its pages use', () => {
    const t = tokens(run('--primary', '#2b2118', '--look', 'ristorante', '--font', 'cormorant'));
    for (const name of ['vi-stone', 'vi-walnut', 'vi-espresso', 'vi-terracotta', 'vi-olive', 'vi-brass', 'vi-glow']) expect(t[name], name).toBeDefined();
  });

  it('names the fonts it knows when asked for one it does not', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '--venue', 'zelena-basta', '--dry-run', '--primary', '#b4532a', '--font', 'comic'], { encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/no heading font "comic".*lora.*fraunces/);
  });
});
