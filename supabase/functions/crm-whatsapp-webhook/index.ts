// Meta's WhatsApp webhook for the guest CRM: what guests send to the
// restaurant's number, and the delivery status of what we sent.
//
//   GET   Meta's subscription check: hub.mode=subscribe and
//         hub.verify_token equal to WHATSAPP_WEBHOOK_VERIFY_TOKEN; the answer is
//         hub.challenge as plain text, else 403.
//   POST  the events. X-Hub-Signature-256 must be the HMAC-SHA256 of the raw
//         body under WHATSAPP_APP_SECRET (else 401). After that the answer is
//         always 200, quickly, so Meta does not retry a batch it already gave us.
//
// For each event (what the words mean lives in ./parse.ts, unit-tested):
//   a message with a 6-character code    crm_verify_whatsapp(_from_phone, _text, _business_number)
//   a STOP (STOP, ODJAVA, إلغاء, ...)     crm_inbound_stop(_from_phone, _business_number)
//   a sent/delivered/read/failed status   crm_delivery_status(_provider_message_id, _status, _error)
// Anything else is dropped. `_text` is the code alone, never the guest's whole
// message. A STOP is acted on at once and always, with no consent check: it is
// the guest withdrawing.
//
// Settings (Edge Function secrets):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   set by Supabase itself
//   WHATSAPP_WEBHOOK_VERIFY_TOKEN             a string we choose; the same is typed into Meta's webhook settings
//   WHATSAPP_APP_SECRET                       the Meta app's secret, which signs every POST
//
// supabase/config.toml needs:
//   [functions.crm-whatsapp-webhook]
//   verify_jwt = false
// Meta sends no sign-in; the signature above is the check.
//
// Never logs a phone number or a message text: counts only.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { parseWhatsAppWebhook, subscriptionReply, verifySignature, type InboundEvent } from "./parse.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const secret = (name: string) => (Deno.env.get(name) ?? "").trim();
const text = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/plain" } });

/** One event's call to the database. A failing call is counted by the caller, not thrown past it. */
async function apply(event: InboundEvent): Promise<void> {
  let call: { rpc: string; error: { code?: string } | null } | null = null;
  if (event.kind === "code") {
    const { error } = await admin.rpc("crm_verify_whatsapp", {
      _from_phone: event.from, _text: event.code, _business_number: event.business_number,
    });
    call = { rpc: "crm_verify_whatsapp", error };
  } else if (event.kind === "stop") {
    const { error } = await admin.rpc("crm_inbound_stop", {
      _from_phone: event.from, _business_number: event.business_number,
    });
    call = { rpc: "crm_inbound_stop", error };
  } else if (event.kind === "status") {
    const { error } = await admin.rpc("crm_delivery_status", {
      _provider_message_id: event.provider_message_id, _status: event.status, _error: event.error,
    });
    call = { rpc: "crm_delivery_status", error };
  }
  if (call?.error) throw new Error(`${call.rpc}: ${call.error.code ?? "error"}`);
}

Deno.serve(async (req) => {
  if (req.method === "GET") {
    const reply = subscriptionReply(new URL(req.url).searchParams, secret("WHATSAPP_WEBHOOK_VERIFY_TOKEN"));
    return reply.status === 200 ? text(reply.body) : text("Forbidden", 403);
  }
  if (req.method !== "POST") return text("Method not allowed", 405);

  // The bytes as they arrived: that is what was signed.
  const raw = new Uint8Array(await req.arrayBuffer());
  const appSecret = secret("WHATSAPP_APP_SECRET");
  if (!appSecret) console.error("crm-whatsapp-webhook: WHATSAPP_APP_SECRET is not set; every POST is refused");
  if (!(await verifySignature(raw, req.headers.get("x-hub-signature-256"), appSecret))) return text("Invalid signature", 401);

  let events: InboundEvent[] = [];
  try {
    events = parseWhatsAppWebhook(JSON.parse(new TextDecoder().decode(raw)));
  } catch {
    // Signed but unreadable: nothing to do, and a retry would not help.
  }

  const results = await Promise.allSettled(events.map(apply));
  const count = (kind: InboundEvent["kind"]) => events.filter((e) => e.kind === kind).length;
  const failures = results.flatMap((r) => (r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : "error"] : []));
  console.log(`crm-whatsapp-webhook: ${events.length} events (${count("code")} code, ${count("stop")} stop, ${count("status")} status, ${count("other")} other), ${failures.length} failed`);
  for (const line of failures) console.error(`crm-whatsapp-webhook: ${line}`);

  return text("ok");
});
