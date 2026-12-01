/**
 * The offline queue's rules (docs/offline.md). Pure: no React, no network, no storage.
 *
 * An intent is one tap that changes something on the server, kept on the device with the
 * idempotency key made at the tap, until the server has answered it.
 */

export type IntentKind =
  | 'order.place'
  | 'order.open_and_place'
  | 'payment.record'
  | 'line.void'
  | 'adjustment.apply'
  | 'kds.bump'
  | 'order.status'
  | 'alert'
  | 'menu.availability'
  | 'menu.stock';

/**
 * queued   waiting for its turn or for the connection
 * sending  a request is on its way (saved before it leaves: a reload sends it again, same key)
 * done     the server took it, with something staff should read (`notice`); without one it is removed
 * conflict the server refused it; a person decides (`conflict`)
 * failed   the server kept erroring; a person tries again or discards it
 */
export type IntentStatus = 'queued' | 'sending' | 'done' | 'conflict' | 'failed';

/** What an intent is about, so a screen can mark the right table, ticket or dish as waiting. */
export interface IntentScope {
  checkId?: string | null;
  tableId?: string | null;
  tableNumber?: number | null;
  orderId?: string | null;
  itemIds?: string[];
  menuItemId?: string | null;
  alertId?: string | null;
}

export type ConflictCode =
  | 'sold_out' | 'freed' | 'closed' | 'overpay' | 'not_allowed' | 'key_conflict' | 'stale' | 'refused' | 'failed';

export interface Conflict {
  code: ConflictCode;
  /** One sentence for the member of staff. */
  message: string;
  /** Dishes the server refused (sold out). */
  refusedItemIds?: string[];
  /** What the check still owes, when the server said (a payment refused as paying twice). */
  dueMinor?: number | null;
}

export interface Intent<A extends Record<string, unknown> = Record<string, unknown>> {
  /** The idempotency key made at the tap; also the intent's id. */
  id: string;
  /** `venue|user`: only the owner's intents are sent, as that signed-in user. */
  owner: string;
  kind: IntentKind;
  args: A;
  /** What the list of waiting actions says, e.g. "Table 7 · 3 items". */
  label: string;
  scope: IntentScope;
  /** Tap order on this device. */
  seq: number;
  createdAt: number;
  status: IntentStatus;
  attempts: number;
  /** Not sent before this time (backoff). */
  nextAt: number;
  /** Server errors in a row (not dropped connections). */
  serverErrors: number;
  lastError: string | null;
  result: unknown;
  conflict: Conflict | null;
  notice: string | null;
  doneAt: number | null;
}

/** The thrown error a sender passes on: the database's code, its detail and the HTTP status. */
export class RpcError extends Error {
  code: string | null;
  details: string | null;
  status: number | null;
  constructor(message: string, code: string | null = null, details: string | null = null, status: number | null = null) {
    super(message);
    this.name = 'RpcError';
    this.code = code;
    this.details = details;
    this.status = status;
  }
}

export type ErrorClass = 'network' | 'busy' | 'auth' | 'server' | 'refused';

const NETWORK = /Failed to fetch|Load failed|NetworkError|network ?error|ERR_INTERNET|ERR_NETWORK|internet connection appears to be offline|connection (was lost|appears to be offline|refused|reset)|fetch failed|AbortError|timed? ?out|socket hang up/i;
const SERVER = /Internal Server Error|Bad Gateway|Service Unavailable|Gateway Time-?out|upstream|503|502|504/i;

/**
 * What kind of failure an error is:
 *   network  the request did not get an answer: try again later, same key
 *   busy     the same key is still being worked on (idempotency_in_progress): try again shortly
 *   auth     the sign-in expired while offline: try again once it is refreshed
 *   server   the server answered with an error of its own: try again a few times, then ask a person
 *   refused  the server said no (sold out, freed, would pay twice, not allowed): a person decides
 */
export function classifyError(error: unknown): ErrorClass {
  const e = error as { message?: unknown; code?: unknown; status?: unknown; name?: unknown } | null | undefined;
  const message = typeof e?.message === 'string' ? e.message : String(error ?? '');
  const code = typeof e?.code === 'string' ? e.code : '';
  const status = typeof e?.status === 'number' ? e.status : null;
  if (/idempotency_in_progress/.test(message) || code === '55P03') return 'busy';
  if (code === 'PGRST301' || code === 'PGRST303' || /JWT expired|invalid JWT|jwt/i.test(message) || status === 401) return 'auth';
  if (status === 0 || NETWORK.test(message) || (e?.name === 'TypeError' && !code)) return 'network';
  if ((status !== null && status >= 500) || SERVER.test(message)) return 'server';
  return 'refused';
}

/** Ids a refusal names in its DETAIL (D's trigger and staff_place_order: a JSON array). */
export function refusedIds(details: string | null | undefined): string[] {
  if (!details) return [];
  try {
    const ids = JSON.parse(details);
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** "The check owes only 4.00 — …" → 400. */
export function owedFromMessage(message: string): number | null {
  const m = /owes only\s+(-?\d+(?:[.,]\d+)?)/i.exec(message);
  if (!m) return null;
  return Math.round(Number(m[1].replace(',', '.')) * 100);
}

/** The refusal as a conflict staff can read and settle. */
export function conflictFor(intent: Pick<Intent, 'kind' | 'scope'>, error: unknown): Conflict {
  const e = error as { message?: unknown; code?: unknown; details?: unknown } | null | undefined;
  const message = typeof e?.message === 'string' ? e.message : String(error ?? 'Refused');
  const code = typeof e?.code === 'string' ? e.code : '';
  const details = typeof e?.details === 'string' ? e.details : null;
  const table = intent.scope.tableNumber ? `table ${intent.scope.tableNumber}` : 'this table';

  if (/idempotency_conflict/.test(message)) {
    return { code: 'key_conflict', message: 'Changed after it was saved. Discard it and do it again.' };
  }
  if (/^Unavailable:/i.test(message) || (code === 'P0002' && refusedIds(details).length > 0)) {
    const names = message.replace(/^Unavailable:\s*/i, '').trim();
    return { code: 'sold_out', message: `Not sent: ${names || 'a dish'} ${/,/.test(names) ? 'are' : 'is'} sold out.`, refusedItemIds: refusedIds(details) };
  }
  if (/owes only/i.test(message)) {
    const due = owedFromMessage(message);
    return {
      code: 'overpay', dueMinor: due,
      message: `Not recorded: the check owes only ${((due ?? 0) / 100).toFixed(2)} now. Someone else took a payment.`,
    };
  }
  if (/freed|open it again/i.test(message)) {
    return { code: 'freed', message: `Not sent: ${table} was freed.` };
  }
  if (/already closed|check not found|not open/i.test(message)) {
    return { code: 'closed', message: `Not recorded: ${table} is closed.` };
  }
  if (code === '42501' || /not allowed|insufficient|only staff|do not work/i.test(message)) {
    return { code: 'not_allowed', message: 'Not allowed: ask a manager.' };
  }
  return { code: 'refused', message: message.length > 160 ? `${message.slice(0, 157)}…` : message };
}

/** Waits before the next try of a dropped connection: 1, 2, 4, 8, 16, 30 s, then every 60 s, each ±20 %. */
export const BACKOFF_MS: readonly number[] = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000];
export const BACKOFF_MAX_MS = 60_000;

export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = BACKOFF_MS[Math.max(0, attempt - 1)] ?? BACKOFF_MAX_MS;
  const jitter = 1 + (random() * 0.4 - 0.2);
  return Math.round(base * jitter);
}

/** Server errors in a row before a person is asked. */
export const MAX_SERVER_ERRORS = 5;
/** An intent older than this is not sent by itself: a person confirms it first. */
export const STALE_AFTER_MS = 24 * 60 * 60_000;

export const isWaiting = (i: Pick<Intent, 'status'>) => i.status === 'queued' || i.status === 'sending';
export const needsLook = (i: Pick<Intent, 'status' | 'notice'>) =>
  i.status === 'conflict' || i.status === 'failed' || (i.status === 'done' && !!i.notice);

/** The intents of one owner, in tap order. */
export function ownIntents<T extends Pick<Intent, 'owner' | 'seq'>>(all: readonly T[], owner: string | null): T[] {
  if (!owner) return [];
  return all.filter((i) => i.owner === owner).sort((a, b) => a.seq - b.seq);
}

export interface QueueSummary {
  waiting: number;
  sending: boolean;
  attention: number;
}

export function summarize(items: readonly Intent[]): QueueSummary {
  return {
    waiting: items.filter(isWaiting).length,
    sending: items.some((i) => i.status === 'sending'),
    attention: items.filter(needsLook).length,
  };
}

/** Does this waiting intent touch that check / order / line / dish? */
export function touches(intent: Pick<Intent, 'scope'>, what: { checkId?: string; orderId?: string; itemId?: string; menuItemId?: string; alertId?: string }): boolean {
  const s = intent.scope;
  if (what.checkId && s.checkId === what.checkId) return true;
  if (what.orderId && s.orderId === what.orderId) return true;
  if (what.itemId && s.itemIds?.includes(what.itemId)) return true;
  if (what.menuItemId && s.menuItemId === what.menuItemId) return true;
  if (what.alertId && s.alertId === what.alertId) return true;
  return false;
}

// ------------------------------------------------------------------ the till's view

export interface PaymentArgs extends Record<string, unknown> {
  checkId: string;
  method: 'cash';
  amountMinor: number;
  tipMinor: number;
  allocations: { order_item_id: string; quantity: number }[] | null;
  fiscalReceiptNumber: string | null;
}

export interface VoidArgs extends Record<string, unknown> {
  checkId: string;
  orderItemId: string;
  quantity: number;
  reason: string;
  /** One unit's price, to show the check without the voided units while offline. */
  unitMinor: number;
}

export interface AdjustmentArgs extends Record<string, unknown> {
  checkId: string;
  orderItemId: string | null;
  kind: 'discount_percent' | 'discount_amount' | 'comp';
  value: number;
  reason: string;
  /** What the till worked out the discount comes to, from the check it had. */
  amountMinor: number;
}

/**
 * What a check owes on this device while its changes wait: the last amount the server said,
 * less this device's waiting payments (without tip), voids and discounts. Never below zero.
 * The server decides the real amount when they arrive; this only keeps the till from offering
 * to take the same money twice.
 */
export function projectedDue(dueMinor: number, checkId: string, intents: readonly Intent[]): number {
  let due = dueMinor;
  for (const i of intents) {
    if (!isWaiting(i) || i.scope.checkId !== checkId) continue;
    if (i.kind === 'payment.record') {
      const a = i.args as PaymentArgs;
      due -= a.amountMinor - (a.tipMinor ?? 0);
    } else if (i.kind === 'line.void') {
      const a = i.args as VoidArgs;
      due -= (a.unitMinor ?? 0) * (a.quantity ?? 0);
    } else if (i.kind === 'adjustment.apply') {
      due -= (i.args as AdjustmentArgs).amountMinor ?? 0;
    }
  }
  return Math.max(0, due);
}

/** Line quantities this device has voided or paid for, still waiting: id → units. */
export function waitingLineUse(checkId: string, intents: readonly Intent[]): { voided: Map<string, number>; paid: Map<string, number> } {
  const voided = new Map<string, number>();
  const paid = new Map<string, number>();
  for (const i of intents) {
    if (!isWaiting(i) || i.scope.checkId !== checkId) continue;
    if (i.kind === 'line.void') {
      const a = i.args as VoidArgs;
      voided.set(a.orderItemId, (voided.get(a.orderItemId) ?? 0) + a.quantity);
    } else if (i.kind === 'payment.record') {
      for (const al of (i.args as PaymentArgs).allocations ?? []) paid.set(al.order_item_id, (paid.get(al.order_item_id) ?? 0) + al.quantity);
    }
  }
  return { voided, paid };
}

/** "21:04" on this device's clock. */
export function clockText(at: number | null): string {
  if (!at) return '—';
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
