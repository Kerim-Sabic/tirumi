/**
 * The lock-screen alert for a ticket that did not print (public.print_failures), without the database.
 *
 * notify-staff (./notify-staff.ts) sends it when the database says a failure needs a person: the waiter of the table
 * (or the waiters on shift), and the admins' phones, get "Ticket for table 5 did not print" with what to do. The words
 * are in English like the other lock-screen alerts; the waiter screen and the kitchen display show the same alert in the
 * device's language (src/features/print-safety/strings.ts).
 *
 * Pure: unit-tested in src/features/print-safety/print-alert.test.ts.
 */

import { ticketClock } from './ticket-layout.ts';

export type PrintFailureKind = 'printer_error' | 'no_printer' | 'no_ack';

/** public.print_failures, with the table session of its order, as notify-staff reads it. */
export interface PrintFailureRow {
  id: string;
  venue_id: string;
  station: string;
  kind: PrintFailureKind | string;
  table_number: number | null;
  order_code: string | null;
  status: string;
  created_at: string;
  table_session_id: string | null;
  /** A take-away order (20261224000200): its guest's name, collection time and whether it is "as soon as possible". */
  is_pickup?: boolean;
  pickup_name?: string | null;
  pickup_at?: string | null;
  pickup_asap?: boolean;
}

/** An alert goes out for a failure written in the last fifteen minutes, once (as every other alert). */
export const PRINT_FAILURE_FRESH_MS = 15 * 60_000;

export type PrintFailureSkip = 'closed' | 'stale';

export function printFailureSkip(row: Pick<PrintFailureRow, 'status' | 'created_at'>, now: number): PrintFailureSkip | null {
  if (row.status !== 'open') return 'closed';
  const at = Date.parse(row.created_at);
  return Number.isFinite(at) && now - at > PRINT_FAILURE_FRESH_MS ? 'stale' : null;
}

const STATION_WORD: Record<string, string> = { kitchen: 'kitchen', bar: 'bar' };

/** What to do, by what went wrong. */
export function printFailureAdvice(kind: string, station: string): string {
  const where = STATION_WORD[station] ?? 'station';
  if (kind === 'no_ack') return `The ${where} printer took it but did not confirm. It may have printed: look before you reprint.`;
  if (kind === 'no_printer') return `The ${where} printer is offline. Reprint when it is back, or cook from the screen.`;
  return `The ${where} printer reported a problem. Reprint it, or mark it handled.`;
}

export interface PrintFailureMessage {
  kind: 'print_failed';
  title: string;
  body: string;
  tag: string;
  url: string;
  venue: string;
  at: string;
}

/** "Pickup order 047 (Amra, 12:30) did not print": the code, then the guest's name and the collection time when there are any. */
export function pickupTitle(row: Pick<PrintFailureRow, 'order_code' | 'pickup_name' | 'pickup_at' | 'pickup_asap'>): string {
  const time = row.pickup_at ? ticketClock(row.pickup_at) : '';
  const detail = [row.pickup_name?.trim() || null, time ? `${row.pickup_asap ? 'ASAP ' : ''}${time}` : null].filter(Boolean).join(', ');
  return `Pickup order${row.order_code ? ` ${row.order_code}` : ''}${detail ? ` (${detail})` : ''} did not print`;
}

export function describePrintFailure(row: PrintFailureRow, ctx: { venueName: string; now?: number }): PrintFailureMessage {
  // No table, or a table number of 0 or less (a take-away order): just the ticket, with its code.
  const table = row.table_number != null && row.table_number > 0 ? ` · Table ${row.table_number}` : '';
  const code = row.order_code ? ` · #${row.order_code}` : '';
  return {
    kind: 'print_failed',
    title: row.is_pickup ? pickupTitle(row) : `Ticket did not print${table}${code}`,
    body: [printFailureAdvice(String(row.kind), row.station), ctx.venueName].filter(Boolean).join(' · '),
    tag: `print_failures:${row.id}`,
    url: '/waiter',
    venue: ctx.venueName,
    at: new Date(ctx.now ?? Date.now()).toISOString(),
  };
}
