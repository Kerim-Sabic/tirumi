/**
 * @vitest-environment node
 *
 * The demo seed of workstream B: Casa Demo opens with a table the waiter serves from her
 * phone (rounds rung in by her, by guest, with options) and a shared cart two guests are
 * putting together. Built on the demo's own schema and restaurant, without the ten weeks of
 * history (the seed needs none of it).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { DemoBackend } from '../../backend/router';
import type { Identity } from '../../backend/types';
import { ACCOUNTS, RESTAURANT, tableQrToken } from '../../brand';
import { createDemoSchema } from '../../testing/node-database';
import { seedRestaurant } from '../restaurant';
import { asRestore } from '../util';
import { seedMenuTime } from './menu-time';
import { seedModifiers } from './modifiers';
import { DEMO_WAITER_TABLE, seedWaiter } from './waiter';

let db: PGlite;
let backend: DemoBackend;
const now = new Date();
const HEADERS = { 'x-venue': RESTAURANT.slug };
const GUEST: Identity = { role: 'anon', sub: null, email: null };
const WAITER: Identity = { role: 'authenticated', sub: ACCOUNTS.waiter.id, email: ACCOUNTS.waiter.email };

const rpc = async <T>(name: string, args: Record<string, unknown>, who: Identity) => {
  const { data, error } = await backend.rpc<T>(name, args, who, HEADERS);
  if (error) throw new Error(error.message);
  return data as T;
};
const check = async () => (await db.query<{ id: string; opened_via: string; covers: number; token: string }>(
  `SELECT s.id, s.opened_via, s.covers, s.token FROM public.table_sessions s JOIN public.tables t ON t.id = s.table_id
    WHERE t.table_number = $1 AND s.is_active`, [DEMO_WAITER_TABLE])).rows;

beforeAll(async () => {
  db = await createDemoSchema();
  await asRestore(db, () => seedRestaurant(db, now));
  await seedModifiers(db, now);
  // As the demo runs them (phase1/index.ts): D's dayparts, daily menu and stock are there first.
  await seedMenuTime(db, now);
  await seedWaiter(db, now);
  backend = new DemoBackend(db);
}, 240_000);
afterAll(async () => { await db?.close(); });

describe('Casa Demo: the table the waiter serves from her phone', () => {
  it('is open, opened by the waiter, with two rounds she rang in', async () => {
    const [session] = await check();
    expect(session).toMatchObject({ opened_via: 'waiter', covers: 3 });
    const lines = await db.query<{ status: string; added_via: string; guest_label: string | null; name: string; mods: number }>(
      `SELECT o.status::text AS status, oi.added_via, oi.guest_label, mi.name, jsonb_array_length(oi.modifiers) AS mods
         FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id JOIN public.menu_items mi ON mi.id = oi.menu_item_id
        WHERE o.table_session_id = $1`, [session.id]);
    expect(lines.rows).toHaveLength(7);
    expect(lines.rows.every((l) => l.added_via === 'waiter')).toBe(true);
    expect([...new Set(lines.rows.map((l) => l.status))].sort()).toEqual(['pending', 'served']);
    expect(lines.rows.find((l) => l.name === 'Casa Burger')).toMatchObject({ guest_label: 'Guest 1', mods: 2 });
    // The first round was placed half an hour ago, the second a moment ago.
    const ages = await db.query<{ minutes: number }>(
      `SELECT round(extract(epoch FROM now() - created_at) / 60)::int AS minutes FROM public.orders WHERE table_session_id = $1 ORDER BY created_at`, [session.id]);
    expect(ages.rows.map((r) => r.minutes)).toEqual([31, 2]);
  });

  it('has a shared cart from two guests, which the waiter sees and a phone that scans the table sees at once', async () => {
    const [session] = await check();
    const seen = await rpc<{ lines: { name: string; guest_label: string; unit_price_minor: number; modifiers: { name: string }[] }[]; total_minor: number }>(
      'staff_cart_view', { _check_id: session.id }, WAITER);
    expect(seen.lines.map((l) => l.guest_label).sort()).toEqual(['Kenan', 'Kenan', 'Lejla', 'Lejla']);
    expect(seen.lines.every((l) => l.unit_price_minor > 0)).toBe(true);
    expect(seen.total_minor).toBeGreaterThan(0);
    expect(seen.lines.find((l) => l.name === 'Flat White')?.modifiers.map((m) => m.name)).toEqual(['Oat milk']);

    // A phone scans the table's code: no host phone to ask, so it is let in, with the cart and the tab.
    const start = await rpc<{ status: string }>('guest_start_table_session', {
      _table_number: DEMO_WAITER_TABLE, _qr_token: tableQrToken(DEMO_WAITER_TABLE), _client_id: 'test-phone', _guest_name: 'Emina' }, GUEST);
    expect(start.status).toBe('join_required');
    const joined = await rpc<{ status: string; session_token: string; cart: { lines: unknown[] }; tab: { orders: number } }>('guest_request_join', {
      _table_number: DEMO_WAITER_TABLE, _qr_token: tableQrToken(DEMO_WAITER_TABLE), _client_id: 'test-phone', _guest_name: 'Emina' }, GUEST);
    expect(joined).toMatchObject({ status: 'approved', session_token: session.token, tab: { orders: 2 } });
    expect(joined.cart.lines).toHaveLength(4);
  });

  it('gives "another round" something to repeat: the drinks of the last round', async () => {
    const [session] = await check();
    const round = await rpc<{ drinks_only: boolean; lines: { name: string; quantity: number }[]; unavailable: unknown[] }>(
      'another_round', { _check_id: session.id }, WAITER);
    expect(round.drinks_only).toBe(true);
    expect(round.lines.map((l) => `${l.quantity}× ${l.name}`).sort()).toEqual(['1× Cappuccino', '2× Lemon & Mint Cooler']);
    expect(round.unavailable).toEqual([]);
  });

  it('changes nothing when it runs again (every keepAlive), and seats the table afresh once it has been freed', async () => {
    const before = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.orders`);
    await seedWaiter(db, new Date(now.getTime() + 60_000));
    expect((await check())).toHaveLength(1);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.orders`)).rows[0].n).toBe(before.rows[0].n);

    // The demo was shut for a while: the floor was settled as a restore, with triggers off.
    await asRestore(db, async () => { await db.query(`UPDATE public.table_sessions SET is_active = false, closed_at = now()`); });
    await seedWaiter(db, new Date(now.getTime() + 3 * 60 * 60_000));
    const [fresh] = await check();
    expect(fresh.opened_via).toBe('waiter');
    const cart = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.session_cart_lines`);
    expect(cart.rows[0].n).toBe(4);
    // The demo guest's own table stays free.
    const guestTable = await db.query(`SELECT 1 FROM public.table_sessions s JOIN public.tables t ON t.id = s.table_id WHERE t.table_number = $1 AND s.is_active`, [RESTAURANT.guestTable]);
    expect(guestTable.rows).toHaveLength(0);
  });
});
