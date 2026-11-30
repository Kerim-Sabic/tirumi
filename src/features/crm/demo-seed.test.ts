/**
 * @vitest-environment node
 *
 * Casa Demo's guest card (src/demo/seed/phase1/crm.ts), through the demo
 * backend exactly as the app calls it: members with stamps and masked numbers,
 * a reward waiting, the automations and a finished campaign with its holdout,
 * a code that works on a guest's own tab, and a keepAlive that adds nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ACCOUNTS, RESTAURANT, tableQrToken } from '@/demo/brand';
import { keepAlive, seedDemo } from '@/demo/seed';
import { ITEMS } from '@/demo/seed/menu';
import { createDemoSchema } from '@/demo/testing/node-database';
import { DemoBackend } from '@/demo/backend/router';
import type { Identity } from '@/demo/backend/types';
import type { Campaign, CrmOverview, GuestCrmState, GuestList } from './api';

let db: PGlite;
let backend: DemoBackend;
const seededAt = new Date();
const VENUE = { 'x-venue': RESTAURANT.slug };
const GUEST: Identity = { role: 'anon', sub: null, email: null };
const admin = (): Identity => ({ role: 'authenticated', sub: ACCOUNTS.admin.id, email: ACCOUNTS.admin.email });
const rpc = async <T>(name: string, args: Record<string, unknown>, who: Identity) => {
  const { data, error } = await backend.rpc<T>(name, args, who, VENUE);
  if (error) throw Object.assign(new Error(error.message), error);
  return data as T;
};

beforeAll(async () => {
  db = await createDemoSchema();
  await seedDemo(db, seededAt);
  backend = new DemoBackend(db);
}, 240_000);
afterAll(async () => { await db.close(); });

describe('Casa Demo guest card', () => {
  it('the owner sees members with stamps, numbers masked, and the overview adds up', async () => {
    const who = admin();
    const ov = await rpc<CrmOverview>('admin_crm_overview', {}, who);
    expect(ov.members).toBe(8);
    expect(ov.verified).toBe(8);
    expect(ov.features).toEqual({ crm: true, loyalty: true, discount_codes: true, whatsapp: true, email: true });
    expect(ov.rewards_issued).toBeGreaterThanOrEqual(1);
    const list = await rpc<GuestList>('admin_crm_guests', { _search: null, _segment: {}, _limit: 50, _offset: 0 }, who);
    expect(list.total).toBe(8);
    expect(list.rows.every((r) => /^\+387 6• ••• •\d\d$/.test(r.phone_masked ?? ''))).toBe(true);
    expect(list.rows.some((r) => r.stamps > 0 && r.visits > 0)).toBe(true);
  });

  it('has the automations and a finished campaign with delivered, holdout and blocked rows', async () => {
    const campaigns = await rpc<Campaign[]>('admin_crm_campaigns', {}, admin());
    expect(campaigns.map((c) => `${c.type}:${c.status}`).sort()).toEqual(['one_off:done', 'review_ask:active', 'welcome:active', 'winback:paused']);
    const done = campaigns.find((c) => c.type === 'one_off')!;
    expect(done.counts.delivered).toBeGreaterThan(0);
    expect(done.counts.blocked).toBeGreaterThan(0);
    expect(done.counts.delivered + done.counts.holdout + done.counts.blocked).toBe(8);
  });

  it('a guest who just ordered is offered the card, and the demo code works on their tab', async () => {
    // A table nobody sits at in the live floor.
    const { rows: free } = await db.query<{ n: number }>(`SELECT t.table_number AS n FROM public.tables t
      WHERE NOT t.is_takeaway AND NOT EXISTS (SELECT 1 FROM public.table_sessions s WHERE s.table_id = t.id AND s.is_active) ORDER BY t.table_number LIMIT 1`);
    const table = free[0].n;
    const session = await rpc<{ session_id: string; session_token: string }>('guest_start_table_session', {
      _table_number: table, _qr_token: tableQrToken(table), _client_id: `crm-${Date.now()}`, _guest_name: 'Test guest',
    }, GUEST);
    const before = await rpc<GuestCrmState>('crm_guest_state', { _session_id: session.session_id, _token: session.session_token, _guest_token: null, _language: 'bs' }, GUEST);
    expect(before.join_offered).toBe(false);
    // Whatever the clock says (dayparts, the daily menu), one of the dearer dishes can be ordered.
    let ordered = false;
    for (const item of [...ITEMS].sort((x, y) => Number(y.price) - Number(x.price))) {
      try {
        await rpc('guest_place_order', {
          _session_id: session.session_id, _session_token: session.session_token, _guest_name: 'Test guest',
          _payment_method: 'cash', _items: [{ menu_item_id: item.id, quantity: 1 }], _tip: 0,
        }, GUEST);
        ordered = true;
        break;
      } catch { /* not orderable now: try the next */ }
    }
    expect(ordered).toBe(true);
    const after = await rpc<GuestCrmState>('crm_guest_state', { _session_id: session.session_id, _token: session.session_token, _guest_token: null, _language: 'bs' }, GUEST);
    expect(after.join_offered).toBe(true);
    expect(after.loyalty?.reward_label).toBe('Besplatna kafa');
    expect(after.texts.marketing.whatsapp?.body).toContain(RESTAURANT.name);
    const code = await rpc<{ amount_minor: number }>('crm_guest_redeem_code', {
      _session_id: session.session_id, _token: session.session_token, _code: 'jesen10', _idempotency_key: `demo-${Date.now()}`,
    }, GUEST);
    expect(code.amount_minor).toBeGreaterThan(0);
  });

  it('keepAlive adds no second set of members', async () => {
    await keepAlive(db, new Date());
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.crm_guests`);
    expect(rows[0].n).toBe(8);
  });
});
