/**
 * @vitest-environment node
 *
 * Phase 1, workstream C: the guest CRM (docs/architecture/phase1.md 2.7, 3C and
 * C's must-pass cases in 4.5), against a real PostgreSQL (PGlite).
 *
 * Must-pass: no send without a matching consent event; withdrawal blocks the
 * next send; staff cannot create consent; erasure leaves only the hashed
 * suppression and minimal proof; stamps capped per day and reversed on refund;
 * holdout guests receive no campaign.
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
const S1 = 'eeeeeeee-0000-0000-0000-000000000001';
const S2 = 'eeeeeeee-0000-0000-0000-000000000002';
const S3 = 'eeeeeeee-0000-0000-0000-000000000003';
const S4 = 'eeeeeeee-0000-0000-0000-000000000004';
const TOKENS: Record<string, string> = { [S1]: 'tok-1', [S2]: 'tok-2', [S3]: 'tok-3', [S4]: 'tok-4' };
const COFFEE = 'cccccccc-0000-0000-0000-000000000001';
const BURGER = 'cccccccc-0000-0000-0000-000000000002';
const PHONE = '+38761000020';
const PHONE_LOCAL = '061 000 020';

let keyN = 0;
const key = () => `key-c-${(++keyN).toString().padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;

async function seed() {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.financial_ctx', 'on', false);
    SELECT set_config('tirumi.crm_write', 'erase', false);
    TRUNCATE public.crm_message_sends, public.crm_campaigns, public.crm_templates, public.discount_code_uses, public.discount_codes,
             public.loyalty_rewards, public.loyalty_stamp_events, public.loyalty_programs, public.crm_visits, public.crm_suppressions,
             public.crm_consent_events, public.crm_verifications, public.crm_guest_identifiers, public.crm_data_requests,
             public.crm_feedback_alerts, public.crm_settings,
             public.z_reports, public.cash_movements, public.payment_allocations, public.payments, public.shifts,
             public.check_adjustments, public.domain_events, public.idempotency_keys, public.venue_features,
             public.staff_permissions, public.audit_log, public.order_ticket_events, public.order_items, public.orders,
             public.ratings, public.bill_requests, public.table_sessions, public.crm_guests, public.tables, public.menu_items,
             public.subcategories, public.categories, public.order_code_counters, public.waiters
      RESTART IDENTITY CASCADE;
    UPDATE public.crm_worker_state SET last_event_id = 0, last_retention_day = NULL;
    SET session_replication_role = replica;
    DELETE FROM public.crm_consent_texts WHERE venue_id IS NOT NULL;
    SET session_replication_role = origin;
    SELECT set_config('tirumi.crm_write', '', false);
    SELECT set_config('tirumi.financial_ctx', '', false);
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    UPDATE public.restaurant_settings
       SET ordering_enabled = true, online_card_enabled = false, pay_at_table_enabled = true,
           fiscal_jurisdiction = 'ba-fbih', currency = 'BAM', require_fiscal_number = false;
    INSERT INTO auth.users(id, email) VALUES
      ('${MANAGER}', 'manager@zelenabasta.example'), ('${WAITER}', 'amra@zelenabasta.example'),
      ('${STRANGER}', 'waiter@starimlin.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${MANAGER}', 'admin', '${VENUE}'), ('${WAITER}', 'staff', '${VENUE}'), ('${STRANGER}', 'admin', '${OTHER_VENUE}');
    INSERT INTO public.waiters(id, user_id, display_name, venue_id) VALUES
      ('f0000000-0000-0000-0000-000000000001', '${WAITER}', 'Amra', '${VENUE}');
    SELECT public.crm_mark_text_reviewed(id, 'Test counsel', 'TEST-REVIEW', CURRENT_DATE) FROM public.crm_consent_texts WHERE venue_id IS NULL;
    INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES
      ('${VENUE}', 'crm', true), ('${VENUE}', 'loyalty', true), ('${VENUE}', 'discount_codes', true),
      ('${VENUE}', 'crm.whatsapp', true), ('${VENUE}', 'crm.email', true);
    INSERT INTO public.crm_settings(venue_id, whatsapp_number, public_url, quiet_from, quiet_to)
      VALUES ('${VENUE}', '38761000999', 'https://order.zelenabasta.example', '00:00', '00:00');
    INSERT INTO public.categories(id, name, sort_order) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Drinks', 1);
    INSERT INTO public.subcategories(id, category_id, name, sort_order)
      VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Coffee', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available) VALUES
      ('${COFFEE}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Kafa', 3.00, true),
      ('${BURGER}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Burger', 15.00, true);
    INSERT INTO public.loyalty_programs(venue_id, stamps_required, head_start, min_order_minor, reward_kind, reward_item_id, daily_cap, is_active)
      VALUES ('${VENUE}', 4, 1, 300, 'item', '${COFFEE}', 2, true);
    INSERT INTO public.tables(id, table_number) VALUES
      ('dddddddd-0000-0000-0000-000000000001', 1), ('dddddddd-0000-0000-0000-000000000002', 2),
      ('dddddddd-0000-0000-0000-000000000003', 3), ('dddddddd-0000-0000-0000-000000000004', 4);
    INSERT INTO public.table_sessions(id, table_id, token, is_active) VALUES
      ('${S1}', 'dddddddd-0000-0000-0000-000000000001', 'tok-1', true),
      ('${S2}', 'dddddddd-0000-0000-0000-000000000002', 'tok-2', true),
      ('${S3}', 'dddddddd-0000-0000-0000-000000000003', 'tok-3', true),
      ('${S4}', 'dddddddd-0000-0000-0000-000000000004', 'tok-4', true);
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
const sys = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => as<T>(null, sql, params);
const scalar = async <T = unknown>(sql: string, params: unknown[] = []) =>
  (await db.query<{ v: T }>(sql, params)).rows[0]?.v;

async function order(session: string, items: { menu_item_id: string; quantity: number }[]) {
  const r = await sys<{ order_id: string }>(
    `SELECT public.guest_place_order($1, $2, 'Guest', 'cash', $3::jsonb, 0) AS r`, [session, TOKENS[session], JSON.stringify(items)]);
  return r.order_id;
}
const due = async (session: string) => (await as<{ due_minor: number }>(MANAGER, `SELECT public.check_view($1) AS r`, [session])).due_minor;
const payAll = async (session: string) => as<{ payment_id: string }>(WAITER,
  `SELECT public.record_payment($1, 'cash', $2, 0, NULL, NULL, NULL, $3) AS r`, [session, await due(session), key()]);
const processEvents = () => scalar<number>(`SELECT public.crm_process_events(1000) AS v`);

interface JoinResult { guest_id: string; guest_token: string; existing: boolean; verification: { code: string; wa_link: string } }
const join = (session: string, phone = PHONE_LOCAL, name: string | null = 'Amina', clientId: string | null = null) =>
  sys<JoinResult>(`SELECT public.crm_join($1, $2, $3, 'bs', $4, $5) AS r`, [session, TOKENS[session], phone, name, clientId]);
const verify = (code: string, from = PHONE) =>
  sys<{ status: string }>(`SELECT public.crm_verify_whatsapp($1, $2, '38761000999') AS r`, [from, `Moj kod: ${code}`]);
const marketingText = (channel = 'whatsapp') =>
  scalar<string>(`SELECT (public.crm_current_text($1, $2, 'marketing', 'bs')).id AS v`, [VENUE, channel]);
const grant = async (session: string, guestToken: string, channel = 'whatsapp', email: string | null = null) =>
  sys(`SELECT public.crm_grant_consent($1, $2, $3, 'marketing', $4, $5, true, $6) AS r`,
    [session, TOKENS[session], channel, await marketingText(channel), guestToken, email]);
const stamps = (guestId: string) => scalar<number>(`SELECT public.crm_stamp_balance($1) AS v`, [guestId]);

/** A guest who joined at S1, confirmed on WhatsApp, with marketing on WhatsApp. */
async function member(session = S1, opts: { marketing?: boolean } = {}) {
  await order(session, [{ menu_item_id: COFFEE, quantity: 1 }]);
  const j = await join(session);
  expect((await verify(j.verification.code)).status).toBe('verified');
  if (opts.marketing !== false) await grant(session, j.guest_token);
  return j;
}

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(seed);

describe('joining after the order (crm_join)', () => {
  it('is refused before any order is sent, and offered after', async () => {
    const before = await sys<{ join_offered: boolean }>(`SELECT public.crm_guest_state($1, $2) AS r`, [S1, 'tok-1']);
    expect(before.join_offered).toBe(false);
    await expect(join(S1)).rejects.toThrow(/once your order is sent/);
    await order(S1, [{ menu_item_id: COFFEE, quantity: 1 }]);
    const after = await sys<{ join_offered: boolean; channels: string[]; texts: { marketing: Record<string, { body: string }> } }>(
      `SELECT public.crm_guest_state($1, $2) AS r`, [S1, 'tok-1']);
    expect(after.join_offered).toBe(true);
    expect(after.channels).toEqual(['whatsapp', 'email']);
    expect(after.texts.marketing.whatsapp.body).toContain('Restaurant 1');
    expect(after.texts.marketing.whatsapp.body).toContain('16');
  });

  it('normalises the phone, links the check, emits guest.joined without the number, and gives no consent', async () => {
    await order(S1, [{ menu_item_id: COFFEE, quantity: 1 }]);
    const j = await join(S1);
    expect(j.existing).toBe(false);
    expect(j.verification.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(j.verification.wa_link).toBe(`https://wa.me/38761000999?text=Moj%20kod%3A%20${j.verification.code}`);
    expect(await scalar(`SELECT value AS v FROM public.crm_guest_identifiers WHERE guest_id = $1 AND type = 'phone'`, [j.guest_id])).toBe(PHONE);
    expect(await scalar(`SELECT crm_guest_id AS v FROM public.table_sessions WHERE id = $1`, [S1])).toBe(j.guest_id);
    const ev = await db.query<{ payload: Record<string, unknown> }>(`SELECT payload FROM public.domain_events WHERE type = 'guest.joined'`);
    expect(ev.rows).toHaveLength(1);
    expect(ev.rows[0].payload).toEqual({ guest_id: j.guest_id, check_id: S1 });
    expect(JSON.stringify(ev.rows[0].payload)).not.toContain('61000020');
    expect(await scalar(`SELECT count(*)::int AS v FROM public.crm_consent_events`)).toBe(0);
    await expect(join(S2, 'not a phone')).rejects.toThrow();
  });

  it('a second join of the same number finds the same guest; the unverified phone sees no stamps or name', async () => {
    const j1 = await member(S1);
    await order(S2, [{ menu_item_id: COFFEE, quantity: 1 }]);
    const j2 = await join(S2, '+387 61 000 020', 'Someone');
    expect(j2.existing).toBe(true);
    expect(j2.guest_id).toBe(j1.guest_id);
    const state = await sys<{ member: { verified: boolean; stamps: number | null; first_name: string | null } }>(
      `SELECT public.crm_guest_state($1, $2, $3) AS r`, [S2, 'tok-2', j2.guest_token]);
    expect(state.member.verified).toBe(false);
    expect(state.member.stamps).toBeNull();
    expect(state.member.first_name).toBeNull();
    expect(await scalar(`SELECT first_name AS v FROM public.crm_guests WHERE id = $1`, [j1.guest_id])).toBe('Amina');
  });

  it('a WhatsApp code from another number proves nothing', async () => {
    await order(S1, [{ menu_item_id: COFFEE, quantity: 1 }]);
    const j = await join(S1);
    expect((await verify(j.verification.code, '+38762999999')).status).toBe('phone_mismatch');
    expect((await verify('ZZZZZZ')).status).toBe('unknown_code');
    expect((await verify(j.verification.code)).status).toBe('verified');
    expect((await verify(j.verification.code)).status).toBe('already');
    const c = await sys<Record<string, Record<string, boolean>>>(`SELECT public.crm_consent_map($1) AS r`, [j.guest_id]);
    expect(c.whatsapp.loyalty_service).toBe(true);
    expect(c.whatsapp.marketing).toBe(false);
  });
});

describe('consent (must-pass: staff cannot create consent)', () => {
  it('no API role can write the ledger directly, and the ledger refuses any writer but C', async () => {
    for (const role of ['anon', 'authenticated']) {
      expect(await scalar(`SELECT has_table_privilege($1, 'public.crm_consent_events', 'INSERT') AS v`, [role])).toBe(false);
      expect(await scalar(`SELECT has_table_privilege($1, 'public.crm_guest_identifiers', 'UPDATE') AS v`, [role])).toBe(false);
      expect(await scalar(`SELECT has_function_privilege($1, 'public.crm_verify_whatsapp(text, text, text)', 'EXECUTE') AS v`, [role])).toBe(false);
      expect(await scalar(`SELECT has_function_privilege($1, 'public.crm_record_consent(uuid, uuid, text, text, text, uuid, text, text, uuid, boolean)', 'EXECUTE') AS v`, [role])).toBe(false);
      expect(await scalar(`SELECT has_function_privilege($1, 'public.crm_claim_sends(integer)', 'EXECUTE') AS v`, [role])).toBe(false);
    }
    const j = await member(S1, { marketing: false });
    const textId = await marketingText();
    await expect(db.query(`INSERT INTO public.crm_consent_events(guest_id, venue_id, channel, purpose, action, text_id, method, source_screen, age_confirmed)
      VALUES ($1, $2, 'whatsapp', 'marketing', 'granted', $3, 'checkbox', 'waiter', true)`, [j.guest_id, VENUE, textId]))
      .rejects.toThrow(/guest CRM functions/);
    await expect(db.query(`UPDATE public.crm_consent_events SET action = 'granted'`)).rejects.toThrow(/append-only/);
    await expect(db.query(`DELETE FROM public.crm_consent_events`)).rejects.toThrow(/append-only/);
  });

  it('a waiter cannot tick consent: without the guest\'s own tokens every path refuses', async () => {
    const j = await member(S1, { marketing: false });
    const textId = await marketingText();
    // The waiter has neither the table's session token nor the guest's device token.
    await expect(as(WAITER, `SELECT public.crm_grant_consent($1, NULL, 'whatsapp', 'marketing', $2, NULL, true) AS r`, [S1, textId]))
      .rejects.toThrow();
    await expect(as(WAITER, `SELECT public.crm_grant_consent($1, 'tok-1', 'whatsapp', 'marketing', $2, NULL, true) AS r`, [S1, textId]))
      .rejects.toThrow(/guest link is not valid/);
    // A guest token from another table's joiner does not work here either.
    await order(S2, [{ menu_item_id: COFFEE, quantity: 1 }]);
    const other = await join(S2, '062 000 111', 'Haris');
    await expect(sys(`SELECT public.crm_grant_consent($1, 'tok-1', 'whatsapp', 'marketing', $2, $3, true) AS r`, [S1, textId, other.guest_token]))
      .rejects.toThrow(/Join at this table first/);
    expect(await scalar(`SELECT count(*)::int AS v FROM public.crm_consent_events WHERE purpose = 'marketing'`)).toBe(0);
    void j;
  });

  it('marketing needs the 16+ confirmation, the current wording, and one event per channel', async () => {
    const j = await member(S1, { marketing: false });
    const textId = await marketingText();
    await expect(sys(`SELECT public.crm_grant_consent($1, 'tok-1', 'whatsapp', 'marketing', $2, $3, false) AS r`, [S1, textId, j.guest_token]))
      .rejects.toThrow(/16 or older/);
    await expect(sys(`SELECT public.crm_grant_consent($1, 'tok-1', 'email', 'marketing', $2, $3, true, 'a@b.example') AS r`, [S1, textId, j.guest_token]))
      .rejects.toThrow(/not for this choice/);
    await grant(S1, j.guest_token);
    await grant(S1, j.guest_token); // the same yes twice: one event
    const rows = await db.query<{ channel: string; method: string; age_confirmed: boolean; session_id: string; identifier_hash: string }>(
      `SELECT channel, method, age_confirmed, session_id, identifier_hash FROM public.crm_consent_events WHERE purpose = 'marketing'`);
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({ channel: 'whatsapp', method: 'checkbox', age_confirmed: true, session_id: S1 });
    expect(rows.rows[0].identifier_hash).toMatch(/^[0-9a-f]{64}$/);
    const c = await sys<Record<string, Record<string, boolean>>>(`SELECT public.crm_consent_map($1) AS r`, [j.guest_id]);
    expect(c.whatsapp.marketing).toBe(true);
    expect(c.email.marketing).toBe(false);
  });

  it('a new consent text version makes the old one stale; versions are never edited', async () => {
    const j = await member(S1, { marketing: false });
    const old = await marketingText();
    await expect(db.query(`UPDATE public.crm_consent_texts SET body = 'changed text that is long enough' WHERE id = $1`, [old]))
      .rejects.toThrow(/never changes/);
    // New wording is refused while offers on the channel are switched on (a draft in front of guests):
    // switch the channel off, publish, have the new text reviewed, switch it on again.
    await expect(as(MANAGER, `SELECT public.admin_crm_publish_consent_text('whatsapp', 'marketing', 'bs', $1, $2) AS r`,
      ['Šaljite mi ponude na WhatsApp. Imam najmanje 16 godina. Odjava: STOP.', key()])).rejects.toThrow(/off before publishing new wording/);
    await db.exec(`UPDATE public.venue_features SET enabled = false WHERE venue_id = '${VENUE}' AND feature = 'crm.whatsapp'`);
    const pub = await as<{ version: number; text_id: string }>(MANAGER, `SELECT public.admin_crm_publish_consent_text('whatsapp', 'marketing', 'bs', $1, $2) AS r`,
      ['Šaljite mi ponude na WhatsApp. Imam najmanje 16 godina. Odjava: STOP.', key()]);
    expect(pub.version).toBe(2);
    await expect(as(MANAGER, `SELECT public.admin_crm_publish_consent_text('whatsapp', 'marketing', 'bs', $1, $2) AS r`,
      ['Šaljite mi ponude na WhatsApp, bez napomene o godinama.', key()])).rejects.toThrow(/16 or older/);
    await db.query(`SELECT public.crm_mark_text_reviewed($1, 'Test counsel', 'TEST-REVIEW-2', CURRENT_DATE)`, [pub.text_id]);
    await db.exec(`UPDATE public.venue_features SET enabled = true WHERE venue_id = '${VENUE}' AND feature = 'crm.whatsapp'`);
    await expect(sys(`SELECT public.crm_grant_consent($1, 'tok-1', 'whatsapp', 'marketing', $2, $3, true) AS r`, [S1, old, j.guest_token]))
      .rejects.toThrow(/wording has changed/);
  });
});

describe('sending (must-pass: no send without consent, withdrawal blocks the next send, holdout gets nothing)', () => {
  const queue = (guest: string, campaign: string | null = null) =>
    scalar<string>(`SELECT public.crm_queue_send($1, $2, 'whatsapp', 'marketing', 'campaign', 'Zdravo {first_name}, nova kafa!') AS v`, [guest, campaign]);
  const claim = () => sys<{ send_id: string; to: string; body: string; unsubscribe_url: string; first_marketing: boolean }[]>(
    `SELECT public.crm_claim_sends(50) AS r`);
  const setHoldout = (guest: string, on: boolean) => db.exec(`
    SELECT set_config('tirumi.crm_write', 'on', false);
    UPDATE public.crm_guests SET holdout = ${on} WHERE id = '${guest}';
    SELECT set_config('tirumi.crm_write', '', false);`);

  it('a guest with no marketing consent event is blocked and logged; the table refuses a queued row', async () => {
    const j = await member(S1, { marketing: false });
    await setHoldout(j.guest_id, false);
    expect(await queue(j.guest_id)).toBe('blocked');
    expect(await scalar(`SELECT blocked_reason AS v FROM public.crm_message_sends WHERE guest_id = $1 AND template = 'campaign'`, [j.guest_id])).toBe('no_consent');
    await expect(db.exec(`
      SELECT set_config('tirumi.crm_write', 'on', false);
      INSERT INTO public.crm_message_sends(guest_id, venue_id, channel, purpose, template, status)
      VALUES ('${j.guest_id}', '${VENUE}', 'whatsapp', 'marketing', 'campaign', 'queued');`)).rejects.toThrow(/consent gate: no_consent/);
    await db.exec(`SELECT set_config('tirumi.crm_write', '', false)`);
    // Only the service message (the welcome reply to the guest's own WhatsApp message) goes out.
    expect((await claim()).map((c) => (c as unknown as { template: string }).template)).toEqual(['join_confirmed']);
  });

  it('with consent the message is claimed with the number, the words, STOP and the right-to-object line', async () => {
    const j = await member(S1);
    await setHoldout(j.guest_id, false);
    await db.exec(`DELETE FROM public.crm_message_sends WHERE template = 'join_confirmed'`).catch(() => undefined);
    expect(await queue(j.guest_id)).toBe('queued');
    const sends = (await claim()).filter((s) => s.to === PHONE && s.body.includes('nova kafa'));
    expect(sends).toHaveLength(1);
    expect(sends[0].body).toContain('Zdravo Amina, nova kafa!');
    expect(sends[0].body).toContain('Odgovorite STOP');
    expect(sends[0].first_marketing).toBe(true);
    expect(sends[0].body).toContain('pravo u svakom trenutku');
    expect(sends[0].unsubscribe_url).toMatch(/^https:\/\/order\.zelenabasta\.example\/guest\/me\?t=[0-9a-f]{64}&u=whatsapp$/);
    await sys(`SELECT public.crm_send_result($1, 'sent', 'sandbox-1', 5, 'EUR', NULL, true) AS r`, [sends[0].send_id]);
    expect(await scalar(`SELECT status AS v FROM public.crm_message_sends WHERE id = $1`, [sends[0].send_id])).toBe('sent');
  });

  it('a withdrawal between queueing and sending blocks the send, and every later one', async () => {
    const j = await member(S1);
    await setHoldout(j.guest_id, false);
    expect(await queue(j.guest_id)).toBe('queued');
    const w = await sys<{ changed: boolean }>(`SELECT public.crm_withdraw($1, 'whatsapp', 'marketing', 'unsubscribe_link') AS r`, [j.guest_token]);
    expect(w.changed).toBe(true);
    expect((await claim()).filter((s) => s.body.includes('nova kafa'))).toEqual([]);
    expect(await scalar(`SELECT blocked_reason AS v FROM public.crm_message_sends WHERE template = 'campaign'`)).toBe('withdrawn');
    expect(await queue(j.guest_id)).toBe('blocked');
    // The unsubscribe link also suppresses the number on that channel (hashed).
    expect(await scalar(`SELECT reason AS v FROM public.crm_suppressions WHERE channel = 'whatsapp'`)).toBe('unsubscribed');
  });

  it('STOP on WhatsApp withdraws every WhatsApp consent of that number and suppresses it', async () => {
    const j = await member(S1);
    await setHoldout(j.guest_id, false);
    const r = await sys<{ withdrawn: number }>(`SELECT public.crm_inbound_stop($1, '38761000999') AS r`, ['+38761000020']);
    expect(r.withdrawn).toBe(2);
    const c = await sys<Record<string, Record<string, boolean>>>(`SELECT public.crm_consent_map($1) AS r`, [j.guest_id]);
    expect(c.whatsapp).toEqual({ marketing: false, loyalty_service: false });
    expect(await queue(j.guest_id)).toBe('blocked');
    expect(await scalar(`SELECT method AS v FROM public.crm_consent_events ORDER BY occurred_at DESC LIMIT 1`)).toBe('stop_reply');
  });

  it('holdout guests are recorded in the control arm and never sent a campaign', async () => {
    const j = await member(S1);
    await setHoldout(j.guest_id, true);
    const c = await as<{ campaign_id: string }>(MANAGER, `SELECT public.admin_crm_save_campaign($1::jsonb, $2) AS r`,
      [JSON.stringify({ type: 'one_off', name: 'Nova kafa', channel: 'whatsapp', segment: { preset: 'all' }, template: { body_bs: 'Nova kafa!' } }), key()]);
    const q = await as<{ queued: number; holdout: number; blocked: number }>(MANAGER, `SELECT public.admin_crm_queue_campaign($1, $2) AS r`, [c.campaign_id, key()]);
    expect(q).toEqual({ queued: 0, holdout: 1, blocked: 0 });
    expect((await claim()).filter((s) => s.body.includes('Nova kafa'))).toEqual([]);
    const report = await as<{ holdout: { guests: number }; treated: { guests: number }; small_sample: boolean }>(MANAGER,
      `SELECT public.admin_crm_campaign_report($1) AS r`, [c.campaign_id]);
    expect(report.holdout.guests).toBe(1);
    expect(report.treated.guests).toBe(0);
    expect(report.small_sample).toBe(true);
  });

  it('marketing waits during quiet hours; automated marketing is capped at one per 28 days', async () => {
    const j = await member(S1);
    await setHoldout(j.guest_id, false);
    await db.exec(`UPDATE public.crm_settings SET quiet_from = '00:00', quiet_to = '23:59:59'`);
    expect(await queue(j.guest_id)).toBe('queued');
    expect((await claim()).filter((s) => s.body.includes('nova kafa'))).toEqual([]);
    expect(await scalar(`SELECT status AS v FROM public.crm_message_sends WHERE template = 'campaign'`)).toBe('queued');
    await db.exec(`UPDATE public.crm_settings SET quiet_from = '00:00', quiet_to = '00:00'`);

    for (const type of ['welcome', 'winback']) {
      await as(MANAGER, `SELECT public.admin_crm_save_campaign($1::jsonb, $2) AS r`,
        [JSON.stringify({ type, channel: 'whatsapp', status: 'active', template: { body_bs: `Poruka ${type}` } }), key()]);
    }
    const ids = await db.query<{ id: string; type: string }>(`SELECT id, type FROM public.crm_campaigns`);
    const welcome = ids.rows.find((r) => r.type === 'welcome')!.id;
    const winback = ids.rows.find((r) => r.type === 'winback')!.id;
    expect(await scalar(`SELECT public.crm_queue_send($1, $2, 'whatsapp', 'marketing', 'welcome', 'Dobro došli') AS v`, [j.guest_id, welcome])).toBe('queued');
    expect(await scalar(`SELECT public.crm_queue_send($1, $2, 'whatsapp', 'marketing', 'winback', 'Fali nam') AS v`, [j.guest_id, winback])).toBe('blocked');
    expect(await scalar(`SELECT blocked_reason AS v FROM public.crm_message_sends WHERE campaign_id = $1`, [winback])).toBe('frequency_cap');
  });

  it('the review ask goes to every consented guest after a visit, whatever they rated', async () => {
    const a = await member(S1);
    await setHoldout(a.guest_id, false);
    await sys(`SELECT public.guest_submit_visit_rating($1, 'tok-1', 1) AS r`, [S1]);
    await payAll(S1);
    await processEvents();
    await db.exec(`SELECT set_config('tirumi.crm_write', 'on', false);
      UPDATE public.crm_visits SET first_paid_at = now() - interval '5 hours';
      SELECT set_config('tirumi.crm_write', '', false);`);
    await as(MANAGER, `SELECT public.admin_crm_save_campaign($1::jsonb, $2) AS r`,
      [JSON.stringify({ type: 'review_ask', channel: 'whatsapp', status: 'active', template: { body_bs: 'Kako je bilo? Ostavite recenziju.' } }), key()]);
    await scalar(`SELECT public.crm_run_automations() AS v`);
    expect(await scalar(`SELECT status AS v FROM public.crm_message_sends WHERE template = 'review_ask' AND guest_id = $1`, [a.guest_id])).toBe('queued');
    // Same words for everyone; the function never reads ratings.
    const fn = await scalar<string>(`SELECT pg_get_functiondef('public.crm_run_automations()'::regprocedure) AS v`);
    expect(fn).not.toMatch(/ratings/);
  });
});

describe('visit rating and the review ask', () => {
  it('answers every rating the same way and alerts the owner on a low one', async () => {
    const low = await sys<Record<string, unknown>>(`SELECT public.guest_submit_visit_rating($1, 'tok-1', 1) AS r`, [S1]);
    const high = await sys<Record<string, unknown>>(`SELECT public.guest_submit_visit_rating($1, 'tok-2', 5) AS r`, [S2]);
    expect(Object.keys(low).sort()).toEqual(Object.keys(high).sort());
    expect(low.review_ask).toBe(true);
    expect(high.review_ask).toBe(true);
    const alerts = await as<{ rating: number; table_number: number }[]>(MANAGER, `SELECT public.admin_crm_alerts() AS r`);
    expect(alerts.map((a) => [a.rating, a.table_number])).toEqual([[1, 1]]);
  });
});

describe('stamps (must-pass: capped per day, reversed on refund)', () => {
  it('a paid check earns one stamp plus the head start; a check below the minimum earns none', async () => {
    const j = await member(S1);
    await payAll(S1);
    expect(await processEvents()).toBeGreaterThan(0);
    expect(await stamps(j.guest_id)).toBe(2); // 1 earned + 1 head start
    await processEvents(); // replaying changes nothing
    expect(await stamps(j.guest_id)).toBe(2);
    expect(await scalar(`SELECT stamp_status AS v FROM public.crm_visits WHERE check_id = $1`, [S1])).toBe('earned');

    await db.exec(`UPDATE public.loyalty_programs SET min_order_minor = 1000`);
    await order(S2, [{ menu_item_id: COFFEE, quantity: 1 }]);
    await sys(`SELECT public.crm_guest_state($1, 'tok-2', $2) AS r`, [S2, j.guest_token]); // the returning phone links S2
    await payAll(S2);
    await processEvents();
    expect(await stamps(j.guest_id)).toBe(2);
    expect(await scalar(`SELECT stamp_status AS v FROM public.crm_visits WHERE check_id = $1`, [S2])).toBe('below_minimum');
  });

  it('only a fully paid check stamps: a partial payment waits', async () => {
    const j = await member(S1);
    await order(S1, [{ menu_item_id: BURGER, quantity: 1 }]);
    await as(WAITER, `SELECT public.record_payment($1, 'cash', 500, 0, NULL, NULL, NULL, $2) AS r`, [S1, key()]);
    await processEvents();
    expect(await stamps(j.guest_id)).toBe(0);
    await payAll(S1);
    await processEvents();
    expect(await stamps(j.guest_id)).toBe(2);
  });

  it('the old waiter button (record_table_payment) emits payment.recorded and stamps the card too', async () => {
    const j = await member(S1);
    const orderId = await order(S2, [{ menu_item_id: BURGER, quantity: 1 }]);
    await sys(`SELECT public.crm_guest_state($1, $2, $3) AS r`, [S2, TOKENS[S2], j.guest_token]);
    await as(WAITER, `SELECT public.record_table_payment($1, 'cash', NULL) AS r`, [orderId]);
    expect(await processEvents()).toBeGreaterThan(0);
    expect(await stamps(j.guest_id)).toBe(2); // 1 earned + 1 head start
    expect(await scalar(`SELECT stamp_status AS v FROM public.crm_visits WHERE check_id = $1`, [S2])).toBe('earned');
  });

  it('at most daily_cap stamps per guest per business day', async () => {
    const j = await member(S1);
    for (const s of [S2, S3]) {
      await order(s, [{ menu_item_id: COFFEE, quantity: 1 }]);
      await sys(`SELECT public.crm_guest_state($1, $2, $3) AS r`, [s, TOKENS[s], j.guest_token]);
    }
    for (const s of [S1, S2, S3]) await payAll(s);
    await processEvents();
    expect(await scalar(`SELECT count(*)::int AS v FROM public.loyalty_stamp_events WHERE kind = 'earned'`)).toBe(2);
    expect(await scalar(`SELECT stamp_status AS v FROM public.crm_visits WHERE check_id = $1`, [S3])).toBe('capped');
    expect(await stamps(j.guest_id)).toBe(3); // 2 earned + head start
  });

  it('a refund that leaves the check below the minimum reverses its stamp', async () => {
    const j = await member(S1);
    const p = await payAll(S1);
    await processEvents();
    expect(await stamps(j.guest_id)).toBe(2);
    await as(MANAGER, `SELECT public.record_refund($1, 300, NULL, 'Cold coffee', $2) AS r`, [p.payment_id, key()]);
    await processEvents();
    expect(await stamps(j.guest_id)).toBe(1);
    expect(await scalar(`SELECT stamp_status AS v FROM public.crm_visits WHERE check_id = $1`, [S1])).toBe('reversed');
    await processEvents();
    expect(await scalar(`SELECT count(*)::int AS v FROM public.loyalty_stamp_events WHERE kind = 'reversed'`)).toBe(1);
  });

  it('a voided payment reverses the stamp too', async () => {
    const j = await member(S1);
    const p = await payAll(S1);
    await processEvents();
    await as(MANAGER, `SELECT public.void_payment($1, 'Wrong table', $2) AS r`, [p.payment_id, key()]);
    await processEvents();
    expect(await stamps(j.guest_id)).toBe(1);
  });

  it('the stamp ledger is append-only', async () => {
    const j = await member(S1);
    await payAll(S1);
    await processEvents();
    await expect(db.query(`UPDATE public.loyalty_stamp_events SET stamps = 5`)).rejects.toThrow(/append-only/);
    await expect(db.query(`DELETE FROM public.loyalty_stamp_events`)).rejects.toThrow(/append-only/);
    void j;
  });
});

describe('rewards and codes through apply_adjustment', () => {
  async function fullCard() {
    const j = await member(S1);
    await db.exec(`SELECT set_config('tirumi.crm_write', 'on', false);
      INSERT INTO public.loyalty_stamp_events(guest_id, venue_id, kind, stamps, reason) VALUES ('${j.guest_id}', '${VENUE}', 'manual', 4, 'test');
      SELECT set_config('tirumi.crm_write', '', false);`);
    await scalar(`SELECT public.crm_issue_rewards($1, $2) AS v`, [j.guest_id, VENUE]);
    return j;
  }

  it('a full card becomes a reward; the waiter redeems its short-lived code once, on the reward item', async () => {
    const j = await fullCard();
    expect(await stamps(j.guest_id)).toBe(0);
    const page = await sys<{ rewards: { id: string }[] }>(`SELECT public.crm_guest_page($1) AS r`, [j.guest_token]);
    expect(page.rewards).toHaveLength(1);
    const code = await sys<{ code: string }>(`SELECT public.crm_reward_code($1, $2) AS r`, [j.guest_token, page.rewards[0].id]);
    expect(code.code).toMatch(/^\d{6}$/);
    await order(S2, [{ menu_item_id: BURGER, quantity: 1 }]);
    await expect(as(WAITER, `SELECT public.crm_redeem_reward($1, $2, $3) AS r`, [S2, code.code, key()])).rejects.toThrow(/Add Kafa to the order first/);
    await order(S2, [{ menu_item_id: COFFEE, quantity: 2 }]);
    const k = key();
    const r = await as<{ amount_minor: number; due_minor: number; adjustment_id: string }>(WAITER, `SELECT public.crm_redeem_reward($1, $2, $3) AS r`, [S2, code.code, k]);
    expect(r.amount_minor).toBe(300);
    expect(r.due_minor).toBe(1500 + 600 - 300);
    const replay = await as<{ replayed: boolean; adjustment_id: string }>(WAITER, `SELECT public.crm_redeem_reward($1, $2, $3) AS r`, [S2, code.code, k]);
    expect(replay.replayed).toBe(true);
    expect(replay.adjustment_id).toBe(r.adjustment_id);
    await expect(as(WAITER, `SELECT public.crm_redeem_reward($1, $2, $3) AS r`, [S2, code.code, key()])).rejects.toThrow(/already used/);
    // E's ledger: one adjustment, its event and its audit row; crm_ctx is closed again.
    expect(await scalar(`SELECT count(*)::int AS v FROM public.check_adjustments WHERE kind = 'loyalty_reward'`)).toBe(1);
    expect(await scalar(`SELECT count(*)::int AS v FROM public.domain_events WHERE type = 'adjustment.applied'`)).toBe(1);
    expect(await scalar(`SELECT count(*)::int AS v FROM public.audit_log WHERE action IN ('adjustment.applied', 'reward.redeemed')`)).toBe(2);
    expect(await scalar(`SELECT current_setting('tirumi.crm_ctx', true) AS v`)).not.toBe('on');
  });

  it('a reward code expires after ten minutes', async () => {
    const j = await fullCard();
    const page = await sys<{ rewards: { id: string }[] }>(`SELECT public.crm_guest_page($1) AS r`, [j.guest_token]);
    const code = await sys<{ code: string }>(`SELECT public.crm_reward_code($1, $2) AS r`, [j.guest_token, page.rewards[0].id]);
    await db.exec(`SELECT set_config('tirumi.crm_write', 'on', false);
      UPDATE public.loyalty_rewards SET code_expires_at = now() - interval '1 minute';
      SELECT set_config('tirumi.crm_write', '', false);`);
    await order(S2, [{ menu_item_id: COFFEE, quantity: 1 }]);
    await expect(as(WAITER, `SELECT public.crm_redeem_reward($1, $2, $3) AS r`, [S2, code.code, key()])).rejects.toThrow(/run out/);
  });

  it('discount codes: percent and amount, once per check, max uses, replay, conflict, wrong venue', async () => {
    await as(MANAGER, `SELECT public.admin_crm_save_code($1::jsonb, $2) AS r`,
      [JSON.stringify({ code: 'jesen10', kind: 'percent', value: 1000, max_uses: 2, min_order_minor: 500, is_active: true }), key()]);
    await order(S1, [{ menu_item_id: BURGER, quantity: 1 }]);
    const k = key();
    const r = await as<{ amount_minor: number; label: string }>(WAITER, `SELECT public.crm_redeem_code($1, 'JESEN10', $2) AS r`, [S1, k]);
    expect(r.amount_minor).toBe(150);
    expect(r.label).toBe('JESEN10');
    expect((await as<{ replayed: boolean }>(WAITER, `SELECT public.crm_redeem_code($1, 'JESEN10', $2) AS r`, [S1, k])).replayed).toBe(true);
    await expect(as(WAITER, `SELECT public.crm_redeem_code($1, 'OTHER', $2) AS r`, [S1, k])).rejects.toThrow(/idempotency_conflict/);
    await expect(as(WAITER, `SELECT public.crm_redeem_code($1, 'jesen10', $2) AS r`, [S1, key()])).rejects.toThrow(/already on the bill/);
    // The guest can type it on their own tab too.
    await order(S2, [{ menu_item_id: BURGER, quantity: 1 }]);
    const g = await sys<{ amount_minor: number }>(`SELECT public.crm_guest_redeem_code($1, 'tok-2', 'jesen10', $2) AS r`, [S2, key()]);
    expect(g.amount_minor).toBe(150);
    await order(S3, [{ menu_item_id: BURGER, quantity: 1 }]);
    await expect(as(WAITER, `SELECT public.crm_redeem_code($1, 'jesen10', $2) AS r`, [S3, key()])).rejects.toThrow(/used up/);
    await order(S4, [{ menu_item_id: COFFEE, quantity: 1 }]);
    await expect(as(WAITER, `SELECT public.crm_redeem_code($1, 'unknown', $2) AS r`, [S4, key()])).rejects.toThrow(/Unknown code/);
    await expect(as(STRANGER, `SELECT public.crm_redeem_code($1, 'jesen10', $2) AS r`, [S4, key()])).rejects.toThrow(/do not work at this restaurant/);
    expect(await scalar(`SELECT count(*)::int AS v FROM public.discount_code_uses`)).toBe(2);
    expect(await scalar(`SELECT count(*)::int AS v FROM public.domain_events WHERE type = 'adjustment.applied'`)).toBe(2);
  });

  it('codes are refused when the restaurant has them switched off', async () => {
    await db.exec(`UPDATE public.venue_features SET enabled = false WHERE feature = 'discount_codes'`);
    await order(S1, [{ menu_item_id: BURGER, quantity: 1 }]);
    await expect(as(WAITER, `SELECT public.crm_redeem_code($1, 'x10', $2) AS r`, [S1, key()])).rejects.toThrow(/does not take codes/);
  });
});

describe('the guest page and erasure (must-pass: only the hashed suppression and minimal proof remain)', () => {
  it('see, correct and export, only from a confirmed phone', async () => {
    const j = await member(S1);
    const page = await sys<{ verified: boolean; guest: { phone: string; first_name: string }; consents: Record<string, Record<string, boolean>> }>(
      `SELECT public.crm_guest_page($1) AS r`, [j.guest_token]);
    expect(page.verified).toBe(true);
    expect(page.guest.phone).toBe(PHONE);
    expect(page.consents.whatsapp.marketing).toBe(true);
    const upd = await sys<{ guest: { first_name: string; birthday_md: string } }>(`SELECT public.crm_guest_update($1, $2::jsonb) AS r`,
      [j.guest_token, JSON.stringify({ first_name: 'Amina H.', birthday_md: '04-23' })]);
    expect(upd.guest).toMatchObject({ first_name: 'Amina H.', birthday_md: '04-23' });
    await expect(sys(`SELECT public.crm_guest_update($1, $2::jsonb) AS r`, [j.guest_token, JSON.stringify({ birthday_md: '13-40' })]))
      .rejects.toThrow(/month and day/);
    const exp = await sys<{ contacts: { value: string }[]; consents: { text: string }[] }>(`SELECT public.crm_guest_export($1) AS r`, [j.guest_token]);
    expect(exp.contacts.map((c) => c.value)).toContain(PHONE);
    expect(exp.consents.some((c) => c.text.includes('16'))).toBe(true);
    expect(await scalar(`SELECT count(*)::int AS v FROM public.crm_data_requests WHERE done_at IS NOT NULL`)).toBe(2);
    expect(await scalar(`SELECT count(*)::int AS v FROM public.audit_log WHERE action = 'guest.exported'`)).toBe(1);

    await order(S2, [{ menu_item_id: COFFEE, quantity: 1 }]);
    const unverified = await join(S2);
    expect((await sys<{ verified: boolean; guest?: unknown }>(`SELECT public.crm_guest_page($1) AS r`, [unverified.guest_token])).guest).toBeUndefined();
    await expect(sys(`SELECT public.crm_guest_export($1) AS r`, [unverified.guest_token])).rejects.toThrow(/Confirm your number/);
  });

  it('erasure: no number or name anywhere, consent proof without the session link, hashed suppression; never messaged again', async () => {
    const j = await member(S1);
    await payAll(S1);
    await processEvents();
    const r = await sys<{ erased: boolean }>(`SELECT public.crm_guest_delete($1) AS r`, [j.guest_token]);
    expect(r.erased).toBe(true);

    expect(await scalar(`SELECT count(*)::int AS v FROM public.crm_guest_identifiers WHERE guest_id = $1`, [j.guest_id])).toBe(0);
    expect(await scalar(`SELECT row_to_json(g)::text AS v FROM public.crm_guests g WHERE id = $1`, [j.guest_id])).not.toContain('Amina');
    expect(await scalar(`SELECT status AS v FROM public.crm_guests WHERE id = $1`, [j.guest_id])).toBe('anonymised');
    const proof = await db.query<{ session_id: string | null; identifier_hash: string; action: string; method: string }>(
      `SELECT session_id, identifier_hash, action, method FROM public.crm_consent_events WHERE guest_id = $1 ORDER BY occurred_at`, [j.guest_id]);
    expect(proof.rows.length).toBeGreaterThanOrEqual(4);
    expect(proof.rows.every((p) => p.session_id === null && /^[0-9a-f]{64}$/.test(p.identifier_hash))).toBe(true);
    expect(proof.rows.filter((p) => p.method === 'erasure').map((p) => p.action)).toEqual(['withdrawn', 'withdrawn']);
    const supp = await db.query<{ channel: string; identifier_hash: string }>(`SELECT channel, identifier_hash FROM public.crm_suppressions ORDER BY channel`);
    expect(supp.rows.map((s) => s.channel)).toEqual(['sms', 'viber', 'whatsapp']);
    expect(await scalar(`SELECT crm_guest_id AS v FROM public.table_sessions WHERE id = $1`, [S1])).toBeNull();

    // Nowhere in C's tables, the audit log or the event outbox is the number or the name in clear.
    const dump = await scalar<string>(`SELECT concat_ws('|',
      (SELECT string_agg(row_to_json(x)::text, '') FROM public.crm_guests x), (SELECT string_agg(row_to_json(x)::text, '') FROM public.crm_consent_events x),
      (SELECT string_agg(row_to_json(x)::text, '') FROM public.crm_suppressions x), (SELECT string_agg(row_to_json(x)::text, '') FROM public.crm_message_sends x),
      (SELECT string_agg(row_to_json(x)::text, '') FROM public.crm_data_requests x), (SELECT string_agg(row_to_json(x)::text, '') FROM public.crm_visits x),
      (SELECT string_agg(row_to_json(x)::text, '') FROM public.audit_log x), (SELECT string_agg(row_to_json(x)::text, '') FROM public.domain_events x)) AS v`);
    expect(dump).not.toContain('61000020');
    expect(dump).not.toContain('Amina');

    // The same number joining again is a new card, and the suppression still stops marketing.
    await order(S2, [{ menu_item_id: COFFEE, quantity: 1 }]);
    const again = await join(S2);
    expect(again.existing).toBe(false);
    expect((await verify(again.verification.code)).status).toBe('verified');
    // A new explicit yes lifts the earlier "stop"; an erasure suppression is never lifted by a tick.
    await grant(S2, again.guest_token);
    expect(await scalar(`SELECT public.crm_send_gate($1, 'whatsapp', 'marketing', 'campaign', 'one_off') AS v`, [again.guest_id])).toBe('suppressed');
  });

  it('"forget me" on the phone erases the guest card it joined', async () => {
    await order(S1, [{ menu_item_id: COFFEE, quantity: 1 }]);
    const j = await join(S1, PHONE_LOCAL, 'Amina', 'client-abc');
    const r = await sys<{ guest_cards_erased: number }>(`SELECT public.guest_forget_me('client-abc') AS r`);
    expect(r.guest_cards_erased).toBe(1);
    expect(await scalar(`SELECT status AS v FROM public.crm_guests WHERE id = $1`, [j.guest_id])).toBe('anonymised');
  });

  it('retention anonymises a number never confirmed within 7 days', async () => {
    await order(S1, [{ menu_item_id: COFFEE, quantity: 1 }]);
    const j = await join(S1);
    await db.exec(`SELECT set_config('tirumi.crm_write', 'on', false);
      UPDATE public.crm_guest_identifiers SET created_at = now() - interval '8 days' WHERE type = 'phone';
      SELECT set_config('tirumi.crm_write', '', false);`);
    const r = await sys<{ anonymised_unverified: number }>(`SELECT public.crm_retention_run() AS r`);
    expect(r.anonymised_unverified).toBe(1);
    expect(await scalar(`SELECT status AS v FROM public.crm_guests WHERE id = $1`, [j.guest_id])).toBe('anonymised');
    const sched = await sys<{ retention: unknown }>(`SELECT public.run_scheduled_crm() AS r`);
    expect(sched.retention).not.toBeNull();
    expect((await sys<{ retention: unknown }>(`SELECT public.run_scheduled_crm() AS r`)).retention).toBeNull(); // once a day
  });
});

describe('staff views (masked numbers, permissions, wrong venue)', () => {
  it('a waiter without crm.view is refused; with it they see masked numbers only; crm.export unmasks and is audited', async () => {
    const j = await member(S1);
    await expect(as(WAITER, `SELECT public.admin_crm_guests() AS r`)).rejects.toThrow(/crm.view permission/);
    await db.exec(`INSERT INTO public.staff_permissions(venue_id, user_id, permission) VALUES ('${VENUE}', '${WAITER}', 'crm.view')`);
    const list = await as<{ can_export: boolean; rows: { phone_masked: string; phone?: string }[] }>(WAITER, `SELECT public.admin_crm_guests() AS r`);
    expect(list.can_export).toBe(false);
    expect(list.rows[0].phone_masked).toBe('+387 6• ••• •20');
    expect(JSON.stringify(list)).not.toContain('61000020');
    const detail = await as<{ guest: { phone: string | null } }>(WAITER, `SELECT public.admin_crm_guest($1) AS r`, [j.guest_id]);
    expect(detail.guest.phone).toBeNull();
    await expect(as(WAITER, `SELECT public.admin_crm_export_guest($1, $2) AS r`, [j.guest_id, key()])).rejects.toThrow(/crm.export/);
    // The waiter can search by the last digits a guest says out loud.
    expect((await as<{ total: number }>(WAITER, `SELECT public.admin_crm_guests('20') AS r`)).total).toBe(1);
    expect((await as<{ total: number }>(WAITER, `SELECT public.admin_crm_guests('+38761000020') AS r`)).total).toBe(0);

    const full = await as<{ guest: { phone: string } }>(MANAGER, `SELECT public.admin_crm_guest($1) AS r`, [j.guest_id]);
    expect(full.guest.phone).toBe(PHONE);
    await as(MANAGER, `SELECT public.admin_crm_export_guest($1, $2) AS r`, [j.guest_id, key()]);
    const audit = await scalar<string>(`SELECT row_to_json(a)::text AS v FROM public.audit_log a WHERE action = 'guest.exported'`);
    expect(audit).not.toContain('61000020');
  });

  it('the waiter\'s table card shows the member masked, with stamps', async () => {
    const j = await member(S1);
    await payAll(S1);
    const g = await as<{ member: boolean; phone_masked: string; stamps: number; stamps_required: number }>(WAITER,
      `SELECT public.crm_check_guest($1) AS r`, [S1]);
    expect(g).toMatchObject({ member: true, phone_masked: '+387 6• ••• •20', stamps: 2, stamps_required: 4 });
    await expect(as(STRANGER, `SELECT public.crm_check_guest($1) AS r`, [S1])).rejects.toThrow(/do not work at this restaurant/);
    void j;
  });

  it('another restaurant\'s owner sees none of these guests; erasure by staff needs a reason and is audited', async () => {
    const j = await member(S1);
    expect((await as<{ total: number }>(STRANGER, `SELECT public.admin_crm_guests() AS r`)).total).toBe(0);
    await expect(as(STRANGER, `SELECT public.admin_crm_guest($1) AS r`, [j.guest_id])).rejects.toThrow(/not found/);
    await expect(as(STRANGER, `SELECT public.admin_crm_erase_guest($1, 'x', $2) AS r`, [j.guest_id, key()])).rejects.toThrow(/not found/);
    await expect(as(MANAGER, `SELECT public.admin_crm_erase_guest($1, '  ', $2) AS r`, [j.guest_id, key()])).rejects.toThrow(/reason/);
    await as(MANAGER, `SELECT public.admin_crm_erase_guest($1, 'Asked by e-mail', $2) AS r`, [j.guest_id, key()]);
    expect(await scalar(`SELECT reason AS v FROM public.audit_log WHERE action = 'guest.erased'`)).toBe('Asked by e-mail');
  });

  it('manual stamps are admin-only with a reason, and show in the misuse report with fast-card alerts', async () => {
    const j = await member(S1);
    await db.exec(`INSERT INTO public.staff_permissions(venue_id, user_id, permission) VALUES ('${VENUE}', '${WAITER}', 'crm.view')`);
    await expect(as(WAITER, `SELECT public.admin_crm_manual_stamp($1, 1, 'friend', $2) AS r`, [j.guest_id, key()])).rejects.toThrow(/admin permission/);
    await expect(as(MANAGER, `SELECT public.admin_crm_manual_stamp($1, 1, '', $2) AS r`, [j.guest_id, key()])).rejects.toThrow(/reason/);
    for (let i = 0; i < 3; i++) await as(MANAGER, `SELECT public.admin_crm_manual_stamp($1, 1, 'Card lost', $2) AS r`, [j.guest_id, key()]);
    const report = await as<{ staff: { name: string; manual_stamps: number }[]; alerts: { stamp_events_24h: number; guest_label: string }[] }>(
      MANAGER, `SELECT public.admin_crm_misuse(30) AS r`);
    expect(report.staff[0].manual_stamps).toBe(3);
    expect(report.alerts[0].stamp_events_24h).toBe(3);
    expect(report.alerts[0].guest_label).toContain('+387 6• ••• •20');
  });

  it('segments and the overview count what is there', async () => {
    const j = await member(S1);
    await payAll(S1);
    const ov = await as<{ members: number; verified: number; consent: Record<string, number>; member_checks_last_30: number }>(
      MANAGER, `SELECT public.admin_crm_overview() AS r`);
    expect(ov).toMatchObject({ members: 1, verified: 1, member_checks_last_30: 1 });
    expect(ov.consent.whatsapp).toBe(1);
    const prev = await as<{ total: number; reachable: number; holdout: number; no_consent: number }>(MANAGER,
      `SELECT public.admin_crm_segment_preview('{"preset":"new"}'::jsonb, 'email') AS r`);
    expect(prev).toEqual({ total: 1, reachable: 0, holdout: 0, no_consent: 1 });
    expect((await as<{ total: number }>(MANAGER, `SELECT public.admin_crm_guests(NULL, '{"preset":"regular"}'::jsonb) AS r`)).total).toBe(0);
    void j;
  });

  it('returning_guest_stats keeps its old keys and adds the members', async () => {
    await member(S1);
    await payAll(S1);
    await processEvents();
    const s = await as<Record<string, unknown>>(MANAGER, `SELECT public.returning_guest_stats(30) AS r`);
    expect(s).toHaveProperty('returning_pct');
    expect(s).toMatchObject({ members: 1, member_visits: 1 });
  });
});

describe('languages (20261216000100): the guest page in the phone\'s language, the reward\'s name per language', () => {
  type Text = { id: string; version: number; body: string };
  type Page = { texts: { marketing: { whatsapp: Text; email: Text } }; loyalty: { reward_label: string | null }; guest: { language: string } };
  const LANGS = ['en', 'bs', 'ar'] as const;
  const REWARD = { en: 'A free coffee', bs: 'Besplatna kafa', ar: 'قهوة مجانية' };
  const current = async (channel: string, lang: string) =>
    (await db.query<{ id: string; language: string; version: number }>(
      `SELECT (t).id, (t).language, (t).version FROM (SELECT public.crm_current_text($1, $2, 'marketing', $3) AS t) x`, [VENUE, channel, lang])).rows[0];
  const ledger = async () => (await db.query(`SELECT * FROM public.crm_consent_events ORDER BY occurred_at, id`)).rows;
  const saveLabels = (labels: { reward_label: string | null; reward_label_bs: string | null; reward_label_ar: string | null }) =>
    as<Record<string, unknown>>(MANAGER, `SELECT public.admin_crm_save_loyalty($1::jsonb, $2) AS r`, [JSON.stringify({
      stamps_required: 4, head_start: 1, min_order_minor: 300, reward_kind: 'item', reward_item_id: COFFEE, reward_amount_minor: 0,
      daily_cap: 2, reward_valid_days: 30, is_active: true, ...labels }), key()]);
  const stateLabel = async (lang: string) =>
    (await sys<{ loyalty: { reward_label: string } }>(`SELECT public.crm_guest_state($1, 'tok-1', NULL, $2) AS r`, [S1, lang])).loyalty.reward_label;

  it('the owner saves an optional Arabic name; each language reads its own, an empty one falls back to the venue\'s text', async () => {
    const saved = await saveLabels({ reward_label: 'A free coffee', reward_label_bs: 'Besplatna kafa', reward_label_ar: ' قهوة مجانية ' });
    expect(saved).toMatchObject({ reward_label: 'A free coffee', reward_label_bs: 'Besplatna kafa', reward_label_ar: 'قهوة مجانية' });
    expect(await as<Record<string, unknown>>(MANAGER, `SELECT public.admin_crm_loyalty() AS r`)).toMatchObject({ reward_label_ar: 'قهوة مجانية' });
    for (const lang of LANGS) expect(await stateLabel(lang)).toBe(REWARD[lang]);
    await saveLabels({ reward_label: 'A free coffee', reward_label_bs: null, reward_label_ar: '' });
    expect(await stateLabel('ar')).toBe('A free coffee');
    expect(await stateLabel('bs')).toBe('A free coffee');
    await saveLabels({ reward_label: null, reward_label_bs: 'Besplatna kafa', reward_label_ar: null });
    expect(await stateLabel('ar')).toBe('Besplatna kafa');
    expect(await stateLabel('en')).toBe('Besplatna kafa');
  });

  it('crm_guest_page without a language still answers in the card\'s language; with one, every wording is in that language', async () => {
    await saveLabels({ reward_label: REWARD.en, reward_label_bs: REWARD.bs, reward_label_ar: REWARD.ar });
    const j = await member(S1, { marketing: false });   // joined in Bosnian
    const before = await ledger();

    const old = await sys<Page>(`SELECT public.crm_guest_page($1) AS r`, [j.guest_token]);
    expect(old.guest.language).toBe('bs');
    expect(old.texts.marketing.whatsapp.id).toBe((await current('whatsapp', 'bs')).id);
    expect(old.texts.marketing.email.id).toBe((await current('email', 'bs')).id);
    expect(old.loyalty.reward_label).toBe(REWARD.bs);
    // No language, an unknown one or an empty one: the old behaviour.
    for (const odd of [null, 'fr', '']) {
      const p = await sys<Page>(`SELECT public.crm_guest_page($1, $2) AS r`, [j.guest_token, odd]);
      expect(p.texts.marketing.whatsapp.id).toBe(old.texts.marketing.whatsapp.id);
      expect(p.loyalty.reward_label).toBe(REWARD.bs);
    }

    const ids = new Set<string>();
    for (const lang of LANGS) {
      const p = await sys<Page>(`SELECT public.crm_guest_page($1, $2) AS r`, [j.guest_token, lang]);
      for (const channel of ['whatsapp', 'email'] as const) {
        const cur = await current(channel, lang);
        expect(cur.language).toBe(lang);
        expect(p.texts.marketing[channel].id).toBe(cur.id);
        ids.add(p.texts.marketing[channel].id);
      }
      expect(p.loyalty.reward_label).toBe(REWARD[lang]);
      expect(p.guest.language).toBe('bs');   // reading does not change the card's saved language
    }
    expect(ids.size).toBe(6);

    // crm_guest_update answers in the language asked for, else in the card's.
    const upd = await sys<Page>(`SELECT public.crm_guest_update($1, $2::jsonb, 'ar') AS r`, [j.guest_token, JSON.stringify({ first_name: 'Amina' })]);
    expect(upd.texts.marketing.whatsapp.id).toBe((await current('whatsapp', 'ar')).id);
    expect(upd.loyalty.reward_label).toBe(REWARD.ar);
    const updOld = await sys<Page>(`SELECT public.crm_guest_update($1, $2::jsonb) AS r`, [j.guest_token, JSON.stringify({ first_name: 'Amina' })]);
    expect(updOld.texts.marketing.whatsapp.id).toBe((await current('whatsapp', 'bs')).id);
    // Reading the page in any language writes nothing to the consent ledger.
    expect(await ledger()).toEqual(before);
  });

  it('the ledger records the exact wording shown: a Bosnian card ticked on an English page keeps the English text and its version', async () => {
    const j = await member(S1, { marketing: false });
    const shown = (await sys<Page>(`SELECT public.crm_guest_page($1, 'en') AS r`, [j.guest_token])).texts.marketing.whatsapp;
    await sys(`SELECT public.crm_guest_grant($1, 'whatsapp', 'marketing', $2, true) AS r`, [j.guest_token, shown.id]);
    const rows = await db.query<{ text_id: string; language: string; version: number; method: string }>(
      `SELECT e.text_id, t.language, t.version, e.method FROM public.crm_consent_events e JOIN public.crm_consent_texts t ON t.id = e.text_id
        WHERE e.guest_id = $1 AND e.purpose = 'marketing' AND e.action = 'granted'`, [j.guest_id]);
    expect(rows.rows).toEqual([{ text_id: shown.id, language: 'en', version: shown.version, method: 'guest_page' }]);
    // The page in another language shows that same version in the history; the ledger stays append-only.
    const again = await sys<{ consent_history: { text_version: number; action: string; purpose: string }[] }>(
      `SELECT public.crm_guest_page($1, 'ar') AS r`, [j.guest_token]);
    expect(again.consent_history.find((h) => h.purpose === 'marketing')).toMatchObject({ action: 'granted', text_version: shown.version });
    await expect(db.query(`UPDATE public.crm_consent_events SET method = 'edited' WHERE guest_id = $1`, [j.guest_id])).rejects.toThrow();
  });

  it('the new signatures keep the old grants: the guest\'s phone may call them, the page builder stays internal', async () => {
    const can = (role: string, fn: string) => scalar<boolean>(`SELECT has_function_privilege($1, $2, 'EXECUTE') AS v`, [role, fn]);
    expect(await can('anon', 'public.crm_guest_page(text, text)')).toBe(true);
    expect(await can('anon', 'public.crm_guest_update(text, jsonb, text)')).toBe(true);
    expect(await can('anon', 'public.crm_guest_page_json(uuid, uuid, text)')).toBe(false);
    expect(await can('authenticated', 'public.crm_guest_page_json(uuid, uuid, text)')).toBe(false);
    expect(await scalar<number>(`SELECT count(*)::int AS v FROM pg_proc WHERE proname IN ('crm_guest_page', 'crm_guest_update', 'crm_guest_page_json')`)).toBe(3);
  });
});
