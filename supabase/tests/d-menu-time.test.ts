/**
 * @vitest-environment node
 *
 * Phase 1, workstream D: dayparts, the daily menu and "sold out until"
 * (supabase/migrations/20261206000100_d_menu_time.sql), on PGlite with every
 * migration applied. The clock is tirumi.now (public.menu_time_now()).
 * Stock is in d-stock.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import {
  BURGER, EGGS, MANAGER, OTHER_DISH, OTHER_MANAGER, OTHER_WAITER, SOUP, STEW, VENUE, WAITER,
  as, at, audits, events, key, order, orderable, seedMenuTime, type Db,
} from './d-harness';

let db: Db;

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(() => seedMenuTime(db));

type Daypart = { id: string; name: string; item_ids: string[]; starts_at: string; ends_at: string; days_of_week: number[] | null; replayed?: boolean };

const saveDaypart = (who: string | null, daypart: Record<string, unknown>, k = key()) =>
  as<Daypart>(db, who, `SELECT public.admin_save_daypart($1::jsonb, $2) AS r`, [JSON.stringify(daypart), k]);

const BREAKFAST = { name: 'Breakfast', name_bs: 'Doručak', name_ar: 'الفطور', starts_at: '07:00', ends_at: '11:30', item_ids: [EGGS] };
const LUNCH = { name: 'Lunch', name_bs: 'Ručak', name_ar: 'الغداء', starts_at: '11:30', ends_at: '16:00', item_ids: [SOUP] };

describe('dayparts', () => {
  it('an item outside its daypart is refused by guest_place_order, with the menu\'s sold-out error', async () => {
    expect((await saveDaypart(MANAGER, BREAKFAST)).error).toBeNull();
    await at(db, '2026-12-04 12:00');
    const refused = await order(db, [{ menu_item_id: EGGS }, { menu_item_id: BURGER }]);
    expect(refused.error?.message).toBe('Unavailable: Turkish Eggs');
    expect(refused.error?.code).toBe('P0002'); // no_data_found
    expect(JSON.parse(refused.error?.detail ?? '[]')).toEqual([EGGS]);

    await at(db, '2026-12-04 08:15');
    expect((await order(db, [{ menu_item_id: EGGS }])).error).toBeNull();
    // 11:30 is the end: the daypart runs up to, not including, it.
    await at(db, '2026-12-04 11:30');
    expect(await orderable(db, EGGS)).toBe(false);
    expect(await orderable(db, BURGER)).toBe(true); // no daypart: always on
  });

  it('applies only where the venue has the dayparts feature on', async () => {
    await saveDaypart(MANAGER, BREAKFAST);
    await at(db, '2026-12-04 20:00');
    expect(await orderable(db, EGGS)).toBe(false);
    await db.exec(`UPDATE public.venue_features SET enabled = false WHERE feature = 'dayparts'`);
    expect(await orderable(db, EGGS)).toBe(true);
  });

  it('crosses midnight, and the night belongs to the day it started on', async () => {
    // Friday only, 22:00 to 02:00.
    await saveDaypart(MANAGER, { name: 'Late', starts_at: '22:00', ends_at: '02:00', days_of_week: [5], item_ids: [SOUP] });
    const cases: [string, boolean][] = [
      ['2026-12-04 21:59', false], ['2026-12-04 22:00', true], ['2026-12-04 23:30', true],
      ['2026-12-05 01:30', true], ['2026-12-05 02:00', false], ['2026-12-05 23:00', false],
      ['2026-12-04 01:30', false], // Friday 01:30 is Thursday night's
    ];
    for (const [when, expected] of cases) {
      await at(db, when);
      expect([when, await orderable(db, SOUP)]).toEqual([when, expected]);
    }
  });

  it('keeps to its days of the week (1 = Monday … 7 = Sunday)', async () => {
    await saveDaypart(MANAGER, { ...LUNCH, days_of_week: [1, 2, 3, 4, 5] });
    await at(db, '2026-12-04 13:00'); // Friday
    expect(await orderable(db, SOUP)).toBe(true);
    await at(db, '2026-12-05 13:00'); // Saturday
    expect(await orderable(db, SOUP)).toBe(false);
    await at(db, '2026-12-07 13:00'); // Monday
    expect(await orderable(db, SOUP)).toBe(true);
  });

  it('an item in two dayparts is on in either and off between them', async () => {
    await saveDaypart(MANAGER, { ...BREAKFAST, item_ids: [EGGS, SOUP] });
    await saveDaypart(MANAGER, { name: 'Dinner', starts_at: '18:00', ends_at: '23:00', item_ids: [SOUP] });
    for (const [when, expected] of [['2026-12-04 08:00', true], ['2026-12-04 14:00', false], ['2026-12-04 19:00', true]] as const) {
      await at(db, when);
      expect([when, await orderable(db, SOUP)]).toEqual([when, expected]);
    }
  });

  it('ignores an inactive daypart, and the old available_from/available_to still work', async () => {
    const saved = await saveDaypart(MANAGER, BREAKFAST);
    await at(db, '2026-12-04 15:00');
    expect(await orderable(db, EGGS)).toBe(false);
    await saveDaypart(MANAGER, { ...BREAKFAST, id: saved.data!.id, is_active: false });
    expect(await orderable(db, EGGS)).toBe(true);

    await db.exec(`UPDATE public.menu_items SET available_from = '16:00', available_to = '22:00' WHERE id = '${BURGER}'`);
    expect(await orderable(db, BURGER)).toBe(false);
    await at(db, '2026-12-04 17:00');
    expect(await orderable(db, BURGER)).toBe(true);
  });

  it('tells the guest menu which dayparts run, when each next starts, and "from" for its dishes', async () => {
    await saveDaypart(MANAGER, BREAKFAST);
    await saveDaypart(MANAGER, LUNCH);
    await at(db, '2026-12-04 12:00');
    const { data } = await as<{
      dayparts_enabled: boolean; business_day: string;
      dayparts: { name: string; on_now: boolean; next_starts_at: string | null; current_ends_at: string | null; item_ids: string[] }[];
      items: { menu_item_id: string; orderable: boolean; reason: string | null; available_from: string | null }[];
    }>(db, null, `SELECT public.guest_get_menu_time() AS r`);
    expect(data!.dayparts_enabled).toBe(true);
    expect(data!.business_day).toBe('2026-12-04');
    const byName = Object.fromEntries(data!.dayparts.map((d) => [d.name, d]));
    expect(byName.Lunch.on_now).toBe(true);
    expect(new Date(byName.Lunch.current_ends_at!).toISOString()).toBe('2026-12-04T15:00:00.000Z');
    expect(byName.Breakfast.on_now).toBe(false);
    expect(new Date(byName.Breakfast.next_starts_at!).toISOString()).toBe('2026-12-05T06:00:00.000Z');
    expect(byName.Breakfast.item_ids).toEqual([EGGS]);

    const eggs = data!.items.find((i) => i.menu_item_id === EGGS)!;
    expect(eggs).toMatchObject({ orderable: false, reason: 'daypart' });
    expect(new Date(eggs.available_from!).toISOString()).toBe('2026-12-05T06:00:00.000Z');
    expect(data!.items.find((i) => i.menu_item_id === SOUP)).toMatchObject({ orderable: true, reason: null });
    expect(data!.items.find((i) => i.menu_item_id === BURGER)).toBeUndefined();
  });
});

describe('admin_save_daypart / admin_delete_daypart', () => {
  it('saves, audits "daypart.saved", and emits menu.changed and the dishes it switched', async () => {
    await at(db, '2026-12-04 12:00');
    const k = key();
    const { data, error } = await saveDaypart(MANAGER, { ...BREAKFAST, days_of_week: [6, 7, 6] }, k);
    expect(error).toBeNull();
    expect(data).toMatchObject({ name: 'Breakfast', starts_at: '07:00', ends_at: '11:30', days_of_week: [6, 7], item_ids: [EGGS] });

    const audit = await audits(db, 'daypart.saved');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: data!.id, correlation_id: k, actor_user_id: MANAGER, venue_id: VENUE });
    expect((await events(db, 'menu.changed')).map((e) => [e.payload, e.idempotency_key])).toEqual([[{ menu_item_ids: [EGGS] }, k]]);
    // Eggs were orderable at noon and are not any more.
    expect((await events(db, 'item.availability_changed')).map((e) => e.payload))
      .toEqual([{ menu_item_id: EGGS, available: false, until: null, reason: 'daypart' }]);
  });

  it('is for the restaurant\'s managers only', async () => {
    expect((await saveDaypart(WAITER, BREAKFAST)).error?.message).toMatch(/Only a manager/);
    expect((await saveDaypart(null, BREAKFAST)).error?.message).toMatch(/Only a manager/);
    // Another restaurant's manager: not this restaurant's dishes, not its dayparts.
    expect((await saveDaypart(OTHER_MANAGER, BREAKFAST)).error?.message).toMatch(/not on this restaurant's menu/);
    const mine = await saveDaypart(MANAGER, BREAKFAST);
    expect((await saveDaypart(OTHER_MANAGER, { ...BREAKFAST, id: mine.data!.id, item_ids: [] })).error?.message)
      .toMatch(/Only a manager|do not work/);
    expect((await saveDaypart(MANAGER, { ...BREAKFAST, item_ids: [OTHER_DISH] })).error?.message).toMatch(/not on this restaurant's menu/);
    // The anon role cannot even call it.
    await db.exec('SET ROLE anon');
    try {
      await expect(db.query(`SELECT public.admin_save_daypart('{}'::jsonb, 'anon-key-0001')`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
  });

  it('replays the same key and refuses it for another request', async () => {
    const k = key();
    const first = await saveDaypart(MANAGER, BREAKFAST, k);
    const again = await saveDaypart(MANAGER, BREAKFAST, k);
    expect(again.data).toMatchObject({ id: first.data!.id, replayed: true });
    expect((await db.query(`SELECT count(*)::int AS n FROM public.menu_dayparts`)).rows[0]).toEqual({ n: 1 });
    expect(await audits(db, 'daypart.saved')).toHaveLength(1);
    expect((await saveDaypart(MANAGER, { ...BREAKFAST, name: 'Brunch' }, k)).error?.message).toBe('idempotency_conflict');
  });

  it('checks what it is given', async () => {
    expect((await saveDaypart(MANAGER, { ...BREAKFAST, name: ' ' })).error?.message).toMatch(/name/);
    expect((await saveDaypart(MANAGER, { ...BREAKFAST, starts_at: '25:00' })).error?.message).toMatch(/times like 07:00/);
    expect((await saveDaypart(MANAGER, { ...BREAKFAST, days_of_week: [0] })).error?.message).toMatch(/1 \(Monday\) to 7/);
  });

  it('deletes: the dishes are on all day again', async () => {
    const saved = await saveDaypart(MANAGER, BREAKFAST);
    await at(db, '2026-12-04 15:00');
    expect(await orderable(db, EGGS)).toBe(false);
    const k = key();
    expect((await as(db, WAITER, `SELECT public.admin_delete_daypart($1, $2) AS r`, [saved.data!.id, key()])).error?.message).toMatch(/Only a manager/);
    const { data } = await as(db, MANAGER, `SELECT public.admin_delete_daypart($1, $2) AS r`, [saved.data!.id, k]);
    expect(data).toEqual({ id: saved.data!.id, deleted: true });
    expect(await orderable(db, EGGS)).toBe(true);
    expect(await audits(db, 'daypart.deleted')).toHaveLength(1);
    expect((await as(db, MANAGER, `SELECT public.admin_delete_daypart($1, $2) AS r`, [saved.data!.id, k])).data)
      .toMatchObject({ deleted: true, replayed: true });
  });
});

describe('the daily menu', () => {
  const saveMenu = (who: string | null, menu: Record<string, unknown>, fn = 'admin_save_daily_menu', k = key()) =>
    as<Record<string, unknown>>(db, who, `SELECT public.${fn}($1::jsonb, $2) AS r`, [JSON.stringify(menu), k]);
  const MENU = {
    day: '2026-12-04', title: 'Daily menu', title_bs: 'Dnevni meni', note: 'Soup, main and salad',
    note_bs: 'Juha, glavno jelo i salata', note_ar: 'شوربة وطبق رئيسي وسلطة',
    entries: [{ menu_item_id: STEW, price_override_minor: 990, sort_order: 1 }, { menu_item_id: SOUP, sort_order: 2 }],
  };

  it('makes a dish orderable today only, and shows guests the price they are charged', async () => {
    // A dish on no regular day: only through a daily menu.
    await saveDaypart(MANAGER, { name: 'Daily menu only', starts_at: '00:00', ends_at: '00:00', days_of_week: [], item_ids: [STEW] });
    await at(db, '2026-12-04 13:00');
    expect(await orderable(db, STEW)).toBe(false);

    const saved = await saveMenu(MANAGER, MENU);
    expect(saved.data).toMatchObject({ published: false, day: '2026-12-04' });
    expect(await orderable(db, STEW)).toBe(false); // not published yet
    const guestBefore = await as<{ daily_menu: unknown }>(db, null, `SELECT public.guest_get_menu_time() AS r`);
    expect(guestBefore.data!.daily_menu).toBeNull();

    const k = key();
    const published = await saveMenu(MANAGER, { day: '2026-12-04' }, 'admin_publish_daily_menu', k);
    expect(published.error).toBeNull();
    expect(published.data).toMatchObject({ published: true });
    // The restaurant sees its override; the entries were kept.
    expect((published.data!.entries as { menu_item_id: string; price_override_minor: number | null }[])
      .map((e) => [e.menu_item_id, e.price_override_minor])).toEqual([[STEW, 990], [SOUP, null]]);
    expect(await orderable(db, STEW)).toBe(true);
    expect((await order(db, [{ menu_item_id: STEW }])).error).toBeNull();

    // Guests: the price the server charges, which is the price for the day (9.90) since
    // 20261217000100_daily_menu_price.sql, with the menu price beside it; never the staff key.
    const guest = await as<{ daily_menu: { title_bs: string; entries: Record<string, unknown>[] } }>(db, null, `SELECT public.guest_get_menu_time() AS r`);
    expect(guest.data!.daily_menu.title_bs).toBe('Dnevni meni');
    expect(guest.data!.daily_menu).toMatchObject({ note: 'Soup, main and salad', note_bs: 'Juha, glavno jelo i salata', note_ar: 'شوربة وطبق رئيسي وسلطة' });
    expect(guest.data!.daily_menu.entries[0]).toMatchObject({ menu_item_id: STEW, price_minor: 990, regular_price_minor: 1200 });
    expect(guest.data!.daily_menu.entries[0]).not.toHaveProperty('price_override_minor');
    const { rows } = await db.query<{ total: string }>(`SELECT total::text FROM public.orders`);
    expect(rows[0].total).toBe('9.90');

    // The website's read, by slug.
    const site = await as<{ entries: { name: string }[] }>(db, null, `SELECT public.public_get_daily_menu('venue-1') AS r`);
    expect(site.data!.entries.map((e) => e.name)).toEqual(['Bosnian Pot', 'Lentil Soup']);
    expect(site.data).toMatchObject({ note_bs: 'Juha, glavno jelo i salata', note_ar: 'شوربة وطبق رئيسي وسلطة' });
    expect((await as(db, null, `SELECT public.public_get_daily_menu('venue-1', '2026-12-05') AS r`)).data).toBeNull();

    // Tomorrow it is not on.
    await at(db, '2026-12-05 13:00');
    expect(await orderable(db, STEW)).toBe(false);
    // ...but at 02:00 on the 5th it is still the 4th's business day.
    await at(db, '2026-12-05 02:00');
    expect(await orderable(db, STEW)).toBe(true);

    expect((await audits(db, 'daily_menu.published')).map((a) => a.correlation_id)).toEqual([k]);
    expect((await events(db, 'menu.changed')).at(-1)!.payload).toEqual({ menu_item_ids: [SOUP, STEW].sort() });
  });

  it('keeps the note in three languages: a change to one leaves the others; a blank one clears it', async () => {
    await saveMenu(MANAGER, { ...MENU, published: true });
    const kept = await saveMenu(MANAGER, { day: '2026-12-04', note_bs: 'Nova napomena' });
    expect(kept.data).toMatchObject({ note: 'Soup, main and salad', note_bs: 'Nova napomena', note_ar: 'شوربة وطبق رئيسي وسلطة' });
    const cleared = await saveMenu(MANAGER, { day: '2026-12-04', note_ar: '   ' });
    expect(cleared.data).toMatchObject({ note_ar: null, note_bs: 'Nova napomena' });
    expect((await saveMenu(MANAGER, { day: '2026-12-04', note_bs: 'x'.repeat(501) })).error?.message).toMatch(/note|check/i);
  });

  it('is written by managers only, idempotently', async () => {
    expect((await saveMenu(WAITER, MENU)).error?.message).toMatch(/Only a manager/);
    expect((await saveMenu(OTHER_MANAGER, MENU)).error?.message).toMatch(/not on this restaurant's menu/);
    expect((await saveMenu(MANAGER, { ...MENU, entries: [{ menu_item_id: OTHER_DISH }] })).error?.message).toMatch(/not on this restaurant's menu/);
    const k = key();
    const first = await saveMenu(MANAGER, MENU, 'admin_save_daily_menu', k);
    expect((await saveMenu(MANAGER, MENU, 'admin_save_daily_menu', k)).data).toMatchObject({ id: first.data!.id, replayed: true });
    expect((await saveMenu(MANAGER, { ...MENU, title: 'Other' }, 'admin_save_daily_menu', k)).error?.message).toBe('idempotency_conflict');
    expect(await audits(db, 'daily_menu.saved')).toHaveLength(1);
  });

  it('is not readable as a table by guests (only through the functions)', async () => {
    await saveMenu(MANAGER, { ...MENU, published: true });
    await db.exec('SET ROLE anon');
    try {
      await expect(db.query(`SELECT * FROM public.daily_menu_entries`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`SELECT * FROM public.menu_item_stock`)).rejects.toThrow(/permission denied/);
      const { rows } = await db.query(`SELECT * FROM public.menu_dayparts`);
      expect(rows).toEqual([]);
    } finally { await db.exec('RESET ROLE'); }
  });
});

describe('sold out until (staff_set_item_availability)', () => {
  const set = (who: string | null, item: string, until: string, k = key()) =>
    as<{ available: boolean; until: string | null; reason: string; orderable: boolean; replayed?: boolean }>(
      db, who, `SELECT public.staff_set_item_availability($1, $2, $3) AS r`, [item, until, k]);
  const iso = (v: string | null) => (v ? new Date(v).toISOString() : v);

  it('"service" ends with the daypart that is running, else with the business day', async () => {
    await saveDaypart(MANAGER, LUNCH);
    await at(db, '2026-12-04 13:00');
    // The soup's own daypart: lunch ends at 16:00.
    expect(iso((await set(WAITER, SOUP, 'service')).data!.until)).toBe('2026-12-04T15:00:00.000Z');
    // The burger has no daypart: the venue's running one (lunch) ends at 16:00.
    expect(iso((await set(WAITER, BURGER, 'service')).data!.until)).toBe('2026-12-04T15:00:00.000Z');
    await at(db, '2026-12-04 20:00');
    // Nothing running: the end of the business day, 05:00 tomorrow.
    expect(iso((await set(WAITER, BURGER, 'service')).data!.until)).toBe('2026-12-05T04:00:00.000Z');
  });

  it('"day", "tomorrow", and it comes back by itself', async () => {
    await at(db, '2026-12-04 20:00');
    const day = await set(WAITER, BURGER, 'day');
    expect(day.data).toMatchObject({ available: false, reason: 'manual', orderable: false });
    expect(iso(day.data!.until)).toBe('2026-12-05T04:00:00.000Z');
    expect((await order(db, [{ menu_item_id: BURGER }])).error?.message).toBe('Unavailable: House Burger');
    await at(db, '2026-12-05 05:00');
    expect(await orderable(db, BURGER)).toBe(true);

    await at(db, '2026-12-04 20:00');
    expect(iso((await set(WAITER, BURGER, 'tomorrow')).data!.until)).toBe('2026-12-06T04:00:00.000Z');
    await at(db, '2026-12-05 20:00');
    expect(await orderable(db, BURGER)).toBe(false);
    await at(db, '2026-12-06 05:00');
    expect(await orderable(db, BURGER)).toBe(true);
  });

  it('"manual" holds until switched "on"; audit and event each time', async () => {
    const k = key();
    expect((await set(WAITER, BURGER, 'manual', k)).data).toMatchObject({ available: false, until: null, orderable: false });
    await at(db, '2026-12-10 12:00');
    expect(await orderable(db, BURGER)).toBe(false);
    expect((await set(WAITER, BURGER, 'on')).data).toMatchObject({ available: true, until: null, orderable: true });
    const ev = await events(db, 'item.availability_changed');
    expect(ev.map((e) => [e.payload.available, e.payload.reason])).toEqual([[false, 'manual'], [true, 'manual']]);
    expect(ev[0].idempotency_key).toBe(k);
    const audit = await audits(db, 'menu_item.availability_set');
    expect(audit.map((a) => a.actor_user_id)).toEqual([WAITER, WAITER]);
    expect(audit[0].correlation_id).toBe(k);
  });

  it('staff of the restaurant only; replay and conflict', async () => {
    expect((await set(null, BURGER, 'day')).error?.message).toMatch(/Sign in first/);
    expect((await set(OTHER_WAITER, BURGER, 'day')).error?.message).toMatch(/do not work at this restaurant/);
    expect((await set(WAITER, OTHER_DISH, 'day')).error?.message).toMatch(/do not work at this restaurant/);
    expect((await set(WAITER, BURGER, 'later')).error?.message).toMatch(/service, day, tomorrow, manual or on/);
    const k = key();
    await set(WAITER, BURGER, 'day', k);
    expect((await set(WAITER, BURGER, 'day', k)).data).toMatchObject({ replayed: true });
    expect((await set(WAITER, BURGER, 'manual', k)).error?.message).toBe('idempotency_conflict');
    expect(await events(db, 'item.availability_changed')).toHaveLength(1);
  });

  it('the menu editor\'s own switch is logged and emitted as manual', async () => {
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${BURGER}'`);
    expect((await events(db, 'item.availability_changed')).map((e) => e.payload))
      .toEqual([{ menu_item_id: BURGER, available: false, until: null, reason: 'manual' }]);
    const { rows } = await db.query(`SELECT is_available, venue_id FROM public.menu_item_availability_log WHERE menu_item_id = $1`, [BURGER]);
    expect(rows).toEqual([{ is_available: false, venue_id: VENUE }]);
  });
});
