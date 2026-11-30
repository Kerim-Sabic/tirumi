-- Phase 1, workstream F: the connector layer (docs/architecture/phase1.md 3F, 2.8, 2.9, 5.3).
--
--   connectors            one row per till integration (webhook), venue agent (agent) or fiscal adapter (fiscal)
--   connector_deliveries  the outbox fan-out: one row per (connector, event); retries, then dead letter
--   connector_item_map    a till's item ids mapped to tirumi menu items (menu.sync)
--   fiscal_documents      one row per fiscal receipt attempt; 'unknown' is a state, resolved by a status query
--   fiscal_counters       gap-free receipt numbers where an adapter numbers receipts itself (hr-cis)
--
-- Functions, by caller:
--   admins       admin_save_connector, admin_retry_delivery, admin_connectors_overview, admin_resolve_fiscal_document
--   staff        fiscal_record_manual, fiscal_retry_payment, set_order_fiscalization (replaced, F owns it)
--   service role connector_dispatch_claim, connector_delivery_result, fiscal_record_result (the dispatcher);
--                connector_open_check, connector_get_check, connector_post_order, connector_menu_sync,
--                connector_fiscal_confirmed (the open POS API, called by the connector-api function with the
--                till's bearer token); connector_agent_hello/pull/ack/fiscal_result (the agent hub)
--
-- Rules this file enforces in SQL, not only in the app:
--   * no secret in connectors.config (a key that looks like one is refused); secrets live in Vault (secret_ref)
--   * a fiscal adapter only in its own jurisdiction, only when its locked venue flag is on, and in phase 1
--     only against a test environment; ba-fbih-tring additionally only with a legal_opinion_ref on the flag
--     and only in emulator mode. Nothing here issues a fiscal receipt in the Federation of BiH.
--   * a fiscal document is issued at most once: one live document per payment and kind; an 'issue' job is
--     handed out once per document; a lost answer becomes 'unknown' and only a status query or a person
--     who checked the device resolves it (never a second issue)
--   * deliveries back off 30 s, 1, 2, 4 … minutes (capped at 6 h) and go dead after 12 attempts
--
-- References only the baseline, W0 and its own objects. E's order_items.voided_quantity is read through
-- to_jsonb() so this file applies with or without E.

-- --------------------------------------------------------------------- helpers

CREATE FUNCTION public.connector_max_attempts() RETURNS integer
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$ SELECT 12 $$;

/** Wait before attempt n+1 after n failed attempts: 30 s doubling, capped at 6 hours (TS: backoffSeconds). */
CREATE FUNCTION public.connector_backoff(_attempts integer) RETURNS interval
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT make_interval(secs => LEAST(30 * power(2, GREATEST(COALESCE(_attempts, 1), 1) - 1), 21600));
$$;

/** The venue_features flag that switches a fiscal adapter on (NULL for manual). */
CREATE FUNCTION public.fiscal_adapter_flag(_adapter text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT CASE _adapter
    WHEN 'hr-cis' THEN 'fiscal.hr'
    WHEN 'rs-esir-service' THEN 'fiscal.rs_esir'
    WHEN 'ba-srp-ofs' THEN 'fiscal.ba_srp_ofs'
    WHEN 'ba-fbih-tring' THEN 'fiscal.ba_fbih_tring'
  END;
$$;

/** Whether an adapter may serve a venue in this jurisdiction ('rs' is Serbia; Republika Srpska is 'ba-srp'). */
CREATE FUNCTION public.fiscal_adapter_allowed(_jurisdiction text, _adapter text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT CASE _adapter
    WHEN 'manual' THEN true
    WHEN 'hr-cis' THEN _jurisdiction = 'hr'
    WHEN 'rs-esir-service' THEN _jurisdiction = 'rs'
    WHEN 'ba-srp-ofs' THEN _jurisdiction = 'ba-srp'
    WHEN 'ba-fbih-tring' THEN _jurisdiction = 'ba-fbih'
    ELSE false
  END;
$$;

/** Adapters that talk to a device on the venue's own network run on the venue agent. */
CREATE FUNCTION public.fiscal_adapter_needs_agent(_adapter text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$ SELECT _adapter IN ('ba-srp-ofs', 'ba-fbih-tring') $$;

/** The event types a connector may subscribe to (= the CHECK on domain_events.type, W0). */
CREATE FUNCTION public.connector_event_types() RETURNS text[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT ARRAY['check.opened', 'check.closed',
               'order.placed', 'order.status_changed', 'order.cancelled',
               'line.voided', 'adjustment.applied', 'adjustment.voided',
               'payment.recorded', 'payment.voided', 'refund.recorded',
               'shift.opened', 'shift.closed', 'day.closed',
               'menu.changed', 'item.availability_changed',
               'fiscal.requested', 'fiscal.issued', 'fiscal.failed', 'fiscal.unknown',
               'guest.joined'];
$$;

/** A JSON object holds a key that looks like a credential (anywhere in it). */
CREATE FUNCTION public.connector_config_has_secret(_config jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  -- Matched on whole key parts ("api_key", "apiKey", "client_secret", "pin"), so "opinion" or "mapping" pass.
  SELECT COALESCE(_config::text ~* '"([^"]*_)?(secret|passw(or)?d|private_?key|api_?key|token|pin|certificate|cert_?pem|pkcs12|pfx|p12|signing_?key)(_[^"]*)?":', false);
$$;

/** A new random bearer token: 64 hex characters (two v4 UUIDs, 244 random bits). */
CREATE FUNCTION public.connector_new_token() RETURNS text
    LANGUAGE sql VOLATILE
    SET search_path TO 'public'
    AS $$
  SELECT replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
$$;

CREATE FUNCTION public.connector_token_hash(_token text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$ SELECT encode(sha256(convert_to(COALESCE(_token, ''), 'UTF8')), 'hex') $$;

-- ---------------------------------------------------------------------- tables

CREATE TABLE public.connectors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    kind text NOT NULL,
    adapter text NOT NULL,
    name text NOT NULL,
    config jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- A Supabase Vault secret id (webhook signing secret, an API key, a certificate). Never the secret itself.
    secret_ref text,
    -- sha256 of the bearer token a till or agent uses to call tirumi. The token is shown once and not stored.
    token_hash text UNIQUE,
    -- A fiscal adapter that talks to a device at the venue runs on this venue agent.
    agent_id uuid REFERENCES public.connectors(id) ON DELETE SET NULL,
    -- Empty = every event type.
    event_types text[] NOT NULL DEFAULT '{}',
    enabled boolean NOT NULL DEFAULT false,
    last_seen_at timestamptz,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT connectors_kind_check CHECK (kind IN ('webhook', 'agent', 'fiscal')),
    CONSTRAINT connectors_adapter_check CHECK (
      (kind = 'webhook' AND adapter = 'webhook') OR (kind = 'agent' AND adapter = 'agent')
      OR (kind = 'fiscal' AND adapter IN ('manual', 'hr-cis', 'rs-esir-service', 'ba-srp-ofs', 'ba-fbih-tring'))),
    CONSTRAINT connectors_name_check CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
    CONSTRAINT connectors_config_check CHECK (jsonb_typeof(config) = 'object'),
    CONSTRAINT connectors_secret_ref_check CHECK (secret_ref IS NULL OR char_length(secret_ref) BETWEEN 1 AND 200)
);
CREATE INDEX idx_connectors_venue ON public.connectors (venue_id, kind);
-- One fiscal adapter at a time per restaurant.
CREATE UNIQUE INDEX connectors_one_fiscal_per_venue ON public.connectors (venue_id) WHERE kind = 'fiscal' AND enabled;

CREATE TABLE public.connector_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    connector_id uuid NOT NULL REFERENCES public.connectors(id) ON DELETE CASCADE,
    -- domain_events.event_id; no foreign key, so the outbox can be truncated or purged on its own (deliveries
    -- are only ever made from an existing event by connector_dispatch_claim).
    event_id uuid NOT NULL,
    status text NOT NULL DEFAULT 'pending',
    attempts integer NOT NULL DEFAULT 0,
    last_error text,
    last_http_status integer,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    lease_until timestamptz,
    delivered_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT connector_deliveries_status_check CHECK (status IN ('pending', 'delivered', 'failed', 'dead')),
    CONSTRAINT connector_deliveries_attempts_check CHECK (attempts >= 0),
    CONSTRAINT connector_deliveries_connector_event_key UNIQUE (connector_id, event_id)
);
CREATE INDEX idx_connector_deliveries_due ON public.connector_deliveries (next_attempt_at)
  WHERE status IN ('pending', 'failed');
CREATE INDEX idx_connector_deliveries_venue ON public.connector_deliveries (venue_id, status, created_at DESC);

CREATE TABLE public.connector_item_map (
    connector_id uuid NOT NULL REFERENCES public.connectors(id) ON DELETE CASCADE,
    external_id text NOT NULL,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    menu_item_id uuid REFERENCES public.menu_items(id) ON DELETE SET NULL,
    name text NOT NULL,
    price_minor bigint,
    available boolean,
    gtin text,
    synced_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (connector_id, external_id),
    CONSTRAINT connector_item_map_external_id_check CHECK (char_length(external_id) BETWEEN 1 AND 100),
    CONSTRAINT connector_item_map_gtin_check CHECK (gtin IS NULL OR gtin ~ '^[0-9]{8,14}$')
);

CREATE TABLE public.fiscal_documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    payment_id uuid REFERENCES public.payments(id),
    -- Manual records made the old way (set_order_fiscalization) name the order, not a payment.
    order_id uuid REFERENCES public.orders(id),
    connector_id uuid REFERENCES public.connectors(id) ON DELETE SET NULL,
    adapter text NOT NULL,
    kind text NOT NULL DEFAULT 'receipt',
    status text NOT NULL DEFAULT 'requested',
    environment text NOT NULL DEFAULT 'test',
    receipt_number text,
    receipt_payload jsonb,
    request jsonb NOT NULL DEFAULT '{}'::jsonb,
    response jsonb,
    sequence_no bigint,
    error text,
    retryable boolean,
    attempts integer NOT NULL DEFAULT 0,
    status_checks integer NOT NULL DEFAULT 0,
    dispatched_at timestamptz,
    lease_until timestamptz,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    next_check_at timestamptz,
    requested_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    idempotency_key text NOT NULL,
    CONSTRAINT fiscal_documents_adapter_check CHECK (adapter IN ('manual', 'hr-cis', 'rs-esir-service', 'ba-srp-ofs', 'ba-fbih-tring')),
    CONSTRAINT fiscal_documents_kind_check CHECK (kind IN ('receipt', 'refund', 'copy')),
    CONSTRAINT fiscal_documents_status_check CHECK (status IN ('requested', 'issued', 'failed', 'unknown')),
    CONSTRAINT fiscal_documents_environment_check CHECK (environment IN ('test', 'emulator', 'production')),
    CONSTRAINT fiscal_documents_subject_check CHECK (payment_id IS NOT NULL OR order_id IS NOT NULL),
    CONSTRAINT fiscal_documents_issued_check CHECK (status <> 'issued' OR nullif(btrim(receipt_number), '') IS NOT NULL),
    CONSTRAINT fiscal_documents_request_check CHECK (jsonb_typeof(request) = 'object'),
    CONSTRAINT fiscal_documents_idempotency_key_check CHECK (char_length(idempotency_key) BETWEEN 8 AND 200),
    CONSTRAINT fiscal_documents_venue_idempotency_key_key UNIQUE (venue_id, idempotency_key)
);
-- The "never twice" guarantee: one live document (requested, unknown or issued) per payment and kind.
CREATE UNIQUE INDEX fiscal_documents_one_live_per_payment ON public.fiscal_documents (payment_id, kind)
  WHERE payment_id IS NOT NULL AND kind <> 'copy' AND status IN ('requested', 'unknown', 'issued');
CREATE INDEX idx_fiscal_documents_due ON public.fiscal_documents (next_attempt_at) WHERE status = 'requested';
CREATE INDEX idx_fiscal_documents_unknown ON public.fiscal_documents (next_check_at) WHERE status = 'unknown';
CREATE INDEX idx_fiscal_documents_venue ON public.fiscal_documents (venue_id, requested_at DESC);

CREATE TABLE public.fiscal_counters (
    connector_id uuid NOT NULL REFERENCES public.connectors(id) ON DELETE CASCADE,
    year integer NOT NULL,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    last_no bigint NOT NULL DEFAULT 0,
    PRIMARY KEY (connector_id, year)
);

-- ---------------------------------------------------------------- guards

CREATE FUNCTION public.guard_connector() RETURNS trigger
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
    IF v_url IS NULL OR NOT (v_url ~ '^https://[^/\s]+' OR v_url ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]+)?(/|$)') THEN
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

CREATE TRIGGER aa_guard_connector BEFORE INSERT OR UPDATE ON public.connectors
  FOR EACH ROW EXECUTE FUNCTION public.guard_connector();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.connectors
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.connector_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('connectors', 'connector_id');
CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.connector_item_map
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('connectors', 'connector_id');
CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.fiscal_counters
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('connectors', 'connector_id');

/**
 * fiscal_documents change only inside F's functions (tirumi.fiscal_ctx), are never
 * deleted, and an issued receipt is final: its number and status never change.
 */
CREATE FUNCTION public.guard_fiscal_document() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF COALESCE(current_setting('tirumi.fiscal_ctx', true), '') <> 'on' THEN
    RAISE EXCEPTION 'fiscal_documents can only be changed through the fiscal functions'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Fiscal documents are never deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'issued' AND (NEW.status <> 'issued' OR NEW.receipt_number IS DISTINCT FROM OLD.receipt_number) THEN
      RAISE EXCEPTION 'An issued fiscal receipt is final' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.status = 'unknown' AND NEW.status = 'requested' THEN
      RAISE EXCEPTION 'An unknown fiscal outcome is resolved by a status query, never by issuing again'
        USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.status = 'failed' AND NEW.status <> 'failed' THEN
      RAISE EXCEPTION 'A failed fiscal document is closed: request a new one' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.payment_id IS DISTINCT FROM OLD.payment_id OR NEW.idempotency_key <> OLD.idempotency_key
       OR NEW.adapter <> OLD.adapter OR NEW.kind <> OLD.kind OR NEW.venue_id <> OLD.venue_id THEN
      RAISE EXCEPTION 'A fiscal document keeps its payment, adapter, kind and key' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.fiscal_documents
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('payments', 'payment_id');
CREATE TRIGGER ab_guard_fiscal_document BEFORE INSERT OR DELETE OR UPDATE ON public.fiscal_documents
  FOR EACH ROW EXECUTE FUNCTION public.guard_fiscal_document();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.fiscal_documents
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();

-- ------------------------------------------------------------- RLS, grants

ALTER TABLE public.connectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connector_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connector_item_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_counters ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read connectors" ON public.connectors FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read deliveries" ON public.connector_deliveries FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read item maps" ON public.connector_item_map FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Staff read fiscal documents" ON public.fiscal_documents FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));

REVOKE ALL ON TABLE public.connectors FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.connector_deliveries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.connector_item_map FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.fiscal_documents FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.fiscal_counters FROM PUBLIC, anon, authenticated;
-- The token hash stays server-side: admins read every other column.
GRANT SELECT (id, venue_id, kind, adapter, name, config, secret_ref, agent_id, event_types, enabled, last_seen_at,
              created_by, created_at, updated_at) ON TABLE public.connectors TO authenticated;
GRANT SELECT ON TABLE public.connector_deliveries TO authenticated;
GRANT SELECT ON TABLE public.connector_item_map TO authenticated;
GRANT SELECT ON TABLE public.fiscal_documents TO authenticated;
GRANT ALL ON TABLE public.connectors TO service_role;
GRANT ALL ON TABLE public.connector_deliveries TO service_role;
GRANT ALL ON TABLE public.connector_item_map TO service_role;
GRANT ALL ON TABLE public.fiscal_documents TO service_role;
GRANT ALL ON TABLE public.fiscal_counters TO service_role;

-- ----------------------------------------------------------- the envelope

/** One domain event as a connector receives it (phase1.md 2.8). */
CREATE FUNCTION public.connector_envelope(_event_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'event_id', e.event_id, 'type', e.type, 'version', e.version, 'venue_id', e.venue_id,
    'occurred_at', to_char(e.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'idempotency_key', e.idempotency_key,
    'aggregate', jsonb_build_object('type', e.aggregate_type, 'id', e.aggregate_id),
    'payload', e.payload)
    FROM public.domain_events e WHERE e.event_id = _event_id;
$$;

-- ------------------------------------------------------ fiscal internals

CREATE FUNCTION public.fiscal_venue_jurisdiction(_venue uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT fiscal_jurisdiction FROM public.restaurant_settings WHERE venue_id = _venue), 'ba-fbih');
$$;

/** The enabled automatic fiscal adapter of a venue whose flag is on, if any (never 'manual'). */
CREATE FUNCTION public.fiscal_active_connector(_venue uuid) RETURNS public.connectors
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT c.* FROM public.connectors c
   WHERE c.venue_id = _venue AND c.kind = 'fiscal' AND c.enabled AND c.adapter <> 'manual'
     AND public.feature_enabled(_venue, public.fiscal_adapter_flag(c.adapter))
     AND public.fiscal_adapter_allowed(public.fiscal_venue_jurisdiction(_venue), c.adapter)
   LIMIT 1;
$$;

/**
 * The FiscalReceiptRequest of a payment (without idempotency_key), or
 * {"error": …} when no receipt can be built from it. Lines come from the
 * payment's allocations (split by item); a payment without allocations is
 * itemised only when it settles the whole check alone. Tips are not on the
 * receipt.
 */
CREATE FUNCTION public.fiscal_build_request(_payment_id uuid, _kind text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_pay public.payments;
  v_orig public.payments;
  v_orig_doc public.fiscal_documents;
  v_net bigint;
  v_lines jsonb := '[]'::jsonb;
  v_total bigint := 0;
  v_adj bigint;
  v_gross bigint;
  v_spread bigint;
  v_line record;
  v_share bigint;
  v_n integer := 0;
  v_count integer;
  v_cashier text;
  v_default_bp integer;
BEGIN
  SELECT * INTO v_pay FROM public.payments WHERE id = _payment_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Payment not found'); END IF;
  IF v_pay.status <> 'recorded' THEN RETURN jsonb_build_object('error', 'The payment was voided'); END IF;
  v_net := v_pay.amount_minor - v_pay.tip_minor;
  SELECT COALESCE(default_tax_rate_bp, 1700) INTO v_default_bp FROM public.restaurant_settings WHERE venue_id = v_pay.venue_id;
  v_default_bp := COALESCE(v_default_bp, 1700);

  IF EXISTS (SELECT 1 FROM public.payment_allocations WHERE payment_id = v_pay.id) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'name', COALESCE(mi.name, 'Artikal'), 'quantity', pa.quantity,
             'unit_price_minor', oi.unit_price_minor,
             'tax_rate_bp', COALESCE(mi.tax_rate_bp, v_default_bp),
             'tax_label', mi.tax_label,
             'discount_minor', GREATEST(round(oi.unit_price_minor * pa.quantity)::bigint - pa.amount_minor, 0))
             ORDER BY oi.created_at, oi.id), '[]'::jsonb),
           COALESCE(sum(LEAST(pa.amount_minor, round(oi.unit_price_minor * pa.quantity)::bigint)), 0)
      INTO v_lines, v_total
      FROM public.payment_allocations pa
      JOIN public.order_items oi ON oi.id = pa.order_item_id
      LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     WHERE pa.payment_id = v_pay.id;
  ELSIF _kind = 'refund' THEN
    -- A refund without lines reverses its whole original sale, as it was fiscalised.
    SELECT * INTO v_orig FROM public.payments WHERE id = v_pay.refund_of;
    SELECT * INTO v_orig_doc FROM public.fiscal_documents
     WHERE payment_id = v_pay.refund_of AND kind = 'receipt' AND status = 'issued' LIMIT 1;
    IF v_orig.id IS NULL OR v_orig_doc.id IS NULL THEN
      RETURN jsonb_build_object('error', 'The original sale has no fiscal receipt to refund');
    END IF;
    IF v_net <> v_orig.amount_minor - v_orig.tip_minor THEN
      RETURN jsonb_build_object('error', 'A partial refund needs the refunded items (split by item)');
    END IF;
    v_lines := v_orig_doc.request -> 'lines';
    v_total := v_net;
  ELSE
    -- No allocations: only a payment that settles the whole check by itself can be itemised.
    IF EXISTS (SELECT 1 FROM public.payments p WHERE p.check_id = v_pay.check_id AND p.id <> v_pay.id
                AND p.kind = 'sale' AND p.status = 'recorded') THEN
      RETURN jsonb_build_object('error', 'Split payments need their items for a fiscal receipt: split by item');
    END IF;
    SELECT COALESCE(sum(a.amount_minor), 0) INTO v_adj
      FROM public.check_adjustments a WHERE a.check_id = v_pay.check_id AND a.voided_at IS NULL;
    CREATE TEMP TABLE IF NOT EXISTS _f_lines (n integer, name text, qty integer, unit bigint, bp integer, label text,
                                             item_id uuid, line_adj bigint, total bigint) ON COMMIT DROP;
    DELETE FROM _f_lines;
    INSERT INTO _f_lines
    SELECT row_number() OVER (ORDER BY oi.created_at, oi.id), COALESCE(mi.name, 'Artikal'),
           oi.quantity - COALESCE((to_jsonb(oi) ->> 'voided_quantity')::integer, 0),
           oi.unit_price_minor, COALESCE(mi.tax_rate_bp, v_default_bp), mi.tax_label, oi.id,
           COALESCE((SELECT sum(a.amount_minor) FROM public.check_adjustments a
                      WHERE a.check_id = v_pay.check_id AND a.order_item_id = oi.id AND a.voided_at IS NULL), 0),
           0
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
      LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     WHERE o.table_session_id = v_pay.check_id
       AND o.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled') AND o.released_to_kitchen_at IS NOT NULL
       AND oi.quantity - COALESCE((to_jsonb(oi) ->> 'voided_quantity')::integer, 0) > 0;
    UPDATE _f_lines SET total = unit * qty;
    SELECT COALESCE(sum(total), 0), count(*) INTO v_gross, v_count FROM _f_lines;
    IF v_count = 0 THEN RETURN jsonb_build_object('error', 'The check has no lines'); END IF;
    -- Check-wide adjustments are spread over the lines by value, the remainder on the first lines.
    v_spread := v_adj - (SELECT COALESCE(sum(line_adj), 0) FROM _f_lines);
    IF v_spread > 0 AND v_gross > 0 THEN
      FOR v_line IN SELECT * FROM _f_lines ORDER BY n LOOP
        v_share := (v_spread * v_line.total) / v_gross;
        UPDATE _f_lines SET line_adj = line_adj + v_share WHERE n = v_line.n;
      END LOOP;
      v_share := v_spread - ((SELECT COALESCE(sum(line_adj), 0) FROM _f_lines) - (v_adj - v_spread));
      FOR v_line IN SELECT * FROM _f_lines ORDER BY n LOOP
        EXIT WHEN v_share <= 0;
        UPDATE _f_lines SET line_adj = line_adj + 1 WHERE n = v_line.n AND line_adj < total;
        IF FOUND THEN v_share := v_share - 1; END IF;
      END LOOP;
    END IF;
    SELECT jsonb_agg(jsonb_build_object('name', name, 'quantity', qty, 'unit_price_minor', unit, 'tax_rate_bp', bp,
                                        'tax_label', label, 'discount_minor', LEAST(line_adj, total)) ORDER BY n),
           COALESCE(sum(total - LEAST(line_adj, total)), 0)
      INTO v_lines, v_total FROM _f_lines;
    DELETE FROM _f_lines;
    IF v_total <> v_net THEN
      RETURN jsonb_build_object('error', format('The payment (%s) does not settle the check (%s): split by item',
                                                public.from_minor(v_net), public.from_minor(v_total)));
    END IF;
  END IF;

  IF v_total <> v_net THEN
    RETURN jsonb_build_object('error', 'The items do not add up to the payment');
  END IF;

  SELECT w.display_name INTO v_cashier FROM public.waiters w WHERE w.id = v_pay.waiter_id;
  RETURN jsonb_strip_nulls(jsonb_build_object(
    'venue_id', v_pay.venue_id, 'payment_id', v_pay.id, 'kind', _kind,
    'refund_of_receipt', v_orig_doc.receipt_number,
    'refund_of_issued_at', CASE WHEN v_orig_doc.id IS NOT NULL
                                THEN to_char(v_orig_doc.completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END,
    'currency', v_pay.currency,
    'issued_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'cashier_label', COALESCE(nullif(btrim(v_cashier), ''), 'Blagajna'),
    'lines', v_lines,
    'payments', jsonb_build_array(jsonb_build_object('method', v_pay.method, 'amount_minor', v_net))));
END;
$$;

/** Emit a fiscal.* event for a document (the caller has entered the venue). */
CREATE FUNCTION public.fiscal_emit(_type text, _doc public.fiscal_documents) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM public.emit_event(_type, 'fiscal_document', _doc.id, jsonb_strip_nulls(jsonb_build_object(
    'fiscal_document_id', _doc.id, 'payment_id', _doc.payment_id, 'adapter', _doc.adapter,
    'receipt_number', CASE WHEN _type = 'fiscal.issued' THEN _doc.receipt_number END,
    'error', CASE WHEN _type IN ('fiscal.failed', 'fiscal.unknown') THEN COALESCE(_doc.error, 'unknown') END)),
    _doc.idempotency_key);
END;
$$;

/**
 * Create the fiscal document of a payment for an adapter, once. Returns the
 * existing live document when there is one (same key or same payment and
 * kind), so a replay can never issue a second receipt.
 */
CREATE FUNCTION public.fiscal_request_internal(_payment_id uuid, _connector public.connectors, _kind text, _key text)
RETURNS public.fiscal_documents
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_doc public.fiscal_documents;
  v_pay public.payments;
  v_req jsonb;
  v_seq bigint;
  v_year integer := extract(year FROM now())::integer;
BEGIN
  SELECT * INTO v_pay FROM public.payments WHERE id = _payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM public.use_venue(v_pay.venue_id);
  PERFORM set_config('tirumi.fiscal_ctx', 'on', true);

  SELECT * INTO v_doc FROM public.fiscal_documents WHERE venue_id = v_pay.venue_id AND idempotency_key = _key;
  IF FOUND THEN RETURN v_doc; END IF;
  SELECT * INTO v_doc FROM public.fiscal_documents
   WHERE payment_id = _payment_id AND kind = _kind AND status IN ('requested', 'unknown', 'issued') FOR UPDATE;
  IF FOUND THEN RETURN v_doc; END IF;

  v_req := public.fiscal_build_request(_payment_id, _kind);
  IF v_req ? 'error' THEN
    INSERT INTO public.fiscal_documents(venue_id, payment_id, connector_id, adapter, kind, status, environment,
                                        request, error, retryable, completed_at, idempotency_key, created_by)
    VALUES (v_pay.venue_id, _payment_id, _connector.id, _connector.adapter, _kind, 'failed',
            CASE WHEN _connector.adapter = 'ba-fbih-tring' THEN 'emulator' ELSE 'test' END,
            '{}'::jsonb, v_req ->> 'error', false, now(), _key, auth.uid())
    RETURNING * INTO v_doc;
    PERFORM public.fiscal_emit('fiscal.failed', v_doc);
    PERFORM public.write_audit('fiscal.failed', 'fiscal_document', v_doc.id, NULL,
      jsonb_build_object('payment_id', _payment_id, 'adapter', _connector.adapter, 'error', v_doc.error), NULL, NULL, _key);
    RETURN v_doc;
  END IF;

  -- Adapters that number receipts themselves get a gap-free number per connector and year.
  IF _connector.adapter = 'hr-cis' THEN
    INSERT INTO public.fiscal_counters(connector_id, year, venue_id, last_no)
    VALUES (_connector.id, v_year, v_pay.venue_id, 1)
    ON CONFLICT (connector_id, year) DO UPDATE SET last_no = public.fiscal_counters.last_no + 1
    RETURNING last_no INTO v_seq;
  END IF;

  INSERT INTO public.fiscal_documents(venue_id, payment_id, connector_id, adapter, kind, status, environment,
                                      request, sequence_no, idempotency_key, created_by)
  VALUES (v_pay.venue_id, _payment_id, _connector.id, _connector.adapter, _kind, 'requested',
          CASE WHEN _connector.adapter = 'ba-fbih-tring' THEN 'emulator' ELSE 'test' END,
          v_req || jsonb_build_object('idempotency_key', _key)
                || CASE WHEN v_seq IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('sequence_no', v_seq) END,
          v_seq, _key, auth.uid())
  RETURNING * INTO v_doc;
  PERFORM public.fiscal_emit('fiscal.requested', v_doc);
  RETURN v_doc;
END;
$$;

/** Write an issued receipt number onto its payment (never for the Tring emulator, never over another number). */
CREATE FUNCTION public.fiscal_stamp_payment(_doc public.fiscal_documents) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF _doc.payment_id IS NULL OR _doc.environment = 'emulator' THEN RETURN; END IF;
  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  UPDATE public.payments SET fiscal_receipt_number = _doc.receipt_number
   WHERE id = _doc.payment_id AND fiscal_receipt_number IS NULL;
END;
$$;

/** A dispatched document whose answer never came back is unknown (never issued again). */
CREATE FUNCTION public.fiscal_mark_unknown(_doc_id uuid, _error text) RETURNS public.fiscal_documents
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_doc public.fiscal_documents;
BEGIN
  PERFORM set_config('tirumi.fiscal_ctx', 'on', true);
  UPDATE public.fiscal_documents
     SET status = 'unknown', error = left(_error, 500), lease_until = NULL, next_check_at = now()
   WHERE id = _doc_id AND status = 'requested'
  RETURNING * INTO v_doc;
  IF FOUND THEN
    PERFORM public.use_venue(v_doc.venue_id);
    PERFORM public.fiscal_emit('fiscal.unknown', v_doc);
  END IF;
  RETURN v_doc;
END;
$$;

/** Hand out fiscal jobs: 'issue' once per document, 'status' for unknown ones. _agent NULL = cloud adapters. */
CREATE FUNCTION public.fiscal_claim_jobs(_agent uuid, _limit integer, _lease_seconds integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_row record;
  v_jobs jsonb := '[]'::jsonb;
  v_mode text;
  v_flag public.venue_features;
BEGIN
  PERFORM set_config('tirumi.fiscal_ctx', 'on', true);
  FOR v_row IN
    SELECT d.id AS doc_id, d.status AS doc_status, d.request, d.status_checks, c.*
      FROM public.fiscal_documents d
      JOIN public.connectors c ON c.id = d.connector_id
     WHERE c.enabled AND c.kind = 'fiscal'
       AND CASE WHEN _agent IS NULL THEN c.agent_id IS NULL AND NOT public.fiscal_adapter_needs_agent(c.adapter)
                ELSE c.agent_id = _agent END
       AND public.feature_enabled(c.venue_id, public.fiscal_adapter_flag(c.adapter))
       AND public.fiscal_adapter_allowed(public.fiscal_venue_jurisdiction(c.venue_id), c.adapter)
       AND ((d.status = 'requested' AND d.dispatched_at IS NULL AND d.next_attempt_at <= now())
         OR (d.status = 'unknown' AND d.next_check_at <= now() AND (d.lease_until IS NULL OR d.lease_until < now())))
     ORDER BY d.requested_at
     LIMIT GREATEST(LEAST(COALESCE(_limit, 20), 100), 1)
       FOR UPDATE OF d SKIP LOCKED
  LOOP
    v_mode := CASE WHEN v_row.doc_status = 'requested' THEN 'issue' ELSE 'status' END;
    IF v_mode = 'issue' THEN
      UPDATE public.fiscal_documents
         SET dispatched_at = now(), lease_until = now() + make_interval(secs => _lease_seconds), attempts = attempts + 1
       WHERE id = v_row.doc_id;
    ELSE
      UPDATE public.fiscal_documents
         SET lease_until = now() + make_interval(secs => _lease_seconds), status_checks = status_checks + 1,
             next_check_at = now() + public.connector_backoff(status_checks + 1)
       WHERE id = v_row.doc_id;
    END IF;
    SELECT * INTO v_flag FROM public.venue_features
     WHERE venue_id = v_row.venue_id AND feature = public.fiscal_adapter_flag(v_row.adapter);
    v_jobs := v_jobs || jsonb_build_object(
      'document_id', v_row.doc_id, 'connector_id', v_row.id, 'adapter', v_row.adapter, 'mode', v_mode,
      'jurisdiction', public.fiscal_venue_jurisdiction(v_row.venue_id), 'config', v_row.config,
      'secret_ref', v_row.secret_ref, 'flag_enabled', COALESCE(v_flag.enabled, false),
      'legal_opinion_ref', nullif(btrim(COALESCE(v_flag.config ->> 'legal_opinion_ref', '')), ''),
      'request', v_row.request);
  END LOOP;
  RETURN v_jobs;
END;
$$;

/**
 * Record what an adapter answered for a document. 'issued' is final and
 * stamps the payment; 'failed' retryable goes back to the queue with backoff
 * (at most 6 issue attempts, and only because nothing was sent); 'unknown'
 * waits for a status query. A second answer for an issued document with
 * another number is refused.
 */
CREATE FUNCTION public.fiscal_record_result(_fiscal_document_id uuid, _result jsonb, _mode text DEFAULT 'issue') RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_doc public.fiscal_documents;
  v_status text := _result ->> 'status';
  v_number text := nullif(btrim(COALESCE(_result ->> 'receipt_number', '')), '');
  v_error text := left(COALESCE(_result ->> 'error', ''), 500);
  v_retry boolean := COALESCE((_result ->> 'retryable')::boolean, false);
BEGIN
  IF _mode NOT IN ('issue', 'status') OR v_status NOT IN ('issued', 'failed', 'unknown') THEN
    RAISE EXCEPTION 'A fiscal result is issued, failed or unknown' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO v_doc FROM public.fiscal_documents WHERE id = _fiscal_document_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fiscal document not found' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM public.use_venue(v_doc.venue_id);
  PERFORM set_config('tirumi.fiscal_ctx', 'on', true);

  IF v_doc.status = 'issued' THEN
    IF v_status = 'issued' AND v_number = v_doc.receipt_number THEN
      RETURN jsonb_build_object('fiscal_document_id', v_doc.id, 'status', 'issued', 'replayed', true);
    END IF;
    RAISE EXCEPTION 'This receipt was already issued as %', v_doc.receipt_number USING ERRCODE = 'check_violation';
  END IF;
  IF v_doc.status = 'failed' THEN
    RAISE EXCEPTION 'This fiscal document is closed (failed)' USING ERRCODE = 'check_violation';
  END IF;

  IF v_status = 'issued' THEN
    IF v_number IS NULL THEN
      RAISE EXCEPTION 'An issued result needs a receipt number' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    UPDATE public.fiscal_documents
       SET status = 'issued', receipt_number = v_number, response = _result, error = NULL, lease_until = NULL,
           completed_at = now(),
           receipt_payload = jsonb_strip_nulls(jsonb_build_object(
             'verification_url', _result ->> 'verification_url', 'qr', _result ->> 'qr', 'payload', _result -> 'payload'))
     WHERE id = v_doc.id RETURNING * INTO v_doc;
    PERFORM public.fiscal_stamp_payment(v_doc);
    PERFORM public.fiscal_emit('fiscal.issued', v_doc);
    PERFORM public.write_audit('fiscal.issued', 'fiscal_document', v_doc.id, NULL,
      jsonb_build_object('payment_id', v_doc.payment_id, 'adapter', v_doc.adapter, 'receipt_number', v_number,
                         'environment', v_doc.environment), NULL, NULL, v_doc.idempotency_key);
  ELSIF v_status = 'failed' THEN
    IF v_doc.status = 'requested' AND _mode = 'issue' AND v_retry AND v_doc.attempts < 6 THEN
      -- Nothing reached the device or service: queue the same document again, later.
      UPDATE public.fiscal_documents
         SET dispatched_at = NULL, lease_until = NULL, error = v_error, retryable = true, response = _result,
             next_attempt_at = now() + public.connector_backoff(v_doc.attempts)
       WHERE id = v_doc.id RETURNING * INTO v_doc;
      RETURN jsonb_build_object('fiscal_document_id', v_doc.id, 'status', v_doc.status, 'retry_at', v_doc.next_attempt_at);
    END IF;
    UPDATE public.fiscal_documents
       SET status = 'failed', error = COALESCE(nullif(v_error, ''), 'failed'), retryable = v_retry, response = _result,
           lease_until = NULL, completed_at = now()
     WHERE id = v_doc.id RETURNING * INTO v_doc;
    PERFORM public.fiscal_emit('fiscal.failed', v_doc);
    PERFORM public.write_audit('fiscal.failed', 'fiscal_document', v_doc.id, NULL,
      jsonb_build_object('payment_id', v_doc.payment_id, 'adapter', v_doc.adapter, 'error', v_doc.error),
      NULL, NULL, v_doc.idempotency_key);
  ELSE
    IF v_doc.status = 'requested' THEN
      UPDATE public.fiscal_documents
         SET status = 'unknown', error = COALESCE(nullif(v_error, ''), 'unknown'), response = _result,
             lease_until = NULL, next_check_at = now() + public.connector_backoff(1)
       WHERE id = v_doc.id RETURNING * INTO v_doc;
      PERFORM public.fiscal_emit('fiscal.unknown', v_doc);
    ELSE
      UPDATE public.fiscal_documents SET error = COALESCE(nullif(v_error, ''), error), lease_until = NULL
       WHERE id = v_doc.id RETURNING * INTO v_doc;
    END IF;
  END IF;
  RETURN jsonb_build_object('fiscal_document_id', v_doc.id, 'status', v_doc.status, 'receipt_number', v_doc.receipt_number);
END;
$$;

-- ------------------------------------------------------------ dispatcher

/** One fiscal request per payment or refund event, when the venue has an automatic adapter switched on. */
CREATE FUNCTION public.fiscal_auto_request(_event public.domain_events) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_conn public.connectors;
  v_kind text := CASE _event.type WHEN 'refund.recorded' THEN 'refund' ELSE 'receipt' END;
BEGIN
  v_conn := public.fiscal_active_connector(_event.venue_id);
  -- The Tring emulator never fiscalises real payments: it is rehearsed by hand only.
  IF v_conn.id IS NULL OR v_conn.adapter = 'ba-fbih-tring' THEN RETURN; END IF;
  PERFORM public.fiscal_request_internal(_event.aggregate_id, v_conn, v_kind,
                                         'fiscal:' || _event.aggregate_id::text || ':' || v_kind);
END;
$$;

/**
 * The dispatcher's one call per run (edge function connector-dispatch, every
 * minute and on a realtime nudge):
 *  1. documents dispatched for issue whose lease ran out become unknown;
 *  2. unpublished domain_events are fanned out to the venue's webhook and agent
 *     connectors (and payments to the fiscal adapter), then marked published;
 *  3. due webhook deliveries and cloud fiscal jobs are leased and returned.
 * Rows are taken with FOR UPDATE SKIP LOCKED, so two runs never take the same one.
 */
CREATE FUNCTION public.connector_dispatch_claim(_limit integer DEFAULT 50, _lease_seconds integer DEFAULT 120) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_limit integer := GREATEST(LEAST(COALESCE(_limit, 50), 500), 1);
  v_lease integer := GREATEST(LEAST(COALESCE(_lease_seconds, 120), 900), 10);
  v_ev public.domain_events;
  v_doc record;
  v_published integer := 0;
  v_deliveries jsonb := '[]'::jsonb;
  v_unknown integer := 0;
  v_dead integer := 0;
BEGIN
  -- 1. An issue call that never answered: unknown, to be resolved by status(), never re-issued.
  FOR v_doc IN SELECT id FROM public.fiscal_documents
                WHERE status = 'requested' AND dispatched_at IS NOT NULL AND lease_until < now()
                  FOR UPDATE SKIP LOCKED LOOP
    PERFORM public.fiscal_mark_unknown(v_doc.id, 'No answer from the fiscal adapter before the lease ran out');
    v_unknown := v_unknown + 1;
  END LOOP;

  -- Agent deliveries pulled 12 times and never acknowledged go dead.
  WITH dead AS (
    UPDATE public.connector_deliveries d SET status = 'dead', lease_until = NULL,
           last_error = COALESCE(d.last_error, 'The venue agent never acknowledged this event')
      FROM public.connectors c
     WHERE c.id = d.connector_id AND c.kind = 'agent' AND d.status IN ('pending', 'failed')
       AND d.attempts >= public.connector_max_attempts() AND d.lease_until < now()
    RETURNING d.id)
  SELECT count(*) INTO v_dead FROM dead;

  -- 2. Fan-out.
  FOR v_ev IN SELECT * FROM public.domain_events WHERE published_at IS NULL ORDER BY id
               LIMIT v_limit * 4 FOR UPDATE SKIP LOCKED LOOP
    PERFORM public.use_venue(v_ev.venue_id);
    IF public.feature_enabled(v_ev.venue_id, 'connector.pos_api') THEN
      INSERT INTO public.connector_deliveries(venue_id, connector_id, event_id)
      SELECT v_ev.venue_id, c.id, v_ev.event_id
        FROM public.connectors c
       WHERE c.venue_id = v_ev.venue_id AND c.enabled AND c.kind IN ('webhook', 'agent')
         AND (cardinality(c.event_types) = 0 OR v_ev.type = ANY (c.event_types))
      ON CONFLICT (connector_id, event_id) DO NOTHING;
    END IF;
    IF v_ev.type IN ('payment.recorded', 'refund.recorded') THEN
      PERFORM public.fiscal_auto_request(v_ev);
    END IF;
    UPDATE public.domain_events SET published_at = now(), attempts = attempts + 1, last_error = NULL WHERE id = v_ev.id;
    v_published := v_published + 1;
  END LOOP;

  -- 3a. Due webhook deliveries, leased.
  WITH due AS (
    SELECT d.id FROM public.connector_deliveries d
      JOIN public.connectors c ON c.id = d.connector_id
     WHERE c.kind = 'webhook' AND c.enabled AND d.status IN ('pending', 'failed')
       AND d.next_attempt_at <= now() AND (d.lease_until IS NULL OR d.lease_until < now())
     ORDER BY d.next_attempt_at, d.created_at
     LIMIT v_limit
       FOR UPDATE OF d SKIP LOCKED),
  leased AS (
    UPDATE public.connector_deliveries d
       SET lease_until = now() + make_interval(secs => v_lease), attempts = d.attempts + 1
      FROM due WHERE d.id = due.id
    RETURNING d.*)
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'delivery_id', l.id, 'connector_id', l.connector_id, 'attempt', l.attempts,
           'url', c.config ->> 'url', 'secret_ref', c.secret_ref,
           'envelope', public.connector_envelope(l.event_id)) ORDER BY l.next_attempt_at), '[]'::jsonb)
    INTO v_deliveries
    FROM leased l JOIN public.connectors c ON c.id = l.connector_id;

  RETURN jsonb_build_object(
    'published', v_published, 'marked_unknown', v_unknown, 'dead', v_dead,
    'deliveries', v_deliveries,
    -- 3b. Cloud fiscal jobs (issue once; status for unknown).
    'fiscal_jobs', public.fiscal_claim_jobs(NULL, v_limit, v_lease));
END;
$$;

/** The dispatcher reports one webhook attempt. */
CREATE FUNCTION public.connector_delivery_result(_delivery_id uuid, _ok boolean, _error text DEFAULT NULL,
                                                 _http_status integer DEFAULT NULL) RETURNS jsonb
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
  IF _ok THEN
    UPDATE public.connector_deliveries
       SET status = 'delivered', delivered_at = now(), lease_until = NULL, last_error = NULL, last_http_status = _http_status
     WHERE id = v_d.id RETURNING * INTO v_d;
  ELSIF v_d.attempts >= public.connector_max_attempts() THEN
    UPDATE public.connector_deliveries
       SET status = 'dead', lease_until = NULL, last_error = left(COALESCE(_error, 'failed'), 500), last_http_status = _http_status
     WHERE id = v_d.id RETURNING * INTO v_d;
    -- The owner sees dead letters in Admin -> Connections and on the dashboard card; the audit log keeps it.
    PERFORM public.write_audit('connector.dead_letter', 'connector', v_d.connector_id, NULL,
      jsonb_build_object('delivery_id', v_d.id, 'event_id', v_d.event_id, 'attempts', v_d.attempts,
                         'last_error', v_d.last_error, 'http_status', _http_status));
  ELSE
    UPDATE public.connector_deliveries
       SET status = 'failed', lease_until = NULL, last_error = left(COALESCE(_error, 'failed'), 500),
           last_http_status = _http_status, next_attempt_at = now() + public.connector_backoff(v_d.attempts)
     WHERE id = v_d.id RETURNING * INTO v_d;
  END IF;
  RETURN jsonb_build_object('delivery_id', v_d.id, 'status', v_d.status, 'attempts', v_d.attempts,
                            'next_attempt_at', v_d.next_attempt_at);
END;
$$;

-- ------------------------------------------------------- the open POS API

/** The connector a bearer token belongs to (enabled, of one of the kinds), with its venue entered. */
CREATE FUNCTION public.connector_by_token(_token text, _kinds text[]) RETURNS public.connectors
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
BEGIN
  IF _token IS NULL OR char_length(_token) < 32 THEN
    RAISE EXCEPTION 'Invalid connector token' USING ERRCODE = 'invalid_authorization_specification';
  END IF;
  SELECT * INTO v_c FROM public.connectors WHERE token_hash = public.connector_token_hash(_token);
  IF NOT FOUND OR NOT v_c.enabled OR NOT (v_c.kind = ANY (_kinds)) THEN
    RAISE EXCEPTION 'Invalid connector token' USING ERRCODE = 'invalid_authorization_specification';
  END IF;
  PERFORM public.use_venue(v_c.venue_id);
  RETURN v_c;
END;
$$;

/** The till API: a webhook connector with the venue's open POS API switched on. */
CREATE FUNCTION public.connector_enter_api(_token text) RETURNS public.connectors
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
BEGIN
  v_c := public.connector_by_token(_token, ARRAY['webhook', 'agent']);
  IF NOT public.feature_enabled(v_c.venue_id, 'connector.pos_api') THEN
    RAISE EXCEPTION 'The open POS API is switched off for this restaurant' USING ERRCODE = 'feature_not_supported';
  END IF;
  UPDATE public.connectors SET last_seen_at = now() WHERE id = v_c.id;
  RETURN v_c;
END;
$$;

/** A check reference: a check id (uuid) or 'table:<number>' (the table's open check). */
CREATE FUNCTION public.connector_resolve_check(_venue uuid, _check_ref text, _open boolean, _covers integer DEFAULT NULL)
RETURNS public.table_sessions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_s public.table_sessions;
  v_t public.tables;
  v_ref text := btrim(COALESCE(_check_ref, ''));
BEGIN
  IF v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT * INTO v_s FROM public.table_sessions WHERE id = v_ref::uuid AND venue_id = _venue;
    IF NOT FOUND THEN RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found'; END IF;
    RETURN v_s;
  END IF;
  IF v_ref !~ '^table:[0-9]{1,6}$' THEN
    RAISE EXCEPTION 'A check reference is a check id or table:<number>' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO v_t FROM public.tables WHERE venue_id = _venue AND table_number = substr(v_ref, 7)::integer;
  IF NOT FOUND THEN RAISE EXCEPTION 'Table not found' USING ERRCODE = 'no_data_found'; END IF;
  SELECT * INTO v_s FROM public.table_sessions WHERE table_id = v_t.id AND is_active
   ORDER BY opened_at DESC LIMIT 1 FOR UPDATE;
  IF FOUND OR NOT _open THEN
    IF NOT FOUND THEN RAISE EXCEPTION 'The table has no open check' USING ERRCODE = 'no_data_found'; END IF;
    RETURN v_s;
  END IF;
  INSERT INTO public.table_sessions(table_id, venue_id, covers)
  VALUES (v_t.id, _venue, CASE WHEN _covers BETWEEN 1 AND 50 THEN _covers END)
  RETURNING * INTO v_s;
  PERFORM public.emit_event('check.opened', 'check', v_s.id, jsonb_build_object(
    'check_id', v_s.id, 'table_id', v_t.id, 'table_number', v_t.table_number, 'opened_by', 'till', 'covers', v_s.covers));
  RETURN v_s;
END;
$$;

/** check.get: the check as a till reads it (lines, payments, totals in minor units). */
CREATE FUNCTION public.connector_check_json(_session public.table_sessions) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_orders jsonb;
  v_payments jsonb;
  v_gross bigint;
  v_adj bigint;
  v_paid bigint;
  v_table integer;
BEGIN
  SELECT table_number INTO v_table FROM public.tables WHERE id = _session.table_id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', o.id, 'order_code', o.order_code, 'status', o.status,
           'lines', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                       'id', oi.id, 'menu_item_id', oi.menu_item_id, 'name', mi.name, 'quantity', oi.quantity,
                       'voided_quantity', COALESCE((to_jsonb(oi) ->> 'voided_quantity')::integer, 0),
                       'unit_price_minor', oi.unit_price_minor, 'modifiers', oi.modifiers, 'notes', oi.notes,
                       'guest_label', oi.guest_label, 'added_via', oi.added_via, 'status', oi.status)
                       ORDER BY oi.created_at, oi.id), '[]'::jsonb)
                       FROM public.order_items oi LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
                      WHERE oi.order_id = o.id)) ORDER BY o.created_at, o.id), '[]'::jsonb)
    INTO v_orders
    FROM public.orders o WHERE o.table_session_id = _session.id;

  SELECT COALESCE(sum(oi.unit_price_minor * (oi.quantity - COALESCE((to_jsonb(oi) ->> 'voided_quantity')::integer, 0))), 0)
    INTO v_gross
    FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
   WHERE o.table_session_id = _session.id
     AND o.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled') AND o.released_to_kitchen_at IS NOT NULL;
  SELECT COALESCE(sum(amount_minor), 0) INTO v_adj
    FROM public.check_adjustments WHERE check_id = _session.id AND voided_at IS NULL;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', p.id, 'kind', p.kind, 'method', p.method, 'amount_minor', p.amount_minor, 'tip_minor', p.tip_minor,
           'currency', p.currency, 'status', p.status, 'fiscal_receipt_number', p.fiscal_receipt_number,
           'created_at', p.created_at) ORDER BY p.created_at), '[]'::jsonb),
         COALESCE(sum(CASE WHEN p.status = 'recorded' AND p.kind = 'sale' THEN p.amount_minor - p.tip_minor
                           WHEN p.status = 'recorded' AND p.kind = 'refund' THEN -(p.amount_minor - p.tip_minor)
                           ELSE 0 END), 0)
    INTO v_payments, v_paid
    FROM public.payments p WHERE p.check_id = _session.id;

  RETURN jsonb_build_object(
    'check_id', _session.id, 'table_number', v_table, 'opened_at', _session.opened_at,
    'status', CASE WHEN _session.is_active THEN 'open' ELSE 'closed' END,
    'orders', v_orders, 'payments', v_payments,
    'gross_minor', v_gross, 'adjustments_minor', v_adj, 'paid_minor', v_paid,
    'due_minor', GREATEST(v_gross - v_adj - v_paid, 0),
    'currency', COALESCE((SELECT currency FROM public.restaurant_settings WHERE venue_id = _session.venue_id), 'BAM'));
END;
$$;

/** check.open (till -> tirumi): the open check of a table, opened when there is none. */
CREATE FUNCTION public.connector_open_check(_connector_token text, _table_number integer, _covers integer DEFAULT NULL,
                                            _idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
  v_replay jsonb;
  v_s public.table_sessions;
  v_existed boolean;
  v_result jsonb;
BEGIN
  v_c := public.connector_enter_api(_connector_token);
  v_replay := public.idem_begin('connector_open_check', _idempotency_key,
                                jsonb_build_object('connector', v_c.id, 'table', _table_number, 'covers', _covers));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_existed := EXISTS (SELECT 1 FROM public.table_sessions s JOIN public.tables t ON t.id = s.table_id
                        WHERE t.venue_id = v_c.venue_id AND t.table_number = _table_number AND s.is_active);
  v_s := public.connector_resolve_check(v_c.venue_id, 'table:' || _table_number::text, true, _covers);
  v_result := jsonb_build_object('check_id', v_s.id, 'table_number', _table_number, 'opened', NOT v_existed);
  RETURN public.idem_finish('connector_open_check', _idempotency_key, v_result);
END;
$$;

/** check.get (till -> tirumi). */
CREATE FUNCTION public.connector_get_check(_connector_token text, _check_ref text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
BEGIN
  v_c := public.connector_enter_api(_connector_token);
  RETURN public.connector_check_json(public.connector_resolve_check(v_c.venue_id, _check_ref, false));
END;
$$;

/**
 * order.post (till -> tirumi): a round from the till onto a table's check,
 * priced by tirumi's own menu (price_order_lines), sent to the kitchen
 * display, emitted as order.placed with added_via 'connector'. Lines name a
 * menu_item_id, or an external_id the till mapped with menu.sync.
 */
CREATE FUNCTION public.connector_post_order(_connector_token text, _check_ref text, _items jsonb, _idempotency_key text)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
  v_replay jsonb;
  v_s public.table_sessions;
  v_items jsonb := '[]'::jsonb;
  v_line jsonb;
  v_item uuid;
  v_unavailable text;
  v_unavailable_ids jsonb;
  v_total numeric(10,2);
  v_order public.orders;
  v_lines jsonb;
  v_currency text;
  v_result jsonb;
  v_send boolean;
BEGIN
  v_c := public.connector_enter_api(_connector_token);
  v_replay := public.idem_begin('connector_post_order', _idempotency_key,
                                jsonb_build_object('connector', v_c.id, 'check', _check_ref, 'items', _items));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'An order has 1 to 50 lines' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- external_id -> menu_item_id through the till's item map.
  FOR v_line IN SELECT value FROM jsonb_array_elements(_items) LOOP
    IF jsonb_typeof(v_line) <> 'object' THEN
      RAISE EXCEPTION 'Each line is an object' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_line ? 'menu_item_id' THEN
      v_item := CASE WHEN (v_line ->> 'menu_item_id') ~* '^[0-9a-f-]{36}$' THEN (v_line ->> 'menu_item_id')::uuid END;
    ELSE
      SELECT m.menu_item_id INTO v_item FROM public.connector_item_map m
       WHERE m.connector_id = v_c.id AND m.external_id = v_line ->> 'external_id';
    END IF;
    IF v_item IS NULL THEN
      RAISE EXCEPTION 'Unknown item %', COALESCE(v_line ->> 'external_id', v_line ->> 'menu_item_id', '?')
        USING ERRCODE = 'no_data_found';
    END IF;
    v_items := v_items || jsonb_build_array((v_line - 'external_id') || jsonb_build_object(
      'menu_item_id', v_item, 'quantity', LEAST(GREATEST(COALESCE((v_line ->> 'quantity')::integer, 1), 1), 50)));
  END LOOP;

  -- Same refusal as the menu's own (D's stock trigger): 'Unavailable: <dish>' with the dish ids as a JSON array
  -- in DETAIL, so the till can take those dishes off the round. The router maps it to 409 and never retries it.
  SELECT string_agg(COALESCE(mi.name, r.id::text), ', '), COALESCE(jsonb_agg(r.id), '[]'::jsonb)
    INTO v_unavailable, v_unavailable_ids
    FROM (SELECT DISTINCT (x ->> 'menu_item_id')::uuid AS id FROM jsonb_array_elements(v_items) x) r
    LEFT JOIN public.menu_items mi ON mi.id = r.id
   WHERE mi.id IS NULL OR mi.venue_id <> v_c.venue_id OR NOT public.menu_item_orderable(mi);
  IF v_unavailable IS NOT NULL THEN
    RAISE EXCEPTION 'Unavailable: %', v_unavailable
      USING ERRCODE = 'no_data_found', DETAIL = v_unavailable_ids::text;
  END IF;

  v_s := public.connector_resolve_check(v_c.venue_id, _check_ref, true);
  IF NOT v_s.is_active THEN
    RAISE EXCEPTION 'This check is already closed' USING ERRCODE = 'check_violation';
  END IF;

  SELECT round(sum(pl.unit_price * pl.quantity)::numeric, 2) INTO v_total FROM public.price_order_lines(v_items) pl;
  IF v_total IS NULL OR v_total < 0 THEN
    RAISE EXCEPTION 'No priced lines' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_send := COALESCE((v_c.config ->> 'send_to_kitchen')::boolean, true);

  INSERT INTO public.orders(table_session_id, total, tip_amount, status, guest_name, payment_method, payment_status,
                            order_code, released_to_kitchen_at)
  VALUES (v_s.id, v_total, 0, 'pending', left(v_c.name, 80), 'cash', 'unpaid',
          public.next_order_code(v_c.venue_id), now())
  RETURNING * INTO v_order;

  INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, notes, status, regular_unit_price,
                                 components, modifiers, added_via, guest_label, client_line_id)
  SELECT v_order.id, pl.menu_item_id, pl.quantity, pl.unit_price, pl.notes, 'pending', pl.regular_unit_price,
         pl.components, pl.modifiers, 'connector',
         nullif(left(btrim(COALESCE(v_items -> (pl.line_no - 1) ->> 'guest_label', '')), 40), ''),
         CASE WHEN (v_items -> (pl.line_no - 1) ->> 'client_line_id') ~* '^[0-9a-f-]{36}$'
              THEN (v_items -> (pl.line_no - 1) ->> 'client_line_id')::uuid END
    FROM public.price_order_lines(v_items) pl
   ORDER BY pl.line_no;

  IF v_send THEN
    PERFORM public.enqueue_station_tickets(v_order.id);
  END IF;

  v_currency := COALESCE((SELECT currency FROM public.restaurant_settings WHERE venue_id = v_c.venue_id), 'BAM');
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', oi.id, 'order_id', oi.order_id, 'check_id', v_s.id, 'menu_item_id', oi.menu_item_id,
           'name', mi.name, 'quantity', oi.quantity, 'unit_price_minor', oi.unit_price_minor,
           'line_total_minor', oi.unit_price_minor * oi.quantity, 'modifiers', oi.modifiers, 'components', oi.components,
           'station', COALESCE(oi.station, mi.station), 'status', oi.status, 'notes', oi.notes,
           'guest_label', oi.guest_label, 'added_via', 'connector', 'voided_quantity', 0)
           ORDER BY oi.created_at, oi.id), '[]'::jsonb)
    INTO v_lines
    FROM public.order_items oi LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
   WHERE oi.order_id = v_order.id;
  PERFORM public.emit_event('order.placed', 'order', v_order.id, jsonb_build_object(
    'order_id', v_order.id, 'check_id', v_s.id, 'order_code', v_order.order_code, 'added_via', 'connector',
    'lines', v_lines, 'total_minor', v_order.total_minor, 'currency', v_currency), _idempotency_key);
  PERFORM public.write_audit('connector.order_posted', 'order', v_order.id, NULL,
    jsonb_build_object('connector_id', v_c.id, 'check_id', v_s.id, 'total_minor', v_order.total_minor,
                       'lines', jsonb_array_length(v_lines)), NULL, v_c.name, _idempotency_key);

  v_result := jsonb_build_object('order_id', v_order.id, 'order_code', v_order.order_code, 'check_id', v_s.id,
                                 'total_minor', v_order.total_minor, 'currency', v_currency, 'sent_to_kitchen', v_send);
  RETURN public.idem_finish('connector_post_order', _idempotency_key, v_result);
END;
$$;

/**
 * menu.sync (till -> tirumi): the till's items, mapped to tirumi's menu by id
 * or exact name. Nothing on the menu changes: price and availability
 * differences are reported for a person to review.
 */
CREATE FUNCTION public.connector_menu_sync(_connector_token text, _items jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
  v_replay jsonb;
  v_it jsonb;
  v_mi public.menu_items;
  v_mapped integer := 0;
  v_unmatched jsonb := '[]'::jsonb;
  v_diffs jsonb := '[]'::jsonb;
  v_price bigint;
  v_result jsonb;
BEGIN
  v_c := public.connector_enter_api(_connector_token);
  v_replay := public.idem_begin('connector_menu_sync', _idempotency_key, jsonb_build_object('connector', v_c.id, 'items', _items));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 5000 THEN
    RAISE EXCEPTION 'menu.sync takes up to 5000 items' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  FOR v_it IN SELECT value FROM jsonb_array_elements(_items) LOOP
    IF nullif(btrim(COALESCE(v_it ->> 'external_id', '')), '') IS NULL OR nullif(btrim(COALESCE(v_it ->> 'name', '')), '') IS NULL THEN
      RAISE EXCEPTION 'Each item needs external_id and name' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_mi := NULL;
    IF (v_it ->> 'menu_item_id') ~* '^[0-9a-f-]{36}$' THEN
      SELECT * INTO v_mi FROM public.menu_items WHERE id = (v_it ->> 'menu_item_id')::uuid AND venue_id = v_c.venue_id;
    END IF;
    IF v_mi.id IS NULL THEN
      SELECT * INTO v_mi FROM public.menu_items
       WHERE venue_id = v_c.venue_id AND lower(btrim(name)) = lower(btrim(v_it ->> 'name'))
       ORDER BY created_at LIMIT 1;
    END IF;
    v_price := CASE WHEN (v_it ->> 'price_minor') ~ '^[0-9]{1,12}$' THEN (v_it ->> 'price_minor')::bigint END;
    INSERT INTO public.connector_item_map(connector_id, external_id, venue_id, menu_item_id, name, price_minor, available, gtin, synced_at)
    VALUES (v_c.id, left(btrim(v_it ->> 'external_id'), 100), v_c.venue_id, v_mi.id, left(btrim(v_it ->> 'name'), 200), v_price,
            CASE WHEN v_it ? 'available' THEN (v_it ->> 'available')::boolean END,
            CASE WHEN (v_it ->> 'gtin') ~ '^[0-9]{8,14}$' THEN v_it ->> 'gtin' END, now())
    ON CONFLICT (connector_id, external_id) DO UPDATE
      SET menu_item_id = EXCLUDED.menu_item_id, name = EXCLUDED.name, price_minor = EXCLUDED.price_minor,
          available = EXCLUDED.available, gtin = EXCLUDED.gtin, synced_at = now();
    IF v_mi.id IS NULL THEN
      v_unmatched := v_unmatched || jsonb_build_object('external_id', v_it ->> 'external_id', 'name', v_it ->> 'name');
    ELSE
      v_mapped := v_mapped + 1;
      IF v_price IS NOT NULL AND v_price <> public.to_minor(v_mi.price) THEN
        v_diffs := v_diffs || jsonb_build_object('external_id', v_it ->> 'external_id', 'menu_item_id', v_mi.id,
                                                 'till_price_minor', v_price, 'tirumi_price_minor', public.to_minor(v_mi.price));
      END IF;
    END IF;
  END LOOP;

  v_result := jsonb_build_object('mapped', v_mapped, 'unmatched', v_unmatched, 'price_differences', v_diffs);
  RETURN public.idem_finish('connector_menu_sync', _idempotency_key, v_result);
END;
$$;

/** A manual fiscal record (issued), written by the manual paths. Returns the document. */
CREATE FUNCTION public.fiscal_write_manual(_venue uuid, _payment_id uuid, _order_id uuid, _connector_id uuid,
                                           _receipt_number text, _key text) RETURNS public.fiscal_documents
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_doc public.fiscal_documents;
BEGIN
  PERFORM public.use_venue(_venue);
  PERFORM set_config('tirumi.fiscal_ctx', 'on', true);
  SELECT * INTO v_doc FROM public.fiscal_documents WHERE venue_id = _venue AND idempotency_key = _key;
  IF FOUND THEN RETURN v_doc; END IF;
  IF _payment_id IS NOT NULL THEN
    SELECT * INTO v_doc FROM public.fiscal_documents
     WHERE payment_id = _payment_id AND kind = 'receipt' AND status IN ('requested', 'unknown', 'issued') FOR UPDATE;
    IF FOUND THEN
      IF v_doc.status = 'issued' AND v_doc.receipt_number = _receipt_number THEN RETURN v_doc; END IF;
      RAISE EXCEPTION 'This payment already has a fiscal receipt (% %)', v_doc.status, COALESCE(v_doc.receipt_number, '')
        USING ERRCODE = 'unique_violation';
    END IF;
  END IF;
  INSERT INTO public.fiscal_documents(venue_id, payment_id, order_id, connector_id, adapter, kind, status, environment,
                                      receipt_number, request, completed_at, idempotency_key, created_by)
  VALUES (_venue, _payment_id, _order_id, _connector_id, 'manual', 'receipt', 'issued', 'production',
          _receipt_number, '{}'::jsonb, now(), _key, auth.uid())
  RETURNING * INTO v_doc;
  PERFORM public.fiscal_stamp_payment(v_doc);
  PERFORM public.fiscal_emit('fiscal.issued', v_doc);
  PERFORM public.write_audit('fiscal.issued', 'fiscal_document', v_doc.id, NULL,
    jsonb_build_object('payment_id', _payment_id, 'order_id', _order_id, 'adapter', 'manual', 'receipt_number', _receipt_number),
    NULL, NULL, _key);
  RETURN v_doc;
END;
$$;

/** fiscal.confirmed (till -> tirumi): the receipt number the till's certified device printed for a payment. */
CREATE FUNCTION public.connector_fiscal_confirmed(_connector_token text, _payment_id uuid, _receipt_number text,
                                                  _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
  v_replay jsonb;
  v_pay public.payments;
  v_number text := nullif(btrim(COALESCE(_receipt_number, '')), '');
  v_doc public.fiscal_documents;
  v_result jsonb;
BEGIN
  v_c := public.connector_enter_api(_connector_token);
  v_replay := public.idem_begin('connector_fiscal_confirmed', _idempotency_key,
                                jsonb_build_object('connector', v_c.id, 'payment', _payment_id, 'receipt', v_number));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_number IS NULL OR char_length(v_number) > 100 THEN
    RAISE EXCEPTION 'A receipt number is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO v_pay FROM public.payments WHERE id = _payment_id AND venue_id = v_c.venue_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'no_data_found'; END IF;
  v_doc := public.fiscal_write_manual(v_c.venue_id, _payment_id, NULL, v_c.id, v_number, 'confirmed:' || _idempotency_key);
  v_result := jsonb_build_object('fiscal_document_id', v_doc.id, 'payment_id', _payment_id, 'receipt_number', v_doc.receipt_number);
  RETURN public.idem_finish('connector_fiscal_confirmed', _idempotency_key, v_result);
END;
$$;

-- ------------------------------------------------------------- the agent hub

CREATE FUNCTION public.connector_agent_hello(_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
BEGIN
  v_c := public.connector_by_token(_token, ARRAY['agent']);
  UPDATE public.connectors SET last_seen_at = now() WHERE id = v_c.id;
  RETURN jsonb_build_object('connector_id', v_c.id, 'venue_id', v_c.venue_id);
END;
$$;

/** What the agent should do now: due event deliveries (leased) and its fiscal jobs. */
CREATE FUNCTION public.connector_agent_pull(_token text, _limit integer DEFAULT 50) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
  v_limit integer := GREATEST(LEAST(COALESCE(_limit, 50), 200), 1);
  v_deliveries jsonb;
BEGIN
  v_c := public.connector_by_token(_token, ARRAY['agent']);
  UPDATE public.connectors SET last_seen_at = now() WHERE id = v_c.id;
  WITH due AS (
    SELECT d.id FROM public.connector_deliveries d
     WHERE d.connector_id = v_c.id AND d.status IN ('pending', 'failed')
       AND d.attempts < public.connector_max_attempts()
       AND (d.lease_until IS NULL OR d.lease_until < now())
     ORDER BY d.created_at LIMIT v_limit FOR UPDATE SKIP LOCKED),
  leased AS (
    UPDATE public.connector_deliveries d SET lease_until = now() + interval '60 seconds', attempts = d.attempts + 1
      FROM due WHERE d.id = due.id RETURNING d.*)
  SELECT COALESCE(jsonb_agg(jsonb_build_object('delivery_id', l.id, 'envelope', public.connector_envelope(l.event_id))
                            ORDER BY l.created_at), '[]'::jsonb)
    INTO v_deliveries FROM leased l;
  RETURN jsonb_build_object('deliveries', v_deliveries,
                            'fiscal_jobs', public.fiscal_claim_jobs(v_c.id, 20, 120));
END;
$$;

CREATE FUNCTION public.connector_agent_ack(_token text, _delivery_ids uuid[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
  v_n integer;
BEGIN
  v_c := public.connector_by_token(_token, ARRAY['agent']);
  UPDATE public.connector_deliveries
     SET status = 'delivered', delivered_at = now(), lease_until = NULL, last_error = NULL
   WHERE connector_id = v_c.id AND id = ANY (COALESCE(_delivery_ids, '{}')) AND status IN ('pending', 'failed');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN jsonb_build_object('acknowledged', v_n);
END;
$$;

CREATE FUNCTION public.connector_agent_fiscal_result(_token text, _document_id uuid, _result jsonb, _mode text DEFAULT 'issue')
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
BEGIN
  v_c := public.connector_by_token(_token, ARRAY['agent']);
  IF NOT EXISTS (SELECT 1 FROM public.fiscal_documents d JOIN public.connectors f ON f.id = d.connector_id
                  WHERE d.id = _document_id AND f.agent_id = v_c.id) THEN
    RAISE EXCEPTION 'This fiscal document is not this agent''s' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN public.fiscal_record_result(_document_id, _result, _mode);
END;
$$;

-- ------------------------------------------------------------------ Vault

/** Keep a secret in Supabase Vault; NULL where Vault is absent (PGlite, the offline demo). */
CREATE FUNCTION public.connector_store_secret(_secret text, _name text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_id text;
BEGIN
  IF to_regproc('vault.create_secret') IS NULL THEN
    RETURN NULL;
  END IF;
  EXECUTE 'SELECT vault.create_secret($1, $2, $3)::text' INTO v_id
    USING _secret, _name, 'tirumi connector secret (shown once to the restaurant)';
  RETURN v_id;
END;
$$;

/** The dispatcher reads a webhook's signing secret by its Vault id (service role only). */
CREATE FUNCTION public.connector_read_secret(_secret_ref text) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_secret text;
BEGIN
  IF _secret_ref IS NULL OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RETURN NULL;
  END IF;
  EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE id::text = $1 LIMIT 1' INTO v_secret USING _secret_ref;
  RETURN v_secret;
END;
$$;

-- ----------------------------------------------------------------- admins

/**
 * Create or change a connector. _connector: {id?, kind, adapter?, name, config, secret_ref?, agent_id?,
 * event_types?, enabled?, rotate_token?}. A new webhook or agent connector (or rotate_token) gets a bearer
 * token, returned once in `token`; only its hash is stored, and a replay returns `token: null`.
 */
CREATE FUNCTION public.admin_save_connector(_connector jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_replay jsonb;
  v_old public.connectors;
  v_row public.connectors;
  v_id uuid := CASE WHEN (_connector ->> 'id') ~* '^[0-9a-f-]{36}$' THEN (_connector ->> 'id')::uuid END;
  v_kind text := _connector ->> 'kind';
  v_token text;
  v_signing text;
  v_ref text;
  v_result jsonb;
BEGIN
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can change connections' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  v_replay := public.idem_begin('admin_save_connector', _idempotency_key, _connector);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  IF v_id IS NOT NULL THEN
    SELECT * INTO v_old FROM public.connectors WHERE id = v_id AND venue_id = v_venue FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Connection not found' USING ERRCODE = 'no_data_found'; END IF;
    UPDATE public.connectors
       SET name = COALESCE(_connector ->> 'name', name),
           config = COALESCE(_connector -> 'config', config),
           secret_ref = CASE WHEN _connector ? 'secret_ref' THEN nullif(btrim(_connector ->> 'secret_ref'), '') ELSE secret_ref END,
           agent_id = CASE WHEN _connector ? 'agent_id' THEN nullif(_connector ->> 'agent_id', '')::uuid ELSE agent_id END,
           event_types = CASE WHEN _connector ? 'event_types'
                              THEN ARRAY(SELECT jsonb_array_elements_text(_connector -> 'event_types')) ELSE event_types END,
           enabled = COALESCE((_connector ->> 'enabled')::boolean, enabled)
     WHERE id = v_id RETURNING * INTO v_row;
  ELSE
    IF v_kind NOT IN ('webhook', 'agent', 'fiscal') THEN
      RAISE EXCEPTION 'kind is webhook, agent or fiscal' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    INSERT INTO public.connectors(venue_id, kind, adapter, name, config, secret_ref, agent_id, event_types, enabled, created_by)
    VALUES (v_venue, v_kind, CASE WHEN v_kind = 'fiscal' THEN _connector ->> 'adapter' ELSE v_kind END,
            COALESCE(_connector ->> 'name', ''), COALESCE(_connector -> 'config', '{}'::jsonb),
            nullif(btrim(COALESCE(_connector ->> 'secret_ref', '')), ''),
            nullif(_connector ->> 'agent_id', '')::uuid,
            COALESCE(ARRAY(SELECT jsonb_array_elements_text(COALESCE(_connector -> 'event_types', '[]'::jsonb))), '{}'),
            COALESCE((_connector ->> 'enabled')::boolean, false), auth.uid())
    RETURNING * INTO v_row;
  END IF;

  IF v_row.kind IN ('webhook', 'agent') AND (v_old.id IS NULL OR COALESCE((_connector ->> 'rotate_token')::boolean, false)) THEN
    v_token := public.connector_new_token();
    UPDATE public.connectors SET token_hash = public.connector_token_hash(v_token) WHERE id = v_row.id;
  END IF;
  -- A webhook signs what it sends with its own secret, kept in Vault (shown once, like the token).
  IF v_row.kind = 'webhook' AND (v_old.id IS NULL OR COALESCE((_connector ->> 'rotate_secret')::boolean, false)) THEN
    v_signing := public.connector_new_token();
    v_ref := public.connector_store_secret(v_signing, 'tirumi_webhook_' || v_row.id::text || '_' || extract(epoch FROM now())::bigint);
    IF v_ref IS NULL THEN
      v_signing := NULL;   -- no Vault here: nothing could verify a secret we did not keep
    ELSE
      UPDATE public.connectors SET secret_ref = v_ref WHERE id = v_row.id RETURNING * INTO v_row;
    END IF;
  END IF;

  IF v_old.id IS NULL OR v_old.enabled IS DISTINCT FROM v_row.enabled THEN
    PERFORM public.write_audit(CASE WHEN v_row.enabled THEN 'connector.enabled' ELSE 'connector.disabled' END,
      'connector', v_row.id, CASE WHEN v_old.id IS NULL THEN NULL ELSE jsonb_build_object('enabled', v_old.enabled) END,
      jsonb_build_object('kind', v_row.kind, 'adapter', v_row.adapter, 'enabled', v_row.enabled), NULL, NULL, _idempotency_key);
  ELSE
    PERFORM public.write_audit('connector.saved', 'connector', v_row.id, NULL,
      jsonb_build_object('kind', v_row.kind, 'adapter', v_row.adapter), NULL, NULL, _idempotency_key);
  END IF;

  v_result := jsonb_build_object('connector', to_jsonb(v_row) - 'token_hash', 'token', NULL, 'signing_secret', NULL,
                                 'vault_available', to_regproc('vault.create_secret') IS NOT NULL);
  PERFORM public.idem_finish('admin_save_connector', _idempotency_key, v_result);
  -- The token and signing secret leave once, in this answer only; the stored replay answer has neither.
  RETURN v_result || jsonb_build_object('token', v_token, 'signing_secret', v_signing);
END;
$$;

/** Send a dead letter again (attempts start over). */
CREATE FUNCTION public.admin_retry_delivery(_delivery_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_replay jsonb;
  v_d public.connector_deliveries;
BEGIN
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can resend events' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  v_replay := public.idem_begin('admin_retry_delivery', _idempotency_key, jsonb_build_object('delivery', _delivery_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  UPDATE public.connector_deliveries
     SET status = 'pending', attempts = 0, next_attempt_at = now(), lease_until = NULL
   WHERE id = _delivery_id AND venue_id = v_venue AND status IN ('dead', 'failed')
  RETURNING * INTO v_d;
  IF NOT FOUND THEN RAISE EXCEPTION 'No failed delivery with that id' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM public.write_audit('connector.delivery_retried', 'connector', v_d.connector_id, NULL,
    jsonb_build_object('delivery_id', v_d.id, 'event_id', v_d.event_id), NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_retry_delivery', _idempotency_key,
                            jsonb_build_object('delivery_id', v_d.id, 'status', v_d.status));
END;
$$;

/** Admin -> Connections: connectors, delivery health, dead letters, fiscal documents that need a person. */
CREATE FUNCTION public.admin_connectors_overview() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can see connections' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN jsonb_build_object(
    'jurisdiction', public.fiscal_venue_jurisdiction(v_venue),
    'pos_api_enabled', public.feature_enabled(v_venue, 'connector.pos_api'),
    'connectors', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', c.id, 'kind', c.kind, 'adapter', c.adapter, 'name', c.name, 'enabled', c.enabled,
        'config', c.config, 'agent_id', c.agent_id, 'event_types', to_jsonb(c.event_types),
        'has_secret', c.secret_ref IS NOT NULL, 'has_token', c.token_hash IS NOT NULL,
        'last_seen_at', c.last_seen_at, 'created_at', c.created_at,
        'flag_enabled', CASE WHEN c.kind = 'fiscal' AND c.adapter <> 'manual'
                             THEN public.feature_enabled(v_venue, public.fiscal_adapter_flag(c.adapter)) END,
        'deliveries', (SELECT jsonb_build_object(
            'pending', count(*) FILTER (WHERE d.status IN ('pending', 'failed')),
            'delivered', count(*) FILTER (WHERE d.status = 'delivered'),
            'dead', count(*) FILTER (WHERE d.status = 'dead'),
            'last_delivered_at', max(d.delivered_at))
            FROM public.connector_deliveries d WHERE d.connector_id = c.id))
        ORDER BY c.kind, c.created_at), '[]'::jsonb)
        FROM public.connectors c WHERE c.venue_id = v_venue),
    'dead_letters', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', d.id, 'connector_id', d.connector_id, 'event_type', e.type, 'attempts', d.attempts,
        'last_error', d.last_error, 'last_http_status', d.last_http_status, 'created_at', d.created_at)
        ORDER BY d.created_at DESC), '[]'::jsonb)
        FROM (SELECT * FROM public.connector_deliveries WHERE venue_id = v_venue AND status = 'dead'
               ORDER BY created_at DESC LIMIT 50) d
        LEFT JOIN public.domain_events e ON e.event_id = d.event_id),
    'fiscal_attention', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', f.id, 'payment_id', f.payment_id, 'adapter', f.adapter, 'kind', f.kind, 'status', f.status,
        'error', f.error, 'requested_at', f.requested_at, 'environment', f.environment)
        ORDER BY f.requested_at DESC), '[]'::jsonb)
        FROM (SELECT * FROM public.fiscal_documents WHERE venue_id = v_venue AND status IN ('unknown', 'failed')
               ORDER BY requested_at DESC LIMIT 50) f));
END;
$$;

/**
 * A person checked the fiscal device's journal for an unknown document and
 * says what happened: 'issued' (with the number on the device) or
 * 'not_issued'. This and a status query are the only ways out of 'unknown'.
 */
CREATE FUNCTION public.admin_resolve_fiscal_document(_document_id uuid, _outcome text, _receipt_number text,
                                                     _reason text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_replay jsonb;
  v_doc public.fiscal_documents;
  v_reason text := nullif(left(btrim(COALESCE(_reason, '')), 500), '');
  v_res jsonb;
BEGIN
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can resolve a fiscal document' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'A reason is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.use_venue(v_venue);
  v_replay := public.idem_begin('admin_resolve_fiscal_document', _idempotency_key,
    jsonb_build_object('doc', _document_id, 'outcome', _outcome, 'receipt', _receipt_number, 'reason', v_reason));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_doc FROM public.fiscal_documents WHERE id = _document_id AND venue_id = v_venue;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fiscal document not found' USING ERRCODE = 'no_data_found'; END IF;
  IF v_doc.status <> 'unknown' THEN
    RAISE EXCEPTION 'Only an unknown fiscal outcome is resolved by hand' USING ERRCODE = 'check_violation';
  END IF;
  IF _outcome = 'issued' THEN
    v_res := public.fiscal_record_result(_document_id,
      jsonb_build_object('status', 'issued', 'receipt_number', _receipt_number, 'payload', jsonb_build_object('resolved_by_hand', true)),
      'status');
  ELSIF _outcome = 'not_issued' THEN
    v_res := public.fiscal_record_result(_document_id,
      jsonb_build_object('status', 'failed', 'retryable', false, 'error', 'Checked on the device: not issued'), 'status');
  ELSE
    RAISE EXCEPTION 'The outcome is issued or not_issued' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM set_config('tirumi.fiscal_ctx', 'on', true);
  UPDATE public.fiscal_documents SET resolved_by = auth.uid() WHERE id = _document_id;
  PERFORM public.write_audit('fiscal.resolved', 'fiscal_document', _document_id,
    jsonb_build_object('status', 'unknown'), jsonb_build_object('outcome', _outcome, 'receipt_number', _receipt_number),
    v_reason, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_resolve_fiscal_document', _idempotency_key, v_res);
END;
$$;

/** Staff: the receipt number the venue's certified device printed for a payment (FBiH, Brčko, any manual venue). */
CREATE FUNCTION public.fiscal_record_manual(_payment_id uuid, _receipt_number text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_pay public.payments;
  v_replay jsonb;
  v_number text := nullif(btrim(COALESCE(_receipt_number, '')), '');
  v_doc public.fiscal_documents;
BEGIN
  SELECT * INTO v_pay FROM public.payments WHERE id = _payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'no_data_found'; END IF;
  IF NOT public.can_staff(v_pay.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_pay.venue_id);
  IF NOT public.has_permission(v_pay.venue_id, 'payment.record') THEN
    RAISE EXCEPTION 'You are not allowed to do this (payment.record): ask a manager' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_replay := public.idem_begin('fiscal_record_manual', _idempotency_key,
                                jsonb_build_object('payment', _payment_id, 'receipt', v_number));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_number IS NULL OR char_length(v_number) > 100 THEN
    RAISE EXCEPTION 'Type the receipt number from the fiscal device' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_doc := public.fiscal_write_manual(v_pay.venue_id, _payment_id, NULL, NULL, v_number, 'manual:' || _idempotency_key);
  RETURN public.idem_finish('fiscal_record_manual', _idempotency_key,
    jsonb_build_object('fiscal_document_id', v_doc.id, 'payment_id', _payment_id, 'receipt_number', v_doc.receipt_number));
END;
$$;

/** Staff: ask the venue's fiscal adapter again after a document failed (a new document; the failed one stays). */
CREATE FUNCTION public.fiscal_retry_payment(_payment_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_pay public.payments;
  v_replay jsonb;
  v_conn public.connectors;
  v_doc public.fiscal_documents;
BEGIN
  SELECT * INTO v_pay FROM public.payments WHERE id = _payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'no_data_found'; END IF;
  IF NOT public.can_staff(v_pay.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_pay.venue_id);
  IF NOT public.has_permission(v_pay.venue_id, 'payment.record') THEN
    RAISE EXCEPTION 'You are not allowed to do this (payment.record): ask a manager' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_replay := public.idem_begin('fiscal_retry_payment', _idempotency_key, jsonb_build_object('payment', _payment_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_conn := public.fiscal_active_connector(v_pay.venue_id);
  IF v_conn.id IS NULL OR v_conn.adapter = 'ba-fbih-tring' THEN
    RAISE EXCEPTION 'This restaurant has no automatic fiscal adapter switched on' USING ERRCODE = 'feature_not_supported';
  END IF;
  v_doc := public.fiscal_request_internal(_payment_id, v_conn,
                                          CASE v_pay.kind WHEN 'refund' THEN 'refund' ELSE 'receipt' END,
                                          'retry:' || _idempotency_key);
  RETURN public.idem_finish('fiscal_retry_payment', _idempotency_key,
    jsonb_build_object('fiscal_document_id', v_doc.id, 'status', v_doc.status));
END;
$$;

-- -------------------------------------------- replaced: set_order_fiscalization

/**
 * As the baseline (staff record, per order, whether the sale went through the
 * venue's certified device), plus: only staff of the order's own restaurant,
 * and a 'fiscalized' record with a number also writes a manual fiscal_documents
 * row, so every receipt number lives in one place.
 */
CREATE OR REPLACE FUNCTION public.set_order_fiscalization(_order_id uuid, _status text, _receipt_number text DEFAULT NULL::text,
                                                          _provider_reference text DEFAULT NULL::text, _error text DEFAULT NULL::text)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_status text := CASE WHEN _status IN ('not_fiscalized', 'fiscalized', 'failed') THEN _status ELSE NULL END;
  v_number text := nullif(btrim(COALESCE(_receipt_number, '')), '');
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can record fiscalization' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Invalid fiscalization status'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT public.can_staff(v_order.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_order.venue_id);

  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  UPDATE public.orders
     SET fiscalization_status = v_status,
         fiscalized = (v_status = 'fiscalized'),
         fiscalized_at = CASE WHEN v_status = 'fiscalized' THEN now() ELSE NULL END,
         fiscalized_by = CASE WHEN v_status = 'fiscalized' THEN auth.uid() ELSE NULL END,
         fiscal_receipt_number = v_number,
         fiscal_provider_reference = nullif(trim(coalesce(_provider_reference, '')), ''),
         fiscalization_error = CASE WHEN v_status = 'failed'
                                    THEN nullif(left(trim(coalesce(_error, '')), 500), '') END
   WHERE id = _order_id;

  PERFORM public.write_audit('order.fiscalization_set', 'order', _order_id,
    jsonb_build_object('fiscalization_status', v_order.fiscalization_status),
    jsonb_build_object('fiscalization_status', v_status, 'receipt', _receipt_number));

  IF v_status = 'fiscalized' AND v_number IS NOT NULL THEN
    PERFORM public.fiscal_write_manual(v_order.venue_id, NULL, _order_id, NULL, v_number,
                                       'order:' || _order_id::text || ':' || md5(v_number));
  END IF;

  RETURN jsonb_build_object('fiscalization_status', v_status);
END;
$$;

-- ------------------------------------------------------------- function grants

DO $grants$
DECLARE
  f text;
BEGIN
  -- Internal and server-only: the dispatcher, the API and the agent hub run with the service role.
  FOREACH f IN ARRAY ARRAY[
    'public.connector_max_attempts()', 'public.connector_backoff(integer)', 'public.fiscal_adapter_flag(text)',
    'public.fiscal_adapter_allowed(text, text)', 'public.fiscal_adapter_needs_agent(text)', 'public.connector_event_types()',
    'public.connector_config_has_secret(jsonb)', 'public.connector_new_token()', 'public.connector_token_hash(text)',
    'public.guard_connector()', 'public.guard_fiscal_document()', 'public.connector_envelope(uuid)',
    'public.fiscal_venue_jurisdiction(uuid)', 'public.fiscal_active_connector(uuid)', 'public.fiscal_build_request(uuid, text)',
    'public.fiscal_emit(text, public.fiscal_documents)',
    'public.fiscal_request_internal(uuid, public.connectors, text, text)', 'public.fiscal_stamp_payment(public.fiscal_documents)',
    'public.fiscal_mark_unknown(uuid, text)', 'public.fiscal_claim_jobs(uuid, integer, integer)',
    'public.fiscal_record_result(uuid, jsonb, text)', 'public.fiscal_auto_request(public.domain_events)',
    'public.connector_dispatch_claim(integer, integer)', 'public.connector_delivery_result(uuid, boolean, text, integer)',
    'public.connector_by_token(text, text[])', 'public.connector_enter_api(text)',
    'public.connector_resolve_check(uuid, text, boolean, integer)', 'public.connector_check_json(public.table_sessions)',
    'public.connector_open_check(text, integer, integer, text)', 'public.connector_get_check(text, text)',
    'public.connector_post_order(text, text, jsonb, text)', 'public.connector_menu_sync(text, jsonb, text)',
    'public.fiscal_write_manual(uuid, uuid, uuid, uuid, text, text)',
    'public.connector_fiscal_confirmed(text, uuid, text, text)',
    'public.connector_store_secret(text, text)', 'public.connector_read_secret(text)',
    'public.connector_agent_hello(text)', 'public.connector_agent_pull(text, integer)',
    'public.connector_agent_ack(text, uuid[])', 'public.connector_agent_fiscal_result(text, uuid, jsonb, text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
  -- Signed-in staff and managers (each checks the caller's rights itself).
  FOREACH f IN ARRAY ARRAY[
    'public.admin_save_connector(jsonb, text)', 'public.admin_retry_delivery(uuid, text)',
    'public.admin_connectors_overview()',
    'public.admin_resolve_fiscal_document(uuid, text, text, text, text)',
    'public.fiscal_record_manual(uuid, text, text)', 'public.fiscal_retry_payment(uuid, text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $grants$;

REVOKE ALL ON FUNCTION public.set_order_fiscalization(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_order_fiscalization(uuid, text, text, text, text) TO authenticated, service_role;

-- The dispatcher runs every minute where pg_cron and pg_net exist (the function URL and key come from Vault,
-- named tirumi_functions_url and tirumi_service_key; see docs/connectors/pos-api.md, "Running the dispatcher").
DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    BEGIN
      EXECUTE $q$SELECT cron.schedule('tirumi-connector-dispatch', '* * * * *', $job$
        SELECT net.http_post(
          url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'tirumi_functions_url') || '/connector-dispatch',
          headers := jsonb_build_object('Authorization', 'Bearer ' ||
                     (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'tirumi_service_key')),
          body := '{}'::jsonb)
        WHERE EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'tirumi_functions_url')
      $job$)$q$;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'tirumi-connector-dispatch could not be scheduled (%)', SQLERRM;
    END;
  END IF;
END $cron$;
