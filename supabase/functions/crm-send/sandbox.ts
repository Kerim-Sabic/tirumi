// The sandbox sender: the only sender there is in phase 1.
//
// NOTHING REAL IS SENT, EVER. `sandboxSend` builds the payload the channel
// would get, checks it the way the channel would, and answers as if it were
// delivered, with an id that says so and a price estimate. It opens no
// connection: there is no network call in this file, and there is no live
// sender anywhere else in crm-send for CRM_SEND_MODE to switch on. Going live
// is a later change to the code, reviewed as one, not a setting.

import {
  buildEmailPayload, buildWhatsAppPayload, validateEmailPayload, validateWhatsAppPayload,
  type CrmChannel, type CrmPurpose, type OutboundMessage, type SendResult,
} from "./adapters.ts";

export type SendMode = "sandbox";

type EnvSource = Record<string, string | undefined> | ((name: string) => string | undefined);

const readEnv = (env: EnvSource, name: string): string | undefined => (typeof env === "function" ? env(name) : env[name]);

/**
 * How messages are sent: "sandbox", whatever the environment says. Asking for
 * "live" (CRM_SEND_MODE=live) is noted in the log and changes nothing.
 */
export function sendMode(env: EnvSource = {}, log: (line: string) => void = (line) => console.warn(line)): SendMode {
  if ((readEnv(env, "CRM_SEND_MODE") ?? "").trim().toLowerCase() === "live") {
    log("crm-send: CRM_SEND_MODE=live is set, but live sending is not enabled in phase 1. Staying in sandbox: nothing is sent.");
  }
  return "sandbox";
}

// Price estimate for one delivered message, in euro cents.
//
// Source: Meta's WhatsApp Business Platform pricing, the EUR rate card
// effective 2026-10-01 (https://developers.facebook.com/docs/whatsapp/pricing),
// per delivered message, as given in the phase-1 brief; not re-checked since.
// Rates are in ten-thousandths of a euro so that 0.0064 stays an integer.
//   marketing:            0.0500 BiH, Montenegro, Kosovo   0.0712 HR, RS, SI, MK, AL
//   utility / service:    0.0064 BiH, Montenegro, Kosovo   0.0175 HR, RS, SI, MK, AL
// ("service" is purpose 'loyalty_service'.) Email costs nothing to us here.
// A number from anywhere else is priced at the higher rate: an estimate must
// not under-count. Rounded half up to whole cents, so a utility message in BiH
// (0.64 cents) is booked as 1.

export type RateGroup = "ba_me_xk" | "hr_rs_si_mk_al";

/** Country calling codes (digits, no "+") of each rate group. */
export const RATE_GROUPS: Record<RateGroup, readonly string[]> = {
  ba_me_xk: ["387", "382", "383"],
  hr_rs_si_mk_al: ["385", "381", "386", "389", "355"],
};

/** Ten-thousandths of a euro per delivered WhatsApp message. */
export const WHATSAPP_RATES: Record<CrmPurpose, Record<RateGroup, number>> = {
  marketing: { ba_me_xk: 500, hr_rs_si_mk_al: 712 },
  loyalty_service: { ba_me_xk: 64, hr_rs_si_mk_al: 175 },
};

export function rateGroup(to: string): RateGroup {
  const digits = to.replace(/\D/g, "");
  if (RATE_GROUPS.ba_me_xk.some((code) => digits.startsWith(code))) return "ba_me_xk";
  return "hr_rs_si_mk_al"; // the five named, and the higher rate for any other country
}

export function estimatePrice(channel: CrmChannel, purpose: CrmPurpose, to: string): { price_minor: number; currency: "EUR" } {
  if (channel !== "whatsapp") return { price_minor: 0, currency: "EUR" };
  const rate = WHATSAPP_RATES[purpose][rateGroup(to)];
  return { price_minor: Math.floor((rate + 50) / 100), currency: "EUR" };
}

export interface SandboxOptions {
  /** The sender address of e-mails (CRM_EMAIL_FROM). */
  emailFrom?: string;
  /** Where the random part of a sandbox id comes from; tests give a fixed one. */
  random?: () => string;
}

const randomPart = (): string => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

const failed = (error: string): SendResult =>
  ({ status: "failed", provider_message_id: null, price_minor: null, currency: null, error, sandbox: true });

/** Build, check, and pretend. A message the channel would refuse comes back failed, with why. */
export async function sandboxSend(msg: OutboundMessage, opts: SandboxOptions = {}): Promise<SendResult> {
  let problem: string | null;
  if (msg.channel === "whatsapp") {
    problem = validateWhatsAppPayload(buildWhatsAppPayload(msg).payload);
  } else if (msg.channel === "email") {
    problem = validateEmailPayload(buildEmailPayload(msg, { from: opts.emailFrom }), msg.purpose);
  } else {
    problem = `no sandbox for channel "${String((msg as { channel?: unknown }).channel)}"`;
  }
  if (problem) return failed(problem);

  const { price_minor, currency } = estimatePrice(msg.channel, msg.purpose, msg.to);
  return {
    status: "sent",
    provider_message_id: `sandbox-${msg.channel}-${(opts.random ?? randomPart)()}`,
    price_minor, currency, error: null, sandbox: true,
  };
}
