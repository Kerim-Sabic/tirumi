/**
 * @vitest-environment node
 *
 * The walk-in waitlist (supabase/migrations/20261230000100_waitlist.sql and 20261230000200):
 * the switch (off = no access for guests, staff and the status page), the guest's join and its
 * limits, one guest never seeing or changing another's entry, the staff's calls (call, seat,
 * no-show, remove, move, quote) with their audit and event rows and idempotency, the estimate,
 * the flag on a called party that did not come, the settings, and the 24-hour purge.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { actAs, createTestDatabase } from '../../scripts/db-harness.mjs';
import {
  MANAGER, OTHER_MANAGER, OTHER_VENUE, OTHER_WAITER, VENUE, WAITER,
  as, at, audits, events, key, seedMenuTime, type Db,
} from './d-harness';

let db: Db;

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });

beforeEach(async () => {
  await seedMenuTime(db);
  await db.exec(`
    DELETE FROM public.venue_features;
    TRUNCATE public.waitlist_signals, public.waitlist_entries, public.waitlist_settings CASCADE;
    SELECT set_config('request.headers', '', false);
    UPDATE public.restaurant_settings SET service_open = NULL, service_close = NULL;
    INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'waitlist', true), ('${OTHER_VENUE}', 'waitlist', true);
  `);
  await at(db, '2026-12-04 19:00');
  await header(null);
});

interface GuestView {
  venue_id: string; venue_name: string; status: string; name: string; party_size: number; ahead: number | null; position: number | null;
  estimate_minutes: number | null; call_timeout_minutes: number; joined_at: string; called_at: string | null; replayed?: boolean;
}
interface Row {
  id: string; name: string; party_size: number; note: string | null; source: string; status: string; waited_minutes: number;
  quoted_minutes: number | null; quote_source: string; estimate_minutes: number | null; position: number | null;
  called_minutes: number | null; overdue: boolean;
}
interface Board {
  enabled: boolean; open?: boolean; settings?: Record<string, unknown>; parties: Row[];
  pace?: { basis: string; per_party_minutes: number; avg_table_minutes: number | null; tables: number; checks: number };
}

const header = (venue: string | null) =>
  db.query(`SELECT set_config('request.headers', $1, false)`, [venue ? JSON.stringify({ 'x-venue': venue }) : '']);

let n = 0;
/** A token the way the browser makes one: 64 hex characters. */
const token = () => `${String(n += 1).padStart(8, '0')}${'ab12cd34'.repeat(7)}`;
const device = (d = 'a') => `device-${d}-0123456789abcdef`;

const join = (name: string, party: number, tok = token(), dev = device(tok.slice(0, 8))) =>
  as<GuestView>(db, null, `SELECT public.guest_join_waitlist($1, $2, $3, $4) AS r`, [name, party, dev, tok]);
const status = (tok: string) => as<GuestView>(db, null, `SELECT public.guest_waitlist_status($1) AS r`, [tok]);
const leave = (tok: string) => as<GuestView>(db, null, `SELECT public.guest_leave_waitlist($1) AS r`, [tok]);
const info = () => as<{ enabled: boolean; open: boolean; paused: boolean; full: boolean; max_party_size: number; waiting: number; estimate_minutes: number }>(
  db, null, `SELECT public.guest_get_waitlist() AS r`);

const board = (who: string | null = WAITER) => as<Board>(db, who, `SELECT public.staff_waitlist_board() AS r`);
const add = (who: string | null, name: string, party: number, note: string | null = null, quote: number | null = null, k = key()) =>
  as<{ id: string; status: string; replayed?: boolean }>(db, who, `SELECT public.staff_waitlist_add($1, $2, $3, $4, $5) AS r`, [name, party, note, quote, k]);
const call = (who: string | null, id: string, k = key()) => as<{ status: string; replayed?: boolean }>(db, who, `SELECT public.staff_waitlist_call($1, $2) AS r`, [id, k]);
const seat = (who: string | null, id: string, table: number | null, k = key()) => as<{ status: string }>(db, who, `SELECT public.staff_waitlist_seat($1, $2, $3) AS r`, [id, table, k]);
const noShow = (who: string | null, id: string, k = key()) => as<{ status: string }>(db, who, `SELECT public.staff_waitlist_no_show($1, $2) AS r`, [id, k]);
const remove = (who: string | null, id: string, k = key()) => as<{ status: string }>(db, who, `SELECT public.staff_waitlist_remove($1, $2) AS r`, [id, k]);
const move = (who: string | null, id: string, dir: string, k = key()) => as<{ moved: boolean }>(db, who, `SELECT public.staff_waitlist_move($1, $2, $3) AS r`, [id, dir, k]);
const quote = (who: string | null, id: string, minutes: number | null, k = key()) => as<{ quoted_minutes: number | null }>(db, who, `SELECT public.staff_waitlist_quote($1, $2, $3) AS r`, [id, minutes, k]);
const saveSettings = (who: string | null, s: Record<string, unknown>, k = key()) =>
  as<{ settings: Record<string, number | boolean> }>(db, who, `SELECT public.admin_save_waitlist($1::jsonb, $2) AS r`, [JSON.stringify(s), k]);

const names = (b: Board | null) => (b?.parties ?? []).map((p) => p.name);
const rows = async () => (await db.query<{ id: string; status: string; name: string; sort_key: string }>(
  `SELECT id, status, name, sort_key::text FROM public.waitlist_entries ORDER BY sort_key`)).rows;

describe('the switch', () => {
  it('is off by default: a restaurant with no row has no waitlist for anyone', async () => {
    await db.exec(`DELETE FROM public.venue_features`);
    expect((await info()).data).toEqual({ enabled: false });
    expect((await join('Ana', 2)).error?.message).toBe('Waitlist off');
    expect((await add(WAITER, 'Ana', 2)).error?.message).toBe('Waitlist off');
    expect((await board()).data).toMatchObject({ enabled: false, parties: [] });
  });

  it('lists waitlist on the Features page, off, and switches on and off through admin_set_feature', async () => {
    await db.exec(`DELETE FROM public.venue_features`);
    const list = await as<{ features: { feature: string; enabled: boolean; default_on: boolean }[] }>(db, MANAGER, `SELECT public.admin_get_features() AS r`);
    expect(list.data!.features.find((f) => f.feature === 'waitlist')).toMatchObject({ enabled: false, default_on: false });
    const on = await as<{ enabled: boolean; changed: boolean }>(db, MANAGER, `SELECT public.admin_set_feature('waitlist', true, $1) AS r`, [key()]);
    expect(on.data).toMatchObject({ enabled: true, changed: true });
    expect((await info()).data!.enabled).toBe(true);
  });

  it('switching it off shuts the status page and the guest\'s leave too, and brings the queue back when switched on again', async () => {
    const tok = token();
    expect((await join('Ana', 2, tok)).error).toBeNull();
    await db.exec(`UPDATE public.venue_features SET enabled = false WHERE venue_id = '${VENUE}'`);
    expect((await status(tok)).error?.message).toBe('Waitlist off');
    expect((await leave(tok)).error?.message).toBe('Waitlist off');
    expect((await call(WAITER, (await rows())[0].id)).error?.message).toBe('Waitlist off');
    await db.exec(`UPDATE public.venue_features SET enabled = true WHERE venue_id = '${VENUE}'`);
    expect((await status(tok)).data).toMatchObject({ status: 'waiting', position: 1 });
  });
});

describe('a guest joins', () => {
  it('gets a place, the venue name and an estimate that says about, and nobody else\'s details', async () => {
    const a = await join('Ana', 2);
    expect(a.error).toBeNull();
    expect(a.data).toMatchObject({ status: 'waiting', name: 'Ana', party_size: 2, ahead: 0, position: 1, replayed: false, venue_id: VENUE });
    expect(a.data!.venue_name).toBeTruthy();
    expect(a.data!.estimate_minutes).toBe(10);
    const b = await join('Bo', 4);
    expect(b.data).toMatchObject({ ahead: 1, position: 2, estimate_minutes: 20 });
    // The view has no key that could carry another party.
    expect(Object.keys(b.data!).sort()).toEqual(['ahead', 'call_timeout_minutes', 'called_at', 'estimate_minutes', 'joined_at', 'name', 'party_size', 'position', 'replayed', 'status', 'venue_id', 'venue_name']);
  });

  it('stores a token\'s SHA-256, never the token, and no phone number or contact column exists', async () => {
    const tok = token();
    await join('Ana', 2, tok);
    const { rows: [e] } = await db.query<{ token_hash: string }>(`SELECT token_hash FROM public.waitlist_entries`);
    expect(e.token_hash).not.toBe(tok);
    expect(e.token_hash).toMatch(/^[0-9a-f]{64}$/);
    const { rows: cols } = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'waitlist_entries'`);
    expect(cols.map((c) => c.column_name).filter((c) => /phone|mail|contact|tel|ip|user_agent/i.test(c))).toEqual([]);
  });

  it('is one entry when the same token comes twice (a lost answer, a double tap)', async () => {
    const tok = token();
    const first = await join('Ana', 2, tok);
    const again = await join('Ana', 2, tok);
    expect(again.data).toMatchObject({ replayed: true, position: 1 });
    expect(first.data!.joined_at).toBe(again.data!.joined_at);
    expect(await rows()).toHaveLength(1);
    expect(await events(db, 'waitlist.joined')).toHaveLength(1);
  });

  it('refuses a name that is empty or longer than 30, strips control characters, and keeps markup as plain text', async () => {
    expect((await join('   ', 2)).error?.message).toBe('Waitlist name required');
    expect((await join('x'.repeat(31), 2)).error?.message).toBe('Waitlist name required');
    expect((await join('A'.repeat(30), 2)).error).toBeNull();
    const odd = await join("<b>Ana\n\tM</b>", 2);
    expect(odd.data!.name).toBe('<b>Ana M</b>');
  });

  it('refuses a party above the venue\'s largest, or below 1, and a token or device that is not valid', async () => {
    const big = await join('Ana', 9);
    expect(big.error).toMatchObject({ message: 'Waitlist party size', detail: '8' });
    expect((await join('Ana', 0)).error?.message).toBe('Waitlist party size');
    expect((await join('Ana', 8)).error).toBeNull();
    expect((await join('Ana', 2, 'not-a-token')).error?.message).toBe('Waitlist token invalid');
    expect((await join('Ana', 2, token(), 'short')).error?.message).toBe('Waitlist device invalid');
  });

  it('lets a device hold one place at a time, and six joins an hour', async () => {
    const dev = device('same');
    const t1 = token();
    expect((await join('Ana', 2, t1, dev)).error).toBeNull();
    expect((await join('Ana again', 2, token(), dev)).error?.message).toBe('Waitlist already waiting');
    await leave(t1);
    for (let i = 0; i < 5; i += 1) {
      const t = token();
      expect((await join('Ana', 2, t, dev)).error).toBeNull();
      await leave(t);
    }
    expect((await join('Ana', 2, token(), dev)).error?.message).toBe('Waitlist rate limited');
    // An hour later the same phone may join again.
    await at(db, '2026-12-04 20:30');
    expect((await join('Ana', 2, token(), dev)).error).toBeNull();
  });

  it('holds a restaurant to 30 guest joins in 10 minutes, whatever the devices', async () => {
    await db.exec(`
      INSERT INTO public.waitlist_entries(venue_id, token_hash, device_hash, name, party_size, source, status, joined_at)
      SELECT '${VENUE}', md5(g::text) || md5(g::text), md5('d' || g::text), 'Guest', 2, 'guest', 'left', public.menu_time_now() - interval '2 minutes'
        FROM generate_series(1, 30) g`);
    expect((await join('Ana', 2)).error?.message).toBe('Waitlist rate limited');
    // Parties added by staff do not count against the guests' limit.
    expect((await add(WAITER, 'Walk-in', 2)).error).toBeNull();
    // Another restaurant is not held to this one's count.
    await header(OTHER_VENUE);
    expect((await join('Ana', 2)).error).toBeNull();
  });

  it('stops at the queue\'s length cap for guests', async () => {
    await saveSettings(MANAGER, { queue_cap: 2 });
    expect((await join('Ana', 2)).error).toBeNull();
    expect((await join('Bo', 2)).error).toBeNull();
    expect((await info()).data).toMatchObject({ full: true });
    expect((await join('Cy', 2)).error?.message).toBe('Waitlist full');
  });

  it('takes guests only while the restaurant is open, unless the setting says always', async () => {
    await db.exec(`UPDATE public.restaurant_settings SET service_open = '08:00', service_close = '18:00'`);
    expect((await info()).data).toMatchObject({ open: false });
    expect((await join('Ana', 2)).error?.message).toBe('Waitlist closed');
    await at(db, '2026-12-04 12:00');
    expect((await join('Ana', 2)).error).toBeNull();
    await at(db, '2026-12-04 19:00');
    await saveSettings(MANAGER, { only_when_open: false });
    expect((await info()).data).toMatchObject({ open: true });
    expect((await join('Bo', 2)).error).toBeNull();
  });

  it('is closed to new guests while staff have paused it, and a waiting guest keeps their place', async () => {
    const tok = token();
    await join('Ana', 2, tok);
    await saveSettings(MANAGER, { paused: true });
    expect((await join('Bo', 2)).error?.message).toBe('Waitlist paused');
    expect((await status(tok)).data).toMatchObject({ status: 'waiting', position: 1 });
  });

  it('writes audit and an event without the name', async () => {
    await join('Ana Secret', 3);
    const [ev] = await events(db, 'waitlist.joined');
    expect(ev.payload).toMatchObject({ party_size: 3, source: 'guest', position: 1 });
    expect(JSON.stringify(ev.payload)).not.toContain('Secret');
    const [au] = await audits(db, 'waitlist.joined');
    expect(au.venue_id).toBe(VENUE);
    expect(JSON.stringify(au.after_state)).not.toContain('Secret');
  });
});

describe('one guest never sees or changes another\'s entry', () => {
  it('opens an entry only with its own token, and says the same for a wrong, a malformed and a purged token', async () => {
    const ta = token();
    const tb = token();
    await join('Ana', 2, ta);
    await join('Bo', 3, tb);
    expect((await status(ta)).data).toMatchObject({ name: 'Ana', position: 1 });
    expect((await status(tb)).data).toMatchObject({ name: 'Bo', position: 2 });
    for (const bad of [token(), 'short', '', 'g'.repeat(64), ta.slice(0, 47)]) {
      const r = await status(bad);
      expect(r.data).toBeNull();
      expect(r.error?.message).toBe('Waitlist entry not found');
    }
    // Leaving with Bo's token touches Bo and nobody else.
    await leave(tb);
    expect((await status(ta)).data).toMatchObject({ status: 'waiting', position: 1 });
    expect((await status(tb)).data).toMatchObject({ status: 'left' });
  });

  it('answers a token the same whichever restaurant the app is showing, and shows nothing of another restaurant by id', async () => {
    const tok = token();
    await join('Ana', 2, tok);
    await header(OTHER_VENUE);
    expect((await status(tok)).data).toMatchObject({ name: 'Ana', venue_id: VENUE });
    // The other restaurant's staff do not see this restaurant's guest.
    expect(names((await board(OTHER_WAITER)).data)).toEqual([]);
    const id = (await rows())[0].id;
    expect((await call(OTHER_WAITER, id)).error?.message).toBe('Waitlist entry not found');
    expect((await seat(OTHER_WAITER, id, null)).error?.message).toBe('Waitlist entry not found');
    expect((await remove(OTHER_WAITER, id)).error?.message).toBe('Waitlist entry not found');
    expect((await quote(OTHER_WAITER, id, 30)).error?.message).toBe('Waitlist entry not found');
  });

  it('cannot be read or written through the tables by a guest or by staff', async () => {
    await join('Ana', 2);
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`SET ROLE ${role}`);
      try {
        await expect(db.query(`SELECT * FROM public.waitlist_entries`)).rejects.toThrow(/permission denied/);
        await expect(db.query(`UPDATE public.waitlist_entries SET status = 'seated'`)).rejects.toThrow(/permission denied/);
        await expect(db.query(`DELETE FROM public.waitlist_entries`)).rejects.toThrow(/permission denied/);
        await expect(db.query(`INSERT INTO public.waitlist_settings(venue_id) VALUES ('${VENUE}')`)).rejects.toThrow(/permission denied|row-level security/);
      } finally { await db.exec('RESET ROLE'); }
    }
    expect(await rows()).toHaveLength(1);
  });

  it('lets a guest listen for a change signal that carries no name, count or id of a party', async () => {
    await join('Ana', 2);
    await db.exec('SET ROLE anon');
    try {
      const { rows: sig } = await db.query<Record<string, unknown>>(`SELECT * FROM public.waitlist_signals`);
      expect(sig).toHaveLength(1);
      expect(Object.keys(sig[0]).sort()).toEqual(['changed_at', 'venue_id']);
    } finally { await db.exec('RESET ROLE'); }
  });
});

describe('the guest\'s status follows the staff', () => {
  it('moves up as parties ahead are seated, flips to called, and ends when seated', async () => {
    const [ta, tb, tc] = [token(), token(), token()];
    await join('Ana', 2, ta); await join('Bo', 2, tb); await join('Cy', 2, tc);
    const [ida, idb] = (await rows()).map((r) => r.id);
    expect((await status(tc)).data).toMatchObject({ position: 3, ahead: 2, estimate_minutes: 30 });
    await seat(WAITER, ida, 7);
    expect((await status(tc)).data).toMatchObject({ position: 2, ahead: 1, estimate_minutes: 20 });
    await call(WAITER, idb);
    // A called party is not "ahead": the party behind moves up and the called one is told it is ready.
    expect((await status(tc)).data).toMatchObject({ position: 1, ahead: 0 });
    const b = (await status(tb)).data!;
    expect(b).toMatchObject({ status: 'called', position: null, estimate_minutes: null, call_timeout_minutes: 10 });
    expect(b.called_at).toBeTruthy();
    await seat(WAITER, idb, null);
    expect((await status(tb)).data).toMatchObject({ status: 'seated' });
    expect((await status(ta)).data).toMatchObject({ status: 'seated' });
  });

  it('lets the guest leave, once, and frees their place', async () => {
    const [ta, tb] = [token(), token()];
    await join('Ana', 2, ta); await join('Bo', 2, tb);
    expect((await leave(ta)).data).toMatchObject({ status: 'left' });
    expect((await leave(ta)).data).toMatchObject({ status: 'left' });
    expect((await status(tb)).data).toMatchObject({ position: 1 });
    expect(await events(db, 'waitlist.left')).toHaveLength(1);
    expect((await events(db, 'waitlist.left'))[0].payload).toMatchObject({ by: 'guest', was: 'waiting' });
    const [au] = await audits(db, 'waitlist.left');
    expect(au.after_state).toMatchObject({ by: 'guest' });
  });

  it('shows a number the staff typed counting down, and "soon" (0) when it is over', async () => {
    const ta = token();
    await join('Ana', 2, ta);
    const id = (await rows())[0].id;
    await quote(WAITER, id, 25);
    expect((await status(ta)).data!.estimate_minutes).toBe(25);
    await at(db, '2026-12-04 19:07');
    expect((await status(ta)).data!.estimate_minutes).toBe(20);
    await at(db, '2026-12-04 19:26');
    expect((await status(ta)).data!.estimate_minutes).toBe(0);
    // Back to the estimate.
    await quote(WAITER, id, null);
    expect((await status(ta)).data!.estimate_minutes).toBe(10);
  });
});

describe('the staff panel', () => {
  it('lists called parties first, then the waiting ones in order, with time waited and the quoted wait', async () => {
    await join('Ana', 2); await join('Bo', 4);
    expect((await add(WAITER, 'Cy', 3, 'High chair')).error).toBeNull();
    await at(db, '2026-12-04 19:12');
    const ids = (await rows()).map((r) => r.id);
    await call(WAITER, ids[1]);
    const b = (await board()).data!;
    expect(b.enabled).toBe(true);
    expect(names(b)).toEqual(['Bo', 'Ana', 'Cy']);
    const [bo, ana, cy] = b.parties;
    expect(bo).toMatchObject({ status: 'called', position: null, called_minutes: 0, overdue: false });
    expect(ana).toMatchObject({ status: 'waiting', position: 1, waited_minutes: 12, quoted_minutes: 10, quote_source: 'auto', source: 'guest' });
    // Cy was quoted 30 min when two parties were waiting ahead; with Bo called, the estimate now is 20.
    expect(cy).toMatchObject({ position: 2, note: 'High chair', source: 'staff', quoted_minutes: 30, quote_source: 'auto', estimate_minutes: 20 });
    expect(b.settings).toMatchObject({ max_party_size: 8, call_timeout_minutes: 10, queue_cap: 40 });
  });

  it('is for staff of the restaurant only: not a guest, not a signed-out caller, not another restaurant', async () => {
    const id = (await add(WAITER, 'Ana', 2)).data!.id;
    expect((await board(null)).error?.message).toMatch(/permission denied|Sign in first/);
    expect((await add(null, 'Ana', 2)).error?.message).toMatch(/permission denied|Sign in first/);
    expect((await call(null, id)).error?.message).toMatch(/permission denied|Sign in first/);
    // A user with no role at all.
    await db.exec(`INSERT INTO auth.users(id, email) VALUES ('99999999-9999-4999-8999-999999999999', 'nobody@example.test')`);
    expect((await board('99999999-9999-4999-8999-999999999999')).error?.message).toBe('You do not work at this restaurant');
    expect((await add('99999999-9999-4999-8999-999999999999', 'Ana', 2)).error?.message).toBe('You do not work at this restaurant');
  });

  it('adds a party with a name, a size and a note, and refuses a bad one', async () => {
    expect((await add(WAITER, '', 2)).error?.message).toBe('Waitlist name required');
    expect((await add(WAITER, 'A'.repeat(31), 2)).error?.message).toBe('Waitlist name required');
    expect((await add(WAITER, 'Ana', 0)).error?.message).toBe('Waitlist party size');
    expect((await add(WAITER, 'Ana', 51)).error?.message).toBe('Waitlist party size');
    expect((await add(WAITER, 'Ana', 2, 'n'.repeat(81))).error?.message).toBe('Waitlist note too long');
    expect((await add(WAITER, 'Ana', 2, null, 241)).error?.message).toBe('Waitlist quote');
    const ok = await add(WAITER, 'Ana', 12, 'Birthday', 45);
    expect(ok.data).toMatchObject({ status: 'waiting' });
    expect((await board()).data!.parties[0]).toMatchObject({ name: 'Ana', party_size: 12, note: 'Birthday', quoted_minutes: 45, quote_source: 'staff', estimate_minutes: 45 });
  });

  it('calls, and calling again starts the timer again', async () => {
    const id = (await add(WAITER, 'Ana', 2)).data!.id;
    expect((await call(WAITER, id)).data).toMatchObject({ status: 'called' });
    await at(db, '2026-12-04 19:06');
    await call(WAITER, id);
    expect((await board()).data!.parties[0]).toMatchObject({ status: 'called', called_minutes: 0 });
    const ev = await events(db, 'waitlist.called');
    expect(ev.map((e) => e.payload.again)).toEqual([false, true]);
  });

  it('flags a called party that has not come within the call time, and keeps it in the list', async () => {
    const id = (await add(WAITER, 'Ana', 2)).data!.id;
    await call(WAITER, id);
    await at(db, '2026-12-04 19:09');
    expect((await board()).data!.parties[0]).toMatchObject({ overdue: false, called_minutes: 9 });
    await at(db, '2026-12-04 19:10');
    expect((await board()).data!.parties[0]).toMatchObject({ status: 'called', overdue: true, called_minutes: 10 });
    await at(db, '2026-12-04 21:00');
    expect((await board()).data!.parties[0]).toMatchObject({ status: 'called', overdue: true });
    expect((await rows())[0].status).toBe('called');
    // The call time is the venue's own setting.
    await at(db, '2026-12-04 19:30');
    await saveSettings(MANAGER, { call_timeout_minutes: 60 });
    expect((await board()).data!.parties[0].overdue).toBe(false);
  });

  it('marks a called party no-show, which waiting parties cannot be', async () => {
    const [a, b] = [(await add(WAITER, 'Ana', 2)).data!.id, (await add(WAITER, 'Bo', 2)).data!.id];
    expect((await noShow(WAITER, a)).error?.message).toBe('This party is no longer in the queue');
    await call(WAITER, a);
    expect((await noShow(WAITER, a)).data).toMatchObject({ status: 'no_show' });
    expect(names((await board()).data)).toEqual(['Bo']);
    expect((await call(WAITER, a)).error?.message).toBe('This party is no longer in the queue');
    void b;
  });

  it('seats with the table number staff picked, and refuses a table the restaurant does not have', async () => {
    const id = (await add(WAITER, 'Ana', 2)).data!.id;
    expect((await seat(WAITER, id, 99)).error?.message).toBe('Waitlist table unknown');
    expect((await seat(WAITER, id, 7)).data).toMatchObject({ status: 'seated' });
    const { rows: [r] } = await db.query<{ status: string; table_number: number; ended_at: string }>(`SELECT status, table_number, ended_at::text FROM public.waitlist_entries`);
    expect(r).toMatchObject({ status: 'seated', table_number: 7 });
    expect((await events(db, 'waitlist.seated'))[0].payload).toMatchObject({ table_number: 7, party_size: 2 });
    // Seating touches no table, check or order.
    expect((await db.query(`SELECT 1 FROM public.table_sessions WHERE is_active AND table_id = 'dddddddd-0000-0000-0000-000000000001' AND id <> 'eeeeeeee-0000-0000-0000-000000000001'`)).rows).toHaveLength(0);
  });

  it('removes a party, whoever it was added by', async () => {
    const tok = token();
    await join('Ana', 2, tok);
    const id = (await rows())[0].id;
    expect((await remove(WAITER, id)).data).toMatchObject({ status: 'left' });
    expect((await status(tok)).data).toMatchObject({ status: 'left' });
    expect((await events(db, 'waitlist.left'))[0].payload).toMatchObject({ by: 'staff', was: 'waiting' });
  });

  it('moves a party up and down by swapping with its neighbour, and does nothing at the ends', async () => {
    const ids = [(await add(WAITER, 'Ana', 2)).data!.id, (await add(WAITER, 'Bo', 2)).data!.id, (await add(WAITER, 'Cy', 2)).data!.id];
    expect((await move(WAITER, ids[2], 'up')).data).toMatchObject({ moved: true });
    expect(names((await board()).data)).toEqual(['Ana', 'Cy', 'Bo']);
    expect((await move(WAITER, ids[0], 'down')).data).toMatchObject({ moved: true });
    expect(names((await board()).data)).toEqual(['Cy', 'Ana', 'Bo']);
    expect((await move(WAITER, ids[1], 'down')).data).toMatchObject({ moved: false });
    expect((await move(WAITER, ids[0], 'sideways')).error?.message).toBe('Say up or down');
    // A called party is no longer in the order: it cannot be moved.
    await call(WAITER, ids[0]);
    expect((await move(WAITER, ids[0], 'down')).error?.message).toBe('This party is no longer in the queue');
    expect((await board()).data!.parties.map((p) => p.position)).toEqual([null, 1, 2]);
  });

  it('every write takes an idempotency key: a replay does it once, a key with another request conflicts, none is refused', async () => {
    const k = key();
    const a = await add(WAITER, 'Ana', 2, null, null, k);
    const again = await add(WAITER, 'Ana', 2, null, null, k);
    expect(again.data).toMatchObject({ id: a.data!.id, replayed: true });
    expect(await rows()).toHaveLength(1);
    expect((await add(WAITER, 'Someone else', 5, null, null, k)).error?.message).toBe('idempotency_conflict');

    const id = a.data!.id;
    const kc = key();
    await call(WAITER, id, kc);
    expect((await call(WAITER, id, kc)).data).toMatchObject({ replayed: true });
    expect(await events(db, 'waitlist.called')).toHaveLength(1);
    expect((await call(WAITER, id, kc.slice(0, 3))).error).toBeTruthy();
    for (const fn of [
      `SELECT public.staff_waitlist_seat($1, null, '') AS r`, `SELECT public.staff_waitlist_remove($1, '') AS r`,
      `SELECT public.staff_waitlist_quote($1, 10, '') AS r`, `SELECT public.staff_waitlist_move($1, 'up', '') AS r`,
      `SELECT public.staff_waitlist_call($1, '') AS r`, `SELECT public.staff_waitlist_no_show($1, '') AS r`,
    ]) expect((await as(db, WAITER, fn, [id])).error?.message).toBe('An idempotency key is required');
    expect((await as(db, WAITER, `SELECT public.staff_waitlist_add('X', 2, null, null, '') AS r`)).error?.message).toBe('An idempotency key is required');
  });

  it('writes audit and an event for each step, with the key as correlation, and no name or note anywhere but the entry', async () => {
    const k1 = key(); const k2 = key(); const k3 = key();
    const id = (await add(WAITER, 'Ana Secret', 2, 'Allergic to Secrets', null, k1)).data!.id;
    await call(WAITER, id, k2);
    await seat(WAITER, id, 8, k3);
    const id2 = (await add(WAITER, 'Bo Secret', 2)).data!.id;
    await call(WAITER, id2);
    await noShow(WAITER, id2);
    const id3 = (await add(WAITER, 'Cy Secret', 2)).data!.id;
    await remove(WAITER, id3);

    for (const [type, count] of [['waitlist.joined', 3], ['waitlist.called', 2], ['waitlist.seated', 1], ['waitlist.left', 1], ['waitlist.no_show', 1]] as const) {
      expect((await events(db, type)), type).toHaveLength(count);
    }
    expect((await events(db, 'waitlist.seated'))[0]).toMatchObject({ idempotency_key: k3, venue_id: VENUE });
    expect((await audits(db, 'waitlist.joined')).map((a) => a.correlation_id)[0]).toBe(k1);
    expect((await audits(db, 'waitlist.called'))[0]).toMatchObject({ correlation_id: k2, actor_user_id: WAITER, entity_id: id });
    expect((await audits(db, 'waitlist.seated'))[0].after_state).toMatchObject({ table_number: 8 });
    expect(await audits(db, 'waitlist.no_show')).toHaveLength(1);

    const dump = JSON.stringify([
      (await db.query(`SELECT payload FROM public.domain_events`)).rows,
      (await db.query(`SELECT before_state, after_state, reason, actor_label FROM public.audit_log`)).rows,
      (await db.query(`SELECT response FROM public.idempotency_keys`)).rows,
    ]);
    expect(dump).not.toMatch(/Secret/);
  });
});

describe('the estimate', () => {
  const closed = async (count: number, minutes: number) => {
    // Closed sittings of the past: written with the table's guards off (a session that is over takes no orders).
    await db.exec(`SET session_replication_role = replica`);
    for (let i = 0; i < count; i += 1) {
      const { rows: [s] } = await db.query<{ id: string }>(
        `INSERT INTO public.table_sessions(table_id, token, is_active, guest_name, opened_at, closed_at)
         VALUES ('dddddddd-0000-0000-0000-000000000001', 'hist-${i}-${minutes}', false, 'Guest',
                 public.menu_time_now() - interval '${2 + i} days', public.menu_time_now() - interval '${2 + i} days' + interval '${minutes} minutes')
         RETURNING id`);
      await db.query(`INSERT INTO public.orders(table_session_id, venue_id) VALUES ($1, '${VENUE}')`, [s.id]);
    }
    await db.exec(`SET session_replication_role = origin`);
  };

  it('uses the restaurant\'s own default per party when there is too little history, and says so', async () => {
    const b = (await board()).data!;
    expect(b.pace).toMatchObject({ basis: 'default', per_party_minutes: 10, avg_table_minutes: null, tables: 2 });
    await saveSettings(MANAGER, { minutes_per_party: 12 });
    await join('Ana', 2);
    await join('Bo', 2);
    expect((await board()).data!.parties.map((p) => p.estimate_minutes)).toEqual([15, 25]);
  });

  it('measures the pace from the last 21 days of closed table checks divided by the tables, with at least 8', async () => {
    await closed(7, 60);
    expect((await board()).data!.pace).toMatchObject({ basis: 'default', checks: 7 });
    await closed(1, 60);
    // 8 checks of 60 minutes over 2 tables: a table frees up about every 30 minutes, capped at 30.
    expect((await board()).data!.pace).toMatchObject({ basis: 'history', avg_table_minutes: 60, tables: 2, checks: 8, per_party_minutes: 30 });
    await db.exec(`INSERT INTO public.tables(table_number, venue_id) SELECT g, '${VENUE}' FROM generate_series(10, 19) g`);
    // 12 tables: 60 / 12 = 5 minutes a party.
    expect((await board()).data!.pace).toMatchObject({ basis: 'history', per_party_minutes: 5, tables: 12 });
    await join('Ana', 2); await join('Bo', 2); await join('Cy', 2);
    expect((await board()).data!.parties.map((p) => p.estimate_minutes)).toEqual([5, 10, 15]);
    expect((await info()).data!.estimate_minutes).toBe(20);
  });

  it('ignores checks older than 21 days, take-away checks and sittings under 10 minutes or over 8 hours', async () => {
    await closed(8, 5);
    await closed(8, 600);
    await db.exec(`UPDATE public.table_sessions SET closed_at = closed_at - interval '30 days', opened_at = opened_at - interval '30 days' WHERE token LIKE 'hist-%'`);
    expect((await board()).data!.pace).toMatchObject({ basis: 'default', checks: 0 });
  });

  it('never says an exact time: the guest\'s number is a multiple of 5 and the words are the app\'s', async () => {
    for (let i = 0; i < 7; i += 1) {
      const r = await join(`G${i}`, 2);
      expect(r.data!.estimate_minutes! % 5).toBe(0);
    }
  });
});

describe('settings', () => {
  it('are saved by a manager only, checked, audited, and followed by the guest rules', async () => {
    const g = await as<{ settings: { max_party_size: number }; waiting: number; open_now: boolean; pace: { basis: string } }>(db, MANAGER, `SELECT public.admin_get_waitlist() AS r`);
    expect(g.data).toMatchObject({ settings: { max_party_size: 8, call_timeout_minutes: 10, queue_cap: 40, minutes_per_party: 10, only_when_open: true, paused: false }, waiting: 0, open_now: true });
    expect((await saveSettings(WAITER, { max_party_size: 4 })).error?.message).toBe('Only a manager of this restaurant can change the waitlist');
    expect((await saveSettings(null, { max_party_size: 4 })).error?.message).toMatch(/Sign in first|permission denied/);
    expect((await saveSettings(MANAGER, { max_party_size: 31 })).error?.message).toMatch(/^Check the numbers/);
    expect((await saveSettings(MANAGER, { call_timeout_minutes: 0 })).error?.message).toMatch(/^Check the numbers/);
    expect((await saveSettings(MANAGER, { queue_cap: 'many' })).error?.message).toBe('A number or a switch is not readable');
    // A manager of the other restaurant changes theirs, not this one's.
    await header(OTHER_VENUE);
    await saveSettings(OTHER_MANAGER, { max_party_size: 2 });
    await header(null);
    expect((await join('Ana', 5)).error).toBeNull();

    const k = key();
    const saved = await saveSettings(MANAGER, { max_party_size: 4, call_timeout_minutes: 5 }, k);
    expect(saved.data!.settings).toMatchObject({ max_party_size: 4, call_timeout_minutes: 5, queue_cap: 40 });
    expect((await saveSettings(MANAGER, { max_party_size: 4, call_timeout_minutes: 5 }, k)).data).toMatchObject({ replayed: true });
    expect((await saveSettings(MANAGER, { max_party_size: 6 }, k)).error?.message).toBe('idempotency_conflict');
    expect((await audits(db, 'waitlist.settings_saved')).find((a) => a.correlation_id === k)).toMatchObject({ actor_user_id: MANAGER, venue_id: VENUE });
    expect((await join('Bo', 5)).error?.message).toBe('Waitlist party size');
  });
});

describe('privacy: 24 hours', () => {
  it('deletes entries past 24 hours in every state, on any call into the waitlist, and keeps the younger ones', async () => {
    const t = [token(), token(), token()];
    await join('Ana', 2, t[0]); await join('Bo', 2, t[1]); await join('Cy', 2, t[2]);
    const ids = (await rows()).map((r) => r.id);
    await call(WAITER, ids[1]);
    await seat(WAITER, ids[2], null);
    await db.exec(`UPDATE public.waitlist_entries SET joined_at = public.menu_time_now() - interval '24 hours 1 minute' WHERE id IN ('${ids[0]}', '${ids[1]}', '${ids[2]}')`);
    await db.exec(`UPDATE public.waitlist_entries SET joined_at = public.menu_time_now() - interval '23 hours 59 minutes' WHERE id = '${ids[2]}'`);
    // Past 24 hours a token opens nothing, even before the rows are gone ...
    expect((await status(t[0])).error?.message).toBe('Waitlist entry not found');
    expect((await status(t[1])).error?.message).toBe('Waitlist entry not found');
    expect((await status(t[2])).data).toMatchObject({ status: 'seated' });
    // ... and the next call that succeeds clears them.
    await board();
    expect((await rows()).map((r) => r.name)).toEqual(['Cy']);
  });

  it('is done by the scheduled job too, which is on the schedule list', async () => {
    await join('Ana', 2);
    await db.exec(`UPDATE public.waitlist_entries SET joined_at = public.menu_time_now() - interval '25 hours'`);
    const { rows: [r] } = await db.query<{ n: number }>(`SELECT public.run_scheduled_waitlist_purge() AS n`);
    expect(r.n).toBe(1);
    expect(await rows()).toHaveLength(0);
    // The board clears it too.
    await join('Bo', 2);
    await db.exec(`UPDATE public.waitlist_entries SET joined_at = public.menu_time_now() - interval '30 hours'`);
    expect(names((await board()).data)).toEqual([]);
    expect(await rows()).toHaveLength(0);
  });

  it('keeps no guest data in the audit log or events after the purge: names and notes were never written there', async () => {
    await join('Ana Secret', 2);
    await add(WAITER, 'Bo Secret', 2, 'a note');
    await db.exec(`UPDATE public.waitlist_entries SET joined_at = public.menu_time_now() - interval '25 hours'`);
    await db.query(`SELECT public.waitlist_purge()`);
    const all = JSON.stringify([
      (await db.query(`SELECT * FROM public.domain_events`)).rows, (await db.query(`SELECT * FROM public.audit_log`)).rows,
      (await db.query(`SELECT * FROM public.idempotency_keys`)).rows, (await db.query(`SELECT * FROM public.waitlist_entries`)).rows,
    ]);
    expect(all).not.toMatch(/Secret|a note/);
  });
});

describe('the events the connectors may subscribe to', () => {
  it('lists the five waitlist events, equal to the table\'s constraint', async () => {
    const { rows: [r] } = await db.query<{ types: string[] }>(`SELECT public.connector_event_types() AS types`);
    expect(r.types.filter((t) => t.startsWith('waitlist.'))).toEqual(['waitlist.joined', 'waitlist.called', 'waitlist.seated', 'waitlist.left', 'waitlist.no_show']);
    // Earlier names are still there.
    expect(r.types).toEqual(expect.arrayContaining(['guest.joined', 'print.failed', 'payment.recorded']));
    void actAs;
  });
});
