/**
 * Print safety: the shapes the server returns (print_state(), 20261224000100_print_safety.sql) and the pure rules the
 * screens apply to them. No React and no network here, so the rules that decide what a cook is told are tested.
 */

export type Station = 'kitchen' | 'bar';
export type PrinterStation = Station | 'all';

/**
 * Why a ticket needs a person.
 *  printer_error: the printer said it did not print.
 *  no_printer: no printer was online; nothing was sent.
 *  no_ack: it was sent and never confirmed: it MAY have printed, so it is never retried by itself.
 */
export type FailureKind = 'printer_error' | 'no_printer' | 'no_ack';

export interface PrinterInfo {
  id: string;
  name: string;
  station: PrinterStation;
  protocol: string | null;
  enabled: boolean;
  online: boolean;
  last_seen_at: string | null;
  last_status: string | null;
  last_error: string | null;
  last_test_printed_at: string | null;
  test_requested_at: string | null;
  waiting: number;
  last_success_at: string | null;
  failed_today: number;
}

export interface StationInfo {
  batch_window_seconds: number;
  fallback_printer_id: string | null;
  ack_timeout_seconds: number;
  max_retries: number;
  /** At least one enabled network printer covers this station. */
  has_printer: boolean;
  /** At least one of them is online. */
  online: boolean;
  fallback_online: boolean;
}

export interface FailureInfo {
  id: string;
  ticket_id: string;
  order_id: string;
  station: Station;
  printer: string | null;
  kind: FailureKind;
  reason: string | null;
  table_number: number | null;
  order_code: string | null;
  created_at: string;
  reprint_requested_at: string | null;
  /** The ticket's own state: 'failed' needs a person; 'queued' or 'claimed' is a reprint on its way. */
  ticket_status: string;
  /** A take-away order (20261224000200): it has no table; its guest's name, collection time and "as soon as possible" say which one. */
  is_pickup?: boolean;
  pickup_name?: string | null;
  pickup_at?: string | null;
  pickup_asap?: boolean;
}

export interface PrintState {
  now: string;
  printers: PrinterInfo[];
  stations: Record<Station, StationInfo>;
  failures: FailureInfo[];
  counts: { failed_today: number; open: number; printed_today: number };
}

export interface StationSettings {
  batch_window_seconds: number;
  fallback_printer_id: string | null;
  ack_timeout_seconds: number;
  max_retries: number;
}

export const STATIONS: readonly Station[] = ['kitchen', 'bar'];

/** Limits the server enforces (print_station_settings), so the form cannot ask for more. */
export const LIMITS = {
  batch_window_seconds: { min: 0, max: 60, step: 5 },
  ack_timeout_seconds: { min: 30, max: 600, step: 30 },
  max_retries: { min: 0, max: 5, step: 1 },
} as const;

/** The restaurant's clock, as a take-away order's collection time is printed ("12:30"). */
const PICKUP_ZONE = 'Europe/Sarajevo';

/** The collection time of a take-away order, "12:30" on the restaurant's clock; '' when there is none. */
export function pickupClock(iso: string | null | undefined): string {
  const t = iso ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: PICKUP_ZONE }).format(t);
}

/**
 * What names a take-away order in an alert: "047 (Amra, 12:30)", or "047 (Amra)", "047", "" when nothing is known.
 * `asapWord` is "ASAP" in the device's language, put before the time of an as-soon-as-possible order.
 */
export function pickupRef(f: Pick<FailureInfo, 'order_code' | 'pickup_name' | 'pickup_at' | 'pickup_asap'>, asapWord: string): string {
  const time = pickupClock(f.pickup_at);
  const detail = [f.pickup_name?.trim() || null, time ? `${f.pickup_asap ? `${asapWord} ` : ''}${time}` : null].filter(Boolean).join(', ');
  return [f.order_code || null, detail ? `(${detail})` : null].filter(Boolean).join(' ');
}

/** A failure that is still waiting for a person, as opposed to a reprint already on its way. */
export const needsPerson = (f: FailureInfo): boolean => f.ticket_status === 'failed';
export const isReprinting = (f: FailureInfo): boolean => f.ticket_status === 'queued' || f.ticket_status === 'claimed';

/** Oldest first: the one that has waited longest is the first a cook must act on. */
export function sortFailures(failures: readonly FailureInfo[]): FailureInfo[] {
  return [...failures].sort((a, b) => {
    const open = Number(needsPerson(b)) - Number(needsPerson(a));
    return open || Date.parse(a.created_at) - Date.parse(b.created_at);
  });
}

/** What the loud alert counts: tickets that need a person, not reprints already on the way. */
export const loudCount = (state: PrintState | undefined): number => (state ? state.failures.filter(needsPerson).length : 0);

/** The ids of the failures that need a person, to tell a NEW one (a sound) from the same ones again. */
export const loudIds = (state: PrintState | undefined): string[] => (state ? state.failures.filter(needsPerson).map((f) => f.id) : []);

export type PrinterHealth = 'online' | 'offline' | 'off' | 'never';

export function printerHealth(p: Pick<PrinterInfo, 'enabled' | 'online' | 'last_seen_at'>): PrinterHealth {
  if (!p.enabled) return 'off';
  if (p.online) return 'online';
  return p.last_seen_at ? 'offline' : 'never';
}

/** Whole minutes since an instant, never negative; null when there is none. */
export function minutesSince(at: string | null | undefined, now: number = Date.now()): number | null {
  if (!at) return null;
  const t = Date.parse(at);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 60_000)) : null;
}

/** A station whose printers are all silent: tickets do not reach paper there, and what happens to them. */
export interface StationNotice {
  station: Station;
  /** The offline printers of the station, by name. */
  printers: string[];
  /** The fallback's name when a fallback is set and online: tickets are going there. */
  fallback: string | null;
}

export function stationNotices(state: PrintState | undefined): StationNotice[] {
  if (!state) return [];
  const out: StationNotice[] = [];
  for (const station of STATIONS) {
    const info = state.stations[station];
    if (!info?.has_printer || info.online) continue;
    const printers = state.printers
      .filter((p) => p.enabled && (p.station === 'all' || p.station === station) && !p.online)
      .map((p) => p.name);
    const fb = info.fallback_online && info.fallback_printer_id
      ? state.printers.find((p) => p.id === info.fallback_printer_id)?.name ?? null
      : null;
    out.push({ station, printers, fallback: fb });
  }
  return out;
}

/** The fallback choices: any enabled printer. (The server refuses another restaurant's, and the engine never sends a ticket back to the printer that just failed it.) */
export const fallbackChoices = (state: PrintState): PrinterInfo[] => state.printers.filter((p) => p.enabled);

/** Is the form different from what is saved? */
export function settingsChanged(saved: StationSettings, draft: StationSettings): boolean {
  return saved.batch_window_seconds !== draft.batch_window_seconds
    || saved.fallback_printer_id !== draft.fallback_printer_id
    || saved.ack_timeout_seconds !== draft.ack_timeout_seconds
    || saved.max_retries !== draft.max_retries;
}

export const settingsOf = (info: StationInfo): StationSettings => ({
  batch_window_seconds: info.batch_window_seconds,
  fallback_printer_id: info.fallback_printer_id,
  ack_timeout_seconds: info.ack_timeout_seconds,
  max_retries: info.max_retries,
});

/** Clamp a number typed into a settings field to what the server accepts. */
export function clampSetting(key: keyof typeof LIMITS, value: number): number {
  const { min, max } = LIMITS[key];
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}
