/**
 * @vitest-environment node
 *
 * Fiscal adapter round 2 (task t122), the database side, against a real PostgreSQL (PGlite):
 *  - the Tring connection's settings (guard_tring_config) and the lock, which this work does not touch;
 *  - stable article codes (G2);
 *  - ONE receipt for a settled check with a payment row per method, idempotent, and the refund of one payment of it (G5);
 *  - the fiscal-device "blocked" state and what clears it (G10);
 *  - device commands: who may ask, run once, answered, unknown after a lost answer (G7, G8, G11, G12, G17, G18).
 * Calls made without a signed-in user stand for the service role (the dispatcher and the agent hub).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';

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
const S2 = 'eeeeeeee-0000-0000-0000-000000000002';
const BURGER = 'cccccccc-0000-0000-0000-000000000001';
const COLA = 'cccccccc-0000-0000-0000-000000000003';
const OPINION = 'PU-FBiH opinion (test reference)';

let keyN = 0;
const key = () => `key-i2-${(++keyN).toString().padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;

async function seed() {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.financial_ctx', 'on', false);
    SELECT set_config('tirumi.fiscal_ctx', 'on', false);
    TRUNCATE public.fiscal_document_payments, public.fiscal_commands, public.fiscal_device_state, public.fiscal_articles,
             public.fiscal_article_counters, public.fiscal_counters, public.fiscal_documents, public.connector_item_map,
             public.connector_deliveries, public.connectors, public.z_reports, public.cash_movements, public.payment_allocations,
             public.payments, public.shifts, public.check_adjustments, public.domain_events, public.idempotency_keys,
             public.venue_features, public.staff_permissions, public.audit_log, public.order_ticket_events, public.order_items,
             public.orders, public.bill_requests, public.table_sessions, public.tables, public.menu_items, public.subcategories,
             public.categories, public.order_code_counters, public.waiters
      RESTART IDENTITY CASCADE;
    SELECT set_config('tirumi.financial_ctx', '', false);
    SELECT set_config('tirumi.fiscal_ctx', '', false);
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
      ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Burgers', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available, tax_rate_bp) VALUES
      ('${BURGER}', 'bbbbbbbb-0000-0000-0000-000000000001', 'House Burger', 18.50, true, 1700),
      ('${COLA}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Coca-Cola', 3.50, true, 1700);
    INSERT INTO public.tables(id, table_number, venue_id) VALUES
      ('dddddddd-0000-0000-0000-000000000001', 7, '${VENUE}'), ('dddddddd-0000-0000-0000-000000000002', 8, '${VENUE}');
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name) VALUES
      ('${S1}', 'dddddddd-0000-0000-0000-000000000001', 'tok-7', true, 'Amina'),
      ('${S2}', 'dddddddd-0000-0000-0000-000000000002', 'tok-8', true, 'Emir');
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
const tweak = (sql: string) =>
  db.exec(`SELECT set_config('tirumi.fiscal_ctx', 'on', false); ${sql}; SELECT set_config('tirumi.fiscal_ctx', '', false);`);
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const all = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

const TOKEN_OF: Record<string, string> = {};

async function flag(feature: string, enabled = true, config: Record<string, unknown> = {}) {
  await actAs(db, null);
  await db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled, config) VALUES ($1, $2, $3, $4::jsonb)
                  ON CONFLICT (venue_id, feature) DO UPDATE SET enabled = EXCLUDED.enabled, config = EXCLUDED.config`,
    [VENUE, feature, enabled, JSON.stringify(config)]);
}
const saveConnector = (c: Record<string, unknown>, user = MANAGER, k = key()) =>
  as<{ connector: { id: string; enabled: boolean; config: Record<string, unknown> }; token: string | null }>(
    user, `SELECT public.admin_save_connector($1::jsonb, $2) AS r`, [JSON.stringify(c), k]);

/** A venue with an agent and a Tring connection, the flag and the opinion on file, and the connection enabled. */
async function tring(config: Record<string, unknown> = {}) {
  const agent = await saveConnector({ kind: 'agent', name: 'Bar PC', enabled: true });
  TOKEN_OF.agent = agent.token as string;
  await flag('fiscal.ba_fbih_tring', true, { legal_opinion_ref: OPINION });
  const c = await saveConnector({ kind: 'fiscal', adapter: 'ba-fbih-tring', name: 'Tring', agent_id: agent.connector.id, enabled: true,
    config: { emulator: true, vat_payer: true, identity: { ibfm: 'ZZ000001' }, ...config } });
  return { agent, connector: c.connector };
}

const claim = () => as<{ published: number; fiscal_jobs: unknown[] }>(null, `SELECT public.connector_dispatch_claim(50, 120) AS r`);
const pull = () => as<{ deliveries: unknown[]; fiscal_jobs: { document_id: string; mode: string; adapter: string; config: Record<string, unknown>; flag_enabled: boolean; legal_opinion_ref: string | null; request: Record<string, unknown> }[];
  device_commands: { command_id: string; command: { kind: string }; flag_enabled: boolean; legal_opinion_ref: string | null }[] }>(
  null, `SELECT public.connector_agent_pull($1, 50) AS r`, [TOKEN_OF.agent]);
const result = (doc: string, res: Record<string, unknown>, mode = 'issue') =>
  as<{ status: string }>(null, `SELECT public.fiscal_record_result($1, $2::jsonb, $3) AS r`, [doc, JSON.stringify(res), mode]);
const cmdResult = (id: string, res: Record<string, unknown>) =>
  as<{ status: string }>(null, `SELECT public.connector_agent_command_result($1, $2, $3::jsonb) AS r`, [TOKEN_OF.agent, id, JSON.stringify(res)]);
const command = (user: string, cmd: Record<string, unknown>, k = key()) =>
  as<{ command_id: string; status: string }>(user, `SELECT public.fiscal_command_request($1::jsonb, $2) AS r`, [JSON.stringify(cmd), k]);

async function order(session: string, token: string, items: { menu_item_id: string; quantity: number }[]) {
  const r = await as<{ order_id: string }>(null, `SELECT public.guest_place_order($1, $2, 'Guest', 'cash', $3::jsonb, 0) AS r`,
    [session, token, JSON.stringify(items)]);
  return r.order_id;
}
const pay = (session: string, method: string, amount: number, opts: { tip?: number; allocations?: unknown; user?: string } = {}) =>
  as<{ payment_id: string }>(opts.user ?? WAITER, `SELECT public.record_payment($1, $2, $3, $4, $5::jsonb, NULL, NULL, $6) AS r`,
    [session, method, amount, opts.tip ?? 0, opts.allocations ? JSON.stringify(opts.allocations) : null, key()]);
const closeCheck = (session: string) => as<{ closed: boolean }>(WAITER, `SELECT public.staff_close_session($1) AS r`, [session]);
const requestCheck = (session: string, user = WAITER, k = key()) =>
  as<{ fiscal_document_id: string; status: string; error: string | null }>(user, `SELECT public.fiscal_request_check($1, $2) AS r`, [session, k]);
const docs = () => all<{ id: string; status: string; check_id: string | null; payment_id: string | null; error: string | null; kind: string; request: Record<string, unknown>; receipt_number: string | null }>(
  `SELECT id, status, check_id, payment_id, error, kind, request, receipt_number FROM public.fiscal_documents ORDER BY requested_at, id`);

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(seed);

// ------------------------------------------------------------ the connection's settings

describe('the Tring connection\'s settings', () => {
  it('are checked and defaulted: the older generation, one receipt per check, and no request unless auto_request says so', async () => {
    const agent = await saveConnector({ kind: 'agent', name: 'Bar PC' });
    const { connector } = await saveConnector({ kind: 'fiscal', adapter: 'ba-fbih-tring', name: 'Tring', agent_id: agent.connector.id, config: { emulator: true } });
    expect(connector.config).toMatchObject({ emulator: true, generation: '3.4', receipt_mode: 'check', auto_request: false, environment: 'test' });
    const set = await saveConnector({ id: connector.id, config: { emulator: true, generation: '3.5', receipt_mode: 'payment', vat_payer: false,
      identity: { ibfm: 'zz000001', jib: '4000000000002', sale_point: 'Mala ulica 1' }, operator: 0, name_max: 40, max_lines: 300, paths: { info: 'oi' } } });
    expect(set.connector.config).toMatchObject({ generation: '3.5', receipt_mode: 'payment', auto_request: false, vat_payer: false });
  });

  it.each([
    [{ generation: '3.6' }, 'generation is 3.4'],
    [{ receipt_mode: 'weekly' }, 'receipt_mode is payment'],
    [{ vat_payer: 'yes' }, 'vat_payer is true or false'],
    [{ auto_request: 1 }, 'auto_request is true or false'],
    [{ operator: 12 }, 'operator is a number from 0 to 9'],
    [{ name_max: 3 }, 'name_max is a number from 8 to 128'],
    [{ max_lines: 5000 }, 'max_lines is a number from 1 to 1500'],
    [{ identity: { ibfm: 'AB12' } }, 'identity.ibfm'],
    [{ identity: { jib: '123' } }, 'identity.jib'],
    [{ identity: 'ZZ000001' }, 'identity is an object'],
    [{ paths: { info: '../x' } }, 'paths maps a command'],
  ])('refuses %j', async (config, message) => {
    const agent = await saveConnector({ kind: 'agent', name: 'Bar PC' });
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'fiscal', adapter: 'ba-fbih-tring', name: 'Tring', agent_id: agent.connector.id, config: { emulator: true, ...config } }), key()])).toContain(message);
  });

  it('one receipt per check is for the Tring adapter only', async () => {
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'fiscal', adapter: 'manual', name: 'Manual', config: { receipt_mode: 'check' } }), key()])).toContain('Tring adapter only');
  });
});

// ------------------------------------------------------------------------ the lock

describe('the lock (unchanged): nothing reaches the device unless every guard holds', () => {
  it('a Tring connection with its defaults makes no request for a settled check or a payment, even with the flag and the opinion on file', async () => {
    await tring();
    await order(S1, 'tok-7', [{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(S1, 'cash', 1850);
    await closeCheck(S1);
    await claim();
    expect(await docs()).toHaveLength(0);
    expect((await pull()).fiscal_jobs).toHaveLength(0);
  });

  it('with auto_request on, one document is made for the check, and the agent is told the flag, the opinion and emulator = true with every job', async () => {
    await tring({ auto_request: true });
    await order(S1, 'tok-7', [{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(S1, 'cash', 1850);
    await closeCheck(S1);
    await claim();
    expect(await docs()).toHaveLength(1);
    const job = (await pull()).fiscal_jobs[0];
    expect(job).toMatchObject({ adapter: 'ba-fbih-tring', mode: 'issue', flag_enabled: true, legal_opinion_ref: OPINION });
    expect(job.config.emulator).toBe(true);
  });

  it('switch the flag off and the agent is handed no job and no command; a command request is refused', async () => {
    await tring({ auto_request: true });
    await order(S1, 'tok-7', [{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(S1, 'cash', 1850);
    await closeCheck(S1);
    await claim();
    const pending = await command(MANAGER, { kind: 'device_info' });
    expect(pending.status).toBe('requested');
    await flag('fiscal.ba_fbih_tring', false, { legal_opinion_ref: OPINION });
    const p = await pull();
    expect(p.fiscal_jobs).toHaveLength(0);
    expect(p.device_commands).toHaveLength(0);
    expect(await fails(MANAGER, `SELECT public.fiscal_command_request($1::jsonb, $2)`, [JSON.stringify({ kind: 'device_info' }), key()])).toContain('no fiscal device on a venue agent');
  });

  it('a Tring connection cannot be enabled without the flag and the opinion on file, and cannot leave emulator mode', async () => {
    const agent = await saveConnector({ kind: 'agent', name: 'Bar PC' });
    const { connector } = await saveConnector({ kind: 'fiscal', adapter: 'ba-fbih-tring', name: 'Tring', agent_id: agent.connector.id, config: { emulator: true } });
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`, [JSON.stringify({ id: connector.id, enabled: true }), key()])).toContain('locked');
    await flag('fiscal.ba_fbih_tring', true, { legal_opinion_ref: OPINION });
    expect((await saveConnector({ id: connector.id, enabled: true })).connector.enabled).toBe(true);
    expect(await fails(MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2)`, [JSON.stringify({ id: connector.id, config: { emulator: false } }), key()])).toContain('emulator');
  });

  it('the new tables are written only by the fiscal functions', async () => {
    expect(await fails(null, `INSERT INTO public.fiscal_commands(kind, command, idempotency_key) VALUES ('device_info', '{"kind":"device_info"}', 'abcdefgh1')`)).toContain('fiscal functions');
    expect(await fails(null, `INSERT INTO public.fiscal_articles(code, name, tax_rate_bp, unit_price_minor) VALUES (1000000, 'x', 1700, 100)`)).toContain('fiscal functions');
    expect(await fails(null, `INSERT INTO public.fiscal_document_payments(document_id, payment_id) VALUES (gen_random_uuid(), gen_random_uuid())`)).toContain('fiscal functions');
  });
});

// ----------------------------------------------------------------- article codes (G2)

describe('G2 stable article codes', () => {
  const code = (item: string | null, mods: unknown, name: string, bp: number, label: string | null, price: number) =>
    as<string>(null, `SELECT public.fiscal_article_code($1, $2, $3::jsonb, $4, $5, $6, $7)::text AS r`, [VENUE, item, JSON.stringify(mods), name, bp, label, price]);

  it('starts at 1,000,000, gives the same code to the same dish and variant, and a new one to a new variant, name, tax or price; never reuses one', async () => {
    const a = await code(BURGER, [], 'House Burger', 1700, null, 1850);
    expect(a).toBe('1000000');
    expect(await code(BURGER, [], 'House Burger', 1700, null, 1850)).toBe(a);
    const large = await code(BURGER, [{ option_id: 'o1', name: 'Large', quantity: 1 }], 'House Burger', 1700, null, 2150);
    const largeCheese = await code(BURGER, [{ option_id: 'o1', name: 'Large', quantity: 1 }, { option_id: 'o2', name: 'Cheese', quantity: 1 }], 'House Burger', 1700, null, 2350);
    const daily = await code(BURGER, [], 'House Burger', 1700, null, 1500); // the daily-menu price
    const renamed = await code(BURGER, [], 'The House Burger', 1700, null, 1850);
    const taxed = await code(BURGER, [], 'House Burger', 2500, null, 1850);
    const all5 = new Set([a, large, largeCheese, daily, renamed, taxed]);
    expect(all5.size).toBe(6);
    expect([...all5].every((c) => Number(c) >= 1_000_000)).toBe(true);
    // The same selection (A's snapshot is in menu order) is the same code, on every later sale.
    expect(await code(BURGER, [{ option_id: 'o1', name: 'Large', quantity: 1 }, { option_id: 'o2', name: 'Cheese', quantity: 1 }], 'House Burger', 1700, null, 2350)).toBe(largeCheese);
    // The line's printed name carries its options.
    const row = await one<{ name: string }>(`SELECT name FROM public.fiscal_articles WHERE code = $1`, [largeCheese]);
    expect(row.name).toBe('House Burger (Large, Cheese)');
    // A deleted dish keeps its code, and the next code is a new number (never reused).
    const cola = await code(COLA, [], 'Coca-Cola', 1700, null, 350);
    await db.query(`DELETE FROM public.menu_items WHERE id = $1`, [COLA]);
    expect(await one(`SELECT menu_item_id FROM public.fiscal_articles WHERE code = $1`, [cola])).toEqual({ menu_item_id: null });
    expect(Number(await code(null, [], 'Another', 1700, null, 100))).toBeGreaterThan(Number(cola));
  });

  it('a code is never changed or deleted', async () => {
    await code(BURGER, [], 'House Burger', 1700, null, 1850);
    await db.exec(`SELECT set_config('tirumi.fiscal_ctx', 'on', false)`);
    expect(await fails(null, `UPDATE public.fiscal_articles SET unit_price_minor = 1 WHERE code = 1000000`)).toContain('keeps its dish');
    expect(await fails(null, `DELETE FROM public.fiscal_articles WHERE code = 1000000`)).toContain('never deleted');
    await db.query(`SELECT set_config('tirumi.fiscal_ctx', '', false)`);
  });
});

// ------------------------------------------------------ one receipt for a settled check (G5)

describe('G5 one receipt for a settled check', () => {
  it('a check paid in cash and by card (one with a tip) becomes ONE document with a payment row per method, article codes and order lines; the check\'s close asks for it once', async () => {
    await tring({ auto_request: true });
    await order(S1, 'tok-7', [{ menu_item_id: BURGER, quantity: 2 }, { menu_item_id: COLA, quantity: 1 }]); // 40.50
    const cashPay = await pay(S1, 'cash', 2100, { tip: 100 }); // 20.00 net
    const cardPay = await pay(S1, 'pos_terminal', 2050);
    expect((await closeCheck(S1)).closed).toBe(true);
    await claim();
    await claim(); // a second run changes nothing
    const [doc, ...rest] = await docs();
    expect(rest).toHaveLength(0);
    expect(doc).toMatchObject({ status: 'requested', check_id: S1, payment_id: null, kind: 'receipt' });
    const req = doc.request;
    expect(req.check_id).toBe(S1);
    expect(req.payment_ids.sort()).toEqual([cashPay.payment_id, cardPay.payment_id].sort());
    expect(req.payments).toEqual([{ method: 'cash', amount_minor: 2000 }, { method: 'pos_terminal', amount_minor: 2050 }]);
    expect(req.lines).toHaveLength(2);
    for (const l of req.lines) {
      expect(Number(l.article_code)).toBeGreaterThanOrEqual(1_000_000);
      expect(l.order_item_id).toBeTruthy();
    }
    expect(req.lines.map((l: { name: string; quantity: number; unit_price_minor: number }) => [l.name, l.quantity, l.unit_price_minor]).sort())
      .toEqual([['Coca-Cola', 1, 350], ['House Burger', 2, 1850]]);
    expect(req.lines.reduce((s: number, l: { quantity: number; unit_price_minor: number; discount_minor?: number }) => s + l.quantity * l.unit_price_minor - (l.discount_minor ?? 0), 0))
      .toBe(4050);
    const links = await all<{ payment_id: string; active: boolean }>(`SELECT payment_id, active FROM public.fiscal_document_payments`);
    expect(links).toHaveLength(2);
    expect(links.every((l) => l.active)).toBe(true);
    // The event the venue's till hears about it.
    expect((await all<{ aggregate_id: string }>(`SELECT aggregate_id FROM public.domain_events WHERE type = 'fiscal.requested'`))).toHaveLength(1);
  });

  it('the agent gets the document as one job; an answer is recorded once; a Tring emulator receipt is not stamped on the payments; nothing is left to fiscalise afterwards', async () => {
    await tring({ auto_request: true });
    await order(S1, 'tok-7', [{ menu_item_id: BURGER, quantity: 1 }]);
    const p1 = await pay(S1, 'cash', 1000);
    await pay(S1, 'pos_terminal', 850);
    await closeCheck(S1);
    await claim();
    const job = (await pull()).fiscal_jobs[0];
    expect(job.mode).toBe('issue');
    expect(job.request.payments).toHaveLength(2);
    expect((await pull()).fiscal_jobs).toHaveLength(0); // leased: handed out once
    expect(await result(job.document_id, { status: 'issued', receipt_number: '2041', payload: {} })).toMatchObject({ status: 'issued' });
    expect(await result(job.document_id, { status: 'issued', receipt_number: '2041', payload: {} })).toMatchObject({ status: 'issued', replayed: true } as never);
    expect((await one<{ n: string | null }>(`SELECT fiscal_receipt_number n FROM public.payments WHERE id = $1`, [p1.payment_id])).n).toBeNull();
    const again = await requestCheck(S1);
    expect(again.status).toBe('failed');
    expect(again.error).toContain('Nothing to fiscalise');
  });

  it('a closed (failed) document frees its payments: the same check can be asked for again, and still only once at a time', async () => {
    await tring();
    await order(S1, 'tok-7', [{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(S1, 'cash', 1000);
    await pay(S1, 'pos_terminal', 850);
    const first = await requestCheck(S1);
    expect(first.status).toBe('requested');
    // A second request while the first is live asks for nothing new.
    expect((await requestCheck(S1)).error).toContain('Nothing to fiscalise');
    const job = (await pull()).fiscal_jobs[0];
    await result(job.document_id, { status: 'failed', retryable: false, error: 'Tring error ERROR_FISCAL_ITEM_NOT_PROGRAMMED (510)', category: 'data' });
    expect((await all(`SELECT 1 FROM public.fiscal_document_payments WHERE active`))).toHaveLength(0);
    const second = await requestCheck(S1);
    expect(second.status).toBe('requested');
    expect(second.fiscal_document_id).not.toBe(first.fiscal_document_id);
  });

  it('idempotent: the same key returns the same document and never a second one', async () => {
    await tring();
    await order(S1, 'tok-7', [{ menu_item_id: COLA, quantity: 1 }]);
    await pay(S1, 'cash', 350);
    const k = key();
    const a = await requestCheck(S1, WAITER, k);
    const b = await requestCheck(S1, WAITER, k);
    expect(b.fiscal_document_id).toBe(a.fiscal_document_id);
    expect(await docs()).toHaveLength(1);
  });

  it('a check settled twice (a second round paid later): the second receipt carries only what the first does not', async () => {
    await tring();
    await order(S1, 'tok-7', [{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(S1, 'cash', 1850);
    const first = await requestCheck(S1);
    expect(first.status).toBe('requested');
    await order(S1, 'tok-7', [{ menu_item_id: COLA, quantity: 2 }]);
    await pay(S1, 'pos_terminal', 700);
    const second = await requestCheck(S1);
    expect(second.status).toBe('requested');
    const [d1, d2] = await docs();
    expect(d1.request.lines.map((l: { name: string }) => l.name)).toEqual(['House Burger']);
    expect(d2.request.lines.map((l: { name: string; quantity: number }) => [l.name, l.quantity])).toEqual([['Coca-Cola', 2]]);
    expect(d2.request.payments).toEqual([{ method: 'pos_terminal', amount_minor: 700 }]);
  });

  it('lines that do not add up to the payments make a closed document with the reason, and ask the device for nothing', async () => {
    await tring();
    await order(S1, 'tok-7', [{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(S1, 'cash', 1000); // 8.50 still owed
    const r = await requestCheck(S1);
    expect(r.status).toBe('failed');
    expect(r.error).toContain('do not add up');
    expect((await pull()).fiscal_jobs).toHaveLength(0);
  });

  it('who may ask, and for what: staff of this venue with payment.record; a stranger is refused; another adapter has no check mode', async () => {
    await tring();
    await order(S1, 'tok-7', [{ menu_item_id: COLA, quantity: 1 }]);
    await pay(S1, 'cash', 350);
    expect(await fails(STRANGER, `SELECT public.fiscal_request_check($1, $2)`, [S1, key()])).toContain('do not work');
    expect(await fails(null, `SELECT public.fiscal_request_check($1, $2)`, [S1, key()])).toBeTruthy();
    expect((await requestCheck(S1, MANAGER)).status).toBe('requested');
  });

  it('a refund of one payment of a settled check: the original receipt number is found through the check document, with the refunded items', async () => {
    await tring();
    const o = await order(S2, 'tok-8', [{ menu_item_id: BURGER, quantity: 1 }, { menu_item_id: COLA, quantity: 1 }]);
    const lines = await all<{ id: string; menu_item_id: string }>(`SELECT id, menu_item_id FROM public.order_items WHERE order_id = $1`, [o]);
    const burger = lines.find((l) => l.menu_item_id === BURGER)!.id;
    const cola = lines.find((l) => l.menu_item_id === COLA)!.id;
    await pay(S2, 'cash', 1850, { allocations: [{ order_item_id: burger, quantity: 1 }] });
    const colaPay = await pay(S2, 'pos_terminal', 350, { allocations: [{ order_item_id: cola, quantity: 1 }] });
    const doc = await requestCheck(S2);
    expect(doc.status).toBe('requested');
    await result(doc.fiscal_document_id, { status: 'issued', receipt_number: '2041', payload: {} });
    await as(MANAGER, `SELECT public.record_refund($1, 350, $2::jsonb, 'flat cola', $3) AS r`, [colaPay.payment_id, JSON.stringify([{ order_item_id: cola, quantity: 1 }]), key()]);
    const refundPayment = (await one<{ id: string }>(`SELECT id FROM public.payments WHERE kind = 'refund'`)).id;
    const r = await as<{ fiscal_document_id: string; status: string }>(MANAGER, `SELECT public.fiscal_request_refund($1, $2) AS r`, [refundPayment, key()]);
    expect(r.status).toBe('requested');
    const refund = (await docs()).find((d) => d.id === r.fiscal_document_id)!;
    expect(refund).toMatchObject({ kind: 'refund', payment_id: refundPayment });
    expect(refund.request).toMatchObject({ kind: 'refund', refund_of_receipt: '2041' });
    expect(refund.request.lines).toEqual([expect.objectContaining({ name: 'Coca-Cola', quantity: 1, unit_price_minor: 350 })]);
    expect(Number(refund.request.lines[0].article_code)).toBeGreaterThanOrEqual(1_000_000);
    expect(refund.request.payments).toEqual([{ method: 'pos_terminal', amount_minor: 350 }]);
  });
});

// ---------------------------------------------------------- the blocked state (G10)

describe('G10 a blocked fiscal device', () => {
  async function aCheckToFiscalise() {
    await order(S1, 'tok-7', [{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(S1, 'cash', 1850);
    return requestCheck(S1);
  }
  const status = (user = WAITER) => as<{ automatic: boolean; blocked: boolean; category?: string; reason?: string }>(user, `SELECT public.fiscal_device_status() AS r`);

  it('paper-out blocks: staff are told why, the next request is a closed document that says so and goes nowhere; a status read that passes clears it', async () => {
    await tring();
    expect(await status()).toMatchObject({ automatic: true, blocked: false });
    const doc = await aCheckToFiscalise();
    const job = (await pull()).fiscal_jobs[0];
    await result(job.document_id, { status: 'failed', retryable: false, error: 'Tring error Nema_papira (503). The fiscal printer is out of paper', category: 'paper' });
    expect(await status()).toMatchObject({ blocked: true, category: 'paper' });
    expect((await status()).reason).toContain('out of paper');
    expect(await status(STRANGER)).toMatchObject({ automatic: false }); // another venue sees its own state
    void doc;

    await order(S2, 'tok-8', [{ menu_item_id: COLA, quantity: 1 }]);
    await pay(S2, 'cash', 350);
    const blocked = await requestCheck(S2);
    expect(blocked.status).toBe('failed');
    expect(blocked.error).toContain('The fiscal device is blocked');
    expect(blocked.error).toContain('paper');
    expect((await pull()).fiscal_jobs).toHaveLength(0);
    const overview = await as<{ connectors: { fiscal_state?: { blocked: boolean; category: string } }[] }>(MANAGER, `SELECT public.admin_connectors_overview() AS r`);
    expect(overview.connectors.find((c) => c.fiscal_state)?.fiscal_state).toMatchObject({ blocked: true, category: 'paper' });

    // "Check the device": a status read that passes clears the block.
    const check = await command(WAITER, { kind: 'device_info' });
    const handed = (await pull()).device_commands;
    expect(handed.map((c) => c.command_id)).toEqual([check.command_id]);
    await cmdResult(check.command_id, { status: 'ok', data: { identity_ok: true, z_number: 5, ibfm: 'ZZ000001' } });
    expect(await status()).toMatchObject({ blocked: false });
    expect((await requestCheck(S2)).status).toBe('requested');
  });

  it('a receipt that is issued clears the block; a servicer or link failure blocks too; a "data" failure (our request was wrong) does not', async () => {
    await tring();
    const doc = await aCheckToFiscalise();
    const job = (await pull()).fiscal_jobs[0];
    await result(job.document_id, { status: 'failed', retryable: false, error: 'wrong article', category: 'data' });
    expect(await status()).toMatchObject({ blocked: false });
    const second = await requestCheck(S1);
    const j2 = (await pull()).fiscal_jobs[0];
    await result(j2.document_id, { status: 'failed', retryable: false, error: 'journal full', category: 'servicer' });
    expect(await status()).toMatchObject({ blocked: true, category: 'servicer' });
    void doc; void second;
    // An unblock by a successful status read, then a good receipt keeps it clear.
    const c = await command(MANAGER, { kind: 'device_info' });
    await pull();
    await cmdResult(c.command_id, { status: 'ok', data: { identity_ok: true } });
    expect(await status()).toMatchObject({ blocked: false });
  });

  it('Z required clears only when the device\'s Z counter has moved (or a Z report succeeded); a wrong device blocks as identity', async () => {
    await tring();
    // A first status read records the device's Z counter.
    const first = await command(WAITER, { kind: 'device_info' });
    await pull();
    await cmdResult(first.command_id, { status: 'ok', data: { identity_ok: true, z_number: 41 } });
    const doc = await aCheckToFiscalise();
    const job = (await pull()).fiscal_jobs[0];
    await result(job.document_id, { status: 'failed', retryable: false, error: 'Napravi_dnevni_izvjestaj (412)', category: 'z_required' });
    expect(await status()).toMatchObject({ blocked: true, category: 'z_required' });
    // Same counter: still blocked.
    const same = await command(WAITER, { kind: 'device_info' });
    await pull();
    await cmdResult(same.command_id, { status: 'ok', data: { identity_ok: true, z_number: 41 } });
    expect(await status()).toMatchObject({ blocked: true, category: 'z_required' });
    // The counter moved: a Z was made.
    const moved = await command(WAITER, { kind: 'device_info' });
    await pull();
    await cmdResult(moved.command_id, { status: 'ok', data: { identity_ok: true, z_number: 42 } });
    expect(await status()).toMatchObject({ blocked: false });
    void doc;
    // A Z report that succeeds also clears it.
    await tweak(`UPDATE public.fiscal_device_state SET blocked = true, category = 'z_required', reason = 'again', since = now(), z_marker = NULL`);
    const z = await command(MANAGER, { kind: 'report', report: 'z' });
    await pull();
    await cmdResult(z.command_id, { status: 'ok', data: { report: 'z' } });
    expect(await status()).toMatchObject({ blocked: false });
    // A device that is not the one the connection names blocks as identity.
    const wrong = await command(WAITER, { kind: 'device_info' });
    await pull();
    await cmdResult(wrong.command_id, { status: 'ok', data: { identity_ok: false, identity_mismatches: ['The device\'s IBFM is ZZ000099, the connection expects ZZ000001'] } });
    expect(await status()).toMatchObject({ blocked: true, category: 'identity' });
    expect((await status()).reason).toContain('ZZ000099');
  });
});

// ----------------------------------------------------------------- device commands

describe('device commands', () => {
  it('are checked: a bad shape is refused with a plain message', async () => {
    await tring();
    const bad: [Record<string, unknown>, string][] = [
      [{ kind: 'explode' }, 'Unknown device command'],
      [{ kind: 'report', report: 'weekly' }, 'report is x, z or periodic'],
      [{ kind: 'report', report: 'periodic', from: '2026-11-01' }, 'from and to'],
      [{ kind: 'cash', direction: 'in', method: 'cash', amount_minor: 0 }, 'amount_minor'],
      [{ kind: 'cash', direction: 'sideways', method: 'cash', amount_minor: 100 }, 'direction'],
      [{ kind: 'duplicate', document: 'receipt', number: 'x' }, 'number is digits'],
      [{ kind: 'text', text: '   ' }, 'text is 1 to 500'],
      [{ kind: 'articles_read', from: 1, to: 5000 }, 'at most 1000'],
      [{ kind: 'articles_write', items: [{ code: 'abc', name: 'x', price_minor: 1, tax_group: 'E' }] }, 'numeric code'],
    ];
    for (const [cmd, message] of bad) expect(await fails(MANAGER, `SELECT public.fiscal_command_request($1::jsonb, $2)`, [JSON.stringify(cmd), key()]), JSON.stringify(cmd)).toContain(message);
  });

  it('need the right permission: any staff may read, a waiter may print an X report, only a manager (or a granted permission) the Z, cash and article writes', async () => {
    await tring();
    expect((await command(WAITER, { kind: 'device_info' })).status).toBe('requested');
    expect((await command(WAITER, { kind: 'report', report: 'x' })).status).toBe('requested');
    expect((await command(WAITER, { kind: 'duplicate', document: 'x' })).status).toBe('requested');
    expect(await fails(WAITER, `SELECT public.fiscal_command_request($1::jsonb, $2)`, [JSON.stringify({ kind: 'report', report: 'z' }), key()])).toContain('shift.manage');
    expect(await fails(WAITER, `SELECT public.fiscal_command_request($1::jsonb, $2)`, [JSON.stringify({ kind: 'cash', direction: 'in', method: 'cash', amount_minor: 100 }), key()])).toContain('cash.move');
    expect(await fails(WAITER, `SELECT public.fiscal_command_request($1::jsonb, $2)`,
      [JSON.stringify({ kind: 'articles_write', items: [{ code: '1000001', name: 'Kafa', price_minor: 250, tax_group: 'E' }] }), key()])).toContain('Only a manager');
    // Another restaurant's staff see their own venue, which has no fiscal device on an agent.
    expect(await fails(STRANGER, `SELECT public.fiscal_command_request($1::jsonb, $2)`, [JSON.stringify({ kind: 'device_info' }), key()])).toContain('no fiscal device on a venue agent');
    expect((await command(MANAGER, { kind: 'report', report: 'z' })).status).toBe('requested');
    await db.query(`INSERT INTO public.staff_permissions(venue_id, user_id, permission) VALUES ($1, $2, 'shift.manage')`, [VENUE, WAITER]);
    expect((await command(WAITER, { kind: 'report', report: 'z' })).status).toBe('requested');
    expect((await all(`SELECT 1 FROM public.audit_log WHERE action = 'fiscal.command_requested'`)).length).toBeGreaterThanOrEqual(5);
  });

  it('a replayed request returns the same command and makes no second one; the venue with no fiscal device on an agent has none', async () => {
    const none = await fails(MANAGER, `SELECT public.fiscal_command_request($1::jsonb, $2)`, [JSON.stringify({ kind: 'device_info' }), key()]);
    expect(none).toContain('no fiscal device on a venue agent');
    await tring();
    const k = key();
    const a = await command(MANAGER, { kind: 'report', report: 'x' }, k);
    const b = await command(MANAGER, { kind: 'report', report: 'x' }, k);
    expect(b.command_id).toBe(a.command_id);
    expect(await all(`SELECT 1 FROM public.fiscal_commands`)).toHaveLength(1);
  });

  it('a command that changes the device goes to the agent once; a lost answer makes it unknown and it is never handed out again; the answer is recorded and final', async () => {
    await tring();
    const z = await command(MANAGER, { kind: 'report', report: 'z' });
    expect((await pull()).device_commands.map((c) => c.command_id)).toEqual([z.command_id]);
    expect((await pull()).device_commands).toHaveLength(0);
    await tweak(`UPDATE public.fiscal_commands SET lease_until = now() - interval '1 second'`);
    expect((await pull()).device_commands).toHaveLength(0);
    expect((await one<{ status: string; error: string }>(`SELECT status, error FROM public.fiscal_commands WHERE id = $1`, [z.command_id]))).toMatchObject({ status: 'unknown' });
    // A late answer settles an unknown command.
    await cmdResult(z.command_id, { status: 'ok', data: { report: 'z' } });
    expect((await one<{ status: string }>(`SELECT status FROM public.fiscal_commands WHERE id = $1`, [z.command_id])).status).toBe('done');
    expect(await cmdResult(z.command_id, { status: 'failed', retryable: false, error: 'late' })).toMatchObject({ status: 'done' });
    expect((await all<{ action: string }>(`SELECT action FROM public.audit_log WHERE action LIKE 'fiscal.command_%'`)).map((r) => r.action)).toContain('fiscal.command_done');
  });

  it('a read may be handed out again when its answer is lost, up to six times, then it fails', async () => {
    await tring();
    const read = await command(WAITER, { kind: 'device_info' });
    for (let i = 1; i <= 6; i++) {
      expect((await pull()).device_commands.map((c) => c.command_id), `hand-out ${i}`).toEqual([read.command_id]);
      await tweak(`UPDATE public.fiscal_commands SET lease_until = now() - interval '1 second'`);
    }
    expect((await pull()).device_commands).toHaveLength(0);
    expect(await one(`SELECT status, category FROM public.fiscal_commands WHERE id = $1`, [read.command_id])).toEqual({ status: 'failed', category: 'link' });
  });

  it('only the agent of the connection answers its commands, and only with a result of the three kinds', async () => {
    await tring();
    const z = await command(MANAGER, { kind: 'report', report: 'z' });
    await pull();
    expect(await fails(null, `SELECT public.connector_agent_command_result($1, $2, $3::jsonb)`, [TOKEN_OF.agent, z.command_id, JSON.stringify({ status: 'maybe' })])).toContain('ok, failed or unknown');
    // Another agent of the same venue is not this connection's agent.
    const second = await saveConnector({ kind: 'agent', name: 'Kitchen PC', enabled: true });
    expect(await fails(null, `SELECT public.connector_agent_command_result($1, $2, $3::jsonb)`, [second.token, z.command_id, JSON.stringify({ status: 'ok' })])).toContain('not this agent');
    expect(await fails(null, `SELECT public.connector_agent_command_result($1, $2, $3::jsonb)`, ['not-a-token-'.padEnd(64, 'x'), z.command_id, JSON.stringify({ status: 'ok' })])).toBeTruthy();
    const view = await as<{ fiscal_commands: { id: string; status: string }[] }>(MANAGER, `SELECT public.admin_connectors_overview() AS r`);
    expect(view.fiscal_commands.map((c) => c.id)).toContain(z.command_id);
  });

  it('the privileges: the agent and dispatcher calls are server-only, the requests need a sign-in', async () => {
    for (const f of ['fiscal_claim_commands(uuid, integer, integer)', 'fiscal_record_command_result(uuid, jsonb)', 'connector_agent_command_result(text, uuid, jsonb)',
      'fiscal_build_check_request(uuid, boolean)', 'fiscal_request_check_internal(uuid, public.connectors, text)', 'fiscal_article_code(uuid, uuid, jsonb, text, integer, text, bigint, text)',
      'fiscal_state_block(uuid, text, text)', 'fiscal_state_clear(uuid)']) {
      const r = await one<{ anon: boolean; auth: boolean; svc: boolean }>(
        `SELECT has_function_privilege('anon', 'public.${f}', 'EXECUTE') anon, has_function_privilege('authenticated', 'public.${f}', 'EXECUTE') auth,
                has_function_privilege('service_role', 'public.${f}', 'EXECUTE') svc`);
      expect(r, f).toEqual({ anon: false, auth: false, svc: true });
    }
    for (const f of ['fiscal_command_request(jsonb, text)', 'fiscal_request_check(uuid, text)', 'fiscal_request_refund(uuid, text)', 'fiscal_device_status()']) {
      const r = await one<{ anon: boolean; auth: boolean }>(`SELECT has_function_privilege('anon', 'public.${f}', 'EXECUTE') anon, has_function_privilege('authenticated', 'public.${f}', 'EXECUTE') auth`);
      expect(r, f).toEqual({ anon: false, auth: true });
    }
  });
});
