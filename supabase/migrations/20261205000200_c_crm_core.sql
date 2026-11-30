-- Phase 1, workstream C: guest CRM, core functions (docs/architecture/phase1.md 3C).
--
-- Guest side: every call is checked by the table session's token
-- (assert_guest_session) and, for anything about the guest, by the guest's own
-- device token (only its sha256 is stored). No staff path can create a
-- consent event: crm_grant_consent and crm_guest_grant need the guest's tokens,
-- crm_verify_whatsapp runs only for the service role (the webhook), and the
-- ledger refuses any other writer.
--
-- Stamps come from paid checks (payment.recorded / refund.recorded /
-- payment.voided in domain_events), capped per guest per business day and
-- reversed on refund. Codes and rewards go through E's apply_adjustment with
-- tirumi.crm_ctx = 'on', set only around that call.
--
-- Every message passes crm_send_gate (consent, verified contact, suppression,
-- frequency cap) when it is queued and again when it is claimed for sending;
-- a trigger refuses a queued or claimed row the gate refuses. Holdout guests
-- are recorded as 'holdout' (the control arm) and never sent anything.

-- ================================================================= helpers

CREATE FUNCTION public.crm_sha256(_text text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT
    SET search_path TO 'public'
    AS $$ SELECT encode(sha256(convert_to(_text, 'UTF8')), 'hex') $$;

/** The hash a suppression and a consent proof keep: per venue, so lists cannot be joined across venues. */
CREATE FUNCTION public.crm_identifier_hash(_venue uuid, _value text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT
    SET search_path TO 'public'
    AS $$ SELECT public.crm_sha256(_venue::text || ':' || lower(btrim(_value))) $$;

CREATE FUNCTION public.crm_new_token() RETURNS text
    LANGUAGE sql VOLATILE
    SET search_path TO 'public'
    AS $$ SELECT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') $$;

/** A local or international number as E.164 ("061 123 456" with 387 → "+38761123456"), or NULL. */
CREATE FUNCTION public.crm_normalise_phone(_raw text, _cc text DEFAULT '387') RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
DECLARE
  v text := btrim(coalesce(_raw, ''));
  d text;
BEGIN
  IF v = '' OR v ~ '[^0-9+()./ -]' THEN RETURN NULL; END IF;
  d := regexp_replace(v, '[^0-9]', '', 'g');
  IF left(v, 1) = '+' THEN
    d := d;
  ELSIF left(d, 2) = '00' THEN
    d := substr(d, 3);
  ELSIF left(d, 1) = '0' THEN
    d := coalesce(_cc, '387') || substr(d, 2);
  ELSIF left(d, char_length(coalesce(_cc, '387'))) = coalesce(_cc, '387') AND char_length(d) >= 10 THEN
    d := d;
  ELSE
    d := coalesce(_cc, '387') || d;
  END IF;
  IF d !~ '^[1-9][0-9]{7,14}$' THEN RETURN NULL; END IF;
  RETURN '+' || d;
END;
$$;

/** "+38761123420" → "+387 6• ••• •20": country code, first digit, last two. Same shape whatever the length. */
CREATE FUNCTION public.crm_mask_phone(_e164 text, _cc text DEFAULT '387') RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
DECLARE
  d text := regexp_replace(coalesce(_e164, ''), '[^0-9]', '', 'g');
  cc text := CASE WHEN left(d, char_length(coalesce(_cc, ''))) = _cc AND _cc <> '' THEN _cc ELSE left(d, 3) END;
  rest text;
BEGIN
  IF char_length(d) < 7 THEN RETURN NULL; END IF;
  rest := substr(d, char_length(cc) + 1);
  RETURN '+' || cc || ' ' || left(rest, 1) || '• ••• •' || right(rest, 2);
END;
$$;

/** "amina.h@mail.example" → "a•••@m•••.example". */
CREATE FUNCTION public.crm_mask_email(_email text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN _email IS NULL OR position('@' in _email) < 2 THEN NULL ELSE
    left(_email, 1) || '•••@' || left(split_part(_email, '@', 2), 1) || '•••'
    || CASE WHEN split_part(_email, '@', 2) ~ '\.' THEN '.' || regexp_replace(split_part(_email, '@', 2), '^.*\.', '') ELSE '' END
  END;
$$;

/** The venue's CRM settings, or the defaults when it has saved none. */
CREATE FUNCTION public.crm_settings_of(_venue uuid) RETURNS public.crm_settings
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  r public.crm_settings;
BEGIN
  SELECT * INTO r FROM public.crm_settings WHERE venue_id = _venue;
  IF NOT FOUND THEN
    r.venue_id := _venue; r.phone_country_code := '387'; r.holdout_pct := 15;
    r.quiet_from := '21:00'; r.quiet_to := '09:00'; r.marketing_cap_days := 28; r.winback_min_days := 21;
    r.low_rating_alert_at := 2;
  END IF;
  RETURN r;
END;
$$;

CREATE FUNCTION public.crm_venue_name(_venue uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT COALESCE((SELECT name FROM public.venues WHERE id = _venue), 'the restaurant') $$;

CREATE FUNCTION public.crm_currency(_venue uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT COALESCE((SELECT currency::text FROM public.restaurant_settings WHERE venue_id = _venue), 'BAM') $$;

/** Write mode for C's own tables, for this transaction ('on' or 'erase'); '' closes it. */
CREATE FUNCTION public.crm_write(_mode text) RETURNS void
    LANGUAGE plpgsql VOLATILE
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM set_config('tirumi.crm_write', coalesce(_mode, ''), true);
END;
$$;

/** The current consent: the latest event for (guest, channel, purpose). Never stored. */
CREATE FUNCTION public.crm_consent_now(_guest uuid, _channel text, _purpose text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT e.action = 'granted' FROM public.crm_consent_events e
                    WHERE e.guest_id = _guest AND e.channel = _channel AND e.purpose = _purpose
                    ORDER BY e.occurred_at DESC, e.action DESC LIMIT 1), false);
$$;

CREATE FUNCTION public.crm_consent_map(_guest uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(jsonb_object_agg(c.channel, c.purposes), '{}'::jsonb)
    FROM (SELECT ch.channel, jsonb_object_agg(p.purpose, public.crm_consent_now(_guest, ch.channel, p.purpose)) AS purposes
            FROM (VALUES ('whatsapp'), ('viber'), ('sms'), ('email')) ch(channel)
            CROSS JOIN (VALUES ('marketing'), ('loyalty_service')) p(purpose)
           GROUP BY ch.channel) c;
$$;

CREATE FUNCTION public.crm_stamp_balance(_guest uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT COALESCE(sum(stamps), 0)::int FROM public.loyalty_stamp_events WHERE guest_id = _guest $$;

/** The wording guests see now for a channel and purpose: the venue's latest version, else tirumi's. */
CREATE FUNCTION public.crm_current_text(_venue uuid, _channel text, _purpose text, _language text)
RETURNS public.crm_consent_texts
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT t.* FROM public.crm_consent_texts t
   WHERE (t.venue_id = _venue OR t.venue_id IS NULL) AND t.channel = _channel AND t.purpose = _purpose
     AND t.language IN (_language, 'en', 'bs')
   ORDER BY (t.language = _language) DESC, (t.language = 'en') DESC, (t.venue_id IS NOT NULL) DESC, t.version DESC
   LIMIT 1;
$$;

CREATE FUNCTION public.crm_text_json(_t public.crm_consent_texts, _venue uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN _t.id IS NULL THEN NULL ELSE jsonb_build_object(
    'id', _t.id, 'version', _t.version, 'legal_review_pending', _t.legal_review_pending,
    'body', replace(_t.body, '{venue}', public.crm_venue_name(_venue))) END;
$$;

/** The guest a device token belongs to (any of their devices). Sets the request's venue. */
CREATE FUNCTION public.crm_token_guest(_guest_token text,
  OUT guest_id uuid, OUT venue_id uuid, OUT verified boolean, OUT status text, OUT device_id uuid)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF nullif(btrim(coalesce(_guest_token, '')), '') IS NULL OR char_length(_guest_token) > 200 THEN
    RAISE EXCEPTION 'This guest link is not valid' USING ERRCODE = 'invalid_authorization_specification';
  END IF;
  SELECT i.guest_id, i.venue_id, i.verified_at IS NOT NULL, g.status, i.id
    INTO guest_id, venue_id, verified, status, device_id
    FROM public.crm_guest_identifiers i JOIN public.crm_guests g ON g.id = i.guest_id
   WHERE i.type = 'device' AND i.value = public.crm_sha256(_guest_token)
   LIMIT 1;
  IF guest_id IS NULL OR status <> 'active' THEN
    RAISE EXCEPTION 'This guest link is not valid' USING ERRCODE = 'invalid_authorization_specification';
  END IF;
  PERFORM public.use_venue(venue_id);
END;
$$;

/** Staff entry: the caller's venue, which must grant the permission ('admin' = restaurant admin). */
CREATE FUNCTION public.crm_enter_staff(_permission text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF auth.uid() IS NULL OR v_venue IS NULL OR NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Sign in as staff of this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (_permission = 'admin' AND NOT public.can_admin(v_venue))
     OR (_permission <> 'admin' AND NOT public.has_permission(v_venue, _permission)) THEN
    RAISE EXCEPTION 'You need the % permission for this: ask the owner', _permission USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  RETURN v_venue;
END;
$$;

CREATE FUNCTION public.crm_new_code(_venue uuid) RETURNS text
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  -- No 0/O or 1/I: read out loud and typed without mistakes.
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
BEGIN
  FOR attempt IN 1..20 LOOP
    -- The first six bytes of a v4 uuid are random.
    v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    v_code := '';
    FOR i IN 0..5 LOOP
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM public.crm_verifications WHERE venue_id = _venue AND code = v_code) THEN
      RETURN v_code;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'Could not make a code: try again';
END;
$$;

CREATE FUNCTION public.crm_wa_link(_venue uuid, _code text, _language text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN s.whatsapp_number IS NULL THEN NULL
    ELSE 'https://wa.me/' || s.whatsapp_number || '?text='
         || CASE _language WHEN 'en' THEN 'My%20code%3A%20' WHEN 'ar' THEN 'Code%3A%20' ELSE 'Moj%20kod%3A%20' END || _code END
    FROM public.crm_settings_of(_venue) s;
$$;

/** The open verification for a device, made anew when the last one expired. */
CREATE FUNCTION public.crm_verification_for(_guest uuid, _venue uuid, _device_hash text, _session uuid, _language text)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v public.crm_verifications;
BEGIN
  SELECT * INTO v FROM public.crm_verifications
   WHERE guest_id = _guest AND device_hash = _device_hash AND channel = 'whatsapp'
     AND used_at IS NULL AND expires_at > now()
   ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN
    IF _session IS NOT NULL AND (SELECT count(*) FROM public.crm_verifications WHERE session_id = _session) >= 6 THEN
      RAISE EXCEPTION 'Too many tries at this table: ask your waiter' USING ERRCODE = 'program_limit_exceeded';
    END IF;
    PERFORM public.crm_write('on');
    INSERT INTO public.crm_verifications(guest_id, venue_id, channel, code, device_hash, session_id, expires_at)
    VALUES (_guest, _venue, 'whatsapp', public.crm_new_code(_venue), _device_hash, _session, now() + interval '30 minutes')
    RETURNING * INTO v;
  END IF;
  RETURN jsonb_build_object('code', v.code, 'expires_at', v.expires_at, 'wa_link', public.crm_wa_link(_venue, v.code, _language));
END;
$$;

CREATE FUNCTION public.crm_holdout_for(_venue uuid, _guest uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT abs(hashtext(_venue::text || ':holdout:' || _guest::text)) % 100 < (public.crm_settings_of(_venue)).holdout_pct;
$$;

/** Link a guest to a check (the session); emits guest.joined once per link. No phone or name in the event. */
CREATE FUNCTION public.crm_link_check(_session uuid, _guest uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  UPDATE public.table_sessions SET crm_guest_id = _guest
   WHERE id = _session AND crm_guest_id IS DISTINCT FROM _guest;
  IF FOUND THEN
    PERFORM public.emit_event('guest.joined', 'check', _session, jsonb_build_object('guest_id', _guest, 'check_id', _session));
    RETURN true;
  END IF;
  RETURN false;
END;
$$;

CREATE FUNCTION public.crm_loyalty_json(_venue uuid, _language text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN p.venue_id IS NULL THEN NULL ELSE jsonb_build_object(
    'stamps_required', p.stamps_required, 'head_start', p.head_start, 'min_order_minor', p.min_order_minor,
    'reward_kind', p.reward_kind, 'reward_amount_minor', p.reward_amount_minor, 'daily_cap', p.daily_cap,
    'reward_label', CASE WHEN _language = 'bs' THEN COALESCE(p.reward_label_bs, p.reward_label)
                         ELSE COALESCE(p.reward_label, p.reward_label_bs) END,
    'currency', public.crm_currency(_venue)) END
    FROM (SELECT * FROM public.loyalty_programs WHERE venue_id = _venue AND is_active
                AND public.feature_enabled(_venue, 'loyalty')) p
   RIGHT JOIN (SELECT 1) one ON true;
$$;

CREATE FUNCTION public.crm_rewards_json(_guest uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', r.id, 'expires_at', r.expires_at,
           'code', CASE WHEN r.code_expires_at > now() THEN r.code END,
           'code_expires_at', CASE WHEN r.code_expires_at > now() THEN r.code_expires_at END)
         ORDER BY r.issued_at), '[]'::jsonb)
    FROM public.loyalty_rewards r
   WHERE r.guest_id = _guest AND r.redeemed_at IS NULL AND r.expires_at > now();
$$;

CREATE FUNCTION public.crm_channels(_venue uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(jsonb_agg(c ORDER BY o), '[]'::jsonb)
    FROM (VALUES ('whatsapp', 1), ('email', 2)) ch(c, o)
   WHERE public.feature_enabled(_venue, 'crm.' || c);
$$;

-- ============================================================ guest side

/** What the guest's phone shows at this table: the join card, the stamp card, the codes. */
CREATE FUNCTION public.crm_guest_state(_session_id uuid, _token text, _guest_token text DEFAULT NULL, _language text DEFAULT NULL)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_venue uuid;
  v_guest record;
  v_lang text;
  v_has_order boolean;
  v_member jsonb := NULL;
  v_texts jsonb;
  v_device_hash text;
BEGIN
  v_session := public.assert_guest_session(_session_id, _token);
  v_venue := v_session.venue_id;
  IF NOT public.feature_enabled(v_venue, 'crm') THEN
    RETURN jsonb_build_object('enabled', false, 'venue_name', public.crm_venue_name(v_venue), 'currency', public.crm_currency(v_venue), 'join_offered', false,
      'loyalty', NULL, 'codes_enabled', false, 'channels', '[]'::jsonb, 'whatsapp_number', NULL,
      'texts', jsonb_build_object('marketing', '{}'::jsonb, 'service', NULL), 'member', NULL);
  END IF;
  -- Stamps from payments that just happened show at once.
  PERFORM public.crm_process_recent(v_venue);

  IF _guest_token IS NOT NULL THEN
    v_device_hash := public.crm_sha256(_guest_token);
    SELECT i.guest_id, i.verified_at IS NOT NULL AS verified, g.first_name, g.language
      INTO v_guest
      FROM public.crm_guest_identifiers i JOIN public.crm_guests g ON g.id = i.guest_id
     WHERE i.venue_id = v_venue AND i.type = 'device' AND i.value = v_device_hash AND g.status = 'active';
    IF FOUND THEN
      -- A returning phone: this visit counts for the guest, without typing anything.
      PERFORM public.crm_link_check(v_session.id, v_guest.guest_id);
      v_lang := COALESCE(_language, v_guest.language);
      v_member := jsonb_build_object(
        'guest_id', v_guest.guest_id,
        'first_name', CASE WHEN v_guest.verified THEN v_guest.first_name END,
        'language', v_guest.language,
        'verified', v_guest.verified,
        'stamps', CASE WHEN v_guest.verified THEN public.crm_stamp_balance(v_guest.guest_id) END,
        'rewards', CASE WHEN v_guest.verified THEN public.crm_rewards_json(v_guest.guest_id) ELSE '[]'::jsonb END,
        'consents', public.crm_consent_map(v_guest.guest_id),
        'verification', CASE WHEN v_guest.verified THEN NULL
                             ELSE public.crm_verification_for(v_guest.guest_id, v_venue, v_device_hash, v_session.id, v_lang) END);
    END IF;
  END IF;
  v_lang := COALESCE(_language, v_lang, 'bs');
  IF v_lang NOT IN ('bs', 'en', 'ar') THEN v_lang := 'bs'; END IF;

  v_has_order := EXISTS (SELECT 1 FROM public.orders o WHERE o.table_session_id = v_session.id
                          AND o.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled'));
  v_texts := jsonb_build_object(
    'marketing', jsonb_strip_nulls(jsonb_build_object(
      'whatsapp', CASE WHEN public.feature_enabled(v_venue, 'crm.whatsapp')
                       THEN public.crm_text_json(public.crm_current_text(v_venue, 'whatsapp', 'marketing', v_lang), v_venue) END,
      'email', CASE WHEN public.feature_enabled(v_venue, 'crm.email')
                    THEN public.crm_text_json(public.crm_current_text(v_venue, 'email', 'marketing', v_lang), v_venue) END)),
    'service', public.crm_text_json(public.crm_current_text(v_venue, 'whatsapp', 'loyalty_service', v_lang), v_venue));

  RETURN jsonb_build_object(
    'enabled', true,
    'venue_name', public.crm_venue_name(v_venue),
    'currency', public.crm_currency(v_venue),
    'join_offered', v_has_order AND v_member IS NULL,
    'loyalty', public.crm_loyalty_json(v_venue, v_lang),
    'codes_enabled', public.feature_enabled(v_venue, 'discount_codes'),
    'channels', public.crm_channels(v_venue),
    'whatsapp_number', (public.crm_settings_of(v_venue)).whatsapp_number,
    'texts', v_texts,
    'member', v_member);
END;
$$;

/**
 * Join from the "order sent" screen: only after an order exists on this table
 * (never before ordering). Joining gives no marketing consent: each marketing
 * channel is a separate, unticked box (crm_grant_consent). The number is
 * proved by the guest's own WhatsApp message (crm_verify_whatsapp).
 */
CREATE FUNCTION public.crm_join(_session_id uuid, _token text, _phone text, _language text DEFAULT 'bs',
                                _first_name text DEFAULT NULL, _client_id text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_venue uuid;
  v_settings public.crm_settings;
  v_phone text;
  v_guest uuid;
  v_existing boolean := false;
  v_phone_verified boolean := false;
  v_token text := public.crm_new_token();
  v_lang text := CASE WHEN _language IN ('bs', 'en', 'ar') THEN _language ELSE 'bs' END;
  v_name text := nullif(left(btrim(coalesce(_first_name, '')), 40), '');
BEGIN
  v_session := public.assert_guest_session(_session_id, _token);
  v_venue := v_session.venue_id;
  IF NOT public.feature_enabled(v_venue, 'crm') THEN
    RAISE EXCEPTION 'This restaurant does not offer a guest card' USING ERRCODE = 'feature_not_supported';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.table_session_id = v_session.id
                  AND o.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled')) THEN
    RAISE EXCEPTION 'You can join once your order is sent' USING ERRCODE = 'check_violation';
  END IF;
  v_settings := public.crm_settings_of(v_venue);
  v_phone := public.crm_normalise_phone(_phone, v_settings.phone_country_code);
  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'That does not look like a phone number' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  PERFORM public.crm_write('on');
  SELECT i.guest_id, i.verified_at IS NOT NULL INTO v_guest, v_phone_verified
    FROM public.crm_guest_identifiers i JOIN public.crm_guests g ON g.id = i.guest_id
   WHERE i.venue_id = v_venue AND i.type = 'phone' AND i.value = v_phone AND g.status = 'active';
  IF FOUND THEN
    v_existing := true;
  ELSE
    v_guest := gen_random_uuid();
    INSERT INTO public.crm_guests(id, venue_id, first_seen_source, language, first_name, holdout)
    VALUES (v_guest, v_venue, 'order_sent', v_lang, v_name, public.crm_holdout_for(v_venue, v_guest));
    INSERT INTO public.crm_guest_identifiers(guest_id, venue_id, type, value)
    VALUES (v_guest, v_venue, 'phone', v_phone);
  END IF;

  -- This phone's own token; it is proved together with the number.
  INSERT INTO public.crm_guest_identifiers(guest_id, venue_id, type, value)
  VALUES (v_guest, v_venue, 'device', public.crm_sha256(v_token));
  IF nullif(btrim(coalesce(_client_id, '')), '') IS NOT NULL THEN
    -- So "forget me" on this phone (guest_forget_me) also reaches the guest card.
    INSERT INTO public.crm_guest_identifiers(guest_id, venue_id, type, value)
    VALUES (v_guest, v_venue, 'device', public.crm_sha256('client:' || btrim(_client_id)))
    ON CONFLICT (venue_id, type, value) DO NOTHING;
  END IF;

  PERFORM public.crm_link_check(v_session.id, v_guest);
  RETURN jsonb_build_object(
    'guest_id', v_guest, 'guest_token', v_token, 'existing', v_existing, 'verified', false,
    'verification', public.crm_verification_for(v_guest, v_venue, public.crm_sha256(v_token), v_session.id, v_lang));
END;
$$;

CREATE FUNCTION public.crm_contact_of(_guest uuid, _channel text, OUT value text, OUT verified boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT i.value, i.verified_at IS NOT NULL FROM public.crm_guest_identifiers i
   WHERE i.guest_id = _guest AND i.type = CASE WHEN _channel = 'email' THEN 'email' ELSE 'phone' END
   ORDER BY i.verified_at DESC NULLS LAST, i.created_at DESC LIMIT 1;
$$;

/** Record one consent event (the only writer of the ledger besides erasure and STOP). */
CREATE FUNCTION public.crm_record_consent(_guest uuid, _venue uuid, _channel text, _purpose text, _action text,
  _text_id uuid, _method text, _source text, _session uuid, _age boolean) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_contact record;
BEGIN
  IF public.crm_consent_now(_guest, _channel, _purpose) = (_action = 'granted') THEN
    RETURN false;   -- already so: no duplicate event
  END IF;
  SELECT * INTO v_contact FROM public.crm_contact_of(_guest, _channel);
  PERFORM public.crm_write('on');
  INSERT INTO public.crm_consent_events(guest_id, venue_id, channel, purpose, action, text_id, method, source_screen,
                                        session_id, identifier_hash, age_confirmed)
  VALUES (_guest, _venue, _channel, _purpose, _action, _text_id, _method, left(_source, 40), _session,
          CASE WHEN v_contact.value IS NOT NULL THEN public.crm_identifier_hash(_venue, v_contact.value) END,
          COALESCE(_age, false));
  RETURN true;
END;
$$;

CREATE FUNCTION public.crm_check_text(_venue uuid, _text_id uuid, _channel text, _purpose text) RETURNS public.crm_consent_texts
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  t public.crm_consent_texts;
  cur public.crm_consent_texts;
BEGIN
  SELECT * INTO t FROM public.crm_consent_texts WHERE id = _text_id AND (venue_id = _venue OR venue_id IS NULL);
  IF NOT FOUND OR t.channel <> _channel OR t.purpose <> _purpose THEN
    RAISE EXCEPTION 'That wording is not for this choice' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  cur := public.crm_current_text(_venue, _channel, _purpose, t.language);
  IF cur.id IS DISTINCT FROM t.id THEN
    RAISE EXCEPTION 'The wording has changed: please read it again' USING ERRCODE = 'check_violation';
  END IF;
  RETURN t;
END;
$$;

CREATE FUNCTION public.crm_set_email(_guest uuid, _venue uuid, _email text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_email text := lower(btrim(coalesce(_email, '')));
  v_owner uuid;
BEGIN
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR char_length(v_email) > 254 THEN
    RAISE EXCEPTION 'That does not look like an e-mail address' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT guest_id INTO v_owner FROM public.crm_guest_identifiers WHERE venue_id = _venue AND type = 'email' AND value = v_email;
  IF FOUND AND v_owner <> _guest THEN
    RAISE EXCEPTION 'That e-mail address is already on another guest card' USING ERRCODE = 'unique_violation';
  END IF;
  IF NOT FOUND THEN
    PERFORM public.crm_write('on');
    DELETE FROM public.crm_guest_identifiers WHERE guest_id = _guest AND type = 'email';
    INSERT INTO public.crm_guest_identifiers(guest_id, venue_id, type, value) VALUES (_guest, _venue, 'email', v_email);
    -- Double opt-in: the address is used only after the guest confirms it from their inbox.
    INSERT INTO public.crm_verifications(guest_id, venue_id, channel, code, expires_at)
    VALUES (_guest, _venue, 'email', public.crm_new_code(_venue), now() + interval '48 hours');
    PERFORM public.crm_queue_send(_guest, NULL, 'email', 'loyalty_service', 'confirm_email', NULL);
  END IF;
  RETURN v_email;
END;
$$;

/**
 * A marketing box the guest ticked on their own phone. Needs both the table's
 * session token and the guest's device token: staff have neither, so staff
 * can never create consent for a guest.
 */
CREATE FUNCTION public.crm_grant_consent(_session_id uuid, _token text, _channel text, _purpose text, _text_id uuid,
                                         _guest_token text DEFAULT NULL, _age_confirmed boolean DEFAULT false,
                                         _email text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_guest record;
  v_changed boolean;
BEGIN
  v_session := public.assert_guest_session(_session_id, _token);
  SELECT * INTO v_guest FROM public.crm_token_guest(_guest_token);
  IF v_guest.venue_id <> v_session.venue_id OR v_session.crm_guest_id IS DISTINCT FROM v_guest.guest_id THEN
    RAISE EXCEPTION 'Join at this table first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _purpose <> 'marketing' OR _channel NOT IN ('whatsapp', 'email') THEN
    RAISE EXCEPTION 'Only offers on WhatsApp or e-mail can be chosen here' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT public.feature_enabled(v_session.venue_id, 'crm.' || _channel) THEN
    RAISE EXCEPTION 'This restaurant does not send offers on %', _channel USING ERRCODE = 'feature_not_supported';
  END IF;
  IF NOT COALESCE(_age_confirmed, false) THEN
    RAISE EXCEPTION 'Offers are only for guests aged 16 or older' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM public.crm_check_text(v_session.venue_id, _text_id, _channel, _purpose);
  IF _channel = 'email' THEN
    PERFORM public.crm_set_email(v_guest.guest_id, v_session.venue_id, _email);
  END IF;
  v_changed := public.crm_record_consent(v_guest.guest_id, v_session.venue_id, _channel, 'marketing', 'granted', _text_id,
                                         'checkbox', 'order_sent', v_session.id, true);
  -- A new, explicit yes lifts an earlier "stop" on that channel (never a bounce or a complaint).
  PERFORM public.crm_write('on');
  DELETE FROM public.crm_suppressions s
   WHERE s.venue_id = v_session.venue_id AND s.channel = _channel AND s.reason IN ('unsubscribed', 'objected')
     AND s.identifier_hash = (SELECT public.crm_identifier_hash(v_session.venue_id, c.value) FROM public.crm_contact_of(v_guest.guest_id, _channel) c);
  RETURN jsonb_build_object('granted', true, 'changed', v_changed);
END;
$$;

/** Withdraw, from the guest page or a message's unsubscribe link: as easy as giving it (one call, any of their devices). */
CREATE FUNCTION public.crm_withdraw(_guest_token text, _channel text, _purpose text, _via text DEFAULT 'guest_page') RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_guest record;
  v_text uuid;
  v_changed boolean;
  v_contact record;
BEGIN
  SELECT * INTO v_guest FROM public.crm_token_guest(_guest_token);
  IF _channel NOT IN ('whatsapp', 'viber', 'sms', 'email') OR _purpose NOT IN ('marketing', 'loyalty_service') THEN
    RAISE EXCEPTION 'Unknown choice' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT text_id INTO v_text FROM public.crm_consent_events
   WHERE guest_id = v_guest.guest_id AND channel = _channel AND purpose = _purpose ORDER BY occurred_at DESC LIMIT 1;
  IF v_text IS NULL THEN
    RETURN jsonb_build_object('withdrawn', true, 'changed', false);
  END IF;
  v_changed := public.crm_record_consent(v_guest.guest_id, v_guest.venue_id, _channel, _purpose, 'withdrawn', v_text,
    CASE WHEN _via = 'unsubscribe_link' THEN 'unsubscribe_link' ELSE 'guest_page' END,
    CASE WHEN _via = 'unsubscribe_link' THEN 'message_link' ELSE 'guest_page' END, NULL, false);
  PERFORM public.crm_write('on');
  IF _via = 'unsubscribe_link' THEN
    SELECT * INTO v_contact FROM public.crm_contact_of(v_guest.guest_id, _channel);
    IF v_contact.value IS NOT NULL THEN
      INSERT INTO public.crm_suppressions(venue_id, identifier_hash, channel, reason)
      VALUES (v_guest.venue_id, public.crm_identifier_hash(v_guest.venue_id, v_contact.value), _channel, 'unsubscribed')
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  -- Nothing still waiting goes out after a withdrawal.
  UPDATE public.crm_message_sends SET status = 'blocked', blocked_reason = 'withdrawn'
   WHERE guest_id = v_guest.guest_id AND channel = _channel AND purpose = _purpose AND status = 'queued';
  RETURN jsonb_build_object('withdrawn', true, 'changed', v_changed);
END;
$$;

/** Turn offers back on from the guest page (a verified device only). */
CREATE FUNCTION public.crm_guest_grant(_guest_token text, _channel text, _purpose text, _text_id uuid,
                                       _age_confirmed boolean DEFAULT false, _email text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_guest record;
  v_changed boolean;
BEGIN
  SELECT * INTO v_guest FROM public.crm_token_guest(_guest_token);
  IF NOT v_guest.verified THEN
    RAISE EXCEPTION 'Confirm your number on WhatsApp first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _purpose <> 'marketing' OR _channel NOT IN ('whatsapp', 'email') THEN
    RAISE EXCEPTION 'Only offers on WhatsApp or e-mail can be chosen here' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT public.feature_enabled(v_guest.venue_id, 'crm.' || _channel) THEN
    RAISE EXCEPTION 'This restaurant does not send offers on %', _channel USING ERRCODE = 'feature_not_supported';
  END IF;
  IF NOT COALESCE(_age_confirmed, false) THEN
    RAISE EXCEPTION 'Offers are only for guests aged 16 or older' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM public.crm_check_text(v_guest.venue_id, _text_id, _channel, _purpose);
  IF _channel = 'email' AND _email IS NOT NULL THEN
    PERFORM public.crm_set_email(v_guest.guest_id, v_guest.venue_id, _email);
  ELSIF _channel = 'email' AND (SELECT value FROM public.crm_contact_of(v_guest.guest_id, 'email')) IS NULL THEN
    RAISE EXCEPTION 'Add your e-mail address first' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_changed := public.crm_record_consent(v_guest.guest_id, v_guest.venue_id, _channel, 'marketing', 'granted', _text_id,
                                         'guest_page', 'guest_page', NULL, true);
  PERFORM public.crm_write('on');
  DELETE FROM public.crm_suppressions s
   WHERE s.venue_id = v_guest.venue_id AND s.channel = _channel AND s.reason IN ('unsubscribed', 'objected')
     AND s.identifier_hash = (SELECT public.crm_identifier_hash(v_guest.venue_id, c.value) FROM public.crm_contact_of(v_guest.guest_id, _channel) c);
  RETURN jsonb_build_object('granted', true, 'changed', v_changed);
END;
$$;

/** Double opt-in: the guest types the code from the confirmation e-mail on their own page. */
CREATE FUNCTION public.crm_verify_email(_guest_token text, _code text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v public.crm_verifications;
  v_guest record;
BEGIN
  SELECT * INTO v_guest FROM public.crm_token_guest(_guest_token);
  SELECT * INTO v FROM public.crm_verifications
   WHERE guest_id = v_guest.guest_id AND channel = 'email' AND code = upper(btrim(coalesce(_code, '')))
   ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'unknown_code'); END IF;
  IF v.used_at IS NOT NULL THEN RETURN jsonb_build_object('status', 'already'); END IF;
  IF v.expires_at < now() THEN RETURN jsonb_build_object('status', 'expired'); END IF;
  PERFORM public.crm_write('on');
  UPDATE public.crm_verifications SET used_at = now() WHERE id = v.id;
  UPDATE public.crm_guest_identifiers SET verified_at = now(), verification_method = 'email_link'
   WHERE guest_id = v.guest_id AND type = 'email' AND verified_at IS NULL;
  RETURN jsonb_build_object('status', 'verified');
END;
$$;

/** Everything held about the guest, for their own page (a verified device only). */
CREATE FUNCTION public.crm_guest_page_json(_guest uuid, _venue uuid) RETURNS jsonb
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
    'loyalty', public.crm_loyalty_json(_venue, g.language),
    'rewards', public.crm_rewards_json(g.id),
    'visits', (SELECT COALESCE(jsonb_agg(jsonb_build_object('at', v.first_paid_at, 'total_minor', v.total_minor,
        'stamp_status', v.stamp_status) ORDER BY v.first_paid_at DESC), '[]'::jsonb)
        FROM public.crm_visits v WHERE v.guest_id = g.id),
    'channels', public.crm_channels(_venue),
    'texts', jsonb_build_object('marketing', jsonb_strip_nulls(jsonb_build_object(
      'whatsapp', CASE WHEN public.feature_enabled(_venue, 'crm.whatsapp')
                       THEN public.crm_text_json(public.crm_current_text(_venue, 'whatsapp', 'marketing', g.language), _venue) END,
      'email', CASE WHEN public.feature_enabled(_venue, 'crm.email')
                    THEN public.crm_text_json(public.crm_current_text(_venue, 'email', 'marketing', g.language), _venue) END))))
    FROM public.crm_guests g WHERE g.id = _guest;
$$;

CREATE FUNCTION public.crm_log_request(_guest uuid, _venue uuid, _type text, _channel text, _done boolean, _note text DEFAULT NULL)
RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM public.crm_write('on');
  INSERT INTO public.crm_data_requests(guest_id, venue_id, type, channel, note, done_at, handled_by)
  VALUES (_guest, _venue, _type, _channel, left(_note, 500), CASE WHEN _done THEN now() END,
          CASE WHEN _done THEN auth.uid() END)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE FUNCTION public.crm_guest_page(_guest_token text) RETURNS jsonb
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
  RETURN public.crm_guest_page_json(v_guest.guest_id, v_guest.venue_id);
END;
$$;

CREATE FUNCTION public.crm_guest_update(_guest_token text, _patch jsonb) RETURNS jsonb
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
  RETURN public.crm_guest_page_json(v_guest.guest_id, v_guest.venue_id);
END;
$$;

/** Everything held about one guest, machine-readable (the right of access and portability). */
CREATE FUNCTION public.crm_export_json(_guest uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'exported_at', now(),
    'controller', public.crm_venue_name(g.venue_id),
    'guest', jsonb_build_object('id', g.id, 'first_name', g.first_name, 'language', g.language, 'birthday_md', g.birthday_md,
                                'created_at', g.created_at, 'first_seen_source', g.first_seen_source, 'status', g.status,
                                'in_holdout_group', g.holdout),
    'contacts', (SELECT COALESCE(jsonb_agg(jsonb_build_object('type', i.type, 'value', i.value, 'verified_at', i.verified_at,
                   'verification_method', i.verification_method)), '[]'::jsonb)
                   FROM public.crm_guest_identifiers i WHERE i.guest_id = g.id AND i.type <> 'device'),
    'consents', (SELECT COALESCE(jsonb_agg(jsonb_build_object('channel', e.channel, 'purpose', e.purpose, 'action', e.action,
                   'method', e.method, 'source_screen', e.source_screen, 'occurred_at', e.occurred_at,
                   'text', t.body, 'text_version', t.version) ORDER BY e.occurred_at), '[]'::jsonb)
                   FROM public.crm_consent_events e JOIN public.crm_consent_texts t ON t.id = e.text_id WHERE e.guest_id = g.id),
    'visits', (SELECT COALESCE(jsonb_agg(jsonb_build_object('at', v.first_paid_at, 'total_minor', v.total_minor,
                 'stamp_status', v.stamp_status) ORDER BY v.first_paid_at), '[]'::jsonb)
                 FROM public.crm_visits v WHERE v.guest_id = g.id),
    'stamps', (SELECT COALESCE(jsonb_agg(jsonb_build_object('kind', s.kind, 'stamps', s.stamps, 'at', s.at) ORDER BY s.at), '[]'::jsonb)
                 FROM public.loyalty_stamp_events s WHERE s.guest_id = g.id),
    'rewards', (SELECT COALESCE(jsonb_agg(jsonb_build_object('issued_at', r.issued_at, 'expires_at', r.expires_at,
                  'redeemed_at', r.redeemed_at) ORDER BY r.issued_at), '[]'::jsonb)
                  FROM public.loyalty_rewards r WHERE r.guest_id = g.id),
    'messages', (SELECT COALESCE(jsonb_agg(jsonb_build_object('channel', m.channel, 'purpose', m.purpose, 'template', m.template,
                   'status', m.status, 'created_at', m.created_at, 'sent_at', m.sent_at, 'body', m.body) ORDER BY m.created_at), '[]'::jsonb)
                   FROM public.crm_message_sends m WHERE m.guest_id = g.id),
    'data_requests', (SELECT COALESCE(jsonb_agg(jsonb_build_object('type', d.type, 'received_at', d.received_at,
                        'done_at', d.done_at) ORDER BY d.received_at), '[]'::jsonb)
                        FROM public.crm_data_requests d WHERE d.guest_id = g.id))
    FROM public.crm_guests g WHERE g.id = _guest;
$$;

CREATE FUNCTION public.crm_guest_export(_guest_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_guest record;
BEGIN
  SELECT * INTO v_guest FROM public.crm_token_guest(_guest_token);
  IF NOT v_guest.verified THEN
    RAISE EXCEPTION 'Confirm your number on WhatsApp first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.crm_log_request(v_guest.guest_id, v_guest.venue_id, 'access', 'guest_page', true);
  PERFORM public.write_audit('guest.exported', 'crm_guest', v_guest.guest_id, NULL,
    jsonb_build_object('by', 'guest'), NULL, 'guest');
  RETURN public.crm_export_json(v_guest.guest_id);
END;
$$;

/**
 * Erasure: the profile is anonymised and every contact deleted. What stays is
 * the minimal proof (consent events without their session link, with the
 * hashed contact) and a hashed suppression per channel, so the number is never
 * messaged again by mistake. Visits stay as anonymous counts.
 */
CREATE FUNCTION public.crm_erase(_guest uuid, _actor text, _reason text DEFAULT NULL, _channel text DEFAULT 'guest_page')
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  g public.crm_guests;
  r record;
  v_text uuid;
BEGIN
  SELECT * INTO g FROM public.crm_guests WHERE id = _guest FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Guest not found' USING ERRCODE = 'no_data_found'; END IF;
  IF g.status = 'anonymised' THEN RETURN jsonb_build_object('erased', true, 'already', true); END IF;
  PERFORM public.use_venue(g.venue_id);
  PERFORM public.crm_write('on');

  FOR r IN SELECT type, value FROM public.crm_guest_identifiers WHERE guest_id = _guest AND type IN ('phone', 'email') LOOP
    INSERT INTO public.crm_suppressions(venue_id, identifier_hash, channel, reason)
    SELECT g.venue_id, public.crm_identifier_hash(g.venue_id, r.value), ch, 'erased'
      FROM unnest(CASE WHEN r.type = 'email' THEN ARRAY['email'] ELSE ARRAY['whatsapp', 'viber', 'sms'] END) ch
    ON CONFLICT DO NOTHING;
  END LOOP;

  -- Every consent still on is closed in the ledger, then each event keeps only the minimum proof.
  FOR r IN SELECT DISTINCT channel, purpose FROM public.crm_consent_events WHERE guest_id = _guest LOOP
    IF public.crm_consent_now(_guest, r.channel, r.purpose) THEN
      SELECT text_id INTO v_text FROM public.crm_consent_events
       WHERE guest_id = _guest AND channel = r.channel AND purpose = r.purpose ORDER BY occurred_at DESC LIMIT 1;
      PERFORM public.crm_record_consent(_guest, g.venue_id, r.channel, r.purpose, 'withdrawn', v_text, 'erasure', 'erasure', NULL, false);
    END IF;
  END LOOP;
  PERFORM public.crm_write('erase');
  UPDATE public.crm_consent_events SET session_id = NULL WHERE guest_id = _guest AND session_id IS NOT NULL;
  PERFORM public.crm_write('on');

  DELETE FROM public.crm_verifications WHERE guest_id = _guest;
  DELETE FROM public.crm_guest_identifiers WHERE guest_id = _guest;
  UPDATE public.crm_message_sends SET body = NULL,
         status = CASE WHEN status = 'queued' THEN 'blocked' ELSE status END,
         blocked_reason = CASE WHEN status = 'queued' THEN 'erased' ELSE blocked_reason END
   WHERE guest_id = _guest;
  UPDATE public.loyalty_rewards SET code = NULL, code_expires_at = NULL,
         expires_at = LEAST(expires_at, now())
   WHERE guest_id = _guest AND redeemed_at IS NULL;
  UPDATE public.crm_guests SET first_name = NULL, birthday_md = NULL, status = 'anonymised', anonymised_at = now(), updated_at = now()
   WHERE id = _guest;
  UPDATE public.table_sessions SET crm_guest_id = NULL WHERE crm_guest_id = _guest;
  PERFORM public.crm_log_request(_guest, g.venue_id, 'erasure', _channel, true, _reason);
  PERFORM public.write_audit('guest.erased', 'crm_guest', _guest, jsonb_build_object('status', 'active'),
    jsonb_build_object('status', 'anonymised'), _reason, _actor);
  RETURN jsonb_build_object('erased', true);
END;
$$;

CREATE FUNCTION public.crm_guest_delete(_guest_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_guest record;
BEGIN
  SELECT * INTO v_guest FROM public.crm_token_guest(_guest_token);
  IF NOT v_guest.verified THEN
    RAISE EXCEPTION 'Confirm your number on WhatsApp first, or ask the restaurant to delete it' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN public.crm_erase(v_guest.guest_id, 'guest', 'Asked by the guest on their page', 'guest_page');
END;
$$;

/** A short-lived single-use code for one reward, shown on the guest's phone for the waiter. */
CREATE FUNCTION public.crm_reward_code(_guest_token text, _reward_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_guest record;
  r public.loyalty_rewards;
  v_code text;
BEGIN
  SELECT * INTO v_guest FROM public.crm_token_guest(_guest_token);
  IF NOT v_guest.verified THEN
    RAISE EXCEPTION 'Confirm your number on WhatsApp first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO r FROM public.loyalty_rewards WHERE id = _reward_id AND guest_id = v_guest.guest_id FOR UPDATE;
  IF NOT FOUND OR r.redeemed_at IS NOT NULL OR r.expires_at <= now() THEN
    RAISE EXCEPTION 'This reward is no longer available' USING ERRCODE = 'check_violation';
  END IF;
  IF r.code IS NOT NULL AND r.code_expires_at > now() + interval '2 minutes' THEN
    RETURN jsonb_build_object('code', r.code, 'code_expires_at', r.code_expires_at);
  END IF;
  FOR attempt IN 1..20 LOOP
    v_code := lpad((('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint % 1000000)::text, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.loyalty_rewards WHERE venue_id = r.venue_id AND code = v_code AND redeemed_at IS NULL);
  END LOOP;
  PERFORM public.crm_write('on');
  UPDATE public.loyalty_rewards SET code = v_code, code_expires_at = now() + interval '10 minutes' WHERE id = r.id
  RETURNING * INTO r;
  RETURN jsonb_build_object('code', r.code, 'code_expires_at', r.code_expires_at);
END;
$$;

-- ============================================================ loyalty

/** Convert full cards into rewards (the stamps leave the card as 'redeemed'). */
CREATE FUNCTION public.crm_issue_rewards(_guest uuid, _venue uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  p public.loyalty_programs;
  v_n integer := 0;
  v_id uuid;
BEGIN
  SELECT * INTO p FROM public.loyalty_programs WHERE venue_id = _venue AND is_active;
  IF NOT FOUND THEN RETURN 0; END IF;
  PERFORM public.crm_write('on');
  WHILE public.crm_stamp_balance(_guest) >= p.stamps_required AND v_n < 5 LOOP
    INSERT INTO public.loyalty_rewards(guest_id, venue_id, expires_at)
    VALUES (_guest, _venue, now() + make_interval(days => p.reward_valid_days)) RETURNING id INTO v_id;
    INSERT INTO public.loyalty_stamp_events(guest_id, venue_id, reward_id, kind, stamps, reason)
    VALUES (_guest, _venue, v_id, 'redeemed', -p.stamps_required, 'Card full: reward issued');
    v_n := v_n + 1;
  END LOOP;
  IF v_n > 0 THEN
    PERFORM public.crm_queue_send(_guest, NULL, 'whatsapp', 'loyalty_service', 'reward_ready', NULL);
  END IF;
  RETURN v_n;
END;
$$;

/**
 * A payment event for a check. Stamps: one per check, when the check is fully
 * paid and its paid amount meets the programme's minimum, at most daily_cap
 * per guest per business day; a head start once, after the first paid check;
 * reversed when a refund or a voided payment leaves the check below the
 * minimum or unpaid.
 */
CREATE FUNCTION public.crm_on_payment(_event jsonb) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_type text := _event->>'type';
  p jsonb := COALESCE(_event->'payload', '{}'::jsonb);
  v_at timestamptz := COALESCE((_event->>'occurred_at')::timestamptz, now());
  v_check uuid;
  v_payment uuid;
  s public.table_sessions;
  prog public.loyalty_programs;
  t record;
  v_day date;
  v_today integer;
  v_status text;
  v_earned integer;
BEGIN
  v_payment := COALESCE((p->>'id')::uuid, (p->>'payment_id')::uuid);
  v_check := COALESCE((p->>'check_id')::uuid, (SELECT check_id FROM public.payments WHERE id = v_payment));
  IF v_check IS NULL THEN RETURN 'no_check'; END IF;
  SELECT * INTO s FROM public.table_sessions WHERE id = v_check;
  IF NOT FOUND OR s.crm_guest_id IS NULL THEN RETURN 'no_guest'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_guests WHERE id = s.crm_guest_id AND status = 'active') THEN RETURN 'no_guest'; END IF;
  PERFORM public.use_venue(s.venue_id);
  PERFORM public.crm_write('on');
  SELECT * INTO t FROM public.till_check_totals(v_check);
  SELECT * INTO prog FROM public.loyalty_programs
   WHERE venue_id = s.venue_id AND is_active AND public.feature_enabled(s.venue_id, 'loyalty');
  v_day := public.business_day(v_at);

  IF v_type = 'payment.recorded' THEN
    IF t.due_minor > 0 THEN RETURN 'not_settled'; END IF;
    INSERT INTO public.crm_visits(guest_id, venue_id, check_id, first_paid_at, total_minor, qualifying, stamp_status)
    VALUES (s.crm_guest_id, s.venue_id, v_check, v_at, GREATEST(t.paid_minor, 0), false, 'none')
    ON CONFLICT (check_id) DO UPDATE SET total_minor = EXCLUDED.total_minor;
    IF prog.venue_id IS NULL THEN
      UPDATE public.crm_visits SET stamp_status = 'no_programme' WHERE check_id = v_check AND stamp_status = 'none';
      RETURN 'no_programme';
    END IF;
    IF EXISTS (SELECT 1 FROM public.loyalty_stamp_events WHERE check_id = v_check AND kind = 'earned') THEN
      RETURN 'already';
    END IF;
    IF t.paid_minor < prog.min_order_minor THEN
      UPDATE public.crm_visits SET stamp_status = 'below_minimum', qualifying = false WHERE check_id = v_check;
      RETURN 'below_minimum';
    END IF;
    -- Earned minus reversed today, so a refunded check frees its place under the cap.
    SELECT COALESCE(sum(e.stamps), 0) INTO v_today FROM public.loyalty_stamp_events e
     WHERE e.guest_id = s.crm_guest_id AND e.business_day = v_day AND e.kind IN ('earned', 'reversed')
       AND e.check_id IS NOT NULL;
    IF v_today >= prog.daily_cap THEN
      UPDATE public.crm_visits SET stamp_status = 'capped', qualifying = true WHERE check_id = v_check;
      RETURN 'capped';
    END IF;
    INSERT INTO public.loyalty_stamp_events(guest_id, venue_id, check_id, payment_id, kind, stamps, business_day, at)
    VALUES (s.crm_guest_id, s.venue_id, v_check, v_payment, 'earned', 1, v_day, v_at);
    IF prog.head_start > 0 AND NOT EXISTS (SELECT 1 FROM public.loyalty_stamp_events
                                            WHERE guest_id = s.crm_guest_id AND kind = 'head_start') THEN
      INSERT INTO public.loyalty_stamp_events(guest_id, venue_id, check_id, kind, stamps, business_day, reason, at)
      VALUES (s.crm_guest_id, s.venue_id, v_check, 'head_start', prog.head_start, v_day, 'Head start on the first paid visit', v_at);
    END IF;
    UPDATE public.crm_visits SET stamp_status = 'earned', qualifying = true WHERE check_id = v_check;
    PERFORM public.crm_issue_rewards(s.crm_guest_id, s.venue_id);
    RETURN 'earned';
  END IF;

  IF v_type IN ('refund.recorded', 'payment.voided') THEN
    UPDATE public.crm_visits SET total_minor = GREATEST(t.paid_minor, 0) WHERE check_id = v_check;
    SELECT COALESCE(sum(stamps), 0) INTO v_earned FROM public.loyalty_stamp_events
     WHERE check_id = v_check AND kind IN ('earned', 'reversed');
    IF v_earned > 0 AND (t.due_minor > 0 OR t.paid_minor < COALESCE(prog.min_order_minor, 0)) THEN
      INSERT INTO public.loyalty_stamp_events(guest_id, venue_id, check_id, payment_id, kind, stamps, business_day, reason, at)
      VALUES (s.crm_guest_id, s.venue_id, v_check, v_payment, 'reversed', -v_earned,
              (SELECT business_day FROM public.loyalty_stamp_events WHERE check_id = v_check AND kind = 'earned' LIMIT 1),
              CASE v_type WHEN 'refund.recorded' THEN 'Refunded' ELSE 'Payment voided' END, v_at);
      UPDATE public.crm_visits SET stamp_status = 'reversed', qualifying = false WHERE check_id = v_check;
      v_status := 'reversed';
    END IF;
    RETURN COALESCE(v_status, 'kept');
  END IF;
  RETURN 'ignored';
END;
$$;

/**
 * The CRM's event worker: reads domain_events after its cursor (payments,
 * refunds, voided payments) and stamps cards. Safe to call often and from
 * anywhere (SKIP LOCKED: one worker at a time); keeps the caller's venue.
 */
CREATE FUNCTION public.crm_process_events(_limit integer DEFAULT 500) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_saved text := current_setting('tirumi.venue', true);
  v_last bigint;
  v_max bigint;
  e record;
  v_n integer := 0;
BEGIN
  SELECT last_event_id INTO v_last FROM public.crm_worker_state WHERE id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN 0; END IF;
  v_max := v_last;
  FOR e IN SELECT d.id, d.type, d.payload, d.occurred_at FROM public.domain_events d
            WHERE d.id > v_last ORDER BY d.id LIMIT GREATEST(COALESCE(_limit, 500), 1) LOOP
    v_max := e.id;
    IF e.type IN ('payment.recorded', 'refund.recorded', 'payment.voided') THEN
      BEGIN
        PERFORM public.crm_on_payment(jsonb_build_object('type', e.type, 'payload', e.payload, 'occurred_at', e.occurred_at));
        v_n := v_n + 1;
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'crm_on_payment skipped event %: %', e.id, SQLERRM;
      END;
    END IF;
  END LOOP;
  IF v_max > v_last THEN
    PERFORM public.crm_write('on');
    UPDATE public.crm_worker_state SET last_event_id = v_max, updated_at = now() WHERE id;
  END IF;
  PERFORM set_config('tirumi.venue', COALESCE(v_saved, ''), true);
  RETURN v_n;
END;
$$;

/**
 * The same for one venue's last three hours, without moving the worker's
 * cursor: called on a guest's or a staff member's request so a payment just
 * taken shows on the card at once. crm_on_payment is idempotent (one earned
 * stamp per check, one reversal), so seeing an event twice changes nothing.
 * Only this venue's events: a user never writes another venue's rows.
 */
CREATE FUNCTION public.crm_process_recent(_venue uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_saved text := current_setting('tirumi.venue', true);
  e record;
  v_n integer := 0;
BEGIN
  FOR e IN SELECT d.id, d.type, d.payload, d.occurred_at FROM public.domain_events d
            WHERE d.venue_id = _venue AND d.type IN ('payment.recorded', 'refund.recorded', 'payment.voided')
              AND d.occurred_at > now() - interval '3 hours'
            ORDER BY d.id LIMIT 300 LOOP
    BEGIN
      PERFORM public.crm_on_payment(jsonb_build_object('type', e.type, 'payload', e.payload, 'occurred_at', e.occurred_at));
      v_n := v_n + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'crm_on_payment skipped event %: %', e.id, SQLERRM;
    END;
  END LOOP;
  PERFORM set_config('tirumi.venue', COALESCE(v_saved, ''), true);
  RETURN v_n;
END;
$$;

-- ============================================================ codes and rewards

/** Apply an adjustment as C (E's apply_adjustment trusts tirumi.crm_ctx only for codes and rewards). */
CREATE FUNCTION public.crm_apply(_check uuid, _line uuid, _kind text, _value bigint, _reason text, _source uuid, _key text)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM set_config('tirumi.crm_ctx', 'on', true);
  BEGIN
    v_result := public.apply_adjustment(_check, _line, _kind, _value::integer, _reason, _source, _key);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('tirumi.crm_ctx', '', true);
    RAISE;
  END;
  PERFORM set_config('tirumi.crm_ctx', '', true);
  RETURN v_result;
END;
$$;

CREATE FUNCTION public.crm_apply_code(_session public.table_sessions, _code text, _key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  dc public.discount_codes;
  t record;
  v_amount bigint;
  v_adj jsonb;
  v_uses integer;
BEGIN
  IF NOT public.feature_enabled(_session.venue_id, 'discount_codes') THEN
    RAISE EXCEPTION 'This restaurant does not take codes' USING ERRCODE = 'feature_not_supported';
  END IF;
  SELECT * INTO dc FROM public.discount_codes
   WHERE venue_id = _session.venue_id AND lower(code) = lower(btrim(coalesce(_code, ''))) AND is_active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown code' USING ERRCODE = 'no_data_found'; END IF;
  IF dc.starts_at IS NOT NULL AND now() < dc.starts_at THEN
    RAISE EXCEPTION 'This code starts on %', to_char(dc.starts_at AT TIME ZONE 'Europe/Sarajevo', 'DD.MM.YYYY.') USING ERRCODE = 'check_violation';
  END IF;
  IF dc.ends_at IS NOT NULL AND now() >= dc.ends_at THEN
    RAISE EXCEPTION 'This code has expired' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.discount_code_uses WHERE code_id = dc.id AND check_id = _session.id) THEN
    RAISE EXCEPTION 'This code is already on the bill' USING ERRCODE = 'unique_violation';
  END IF;
  IF dc.max_uses IS NOT NULL THEN
    SELECT count(*) INTO v_uses FROM public.discount_code_uses u JOIN public.check_adjustments a ON a.id = u.adjustment_id
     WHERE u.code_id = dc.id AND a.voided_at IS NULL;
    IF v_uses >= dc.max_uses THEN RAISE EXCEPTION 'This code has been used up' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  IF dc.per_guest_limit IS NOT NULL AND _session.crm_guest_id IS NOT NULL THEN
    SELECT count(*) INTO v_uses FROM public.discount_code_uses u JOIN public.check_adjustments a ON a.id = u.adjustment_id
     WHERE u.code_id = dc.id AND u.guest_id = _session.crm_guest_id AND a.voided_at IS NULL;
    IF v_uses >= dc.per_guest_limit THEN RAISE EXCEPTION 'You have already used this code' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  SELECT * INTO t FROM public.till_check_totals(_session.id);
  IF t.gross_minor < dc.min_order_minor THEN
    RAISE EXCEPTION 'This code needs an order of at least %', public.from_minor(dc.min_order_minor) USING ERRCODE = 'check_violation';
  END IF;
  v_amount := CASE dc.kind WHEN 'percent' THEN round((t.gross_minor - t.adjustments_minor) * dc.value / 10000.0)::bigint
                           ELSE dc.value END;
  -- Never more than is still owed.
  v_amount := LEAST(v_amount, t.due_minor);
  IF v_amount <= 0 THEN RAISE EXCEPTION 'Nothing left to take off this bill' USING ERRCODE = 'check_violation'; END IF;
  v_adj := public.crm_apply(_session.id, NULL, 'code', v_amount, 'Code ' || upper(dc.code), dc.id, _key);
  PERFORM public.crm_write('on');
  INSERT INTO public.discount_code_uses(code_id, venue_id, guest_id, check_id, adjustment_id)
  VALUES (dc.id, _session.venue_id, _session.crm_guest_id, _session.id, (v_adj->>'adjustment_id')::uuid);
  RETURN v_adj || jsonb_build_object('label', upper(dc.code));
END;
$$;

/** The waiter types a discount code onto a check (order.take). */
CREATE FUNCTION public.crm_redeem_code(_check_id uuid, _code text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_replay jsonb;
BEGIN
  v_session := public.till_enter_check(_check_id, 'order.take');
  v_replay := public.idem_begin('crm_redeem_code', _idempotency_key, jsonb_build_object('check', _check_id, 'code', lower(btrim(coalesce(_code, '')))));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  RETURN public.idem_finish('crm_redeem_code', _idempotency_key, public.crm_apply_code(v_session, _code, _idempotency_key));
END;
$$;

/** The guest types a code on their own tab. */
CREATE FUNCTION public.crm_guest_redeem_code(_session_id uuid, _token text, _code text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_replay jsonb;
BEGIN
  v_session := public.assert_guest_session(_session_id, _token);
  SELECT * INTO v_session FROM public.table_sessions WHERE id = v_session.id FOR UPDATE;
  v_replay := public.idem_begin('crm_guest_redeem_code', _idempotency_key, jsonb_build_object('check', _session_id, 'code', lower(btrim(coalesce(_code, '')))));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  RETURN public.idem_finish('crm_guest_redeem_code', _idempotency_key, public.crm_apply_code(v_session, _code, _idempotency_key));
END;
$$;

/** The waiter confirms the guest's reward code on the check (order.take). Single use. */
CREATE FUNCTION public.crm_redeem_reward(_check_id uuid, _code text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_replay jsonb;
  r public.loyalty_rewards;
  p public.loyalty_programs;
  v_line record;
  v_value bigint;
  v_adj jsonb;
  v_label text;
BEGIN
  v_session := public.till_enter_check(_check_id, 'order.take');
  v_replay := public.idem_begin('crm_redeem_reward', _idempotency_key, jsonb_build_object('check', _check_id, 'code', btrim(coalesce(_code, ''))));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF NOT public.feature_enabled(v_session.venue_id, 'loyalty') THEN
    RAISE EXCEPTION 'The stamp card is switched off' USING ERRCODE = 'feature_not_supported';
  END IF;
  SELECT * INTO r FROM public.loyalty_rewards
   WHERE venue_id = v_session.venue_id AND code = btrim(coalesce(_code, '')) AND redeemed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown or already used reward code' USING ERRCODE = 'no_data_found'; END IF;
  IF r.expires_at <= now() THEN RAISE EXCEPTION 'This reward has expired' USING ERRCODE = 'check_violation'; END IF;
  IF r.code_expires_at IS NULL OR r.code_expires_at <= now() THEN
    RAISE EXCEPTION 'This code has run out: ask the guest to open the reward again' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO p FROM public.loyalty_programs WHERE venue_id = v_session.venue_id;
  IF p.reward_kind = 'item' THEN
    SELECT l.* INTO v_line FROM public.till_lines(_check_id) l
     WHERE l.menu_item_id = p.reward_item_id AND l.eligible AND l.net_qty > 0
       AND l.net_minor > COALESCE((SELECT sum(a.amount_minor) FROM public.check_adjustments a
                                    WHERE a.order_item_id = l.order_item_id AND a.voided_at IS NULL), 0)
     ORDER BY l.unit_minor DESC LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Add % to the order first: the reward is that item',
        COALESCE((SELECT name FROM public.menu_items WHERE id = p.reward_item_id), 'the reward item') USING ERRCODE = 'check_violation';
    END IF;
    v_value := v_line.unit_minor;
    v_label := COALESCE(p.reward_label, (SELECT name FROM public.menu_items WHERE id = p.reward_item_id));
    v_adj := public.crm_apply(_check_id, v_line.order_item_id, 'loyalty_reward', v_value, 'Loyalty reward', r.id, _idempotency_key);
  ELSE
    v_value := LEAST(p.reward_amount_minor, (SELECT due_minor FROM public.till_check_totals(_check_id)));
    IF v_value <= 0 THEN RAISE EXCEPTION 'Nothing left to take off this bill' USING ERRCODE = 'check_violation'; END IF;
    v_label := COALESCE(p.reward_label, 'Loyalty reward');
    v_adj := public.crm_apply(_check_id, NULL, 'loyalty_reward', v_value, 'Loyalty reward', r.id, _idempotency_key);
  END IF;
  PERFORM public.crm_write('on');
  UPDATE public.loyalty_rewards
     SET redeemed_at = now(), redeemed_check_id = _check_id, redeemed_by = auth.uid(),
         adjustment_id = (v_adj->>'adjustment_id')::uuid
   WHERE id = r.id;
  PERFORM public.write_audit('reward.redeemed', 'loyalty_reward', r.id, NULL,
    jsonb_build_object('check_id', _check_id, 'amount_minor', (v_adj->>'amount_minor')::bigint), NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('crm_redeem_reward', _idempotency_key, v_adj || jsonb_build_object('label', v_label));
END;
$$;

/** What the waiter sees about the table's guest: masked, nothing to copy. */
CREATE FUNCTION public.crm_check_guest(_check_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  g public.crm_guests;
  v_phone record;
  p public.loyalty_programs;
  v_applied jsonb;
BEGIN
  v_session := public.till_enter_check(_check_id, 'order.take');
  PERFORM public.crm_process_recent(v_session.venue_id);
  SELECT * INTO p FROM public.loyalty_programs WHERE venue_id = v_session.venue_id AND is_active;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('kind', a.kind, 'amount_minor', a.amount_minor, 'reason', a.reason)
                  ORDER BY a.created_at), '[]'::jsonb) INTO v_applied
    FROM public.check_adjustments a WHERE a.check_id = _check_id AND a.voided_at IS NULL AND a.kind IN ('code', 'loyalty_reward');
  IF v_session.crm_guest_id IS NOT NULL THEN
    SELECT * INTO g FROM public.crm_guests WHERE id = v_session.crm_guest_id AND status = 'active';
  END IF;
  IF g.id IS NULL THEN
    RETURN jsonb_build_object('member', false, 'first_name', NULL, 'phone_masked', NULL, 'verified', false, 'stamps', NULL,
      'stamps_required', p.stamps_required, 'rewards_ready', 0,
      'codes_enabled', public.feature_enabled(v_session.venue_id, 'discount_codes'),
      'loyalty_enabled', public.feature_enabled(v_session.venue_id, 'loyalty') AND p.venue_id IS NOT NULL,
      'applied', v_applied);
  END IF;
  SELECT * INTO v_phone FROM public.crm_contact_of(g.id, 'whatsapp');
  RETURN jsonb_build_object(
    'member', true, 'first_name', g.first_name,
    'phone_masked', public.crm_mask_phone(v_phone.value, (public.crm_settings_of(g.venue_id)).phone_country_code),
    'verified', COALESCE(v_phone.verified, false),
    'stamps', public.crm_stamp_balance(g.id), 'stamps_required', p.stamps_required,
    'rewards_ready', (SELECT count(*) FROM public.loyalty_rewards WHERE guest_id = g.id AND redeemed_at IS NULL AND expires_at > now()),
    'codes_enabled', public.feature_enabled(v_session.venue_id, 'discount_codes'),
    'loyalty_enabled', public.feature_enabled(v_session.venue_id, 'loyalty') AND p.venue_id IS NOT NULL,
    'applied', v_applied);
END;
$$;

-- ============================================================ sending

/**
 * May this guest be sent this message now? 'ok' or the reason it may not.
 * Consent (the ledger), a verified contact, the suppression list, the venue's
 * channel switch and, for automated marketing, one message per guest per
 * marketing_cap_days. The holdout is applied by the caller (recorded, not sent).
 */
CREATE FUNCTION public.crm_send_gate(_guest uuid, _channel text, _purpose text, _template text, _campaign_type text DEFAULT NULL)
RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  g public.crm_guests;
  c record;
  v_cap integer;
BEGIN
  SELECT * INTO g FROM public.crm_guests WHERE id = _guest;
  IF NOT FOUND OR g.status <> 'active' THEN RETURN 'no_guest'; END IF;
  IF NOT public.feature_enabled(g.venue_id, 'crm') THEN RETURN 'crm_off'; END IF;
  IF NOT public.feature_enabled(g.venue_id, 'crm.' || _channel) THEN RETURN 'channel_off'; END IF;
  SELECT * INTO c FROM public.crm_contact_of(_guest, _channel);
  IF c.value IS NULL THEN RETURN 'no_contact'; END IF;
  IF _template = 'confirm_email' THEN
    -- The double opt-in e-mail the guest just asked for: no consent yet by definition, never to a suppressed address.
    IF EXISTS (SELECT 1 FROM public.crm_suppressions WHERE venue_id = g.venue_id AND channel = _channel
                AND identifier_hash = public.crm_identifier_hash(g.venue_id, c.value)) THEN RETURN 'suppressed'; END IF;
    RETURN 'ok';
  END IF;
  IF NOT c.verified THEN RETURN 'unverified'; END IF;
  IF NOT public.crm_consent_now(_guest, _channel, _purpose) THEN RETURN 'no_consent'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_suppressions WHERE venue_id = g.venue_id AND channel = _channel
              AND identifier_hash = public.crm_identifier_hash(g.venue_id, c.value)) THEN RETURN 'suppressed'; END IF;
  IF _purpose = 'marketing' AND _campaign_type IN ('welcome', 'winback', 'review_ask') THEN
    v_cap := (public.crm_settings_of(g.venue_id)).marketing_cap_days;
    IF EXISTS (SELECT 1 FROM public.crm_message_sends m JOIN public.crm_campaigns k ON k.id = m.campaign_id
                WHERE m.guest_id = _guest AND m.purpose = 'marketing' AND k.type IN ('welcome', 'winback', 'review_ask')
                  AND m.status IN ('queued', 'sending', 'sent', 'delivered')
                  AND m.created_at > now() - make_interval(days => v_cap)) THEN
      RETURN 'frequency_cap';
    END IF;
  END IF;
  RETURN 'ok';
END;
$$;

/** The gate, in the table: a row cannot be queued or claimed unless the gate says ok. */
CREATE FUNCTION public.crm_guard_send() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_gate text;
  v_type text;
BEGIN
  IF NEW.status IN ('queued', 'sending') AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    IF NEW.guest_id IS NULL THEN
      RAISE EXCEPTION 'A message needs a guest' USING ERRCODE = 'check_violation';
    END IF;
    SELECT type INTO v_type FROM public.crm_campaigns WHERE id = NEW.campaign_id;
    -- On claim the frequency cap has already been counted by this very row.
    v_gate := public.crm_send_gate(NEW.guest_id, NEW.channel, NEW.purpose, NEW.template,
                                   CASE WHEN TG_OP = 'INSERT' THEN v_type END);
    IF v_gate <> 'ok' THEN
      RAISE EXCEPTION 'Message refused by the consent gate: %', v_gate USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ad_crm_send_gate BEFORE INSERT OR UPDATE OF status ON public.crm_message_sends
  FOR EACH ROW EXECUTE FUNCTION public.crm_guard_send();

/** Words for the built-in messages, in the guest's language. */
CREATE FUNCTION public.crm_builtin_text(_template text, _language text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE _template
    WHEN 'join_confirmed' THEN CASE _language
      WHEN 'en' THEN 'Welcome to {venue}! Your number is confirmed. Stamps: {stamps} of {stamps_required}.'
      WHEN 'ar' THEN 'أهلاً بك في {venue}! تم تأكيد رقمك. الأختام: {stamps} من {stamps_required}.'
      ELSE 'Dobro došli u {venue}! Vaš broj je potvrđen. Pečati: {stamps} od {stamps_required}.' END
    WHEN 'reward_ready' THEN CASE _language
      WHEN 'en' THEN 'Your card at {venue} is full: a reward is waiting for you. Show it on your phone at your next visit.'
      WHEN 'ar' THEN 'بطاقتك في {venue} مكتملة: مكافأة بانتظارك. اعرضها على هاتفك في زيارتك القادمة.'
      ELSE 'Vaša kartica u {venue} je puna: čeka vas nagrada. Pokažite je na telefonu pri sljedećoj posjeti.' END
    WHEN 'confirm_email' THEN CASE _language
      WHEN 'en' THEN 'Please confirm your e-mail address for offers from {venue}. Your code: {code}'
      WHEN 'ar' THEN 'يرجى تأكيد بريدك الإلكتروني لتلقي عروض {venue}. رمزك: {code}'
      ELSE 'Molimo potvrdite svoju e-mail adresu za ponude od {venue}. Vaš kod: {code}' END
  END;
$$;

CREATE FUNCTION public.crm_render(_text text, _guest uuid) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  g public.crm_guests;
  p public.loyalty_programs;
  v text := coalesce(_text, '');
  v_stamps integer;
BEGIN
  SELECT * INTO g FROM public.crm_guests WHERE id = _guest;
  SELECT * INTO p FROM public.loyalty_programs WHERE venue_id = g.venue_id;
  v_stamps := public.crm_stamp_balance(_guest);
  v := replace(v, '{venue}', public.crm_venue_name(g.venue_id));
  v := replace(v, '{stamps}', v_stamps::text);
  v := replace(v, '{stamps_required}', COALESCE(p.stamps_required, 0)::text);
  v := replace(v, '{stamps_left}', GREATEST(COALESCE(p.stamps_required, 0) - v_stamps, 0)::text);
  v := replace(v, '{code}', COALESCE((SELECT code FROM public.crm_verifications WHERE guest_id = _guest AND channel = 'email'
                                       AND used_at IS NULL ORDER BY created_at DESC LIMIT 1), ''));
  IF g.first_name IS NULL THEN
    -- "Zdravo {first_name}," without a name reads "Zdravo,".
    v := regexp_replace(v, '\s*\{first_name\}', '', 'g');
  ELSE
    v := replace(v, '{first_name}', g.first_name);
  END IF;
  RETURN btrim(v);
END;
$$;

/**
 * Queue one message for one guest. Returns the row's status: 'queued' (will be
 * sent), 'holdout' (the control arm: recorded, never sent) or 'blocked' (the
 * gate's reason is kept: a hard stop, logged).
 */
CREATE FUNCTION public.crm_queue_send(_guest uuid, _campaign uuid, _channel text, _purpose text, _template text, _body text)
RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  g public.crm_guests;
  k public.crm_campaigns;
  v_gate text;
  v_status text;
  v_body text;
BEGIN
  SELECT * INTO g FROM public.crm_guests WHERE id = _guest;
  IF NOT FOUND THEN RETURN 'blocked'; END IF;
  IF _campaign IS NOT NULL THEN SELECT * INTO k FROM public.crm_campaigns WHERE id = _campaign; END IF;
  v_gate := public.crm_send_gate(_guest, _channel, _purpose, _template, k.type);
  v_status := CASE WHEN v_gate <> 'ok' THEN 'blocked'
                   WHEN _purpose = 'marketing' AND g.holdout THEN 'holdout'
                   ELSE 'queued' END;
  -- Service messages that cannot go (no consent for them yet) are not worth a row.
  IF v_status = 'blocked' AND _campaign IS NULL AND _purpose = 'loyalty_service' AND v_gate IN ('no_consent', 'channel_off', 'no_contact', 'unverified', 'crm_off') THEN
    RETURN 'blocked';
  END IF;
  v_body := CASE WHEN v_status = 'queued'
                 THEN public.crm_render(COALESCE(_body, public.crm_builtin_text(_template, g.language)), _guest) END;
  PERFORM public.crm_write('on');
  INSERT INTO public.crm_message_sends(guest_id, venue_id, campaign_id, channel, purpose, template, status, blocked_reason, body, currency)
  VALUES (_guest, g.venue_id, _campaign, _channel, _purpose, _template, v_status,
          CASE WHEN v_status = 'blocked' THEN v_gate END, v_body, 'EUR');
  RETURN v_status;
END;
$$;

CREATE FUNCTION public.crm_is_quiet(_venue uuid, _at timestamptz DEFAULT now()) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN s.quiet_from > s.quiet_to
              THEN (_at AT TIME ZONE 'Europe/Sarajevo')::time >= s.quiet_from OR (_at AT TIME ZONE 'Europe/Sarajevo')::time < s.quiet_to
              ELSE (_at AT TIME ZONE 'Europe/Sarajevo')::time >= s.quiet_from AND (_at AT TIME ZONE 'Europe/Sarajevo')::time < s.quiet_to END
    FROM public.crm_settings_of(_venue) s;
$$;

/** The footer every message carries: how to stop, and in the first marketing message the right to object, separately. */
CREATE FUNCTION public.crm_footer(_channel text, _purpose text, _language text, _first boolean, _link text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT concat_ws(E'\n',
    CASE WHEN _purpose = 'marketing' AND _first THEN CASE _language
      WHEN 'en' THEN 'You have the right to object to offers at any time, free of charge.'
      WHEN 'ar' THEN 'يحق لك الاعتراض على العروض في أي وقت ومجانًا.'
      ELSE 'Imate pravo u svakom trenutku i besplatno prigovoriti slanju ponuda.' END END,
    CASE WHEN _channel = 'whatsapp' THEN CASE _language
      WHEN 'en' THEN 'Reply STOP to stop these messages.'
      WHEN 'ar' THEN 'أرسل STOP لإيقاف هذه الرسائل.'
      ELSE 'Odgovorite STOP da prestanete primati ove poruke.' END END,
    CASE WHEN _link IS NOT NULL THEN CASE _language
      WHEN 'en' THEN 'Your data and choices: ' || _link
      WHEN 'ar' THEN 'بياناتك واختياراتك: ' || _link
      ELSE 'Vaši podaci i izbori: ' || _link END END);
$$;

/**
 * For the crm-send function (service role): claims queued messages, checks the
 * gate again (a withdrawal after queueing blocks the send), holds marketing in
 * quiet hours, and returns each with its destination and final words.
 */
CREATE FUNCTION public.crm_claim_sends(_limit integer DEFAULT 50) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_saved text := current_setting('tirumi.venue', true);
  m public.crm_message_sends;
  g public.crm_guests;
  v_gate text;
  v_to text;
  v_token text;
  v_url text;
  v_link text;
  v_first boolean;
  v_out jsonb := '[]'::jsonb;
  v_settings public.crm_settings;
  v_tpl text;
BEGIN
  FOR m IN SELECT * FROM public.crm_message_sends WHERE status = 'queued' ORDER BY created_at
            LIMIT GREATEST(COALESCE(_limit, 50), 1) FOR UPDATE SKIP LOCKED LOOP
    PERFORM public.use_venue(m.venue_id);
    PERFORM public.crm_write('on');
    IF m.purpose = 'marketing' AND public.crm_is_quiet(m.venue_id) THEN CONTINUE; END IF;
    v_gate := public.crm_send_gate(m.guest_id, m.channel, m.purpose, m.template, NULL);
    IF v_gate <> 'ok' THEN
      UPDATE public.crm_message_sends SET status = 'blocked', blocked_reason = v_gate WHERE id = m.id;
      CONTINUE;
    END IF;
    SELECT * INTO g FROM public.crm_guests WHERE id = m.guest_id;
    v_settings := public.crm_settings_of(m.venue_id);
    v_to := (SELECT value FROM public.crm_contact_of(m.guest_id, m.channel));
    -- A link that opens the guest's own page (a token that proves possession of this contact).
    v_url := NULL;
    v_link := NULL;
    IF v_settings.public_url IS NOT NULL THEN
      v_token := public.crm_new_token();
      INSERT INTO public.crm_guest_identifiers(guest_id, venue_id, type, value, verified_at, verification_method)
      VALUES (m.guest_id, m.venue_id, 'device', public.crm_sha256(v_token), now(), 'message_link');
      v_link := rtrim(v_settings.public_url, '/') || '/guest/me?t=' || v_token;
      v_url := v_link || '&u=' || m.channel;
    END IF;
    IF m.channel = 'email' AND m.purpose = 'marketing' AND v_url IS NULL THEN
      UPDATE public.crm_message_sends SET status = 'blocked', blocked_reason = 'no_unsubscribe_link' WHERE id = m.id;
      CONTINUE;
    END IF;
    v_first := m.purpose = 'marketing' AND NOT EXISTS (
      SELECT 1 FROM public.crm_message_sends o WHERE o.guest_id = m.guest_id AND o.purpose = 'marketing'
         AND o.status IN ('sending', 'sent', 'delivered') AND o.id <> m.id);
    v_tpl := (SELECT t.provider_template FROM public.crm_campaigns k JOIN public.crm_templates t ON t.id = k.template_id
               WHERE k.id = m.campaign_id);
    UPDATE public.crm_message_sends
       SET status = 'sending', claimed_at = now(), first_marketing = v_first,
           body = concat_ws(E'\n\n', COALESCE(m.body, public.crm_render(public.crm_builtin_text(m.template, g.language), m.guest_id)),
                            nullif(public.crm_footer(m.channel, m.purpose, g.language, v_first, v_link), ''))
     WHERE id = m.id
     RETURNING * INTO m;
    v_out := v_out || jsonb_build_object(
      'send_id', m.id, 'venue_id', m.venue_id, 'venue_slug', (SELECT slug FROM public.venues WHERE id = m.venue_id),
      'channel', m.channel, 'purpose', m.purpose, 'template', m.template, 'to', v_to, 'body', m.body,
      'language', g.language, 'first_marketing', v_first, 'provider_template', v_tpl, 'unsubscribe_url', v_url);
  END LOOP;
  PERFORM set_config('tirumi.venue', COALESCE(v_saved, ''), true);
  RETURN v_out;
END;
$$;

CREATE FUNCTION public.crm_send_result(_send_id uuid, _status text, _provider_message_id text DEFAULT NULL,
  _price_minor bigint DEFAULT NULL, _currency text DEFAULT 'EUR', _error text DEFAULT NULL, _sandbox boolean DEFAULT true)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF _status NOT IN ('sent', 'failed') THEN RAISE EXCEPTION 'status must be sent or failed'; END IF;
  PERFORM public.crm_write('on');
  UPDATE public.crm_message_sends
     SET status = _status, provider_message_id = left(_provider_message_id, 200), price_minor = _price_minor,
         currency = COALESCE(upper(_currency), currency), failed_reason = left(_error, 500),
         sent_at = CASE WHEN _status = 'sent' THEN now() END, sandbox = COALESCE(_sandbox, true)
   WHERE id = _send_id AND status = 'sending';
  IF NOT FOUND THEN RETURN jsonb_build_object('updated', false); END IF;
  IF _status = 'sent' THEN
    UPDATE public.crm_campaigns k SET status = 'done'
     WHERE k.id = (SELECT campaign_id FROM public.crm_message_sends WHERE id = _send_id) AND k.type = 'one_off' AND k.status = 'queued'
       AND NOT EXISTS (SELECT 1 FROM public.crm_message_sends m WHERE m.campaign_id = k.id AND m.status IN ('queued', 'sending'));
  END IF;
  RETURN jsonb_build_object('updated', true);
END;
$$;

CREATE FUNCTION public.crm_delivery_status(_provider_message_id text, _status text, _error text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM public.crm_write('on');
  UPDATE public.crm_message_sends
     SET status = CASE WHEN _status IN ('delivered', 'read') THEN 'delivered' WHEN _status = 'failed' THEN 'failed' ELSE status END,
         delivered_at = CASE WHEN _status IN ('delivered', 'read') THEN COALESCE(delivered_at, now()) ELSE delivered_at END,
         failed_reason = CASE WHEN _status = 'failed' THEN left(_error, 500) ELSE failed_reason END
   WHERE provider_message_id = _provider_message_id AND status IN ('sent', 'delivered');
  RETURN jsonb_build_object('updated', FOUND);
END;
$$;

/**
 * The guest's own WhatsApp message with their code (from the webhook, service
 * role): proves the number, verifies the phone it was asked on, records the
 * service-message consent (method whatsapp_message) and queues the welcome reply.
 */
CREATE FUNCTION public.crm_verify_whatsapp(_from_phone text, _text text, _business_number text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_code text := substring(upper(coalesce(_text, '')) from '([A-HJ-NP-Z2-9]{6})');
  v public.crm_verifications;
  v_phone record;
  v_from text;
  v_lang text;
  t public.crm_consent_texts;
BEGIN
  IF v_code IS NULL THEN RETURN jsonb_build_object('status', 'no_code'); END IF;
  SELECT cv.* INTO v FROM public.crm_verifications cv
   WHERE cv.code = v_code AND cv.channel = 'whatsapp'
     AND (_business_number IS NULL OR EXISTS (SELECT 1 FROM public.crm_settings s
           WHERE s.venue_id = cv.venue_id AND s.whatsapp_number = regexp_replace(_business_number, '[^0-9]', '', 'g'))
          OR NOT EXISTS (SELECT 1 FROM public.crm_settings s WHERE s.whatsapp_number = regexp_replace(_business_number, '[^0-9]', '', 'g')))
   ORDER BY cv.created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'unknown_code'); END IF;
  IF v.used_at IS NOT NULL THEN RETURN jsonb_build_object('status', 'already'); END IF;
  IF v.expires_at < now() THEN RETURN jsonb_build_object('status', 'expired'); END IF;
  PERFORM public.use_venue(v.venue_id);
  v_from := public.crm_normalise_phone(_from_phone, (public.crm_settings_of(v.venue_id)).phone_country_code);
  SELECT * INTO v_phone FROM public.crm_guest_identifiers WHERE guest_id = v.guest_id AND type = 'phone';
  IF v_phone.value IS DISTINCT FROM v_from THEN
    -- The code came from another number than the one typed: nothing is proved.
    RETURN jsonb_build_object('status', 'phone_mismatch');
  END IF;
  PERFORM public.crm_write('on');
  UPDATE public.crm_verifications SET used_at = now() WHERE id = v.id;
  UPDATE public.crm_guest_identifiers SET verified_at = COALESCE(verified_at, now()), verification_method = COALESCE(verification_method, 'whatsapp_message')
   WHERE id = v_phone.id;
  UPDATE public.crm_guest_identifiers SET verified_at = now(), verification_method = 'whatsapp_message'
   WHERE guest_id = v.guest_id AND type = 'device' AND value = v.device_hash AND verified_at IS NULL;
  DELETE FROM public.crm_suppressions
   WHERE venue_id = v.venue_id AND channel = 'whatsapp' AND reason IN ('unsubscribed', 'objected')
     AND identifier_hash = public.crm_identifier_hash(v.venue_id, v_from);
  SELECT language INTO v_lang FROM public.crm_guests WHERE id = v.guest_id;
  t := public.crm_current_text(v.venue_id, 'whatsapp', 'loyalty_service', v_lang);
  PERFORM public.crm_record_consent(v.guest_id, v.venue_id, 'whatsapp', 'loyalty_service', 'granted', t.id,
                                    'whatsapp_message', 'whatsapp', v.session_id, false);
  PERFORM public.crm_queue_send(v.guest_id, NULL, 'whatsapp', 'loyalty_service', 'join_confirmed', NULL);
  RETURN jsonb_build_object('status', 'verified', 'guest_id', v.guest_id, 'venue_id', v.venue_id);
END;
$$;

/** "STOP" from a guest on WhatsApp (webhook, service role): every WhatsApp consent of that number is withdrawn. */
CREATE FUNCTION public.crm_inbound_stop(_from_phone text, _business_number text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  i record;
  v_text uuid;
  v_n integer := 0;
  v_purpose text;
  v_digits text := regexp_replace(coalesce(_business_number, ''), '[^0-9]', '', 'g');
BEGIN
  FOR i IN SELECT gi.guest_id, gi.venue_id, gi.value FROM public.crm_guest_identifiers gi
            JOIN public.crm_guests g ON g.id = gi.guest_id AND g.status = 'active'
           WHERE gi.type = 'phone'
             AND gi.value = public.crm_normalise_phone(_from_phone, (public.crm_settings_of(gi.venue_id)).phone_country_code)
             AND (v_digits = '' OR NOT EXISTS (SELECT 1 FROM public.crm_settings s WHERE s.whatsapp_number = v_digits)
                  OR EXISTS (SELECT 1 FROM public.crm_settings s WHERE s.venue_id = gi.venue_id AND s.whatsapp_number = v_digits)) LOOP
    PERFORM public.use_venue(i.venue_id);
    FOREACH v_purpose IN ARRAY ARRAY['marketing', 'loyalty_service'] LOOP
      IF public.crm_consent_now(i.guest_id, 'whatsapp', v_purpose) THEN
        SELECT text_id INTO v_text FROM public.crm_consent_events WHERE guest_id = i.guest_id AND channel = 'whatsapp'
           AND purpose = v_purpose ORDER BY occurred_at DESC LIMIT 1;
        PERFORM public.crm_record_consent(i.guest_id, i.venue_id, 'whatsapp', v_purpose, 'withdrawn', v_text,
                                          'stop_reply', 'whatsapp', NULL, false);
        v_n := v_n + 1;
      END IF;
    END LOOP;
    PERFORM public.crm_write('on');
    INSERT INTO public.crm_suppressions(venue_id, identifier_hash, channel, reason)
    VALUES (i.venue_id, public.crm_identifier_hash(i.venue_id, i.value), 'whatsapp', 'unsubscribed') ON CONFLICT DO NOTHING;
    UPDATE public.crm_message_sends SET status = 'blocked', blocked_reason = 'withdrawn'
     WHERE guest_id = i.guest_id AND channel = 'whatsapp' AND status = 'queued';
  END LOOP;
  RETURN jsonb_build_object('withdrawn', v_n);
END;
$$;

-- ============================================================ segments and automations

/** Per guest of a venue: visits, last visit, spend (the base every segment filters). */
CREATE FUNCTION public.crm_guest_stats(_venue uuid)
RETURNS TABLE(guest_id uuid, visits integer, first_visit_at timestamptz, last_visit_at timestamptz, total_minor bigint,
              language text, holdout boolean, created_at timestamptz)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT g.id, count(v.id)::int, min(v.first_paid_at), max(v.first_paid_at), COALESCE(sum(v.total_minor), 0)::bigint,
         g.language, g.holdout, g.created_at
    FROM public.crm_guests g LEFT JOIN public.crm_visits v ON v.guest_id = g.id
   WHERE g.venue_id = _venue AND g.status = 'active'
   GROUP BY g.id;
$$;

/**
 * The guests a segment selects. preset: all · new (one visit) · regular (3+
 * visits) · lapsed (no visit for 45 days); filters: min_visits, max_visits,
 * visited_within_days, not_visited_days, language, min_spend_minor.
 */
CREATE FUNCTION public.crm_segment_guests(_venue uuid, _segment jsonb) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT s.guest_id FROM public.crm_guest_stats(_venue) s, LATERAL (SELECT COALESCE(_segment, '{}'::jsonb) AS j) q
   WHERE CASE q.j->>'preset'
           WHEN 'new' THEN s.visits = 1
           WHEN 'regular' THEN s.visits >= 3
           WHEN 'lapsed' THEN s.visits > 0 AND s.last_visit_at < now() - interval '45 days'
           ELSE true END
     AND (q.j->>'min_visits' IS NULL OR s.visits >= (q.j->>'min_visits')::int)
     AND (q.j->>'max_visits' IS NULL OR s.visits <= (q.j->>'max_visits')::int)
     AND (q.j->>'visited_within_days' IS NULL OR s.last_visit_at >= now() - make_interval(days => (q.j->>'visited_within_days')::int))
     AND (q.j->>'not_visited_days' IS NULL OR s.visits = 0 OR s.last_visit_at < now() - make_interval(days => (q.j->>'not_visited_days')::int))
     AND (q.j->>'language' IS NULL OR s.language = q.j->>'language')
     AND (q.j->>'min_spend_minor' IS NULL OR s.total_minor >= (q.j->>'min_spend_minor')::bigint);
$$;

CREATE FUNCTION public.crm_campaign_body(_campaign uuid, _language text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE _language WHEN 'en' THEN COALESCE(t.body_en, t.body_bs) WHEN 'ar' THEN COALESCE(t.body_ar, t.body_en, t.body_bs)
              ELSE t.body_bs END
    FROM public.crm_campaigns k JOIN public.crm_templates t ON t.id = k.template_id WHERE k.id = _campaign;
$$;

/**
 * The three automations, for every venue that switched them on: welcome after
 * the first paid visit, win-back when a guest is overdue by their own rhythm,
 * and a review ask after a visit — the same words for every guest, never
 * chosen by rating (this function does not read ratings at all).
 */
CREATE FUNCTION public.crm_run_automations() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_saved text := current_setting('tirumi.venue', true);
  k public.crm_campaigns;
  g record;
  v_n integer := 0;
  v_status text;
  v_min integer;
BEGIN
  FOR k IN SELECT * FROM public.crm_campaigns WHERE type IN ('welcome', 'winback', 'review_ask') AND status = 'active'
            ORDER BY venue_id, type LOOP
    IF NOT public.feature_enabled(k.venue_id, 'crm') OR NOT public.feature_enabled(k.venue_id, 'crm.' || k.channel) THEN
      CONTINUE;
    END IF;
    PERFORM public.use_venue(k.venue_id);
    v_min := (public.crm_settings_of(k.venue_id)).winback_min_days;
    FOR g IN
      SELECT s.guest_id, s.language FROM public.crm_guest_stats(k.venue_id) s
       WHERE NOT EXISTS (SELECT 1 FROM public.crm_message_sends m WHERE m.guest_id = s.guest_id AND m.campaign_id = k.id
                          AND (k.type = 'welcome'
                               OR m.created_at >= s.last_visit_at
                               OR m.created_at > now() - interval '60 days'))
         AND CASE k.type
               WHEN 'welcome' THEN s.visits >= 1 AND s.first_visit_at > now() - interval '3 days'
               WHEN 'review_ask' THEN s.visits >= 1 AND s.last_visit_at > now() - interval '2 days'
                                      AND s.last_visit_at < now() - interval '2 hours'
               WHEN 'winback' THEN s.visits >= 1 AND s.last_visit_at < now() - interval '1 day' * GREATEST(v_min,
                                     COALESCE(2 * EXTRACT(epoch FROM (s.last_visit_at - s.first_visit_at)) / 86400.0
                                              / NULLIF(s.visits - 1, 0), 0))
                                   AND s.last_visit_at > now() - interval '180 days'
             END
    LOOP
      v_status := public.crm_queue_send(g.guest_id, k.id, k.channel, 'marketing', k.type,
                                        public.crm_campaign_body(k.id, g.language));
      v_n := v_n + 1;
    END LOOP;
  END LOOP;
  PERFORM set_config('tirumi.venue', COALESCE(v_saved, ''), true);
  RETURN jsonb_build_object('considered', v_n);
END;
$$;

-- ============================================================ retention

/**
 * Daily: anonymise guests not seen for 24 months (unless a reward is still
 * open), drop numbers never confirmed within 7 days, drop message bodies
 * after 90 days and old link tokens after 120. Hypotheses for the lawyer
 * (crm-research.md 6.7); the venue must be able to justify its choice.
 */
CREATE FUNCTION public.crm_retention_run() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_saved text := current_setting('tirumi.venue', true);
  g record;
  v_old integer := 0;
  v_unverified integer := 0;
  v_bodies integer := 0;
  v_links integer := 0;
BEGIN
  FOR g IN SELECT cg.id, cg.venue_id FROM public.crm_guests cg
            WHERE cg.status = 'active'
              AND GREATEST(cg.created_at, COALESCE((SELECT max(v.first_paid_at) FROM public.crm_visits v WHERE v.guest_id = cg.id), cg.created_at))
                  < now() - interval '24 months'
              AND NOT EXISTS (SELECT 1 FROM public.loyalty_rewards r WHERE r.guest_id = cg.id AND r.redeemed_at IS NULL AND r.expires_at > now()) LOOP
    PERFORM public.crm_erase(g.id, 'retention', 'No visit for 24 months', 'retention');
    v_old := v_old + 1;
  END LOOP;

  -- A number never confirmed is not kept: after 7 days the card goes with it.
  FOR g IN SELECT DISTINCT i.guest_id FROM public.crm_guest_identifiers i JOIN public.crm_guests cg ON cg.id = i.guest_id
            WHERE cg.status = 'active' AND i.type = 'phone' AND i.verified_at IS NULL AND i.created_at < now() - interval '7 days' LOOP
    PERFORM public.crm_erase(g.guest_id, 'retention', 'Number not confirmed within 7 days', 'retention');
    v_unverified := v_unverified + 1;
  END LOOP;

  PERFORM public.crm_write('on');
  UPDATE public.crm_message_sends SET body = NULL WHERE body IS NOT NULL AND created_at < now() - interval '90 days';
  GET DIAGNOSTICS v_bodies = ROW_COUNT;
  DELETE FROM public.crm_guest_identifiers WHERE type = 'device' AND verification_method = 'message_link'
     AND created_at < now() - interval '120 days';
  GET DIAGNOSTICS v_links = ROW_COUNT;
  DELETE FROM public.crm_verifications WHERE (used_at IS NOT NULL OR expires_at < now()) AND created_at < now() - interval '2 days';
  PERFORM set_config('tirumi.venue', COALESCE(v_saved, ''), true);
  RETURN jsonb_build_object('anonymised_inactive', v_old, 'anonymised_unverified', v_unverified,
                            'bodies_cleared', v_bodies, 'link_tokens_removed', v_links,
                            'overdue_requests', (SELECT count(*) FROM public.crm_data_requests WHERE done_at IS NULL AND due_at < now()));
END;
$$;

/** pg_cron's entry point: the event worker and the automations every 5 minutes, retention once a business day. */
CREATE FUNCTION public.run_scheduled_crm() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_events integer;
  v_auto jsonb;
  v_ret jsonb := NULL;
  v_day date := public.business_day();
BEGIN
  PERFORM set_config('tirumi.scheduled_job', 'on', true);
  v_events := public.crm_process_events(2000);
  v_auto := public.crm_run_automations();
  IF (SELECT last_retention_day FROM public.crm_worker_state WHERE id) IS DISTINCT FROM v_day THEN
    v_ret := public.crm_retention_run();
    PERFORM public.crm_write('on');
    UPDATE public.crm_worker_state SET last_retention_day = v_day WHERE id;
  END IF;
  PERFORM set_config('tirumi.scheduled_job', '', true);
  RETURN jsonb_build_object('events', v_events, 'automations', v_auto, 'retention', v_ret);
END;
$$;

-- ============================================================ replaced functions (C's list)

/** "Forget me" on the guest's phone: as before, and the guest card that phone joined is erased too. */
CREATE OR REPLACE FUNCTION public.guest_forget_me(_client_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_sessions int := 0;
  v_profile int := 0;
  v_cards int := 0;
  g record;
BEGIN
  IF _client_id IS NULL OR length(trim(_client_id)) = 0 THEN
    RETURN jsonb_build_object('forgotten', false, 'reason', 'no_client_id');
  END IF;

  UPDATE public.table_sessions SET host_client_id = NULL WHERE host_client_id = _client_id;
  GET DIAGNOSTICS v_sessions = ROW_COUNT;

  DELETE FROM public.session_join_requests WHERE client_id = _client_id;

  DELETE FROM public.guest_profiles WHERE client_id = _client_id;
  GET DIAGNOSTICS v_profile = ROW_COUNT;

  FOR g IN SELECT DISTINCT i.guest_id FROM public.crm_guest_identifiers i
            WHERE i.type = 'device' AND i.value = public.crm_sha256('client:' || btrim(_client_id)) LOOP
    PERFORM public.crm_erase(g.guest_id, 'guest', 'Forget me on the guest''s phone', 'guest_page');
    v_cards := v_cards + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'forgotten', true,
    'sessions_unlinked', v_sessions,
    'profile_removed', v_profile > 0,
    'guest_cards_erased', v_cards);
END;
$$;

/**
 * The visit rating. The answer is the same for every rating (the screen shows
 * the same neutral review ask to everyone; never filtered by rating, Google's
 * policy). A rating at or below the venue's threshold alerts the owner.
 */
CREATE OR REPLACE FUNCTION public.guest_submit_visit_rating(_session_id uuid, _session_token text, _rating integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_rating public.ratings;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

  INSERT INTO public.ratings(table_session_id, rating)
  VALUES (v_session.id, _rating)
  RETURNING * INTO v_rating;

  IF _rating <= (public.crm_settings_of(v_session.venue_id)).low_rating_alert_at THEN
    PERFORM public.crm_write('on');
    INSERT INTO public.crm_feedback_alerts(venue_id, check_id, rating) VALUES (v_session.venue_id, v_session.id, _rating);
  END IF;

  RETURN jsonb_build_object('rating_id', v_rating.id, 'review_ask', true);
END;
$$;

/** As before, and the CRM's visits are brought up to date from the payment events. */
CREATE OR REPLACE FUNCTION public.refresh_guest_profiles() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_rows int := 0;
BEGIN
  IF NOT public.is_owner_or_scheduler() THEN
    RAISE EXCEPTION '%', CASE WHEN public.is_trusted_caller()
      THEN 'Only the owner can refresh guest profiles: they span both restaurants'
      ELSE 'Only staff can refresh guest profiles' END
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  DELETE FROM public.guest_profiles;

  INSERT INTO public.guest_profiles(client_id, first_seen, last_seen, visits, orders, net_spend, computed_at)
  SELECT s.host_client_id,
         min(s.opened_at),
         max(s.opened_at),
         count(DISTINCT s.id)::int,
         COALESCE(sum(so.orders), 0)::int,
         COALESCE(sum(so.net_sales), 0),
         now()
    FROM public.table_sessions s
    JOIN public.session_outcomes so ON so.session_id = s.id
   WHERE s.host_client_id IS NOT NULL
     -- A table that never ordered is not a visit worth counting.
     AND so.orders > 0
   GROUP BY s.host_client_id;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  PERFORM public.crm_process_events(5000);
  RETURN v_rows;
END;
$$;

/** As before, plus the guest card's members among those visits. */
CREATE OR REPLACE FUNCTION public.returning_guest_stats(_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_since timestamptz := now() - make_interval(days => GREATEST(COALESCE(_days, 30), 1));
  v jsonb;
  v_members jsonb;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read guest stats' USING ERRCODE = 'insufficient_privilege';
  END IF;

  WITH visits AS (
    SELECT s.id,
           s.host_client_id,
           so.net_sales,
           EXISTS (
             SELECT 1 FROM public.table_sessions prior
              WHERE prior.venue_id = v_venue
                AND prior.host_client_id = s.host_client_id
                AND prior.opened_at < s.opened_at
           ) AS is_returning
      FROM public.table_sessions s
      JOIN public.session_outcomes so ON so.session_id = s.id
     WHERE s.venue_id = v_venue
       AND s.opened_at > v_since AND so.orders > 0
  )
  SELECT jsonb_build_object(
    'days', _days,
    'visits', count(*),
    'identified', count(*) FILTER (WHERE host_client_id IS NOT NULL),
    'coverage', CASE WHEN count(*) = 0 THEN 0
                     ELSE round(count(*) FILTER (WHERE host_client_id IS NOT NULL)::numeric
                                / count(*), 3) END,
    'returning', count(*) FILTER (WHERE is_returning),
    'returning_pct', CASE WHEN count(*) FILTER (WHERE host_client_id IS NOT NULL) = 0 THEN NULL
                          ELSE round(100.0 * count(*) FILTER (WHERE is_returning)
                               / count(*) FILTER (WHERE host_client_id IS NOT NULL), 1) END,
    'avg_spend_returning', COALESCE(round(avg(net_sales) FILTER (WHERE is_returning), 2), 0),
    'avg_spend_new', COALESCE(round(avg(net_sales)
                        FILTER (WHERE host_client_id IS NOT NULL AND NOT is_returning), 2), 0)
  ) INTO v
  FROM visits;

  SELECT jsonb_build_object(
    'member_visits', count(*),
    'member_returning', count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.crm_visits p
                          WHERE p.guest_id = cv.guest_id AND p.first_paid_at < cv.first_paid_at)),
    'members', count(DISTINCT cv.guest_id))
    INTO v_members
    FROM public.crm_visits cv
   WHERE cv.venue_id = v_venue AND cv.first_paid_at > v_since;

  RETURN v || v_members;
END;
$$;

-- ============================================================ grants

DO $grants$
DECLARE
  f text;
BEGIN
  -- Internal: the server role only (and the owner of the functions).
  FOREACH f IN ARRAY ARRAY[
    'crm_sha256(text)', 'crm_identifier_hash(uuid, text)', 'crm_new_token()', 'crm_settings_of(uuid)', 'crm_venue_name(uuid)',
    'crm_currency(uuid)', 'crm_write(text)', 'crm_consent_now(uuid, text, text)', 'crm_consent_map(uuid)',
    'crm_stamp_balance(uuid)', 'crm_current_text(uuid, text, text, text)', 'crm_text_json(public.crm_consent_texts, uuid)',
    'crm_token_guest(text)', 'crm_enter_staff(text)', 'crm_new_code(uuid)', 'crm_wa_link(uuid, text, text)',
    'crm_verification_for(uuid, uuid, text, uuid, text)', 'crm_holdout_for(uuid, uuid)', 'crm_link_check(uuid, uuid)',
    'crm_loyalty_json(uuid, text)', 'crm_rewards_json(uuid)', 'crm_channels(uuid)', 'crm_contact_of(uuid, text)',
    'crm_record_consent(uuid, uuid, text, text, text, uuid, text, text, uuid, boolean)',
    'crm_check_text(uuid, uuid, text, text)', 'crm_set_email(uuid, uuid, text)', 'crm_guest_page_json(uuid, uuid)',
    'crm_log_request(uuid, uuid, text, text, boolean, text)', 'crm_export_json(uuid)', 'crm_erase(uuid, text, text, text)',
    'crm_issue_rewards(uuid, uuid)', 'crm_on_payment(jsonb)', 'crm_process_events(integer)', 'crm_process_recent(uuid)',
    'crm_apply(uuid, uuid, text, bigint, text, uuid, text)', 'crm_apply_code(public.table_sessions, text, text)',
    'crm_send_gate(uuid, text, text, text, text)', 'crm_guard_send()', 'crm_builtin_text(text, text)', 'crm_render(text, uuid)',
    'crm_queue_send(uuid, uuid, text, text, text, text)', 'crm_is_quiet(uuid, timestamptz)',
    'crm_footer(text, text, text, boolean, text)', 'crm_claim_sends(integer)',
    'crm_send_result(uuid, text, text, bigint, text, text, boolean)', 'crm_delivery_status(text, text, text)',
    'crm_verify_whatsapp(text, text, text)', 'crm_inbound_stop(text, text)', 'crm_guest_stats(uuid)',
    'crm_segment_guests(uuid, jsonb)', 'crm_campaign_body(uuid, text)', 'crm_run_automations()', 'crm_retention_run()',
    'run_scheduled_crm()', 'crm_guard_write()', 'crm_guard_ledger()', 'crm_guard_consent_text()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;

  -- Pure helpers anyone may use (no data).
  FOREACH f IN ARRAY ARRAY['crm_normalise_phone(text, text)', 'crm_mask_phone(text, text)', 'crm_mask_email(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO anon, authenticated, service_role', f);
  END LOOP;

  -- The guest's phone (token-checked inside).
  FOREACH f IN ARRAY ARRAY[
    'crm_guest_state(uuid, text, text, text)', 'crm_join(uuid, text, text, text, text, text)',
    'crm_grant_consent(uuid, text, text, text, uuid, text, boolean, text)', 'crm_withdraw(text, text, text, text)',
    'crm_guest_grant(text, text, text, uuid, boolean, text)', 'crm_verify_email(text, text)', 'crm_guest_page(text)',
    'crm_guest_update(text, jsonb)', 'crm_guest_export(text)', 'crm_guest_delete(text)', 'crm_reward_code(text, uuid)',
    'crm_guest_redeem_code(uuid, text, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO anon, authenticated, service_role', f);
  END LOOP;

  -- Staff (permission-checked inside).
  FOREACH f IN ARRAY ARRAY['crm_check_guest(uuid)', 'crm_redeem_code(uuid, text, text)', 'crm_redeem_reward(uuid, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $grants$;

-- The replaced functions keep their old grants (CREATE OR REPLACE does not change them).

-- ============================================================ schedule

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      EXECUTE $q$SELECT cron.schedule('tirumi-crm', '*/5 * * * *', 'SELECT public.run_scheduled_crm()')$q$;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron is installed but tirumi-crm could not be scheduled (%)', SQLERRM;
    END;
  ELSE
    RAISE NOTICE 'pg_cron is not available: run public.run_scheduled_crm() from another scheduler';
  END IF;
END $cron$;
