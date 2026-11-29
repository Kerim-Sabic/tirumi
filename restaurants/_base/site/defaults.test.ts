// @vitest-environment node
import { describe, expect, it } from 'vitest';
import fixture from '../../fixture/pack';
import baseSite from '../site';
import { CLASSIC_KEYS, RISTORANTE_MENU_KEYS, RISTORANTE_SITE_KEYS, defineSite, type Words } from '../../types-site';
import type { Venue } from '../../types';
import { classicDefaults, defaultWebsite, ristoranteDefaults } from './defaults';
import { classicPalette, contrast, ristorantePalette } from './palette';

/**
 * The website every venue gets from its facts alone (./defaults.ts), checked
 * on the fixture pack's restaurant (Zelena Bašta, Mostar), which has nothing
 * but facts: complete in three languages, about that restaurant only, and
 * claiming nothing its pack does not say.
 */
// Its amenities are left out: this is a venue with nothing but facts.
const venue: Venue = { ...fixture.venues['zelena-basta'], amenities: null };
const LOCALES = ['en', 'bs', 'ar'] as const;
const ARABIC = /[؀-ۿ]/;
/** The placeholders a page fills itself; every other {…} must have been filled from the facts. */
const PAGE_FILLS = new Set(['{address}', '{phone}', '{opens}', '{closes}', '{year}', '{category}', '{dish}', '{price}', '{description}', '{name}']);
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

/** What would name another restaurant: the fixture's second venue, the demo's (scripts/pack/leaks.mjs). */
const OTHER_RESTAURANT = [
  /stari\s?mlin/i, /travnik/i, /obala mlinara/i, /555 020/, /cucina di fiume/i, /casa\s?demo/i,
];

/** Claims only an owner can make, in the three languages. The defaults make none of them. */
const CLAIMS = [
  /halal|حلال/i, /alcohol|alkohol|كحول/i, /since \d{4}|od \d{4}|منذ/i, /award|nagrad|جائزة/i, /\bbest\b|najbolj|أفضل/i,
  /\bchef\b|kuhar|šef kuhinje|الشيف/i, /fresh|svjež|طازج/i, /home-?made|domać|منزلي/i, /tradition|tradicij|تقليد/i,
  /famous|poznat|مشهور/i, /authentic|autentič|أصيل/i, /organic|organsk|عضوي/i, /minutes|minuta|دقائق/i,
  /pork|svinj|خنزير/i, /vegan|vegetarian|نباتي/i, /family-run|porodičn/i,
];

function everyLine(words: Record<string, Words>): [string, Words][] {
  return Object.entries(words);
}

describe('the default website of a venue with nothing but facts', () => {
  const classic = classicDefaults(venue);
  const ristorante = ristoranteDefaults(venue);
  const lines: [string, Words][] = [
    ...everyLine(classic.copy),
    ...everyLine(ristorante.menu).map(([k, w]) => [`menu.${k}`, w] as [string, Words]),
    ...everyLine(ristorante.site).map(([k, w]) => [`site.${k}`, w] as [string, Words]),
    ['place.city', ristorante.place.city], ['place.inCity', ristorante.place.inCity], ['place.country', ristorante.place.country],
    ['atVenue', ristorante.atVenue],
  ];

  it('has every key of both templates, in English, Bosnian and Arabic', () => {
    expect(Object.keys(classic.copy).sort()).toEqual([...CLASSIC_KEYS].sort());
    expect(Object.keys(ristorante.site).sort()).toEqual([...RISTORANTE_SITE_KEYS].sort());
    expect(Object.keys(ristorante.menu).sort()).toEqual([...RISTORANTE_MENU_KEYS].sort());
    for (const [key, w] of lines) for (const l of LOCALES) expect(typeof w[l], `${key}.${l}`).toBe('string');
  });

  it('says a line in all three languages or in none', () => {
    for (const [key, w] of lines) {
      const said = LOCALES.map((l) => w[l].trim() !== '');
      expect(new Set(said).size, `${key}: ${JSON.stringify(w)}`).toBe(1);
    }
  });

  it('writes the Arabic in Arabic, except a line that is only names', () => {
    for (const [key, w] of lines) {
      if (!w.ar.trim() || (w.en === w.bs && w.bs === w.ar)) continue;
      expect(ARABIC.test(w.ar), `${key}.ar: ${w.ar}`).toBe(true);
    }
  });

  it('fills in the facts, and leaves the page its own placeholders, the same in every language', () => {
    for (const [key, w] of lines) {
      for (const l of LOCALES) {
        for (const p of placeholders(w[l])) expect(PAGE_FILLS.has(p), `${key}.${l} still has ${p}`).toBe(true);
      }
      expect(placeholders(w.bs), `${key}.bs`).toEqual(placeholders(w.en));
      expect(placeholders(w.ar), `${key}.ar`).toEqual(placeholders(w.en));
    }
  });

  it('is about this restaurant: its name, tagline, street and city', () => {
    expect(classic.copy.hero_title.en).toBe('Zelena Bašta');
    expect(classic.copy.tagline.bs).toBe('Garden Grill & Wine');
    expect(classic.copy.hero_sub.en).toBe('Garden Grill & Wine at Ulica Lipa 7, Mostar. See the menu before you come, and order from your table once you are here.');
    expect(classic.copy.seo_title.ar).toBe('Zelena Bašta — Garden Grill & Wine، Mostar');
    expect(classic.copy.faq_where_a.en).toBe('Zelena Bašta is at {address}, Mostar, Bosnia and Herzegovina.');
    expect(classic.copy.footer_rights.en).toBe('© {year} Zelena Bašta');
    expect(ristorante.site.intro.en).toBe('Garden Grill & Wine, at Ulica Lipa 7 in Mostar.');
  });

  it('names nothing of another restaurant', () => {
    const all = lines.flatMap(([, w]) => LOCALES.map((l) => w[l])).join('\n');
    for (const pattern of OTHER_RESTAURANT) expect(all, String(pattern)).not.toMatch(pattern);
  });

  it('claims nothing the pack does not say', () => {
    for (const [key, w] of lines) {
      for (const l of LOCALES) for (const claim of CLAIMS) expect(w[l], `${key}.${l}`).not.toMatch(claim);
    }
  });

  it('never declines a name it cannot decline: no "u Mostar" in Bosnian', () => {
    for (const [key, w] of lines) expect(w.bs, key).not.toMatch(/\bu (Mostar|Zelena)/);
  });

  it('has no story, promise, photographs or dishes of its own, and draws every part it can', () => {
    expect(classic.sections).toEqual({ story: false, signatures: true, menu: true, reserve: true, order: true, promise: false, faq: true, visit: true });
    expect(classic.facts).toEqual([]);
    expect(classic.promises).toEqual([]);
    expect(classic.photos).toEqual({});
    expect(classic.signatures).toEqual([]);
    expect(classic.menuCards).toEqual([]);
    expect(classic.marks).toEqual({});
    expect(ristorante.photos).toEqual({});
    expect(ristorante.tavola).toEqual([]);
    expect(ristorante.sections.feature).toBe(false);
    expect(ristorante.sections.room).toBe(false);
  });

  it('answers what the owner confirmed, and only that', () => {
    const withAmenities: Venue = { ...venue, amenities: { parking: false, terrace: true, wifi: true, childFriendly: false, takeaway: true, delivery: false } };
    const site = classicDefaults(withAmenities);
    expect(site.facts.map((f) => (typeof f === 'string' ? f : f.en))).toEqual(['Terrace', 'Wi-Fi', 'Takeaway']);
    expect(site.promises.map((p) => (typeof p.title === 'string' ? p.title : p.title.en))).toEqual(['Terrace', 'Wi-Fi', 'Takeaway']);
    expect(site.sections.promise).toBe(true);
    const words = JSON.stringify(site.promises);
    expect(words).not.toMatch(/Parking|Delivery|Children/);
  });

  it('says how to reach it on Instagram only when it has an Instagram', () => {
    expect(classic.copy.faq_contact_a.en).toBe('Call {phone}.');
    const social = classicDefaults({ ...venue, instagram: 'https://www.instagram.com/zelena.basta/' });
    expect(social.copy.faq_contact_a.en).toBe('Call {phone}, or find us on Instagram as @zelena.basta.');
    expect(social.copy.faq_contact_a.bs).toContain('@zelena.basta');
  });

  it('still reads well for a venue with no tagline', () => {
    const plain = defaultWebsite({ ...venue, tagline: '' });
    expect(plain.classic!.copy.hero_sub.en).toBe('Zelena Bašta is at Ulica Lipa 7, Mostar. See the menu before you come, and order from your table once you are here.');
    expect(plain.classic!.copy.menu_title.en).toBe('See what we serve');
    expect(plain.ristorante!.site.place.en).toBe('Mostar');
    for (const w of Object.values(plain.classic!.copy)) expect(w.en).not.toMatch(/^ ?at |· ·|, ,|^\s*[,·]/);
  });

  it('passes the check every site part passes', () => {
    expect(() => defineSite({ venues: { 'zelena-basta': defaultWebsite(venue) } }, { 'zelena-basta': 'classic' }, 'zelena-basta')).not.toThrow();
  });
});

describe('colours from a brand colour', () => {
  for (const theme of [venue.brand.themeColor, '#7e9b79', '#f4efe6', '#111111', '#ffd500', '#1e40af', '#c026d3']) {
    it(`reads on every ground for ${theme}`, () => {
      const p = classicPalette(theme);
      expect(contrast(p.forest, p.cream), 'ink on the page').toBeGreaterThanOrEqual(7);
      expect(contrast(p.sageDeep, p.cream), 'accent text on the page').toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.grey, p.cream), 'body text on the page').toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.sage, p.forest), 'accent on the ink').toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.cream, p.forestSoft), 'cream on a dark card').toBeGreaterThanOrEqual(7);
      const r = ristorantePalette(theme);
      expect(contrast(r.glow, r.espresso), 'light words on the dark').toBeGreaterThanOrEqual(10);
    });
  }
});

describe('the website of a pack with two venues', () => {
  it('keeps Zelena Bašta and Stari Mlin on the template of their look', () => {
    expect(fixture.venues['zelena-basta'].look).toBe('classic');
    expect(fixture.venues['stari-mlin'].look).toBe('ristorante');
    expect(baseSite.venues['zelena-basta'].classic?.copy.hero_title.en).toBeTruthy();
    expect(baseSite.venues['stari-mlin'].ristorante?.site.welcome.en).toBeTruthy();
    expect(JSON.stringify(baseSite.venues['stari-mlin'])).toContain('Stari Mlin');
  });

  it('is stopped with a sentence when a venue lacks the template of its look', () => {
    expect(() => defineSite({ venues: { a: { classic: classicDefaults(venue) } } }, { a: 'ristorante' })).toThrow(/drawn 'ristorante'/);
    expect(() => defineSite({ venues: { a: { ristorante: ristoranteDefaults(venue) } } }, { a: 'ristorante' }, 'a')).toThrow(/default venue needs classic/);
    expect(() => defineSite({ venues: {} }, { a: 'classic' })).toThrow(/has no website/);
  });
});
