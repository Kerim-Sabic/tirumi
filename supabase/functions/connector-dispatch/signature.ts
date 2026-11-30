/**
 * Webhook signatures (docs/connectors/pos-api.md, "Verifying a webhook").
 *
 *   X-Tirumi-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>
 *
 * The receiver recomputes v1 over the exact bytes it received, compares in
 * constant time, and refuses a timestamp more than 5 minutes from its clock
 * (replay window). During a secret rotation more than one v1 may be present;
 * any match is enough. Runtime-neutral (WebCrypto): the dispatcher, the docs'
 * reference receiver and the tests use this same code.
 */
export const SIGNATURE_HEADER = 'X-Tirumi-Signature';
export const TOLERANCE_SECONDS = 300;

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

/** The header value for a body sent at `nowSeconds`. */
export async function signPayload(secret: string, body: string, nowSeconds: number): Promise<string> {
  const t = Math.floor(nowSeconds);
  return `t=${t},v1=${await hmacSha256Hex(secret, `${t}.${body}`)}`;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type VerifyResult = { ok: true; timestamp: number } | { ok: false; reason: 'malformed' | 'stale' | 'mismatch' };

/** Check a received webhook: header value, raw body, the receiver's clock. */
export async function verifySignature(secret: string, header: string | null, body: string, nowSeconds: number,
  toleranceSeconds = TOLERANCE_SECONDS): Promise<VerifyResult> {
  if (!header) return { ok: false, reason: 'malformed' };
  let t = NaN;
  const sigs: string[] = [];
  for (const part of header.split(',')) {
    const [k, v] = part.trim().split('=', 2);
    if (k === 't') t = Number(v);
    else if (k === 'v1' && v) sigs.push(v.toLowerCase());
  }
  if (!Number.isFinite(t) || sigs.length === 0) return { ok: false, reason: 'malformed' };
  if (Math.abs(nowSeconds - t) > toleranceSeconds) return { ok: false, reason: 'stale' };
  const expected = await hmacSha256Hex(secret, `${t}.${body}`);
  return sigs.some((s) => constantTimeEqual(s, expected)) ? { ok: true, timestamp: t } : { ok: false, reason: 'mismatch' };
}
