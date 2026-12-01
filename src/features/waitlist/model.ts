/**
 * The walk-in waitlist: the shapes its RPCs return
 * (supabase/migrations/20261230000200_waitlist_functions.sql) and the pure helpers the screens
 * share. No React, no client.
 *
 * A guest's place is kept on their own phone as a token the browser makes (hex, 64 characters);
 * the server stores only its SHA-256. The token is in the status link. A second random id
 * (the device) lets the server count one phone's joins; it is hashed there too.
 */
import { storageKey } from '@/lib/pack-storage';

export const WAITLIST_PATH = '/waitlist';
export const WAITLIST_STAFF_PATH = '/waiter/waitlist';
export const WAITLIST_ADMIN_PATH = '/admin/waitlist';
export const waitlistStatusPath = (token: string) => `${WAITLIST_PATH}/${token}`;

export type EntryStatus = 'waiting' | 'called' | 'seated' | 'left' | 'no_show';

/** guest_get_waitlist(): what the join page says. */
export interface WaitlistInfo {
  enabled: boolean;
  venue_id?: string;
  venue_name?: string;
  open?: boolean;
  paused?: boolean;
  full?: boolean;
  max_party_size?: number;
  call_timeout_minutes?: number;
  waiting?: number;
  estimate_minutes?: number;
}

/** The guest's own view of their entry (join answer and status page). Nothing about anyone else. */
export interface WaitlistGuestView {
  venue_id: string;
  venue_name: string;
  status: EntryStatus;
  name: string;
  party_size: number;
  ahead: number | null;
  position: number | null;
  /** Minutes, a multiple of 5; 0 = soon; null once called or ended. */
  estimate_minutes: number | null;
  call_timeout_minutes: number;
  joined_at: string;
  called_at: string | null;
  replayed?: boolean;
}

export interface WaitlistSettings {
  max_party_size: number;
  call_timeout_minutes: number;
  queue_cap: number;
  minutes_per_party: number;
  only_when_open: boolean;
  paused: boolean;
}

export interface WaitlistPace {
  basis: 'history' | 'default';
  per_party_minutes: number;
  avg_table_minutes: number | null;
  tables: number;
  checks: number;
}

/** One party on the staff screen. */
export interface WaitlistParty {
  id: string;
  name: string;
  party_size: number;
  note: string | null;
  source: 'staff' | 'guest';
  status: 'waiting' | 'called';
  joined_at: string;
  waited_minutes: number;
  quoted_minutes: number | null;
  quote_source: 'auto' | 'staff';
  estimate_minutes: number | null;
  position: number | null;
  called_at: string | null;
  called_minutes: number | null;
  overdue: boolean;
}

export interface WaitlistBoard {
  enabled: boolean;
  venue_id: string;
  now?: string;
  open?: boolean;
  settings?: WaitlistSettings;
  pace?: WaitlistPace;
  parties: WaitlistParty[];
}

export interface WaitlistAdmin {
  enabled: boolean;
  venue_id: string;
  venue_slug: string;
  venue_name: string;
  settings: WaitlistSettings;
  open_now: boolean;
  service_open: string | null;
  service_close: string | null;
  pace: WaitlistPace;
  waiting: number;
  called: number;
}

// ------------------------------------------------------------- errors

export type WaitlistErrorKey =
  | 'off' | 'closed' | 'paused' | 'full' | 'err_name' | 'err_party' | 'err_rate' | 'err_already' | 'err_generic';

/** Which sentence a refused join gets; `detail` is the largest party the server named. */
export function waitlistErrorKey(err: unknown): { key: WaitlistErrorKey; detail: string | null } {
  const e = (err ?? {}) as { message?: string; details?: string | null; detail?: string | null };
  const m = e.message ?? '';
  const detail = e.details ?? e.detail ?? null;
  if (m === 'Waitlist off') return { key: 'off', detail };
  if (m === 'Waitlist closed') return { key: 'closed', detail };
  if (m === 'Waitlist paused') return { key: 'paused', detail };
  if (m === 'Waitlist full') return { key: 'full', detail };
  if (m === 'Waitlist name required') return { key: 'err_name', detail };
  if (m === 'Waitlist party size') return { key: 'err_party', detail };
  if (m === 'Waitlist rate limited') return { key: 'err_rate', detail };
  if (m === 'Waitlist already waiting') return { key: 'err_already', detail };
  return { key: 'err_generic', detail };
}

/** The server said "no such entry" (an unknown, purged or malformed token). */
export const isGone = (err: unknown): boolean => {
  const e = (err ?? {}) as { message?: string; code?: string };
  return e.message === 'Waitlist entry not found' || e.code === 'P0002';
};

/** The server said the waitlist is switched off. */
export const isOff = (err: unknown): boolean => ((err ?? {}) as { message?: string }).message === 'Waitlist off';

/** The staff screen's sentence for a refused write. */
export function staffErrorText(err: unknown): string {
  const m = ((err ?? {}) as { message?: string }).message ?? '';
  if (m === 'This party is no longer in the queue') return 'That party is no longer in the queue. The list was refreshed.';
  if (m === 'Waitlist off') return 'The waitlist is switched off.';
  if (m === 'Waitlist name required') return 'Add a name (up to 30 characters).';
  if (m === 'Waitlist party size') return 'Party size must be 1 to 50.';
  if (m === 'Waitlist table unknown') return 'This restaurant has no such table.';
  if (m === 'Waitlist note too long') return 'The note can be 80 characters at most.';
  if (m === 'Waitlist full') return 'The waitlist is full.';
  return m || 'Something went wrong';
}

// ------------------------------------------------------------- the guest's browser

const TOKEN_KEY = storageKey('waitlist-token');
const DEVICE_KEY = storageKey('waitlist-device');

const randomHex = (bytes: number): string => {
  const b = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
};

/** A token for a new place in the queue: 32 random bytes, 64 hex characters. */
export const newWaitlistToken = (): string => randomHex(32);

/** The id this browser keeps so the server can count one phone's joins (made once; hashed on the server). */
export function waitlistDevice(): string {
  try {
    const kept = localStorage.getItem(DEVICE_KEY);
    if (kept && kept.length >= 16) return kept;
    const made = randomHex(16);
    localStorage.setItem(DEVICE_KEY, made);
    return made;
  } catch {
    // Storage blocked: an id for this page view only.
    return randomHex(16);
  }
}

export const rememberWaitlistToken = (token: string): void => {
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* the link still works */ }
};
export const savedWaitlistToken = (): string | null => {
  try {
    const t = localStorage.getItem(TOKEN_KEY);
    return t && /^[0-9a-f]{48,128}$/.test(t) ? t : null;
  } catch { return null; }
};
export const forgetWaitlistToken = (): void => {
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* nothing kept */ }
};

// ------------------------------------------------------------- wording and clocks

/** A name from the guest, as the page shows it: plain text, trimmed, 30 characters at most. */
export const cleanName = (raw: string): string => raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30);

export const PARTY_CHOICES = (max: number): number[] => Array.from({ length: Math.max(1, Math.min(max, 30)) }, (_, i) => i + 1);

/** Minutes between two instants, never below 0 (a clock that is behind shows 0, not -1). */
export const minutesBetween = (from: string | null | undefined, to: Date): number => {
  if (!from) return 0;
  const ms = to.getTime() - new Date(from).getTime();
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 60_000)) : 0;
};

/** "12 min" / "1 h 05 min" for the staff screen. */
export function waitedText(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} h ${String(m).padStart(2, '0')} min`;
}

export const QUOTE_CHOICES = [5, 10, 15, 20, 30, 45, 60, 90] as const;

/** Where the estimate comes from, in one sentence for the staff screen and Admin. */
export function paceExplanation(pace: WaitlistPace | undefined): string {
  if (!pace) return '';
  if (pace.basis === 'history' && pace.avg_table_minutes != null) {
    return `Each party ahead adds about ${pace.per_party_minutes} min: tables stay occupied about ${pace.avg_table_minutes} min on average (${pace.checks} checks in the last 21 days) across ${pace.tables} tables.`;
  }
  return `Each party ahead adds ${pace.per_party_minutes} min, the restaurant's default: there are too few closed checks in the last 21 days (${pace.checks} of 8 needed) to measure it.`;
}
