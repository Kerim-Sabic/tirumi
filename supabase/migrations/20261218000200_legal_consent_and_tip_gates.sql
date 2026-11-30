-- Legal round, part 2 (i2/legal-fixes, 2026-11-30): two gates.
--
-- 1. Offers on WhatsApp or e-mail wait for a lawyer's review of the guest's consent wording.
--    BiH ZZLP 12/25 Art 9: consent must be informed and provable, and the wording is what the guest agrees
--    to; tirumi's default texts and every text a restaurant publishes are drafts (crm_consent_texts
--    .legal_review_pending, immutable). A review is recorded here, beside the text, by tirumi only
--    (service role), with who reviewed, a document reference and the date, and an audit row.
--      * guard_venue_feature refuses switching crm.whatsapp / crm.email on while the channel's current
--        texts (marketing and, for WhatsApp, loyalty service; every language) are not all reviewed;
--      * feature_switch_state (admin_get_features) reports locked_reason 'consent_review' and the note
--        "Consent texts need a lawyer's review before messages can be switched on." up front;
--      * crm_text_json / admin_crm_consent_texts report legal_review_pending from the review, so the guest's
--        "Draft wording, pending legal review." line never shows where the channels are on;
--      * admin_crm_publish_consent_text refuses new wording for a channel that is switched on (it would be a
--        draft in front of guests): switch off, publish, have it reviewed, switch on.
--    Nothing is sent today anyway: supabase/functions/crm-send is sandbox only.
-- 2. guest_place_order (A's) drops a tip on a card payment unless the restaurant's card_tips flag is on,
--    the same rule the payments ledger enforces (guard_payment_tip); the only change to that function.
-- Replaced functions are copied from their latest definitions with the one change shown by the comments.

CREATE TABLE public.crm_consent_text_reviews (
    text_id uuid PRIMARY KEY REFERENCES public.crm_consent_texts(id) ON DELETE RESTRICT,
    reviewed_by text NOT NULL CHECK (btrim(reviewed_by) <> ''),
    reference text NOT NULL CHECK (btrim(reference) <> ''),
    reviewed_on date NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.crm_consent_text_reviews IS
  'A lawyer''s review of one consent text: who, a document reference, the date. Written only by crm_mark_text_reviewed (service role); never changed.';
ALTER TABLE public.crm_consent_text_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.crm_consent_text_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.crm_consent_text_reviews TO service_role;

/** Has a lawyer reviewed this text? (A text that was never pending counts as reviewed.) */
CREATE FUNCTION public.crm_text_reviewed(_t public.crm_consent_texts) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT NOT _t.legal_review_pending
      OR EXISTS (SELECT 1 FROM public.crm_consent_text_reviews r WHERE r.text_id = _t.id);
$$;

/** Are all the current consent texts of one channel reviewed? (marketing; for WhatsApp also the loyalty service text; every language.) */
CREATE FUNCTION public.crm_channel_texts_reviewed(_venue uuid, _channel text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH wanted(purpose, lang) AS (
    SELECT p, l FROM unnest(CASE WHEN _channel = 'whatsapp' THEN ARRAY['marketing', 'loyalty_service'] ELSE ARRAY['marketing'] END) p,
                     unnest(ARRAY['bs', 'en', 'ar']) l),
  have AS (
    SELECT public.crm_current_text(_venue, _channel, w.purpose, w.lang) AS t FROM wanted w)
  SELECT COALESCE(count(*) > 0 AND bool_and(public.crm_text_reviewed(h.t)), false) FROM have h WHERE (h.t).id IS NOT NULL;
$$;

/**
 * tirumi records that a lawyer reviewed one consent text: who, a document reference, the date. Service role only.
 * Writes an audit row. Reviewing the same text twice changes nothing.
 */
CREATE FUNCTION public.crm_mark_text_reviewed(_text_id uuid, _reviewed_by text, _reference text, _reviewed_on date DEFAULT CURRENT_DATE)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  t public.crm_consent_texts;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'Only tirumi records a lawyer''s review of a consent text' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO t FROM public.crm_consent_texts WHERE id = _text_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No such consent text' USING ERRCODE = 'no_data_found';
  END IF;
  IF nullif(btrim(COALESCE(_reviewed_by, '')), '') IS NULL OR nullif(btrim(COALESCE(_reference, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Say who reviewed it and give a document reference' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _reviewed_on IS NULL OR _reviewed_on > CURRENT_DATE THEN
    RAISE EXCEPTION 'The review date cannot be empty or in the future' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF EXISTS (SELECT 1 FROM public.crm_consent_text_reviews WHERE text_id = _text_id) THEN
    RETURN jsonb_build_object('text_id', _text_id, 'changed', false);
  END IF;
  INSERT INTO public.crm_consent_text_reviews(text_id, reviewed_by, reference, reviewed_on)
  VALUES (_text_id, btrim(_reviewed_by), btrim(_reference), _reviewed_on);
  INSERT INTO public.audit_log(venue_id, actor_label, action, entity_type, entity_id, after_state, reason)
  VALUES (t.venue_id, 'tirumi', 'consent_text.reviewed', 'crm_consent_text', t.id,
          jsonb_build_object('channel', t.channel, 'purpose', t.purpose, 'language', t.language, 'version', t.version,
                             'reviewed_by', btrim(_reviewed_by), 'reference', btrim(_reference), 'reviewed_on', _reviewed_on),
          left(btrim(_reference), 500));
  RETURN jsonb_build_object('text_id', _text_id, 'changed', true);
END;
$$;

REVOKE ALL ON FUNCTION public.crm_text_reviewed(public.crm_consent_texts) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.crm_channel_texts_reviewed(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.crm_mark_text_reviewed(uuid, text, text, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_text_reviewed(public.crm_consent_texts) TO service_role;
GRANT EXECUTE ON FUNCTION public.crm_channel_texts_reviewed(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.crm_mark_text_reviewed(uuid, text, text, date) TO service_role;

-- ------------------------------------------------------------ replaced functions (one change each)

CREATE OR REPLACE FUNCTION public.guard_venue_feature() RETURNS trigger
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

  -- Offers on WhatsApp or e-mail only once the guest's consent wording has been reviewed by a lawyer
  -- (BiH ZZLP 12/25 Art 9: consent must be informed and provable; the wording is what the guest agrees to).
  IF NEW.feature IN ('crm.whatsapp', 'crm.email')
     AND NOT public.crm_channel_texts_reviewed(NEW.venue_id, substr(NEW.feature, 5)) THEN
    RAISE EXCEPTION 'Offers on % cannot be switched on until the consent texts have been reviewed by a lawyer', substr(NEW.feature, 5)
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

CREATE OR REPLACE FUNCTION public.feature_switch_state(_venue uuid, _feature text) RETURNS jsonb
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

  -- Offers on WhatsApp / e-mail wait for a lawyer's review of the consent wording (guard_venue_feature refuses them too).
  IF _feature IN ('crm.whatsapp', 'crm.email') AND NOT v_on
     AND NOT public.crm_channel_texts_reviewed(_venue, substr(_feature, 5)) THEN
    v_locked := true;
    v_reason := 'consent_review';
  END IF;

  IF v_locked THEN
    v_note := CASE
      WHEN v_reason = 'consent_review'
        THEN 'Consent texts need a lawyer''s review before messages can be switched on.'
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

CREATE OR REPLACE FUNCTION public.crm_text_json(_t public.crm_consent_texts, _venue uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN _t.id IS NULL THEN NULL ELSE jsonb_build_object(
    'id', _t.id, 'version', _t.version, 'legal_review_pending', NOT public.crm_text_reviewed(_t),
    'body', replace(_t.body, '{venue}', public.crm_venue_name(_venue))) END;
$$;

CREATE OR REPLACE FUNCTION public.admin_crm_consent_texts() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
BEGIN
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'venue_id', t.venue_id, 'channel', t.channel, 'purpose', t.purpose,
      'language', t.language, 'version', t.version, 'body', replace(t.body, '{venue}', public.crm_venue_name(v_venue)),
      'legal_review_pending', NOT public.crm_text_reviewed(t), 'published_at', t.published_at,
      'current', (public.crm_current_text(v_venue, t.channel, t.purpose, t.language)).id = t.id)
      ORDER BY t.channel, t.purpose, t.language, t.venue_id NULLS FIRST, t.version DESC), '[]'::jsonb)
    FROM public.crm_consent_texts t WHERE t.venue_id = v_venue OR t.venue_id IS NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_crm_publish_consent_text(_channel text, _purpose text, _language text, _body text, _idempotency_key text)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('admin');
  v_replay jsonb;
  v_version integer;
  v_id uuid;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_crm_publish_consent_text', _idempotency_key,
    jsonb_build_object('c', _channel, 'p', _purpose, 'l', _language, 'b', _body));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  -- A new wording is a draft until a lawyer has reviewed it: not while offers on that channel are switched on.
  IF public.feature_enabled(v_venue, 'crm.' || _channel) THEN
    RAISE EXCEPTION 'Switch offers on % off before publishing new wording; it must be reviewed before it is used', _channel
      USING ERRCODE = 'check_violation';
  END IF;
  IF _purpose = 'marketing' AND _body !~ '16' THEN
    RAISE EXCEPTION 'A marketing consent text must say the guest is 16 or older' USING ERRCODE = 'check_violation';
  END IF;
  SELECT COALESCE(max(version), 0) + 1 INTO v_version FROM public.crm_consent_texts
   WHERE (venue_id = v_venue OR venue_id IS NULL) AND channel = _channel AND purpose = _purpose AND language = _language;
  PERFORM public.crm_write('on');
  INSERT INTO public.crm_consent_texts(venue_id, channel, purpose, language, version, body, legal_review_pending)
  VALUES (v_venue, _channel, _purpose, _language, v_version, btrim(_body), true)
  RETURNING id INTO v_id;
  PERFORM public.write_audit('consent_text.published', 'crm_consent_text', v_id, NULL,
    jsonb_build_object('channel', _channel, 'purpose', _purpose, 'language', _language, 'version', v_version), NULL, NULL, _idempotency_key);
  v_result := jsonb_build_object('text_id', v_id, 'version', v_version);
  RETURN public.idem_finish('admin_crm_publish_consent_text', _idempotency_key, v_result);
END;
$$;

CREATE OR REPLACE FUNCTION public.guest_place_order(_session_id uuid, _session_token text, _guest_name text, _payment_method text, _items jsonb, _tip numeric DEFAULT 0, _client_order_id uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_order public.orders;
  v_item_count int;
  v_order_count int;
  v_items_total numeric(10,2);
  v_tip numeric(10,2);
  v_method text;
  v_is_card boolean;
  v_status public.order_status;
  v_ticket_id uuid;
  v_unavailable text;
  v_unavailable_ids text;
  v_qty int;
  v_hold text;
  v_lines jsonb;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

  IF _client_order_id IS NOT NULL THEN
    SELECT * INTO v_order
      FROM public.orders o
     WHERE o.table_session_id = v_session.id AND o.client_order_id = _client_order_id;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'order_id', v_order.id,
        'order_code', v_order.order_code,
        'status', v_order.status,
        'total', v_order.total,
        'tip_amount', v_order.tip_amount,
        'payment_method', v_order.payment_method,
        'payment_status', v_order.payment_status,
        'awaiting_payment', v_order.status = 'awaiting_payment',
        'ticket_id', NULL,
        'replayed', true,
        'held', v_order.held_reason IS NOT NULL AND v_order.released_to_kitchen_at IS NULL
      );
    END IF;
  END IF;

  IF NOT COALESCE((SELECT ordering_enabled FROM public.restaurant_settings WHERE venue_id = v_session.venue_id), true) THEN
    RAISE EXCEPTION 'Ordering is paused' USING ERRCODE = 'feature_not_supported';
  END IF;

  v_method := CASE
    WHEN _payment_method IN ('card', 'card_online') THEN 'card_online'
    WHEN _payment_method = 'pos_terminal' THEN 'pos_terminal'
    ELSE 'cash'
  END;
  v_is_card := v_method = 'card_online';

  IF v_is_card AND NOT public.online_card_payments_enabled() THEN
    RAISE EXCEPTION 'Online card payment is currently unavailable' USING ERRCODE = 'feature_not_supported';
  END IF;

  IF jsonb_typeof(_items) <> 'array' THEN
    RAISE EXCEPTION 'Order items must be an array';
  END IF;

  SELECT jsonb_array_length(_items) INTO v_item_count;
  IF v_item_count < 1 OR v_item_count > 20 THEN
    RAISE EXCEPTION 'Invalid order size';
  END IF;

  SELECT COALESCE(sum(LEAST(GREATEST(COALESCE((item->>'quantity')::int, 1), 1), 10)), 0)::int
    INTO v_qty
    FROM jsonb_array_elements(_items) AS item;
  IF v_qty > 60 THEN
    RAISE EXCEPTION 'Invalid order size';
  END IF;

  UPDATE public.table_sessions SET last_heartbeat_at = now() WHERE id = v_session.id;

  SELECT count(*) INTO v_order_count
    FROM public.orders
   WHERE table_session_id = v_session.id;
  IF v_order_count >= 30 THEN
    RAISE EXCEPTION 'Maximum orders reached for this session';
  END IF;

  WITH requested AS (
    SELECT DISTINCT (item->>'menu_item_id')::uuid AS menu_item_id
      FROM jsonb_array_elements(_items) AS item
  )
  SELECT string_agg(COALESCE(mi.name, 'Unknown item'), ', '),
         jsonb_agg(r.menu_item_id)::text
    INTO v_unavailable, v_unavailable_ids
    FROM requested r
    LEFT JOIN public.menu_items mi ON mi.id = r.menu_item_id
   WHERE mi.id IS NULL OR mi.venue_id <> v_session.venue_id OR NOT public.menu_item_orderable(mi);

  IF v_unavailable IS NOT NULL THEN
    RAISE EXCEPTION 'Unavailable: %', v_unavailable
      USING ERRCODE = 'no_data_found', DETAIL = v_unavailable_ids;
  END IF;

  SELECT round(sum(pl.unit_price * pl.quantity)::numeric, 2)
    INTO v_items_total
    FROM public.price_order_lines(_items) pl;

  IF v_items_total IS NULL OR v_items_total <= 0 THEN
    RAISE EXCEPTION 'No available menu items found';
  END IF;

  v_tip := round(GREATEST(COALESCE(_tip, 0), 0)::numeric, 2);
  v_tip := LEAST(v_tip, round(v_items_total * 0.40, 2), 200);
  -- A tip on a card payment only where the restaurant's card_tips flag is on: the payments ledger refuses it
  -- otherwise (guard_payment_tip), and in Bosnia and Herzegovina card tips wait for a tax administration opinion.
  IF v_is_card AND NOT public.feature_enabled(v_session.venue_id, 'card_tips') THEN
    v_tip := 0;
  END IF;

  v_status := CASE WHEN v_is_card THEN 'awaiting_payment'::public.order_status
                   ELSE 'pending'::public.order_status END;

  IF NOT v_is_card THEN
    v_hold := public.order_hold_reason(v_session.id, v_items_total, v_qty);
  END IF;

  INSERT INTO public.orders(
    table_session_id, total, tip_amount, status, guest_name,
    payment_method, payment_status, order_code, released_to_kitchen_at, client_order_id,
    held_reason, held_at
  )
  VALUES (
    v_session.id, v_items_total + v_tip, v_tip, v_status,
    nullif(left(trim(coalesce(_guest_name, '')), 80), ''),
    v_method,
    CASE WHEN v_is_card THEN 'pending' ELSE 'unpaid' END,
    public.next_order_code(v_session.venue_id),
    CASE WHEN v_is_card OR v_hold IS NOT NULL THEN NULL ELSE now() END,
    _client_order_id,
    v_hold,
    CASE WHEN v_hold IS NULL THEN NULL ELSE now() END
  )
  RETURNING * INTO v_order;

  INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, notes, status, regular_unit_price, components, modifiers)
  SELECT v_order.id, pl.menu_item_id, pl.quantity, pl.unit_price, pl.notes, 'pending', pl.regular_unit_price, pl.components, pl.modifiers
    FROM public.price_order_lines(_items) pl
   ORDER BY pl.line_no;

  INSERT INTO public.suggestion_conversions(
    order_id, source_item_id, recommended_item_id, placement, quantity, line_total, decision_id)
  SELECT
    v_order.id,
    (SELECT src.id FROM public.menu_items src
      WHERE src.id = public.analytics_uuid(item->'from_suggestion'->>'source_item_id')
        AND src.venue_id = v_session.venue_id),
    (item->>'menu_item_id')::uuid,
    COALESCE(nullif(item->'from_suggestion'->>'placement', ''), 'cart'),
    LEAST(GREATEST(COALESCE((item->>'quantity')::int, 1), 1), 10),
    round(public.menu_item_unit_price(mi) * LEAST(GREATEST(COALESCE((item->>'quantity')::int, 1), 1), 10), 2),
    (SELECT d.id FROM public.recommendation_decisions d
      WHERE d.id = public.analytics_uuid(item->'from_suggestion'->>'decision_id')
        AND d.session_id = v_session.id
        AND (d.chosen_item_id = mi.id
             OR d.candidates @> jsonb_build_array(jsonb_build_object('item_id', mi.id))))
  FROM jsonb_array_elements(_items) AS item
  JOIN public.menu_items mi ON mi.id = (item->>'menu_item_id')::uuid
  WHERE jsonb_typeof(item->'from_suggestion') = 'object';

  IF NOT v_is_card AND v_hold IS NULL THEN
    v_ticket_id := public.enqueue_station_tickets(v_order.id);
  END IF;

  -- order.placed (contract 2.8): lines as the kitchen and connectors read them.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', oi.id, 'order_id', oi.order_id, 'check_id', v_session.id, 'menu_item_id', oi.menu_item_id,
           'name', mi.name, 'quantity', oi.quantity,
           'unit_price_minor', round(oi.unit_price * 100)::bigint,
           'line_total_minor', round(oi.unit_price * oi.quantity * 100)::bigint,
           'modifiers', oi.modifiers, 'components', oi.components, 'station', mi.station,
           'status', oi.status, 'notes', oi.notes, 'guest_label', NULL, 'added_via', 'guest',
           'voided_quantity', 0) ORDER BY oi.created_at, oi.id), '[]'::jsonb)
    INTO v_lines
    FROM public.order_items oi JOIN public.menu_items mi ON mi.id = oi.menu_item_id
   WHERE oi.order_id = v_order.id;
  PERFORM public.a_emit_event('order.placed', 'order', v_order.id, jsonb_build_object(
    'order_id', v_order.id, 'check_id', v_session.id, 'order_code', v_order.order_code, 'added_via', 'guest',
    'lines', v_lines, 'total_minor', round(v_order.total * 100)::bigint,
    'currency', public.a_venue_currency(v_session.venue_id)), _client_order_id::text);

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'status', v_order.status,
    'total', v_order.total,
    'tip_amount', v_order.tip_amount,
    'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status,
    'awaiting_payment', v_is_card,
    'ticket_id', v_ticket_id,
    'held', v_hold IS NOT NULL,
    'held_reason', v_hold
  );
END;
$$;
