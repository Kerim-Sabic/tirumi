-- Phase 1, workstream F, follow-up: webhook targets (docs/connectors/pos-api.md, "Webhook addresses").
--
--   guard_connector()              CREATE OR REPLACE, changing only the webhook address rule: https:// always;
--                                  http:// to localhost or 127.0.0.1 only when tirumi.allow_local_webhooks is 'on'
--                                  (tests and the demo set it for their own session). Nothing else changes.
--   connector_delivery_refuse()    the dispatcher refused a target (not a public https address; see
--                                  supabase/functions/connector-dispatch/target.ts). A refusal is not retried: the
--                                  delivery goes straight to dead letters with the reason, for the owner to fix.
--
-- A new file on purpose: 20261208000100_f_connectors.sql is merged and is not edited.

CREATE OR REPLACE FUNCTION public.guard_connector() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_jur text;
  v_flag text;
  v_opinion text;
  v_agent public.connectors;
  v_url text;
  v_bad text;
BEGIN
  NEW.name := btrim(NEW.name);
  IF public.connector_config_has_secret(NEW.config) THEN
    RAISE EXCEPTION 'Connector settings cannot hold a secret: store it in Vault and give its id as secret_ref'
      USING ERRCODE = 'check_violation';
  END IF;
  SELECT t INTO v_bad FROM unnest(NEW.event_types) t WHERE NOT (t = ANY (public.connector_event_types())) LIMIT 1;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Unknown event type %', v_bad USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.kind = 'webhook' THEN
    v_url := NEW.config ->> 'url';
    -- http:// to this machine only when a test or the demo switches it on for the session (never in production).
    IF v_url IS NULL OR NOT (v_url ~ '^https://[^/\s]+'
         OR (COALESCE(current_setting('tirumi.allow_local_webhooks', true), '') = 'on'
             AND v_url ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]+)?(/|$)')) THEN
      RAISE EXCEPTION 'A webhook needs an https:// address' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.kind = 'fiscal' THEN
    SELECT fiscal_jurisdiction INTO v_jur FROM public.restaurant_settings WHERE venue_id = NEW.venue_id;
    v_jur := COALESCE(v_jur, 'ba-fbih');
    IF NOT public.fiscal_adapter_allowed(v_jur, NEW.adapter) THEN
      RAISE EXCEPTION 'The % fiscal adapter does not apply to a restaurant in %', NEW.adapter, v_jur
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.adapter <> 'manual' THEN
      -- Phase 1: test environments, sandboxes and emulators only.
      IF NOT NEW.config ? 'environment' THEN
        NEW.config := NEW.config || jsonb_build_object('environment', 'test');
      END IF;
      IF NEW.config ->> 'environment' <> 'test' THEN
        RAISE EXCEPTION 'Fiscal adapters run against test environments only in this version'
          USING ERRCODE = 'check_violation';
      END IF;
      IF NEW.adapter = 'ba-fbih-tring' AND COALESCE(NEW.config ->> 'emulator', '') <> 'true' THEN
        RAISE EXCEPTION 'The FBiH Tring adapter runs only against the Tring emulator (config.emulator = true)'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    IF NEW.agent_id IS NOT NULL THEN
      SELECT * INTO v_agent FROM public.connectors WHERE id = NEW.agent_id;
      IF NOT FOUND OR v_agent.kind <> 'agent' OR v_agent.venue_id <> NEW.venue_id THEN
        RAISE EXCEPTION 'agent_id must name a venue agent of the same restaurant' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    IF NEW.enabled AND NEW.adapter <> 'manual' THEN
      v_flag := public.fiscal_adapter_flag(NEW.adapter);
      IF NOT public.feature_enabled(NEW.venue_id, v_flag) THEN
        RAISE EXCEPTION 'The % adapter is locked: tirumi switches it on (%)', NEW.adapter, v_flag
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF NEW.adapter = 'ba-fbih-tring' THEN
        SELECT nullif(btrim(COALESCE(config ->> 'legal_opinion_ref', '')), '') INTO v_opinion
          FROM public.venue_features WHERE venue_id = NEW.venue_id AND feature = v_flag;
        IF v_opinion IS NULL THEN
          RAISE EXCEPTION 'The FBiH Tring adapter stays off until a Porezna uprava opinion is on file (legal_opinion_ref)'
            USING ERRCODE = 'check_violation';
        END IF;
      END IF;
      IF public.fiscal_adapter_needs_agent(NEW.adapter) AND NEW.agent_id IS NULL THEN
        RAISE EXCEPTION 'The % adapter talks to a device at the restaurant: connect a venue agent first', NEW.adapter
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  ELSIF NEW.agent_id IS NOT NULL THEN
    RAISE EXCEPTION 'Only a fiscal adapter runs on a venue agent' USING ERRCODE = 'check_violation';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

/**
 * The dispatcher refused a webhook target (not a public https address). Not retried: the delivery is dead at once,
 * with the reason; the owner changes the address and sends the event again from Admin -> Connections.
 */
CREATE FUNCTION public.connector_delivery_refuse(_delivery_id uuid, _error text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_d public.connector_deliveries;
BEGIN
  SELECT * INTO v_d FROM public.connector_deliveries WHERE id = _delivery_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Delivery not found' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM public.use_venue(v_d.venue_id);
  IF v_d.status IN ('delivered', 'dead') THEN
    RETURN jsonb_build_object('delivery_id', v_d.id, 'status', v_d.status, 'replayed', true);
  END IF;
  UPDATE public.connector_deliveries
     SET status = 'dead', lease_until = NULL, last_error = left(COALESCE(_error, 'refused'), 500)
   WHERE id = v_d.id RETURNING * INTO v_d;
  PERFORM public.write_audit('connector.dead_letter', 'connector', v_d.connector_id, NULL,
    jsonb_build_object('delivery_id', v_d.id, 'event_id', v_d.event_id, 'attempts', v_d.attempts,
                       'last_error', v_d.last_error, 'refused', true));
  RETURN jsonb_build_object('delivery_id', v_d.id, 'status', v_d.status, 'attempts', v_d.attempts);
END;
$$;

REVOKE ALL ON FUNCTION public.connector_delivery_refuse(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.connector_delivery_refuse(uuid, text) TO service_role;
