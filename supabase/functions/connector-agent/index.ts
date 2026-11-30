/**
 * connector-agent: the WebSocket a venue agent dials out to
 * (wss://<project>/functions/v1/connector-agent). The conversation itself is
 * hub.ts (pure, tested); this file only wires it to a socket and to Postgres.
 *
 * Authentication is the agent's own token, sent in its first `hello` frame and
 * checked by connector_agent_hello(); it never travels in the URL. For that
 * reason this function must be deployed with verify_jwt = false (the upgrade
 * request carries no Supabase JWT): see supabase/config.toml.
 *
 * The service-role client lives here only to call the connector_agent_*
 * functions, which authenticate every call with the agent token themselves.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { createHubSession } from "./hub.ts";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve((req) => {
  if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return jsonResponse({ error: "websocket_required" }, 426);
  }

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!SUPABASE_URL || !SERVICE_ROLE) return jsonResponse({ error: "not_configured" }, 503);

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false, autoRefreshToken: false } });
  const { socket, response } = Deno.upgradeWebSocket(req);

  const session = createHubSession({
    rpc: async (name, args) => {
      const { data, error } = await supabase.rpc(name, args);
      if (error) throw error;
      return data;
    },
    now: () => new Date(),
    send: (frame) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(frame));
    },
    close: (code, reason) => {
      try {
        socket.close(code, reason);
      } catch {
        // already closing
      }
    },
  });

  socket.onopen = () => session.start();
  // A binary frame is not part of the protocol: an empty string is counted as malformed.
  socket.onmessage = (event) => { void session.onMessage(typeof event.data === "string" ? event.data : ""); };
  socket.onclose = () => session.onClose();
  socket.onerror = () => session.onClose();

  return response;
});
