/**
 * @vitest-environment node
 *
 * Courses: hold and fire (supabase/migrations/20261229000100_courses.sql), against a real PostgreSQL (PGlite) with
 * every migration applied: switched off nothing changes; the course snapshot on every line (menu, category, dish,
 * the waiter's choice); the first course goes and later ones wait; a held line cannot be started; firing (waiter,
 * replay, the event, an order back on the board); the kitchen ticket through every print state (queued, claimed,
 * printed) with no line lost or printed twice; bar lines never held; automatic firing (ready, minutes); the guest's
 * tab; the admin screen's calls and who may use them.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';
import { seedFixtureVenues } from './harness/fixture-menu';

type Db = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
};
let db: Db;

const VENUE = 'a5000000-0000-4000-8000-000000000001';
const OTHER_VENUE = 'a5000000-0000-4000-8000-000000000002';
const MANAGER = '33333333-3333-3333-3333-333333333333';
const WAITER = '22222222-2222-2222-2222-222222222222';
const STRANGER = '44444444-4444-4444-4444-444444444444';
const WAITER_ROW = 'f0000000-0000-0000-0000-000000000001';

const T7 = 'dddddddd-0000-0000-0000-000000000007';
const T8 = 'dddddddd-0000-0000-0000-000000000008';
const S7 = 'eeeeeeee-0000-0000-0000-000000000007';
const S8 = 'eeeeeeee-0000-0000-0000-000000000008';
const TOKEN7 = 'tok-7';

const CAT_FOOD = 'aaaaaaaa-0000-0000-0000-000000000001';
const CAT_SWEET = 'aaaaaaaa-0000-0000-0000-000000000002';
const SUB_FOOD = 'bbbbbbbb-0000-0000-0000-000000000001';
const SUB_SWEET = 'bbbbbbbb-0000-0000-0000-000000000002';
const SOUP = 'cccccccc-0000-0000-0000-000000000001';
const STEAK = 'cccccccc-0000-0000-0000-000000000002';
const CAKE = 'cccccccc-0000-0000-0000-000000000003';
const COLA = 'cccccccc-0000-0000-0000-000000000004';

let n = 0;
const key = () => `key-i7-${(++n).toString().padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;
const uuid = () => `11111111-1111-4000-8000-${(++n).toString(16).padStart(12, '0')}`;

async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []): Promise<T> {
  await actAs(db, user);
  try {
    const { rows } = await db.query<{ r: T }>(sql, params);
    return rows[0]?.r;
  } finally {
    await actAs(db, null);
  }
}
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

type Line = { menu_item_id: string; quantity?: number; client_line_id?: string; course?: number };
const place = (items: Line[], k = key(), check = S7) =>
  as<{ order_id: string; replayed?: boolean }>(WAITER, `SELECT public.staff_place_order($1, $2::jsonb, $3, NULL) AS r`, [check, JSON.stringify(items), k]);
const placeWithCourses = (items: Line[], k = key(), check = S7) =>
  as<{ order_id: string; replayed?: boolean }>(WAITER, `SELECT public.staff_place_order_courses($1, $2::jsonb, $3, NULL) AS r`, [check, JSON.stringify(items), k]);
const fire = (k = key(), check = S7, user = WAITER, course: number | null = null) =>
  as<{ fired: boolean; course: number | null; name: string | null; lines: number; replayed?: boolean }>(user,
    `SELECT public.staff_fire_course($1, $2, $3::smallint) AS r`, [check, k, course]);

const lines = (orderId: string) => rows<{ name: string; station: string; course: number | null; course_held: boolean | null; status: string; printed: boolean }>(
  `SELECT mi.name, oi.station, oi.course, oi.course_held, oi.status::text AS status, oi.course_printed_at IS NOT NULL AS printed
     FROM public.order_items oi JOIN public.menu_items mi ON mi.id = oi.menu_item_id WHERE oi.order_id = $1 ORDER BY mi.name`, [orderId]);
const held = async (orderId: string) => Object.fromEntries((await lines(orderId)).map((l) => [l.name, l.course_held]));
type Ticket = { id: string; status: string; payload: { items: { id: string; name: string }[]; course?: { lines: string[]; names: string[]; held: { name: string; lines: number }[] } }; original_printed_at: string | null; reprint_requested_at: string | null };
const ticket = async (orderId: string, type = 'kitchen') => (await rows<Ticket>(
  `SELECT id, status, payload, original_printed_at::text, reprint_requested_at::text FROM public.order_ticket_events WHERE order_id = $1 AND ticket_type = $2`, [orderId, type]))[0];
const ticketNames = (t: Ticket) => t.payload.items.map((i) => i.name).sort();
const lineId = async (orderId: string, menuItem: string) =>
  (await rows<{ id: string }>(`SELECT id FROM public.order_items WHERE order_id = $1 AND menu_item_id = $2`, [orderId, menuItem]))[0].id;
const claim = (orderId: string) => as<boolean>(WAITER, `SELECT public.claim_ticket_print($1, 'tablet-1', 'kitchen') AS r`, [orderId]);
const report = (orderId: string, ok = true) => as(WAITER, `SELECT public.report_ticket_print($1, $2, NULL, 'kitchen', true) AS r`, [orderId, ok]);
const bump = (itemId: string, status: string) => as(WAITER, `SELECT public.staff_bump_order_item($1, $2::public.order_item_status) AS r`, [itemId, status]);
const switchOn = () => db.exec(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'courses', true)
                                ON CONFLICT (venue_id, feature) DO UPDATE SET enabled = true`);

async function seed() {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.financial_ctx', 'on', false);
    TRUNCATE public.payment_allocations, public.payments, public.shifts, public.check_adjustments,
             public.domain_events, public.idempotency_keys, public.venue_features, public.staff_permissions,
             public.audit_log, public.order_ticket_events, public.order_items, public.orders,
             public.session_cart_lines, public.session_cart_state, public.session_cart_holds,
             public.session_join_requests, public.bill_requests, public.table_sessions, public.tables,
             public.menu_item_modifier_groups, public.modifier_options, public.modifier_groups,
             public.menu_items, public.subcategories, public.categories, public.order_code_counters, public.waiters,
             public.venue_courses, public.course_settings, public.course_fires
      RESTART IDENTITY CASCADE;
    SELECT set_config('tirumi.financial_ctx', '', false);
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    UPDATE public.restaurant_settings
       SET ordering_enabled = true, online_card_enabled = false, pay_at_table_enabled = true,
           hold_first_order_km = NULL, hold_first_order_items = NULL, currency = 'BAM', require_fiscal_number = false;
    INSERT INTO auth.users(id, email) VALUES
      ('${MANAGER}', 'manager@zelenabasta.example'), ('${WAITER}', 'amra@zelenabasta.example'),
      ('${STRANGER}', 'waiter@starimlin.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${MANAGER}', 'admin', '${VENUE}'), ('${WAITER}', 'staff', '${VENUE}'), ('${STRANGER}', 'staff', '${OTHER_VENUE}');
    INSERT INTO public.waiters(id, user_id, display_name, venue_id) VALUES ('${WAITER_ROW}', '${WAITER}', 'Amra', '${VENUE}');
    INSERT INTO public.categories(id, name, sort_order, venue_id) VALUES
      ('${CAT_FOOD}', 'Food', 1, '${VENUE}'), ('${CAT_SWEET}', 'Sweet', 2, '${VENUE}');
    INSERT INTO public.subcategories(id, category_id, name, sort_order) VALUES
      ('${SUB_FOOD}', '${CAT_FOOD}', 'All', 1), ('${SUB_SWEET}', '${CAT_SWEET}', 'All', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, name_bs, price, is_available, station, sort_order) VALUES
      ('${SOUP}', '${SUB_FOOD}', 'Soup', 'Čorba', 5.00, true, 'kitchen', 1),
      ('${STEAK}', '${SUB_FOOD}', 'Steak', 'Biftek', 28.00, true, 'kitchen', 2),
      ('${CAKE}', '${SUB_SWEET}', 'Cake', 'Torta', 6.00, true, 'kitchen', 3),
      ('${COLA}', '${SUB_FOOD}', 'Cola', 'Cola', 3.50, true, 'bar', 4);
    INSERT INTO public.tables(id, table_number, qr_token, venue_id) VALUES
      ('${T7}', 7, 'sticker-7', '${VENUE}'), ('${T8}', 8, 'sticker-8', '${VENUE}');
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name, host_client_id, last_heartbeat_at) VALUES
      ('${S7}', '${T7}', '${TOKEN7}', true, 'Amina', 'phone-amina', now()),
      ('${S8}', '${T8}', 'tok-8', true, NULL, NULL, now());
  `);
}

/** With courses on: Soup is a starter (dish), Steak a main (the default), Cake a dessert (its category), Cola a drink. */
async function coursedMenu() {
  await switchOn();
  await db.exec(`
    UPDATE public.menu_items SET course = 2 WHERE id = '${SOUP}';
    UPDATE public.categories SET course = 4 WHERE id = '${CAT_SWEET}';
  `);
}

beforeAll(async () => {
  db = (await createTestDatabase({ quiet: true })) as unknown as Db;
  await seedFixtureVenues(db);
  await db.exec(`ALTER TABLE public.orders DISABLE TRIGGER trg_enforce_order_limits;`);
}, 240_000);
afterAll(async () => { await db?.close(); });
beforeEach(seed);

describe('switched off', () => {
  it('changes nothing: no course on a line, the tickets exactly as the trigger-free path writes them', async () => {
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }, { menu_item_id: CAKE }, { menu_item_id: COLA }]);
    expect((await lines(placed.order_id)).every((l) => l.course === null && l.course_held === null)).toBe(true);
    const kitchen = await ticket(placed.order_id);
    const bar = await ticket(placed.order_id, 'bar');
    expect(kitchen.payload.course).toBeUndefined();
    expect(ticketNames(kitchen)).toEqual(['Cake', 'Soup', 'Steak']);
    expect(bar.payload.course).toBeUndefined();

    // The same ticket written again without the courses trigger: byte for byte the same payload.
    await db.exec(`ALTER TABLE public.order_ticket_events DISABLE TRIGGER ac_ticket_courses`);
    let plain: Ticket;
    try {
      await db.exec(`SELECT public.use_venue('${VENUE}'); SELECT public.enqueue_order_ticket('${placed.order_id}', 'kitchen');`);
      plain = await ticket(placed.order_id);
    } finally {
      await db.exec(`ALTER TABLE public.order_ticket_events ENABLE TRIGGER ac_ticket_courses`);
    }
    expect(JSON.stringify(plain.payload)).toBe(JSON.stringify(kitchen.payload));
    expect((await rows(`SELECT 1 FROM public.course_fires`)).length).toBe(0);
  });

  it('is in the feature list after take-away and delivery, off by default', async () => {
    const list = await rows<{ feature: string; default_on: boolean }>(`SELECT feature, default_on FROM public.feature_switches()`);
    const names = list.map((f) => f.feature);
    expect(names.slice(names.indexOf('pickup'), names.indexOf('pickup') + 3)).toEqual(['pickup', 'delivery', 'courses']);
    expect(list.find((f) => f.feature === 'courses')!.default_on).toBe(false);
  });
});

describe('placing an order with courses on', () => {
  it('snapshots each line\'s course and sends the first course, holding the later ones; drinks never wait', async () => {
    await coursedMenu();
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }, { menu_item_id: CAKE }, { menu_item_id: COLA }]);
    const got = await lines(placed.order_id);
    expect(got.map((l) => [l.name, l.course, l.course_held])).toEqual([
      ['Cake', 4, true], ['Cola', 1, false], ['Soup', 2, false], ['Steak', 3, true],
    ]);
    // The menu changing later does not move a placed line.
    await db.exec(`UPDATE public.menu_items SET course = 4 WHERE id = '${SOUP}'`);
    expect((await lines(placed.order_id)).find((l) => l.name === 'Soup')!.course).toBe(2);

    const kitchen = await ticket(placed.order_id);
    expect(ticketNames(kitchen)).toEqual(['Soup']);
    expect(kitchen.payload.course!.names).toEqual(['Starters']);
    expect(kitchen.payload.course!.held.map((h) => [h.name, h.lines])).toEqual([['Mains', 1], ['Desserts', 1]]);
    const bar = await ticket(placed.order_id, 'bar');
    expect(bar.payload.course).toBeUndefined();
    expect(ticketNames(bar)).toEqual(['Cola']);
    expect(await rows(`SELECT course, how FROM public.course_fires WHERE check_id = $1`, [S7])).toEqual([{ course: 2, how: 'sent' }]);
  });

  it('a later order of the same table: a course already sent goes at once, a later one waits', async () => {
    await coursedMenu();
    const first = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }]);
    const second = await place([{ menu_item_id: SOUP }, { menu_item_id: CAKE }]);
    expect(await held(first.order_id)).toEqual({ Soup: false, Steak: true });
    expect(await held(second.order_id)).toEqual({ Soup: false, Cake: true });
  });

  it('a table whose only order is mains gets them at once; no kitchen ticket for an order of held lines only', async () => {
    await coursedMenu();
    const mains = await place([{ menu_item_id: STEAK }]);
    expect(await held(mains.order_id)).toEqual({ Steak: false });
    const dessert = await place([{ menu_item_id: CAKE }]);
    expect(await held(dessert.order_id)).toEqual({ Cake: true });
    expect(await ticket(dessert.order_id)).toBeUndefined();
    await fire();
    const t = await ticket(dessert.order_id);
    expect(t.status).toBe('queued');
    expect(ticketNames(t)).toEqual(['Cake']);
    expect(t.payload.course!.names).toEqual(['Desserts']);
  });

  it('takes the waiter\'s course for a line, by its line id, through staff_place_order_courses (replay-safe)', async () => {
    await coursedMenu();
    const k = key();
    const lineA = uuid();
    const items = [{ menu_item_id: SOUP }, { menu_item_id: STEAK, client_line_id: lineA, course: 2 }, { menu_item_id: CAKE, course: 3 }];
    const placed = await placeWithCourses(items, k);
    expect((await lines(placed.order_id)).map((l) => [l.name, l.course, l.course_held])).toEqual([
      ['Cake', 3, true], ['Soup', 2, false], ['Steak', 2, false],
    ]);
    const again = await placeWithCourses(items, k);
    expect(again.replayed).toBe(true);
    expect(again.order_id).toBe(placed.order_id);
    // A course the restaurant does not have falls back to the menu's.
    const odd = await placeWithCourses([{ menu_item_id: STEAK, course: 6 }]);
    expect((await lines(odd.order_id))[0].course).toBe(3);
  });

  it('a guest\'s QR order takes the menu\'s course', async () => {
    await coursedMenu();
    const r = await as<{ order_id: string }>(null, `SELECT public.guest_place_order($1, $2, 'Amina', 'cash', $3::jsonb, 0, $4) AS r`,
      [S7, TOKEN7, JSON.stringify([{ menu_item_id: SOUP }, { menu_item_id: STEAK }]), uuid()]);
    expect((await lines(r.order_id)).map((l) => [l.name, l.course, l.course_held])).toEqual([['Soup', 2, false], ['Steak', 3, true]]);
  });
});

describe('the kitchen cannot start a held course', () => {
  it('keeps a held line pending whether it is bumped alone or the whole order is started', async () => {
    await coursedMenu();
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }]);
    await bump(await lineId(placed.order_id, STEAK), 'preparing');
    expect((await lines(placed.order_id)).find((l) => l.name === 'Steak')!.status).toBe('pending');
    await as(WAITER, `SELECT public.staff_update_order_status($1, 'preparing') AS r`, [placed.order_id]);
    expect((await lines(placed.order_id)).map((l) => [l.name, l.status])).toEqual([['Soup', 'preparing'], ['Steak', 'pending']]);
    // Once fired it can be started.
    await fire();
    await bump(await lineId(placed.order_id, STEAK), 'preparing');
    expect((await lines(placed.order_id)).find((l) => l.name === 'Steak')!.status).toBe('preparing');
  });
});

describe('firing', () => {
  it('fires the next held course once per key, writes course.fired and the audit, and refuses strangers', async () => {
    await coursedMenu();
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }, { menu_item_id: CAKE }]);
    const k = key();
    const first = await fire(k);
    expect(first).toMatchObject({ fired: true, course: 3, name: 'Mains', lines: 1 });
    expect(await held(placed.order_id)).toEqual({ Cake: true, Soup: false, Steak: false });
    const replay = await fire(k);
    expect(replay).toMatchObject({ fired: true, course: 3, replayed: true });
    const events = await rows<{ payload: { course: number; name: string; how: string } }>(
      `SELECT payload FROM public.domain_events WHERE type = 'course.fired'`);
    expect(events.map((e) => [e.payload.course, e.payload.name, e.payload.how])).toEqual([[3, 'Mains', 'waiter']]);
    expect((await rows(`SELECT 1 FROM public.audit_log WHERE action = 'course.fired'`)).length).toBe(1);

    await expect(fire(key(), S7, STRANGER)).rejects.toThrow(/do not work at this restaurant/);
    await expect(fire(key(), S7, null)).rejects.toThrow(/do not work at this restaurant/);
    await expect(fire('', S7)).rejects.toThrow(/idempotency key is required/);

    expect(await fire()).toMatchObject({ fired: true, course: 4, name: 'Desserts' });
    expect(await fire()).toMatchObject({ fired: false, course: null, lines: 0 });
    expect((await rows(`SELECT course, how FROM public.course_fires WHERE check_id = $1 ORDER BY course`, [S7])).map((r) => (r as { course: number }).course)).toEqual([2, 3, 4]);
  });

  it('brings an order whose starters were served back to the kitchen\'s board', async () => {
    await coursedMenu();
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }]);
    await as(WAITER, `SELECT public.staff_update_order_status($1, 'preparing') AS r`, [placed.order_id]);
    await as(WAITER, `SELECT public.staff_update_order_status($1, 'served') AS r`, [placed.order_id]);
    expect((await rows<{ status: string }>(`SELECT status::text FROM public.orders WHERE id = $1`, [placed.order_id]))[0].status).toBe('served');
    await fire();
    expect((await rows<{ status: string }>(`SELECT status::text FROM public.orders WHERE id = $1`, [placed.order_id]))[0].status).toBe('preparing');
    expect((await lines(placed.order_id)).map((l) => [l.name, l.status])).toEqual([['Soup', 'served'], ['Steak', 'pending']]);
  });
});

describe('the kitchen ticket of a fired course: printed once, never lost', () => {
  it('a printed ticket comes back to the queue with the fired lines only, as a new ticket (not a reprint)', async () => {
    await coursedMenu();
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }]);
    expect(await claim(placed.order_id)).toBe(true);
    await report(placed.order_id);
    expect((await ticket(placed.order_id)).status).toBe('printed');
    expect((await lines(placed.order_id)).map((l) => [l.name, l.printed])).toEqual([['Soup', true], ['Steak', false]]);

    await fire();
    const t = await ticket(placed.order_id);
    expect(t.status).toBe('queued');
    expect(ticketNames(t)).toEqual(['Steak']);
    expect(t.payload.course!.names).toEqual(['Mains']);
    expect(t.original_printed_at).toBeNull();
    expect(t.reprint_requested_at).toBeNull();
    expect(await claim(placed.order_id)).toBe(true);
    await report(placed.order_id);
    expect((await lines(placed.order_id)).every((l) => l.printed)).toBe(true);
    expect((await ticket(placed.order_id)).status).toBe('printed');
    // A person's Reprint prints the last paper again, marked as a reprint.
    await as(WAITER, `SELECT public.requeue_ticket_print($1, 'kitchen') AS r`, [placed.order_id]);
    const again = await ticket(placed.order_id);
    expect(ticketNames(again)).toEqual(['Steak']);
    expect(again.original_printed_at).not.toBeNull();
  });

  it('a ticket a printer is printing keeps its lines; the fired course follows when it reports back', async () => {
    await coursedMenu();
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }]);
    expect(await claim(placed.order_id)).toBe(true);
    await fire();
    const during = await ticket(placed.order_id);
    expect(during.status).toBe('claimed');
    expect(ticketNames(during)).toEqual(['Soup']);
    await report(placed.order_id);
    const after = await ticket(placed.order_id);
    expect(after.status).toBe('queued');
    expect(ticketNames(after)).toEqual(['Steak']);
    expect((await lines(placed.order_id)).map((l) => [l.name, l.printed])).toEqual([['Soup', true], ['Steak', false]]);
  });

  it('a ticket not printed yet gets the fired lines added: one paper for both', async () => {
    await coursedMenu();
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }]);
    await fire();
    const t = await ticket(placed.order_id);
    expect(t.status).toBe('queued');
    expect(ticketNames(t)).toEqual(['Soup', 'Steak']);
    expect(t.payload.course!.names).toEqual(['Starters', 'Mains']);
  });

  it('a failed print of the fired course goes through print safety like any ticket', async () => {
    await coursedMenu();
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }]);
    await claim(placed.order_id);
    await report(placed.order_id);
    await fire();
    await claim(placed.order_id);
    await report(placed.order_id, false);
    const t = await ticket(placed.order_id);
    // The failure engine retried it (queued with a delay) or raised the alert: it is not printed, and its lines are not marked printed.
    expect(['queued', 'failed']).toContain(t.status);
    expect(ticketNames(t)).toEqual(['Steak']);
    expect((await lines(placed.order_id)).find((l) => l.name === 'Steak')!.printed).toBe(false);
  });
});

describe('automatic firing', () => {
  it('when the previous course is ready', async () => {
    await coursedMenu();
    await db.exec(`INSERT INTO public.course_settings(venue_id, auto_fire) VALUES ('${VENUE}', 'ready')`);
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }, { menu_item_id: CAKE }]);
    const soup = await lineId(placed.order_id, SOUP);
    await bump(soup, 'preparing');
    expect(await held(placed.order_id)).toEqual({ Cake: true, Soup: false, Steak: true });
    await bump(soup, 'ready');
    expect(await held(placed.order_id)).toEqual({ Cake: true, Soup: false, Steak: false });
    expect((await rows<{ how: string }>(`SELECT how FROM public.course_fires WHERE check_id = $1 AND course = 3`, [S7]))[0].how).toBe('auto_ready');
  });

  it('N minutes after the previous course went, from the timer', async () => {
    await coursedMenu();
    await db.exec(`INSERT INTO public.course_settings(venue_id, auto_fire, auto_fire_minutes) VALUES ('${VENUE}', 'minutes', 10)`);
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }]);
    expect(await as<number>(WAITER, `SELECT public.staff_courses_tick() AS r`)).toBe(0);
    await db.exec(`UPDATE public.course_fires SET fired_at = now() - interval '11 minutes' WHERE check_id = '${S7}'`);
    expect(await as<number>(WAITER, `SELECT public.staff_courses_tick() AS r`)).toBe(1);
    expect(await held(placed.order_id)).toEqual({ Soup: false, Steak: false });
    expect((await rows<{ n: number }>(`SELECT count(*)::int AS n FROM public.domain_events WHERE type = 'course.fired'`))[0].n).toBe(1);
    expect(await rows<{ r: number }>(`SELECT public.run_scheduled_courses() AS r`)).toEqual([{ r: 0 }]);
  });

  it('off: nothing fires by itself', async () => {
    await coursedMenu();
    const placed = await place([{ menu_item_id: SOUP }, { menu_item_id: STEAK }]);
    await bump(await lineId(placed.order_id, SOUP), 'ready');
    await db.exec(`UPDATE public.course_fires SET fired_at = now() - interval '3 hours'`);
    expect(await as<number>(WAITER, `SELECT public.staff_courses_tick() AS r`)).toBe(0);
    expect(await held(placed.order_id)).toEqual({ Soup: false, Steak: true });
  });
});

describe('what staff and the guest see', () => {
  it('the waiter\'s view of a table, and the guest\'s tab in their language', async () => {
    await coursedMenu();
    await place([{ menu_item_id: SOUP, quantity: 2 }, { menu_item_id: STEAK, quantity: 2 }, { menu_item_id: COLA }]);
    const view = await as<{ enabled: boolean; next: { course: number; name: string }; courses: { name: string; held: number; sent: number }[] }>(
      WAITER, `SELECT public.staff_check_courses($1) AS r`, [S7]);
    expect(view.enabled).toBe(true);
    expect(view.next).toEqual({ course: 3, name: 'Mains' });
    expect(view.courses.map((c) => [c.name, c.held, c.sent])).toEqual([['Drinks', 0, 1], ['Starters', 0, 2], ['Mains', 2, 0]]);
    await expect(as(STRANGER, `SELECT public.staff_check_courses($1) AS r`, [S7])).rejects.toThrow(/Check not found/);

    const guest = await as<{ enabled: boolean; held: { name: string; name_bs: string; name_ar: string; items: number; after: { name: string; name_bs: string } }[] }>(
      null, `SELECT public.guest_course_status($1, $2) AS r`, [S7, TOKEN7]);
    expect(guest.held).toEqual([expect.objectContaining({
      name: 'Mains', name_bs: 'Glavna jela', items: 2, after: expect.objectContaining({ name: 'Starters', name_bs: 'Predjela' }) })]);
    await expect(as(null, `SELECT public.guest_course_status($1, 'wrong') AS r`, [S7])).rejects.toThrow(/Invalid or expired/);
    await fire();
    expect((await as<{ held: unknown[] }>(null, `SELECT public.guest_course_status($1, $2) AS r`, [S7, TOKEN7])).held).toEqual([]);
  });
});

describe('the dish map for the waiter pad', () => {
  it('is asked for, not sent by default, and follows the same rule as a placed line', async () => {
    await coursedMenu();
    const plain = await as<{ items: Record<string, number> }>(WAITER, `SELECT public.staff_courses() AS r`);
    expect(plain.items).toEqual({});
    const full = await as<{ items: Record<string, number> }>(WAITER, `SELECT public.staff_courses(true) AS r`);
    expect(full.items).toEqual({ [SOUP]: 2, [STEAK]: 3, [CAKE]: 4, [COLA]: 1 });
    const rule = await rows<{ id: string; c: number }>(`SELECT id, public.course_for_item(venue_id, id, station) AS c FROM public.menu_items WHERE venue_id = $1`, [VENUE]);
    expect(Object.fromEntries(rule.map((r) => [r.id, r.c]))).toEqual(full.items);
    await db.exec(`DELETE FROM public.venue_features WHERE feature = 'courses'`);
    expect((await as<{ items: Record<string, number> }>(WAITER, `SELECT public.staff_courses(true) AS r`)).items).toEqual({});
  });
});

describe('admin', () => {
  it('saves the courses and the setting (managers only, replay-safe), sets category and dish courses', async () => {
    await switchOn();
    const courses = [
      { name: 'Drinks', name_bs: 'Pića', fire_at_once: true },
      { name: 'Starters', name_bs: 'Predjela' },
      { name: 'Mains', name_bs: 'Glavna jela' },
    ];
    const k = key();
    const saved = await as<{ courses: { course: number; name: string; fire_at_once: boolean }[]; auto_fire: string; default_course: number }>(
      MANAGER, `SELECT public.admin_save_courses($1::jsonb, 'ready', 12, 3::smallint, $2) AS r`, [JSON.stringify(courses), k]);
    expect(saved.courses.map((c) => [c.course, c.name, c.fire_at_once])).toEqual([[1, 'Drinks', true], [2, 'Starters', false], [3, 'Mains', false]]);
    expect(saved.auto_fire).toBe('ready');
    expect((await as<{ replayed: boolean }>(MANAGER, `SELECT public.admin_save_courses($1::jsonb, 'ready', 12, 3::smallint, $2) AS r`, [JSON.stringify(courses), k])).replayed).toBe(true);
    await expect(as(WAITER, `SELECT public.admin_save_courses($1::jsonb, 'off', 12, 1::smallint, $2) AS r`, [JSON.stringify(courses), key()])).rejects.toThrow(/Only a manager/);
    await expect(as(MANAGER, `SELECT public.admin_save_courses('[]'::jsonb, 'off', 12, 1::smallint, $1) AS r`, [key()])).rejects.toThrow(/between 1 and 6/);
    await expect(as(MANAGER, `SELECT public.admin_save_courses($1::jsonb, 'off', 12, 1::smallint, $2) AS r`,
      [JSON.stringify([...courses, ...courses, { name: 'x' }]), key()])).rejects.toThrow(/between 1 and 6/);

    await as(MANAGER, `SELECT public.admin_set_course('category', $1, 2::smallint) AS r`, [CAT_SWEET]);
    await as(MANAGER, `SELECT public.admin_set_course('item', $1, 1::smallint) AS r`, [STEAK]);
    await expect(as(MANAGER, `SELECT public.admin_set_course('item', $1, 5::smallint) AS r`, [STEAK])).rejects.toThrow(/no course 5/);
    await expect(as(WAITER, `SELECT public.admin_set_course('item', $1, 1::smallint) AS r`, [STEAK])).rejects.toThrow(/Only a manager/);
    const placed = await place([{ menu_item_id: CAKE }, { menu_item_id: STEAK }]);
    expect((await lines(placed.order_id)).map((l) => [l.name, l.course])).toEqual([['Cake', 2], ['Steak', 1]]);

    // Fewer courses: a dish pointing past the end falls back to the default course.
    await as(MANAGER, `SELECT public.admin_set_course('item', $1, 3::smallint) AS r`, [SOUP]);
    await as(MANAGER, `SELECT public.admin_save_courses($1::jsonb, 'off', 12, 2::smallint, $2) AS r`, [JSON.stringify(courses.slice(0, 2)), key()]);
    expect((await rows<{ course: number | null }>(`SELECT course FROM public.menu_items WHERE id = $1`, [SOUP]))[0].course).toBeNull();
    const view = await as<{ categories: { id: string; course: number | null }[] }>(MANAGER, `SELECT public.admin_get_courses() AS r`);
    expect(view.categories.find((c) => c.id === CAT_SWEET)!.course).toBe(2);
  });
});
