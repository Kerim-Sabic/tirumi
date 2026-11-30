/**
 * @vitest-environment node
 *
 * A take-away order goes through print safety like any other ticket (supabase/migrations/20261224000200_print_safety_pickup.sql), on the
 * real take-away path (guest_place_pickup_order, 20261223000100_pickup.sql): tracked, retried, moved to the fallback printer, raised as an
 * alert that says "Pickup order 047 (Amra, 12:30)", printed again by a person once, and printed with a table order as one strip.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import { BURGER, MANAGER, SESSION, SOUP, TOKEN, VENUE, WAITER, as, at, audits, events, key, order, seedMenuTime, type Db } from './d-harness';

let db: Db;
const KITCHEN_TOKEN = 'k'.repeat(40);
const BAR_TOKEN = 'b'.repeat(40);

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });

beforeEach(async () => {
  await seedMenuTime(db);
  await db.exec(`
    DELETE FROM public.venue_features;
    TRUNCATE public.pickup_signals, public.pickup_orders, public.pickup_hours, public.pickup_settings, public.print_failures,
             public.print_station_settings, public.printers CASCADE;
    SELECT set_config('request.headers', '', false);
    UPDATE public.restaurant_settings SET require_fiscal_number = false;
    INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'pickup', true);
    INSERT INTO public.pickup_settings(venue_id, slot_minutes, max_orders_per_slot, lead_minutes, prep_minutes) VALUES ('${VENUE}', 15, 5, 15, 10);
    INSERT INTO public.pickup_hours(venue_id, day_of_week, opens_at, closes_at) VALUES ('${VENUE}', 5, '08:00', '20:00');
    INSERT INTO public.printers(name, station, poll_token) VALUES ('Kitchen printer', 'kitchen', '${KITCHEN_TOKEN}'), ('Bar printer', 'bar', '${BAR_TOKEN}');
  `);
  await at(db, '2026-12-04 12:00');
});

let clientNo = 0;
const clientId = () => `00000000-0000-4000-8000-${String((clientNo += 1)).padStart(12, '0')}`;

/** 13:00 on the menu clock's day, as the server writes a slot start. */
const slot = (hhmm: string) => `2026-12-04 ${hhmm}:00+01`;

async function pickup(pickupAt: string | null, name: string | null = 'Amra') {
  const r = await as<{ pickup_id: string }>(db, null, `SELECT public.guest_place_pickup_order($1::jsonb, $2::timestamptz, $3, '+38761234567', $4::uuid) AS r`,
    [JSON.stringify([{ menu_item_id: BURGER, quantity: 2 }]), pickupAt, name, clientId()]);
  expect(r.error).toBeNull();
  const row = (await db.query<{ order_id: string; pickup_at: string; asap: boolean }>(`SELECT order_id, pickup_at::text, asap FROM public.pickup_orders WHERE id = $1`, [r.data!.pickup_id])).rows[0];
  return row;
}

const tableOrder = async () => (await order(db, [{ menu_item_id: SOUP }], SESSION, TOKEN)).data!.order_id;
const ticketOf = async (orderId: string, type = 'kitchen') =>
  (await db.query<{ id: string; status: string; retry_count: number; fallback_used: boolean; route_printer_id: string | null; batch_id: string | null }>(
    `SELECT id, status, retry_count, fallback_used, route_printer_id, batch_id FROM public.order_ticket_events WHERE order_id = $1 AND ticket_type = $2`, [orderId, type])).rows[0];
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const checkin = (token: string) => one(`SELECT public.print_checkin($1, 'star_cloudprnt', 'aa:bb', 'OK') AS r`, [token]);
const claim = async (token: string) => (await one<{ r: { ticket_id: string; order_id: string; batch: { ticket_id: string; order_id: string }[] } | null }>(`SELECT public.print_claim($1) AS r`, [token])).r;
const report = (token: string, ok: boolean, why: string | null = null) => one(`SELECT public.print_report($1, NULL, $2, $3) AS r`, [token, ok, why]);
const sweep = () => one(`SELECT public.print_sweep_venue($1) AS r`, [VENUE]);
const letTimePass = () => db.exec(`UPDATE public.order_ticket_events SET next_attempt_at = now() - interval '1 second' WHERE next_attempt_at IS NOT NULL;
                                   UPDATE public.order_ticket_events SET hold_until = now() - interval '1 second' WHERE hold_until IS NOT NULL;`);
const silence = (token: string) => db.query(`UPDATE public.printers SET last_seen_at = now() - interval '5 minutes' WHERE poll_token = $1`, [token]);
const age = (orderId: string, seconds: number) => db.query(`UPDATE public.order_ticket_events SET updated_at = now() - make_interval(secs => $2) WHERE order_id = $1`, [orderId, seconds]);
const saveStation = (station: string, settings: Record<string, unknown>) =>
  as(db, MANAGER, `SELECT public.print_save_station($1, $2::jsonb, $3) AS r`, [station, JSON.stringify(settings), key()]);
const printerId = async (name: string) => (await one<{ id: string }>(`SELECT id FROM public.printers WHERE name = $1`, [name])).id;
const alerts = () => db.query<{ id: string; ticket_id: string; kind: string; is_pickup: boolean; pickup_name: string | null; pickup_at: string | null; pickup_asap: boolean; order_code: string | null; table_number: number | null }>(
  `SELECT id, ticket_id, kind, is_pickup, pickup_name, to_char(pickup_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS pickup_at, pickup_asap, order_code, table_number FROM public.print_failures WHERE status = 'open' ORDER BY created_at`).then((r) => r.rows);
const state = () => as<{ failures: { is_pickup: boolean; pickup_name: string | null; pickup_at: string | null; pickup_asap: boolean; order_code: string | null; ticket_status: string }[] }>(db, WAITER, `SELECT public.print_state() AS r`);

describe('a pickup order is tracked, retried, moved and raised like any ticket', () => {
  it('has a ticket from the start, queued for the kitchen printer, and prints once', async () => {
    const p = await pickup(null);
    expect(await ticketOf(p.order_id)).toMatchObject({ status: 'queued' });
    await checkin(KITCHEN_TOKEN);
    expect(await claim(KITCHEN_TOKEN)).toMatchObject({ order_id: p.order_id });
    await report(KITCHEN_TOKEN, true);
    expect(await ticketOf(p.order_id)).toMatchObject({ status: 'printed' });
    expect(await claim(KITCHEN_TOKEN)).toBeNull();
  });

  it('a failure the printer reports is retried, then moved to the fallback printer, and prints there without an alert', async () => {
    await saveStation('kitchen', { fallback_printer_id: await printerId('Bar printer') });
    const p = await pickup(null);
    await checkin(KITCHEN_TOKEN);
    await checkin(BAR_TOKEN);
    for (let n = 0; n < 3; n += 1) {
      await claim(KITCHEN_TOKEN);
      await report(KITCHEN_TOKEN, false, 'The printer is out of paper');
      await letTimePass();
      await sweep();
    }
    expect(await ticketOf(p.order_id)).toMatchObject({ status: 'queued', fallback_used: true, route_printer_id: await printerId('Bar printer') });
    expect(await claim(BAR_TOKEN)).toMatchObject({ order_id: p.order_id });
    await report(BAR_TOKEN, true);
    expect(await ticketOf(p.order_id)).toMatchObject({ status: 'printed' });
    expect(await alerts()).toHaveLength(0);
  });

  it('with no fallback it ends as ONE alert that names the pickup order, its guest and its time', async () => {
    await saveStation('kitchen', { max_retries: 0 });
    const p = await pickup(slot('13:00'), 'Amra');
    await db.exec(`SELECT set_config('tirumi.now', '2026-12-04 12:50 Europe/Sarajevo', false)`); // its fire time
    await db.query(`SELECT public.pickup_release_due($1)`, [VENUE]);
    expect(await ticketOf(p.order_id)).toMatchObject({ status: 'queued' });
    await checkin(KITCHEN_TOKEN);
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, false, 'The printer reported 511 cover open');

    const open = await alerts();
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ kind: 'printer_error', is_pickup: true, pickup_name: 'Amra', pickup_asap: false });
    expect(open[0].order_code).toMatch(/^\d{3}$/);
    expect(open[0].pickup_at).toBe('2026-12-04T12:00:00Z'); // 13:00 on the restaurant's clock
    const s = (await state()).data!;
    expect(s.failures).toEqual([expect.objectContaining({ is_pickup: true, pickup_name: 'Amra', pickup_asap: false, ticket_status: 'failed' })]);
    expect(await audits(db, 'ticket.print_failed')).toHaveLength(1);
    expect((await events(db, 'print.failed'))[0].payload).toMatchObject({ station: 'kitchen', kind: 'printer_error' });
  });

  it('an as-soon-as-possible order says so, and a guest whose name the retention job has cleared still has its time', async () => {
    await saveStation('kitchen', { max_retries: 0 });
    const p = await pickup(null, 'Kenan');
    expect(p.asap).toBe(true);
    // The 90-day retention job clears the name (a name is required at checkout, so only afterwards is there none).
    await db.query(`UPDATE public.pickup_orders SET guest_name = NULL WHERE order_id = $1`, [p.order_id]);
    await checkin(KITCHEN_TOKEN);
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, false, 'Out of paper');
    expect((await alerts())[0]).toMatchObject({ is_pickup: true, pickup_name: null, pickup_asap: true });
    expect((await alerts())[0].pickup_at).not.toBeNull();
  });

  it('a table order\'s alert is not a pickup alert', async () => {
    await saveStation('kitchen', { max_retries: 0 });
    const id = await tableOrder();
    await checkin(KITCHEN_TOKEN);
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, false, 'Out of paper');
    expect((await alerts())[0]).toMatchObject({ is_pickup: false, pickup_name: null, pickup_at: null, pickup_asap: false, table_number: 7 });
    expect(id).toBeTruthy();
  });

  it('a silent printer: the pickup ticket fails as "no printer" with its details, and is sent again when the printer is back', async () => {
    const p = await pickup(null);
    await checkin(KITCHEN_TOKEN);
    await silence(KITCHEN_TOKEN);
    await age(p.order_id, 100);
    await sweep();
    expect(await ticketOf(p.order_id)).toMatchObject({ status: 'failed' });
    expect((await alerts())[0]).toMatchObject({ kind: 'no_printer', is_pickup: true, pickup_name: 'Amra' });

    await checkin(KITCHEN_TOKEN);
    expect(await ticketOf(p.order_id)).toMatchObject({ status: 'queued' });
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, true);
    expect(await ticketOf(p.order_id)).toMatchObject({ status: 'printed' });
    expect(await alerts()).toHaveLength(0);
  });

  it('a person reprints a pickup ticket once: idempotent, and the alert closes when it prints', async () => {
    await saveStation('kitchen', { max_retries: 0 });
    const p = await pickup(null);
    await checkin(KITCHEN_TOKEN);
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, false, 'Out of paper');
    const t = await ticketOf(p.order_id);
    const k = key();
    const first = await as<{ requeued: boolean }>(db, WAITER, `SELECT public.print_reprint($1, $2) AS r`, [t.id, k]);
    expect(first.data).toMatchObject({ requeued: true });
    expect((await as(db, WAITER, `SELECT public.print_reprint($1, $2) AS r`, [t.id, k])).data).toMatchObject({ replayed: true });
    expect((await as(db, WAITER, `SELECT public.print_reprint($1, $2) AS r`, [t.id, key()])).data).toMatchObject({ requeued: false, already_in_progress: true });
    expect(await claim(KITCHEN_TOKEN)).toMatchObject({ order_id: p.order_id });
    expect(await claim(KITCHEN_TOKEN)).toBeNull();
    await report(KITCHEN_TOKEN, true);
    expect(await alerts()).toHaveLength(0);
  });
});

describe('a table order and a pickup order in one batching window', () => {
  it('are claimed together as one job, in the order they came, and confirmed together', async () => {
    await saveStation('kitchen', { batch_window_seconds: 30 });
    await checkin(KITCHEN_TOKEN);
    const table = await tableOrder();
    const p = await pickup(null);
    const tt = await ticketOf(table);
    const tp = await ticketOf(p.order_id);
    expect(tp.batch_id).not.toBeNull();
    expect(tp.batch_id).toBe(tt.batch_id);

    expect(await claim(KITCHEN_TOKEN)).toBeNull(); // held for the window
    await letTimePass();
    await checkin(KITCHEN_TOKEN);
    const job = (await claim(KITCHEN_TOKEN))!;
    expect(job.batch.map((b) => b.order_id)).toEqual([table, p.order_id]);
    await report(KITCHEN_TOKEN, true);
    expect((await ticketOf(table)).status).toBe('printed');
    expect((await ticketOf(p.order_id)).status).toBe('printed');
  });

  it('when that strip fails, both are retried together and each ends as its own alert, the pickup one named as such', async () => {
    await saveStation('kitchen', { batch_window_seconds: 30, max_retries: 0 });
    await checkin(KITCHEN_TOKEN);
    const table = await tableOrder();
    await pickup(null);
    await letTimePass();
    await sweep();
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, false, 'Out of paper');
    const open = await alerts();
    expect(open).toHaveLength(2);
    expect(open.filter((a) => a.is_pickup)).toHaveLength(1);
    expect(open.find((a) => !a.is_pickup)).toMatchObject({ table_number: 7 });
    expect(table).toBeTruthy();
  });
});

describe('who sees what', () => {
  it('only the restaurant\'s staff read the pickup details in the print state', async () => {
    await saveStation('kitchen', { max_retries: 0 });
    await pickup(null);
    await checkin(KITCHEN_TOKEN);
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, false, 'Out of paper');
    expect((await state()).data!.failures[0]).toMatchObject({ pickup_name: 'Amra' });
    const guest = await as(db, null, `SELECT public.print_state() AS r`);
    expect(guest.error?.message).toMatch(/Only staff/);
  });
});
