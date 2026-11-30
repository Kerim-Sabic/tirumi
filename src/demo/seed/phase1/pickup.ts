/**
 * Demo seed for take-away and pickup (i3/pickup): Casa Demo takes take-away
 * orders, with two sample orders of today in different states.
 *
 * Called by seedPhase1() on the first seed and on every keepAlive, so it is
 * idempotent: the switch, settings and hours only when the restaurant has none
 * (an admin's later change is theirs), and today's two orders keyed by the
 * business day (a replay of the same checkout key changes nothing).
 *
 *   - Feature 'pickup' on; slots of 15 minutes, 6 orders each, 15 minutes'
 *     lead, the kitchen starts 10 minutes before; every day 07:00-23:00.
 *   - "Selma": two cappuccinos and an avocado toast, as soon as
 *     possible, made and READY at the counter (the kitchen marked it ready).
 *   - "Haris": a burger and a lemonade for the next free time at least half an
 *     hour away: RECEIVED, scheduled, no ticket until its time comes.
 * Placed through guest_place_pickup_order, so they are real orders on their
 * own checks: the counter list, the kitchen and the till show them as they
 * would any other. When the demo opens after the last slot of the day, there
 * are no times to book and nothing is placed.
 */
import { DemoBackend } from '../../backend/router';
import type { Identity, SqlDb } from '../../backend/types';
import { ACCOUNTS, RESTAURANT } from '../../brand';
import { ITEM } from '../menu';

const VENUE = RESTAURANT.dbId;
const KITCHEN: Identity = { role: 'authenticated', sub: ACCOUNTS.kitchen.id, email: ACCOUNTS.kitchen.email };
const GUEST: Identity = { role: 'anon', sub: null, email: null };
const HEADERS = { 'x-venue': RESTAURANT.slug };

/** The guests' made-up numbers: +387 61 555 0xx is not handed out to anyone. */
const SAMPLES = [
  { n: 1, name: 'Selma', phone: '+38761555011', when: 'asap' as const, ready: true,
    items: [{ menu_item_id: ITEM.cappuccino, quantity: 2 }, { menu_item_id: ITEM.avocadoToast, quantity: 1 }] },
  { n: 2, name: 'Haris', phone: '+38761555012', when: 'later' as const, ready: false,
    items: [{ menu_item_id: ITEM.casaBurger, quantity: 1 }, { menu_item_id: ITEM.fries, quantity: 1 }] },
];

export async function seedPickup(db: SqlDb, _now: Date): Promise<void> {
  // A database without the pickup migration has nothing to seed into.
  const ready = await db.query<{ ok: boolean }>(`SELECT to_regprocedure('public.guest_place_pickup_order(jsonb,timestamptz,text,text,uuid)') IS NOT NULL AS ok`);
  if (!ready.rows[0]?.ok) return;

  await db.query(
    `INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1::text::uuid, 'pickup', true)
     ON CONFLICT (venue_id, feature) DO NOTHING`, [VENUE]);
  const fresh = await db.query<{ venue_id: string }>(
    `INSERT INTO public.pickup_settings(venue_id, slot_minutes, max_orders_per_slot, lead_minutes, prep_minutes)
     VALUES ($1::text::uuid, 15, 6, 15, 10)
     ON CONFLICT (venue_id) DO NOTHING RETURNING venue_id`, [VENUE]);
  if (fresh.rows.length > 0) {
    await db.query(
      `INSERT INTO public.pickup_hours(venue_id, day_of_week, opens_at, closes_at)
       SELECT $1::text::uuid, d, '07:00', '23:00' FROM generate_series(1, 7) AS d
        WHERE NOT EXISTS (SELECT 1 FROM public.pickup_hours WHERE venue_id = $1::text::uuid)`, [VENUE]);
  }

  const backend = new DemoBackend(db);
  const must = async <T>(name: string, args: Record<string, unknown>, who: Identity): Promise<T> => {
    const { data, error } = await backend.rpc<T>(name, args, who, HEADERS);
    if (error) throw new Error(`${name}: ${error.message}${error.details ? ` (${error.details})` : ''}`);
    return data as T;
  };

  try {
    const day = (await db.query<{ day: string }>(`SELECT public.business_day(public.menu_time_now())::text AS day`)).rows[0]?.day ?? '';
    for (const s of SAMPLES) {
      const clientOrderId = (await db.query<{ id: string }>(`SELECT md5($1)::uuid::text AS id`, [`casa-demo:pickup:${s.n}:${day}`])).rows[0].id;
      const existing = await db.query(`SELECT 1 FROM public.pickup_orders WHERE client_order_id = $1::text::uuid`, [clientOrderId]);
      if (existing.rows.length > 0) continue;

      const state = await must<{ asap: { available: boolean }; slots: { start: string; available: boolean }[] }>('guest_get_pickup', {}, GUEST);
      let pickupAt: string | null = null;
      if (s.when === 'asap') {
        if (!state.asap.available) continue;
      } else {
        const later = state.slots.filter((x) => x.available && new Date(x.start).getTime() >= Date.now() + 30 * 60_000);
        if (!later[0]) continue;
        pickupAt = later[0].start;
      }
      const placed = await must<{ pickup_id: string }>('guest_place_pickup_order', {
        _items: s.items, _pickup_at: pickupAt, _guest_name: s.name, _phone: s.phone, _client_order_id: clientOrderId,
      }, GUEST);
      if (s.ready) {
        await must('staff_pickup_ready', { _pickup_id: placed.pickup_id, _idempotency_key: `demo-pickup-ready-${clientOrderId}` }, KITCHEN);
      }
    }
  } catch (error) {
    // The demo opens without the sample pickup orders rather than not at all.
    console.warn('[demo] could not seed the pickup orders', error);
  }
}
