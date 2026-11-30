-- Phase 1, workstream C: guest CRM, the owner's functions (docs/architecture/phase1.md 3C, 2.10, 2.11).
--
-- Reads need crm.view; whole phone numbers, exports and erasure need
-- crm.export; campaigns and codes need crm.campaign; programme, settings,
-- consent texts and manual stamps need a restaurant admin. Lists mask phone
-- numbers ("+387 6• ••• •20") unless the reader has crm.export. Every write
-- takes an idempotency key; exports and erasures write an audit row
-- (never with a phone number or e-mail address in it).

CREATE FUNCTION public.crm_guest_row(_guest uuid, _unmasked boolean) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'guest_id', g.id, 'first_name', g.first_name, 'language', g.language, 'status', g.status, 'holdout', g.holdout,
    'created_at', g.created_at,
    'phone_masked', public.crm_mask_phone(ph.value, (public.crm_settings_of(g.venue_id)).phone_country_code),
    'email_masked', public.crm_mask_email(em.value),
    'verified', COALESCE(ph.verified, false),
    'visits', (SELECT count(*) FROM public.crm_visits v WHERE v.guest_id = g.id),
    'last_visit_at', (SELECT max(v.first_paid_at) FROM public.crm_visits v WHERE v.guest_id = g.id),
    'total_minor', (SELECT COALESCE(sum(v.total_minor), 0) FROM public.crm_visits v WHERE v.guest_id = g.id),
    'stamps', public.crm_stamp_balance(g.id),
    'consents', jsonb_build_object(
      'whatsapp', public.crm_consent_now(g.id, 'whatsapp', 'marketing'),
      'email', public.crm_consent_now(g.id, 'email', 'marketing')))
  || CASE WHEN _unmasked THEN jsonb_build_object('phone', ph.value, 'email', em.value) ELSE '{}'::jsonb END
    FROM public.crm_guests g
    LEFT JOIN LATERAL (SELECT * FROM public.crm_contact_of(g.id, 'whatsapp')) ph ON true
    LEFT JOIN LATERAL (SELECT * FROM public.crm_contact_of(g.id, 'email')) em ON true
   WHERE g.id = _guest;
$$;

CREATE FUNCTION public.admin_crm_overview() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
  v_since timestamptz := now() - interval '30 days';
BEGIN
  PERFORM public.crm_process_recent(v_venue);
  RETURN jsonb_build_object(
    'currency', public.crm_currency(v_venue),
    'members', (SELECT count(*) FROM public.crm_guests WHERE venue_id = v_venue AND status = 'active'),
    'verified', (SELECT count(DISTINCT i.guest_id) FROM public.crm_guest_identifiers i JOIN public.crm_guests g ON g.id = i.guest_id
                  WHERE i.venue_id = v_venue AND i.type = 'phone' AND i.verified_at IS NOT NULL AND g.status = 'active'),
    'joined_last_30', (SELECT count(*) FROM public.crm_guests WHERE venue_id = v_venue AND status = 'active' AND created_at > v_since),
    'checks_last_30', (SELECT count(DISTINCT s.id) FROM public.table_sessions s JOIN public.orders o ON o.table_session_id = s.id
                        WHERE s.venue_id = v_venue AND s.opened_at > v_since AND o.status <> 'cancelled'),
    'member_checks_last_30', (SELECT count(DISTINCT s.id) FROM public.table_sessions s JOIN public.orders o ON o.table_session_id = s.id
                               WHERE s.venue_id = v_venue AND s.opened_at > v_since AND o.status <> 'cancelled' AND s.crm_guest_id IS NOT NULL),
    'consent', (SELECT COALESCE(jsonb_object_agg(ch, n), '{}'::jsonb) FROM (
                  SELECT ch, count(*) FILTER (WHERE public.crm_consent_now(g.id, ch, 'marketing')) AS n
                    FROM public.crm_guests g CROSS JOIN (VALUES ('whatsapp'), ('email')) c(ch)
                   WHERE g.venue_id = v_venue AND g.status = 'active' GROUP BY ch) x),
    'holdout', (SELECT count(*) FROM public.crm_guests WHERE venue_id = v_venue AND status = 'active' AND holdout),
    'visits_per_member_30', (SELECT COALESCE(round(count(*)::numeric / NULLIF(count(DISTINCT guest_id), 0), 2), 0)
                               FROM public.crm_visits WHERE venue_id = v_venue AND first_paid_at > v_since),
    'rewards_issued', (SELECT count(*) FROM public.loyalty_rewards WHERE venue_id = v_venue),
    'rewards_redeemed', (SELECT count(*) FROM public.loyalty_rewards WHERE venue_id = v_venue AND redeemed_at IS NOT NULL),
    'codes_redeemed', (SELECT count(*) FROM public.discount_code_uses u JOIN public.check_adjustments a ON a.id = u.adjustment_id
                        WHERE u.venue_id = v_venue AND a.voided_at IS NULL),
    'sends_30', (SELECT jsonb_build_object(
                   'sent', count(*) FILTER (WHERE status IN ('sent', 'delivered')),
                   'blocked', count(*) FILTER (WHERE status = 'blocked'),
                   'holdout', count(*) FILTER (WHERE status = 'holdout'),
                   'cost_minor', COALESCE(sum(price_minor) FILTER (WHERE status IN ('sent', 'delivered')), 0))
                   FROM public.crm_message_sends WHERE venue_id = v_venue AND created_at > v_since),
    'open_data_requests', (SELECT count(*) FROM public.crm_data_requests WHERE venue_id = v_venue AND done_at IS NULL),
    'overdue_data_requests', (SELECT count(*) FROM public.crm_data_requests WHERE venue_id = v_venue AND done_at IS NULL AND due_at < now()),
    'unseen_alerts', (SELECT count(*) FROM public.crm_feedback_alerts WHERE venue_id = v_venue AND seen_at IS NULL),
    'loyalty_active', COALESCE((SELECT is_active FROM public.loyalty_programs WHERE venue_id = v_venue), false),
    'features', jsonb_build_object(
      'crm', public.feature_enabled(v_venue, 'crm'), 'loyalty', public.feature_enabled(v_venue, 'loyalty'),
      'discount_codes', public.feature_enabled(v_venue, 'discount_codes'),
      'whatsapp', public.feature_enabled(v_venue, 'crm.whatsapp'), 'email', public.feature_enabled(v_venue, 'crm.email')));
END;
$$;

CREATE FUNCTION public.admin_crm_guests(_search text DEFAULT NULL, _segment jsonb DEFAULT '{}'::jsonb,
                                        _limit integer DEFAULT 50, _offset integer DEFAULT 0) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
  v_export boolean := public.has_permission(v_venue, 'crm.export');
  v_q text := nullif(btrim(coalesce(_search, '')), '');
  v_digits text := regexp_replace(coalesce(_search, ''), '[^0-9]', '', 'g');
  v_ids uuid[];
BEGIN
  SELECT COALESCE(array_agg(x.id ORDER BY x.last_at DESC NULLS LAST, x.created_at DESC), '{}') INTO v_ids
    FROM (SELECT g.id, g.created_at, (SELECT max(v.first_paid_at) FROM public.crm_visits v WHERE v.guest_id = g.id) AS last_at
            FROM public.crm_guests g
           WHERE g.venue_id = v_venue AND g.status = 'active'
             AND g.id IN (SELECT public.crm_segment_guests(v_venue, COALESCE(_segment, '{}'::jsonb)))
             AND (v_q IS NULL
                  OR g.first_name ILIKE '%' || v_q || '%'
                  -- Phone search: the last digits (a waiter repeats "ends in 20"), or the whole number for crm.export.
                  OR (char_length(v_digits) >= 2 AND EXISTS (SELECT 1 FROM public.crm_guest_identifiers i
                        WHERE i.guest_id = g.id AND i.type = 'phone'
                          AND CASE WHEN v_export THEN i.value LIKE '%' || v_digits || '%' ELSE right(i.value, 2) = right(v_digits, 2) AND char_length(v_digits) <= 4 END))
                  OR (v_export AND position('@' in v_q) > 0 AND EXISTS (SELECT 1 FROM public.crm_guest_identifiers i
                        WHERE i.guest_id = g.id AND i.type = 'email' AND i.value = lower(v_q))))) x;
  RETURN jsonb_build_object(
    'total', COALESCE(array_length(v_ids, 1), 0),
    'can_export', v_export,
    'rows', (SELECT COALESCE(jsonb_agg(public.crm_guest_row(id, false) ORDER BY ord), '[]'::jsonb)
               FROM unnest(v_ids) WITH ORDINALITY u(id, ord)
              WHERE ord > GREATEST(COALESCE(_offset, 0), 0) AND ord <= GREATEST(COALESCE(_offset, 0), 0) + LEAST(GREATEST(COALESCE(_limit, 50), 1), 200)));
END;
$$;

CREATE FUNCTION public.admin_crm_guest(_guest_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
  v_export boolean := public.has_permission(v_venue, 'crm.export');
  g public.crm_guests;
BEGIN
  SELECT * INTO g FROM public.crm_guests WHERE id = _guest_id AND venue_id = v_venue;
  IF NOT FOUND THEN RAISE EXCEPTION 'Guest not found' USING ERRCODE = 'no_data_found'; END IF;
  RETURN jsonb_build_object(
    'can_export', v_export,
    'guest', public.crm_guest_row(g.id, v_export)
             || jsonb_build_object('birthday_md', g.birthday_md, 'first_seen_source', g.first_seen_source)
             || CASE WHEN v_export THEN '{}'::jsonb ELSE jsonb_build_object('phone', NULL, 'email', NULL) END,
    'visits', (SELECT COALESCE(jsonb_agg(jsonb_build_object('check_id', v.check_id, 'at', v.first_paid_at,
                 'total_minor', v.total_minor, 'stamp_status', v.stamp_status) ORDER BY v.first_paid_at DESC), '[]'::jsonb)
                 FROM public.crm_visits v WHERE v.guest_id = g.id),
    'stamps', (SELECT COALESCE(jsonb_agg(jsonb_build_object('kind', s.kind, 'stamps', s.stamps, 'at', s.at, 'reason', s.reason,
                 'by', (SELECT COALESCE(w.display_name, u.email) FROM auth.users u LEFT JOIN public.waiters w ON w.user_id = u.id
                         WHERE u.id = s.by_staff LIMIT 1)) ORDER BY s.at DESC), '[]'::jsonb)
                 FROM public.loyalty_stamp_events s WHERE s.guest_id = g.id),
    'rewards', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id, 'issued_at', r.issued_at, 'expires_at', r.expires_at,
                  'redeemed_at', r.redeemed_at) ORDER BY r.issued_at DESC), '[]'::jsonb)
                  FROM public.loyalty_rewards r WHERE r.guest_id = g.id),
    'consent_history', (SELECT COALESCE(jsonb_agg(jsonb_build_object('channel', e.channel, 'purpose', e.purpose, 'action', e.action,
                          'method', e.method, 'source_screen', e.source_screen, 'occurred_at', e.occurred_at,
                          'text_version', t.version) ORDER BY e.occurred_at DESC), '[]'::jsonb)
                          FROM public.crm_consent_events e JOIN public.crm_consent_texts t ON t.id = e.text_id WHERE e.guest_id = g.id),
    'sends', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id, 'channel', m.channel, 'template', m.template,
                'status', m.status, 'blocked_reason', m.blocked_reason, 'created_at', m.created_at, 'sent_at', m.sent_at)
                ORDER BY m.created_at DESC), '[]'::jsonb)
                FROM public.crm_message_sends m WHERE m.guest_id = g.id),
    'data_requests', (SELECT COALESCE(jsonb_agg(public.crm_request_json(d) ORDER BY d.received_at DESC), '[]'::jsonb)
                        FROM public.crm_data_requests d WHERE d.guest_id = g.id));
END;
$$;

CREATE FUNCTION public.crm_request_json(_d public.crm_data_requests) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object('id', _d.id, 'guest_id', _d.guest_id,
    'guest_label', (SELECT CASE WHEN g.status = 'anonymised' THEN 'Erased guest' ELSE COALESCE(g.first_name, 'Guest') END
                       || COALESCE(' · ' || public.crm_mask_phone((SELECT value FROM public.crm_contact_of(g.id, 'whatsapp')),
                                    (public.crm_settings_of(g.venue_id)).phone_country_code), '')
                      FROM public.crm_guests g WHERE g.id = _d.guest_id),
    'type', _d.type, 'channel', _d.channel, 'note', _d.note, 'received_at', _d.received_at, 'due_at', _d.due_at, 'done_at', _d.done_at);
$$;

CREATE FUNCTION public.admin_crm_segment_preview(_segment jsonb, _channel text DEFAULT 'whatsapp') RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
BEGIN
  RETURN (SELECT jsonb_build_object(
      'total', count(*),
      'reachable', count(*) FILTER (WHERE gate = 'ok' AND NOT g.holdout),
      'holdout', count(*) FILTER (WHERE gate = 'ok' AND g.holdout),
      'no_consent', count(*) FILTER (WHERE gate <> 'ok'))
    FROM (SELECT s.id, public.crm_send_gate(s.id, _channel, 'marketing', 'campaign', 'one_off') AS gate
            FROM unnest(ARRAY(SELECT public.crm_segment_guests(v_venue, COALESCE(_segment, '{}'::jsonb)))) s(id)) x
    JOIN public.crm_guests g ON g.id = x.id);
END;
$$;

CREATE FUNCTION public.crm_campaign_json(_k public.crm_campaigns) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object('id', _k.id, 'type', _k.type, 'name', _k.name, 'segment', _k.segment, 'channel', _k.channel,
    'status', _k.status, 'holdout_pct', _k.holdout_pct, 'created_at', _k.created_at, 'queued_at', _k.queued_at,
    'template', jsonb_build_object('id', t.id, 'body_bs', COALESCE(t.body_bs, ''), 'body_en', t.body_en, 'body_ar', t.body_ar),
    'counts', (SELECT jsonb_build_object(
                 'queued', count(*) FILTER (WHERE m.status IN ('queued', 'sending')),
                 'sent', count(*) FILTER (WHERE m.status = 'sent'),
                 'delivered', count(*) FILTER (WHERE m.status = 'delivered'),
                 'failed', count(*) FILTER (WHERE m.status = 'failed'),
                 'blocked', count(*) FILTER (WHERE m.status = 'blocked'),
                 'holdout', count(*) FILTER (WHERE m.status = 'holdout'))
                 FROM public.crm_message_sends m WHERE m.campaign_id = _k.id),
    'cost_minor', (SELECT COALESCE(sum(m.price_minor), 0) FROM public.crm_message_sends m
                    WHERE m.campaign_id = _k.id AND m.status IN ('sent', 'delivered')))
    FROM (SELECT 1) one LEFT JOIN public.crm_templates t ON t.id = _k.template_id;
$$;

CREATE FUNCTION public.admin_crm_campaigns() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
BEGIN
  RETURN (SELECT COALESCE(jsonb_agg(public.crm_campaign_json(k) ORDER BY (k.type = 'one_off'), k.created_at DESC), '[]'::jsonb)
            FROM public.crm_campaigns k WHERE k.venue_id = v_venue);
END;
$$;

CREATE FUNCTION public.admin_crm_save_campaign(_campaign jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.campaign');
  v_replay jsonb;
  v_id uuid := nullif(_campaign->>'id', '')::uuid;
  k public.crm_campaigns;
  v_type text := COALESCE(_campaign->>'type', 'one_off');
  v_channel text := COALESCE(_campaign->>'channel', 'whatsapp');
  v_status text := COALESCE(_campaign->>'status', CASE WHEN v_type = 'one_off' THEN 'draft' ELSE 'paused' END);
  v_tpl uuid;
  v_name text := left(btrim(coalesce(_campaign->>'name', '')), 80);
  v_body text := btrim(coalesce(_campaign #>> '{template,body_bs}', ''));
BEGIN
  v_replay := public.idem_begin('admin_crm_save_campaign', _idempotency_key, _campaign);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_type NOT IN ('one_off', 'welcome', 'winback', 'review_ask') THEN
    RAISE EXCEPTION 'Unknown campaign type' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_channel NOT IN ('whatsapp', 'email') THEN
    RAISE EXCEPTION 'Campaigns go out on WhatsApp or e-mail' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_status NOT IN ('draft', 'active', 'paused') THEN
    RAISE EXCEPTION 'A campaign is saved as a draft, on or paused: queue it to send' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_body = '' THEN RAISE EXCEPTION 'Write the message in Bosnian' USING ERRCODE = 'invalid_parameter_value'; END IF;
  IF v_name = '' THEN v_name := initcap(replace(v_type, '_', ' ')); END IF;
  IF v_type <> 'one_off' AND v_id IS NULL THEN
    SELECT id INTO v_id FROM public.crm_campaigns WHERE venue_id = v_venue AND type = v_type AND channel = v_channel;
  END IF;
  IF v_id IS NOT NULL THEN
    SELECT * INTO k FROM public.crm_campaigns WHERE id = v_id AND venue_id = v_venue FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Campaign not found' USING ERRCODE = 'no_data_found'; END IF;
    IF k.type = 'one_off' AND k.status NOT IN ('draft') THEN
      RAISE EXCEPTION 'This campaign has been queued: it can no longer be changed' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  INSERT INTO public.crm_templates(venue_id, name, purpose, body_bs, body_en, body_ar, created_by)
  VALUES (v_venue, v_name, 'marketing', v_body, nullif(btrim(coalesce(_campaign #>> '{template,body_en}', '')), ''),
          nullif(btrim(coalesce(_campaign #>> '{template,body_ar}', '')), ''), auth.uid())
  RETURNING id INTO v_tpl;

  IF v_id IS NULL THEN
    INSERT INTO public.crm_campaigns(venue_id, type, name, segment, channel, template_id, status, holdout_pct, created_by)
    VALUES (v_venue, v_type, v_name, CASE WHEN jsonb_typeof(_campaign->'segment') = 'object' THEN _campaign->'segment' ELSE '{}'::jsonb END,
            v_channel, v_tpl, v_status, (public.crm_settings_of(v_venue)).holdout_pct, auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.crm_campaigns SET name = v_name, template_id = v_tpl, status = v_status, channel = v_channel,
           segment = CASE WHEN jsonb_typeof(_campaign->'segment') = 'object' THEN _campaign->'segment' ELSE segment END
     WHERE id = v_id;
  END IF;
  RETURN public.idem_finish('admin_crm_save_campaign', _idempotency_key, jsonb_build_object('campaign_id', v_id));
END;
$$;

CREATE FUNCTION public.admin_crm_set_campaign_status(_campaign_id uuid, _status text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.campaign');
  v_replay jsonb;
  k public.crm_campaigns;
BEGIN
  v_replay := public.idem_begin('admin_crm_set_campaign_status', _idempotency_key, jsonb_build_object('id', _campaign_id, 'status', _status));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO k FROM public.crm_campaigns WHERE id = _campaign_id AND venue_id = v_venue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campaign not found' USING ERRCODE = 'no_data_found'; END IF;
  IF k.type = 'one_off' AND _status NOT IN ('cancelled') THEN
    RAISE EXCEPTION 'A one-off campaign is queued or cancelled, not switched on' USING ERRCODE = 'check_violation';
  END IF;
  IF k.type <> 'one_off' AND _status NOT IN ('active', 'paused') THEN
    RAISE EXCEPTION 'An automation is on or paused' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  UPDATE public.crm_campaigns SET status = _status WHERE id = k.id;
  IF _status = 'cancelled' THEN
    PERFORM public.crm_write('on');
    UPDATE public.crm_message_sends SET status = 'blocked', blocked_reason = 'cancelled' WHERE campaign_id = k.id AND status = 'queued';
  END IF;
  RETURN public.idem_finish('admin_crm_set_campaign_status', _idempotency_key, jsonb_build_object('status', _status));
END;
$$;

/** Queue a one-off campaign: each guest of the segment is queued, recorded in the holdout arm, or blocked with the gate's reason. */
CREATE FUNCTION public.admin_crm_queue_campaign(_campaign_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.campaign');
  v_replay jsonb;
  k public.crm_campaigns;
  g record;
  v_status text;
  v_q integer := 0;
  v_b integer := 0;
  v_h integer := 0;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_crm_queue_campaign', _idempotency_key, jsonb_build_object('id', _campaign_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO k FROM public.crm_campaigns WHERE id = _campaign_id AND venue_id = v_venue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campaign not found' USING ERRCODE = 'no_data_found'; END IF;
  IF k.type <> 'one_off' OR k.status <> 'draft' THEN
    RAISE EXCEPTION 'Only a draft one-off campaign can be queued' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT public.feature_enabled(v_venue, 'crm.' || k.channel) THEN
    RAISE EXCEPTION 'Switch on % for this restaurant first', k.channel USING ERRCODE = 'feature_not_supported';
  END IF;
  FOR g IN SELECT s.id, cg.language FROM unnest(ARRAY(SELECT public.crm_segment_guests(v_venue, k.segment))) s(id)
             JOIN public.crm_guests cg ON cg.id = s.id LOOP
    v_status := public.crm_queue_send(g.id, k.id, k.channel, 'marketing', 'campaign', public.crm_campaign_body(k.id, g.language));
    IF v_status = 'queued' THEN v_q := v_q + 1; ELSIF v_status = 'holdout' THEN v_h := v_h + 1; ELSE v_b := v_b + 1; END IF;
  END LOOP;
  UPDATE public.crm_campaigns SET status = CASE WHEN v_q > 0 THEN 'queued' ELSE 'done' END, queued_at = now() WHERE id = k.id;
  PERFORM public.write_audit('campaign.sent', 'crm_campaign', k.id, NULL,
    jsonb_build_object('channel', k.channel, 'queued', v_q, 'blocked', v_b, 'holdout', v_h), NULL, NULL, _idempotency_key);
  v_result := jsonb_build_object('queued', v_q, 'blocked', v_b, 'holdout', v_h);
  RETURN public.idem_finish('admin_crm_queue_campaign', _idempotency_key, v_result);
END;
$$;

/** Treated vs holdout: did the guest come back within 28 days of the message (or of being held out)? */
CREATE FUNCTION public.admin_crm_campaign_report(_campaign_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
  v jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.crm_campaigns WHERE id = _campaign_id AND venue_id = v_venue) THEN
    RAISE EXCEPTION 'Campaign not found' USING ERRCODE = 'no_data_found';
  END IF;
  WITH arms AS (
    SELECT DISTINCT ON (m.guest_id) m.guest_id, m.status = 'holdout' AS held, COALESCE(m.sent_at, m.created_at) AS t0
      FROM public.crm_message_sends m
     WHERE m.campaign_id = _campaign_id AND m.status IN ('sent', 'delivered', 'holdout')
     ORDER BY m.guest_id, m.created_at
  ), outcome AS (
    SELECT a.held, EXISTS (SELECT 1 FROM public.crm_visits v WHERE v.guest_id = a.guest_id
                            AND v.first_paid_at > a.t0 AND v.first_paid_at <= a.t0 + interval '28 days') AS returned
      FROM arms a
  ), s AS (
    SELECT count(*) FILTER (WHERE NOT held) AS tg, count(*) FILTER (WHERE NOT held AND returned) AS tr,
           count(*) FILTER (WHERE held) AS hg, count(*) FILTER (WHERE held AND returned) AS hr
      FROM outcome
  )
  SELECT jsonb_build_object(
    'campaign_id', _campaign_id, 'window_days', 28,
    'treated', jsonb_build_object('guests', tg, 'returned', tr, 'rate', CASE WHEN tg > 0 THEN round(tr::numeric / tg, 4) ELSE 0 END),
    'holdout', jsonb_build_object('guests', hg, 'returned', hr, 'rate', CASE WHEN hg > 0 THEN round(hr::numeric / hg, 4) ELSE 0 END),
    'lift_pts', CASE WHEN tg > 0 AND hg > 0 THEN round(100 * (tr::numeric / tg - hr::numeric / hg), 1) END,
    'small_sample', LEAST(tg, hg) < 600,
    'cost_minor', (SELECT COALESCE(sum(price_minor), 0) FROM public.crm_message_sends
                    WHERE campaign_id = _campaign_id AND status IN ('sent', 'delivered')))
    INTO v FROM s;
  RETURN v;
END;
$$;

CREATE FUNCTION public.admin_crm_loyalty() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
BEGIN
  RETURN (SELECT to_jsonb(p) - 'venue_id' - 'updated_by' - 'updated_at' FROM public.loyalty_programs p WHERE p.venue_id = v_venue);
END;
$$;

CREATE FUNCTION public.admin_crm_save_loyalty(_program jsonb, _idempotency_key text) RETURNS jsonb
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
    reward_amount_minor, reward_label, reward_label_bs, daily_cap, reward_valid_days, is_active, updated_by, updated_at)
  VALUES (v_venue, COALESCE((_program->>'stamps_required')::int, 6), COALESCE((_program->>'head_start')::int, 1),
          COALESCE((_program->>'min_order_minor')::bigint, 300), COALESCE(_program->>'reward_kind', 'amount'), v_item,
          COALESCE((_program->>'reward_amount_minor')::bigint, 0), nullif(left(btrim(coalesce(_program->>'reward_label', '')), 60), ''),
          nullif(left(btrim(coalesce(_program->>'reward_label_bs', '')), 60), ''), COALESCE((_program->>'daily_cap')::int, 2),
          COALESCE((_program->>'reward_valid_days')::int, 90), COALESCE((_program->>'is_active')::boolean, false), auth.uid(), now())
  ON CONFLICT (venue_id) DO UPDATE SET
    stamps_required = EXCLUDED.stamps_required, head_start = EXCLUDED.head_start, min_order_minor = EXCLUDED.min_order_minor,
    reward_kind = EXCLUDED.reward_kind, reward_item_id = EXCLUDED.reward_item_id, reward_amount_minor = EXCLUDED.reward_amount_minor,
    reward_label = EXCLUDED.reward_label, reward_label_bs = EXCLUDED.reward_label_bs, daily_cap = EXCLUDED.daily_cap,
    reward_valid_days = EXCLUDED.reward_valid_days, is_active = EXCLUDED.is_active, updated_by = EXCLUDED.updated_by, updated_at = now();
  SELECT to_jsonb(p) - 'venue_id' - 'updated_by' - 'updated_at' INTO v_result FROM public.loyalty_programs p WHERE p.venue_id = v_venue;
  PERFORM public.write_audit('loyalty.saved', 'loyalty_program', v_venue, NULL, v_result, NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_crm_save_loyalty', _idempotency_key, v_result);
END;
$$;

CREATE FUNCTION public.admin_crm_codes() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
BEGIN
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', d.id, 'code', d.code, 'kind', d.kind, 'value', d.value, 'starts_at', d.starts_at, 'ends_at', d.ends_at,
      'max_uses', d.max_uses, 'per_guest_limit', d.per_guest_limit, 'min_order_minor', d.min_order_minor, 'note', d.note,
      'is_active', d.is_active, 'created_at', d.created_at,
      'uses', (SELECT count(*) FROM public.discount_code_uses u JOIN public.check_adjustments a ON a.id = u.adjustment_id
                WHERE u.code_id = d.id AND a.voided_at IS NULL),
      'discount_minor', (SELECT COALESCE(sum(a.amount_minor), 0) FROM public.discount_code_uses u
                          JOIN public.check_adjustments a ON a.id = u.adjustment_id WHERE u.code_id = d.id AND a.voided_at IS NULL))
      ORDER BY d.is_active DESC, d.created_at DESC), '[]'::jsonb)
    FROM public.discount_codes d WHERE d.venue_id = v_venue);
END;
$$;

CREATE FUNCTION public.admin_crm_save_code(_code jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.campaign');
  v_replay jsonb;
  v_id uuid := nullif(_code->>'id', '')::uuid;
  v_text text := upper(btrim(coalesce(_code->>'code', '')));
BEGIN
  v_replay := public.idem_begin('admin_crm_save_code', _idempotency_key, _code);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_text !~ '^[A-Z0-9-]{3,24}$' THEN
    RAISE EXCEPTION 'A code is 3 to 24 letters, digits or dashes' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF EXISTS (SELECT 1 FROM public.discount_codes WHERE venue_id = v_venue AND lower(code) = lower(v_text) AND id IS DISTINCT FROM v_id) THEN
    RAISE EXCEPTION 'That code already exists' USING ERRCODE = 'unique_violation';
  END IF;
  IF v_id IS NULL THEN
    INSERT INTO public.discount_codes(venue_id, code, kind, value, starts_at, ends_at, max_uses, per_guest_limit, min_order_minor,
                                      note, is_active, created_by)
    VALUES (v_venue, v_text, _code->>'kind', (_code->>'value')::int, nullif(_code->>'starts_at', '')::timestamptz,
            nullif(_code->>'ends_at', '')::timestamptz, nullif(_code->>'max_uses', '')::int, nullif(_code->>'per_guest_limit', '')::int,
            COALESCE(nullif(_code->>'min_order_minor', '')::bigint, 0), nullif(left(btrim(coalesce(_code->>'note', '')), 200), ''),
            COALESCE((_code->>'is_active')::boolean, true), auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.discount_codes SET code = v_text, kind = _code->>'kind', value = (_code->>'value')::int,
           starts_at = nullif(_code->>'starts_at', '')::timestamptz, ends_at = nullif(_code->>'ends_at', '')::timestamptz,
           max_uses = nullif(_code->>'max_uses', '')::int, per_guest_limit = nullif(_code->>'per_guest_limit', '')::int,
           min_order_minor = COALESCE(nullif(_code->>'min_order_minor', '')::bigint, 0),
           note = nullif(left(btrim(coalesce(_code->>'note', '')), 200), ''), is_active = COALESCE((_code->>'is_active')::boolean, true)
     WHERE id = v_id AND venue_id = v_venue;
    IF NOT FOUND THEN RAISE EXCEPTION 'Code not found' USING ERRCODE = 'no_data_found'; END IF;
  END IF;
  RETURN public.idem_finish('admin_crm_save_code', _idempotency_key, jsonb_build_object('code_id', v_id));
END;
$$;

CREATE FUNCTION public.admin_crm_settings() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
BEGIN
  RETURN to_jsonb(public.crm_settings_of(v_venue)) - 'venue_id' - 'updated_by' - 'updated_at';
END;
$$;

CREATE FUNCTION public.admin_crm_save_settings(_settings jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('admin');
  v_replay jsonb;
  d public.crm_settings := public.crm_settings_of(v_venue);
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_crm_save_settings', _idempotency_key, _settings);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  INSERT INTO public.crm_settings AS s (venue_id, whatsapp_number, phone_country_code, holdout_pct, quiet_from, quiet_to,
    marketing_cap_days, winback_min_days, privacy_contact, public_url, low_rating_alert_at, updated_by, updated_at)
  VALUES (v_venue,
    nullif(regexp_replace(coalesce(_settings->>'whatsapp_number', d.whatsapp_number, ''), '[^0-9]', '', 'g'), ''),
    COALESCE(nullif(regexp_replace(coalesce(_settings->>'phone_country_code', ''), '[^0-9]', '', 'g'), ''), d.phone_country_code),
    COALESCE((_settings->>'holdout_pct')::int, d.holdout_pct),
    COALESCE((_settings->>'quiet_from')::time, d.quiet_from), COALESCE((_settings->>'quiet_to')::time, d.quiet_to),
    COALESCE((_settings->>'marketing_cap_days')::int, d.marketing_cap_days), COALESCE((_settings->>'winback_min_days')::int, d.winback_min_days),
    CASE WHEN _settings ? 'privacy_contact' THEN nullif(left(btrim(coalesce(_settings->>'privacy_contact', '')), 200), '') ELSE d.privacy_contact END,
    CASE WHEN _settings ? 'public_url' THEN nullif(rtrim(btrim(coalesce(_settings->>'public_url', '')), '/'), '') ELSE d.public_url END,
    COALESCE((_settings->>'low_rating_alert_at')::int, d.low_rating_alert_at), auth.uid(), now())
  ON CONFLICT (venue_id) DO UPDATE SET
    whatsapp_number = EXCLUDED.whatsapp_number, phone_country_code = EXCLUDED.phone_country_code, holdout_pct = EXCLUDED.holdout_pct,
    quiet_from = EXCLUDED.quiet_from, quiet_to = EXCLUDED.quiet_to, marketing_cap_days = EXCLUDED.marketing_cap_days,
    winback_min_days = EXCLUDED.winback_min_days, privacy_contact = EXCLUDED.privacy_contact, public_url = EXCLUDED.public_url,
    low_rating_alert_at = EXCLUDED.low_rating_alert_at, updated_by = EXCLUDED.updated_by, updated_at = now();
  v_result := to_jsonb(public.crm_settings_of(v_venue)) - 'venue_id' - 'updated_by' - 'updated_at';
  RETURN public.idem_finish('admin_crm_save_settings', _idempotency_key, v_result);
END;
$$;

CREATE FUNCTION public.admin_crm_consent_texts() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
BEGIN
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'venue_id', t.venue_id, 'channel', t.channel, 'purpose', t.purpose,
      'language', t.language, 'version', t.version, 'body', replace(t.body, '{venue}', public.crm_venue_name(v_venue)),
      'legal_review_pending', t.legal_review_pending, 'published_at', t.published_at,
      'current', (public.crm_current_text(v_venue, t.channel, t.purpose, t.language)).id = t.id)
      ORDER BY t.channel, t.purpose, t.language, t.venue_id NULLS FIRST, t.version DESC), '[]'::jsonb)
    FROM public.crm_consent_texts t WHERE t.venue_id = v_venue OR t.venue_id IS NULL);
END;
$$;

/** A new version of a consent text; versions are never edited. Its legal review stays pending (a lawyer confirms). */
CREATE FUNCTION public.admin_crm_publish_consent_text(_channel text, _purpose text, _language text, _body text, _idempotency_key text)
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

CREATE FUNCTION public.admin_crm_data_requests() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
BEGIN
  RETURN (SELECT COALESCE(jsonb_agg(public.crm_request_json(d) ORDER BY (d.done_at IS NULL) DESC, d.due_at, d.received_at DESC), '[]'::jsonb)
            FROM public.crm_data_requests d WHERE d.venue_id = v_venue);
END;
$$;

CREATE FUNCTION public.admin_crm_log_data_request(_guest_id uuid, _type text, _note text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
  v_replay jsonb;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_crm_log_data_request', _idempotency_key, jsonb_build_object('g', _guest_id, 't', _type, 'n', _note));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_guests WHERE id = _guest_id AND venue_id = v_venue) THEN
    RAISE EXCEPTION 'Guest not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF _type NOT IN ('access', 'correction', 'erasure', 'objection') THEN
    RAISE EXCEPTION 'Unknown request' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_result := jsonb_build_object('request_id', public.crm_log_request(_guest_id, v_venue, _type, 'staff', false, _note));
  RETURN public.idem_finish('admin_crm_log_data_request', _idempotency_key, v_result);
END;
$$;

CREATE FUNCTION public.admin_crm_close_data_request(_request_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
  v_replay jsonb;
BEGIN
  v_replay := public.idem_begin('admin_crm_close_data_request', _idempotency_key, jsonb_build_object('id', _request_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM public.crm_write('on');
  UPDATE public.crm_data_requests SET done_at = now(), handled_by = auth.uid()
   WHERE id = _request_id AND venue_id = v_venue AND done_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found or already done' USING ERRCODE = 'no_data_found'; END IF;
  RETURN public.idem_finish('admin_crm_close_data_request', _idempotency_key, jsonb_build_object('done', true));
END;
$$;

CREATE FUNCTION public.admin_crm_export_guest(_guest_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.export');
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.crm_guests WHERE id = _guest_id AND venue_id = v_venue) THEN
    RAISE EXCEPTION 'Guest not found' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM public.write_audit('guest.exported', 'crm_guest', _guest_id, NULL, jsonb_build_object('by', 'staff'), NULL, NULL, _idempotency_key);
  -- Exports are not replayed from the idempotency store (it would keep a copy of personal data for 7 days).
  RETURN public.crm_export_json(_guest_id);
END;
$$;

CREATE FUNCTION public.admin_crm_erase_guest(_guest_id uuid, _reason text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.export');
  v_replay jsonb;
  v_reason text := nullif(btrim(coalesce(_reason, '')), '');
BEGIN
  v_replay := public.idem_begin('admin_crm_erase_guest', _idempotency_key, jsonb_build_object('g', _guest_id, 'r', v_reason));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_reason IS NULL THEN RAISE EXCEPTION 'A reason is required' USING ERRCODE = 'invalid_parameter_value'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_guests WHERE id = _guest_id AND venue_id = v_venue) THEN
    RAISE EXCEPTION 'Guest not found' USING ERRCODE = 'no_data_found';
  END IF;
  -- An open erasure request logged by staff is closed by this.
  PERFORM public.crm_write('on');
  UPDATE public.crm_data_requests SET done_at = now(), handled_by = auth.uid()
   WHERE guest_id = _guest_id AND type = 'erasure' AND done_at IS NULL;
  RETURN public.idem_finish('admin_crm_erase_guest', _idempotency_key, public.crm_erase(_guest_id, NULL, v_reason, 'staff'));
END;
$$;

CREATE FUNCTION public.admin_crm_manual_stamp(_guest_id uuid, _stamps integer, _reason text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('admin');
  v_replay jsonb;
  v_reason text := nullif(btrim(coalesce(_reason, '')), '');
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_crm_manual_stamp', _idempotency_key, jsonb_build_object('g', _guest_id, 's', _stamps, 'r', v_reason));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_reason IS NULL THEN RAISE EXCEPTION 'A reason is required' USING ERRCODE = 'invalid_parameter_value'; END IF;
  IF _stamps IS NULL OR _stamps = 0 OR abs(_stamps) > 10 THEN
    RAISE EXCEPTION 'Between 1 and 10 stamps, added or taken away' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_guests WHERE id = _guest_id AND venue_id = v_venue AND status = 'active') THEN
    RAISE EXCEPTION 'Guest not found' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM public.crm_write('on');
  INSERT INTO public.loyalty_stamp_events(guest_id, venue_id, kind, stamps, by_staff, reason)
  VALUES (_guest_id, v_venue, 'manual', _stamps, auth.uid(), left(v_reason, 200));
  PERFORM public.write_audit('stamp.manual', 'crm_guest', _guest_id, NULL, jsonb_build_object('stamps', _stamps), v_reason, NULL, _idempotency_key);
  PERFORM public.crm_issue_rewards(_guest_id, v_venue);
  v_result := jsonb_build_object('stamps', public.crm_stamp_balance(_guest_id));
  RETURN public.idem_finish('admin_crm_manual_stamp', _idempotency_key, v_result);
END;
$$;

/** Who gave stamps, rewards and codes, and the cards that collected stamps fast (Toast's alert: 3+ in 24 hours). */
CREATE FUNCTION public.admin_crm_misuse(_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
  v_since timestamptz := now() - make_interval(days => LEAST(GREATEST(COALESCE(_days, 30), 1), 365));
BEGIN
  RETURN jsonb_build_object(
    'days', _days,
    'staff', (SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', x.uid,
                 'name', COALESCE((SELECT w.display_name FROM public.waiters w WHERE w.user_id = x.uid LIMIT 1),
                                  (SELECT split_part(u.email, '@', 1) FROM auth.users u WHERE u.id = x.uid), 'Unknown'),
                 'manual_stamps', x.manual, 'rewards_confirmed', x.rewards, 'codes_confirmed', x.codes,
                 'stamps_from_payments', x.paid) ORDER BY x.manual + x.rewards + x.codes + x.paid DESC), '[]'::jsonb)
                FROM (SELECT uid, sum(manual)::int AS manual, sum(rewards)::int AS rewards, sum(codes)::int AS codes, sum(paid)::int AS paid
                        FROM (SELECT s.by_staff AS uid, abs(s.stamps) AS manual, 0 AS rewards, 0 AS codes, 0 AS paid
                                FROM public.loyalty_stamp_events s WHERE s.venue_id = v_venue AND s.kind = 'manual' AND s.at > v_since
                              UNION ALL
                              SELECT r.redeemed_by, 0, 1, 0, 0 FROM public.loyalty_rewards r
                               WHERE r.venue_id = v_venue AND r.redeemed_at > v_since
                              UNION ALL
                              SELECT a.created_by, 0, 0, 1, 0 FROM public.discount_code_uses u JOIN public.check_adjustments a ON a.id = u.adjustment_id
                               WHERE u.venue_id = v_venue AND u.at > v_since
                              UNION ALL
                              SELECT p.recorded_by, 0, 0, 0, 1 FROM public.loyalty_stamp_events s JOIN public.payments p ON p.id = s.payment_id
                               WHERE s.venue_id = v_venue AND s.kind = 'earned' AND s.at > v_since) y
                       GROUP BY uid) x),
    'alerts', (SELECT COALESCE(jsonb_agg(jsonb_build_object('guest_id', z.guest_id,
                  'guest_label', COALESCE(g.first_name, 'Guest') || COALESCE(' · ' || public.crm_mask_phone(
                    (SELECT value FROM public.crm_contact_of(g.id, 'whatsapp')), (public.crm_settings_of(v_venue)).phone_country_code), ''),
                  'stamp_events_24h', z.n, 'last_at', z.last_at) ORDER BY z.last_at DESC), '[]'::jsonb)
                 FROM (SELECT s.guest_id, max(s.at) AS last_at,
                              max((SELECT count(*) FROM public.loyalty_stamp_events s2
                                    WHERE s2.guest_id = s.guest_id AND s2.kind IN ('earned', 'manual') AND s2.stamps > 0
                                      AND s2.at BETWEEN s.at - interval '24 hours' AND s.at))::int AS n
                         FROM public.loyalty_stamp_events s
                        WHERE s.venue_id = v_venue AND s.kind IN ('earned', 'manual') AND s.stamps > 0 AND s.at > v_since
                        GROUP BY s.guest_id) z
                 JOIN public.crm_guests g ON g.id = z.guest_id
                WHERE z.n >= 3));
END;
$$;

CREATE FUNCTION public.admin_crm_alerts() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
BEGIN
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'rating', a.rating, 'created_at', a.created_at,
            'seen_at', a.seen_at, 'table_number', (SELECT t.table_number FROM public.table_sessions s JOIN public.tables t ON t.id = s.table_id
                                                    WHERE s.id = a.check_id)) ORDER BY a.created_at DESC), '[]'::jsonb)
            FROM (SELECT * FROM public.crm_feedback_alerts WHERE venue_id = v_venue ORDER BY created_at DESC LIMIT 50) a);
END;
$$;

CREATE FUNCTION public.admin_crm_mark_alert_seen(_alert_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.crm_enter_staff('crm.view');
BEGIN
  PERFORM public.crm_write('on');
  UPDATE public.crm_feedback_alerts SET seen_at = now(), seen_by = auth.uid()
   WHERE id = _alert_id AND venue_id = v_venue AND seen_at IS NULL;
  RETURN jsonb_build_object('seen', true);
END;
$$;

DO $grants$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['crm_guest_row(uuid, boolean)', 'crm_request_json(public.crm_data_requests)', 'crm_campaign_json(public.crm_campaigns)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY[
    'admin_crm_overview()', 'admin_crm_guests(text, jsonb, integer, integer)', 'admin_crm_guest(uuid)',
    'admin_crm_segment_preview(jsonb, text)', 'admin_crm_campaigns()', 'admin_crm_save_campaign(jsonb, text)',
    'admin_crm_set_campaign_status(uuid, text, text)', 'admin_crm_queue_campaign(uuid, text)', 'admin_crm_campaign_report(uuid)',
    'admin_crm_loyalty()', 'admin_crm_save_loyalty(jsonb, text)', 'admin_crm_codes()', 'admin_crm_save_code(jsonb, text)',
    'admin_crm_settings()', 'admin_crm_save_settings(jsonb, text)', 'admin_crm_consent_texts()',
    'admin_crm_publish_consent_text(text, text, text, text, text)', 'admin_crm_data_requests()',
    'admin_crm_log_data_request(uuid, text, text, text)', 'admin_crm_close_data_request(uuid, text)',
    'admin_crm_export_guest(uuid, text)', 'admin_crm_erase_guest(uuid, text, text)',
    'admin_crm_manual_stamp(uuid, integer, text, text)', 'admin_crm_misuse(integer)', 'admin_crm_alerts()',
    'admin_crm_mark_alert_seen(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $grants$;
