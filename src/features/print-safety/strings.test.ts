import { describe, expect, it } from 'vitest';
import { agoText, fill, PRINT_STRINGS, printText, type PrintStringKey } from './strings';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const keys = Object.keys(PRINT_STRINGS) as PrintStringKey[];

describe('the words, in English, Bosnian and Arabic', () => {
  it('every string exists in all three languages, and none is left empty', () => {
    for (const key of keys) {
      for (const lang of ['en', 'bs', 'ar'] as const) {
        expect(PRINT_STRINGS[key][lang].trim().length, `${key} (${lang})`).toBeGreaterThan(0);
      }
    }
  });

  it('every language uses the same placeholders as English, so nothing shows a raw {name} or loses a value', () => {
    for (const key of keys) {
      const en = placeholders(PRINT_STRINGS[key].en);
      expect(placeholders(PRINT_STRINGS[key].bs), `${key} (bs)`).toEqual(en);
      expect(placeholders(PRINT_STRINGS[key].ar), `${key} (ar)`).toEqual(en);
    }
  });

  it('Bosnian is standard Bosnian in the ijekavian form, not a Croatian, Serbian or ekavian one', () => {
    const bs = keys.map((k) => PRINT_STRINGS[k].bs).join('\n');
    expect(bs).not.toMatch(/\b(tisak|tiskati|poslednj\w*|rešen\w*|vreme|reši\w*)\b/i);
    expect(bs).toMatch(/riješeno/);
    expect(bs).toMatch(/Posljednj/);
  });

  it('Arabic is Arabic script and the alert names the table', () => {
    expect(PRINT_STRINGS.alert_title.ar).toMatch(/[؀-ۿ]/);
    expect(printText('ar', 'alert_title', { table: 5 })).toContain('5');
  });

  it('fills placeholders, and leaves an unknown one visible', () => {
    expect(fill('Table {table}', { table: 5 })).toBe('Table 5');
    expect(fill('Table {table}')).toBe('Table {table}');
    expect(printText('bs', 'alert_title', { table: 12 })).toBe('Tiket za sto 12 nije odštampan');
    expect(printText('en', 'alert_title', { table: 5 })).toBe('Ticket for table 5 did not print');
  });

  it('says how long ago, in the unit that reads best', () => {
    const t = (k: PrintStringKey, p?: Record<string, string | number>) => printText('en', k, p);
    expect(agoText(t, null)).toBe('');
    expect(agoText(t, 0)).toBe('just now');
    expect(agoText(t, 7)).toBe('7 min ago');
    expect(agoText(t, 180)).toBe('3 h ago');
  });
});
