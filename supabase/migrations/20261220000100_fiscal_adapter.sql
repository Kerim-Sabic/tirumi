-- Fiscal adapter round 2 (research-2026-11-30/fiscal-adapter-gaps.md, task t122): what the Tring adapter
-- needs from the database. Nothing here switches a fiscal adapter on: the flags stay locked, the
-- ba-fbih-tring guard (flag, legal_opinion_ref, emulator) is NOT touched, and a Tring connection makes no
-- request by itself unless its settings say auto_request = true.
--
--   Tring connection settings   a trigger (guard_tring_config) checks and defaults the new settings:
--                               generation '3.4' | '3.5', receipt_mode 'payment' | 'check', vat_payer,
--                               identity { ibfm, jib, sale_point }, operator, name_max, max_lines, paths,
--                               auto_request.  (G1, G12, G23)
--   fiscal_articles             stable article codes, one per dish AND option/price variant, never reused,
--                               assigned on first use; article_code in every receipt line.  (G2)
--   check-level receipt         one receipt for a settled check (table_sessions.id) with one payment row per
--                               method; fiscal_documents.check_id, fiscal_document_payments (which payments a
--                               document covers; a payment is covered by one live document).  (G5)
--   fiscal_device_state         the venue-level "fiscal device blocked" state (paper-out, device failure, wrong
--                               device ...): stops further fiscal requests, shows staff why, cleared by a
--                               successful receipt or a successful status check.  (G10)
--   fiscal_commands             device commands that are not receipts (status read, X/Z/periodic reports, cash,
--                               duplicates, text, cancel, article read/write), run once by the venue agent.
--                               (G7, G8, G11, G12, G17, G18)
--   replaced (CREATE OR REPLACE, F's functions, copied then changed; each change is marked "i2-fiscal"):
--     fiscal_build_request (new third argument, article codes), fiscal_request_internal, fiscal_stamp_payment,
--     fiscal_record_result, fiscal_auto_request, connector_dispatch_claim (only: also hands check.closed to
--     fiscal_auto_request), connector_agent_pull (adds device_commands), admin_connectors_overview.
--
-- A new file on purpose: 20261208000100_f_connectors.sql is merged and is not edited.

-- ======================================================================= settings guard (Tring connection)

CREATE FUNCTION public.guard_tring_config() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c jsonb := NEW.config;
  v_i jsonb;
  v_mode text;
BEGIN
  IF NEW.kind <> 'fiscal' THEN RETURN NEW; END IF;

  v_mode := v_c ->> 'receipt_mode';
  IF v_c ? 'receipt_mode' THEN
    IF v_mode IS NULL OR v_mode NOT IN ('payment', 'check') THEN
      RAISE EXCEPTION 'receipt_mode is payment (one receipt per payment) or check (one receipt per settled check)'
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_mode = 'check' AND NEW.adapter <> 'ba-fbih-tring' THEN
      RAISE EXCEPTION 'One receipt per check is available for the Tring adapter only' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.adapter <> 'ba-fbih-tring' THEN RETURN NEW; END IF;

  IF v_c ? 'generation' AND COALESCE(v_c ->> 'generation', '') NOT IN ('3.4', '3.5') THEN
    RAISE EXCEPTION 'generation is 3.4 (devices made 2012 to 2021) or 3.5 (devices from 07/2021)' USING ERRCODE = 'check_violation';
  END IF;
  IF v_c ? 'vat_payer' AND jsonb_typeof(v_c -> 'vat_payer') <> 'boolean' THEN
    RAISE EXCEPTION 'vat_payer is true or false' USING ERRCODE = 'check_violation';
  END IF;
  IF v_c ? 'auto_request' AND jsonb_typeof(v_c -> 'auto_request') <> 'boolean' THEN
    RAISE EXCEPTION 'auto_request is true or false' USING ERRCODE = 'check_violation';
  END IF;
  IF v_c ? 'verify_counters' AND jsonb_typeof(v_c -> 'verify_counters') <> 'boolean' THEN
    RAISE EXCEPTION 'verify_counters is true or false' USING ERRCODE = 'check_violation';
  END IF;
  IF v_c ? 'print_operator' AND jsonb_typeof(v_c -> 'print_operator') <> 'boolean' THEN
    RAISE EXCEPTION 'print_operator is true or false' USING ERRCODE = 'check_violation';
  END IF;
  IF v_c ? 'operator' AND (jsonb_typeof(v_c -> 'operator') <> 'number' OR (v_c ->> 'operator') !~ '^[0-9]$') THEN
    RAISE EXCEPTION 'operator is a number from 0 to 9' USING ERRCODE = 'check_violation';
  END IF;
  IF v_c ? 'name_max' AND (jsonb_typeof(v_c -> 'name_max') <> 'number' OR (v_c ->> 'name_max') !~ '^[0-9]{1,3}$'
                           OR (v_c ->> 'name_max')::int NOT BETWEEN 8 AND 128) THEN
    RAISE EXCEPTION 'name_max is a number from 8 to 128' USING ERRCODE = 'check_violation';
  END IF;
  IF v_c ? 'max_lines' AND (jsonb_typeof(v_c -> 'max_lines') <> 'number' OR (v_c ->> 'max_lines') !~ '^[0-9]{1,4}$'
                            OR (v_c ->> 'max_lines')::int NOT BETWEEN 1 AND 1500) THEN
    RAISE EXCEPTION 'max_lines is a number from 1 to 1500' USING ERRCODE = 'check_violation';
  END IF;
  IF v_c ? 'identity' THEN
    v_i := v_c -> 'identity';
    IF jsonb_typeof(v_i) <> 'object' THEN
      RAISE EXCEPTION 'identity is an object with ibfm, jib and sale_point' USING ERRCODE = 'check_violation';
    END IF;
    IF v_i ? 'ibfm' AND COALESCE(v_i ->> 'ibfm', '') !~ '^[A-Za-z]{2}[0-9]{6}$' THEN
      RAISE EXCEPTION 'identity.ibfm is the fiscal module''s IBFM: two letters and six digits (from the service book)'
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_i ? 'jib' AND COALESCE(v_i ->> 'jib', '') !~ '^[0-9]{13}$' THEN
      RAISE EXCEPTION 'identity.jib is the 13 digits of the obligor''s JIB' USING ERRCODE = 'check_violation';
    END IF;
    IF v_i ? 'sale_point' AND char_length(COALESCE(v_i ->> 'sale_point', '')) NOT BETWEEN 1 AND 200 THEN
      RAISE EXCEPTION 'identity.sale_point is up to 200 characters' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF v_c ? 'paths' AND (jsonb_typeof(v_c -> 'paths') <> 'object' OR EXISTS (
       SELECT 1 FROM jsonb_each(v_c -> 'paths') e WHERE jsonb_typeof(e.value) <> 'string' OR (e.value #>> '{}') !~ '^[A-Za-z0-9._-]{1,60}$')) THEN
    RAISE EXCEPTION 'paths maps a command to a path of letters, digits, dot, dash and underscore' USING ERRCODE = 'check_violation';
  END IF;

  -- Defaults, written into the settings so the owner sees them: the older device generation, one receipt per
  -- settled check, and no request without a person asking (auto_request) while the adapter is a rehearsal.
  NEW.config := v_c || jsonb_build_object(
    'generation', COALESCE(v_c ->> 'generation', '3.4'),
    'receipt_mode', COALESCE(v_mode, 'check'),
    'auto_request', COALESCE((v_c ->> 'auto_request')::boolean, false));
  RETURN NEW;
END;
$$;

CREATE TRIGGER ab_guard_tring_config BEFORE INSERT OR UPDATE ON public.connectors
  FOR EACH ROW EXECUTE FUNCTION public.guard_tring_config();

-- ======================================================================= stable article codes (G2)

CREATE TABLE public.fiscal_article_counters (
    venue_id uuid PRIMARY KEY REFERENCES public.venues(id) ON DELETE CASCADE,
    last_code bigint NOT NULL
);

/**
 * One row per article tirumi has ever put on a fiscal device: a dish AND its option/price variant. The code is
 * the device's article code (Tring "Sifra", digits). A name, tax or price change makes a NEW code, because a
 * device may not rename or re-tax an article after the day's first receipt, and a price that alternates (the
 * daily menu, an option) would rewrite one flash cell all day. Codes are never reused or deleted.
 */
CREATE TABLE public.fiscal_articles (
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    code bigint NOT NULL,
    menu_item_id uuid REFERENCES public.menu_items(id) ON DELETE SET NULL,
    variant_key text NOT NULL DEFAULT '',
    name text NOT NULL,
    tax_rate_bp integer NOT NULL,
    tax_label text,
    unit_price_minor bigint NOT NULL,
    unit text,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue_id, code),
    CONSTRAINT fiscal_articles_code_check CHECK (code >= 1000000),
    CONSTRAINT fiscal_articles_price_check CHECK (unit_price_minor >= 0)
);
CREATE UNIQUE INDEX fiscal_articles_variant_key ON public.fiscal_articles
  (venue_id, COALESCE(menu_item_id, '00000000-0000-0000-0000-000000000000'::uuid), variant_key, name, tax_rate_bp,
   COALESCE(tax_label, ''), unit_price_minor, COALESCE(unit, ''));
CREATE INDEX idx_fiscal_articles_item ON public.fiscal_articles (venue_id, menu_item_id);

/** The dish's name with its chosen options ("Pizza (Large, Extra cheese)"): what the receipt and the device article say. */
CREATE FUNCTION public.fiscal_line_name(_name text, _modifiers jsonb) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(_name, 'Artikal') || COALESCE((
    SELECT ' (' || string_agg(m ->> 'name', ', ' ORDER BY ord) || ')'
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_modifiers) = 'array' THEN _modifiers ELSE '[]'::jsonb END)
           WITH ORDINALITY AS t(m, ord)
     WHERE COALESCE((m ->> 'is_removal')::boolean, false) = false AND nullif(btrim(COALESCE(m ->> 'name', '')), '') IS NOT NULL), '');
$$;

/** The option selection of a line as a stable key ('' for the dish as it comes). */
CREATE FUNCTION public.fiscal_variant_key(_modifiers jsonb) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((
    SELECT string_agg((m ->> 'option_id') || 'x' || COALESCE(m ->> 'quantity', '1'), ',' ORDER BY m ->> 'option_id')
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_modifiers) = 'array' THEN _modifiers ELSE '[]'::jsonb END) m
     WHERE m ? 'option_id'), '');
$$;

/** The article code for a line, assigned on first use. */
CREATE FUNCTION public.fiscal_article_code(_venue uuid, _menu_item uuid, _modifiers jsonb, _name text, _tax_rate_bp integer,
                                           _tax_label text, _unit_price_minor bigint, _unit text DEFAULT NULL) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_name text := public.fiscal_line_name(_name, _modifiers);
  v_variant text := public.fiscal_variant_key(_modifiers);
  v_code bigint;
  v_next bigint;
BEGIN
  PERFORM set_config('tirumi.fiscal_ctx', 'on', true);
  SELECT code INTO v_code FROM public.fiscal_articles
   WHERE venue_id = _venue AND menu_item_id IS NOT DISTINCT FROM _menu_item AND variant_key = v_variant AND name = v_name
     AND tax_rate_bp = _tax_rate_bp AND COALESCE(tax_label, '') = COALESCE(_tax_label, '')
     AND unit_price_minor = _unit_price_minor AND COALESCE(unit, '') = COALESCE(_unit, '');
  IF FOUND THEN RETURN v_code; END IF;
  -- Codes start at 1,000,000 so they do not meet the codes an earlier till program put on the same device.
  INSERT INTO public.fiscal_article_counters(venue_id, last_code) VALUES (_venue, 1000000)
  ON CONFLICT (venue_id) DO UPDATE SET last_code = public.fiscal_article_counters.last_code + 1
  RETURNING last_code INTO v_next;
  INSERT INTO public.fiscal_articles(venue_id, code, menu_item_id, variant_key, name, tax_rate_bp, tax_label, unit_price_minor, unit)
  VALUES (_venue, v_next, _menu_item, v_variant, v_name, _tax_rate_bp, _tax_label, _unit_price_minor, _unit)
  ON CONFLICT DO NOTHING;
  -- A concurrent first use of the same variant: the other row won; ours is a gap, which is fine (never reused).
  SELECT code INTO v_code FROM public.fiscal_articles
   WHERE venue_id = _venue AND menu_item_id IS NOT DISTINCT FROM _menu_item AND variant_key = v_variant AND name = v_name
     AND tax_rate_bp = _tax_rate_bp AND COALESCE(tax_label, '') = COALESCE(_tax_label, '')
     AND unit_price_minor = _unit_price_minor AND COALESCE(unit, '') = COALESCE(_unit, '');
  RETURN v_code;
END;
$$;

-- Article codes are written only by fiscal_article_code (never by a client).
CREATE FUNCTION public.guard_fiscal_article() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Deleting a dish sets menu_item_id to NULL (the foreign key's own action): the code stays, nothing else changes.
  IF TG_OP = 'UPDATE' AND OLD.menu_item_id IS NOT NULL AND NEW.menu_item_id IS NULL AND NEW.code = OLD.code AND NEW.venue_id = OLD.venue_id
     AND NEW.variant_key = OLD.variant_key AND NEW.name = OLD.name AND NEW.tax_rate_bp = OLD.tax_rate_bp
     AND NEW.unit_price_minor = OLD.unit_price_minor AND COALESCE(NEW.tax_label, '') = COALESCE(OLD.tax_label, '')
     AND COALESCE(NEW.unit, '') = COALESCE(OLD.unit, '') THEN
    RETURN NEW;
  END IF;
  IF COALESCE(current_setting('tirumi.fiscal_ctx', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Fiscal article codes are assigned by the fiscal functions only' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A fiscal article code is never deleted or reused' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.code <> OLD.code OR NEW.venue_id <> OLD.venue_id OR NEW.variant_key <> OLD.variant_key OR NEW.name <> OLD.name
       OR NEW.tax_rate_bp <> OLD.tax_rate_bp OR NEW.unit_price_minor <> OLD.unit_price_minor
       OR COALESCE(NEW.tax_label, '') <> COALESCE(OLD.tax_label, '') OR COALESCE(NEW.unit, '') <> COALESCE(OLD.unit, '')) THEN
    RAISE EXCEPTION 'A fiscal article code keeps its dish, variant, name, tax and price' USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER ab_guard_fiscal_article BEFORE INSERT OR DELETE OR UPDATE ON public.fiscal_articles
  FOR EACH ROW EXECUTE FUNCTION public.guard_fiscal_article();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.fiscal_articles
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();

-- ======================================================================= check-level receipts (G5)

ALTER TABLE public.fiscal_documents ADD COLUMN check_id uuid REFERENCES public.table_sessions(id);
ALTER TABLE public.fiscal_documents DROP CONSTRAINT fiscal_documents_subject_check;
ALTER TABLE public.fiscal_documents ADD CONSTRAINT fiscal_documents_subject_check
  CHECK (payment_id IS NOT NULL OR order_id IS NOT NULL OR check_id IS NOT NULL);
CREATE INDEX idx_fiscal_documents_check ON public.fiscal_documents (check_id) WHERE check_id IS NOT NULL;

/** Which payments a fiscal document covers. A payment is covered by at most one LIVE document ("never twice"). */
CREATE TABLE public.fiscal_document_payments (
    document_id uuid NOT NULL REFERENCES public.fiscal_documents(id),
    payment_id uuid NOT NULL REFERENCES public.payments(id),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    active boolean NOT NULL DEFAULT true,
    PRIMARY KEY (document_id, payment_id)
);
CREATE UNIQUE INDEX fiscal_document_payments_one_live ON public.fiscal_document_payments (payment_id) WHERE active;
CREATE INDEX idx_fiscal_document_payments_payment ON public.fiscal_document_payments (payment_id);

CREATE FUNCTION public.guard_fiscal_document_payment() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF COALESCE(current_setting('tirumi.fiscal_ctx', true), '') <> 'on' THEN
    RAISE EXCEPTION 'fiscal_document_payments change only inside the fiscal functions' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Fiscal document links are never deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.document_id <> OLD.document_id OR NEW.payment_id <> OLD.payment_id OR (NEW.active AND NOT OLD.active)) THEN
    RAISE EXCEPTION 'A closed fiscal document link cannot be reopened' USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.fiscal_document_payments
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('fiscal_documents', 'document_id');
CREATE TRIGGER ab_guard_fiscal_document_payment BEFORE INSERT OR DELETE OR UPDATE ON public.fiscal_document_payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_fiscal_document_payment();

/** A fiscal document keeps its check. */
CREATE FUNCTION public.guard_fiscal_document_check() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.check_id IS DISTINCT FROM OLD.check_id THEN
    RAISE EXCEPTION 'A fiscal document keeps its check' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ad_guard_fiscal_document_check BEFORE UPDATE ON public.fiscal_documents
  FOR EACH ROW EXECUTE FUNCTION public.guard_fiscal_document_check();

ALTER TABLE public.fiscal_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_article_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_document_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read fiscal articles" ON public.fiscal_articles FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read fiscal document links" ON public.fiscal_document_payments FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
REVOKE ALL ON TABLE public.fiscal_articles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.fiscal_article_counters FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.fiscal_document_payments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.fiscal_articles TO authenticated;
GRANT SELECT ON TABLE public.fiscal_document_payments TO authenticated;
GRANT ALL ON TABLE public.fiscal_articles TO service_role;
GRANT ALL ON TABLE public.fiscal_article_counters TO service_role;
GRANT ALL ON TABLE public.fiscal_document_payments TO service_role;

-- ======================================================================= the "fiscal device blocked" state (G10)

CREATE FUNCTION public.fiscal_blocking_category(_category text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$ SELECT COALESCE(_category, '') IN ('paper', 'z_required', 'servicer', 'link', 'identity') $$;

CREATE TABLE public.fiscal_device_state (
    connector_id uuid PRIMARY KEY REFERENCES public.connectors(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    blocked boolean NOT NULL DEFAULT false,
    category text,
    reason text,
    since timestamptz,
    -- For z_required: the device's Z counter when it was blocked; a status read with another counter proves a Z was made.
    z_marker text,
    last_info jsonb,
    last_info_at timestamptz,
    last_ok_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fiscal_device_state_blocked_check CHECK (NOT blocked OR (category IS NOT NULL AND reason IS NOT NULL AND since IS NOT NULL))
);
ALTER TABLE public.fiscal_device_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read fiscal device state" ON public.fiscal_device_state FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
REVOKE ALL ON TABLE public.fiscal_device_state FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.fiscal_device_state TO authenticated;
GRANT ALL ON TABLE public.fiscal_device_state TO service_role;
CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.fiscal_device_state
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('connectors', 'connector_id');

/** Block a connection's fiscal device (or keep it blocked), with the reason staff will read. */
CREATE FUNCTION public.fiscal_state_block(_connector uuid, _category text, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_marker text;
  v_venue uuid;
BEGIN
  SELECT venue_id INTO v_venue FROM public.connectors WHERE id = _connector;
  IF v_venue IS NULL THEN RETURN; END IF;
  PERFORM public.use_venue(v_venue);
  SELECT COALESCE(last_info ->> 'z_number', last_info ->> 'daily_reports') INTO v_marker
    FROM public.fiscal_device_state WHERE connector_id = _connector;
  INSERT INTO public.fiscal_device_state(connector_id, venue_id, blocked, category, reason, since, z_marker, updated_at)
  VALUES (_connector, v_venue, true, _category, left(_reason, 500), now(), v_marker, now())
  ON CONFLICT (connector_id) DO UPDATE SET
    blocked = true, category = EXCLUDED.category, reason = EXCLUDED.reason,
    since = CASE WHEN public.fiscal_device_state.blocked AND public.fiscal_device_state.category = EXCLUDED.category
                 THEN public.fiscal_device_state.since ELSE now() END,
    z_marker = EXCLUDED.z_marker, updated_at = now();
END;
$$;

CREATE FUNCTION public.fiscal_state_clear(_connector uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  UPDATE public.fiscal_device_state
     SET blocked = false, category = NULL, reason = NULL, since = NULL, z_marker = NULL, last_ok_at = now(), updated_at = now()
   WHERE connector_id = _connector AND blocked;
END;
$$;

/** Why this connection may not take a fiscal request now, or NULL. */
CREATE FUNCTION public.fiscal_blocked_reason(_connector uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN blocked THEN COALESCE(category, '') || ': ' || COALESCE(reason, '') END
    FROM public.fiscal_device_state WHERE connector_id = _connector;
$$;

/** Staff: is the venue's fiscal device usable? (for the till and the Connections page) */
CREATE FUNCTION public.fiscal_device_status() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_conn public.connectors;
  v_s public.fiscal_device_state;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_conn := public.fiscal_active_connector(v_venue);
  IF v_conn.id IS NULL THEN
    RETURN jsonb_build_object('automatic', false, 'blocked', false);
  END IF;
  SELECT * INTO v_s FROM public.fiscal_device_state WHERE connector_id = v_conn.id;
  RETURN jsonb_strip_nulls(jsonb_build_object(
    'automatic', true, 'adapter', v_conn.adapter, 'connector_id', v_conn.id,
    'blocked', COALESCE(v_s.blocked, false), 'category', v_s.category, 'reason', v_s.reason, 'since', v_s.since,
    'last_ok_at', v_s.last_ok_at, 'last_info_at', v_s.last_info_at));
END;
$$;

-- ======================================================================= device commands (G7, G8, G11, G12, G17, G18)

CREATE TABLE public.fiscal_commands (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    connector_id uuid REFERENCES public.connectors(id) ON DELETE SET NULL,
    kind text NOT NULL,
    command jsonb NOT NULL,
    status text NOT NULL DEFAULT 'requested',
    result jsonb,
    error text,
    category text,
    attempts integer NOT NULL DEFAULT 0,
    requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    requested_at timestamptz NOT NULL DEFAULT now(),
    dispatched_at timestamptz,
    lease_until timestamptz,
    completed_at timestamptz,
    idempotency_key text NOT NULL,
    CONSTRAINT fiscal_commands_kind_check CHECK (kind IN ('device_info', 'report', 'cash', 'duplicate', 'text', 'cancel', 'articles_read', 'articles_write')),
    CONSTRAINT fiscal_commands_status_check CHECK (status IN ('requested', 'done', 'failed', 'unknown')),
    CONSTRAINT fiscal_commands_command_check CHECK (jsonb_typeof(command) = 'object' AND command ->> 'kind' = kind),
    CONSTRAINT fiscal_commands_idempotency_key_check CHECK (char_length(idempotency_key) BETWEEN 8 AND 200),
    CONSTRAINT fiscal_commands_venue_idempotency_key_key UNIQUE (venue_id, idempotency_key)
);
CREATE INDEX idx_fiscal_commands_venue ON public.fiscal_commands (venue_id, requested_at DESC);
CREATE INDEX idx_fiscal_commands_due ON public.fiscal_commands (connector_id, requested_at) WHERE status = 'requested';

CREATE FUNCTION public.guard_fiscal_command() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF COALESCE(current_setting('tirumi.fiscal_ctx', true), '') <> 'on' THEN
    RAISE EXCEPTION 'fiscal_commands change only inside the fiscal functions' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Fiscal commands are never deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status IN ('done', 'failed') AND NEW.status <> OLD.status THEN
      RAISE EXCEPTION 'A finished device command is final' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.kind <> OLD.kind OR NEW.command <> OLD.command OR NEW.idempotency_key <> OLD.idempotency_key OR NEW.venue_id <> OLD.venue_id THEN
      RAISE EXCEPTION 'A device command keeps its kind, content and key' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.fiscal_commands
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('connectors', 'connector_id');
CREATE TRIGGER ab_guard_fiscal_command BEFORE INSERT OR DELETE OR UPDATE ON public.fiscal_commands
  FOR EACH ROW EXECUTE FUNCTION public.guard_fiscal_command();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.fiscal_commands
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();
ALTER TABLE public.fiscal_commands ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read fiscal commands" ON public.fiscal_commands FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
REVOKE ALL ON TABLE public.fiscal_commands FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.fiscal_commands TO authenticated;
GRANT ALL ON TABLE public.fiscal_commands TO service_role;

/** The permission a command needs: reading is for any staff, printing and money movements are not. */
CREATE FUNCTION public.fiscal_command_permission(_kind text, _command jsonb) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE
    WHEN _kind IN ('device_info', 'articles_read') THEN NULL
    WHEN _kind = 'report' AND _command ->> 'report' = 'x' THEN 'payment.record'
    WHEN _kind = 'report' THEN 'shift.manage'
    WHEN _kind = 'cash' THEN 'cash.move'
    WHEN _kind IN ('duplicate', 'text', 'cancel') THEN 'payment.record'
    ELSE 'ADMIN'
  END;
$$;

/** Check the shape of a command; returns an error text or NULL. */
CREATE FUNCTION public.fiscal_command_problem(_command jsonb) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
DECLARE
  v_kind text := _command ->> 'kind';
  v_item jsonb;
BEGIN
  IF jsonb_typeof(_command) <> 'object' THEN RETURN 'A command is an object'; END IF;
  CASE v_kind
    WHEN 'device_info', 'cancel' THEN NULL;
    WHEN 'report' THEN
      IF COALESCE(_command ->> 'report', '') NOT IN ('x', 'z', 'periodic') THEN RETURN 'report is x, z or periodic'; END IF;
      IF _command ->> 'report' = 'periodic' AND (COALESCE(_command ->> 'from', '') !~ '^\d{4}-\d{2}-\d{2}' OR COALESCE(_command ->> 'to', '') !~ '^\d{4}-\d{2}-\d{2}') THEN
        RETURN 'A periodic report needs from and to as dates (YYYY-MM-DD)';
      END IF;
    WHEN 'cash' THEN
      IF COALESCE(_command ->> 'direction', '') NOT IN ('in', 'out') THEN RETURN 'direction is in or out'; END IF;
      IF COALESCE(_command ->> 'method', '') NOT IN ('cash', 'pos_terminal', 'card_online', 'bank_transfer', 'voucher') THEN RETURN 'method is cash, pos_terminal, card_online, bank_transfer or voucher'; END IF;
      IF COALESCE(_command ->> 'amount_minor', '') !~ '^[0-9]{1,12}$' OR (_command ->> 'amount_minor')::bigint < 1 THEN RETURN 'amount_minor is a whole number above zero'; END IF;
    WHEN 'duplicate' THEN
      IF COALESCE(_command ->> 'document', '') NOT IN ('receipt', 'refund', 'daily', 'x', 'periodic') THEN RETURN 'document is receipt, refund, daily, x or periodic'; END IF;
      IF _command ? 'number' AND COALESCE(_command ->> 'number', '') !~ '^[0-9]{1,10}$' THEN RETURN 'number is digits'; END IF;
    WHEN 'text' THEN
      IF char_length(btrim(COALESCE(_command ->> 'text', ''))) NOT BETWEEN 1 AND 500 THEN RETURN 'text is 1 to 500 characters'; END IF;
    WHEN 'articles_read' THEN
      IF COALESCE(_command ->> 'from', '') !~ '^[0-9]{1,7}$' OR COALESCE(_command ->> 'to', '') !~ '^[0-9]{1,7}$'
         OR (_command ->> 'from')::int < 1 OR (_command ->> 'to')::int < (_command ->> 'from')::int
         OR (_command ->> 'to')::int - (_command ->> 'from')::int >= 1000 THEN
        RETURN 'Read at most 1000 articles at a time (from..to, PLU numbers)';
      END IF;
    WHEN 'articles_write' THEN
      IF jsonb_typeof(_command -> 'items') <> 'array' OR jsonb_array_length(_command -> 'items') NOT BETWEEN 1 AND 500 THEN RETURN 'items is a list of 1 to 500 articles'; END IF;
      FOR v_item IN SELECT * FROM jsonb_array_elements(_command -> 'items') LOOP
        IF COALESCE(v_item ->> 'code', '') !~ '^[0-9]{1,50}$' OR char_length(btrim(COALESCE(v_item ->> 'name', ''))) NOT BETWEEN 1 AND 128
           OR COALESCE(v_item ->> 'price_minor', '') !~ '^[0-9]{1,9}$' OR (v_item ->> 'price_minor')::bigint < 1
           OR COALESCE(v_item ->> 'tax_group', '') !~ '^[A-Z]$' THEN
          RETURN 'Each article needs a numeric code, a name, a price above zero and a tax group letter';
        END IF;
      END LOOP;
    ELSE RETURN 'Unknown device command';
  END CASE;
  RETURN NULL;
END;
$$;

/** Staff or manager: ask the venue's fiscal device to do something (a status read, a report ...). */
CREATE FUNCTION public.fiscal_command_request(_command jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_replay jsonb;
  v_conn public.connectors;
  v_problem text;
  v_perm text;
  v_cmd public.fiscal_commands;
BEGIN
  IF v_venue IS NULL OR NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  v_problem := public.fiscal_command_problem(_command);
  IF v_problem IS NOT NULL THEN RAISE EXCEPTION '%', v_problem USING ERRCODE = 'invalid_parameter_value'; END IF;
  v_perm := public.fiscal_command_permission(_command ->> 'kind', _command);
  IF v_perm = 'ADMIN' THEN
    IF NOT public.can_admin(v_venue) THEN
      RAISE EXCEPTION 'Only a manager can do this on the fiscal device' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF v_perm IS NOT NULL AND NOT public.has_permission(v_venue, v_perm) THEN
    RAISE EXCEPTION 'You are not allowed to do this (%): ask a manager', v_perm USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_replay := public.idem_begin('fiscal_command_request', _idempotency_key, _command);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_conn := public.fiscal_active_connector(v_venue);
  IF v_conn.id IS NULL OR NOT public.fiscal_adapter_needs_agent(v_conn.adapter) THEN
    RAISE EXCEPTION 'This restaurant has no fiscal device on a venue agent switched on' USING ERRCODE = 'feature_not_supported';
  END IF;
  PERFORM set_config('tirumi.fiscal_ctx', 'on', true);
  INSERT INTO public.fiscal_commands(venue_id, connector_id, kind, command, requested_by, idempotency_key)
  VALUES (v_venue, v_conn.id, _command ->> 'kind', _command, auth.uid(), 'cmd:' || _idempotency_key)
  RETURNING * INTO v_cmd;
  PERFORM public.write_audit('fiscal.command_requested', 'fiscal_command', v_cmd.id, NULL,
    jsonb_build_object('kind', v_cmd.kind, 'connector_id', v_conn.id, 'adapter', v_conn.adapter), NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('fiscal_command_request', _idempotency_key, jsonb_build_object('command_id', v_cmd.id, 'status', v_cmd.status));
END;
$$;

/** Hand out device commands to the venue agent: a command that changes the device goes out once; a read may go out again. */
CREATE FUNCTION public.fiscal_claim_commands(_agent uuid, _limit integer, _lease_seconds integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_row record;
  v_jobs jsonb := '[]'::jsonb;
  v_flag public.venue_features;
BEGIN
  PERFORM set_config('tirumi.fiscal_ctx', 'on', true);
  -- A command that changes the device and was handed out but never answered: unknown, never run again.
  UPDATE public.fiscal_commands
     SET status = 'unknown', error = 'No answer from the venue agent before the lease ran out; the device may have run it',
         lease_until = NULL, completed_at = now()
   WHERE status = 'requested' AND dispatched_at IS NOT NULL AND lease_until < now()
     AND kind NOT IN ('device_info', 'articles_read');
  -- A read that was handed out 6 times without an answer stops.
  UPDATE public.fiscal_commands
     SET status = 'failed', error = 'The venue agent did not answer', category = 'link', lease_until = NULL, completed_at = now()
   WHERE status = 'requested' AND dispatched_at IS NOT NULL AND lease_until < now() AND attempts >= 6
     AND kind IN ('device_info', 'articles_read');

  FOR v_row IN
    SELECT k.id AS command_id, k.command, k.dispatched_at, c.*
      FROM public.fiscal_commands k
      JOIN public.connectors c ON c.id = k.connector_id
     WHERE c.enabled AND c.kind = 'fiscal' AND c.agent_id = _agent AND k.status = 'requested'
       AND public.feature_enabled(c.venue_id, public.fiscal_adapter_flag(c.adapter))
       AND public.fiscal_adapter_allowed(public.fiscal_venue_jurisdiction(c.venue_id), c.adapter)
       AND (k.dispatched_at IS NULL OR (k.kind IN ('device_info', 'articles_read') AND k.lease_until < now()))
     ORDER BY k.requested_at
     LIMIT GREATEST(LEAST(COALESCE(_limit, 20), 100), 1)
       FOR UPDATE OF k SKIP LOCKED
  LOOP
    UPDATE public.fiscal_commands
       SET dispatched_at = now(), lease_until = now() + make_interval(secs => _lease_seconds), attempts = attempts + 1
     WHERE id = v_row.command_id;
    SELECT * INTO v_flag FROM public.venue_features
     WHERE venue_id = v_row.venue_id AND feature = public.fiscal_adapter_flag(v_row.adapter);
    v_jobs := v_jobs || jsonb_build_object(
      'command_id', v_row.command_id, 'connector_id', v_row.id, 'adapter', v_row.adapter,
      'jurisdiction', public.fiscal_venue_jurisdiction(v_row.venue_id), 'config', v_row.config,
      'flag_enabled', COALESCE(v_flag.enabled, false),
      'legal_opinion_ref', nullif(btrim(COALESCE(v_flag.config ->> 'legal_opinion_ref', '')), ''),
      'command', v_row.command);
  END LOOP;
  RETURN v_jobs;
END;
$$;

/** The agent's answer to a device command; also moves the "blocked" state (a status read that passes clears it). */
CREATE FUNCTION public.fiscal_record_command_result(_command_id uuid, _result jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_cmd public.fiscal_commands;
  v_status text := _result ->> 'status';
  v_cat text := nullif(_result ->> 'category', '');
  v_err text := left(COALESCE(_result ->> 'error', ''), 500);
  v_data jsonb := _result -> 'data';
  v_state public.fiscal_device_state;
  v_marker text;
  v_mismatch text;
BEGIN
  IF v_status NOT IN ('ok', 'failed', 'unknown') THEN
    RAISE EXCEPTION 'A command result is ok, failed or unknown' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO v_cmd FROM public.fiscal_commands WHERE id = _command_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Device command not found' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM public.use_venue(v_cmd.venue_id);
  PERFORM set_config('tirumi.fiscal_ctx', 'on', true);
  IF v_cmd.status IN ('done', 'failed') THEN
    RETURN jsonb_build_object('command_id', v_cmd.id, 'status', v_cmd.status, 'replayed', true);
  END IF;

  UPDATE public.fiscal_commands
     SET status = CASE v_status WHEN 'ok' THEN 'done' WHEN 'failed' THEN 'failed' ELSE 'unknown' END,
         result = _result, error = nullif(v_err, ''), category = v_cat, lease_until = NULL, completed_at = now()
   WHERE id = v_cmd.id RETURNING * INTO v_cmd;

  IF v_cmd.connector_id IS NOT NULL THEN
    IF v_status = 'ok' AND v_cmd.kind = 'device_info' AND v_data IS NOT NULL THEN
      v_marker := COALESCE(v_data ->> 'z_number', v_data ->> 'daily_reports');
      INSERT INTO public.fiscal_device_state(connector_id, venue_id, last_info, last_info_at)
      VALUES (v_cmd.connector_id, v_cmd.venue_id, v_data, now())
      ON CONFLICT (connector_id) DO UPDATE SET last_info = EXCLUDED.last_info, last_info_at = now(), updated_at = now();
      SELECT * INTO v_state FROM public.fiscal_device_state WHERE connector_id = v_cmd.connector_id;
      IF COALESCE((v_data ->> 'identity_ok')::boolean, true) = false THEN
        SELECT string_agg(m, '; ') INTO v_mismatch FROM jsonb_array_elements_text(COALESCE(v_data -> 'identity_mismatches', '[]'::jsonb)) m;
        PERFORM public.fiscal_state_block(v_cmd.connector_id, 'identity', COALESCE(v_mismatch, 'This is not the device the connection was set up for'));
      ELSIF v_state.blocked THEN
        -- A status read that passes clears the block; for "Z required" it must show the Z counter moved.
        IF v_state.category <> 'z_required' OR (v_state.z_marker IS NOT NULL AND v_marker IS NOT NULL AND v_marker IS DISTINCT FROM v_state.z_marker) THEN
          PERFORM public.fiscal_state_clear(v_cmd.connector_id);
        END IF;
      ELSE
        UPDATE public.fiscal_device_state SET last_ok_at = now() WHERE connector_id = v_cmd.connector_id;
      END IF;
    ELSIF v_status = 'ok' AND v_cmd.kind = 'report' AND v_cmd.command ->> 'report' = 'z' THEN
      UPDATE public.fiscal_device_state SET last_ok_at = now() WHERE connector_id = v_cmd.connector_id;
      SELECT * INTO v_state FROM public.fiscal_device_state WHERE connector_id = v_cmd.connector_id;
      IF v_state.blocked AND v_state.category = 'z_required' THEN PERFORM public.fiscal_state_clear(v_cmd.connector_id); END IF;
    ELSIF v_status = 'failed' AND public.fiscal_blocking_category(v_cat) THEN
      PERFORM public.fiscal_state_block(v_cmd.connector_id, v_cat, v_err);
    END IF;
  END IF;

  PERFORM public.write_audit('fiscal.command_' || CASE v_status WHEN 'ok' THEN 'done' ELSE v_status END, 'fiscal_command', v_cmd.id, NULL,
    jsonb_strip_nulls(jsonb_build_object('kind', v_cmd.kind, 'error', nullif(v_err, ''), 'category', v_cat)), NULL, NULL, v_cmd.idempotency_key);
  RETURN jsonb_build_object('command_id', v_cmd.id, 'status', v_cmd.status);
END;
$$;

-- ======================================================================= replaced F functions
-- Everything below is the F function as merged (20261208000100), with the changes marked "i2-fiscal".

DROP FUNCTION public.fiscal_build_request(uuid, text);

/**
 * The FiscalReceiptRequest of a payment (without idempotency_key), or
 * {"error": …} when no receipt can be built from it. Lines come from the
 * payment's allocations (split by item); a payment without allocations is
 * itemised only when it settles the whole check alone. Tips are not on the
 * receipt.
 * i2-fiscal: every line carries its order_item_id and, when _with_codes, the venue's article_code; a line's name
 * includes its chosen options; a refund finds its original receipt through the check-level link table too.
 */
CREATE FUNCTION public.fiscal_build_request(_payment_id uuid, _kind text, _with_codes boolean DEFAULT false) RETURNS jsonb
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
  IF _kind = 'refund' THEN
    -- i2-fiscal: every refund names the receipt it reverses (F loaded it only for a refund without lines).
    SELECT * INTO v_orig FROM public.payments WHERE id = v_pay.refund_of;
    v_orig_doc := public.fiscal_issued_document(v_pay.refund_of);
    IF v_orig.id IS NULL OR v_orig_doc.id IS NULL THEN
      RETURN jsonb_build_object('error', 'The original sale has no fiscal receipt to refund');
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM public.payment_allocations WHERE payment_id = v_pay.id) THEN
    SELECT COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'name', public.fiscal_line_name(mi.name, oi.modifiers), 'quantity', pa.quantity,
             'unit_price_minor', oi.unit_price_minor,
             'tax_rate_bp', COALESCE(mi.tax_rate_bp, v_default_bp),
             'tax_label', mi.tax_label,
             'discount_minor', GREATEST(round(oi.unit_price_minor * pa.quantity)::bigint - pa.amount_minor, 0),
             'order_item_id', oi.id,
             'article_code', CASE WHEN _with_codes THEN public.fiscal_article_code(v_pay.venue_id, oi.menu_item_id, oi.modifiers, mi.name,
                                      COALESCE(mi.tax_rate_bp, v_default_bp), mi.tax_label, oi.unit_price_minor)::text END))
             ORDER BY oi.created_at, oi.id), '[]'::jsonb),
           COALESCE(sum(LEAST(pa.amount_minor, round(oi.unit_price_minor * pa.quantity)::bigint)), 0)
      INTO v_lines, v_total
      FROM public.payment_allocations pa
      JOIN public.order_items oi ON oi.id = pa.order_item_id
      LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     WHERE pa.payment_id = v_pay.id;
  ELSIF _kind = 'refund' THEN
    -- A refund without lines reverses its whole original sale, as it was fiscalised.
    IF v_orig_doc.check_id IS NOT NULL THEN
      -- The original receipt covered the whole check (several payments): a refund of one payment needs its items.
      RETURN jsonb_build_object('error', 'The original receipt covers the whole check: a refund needs the refunded items (split by item)');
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
                                             item_id uuid, line_adj bigint, total bigint, menu_item uuid, mods jsonb, raw_name text) ON COMMIT DROP;
    DELETE FROM _f_lines;
    INSERT INTO _f_lines
    SELECT row_number() OVER (ORDER BY oi.created_at, oi.id), public.fiscal_line_name(mi.name, oi.modifiers),
           oi.quantity - COALESCE((to_jsonb(oi) ->> 'voided_quantity')::integer, 0),
           oi.unit_price_minor, COALESCE(mi.tax_rate_bp, v_default_bp), mi.tax_label, oi.id,
           COALESCE((SELECT sum(a.amount_minor) FROM public.check_adjustments a
                      WHERE a.check_id = v_pay.check_id AND a.order_item_id = oi.id AND a.voided_at IS NULL), 0),
           0, oi.menu_item_id, oi.modifiers, mi.name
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
    SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name', name, 'quantity', qty, 'unit_price_minor', unit, 'tax_rate_bp', bp,
                                        'tax_label', label, 'discount_minor', LEAST(line_adj, total), 'order_item_id', item_id,
                                        'article_code', CASE WHEN _with_codes THEN public.fiscal_article_code(v_pay.venue_id, menu_item, mods, raw_name, bp, label, unit)::text END))
                     ORDER BY n),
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

/** i2-fiscal: the issued receipt that covers a payment (directly, or as one of a check's payments), or NULL. */
CREATE FUNCTION public.fiscal_issued_document(_payment_id uuid) RETURNS public.fiscal_documents
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT d.* FROM public.fiscal_documents d
   WHERE d.kind = 'receipt' AND d.status = 'issued'
     AND (d.payment_id = _payment_id
          OR d.id IN (SELECT l.document_id FROM public.fiscal_document_payments l WHERE l.payment_id = _payment_id))
   ORDER BY d.requested_at LIMIT 1;
$$;

/**
 * i2-fiscal: ONE receipt for a settled check (table_sessions.id): every sale payment of the check that has no live
 * fiscal document, with one payment row per method, and every line not already on a live document. The lines must
 * add up to the payments (net of tips) or no request is made.
 */
CREATE FUNCTION public.fiscal_build_check_request(_check_id uuid, _with_codes boolean DEFAULT false) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_ids uuid[];
  v_net bigint;
  v_pay jsonb;
  v_cashier text;
  v_default_bp integer;
  v_lines jsonb;
  v_total bigint := 0;
  v_adj bigint;
  v_gross bigint;
  v_spread bigint;
  v_share bigint;
  v_line record;
  v_count integer;
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Check not found'); END IF;
  SELECT COALESCE(default_tax_rate_bp, 1700) INTO v_default_bp FROM public.restaurant_settings WHERE venue_id = v_session.venue_id;
  v_default_bp := COALESCE(v_default_bp, 1700);

  SELECT array_agg(p.id ORDER BY p.created_at, p.id), COALESCE(sum(p.amount_minor - p.tip_minor), 0) INTO v_ids, v_net
    FROM public.payments p
   WHERE p.check_id = _check_id AND p.kind = 'sale' AND p.status = 'recorded' AND p.amount_minor - p.tip_minor > 0
     AND p.fiscal_receipt_number IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.fiscal_document_payments l WHERE l.payment_id = p.id AND l.active)
     AND NOT EXISTS (SELECT 1 FROM public.fiscal_documents d WHERE d.payment_id = p.id AND d.kind = 'receipt'
                        AND d.status IN ('requested', 'unknown', 'issued'));
  IF v_ids IS NULL THEN
    RETURN jsonb_build_object('error', 'Nothing to fiscalise: every payment of this check already has a fiscal receipt');
  END IF;
  SELECT jsonb_agg(jsonb_build_object('method', x.m, 'amount_minor', x.s) ORDER BY x.m) INTO v_pay
    FROM (SELECT p.method AS m, sum(p.amount_minor - p.tip_minor) AS s FROM public.payments p WHERE p.id = ANY (v_ids) GROUP BY p.method) x;

  SELECT COALESCE(sum(a.amount_minor), 0) INTO v_adj
    FROM public.check_adjustments a WHERE a.check_id = _check_id AND a.voided_at IS NULL;
  CREATE TEMP TABLE IF NOT EXISTS _fc_lines (n integer, oi uuid, raw_name text, mods jsonb, menu_item uuid, qty integer, unit bigint, bp integer,
                                            label text, line_adj bigint, total bigint, covered_qty numeric, covered_disc bigint) ON COMMIT DROP;
  DELETE FROM _fc_lines;
  INSERT INTO _fc_lines
  SELECT row_number() OVER (ORDER BY oi.created_at, oi.id), oi.id, mi.name, oi.modifiers, oi.menu_item_id,
         oi.quantity - oi.voided_quantity, oi.unit_price_minor, COALESCE(mi.tax_rate_bp, v_default_bp), mi.tax_label,
         COALESCE((SELECT sum(a.amount_minor) FROM public.check_adjustments a
                    WHERE a.check_id = _check_id AND a.order_item_id = oi.id AND a.voided_at IS NULL), 0), 0, 0, 0
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
   WHERE o.table_session_id = _check_id
     AND o.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled') AND o.released_to_kitchen_at IS NOT NULL
     AND oi.quantity - oi.voided_quantity > 0;
  UPDATE _fc_lines SET total = unit * qty;
  SELECT COALESCE(sum(total), 0), count(*) INTO v_gross, v_count FROM _fc_lines;
  IF v_count = 0 THEN RETURN jsonb_build_object('error', 'The check has no lines'); END IF;
  -- Check-wide adjustments are spread over the lines by value, the remainder on the first lines (as for one payment).
  v_spread := v_adj - (SELECT COALESCE(sum(line_adj), 0) FROM _fc_lines);
  IF v_spread > 0 AND v_gross > 0 THEN
    FOR v_line IN SELECT * FROM _fc_lines ORDER BY n LOOP
      v_share := (v_spread * v_line.total) / v_gross;
      UPDATE _fc_lines SET line_adj = line_adj + v_share WHERE n = v_line.n;
    END LOOP;
    v_share := v_spread - ((SELECT COALESCE(sum(line_adj), 0) FROM _fc_lines) - (v_adj - v_spread));
    FOR v_line IN SELECT * FROM _fc_lines ORDER BY n LOOP
      EXIT WHEN v_share <= 0;
      UPDATE _fc_lines SET line_adj = line_adj + 1 WHERE n = v_line.n AND line_adj < total;
      IF FOUND THEN v_share := v_share - 1; END IF;
    END LOOP;
  END IF;
  -- What an earlier live document already carries of each line (a check settled, reopened and settled again).
  UPDATE _fc_lines l SET covered_qty = c.q, covered_disc = c.d
    FROM (SELECT (e ->> 'order_item_id')::uuid AS oi, sum((e ->> 'quantity')::numeric) AS q,
                 sum(COALESCE((e ->> 'discount_minor')::bigint, 0)) AS d
            FROM public.fiscal_documents d, jsonb_array_elements(COALESCE(d.request -> 'lines', '[]'::jsonb)) e
           WHERE d.kind = 'receipt' AND d.status IN ('requested', 'unknown', 'issued') AND e ? 'order_item_id'
             AND (d.check_id = _check_id OR d.payment_id IN (SELECT id FROM public.payments WHERE check_id = _check_id))
           GROUP BY 1) c
   WHERE c.oi = l.oi;
  DELETE FROM _fc_lines WHERE qty - covered_qty <= 0;
  IF NOT EXISTS (SELECT 1 FROM _fc_lines) THEN
    DELETE FROM _fc_lines;
    RETURN jsonb_build_object('error', 'Nothing to fiscalise: every line of this check is already on a fiscal receipt');
  END IF;
  SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'name', public.fiscal_line_name(raw_name, mods), 'quantity', qty - covered_qty, 'unit_price_minor', unit, 'tax_rate_bp', bp,
           'tax_label', label, 'discount_minor', LEAST(GREATEST(line_adj - covered_disc, 0), unit * (qty - covered_qty)::bigint),
           'order_item_id', oi,
           'article_code', CASE WHEN _with_codes THEN public.fiscal_article_code(v_session.venue_id, menu_item, mods, raw_name, bp, label, unit)::text END))
           ORDER BY n),
         COALESCE(sum(unit * (qty - covered_qty)::bigint - LEAST(GREATEST(line_adj - covered_disc, 0), unit * (qty - covered_qty)::bigint)), 0)
    INTO v_lines, v_total FROM _fc_lines;
  DELETE FROM _fc_lines;
  IF v_total <> v_net THEN
    RETURN jsonb_build_object('error', format('The items (%s) do not add up to the payments (%s): fix the check or split by item',
                                              public.from_minor(v_total), public.from_minor(v_net)));
  END IF;

  SELECT w.display_name INTO v_cashier FROM public.waiters w
    JOIN public.payments p ON p.waiter_id = w.id WHERE p.id = v_ids[array_length(v_ids, 1)];
  RETURN jsonb_strip_nulls(jsonb_build_object(
    'venue_id', v_session.venue_id, 'payment_id', v_ids[1], 'payment_ids', to_jsonb(v_ids), 'check_id', _check_id, 'kind', 'receipt',
    'currency', public.till_currency(v_session.venue_id),
    'issued_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'cashier_label', COALESCE(nullif(btrim(v_cashier), ''), 'Blagajna'),
    'lines', v_lines, 'payments', v_pay));
END;
$$;

/**
 * Create the fiscal document of a payment for an adapter, once. Returns the
 * existing live document when there is one (same key or same payment and
 * kind), so a replay can never issue a second receipt.
 * i2-fiscal: a blocked device gets a closed 'failed' document that says why, and a Tring document gets article codes.
 */
CREATE OR REPLACE FUNCTION public.fiscal_request_internal(_payment_id uuid, _connector public.connectors, _kind text, _key text)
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
  v_blocked text;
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
  IF EXISTS (SELECT 1 FROM public.fiscal_document_payments l WHERE l.payment_id = _payment_id AND l.active) AND _kind = 'receipt' THEN
    SELECT d.* INTO v_doc FROM public.fiscal_documents d
      JOIN public.fiscal_document_payments l ON l.document_id = d.id WHERE l.payment_id = _payment_id AND l.active;
    RETURN v_doc;
  END IF;

  v_blocked := public.fiscal_blocked_reason(_connector.id);
  IF v_blocked IS NOT NULL THEN
    v_req := jsonb_build_object('error', 'The fiscal device is blocked (' || v_blocked || '). Nothing was asked of it');
  ELSE
    v_req := public.fiscal_build_request(_payment_id, _kind, _connector.adapter = 'ba-fbih-tring');
  END IF;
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

/**
 * i2-fiscal: the check-level counterpart of fiscal_request_internal. One document for the check, linked to every
 * payment it covers; the same key (check + settlement) returns the same document.
 */
CREATE FUNCTION public.fiscal_request_check_internal(_check_id uuid, _connector public.connectors, _key text)
RETURNS public.fiscal_documents
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_doc public.fiscal_documents;
  v_session public.table_sessions;
  v_req jsonb;
  v_blocked text;
  v_pid uuid;
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM public.use_venue(v_session.venue_id);
  PERFORM set_config('tirumi.fiscal_ctx', 'on', true);
  SELECT * INTO v_doc FROM public.fiscal_documents WHERE venue_id = v_session.venue_id AND idempotency_key = _key;
  IF FOUND THEN RETURN v_doc; END IF;
  -- Serialise two settlements of the same check.
  PERFORM 1 FROM public.table_sessions WHERE id = _check_id FOR UPDATE;

  v_blocked := public.fiscal_blocked_reason(_connector.id);
  IF v_blocked IS NOT NULL THEN
    v_req := jsonb_build_object('error', 'The fiscal device is blocked (' || v_blocked || '). Nothing was asked of it');
  ELSE
    v_req := public.fiscal_build_check_request(_check_id, _connector.adapter = 'ba-fbih-tring');
  END IF;
  IF v_req ? 'error' THEN
    INSERT INTO public.fiscal_documents(venue_id, check_id, connector_id, adapter, kind, status, environment,
                                        request, error, retryable, completed_at, idempotency_key, created_by)
    VALUES (v_session.venue_id, _check_id, _connector.id, _connector.adapter, 'receipt', 'failed',
            CASE WHEN _connector.adapter = 'ba-fbih-tring' THEN 'emulator' ELSE 'test' END,
            '{}'::jsonb, v_req ->> 'error', false, now(), _key, auth.uid())
    RETURNING * INTO v_doc;
    PERFORM public.fiscal_emit('fiscal.failed', v_doc);
    PERFORM public.write_audit('fiscal.failed', 'fiscal_document', v_doc.id, NULL,
      jsonb_build_object('check_id', _check_id, 'adapter', _connector.adapter, 'error', v_doc.error), NULL, NULL, _key);
    RETURN v_doc;
  END IF;

  INSERT INTO public.fiscal_documents(venue_id, payment_id, check_id, connector_id, adapter, kind, status, environment,
                                      request, idempotency_key, created_by)
  VALUES (v_session.venue_id, NULL, _check_id, _connector.id, _connector.adapter, 'receipt', 'requested',
          CASE WHEN _connector.adapter = 'ba-fbih-tring' THEN 'emulator' ELSE 'test' END,
          v_req || jsonb_build_object('idempotency_key', _key), _key, auth.uid())
  RETURNING * INTO v_doc;
  FOR v_pid IN SELECT jsonb_array_elements_text(v_req -> 'payment_ids')::uuid LOOP
    INSERT INTO public.fiscal_document_payments(document_id, payment_id, venue_id) VALUES (v_doc.id, v_pid, v_session.venue_id);
  END LOOP;
  PERFORM public.fiscal_emit('fiscal.requested', v_doc);
  RETURN v_doc;
END;
$$;

/** Staff: one fiscal receipt for a settled check, now (any receipt mode; a person asking, not the dispatcher). */
CREATE FUNCTION public.fiscal_request_check(_check_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_replay jsonb;
  v_conn public.connectors;
  v_doc public.fiscal_documents;
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found'; END IF;
  IF NOT public.can_staff(v_session.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_session.venue_id);
  IF NOT public.has_permission(v_session.venue_id, 'payment.record') THEN
    RAISE EXCEPTION 'You are not allowed to do this (payment.record): ask a manager' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_replay := public.idem_begin('fiscal_request_check', _idempotency_key, jsonb_build_object('check', _check_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_conn := public.fiscal_active_connector(v_session.venue_id);
  IF v_conn.id IS NULL THEN
    RAISE EXCEPTION 'This restaurant has no automatic fiscal adapter switched on' USING ERRCODE = 'feature_not_supported';
  END IF;
  IF v_conn.adapter <> 'ba-fbih-tring' THEN
    RAISE EXCEPTION 'One receipt per check is available for the Tring adapter only' USING ERRCODE = 'feature_not_supported';
  END IF;
  v_doc := public.fiscal_request_check_internal(_check_id, v_conn, 'check:' || _check_id::text || ':' || _idempotency_key);
  RETURN public.idem_finish('fiscal_request_check', _idempotency_key,
    jsonb_build_object('fiscal_document_id', v_doc.id, 'status', v_doc.status, 'error', v_doc.error));
END;
$$;

/** Staff: ask the fiscal adapter for a refund's receipt (the dispatcher asks only when the connection has auto_request on). */
CREATE FUNCTION public.fiscal_request_refund(_payment_id uuid, _idempotency_key text) RETURNS jsonb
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
  IF v_pay.kind <> 'refund' THEN RAISE EXCEPTION 'This payment is not a refund' USING ERRCODE = 'invalid_parameter_value'; END IF;
  v_replay := public.idem_begin('fiscal_request_refund', _idempotency_key, jsonb_build_object('payment', _payment_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_conn := public.fiscal_active_connector(v_pay.venue_id);
  IF v_conn.id IS NULL THEN
    RAISE EXCEPTION 'This restaurant has no automatic fiscal adapter switched on' USING ERRCODE = 'feature_not_supported';
  END IF;
  v_doc := public.fiscal_request_internal(_payment_id, v_conn, 'refund', 'refund:' || _idempotency_key);
  RETURN public.idem_finish('fiscal_request_refund', _idempotency_key,
    jsonb_build_object('fiscal_document_id', v_doc.id, 'status', v_doc.status, 'error', v_doc.error));
END;
$$;

/**
 * Write an issued receipt number onto its payment (never for the Tring emulator, never over another number).
 * i2-fiscal: a check-level document writes it onto every payment it covers.
 */
CREATE OR REPLACE FUNCTION public.fiscal_stamp_payment(_doc public.fiscal_documents) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF _doc.environment = 'emulator' THEN RETURN; END IF;
  IF _doc.payment_id IS NULL AND NOT EXISTS (SELECT 1 FROM public.fiscal_document_payments WHERE document_id = _doc.id) THEN RETURN; END IF;
  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  UPDATE public.payments SET fiscal_receipt_number = _doc.receipt_number
   WHERE fiscal_receipt_number IS NULL
     AND (id = _doc.payment_id OR id IN (SELECT l.payment_id FROM public.fiscal_document_payments l WHERE l.document_id = _doc.id));
END;
$$;

/**
 * Record what an adapter answered for a document. 'issued' is final and
 * stamps the payment; 'failed' retryable goes back to the queue with backoff
 * (at most 6 issue attempts, and only because nothing was sent); 'unknown'
 * waits for a status query. A second answer for an issued document with
 * another number is refused.
 * i2-fiscal: a failed answer with a blocking category (paper, Z required, servicer, link, identity) blocks the
 * connection's device; an issued receipt clears the block; a closed document frees its payments for a new request.
 */
CREATE OR REPLACE FUNCTION public.fiscal_record_result(_fiscal_document_id uuid, _result jsonb, _mode text DEFAULT 'issue') RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_doc public.fiscal_documents;
  v_status text := _result ->> 'status';
  v_number text := nullif(btrim(COALESCE(_result ->> 'receipt_number', '')), '');
  v_error text := left(COALESCE(_result ->> 'error', ''), 500);
  v_retry boolean := COALESCE((_result ->> 'retryable')::boolean, false);
  v_cat text := nullif(_result ->> 'category', '');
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
      jsonb_build_object('payment_id', v_doc.payment_id, 'check_id', v_doc.check_id, 'adapter', v_doc.adapter, 'receipt_number', v_number,
                         'environment', v_doc.environment), NULL, NULL, v_doc.idempotency_key);
    IF v_doc.connector_id IS NOT NULL THEN PERFORM public.fiscal_state_clear(v_doc.connector_id); END IF;
  ELSIF v_status = 'failed' THEN
    IF v_doc.connector_id IS NOT NULL AND public.fiscal_blocking_category(v_cat) THEN
      PERFORM public.fiscal_state_block(v_doc.connector_id, v_cat, v_error);
    END IF;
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
    UPDATE public.fiscal_document_payments SET active = false WHERE document_id = v_doc.id AND active;
    PERFORM public.fiscal_emit('fiscal.failed', v_doc);
    PERFORM public.write_audit('fiscal.failed', 'fiscal_document', v_doc.id, NULL,
      jsonb_build_object('payment_id', v_doc.payment_id, 'check_id', v_doc.check_id, 'adapter', v_doc.adapter, 'error', v_doc.error,
                         'category', v_cat),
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

/**
 * One fiscal request per payment or refund event, when the venue has an automatic adapter switched on.
 * i2-fiscal: a Tring connection asks only when its settings say auto_request = true (a rehearsal never fiscalises a
 * payment by itself); with receipt_mode = check a settled check (check.closed) is ONE request and its sale payments
 * make none of their own; refunds stay one request each.
 */
CREATE OR REPLACE FUNCTION public.fiscal_auto_request(_event public.domain_events) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_conn public.connectors;
  v_kind text := CASE _event.type WHEN 'refund.recorded' THEN 'refund' ELSE 'receipt' END;
  v_mode text;
BEGIN
  v_conn := public.fiscal_active_connector(_event.venue_id);
  IF v_conn.id IS NULL THEN RETURN; END IF;
  -- The Tring adapter is a rehearsal: it asks only when told to (auto_request), and never on its own by default.
  IF v_conn.adapter = 'ba-fbih-tring' AND COALESCE(v_conn.config ->> 'auto_request', '') <> 'true' THEN RETURN; END IF;
  v_mode := COALESCE(v_conn.config ->> 'receipt_mode', 'payment');
  IF _event.type = 'check.closed' THEN
    IF v_mode <> 'check' THEN RETURN; END IF;
    PERFORM public.fiscal_request_check_internal(_event.aggregate_id, v_conn, 'fiscal:check:' || _event.aggregate_id::text || ':' || _event.event_id::text);
    RETURN;
  END IF;
  IF v_kind = 'receipt' AND v_mode = 'check' THEN RETURN; END IF;
  PERFORM public.fiscal_request_internal(_event.aggregate_id, v_conn, v_kind,
                                         'fiscal:' || _event.aggregate_id::text || ':' || v_kind);
END;
$$;

/**
 * The dispatcher's one call per run (edge function connector-dispatch, every minute and on a realtime nudge).
 * i2-fiscal: unchanged except that a settled check (check.closed) is also handed to fiscal_auto_request.
 */
CREATE OR REPLACE FUNCTION public.connector_dispatch_claim(_limit integer DEFAULT 50, _lease_seconds integer DEFAULT 120) RETURNS jsonb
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
    IF v_ev.type IN ('payment.recorded', 'refund.recorded', 'check.closed') THEN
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

/**
 * What the agent should do now: due event deliveries (leased), its fiscal jobs and, i2-fiscal, its device commands.
 */
CREATE OR REPLACE FUNCTION public.connector_agent_pull(_token text, _limit integer DEFAULT 50) RETURNS jsonb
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
                            'fiscal_jobs', public.fiscal_claim_jobs(v_c.id, 20, 120),
                            'device_commands', public.fiscal_claim_commands(v_c.id, 20, 120));
END;
$$;

CREATE FUNCTION public.connector_agent_command_result(_token text, _command_id uuid, _result jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c public.connectors;
BEGIN
  v_c := public.connector_by_token(_token, ARRAY['agent']);
  IF NOT EXISTS (SELECT 1 FROM public.fiscal_commands k JOIN public.connectors f ON f.id = k.connector_id
                  WHERE k.id = _command_id AND f.agent_id = v_c.id) THEN
    RAISE EXCEPTION 'This device command is not this agent''s' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN public.fiscal_record_command_result(_command_id, _result);
END;
$$;

/**
 * i2-fiscal: the connections overview as before, plus each fiscal connection's device state (blocked, why), the
 * latest device commands and the check a document belongs to.
 */
CREATE OR REPLACE FUNCTION public.admin_connectors_overview() RETURNS jsonb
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
        'fiscal_state', (SELECT jsonb_strip_nulls(jsonb_build_object(
            'blocked', s.blocked, 'category', s.category, 'reason', s.reason, 'since', s.since,
            'last_ok_at', s.last_ok_at, 'last_info_at', s.last_info_at, 'last_info', s.last_info))
            FROM public.fiscal_device_state s WHERE s.connector_id = c.id),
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
        'id', f.id, 'payment_id', f.payment_id, 'check_id', f.check_id, 'adapter', f.adapter, 'kind', f.kind, 'status', f.status,
        'error', f.error, 'requested_at', f.requested_at, 'environment', f.environment)
        ORDER BY f.requested_at DESC), '[]'::jsonb)
        FROM (SELECT * FROM public.fiscal_documents WHERE venue_id = v_venue AND status IN ('unknown', 'failed')
               ORDER BY requested_at DESC LIMIT 50) f),
    'fiscal_commands', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', k.id, 'kind', k.kind, 'command', k.command, 'status', k.status, 'error', k.error, 'category', k.category,
        'requested_at', k.requested_at, 'completed_at', k.completed_at, 'result', k.result)
        ORDER BY k.requested_at DESC), '[]'::jsonb)
        FROM (SELECT * FROM public.fiscal_commands WHERE venue_id = v_venue ORDER BY requested_at DESC LIMIT 20) k));
END;
$$;

-- ======================================================================= grants

DO $grants$
DECLARE
  f text;
BEGIN
  -- Server-only: the dispatcher, the hub and the fiscal functions run with the service role.
  FOREACH f IN ARRAY ARRAY[
    'public.guard_tring_config()', 'public.guard_fiscal_article()', 'public.guard_fiscal_document_payment()',
    'public.guard_fiscal_document_check()', 'public.guard_fiscal_command()',
    'public.fiscal_line_name(text, jsonb)', 'public.fiscal_variant_key(jsonb)',
    'public.fiscal_article_code(uuid, uuid, jsonb, text, integer, text, bigint, text)',
    'public.fiscal_blocking_category(text)', 'public.fiscal_state_block(uuid, text, text)', 'public.fiscal_state_clear(uuid)',
    'public.fiscal_blocked_reason(uuid)', 'public.fiscal_command_permission(text, jsonb)', 'public.fiscal_command_problem(jsonb)',
    'public.fiscal_claim_commands(uuid, integer, integer)', 'public.fiscal_record_command_result(uuid, jsonb)',
    'public.fiscal_build_request(uuid, text, boolean)', 'public.fiscal_issued_document(uuid)',
    'public.fiscal_build_check_request(uuid, boolean)', 'public.fiscal_request_check_internal(uuid, public.connectors, text)',
    'public.connector_agent_command_result(text, uuid, jsonb)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
  -- Signed-in staff and managers (each checks the caller's rights itself).
  FOREACH f IN ARRAY ARRAY[
    'public.fiscal_device_status()', 'public.fiscal_command_request(jsonb, text)',
    'public.fiscal_request_check(uuid, text)', 'public.fiscal_request_refund(uuid, text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $grants$;
