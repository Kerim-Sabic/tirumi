/**
 * @vitest-environment node
 *
 * The Casa Demo's "The bar printer goes offline" (src/demo/seed/printers.ts), against the demo's real database:
 * the printer goes quiet, a drink's ticket cannot print and raises the alert, and when the printer is plugged back in
 * the ticket prints by itself and the alert closes. This is what a presenter shows, so it is checked end to end.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ACCOUNTS, RESTAURANT } from '@/demo/brand';
import { DemoBackend } from '@/demo/backend/router';
import type { Identity } from '@/demo/backend/types';
import { seedDemo } from '@/demo/seed';
import { OUTAGE_SECONDS, offlineUntil, runPrinters, simulatePrinterOutage } from '@/demo/seed/printers';
import { createDemoSchema } from '@/demo/testing/node-database';
import type { PrintState } from './model';

let db: PGlite;
let backend: DemoBackend;
const seededAt = new Date();
const VENUE = { 'x-venue': RESTAURANT.slug };
const admin: Identity = { role: 'authenticated', sub: ACCOUNTS.admin.id, email: ACCOUNTS.admin.email };

const state = async () => {
  const { data, error } = await backend.rpc<PrintState>('print_state', {}, admin, VENUE);
  if (error) throw new Error(error.message);
  return data as PrintState;
};

beforeAll(async () => {
  db = await createDemoSchema();
  await seedDemo(db, seededAt);
  backend = new DemoBackend(db);
}, 240_000);
afterAll(async () => { await db.close(); });

describe('the demo\'s bar printer outage', () => {
  it('both printers are online to begin with, and nothing needs anybody', async () => {
    await runPrinters(db);
    await runPrinters(db);
    const s = await state();
    expect(s.printers.map((p) => p.online)).toEqual([true, true]);
    expect(s.failures).toEqual([]);
    expect(s.counts.open).toBe(0);
  });

  it('unplugs the bar printer, and a drink\'s ticket waits for it; the kitchen\'s own ticket still prints', async () => {
    const at = new Date();
    const outage = await simulatePrinterOutage(backend, at);
    expect(outage).toMatchObject({ guest: 'Nina' });
    expect(outage?.until.getTime()).toBe(at.getTime() + OUTAGE_SECONDS * 1000);

    await runPrinters(db, at.getTime() + 5_000); // the kitchen printer polls; the bar printer is unplugged and says nothing
    const s = await state();
    const bar = s.printers.find((p) => p.station === 'bar');
    const pass = s.printers.find((p) => p.station === 'kitchen');
    expect(bar).toMatchObject({ online: false });
    expect(pass).toMatchObject({ online: true });
    expect(s.stations.bar).toMatchObject({ has_printer: true, online: false, ack_timeout_seconds: 30 });
    const tickets = await db.query<{ ticket_type: string; status: string }>(
      `SELECT e.ticket_type, e.status FROM public.order_ticket_events e JOIN public.orders o ON o.id = e.order_id
        JOIN public.table_sessions s ON s.id = o.table_session_id JOIN public.tables t ON t.id = s.table_id
       WHERE t.table_number = $1::int AND s.is_active ORDER BY e.ticket_type`, [outage?.table]);
    expect(tickets.rows).toEqual([{ ticket_type: 'bar', status: 'queued' }, { ticket_type: 'kitchen', status: 'printed' }]);
    expect(offlineUntil((await db.query<{ last_status: string }>(`SELECT last_status FROM public.printers WHERE station = 'bar'`)).rows[0].last_status))
      .toBe(outage?.until.getTime());
  });

  it('half a minute on, the drink\'s ticket fails and the alert names the table', async () => {
    await db.query(`UPDATE public.order_ticket_events SET updated_at = now() - interval '40 seconds' WHERE ticket_type = 'bar' AND status = 'queued'`);
    const s = await state();
    expect(s.failures).toHaveLength(1);
    expect(s.failures[0]).toMatchObject({ station: 'bar', kind: 'no_printer', ticket_status: 'failed' });
    expect(s.failures[0].table_number).toBeGreaterThan(0);
    expect(s.counts).toMatchObject({ open: 1, failed_today: 1 });
  });

  it('plugged back in, the bar printer prints the ticket by itself and the alert closes', async () => {
    const later = Date.now() + (OUTAGE_SECONDS + 5) * 1000;
    await runPrinters(db, later);
    const s = await state();
    expect(s.printers.map((p) => p.online)).toEqual([true, true]);
    expect(s.failures).toEqual([]);
    expect(s.counts.open).toBe(0);
    const bar = await db.query<{ status: string }>(`SELECT status FROM public.order_ticket_events WHERE ticket_type = 'bar' ORDER BY updated_at DESC LIMIT 1`);
    expect(bar.rows[0].status).toBe('printed');
    const resolved = await db.query<{ resolved_how: string }>(`SELECT resolved_how FROM public.print_failures WHERE status = 'resolved'`);
    expect(resolved.rows).toEqual([{ resolved_how: 'printed' }]);
  });
});
