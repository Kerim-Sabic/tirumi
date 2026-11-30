/**
 * @vitest-environment node
 *
 * Phase 1, workstream F: the connector layer and fiscal documents
 * (docs/architecture/phase1.md 3F, F's must-pass cases in 4.5), against a real
 * PostgreSQL (PGlite). Calls made without a signed-in user stand for the
 * service role (the dispatcher, the connector-api and connector-agent functions).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';
import { EVENT_TYPES } from '../../src/contracts/events';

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
const OTHER_MANAGER = '55555555-5555-5555-5555-555555555555';
const S1 = 'eeeeeeee-0000-0000-0000-000000000001';
const BURGER = 'cccccccc-0000-0000-0000-000000000001';
const COLA = 'cccccccc-0000-0000-0000-000000000003';
const OTHER_ITEM = 'cccccccc-0000-0000-0000-000000000009';

let keyN = 0;
const key = () => `key-f-${(++keyN).toString().padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;

async function seed() {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.financial_ctx', 'on', false);
    TRUNCATE public.fiscal_counters, public.fiscal_documents, public.connector_item_map, public.connector_deliveries,
             public.connectors, public.z_reports, public.cash_movements, public.payment_allocations, public.payments,
             public.shifts, public.check_adjustments, public.domain_events, public.idempotency_keys, public.venue_features,
             public.staff_permissions, public.audit_log, public.order_ticket_events, public.order_items, public.orders,
             public.bill_requests, public.table_sessions, public.tables, public.menu_items, public.subcategories,
             public.categories, public.order_code_counters, public.waiters
      RESTART IDENTITY CASCADE;
    SELECT set_config('tirumi.financial_ctx', '', false);
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    UPDATE public.restaurant_settings
       SET ordering_enabled = true, online_card_enabled = false, pay_at_table_enabled = true,
           fiscal_jurisdiction = 'ba-fbih', currency = 'BAM', require_fiscal_number = false;
    INSERT INTO auth.users(id, email) VALUES
      ('${MANAGER}', 'manager@zelenabasta.example'), ('${WAITER}', 'amra@zelenabasta.example'),
      ('${STRANGER}', 'waiter@starimlin.example'), ('${OTHER_MANAGER}', 'manager@starimlin.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${MANAGER}', 'admin', '${VENUE}'), ('${WAITER}', 'staff', '${VENUE}'),
      ('${STRANGER}', 'staff', '${OTHER_VENUE}'), ('${OTHER_MANAGER}', 'admin', '${OTHER_VENUE}');
    INSERT INTO public.waiters(id, user_id, display_name, venue_id) VALUES
      ('f0000000-0000-0000-0000-000000000001', '${WAITER}', 'Amra', '${VENUE}');
    INSERT INTO public.categories(id, name, sort_order, venue_id) VALUES
      ('aaaaaaaa-0000-0000-0000-000000000001', 'Food', 1, '${VENUE}'),
      ('aaaaaaaa-0000-0000-0000-000000000002', 'Food', 1, '${OTHER_VENUE}');
    INSERT INTO public.subcategories(id, category_id, name, sort_order) VALUES
      ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Burgers', 1),
      ('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', 'Pasta', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available, tax_rate_bp) VALUES
      ('${BURGER}', 'bbbbbbbb-0000-0000-0000-000000000001', 'House Burger', 18.50, true, 2500),
      ('${COLA}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Coca-Cola', 3.50, true, 2500),
      ('${OTHER_ITEM}', 'bbbbbbbb-0000-0000-0000-000000000002', 'Tagliatelle', 14.00, true, 1700);
    INSERT INTO public.tables(id, table_number, venue_id) VALUES
      ('dddddddd-0000-0000-0000-000000000001', 7, '${VENUE}'), ('dddddddd-0000-0000-0000-000000000002', 8, '${VENUE}');
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name) VALUES
      ('${S1}', 'dddddddd-0000-0000-0000-000000000001', 'tok-7', true, 'Amina');
  `);
}

async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []): Promise<T> {
  await actAs(db, user);
  try {
    const { rows } = await db.query<{ r: T }>(sql, params);
    return rows[0]?.r;
  } finally {
    await actAs(db, null);
  }
}
async function fails(user: string | null, sql: string, params: unknown[] = []): Promise<string> {
  try {
    await as(user, sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`expected a failure: ${sql}`);
}
/** Test-only nudges of fiscal_documents (move a timer, expire a lease) inside the fiscal context. */
const tweak = (sql: string) =>
  db.exec(`SELECT set_config('tirumi.fiscal_ctx', 'on', false); ${sql}; SELECT set_config('tirumi.fiscal_ctx', '', false);`);
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const all = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

async function order(items: { menu_item_id: string; quantity: number }[]) {
  const r = await as<{ order_id: string }>(null,
    `SELECT public.guest_place_order($1, 'tok-7', 'Guest', 'cash', $2::jsonb, 0) AS r`, [S1, JSON.stringify(items)]);
  return r.order_id;
}
const pay = (amount: number, opts: { allocations?: unknown; k?: string } = {}) =>
  as<{ payment_id: string }>(WAITER, `SELECT public.record_payment($1, 'cash', $2, 0, $3::jsonb, NULL, NULL, $4) AS r`,
    [S1, amount, opts.allocations ? JSON.stringify(opts.allocations) : null, opts.k ?? key()]);

/** Switch a locked flag the way the integrator does (no signed-in user). */
async function flag(feature: string, enabled = true, config: Record<string, unknown> = {}, venue = VENUE) {
  await actAs(db, null);
  await db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled, config) VALUES ($1, $2, $3, $4::jsonb)
                  ON CONFLICT (venue_id, feature) DO UPDATE SET enabled = EXCLUDED.enabled, config = EXCLUDED.config`,
    [venue, feature, enabled, JSON.stringify(config)]);
}
const jurisdiction = (j: string, currency = 'BAM') =>
  db.query(`UPDATE public.restaurant_settings SET fiscal_jurisdiction = $1, currency = $2 WHERE venue_id = $3`, [j, currency, VENUE]);

const saveConnector = (c: Record<string, unknown>, user = MANAGER, k = key()) =>
  as<{ connector: { id: string; enabled: boolean; config: Record<string, unknown> }; token: string | null; replayed?: boolean }>(
    user, `SELECT public.admin_save_connector($1::jsonb, $2) AS r`, [JSON.stringify(c), k]);

const claim = (limit = 50, lease = 120) =>
  as<{ published: number; marked_unknown: number; deliveries: { delivery_id: string; attempt: number; url: string; envelope: { type: string; event_id: string; aggregate: { id: string }; payload: Record<string, unknown> } }[];
       fiscal_jobs: { document_id: string; mode: string; adapter: string; request: { lines: { name: string; quantity: number; unit_price_minor: number; tax_rate_bp: number; discount_minor: number }[]; payments: { amount_minor: number }[]; idempotency_key: string; sequence_no?: number } }[] }>(
    null, `SELECT public.connector_dispatch_claim($1, $2) AS r`, [limit, lease]);

const result = (doc: string, res: Record<string, unknown>, mode = 'issue') =>
  as<{ status: string; receipt_number?: string; replayed?: boolean }>(null,
    `SELECT public.fiscal_record_result($1, $2::jsonb, $3) AS r`, [doc, JSON.stringify(res), mode]);

const events = (type: string) => all<{ payload: Record<string, unknown>; aggregate_id: string }>(
  `SELECT payload, aggregate_id FROM public.domain_events WHERE type = $1 ORDER BY id`, [type]);
const audits = (action: string) => all<{ after_state: Record<string, unknown>; reason: string | null; correlation_id: string | null }>(
  `SELECT after_state, reason, correlation_id FROM public.audit_log WHERE action = $1 ORDER BY created_at`, [action]);

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(seed);

describe('contracts', () => {
  it('connectors can subscribe to exactly the event types of the outbox', async () => {
    const r = await one<{ t: string[] }>(`SELECT public.connector_event_types() AS t`);
    expect(r.t).toEqual([...EVENT_TYPES]);
  });

  it('the dispatcher, the API and the agent hub are server-only; admin and staff calls need a sign-in', async () => {
    const serverOnly = ['connector_dispatch_claim(integer, integer)', 'connector_delivery_result(uuid, boolean, text, integer)', 'connector_delivery_refuse(uuid, text)',
      'fiscal_record_result(uuid, jsonb, text)', 'connector_post_order(text, text, jsonb, text)',
      'connector_get_check(text, text)', 'connector_open_check(text, integer, integer, text)',
      'connector_menu_sync(text, jsonb, text)', 'connector_fiscal_confirmed(text, uuid, text, text)',
      'connector_agent_pull(text, integer)', 'connector_agent_fiscal_result(text, uuid, jsonb, text)'];
    for (const f of serverOnly) {
      const r = await one<{ anon: boolean; auth: boolean; svc: boolean }>(
        `SELECT has_function_privilege('anon', 'public.${f}', 'EXECUTE') anon,
                has_function_privilege('authenticated', 'public.${f}', 'EXECUTE') auth,
                has_function_privilege('service_role', 'public.${f}', 'EXECUTE') svc`);
      expect(r, f).toEqual({ anon: false, auth: false, svc: true });
    }
    for (const f of ['admin_save_connector(jsonb, text)', 'fiscal_record_manual(uuid, text, text)', 'set_order_fiscalization(uuid, text, text, text, text)']) {
      const r = await one<{ anon: boolean; auth: boolean }>(
        `SELECT has_function_privilege('anon', 'public.${f}', 'EXECUTE') anon, has_function_privilege('authenticated', 'public.${f}', 'EXECUTE') auth`);
      expect(r, f).toEqual({ anon: false, auth: true });
    }
    // The token hash never reaches a signed-in client.
    const c = await one<{ ok: boolean }>(`SELECT has_column_privilege('authenticated', 'public.connectors', 'token_hash', 'SELECT') ok`);
    expect(c.ok).toBe(false);
  });
});

describe('connectors (admin)', () => {
  it('a manager adds a webhook: the token is shown once, a replay returns none, and the change is audited', async () => {
    const k = key();
    const first = await saveConnector({ kind: 'webhook', name: 'Cloud till', config: { url: 'https://till.example/hooks' } }, MANAGER, k);
    expect(first.token).toMatch(/^[0-9a-f]{64}$/);
    expect(first.connector.enabled).toBe(false);
    const again = await saveConnector({ kind: 'webhook', name: 'Cloud till', config: { url: 'https://till.example/hooks' } }, MANAGER, k);
    expect(again.replayed).toBe(true);
    expect(again.token).toBeNull();
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM public.connectors`)).n).toBe(1);
    const stored = await one<{ token_hash: string }>(`SELECT token_hash FROM public.connectors`);
    expect(stored.token_hash).not.toBe(first.token);
    expect((await audits('connector.disabled')).length).toBe(1);
    // Same key, different request: conflict.
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'webhook', name: 'Other', config: { url: 'https://till.example/x' } }), k])).toContain('idempotency_conflict');
  });

  it('a waiter cannot, and a manager of another restaurant cannot change or see this one\'s', async () => {
    expect(await fails(WAITER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'webhook', name: 'x', config: { url: 'https://till.example' } }), key()])).toContain('Only a manager');
    const { connector } = await saveConnector({ kind: 'webhook', name: 'Cloud till', config: { url: 'https://till.example/hooks' } });
    expect(await fails(OTHER_MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ id: connector.id, enabled: true }), key()])).toContain('not found');
    await actAs(db, OTHER_MANAGER);
    await db.exec(`SET ROLE authenticated`);
    const seen = await db.query(`SELECT id FROM public.connectors`);
    await db.exec(`RESET ROLE`);
    await actAs(db, null);
    expect(seen.rows).toEqual([]);
  });

  it('refuses a secret in the settings and a plain-http webhook address', async () => {
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'webhook', name: 'x', config: { url: 'https://till.example', api_key: 'abc' } }), key()])).toContain('cannot hold a secret');
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'webhook', name: 'x', config: { url: 'http://till.example' } }), key()])).toContain('https://');
  });
});

describe('fiscal adapters are locked (legal guards in SQL)', () => {
  it('an adapter only in its own jurisdiction: hr-cis is refused in FBiH, rs-esir-service is Serbia', async () => {
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'fiscal', adapter: 'hr-cis', name: 'CIS', config: {} }), key()])).toContain('does not apply');
    await jurisdiction('ba-srp');
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'fiscal', adapter: 'rs-esir-service', name: 'ESIR', config: {} }), key()])).toContain('does not apply');
  });

  it('a manager cannot switch an adapter on until tirumi switches its flag on; production endpoints are refused', async () => {
    await jurisdiction('hr', 'EUR');
    const { connector } = await saveConnector({ kind: 'fiscal', adapter: 'hr-cis', name: 'CIS test', config: { oib: '12345678903' } });
    expect(connector.config.environment).toBe('test');
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ id: connector.id, enabled: true }), key()])).toContain('locked');
    // A manager cannot switch the flag either (W0 guard).
    expect(await fails(MANAGER, `INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'fiscal.hr', true)`)).toBeTruthy();
    await flag('fiscal.hr');
    const on = await saveConnector({ id: connector.id, enabled: true });
    expect(on.connector.enabled).toBe(true);
    expect((await audits('connector.enabled')).length).toBe(1);
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ id: connector.id, config: { oib: '12345678903', environment: 'production' } }), key()])).toContain('test environments only');
  });

  it('ba-fbih-tring cannot be enabled without legal_opinion_ref, and only as an emulator on a venue agent', async () => {
    const agent = await saveConnector({ kind: 'agent', name: 'Bar PC' });
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'fiscal', adapter: 'ba-fbih-tring', name: 'Tring', config: {} }), key()])).toContain('emulator');
    const { connector } = await saveConnector({ kind: 'fiscal', adapter: 'ba-fbih-tring', name: 'Tring', agent_id: agent.connector.id,
      config: { emulator: true, base_url: 'http://localhost:8085' } });
    // The flag itself refuses to switch on without an opinion on file (W0) ...
    expect(await fails(null, `INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'fiscal.ba_fbih_tring', true)`))
      .toContain('opinion');
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ id: connector.id, enabled: true }), key()])).toContain('locked');
    // ... and with the opinion reference the integrator can, and only then the adapter can be enabled.
    await flag('fiscal.ba_fbih_tring', true, { legal_opinion_ref: 'PU-FBiH opinion (test reference)' });
    expect((await saveConnector({ id: connector.id, enabled: true })).connector.enabled).toBe(true);
    // Leaving emulator mode is refused.
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ id: connector.id, config: { emulator: false, base_url: 'http://localhost:8085' } }), key()])).toContain('emulator');
  });

  it('the Tring emulator never fiscalises a real payment', async () => {
    const agent = await saveConnector({ kind: 'agent', name: 'Bar PC' });
    await flag('fiscal.ba_fbih_tring', true, { legal_opinion_ref: 'PU-FBiH opinion (test reference)' });
    await saveConnector({ kind: 'fiscal', adapter: 'ba-fbih-tring', name: 'Tring', agent_id: agent.connector.id, enabled: true,
      config: { emulator: true } });
    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(1850);
    await claim();
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM public.fiscal_documents`)).n).toBe(0);
  });
});

describe('outbox dispatcher: retries then dead letter (F must-pass)', () => {
  async function webhook() {
    await flag('connector.pos_api');
    const { connector, token } = await saveConnector({ kind: 'webhook', name: 'Cloud till', enabled: true,
      config: { url: 'https://till.example/hooks' }, event_types: ['order.placed', 'payment.recorded'] });
    return { id: connector.id, token: token as string };
  }

  it('fans an event out once per subscribed connector, with the 2.8 envelope, and never twice', async () => {
    await webhook();
    const orderId = await order([{ menu_item_id: BURGER, quantity: 2 }]);
    const first = await claim();
    expect(first.published).toBe(1);
    expect(first.deliveries).toHaveLength(1);
    const env = first.deliveries[0].envelope;
    expect(env.type).toBe('order.placed');
    expect(env.aggregate.id).toBe(orderId);
    expect(env).toMatchObject({ version: 1, venue_id: VENUE });
    expect(Object.keys(env).sort()).toEqual(['aggregate', 'event_id', 'idempotency_key', 'occurred_at', 'payload', 'type', 'venue_id', 'version']);
    // Leased: the next run does not hand it out again, and the event is not fanned out twice.
    const second = await claim();
    expect(second.published).toBe(0);
    expect(second.deliveries).toHaveLength(0);
  });

  it('a delivery outage backs off and retries, then goes dead after 12 attempts, audited for the owner; a manager can resend', async () => {
    await webhook();
    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    let d = (await claim()).deliveries[0];
    const waits: number[] = [];
    for (let attempt = 1; attempt <= 12; attempt++) {
      expect(d.attempt).toBe(attempt);
      const r = await as<{ status: string; next_attempt_at: string }>(null,
        `SELECT public.connector_delivery_result($1, false, 'HTTP 503', 503) AS r`, [d.delivery_id]);
      if (attempt < 12) {
        expect(r.status).toBe('failed');
        const w = await one<{ s: number }>(`SELECT extract(epoch FROM next_attempt_at - now())::int s FROM public.connector_deliveries WHERE id = $1`, [d.delivery_id]);
        waits.push(w.s);
        // Not due yet: nothing to claim.
        expect((await claim()).deliveries).toHaveLength(0);
        await db.query(`UPDATE public.connector_deliveries SET next_attempt_at = now() - interval '1 second' WHERE id = $1`, [d.delivery_id]);
        d = (await claim()).deliveries[0];
      } else {
        expect(r.status).toBe('dead');
      }
    }
    expect(waits.slice(0, 4).map((s) => Math.round(s / 10) * 10)).toEqual([30, 60, 120, 240]);
    expect(Math.max(...waits)).toBeLessThanOrEqual(21600);
    await db.query(`UPDATE public.connector_deliveries SET next_attempt_at = now() - interval '1 day'`);
    expect((await claim()).deliveries).toHaveLength(0);
    const dead = await audits('connector.dead_letter');
    expect(dead).toHaveLength(1);
    expect(dead[0].after_state).toMatchObject({ attempts: 12, http_status: 503 });
    const overview = await as<{ dead_letters: { id: string }[] }>(MANAGER, `SELECT public.admin_connectors_overview() AS r`);
    expect(overview.dead_letters).toHaveLength(1);
    expect(await fails(WAITER, `SELECT public.admin_retry_delivery($1, $2)`, [d.delivery_id, key()])).toContain('Only a manager');
    await as(MANAGER, `SELECT public.admin_retry_delivery($1, $2) AS r`, [d.delivery_id, key()]);
    const again = await claim();
    expect(again.deliveries.map((x) => x.delivery_id)).toEqual([d.delivery_id]);
    expect(again.deliveries[0].attempt).toBe(1);
  });

  it('a successful delivery is final; nothing goes out while the open POS API is off', async () => {
    const { id } = await webhook();
    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    const d = (await claim()).deliveries[0];
    expect((await as<{ status: string }>(null, `SELECT public.connector_delivery_result($1, true, NULL, 200) AS r`, [d.delivery_id])).status).toBe('delivered');
    expect((await as<{ replayed: boolean }>(null, `SELECT public.connector_delivery_result($1, false, 'late', 500) AS r`, [d.delivery_id])).replayed).toBe(true);
    await flag('connector.pos_api', false);
    await order([{ menu_item_id: COLA, quantity: 1 }]);
    const r = await claim();
    expect(r.published).toBe(1);
    expect(r.deliveries).toHaveLength(0);
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM public.connector_deliveries WHERE connector_id = $1`, [id])).n).toBe(1);
  });
});

describe('fiscal documents: issue once, unknown is never re-issued (F must-pass)', () => {
  async function croatia() {
    await jurisdiction('hr', 'EUR');
    await flag('fiscal.hr');
    const { connector } = await saveConnector({ kind: 'fiscal', adapter: 'hr-cis', name: 'CIS test', enabled: true,
      config: { oib: '12345678903', premises: 'POSL1', device: '1' } });
    return connector.id;
  }

  it('a payment on a fiscal venue becomes one requested document, handed out for issue exactly once', async () => {
    await croatia();
    await order([{ menu_item_id: BURGER, quantity: 2 }, { menu_item_id: COLA, quantity: 1 }]); // 40.50
    const { payment_id } = await pay(4050);
    const r = await claim();
    expect(r.fiscal_jobs).toHaveLength(1);
    const job = r.fiscal_jobs[0];
    expect(job).toMatchObject({ mode: 'issue', adapter: 'hr-cis' });
    expect(job.request.lines).toHaveLength(2);
    expect(job.request.lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'House Burger', quantity: 2, unit_price_minor: 1850, tax_rate_bp: 2500, discount_minor: 0 }),
      expect.objectContaining({ name: 'Coca-Cola', quantity: 1, unit_price_minor: 350, discount_minor: 0 }),
    ]));
    expect(job.request.payments).toEqual([{ method: 'cash', amount_minor: 4050 }]);
    expect(job.request.sequence_no).toBe(1);
    expect(job.request.idempotency_key).toBe(`fiscal:${payment_id}:receipt`);
    expect((await events('fiscal.requested'))).toHaveLength(1);
    // Never handed out for issue again.
    expect((await claim()).fiscal_jobs).toHaveLength(0);
    // Asking again for the same payment returns the same document.
    const conn = await one<{ c: unknown }>(`SELECT to_jsonb(c) c FROM public.connectors c WHERE kind = 'fiscal'`);
    const again = await one<{ id: string }>(`SELECT (public.fiscal_request_internal($1, c, 'receipt', 'another-key-123')).id FROM public.connectors c WHERE kind = 'fiscal'`, [payment_id]);
    expect(again.id).toBe(job.document_id);
    expect(conn).toBeTruthy();
  });

  it('issued: final, stamped on the payment, emitted and audited; a second number is refused', async () => {
    await croatia();
    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    const { payment_id } = await pay(1850);
    const job = (await claim()).fiscal_jobs[0];
    const r = await result(job.document_id, { status: 'issued', receipt_number: '1/POSL1/1', payload: { jir: 'test-jir' } });
    expect(r.status).toBe('issued');
    expect((await one<{ n: string }>(`SELECT fiscal_receipt_number n FROM public.payments WHERE id = $1`, [payment_id])).n).toBe('1/POSL1/1');
    expect((await events('fiscal.issued'))[0].payload).toMatchObject({ fiscal_document_id: job.document_id, receipt_number: '1/POSL1/1', adapter: 'hr-cis' });
    expect((await audits('fiscal.issued'))[0].correlation_id).toBe(job.request.idempotency_key);
    expect((await result(job.document_id, { status: 'issued', receipt_number: '1/POSL1/1', payload: {} })).replayed).toBe(true);
    expect(await fails(null, `SELECT public.fiscal_record_result($1, $2::jsonb, 'issue')`,
      [job.document_id, JSON.stringify({ status: 'issued', receipt_number: '2/POSL1/1', payload: {} })])).toContain('already issued');
  });

  it('unknown (timeout): only status queries follow, never another issue; the lookup resolves it', async () => {
    await croatia();
    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(1850);
    const job = (await claim()).fiscal_jobs[0];
    await result(job.document_id, { status: 'unknown', error: 'timeout after sending' });
    expect((await events('fiscal.unknown'))).toHaveLength(1);
    await tweak(`UPDATE public.fiscal_documents SET next_check_at = now() - interval '1 second'`);
    const next = await claim();
    expect(next.fiscal_jobs.map((j) => j.mode)).toEqual(['status']);
    // Still unknown after the lookup: stays unknown, checked again later, never issued.
    await result(job.document_id, { status: 'unknown', error: 'not found yet' }, 'status');
    await tweak(`UPDATE public.fiscal_documents SET next_check_at = now() - interval '1 second', lease_until = NULL`);
    expect((await claim()).fiscal_jobs.map((j) => j.mode)).toEqual(['status']);
    await result(job.document_id, { status: 'issued', receipt_number: '1/POSL1/1', payload: {} }, 'status');
    const doc = await one<{ status: string; attempts: number }>(`SELECT status, attempts FROM public.fiscal_documents`);
    expect(doc).toEqual({ status: 'issued', attempts: 1 });
  });

  it('a lost answer (lease ran out) becomes unknown, not a second issue; the database refuses unknown -> requested', async () => {
    await croatia();
    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(1850);
    const job = (await claim()).fiscal_jobs[0];
    await tweak(`UPDATE public.fiscal_documents SET lease_until = now() - interval '1 second'`);
    const r = await claim();
    expect(r.marked_unknown).toBe(1);
    expect(r.fiscal_jobs.filter((j) => j.mode === 'issue')).toHaveLength(0);
    expect((await one<{ status: string }>(`SELECT status FROM public.fiscal_documents WHERE id = $1`, [job.document_id])).status).toBe('unknown');
    await db.exec(`SELECT set_config('tirumi.fiscal_ctx', 'on', false)`);
    expect(await fails(null, `UPDATE public.fiscal_documents SET status = 'requested', dispatched_at = NULL`))
      .toContain('never by issuing again');
    await db.query(`SELECT set_config('tirumi.fiscal_ctx', '', false)`);
    // Without the fiscal context nobody writes the table at all.
    expect(await fails(null, `UPDATE public.fiscal_documents SET error = 'x'`)).toContain('fiscal functions');
  });

  it('a failure before anything was sent is retried on the same document, at most 6 times', async () => {
    await croatia();
    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(1850);
    let job = (await claim()).fiscal_jobs[0];
    for (let i = 1; i <= 6; i++) {
      await result(job.document_id, { status: 'failed', retryable: true, error: 'ECONNREFUSED' });
      const doc = await one<{ status: string; attempts: number }>(`SELECT status, attempts FROM public.fiscal_documents`);
      if (i < 6) {
        expect(doc).toEqual({ status: 'requested', attempts: i });
        await tweak(`UPDATE public.fiscal_documents SET next_attempt_at = now() - interval '1 second'`);
        job = (await claim()).fiscal_jobs[0];
        expect(job.mode).toBe('issue');
      } else {
        expect(doc.status).toBe('failed');
      }
    }
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM public.fiscal_documents`)).n).toBe(1);
    expect(await audits('fiscal.failed')).toHaveLength(1);
  });

  it('a split payment without items cannot be itemised: the document fails with a reason, and staff can retry after fixing it', async () => {
    await croatia();
    await order([{ menu_item_id: BURGER, quantity: 2 }]); // 37.00
    await pay(1850);
    await pay(1850);
    await claim();
    const docs = await all<{ status: string; error: string }>(`SELECT status, error FROM public.fiscal_documents ORDER BY requested_at`);
    expect(docs.every((d) => d.status === 'failed' && /split by item/.test(d.error))).toBe(true);
    // Split by item works.
    const s2 = 'eeeeeeee-0000-0000-0000-000000000002';
    await db.query(`INSERT INTO public.table_sessions(id, table_id, token, is_active) VALUES ($1, 'dddddddd-0000-0000-0000-000000000002', 'tok-8', true)`, [s2]);
    const o = (await as<{ order_id: string }>(null, `SELECT public.guest_place_order($1, 'tok-8', 'G', 'cash', $2::jsonb, 0) AS r`,
      [s2, JSON.stringify([{ menu_item_id: BURGER, quantity: 1 }, { menu_item_id: COLA, quantity: 2 }])])).order_id;
    const line = (await one<{ id: string }>(`SELECT id FROM public.order_items WHERE order_id = $1 AND menu_item_id = $2`, [o, COLA])).id;
    await as(WAITER, `SELECT public.record_payment($1, 'cash', 350, 0, $2::jsonb, NULL, NULL, $3) AS r`,
      [s2, JSON.stringify([{ order_item_id: line, quantity: 1 }]), key()]);
    const job = (await claim()).fiscal_jobs[0];
    expect(job.request.lines).toEqual([expect.objectContaining({ name: 'Coca-Cola', quantity: 1, unit_price_minor: 350 })]);
    expect(job.request.sequence_no).toBe(1);
  });

  it('a check-wide discount is spread over the receipt lines to the cent', async () => {
    await croatia();
    await order([{ menu_item_id: BURGER, quantity: 1 }, { menu_item_id: COLA, quantity: 1 }]); // 22.00
    await as(MANAGER, `SELECT public.apply_adjustment($1, NULL, 'discount_amount', 101, 'Regular guest', NULL, $2) AS r`, [S1, key()]);
    await pay(2099);
    const job = (await claim()).fiscal_jobs[0];
    const lines = job.request.lines;
    const disc = lines.reduce((s, l) => s + l.discount_minor, 0);
    const total = lines.reduce((s, l) => s + l.unit_price_minor * l.quantity - l.discount_minor, 0);
    expect(disc).toBe(101);
    expect(total).toBe(2099);
  });
});

describe('manual fiscal records', () => {
  it('staff type the device\'s number: one document, stamped, emitted; replays and conflicts behave', async () => {
    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    const { payment_id } = await pay(1850);
    const k = key();
    const r = await as<{ receipt_number: string; fiscal_document_id: string }>(WAITER,
      `SELECT public.fiscal_record_manual($1, $2, $3) AS r`, [payment_id, ' 00042 ', k]);
    expect(r.receipt_number).toBe('00042');
    expect((await one<{ n: string }>(`SELECT fiscal_receipt_number n FROM public.payments WHERE id = $1`, [payment_id])).n).toBe('00042');
    expect((await as<{ replayed: boolean }>(WAITER, `SELECT public.fiscal_record_manual($1, $2, $3) AS r`, [payment_id, ' 00042 ', k])).replayed).toBe(true);
    expect(await fails(WAITER, `SELECT public.fiscal_record_manual($1, $2, $3)`, [payment_id, '00043', k])).toContain('idempotency_conflict');
    expect(await fails(WAITER, `SELECT public.fiscal_record_manual($1, $2, $3)`, [payment_id, '00043', key()])).toContain('already has a fiscal receipt');
    expect(await fails(STRANGER, `SELECT public.fiscal_record_manual($1, $2, $3)`, [payment_id, '00044', key()])).toContain('do not work');
    expect((await events('fiscal.issued'))[0].payload).toMatchObject({ adapter: 'manual', receipt_number: '00042' });
    expect(await audits('fiscal.issued')).toHaveLength(1);
  });

  it('set_order_fiscalization keeps its old behaviour, writes a manual document, and refuses staff of another restaurant', async () => {
    const orderId = await order([{ menu_item_id: BURGER, quantity: 1 }]);
    expect(await fails(STRANGER, `SELECT public.set_order_fiscalization($1, 'fiscalized', '77')`, [orderId])).toContain('do not work');
    const r = await as<{ fiscalization_status: string }>(WAITER, `SELECT public.set_order_fiscalization($1, 'fiscalized', '77') AS r`, [orderId]);
    expect(r.fiscalization_status).toBe('fiscalized');
    const o = await one<{ fiscalized: boolean; n: string }>(`SELECT fiscalized, fiscal_receipt_number n FROM public.orders WHERE id = $1`, [orderId]);
    expect(o).toEqual({ fiscalized: true, n: '77' });
    // The same call again does not make a second document.
    await as(WAITER, `SELECT public.set_order_fiscalization($1, 'fiscalized', '77') AS r`, [orderId]);
    const docs = await all<{ adapter: string; order_id: string; status: string }>(`SELECT adapter, order_id, status FROM public.fiscal_documents`);
    expect(docs).toEqual([{ adapter: 'manual', order_id: orderId, status: 'issued' }]);
    expect((await audits('order.fiscalization_set')).length).toBe(2);
  });

  it('a manager resolves an unknown document after checking the device; a reason is required', async () => {
    await jurisdiction('hr', 'EUR');
    await flag('fiscal.hr');
    await saveConnector({ kind: 'fiscal', adapter: 'hr-cis', name: 'CIS', enabled: true, config: {} });
    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(1850);
    const job = (await claim()).fiscal_jobs[0];
    await result(job.document_id, { status: 'unknown', error: 'timeout' });
    expect(await fails(WAITER, `SELECT public.admin_resolve_fiscal_document($1, 'issued', '5', 'checked', $2)`, [job.document_id, key()])).toContain('Only a manager');
    expect(await fails(MANAGER, `SELECT public.admin_resolve_fiscal_document($1, 'issued', '5', '  ', $2)`, [job.document_id, key()])).toContain('reason');
    expect(await fails(OTHER_MANAGER, `SELECT public.admin_resolve_fiscal_document($1, 'issued', '5', 'checked', $2)`, [job.document_id, key()])).toContain('not found');
    const r = await as<{ status: string }>(MANAGER, `SELECT public.admin_resolve_fiscal_document($1, 'not_issued', NULL, 'Device journal has no such receipt', $2) AS r`, [job.document_id, key()]);
    expect(r.status).toBe('failed');
    expect((await audits('fiscal.resolved'))[0].reason).toBe('Device journal has no such receipt');
    // After "not issued", a new request may be made.
    const payId = (await one<{ id: string }>(`SELECT payment_id id FROM public.fiscal_documents`)).id;
    const retry = await as<{ status: string }>(WAITER, `SELECT public.fiscal_retry_payment($1, $2) AS r`, [payId, key()]);
    expect(retry.status).toBe('requested');
  });
});

describe('the open POS API (till -> tirumi)', () => {
  async function till() {
    const { connector, token } = await saveConnector({ kind: 'webhook', name: 'Cloud till', enabled: true,
      config: { url: 'https://till.example/hooks' } });
    return { id: connector.id, token: token as string };
  }

  it('order.post: refused while the open POS API is off, with a wrong token, or for another restaurant\'s dish', async () => {
    const { token } = await till();
    const items = JSON.stringify([{ menu_item_id: BURGER, quantity: 1 }]);
    expect(await fails(null, `SELECT public.connector_post_order($1, 'table:7', $2::jsonb, $3)`, [token, items, key()])).toContain('switched off');
    await flag('connector.pos_api');
    expect(await fails(null, `SELECT public.connector_post_order($1, 'table:7', $2::jsonb, $3)`, ['x'.repeat(64), items, key()])).toContain('Invalid connector token');
    expect(await fails(null, `SELECT public.connector_post_order($1, 'table:7', $2::jsonb, $3)`,
      [token, JSON.stringify([{ menu_item_id: OTHER_ITEM, quantity: 1 }]), key()])).toContain('Unavailable');
  });

  it('order.post: one order per key, priced by tirumi, sent to the kitchen, emitted with added_via connector', async () => {
    await flag('connector.pos_api');
    const { token, id } = await till();
    const k = key();
    const items = JSON.stringify([{ menu_item_id: BURGER, quantity: 2, guest_label: 'Seat 2', notes: 'no onion' }]);
    const r = await as<{ order_id: string; total_minor: number; check_id: string; replayed?: boolean }>(null,
      `SELECT public.connector_post_order($1, 'table:7', $2::jsonb, $3) AS r`, [token, items, k]);
    expect(r.total_minor).toBe(3700);
    expect(r.check_id).toBe(S1);
    const replay = await as<{ order_id: string; replayed: boolean }>(null,
      `SELECT public.connector_post_order($1, 'table:7', $2::jsonb, $3) AS r`, [token, items, k]);
    expect(replay).toMatchObject({ order_id: r.order_id, replayed: true });
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM public.orders`)).n).toBe(1);
    expect(await fails(null, `SELECT public.connector_post_order($1, 'table:7', $2::jsonb, $3)`,
      [token, JSON.stringify([{ menu_item_id: COLA, quantity: 1 }]), k])).toContain('idempotency_conflict');
    const line = await one<{ added_via: string; guest_label: string; notes: string }>(`SELECT added_via, guest_label, notes FROM public.order_items`);
    expect(line).toEqual({ added_via: 'connector', guest_label: 'Seat 2', notes: 'no onion' });
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM public.order_ticket_events WHERE order_id = $1`, [r.order_id])).n).toBeGreaterThan(0);
    const ev = (await events('order.placed')).find((e) => e.aggregate_id === r.order_id);
    expect(ev?.payload).toMatchObject({ added_via: 'connector', total_minor: 3700, currency: 'BAM' });
    expect((await audits('connector.order_posted'))[0].after_state).toMatchObject({ connector_id: id, total_minor: 3700 });
  });

  it('check.open opens a table\'s check once; check.get reads it; menu.sync maps the till\'s ids for order.post', async () => {
    await flag('connector.pos_api');
    const { token } = await till();
    const k = key();
    const opened = await as<{ check_id: string; opened: boolean }>(null, `SELECT public.connector_open_check($1, 8, 2, $2) AS r`, [token, k]);
    expect(opened.opened).toBe(true);
    expect((await events('check.opened'))[0].payload).toMatchObject({ table_number: 8, opened_by: 'till', covers: 2 });
    const again = await as<{ check_id: string; opened: boolean }>(null, `SELECT public.connector_open_check($1, 8, 2, $2) AS r`, [token, key()]);
    expect(again).toMatchObject({ check_id: opened.check_id, opened: false });

    const sync = await as<{ mapped: number; unmatched: unknown[]; price_differences: { till_price_minor: number; tirumi_price_minor: number }[] }>(null,
      `SELECT public.connector_menu_sync($1, $2::jsonb, $3) AS r`, [token, JSON.stringify([
        { external_id: 'PLU-11', name: 'house burger', price_minor: 1900 },
        { external_id: 'PLU-12', name: 'Coca-Cola', price_minor: 350, gtin: '5449000000996' },
        { external_id: 'PLU-99', name: 'Rakija' }]), key()]);
    expect(sync.mapped).toBe(2);
    expect(sync.unmatched).toEqual([{ external_id: 'PLU-99', name: 'Rakija' }]);
    expect(sync.price_differences).toEqual([expect.objectContaining({ till_price_minor: 1900, tirumi_price_minor: 1850 })]);
    // The menu itself is unchanged.
    expect((await one<{ p: string }>(`SELECT price::text p FROM public.menu_items WHERE id = $1`, [BURGER])).p).toBe('18.50');

    await as(null, `SELECT public.connector_post_order($1, $2, $3::jsonb, $4) AS r`,
      [token, opened.check_id, JSON.stringify([{ external_id: 'PLU-12', quantity: 3 }]), key()]);
    const check = await as<{ gross_minor: number; due_minor: number; table_number: number; orders: { lines: { name: string; quantity: number }[] }[] }>(null,
      `SELECT public.connector_get_check($1, 'table:8') AS r`, [token]);
    expect(check).toMatchObject({ table_number: 8, gross_minor: 1050, due_minor: 1050 });
    expect(check.orders[0].lines[0]).toMatchObject({ name: 'Coca-Cola', quantity: 3 });
    expect(await fails(null, `SELECT public.connector_post_order($1, 'table:8', $2::jsonb, $3)`,
      [token, JSON.stringify([{ external_id: 'PLU-99', quantity: 1 }]), key()])).toContain('Unknown item');
  });

  it('fiscal.confirmed: the till reports its certified device\'s number for a payment', async () => {
    await flag('connector.pos_api');
    const { token } = await till();
    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    const { payment_id } = await pay(1850);
    const r = await as<{ receipt_number: string }>(null, `SELECT public.connector_fiscal_confirmed($1, $2, 'BF-0091', $3) AS r`, [token, payment_id, key()]);
    expect(r.receipt_number).toBe('BF-0091');
    expect((await one<{ n: string }>(`SELECT fiscal_receipt_number n FROM public.payments WHERE id = $1`, [payment_id])).n).toBe('BF-0091');
    expect(await fails(null, `SELECT public.connector_fiscal_confirmed($1, $2, 'BF-0092', $3)`, [token, payment_id, key()])).toContain('already has');
  });
});

describe('the venue agent hub', () => {
  async function agentWithOfs() {
    await jurisdiction('ba-srp');
    await flag('connector.pos_api');
    const agent = await saveConnector({ kind: 'agent', name: 'Counter PC', enabled: true });
    await flag('fiscal.ba_srp_ofs');
    const ofs = await saveConnector({ kind: 'fiscal', adapter: 'ba-srp-ofs', name: 'OFS P5', enabled: true,
      agent_id: agent.connector.id, config: { base_url: 'http://127.0.0.1:3566', default_gtin: '00000000' } });
    return { token: agent.token as string, agentId: agent.connector.id, ofsId: ofs.connector.id };
  }

  it('hello, pull, ack and a fiscal result go through the agent\'s token; another agent cannot answer for it', async () => {
    const { token, agentId } = await agentWithOfs();
    expect(await as<{ connector_id: string }>(null, `SELECT public.connector_agent_hello($1) AS r`, [token])).toMatchObject({ connector_id: agentId, venue_id: VENUE });
    expect(await fails(null, `SELECT public.connector_agent_hello($1)`, ['f'.repeat(64)])).toContain('Invalid connector token');

    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(1850);
    await claim(); // fan-out; the agent's fiscal job is not a cloud job
    const pulled = await as<{ deliveries: { delivery_id: string; envelope: { type: string } }[]; fiscal_jobs: { document_id: string; mode: string; adapter: string }[] }>(null,
      `SELECT public.connector_agent_pull($1, 50) AS r`, [token]);
    expect(pulled.deliveries.map((d) => d.envelope.type)).toEqual(expect.arrayContaining(['order.placed', 'payment.recorded']));
    expect(pulled.fiscal_jobs).toEqual([expect.objectContaining({ mode: 'issue', adapter: 'ba-srp-ofs' })]);
    const ack = await as<{ acknowledged: number }>(null, `SELECT public.connector_agent_ack($1, $2::uuid[]) AS r`,
      [token, pulled.deliveries.map((d) => d.delivery_id)]);
    expect(ack.acknowledged).toBe(pulled.deliveries.length);

    const other = await saveConnector({ kind: 'agent', name: 'Kitchen PC', enabled: true });
    const doc = pulled.fiscal_jobs[0].document_id;
    expect(await fails(null, `SELECT public.connector_agent_fiscal_result($1, $2, $3::jsonb, 'issue')`,
      [other.token, doc, JSON.stringify({ status: 'issued', receipt_number: 'X', payload: {} })])).toContain('not this agent');
    const r = await as<{ status: string }>(null, `SELECT public.connector_agent_fiscal_result($1, $2, $3::jsonb, 'issue') AS r`,
      [token, doc, JSON.stringify({ status: 'issued', receipt_number: 'RX4F7Y5L-RX4F7Y5L-138', payload: {} })]);
    expect(r.status).toBe('issued');
    // A second pull does not hand the job out again.
    expect((await as<{ fiscal_jobs: unknown[] }>(null, `SELECT public.connector_agent_pull($1, 50) AS r`, [token])).fiscal_jobs).toEqual([]);
  });

  it('an OFS adapter cannot be enabled without a venue agent', async () => {
    await jurisdiction('ba-srp');
    await flag('fiscal.ba_srp_ofs');
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'fiscal', adapter: 'ba-srp-ofs', name: 'OFS', enabled: true, config: {} }), key()])).toContain('venue agent');
  });
});

describe('sold-out dishes on the open POS API (D\'s stock refusal)', () => {
  it('a round with a sold-out dish is refused whole, naming the dish ids; nothing is saved; a corrected round goes through under the same key', async () => {
    await flag('connector.pos_api');
    await flag('stock_86');
    const { token } = await (async () => {
      const { connector, token: t } = await saveConnector({ kind: 'webhook', name: 'Cloud till', enabled: true,
        config: { url: 'https://till.example/hooks' } });
      return { id: connector.id, token: t as string };
    })();
    // One burger left; two asked for.
    await db.exec(`INSERT INTO public.menu_item_stock(menu_item_id, venue_id, remaining) VALUES ('${BURGER}', '${VENUE}', 1)`);
    const k = key();
    let err: { message: string; code?: string; detail?: string } | null = null;
    try {
      await db.query(`SELECT public.connector_post_order($1, 'table:7', $2::jsonb, $3) AS r`,
        [token, JSON.stringify([{ menu_item_id: BURGER, quantity: 2 }, { menu_item_id: COLA, quantity: 1 }]), k]);
    } catch (e) {
      err = e as { message: string; code?: string; detail?: string };
    }
    expect(err?.message).toMatch(/^Unavailable: House Burger/);
    expect(JSON.parse(err?.detail ?? 'null')).toEqual([BURGER]);
    // Nothing was written: no order, no lines, no key, the stock untouched, no event.
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM public.orders`)).n).toBe(0);
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM public.order_items`)).n).toBe(0);
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM public.idempotency_keys WHERE key = $1`, [k])).n).toBe(0);
    expect((await one<{ r: number }>(`SELECT remaining r FROM public.menu_item_stock WHERE menu_item_id = $1`, [BURGER])).r).toBe(1);
    expect((await events('order.placed'))).toHaveLength(0);
    // The till takes the sold-out dish off the round and sends it again under the same key: it goes through.
    const ok = await as<{ total_minor: number; replayed?: boolean }>(null,
      `SELECT public.connector_post_order($1, 'table:7', $2::jsonb, $3) AS r`,
      [token, JSON.stringify([{ menu_item_id: BURGER, quantity: 1 }, { menu_item_id: COLA, quantity: 1 }]), k]);
    expect(ok.total_minor).toBe(2200);
    expect((await one<{ r: number }>(`SELECT remaining r FROM public.menu_item_stock WHERE menu_item_id = $1`, [BURGER])).r).toBe(0);
  });
});

describe('webhook addresses in the database (follow-up)', () => {
  const setLocal = (on: boolean) =>
    db.exec(`SELECT set_config('tirumi.allow_local_webhooks', '${on ? 'on' : ''}', false)`);
  const saveUrl = (url: string) =>
    as(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2) AS r`,
      [JSON.stringify({ kind: 'webhook', name: 'Till', config: { url } }), key()]);

  it('https:// is required; http to localhost or 127.0.0.1 only when tirumi.allow_local_webhooks is on', async () => {
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'webhook', name: 'T', config: { url: 'http://localhost:8787/hook' } }), key()])).toContain('https://');
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'webhook', name: 'T', config: { url: 'http://127.0.0.1:9/hook' } }), key()])).toContain('https://');
    await setLocal(true);
    try {
      expect((await saveUrl('http://localhost:8787/hook')).connector.config).toMatchObject({ url: 'http://localhost:8787/hook' });
      expect((await saveUrl('http://127.0.0.1:9/hook')).connector.config).toMatchObject({ url: 'http://127.0.0.1:9/hook' });
      // The setting opens only these two hosts over http.
      expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
        [JSON.stringify({ kind: 'webhook', name: 'T', config: { url: 'http://till.example/hook' } }), key()])).toContain('https://');
      expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
        [JSON.stringify({ kind: 'webhook', name: 'T', config: { url: 'http://localhost.example/hook' } }), key()])).toContain('https://');
      expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
        [JSON.stringify({ kind: 'webhook', name: 'T', config: { url: 'http://127.0.0.1.example/hook' } }), key()])).toContain('https://');
    } finally {
      await setLocal(false);
    }
    // Off again: the same local address is refused.
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'webhook', name: 'T', config: { url: 'http://localhost:8787/hook' } }), key()])).toContain('https://');
  });

  it('a refused delivery goes to dead letters at once, with the reason, is not retried, and a second refusal replays', async () => {
    await flag('connector.pos_api');
    await saveConnector({ kind: 'webhook', name: 'Cloud till', enabled: true, config: { url: 'https://till.example/hooks' } });
    await order([{ menu_item_id: BURGER, quantity: 1 }]);
    const d = (await claim()).deliveries[0];
    expect(d).toBeTruthy();
    const reason = 'The webhook address is not a public https address';
    const r = await as<{ status: string }>(null, `SELECT public.connector_delivery_refuse($1, $2) AS r`, [d.delivery_id, reason]);
    expect(r.status).toBe('dead');
    expect((await one<{ e: string }>(`SELECT last_error e FROM public.connector_deliveries WHERE id = $1`, [d.delivery_id])).e).toBe(reason);
    expect((await claim()).deliveries).toHaveLength(0);
    const dead = await audits('connector.dead_letter');
    expect(dead).toHaveLength(1);
    expect(dead[0].after_state).toMatchObject({ refused: true, delivery_id: d.delivery_id });
    const again = await as<{ replayed: boolean }>(null, `SELECT public.connector_delivery_refuse($1, 'something else') AS r`, [d.delivery_id]);
    expect(again.replayed).toBe(true);
    expect((await one<{ e: string }>(`SELECT last_error e FROM public.connector_deliveries WHERE id = $1`, [d.delivery_id])).e).toBe(reason);
  });
});
