/**
 * Demo seed for delivery orders (i6/delivery): Casa Demo has the "Delivery orders" switch on, with two sample orders of
 * today so the kitchen card, the alarm and the counter list can be shown.
 *
 *   - Wolt "K7R2", Mirza: a Casa Burger with fries and two cappuccinos, in the kitchen (state ordered_in_kitchen), with
 *     a 3.00 KM discount the restaurant funded itself.
 *   - Glovo "G55A", Ana: a Casa Burger, and a pizza the menu does not have. The burger is in the kitchen; the pizza is
 *     written in the kitchen note, and the row NEEDS ATTENTION (unmapped_lines): the alarm rings until someone says
 *     "Got it", and the counter list offers to match the pizza to a dish.
 * Made through external_order_ingest (the service-side intake, which nothing else calls yet), so they are real orders on the
 * hidden take-away table: the kitchen, the counter list and the reports show them as they would any other.
 *
 * Called by seedPhase1() on the first seed and on every keepAlive, so it is idempotent: the switch only when the
 * restaurant has no row for it (an admin's later change is theirs), and each order keyed by the business day (a redelivery
 * of the same platform order id changes nothing). No platform is contacted: the data is made up, with no real customer.
 */
import type { SqlDb } from '../../backend/types';
import { RESTAURANT } from '../../brand';
import { ITEM } from '../menu';

const VENUE = RESTAURANT.dbId;

const SAMPLES = [
  {
    n: 1,
    order: {
      channel: 'wolt', display_code: 'K7R2', version: '1', type: 'instant', currency: 'BAM',
      customer: { name: 'Mirza K' },
      comment: 'Please ring the bell twice',
      merchant_discount_minor: 300, platform_discount_minor: 200, fee_minor: 199, tip_minor: 100,
      lines: [
        { external_id: 'wolt-casa-burger', menu_item_id: ITEM.casaBurger, name: 'Casa Burger', quantity: 1, unit_price_minor: 1650 },
        { external_id: 'wolt-fries', menu_item_id: ITEM.fries, name: 'Parmesan Fries', quantity: 1, unit_price_minor: 650 },
        { external_id: 'wolt-cappuccino', menu_item_id: ITEM.cappuccino, name: 'Cappuccino', quantity: 2, unit_price_minor: 350 },
      ],
    },
  },
  {
    n: 2,
    order: {
      channel: 'glovo', display_code: 'G55A', version: '1', type: 'instant', currency: 'BAM',
      customer: { name: 'Ana P' },
      merchant_discount_minor: 0, fee_minor: 249,
      lines: [
        { external_id: 'glovo-casa-burger', menu_item_id: ITEM.casaBurger, name: 'Casa Burger', quantity: 1, unit_price_minor: 1650 },
        { external_id: 'glovo-pizza-margherita', name: 'Pizza Margherita', quantity: 1, unit_price_minor: 1400 },
      ],
    },
  },
];

export async function seedDelivery(db: SqlDb, _now: Date): Promise<void> {
  // A database without the delivery migration has nothing to seed into.
  const ready = await db.query<{ ok: boolean }>(`SELECT to_regprocedure('public.external_order_ingest(uuid,jsonb)') IS NOT NULL AS ok`);
  if (!ready.rows[0]?.ok) return;

  await db.query(
    `INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1::text::uuid, 'delivery', true)
     ON CONFLICT (venue_id, feature) DO NOTHING`, [VENUE]);

  try {
    const day = (await db.query<{ day: string }>(`SELECT public.business_day(public.menu_time_now())::text AS day`)).rows[0]?.day ?? '';
    for (const s of SAMPLES) {
      await db.query(
        `SELECT public.external_order_ingest($1::text::uuid, $2::jsonb)`,
        [VENUE, JSON.stringify({ ...s.order, external_order_id: `casa-demo-${s.order.channel}-${s.n}-${day}` })]);
    }
  } catch (error) {
    // The demo opens without the sample delivery orders rather than not at all.
    console.warn('[demo] could not seed the delivery orders', error);
  }
}
