/**
 * @vitest-environment node
 *
 * A menu given as a file (scripts/provision/menu.ts): what is wrong with it
 * is said in sentences a person who does not write code can act on, the
 * spreadsheet template is read as spreadsheets really save it, and the ids
 * made from names never change.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import fixtureMenu from '../../restaurants/fixture/menu/zelena-basta.json';
import fixturePack from '../../restaurants/fixture/pack';
import fixtureSetup from '../../restaurants/fixture/setup';
import type { MenuFile } from '../../restaurants/types-data';
import { functionSettings, functionSettingsFile, slugKey } from '../../scripts/provision/env';
import { nameId } from '../../scripts/provision/ids';
import { checkMenu, countMenu, CSV_COLUMNS, readMenuCsv } from '../../scripts/provision/menu';

const ROOT = path.join(__dirname, '..', '..');
const file = (name: string) => readFileSync(path.join(ROOT, name), 'utf8');
const copy = (): MenuFile => JSON.parse(JSON.stringify(fixtureMenu));
const firstDish = (menu: MenuFile) => menu.categories[0].sections[0].items[0];

describe('checking a menu file', () => {
  it('passes the fixture\'s menu, the templates and a real menu', () => {
    expect(checkMenu(fixtureMenu)).toEqual([]);
    expect(checkMenu(JSON.parse(file('scripts/provision/templates/menu.template.json')))).toEqual([]);
    // The second restaurant's menu, in the same shape.
    expect(checkMenu(JSON.parse(file('restaurants/fixture/menu/stari-mlin.json')))).toEqual([]);
    expect(countMenu(fixtureMenu)).toEqual({ categories: 3, sections: 5, items: 11, withoutBosnian: 0, withoutArabic: 0, withoutPhoto: 11, withoutCost: 5 });
  });

  it('says a price is missing, or is not a number', () => {
    const menu = copy();
    delete (firstDish(menu) as { price?: number }).price;
    (menu.categories[0].sections[0].items[1] as { price: unknown }).price = '14 maraka';
    expect(checkMenu(menu)).toEqual([
      '"Ćevapi (10 pieces)" (Grill › From the Grill): the price is missing.',
      '"Chicken Skewers" (Grill › From the Grill): the price "14 maraka" is not a number. Write it like 12.50, without the currency.',
    ]);
  });

  it('says which allergen it does not know, and what was probably meant', () => {
    const menu = copy();
    firstDish(menu).allergens = ['gluten', 'milk', 'chilli'];
    firstDish(menu).dietary_tags = ['gluten free'];
    expect(checkMenu(menu)).toEqual([
      '"Ćevapi (10 pieces)" (Grill › From the Grill): "milk" is not an allergen the app knows (did you mean "dairy"?). Use: gluten, dairy, eggs, fish, shellfish, nuts, peanuts, soy, sesame, celery, mustard, sulphites.',
      '"Ćevapi (10 pieces)" (Grill › From the Grill): "chilli" is not an allergen the app knows. Use: gluten, dairy, eggs, fish, shellfish, nuts, peanuts, soy, sesame, celery, mustard, sulphites.',
      '"Ćevapi (10 pieces)" (Grill › From the Grill): "gluten free" is not a dietary tag the app knows (did you mean "gluten_free"?). Use: vegetarian, vegan, spicy, gluten_free, dairy_free, contains_nuts.',
    ]);
  });

  it('says a name is on the menu twice, wherever the second one is', () => {
    const menu = copy();
    menu.categories[2].sections[1].items.push({ name: 'fries', price: 5 });
    expect(checkMenu(menu)).toEqual([
      '"fries" (Drinks › Cold Drinks): this name is on the menu twice (first: "Fries" (Grill › Sides)). Two dishes cannot share a name: the kitchen ticket and the guest\'s search could not tell them apart.',
    ]);
  });

  it('refuses what the database would refuse, before it gets there', () => {
    const menu = copy();
    const dish = firstDish(menu);
    dish.meal_role = 'alcohol';
    dish.station = 'grill';
    dish.prep_minutes = 500;
    dish.cost = -1;
    dish.featured_note = 'x'.repeat(81);
    menu.categories[1].sections[0].items[0].featured_rank = 1;
    menu.categories[2].sections = [];
    const problems = checkMenu(menu);
    expect(problems).toHaveLength(7);
    expect(problems[0]).toMatch(/the cost -1 is below zero/);
    expect(problems[1]).toMatch(/"grill" is not a station. Use kitchen, bar/);
    expect(problems[2]).toMatch(/the kind "alcohol" cannot be used: the database refuses alcoholic drinks/);
    expect(problems[3]).toMatch(/the preparation time "500" must be whole minutes from 0 to 240/);
    expect(problems[4]).toMatch(/featured_note is 81 characters long; the most is 80/);
    expect(problems[5]).toMatch(/"Tufahija".*featured place 1 is already taken by "Ćevapi \(10 pieces\)"/);
    expect(problems[6]).toBe('Course "Drinks": it has no sections. A course needs at least one section with one dish.');
  });

  it('says an empty menu is empty', () => {
    expect(checkMenu({ categories: [] })).toEqual(['The menu is empty: it needs at least one course with one dish.']);
    expect(checkMenu({} as MenuFile)).toEqual(['The menu has no "categories" list.']);
  });
});

describe('reading the spreadsheet template', () => {
  it('has the columns the guide lists, and reads into the JSON template beside it', () => {
    const template = file('scripts/provision/templates/menu.template.csv');
    expect(template.split(/\r?\n/)[0].split(',')).toEqual([...CSV_COLUMNS]);
    const read = readMenuCsv(template);
    expect(read.problems).toEqual([]);
    expect(checkMenu(read.menu, read.rowOf)).toEqual([]);
    const json = JSON.parse(file('scripts/provision/templates/menu.template.json')) as MenuFile;
    expect(read.menu.categories.map((c) => [c.name, c.sections.map((s) => [s.name, s.items.map((i) => i.name)])]))
      .toEqual(json.categories.map((c) => [c.name, c.sections.map((s) => [s.name, s.items.map((i) => i.name)])]));
    expect(read.menu.categories[0].sections[0].items[0]).toMatchObject({
      name: 'Tomato Soup', name_bs: 'Paradajz supa', price: 6.5, cost: 1.8, station: 'kitchen', meal_role: 'starter',
      allergens: ['gluten'], dietary_tags: ['vegetarian', 'vegan'], prep_minutes: 10, portion_note: '300 ml',
      description: 'Slow-cooked tomatoes with basil, served with toasted bread.',
    });
  });

  it('reads what a spreadsheet set to Bosnian saves: semicolons, 12,50, a byte-order mark', () => {
    const read = readMenuCsv(String.fromCharCode(0xfeff) + 'category;section;name;price;allergens;meal_role\r\nHrana;Roštilj;Ćevapi;12,50;gluten; dairy;Main\r\n;;"Pljeskavica; velika";13,00 KM;;\r\n');
    expect(read.problems).toEqual([]);
    expect(read.menu.categories).toHaveLength(1);
    const dishes = read.menu.categories[0].sections[0].items;
    expect(dishes.map((d) => [d.name, d.price])).toEqual([['Ćevapi', 12.5], ['Pljeskavica; velika', 13]]);
    expect(dishes[0]).toMatchObject({ allergens: ['gluten'], meal_role: 'dairy' });
  });

  it('points at the row that is wrong', () => {
    const read = readMenuCsv('category,section,name,price,allergens\nFood,Mains,Burger,,\nFood,Mains,Salad,abc,lactose\nFood,Mains,burger,9,\n');
    expect(checkMenu(read.menu, read.rowOf)).toEqual([
      'Row 2 (Burger): the price is missing.',
      'Row 3 (Salad): the price "abc" is not a number. Write it like 12.50, without the currency.',
      'Row 3 (Salad): "lactose" is not an allergen the app knows (did you mean "dairy"?). Use: gluten, dairy, eggs, fish, shellfish, nuts, peanuts, soy, sesame, celery, mustard, sulphites.',
      'Row 4 (burger): this name is on the menu twice (first: Row 2 (Burger)). Two dishes cannot share a name: the kitchen ticket and the guest\'s search could not tell them apart.',
    ]);
  });

  it('says so when the file is not the template', () => {
    expect(readMenuCsv('').problems).toEqual(['The file is empty.']);
    expect(readMenuCsv('dish,cijena\nBurger,9\n').problems[0]).toMatch(/"category" is not among them\. Start from the template/);
    expect(readMenuCsv('category,section,name,price,spice\nA,B,C,1,hot\n').problems).toEqual([
      `The first row has columns the template does not: spice. The columns are: ${CSV_COLUMNS.join(', ')}.`,
    ]);
    expect(readMenuCsv('category,section,name,price\n,,Burger,9\n').problems).toEqual(['Row 2: no course yet. The first dish must name its "category".']);
  });
});

describe('ids made from names', () => {
  it('are version-5 UUIDs: the same as the standard\'s own arithmetic gives', () => {
    const expected = (name: string) => {
      const namespace = Buffer.from('6f1d2c4e9a534b7e8c215d0e7a94b3f6', 'hex');
      const hash = createHash('sha1').update(Buffer.concat([namespace, Buffer.from(name, 'utf8')])).digest();
      hash[6] = (hash[6] & 0x0f) | 0x50;
      hash[8] = (hash[8] & 0x3f) | 0x80;
      const hex = hash.subarray(0, 16).toString('hex');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    };
    for (const parts of [['a'], ['fixture', 'zelena-basta', 'dish', 'grill', 'from the grill', 'ćevapi (10 pieces)'], ['x'.repeat(55)], ['x'.repeat(56)], ['x'.repeat(200), 7]]) {
      expect(nameId(...parts)).toBe(expected(parts.join('\u001f')));
    }
  });

  it('never change: a photo folder or a printed code may carry one', () => {
    expect(nameId('fixture', 'zelena-basta', 'table', 1)).toBe('5d566c85-a821-52e7-8919-072d6498f4b9');
  });
});

describe('what the functions are told about a pack', () => {
  it('is its sites, and each venue\'s words for the translator', () => {
    expect(functionSettings(fixturePack, fixtureSetup)).toEqual({
      ALLOWED_ORIGINS: 'https://zelenabasta.example,https://starimlin.example',
      TRANSLATE_ABOUT_ZELENA_BASTA: 'Zelena Bašta, a garden grill restaurant in Mostar',
      TRANSLATE_NAMES_ZELENA_BASTA: 'Zelena Bašta, Ćevapi, Pljeskavica, Tufahija, Hurmašica',
      TRANSLATE_ABOUT_STARI_MLIN: 'Stari Mlin, an Italian restaurant by the river in Travnik',
      TRANSLATE_NAMES_STARI_MLIN: 'Stari Mlin, Bruschetta, Carpaccio, Tagliatelle, Risotto, Panna Cotta, Espresso',
    });
    expect(slugKey('zelena-basta')).toBe('ZELENA_BASTA');
    // A pack that says nothing gets a sentence made from its own facts, and the functions' general list of names.
    expect(functionSettings(fixturePack, { venues: {} })).toEqual({
      ALLOWED_ORIGINS: 'https://zelenabasta.example,https://starimlin.example',
      TRANSLATE_ABOUT_ZELENA_BASTA: 'Zelena Bašta, a restaurant in Mostar',
      TRANSLATE_ABOUT_STARI_MLIN: 'Stari Mlin, a restaurant in Travnik',
    });
  });

  it('writes the staff domain only when the setup names one', () => {
    expect(functionSettings(fixturePack, fixtureSetup)).not.toHaveProperty('STAFF_EMAIL_DOMAIN');
    const own = functionSettings(fixturePack, { ...fixtureSetup, functions: { staffEmailDomain: 'waiter.zelena-basta.local' } });
    expect(own.STAFF_EMAIL_DOMAIN).toBe('waiter.zelena-basta.local');
  });

  it('is written as a file the secrets tool reads, with no secret in it', () => {
    const text = functionSettingsFile(fixturePack, fixtureSetup);
    expect(text).toContain('\nALLOWED_ORIGINS="https://zelenabasta.example,https://starimlin.example"\n');
    expect(text).toContain('\nTRANSLATE_NAMES_STARI_MLIN="Stari Mlin, Bruschetta, Carpaccio, Tagliatelle, Risotto, Panna Cotta, Espresso"\n');
  });
});
