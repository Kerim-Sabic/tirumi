import { describe, expect, it } from 'vitest';
import pack from '../../restaurants/active/pack';
import brand from '../../restaurants/active/brand';
import { adminEmailExample, brandFor, dishTitles, initials, markImage, priceWords, say } from './brand';
import { defineBrand, defineLocale } from '../../restaurants/types-look';
import { storageDotKey, storageKey } from './pack-storage';
import { CURRENCY, LANGUAGES, withCurrency } from './pack-locale';

/*
 * The pack's look and words (restaurants/types-look.ts): what a venue left
 * out is filled in, so a new restaurant with nothing but its facts is still
 * drawn whole; what the default pack gives is used as given.
 */
describe('a venue\'s brand', () => {
  const slugs = Object.keys(pack.venues);

  it('fills in what a venue leaves out', () => {
    for (const slug of slugs) {
      const b = brandFor(slug);
      expect(b.tagline.en).toBeTruthy();
      expect(b.addressLine.en).toBeTruthy();
      expect(b.directionsUrl).toMatch(/^https:\/\//);
      expect(b.ristorante.menu.en).toBeTruthy();
      expect(b.categories).toBeTypeOf('object');
    }
  });

  it('uses the pack\'s own words and pictures where it gives them', () => {
    for (const [slug, own] of Object.entries(brand)) {
      if (!pack.venues[slug]) continue;
      const b = brandFor(slug);
      if (own.promise) expect(b.promise).toEqual(own.promise);
      if (own.marks?.wordmarkOnDark) expect(markImage({ slug }, 'wordmark', 'dark')).toEqual(own.marks.wordmarkOnDark);
      if (own.categories) expect(b.categories).toEqual(own.categories);
    }
  });

  it('answers for a slug that is not a venue with the default venue', () => {
    expect(brandFor('no-such-place').tagline).toEqual(brandFor(pack.defaultVenue).tagline);
  });

  it('suggests an admin email at the venue\'s own domain', () => {
    const site = pack.sites[pack.defaultVenue];
    expect(adminEmailExample(pack.defaultVenue)).toBe(site ? `admin@${new URL(site.url).hostname}` : 'you@example.com');
  });

  it('says a phrase in the guest\'s language, else in English', () => {
    expect(say({ en: 'Menu', bs: 'Meni' }, 'bs')).toBe('Meni');
    expect(say({ en: 'Menu' }, 'ar')).toBe('Menu');
  });

  it('draws initials from the name, letters only', () => {
    expect(initials('Zelena Bašta')).toBe('ZB');
    expect(initials('Mostar')).toBe('M');
    expect(initials('Čaršija & Co')).toBe('ČC');
  });

  it('writes a dish\'s title with the price in the pack\'s currency', () => {
    const titles = {
      menuTitle: { en: 'Menu' }, menuDescription: { en: 'The menu' },
      inCity: { en: 'in Mostar', bs: 'u Mostaru' }, city: { en: 'Mostar' }, atVenue: { en: 'at Zelena Bašta in Mostar,' },
    };
    const head = dishTitles(titles, 'Zelena Bašta', 'Grill', 'Ćevapi', 14.5, 'Ten pieces', 'bs');
    expect(head.title).toBe(`Ćevapi — ${priceWords(14.5, 'bs')} · Zelena Bašta, Mostar`);
    expect(priceWords(14.5, 'bs')).toBe(CURRENCY.position === 'after' ? `14,50 ${CURRENCY.label}` : `${CURRENCY.label} 14,50`);
    expect(priceWords(12, 'en')).toMatch(/^(12 \S+|\S+ 12)$/);
  });
});

describe('the pack\'s languages, money and storage names', () => {
  it('offers its languages and puts its currency label beside an amount', () => {
    expect(LANGUAGES.length).toBeGreaterThan(0);
    expect(withCurrency('3')).toContain(CURRENCY.label);
    expect(withCurrency('3', ' ')).toBe(CURRENCY.position === 'after' ? `3 ${CURRENCY.label}` : `${CURRENCY.label} 3`);
  });

  it('names what it keeps in the browser after the pack, as it always has', () => {
    expect(storageKey('cart')).toBe(`${pack.storagePrefix}-cart`);
    expect(storageDotKey('guest-venue')).toBe(`${pack.storagePrefix}.guest-venue`);
  });

  it('stops a locale part that offers what the database cannot hold, with a sentence', () => {
    const base = { languages: ['en' as const], defaultLanguage: 'en' as const, currency: { code: 'EUR', label: '€', position: 'before' as const }, timeZone: 'Europe/Vienna' };
    expect(defineLocale(base)).toEqual(base);
    expect(() => defineLocale({ ...base, languages: ['en', 'de' as never] })).toThrow(/"de" is not one of en, bs, ar/);
    expect(() => defineLocale({ ...base, defaultLanguage: 'bs' })).toThrow(/default language "bs" is not one of the languages offered/);
    expect(() => defineLocale({ ...base, currency: { ...base.currency, code: 'euro' } })).toThrow(/ISO 4217/);
    expect(() => defineLocale({ ...base, timeZone: 'Mostar' })).toThrow(/IANA time zone/);
  });

  it('stops a brand part whose picture has no size', () => {
    expect(() => defineBrand({ x: { marks: { emblemOnLight: { src: 'logo.png', width: 0, height: 0 } } } })).toThrow(/x\.marks\.emblemOnLight/);
  });
});
