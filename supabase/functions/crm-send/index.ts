// The guest CRM's sender. pg_cron / pg_net calls it every minute or so, or an
// operator calls it by hand, with the project's service role key:
//
//   curl -X POST "$SUPABASE_URL/functions/v1/crm-send" \
//     -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" -d '{"limit": 20}'
//
// It asks the database for what is due (crm_claim_sends), sends each message
// through the adapter for its channel, and reports each outcome back
// (crm_send_result). It sends ONLY what crm_claim_sends returns: consent,
// suppression, quiet hours, the 28-day cap and the holdout are all decided in
// SQL, before a message is handed over, and are not decided here.
//
// PHASE 1 IS SANDBOX ONLY. No message leaves the system: the adapters call
// ./sandbox.ts, which builds and checks the payload and answers "sent" with an
// id that begins "sandbox-". The answer says {"sandbox": true}. CRM_SEND_MODE=live
// is logged as not enabled and ignored.
//
// Settings (Edge Function secrets):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   set by Supabase itself
//   CRM_SEND_MODE      optional; only "sandbox" exists in phase 1, "live" is ignored
//   CRM_EMAIL_FROM     optional; the sender address of e-mails (checked in the sandbox)
//
// supabase/config.toml needs:
//   [functions.crm-send]
//   verify_jwt = true
// The gateway only checks that a token is one of the project's, which an
// anonymous visitor's is too, so this function also requires the service role
// key itself and answers 401 to anything else.
//
// Never logs a phone number, an address or a text: counts only.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { json, safeEqual } from "../_shared/http.ts";
import { dispatchClaimed, type SendResult } from "./adapters.ts";
import { sandboxSend, sendMode } from "./sandbox.ts";

const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const isServiceCall = (req: Request): boolean => {
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  return SERVICE_ROLE_KEY !== "" && safeEqual(given, SERVICE_ROLE_KEY);
};

async function limitOf(req: Request): Promise<number> {
  const body = await req.json().catch(() => null) as { limit?: unknown } | null;
  const asked = Number(body?.limit);
  return Number.isInteger(asked) && asked > 0 ? Math.min(asked, MAX_LIMIT) : DEFAULT_LIMIT;
}

async function record(sendId: string, result: SendResult): Promise<void> {
  const { error } = await admin.rpc("crm_send_result", {
    _send_id: sendId,
    _status: result.status,
    _provider_message_id: result.provider_message_id,
    _price_minor: result.price_minor,
    _currency: result.currency,
    _error: result.error,
    _sandbox: result.sandbox,
  });
  if (error) throw new Error(`crm_send_result: ${error.code ?? "error"}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json(req, null);
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);
  if (!isServiceCall(req)) return json(req, { error: "Unauthorized" }, 401);

  try {
    sendMode((name) => Deno.env.get(name)); // always "sandbox"; logs if "live" was asked for
    const emailFrom = (Deno.env.get("CRM_EMAIL_FROM") ?? "").trim() || undefined;

    const { data, error } = await admin.rpc("crm_claim_sends", { _limit: await limitOf(req) });
    if (error) {
      console.error(`crm-send: crm_claim_sends: ${error.code ?? "error"}`);
      return json(req, { error: "Could not claim messages" }, 500);
    }

    const summary = await dispatchClaimed(data, {
      opts: { send: (msg) => sandboxSend(msg, { emailFrom }) },
      record,
    });
    console.log(`crm-send: claimed ${summary.claimed}, sent ${summary.sent}, failed ${summary.failed}, unrecorded ${summary.unrecorded} (sandbox)`);
    return json(req, { ...summary, sandbox: true });
  } catch (error) {
    console.error("crm-send:", error instanceof Error ? error.message : "error");
    return json(req, { error: "Server error" }, 500);
  }
});
