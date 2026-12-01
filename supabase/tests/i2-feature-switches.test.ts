/**
 * @vitest-environment node
 *
 * Feature switches (supabase/migrations/20261217000200_feature_switches.sql):
 * admin_get_features() and admin_set_feature(), who may call them, the locked
 * features, the audit row, idempotent replay and conflict, B's two features
 * that are on without a row, and that switching 'dayparts' and 'stock_86'
 * really changes what menu_item_orderable() and guest_place_order() allow.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import {
  CAKE, EGGS, MANAGER, OTHER_MANAGER, OTHER_VENUE, VENUE, WAITER, as, audits, key, order, orderable, seedMenuTime, type Db,
} from './d-harness';

let db: Db;

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await seedMenuTime(db);
  // seedMenuTime switches dayparts and stock on; these tests start from a restaurant with nothing switched.
  await db.exec(`DELETE FROM public.venue_features; SELECT set_config('request.headers', '', false);
                 UPDATE public.restaurant_settings SET fiscal_jurisdiction = 'ba-fbih';`);
});

interface FeatureRow {
  feature: string; enabled: boolean; default_on: boolean; locked: boolean; locked_reason: string | null; locked_note: string | null;
  needs: string[]; in_use: boolean; usage: Record<string, number>; updated_at: string | null; changed?: boolean; replayed?: boolean;
}

const setFeature = (who: string | null, feature: string | null, enabled: boolean | null, k = key()) =>
  as<FeatureRow>(db, who, `SELECT public.admin_set_feature($1, $2, $3) AS r`, [feature, enabled, k]);
const getFeatures = (who: string | null) =>
  as<{ venue_id: string; jurisdiction: string; features: FeatureRow[] }>(db, who, `SELECT public.admin_get_features() AS r`);
const row = async (feature: string) => (await getFeatures(MANAGER)).data!.features.find((f) => f.feature === feature);
const stored = async (venue: string, feature: string) =>
  (await db.query<{ enabled: boolean; updated_by: string | null }>(
    `SELECT enabled, updated_by FROM public.venue_features WHERE venue_id = $1 AND feature = $2`, [venue, feature])).rows[0] ?? null;
/** The restaurant the app names in its x-venue header (an id; the test database's slugs are venue-1 and venue-2). */
const header = (venue: string | null) =>
  db.query(`SELECT set_config('request.headers', $1, false)`, [venue ? JSON.stringify({ 'x-venue': venue }) : '']);

describe('admin_set_feature', () => {
  it('switches a feature on for the restaurant, audits it with the key, and answers with the row', async () => {
    const k = key();
    const { data, error } = await setFeature(MANAGER, 'stock_86', true, k);
    expect(error).toBeNull();
    expect(data).toMatchObject({ feature: 'stock_86', enabled: true, locked: false, changed: true });
    expect(await stored(VENUE, 'stock_86')).toEqual({ enabled: true, updated_by: MANAGER });
    expect(await stored(OTHER_VENUE, 'stock_86')).toBeNull();

    const audit = await audits(db, 'feature.toggled');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: VENUE, correlation_id: k, actor_user_id: MANAGER, venue_id: VENUE });
    const full = (await db.query<{ entity_type: string; before_state: unknown; after_state: unknown }>(
      `SELECT entity_type, before_state, after_state FROM public.audit_log WHERE action = 'feature.toggled'`)).rows[0];
    // The feature and the two states: nothing else (no names, numbers or addresses).
    expect(full).toEqual({
      entity_type: 'venue_feature',
      before_state: { feature: 'stock_86', enabled: false },
      after_state: { feature: 'stock_86', enabled: true },
    });
  });

  it('switching to the state it already has writes the row but no audit entry', async () => {
    expect((await setFeature(MANAGER, 'till', false)).data).toMatchObject({ enabled: false, changed: false });
    expect(await stored(VENUE, 'till')).toMatchObject({ enabled: false });
    expect(await audits(db, 'feature.toggled')).toHaveLength(0);
  });

  it('replays the first answer for the same key, and refuses the same key with another request', async () => {
    const k = key();
    expect((await setFeature(MANAGER, 'dayparts', true, k)).data).toMatchObject({ enabled: true, changed: true });
    const again = await setFeature(MANAGER, 'dayparts', true, k);
    expect(again.error).toBeNull();
    expect(again.data).toMatchObject({ enabled: true, changed: true, replayed: true });
    expect((await setFeature(MANAGER, 'dayparts', false, k)).error?.message).toBe('idempotency_conflict');
    expect((await setFeature(MANAGER, 'stock_86', true, k)).error?.message).toBe('idempotency_conflict');
    expect(await stored(VENUE, 'dayparts')).toMatchObject({ enabled: true });
    expect(await audits(db, 'feature.toggled')).toHaveLength(1);
  });

  it('is for an admin of this restaurant only: waiter, guest and the other restaurant\'s admin are refused', async () => {
    expect((await setFeature(WAITER, 'stock_86', true)).error?.message).toMatch(/Only a manager of this restaurant/);
    expect((await setFeature(null, 'stock_86', true)).error?.message).toMatch(/Sign in first/);
    expect(await stored(VENUE, 'stock_86')).toBeNull();

    // The other restaurant's admin naming this restaurant: the request is answered for their own one, never this one.
    await header(VENUE);
    expect((await setFeature(OTHER_MANAGER, 'stock_86', true)).error).toBeNull();
    expect(await stored(VENUE, 'stock_86')).toBeNull();
    expect(await stored(OTHER_VENUE, 'stock_86')).toMatchObject({ enabled: true });
    // A request already bound to this restaurant is refused outright.
    await header(null);
    const bound = await as(db, OTHER_MANAGER,
      `SELECT set_config('tirumi.venue', '${VENUE}', true), public.admin_set_feature('dayparts', true, '${key()}') AS r`);
    expect(bound.error?.message).toMatch(/Only a manager of this restaurant/);
    expect(await stored(VENUE, 'dayparts')).toBeNull();

    await db.exec('SET ROLE anon');
    try {
      await expect(db.query(`SELECT public.admin_set_feature('stock_86', true, 'anon-key-0001')`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`SELECT public.admin_get_features()`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`SELECT public.feature_switch_state('${VENUE}', 'stock_86')`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
    await db.exec('SET ROLE authenticated');
    try {
      await expect(db.query(`SELECT public.feature_effective('${VENUE}', 'stock_86')`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
  });

  it('refuses unknown names, and the features that switch nothing', async () => {
    for (const name of ['nope', 'modifiers', 'crm.viber', '', null]) {
      const { error } = await setFeature(MANAGER, name, true);
      expect(error?.message, String(name)).toMatch(/Unknown feature/);
      expect(error?.code).toBe('22023');
    }
    expect((await setFeature(MANAGER, 'stock_86', null)).error?.message).toMatch(/on or off/);
    expect((await db.query(`SELECT count(*)::int AS n FROM public.venue_features`)).rows[0]).toEqual({ n: 0 });
  });

  it('never switches a locked feature, whatever the client sends', async () => {
    for (const name of ['card_tips', 'fiscal.hr', 'fiscal.rs_esir', 'fiscal.ba_srp_ofs', 'fiscal.ba_fbih_tring']) {
      for (const on of [true, false]) {
        const { error } = await setFeature(MANAGER, name, on);
        expect(error?.message, name).toMatch(/managed by tirumi, not by the restaurant/);
        expect(error?.code).toBe('42501');
      }
    }
    // Even after the platform switched one on, the admin cannot switch it off.
    await db.exec(`UPDATE public.restaurant_settings SET fiscal_jurisdiction = 'hr' WHERE venue_id = '${VENUE}';
                   INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'card_tips', true);`);
    expect((await setFeature(MANAGER, 'card_tips', false)).error?.message).toMatch(/managed by tirumi/);
    expect(await stored(VENUE, 'card_tips')).toMatchObject({ enabled: true });
    expect(await audits(db, 'feature.toggled')).toHaveLength(0);
  });
});

describe('admin_get_features', () => {
  it('lists the switchable features in order, then card tips and the fiscal link of the restaurant\'s country', async () => {
    const { data, error } = await getFeatures(MANAGER);
    expect(error).toBeNull();
    expect(data!.venue_id).toBe(VENUE);
    expect(data!.jurisdiction).toBe('ba-fbih');
    expect(data!.features.map((f) => f.feature)).toEqual([
      'waiter_ordering', 'shared_cart', 'pickup', 'delivery', 'courses', 'waitlist', 'dayparts', 'stock_86', 'till', 'crm', 'crm.whatsapp', 'crm.email',
      'loyalty', 'discount_codes', 'connector.pos_api', 'card_tips', 'fiscal.ba_fbih_tring',
    ]);
    const tips = data!.features.find((f) => f.feature === 'card_tips')!;
    expect(tips).toMatchObject({ locked: true, locked_reason: 'legal_opinion', enabled: false });
    expect(tips.locked_note).toMatch(/written opinion from the tax administration/);
    expect(data!.features.find((f) => f.feature === 'fiscal.ba_fbih_tring')).toMatchObject({ locked: true, locked_reason: 'legal_opinion' });
    expect(data!.features.filter((f) => !f.locked).every((f) => f.locked_reason === null && f.locked_note === null)).toBe(true);

    await db.exec(`UPDATE public.restaurant_settings SET fiscal_jurisdiction = 'hr' WHERE venue_id = '${VENUE}'`);
    const hr = (await getFeatures(MANAGER)).data!.features;
    expect(hr.slice(-2).map((f) => [f.feature, f.locked_reason])).toEqual([['card_tips', 'platform'], ['fiscal.hr', 'platform']]);
    await db.exec(`UPDATE public.restaurant_settings SET fiscal_jurisdiction = 'ba-brcko' WHERE venue_id = '${VENUE}'`);
    expect((await getFeatures(MANAGER)).data!.features.at(-1)!.feature).toBe('card_tips');
  });

  it('reads B\'s two features as on without a row, and as off once switched off; the rest as off', async () => {
    expect(await row('waiter_ordering')).toMatchObject({ enabled: true, default_on: true });
    expect(await row('shared_cart')).toMatchObject({ enabled: true, default_on: true });
    expect(await row('stock_86')).toMatchObject({ enabled: false, default_on: false });

    // Switching an on-by-default feature "on" changes nothing and is not audited.
    expect((await setFeature(MANAGER, 'waiter_ordering', true)).data).toMatchObject({ enabled: true, changed: false });
    expect(await audits(db, 'feature.toggled')).toHaveLength(0);

    const k = key();
    expect((await setFeature(MANAGER, 'waiter_ordering', false, k)).data).toMatchObject({ enabled: false, changed: true });
    expect((await audits(db, 'feature.toggled'))[0]).toMatchObject({ correlation_id: k });
    expect(await row('waiter_ordering')).toMatchObject({ enabled: false });
    // B's own check now refuses a waiter's order.
    const open = await as(db, WAITER, `SELECT public.staff_open_check('dddddddd-0000-0000-0000-000000000001', 2, '${key()}') AS r`);
    expect(open.error?.message).toBe('Waiter ordering is switched off');
    await setFeature(MANAGER, 'waiter_ordering', true);
    const reopened = await as(db, WAITER, `SELECT public.staff_open_check('dddddddd-0000-0000-0000-000000000001', 2, '${key()}') AS r`);
    expect(reopened.error?.message ?? '').not.toMatch(/switched off/);
  });

  it('says what a feature needs first, and whether it is in use', async () => {
    expect(await row('stock_86')).toMatchObject({ needs: ['stock_count'], in_use: false, usage: { counted: 0, at_zero: 0, held_off: 0 } });
    expect(await row('dayparts')).toMatchObject({ needs: ['menu_time'], in_use: false });
    expect((await row('crm.whatsapp'))!.needs).toEqual(['guest_list', 'whatsapp_number', 'live_sender']);
    expect((await row('crm.email'))!.needs).toEqual(['guest_list', 'live_sender']);
    expect((await row('loyalty'))!.needs).toEqual(['guest_list', 'stamp_card']);
    expect((await row('discount_codes'))!.needs).toEqual(['code']);
    expect((await row('connector.pos_api'))!.needs).toEqual(['connection']);

    await db.exec(`INSERT INTO public.menu_item_stock(menu_item_id, venue_id, remaining) VALUES ('${CAKE}', '${VENUE}', 0)`);
    expect(await row('stock_86')).toMatchObject({ needs: [], in_use: false, usage: { counted: 1, at_zero: 1, held_off: 0 } });
    await setFeature(MANAGER, 'stock_86', true);
    expect(await row('stock_86')).toMatchObject({ enabled: true, in_use: true });

    await setFeature(MANAGER, 'crm', true);
    expect((await row('crm.email'))!.needs).toEqual(['live_sender']);

    // Waiters only read their own restaurant's switches through the table; the list is the admin's.
    expect((await getFeatures(WAITER)).error?.message).toMatch(/Only a manager of this restaurant/);
    expect((await getFeatures(null)).error?.message).toMatch(/Sign in first/);
  });
});

describe('what the switches change for guests', () => {
  it('menu times limit their dishes only once "dayparts" is switched on', async () => {
    const saved = await as(db, MANAGER, `SELECT public.admin_save_daypart($1::jsonb, $2) AS r`,
      [JSON.stringify({ name: 'Breakfast', starts_at: '07:00', ends_at: '11:30', item_ids: [EGGS] }), key()]);
    expect(saved.error).toBeNull();
    // Friday 12:00: breakfast is over, but menu times are off.
    expect(await orderable(db, EGGS)).toBe(true);

    await setFeature(MANAGER, 'dayparts', true);
    expect(await orderable(db, EGGS)).toBe(false);
    expect((await order(db, [{ menu_item_id: EGGS }])).error?.message).toBe('Unavailable: Turkish Eggs');

    await setFeature(MANAGER, 'dayparts', false);
    expect(await orderable(db, EGGS)).toBe(true);
    expect((await order(db, [{ menu_item_id: EGGS }])).error).toBeNull();
  });

  it('a dish counted at 0 is sold out only once "stock_86" is switched on', async () => {
    await db.exec(`INSERT INTO public.menu_item_stock(menu_item_id, venue_id, remaining) VALUES ('${CAKE}', '${VENUE}', 0)`);
    expect(await orderable(db, CAKE)).toBe(true);

    await setFeature(MANAGER, 'stock_86', true);
    expect(await orderable(db, CAKE)).toBe(false);
    expect((await order(db, [{ menu_item_id: CAKE }])).error?.message).toBe('Unavailable: Lava Cake');

    await setFeature(MANAGER, 'stock_86', false);
    expect(await orderable(db, CAKE)).toBe(true);
    expect((await order(db, [{ menu_item_id: CAKE }])).error).toBeNull();
  });
});
