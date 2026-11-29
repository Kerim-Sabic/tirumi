-- Phase 1, W0: the shared contracts every phase-1 workstream builds on.
-- Source of truth: docs/architecture/phase1.md, section 2. Nothing here may be
-- changed by a workstream branch; changes go through the integrator.
--
--   2.1 money      to_minor / from_minor, minor-unit bridges, currency per venue
--   2.2 VAT        tax rate and label per item, default rate and jurisdiction per venue
--   2.3 lines      order_items snapshot columns (modifiers, added_via, …)
--   2.4 payments   payments + payment_allocations (E's RPCs are the only writers)
--   2.5 adjust.    check_adjustments (E's apply_adjustment is the only writer)
--   2.7 guest      table_sessions.crm_guest_id (C creates the guest tables)
--   2.8 events     domain_events + emit_event()
--   2.9 idem.      idempotency_keys + idem_begin() / idem_finish() / idem_purge()
--   2.11 flags     venue_features + feature_enabled(); staff_permissions + has_permission();
--                  the card-tip and fiscal guards
--   check_view()   the reader of one check (E replaces it once payments are recorded there)

-- ---------------------------------------------------------------- 2.1 money

CREATE FUNCTION public.to_minor(_amount numeric) RETURNS bigint
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  -- Half away from zero, as numeric round() does.
  SELECT CASE WHEN _amount IS NULL THEN NULL ELSE round(_amount * 100)::bigint END;
$$;

CREATE FUNCTION public.from_minor(_minor bigint) RETURNS numeric
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN _minor IS NULL THEN NULL ELSE round(_minor::numeric / 100, 2) END;
$$;

ALTER TABLE public.orders
  ADD COLUMN total_minor bigint GENERATED ALWAYS AS (round(total * 100)::bigint) STORED;
ALTER TABLE public.order_items
  ADD COLUMN unit_price_minor bigint GENERATED ALWAYS AS (round(unit_price * 100)::bigint) STORED;

ALTER TABLE public.restaurant_settings
  ADD COLUMN currency char(3) NOT NULL DEFAULT 'BAM',
  ADD CONSTRAINT restaurant_settings_currency_check CHECK (currency ~ '^[A-Z]{3}$');

-- ------------------------------------------------- 2.2 VAT and jurisdiction

ALTER TABLE public.menu_items
  ADD COLUMN tax_rate_bp integer,
  ADD COLUMN tax_label text,
  ADD CONSTRAINT menu_items_tax_rate_bp_check CHECK (tax_rate_bp IS NULL OR (tax_rate_bp >= 0 AND tax_rate_bp <= 10000)),
  ADD CONSTRAINT menu_items_tax_label_check CHECK (tax_label IS NULL OR char_length(tax_label) BETWEEN 1 AND 8);

ALTER TABLE public.restaurant_settings
  ADD COLUMN default_tax_rate_bp integer NOT NULL DEFAULT 1700,
  ADD COLUMN fiscal_jurisdiction text NOT NULL DEFAULT 'ba-fbih',
  ADD CONSTRAINT restaurant_settings_default_tax_rate_bp_check CHECK (default_tax_rate_bp >= 0 AND default_tax_rate_bp <= 10000),
  -- 'rs' is Serbia (ISO 3166). Republika Srpska is 'ba-srp'.
  ADD CONSTRAINT restaurant_settings_fiscal_jurisdiction_check
    CHECK (fiscal_jurisdiction IN ('ba-fbih', 'ba-srp', 'ba-brcko', 'hr', 'rs', 'none'));

-- --------------------------------------------------- 2.3 line snapshot

ALTER TABLE public.order_items
  ADD COLUMN modifiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN added_via text NOT NULL DEFAULT 'guest',
  ADD COLUMN added_by uuid,
  ADD COLUMN guest_label text,
  ADD COLUMN client_line_id uuid,
  ADD CONSTRAINT order_items_modifiers_check CHECK (jsonb_typeof(modifiers) = 'array'),
  ADD CONSTRAINT order_items_added_via_check CHECK (added_via IN ('guest', 'waiter', 'till', 'connector')),
  ADD CONSTRAINT order_items_guest_label_check CHECK (guest_label IS NULL OR char_length(guest_label) <= 40),
  ADD CONSTRAINT order_items_added_by_fkey FOREIGN KEY (added_by) REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX order_items_client_line_uniq ON public.order_items (order_id, client_line_id)
  WHERE client_line_id IS NOT NULL;

-- --------------------------------------------- 2.7 the check's guest (C)

ALTER TABLE public.table_sessions ADD COLUMN crm_guest_id uuid;

-- ------------------------------------------------------------ 2.11 flags

CREATE TABLE public.venue_features (
    venue_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
    feature text NOT NULL,
    enabled boolean NOT NULL DEFAULT false,
    config jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue_id, feature),
    CONSTRAINT venue_features_feature_check CHECK (feature IN (
      'modifiers', 'waiter_ordering', 'shared_cart', 'crm', 'crm.whatsapp', 'crm.viber', 'crm.email',
      'loyalty', 'discount_codes', 'dayparts', 'stock_86', 'till', 'card_tips', 'connector.pos_api',
      'fiscal.hr', 'fiscal.rs_esir', 'fiscal.ba_srp_ofs', 'fiscal.ba_fbih_tring')),
    CONSTRAINT venue_features_config_check CHECK (jsonb_typeof(config) = 'object')
);

/** Features only the platform operator may switch (service role, scheduler, migrations). */
CREATE FUNCTION public.feature_is_locked(_feature text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT _feature = 'card_tips' OR _feature LIKE 'fiscal.%';
$$;

CREATE FUNCTION public.feature_enabled(_venue uuid, _feature text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT enabled FROM public.venue_features WHERE venue_id = _venue AND feature = _feature), false);
$$;

-- The legal guards on flags (docs/architecture/phase1.md 2.11 and 5.3).
CREATE FUNCTION public.guard_venue_feature() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_jur text;
  v_opinion text := nullif(trim(coalesce(NEW.config ->> 'legal_opinion_ref', '')), '');
BEGIN
  -- Locked flags: a signed-in user (owner, manager, waiter) can never switch them.
  IF auth.uid() IS NOT NULL AND public.feature_is_locked(NEW.feature)
     AND (TG_OP = 'INSERT' OR NEW.enabled IS DISTINCT FROM OLD.enabled OR NEW.config IS DISTINCT FROM OLD.config) THEN
    RAISE EXCEPTION 'The % setting is managed by tirumi, not by the restaurant', NEW.feature
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT NEW.enabled THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  SELECT fiscal_jurisdiction INTO v_jur FROM public.restaurant_settings WHERE venue_id = NEW.venue_id;
  v_jur := COALESCE(v_jur, 'ba-fbih');

  -- Card tips in Bosnia and Herzegovina wait for a written Porezna uprava opinion.
  IF NEW.feature = 'card_tips' AND v_jur LIKE 'ba-%' AND v_opinion IS NULL THEN
    RAISE EXCEPTION 'Card tips cannot be switched on in Bosnia and Herzegovina without a legal opinion reference'
      USING ERRCODE = 'check_violation';
  END IF;

  -- A fiscal adapter only for its own jurisdiction; FBiH only with a legal opinion.
  IF NEW.feature = 'fiscal.hr' AND v_jur <> 'hr'
     OR NEW.feature = 'fiscal.rs_esir' AND v_jur <> 'rs'
     OR NEW.feature = 'fiscal.ba_srp_ofs' AND v_jur <> 'ba-srp'
     OR NEW.feature = 'fiscal.ba_fbih_tring' AND v_jur <> 'ba-fbih' THEN
    RAISE EXCEPTION 'The % adapter does not apply to a restaurant in %', NEW.feature, v_jur
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.feature = 'fiscal.ba_fbih_tring' AND v_opinion IS NULL THEN
    RAISE EXCEPTION 'The FBiH fiscal-printer adapter stays off until a Porezna uprava opinion is on file'
      USING ERRCODE = 'check_violation';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER aa_guard_venue_feature BEFORE INSERT OR UPDATE ON public.venue_features
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_feature();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.venue_features
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();

ALTER TABLE public.venue_features ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read features" ON public.venue_features FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Admins switch product features" ON public.venue_features FOR INSERT TO authenticated
  WITH CHECK (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue()))
              AND NOT public.feature_is_locked(feature));
CREATE POLICY "Admins change product features" ON public.venue_features FOR UPDATE TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue()))
         AND NOT public.feature_is_locked(feature))
  WITH CHECK (venue_id = (SELECT public.current_venue()) AND NOT public.feature_is_locked(feature));
REVOKE ALL ON TABLE public.venue_features FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.venue_features TO authenticated;
GRANT ALL ON TABLE public.venue_features TO service_role;

-- ------------------------------------------------------ 2.11 permissions

CREATE TABLE public.staff_permissions (
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    permission text NOT NULL,
    granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    granted_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue_id, user_id, permission),
    CONSTRAINT staff_permissions_permission_check CHECK (permission IN (
      'order.take', 'payment.record', 'check.split', 'check.transfer',
      'line.void', 'discount.apply', 'refund.record', 'payment.void', 'cash.move', 'shift.manage',
      'report.view', 'crm.view', 'crm.export', 'crm.campaign'))
);

CREATE FUNCTION public.has_permission(_venue uuid, _permission text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR _venue IS NULL THEN false
    WHEN public.can_admin(_venue) THEN true
    WHEN NOT public.can_staff(_venue) THEN false
    WHEN _permission IN ('order.take', 'payment.record', 'check.split', 'check.transfer') THEN true
    ELSE EXISTS (SELECT 1 FROM public.staff_permissions
                  WHERE venue_id = _venue AND user_id = auth.uid() AND permission = _permission)
  END;
$$;

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.staff_permissions
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();

ALTER TABLE public.staff_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read permissions" ON public.staff_permissions FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Admins grant permissions" ON public.staff_permissions FOR INSERT TO authenticated
  WITH CHECK (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins revoke permissions" ON public.staff_permissions FOR DELETE TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
REVOKE ALL ON TABLE public.staff_permissions FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON TABLE public.staff_permissions TO authenticated;
GRANT ALL ON TABLE public.staff_permissions TO service_role;

-- ------------------------------------------- 2.4 / 2.5 the money ledger

CREATE TABLE public.payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    check_id uuid NOT NULL REFERENCES public.table_sessions(id),
    kind text NOT NULL,
    method text NOT NULL,
    amount_minor bigint NOT NULL,
    tip_minor bigint NOT NULL DEFAULT 0,
    currency char(3) NOT NULL,
    status text NOT NULL DEFAULT 'recorded',
    shift_id uuid,
    refund_of uuid REFERENCES public.payments(id),
    external_ref text,
    fiscal_receipt_number text,
    recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    waiter_id uuid REFERENCES public.waiters(id) ON DELETE SET NULL,
    reason text,
    idempotency_key text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT payments_kind_check CHECK (kind IN ('sale', 'refund')),
    CONSTRAINT payments_method_check CHECK (method IN ('cash', 'pos_terminal', 'card_online', 'bank_transfer', 'voucher', 'on_account')),
    CONSTRAINT payments_amount_minor_check CHECK (amount_minor > 0),
    CONSTRAINT payments_tip_minor_check CHECK (tip_minor >= 0 AND tip_minor <= amount_minor),
    CONSTRAINT payments_currency_check CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT payments_status_check CHECK (status IN ('recorded', 'voided')),
    CONSTRAINT payments_refund_check CHECK (kind = 'refund' OR refund_of IS NULL),
    CONSTRAINT payments_reason_check CHECK (kind <> 'refund' OR nullif(trim(coalesce(reason, '')), '') IS NOT NULL),
    CONSTRAINT payments_idempotency_key_check CHECK (char_length(idempotency_key) BETWEEN 8 AND 128),
    CONSTRAINT payments_venue_idempotency_key_key UNIQUE (venue_id, idempotency_key)
);
CREATE INDEX idx_payments_check ON public.payments (check_id, created_at);
CREATE INDEX idx_payments_venue_day ON public.payments (venue_id, created_at);

CREATE TABLE public.payment_allocations (
    payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
    order_item_id uuid NOT NULL REFERENCES public.order_items(id),
    quantity numeric(8,3) NOT NULL,
    amount_minor bigint NOT NULL,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    PRIMARY KEY (payment_id, order_item_id),
    CONSTRAINT payment_allocations_quantity_check CHECK (quantity > 0),
    CONSTRAINT payment_allocations_amount_minor_check CHECK (amount_minor >= 0)
);
CREATE INDEX idx_payment_allocations_item ON public.payment_allocations (order_item_id);

CREATE TABLE public.check_adjustments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    check_id uuid NOT NULL REFERENCES public.table_sessions(id),
    order_item_id uuid REFERENCES public.order_items(id),
    kind text NOT NULL,
    value integer NOT NULL,
    amount_minor bigint NOT NULL,
    source_ref uuid,
    reason text NOT NULL,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    voided_at timestamptz,
    voided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    idempotency_key text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    -- No surcharge, fee or platform-charge kind exists, by design (phase1.md 2.11, 5.3).
    CONSTRAINT check_adjustments_kind_check CHECK (kind IN ('discount_percent', 'discount_amount', 'comp', 'loyalty_reward', 'code')),
    CONSTRAINT check_adjustments_value_check CHECK (value >= 0 AND (kind <> 'discount_percent' OR value <= 10000)),
    CONSTRAINT check_adjustments_amount_minor_check CHECK (amount_minor >= 0),
    CONSTRAINT check_adjustments_reason_check CHECK (nullif(trim(reason), '') IS NOT NULL),
    CONSTRAINT check_adjustments_idempotency_key_check CHECK (char_length(idempotency_key) BETWEEN 8 AND 128),
    CONSTRAINT check_adjustments_venue_idempotency_key_key UNIQUE (venue_id, idempotency_key)
);
CREATE INDEX idx_check_adjustments_check ON public.check_adjustments (check_id, created_at);

-- Writes only inside a money RPC (one that sets tirumi.financial_ctx), as on orders.
CREATE FUNCTION public.guard_ledger_write() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF COALESCE(current_setting('tirumi.financial_ctx', true), '') <> 'on' THEN
    RAISE EXCEPTION '% can only be changed through the till functions', TG_TABLE_NAME
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION '% rows are never deleted: void them', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

-- Card tips: refused unless the venue's card_tips flag is on (locked; BiH needs a legal opinion).
CREATE FUNCTION public.guard_payment_tip() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.tip_minor > 0 AND NEW.method IN ('pos_terminal', 'card_online')
     AND NOT public.feature_enabled(NEW.venue_id, 'card_tips') THEN
    RAISE EXCEPTION 'Card tips are not switched on for this restaurant' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('table_sessions', 'check_id');
CREATE TRIGGER ab_guard_ledger BEFORE INSERT OR DELETE OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_ledger_write();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();
CREATE TRIGGER ad_guard_tip BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_payment_tip();

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.payment_allocations
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('payments', 'payment_id');
CREATE TRIGGER ab_guard_ledger BEFORE INSERT OR DELETE OR UPDATE ON public.payment_allocations
  FOR EACH ROW EXECUTE FUNCTION public.guard_ledger_write();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.payment_allocations
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.check_adjustments
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('table_sessions', 'check_id');
CREATE TRIGGER ab_guard_ledger BEFORE INSERT OR DELETE OR UPDATE ON public.check_adjustments
  FOR EACH ROW EXECUTE FUNCTION public.guard_ledger_write();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.check_adjustments
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.check_adjustments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read payments" ON public.payments FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read payment allocations" ON public.payment_allocations FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read adjustments" ON public.check_adjustments FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
REVOKE ALL ON TABLE public.payments FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.payment_allocations FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.check_adjustments FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.payments TO authenticated;
GRANT SELECT ON TABLE public.payment_allocations TO authenticated;
GRANT SELECT ON TABLE public.check_adjustments TO authenticated;
GRANT ALL ON TABLE public.payments TO service_role;
GRANT ALL ON TABLE public.payment_allocations TO service_role;
GRANT ALL ON TABLE public.check_adjustments TO service_role;

-- ---------------------------------------------------------- 2.8 events

CREATE TABLE public.domain_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    venue_id uuid NOT NULL REFERENCES public.venues(id),
    type text NOT NULL,
    version smallint NOT NULL DEFAULT 1,
    aggregate_type text NOT NULL,
    aggregate_id uuid NOT NULL,
    payload jsonb NOT NULL,
    idempotency_key text,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz,
    attempts integer NOT NULL DEFAULT 0,
    last_error text,
    CONSTRAINT domain_events_type_check CHECK (type IN (
      'check.opened', 'check.closed',
      'order.placed', 'order.status_changed', 'order.cancelled',
      'line.voided', 'adjustment.applied', 'adjustment.voided',
      'payment.recorded', 'payment.voided', 'refund.recorded',
      'shift.opened', 'shift.closed', 'day.closed',
      'menu.changed', 'item.availability_changed',
      'fiscal.requested', 'fiscal.issued', 'fiscal.failed', 'fiscal.unknown',
      'guest.joined')),
    CONSTRAINT domain_events_payload_check CHECK (jsonb_typeof(payload) = 'object')
);
CREATE INDEX idx_domain_events_unpublished ON public.domain_events (id) WHERE published_at IS NULL;
CREATE INDEX idx_domain_events_aggregate ON public.domain_events (aggregate_type, aggregate_id, id);

CREATE FUNCTION public.emit_event(_type text, _aggregate_type text, _aggregate_id uuid, _payload jsonb,
                                  _idempotency_key text DEFAULT NULL) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_id uuid;
  v_venue uuid := public.current_venue();
BEGIN
  IF v_venue IS NULL THEN
    RAISE EXCEPTION 'emit_event needs a venue (call use_venue() first)';
  END IF;
  INSERT INTO public.domain_events(venue_id, type, aggregate_type, aggregate_id, payload, idempotency_key)
  VALUES (v_venue, _type, _aggregate_type, _aggregate_id, COALESCE(_payload, '{}'::jsonb), _idempotency_key)
  RETURNING event_id INTO v_id;
  RETURN v_id;
END;
$$;

ALTER TABLE public.domain_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read events" ON public.domain_events FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
REVOKE ALL ON TABLE public.domain_events FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.domain_events TO authenticated;
GRANT ALL ON TABLE public.domain_events TO service_role;

-- ---------------------------------------------------- 2.9 idempotency

CREATE TABLE public.idempotency_keys (
    venue_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
    scope text NOT NULL,
    key text NOT NULL,
    request_hash text NOT NULL,
    response jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    PRIMARY KEY (venue_id, scope, key),
    CONSTRAINT idempotency_keys_key_check CHECK (char_length(key) BETWEEN 8 AND 128)
);
CREATE INDEX idx_idempotency_keys_created ON public.idempotency_keys (created_at);

/**
 * Start an idempotent write. Returns NULL: go ahead (the key is now taken by
 * this transaction). Returns the stored response: this is a replay, return it.
 * Raises 'idempotency_conflict' when the key comes back with another request.
 */
CREATE FUNCTION public.idem_begin(_scope text, _key text, _request jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_hash text := md5(COALESCE(_request, 'null'::jsonb)::text);
  v_row public.idempotency_keys;
BEGIN
  IF nullif(trim(coalesce(_key, '')), '') IS NULL THEN
    RAISE EXCEPTION 'An idempotency key is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  INSERT INTO public.idempotency_keys(venue_id, scope, key, request_hash)
  VALUES (v_venue, _scope, _key, v_hash)
  ON CONFLICT DO NOTHING;
  IF FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_row FROM public.idempotency_keys WHERE venue_id = v_venue AND scope = _scope AND key = _key;
  IF v_row.request_hash <> v_hash THEN
    RAISE EXCEPTION 'idempotency_conflict' USING ERRCODE = 'unique_violation',
      DETAIL = format('The key %s was already used for a different %s request', _key, _scope);
  END IF;
  IF v_row.finished_at IS NULL THEN
    RAISE EXCEPTION 'idempotency_in_progress' USING ERRCODE = 'lock_not_available',
      DETAIL = format('The %s request with key %s has not finished', _scope, _key);
  END IF;
  RETURN CASE WHEN jsonb_typeof(v_row.response) = 'object'
              THEN v_row.response || jsonb_build_object('replayed', true)
              ELSE jsonb_build_object('replayed', true, 'response', v_row.response) END;
END;
$$;

CREATE FUNCTION public.idem_finish(_scope text, _key text, _response jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  UPDATE public.idempotency_keys
     SET response = COALESCE(_response, '{}'::jsonb), finished_at = now()
   WHERE venue_id = public.current_venue() AND scope = _scope AND key = _key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'idem_finish without idem_begin for % / %', _scope, _key;
  END IF;
  RETURN _response;
END;
$$;

CREATE FUNCTION public.idem_purge(_older_than interval DEFAULT interval '7 days') RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_n integer;
BEGIN
  DELETE FROM public.idempotency_keys WHERE created_at < now() - _older_than;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.idempotency_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.idempotency_keys TO service_role;

-- -------------------------------------------------------- check_view()

/**
 * One check (a table session) in the CheckView shape of phase1.md 2.3, for
 * staff of its restaurant. W0's version: lines, adjustments and the payments
 * ledger, plus orders marked paid the old way (record_table_payment) counted
 * as paid. E replaces this function once every payment is in `payments`.
 */
CREATE FUNCTION public.check_view(_check_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_table public.tables;
  v_currency text;
  v_orders jsonb;
  v_adjustments jsonb;
  v_payments jsonb;
  v_gross bigint;
  v_adj bigint;
  v_paid bigint;
  v_legacy_paid bigint;
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_session.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_table FROM public.tables WHERE id = v_session.table_id;
  SELECT currency INTO v_currency FROM public.restaurant_settings WHERE venue_id = v_session.venue_id;
  v_currency := COALESCE(v_currency, 'BAM');

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', o.id, 'order_code', o.order_code, 'status', o.status,
           'lines', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                       'id', oi.id, 'order_id', oi.order_id, 'check_id', o.table_session_id,
                       'menu_item_id', oi.menu_item_id, 'name', mi.name,
                       'quantity', oi.quantity, 'unit_price_minor', oi.unit_price_minor,
                       'line_total_minor', oi.unit_price_minor * oi.quantity,
                       'modifiers', oi.modifiers, 'components', oi.components,
                       'station', oi.station, 'status', oi.status, 'notes', oi.notes,
                       'guest_label', oi.guest_label, 'added_via', oi.added_via,
                       'voided_quantity', 0) ORDER BY oi.created_at, oi.id), '[]'::jsonb)
                       FROM public.order_items oi
                       LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
                      WHERE oi.order_id = o.id))
           ORDER BY o.created_at, o.id), '[]'::jsonb)
    INTO v_orders
    FROM public.orders o
   WHERE o.table_session_id = _check_id;

  SELECT COALESCE(sum(oi.unit_price_minor * oi.quantity), 0)
    INTO v_gross
    FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
   WHERE o.table_session_id = _check_id
     AND o.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled')
     AND o.released_to_kitchen_at IS NOT NULL;

  SELECT COALESCE(jsonb_agg(to_jsonb(a) - 'venue_id' - 'idempotency_key' ORDER BY a.created_at), '[]'::jsonb),
         COALESCE(sum(a.amount_minor) FILTER (WHERE a.voided_at IS NULL), 0)
    INTO v_adjustments, v_adj
    FROM public.check_adjustments a WHERE a.check_id = _check_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', p.id, 'check_id', p.check_id, 'kind', p.kind, 'method', p.method,
           'amount_minor', p.amount_minor, 'tip_minor', p.tip_minor, 'currency', p.currency,
           'status', p.status, 'fiscal_receipt_number', p.fiscal_receipt_number,
           'external_ref', p.external_ref, 'recorded_by', p.recorded_by, 'created_at', p.created_at,
           'allocations', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                             'order_item_id', pa.order_item_id, 'quantity', pa.quantity,
                             'amount_minor', pa.amount_minor)), '[]'::jsonb)
                             FROM public.payment_allocations pa WHERE pa.payment_id = p.id))
           ORDER BY p.created_at), '[]'::jsonb),
         COALESCE(sum(CASE WHEN p.status = 'recorded' AND p.kind = 'sale' THEN p.amount_minor - p.tip_minor
                           WHEN p.status = 'recorded' AND p.kind = 'refund' THEN -(p.amount_minor - p.tip_minor)
                           ELSE 0 END), 0)
    INTO v_payments, v_paid
    FROM public.payments p WHERE p.check_id = _check_id;

  -- Until E moves record_table_payment onto the ledger: orders paid the old way.
  SELECT COALESCE(sum(o.total_minor - public.to_minor(o.refunded_amount)), 0)
    INTO v_legacy_paid
    FROM public.orders o
   WHERE o.table_session_id = _check_id
     AND o.payment_status IN ('paid', 'partially_refunded', 'refunded')
     AND o.status <> 'cancelled'
     AND NOT EXISTS (SELECT 1 FROM public.payment_allocations pa
                       JOIN public.order_items oi ON oi.id = pa.order_item_id
                      WHERE oi.order_id = o.id);
  v_paid := v_paid + v_legacy_paid;

  RETURN jsonb_build_object(
    'check_id', v_session.id, 'table_id', v_session.table_id, 'table_number', v_table.table_number,
    'opened_at', v_session.opened_at,
    'status', CASE WHEN NOT v_session.is_active THEN 'closed'
                   WHEN EXISTS (SELECT 1 FROM public.bill_requests b
                                 WHERE b.table_session_id = v_session.id AND b.status IN ('pending', 'acknowledged'))
                   THEN 'settling' ELSE 'open' END,
    'orders', v_orders, 'adjustments', v_adjustments, 'payments', v_payments,
    'gross_minor', v_gross, 'adjustments_minor', v_adj, 'paid_minor', v_paid,
    'due_minor', GREATEST(v_gross - v_adj - v_paid, 0),
    'currency', v_currency);
END;
$$;

-- ----------------------------------------------------- function grants

REVOKE ALL ON FUNCTION public.emit_event(text, text, uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.idem_begin(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.idem_finish(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.idem_purge(interval) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_venue_feature() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_ledger_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_payment_tip() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_view(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_permission(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.feature_enabled(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.emit_event(text, text, uuid, jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.idem_begin(text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.idem_finish(text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.idem_purge(interval) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_view(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.feature_enabled(uuid, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.feature_is_locked(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.to_minor(numeric) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.from_minor(bigint) TO anon, authenticated, service_role;

-- Old idempotency keys go with the nightly maintenance window, where pg_cron exists.
DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      EXECUTE $q$SELECT cron.schedule('tirumi-idempotency-purge', '45 2 * * *', 'SELECT public.idem_purge()')$q$;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'tirumi-idempotency-purge could not be scheduled (%)', SQLERRM;
    END;
  END IF;
END $cron$;
