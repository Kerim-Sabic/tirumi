/**
 * Idempotency (docs/architecture/phase1.md 2.9). Every staff, till and
 * connector write RPC takes `_idempotency_key`: one UUIDv4 per user intent,
 * kept across retries of that intent. Server side: public.idem_begin /
 * public.idem_finish. A replay returns the first response with `replayed: true`;
 * the same key with a different request raises `idempotency_conflict`.
 */
export type IdempotencyKey = string & { readonly __idem: true };

export function newIdempotencyKey(): IdempotencyKey {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID() as IdempotencyKey;
  // RFC 4122 v4 from getRandomValues, for old browsers without randomUUID.
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as IdempotencyKey;
}

/** The errors idem_begin raises, as they reach the client (PostgrestError.message). */
export const IDEMPOTENCY_CONFLICT = 'idempotency_conflict';
export const IDEMPOTENCY_IN_PROGRESS = 'idempotency_in_progress';

export const isIdempotencyConflict = (e: { message?: string } | null | undefined): boolean =>
  !!e?.message && e.message.includes(IDEMPOTENCY_CONFLICT);

/** A replayed response carries `replayed: true`. */
export const isReplay = (r: unknown): boolean =>
  typeof r === 'object' && r !== null && (r as { replayed?: unknown }).replayed === true;
