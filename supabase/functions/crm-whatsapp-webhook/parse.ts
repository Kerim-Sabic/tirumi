// What Meta's WhatsApp webhook says, read into events the CRM understands.
//
// Pure and dependency-free (Web Crypto only, so it runs the same in Deno and
// in Node 20): the edge function in ./index.ts connects it to the database.
//
// Three things matter here:
//   - the signature: only Meta, holding the app secret, can have produced it;
//   - a guest's reply: a code that proves they own the number, or a STOP;
//   - a delivery status for a message we sent.
// Phone numbers and message text pass through as values and are never logged.

import type { InboundEvent } from "../crm-send/adapters.ts";

export type { InboundEvent };

const enc = new TextEncoder();

const hexToBytes = (hex: string): Uint8Array | null => {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};

/**
 * Whether `header` (X-Hub-Signature-256: "sha256=<hex>") is the HMAC-SHA256 of
 * the raw body under the app secret. The comparison is Web Crypto's own
 * `verify`, which is constant-time. A missing header, a missing secret or a
 * malformed value is simply false. Give the body as the bytes that arrived:
 * decoding and re-encoding it could change what was signed.
 */
export async function verifySignature(
  rawBody: string | Uint8Array,
  header: string | null | undefined,
  secret: string | null | undefined,
): Promise<boolean> {
  if (!header || !secret) return false;
  const match = /^sha256=([0-9a-f]{64})$/i.exec(header.trim());
  if (!match) return false;
  const signature = hexToBytes(match[1]);
  if (!signature) return false;
  const data = typeof rawBody === "string" ? enc.encode(rawBody) : rawBody;
  try {
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("HMAC", key, signature, data);
  } catch {
    return false;
  }
}

/**
 * Meta's subscription check (GET): hub.mode=subscribe and the token we chose
 * come back with a challenge to echo as plain text. An unset token never
 * matches, so a project that has not configured one answers 403 to everyone.
 */
export function subscriptionReply(
  query: URLSearchParams,
  expectedToken: string | null | undefined,
): { status: 200; body: string } | { status: 403 } {
  const given = query.get("hub.verify_token") ?? "";
  const challenge = query.get("hub.challenge");
  const expected = expectedToken ?? "";
  if (query.get("hub.mode") !== "subscribe" || !expected || challenge === null) return { status: 403 };
  // Equal-length check first, then every character: no early exit on the first difference.
  let diff = given.length === expected.length ? 0 : 1;
  for (let i = 0; i < expected.length; i += 1) diff |= (given.charCodeAt(i) || 0) ^ expected.charCodeAt(i);
  return diff === 0 ? { status: 200, body: challenge } : { status: 403 };
}

/** Meta gives a number as digits without "+" ("38761000000"): E.164 is "+38761000000". Empty when there are no digits. */
export function toE164(waId: string | number | null | undefined): string {
  const digits = String(waId ?? "").replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}

/** The six characters the guest was shown: capitals and digits, not part of a longer word. */
const CODE = /(?<![A-Z0-9])[A-Z0-9]{6}(?![A-Z0-9])/;

/** The 6-character code in a message ("Moj kod: K7Q2XA" gives "K7Q2XA"), or null. Lowercase words are never a code. */
export function extractCode(text: string | null | undefined): string | null {
  return CODE.exec(text ?? "")?.[0] ?? null;
}

const STOP_WORDS = new Set([
  "stop", "stop all", "unsubscribe", "odjava", "odjavi", "odjavi me", "prekini",
  "إلغاء", "الغاء", // the second is the same word typed without the hamza
]);

/** A message that is only a request to stop: trimmed, any case, spaces folded, closing punctuation ignored. */
export function isStop(text: string | null | undefined): boolean {
  const folded = (text ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").replace(/[\s.!?,;:]+$/u, "").trim();
  return STOP_WORDS.has(folded);
}

const rec = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown): string => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");

const STATUSES = new Set(["sent", "delivered", "read", "failed"]);

/** Meta's error on a failed status, as one short line: "131026 Message undeliverable". */
function statusError(status: Record<string, unknown>): string | null {
  const first = rec(list(status.errors)[0]);
  const code = str(first.code);
  const words = str(first.title) || str(first.message) || str(rec(first.error_data).details);
  const line = [code, words].filter(Boolean).join(" ").slice(0, 200);
  return line || null;
}

/**
 * Every event in one webhook body (Meta batches them), in order. A text that
 * is a STOP is a stop even when its letters could pass for a code ("ODJAVI"
 * has six); a text with a code is a code; any other message, and any status
 * we do not track, is "other" and changes nothing.
 */
export function parseWhatsAppWebhook(body: unknown): InboundEvent[] {
  const events: InboundEvent[] = [];
  for (const entry of list(rec(body).entry)) {
    for (const change of list(rec(entry).changes)) {
      const value = rec(rec(change).value);
      const businessNumber = str(rec(value.metadata).display_phone_number).replace(/\D/g, "");

      for (const message of list(value.messages)) {
        const m = rec(message);
        const text = m.type === "text" ? str(rec(m.text).body) : null;
        const from = toE164(str(m.from));
        if (text === null || !from) { events.push({ kind: "other" }); continue; }
        if (isStop(text)) { events.push({ kind: "stop", from, business_number: businessNumber }); continue; }
        const code = extractCode(text);
        events.push(code ? { kind: "code", from, code, business_number: businessNumber } : { kind: "other" });
      }

      for (const status of list(value.statuses)) {
        const s = rec(status);
        const id = str(s.id);
        const state = str(s.status);
        if (!id || !STATUSES.has(state)) { events.push({ kind: "other" }); continue; }
        events.push({
          kind: "status", provider_message_id: id,
          status: state as "sent" | "delivered" | "read" | "failed",
          error: state === "failed" ? statusError(s) : null,
        });
      }
    }
  }
  return events;
}
