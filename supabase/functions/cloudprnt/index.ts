// Cloud printing endpoint for network thermal printers.
//
// A Star CloudPRNT printer (TSP143IV, mC-Print3) or an Epson Server Direct
// Print printer (TM-m30III, TM-T88VII) polls this URL every few seconds and
// prints the kitchen/bar tickets waiting for its station. No tablet, no local
// software, nothing to pair.
//
// Each printer has its own URL, made in Admin → Printing:
//
//   https://<project>.supabase.co/functions/v1/cloudprnt/<poll_token>
//
// The protocol logic lives in ../_shared/cloud-print.ts (unit-tested); the
// ticket layout in ../_shared/ticket-layout.ts (shared with the web app). This
// file only connects them to the database, using the service role and the
// SECURITY DEFINER functions from supabase/migrations — the same
// claim/report queue the tablets use, so a printer and a tablet can never both
// print one ticket. The print_* functions (20261224000100_print_safety.sql) add
// what a printer needs to be safe: a poll is also a look at the whole queue (a
// dead printer cannot report itself), a ticket goes to its own printer or the
// station's fallback, and the orders of a batching window are one job.
//
// Deploy with verify_jwt = false (see supabase/config.toml): a printer cannot
// send a Supabase JWT. The poll token in the path is the credential.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { handleCloudPrint, type CloudPrintBackend, type ClaimedTicket, type CloudPrinter } from "../_shared/cloud-print.ts";
import type { TicketOrder } from "../_shared/ticket-layout.ts";
import { TICKET_ORDER_SELECT, ticketOrderFromRow } from "../_shared/ticket-order.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const rec = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

const rpc = async <T>(fn: string, args: Record<string, unknown>): Promise<T | null> => {
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return (data ?? null) as T | null;
};

const backend: CloudPrintBackend = {
  checkin: (token, protocol, mac, status) =>
    rpc<CloudPrinter>("print_checkin", { _token: token, _protocol: protocol, _mac: mac, _status: status }),

  claim: (token, ticketId) =>
    rpc<ClaimedTicket>("print_claim", { _token: token, _ticket_id: ticketId }),

  report: (token, ticketId, ok, error) =>
    rpc<string>("print_report", { _token: token, _ticket_id: ticketId, _ok: ok, _error: error }),

  testDone: async (token, ok, error) => {
    await rpc("cloud_printer_test_done", { _token: token, _ok: ok, _error: error });
  },

  // Read live at print time rather than from the payload queued with the
  // ticket: a reprint should show the order as it is now, and `*` picks up
  // newer columns (order_items.components) without this file changing. The
  // shared layout turns a combo part made at the printer's station into its
  // own line, the same rule enqueue_order_ticket uses for the payload.
  loadOrder: async (orderId): Promise<TicketOrder | null> => {
    const { data, error } = await admin.from("orders").select(TICKET_ORDER_SELECT).eq("id", orderId).maybeSingle();
    if (error || !data) return null;

    let waiter: string | null = null;
    const waiterId = rec(rec(data).table_sessions).assigned_waiter_id;
    if (typeof waiterId === "string") {
      const { data: w } = await admin.from("waiters").select("display_name").eq("id", waiterId).maybeSingle();
      waiter = typeof w?.display_name === "string" ? w.display_name : null;
    }
    // The shared mapper (../_shared/ticket-order.ts, unit-tested): a take-away order prints PICKUP, its time and the guest's name.
    return ticketOrderFromRow(data, waiter);
  },

  // A combo part's own allergens. order_items.components stores the part's
  // name and station but not its allergens; the shared handler asks for them
  // and bands them on the part's line (ticket-layout.ts, withPartAllergens).
  // Courses (../_shared/ticket-course.ts): which lines the claimed ticket carries.
  ticketPayload: async (ticketId) => {
    const { data, error } = await admin.from("order_ticket_events").select("payload").eq("id", ticketId).maybeSingle();
    if (error) throw new Error(`order_ticket_events: ${error.message}`);
    return data?.payload ?? null;
  },

  partAllergens: async (itemIds) => {
    const { data, error } = await admin.from("menu_items").select("id, allergens").in("id", itemIds);
    if (error) throw new Error(`menu_items: ${error.message}`);
    const out: Record<string, string[] | null> = {};
    for (const row of (Array.isArray(data) ? data : []).map(rec)) {
      if (typeof row.id === "string") out[row.id] = Array.isArray(row.allergens) ? (row.allergens as string[]) : null;
    }
    return out;
  },

  // The printer's own restaurant's header and footer: one restaurant's tickets
  // never carry another's name. With no header set, the restaurant's own name
  // goes on top, so a ticket always says whose it is.
  settings: async (token) => {
    const { data: printer } = await admin.from("printers").select("venue_id").eq("poll_token", token).maybeSingle();
    const venueId = rec(printer).venue_id;
    if (typeof venueId !== "string") return { header: null, footer: null };
    const [{ data }, { data: venue }] = await Promise.all([
      admin.from("restaurant_settings").select("print_header, print_footer").eq("venue_id", venueId).maybeSingle(),
      admin.from("venues").select("name").eq("id", venueId).maybeSingle(),
    ]);
    const row = rec(data);
    const printed = typeof row.print_header === "string" ? row.print_header.trim() : "";
    const venueName = typeof rec(venue).name === "string" ? String(rec(venue).name).trim() : "";
    return {
      header: printed || venueName || null,
      footer: typeof row.print_footer === "string" ? row.print_footer : null,
    };
  },
};

Deno.serve((req) => handleCloudPrint(req, backend));
