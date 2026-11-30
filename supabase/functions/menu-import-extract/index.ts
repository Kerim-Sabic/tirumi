import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, json } from "../_shared/http.ts";
import { secretText } from "../_shared/restaurant.ts";
import { namedVenue, resolveAdminVenue, type RoleRow, type VenueRow } from "../_shared/venue-access.ts";
import { DEFAULT_MODEL, extractMenu, makeLimiter, validateFiles } from "./extract.ts";

/**
 * menu-import-extract — reads a photo or a scanned PDF of a printed menu, for Admin → Menu → Import menu.
 *
 * Admin only (a restaurant's admin, or the owner naming the restaurant: venue in the body or x-venue).
 * Nothing is kept: the pictures go into one request to Anthropic's API and no further, and this
 * function neither stores them nor logs them. The answer is a list of dishes for the owner to review;
 * nothing is saved to the menu here (the app saves what the owner confirms, in admin_import_menu).
 *
 * Body:
 *   { check: true }                         → { ok: true, configured }   whether a key is set (no call is made)
 *   { files: [{ media_type, data }] }       → { ok: true, items, notes, currency, language, model, usage }
 *      media_type image/jpeg|png|webp|gif or application/pdf; data base64; at most 6 files.
 *
 * Secrets (set by whoever runs the project, never in the repository):
 *   ANTHROPIC_API_KEY   an Anthropic API key. Without it reading a photo is switched off and says so;
 *                       Excel, CSV, PDF with text and pasted text are read in the app and need nothing.
 *   MENU_IMPORT_MODEL   optional; default claude-haiku-5-5.
 *
 * Cost: about a third of a US cent for a two-photo, 80-dish menu on the default model (list prices).
 */

/** Ten readings an hour per restaurant, per running copy of the function: a retry loop must not run up a bill. */
const allowed = makeLimiter(10, 60 * 60 * 1000);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "POST only" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json(req, { error: "Unauthorized" }, 401);
    const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claimsData, error: claimsError } = await anon.auth.getClaims(authHeader.replace("Bearer ", ""));
    if (claimsError || !claimsData?.claims) return json(req, { error: "Unauthorized" }, 401);

    // Admin only: a waiter must not be able to spend the restaurant's AI allowance.
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const userId = (claimsData.claims as { sub?: string }).sub;
    const { data: roleRows } = await admin.from("user_roles").select("role, venue_id").eq("user_id", userId ?? "");
    const roles = (roleRows as RoleRow[] | null) ?? [];
    if (!roles.some((r) => r.role === "admin")) return json(req, { error: "Admin access required" }, 403);

    let body: { check?: unknown; files?: unknown; venue?: unknown } = {};
    try { body = (await req.json()) ?? {}; } catch { /* handled below */ }

    const { data: venueRows } = await admin.from("venues").select("id, slug");
    const restaurant = resolveAdminVenue(roles, namedVenue(body, req), (venueRows as VenueRow[] | null) ?? []);
    if (!restaurant.ok) return json(req, { error: restaurant.error }, restaurant.status);

    const apiKey = secretText("ANTHROPIC_API_KEY");
    if (body.check === true) return json(req, { ok: true, configured: !!apiKey });
    if (!apiKey) {
      return json(req, {
        code: "ai_not_configured",
        error: "Reading a photo is not switched on for this restaurant yet. Whoever runs the app sets the ANTHROPIC_API_KEY secret to turn it on. Excel, CSV, PDF and pasted text work without it.",
      }, 503);
    }

    const sent = validateFiles(body.files);
    if (!sent.ok) return json(req, { code: sent.code, error: sent.error }, sent.status);
    if (!allowed(restaurant.venueId)) {
      return json(req, { code: "rate_limited", error: "That is a lot of readings in an hour. Wait a little, or upload a CSV or Excel file." }, 429);
    }

    const result = await extractMenu(sent.files, {
      apiKey,
      model: secretText("MENU_IMPORT_MODEL") || DEFAULT_MODEL,
      post: (url, init) => fetch(url, init),
    });
    if (!result.ok) return json(req, { code: result.code, error: result.error }, result.status);
    // Counts only: what was read is not logged.
    console.log(`menu-import-extract: ${sent.files.length} file(s), ${result.reading.items.length} dish(es), ${result.usage.input_tokens ?? "?"} in / ${result.usage.output_tokens ?? "?"} out`);
    return json(req, { ok: true, ...result.reading, model: result.model, usage: result.usage });
  } catch (error) {
    console.error("menu-import-extract failed:", error instanceof Error ? error.message : "unknown");
    return json(req, { error: "The menu could not be read. Try again." }, 500);
  }
});
