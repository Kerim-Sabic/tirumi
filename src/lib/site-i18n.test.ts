import { describe, expect, it } from 'vitest';
import { SITE_STRINGS, siteT } from './site-i18n';

const ARABIC = /[؀-ۿ]/;
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

describe('website strings', () => {
  const entries = Object.entries(SITE_STRINGS);

  // A line may be '' where the restaurant has nothing true to say (restaurants/types-site.ts): then in every language.
  it('has every string in English, Bosnian and Arabic', () => {
    for (const [key, e] of entries) {
      const said = (['en', 'bs', 'ar'] as const).map((l) => !!e[l]?.trim());
      expect(new Set(said).size, `${key} is said in some languages only`).toBe(1);
    }
  });

  it('writes the Arabic in Arabic', () => {
    // Brand and legal lines are the same in every language on purpose, and so
    // is a line that is only a name (a tagline, a city, the name as a headline).
    const latinOnly = new Set(['footer_rights']);
    for (const [key, e] of entries) {
      if (latinOnly.has(key) || !e.ar.trim() || (e.en === e.bs && e.bs === e.ar)) continue;
      expect(ARABIC.test(e.ar), `${key}.ar`).toBe(true);
    }
  });

  it('keeps the same placeholders in every language', () => {
    for (const [key, e] of entries) {
      expect(placeholders(e.bs), `${key}.bs`).toEqual(placeholders(e.en));
      expect(placeholders(e.ar), `${key}.ar`).toEqual(placeholders(e.en));
    }
  });

  it('never promises what is not known yet', () => {
    const all = entries.flatMap(([, e]) => [e.en, e.bs, e.ar]).join('\n');
    expect(all).not.toMatch(/TBD|lorem|since \d{4}|award|founded/i);
  });

  it('fills placeholders', () => {
    expect(siteT('footer_rights', 'en', { year: 2026 })).toBe('© 2026 Zelena Bašta');
    expect(siteT('menu_open', 'bs', { name: 'Pića' })).toBe('Otvori: Pića');
  });
});
