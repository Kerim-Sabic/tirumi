// Channel adapters for the guest CRM: what each channel's message looks like on
// the wire, and what a webhook from it means. Pure (no network, no clock, no
// environment), so unit-tested from vitest; see supabase/tests/c-crm-channels.test.ts.
//
// This file never decides whether a message may go out. Consent, suppression,
// quiet hours, the 28-day cap and the holdout are checked in SQL, before
// crm_claim_sends hands a message over; an adapter sends exactly what it is
// given and nothing else.
//
// How a message reaches the wire is the adapter's `send` option (AdapterOptions):
// phase 1 only ever passes the sandbox sender (./sandbox.ts).

import { languageFor } from "../_shared/whatsapp.ts";
import { parseWhatsAppWebhook } from "../crm-whatsapp-webhook/parse.ts";

export type CrmChannel = "whatsapp" | "email";
export type CrmPurpose = "marketing" | "loyalty_service";
export type CrmLanguage = "bs" | "en" | "ar";

/** One item of what crm_claim_sends returns: the final words, the address, and nothing the adapter must decide. */
export interface OutboundMessage {
  send_id: string;
  venue_id: string;
  venue_slug: string;
  channel: CrmChannel;
  purpose: CrmPurpose;
  template: string;
  /** E.164 phone ("+38761000000") or an e-mail address. */
  to: string;
  /** The final text, already carrying the unsubscribe / objection line. */
  body: string;
  language: CrmLanguage;
  first_marketing: boolean;
  /** The WhatsApp template approved at Meta; null until there is one. */
  provider_template: string | null;
  unsubscribe_url: string | null;
}

/** Whether the channel took the message. `sandbox` is true when nothing real was sent. */
export interface SendResult {
  status: "sent" | "failed";
  provider_message_id: string | null;
  price_minor: number | null;
  currency: string | null;
  error: string | null;
  sandbox: boolean;
}

/** What a webhook said, one event per message or status in it. */
export type InboundEvent =
  | { kind: "code"; from: string; code: string; business_number: string }
  | { kind: "stop"; from: string; business_number: string }
  | { kind: "status"; provider_message_id: string; status: "sent" | "delivered" | "read" | "failed"; error: string | null }
  | { kind: "other" };

export interface ChannelAdapter {
  channel: CrmChannel;
  send(msg: OutboundMessage): Promise<SendResult>;
  /** `req` is the parsed webhook body. */
  parseWebhook(req: unknown): InboundEvent[];
}

export type SendFn = (msg: OutboundMessage) => Promise<SendResult>;

export interface AdapterOptions {
  /** Carries a message to the channel. Phase 1: the sandbox sender, which sends nothing. */
  send: SendFn;
}

// --------------------------------------------------------------- WhatsApp

/** Meta has no Bosnian: its words are registered as Croatian (same rule as _shared/whatsapp.ts). */
export type WhatsAppLanguageCode = "en" | "hr" | "ar";

export interface WhatsAppTextPayload {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  /** Digits only, with the country, as Meta takes it. */
  to: string;
  type: "text";
  text: { preview_url: false; body: string };
}

export interface WhatsAppTemplatePayload {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  to: string;
  type: "template";
  template: {
    name: string;
    language: { code: WhatsAppLanguageCode };
    components: { type: "body"; parameters: { type: "text"; text: string }[] }[];
  };
}

export type WhatsAppPayload = WhatsAppTextPayload | WhatsAppTemplatePayload;

export interface WhatsAppBuild {
  /** The JSON for Meta's Cloud API (v23) /{phone-number-id}/messages. */
  payload: WhatsAppPayload;
  /**
   * True for a free-form text: Meta accepts it only within 24 hours of the
   * guest's last message to the restaurant. Everything else (a first marketing
   * message above all) needs an approved template, which is what
   * `provider_template` names.
   */
  window_only: boolean;
}

/**
 * The convention for an approved template: one body variable, {{1}}, that
 * carries the whole of msg.body. A variable may not hold a line break or a tab,
 * nor a run of spaces, so those fold to single spaces.
 */
export const foldTemplateParam = (text: string): string => text.replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();

/** The number as WhatsApp wants it: digits, no "+". */
const waDigits = (to: string): string => to.replace(/\D/g, "");

export function buildWhatsAppPayload(msg: OutboundMessage): WhatsAppBuild {
  const to = waDigits(msg.to);
  if (msg.provider_template) {
    return {
      window_only: false,
      payload: {
        messaging_product: "whatsapp", recipient_type: "individual", to, type: "template",
        template: {
          name: msg.provider_template,
          language: { code: languageFor(msg.language) },
          components: [{ type: "body", parameters: [{ type: "text", text: foldTemplateParam(msg.body) }] }],
        },
      },
    };
  }
  return {
    window_only: true,
    payload: { messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { preview_url: false, body: msg.body } },
  };
}

const TEMPLATE_NAME = /^[a-z0-9_]{1,512}$/;
const WA_TEXT_MAX = 4096;
const WA_PARAM_MAX = 1024;

/** The first thing wrong with the payload (what Meta would refuse), or null when it is good to go. */
export function validateWhatsAppPayload(payload: WhatsAppPayload): string | null {
  if (payload.messaging_product !== "whatsapp") return "messaging_product must be whatsapp";
  if (!/^\d{8,15}$/.test(payload.to)) return "recipient is not a phone number";
  if (payload.type === "text") {
    if (!payload.text.body.trim()) return "message is empty";
    if (payload.text.body.length > WA_TEXT_MAX) return `text is longer than ${WA_TEXT_MAX} characters`;
    return null;
  }
  if (payload.type === "template") {
    const { name, components } = payload.template;
    if (!TEMPLATE_NAME.test(name)) return "template name must be lowercase letters, digits and underscores";
    const params = components.flatMap((c) => c.parameters);
    if (params.length === 0 || params.some((p) => !p.text)) return "template variable is empty";
    if (params.some((p) => p.text.length > WA_PARAM_MAX)) return `template variable is longer than ${WA_PARAM_MAX} characters`;
    return null;
  }
  return "unknown message type";
}

// ------------------------------------------------------------------ Email

export interface EmailPayload {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
}

/** An address that cannot receive mail: the sender is set by CRM_EMAIL_FROM, never by the code. */
export const DEFAULT_EMAIL_FROM = "noreply@tirumi.invalid";

const SUBJECT_MAX = 70;

/** The subject: the message's first line, flattened and cut short. The claimed message carries no subject of its own. */
function subjectOf(msg: OutboundMessage): string {
  const first = msg.body.split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).find(Boolean) ?? msg.template;
  return first.length > SUBJECT_MAX ? `${first.slice(0, SUBJECT_MAX - 1).trimEnd()}…` : first;
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/**
 * The e-mail: plain text and a simple HTML copy of it. With an unsubscribe
 * address it carries List-Unsubscribe and the one-click form of it
 * (RFC 8058), which Gmail and Yahoo require of bulk marketing mail.
 */
export function buildEmailPayload(msg: OutboundMessage, opts: { from?: string } = {}): EmailPayload {
  const headers: Record<string, string> = {};
  if (msg.unsubscribe_url) {
    headers["List-Unsubscribe"] = `<${msg.unsubscribe_url}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  const paragraphs = msg.body.split(/\r?\n/).map((line) => (line.trim() ? escapeHtml(line) : "")).join("<br>\n");
  return {
    from: opts.from || DEFAULT_EMAIL_FROM,
    to: msg.to,
    subject: subjectOf(msg),
    text: msg.body,
    html: `<div${msg.language === "ar" ? ' dir="rtl"' : ""}>${paragraphs}</div>`,
    headers,
  };
}

const MAILBOX = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const ONE_LINE = /^[^\r\n]*$/;

/** The first thing wrong with the e-mail, or null. A marketing e-mail with no unsubscribe is always wrong. */
export function validateEmailPayload(payload: EmailPayload, purpose: CrmPurpose): string | null {
  const bare = (address: string) => /<([^<>]+)>\s*$/.exec(address)?.[1] ?? address;
  if (![payload.from, payload.to, payload.subject].every((v) => ONE_LINE.test(v))) return "header contains a line break";
  if (!MAILBOX.test(payload.to)) return "recipient is not an e-mail address";
  if (!MAILBOX.test(bare(payload.from))) return "sender is not an e-mail address";
  if (!payload.subject.trim()) return "subject is empty";
  if (!payload.text.trim()) return "message is empty";
  const unsubscribe = payload.headers["List-Unsubscribe"];
  if (unsubscribe !== undefined) {
    if (!/^<https:\/\/[^\s<>]+>$/.test(unsubscribe)) return "List-Unsubscribe must be one https address";
    if (payload.headers["List-Unsubscribe-Post"] !== "List-Unsubscribe=One-Click") return "List-Unsubscribe-Post is missing";
  } else if (purpose === "marketing") {
    return "marketing e-mail has no unsubscribe address";
  }
  return null;
}

// --------------------------------------------------------------- Adapters

const mismatch = (channel: CrmChannel, msg: OutboundMessage): SendResult | null =>
  msg.channel === channel
    ? null
    : { status: "failed", provider_message_id: null, price_minor: null, currency: null, error: `${channel} adapter was given a ${msg.channel} message`, sandbox: true };

export function whatsappAdapter(opts: AdapterOptions): ChannelAdapter {
  return {
    channel: "whatsapp",
    send: async (msg) => mismatch("whatsapp", msg) ?? opts.send(msg),
    parseWebhook: (req) => parseWhatsAppWebhook(req),
  };
}

export function emailAdapter(opts: AdapterOptions): ChannelAdapter {
  return {
    channel: "email",
    send: async (msg) => mismatch("email", msg) ?? opts.send(msg),
    // Phase 1 reads no replies and no bounces from e-mail.
    parseWebhook: () => [],
  };
}

/** The adapter for a channel; any other channel (sms, viber: not built yet) is an error. */
export function adapterFor(channel: string, opts: AdapterOptions): ChannelAdapter {
  if (channel === "whatsapp") return whatsappAdapter(opts);
  if (channel === "email") return emailAdapter(opts);
  throw new Error(`no adapter for channel "${channel}"`);
}

// ------------------------------------------------------------ The claimed

const rec = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const asText = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** A claimed item as an OutboundMessage, or null when it lacks anything an adapter needs. */
export function parseClaimedMessage(item: unknown): OutboundMessage | null {
  const r = rec(item);
  const send_id = asText(r.send_id);
  const channel = r.channel;
  const purpose = r.purpose;
  const language = r.language;
  const to = asText(r.to);
  const body = asText(r.body);
  if (!send_id || !to || body === null) return null;
  if (channel !== "whatsapp" && channel !== "email") return null;
  if (purpose !== "marketing" && purpose !== "loyalty_service") return null;
  if (language !== "bs" && language !== "en" && language !== "ar") return null;
  return {
    send_id, channel, purpose, language, to, body,
    venue_id: asText(r.venue_id) ?? "",
    venue_slug: asText(r.venue_slug) ?? "",
    template: asText(r.template) ?? "",
    first_marketing: r.first_marketing === true,
    provider_template: asText(r.provider_template) || null,
    unsubscribe_url: asText(r.unsubscribe_url) || null,
  };
}

export interface DispatchDeps {
  opts: AdapterOptions;
  /** Report one outcome to crm_send_result. May throw: that send is then counted as unrecorded. */
  record: (sendId: string, result: SendResult) => Promise<void>;
}

export interface DispatchSummary {
  claimed: number;
  sent: number;
  failed: number;
  /** Sends whose outcome could not be written back (the database re-queues those it still shows as sending). */
  unrecorded: number;
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : "send failed").slice(0, 300);

/**
 * Send what crm_claim_sends returned, one message at a time, and report each
 * outcome. A message that throws is a failed message, not a failed batch.
 * Nothing here logs an address or a text.
 */
export async function dispatchClaimed(claimed: unknown, deps: DispatchDeps): Promise<DispatchSummary> {
  const items = Array.isArray(claimed) ? claimed : [];
  const summary: DispatchSummary = { claimed: items.length, sent: 0, failed: 0, unrecorded: 0 };

  for (const item of items) {
    const msg = parseClaimedMessage(item);
    const sendId = msg?.send_id ?? asText(rec(item).send_id);
    let result: SendResult;
    if (!msg) {
      result = { status: "failed", provider_message_id: null, price_minor: null, currency: null, error: "claimed message is incomplete", sandbox: true };
    } else {
      try {
        result = await adapterFor(msg.channel, deps.opts).send(msg);
      } catch (error) {
        result = { status: "failed", provider_message_id: null, price_minor: null, currency: null, error: reason(error), sandbox: true };
      }
    }
    if (result.status === "sent") summary.sent += 1;
    else summary.failed += 1;
    if (!sendId) { summary.unrecorded += 1; continue; }
    try {
      await deps.record(sendId, result);
    } catch {
      summary.unrecorded += 1;
    }
  }
  return summary;
}
