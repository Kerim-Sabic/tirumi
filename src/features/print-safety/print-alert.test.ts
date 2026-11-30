/**
 * @vitest-environment node
 *
 * The lock-screen alert for a ticket that did not print (supabase/functions/_shared/print-alert.ts and the print_failures path of
 * notify-staff): who is rung, once, and never another restaurant's phones.
 */
import { describe, expect, it } from 'vitest';
import { handleNotifyStaff, type NotifyBackend, type NotifyDeps } from '../../../supabase/functions/_shared/notify-staff.ts';
import { describePrintFailure, printFailureAdvice, printFailureSkip, PRINT_FAILURE_FRESH_MS, type PrintFailureRow } from '../../../supabase/functions/_shared/print-alert.ts';
import type { PushSubscriptionRow } from '../../../supabase/functions/_shared/staff-push.ts';
import type { Vapid } from '../../../supabase/functions/_shared/web-push.ts';
import { newPhone, p256, phoneReads, type TestPhone } from '@/test/push-phone';

const L = 'a5000000-0000-4000-8000-000000000001';
const V = 'a5000000-0000-4000-8000-000000000002';
const NOW = Date.parse('2026-12-01T20:00:00Z');
const just = new Date(NOW - 5_000).toISOString();
const FAIL = '00000000-0000-4000-8000-000000000001';

const row = (over: Partial<PrintFailureRow> = {}): PrintFailureRow => ({
  id: FAIL, venue_id: L, station: 'kitchen', kind: 'printer_error', table_number: 7, order_code: '047', status: 'open', created_at: just, table_session_id: 's-l7', ...over,
});

describe('the words', () => {
  it('names the table and the order, and says what to do for each kind of failure', () => {
    const m = describePrintFailure(row(), { venueName: 'Zelena Bašta', now: NOW });
    expect(m).toMatchObject({ kind: 'print_failed', title: 'Ticket did not print · Table 7 · #047', tag: `print_failures:${FAIL}`, url: '/waiter' });
    expect(m.body).toContain('Reprint it, or mark it handled');
    expect(printFailureAdvice('no_printer', 'bar')).toContain('bar printer is offline');
    expect(printFailureAdvice('no_ack', 'kitchen')).toMatch(/may have printed: look before you reprint/);
    expect(describePrintFailure(row({ table_number: null, order_code: null }), { venueName: '' }).title).toBe('Ticket did not print');
    // A take-away order has no table (table number 0 or less): the code says which ticket it is.
    expect(describePrintFailure(row({ table_number: 0, order_code: '052' }), { venueName: '' }).title).toBe('Ticket did not print · #052');
    expect(describePrintFailure(row({ table_number: -1, order_code: null }), { venueName: '' }).title).toBe('Ticket did not print');
  });

  it('only an open and fresh failure rings', () => {
    expect(printFailureSkip(row(), NOW)).toBeNull();
    expect(printFailureSkip(row({ status: 'handled' }), NOW)).toBe('closed');
    expect(printFailureSkip(row({ status: 'resolved' }), NOW)).toBe('closed');
    expect(printFailureSkip(row({ created_at: new Date(NOW - PRINT_FAILURE_FRESH_MS - 1000).toISOString() }), NOW)).toBe('stale');
  });
});

async function world() {
  const phones: Record<string, TestPhone> = {
    amar: await newPhone(), lejla: await newPhone(), giulia: await newPhone(), sanela: await newPhone(), marco: await newPhone(),
  };
  const sub = (who: string, venue: string): PushSubscriptionRow => ({
    id: `sub-${who}`, user_id: `u-${who}`, venue_id: venue, endpoint: `https://fcm.googleapis.com/fcm/send/${who}-1`,
    keys: { p256dh: phones[who].publicKey, auth: phones[who].auth }, last_seen_at: just,
  });
  const state = {
    failures: { [FAIL]: row(), other: row({ id: 'other', venue_id: V, table_session_id: 's-v4', table_number: 4 }) } as Record<string, PrintFailureRow>,
    claimed: new Set<string>(),
    // Sanela is an admin and also keeps a waiter phone: she is on both lists.
    subscriptions: [sub('amar', L), sub('lejla', L), sub('giulia', V), sub('sanela', L)],
    adminPhones: [sub('sanela', L), sub('marco', V)],
  };
  const backend: NotifyBackend = {
    loadEvent: async () => null,
    claim: async (source, id) => {
      const k = `${source}:${id}`;
      if (state.claimed.has(k)) return false;
      state.claimed.add(k);
      return true;
    },
    loadPrintFailure: async (id) => state.failures[id] ?? null,
    loadReservation: async () => null,
    loadReservationAudience: async (venueId) => ({
      venueName: venueId === L ? 'Zelena Bašta' : 'Stari Mlin',
      adminUserIds: venueId === L ? ['u-sanela'] : ['u-marco'],
      phones: state.adminPhones,
    }),
    forgetAdminPhones: async () => undefined,
    adminPhoneOf: async () => null,
    loadContext: async (venueId, sessionId) => ({
      session: sessionId === 's-l7'
        ? { id: 's-l7', venue_id: L, assigned_waiter_id: 'w-amar', table_number: 7 }
        : { id: 's-v4', venue_id: V, assigned_waiter_id: null, table_number: 4 },
      venueName: venueId === L ? 'Zelena Bašta' : 'Stari Mlin',
      waiters: [
        { id: 'w-amar', user_id: 'u-amar', venue_id: L, is_active: true },
        { id: 'w-lejla', user_id: 'u-lejla', venue_id: L, is_active: true },
        { id: 'w-giulia', user_id: 'u-giulia', venue_id: V, is_active: true },
        { id: 'w-sanela', user_id: 'u-sanela', venue_id: L, is_active: true },
      ],
      rota: ['w-amar', 'w-lejla', 'w-giulia', 'w-sanela'],
      dayStart: '2026-12-01T04:00:00Z',
    }),
    // Careless on purpose: every restaurant's phones, whatever was asked.
    loadPhones: async () => state.subscriptions,
    loadLines: async () => [],
    forgetPhones: async () => undefined,
    userOf: async () => null,
    phoneOf: async () => null,
  };
  return { state, backend, phones };
}

const delivered: { who: string; message: Record<string, string> }[] = [];

async function run(body: unknown, w: Awaited<ReturnType<typeof world>>) {
  delivered.length = 0;
  const vapid: Vapid = { ...(await p256('ECDSA')), subject: 'mailto:ops@zelenabasta.test' };
  const fetcher = (async (url: string, init: RequestInit) => {
    const who = url.split('/').pop()!.replace(/-\d+$/, '');
    delivered.push({ who, message: JSON.parse(await phoneReads(new Uint8Array(init.body as ArrayBuffer), w.phones[who])) });
    return new Response(null, { status: 201 });
  }) as unknown as typeof fetch;
  const deps: NotifyDeps = { backend: w.backend, vapid, fetcher };
  return handleNotifyStaff(new Request('https://x.test/notify-staff', { method: 'POST', body: JSON.stringify(body) }), deps, NOW);
}

describe('who is rung when a ticket does not print', () => {
  it('the waiter of that table and the admins\' phones, once; a phone on both lists is rung once; the other restaurant is not', async () => {
    const w = await world();
    const reply = await run({ table: 'print_failures', id: FAIL }, w);
    expect(reply.status).toBe(200);
    // Table 7 is Amar's, so Lejla (on shift) is not rung. Sanela is on both lists and is rung once.
    const who = delivered.map((d) => d.who).sort();
    expect(who).toEqual(['amar', 'sanela']);
    for (const d of delivered) {
      expect(d.message).toMatchObject({ kind: 'print_failed', title: 'Ticket did not print · Table 7 · #047', url: '/waiter' });
      expect(d.message.body).toContain('Zelena Bašta');
    }
  });

  it('only once: the second call for the same failure rings nobody', async () => {
    const w = await world();
    await run({ table: 'print_failures', id: FAIL }, w);
    const again = await run({ table: 'print_failures', id: FAIL }, w);
    expect(again.body).toEqual({ skipped: 'already_sent' });
    expect(delivered).toHaveLength(0);
  });

  it('nothing for a failure already handled, one that is old, one that is not there, or a call that is not a UUID', async () => {
    const w = await world();
    w.state.failures[FAIL] = row({ status: 'handled' });
    expect((await run({ table: 'print_failures', id: FAIL }, w)).body).toEqual({ skipped: 'closed' });
    w.state.failures[FAIL] = row({ created_at: new Date(NOW - PRINT_FAILURE_FRESH_MS - 5_000).toISOString() });
    expect((await run({ table: 'print_failures', id: FAIL }, w)).body).toEqual({ skipped: 'stale' });
    expect((await run({ table: 'print_failures', id: '00000000-0000-4000-8000-0000000000ff' }, w)).status).toBe(404);
    expect((await run({ table: 'print_failures', id: 'nope' }, w)).status).toBe(400);
    expect(delivered).toHaveLength(0);
  });
});
