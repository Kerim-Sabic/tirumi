/**
 * connector-api: the open POS API for till vendors (router.ts). Tills call it
 * server to server with their connector token, so no browser origin is
 * involved and no CORS is granted. The token is checked in the database.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { handleApi } from "./router.ts";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});

Deno.serve((req) =>
  handleApi(req, async (fn, args) => {
    const { data, error } = await db.rpc(fn, args);
    return { data, error: error ? { code: error.code, message: error.message, details: error.details } : null };
  })
);
