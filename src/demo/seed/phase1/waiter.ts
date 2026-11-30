/**
 * Demo seed for phase-1 workstream B, waiter ordering and the shared check
 * (docs/architecture/phase1.md 3B).
 *
 * Table 13 of Casa Demo is a table the waiter opened and has been serving from her phone:
 *
 *   - a first round rung in by Amra half an hour ago (a burger without onion for "Guest 1",
 *     a large oat-milk latte, lemonades), served;
 *   - a round of drinks a moment ago, still new, so "Another round" has something to repeat;
 *   - a shared cart two guests are putting together on their own phones (Kenan and Lejla),
 *     not sent yet: the waiter sees it on the table's check and can send it for them, and a
 *     phone that scans table 13 (/table/13?token=…) sees the cart and the tab at once.
 *
 * Everything goes through the app's own functions as the waiter's phone and the guests'
 * phones would call them (staff_open_check, staff_place_order, guest_cart_upsert_line), so
 * prices, tickets, the outbox and every rule in the migrations apply.
 *
 * Called on the first seed and on every keepAlive, so it is idempotent: while table 13 has
 * an open check, it does nothing. The demo guest's own table (5) is left free, and so are the
 * tables the live floor and the demo's tests seat.
 */
import { DemoBackend } from '../../backend/router';
import type { Identity, SqlDb } from '../../backend/types';
import { ACCOUNTS, RESTAURANT } from '../../brand';
import { ITEM } from '../menu';
import { DEMO_MODIFIER_IDS } from './modifiers';

/** The table the waiter serves from her phone in the demo. */
export const DEMO_WAITER_TABLE = 13;

const WAITER: Identity = { role: 'authenticated', sub: ACCOUNTS.waiter.id, email: ACCOUNTS.waiter.email };
const KITCHEN: Identity = { role: 'authenticated', sub: ACCOUNTS.kitchen.id, email: ACCOUNTS.kitchen.email };
const GUEST: Identity = { role: 'anon', sub: null, email: null };
const HEADERS = { 'x-venue': RESTAURANT.slug };

/** The two phones at the table: fixed ids, so a second run changes nothing. */
const PHONES = [
  { client: 'demo-phone-kenan', tag: 'de300000-0131', name: 'Kenan' },
  { client: 'demo-phone-lejla', tag: 'de300000-0132', name: 'Lejla' },
] as const;

export async function seedWaiter(db: SqlDb, now: Date): Promise<void> {
  // A database without workstream B's migration has nothing to seed into.
  const ready = await db.query<{ ok: boolean }>(`SELECT to_regprocedure('public.staff_place_order(uuid,jsonb,text,text)') IS NOT NULL AS ok`);
  if (!ready.rows[0]?.ok) return;

  const table = await db.query<{ id: string; open: boolean }>(
    `SELECT t.id, EXISTS (SELECT 1 FROM public.table_sessions s WHERE s.table_id = t.id AND s.is_active) AS open
       FROM public.tables t WHERE t.venue_id = $1::text::uuid AND t.table_number = $2::int`,
    [RESTAURANT.dbId, DEMO_WAITER_TABLE]);
  if (!table.rows[0] || table.rows[0].open) return;

  const backend = new DemoBackend(db);
  const stamp = now.getTime();
  /** A line id of this run: a check seeded hours ago had its own. */
  const lineId = (n: number) => `de300000-0000-4000-8000-${stamp.toString(16).padStart(11, '0').slice(-11)}${n}`;
  // Carts of tables that closed while the demo was shut (settled as a restore, with triggers off).
  await db.query(`DELETE FROM public.session_cart_lines l USING public.table_sessions s WHERE s.id = l.check_id AND NOT s.is_active`);
  const must = async <T>(name: string, args: Record<string, unknown>, who: Identity): Promise<T> => {
    const { data, error } = await backend.rpc<T>(name, args, who, HEADERS);
    if (error) throw new Error(`${name}: ${error.message}${error.details ? ` (${error.details})` : ''}`);
    return data as T;
  };

  try {
    const check = await must<{ check_id: string }>('staff_open_check', {
      _table_id: table.rows[0].id, _covers: 3, _idempotency_key: `demo-open-${DEMO_WAITER_TABLE}-${stamp}`,
    }, WAITER);

    // Round 1, half an hour ago: food and drinks, by guest, with options. Served since.
    const first = await must<{ order_id: string }>('staff_place_order', {
      _check_id: check.check_id, _idempotency_key: `demo-round-1-${stamp}`, _guest_label: null,
      _items: [
        { menu_item_id: ITEM.casaBurger, quantity: 1, guest_label: 'Guest 1', modifiers: [{ option_id: DEMO_MODIFIER_IDS.noOnion }, { option_id: DEMO_MODIFIER_IDS.extraCheese }] },
        { menu_item_id: ITEM.truffleRisotto, quantity: 1, guest_label: 'Guest 2' },
        { menu_item_id: ITEM.fries, quantity: 1 },
        { menu_item_id: ITEM.latte, quantity: 1, guest_label: 'Guest 2', modifiers: [{ option_id: DEMO_MODIFIER_IDS.sizeLarge }, { option_id: DEMO_MODIFIER_IDS.milkOat }] },
        { menu_item_id: ITEM.lemonMint, quantity: 2 },
      ],
    }, WAITER);
    for (const status of ['confirmed', 'preparing', 'ready', 'served']) {
      await must('staff_update_order_status', { _order_id: first.order_id, _status: status }, KITCHEN);
    }

    // Round 2, a moment ago: the drinks again. Still new on the kitchen's and the bar's screens.
    const second = await must<{ order_id: string }>('staff_place_order', {
      _check_id: check.check_id, _idempotency_key: `demo-round-2-${stamp}`, _guest_label: null,
      _items: [
        { menu_item_id: ITEM.lemonMint, quantity: 2 },
        { menu_item_id: ITEM.cappuccino, quantity: 1, guest_label: 'Guest 1' },
      ],
    }, WAITER);

    // What two of the guests have put in the table's cart from their own phones, not sent yet.
    const session = await db.query<{ token: string }>(`SELECT token FROM public.table_sessions WHERE id = $1::text::uuid`, [check.check_id]);
    const token = session.rows[0]?.token;
    const cart: [phone: (typeof PHONES)[number], line: Record<string, unknown>][] = [
      [PHONES[0], { client_line_id: lineId(1), menu_item_id: ITEM.cheesecake, quantity: 1 }],
      [PHONES[0], { client_line_id: lineId(2), menu_item_id: ITEM.espresso, quantity: 2 }],
      [PHONES[1], { client_line_id: lineId(3), menu_item_id: ITEM.cremeBrulee, quantity: 1 }],
      [PHONES[1], { client_line_id: lineId(4), menu_item_id: ITEM.flatWhite, quantity: 1, modifiers: [{ option_id: DEMO_MODIFIER_IDS.milkOat }] }],
    ];
    if (token) {
      for (const [phone, line] of cart) {
        await must('guest_cart_upsert_line', {
          _session_id: check.check_id, _session_token: token, _line: { ...line, guest_label: phone.name },
          _client_id: phone.client, _client_tag: phone.tag,
        }, GUEST);
      }
    }

    // Their clocks turned back, as a restore would (the audit trigger refuses these columns from the API).
    await db.exec('SET session_replication_role = replica');
    try {
      for (const [orderId, ago, served] of [[first.order_id, 31, true], [second.order_id, 2, false]] as const) {
        await db.query(
          `UPDATE public.orders o SET
             created_at = t.at, released_to_kitchen_at = t.at + interval '5 seconds',
             confirmed_at = CASE WHEN $3::boolean THEN t.at + interval '1 minute' END,
             preparing_at = CASE WHEN $3::boolean THEN t.at + interval '3 minutes' END,
             ready_at = CASE WHEN $3::boolean THEN t.at + interval '15 minutes' END,
             served_at = CASE WHEN $3::boolean THEN t.at + interval '17 minutes' END,
             updated_at = now()
           FROM (SELECT now() - make_interval(mins => $2::int) AS at) t
           WHERE o.id = $1::text::uuid`,
          [orderId, ago, served]);
        await db.query(
          `UPDATE public.order_items i SET
             created_at = o.created_at,
             started_at = CASE WHEN i.started_at IS NULL THEN NULL ELSE o.preparing_at END,
             ready_at = CASE WHEN i.ready_at IS NULL THEN NULL ELSE o.ready_at END,
             served_at = CASE WHEN i.served_at IS NULL THEN NULL ELSE o.served_at END
           FROM public.orders o WHERE o.id = i.order_id AND o.id = $1::text::uuid`,
          [orderId]);
        await db.query(
          `UPDATE public.order_ticket_events e SET created_at = o.created_at, updated_at = o.created_at + interval '8 seconds'
             FROM public.orders o WHERE o.id = e.order_id AND o.id = $1::text::uuid`,
          [orderId]);
      }
      await db.query(
        `UPDATE public.table_sessions SET opened_at = now() - interval '36 minutes',
                first_order_at = now() - interval '31 minutes', last_served_at = now() - interval '14 minutes'
          WHERE id = $1::text::uuid`,
        [check.check_id]);
      await db.query(`UPDATE public.session_cart_lines SET created_at = now() - interval '3 minutes', updated_at = now() - interval '1 minute' WHERE check_id = $1::text::uuid`, [check.check_id]);
    } finally {
      await db.exec('SET session_replication_role = origin');
    }
  } catch (error) {
    // The demo opens without the waiter's table rather than not at all.
    console.warn('[demo] could not seed the waiter\'s table', error);
  }
}
