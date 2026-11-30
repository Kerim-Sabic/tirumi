-- Feature switches: a restaurant's admin switches its product features on and
-- off (docs/architecture/phase1.md 2.9, 2.10, 2.11).
--
-- venue_features (W0) already holds the switches and its trigger already
-- guards the legal ones; what was missing is a way for the restaurant to use
-- them. Two calls:
--
--   admin_get_features()  every feature the Features page shows: its state as
--                         the code reads it (waiter_ordering and shared_cart are
--                         ON without a row, b_feature_on), whether it is locked
--                         and why, what it needs first, and whether it is in use.
--   admin_set_feature(_feature, _enabled, _idempotency_key)
--                         one switch, by an admin of this restaurant only; an
--                         idempotent replay returns the first answer, the same key
--                         with another request raises idempotency_conflict.
--                         Audit row 'feature.toggled' (before/after, the key as
--                         correlation id) when the state changes. No event: nothing
--                         outside the restaurant needs to hear it.
--
-- Locked: card_tips and fiscal.* are the integrator's (feature_is_locked). They
-- are refused here whatever the client sends, before anything is written, and
-- the W0 trigger refuses them again for any signed-in writer.
--
-- Not switchable because they switch nothing today: 'modifiers' (dish options
-- are always on; no code reads the flag) and 'crm.viber' (no guest screen or
-- campaign offers Viber).

/**
 * The features a restaurant's admin may switch, in the order the Features page
 * lists them. default_on: the code treats "no row" as on (B's b_feature_on).
 */
CREATE FUNCTION public.feature_switches() RETURNS TABLE(feature text, default_on boolean, sort_order integer)
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT * FROM (VALUES
    ('waiter_ordering', true, 10),
    ('shared_cart', true, 20),
    ('dayparts', false, 30),
    ('stock_86', false, 40),
    ('till', false, 50),
    ('crm', false, 60),
    ('crm.whatsapp', false, 70),
    ('crm.email', false, 80),
    ('loyalty', false, 90),
    ('discount_codes', false, 100),
    ('connector.pos_api', false, 110)
  ) AS v(feature, default_on, sort_order);
$$;

/** A feature as the code reads it: B's two on unless a row says off, every other off unless a row says on. */
CREATE FUNCTION public.feature_effective(_venue uuid, _feature text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(
    (SELECT enabled FROM public.venue_features WHERE venue_id = _venue AND feature = _feature),
    (SELECT default_on FROM public.feature_switches() WHERE feature = _feature),
    false);
$$;

/**
 * One row of the Features page for one restaurant:
 * { feature, enabled, default_on, locked, locked_reason, locked_note, needs[], in_use, usage{}, updated_at }.
 *
 * needs: what must be set up before switching it on does anything ('menu_time',
 * 'stock_count', 'stamp_card', 'guest_list', 'code', 'whatsapp_number',
 * 'live_sender', 'connection'). usage: the counts behind in_use and the
 * confirmation the page asks before switching it off. Counts only: never a
 * guest's name, number or address, never a dish's count.
 */
CREATE FUNCTION public.feature_switch_state(_venue uuid, _feature text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_row public.venue_features;
  v_on boolean := public.feature_effective(_venue, _feature);
  v_jur text := COALESCE((SELECT fiscal_jurisdiction FROM public.restaurant_settings WHERE venue_id = _venue), 'ba-fbih');
  v_since timestamptz := now() - interval '30 days';
  v_usage jsonb := '{}'::jsonb;
  v_needs text[] := ARRAY[]::text[];
  v_in_use boolean := false;
  v_locked boolean := public.feature_is_locked(_feature);
  v_reason text;
  v_note text;
  n integer;
  m integer;
  k integer;
BEGIN
  SELECT * INTO v_row FROM public.venue_features WHERE venue_id = _venue AND feature = _feature;

  IF _feature = 'dayparts' THEN
    SELECT count(*) INTO n FROM public.menu_dayparts WHERE venue_id = _venue AND is_active;
    SELECT count(DISTINCT l.menu_item_id) INTO m
      FROM public.menu_item_dayparts l JOIN public.menu_dayparts d ON d.id = l.daypart_id
      JOIN public.menu_items mi ON mi.id = l.menu_item_id AND mi.deleted_at IS NULL
     WHERE l.venue_id = _venue AND d.is_active;
    v_usage := jsonb_build_object('menu_times', n, 'dishes', m);
    IF n = 0 THEN v_needs := v_needs || 'menu_time'::text; END IF;
    v_in_use := v_on AND m > 0;
  ELSIF _feature = 'stock_86' THEN
    -- held_off: dishes the count itself sold out; they stay sold out when counting is switched off.
    SELECT count(*), count(*) FILTER (WHERE s.remaining <= 0), count(*) FILTER (WHERE s.closed_by_stock AND NOT mi.is_available)
      INTO n, m, k
      FROM public.menu_item_stock s JOIN public.menu_items mi ON mi.id = s.menu_item_id AND mi.deleted_at IS NULL
     WHERE s.venue_id = _venue AND s.remaining IS NOT NULL;
    v_usage := jsonb_build_object('counted', n, 'at_zero', m, 'held_off', k);
    IF n = 0 THEN v_needs := v_needs || 'stock_count'::text; END IF;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'waiter_ordering' THEN
    SELECT count(DISTINCT oi.order_id) INTO n FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
     WHERE o.venue_id = _venue AND oi.added_via = 'waiter' AND o.created_at > v_since;
    v_usage := jsonb_build_object('orders_30_days', n);
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'shared_cart' THEN
    SELECT count(*) INTO n FROM public.session_cart_state WHERE venue_id = _venue AND last_placed_at > v_since;
    SELECT count(DISTINCT l.check_id) INTO m FROM public.session_cart_lines l
      JOIN public.table_sessions s ON s.id = l.check_id AND s.is_active
     WHERE l.venue_id = _venue;
    v_usage := jsonb_build_object('sent_30_days', n, 'open_now', m);
    v_in_use := v_on AND (n > 0 OR m > 0);
  ELSIF _feature = 'till' THEN
    SELECT count(*) FILTER (WHERE status = 'open'), count(*) FILTER (WHERE opened_at > v_since) INTO n, m
      FROM public.shifts WHERE venue_id = _venue;
    v_usage := jsonb_build_object('open_shifts', n, 'shifts_30_days', m);
    v_in_use := v_on AND (n > 0 OR m > 0);
  ELSIF _feature = 'crm' THEN
    SELECT count(*) INTO n FROM public.crm_guests WHERE venue_id = _venue AND status = 'active';
    v_usage := jsonb_build_object('members', n);
    v_in_use := v_on AND n > 0;
  ELSIF _feature IN ('crm.whatsapp', 'crm.email') THEN
    SELECT count(*) INTO n FROM public.crm_guests g
     WHERE g.venue_id = _venue AND g.status = 'active'
       AND public.crm_consent_now(g.id, CASE _feature WHEN 'crm.whatsapp' THEN 'whatsapp' ELSE 'email' END, 'marketing');
    v_usage := jsonb_build_object('consents', n);
    IF NOT public.feature_effective(_venue, 'crm') THEN v_needs := v_needs || 'guest_list'::text; END IF;
    IF _feature = 'crm.whatsapp' AND (public.crm_settings_of(_venue)).whatsapp_number IS NULL THEN
      v_needs := v_needs || 'whatsapp_number'::text;
    END IF;
    -- No live sender exists yet (supabase/functions/crm-send is sandbox only): messages are test sends.
    v_needs := v_needs || 'live_sender'::text;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'loyalty' THEN
    SELECT count(*) INTO n FROM public.loyalty_programs WHERE venue_id = _venue AND is_active;
    SELECT count(*) INTO m FROM public.loyalty_rewards WHERE venue_id = _venue AND redeemed_at IS NULL AND expires_at > now();
    v_usage := jsonb_build_object('active_cards', n, 'open_rewards', m);
    IF NOT public.feature_effective(_venue, 'crm') THEN v_needs := v_needs || 'guest_list'::text; END IF;
    IF n = 0 THEN v_needs := v_needs || 'stamp_card'::text; END IF;
    v_in_use := v_on AND (n > 0 OR m > 0);
  ELSIF _feature = 'discount_codes' THEN
    SELECT count(*) INTO n FROM public.discount_codes
     WHERE venue_id = _venue AND is_active AND (ends_at IS NULL OR ends_at > now());
    v_usage := jsonb_build_object('active_codes', n);
    IF n = 0 THEN v_needs := v_needs || 'code'::text; END IF;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'connector.pos_api' THEN
    SELECT count(*) INTO n FROM public.connectors WHERE venue_id = _venue AND enabled AND kind IN ('webhook', 'agent');
    v_usage := jsonb_build_object('connections', n);
    IF n = 0 THEN v_needs := v_needs || 'connection'::text; END IF;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'card_tips' THEN
    v_reason := CASE WHEN v_jur LIKE 'ba-%' THEN 'legal_opinion' ELSE 'platform' END;
  ELSIF _feature LIKE 'fiscal.%' THEN
    v_reason := CASE WHEN _feature = 'fiscal.ba_fbih_tring' THEN 'legal_opinion' ELSE 'platform' END;
  END IF;

  IF v_locked THEN
    v_note := CASE
      WHEN _feature = 'card_tips' AND v_reason = 'legal_opinion'
        THEN 'Card tips in Bosnia and Herzegovina wait for a written opinion from the tax administration. tirumi switches them on once one is on file.'
      WHEN _feature = 'card_tips'
        THEN 'tirumi switches card tips on for you, once the tax rules for tips where you are have been checked.'
      WHEN _feature = 'fiscal.ba_fbih_tring'
        THEN 'Your certified fiscal device issues the receipts; staff type its number into the till. The device link stays off until a tax administration opinion is on file.'
      ELSE 'Your fiscal device or service is connected by tirumi after a test with its provider. Until then, staff type the receipt number into the till.'
    END;
  END IF;

  RETURN jsonb_build_object(
    'feature', _feature,
    'enabled', v_on,
    'default_on', COALESCE((SELECT default_on FROM public.feature_switches() s WHERE s.feature = _feature), false),
    'locked', v_locked,
    'locked_reason', v_reason,
    'locked_note', v_note,
    'needs', to_jsonb(v_needs),
    'in_use', v_in_use,
    'usage', v_usage,
    'updated_at', v_row.updated_at);
END;
$$;

/** The admin of the restaurant this request is for, or an error. */
CREATE FUNCTION public.feature_admin_venue() RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_venue IS NULL OR NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager of this restaurant can switch its features' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  RETURN v_venue;
END;
$$;

/**
 * Every feature the Features page shows: the switchable ones in order, then
 * the locked ones that apply to this restaurant (card tips, and the fiscal
 * link of its jurisdiction, if there is one). Admins of the restaurant only.
 */
CREATE FUNCTION public.admin_get_features() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.feature_admin_venue();
  v_jur text := COALESCE((SELECT fiscal_jurisdiction FROM public.restaurant_settings WHERE venue_id = v_venue), 'ba-fbih');
  v_fiscal text := CASE v_jur
    WHEN 'ba-fbih' THEN 'fiscal.ba_fbih_tring' WHEN 'ba-srp' THEN 'fiscal.ba_srp_ofs'
    WHEN 'hr' THEN 'fiscal.hr' WHEN 'rs' THEN 'fiscal.rs_esir' END;
BEGIN
  RETURN jsonb_build_object(
    'venue_id', v_venue,
    'jurisdiction', v_jur,
    'features', (
      SELECT jsonb_agg(public.feature_switch_state(v_venue, f.feature) ORDER BY f.sort_order)
        FROM (SELECT s.feature, s.sort_order FROM public.feature_switches() s
              UNION ALL SELECT 'card_tips', 1000
              UNION ALL SELECT v_fiscal, 1010 WHERE v_fiscal IS NOT NULL) f));
END;
$$;

/** Switch one product feature on or off for this restaurant. Returns its row as admin_get_features() lists it, plus `changed`. */
CREATE FUNCTION public.admin_set_feature(_feature text, _enabled boolean, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.feature_admin_venue();
  v_replay jsonb;
  v_before boolean;
  v_result jsonb;
BEGIN
  IF public.feature_is_locked(COALESCE(_feature, '')) THEN
    RAISE EXCEPTION 'The % setting is managed by tirumi, not by the restaurant', _feature USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.feature_switches() s WHERE s.feature = _feature) THEN
    RAISE EXCEPTION 'Unknown feature: %', COALESCE(_feature, 'none') USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _enabled IS NULL THEN
    RAISE EXCEPTION 'Say whether to switch % on or off', _feature USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_replay := public.idem_begin('admin_set_feature', _idempotency_key,
    jsonb_build_object('feature', _feature, 'enabled', _enabled));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  v_before := public.feature_effective(v_venue, _feature);
  INSERT INTO public.venue_features AS f (venue_id, feature, enabled, updated_by, updated_at)
  VALUES (v_venue, _feature, _enabled, auth.uid(), now())
  ON CONFLICT (venue_id, feature) DO UPDATE
     SET enabled = EXCLUDED.enabled, updated_by = EXCLUDED.updated_by, updated_at = now();

  IF v_before IS DISTINCT FROM _enabled THEN
    PERFORM public.write_audit('feature.toggled', 'venue_feature', v_venue,
      jsonb_build_object('feature', _feature, 'enabled', v_before),
      jsonb_build_object('feature', _feature, 'enabled', _enabled),
      NULL, NULL, _idempotency_key);
  END IF;

  v_result := public.feature_switch_state(v_venue, _feature)
              || jsonb_build_object('changed', v_before IS DISTINCT FROM _enabled);
  RETURN public.idem_finish('admin_set_feature', _idempotency_key, v_result);
END;
$$;

-- Helpers: the server's own.
REVOKE ALL ON FUNCTION public.feature_switches() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.feature_effective(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.feature_switch_state(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.feature_admin_venue() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.feature_switches() TO service_role;
GRANT EXECUTE ON FUNCTION public.feature_effective(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.feature_switch_state(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.feature_admin_venue() TO service_role;

-- The admin's calls: the functions check who is asking.
REVOKE ALL ON FUNCTION public.admin_get_features() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_feature(text, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_features() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_feature(text, boolean, text) TO authenticated, service_role;
