/**
 * @vitest-environment node
 *
 * Phase 1, W0: the shared contracts (docs/architecture/phase1.md section 2),
 * against a real PostgreSQL (PGlite) with every migration applied.
 *
 *   - money helpers and the minor-unit bridges
 *   - the order_items snapshot columns and their defaults
 *   - the ledger (payments, allocations, adjustments) is written only inside a
 *     money RPC, never deleted, and has no surcharge kind
 *   - card tips and fiscal adapters are locked behind flags with legal guards
 *   - has_permission: admin all, staff the defaults plus grants
 *   - emit_event and the event names match src/contracts/events.ts
 *   - idem_begin / idem_finish: replay, conflict
 *   - check_view: the totals and who may read it
 *   - src/integrations/supabase/types.ts is what the migrations produce
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';
// @ts-expect-error -- plain JS script, no types needed
import { generateDbTypes, TYPES_PATH } from '../../scripts/gen-db-types.mjs';
import { EVENT_TYPES } from '../../src/contracts/events';
import { FEATURES, DEFAULT_STAFF_PERMISSIONS, GRANTABLE_PERMISSIONS } from '../../src/contracts/audit';
import { FISCAL_JURISDICTIONS } from '../../src/contracts/fiscal';
import { PAYMENT_METHODS } from '../../src/contracts/payment';
import { ADJUSTMENT_KINDS, LINE_SOURCES } from '../../src/contracts/order';

type Db = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
};

let db: Db;

const VENUE = 'a5000000-0000-4000-8000-000000000001';
const OTHER_VENUE = 'a5000000-0000-4000-8000-000000000002';
const OWNER = '11111111-1111-1111-1111-111111111111';
const MANAGER = '33333333-3333-3333-3333-333333333333';
const WAITER = '22222222-2222-2222-2222-222222222222';
const STRANGER = '44444444-4444-4444-4444-444444444444';
const SESSION = 'eeeeeeee-0000-0000-0000-000000000001';
const TOKEN = 'sess-token-7';
const BURGER = 'cccccccc-0000-0000-0000-000000000001';
const FRIES = 'cccccccc-0000-0000-0000-000000000002';

async function seed() {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.financial_ctx', 'on', false);
    TRUNCATE public.payment_allocations, public.payments, public.check_adjustments, public.domain_events,
             public.idempotency_keys, public.venue_features, public.staff_permissions,
             public.audit_log, public.order_ticket_events, public.order_items, public.orders,
             public.table_sessions, public.tables, public.menu_items, public.subcategories, public.categories,
             public.order_code_counters
      RESTART IDENTITY CASCADE;
    SELECT set_config('tirumi.financial_ctx', '', false);
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    UPDATE public.restaurant_settings
       SET ordering_enabled = true, online_card_enabled = false, pay_at_table_enabled = true,
           fiscal_jurisdiction = 'ba-fbih', currency = 'BAM';

    INSERT INTO auth.users(id, email) VALUES
      ('${OWNER}', 'owner@zelenabasta.example'), ('${MANAGER}', 'manager@zelenabasta.example'),
      ('${WAITER}', 'waiter@zelenabasta.example'), ('${STRANGER}', 'waiter@starimlin.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${OWNER}', 'admin', NULL), ('${MANAGER}', 'admin', '${VENUE}'),
      ('${WAITER}', 'staff', '${VENUE}'), ('${STRANGER}', 'staff', '${OTHER_VENUE}');

    INSERT INTO public.categories(id, name, sort_order) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Food', 1);
    INSERT INTO public.subcategories(id, category_id, name, sort_order)
      VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Burgers', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available) VALUES
      ('${BURGER}', 'bbbbbbbb-0000-0000-0000-000000000001', 'House Burger', 18.50, true),
      ('${FRIES}', 'bbbbbbbb-0000-0000-0000-000000000001', 'French Fries', 6.00, true);
    INSERT INTO public.tables(id, table_number) VALUES ('dddddddd-0000-0000-0000-000000000001', 7);
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name)
      VALUES ('${SESSION}', 'dddddddd-0000-0000-0000-000000000001', '${TOKEN}', true, 'Amina');
  `);
}

async function placeOrder(items: unknown[]) {
  await actAs(db, null);
  const { rows } = await db.query<{ r: { order_id: string } }>(
    `SELECT public.guest_place_order($1, $2, 'Amina', 'cash', $3::jsonb, 0) AS r`,
    [SESSION, TOKEN, JSON.stringify(items)]);
  return rows[0].r.order_id;
}

/** Runs SQL inside a "money RPC" context, as E's functions will. */
async function asMoneyRpc<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  await db.exec(`BEGIN; SELECT set_config('tirumi.financial_ctx', 'on', true); SELECT public.use_venue('${VENUE}');`);
  try {
    const r = await db.query<T>(sql, params);
    await db.exec('COMMIT');
    return r;
  } catch (e) {
    await db.exec('ROLLBACK');
    throw e;
  }
}

const checkList = async (constraint: string): Promise<string[]> => {
  const { rows } = await db.query<{ def: string }>(
    `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = $1`, [constraint]);
  return [...rows[0].def.matchAll(/'([^']+)'::text/g)].map((m) => m[1]);
};

beforeAll(async () => {
  db = (await createTestDatabase({ quiet: true })) as unknown as Db;
}, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(seed);

describe('money (2.1)', () => {
  it('converts both ways, half away from zero', async () => {
    const { rows } = await db.query<Record<string, string>>(
      `SELECT public.to_minor(12.5)::text AS a, public.to_minor(0.005)::text AS b, public.to_minor(-0.005)::text AS c,
              public.from_minor(1250)::text AS d, public.to_minor(NULL)::text AS e`);
    expect(rows[0]).toEqual({ a: '1250', b: '1', c: '-1', d: '12.50', e: null });
  });

  it('bridges the old KM columns: orders.total_minor, order_items.unit_price_minor', async () => {
    const id = await placeOrder([{ menu_item_id: BURGER, quantity: 2 }]);
    const { rows } = await db.query<{ total_minor: string; unit_price_minor: string }>(
      `SELECT o.total_minor::text, oi.unit_price_minor::text FROM public.orders o JOIN public.order_items oi ON oi.order_id = o.id WHERE o.id = $1`, [id]);
    expect(rows[0]).toEqual({ total_minor: '3700', unit_price_minor: '1850' });
  });

  it('has a currency per venue (BAM by default)', async () => {
    const { rows } = await db.query<{ currency: string }>(`SELECT currency FROM public.restaurant_settings WHERE venue_id = $1`, [VENUE]);
    expect(rows[0].currency).toBe('BAM');
    await expect(db.query(`UPDATE public.restaurant_settings SET currency = 'km' WHERE venue_id = $1`, [VENUE])).rejects.toThrow(/currency_check/);
  });
});

describe('VAT and jurisdiction (2.2)', () => {
  it('lists exactly the contract jurisdictions; rs is Serbia, ba-srp is Republika Srpska', async () => {
    expect((await checkList('restaurant_settings_fiscal_jurisdiction_check')).sort()).toEqual([...FISCAL_JURISDICTIONS].sort());
  });

  it('keeps VAT in basis points', async () => {
    await expect(db.query(`UPDATE public.menu_items SET tax_rate_bp = 10001 WHERE id = $1`, [BURGER])).rejects.toThrow(/tax_rate_bp/);
    await db.query(`UPDATE public.menu_items SET tax_rate_bp = 1700 WHERE id = $1`, [BURGER]);
    const { rows } = await db.query<{ d: number }>(`SELECT default_tax_rate_bp AS d FROM public.restaurant_settings WHERE venue_id = $1`, [VENUE]);
    expect(rows[0].d).toBe(1700);
  });
});

describe('line snapshot (2.3)', () => {
  it('fills the new columns with their defaults for an existing guest order', async () => {
    // An unknown key is ignored (2.3); no `modifiers` here, so this holds before and after workstream A.
    const id = await placeOrder([{ menu_item_id: FRIES, quantity: 1, some_future_key: true }]);
    const { rows } = await db.query<Record<string, unknown>>(
      `SELECT modifiers, added_via, added_by, guest_label, client_line_id FROM public.order_items WHERE order_id = $1`, [id]);
    expect(rows[0]).toEqual({ modifiers: [], added_via: 'guest', added_by: null, guest_label: null, client_line_id: null });
  });

  it('accepts only the contract line sources and an array of modifiers', async () => {
    expect((await checkList('order_items_added_via_check')).sort()).toEqual([...LINE_SOURCES].sort());
    const id = await placeOrder([{ menu_item_id: FRIES, quantity: 1 }]);
    await expect(db.query(`UPDATE public.order_items SET modifiers = '{}'::jsonb WHERE order_id = $1`, [id])).rejects.toThrow(/modifiers_check/);
  });
});

describe('the ledger (2.4, 2.5)', () => {
  it('lists exactly the contract payment methods and adjustment kinds (no surcharge)', async () => {
    expect((await checkList('payments_method_check')).sort()).toEqual([...PAYMENT_METHODS].sort());
    expect((await checkList('check_adjustments_kind_check')).sort()).toEqual([...ADJUSTMENT_KINDS].sort());
    expect((await checkList('check_adjustments_kind_check')).some((k) => /surcharge|fee/.test(k))).toBe(false);
  });

  it('refuses a payment written outside a money RPC, even by the server role', async () => {
    await expect(db.query(
      `INSERT INTO public.payments(check_id, kind, method, amount_minor, currency, idempotency_key)
       VALUES ($1, 'sale', 'cash', 1000, 'BAM', 'key-outside-rpc')`, [SESSION])).rejects.toThrow(/till functions/);
  });

  it('takes a payment, its allocation and an adjustment inside a money RPC, and inherits the venue', async () => {
    const order = await placeOrder([{ menu_item_id: BURGER, quantity: 1 }]);
    const { rows: [line] } = await db.query<{ id: string }>(`SELECT id FROM public.order_items WHERE order_id = $1`, [order]);
    const { rows: [p] } = await asMoneyRpc<{ id: string; venue_id: string }>(
      `INSERT INTO public.payments(check_id, kind, method, amount_minor, currency, idempotency_key)
       VALUES ($1, 'sale', 'cash', 1850, 'BAM', 'key-payment-0001') RETURNING id, venue_id`, [SESSION]);
    expect(p.venue_id).toBe(VENUE);
    await asMoneyRpc(`INSERT INTO public.payment_allocations(payment_id, order_item_id, quantity, amount_minor) VALUES ($1, $2, 1, 1850)`, [p.id, line.id]);
    await asMoneyRpc(
      `INSERT INTO public.check_adjustments(check_id, kind, value, amount_minor, reason, idempotency_key)
       VALUES ($1, 'discount_amount', 100, 100, 'regular guest', 'key-adjust-0001')`, [SESSION]);
    // Never deleted, not even inside the RPC context.
    await expect(asMoneyRpc(`DELETE FROM public.payments WHERE id = $1`, [p.id])).rejects.toThrow(/never deleted/);
    // The same idempotency key cannot be used twice in a venue.
    await expect(asMoneyRpc(
      `INSERT INTO public.payments(check_id, kind, method, amount_minor, currency, idempotency_key)
       VALUES ($1, 'sale', 'cash', 1, 'BAM', 'key-payment-0001')`, [SESSION])).rejects.toThrow(/idempotency_key/);
  });

  it('requires a reason on a refund and on every adjustment', async () => {
    await expect(asMoneyRpc(
      `INSERT INTO public.payments(check_id, kind, method, amount_minor, currency, idempotency_key)
       VALUES ($1, 'refund', 'cash', 100, 'BAM', 'key-refund-0001')`, [SESSION])).rejects.toThrow(/reason_check/);
    await expect(asMoneyRpc(
      `INSERT INTO public.check_adjustments(check_id, kind, value, amount_minor, reason, idempotency_key)
       VALUES ($1, 'comp', 0, 500, '  ', 'key-adjust-0002')`, [SESSION])).rejects.toThrow(/reason_check/);
  });

  it('lets staff read the ledger of their own restaurant only, and guests not at all', async () => {
    await asMoneyRpc(
      `INSERT INTO public.payments(check_id, kind, method, amount_minor, currency, idempotency_key)
       VALUES ($1, 'sale', 'cash', 500, 'BAM', 'key-read-00001')`, [SESSION]);
    await db.exec(`SET ROLE authenticated`);
    try {
      await actAs(db, WAITER);
      expect((await db.query(`SELECT id FROM public.payments`)).rows).toHaveLength(1);
      await expect(db.query(
        `INSERT INTO public.payments(check_id, kind, method, amount_minor, currency, idempotency_key)
         VALUES ('${SESSION}', 'sale', 'cash', 1, 'BAM', 'key-direct-0001')`)).rejects.toThrow();
      await actAs(db, STRANGER);
      expect((await db.query(`SELECT id FROM public.payments`)).rows).toHaveLength(0);
    } finally {
      await db.exec('RESET ROLE');
    }
    await db.exec(`SET ROLE anon`);
    try {
      await actAs(db, null);
      await expect(db.query(`SELECT id FROM public.payments`)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec('RESET ROLE');
    }
  });
});

describe('flags and the legal guards (2.11)', () => {
  it('lists exactly the contract features', async () => {
    expect((await checkList('venue_features_feature_check')).sort()).toEqual([...FEATURES].sort());
  });

  it('refuses a card tip until card_tips is on, and refuses card_tips in BiH without a legal opinion', async () => {
    const tip = () => asMoneyRpc(
      `INSERT INTO public.payments(check_id, kind, method, amount_minor, tip_minor, currency, idempotency_key)
       VALUES ($1, 'sale', 'pos_terminal', 2000, 200, 'BAM', 'key-tip-${Math.random().toString(36).slice(2, 10)}')`, [SESSION]);
    await expect(tip()).rejects.toThrow(/Card tips are not switched on/);
    // A cash tip is fine.
    await asMoneyRpc(
      `INSERT INTO public.payments(check_id, kind, method, amount_minor, tip_minor, currency, idempotency_key)
       VALUES ($1, 'sale', 'cash', 2000, 200, 'BAM', 'key-cash-tip-01')`, [SESSION]);
    await expect(db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1, 'card_tips', true)`, [VENUE]))
      .rejects.toThrow(/legal opinion/);
    await db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled, config) VALUES ($1, 'card_tips', true, '{"legal_opinion_ref":"PU FBiH 01-2027"}')`, [VENUE]);
    await tip();
  });

  it('allows card tips in Croatia without an opinion', async () => {
    await db.query(`UPDATE public.restaurant_settings SET fiscal_jurisdiction = 'hr', currency = 'EUR' WHERE venue_id = $1`, [VENUE]);
    await db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1, 'card_tips', true)`, [VENUE]);
  });

  it('switches a fiscal adapter on only for its jurisdiction; the FBiH one only with an opinion', async () => {
    await expect(db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1, 'fiscal.hr', true)`, [VENUE]))
      .rejects.toThrow(/does not apply/);
    await expect(db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1, 'fiscal.ba_fbih_tring', true)`, [VENUE]))
      .rejects.toThrow(/Porezna uprava opinion/);
    await db.query(`UPDATE public.restaurant_settings SET fiscal_jurisdiction = 'ba-srp' WHERE venue_id = $1`, [VENUE]);
    await db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1, 'fiscal.ba_srp_ofs', true)`, [VENUE]);
    // Off is always allowed.
    await db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1, 'fiscal.rs_esir', false)`, [VENUE]);
  });

  it('lets a manager switch product features but never the locked ones', async () => {
    await db.exec(`SET ROLE authenticated`);
    try {
      await actAs(db, MANAGER);
      // current_venue() is the manager's own restaurant (their role row).
      await db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1, 'modifiers', true)`, [VENUE]);
      await expect(db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled, config) VALUES ($1, 'card_tips', true, '{"legal_opinion_ref":"x"}')`, [VENUE]))
        .rejects.toThrow();
      await actAs(db, WAITER);
      await expect(db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1, 'crm', true)`, [VENUE])).rejects.toThrow();
      const { rows } = await db.query<{ on: boolean }>(`SELECT public.feature_enabled($1, 'modifiers') AS on`, [VENUE]);
      expect(rows[0].on).toBe(true);
    } finally {
      await db.exec('RESET ROLE');
    }
  });
});

describe('permissions (2.11)', () => {
  const has = async (user: string | null, perm: string, venue = VENUE) => {
    await actAs(db, user);
    const { rows } = await db.query<{ ok: boolean }>(`SELECT public.has_permission($1, $2) AS ok`, [venue, perm]);
    await actAs(db, null);
    return rows[0].ok;
  };

  it('matches the contract list', async () => {
    expect((await checkList('staff_permissions_permission_check')).sort())
      .toEqual([...DEFAULT_STAFF_PERMISSIONS, ...GRANTABLE_PERMISSIONS].sort());
  });

  it('gives admins everything, staff the defaults, and the rest only when granted', async () => {
    expect(await has(MANAGER, 'line.void')).toBe(true);
    expect(await has(OWNER, 'crm.export')).toBe(true);
    for (const p of DEFAULT_STAFF_PERMISSIONS) expect(await has(WAITER, p)).toBe(true);
    expect(await has(WAITER, 'line.void')).toBe(false);
    await db.query(`INSERT INTO public.staff_permissions(venue_id, user_id, permission) VALUES ($1, $2, 'line.void')`, [VENUE, WAITER]);
    expect(await has(WAITER, 'line.void')).toBe(true);
    expect(await has(STRANGER, 'order.take')).toBe(false);
    expect(await has(null, 'order.take')).toBe(false);
  });
});

describe('events (2.8)', () => {
  it('has exactly the event names of src/contracts/events.ts', async () => {
    expect((await checkList('domain_events_type_check')).sort()).toEqual([...EVENT_TYPES].sort());
  });

  it('emits into the outbox in the caller\'s venue, and refuses unknown types', async () => {
    await db.query(`SELECT public.use_venue($1)`, [VENUE]);
    const { rows: [e] } = await db.query<{ id: string }>(
      `SELECT public.emit_event('check.opened', 'check', $1, '{"check_id":"x"}'::jsonb, 'key-event-0001') AS id`, [SESSION]);
    const { rows } = await db.query<Record<string, unknown>>(`SELECT venue_id, type, published_at FROM public.domain_events WHERE event_id = $1`, [e.id]);
    expect(rows[0]).toEqual({ venue_id: VENUE, type: 'check.opened', published_at: null });
    await expect(db.query(`SELECT public.emit_event('order.surcharged', 'order', $1, '{}'::jsonb)`, [SESSION])).rejects.toThrow(/type_check/);
  });

  it('is not callable by signed-in users or guests', async () => {
    for (const role of ['authenticated', 'anon']) {
      await db.exec(`SET ROLE ${role}`);
      try {
        await expect(db.query(`SELECT public.emit_event('check.opened', 'check', '${SESSION}', '{}'::jsonb)`)).rejects.toThrow(/permission denied/);
      } finally {
        await db.exec('RESET ROLE');
      }
    }
  });
});

describe('idempotency (2.9)', () => {
  it('returns NULL the first time, the stored response on a replay, and refuses another request with the same key', async () => {
    await db.query(`SELECT public.use_venue($1)`, [VENUE]);
    const begin = async (req: unknown) => (await db.query<{ r: unknown }>(
      `SELECT public.idem_begin('record_payment', 'key-idem-00001', $1::jsonb) AS r`, [JSON.stringify(req)])).rows[0].r;
    expect(await begin({ amount: 1000 })).toBeNull();
    await expect(begin({ amount: 1000 })).rejects.toThrow(/idempotency_in_progress/);
    await db.query(`SELECT public.idem_finish('record_payment', 'key-idem-00001', '{"payment_id":"p1"}'::jsonb)`);
    expect(await begin({ amount: 1000 })).toEqual({ payment_id: 'p1', replayed: true });
    await expect(begin({ amount: 2000 })).rejects.toThrow(/idempotency_conflict/);
  });

  it('needs a key, and purges old ones', async () => {
    await db.query(`SELECT public.use_venue($1)`, [VENUE]);
    await expect(db.query(`SELECT public.idem_begin('x', '', '{}'::jsonb)`)).rejects.toThrow(/key is required/);
    await db.query(`SELECT public.idem_begin('x', 'key-old-000001', '{}'::jsonb)`);
    await db.query(`UPDATE public.idempotency_keys SET created_at = now() - interval '8 days'`);
    const { rows } = await db.query<{ n: number }>(`SELECT public.idem_purge() AS n`);
    expect(rows[0].n).toBe(1);
  });
});

describe('check_view()', () => {
  it('returns the CheckView shape with gross, adjustments, paid and due in minor units', async () => {
    await placeOrder([{ menu_item_id: BURGER, quantity: 2 }, { menu_item_id: FRIES, quantity: 1 }]);
    await asMoneyRpc(
      `INSERT INTO public.check_adjustments(check_id, kind, value, amount_minor, reason, idempotency_key)
       VALUES ($1, 'discount_amount', 500, 500, 'birthday', 'key-cv-adjust1')`, [SESSION]);
    await asMoneyRpc(
      `INSERT INTO public.payments(check_id, kind, method, amount_minor, tip_minor, currency, idempotency_key)
       VALUES ($1, 'sale', 'cash', 2200, 200, 'BAM', 'key-cv-pay0001')`, [SESSION]);
    await actAs(db, WAITER);
    const { rows: [{ v }] } = await db.query<{ v: Record<string, unknown> & { orders: { lines: { menu_item_id: string }[] }[] } }>(
      `SELECT public.check_view($1) AS v`, [SESSION]);
    await actAs(db, null);
    expect(v).toMatchObject({
      check_id: SESSION, table_number: 7, status: 'open', currency: 'BAM',
      gross_minor: 4300, adjustments_minor: 500, paid_minor: 2000, due_minor: 1800,
    });
    expect(v.orders[0].lines).toHaveLength(2);
    expect(v.orders[0].lines.find((l) => l.menu_item_id === BURGER)).toMatchObject({ unit_price_minor: 1850, line_total_minor: 3700, added_via: 'guest', modifiers: [], voided_quantity: 0 });
  });

  it('counts an order paid the old way (record_table_payment) as paid', async () => {
    const order = await placeOrder([{ menu_item_id: FRIES, quantity: 1 }]);
    await actAs(db, WAITER);
    await db.query(`SELECT public.record_table_payment($1, 'cash')`, [order]);
    const { rows: [{ v }] } = await db.query<{ v: Record<string, number> }>(`SELECT public.check_view($1) AS v`, [SESSION]);
    await actAs(db, null);
    expect(v).toMatchObject({ gross_minor: 600, paid_minor: 600, due_minor: 0 });
  });

  it('refuses a waiter of another restaurant', async () => {
    await actAs(db, STRANGER);
    await expect(db.query(`SELECT public.check_view($1)`, [SESSION])).rejects.toThrow(/do not work at this restaurant/);
    await actAs(db, null);
  });
});

describe('generated types (4.3)', () => {
  it('src/integrations/supabase/types.ts is exactly what the migrations produce (run npm run db:types)', async () => {
    const expected = await generateDbTypes(db);
    const actual = readFileSync(TYPES_PATH, 'utf8').split(String.fromCharCode(13)).join('');
    expect(actual === expected, 'types.ts is out of date: run npm run db:types').toBe(true);
  });
});
