/**
 * Stubs for Print safety (src/features/print-safety), on top of the staff fixtures: print_state(), print_reprint(),
 * print_failure_handle() and print_save_station() answer from one small model, so a Reprint or "Mark handled" changes what
 * the next read says, as the database would. Made-up data only.
 */
import type { Page, Route } from '@playwright/test';

const json = (route: Route, body: unknown, status = 200) => route.fulfill({
  status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body),
});

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

export interface StubFailure {
  id: string; ticket_id: string; order_id: string; station: 'kitchen' | 'bar'; printer: string | null;
  kind: 'printer_error' | 'no_printer' | 'no_ack'; reason: string | null; table_number: number | null; order_code: string | null;
  created_at: string; reprint_requested_at: string | null; ticket_status: string;
  /** A take-away order: no table; its guest, collection time and ASAP flag name it. */
  is_pickup?: boolean; pickup_name?: string | null; pickup_at?: string | null; pickup_asap?: boolean;
}

export interface StubPrinter {
  id: string; name: string; station: 'kitchen' | 'bar' | 'all'; protocol: string; enabled: boolean; online: boolean;
  last_seen_at: string | null; last_status: string | null; last_error: string | null; last_test_printed_at: string | null;
  test_requested_at: string | null; waiting: number; last_success_at: string | null; failed_today: number;
}

export interface StubStation {
  batch_window_seconds: number; fallback_printer_id: string | null; ack_timeout_seconds: number; max_retries: number;
  has_printer: boolean; online: boolean; fallback_online: boolean;
}

export interface PrintBoard {
  printers: StubPrinter[];
  stations: { kitchen: StubStation; bar: StubStation };
  failures: StubFailure[];
  failedToday: number;
  printedToday: number;
  /** Every call the screens made: name and arguments. */
  calls: { fn: string; body: Record<string, unknown> }[];
  /** PATCHes of the printers table (the test page request). */
  printerPatches: { url: string; body: Record<string, unknown> }[];
  /** Make a read fail (a bad signal): the screens must keep what they last had. */
  failReads: boolean;
  /** How many times print_state was read, and how many of those were made to fail. */
  reads: number;
  failedReads: number;
}

export const aFailure = (over: Partial<StubFailure> = {}): StubFailure => ({
  id: 'f-1', ticket_id: 't-1', order_id: 'o-1', station: 'kitchen', printer: 'Kitchen printer', kind: 'printer_error',
  reason: 'The printer reported 511 cover open', table_number: 5, order_code: '047', created_at: minutesAgo(1),
  reprint_requested_at: null, ticket_status: 'failed', is_pickup: false, pickup_name: null, pickup_at: null, pickup_asap: false, ...over,
});

export const aPrinter = (over: Partial<StubPrinter> = {}): StubPrinter => ({
  id: 'p-kitchen', name: 'Kitchen printer', station: 'kitchen', protocol: 'star_cloudprnt', enabled: true, online: true,
  last_seen_at: minutesAgo(0), last_status: '200 OK', last_error: null, last_test_printed_at: null, test_requested_at: null,
  waiting: 0, last_success_at: minutesAgo(4), failed_today: 0, ...over,
});

const aStation = (over: Partial<StubStation> = {}): StubStation => ({
  batch_window_seconds: 0, fallback_printer_id: null, ack_timeout_seconds: 90, max_retries: 2,
  has_printer: true, online: true, fallback_online: false, ...over,
});

export function newBoard(over: Partial<PrintBoard> = {}): PrintBoard {
  return {
    printers: [aPrinter(), aPrinter({ id: 'p-bar', name: 'Bar printer', station: 'bar', last_success_at: minutesAgo(9) })],
    stations: { kitchen: aStation(), bar: aStation() },
    failures: [], failedToday: 0, printedToday: 31, calls: [], printerPatches: [], failReads: false, reads: 0, failedReads: 0, ...over,
  };
}

const stateOf = (b: PrintBoard) => ({
  now: new Date().toISOString(),
  printers: b.printers,
  stations: b.stations,
  failures: b.failures,
  counts: { failed_today: Math.max(b.failedToday, b.failures.length), open: b.failures.length, printed_today: b.printedToday },
});

/** Answers the four print-safety calls, and the printers table's test-page PATCH, from `board`. */
export async function installPrintStubs(page: Page, board: PrintBoard) {
  await page.route('**/rest/v1/rpc/print_state**', (route) => {
    board.reads += 1;
    if (!board.failReads) return json(route, stateOf(board));
    board.failedReads += 1;
    return json(route, { message: 'offline' }, 503);
  });

  await page.route('**/rest/v1/rpc/print_reprint**', (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    board.calls.push({ fn: 'print_reprint', body });
    const failure = board.failures.find((f) => f.ticket_id === body._ticket_id);
    if (failure) failure.ticket_status = 'queued';
    return json(route, { requeued: true, state: 'queued', previous_printed_at: null });
  });

  await page.route('**/rest/v1/rpc/print_failure_handle**', (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    board.calls.push({ fn: 'print_failure_handle', body });
    board.failedToday = Math.max(board.failedToday, board.failures.length);
    board.failures = board.failures.filter((f) => f.id !== body._failure_id);
    return json(route, { handled: true, state: 'handled' });
  });

  await page.route('**/rest/v1/rpc/print_save_station**', (route) => {
    const body = route.request().postDataJSON() as { _station: 'kitchen' | 'bar'; _settings: Partial<StubStation> };
    board.calls.push({ fn: 'print_save_station', body: body as unknown as Record<string, unknown> });
    board.stations[body._station] = { ...board.stations[body._station], ...body._settings };
    return json(route, { station: body._station, ...body._settings });
  });

  await page.route('**/rest/v1/printers**', (route) => {
    if (route.request().method() === 'PATCH') {
      board.printerPatches.push({ url: route.request().url(), body: route.request().postDataJSON() as Record<string, unknown> });
      return json(route, []);
    }
    return json(route, []);
  });
}

export const scrollWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);
