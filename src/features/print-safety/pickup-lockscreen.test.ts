/**
 * @vitest-environment node
 *
 * A take-away order that did not print, on the lock screen (supabase/functions/_shared/print-alert.ts and notify-staff's print_failures
 * path): "Pickup order 047 (Amra, 12:30) did not print", to the same people, once.
 */
import { describe, expect, it } from 'vitest';
import { handleNotifyStaff, type NotifyBackend } from '../../../supabase/functions/_shared/notify-staff.ts';
import { describePrintFailure, pickupTitle, type PrintFailureRow } from '../../../supabase/functions/_shared/print-alert.ts';
import type { Vapid } from '../../../supabase/functions/_shared/web-push.ts';
import { newPhone, p256, phoneReads } from '@/test/push-phone';

const L = 'a5000000-0000-4000-8000-000000000001';
const NOW = Date.parse('2026-12-04T11:20:00Z');
const FAIL = '00000000-0000-4000-8000-000000000001';

const row = (over: Partial<PrintFailureRow> = {}): PrintFailureRow => ({
  id: FAIL, venue_id: L, station: 'kitchen', kind: 'printer_error', table_number: 0, order_code: '047', status: 'open',
  created_at: new Date(NOW - 5_000).toISOString(), table_session_id: 's-pickup',
  is_pickup: true, pickup_name: 'Amra', pickup_at: '2026-12-04T11:30:00Z', pickup_asap: false, ...over,
});

describe('the words', () => {
  it('say "Pickup order 047 (Amra, 12:30) did not print", never a table, with what to do', () => {
    const m = describePrintFailure(row(), { venueName: 'Zelena Bašta', now: NOW });
    expect(m.title).toBe('Pickup order 047 (Amra, 12:30) did not print');
    expect(m.body).toContain('Reprint it, or mark it handled');
    expect(m.title).not.toMatch(/table/i);
  });

  it('say ASAP, leave out a name that is gone, and have a bare form', () => {
    expect(describePrintFailure(row({ pickup_asap: true }), { venueName: '' }).title).toBe('Pickup order 047 (Amra, ASAP 12:30) did not print');
    expect(describePrintFailure(row({ pickup_name: null }), { venueName: '' }).title).toBe('Pickup order 047 (12:30) did not print');
    expect(describePrintFailure(row({ order_code: null, pickup_name: null, pickup_at: null }), { venueName: '' }).title).toBe('Pickup order did not print');
    expect(pickupTitle(row())).toBe('Pickup order 047 (Amra, 12:30) did not print');
  });

  it('a table order keeps its own wording', () => {
    expect(describePrintFailure(row({ is_pickup: false, table_number: 7 }), { venueName: '' }).title).toBe('Ticket did not print · Table 7 · #047');
  });
});

describe('who is rung', () => {
  it('the waiters on shift and the admin phones, once, with that title', async () => {
    const amar = await newPhone();
    const sanela = await newPhone();
    const phones = { amar, sanela };
    const sub = (who: 'amar' | 'sanela') => ({
      id: `sub-${who}`, user_id: `u-${who}`, venue_id: L, endpoint: `https://fcm.googleapis.com/fcm/send/${who}-1`,
      keys: { p256dh: phones[who].publicKey, auth: phones[who].auth }, last_seen_at: new Date(NOW).toISOString(),
    });
    const claimed = new Set<string>();
    const backend: NotifyBackend = {
      loadEvent: async () => null,
      claim: async (source, id) => { const k = `${source}:${id}`; if (claimed.has(k)) return false; claimed.add(k); return true; },
      loadPrintFailure: async () => row(),
      loadReservation: async () => null,
      loadReservationAudience: async () => ({ venueName: 'Zelena Bašta', adminUserIds: ['u-sanela'], phones: [sub('sanela')] }),
      forgetAdminPhones: async () => undefined,
      adminPhoneOf: async () => null,
      // The take-away check has no waiter of its own: the waiters on shift are rung.
      loadContext: async () => ({
        session: { id: 's-pickup', venue_id: L, assigned_waiter_id: null, table_number: 0 }, venueName: 'Zelena Bašta',
        waiters: [{ id: 'w-amar', user_id: 'u-amar', venue_id: L, is_active: true }], rota: ['w-amar'], dayStart: '2026-12-04T04:00:00Z',
      }),
      loadPhones: async () => [sub('amar')],
      loadLines: async () => [],
      forgetPhones: async () => undefined,
      userOf: async () => null,
      phoneOf: async () => null,
    };
    const delivered: { who: string; message: Record<string, string> }[] = [];
    const vapid: Vapid = { ...(await p256('ECDSA')), subject: 'mailto:ops@zelenabasta.test' };
    const fetcher = (async (url: string, init: RequestInit) => {
      const who = url.split('/').pop()!.replace(/-\d+$/, '') as 'amar' | 'sanela';
      delivered.push({ who, message: JSON.parse(await phoneReads(new Uint8Array(init.body as ArrayBuffer), phones[who])) });
      return new Response(null, { status: 201 });
    }) as unknown as typeof fetch;
    const call = () => handleNotifyStaff(new Request('https://x.test/notify-staff', { method: 'POST', body: JSON.stringify({ table: 'print_failures', id: FAIL }) }), { backend, vapid, fetcher }, NOW);

    expect((await call()).status).toBe(200);
    expect(delivered.map((d) => d.who).sort()).toEqual(['amar', 'sanela']);
    for (const d of delivered) expect(d.message.title).toBe('Pickup order 047 (Amra, 12:30) did not print');
    delivered.length = 0;
    expect((await call()).body).toEqual({ skipped: 'already_sent' });
    expect(delivered).toHaveLength(0);
  });
});
