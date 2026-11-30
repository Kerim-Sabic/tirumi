/**
 * @vitest-environment node
 *
 * A pack's dayparts (restaurants/types-data.ts DaypartEntry) set up by the
 * provisioning script (scripts/provision/dayparts.mjs, called from sql.ts
 * and check.ts): what is wrong is said in sentences, the rows land with the
 * menu, the venue's 'dayparts' feature is on, a second run changes nothing,
 * and a guest cannot order a dish outside its daypart.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fixtureFull from '../../restaurants/fixture/pack';
import fixtureSetupFull from '../../restaurants/fixture/setup';
import type { MenuFile, PackSetup } from '../../restaurants/types-data';
import type { RestaurantPack } from '../../restaurants/types';
import { checkDayparts } from '../../scripts/provision/dayparts.mjs';
import { nameId } from '../../scripts/provision/ids';
import { provisioningSql, SetupError } from '../../scripts/provision/sql';
import { asGuest, everything, newProjectDatabase, provision, type Db } from './harness/provisioned';

const VENUE = fixtureFull.venues['zelena-basta'];
const pack: RestaurantPack = { ...fixtureFull, defaultVenue: 'zelena-basta', sites: { 'zelena-basta': fixtureFull.sites['zelena-basta'] }, venues: { 'zelena-basta': VENUE } };
const baseMenu = fixtureSetupFull.venues['zelena-basta'].menu as MenuFile;

const withDayparts = (dayparts: MenuFile['dayparts']): PackSetup => ({
  ...fixtureSetupFull,
  venues: { 'zelena-basta': { ...fixtureSetupFull.venues['zelena-basta'], menu: { ...baseMenu, dayparts } } },
});

const DAYPARTS: MenuFile['dayparts'] = [
  { id: 'grill-hours', name: 'Grill', name_bs: 'Roštilj', starts: '11:00', ends: '22:00', items: ['Ćevapi (10 pieces)', 'chicken skewers'] },
  { id: 'late', name: 'Late', days: [5, 6], starts: '22:00', ends: '02:00', items: ['Veal Pljeskavica'] },
];

describe('checking dayparts', () => {
  it('passes good ones and says what is wrong with bad ones', () => {
    expect(checkDayparts({ ...baseMenu, dayparts: DAYPARTS })).toEqual([]);
    expect(checkDayparts(baseMenu)).toEqual([]);
    expect(checkDayparts({ ...baseMenu, dayparts: [
      { id: '', name: 'Breakfast', starts: '7:00', ends: '11:30', days: [0, 1], items: ['Pancakes'] },
      { id: 'b', name: 'breakfast', starts: '07:00', ends: '24:00', days: [1, 1] },
    ] })).toEqual([
      'Daypart "Breakfast": it has no "id". Give it a short one that never changes, like "breakfast".',
      'Daypart "Breakfast": "starts" must be a time like "07:00", not "7:00".',
      'Daypart "Breakfast": "days" has 0: weekdays are 1 (Monday) to 7 (Sunday).',
      'Daypart "Breakfast": "Pancakes" is not a dish of this menu. Use the dish\'s name as the menu writes it, or its "id".',
      'Daypart "breakfast": there is another daypart with this name.',
      'Daypart "breakfast": "ends" must be a time like "11:30", not "24:00".',
      'Daypart "breakfast": "days" names a weekday twice.',
    ]);
  });

  it('stops the provisioning script with those sentences', () => {
    expect(() => provisioningSql({ pack, setup: withDayparts([{ id: 'x', name: 'X', starts: '07:00', ends: '09:00', items: ['Nope'] }]), projectUrl: null }))
      .toThrow(SetupError);
  });
});

describe('a new database set up with dayparts', () => {
  let db: Db;
  const setup = withDayparts(DAYPARTS);

  beforeAll(async () => {
    db = await newProjectDatabase();
    await provision(db, pack, setup);
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('has the dayparts with fixed ids, their dishes, and the feature on', async () => {
    const { rows } = await db.query<{ id: string; name: string; name_bs: string | null; days: number[] | null; starts_at: string; ends_at: string; dishes: string[] }>(
      `SELECT d.id, d.name, d.name_bs, d.days_of_week AS days, d.starts_at::text, d.ends_at::text,
              ARRAY(SELECT mi.name FROM public.menu_item_dayparts l JOIN public.menu_items mi ON mi.id = l.menu_item_id
                     WHERE l.daypart_id = d.id ORDER BY mi.name) AS dishes
         FROM public.menu_dayparts d WHERE d.venue_id = $1 ORDER BY d.starts_at`, [VENUE.dbId]);
    expect(rows).toEqual([
      { id: nameId(pack.id, 'zelena-basta', 'daypart', 'grill-hours'), name: 'Grill', name_bs: 'Roštilj', days: null, starts_at: '11:00:00', ends_at: '22:00:00', dishes: ['Chicken Skewers', 'Ćevapi (10 pieces)'] },
      { id: nameId(pack.id, 'zelena-basta', 'daypart', 'late'), name: 'Late', name_bs: null, days: [5, 6], starts_at: '22:00:00', ends_at: '02:00:00', dishes: ['Veal Pljeskavica'] },
    ]);
    const { rows: flag } = await db.query(`SELECT enabled FROM public.venue_features WHERE venue_id = $1 AND feature = 'dayparts'`, [VENUE.dbId]);
    expect(flag).toEqual([{ enabled: true }]);
  });

  it('changes nothing when run again', async () => {
    const before = await everything(db);
    await provision(db, pack, setup);
    expect(await everything(db)).toEqual(before);
  });

  it('keeps a guest from ordering a grill dish before 11:00', async () => {
    await db.query(`SELECT set_config('tirumi.now', '2026-12-04 09:00 Europe/Sarajevo', false)`);
    const { rows } = await asGuest(db, VENUE.slug, () => db.query<{ name: string; ok: boolean }>(
      `SELECT name, public.menu_item_orderable(mi) AS ok FROM public.menu_items mi WHERE name IN ('Ćevapi (10 pieces)', 'Fries') ORDER BY name`));
    expect(rows).toEqual([{ name: 'Fries', ok: true }, { name: 'Ćevapi (10 pieces)', ok: false }]);
    await db.query(`SELECT set_config('tirumi.now', '', false)`);
  });
});

describe('a pack without dayparts', () => {
  it('does not switch the dayparts feature on, and provisioning never switches stock_86 on', async () => {
    const db = await newProjectDatabase();
    try {
      await provision(db, pack, { ...fixtureSetupFull, venues: { 'zelena-basta': fixtureSetupFull.venues['zelena-basta'] } });
      const { rows } = await db.query<{ feature: string; enabled: boolean }>(`SELECT feature, enabled FROM public.venue_features WHERE venue_id = $1`, [VENUE.dbId]);
      expect(rows.filter((r) => r.feature === 'dayparts' || r.feature === 'stock_86')).toEqual([]);
      expect((await db.query(`SELECT count(*)::int AS n FROM public.menu_dayparts`)).rows).toEqual([{ n: 0 }]);
    } finally {
      await db.close();
    }
  }, 120_000);
});
