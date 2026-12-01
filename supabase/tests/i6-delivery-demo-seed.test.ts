/**
 * @vitest-environment node
 *
 * Casa Demo's delivery orders (src/demo/seed/phase1/delivery.ts): the switch is on, with two sample orders of today: a
 * Wolt order in the kitchen and a Glovo order that needs attention (one dish the menu does not have), both on the hidden
 * take-away table; a second run changes nothing; no payment was recorded and no fiscal document was asked for.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDemo } from '../../src/demo/seed';
import { seedDelivery } from '../../src/demo/seed/phase1/delivery';
import { createDemoSchema } from '../../src/demo/testing/node-database';

const DAY = '2026-12-04';
const VENUE = 'a5000000-0000-4000-8000-000000000001';
let db: PGlite;

const n = async (sql: string, params: unknown[] = []) => (await db.query<{ n: number }>(sql, params)).rows[0].n;

beforeAll(async () => {
  db = await createDemoSchema();
  await db.exec(`SELECT set_config('tirumi.now', '${DAY} 20:00 Europe/Sarajevo', false)`);
  await seedDemo(db, new Date(`${DAY}T20:00:00+01:00`));
}, 300_000);
afterAll(async () => { await db?.close(); });

describe('Casa Demo, delivery orders', () => {
  it('has the switch on and two sample orders: one in the kitchen, one that needs attention', async () => {
    expect(await n(`SELECT count(*)::int AS n FROM public.venue_features WHERE venue_id = $1 AND feature = 'delivery' AND enabled`, [VENUE])).toBe(1);
    const { rows } = await db.query<{ channel: string; display_code: string; state: string; attention_reason: string | null; guest_name: string | null; owed_minor: string; acknowledged_at: string | null }>(
      `SELECT channel, display_code, state, attention_reason, guest_name, owed_minor::text, acknowledged_at::text FROM public.external_orders ORDER BY channel DESC`);
    expect(rows).toEqual([
      { channel: 'wolt', display_code: 'K7R2', state: 'ordered_in_kitchen', attention_reason: null, guest_name: 'Mirza K', owed_minor: '2700', acknowledged_at: null },
      { channel: 'glovo', display_code: 'G55A', state: 'needs_attention', attention_reason: 'unmapped_lines', guest_name: 'Ana P', owed_minor: '3050', acknowledged_at: null },
    ]);
  });

  it('the orders are real kitchen orders on the take-away table, with a note naming the dish the menu does not have', async () => {
    const { rows } = await db.query<{ code: string; table_number: number; takeaway: boolean; status: string; notes: string | null; lines: number }>(
      `SELECT e.display_code AS code, t.table_number, t.is_takeaway AS takeaway, o.status::text, o.notes,
              (SELECT count(*)::int FROM public.order_items oi WHERE oi.order_id = o.id) AS lines
         FROM public.external_orders e JOIN public.orders o ON o.id = e.order_id
         JOIN public.table_sessions s ON s.id = e.check_id JOIN public.tables t ON t.id = s.table_id ORDER BY e.display_code DESC`);
    expect(rows).toEqual([
      { code: 'K7R2', table_number: 0, takeaway: true, status: 'pending', notes: 'Please ring the bell twice', lines: 3 },
      { code: 'G55A', table_number: 0, takeaway: true, status: 'pending', notes: 'NOT ON THE MENU: 1 x Pizza Margherita', lines: 1 },
    ]);
  });

  it('a second run changes nothing, and nothing was paid or sent to a fiscal adapter', async () => {
    const before = await n(`SELECT count(*)::int AS n FROM public.orders`);
    await seedDelivery({ query: (sql: string, params?: unknown[]) => db.query(sql, params as never[]), exec: (sql: string) => db.exec(sql) } as never, new Date());
    expect(await n(`SELECT count(*)::int AS n FROM public.external_orders`)).toBe(2);
    expect(await n(`SELECT count(*)::int AS n FROM public.orders`)).toBe(before);
    expect(await n(`SELECT count(*)::int AS n FROM public.payments WHERE check_id IN (SELECT check_id FROM public.external_orders)`)).toBe(0);
    expect(await n(`SELECT count(*)::int AS n FROM public.fiscal_documents`)).toBe(0);
  });
});
