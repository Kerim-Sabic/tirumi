/** Test data for the print-safety screens: a state as print_state() returns it. */
import type { FailureInfo, PrinterInfo, PrintState, StationInfo } from './model';

export const NOW = '2026-12-01T12:00:00.000Z';
export const minutesAgo = (n: number) => new Date(Date.parse(NOW) - n * 60_000).toISOString();

export const station = (over: Partial<StationInfo> = {}): StationInfo => ({
  batch_window_seconds: 0, fallback_printer_id: null, ack_timeout_seconds: 90, max_retries: 2,
  has_printer: true, online: true, fallback_online: false, ...over,
});

export const printer = (over: Partial<PrinterInfo> = {}): PrinterInfo => ({
  id: 'p-kitchen', name: 'Kitchen printer', station: 'kitchen', protocol: 'star_cloudprnt', enabled: true, online: true,
  last_seen_at: minutesAgo(0), last_status: null, last_error: null, last_test_printed_at: null, test_requested_at: null,
  waiting: 0, last_success_at: minutesAgo(3), failed_today: 0, ...over,
});

export const failure = (over: Partial<FailureInfo> = {}): FailureInfo => ({
  id: 'f-1', ticket_id: 't-1', order_id: 'o-1', station: 'kitchen', printer: 'Kitchen printer', kind: 'printer_error',
  reason: 'The printer reported 511', table_number: 5, order_code: '047', created_at: minutesAgo(1),
  reprint_requested_at: null, ticket_status: 'failed', is_pickup: false, pickup_name: null, pickup_at: null, pickup_asap: false, ...over,
});

export const state = (over: Partial<PrintState> = {}): PrintState => ({
  now: NOW,
  printers: [printer(), printer({ id: 'p-bar', name: 'Bar printer', station: 'bar' })],
  stations: { kitchen: station(), bar: station() },
  failures: [],
  counts: { failed_today: 0, open: 0, printed_today: 12 },
  ...over,
});
