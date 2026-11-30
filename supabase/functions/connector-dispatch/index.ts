/**
 * connector-dispatch: the outbox dispatcher (docs/connectors/pos-api.md,
 * "Running the dispatcher"). Called every minute by pg_cron (job
 * tirumi-connector-dispatch) and on a realtime nudge; each call is one
 * runDispatch() (dispatch.ts). Only the service role may call it.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { runDispatch } from "./dispatch.ts";

const url = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const auth = req.headers.get("authorization") ?? "";
  if (!serviceKey || auth !== `Bearer ${serviceKey}`) return new Response("Unauthorized", { status: 401 });

  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  };
  try {
    const summary = await runDispatch({
      rpc,
      fetch,
      now: () => new Date(),
      readSecret: async (ref) => (await rpc("connector_read_secret", { _secret_ref: ref })) as string | null,
      // Local and private webhook addresses only for development: CONNECTOR_ALLOW_LOCAL=1 (never in production).
      allowLocalTargets: Deno.env.get("CONNECTOR_ALLOW_LOCAL") === "1",
      log: (msg, extra) => console.log(JSON.stringify({ msg, ...extra })),
    });
    return Response.json(summary);
  } catch (e) {
    console.error(e);
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
});
