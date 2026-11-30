-- Phase 1 integration (docs/architecture/phase1.md 2.7, 3C, 4.2): two language gaps in the guest CRM.
--
-- 1. The guest's own page (/guest/me) showed a switched-off channel's consent
--    wording, and the reward's name, in the language saved on the guest's card,
--    not in the language the phone shows now. crm_guest_page and
--    crm_guest_update take an optional _language ('en' | 'bs' | 'ar'); without
--    one (or with anything else) they answer exactly as before, in the card's
--    language. The ledger is untouched: a tick still records the id of the
--    wording that was shown (crm_consent_texts carries its version and
--    language), and crm_check_text still refuses a wording that is not the
--    current one for its own language.
-- 2. A reward's name could be written in English and Bosnian only. Like
--    menu_items (name, name_bs, name_ar), loyalty_programs gains an optional
--    reward_label_ar. Each language falls back to the venue's other text when
--    its own is empty: Arabic to English, then Bosnian.
-- Everything else in the replaced functions is unchanged from 20261205000200 / 000300.

ALTER TABLE public.loyalty_programs ADD COLUMN IF NOT EXISTS reward_label_ar text;

-- ------------------------------------------------------------ the reward's name per language

CREATE OR REPLACE FUNCTION public.crm_loyalty_json(_venue uuid, _language text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN p.venue_id IS NULL THEN NULL ELSE jsonb_build_object(
    'stamps_required', p.stamps_required, 'head_start', p.head_start, 'min_order_minor', p.min_order_minor,
    'reward_kind', p.reward_kind, 'reward_amount_minor', p.reward_amount_minor, 'daily_cap', p.daily_cap,
    'reward_label', CASE _language
                      WHEN 'bs' THEN COALESCE(p.reward_label_bs, p.reward_label)
                      WHEN 'ar' THEN COALESCE(p.reward_label_ar, p.reward_label, p.reward_label_bs)
                      ELSE COALESCE(p.reward_label, p.reward_label_bs) END,
    'currency', public.crm_currency(_venue)) END
    FROM (SELECT * FROM public.loyalty_programs WHERE venue_id = _venue AND is_active
                AND public.feature_enabled(_venue, 'loyalty')) p
   RIGHT JOIN (SELECT 1) one ON true;
$$;

CREATE OR REPLACE FUNCTION public.admin_crm_save_loyalty(_program jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('admin');
  v_replay jsonb;
  v_item uuid := nullif(_program->>'reward_item_id', '')::uuid;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_crm_save_loyalty', _idempotency_key, _program);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_item IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.menu_items WHERE id = v_item AND venue_id = v_venue) THEN
    RAISE EXCEPTION 'That dish is not on this menu' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  INSERT INTO public.loyalty_programs AS p (venue_id, stamps_required, head_start, min_order_minor, reward_kind, reward_item_id,
    reward_amount_minor, reward_label, reward_label_bs, reward_label_ar, daily_cap, reward_valid_days, is_active, updated_by, updated_at)
  VALUES (v_venue, COALESCE((_program->>'stamps_required')::int, 6), COALESCE((_program->>'head_start')::int, 1),
          COALESCE((_program->>'min_order_minor')::bigint, 300), COALESCE(_program->>'reward_kind', 'amount'), v_item,
          COALESCE((_program->>'reward_amount_minor')::bigint, 0), nullif(left(btrim(coalesce(_program->>'reward_label', '')), 60), ''),
          nullif(left(btrim(coalesce(_program->>'reward_label_bs', '')), 60), ''),
          nullif(left(btrim(coalesce(_program->>'reward_label_ar', '')), 60), ''), COALESCE((_program->>'daily_cap')::int, 2),
          COALESCE((_program->>'reward_valid_days')::int, 90), COALESCE((_program->>'is_active')::boolean, false), auth.uid(), now())
  ON CONFLICT (venue_id) DO UPDATE SET
    stamps_required = EXCLUDED.stamps_required, head_start = EXCLUDED.head_start, min_order_minor = EXCLUDED.min_order_minor,
    reward_kind = EXCLUDED.reward_kind, reward_item_id = EXCLUDED.reward_item_id, reward_amount_minor = EXCLUDED.reward_amount_minor,
    reward_label = EXCLUDED.reward_label, reward_label_bs = EXCLUDED.reward_label_bs, reward_label_ar = EXCLUDED.reward_label_ar,
    daily_cap = EXCLUDED.daily_cap, reward_valid_days = EXCLUDED.reward_valid_days, is_active = EXCLUDED.is_active,
    updated_by = EXCLUDED.updated_by, updated_at = now();
  SELECT to_jsonb(p) - 'venue_id' - 'updated_by' - 'updated_at' INTO v_result FROM public.loyalty_programs p WHERE p.venue_id = v_venue;
  PERFORM public.write_audit('loyalty.saved', 'loyalty_program', v_venue, NULL, v_result, NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_crm_save_loyalty', _idempotency_key, v_result);
END;
$$;

-- ------------------------------------------------------------ the guest's page in the phone's language

-- Callers (crm_guest_page, crm_guest_update) are plpgsql and are replaced below.
DROP FUNCTION public.crm_guest_page_json(uuid, uuid);

/** Everything held about the guest, for their own page (a verified device only), worded in _language. */
CREATE FUNCTION public.crm_guest_page_json(_guest uuid, _venue uuid, _language text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'verified', true,
    'venue_name', public.crm_venue_name(_venue),
    'privacy_contact', (public.crm_settings_of(_venue)).privacy_contact,
    'guest', jsonb_build_object('guest_id', g.id, 'first_name', g.first_name, 'language', g.language,
      'birthday_md', g.birthday_md, 'created_at', g.created_at, 'holdout', g.holdout,
      'phone', (SELECT value FROM public.crm_contact_of(g.id, 'whatsapp')),
      'email', (SELECT value FROM public.crm_contact_of(g.id, 'email')),
      'email_verified', COALESCE((SELECT verified FROM public.crm_contact_of(g.id, 'email')), false)),
    'consents', public.crm_consent_map(g.id),
    'consent_history', (SELECT COALESCE(jsonb_agg(jsonb_build_object('channel', e.channel, 'purpose', e.purpose,
        'action', e.action, 'method', e.method, 'occurred_at', e.occurred_at, 'text_version', t.version)
        ORDER BY e.occurred_at DESC), '[]'::jsonb)
        FROM public.crm_consent_events e JOIN public.crm_consent_texts t ON t.id = e.text_id WHERE e.guest_id = g.id),
    'stamps', public.crm_stamp_balance(g.id),
    'loyalty', public.crm_loyalty_json(_venue, l.lang),
    'rewards', public.crm_rewards_json(g.id),
    'visits', (SELECT COALESCE(jsonb_agg(jsonb_build_object('at', v.first_paid_at, 'total_minor', v.total_minor,
        'stamp_status', v.stamp_status) ORDER BY v.first_paid_at DESC), '[]'::jsonb)
        FROM public.crm_visits v WHERE v.guest_id = g.id),
    'channels', public.crm_channels(_venue),
    'texts', jsonb_build_object('marketing', jsonb_strip_nulls(jsonb_build_object(
      'whatsapp', CASE WHEN public.feature_enabled(_venue, 'crm.whatsapp')
                       THEN public.crm_text_json(public.crm_current_text(_venue, 'whatsapp', 'marketing', l.lang), _venue) END,
      'email', CASE WHEN public.feature_enabled(_venue, 'crm.email')
                    THEN public.crm_text_json(public.crm_current_text(_venue, 'email', 'marketing', l.lang), _venue) END))))
    FROM public.crm_guests g
   CROSS JOIN LATERAL (SELECT CASE WHEN _language IN ('bs', 'en', 'ar') THEN _language ELSE g.language END AS lang) l
   WHERE g.id = _guest;
$$;

DROP FUNCTION public.crm_guest_page(text);

/** The guest's own page. _language: the phone's language now; without it, the card's saved language. */
CREATE FUNCTION public.crm_guest_page(_guest_token text, _language text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_guest record;
BEGIN
  SELECT * INTO v_guest FROM public.crm_token_guest(_guest_token);
  IF NOT v_guest.verified THEN
    RETURN jsonb_build_object('verified', false, 'venue_name', public.crm_venue_name(v_guest.venue_id),
                              'privacy_contact', (public.crm_settings_of(v_guest.venue_id)).privacy_contact);
  END IF;
  RETURN public.crm_guest_page_json(v_guest.guest_id, v_guest.venue_id, _language);
END;
$$;

DROP FUNCTION public.crm_guest_update(text, jsonb);

/** The guest corrects their card; answers with the page, worded in _language (else the card's language). */
CREATE FUNCTION public.crm_guest_update(_guest_token text, _patch jsonb, _language text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_guest record;
  v_birthday text;
BEGIN
  SELECT * INTO v_guest FROM public.crm_token_guest(_guest_token);
  IF NOT v_guest.verified THEN
    RAISE EXCEPTION 'Confirm your number on WhatsApp first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF jsonb_typeof(_patch) <> 'object' THEN RAISE EXCEPTION 'Nothing to change' USING ERRCODE = 'invalid_parameter_value'; END IF;
  v_birthday := nullif(btrim(coalesce(_patch->>'birthday_md', '')), '');
  IF _patch ? 'birthday_md' AND v_birthday IS NOT NULL
     AND (v_birthday !~ '^\d{2}-\d{2}$' OR split_part(v_birthday, '-', 1)::int NOT BETWEEN 1 AND 12
          OR split_part(v_birthday, '-', 2)::int NOT BETWEEN 1 AND 31) THEN
    RAISE EXCEPTION 'Birthday as month and day, for example 04-23' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.crm_write('on');
  UPDATE public.crm_guests SET
    first_name = CASE WHEN _patch ? 'first_name' THEN nullif(left(btrim(coalesce(_patch->>'first_name', '')), 40), '') ELSE first_name END,
    language = CASE WHEN _patch->>'language' IN ('bs', 'en', 'ar') THEN _patch->>'language' ELSE language END,
    birthday_md = CASE WHEN _patch ? 'birthday_md' THEN v_birthday ELSE birthday_md END,
    updated_at = now()
   WHERE id = v_guest.guest_id;
  IF _patch ? 'email' THEN
    IF nullif(btrim(coalesce(_patch->>'email', '')), '') IS NULL THEN
      PERFORM public.crm_write('on');
      DELETE FROM public.crm_guest_identifiers WHERE guest_id = v_guest.guest_id AND type = 'email';
    ELSE
      PERFORM public.crm_set_email(v_guest.guest_id, v_guest.venue_id, _patch->>'email');
    END IF;
  END IF;
  PERFORM public.crm_log_request(v_guest.guest_id, v_guest.venue_id, 'correction', 'guest_page', true);
  RETURN public.crm_guest_page_json(v_guest.guest_id, v_guest.venue_id, _language);
END;
$$;

-- ------------------------------------------------------------ grants (as 20261205000200 gave the dropped ones)

REVOKE ALL ON FUNCTION public.crm_guest_page_json(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_guest_page_json(uuid, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.crm_guest_page(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crm_guest_page(text, text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.crm_guest_update(text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crm_guest_update(text, jsonb, text) TO anon, authenticated, service_role;
