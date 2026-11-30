/**
 * The demo's two ticket printers (demo mode only).
 *
 * A real one is a box on the kitchen wall that asks the server every few
 * seconds whether there is a ticket for it (supabase/functions/cloudprnt).
 * These do the same through the same database functions — check in, claim
 * the next ticket for their station, report it printed — so Admin → Printing
 * shows them online and every order's ticket goes from "waiting" to
 * "printed" a moment after it is placed, as it would on paper.
 *
 * Print safety (supabase/migrations/20261224000100_print_safety.sql) is shown the same way. The demo control's "The bar
 * printer goes offline" button unplugs the bar printer for a minute and a half and sends a table's drinks order to it: the
 * bar printer is shown offline, the ticket fails as "no printer" after 30 seconds and an alert with Reprint / Mark handled
 * appears on the kitchen display, the waiter screen and the admin, and when the printer is plugged back in the ticket
 * prints by itself and the alert closes. Nothing here is special-cased: the printer simply stops checking in.
 */
import type { DemoBackend } from '../backend/router';
import type { SqlDb } from '../backend/types';
import { RESTAURANT } from '../brand';
import { ITEM } from './menu';
import { seatTable } from './live';
import { TABLE_COUNT } from './restaurant';
import { Random } from './util';

interface Printer { poll_token: string; protocol: string | null; device_mac: string | null; last_status: string | null }

/** How the demo remembers that a printer is unplugged: its status text, with the time it is plugged back in. */
const OFFLINE = 'demo-offline:';

/** How long the bar printer stays unplugged, and how long a ticket waits for it before it counts as failed. */
export const OUTAGE_SECONDS = 100;
export const OUTAGE_ACK_SECONDS = 30;

/** When this printer is plugged back in, from its status text; null when it is not unplugged. */
export function offlineUntil(status: string | null): number | null {
  if (!status?.startsWith(OFFLINE)) return null;
  const at = Date.parse(status.slice(OFFLINE.length));
  return Number.isFinite(at) ? at : null;
}

export async function runPrinters(db: SqlDb, now: number = Date.now()): Promise<void> {
  const { rows } = await db.query<Printer>(
    `SELECT poll_token, protocol, device_mac, last_status FROM public.printers WHERE venue_id = $1::text::uuid AND enabled`, [RESTAURANT.dbId]);
  for (const printer of rows) {
    // Unplugged: it asks for nothing, so it goes quiet and its station's tickets wait. Plugged back in, it checks in as 'online'.
    const until = offlineUntil(printer.last_status);
    if (until !== null && until > now) continue;

    const checkin = await db.query<{ r: { next_ticket_id?: string | null; test_pending?: boolean } | null }>(
      `SELECT public.print_checkin($1::text, $2::text, $3::text, 'online') AS r`, [printer.poll_token, printer.protocol, printer.device_mac]);
    const state = checkin.rows[0]?.r;
    if (!state) continue;
    if (state.test_pending) await db.query(`SELECT public.cloud_printer_test_done($1::text, true)`, [printer.poll_token]);
    // A few tickets per round at most: a printer takes a second or two each.
    for (let i = 0; i < 3; i += 1) {
      const claim = await db.query<{ r: { ticket_id?: string } | null }>(`SELECT public.print_claim($1::text) AS r`, [printer.poll_token]);
      const ticket = claim.rows[0]?.r?.ticket_id;
      if (!ticket) break;
      await db.query(`SELECT public.print_report($1::text, $2::text::uuid, true)`, [printer.poll_token, ticket]);
    }
  }
}

/**
 * The demo control's "The bar printer goes offline": unplug the bar printer for OUTAGE_SECONDS, make sure a table's drinks
 * order is waiting for it, and let the app do what it would do. Returns the table, or null when the room is full or the
 * restaurant has no bar printer.
 */
export async function simulatePrinterOutage(
  backend: DemoBackend, now = new Date(), seconds = OUTAGE_SECONDS,
): Promise<{ table: number; guest: string; until: Date } | null> {
  const { db } = backend;
  const until = new Date(now.getTime() + seconds * 1000);
  const unplugged = await db.query(
    `UPDATE public.printers SET last_status = $2::text, last_seen_at = $3::text::timestamptz
      WHERE venue_id = $1::text::uuid AND enabled AND station = 'bar'`,
    [RESTAURANT.dbId, `${OFFLINE}${until.toISOString()}`, new Date(now.getTime() - 2 * 60_000).toISOString()]);
  if (!unplugged.affectedRows) return null;
  // A short wait in the demo: the alert shows half a minute after the order, not a minute and a half.
  await db.query(
    `INSERT INTO public.print_station_settings(venue_id, station, ack_timeout_seconds) VALUES ($1::text::uuid, 'bar', $2::int)
     ON CONFLICT (venue_id, station) DO UPDATE SET ack_timeout_seconds = LEAST(public.print_station_settings.ack_timeout_seconds, EXCLUDED.ack_timeout_seconds), updated_at = now()`,
    [RESTAURANT.dbId, OUTAGE_ACK_SECONDS]);

  const free = await db.query<{ table_number: number }>(
    `SELECT t.table_number FROM public.tables t
      WHERE t.venue_id = $1::text::uuid AND t.table_number <> $2::int AND t.table_number <= $3::int
        AND NOT EXISTS (SELECT 1 FROM public.table_sessions s WHERE s.table_id = t.id AND s.is_active)
      ORDER BY t.table_number`,
    [RESTAURANT.dbId, RESTAURANT.guestTable, TABLE_COUNT]);
  if (!free.rows.length) return null;
  const rng = new Random(`casa-demo:printer-outage:${now.getTime()}`);
  const table = rng.pick(free.rows).table_number;
  const guest = 'Nina';
  await seatTable(backend, {
    table, guest, covers: 2,
    orders: [{ ago: 0, stage: 'pending', items: [{ id: ITEM.cappuccino, quantity: 2 }, { id: ITEM.casaBurger, quantity: 1 }] }],
  }, rng, now);
  return { table, guest, until };
}
