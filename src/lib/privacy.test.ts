/**
 * The guest privacy notice (src/lib/privacy.ts) carries what BiH ZZLP 12/25
 * Art 15 and GDPR Art 13 require at collection, and promises nothing the
 * product does not do: the retention it states is the nightly job's, card
 * payment is described as optional, and no screen is called a receipt.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { privacyCopy, privacyBody, TYPED_DETAILS_DAYS } from './privacy';
import { VENUES } from './venues';
import type { Venue } from './venues';
import type { Locale } from './i18n';

const venue = Object.values(VENUES)[0] as Venue;
const LOCALES: Locale[] = ['en', 'bs', 'ar'];
const text = (v: Venue, l: Locale) => {
  const c = privacyCopy(v);
  return [c.intro[l], ...c.sections.flatMap((s) => [s.title[l], ...s.body.map((p) => p[l])]), c.footnote[l]].join('\n');
};

describe('the guest privacy notice', () => {
  it('states the same retention as the nightly job that removes typed details', () => {
    const sql = readFileSync(path.join(__dirname, '..', '..', 'supabase', 'migrations', '20261218000100_legal_retention.sql'), 'utf8');
    const days = Number(/legal_retention_days\(\)[\s\S]*?SELECT (\d+)/.exec(sql)?.[1]);
    expect(days).toBe(TYPED_DETAILS_DAYS);
    for (const l of LOCALES) expect(text(venue, l)).toContain(String(TYPED_DETAILS_DAYS));
  });

  it('has every section in every language, none left empty', () => {
    const c = privacyCopy(venue);
    expect(c.sections.map((s) => s.key)).toEqual(['contact', 'collect', 'protected', 'sharing', 'card', 'rights', 'terms']);
    for (const s of c.sections) for (const l of LOCALES) {
      expect(s.title[l].trim()).not.toBe('');
      for (const p of s.body) expect(p[l].trim()).not.toBe('');
    }
  });

  it('names the controller, the processor and the authority to complain to', () => {
    expect(text(venue, 'en')).toContain(`${venue.name} is responsible for your personal data (the controller)`);
    expect(text(venue, 'en')).toContain('tirumi');
    expect(text(venue, 'en')).toContain('azlp.ba');
    expect(text(venue, 'bs')).toContain('Agenciji za zaštitu ličnih podataka u Bosni i Hercegovini');
    expect(text({ ...venue, country: 'HR' }, 'en')).toContain('azop.hr');
    expect(text({ ...venue, country: 'RS' }, 'en')).toContain('poverenik.rs');
  });

  it('mentions usage analytics only where the app records them (not in Croatia or Serbia)', () => {
    expect(text(venue, 'en')).toContain('How the menu is used');
    expect(text({ ...venue, country: 'HR' }, 'en')).not.toContain('How the menu is used');
    expect(text({ ...venue, country: 'RS' }, 'bs')).not.toContain('Kako se meni koristi');
  });

  it('names the registered business when the pack gives it', () => {
    const run = { ...venue, operator: { legalName: 'Primjer d.o.o. Sarajevo', idNumber: 'ID 4200000000000', email: 'privatnost@primjer.example' } };
    const en = text(run, 'en');
    expect(en).toContain(`Primjer d.o.o. Sarajevo, ID 4200000000000, which runs ${venue.name}, is responsible`);
    expect(en).toContain('privatnost@primjer.example');
  });

  it('says the app is not a fiscal receipt and that card payment is only where switched on', () => {
    expect(text(venue, 'bs')).toContain('nisu fiskalni račun');
    expect(text(venue, 'en')).toContain('not a fiscal receipt');
    expect(text(venue, 'en')).toContain('Where the restaurant has switched on card payment');
    // No compliance claim the app cannot back.
    for (const l of LOCALES) expect(text(venue, l)).not.toMatch(/PCI|certified|certificiran/i);
  });

  it('is the same words in the page crawlers read', () => {
    expect(privacyBody(venue)).toContain('<h2>Who is responsible</h2>');
    expect(privacyBody(venue)).toContain('Last updated 2026-11-30');
  });
});
