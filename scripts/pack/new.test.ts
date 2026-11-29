// @vitest-environment node
/**
 * `npm run new` (scripts/pack/new.mjs): a handful of facts in, a pack out
 * that passes every check the build and the database tools make; a fact
 * that is wrong is refused with a sentence, and nothing is half written.
 *
 * The packs are made in a folder of their own (--restaurants), never in
 * restaurants/, so a test running beside these never sees one.
 */
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROOT } from './active.mjs';
import { importTs } from './load-ts.mjs';
import {
  EXAMPLE_MENU, NewPackError, gatherFacts, idProblem, makePack, nextSteps, packSource, parseHours, phoneHref, readArgs,
} from './new.mjs';

let RESTAURANTS = '';
beforeAll(() => {
  RESTAURANTS = mkdtempSync(path.join(os.tmpdir(), 'new-pack-'));
  // The contract the pack's files import from '../types…', as in restaurants/.
  for (const file of readdirSync(path.join(ROOT, 'restaurants')).filter((name) => /^types.*\.ts$/.test(name))) {
    copyFileSync(path.join(ROOT, 'restaurants', file), path.join(RESTAURANTS, file));
  }
});
afterAll(() => rmSync(RESTAURANTS, { recursive: true, force: true }));

/** The facts of a made-up restaurant, as flags; nothing of a real one. */
const FACTS = [
  '--name', "Mama's Kafana", '--tagline', 'Grill & Wine', '--city', 'Mostar', '--address', 'Ulica Lipa 7',
  '--phone', '+387 36 555 010', '--hours', 'Mon-Thu 10:00-22:00; Fri-Sun 10:00-24:00', '--languages', 'bs,en',
  '--primary', '#1d4e5f', '--font', 'fraunces',
];
const make = (id: string, ...extra: string[]) => makePack([id, '--restaurants', RESTAURANTS, ...FACTS, ...extra]);
const file = (id: string, name: string) => readFileSync(path.join(RESTAURANTS, id, name), 'utf8');

describe('the id', () => {
  it.each(['kafana-most', 'k2', 'restoran-1'])('takes %s', (id) => expect(idProblem(id)).toBeNull());

  it.each([
    ['Zelena Bašta', /lowercase letters, digits and hyphens/],
    ['a', /2 to 40/],
    ['-kafana', /starting with a letter or digit/],
    ['_base', /lowercase/],
    ['active', /keeps for itself/],
    ['admin', /keeps for itself/],
    ['k'.repeat(41), /2 to 40/],
    [null, /npm run new -- <id>/],
  ])('refuses %s with a sentence', (id, sentence) => expect(idProblem(id as string)).toMatch(sentence));
});

describe('opening hours as people write them', () => {
  it('reads runs of days, single days and "daily"', () => {
    expect(parseHours('Mon-Thu 10:00-22:00; Fri-Sun 10:00-24:00')).toEqual([
      { days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday'], opens: '10:00', closes: '22:00' },
      { days: ['Friday', 'Saturday', 'Sunday'], opens: '10:00', closes: '24:00' },
    ]);
    expect(parseHours('daily 8-23')).toEqual([
      { days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], opens: '08:00', closes: '23:00' },
    ]);
    expect(parseHours('Mon, Wed 9:00-17:00; Fri to Sun 12:00 - 02:00')).toEqual([
      { days: ['Monday', 'Wednesday'], opens: '09:00', closes: '17:00' },
      { days: ['Friday', 'Saturday', 'Sunday'], opens: '12:00', closes: '02:00' },
    ]);
  });

  it.each(['', 'none', '  '])('takes "%s" for none yet', (text) => expect(parseHours(text)).toBeNull());

  it.each([
    ['Mon-Fri 10-22; Fri 12-14', /Friday is in two runs/],
    ['Mo 10-22', /"Mo" in "Mo 10-22" is not a day/],
    ['Mon 25:00-22:00', /"25:00" .* is not a time/],
    ['10-22', /says no days/],
    ['Mon 10-10', /opens and closes at the same time/],
    ['Mondays', /must be days and two times/],
  ])('refuses "%s" with a sentence', (text, sentence) => {
    expect(() => parseHours(text)).toThrow(NewPackError);
    expect(() => parseHours(text)).toThrow(sentence);
  });
});

describe('the flags', () => {
  it('reads values after the flag or after "="', () => {
    expect(readArgs(['kafana', '--name', 'Kafana Most', '--city=Mostar', '--yes'])).toEqual({
      id: 'kafana', values: { name: 'Kafana Most', city: 'Mostar' }, switches: new Set(['--yes']), restaurants: null,
    });
  });

  it('refuses a flag it does not know, and a second id', () => {
    expect(() => readArgs(['kafana', '--colour', '#000000'])).toThrow(/"--colour" is not a flag/);
    expect(() => readArgs(['kafana', 'Most'])).toThrow(/one id at a time/);
  });

  it('makes a tel: link of a phone number', () => {
    expect(phoneHref('+387 36 555 010')).toBe('+38736555010');
    expect(phoneHref('00387 61 222 333')).toBe('+38761222333');
    expect(phoneHref('033/444-555')).toBe('033444555');
  });
});

describe('the facts', () => {
  it('names every required fact that is missing when nobody can be asked', async () => {
    await expect(gatherFacts('kafana', {}, { ask: null, switches: new Set() })).rejects.toThrow(
      /missing: --name .*--city .*--address .*--phone .*--primary .*Give them as flags/,
    );
  });

  it('fills in a default for every fact that has one', async () => {
    const { facts, defaulted } = await gatherFacts('kafana', { name: 'Kafana', city: 'Mostar', address: 'Ulica 1', phone: '036 555 010', primary: '#1d4e5f' },
      { ask: null, switches: new Set() });
    expect(facts).toMatchObject({
      slug: 'kafana', tagline: '', country: 'BA', hours: null, languages: ['en', 'bs', 'ar'], currency: 'BAM', currencyLabel: 'KM',
      currencyPosition: 'after', timeZone: 'Europe/Sarajevo', accent: '#a8741a', font: 'lora', look: 'classic', radius: 'round',
      url: 'https://kafana.netlify.app', tables: 10, logo: null, menu: 'example',
    });
    expect(defaulted.has('url')).toBe(true);
  });

  it('asks in a terminal, takes Enter for the default, and asks again after a wrong answer', async () => {
    const answers: Record<string, string[]> = {
      "The restaurant's name": ['Kafana'], 'Its city': ['Mostar'], 'Its street and number': ['Ulica 1'],
      'Its phone': ['call us', '+387 36 555 010'], 'Its colour': ['#1d4e5f'], 'Languages guests may read': ['bs, en'],
    };
    const asked: string[] = [];
    const ask = async (question: string) => {
      const key = Object.keys(answers).find((start) => question.startsWith(start));
      asked.push(key ?? question);
      return key ? answers[key].shift() ?? '' : '';
    };
    const { facts } = await gatherFacts('kafana', { tagline: 'Grill' }, { ask, switches: new Set() });
    expect(facts).toMatchObject({ name: 'Kafana', phone: '+387 36 555 010', languages: ['bs', 'en'], tagline: 'Grill', country: 'BA', tables: 10 });
    expect(asked.filter((q) => q === 'Its phone')).toHaveLength(2);
    // A flag is not asked again, and the time zone is not asked when the country has one.
    expect(asked.some((q) => q.startsWith('A few words under the name'))).toBe(false);
    expect(asked.some((q) => q.startsWith('Its time zone'))).toBe(false);
  });

  it('refuses a colour too pale to carry white text, through the theme generator', async () => {
    await expect(make('pale-place', '--primary', '#f5d76e')).rejects.toThrow(/--primary: the primary colour #f5d[0-9a-f]+ reads at .*Choose a deeper colour/);
    expect(existsSync(path.join(RESTAURANTS, 'pale-place'))).toBe(false);
  });
});

describe('a new pack', () => {
  let made: Awaited<ReturnType<typeof makePack>>;
  beforeAll(async () => { made = await make('kafana-most'); });

  it('writes the pack\'s parts, the theme and the menu, and says which', () => {
    expect(made.written).toEqual(['pack.ts', 'locale.ts', 'setup.ts', 'theme.css', 'menu/kafana-most.csv', 'menu/kafana-most.json']);
    expect(readdirSync(path.join(RESTAURANTS, 'kafana-most')).sort()).toEqual(['locale.ts', 'menu', 'pack.ts', 'setup.ts', 'theme.css']);
  });

  it('passes definePack() and the database setup check as the build and the tools load it', async () => {
    const dir = path.join(RESTAURANTS, 'kafana-most');
    const { default: pack } = await importTs(path.join(dir, 'pack.ts'));
    const { default: setup } = await importTs(path.join(dir, 'setup.ts'));
    const { default: locale } = await importTs(path.join(dir, 'locale.ts'));
    const { checkSetup, FIRST_VENUE_ID } = await importTs('scripts/provision/check.ts');
    expect(checkSetup(pack, setup)).toEqual([]);

    expect(pack).toMatchObject({ id: 'kafana-most', defaultVenue: 'kafana-most', storagePrefix: 'kafana-most' });
    expect(pack.sites).toEqual({ 'kafana-most': { url: 'https://kafana-most.netlify.app', live: true } });
    expect(pack.venues['kafana-most']).toMatchObject({
      slug: 'kafana-most', dbId: FIRST_VENUE_ID, name: "Mama's Kafana", tagline: 'Grill & Wine', city: 'Mostar', country: 'BA',
      address: 'Ulica Lipa 7', phone: '+387 36 555 010', phoneHref: '+38736555010', look: 'classic', live: true,
      hours: [
        { days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday'], opens: '10:00', closes: '22:00' },
        { days: ['Friday', 'Saturday', 'Sunday'], opens: '10:00', closes: '24:00' },
      ],
    });
    expect(pack.venues['kafana-most'].brand).toMatchObject({ themeColor: '#1d4e5f', headingFont: '/fonts/fraunces.woff2', icon: '/icons/icon-192.png' });
    expect(locale).toEqual({ languages: ['bs', 'en'], defaultLanguage: 'bs', currency: { code: 'BAM', label: 'KM', position: 'after' }, timeZone: 'Europe/Sarajevo' });
    expect(setup.venues['kafana-most']).toMatchObject({ mode: 'ordering', floor: [{ name: 'Sala', tables: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }] });
    expect(setup.venues['kafana-most'].menu.categories.length).toBeGreaterThan(0);
  });

  it('has its look made by the theme generator, scoped to the venue, in the chosen face', () => {
    const css = file('kafana-most', 'theme.css');
    expect(css).toContain("/* theme.mjs: kafana-most — begin */");
    expect(css).toContain(":root[data-venue='kafana-most']");
    expect(css).toContain("--font-serif: 'Fraunces'");
    expect(css).toContain('--primary #1d4e5f');
  });

  it('starts from the spreadsheet template, and its menu says it is the example', () => {
    expect(file('kafana-most', 'menu/kafana-most.csv')).toBe(readFileSync(path.join(ROOT, 'scripts/provision/templates/menu.template.csv'), 'utf8'));
    const menu = JSON.parse(file('kafana-most', 'menu/kafana-most.json'));
    expect(menu.source.startsWith(EXAMPLE_MENU)).toBe(true);
    const dishes = menu.categories.flatMap((c: { sections: { items: { name: string }[] }[] }) => c.sections.flatMap((s) => s.items.map((i) => i.name)));
    expect(dishes).toEqual(['Tomato Soup', 'Grilled Chicken', 'Cheese Omelette', 'Espresso', 'Lemonade']);
  });

  it('ends with the next steps, each with its command', () => {
    const steps = nextSteps(made);
    expect(steps).toContain('npm run use kafana-most');
    expect(steps).toContain('node scripts/provision/cli.mjs menu-import restaurants/kafana-most/menu/kafana-most.csv --out restaurants/kafana-most/menu/kafana-most.json');
    expect(steps).toContain('npm run leaks -- --pack kafana-most');
    expect(steps).toContain('docs/new-restaurant-database.md');
    expect(made.notes.some((note) => note.includes('https://kafana-most.netlify.app') && note.includes('a guess'))).toBe(true);
  });

  it('refuses to overwrite a pack that is there, and changes nothing in it', async () => {
    const before = file('kafana-most', 'pack.ts');
    await expect(make('kafana-most', '--name', 'Another')).rejects.toThrow(/restaurants\/kafana-most\/ is there already, and nothing was changed/);
    expect(file('kafana-most', 'pack.ts')).toBe(before);
  });
});

describe('the choices beyond the facts', () => {
  it('takes no menu, a logo, reservations, menu only, euros and Vienna\'s clock, and says what the database keeps fixed', async () => {
    const logo = path.join(RESTAURANTS, 'logo.svg');
    writeFileSync(logo, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>');
    const made = await make('beisl', '--no-menu', '--logo', logo, '--reservations', '12:00-21:00', '--menu-only', '--tables', '0',
      '--country', 'AT', '--currency', 'EUR', '--languages', 'en', '--url', 'https://beisl.example', '--look', 'ristorante');
    expect(made.written).toEqual(['pack.ts', 'locale.ts', 'setup.ts', 'theme.css', 'brand/logo.svg']);
    const setup = file('beisl', 'setup.ts');
    expect(setup).not.toContain('import menu');
    expect(setup).toContain("mode: 'menu-only'");
    expect(setup).toContain("reservations: { open: '12:00', close: '21:00' }");
    expect(setup).toContain('No floor');
    const locale = file('beisl', 'locale.ts');
    expect(locale).toContain("currency: { code: 'EUR', label: '€', position: 'after' }");
    expect(locale).toContain("timeZone: 'Europe/Vienna'");
    expect(file('beisl', 'theme.css')).toContain('--vi-stone');
    expect(made.notes.join('\n')).toMatch(/still say KM/);
    expect(made.notes.join('\n')).toMatch(/keep Europe\/Sarajevo's/);
    expect(made.notes.join('\n')).not.toMatch(/a guess/);
    const { default: pack } = await importTs(path.join(RESTAURANTS, 'beisl', 'pack.ts'));
    expect(pack.venues.beisl.look).toBe('ristorante');
  });

  it('writes a name with quotes and backslashes so it reads back the same', async () => {
    const source = packSource({
      id: 'x1', defaultVenue: 'x1', storagePrefix: 'x1', sites: { x1: { url: 'https://x.example', live: true } },
      venues: { x1: { slug: 'x1', dbId: 'a5000000-0000-4000-8000-000000000001', name: "Mama's \\ Place", tagline: '', phone: '1', phoneHref: '1',
        address: 'a', city: 'c', country: 'BA', hours: null, instagram: null, facebook: null, postalCode: null, look: 'classic',
        brand: { themeColor: '#000000', headingFont: '/fonts/lora.woff2' } } },
    } as never);
    expect(source).toContain("name: 'Mama\\'s \\\\ Place'");
    expect(source).toContain('hours: null');
  });
});
