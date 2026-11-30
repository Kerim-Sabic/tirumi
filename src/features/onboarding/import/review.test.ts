// @vitest-environment node
/**
 * The review's rules. The one that matters most: an allergen or diet tag the app only SUGGESTED is never
 * in what is sent to the server; only what the owner ticked is.
 */
import { describe, expect, it } from 'vitest';
import { buildRow } from './build';
import { csvBytes } from './fixtures';
import { readBytes } from './read';
import type { ImportRow } from './model';
import {
  acceptSuggestions, alignToMenu, dropRows, editRow, moveTo, relanguage, reviewFlags, setDuplicateMode, setStation, summarize, toPayload, toggleAllergen, toggleDiet,
  type ExistingMenu,
} from './review';

const row = (over: Partial<Parameters<typeof buildRow>[0]> = {}, patch: Partial<ImportRow> = {}): ImportRow => ({ ...buildRow({ category: 'Hrana', section: 'Pizze', name: 'Pizza sa sirom', price: '8,50', ...over }), ...patch });
const payload = (rows: ImportRow[], menu?: ExistingMenu, language: 'bs' | 'en' = 'bs') => toPayload(rows, reviewFlags(rows, menu), { language, source: 'csv', sourceName: 'artikli.csv' });

describe('allergens and diet tags are never saved unless the owner ticked them', () => {
  it('suggests from the name, and sends none of it', () => {
    const r = row();
    expect(r.suggested_allergens).toEqual(expect.arrayContaining(['gluten', 'dairy']));
    const sent = payload([r]).payload.rows[0];
    expect(sent.allergens).toEqual([]);
    expect(sent.dietary_tags).toEqual([]);
    expect(JSON.stringify(payload([r]).payload)).not.toMatch(/suggested/);
  });

  it('sends exactly what was ticked, and a tick can be taken back', () => {
    let r = row();
    r = toggleAllergen(r, 'gluten');
    expect(payload([r]).payload.rows[0].allergens).toEqual(['gluten']);
    // Dairy is still only a suggestion.
    expect(payload([r]).payload.rows[0].allergens).not.toContain('dairy');
    r = toggleAllergen(r, 'gluten');
    expect(payload([r]).payload.rows[0].allergens).toEqual([]);
    // The suggestion is still there to be ticked again.
    expect(r.suggested_allergens).toContain('gluten');
  });

  it('a diet tag works the same way', () => {
    let r = row({ name: 'Veganska salata' });
    expect(r.suggested_diet).toContain('vegan');
    expect(payload([r]).payload.rows[0].dietary_tags).toEqual([]);
    r = toggleDiet(r, 'vegan');
    expect(payload([r]).payload.rows[0].dietary_tags).toEqual(['vegan']);
  });

  it('"tick the suggested" on one row is an action of the owner, and only on that row', () => {
    const a = row({ name: 'Pizza sa sirom' });
    const b = row({ name: 'Palačinke sa sirom' });
    const rows = acceptSuggestions([a, b], new Set([a.id]));
    const sent = payload(rows).payload.rows;
    expect(sent[0].allergens.length).toBeGreaterThan(0);
    expect(sent[1].allergens).toEqual([]);
  });

  it('what the file itself says in an allergen column is sent as the owner’s (it was in their own file, and shown in the review)', async () => {
    const out = await readBytes('a.csv', 'text/csv', csvBytes('Naziv;Cijena;Alergeni\nPalačinke;5,00;gluten, mlijeko'));
    expect(payload(out.menu!.rows).payload.rows[0].allergens).toEqual(expect.arrayContaining(['gluten', 'dairy']));
  });

  it('never sends an allergen twice', () => {
    const r = { ...row(), allergens: ['gluten', 'gluten'] as ImportRow['allergens'] };
    expect(payload([r]).payload.rows[0].allergens).toEqual(['gluten']);
  });
});

describe('what is flagged', () => {
  const codes = (rows: ImportRow[], menu?: ExistingMenu) => {
    const f = reviewFlags(rows, menu);
    return rows.map((r) => (f.get(r.id) ?? []).map((x) => x.code));
  };

  it('stops a row with no name, no price, a price over 1,000, or no category', () => {
    expect(codes([row({ name: '  ' })])[0]).toContain('no_name');
    expect(codes([row({ price: '' })])[0]).toContain('no_price');
    expect(codes([row({ price: 'po dogovoru' })])[0]).toContain('no_price');
    expect(codes([row({ price: '1500,00' })])[0]).toContain('price_high');
    expect(codes([row({}, { category: '' })])[0]).toContain('no_category');
    expect(codes([row({}, { section: '' })])[0]).toContain('no_section');
  });

  it('warns about a price of 0, a very low price, and one far above the rest', () => {
    expect(codes([row({ price: '0' })])[0]).toContain('price_zero');
    expect(codes([row({ price: '0,10' })])[0]).toContain('price_low');
    const base = ['Espresso', 'Cappuccino', 'Latte', 'Čaj', 'Voda', 'Sok', 'Pivo'].map((n) => row({ name: n, price: '3,00' }));
    const odd = row({ name: 'Riblji tanjir', price: '85,00' });
    expect(codes([...base, odd])[base.length]).toContain('price_outlier');
  });

  it('flags a name repeated in the file (the later one) and a dish already on the menu', () => {
    const a = row({ name: 'Pizza Margherita' });
    const b = row({ name: '  pizza   margherita ' });
    expect(codes([a, b])).toEqual([[], ['dup_in_file']]);
    const menu: ExistingMenu = { dishes: [{ name: 'Pizza Margherita', price_minor: 800 }], categories: [] };
    expect(codes([row({ name: 'Pizza Margherita', price: '8,50' })], menu)[0]).toContain('dup_menu_differs');
    expect(codes([row({ name: 'Pizza Margherita', price: '8,00' })], menu)[0]).toContain('dup_menu');
    const upd = { ...row({ name: 'Pizza Margherita', price: '8,50' }), on_duplicate: 'update' as const };
    expect(codes([upd], menu)[0]).toContain('dup_menu_update');
  });

  it('flags nothing on a row the owner left out, and a left-out row is not sent', () => {
    const left = row({ price: '' }, { include: false });
    expect(reviewFlags([left]).get(left.id)).toBeUndefined();
    expect(payload([left])).toMatchObject({ dropped: 1, payload: { rows: [] } });
  });

  it('keeps a row with an error out of the payload and says how many', () => {
    const bad = row({ price: '' });
    const good = row({ name: 'Čorba', price: '3,50' });
    const r = payload([bad, good]);
    expect(r.blocked).toBe(1);
    expect(r.payload.rows.map((x) => x.name)).toEqual(['Čorba']);
    const flags = reviewFlags([bad, good]);
    expect(summarize([bad, good], flags)).toMatchObject({ included: 2, errors: 1, blocking: [bad.id] });
  });

  it('a low confidence with nothing else to say is still said', () => {
    const r = row({ ceiling: 0.4 });
    expect(codes([r])[0]).toContain('low_confidence');
  });
});

describe('bulk actions', () => {
  const rows = [row({ name: 'A' }), row({ name: 'B' }), row({ name: 'C' })];
  const ids = new Set([rows[0].id, rows[2].id]);

  it('sets the station of the chosen rows, and no other', () => {
    const out = setStation(rows, ids, 'bar');
    expect(out.map((r) => r.station)).toEqual(['bar', 'kitchen', 'bar']);
    expect(out[0].station_guessed).toBe(false);
    expect(out[1].station_guessed).toBe(true);
  });

  it('moves to a category and a section, keeping the section when none is given', () => {
    const out = moveTo(rows, ids, 'Piće', 'Kafe');
    expect(out.map((r) => [r.category, r.section])).toEqual([['Piće', 'Kafe'], ['Hrana', 'Pizze'], ['Piće', 'Kafe']]);
    expect(moveTo(rows, ids, 'Piće').map((r) => r.section)).toEqual(['Pizze', 'Pizze', 'Pizze']);
  });

  it('drops and brings back, and sets how a duplicate is handled', () => {
    expect(dropRows(rows, ids).map((r) => r.include)).toEqual([false, true, false]);
    expect(dropRows(dropRows(rows, ids), ids, false).every((r) => r.include)).toBe(true);
    expect(setDuplicateMode(rows, ids, 'update').map((r) => r.on_duplicate)).toEqual(['update', 'skip', 'update']);
    expect(editRow(rows, rows[1].id, { name: 'Bb' })[1].name).toBe('Bb');
  });

  it('writes the guessed Food and Drinks in the menu’s language', () => {
    const r = row({ category: 'Food', section: 'Food' });
    expect(relanguage([r], 'bs')[0]).toMatchObject({ category: 'Hrana', section: 'Hrana' });
    expect(relanguage(relanguage([r], 'bs'), 'en')[0]).toMatchObject({ category: 'Food' });
  });

  it('joins a category the menu already has under another language’s name', () => {
    const menu: ExistingMenu = { dishes: [], categories: [{ name: 'Drinks', name_bs: 'Piće', sections: [{ name: 'Coffee', name_bs: 'Kafa' }] }] };
    const out = alignToMenu([row({ category: 'Piće', section: 'Kafa' }), row({ category: 'Hrana', section: 'Pizze' })], menu);
    expect(out.map((r) => [r.category, r.section])).toEqual([['Drinks', 'Coffee'], ['Hrana', 'Pizze']]);
  });
});

describe('the payload', () => {
  it('has the shape admin_import_menu takes, and Bosnian text in the Bosnian fields when the menu is in Bosnian', () => {
    const r = row({ description: 'paradajz, sir' }, { meal_role: 'main' });
    const bs = payload([r], undefined, 'bs');
    expect(bs.payload).toMatchObject({ source: 'csv', source_name: 'artikli.csv' });
    expect(bs.payload.rows[0]).toEqual({
      category: 'Hrana', category_bs: 'Hrana', section: 'Pizze', section_bs: 'Pizze', name: 'Pizza sa sirom', name_bs: 'Pizza sa sirom',
      description: 'paradajz, sir', description_bs: 'paradajz, sir', price_minor: 850, station: 'kitchen', meal_role: 'main',
      allergens: [], dietary_tags: [], on_duplicate: 'skip',
    });
    const en = payload([r], undefined, 'en').payload.rows[0];
    expect(en.name_bs).toBeUndefined();
    expect(en.description_bs).toBeUndefined();
  });

  it('sends whole minor units, never a float', () => {
    expect(payload([row({ price: '18,55' })]).payload.rows[0].price_minor).toBe(1855);
  });
});
