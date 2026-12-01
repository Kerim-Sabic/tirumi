-- Round 7 (i7/waitlist), part 2: the functions of the walk-in waitlist.
-- Tables, the 'waitlist' switch and the event names are in 20261230000100_waitlist.sql.
--
-- Guest (no account; the venue is the one the app is showing, the entry is the guest's token):
--   guest_get_waitlist()                          what the join page says: open, full, paused, largest party, a guide to the wait
--   guest_join_waitlist(name, party, device, token)  join; the browser makes the token (192+ random bits), only its hash is stored
--   guest_waitlist_status(token)                  where the party stands, now
--   guest_leave_waitlist(token)                   leave the queue
-- Staff (any member of staff of the restaurant; every write takes an idempotency key):
--   staff_waitlist_board()   the queue, in order, with time waited, the quoted wait and the pace behind it
--   staff_waitlist_add / _call / _seat / _no_show / _remove / _move / _quote
-- Admin: admin_get_waitlist(), admin_save_waitlist(settings, key).
--
-- Every write audits (waitlist.joined / called / seated / left / no_show / moved / quoted /
-- settings_saved) and, for the five lifecycle steps, emits a domain event of the same name.
-- Neither the audit rows, the events nor the stored idempotency answers carry a name or a
-- note: they hold ids, the party size, minutes and the table number. The name and the note
-- live in waitlist_entries only, and go within 24 hours.
--
-- The estimate (explained on the staff screen): each party ahead of you, and you, needs a
-- table; tables free up about every (average time a table stays occupied / tables) minutes.
-- The average is measured over the last 21 days of closed table checks, if there are at
-- least 8; otherwise the venue's own default per party is used. Parties ahead x that pace,
-- rounded up to 5 minutes. A figure staff type in replaces it for that party and counts
-- down. It is always shown as "about N min", never as a promise. Party size is not used.

-- ------------------------------------------------------------- helpers

CREATE FUNCTION public.waitlist_hash(_text text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$ SELECT encode(sha256(convert_to(COALESCE(_text, ''), 'UTF8')), 'hex') $$;

/** The restaurant's waitlist settings, or the defaults when it has saved none. */
CREATE FUNCTION public.waitlist_settings_of(_venue uuid) RETURNS public.waitlist_settings
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v public.waitlist_settings;
BEGIN
  SELECT * INTO v FROM public.waitlist_settings WHERE venue_id = _venue;
  IF NOT FOUND THEN
    v.venue_id := _venue;
    v.max_party_size := 8;
    v.call_timeout_minutes := 10;
    v.queue_cap := 40;
    v.minutes_per_party := 10;
    v.only_when_open := true;
    v.paused := false;
  END IF;
  RETURN v;
END;
$$;

/** Bump the restaurant's signal: every guest's page reads its own place again. */
CREATE FUNCTION public.waitlist_signal(_venue uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  INSERT INTO public.waitlist_signals AS s (venue_id, changed_at) VALUES (_venue, clock_timestamp())
  ON CONFLICT (venue_id) DO UPDATE SET changed_at = EXCLUDED.changed_at;
$$;

/** Delete every entry that joined more than 24 hours ago, in any state. Returns how many. */
CREATE FUNCTION public.waitlist_purge() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_n integer;
BEGIN
  DELETE FROM public.waitlist_entries WHERE joined_at < public.menu_time_now() - interval '24 hours';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

CREATE FUNCTION public.run_scheduled_waitlist_purge() RETURNS integer
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT public.waitlist_purge() $$;

/** Whether the queue takes new guests now: always, or only while the restaurant is open (its service hours). */
CREATE FUNCTION public.waitlist_is_open(_set public.waitlist_settings, _now timestamptz) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT NOT _set.only_when_open OR COALESCE((
    SELECT public.in_service_hours((_now AT TIME ZONE 'Europe/Sarajevo')::time, rs.service_open, rs.service_close)
      FROM public.restaurant_settings rs WHERE rs.venue_id = _set.venue_id), true);
$$;

/**
 * How long one party ahead of you takes, and where that comes from: the average time a table
 * stayed occupied over the last 21 days (closed table checks that sold something, 10 minutes
 * to 8 hours) divided by the number of tables, when there are at least 8 such checks;
 * otherwise the restaurant's own default. Between 3 and 30 minutes.
 */
CREATE FUNCTION public.waitlist_pace(_venue uuid, _set public.waitlist_settings, _now timestamptz) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_n integer;
  v_avg numeric;
  v_tables integer;
BEGIN
  SELECT count(*), avg(x.mins) INTO v_n, v_avg
    FROM (
      SELECT extract(epoch FROM ts.closed_at - ts.opened_at) / 60.0 AS mins
        FROM public.table_sessions ts JOIN public.tables t ON t.id = ts.table_id
       WHERE ts.venue_id = _venue AND t.table_number > 0
         AND ts.closed_at IS NOT NULL AND ts.closed_at > _now - interval '21 days' AND ts.closed_at <= _now
         AND EXISTS (SELECT 1 FROM public.orders o WHERE o.table_session_id = ts.id)
    ) x
   WHERE x.mins BETWEEN 10 AND 480;
  SELECT count(*) INTO v_tables FROM public.tables WHERE venue_id = _venue AND table_number > 0;
  IF v_n >= 8 AND v_tables > 0 THEN
    RETURN jsonb_build_object('basis', 'history', 'per_party_minutes', least(30, greatest(3, round(v_avg / v_tables)))::integer,
                              'avg_table_minutes', round(v_avg)::integer, 'tables', v_tables, 'checks', v_n);
  END IF;
  RETURN jsonb_build_object('basis', 'default', 'per_party_minutes', _set.minutes_per_party,
                            'avg_table_minutes', NULL, 'tables', v_tables, 'checks', v_n);
END;
$$;

/** The estimate for a party with _ahead parties in front of it: about this many minutes, rounded up to 5. */
CREATE FUNCTION public.waitlist_estimate(_ahead integer, _pace jsonb) RETURNS integer
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$ SELECT greatest(5, (ceil(((_ahead + 1) * (_pace->>'per_party_minutes')::numeric) / 5.0) * 5))::integer $$;

/** Parties waiting in front of an entry. */
CREATE FUNCTION public.waitlist_ahead(_e public.waitlist_entries) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT count(*)::integer FROM public.waitlist_entries w
   WHERE w.venue_id = _e.venue_id AND w.status = 'waiting' AND w.sort_key < _e.sort_key;
$$;

/**
 * The minutes a waiting party is told: a figure staff typed in counts down from when they
 * typed it (0 = soon); otherwise the live estimate for where it stands.
 */
CREATE FUNCTION public.waitlist_told_minutes(_e public.waitlist_entries, _ahead integer, _pace jsonb, _now timestamptz) RETURNS integer
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE
    WHEN _e.status <> 'waiting' THEN NULL
    WHEN _e.quote_source = 'staff' AND _e.quoted_minutes IS NOT NULL THEN
      CASE WHEN _e.quoted_minutes - floor(extract(epoch FROM _now - COALESCE(_e.quoted_at, _e.joined_at)) / 60.0) <= 0 THEN 0
           ELSE (ceil((_e.quoted_minutes - floor(extract(epoch FROM _now - COALESCE(_e.quoted_at, _e.joined_at)) / 60.0)) / 5.0) * 5)::integer END
    ELSE public.waitlist_estimate(_ahead, _pace) END;
$$;

/** What the guest's own page gets: nothing about anyone else. */
CREATE FUNCTION public.waitlist_guest_view(_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_e public.waitlist_entries;
  v_set public.waitlist_settings;
  v_now timestamptz := public.menu_time_now();
  v_ahead integer;
  v_pace jsonb;
BEGIN
  SELECT * INTO v_e FROM public.waitlist_entries WHERE id = _id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_set := public.waitlist_settings_of(v_e.venue_id);
  v_ahead := CASE WHEN v_e.status = 'waiting' THEN public.waitlist_ahead(v_e) ELSE 0 END;
  v_pace := public.waitlist_pace(v_e.venue_id, v_set, v_now);
  RETURN jsonb_build_object(
    'venue_id', v_e.venue_id,
    'venue_name', (SELECT name FROM public.venues WHERE id = v_e.venue_id),
    'status', v_e.status,
    'name', v_e.name,
    'party_size', v_e.party_size,
    'ahead', CASE WHEN v_e.status = 'waiting' THEN v_ahead END,
    'position', CASE WHEN v_e.status = 'waiting' THEN v_ahead + 1 END,
    'estimate_minutes', public.waitlist_told_minutes(v_e, v_ahead, v_pace, v_now),
    'call_timeout_minutes', v_set.call_timeout_minutes,
    'joined_at', v_e.joined_at,
    'called_at', v_e.called_at);
END;
$$;

/** One party as the staff screen shows it. */
CREATE FUNCTION public.waitlist_staff_row(_e public.waitlist_entries, _ahead integer, _pace jsonb, _set public.waitlist_settings, _now timestamptz) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'id', _e.id,
    'name', _e.name,
    'party_size', _e.party_size,
    'note', _e.note,
    'source', _e.source,
    'status', _e.status,
    'joined_at', _e.joined_at,
    'waited_minutes', greatest(0, floor(extract(epoch FROM _now - _e.joined_at) / 60.0))::integer,
    'quoted_minutes', _e.quoted_minutes,
    'quote_source', _e.quote_source,
    'estimate_minutes', public.waitlist_told_minutes(_e, _ahead, _pace, _now),
    'position', CASE WHEN _e.status = 'waiting' THEN _ahead + 1 END,
    'called_at', _e.called_at,
    'called_minutes', CASE WHEN _e.called_at IS NOT NULL THEN greatest(0, floor(extract(epoch FROM _now - _e.called_at) / 60.0))::integer END,
    'overdue', _e.status = 'called' AND _e.called_at IS NOT NULL
               AND _now >= _e.called_at + make_interval(mins => _set.call_timeout_minutes));
$$;

-- ------------------------------------------------------------- guest

/** What the join page says before anyone joins. */
CREATE FUNCTION public.guest_get_waitlist() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.menu_venue();
  v_now timestamptz := public.menu_time_now();
  v_set public.waitlist_settings;
  v_pace jsonb;
  v_waiting integer;
  v_total integer;
BEGIN
  IF v_venue IS NULL OR NOT public.feature_enabled(v_venue, 'waitlist') THEN
    RETURN jsonb_build_object('enabled', false);
  END IF;
  v_set := public.waitlist_settings_of(v_venue);
  v_pace := public.waitlist_pace(v_venue, v_set, v_now);
  SELECT count(*) FILTER (WHERE status = 'waiting'), count(*) INTO v_waiting, v_total
    FROM public.waitlist_entries WHERE venue_id = v_venue AND status IN ('waiting', 'called');
  RETURN jsonb_build_object(
    'enabled', true,
    'venue_id', v_venue,
    'venue_name', (SELECT name FROM public.venues WHERE id = v_venue),
    'open', public.waitlist_is_open(v_set, v_now),
    'paused', v_set.paused,
    'full', v_total >= v_set.queue_cap,
    'max_party_size', v_set.max_party_size,
    'call_timeout_minutes', v_set.call_timeout_minutes,
    'waiting', v_waiting,
    'estimate_minutes', public.waitlist_estimate(v_waiting, v_pace));
END;
$$;

/**
 * Join the queue. The browser makes the token (hex, 48 to 128 characters) and keeps it; only
 * its SHA-256 is stored, so the same token sent again is a replay and returns the same entry.
 * Limits: one waiting party per device, 6 joins per device an hour, 30 guest joins per
 * restaurant every 10 minutes, the queue's length cap, the largest party, a name of 1 to 30
 * characters. The answer is the guest's own view.
 */
CREATE FUNCTION public.guest_join_waitlist(_name text, _party_size integer, _device text, _token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.menu_venue();
  v_now timestamptz := public.menu_time_now();
  v_set public.waitlist_settings;
  v_name text := btrim(regexp_replace(regexp_replace(COALESCE(_name, ''), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g'));
  v_hash text;
  v_device text;
  v_id uuid;
  v_n integer;
  v_pace jsonb;
BEGIN
  IF v_venue IS NULL OR NOT public.feature_enabled(v_venue, 'waitlist') THEN
    RAISE EXCEPTION 'Waitlist off' USING ERRCODE = 'feature_not_supported';
  END IF;
  PERFORM public.use_venue(v_venue);
  PERFORM public.waitlist_purge();
  IF _token IS NULL OR _token !~ '^[0-9a-f]{48,128}$' THEN
    RAISE EXCEPTION 'Waitlist token invalid' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _device IS NULL OR char_length(_device) < 16 OR char_length(_device) > 200 THEN
    RAISE EXCEPTION 'Waitlist device invalid' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tirumi.waitlist.' || v_venue::text));

  v_hash := public.waitlist_hash(_token);
  SELECT id INTO v_id FROM public.waitlist_entries WHERE token_hash = v_hash AND venue_id = v_venue;
  IF FOUND THEN
    RETURN public.waitlist_guest_view(v_id) || jsonb_build_object('replayed', true);
  END IF;

  v_set := public.waitlist_settings_of(v_venue);
  IF v_set.paused THEN
    RAISE EXCEPTION 'Waitlist paused' USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  IF NOT public.waitlist_is_open(v_set, v_now) THEN
    RAISE EXCEPTION 'Waitlist closed' USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  IF char_length(v_name) < 1 OR char_length(v_name) > 30 THEN
    RAISE EXCEPTION 'Waitlist name required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _party_size IS NULL OR _party_size < 1 OR _party_size > v_set.max_party_size THEN
    RAISE EXCEPTION 'Waitlist party size' USING ERRCODE = 'invalid_parameter_value', DETAIL = v_set.max_party_size::text;
  END IF;

  v_device := public.waitlist_hash(_device);
  IF EXISTS (SELECT 1 FROM public.waitlist_entries
              WHERE venue_id = v_venue AND device_hash = v_device AND status IN ('waiting', 'called')) THEN
    RAISE EXCEPTION 'Waitlist already waiting' USING ERRCODE = 'check_violation';
  END IF;
  SELECT count(*) INTO v_n FROM public.waitlist_entries
   WHERE venue_id = v_venue AND device_hash = v_device AND joined_at > v_now - interval '1 hour';
  IF v_n >= 6 THEN
    RAISE EXCEPTION 'Waitlist rate limited' USING ERRCODE = 'check_violation';
  END IF;
  SELECT count(*) INTO v_n FROM public.waitlist_entries
   WHERE venue_id = v_venue AND source = 'guest' AND joined_at > v_now - interval '10 minutes';
  IF v_n >= 30 THEN
    RAISE EXCEPTION 'Waitlist rate limited' USING ERRCODE = 'check_violation';
  END IF;
  SELECT count(*) INTO v_n FROM public.waitlist_entries WHERE venue_id = v_venue AND status IN ('waiting', 'called');
  IF v_n >= v_set.queue_cap THEN
    RAISE EXCEPTION 'Waitlist full' USING ERRCODE = 'check_violation';
  END IF;

  v_pace := public.waitlist_pace(v_venue, v_set, v_now);
  SELECT count(*) INTO v_n FROM public.waitlist_entries WHERE venue_id = v_venue AND status = 'waiting';
  INSERT INTO public.waitlist_entries(venue_id, token_hash, device_hash, name, party_size, source, quoted_minutes, quote_source, quoted_at, joined_at)
  VALUES (v_venue, v_hash, v_device, v_name, _party_size, 'guest', least(240, public.waitlist_estimate(v_n, v_pace)), 'auto', v_now, v_now)
  RETURNING id INTO v_id;

  PERFORM public.write_audit('waitlist.joined', 'waitlist_entry', v_id, NULL,
    jsonb_build_object('party_size', _party_size, 'source', 'guest', 'position', v_n + 1), NULL, 'guest', NULL);
  PERFORM public.emit_event('waitlist.joined', 'waitlist_entry', v_id,
    jsonb_build_object('entry_id', v_id, 'party_size', _party_size, 'source', 'guest', 'position', v_n + 1), NULL);
  PERFORM public.waitlist_signal(v_venue);
  RETURN public.waitlist_guest_view(v_id) || jsonb_build_object('replayed', false);
END;
$$;

/** The entry a guest's token opens, with its restaurant in place; errors read the same for an unknown, a purged and a malformed token. */
CREATE FUNCTION public.waitlist_by_token(_token text) RETURNS public.waitlist_entries
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_e public.waitlist_entries;
BEGIN
  PERFORM public.waitlist_purge();
  IF _token IS NULL OR _token !~ '^[0-9a-f]{48,128}$' THEN
    RAISE EXCEPTION 'Waitlist entry not found' USING ERRCODE = 'no_data_found';
  END IF;
  SELECT * INTO v_e FROM public.waitlist_entries WHERE token_hash = public.waitlist_hash(_token) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Waitlist entry not found' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM public.use_venue(v_e.venue_id);
  IF NOT public.feature_enabled(v_e.venue_id, 'waitlist') THEN
    RAISE EXCEPTION 'Waitlist off' USING ERRCODE = 'feature_not_supported';
  END IF;
  RETURN v_e;
END;
$$;

CREATE FUNCTION public.guest_waitlist_status(_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_e public.waitlist_entries := public.waitlist_by_token(_token);
BEGIN
  RETURN public.waitlist_guest_view(v_e.id);
END;
$$;

CREATE FUNCTION public.guest_leave_waitlist(_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_e public.waitlist_entries := public.waitlist_by_token(_token);
  v_now timestamptz := public.menu_time_now();
  v_waited integer;
BEGIN
  IF v_e.status IN ('waiting', 'called') THEN
    v_waited := greatest(0, floor(extract(epoch FROM v_now - v_e.joined_at) / 60.0))::integer;
    UPDATE public.waitlist_entries SET status = 'left', ended_at = v_now WHERE id = v_e.id;
    PERFORM public.write_audit('waitlist.left', 'waitlist_entry', v_e.id,
      jsonb_build_object('status', v_e.status), jsonb_build_object('status', 'left', 'by', 'guest'), NULL, 'guest', NULL);
    PERFORM public.emit_event('waitlist.left', 'waitlist_entry', v_e.id,
      jsonb_build_object('entry_id', v_e.id, 'party_size', v_e.party_size, 'by', 'guest', 'was', v_e.status, 'waited_minutes', v_waited), NULL);
    PERFORM public.waitlist_signal(v_e.venue_id);
  END IF;
  RETURN public.waitlist_guest_view(v_e.id);
END;
$$;

-- ------------------------------------------------------------- staff

/** The restaurant a staff call is for, or an error. */
CREATE FUNCTION public.waitlist_staff_venue() RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_venue IS NULL OR NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  RETURN v_venue;
END;
$$;

/** Staff's venue, with the switch on (every write needs it). */
CREATE FUNCTION public.waitlist_staff_venue_on() RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.waitlist_staff_venue();
BEGIN
  IF NOT public.feature_enabled(v_venue, 'waitlist') THEN
    RAISE EXCEPTION 'Waitlist off' USING ERRCODE = 'feature_not_supported';
  END IF;
  PERFORM public.waitlist_purge();
  PERFORM pg_advisory_xact_lock(hashtext('tirumi.waitlist.' || v_venue::text));
  RETURN v_venue;
END;
$$;

/** An entry of the staff member's restaurant, locked; it must still be in the queue. */
CREATE FUNCTION public.waitlist_staff_entry(_venue uuid, _id uuid, _from text[]) RETURNS public.waitlist_entries
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_e public.waitlist_entries;
BEGIN
  SELECT * INTO v_e FROM public.waitlist_entries WHERE id = _id AND venue_id = _venue FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Waitlist entry not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT (v_e.status = ANY (_from)) THEN
    RAISE EXCEPTION 'This party is no longer in the queue' USING ERRCODE = 'check_violation', DETAIL = v_e.status;
  END IF;
  RETURN v_e;
END;
$$;

/** The staff screen: who is called, who is waiting in order, the settings and where the estimate comes from. */
CREATE FUNCTION public.staff_waitlist_board() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.waitlist_staff_venue();
  v_now timestamptz := public.menu_time_now();
  v_set public.waitlist_settings;
  v_pace jsonb;
BEGIN
  v_set := public.waitlist_settings_of(v_venue);
  IF NOT public.feature_enabled(v_venue, 'waitlist') THEN
    RETURN jsonb_build_object('enabled', false, 'venue_id', v_venue, 'parties', '[]'::jsonb);
  END IF;
  PERFORM public.waitlist_purge();
  v_pace := public.waitlist_pace(v_venue, v_set, v_now);
  RETURN jsonb_build_object(
    'enabled', true,
    'venue_id', v_venue,
    'now', v_now,
    'open', public.waitlist_is_open(v_set, v_now),
    'settings', to_jsonb(v_set) - 'venue_id' - 'updated_by' - 'updated_at',
    'pace', v_pace,
    'parties', COALESCE((
      SELECT jsonb_agg(public.waitlist_staff_row(q.e, q.ahead, v_pace, v_set, v_now) ORDER BY q.grp, q.ord)
        FROM (
          SELECT w AS e,
                 CASE WHEN w.status = 'waiting'
                      THEN (row_number() OVER (PARTITION BY w.status ORDER BY w.sort_key))::integer - 1 ELSE 0 END AS ahead,
                 CASE WHEN w.status = 'called' THEN 0 ELSE 1 END AS grp,
                 CASE WHEN w.status = 'called' THEN extract(epoch FROM w.called_at)::numeric ELSE w.sort_key::numeric END AS ord
            FROM public.waitlist_entries w
           WHERE w.venue_id = v_venue AND w.status IN ('waiting', 'called')
        ) q), '[]'::jsonb));
END;
$$;

/** A name from a person at the host stand: trimmed, control characters out, 1 to 30 characters. */
CREATE FUNCTION public.waitlist_clean_name(_name text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$ SELECT btrim(regexp_replace(regexp_replace(COALESCE(_name, ''), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g')) $$;

CREATE FUNCTION public.staff_waitlist_add(_name text, _party_size integer, _note text, _quote_minutes integer, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.waitlist_staff_venue_on();
  v_now timestamptz := public.menu_time_now();
  v_replay jsonb;
  v_set public.waitlist_settings;
  v_name text := public.waitlist_clean_name(_name);
  v_note text := nullif(btrim(regexp_replace(COALESCE(_note, ''), '[[:cntrl:]]', ' ', 'g')), '');
  v_pace jsonb;
  v_ahead integer;
  v_id uuid;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('staff_waitlist_add', _idempotency_key,
    jsonb_build_object('name', v_name, 'party', _party_size, 'note', v_note, 'quote', _quote_minutes));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  IF char_length(v_name) < 1 OR char_length(v_name) > 30 THEN
    RAISE EXCEPTION 'Waitlist name required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _party_size IS NULL OR _party_size < 1 OR _party_size > 50 THEN
    RAISE EXCEPTION 'Waitlist party size' USING ERRCODE = 'invalid_parameter_value', DETAIL = '50';
  END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 80 THEN
    RAISE EXCEPTION 'Waitlist note too long' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _quote_minutes IS NOT NULL AND (_quote_minutes < 0 OR _quote_minutes > 240) THEN
    RAISE EXCEPTION 'Waitlist quote' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- Staff are not held to the guests' queue cap, but the table must not grow without end.
  IF (SELECT count(*) FROM public.waitlist_entries WHERE venue_id = v_venue AND status IN ('waiting', 'called')) >= 200 THEN
    RAISE EXCEPTION 'Waitlist full' USING ERRCODE = 'check_violation';
  END IF;

  v_set := public.waitlist_settings_of(v_venue);
  v_pace := public.waitlist_pace(v_venue, v_set, v_now);
  SELECT count(*) INTO v_ahead FROM public.waitlist_entries WHERE venue_id = v_venue AND status = 'waiting';
  INSERT INTO public.waitlist_entries(venue_id, token_hash, name, party_size, note, source, quoted_minutes, quote_source, quoted_at, joined_at)
  VALUES (v_venue,
          public.waitlist_hash(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
          v_name, _party_size, v_note, 'staff',
          COALESCE(_quote_minutes, least(240, public.waitlist_estimate(v_ahead, v_pace))),
          CASE WHEN _quote_minutes IS NULL THEN 'auto' ELSE 'staff' END, v_now, v_now)
  RETURNING id INTO v_id;

  PERFORM public.write_audit('waitlist.joined', 'waitlist_entry', v_id, NULL,
    jsonb_build_object('party_size', _party_size, 'source', 'staff', 'position', v_ahead + 1), NULL, NULL, _idempotency_key);
  PERFORM public.emit_event('waitlist.joined', 'waitlist_entry', v_id,
    jsonb_build_object('entry_id', v_id, 'party_size', _party_size, 'source', 'staff', 'position', v_ahead + 1), _idempotency_key);
  PERFORM public.waitlist_signal(v_venue);
  v_result := jsonb_build_object('id', v_id, 'status', 'waiting');
  RETURN public.idem_finish('staff_waitlist_add', _idempotency_key, v_result);
END;
$$;

/** Table ready: the guest's page says so. Calling a called party again starts its timer again. */
CREATE FUNCTION public.staff_waitlist_call(_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.waitlist_staff_venue_on();
  v_now timestamptz := public.menu_time_now();
  v_replay jsonb;
  v_e public.waitlist_entries;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('staff_waitlist_call', _idempotency_key, jsonb_build_object('id', _id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_e := public.waitlist_staff_entry(v_venue, _id, ARRAY['waiting', 'called']);
  UPDATE public.waitlist_entries SET status = 'called', called_at = v_now WHERE id = _id;
  PERFORM public.write_audit('waitlist.called', 'waitlist_entry', _id,
    jsonb_build_object('status', v_e.status), jsonb_build_object('status', 'called', 'again', v_e.status = 'called'), NULL, NULL, _idempotency_key);
  PERFORM public.emit_event('waitlist.called', 'waitlist_entry', _id,
    jsonb_build_object('entry_id', _id, 'party_size', v_e.party_size, 'again', v_e.status = 'called',
                       'waited_minutes', greatest(0, floor(extract(epoch FROM v_now - v_e.joined_at) / 60.0))::integer), _idempotency_key);
  PERFORM public.waitlist_signal(v_venue);
  v_result := jsonb_build_object('id', _id, 'status', 'called');
  RETURN public.idem_finish('staff_waitlist_call', _idempotency_key, v_result);
END;
$$;

/** The party sits down. Only marks it seated and records the table number staff picked (a table of this restaurant), or none. */
CREATE FUNCTION public.staff_waitlist_seat(_id uuid, _table_number integer, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.waitlist_staff_venue_on();
  v_now timestamptz := public.menu_time_now();
  v_replay jsonb;
  v_e public.waitlist_entries;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('staff_waitlist_seat', _idempotency_key, jsonb_build_object('id', _id, 'table', _table_number));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_e := public.waitlist_staff_entry(v_venue, _id, ARRAY['waiting', 'called']);
  IF _table_number IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.tables WHERE venue_id = v_venue AND table_number = _table_number AND table_number > 0) THEN
    RAISE EXCEPTION 'Waitlist table unknown' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  UPDATE public.waitlist_entries SET status = 'seated', ended_at = v_now, table_number = _table_number WHERE id = _id;
  PERFORM public.write_audit('waitlist.seated', 'waitlist_entry', _id,
    jsonb_build_object('status', v_e.status), jsonb_build_object('status', 'seated', 'table_number', _table_number), NULL, NULL, _idempotency_key);
  PERFORM public.emit_event('waitlist.seated', 'waitlist_entry', _id,
    jsonb_build_object('entry_id', _id, 'party_size', v_e.party_size, 'table_number', _table_number,
                       'waited_minutes', greatest(0, floor(extract(epoch FROM v_now - v_e.joined_at) / 60.0))::integer), _idempotency_key);
  PERFORM public.waitlist_signal(v_venue);
  v_result := jsonb_build_object('id', _id, 'status', 'seated');
  RETURN public.idem_finish('staff_waitlist_seat', _idempotency_key, v_result);
END;
$$;

/** A called party that did not come. Only a called party can be one. */
CREATE FUNCTION public.staff_waitlist_no_show(_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.waitlist_staff_venue_on();
  v_now timestamptz := public.menu_time_now();
  v_replay jsonb;
  v_e public.waitlist_entries;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('staff_waitlist_no_show', _idempotency_key, jsonb_build_object('id', _id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_e := public.waitlist_staff_entry(v_venue, _id, ARRAY['called']);
  UPDATE public.waitlist_entries SET status = 'no_show', ended_at = v_now WHERE id = _id;
  PERFORM public.write_audit('waitlist.no_show', 'waitlist_entry', _id,
    jsonb_build_object('status', 'called'), jsonb_build_object('status', 'no_show'), NULL, NULL, _idempotency_key);
  PERFORM public.emit_event('waitlist.no_show', 'waitlist_entry', _id,
    jsonb_build_object('entry_id', _id, 'party_size', v_e.party_size,
                       'called_minutes', greatest(0, floor(extract(epoch FROM v_now - COALESCE(v_e.called_at, v_now)) / 60.0))::integer), _idempotency_key);
  PERFORM public.waitlist_signal(v_venue);
  v_result := jsonb_build_object('id', _id, 'status', 'no_show');
  RETURN public.idem_finish('staff_waitlist_no_show', _idempotency_key, v_result);
END;
$$;

/** Take a party off the list (it left, or was added by mistake). */
CREATE FUNCTION public.staff_waitlist_remove(_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.waitlist_staff_venue_on();
  v_now timestamptz := public.menu_time_now();
  v_replay jsonb;
  v_e public.waitlist_entries;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('staff_waitlist_remove', _idempotency_key, jsonb_build_object('id', _id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_e := public.waitlist_staff_entry(v_venue, _id, ARRAY['waiting', 'called']);
  UPDATE public.waitlist_entries SET status = 'left', ended_at = v_now WHERE id = _id;
  PERFORM public.write_audit('waitlist.left', 'waitlist_entry', _id,
    jsonb_build_object('status', v_e.status), jsonb_build_object('status', 'left', 'by', 'staff'), NULL, NULL, _idempotency_key);
  PERFORM public.emit_event('waitlist.left', 'waitlist_entry', _id,
    jsonb_build_object('entry_id', _id, 'party_size', v_e.party_size, 'by', 'staff', 'was', v_e.status,
                       'waited_minutes', greatest(0, floor(extract(epoch FROM v_now - v_e.joined_at) / 60.0))::integer), _idempotency_key);
  PERFORM public.waitlist_signal(v_venue);
  v_result := jsonb_build_object('id', _id, 'status', 'left');
  RETURN public.idem_finish('staff_waitlist_remove', _idempotency_key, v_result);
END;
$$;

/** Move a waiting party one place up or down (swaps places with its neighbour). */
CREATE FUNCTION public.staff_waitlist_move(_id uuid, _direction text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.waitlist_staff_venue_on();
  v_replay jsonb;
  v_e public.waitlist_entries;
  v_other public.waitlist_entries;
  v_moved boolean := false;
  v_result jsonb;
BEGIN
  IF _direction IS NULL OR _direction NOT IN ('up', 'down') THEN
    RAISE EXCEPTION 'Say up or down' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_replay := public.idem_begin('staff_waitlist_move', _idempotency_key, jsonb_build_object('id', _id, 'direction', _direction));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_e := public.waitlist_staff_entry(v_venue, _id, ARRAY['waiting']);
  IF _direction = 'up' THEN
    SELECT * INTO v_other FROM public.waitlist_entries
     WHERE venue_id = v_venue AND status = 'waiting' AND sort_key < v_e.sort_key ORDER BY sort_key DESC LIMIT 1 FOR UPDATE;
  ELSE
    SELECT * INTO v_other FROM public.waitlist_entries
     WHERE venue_id = v_venue AND status = 'waiting' AND sort_key > v_e.sort_key ORDER BY sort_key ASC LIMIT 1 FOR UPDATE;
  END IF;
  IF FOUND THEN
    UPDATE public.waitlist_entries SET sort_key = v_other.sort_key WHERE id = v_e.id;
    UPDATE public.waitlist_entries SET sort_key = v_e.sort_key WHERE id = v_other.id;
    v_moved := true;
    PERFORM public.write_audit('waitlist.moved', 'waitlist_entry', _id,
      NULL, jsonb_build_object('direction', _direction), NULL, NULL, _idempotency_key);
    PERFORM public.waitlist_signal(v_venue);
  END IF;
  v_result := jsonb_build_object('id', _id, 'moved', v_moved);
  RETURN public.idem_finish('staff_waitlist_move', _idempotency_key, v_result);
END;
$$;

/** Set the wait a party is told, in minutes from now (it counts down); null goes back to the estimate. */
CREATE FUNCTION public.staff_waitlist_quote(_id uuid, _minutes integer, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.waitlist_staff_venue_on();
  v_now timestamptz := public.menu_time_now();
  v_replay jsonb;
  v_e public.waitlist_entries;
  v_set public.waitlist_settings;
  v_pace jsonb;
  v_result jsonb;
BEGIN
  IF _minutes IS NOT NULL AND (_minutes < 0 OR _minutes > 240) THEN
    RAISE EXCEPTION 'Waitlist quote' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_replay := public.idem_begin('staff_waitlist_quote', _idempotency_key, jsonb_build_object('id', _id, 'minutes', _minutes));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_e := public.waitlist_staff_entry(v_venue, _id, ARRAY['waiting']);
  v_set := public.waitlist_settings_of(v_venue);
  v_pace := public.waitlist_pace(v_venue, v_set, v_now);
  UPDATE public.waitlist_entries
     SET quoted_minutes = COALESCE(_minutes, least(240, public.waitlist_estimate(public.waitlist_ahead(v_e), v_pace))),
         quote_source = CASE WHEN _minutes IS NULL THEN 'auto' ELSE 'staff' END,
         quoted_at = v_now
   WHERE id = _id;
  PERFORM public.write_audit('waitlist.quoted', 'waitlist_entry', _id,
    jsonb_build_object('quoted_minutes', v_e.quoted_minutes, 'quote_source', v_e.quote_source),
    jsonb_build_object('quoted_minutes', _minutes, 'quote_source', CASE WHEN _minutes IS NULL THEN 'auto' ELSE 'staff' END),
    NULL, NULL, _idempotency_key);
  PERFORM public.waitlist_signal(v_venue);
  v_result := jsonb_build_object('id', _id, 'quoted_minutes', _minutes);
  RETURN public.idem_finish('staff_waitlist_quote', _idempotency_key, v_result);
END;
$$;

-- ------------------------------------------------------------- admin

CREATE FUNCTION public.waitlist_admin_venue() RETURNS uuid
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
    RAISE EXCEPTION 'Only a manager of this restaurant can change the waitlist' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  RETURN v_venue;
END;
$$;

/** The admin's page: the switch, the settings, the pace behind the estimate and how many are in the queue now. */
CREATE FUNCTION public.admin_get_waitlist() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.waitlist_admin_venue();
  v_now timestamptz := public.menu_time_now();
  v_set public.waitlist_settings := public.waitlist_settings_of(v_venue);
BEGIN
  RETURN jsonb_build_object(
    'enabled', public.feature_enabled(v_venue, 'waitlist'),
    'venue_id', v_venue,
    'venue_slug', (SELECT slug FROM public.venues WHERE id = v_venue),
    'venue_name', (SELECT name FROM public.venues WHERE id = v_venue),
    'settings', to_jsonb(v_set) - 'venue_id' - 'updated_by' - 'updated_at',
    'open_now', public.waitlist_is_open(v_set, v_now),
    'service_open', (SELECT service_open FROM public.restaurant_settings WHERE venue_id = v_venue),
    'service_close', (SELECT service_close FROM public.restaurant_settings WHERE venue_id = v_venue),
    'pace', public.waitlist_pace(v_venue, v_set, v_now),
    'waiting', (SELECT count(*) FROM public.waitlist_entries WHERE venue_id = v_venue AND status = 'waiting'),
    'called', (SELECT count(*) FROM public.waitlist_entries WHERE venue_id = v_venue AND status = 'called'));
END;
$$;

CREATE FUNCTION public.admin_save_waitlist(_settings jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.waitlist_admin_venue();
  v_replay jsonb;
  v_before jsonb;
BEGIN
  IF jsonb_typeof(_settings) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Settings must be an object' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_replay := public.idem_begin('admin_save_waitlist', _idempotency_key, _settings);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_before := to_jsonb(public.waitlist_settings_of(v_venue)) - 'venue_id' - 'updated_by' - 'updated_at';
  BEGIN
    INSERT INTO public.waitlist_settings AS s (venue_id, max_party_size, call_timeout_minutes, queue_cap, minutes_per_party, only_when_open, paused, updated_by, updated_at)
    VALUES (v_venue,
            COALESCE((_settings->>'max_party_size')::smallint, 8),
            COALESCE((_settings->>'call_timeout_minutes')::smallint, 10),
            COALESCE((_settings->>'queue_cap')::smallint, 40),
            COALESCE((_settings->>'minutes_per_party')::smallint, 10),
            COALESCE((_settings->>'only_when_open')::boolean, true),
            COALESCE((_settings->>'paused')::boolean, false),
            auth.uid(), now())
    ON CONFLICT (venue_id) DO UPDATE SET
      max_party_size = EXCLUDED.max_party_size, call_timeout_minutes = EXCLUDED.call_timeout_minutes,
      queue_cap = EXCLUDED.queue_cap, minutes_per_party = EXCLUDED.minutes_per_party,
      only_when_open = EXCLUDED.only_when_open, paused = EXCLUDED.paused,
      updated_by = EXCLUDED.updated_by, updated_at = now();
  EXCEPTION
    WHEN check_violation OR numeric_value_out_of_range THEN
      RAISE EXCEPTION 'Check the numbers: largest party 1 to 30, call time 1 to 60 minutes, queue length 1 to 200, minutes per party 2 to 60'
        USING ERRCODE = 'invalid_parameter_value';
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'A number or a switch is not readable' USING ERRCODE = 'invalid_parameter_value';
  END;
  PERFORM public.write_audit('waitlist.settings_saved', 'venue', v_venue, v_before,
    to_jsonb(public.waitlist_settings_of(v_venue)) - 'venue_id' - 'updated_by' - 'updated_at', NULL, NULL, _idempotency_key);
  PERFORM public.waitlist_signal(v_venue);
  RETURN public.idem_finish('admin_save_waitlist', _idempotency_key, public.admin_get_waitlist());
END;
$$;

-- ------------------------------------------------------------- who may call what

REVOKE ALL ON FUNCTION public.waitlist_hash(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_settings_of(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_signal(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_purge() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.run_scheduled_waitlist_purge() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_is_open(public.waitlist_settings, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_pace(uuid, public.waitlist_settings, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_estimate(integer, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_ahead(public.waitlist_entries) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_told_minutes(public.waitlist_entries, integer, jsonb, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_guest_view(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_staff_row(public.waitlist_entries, integer, jsonb, public.waitlist_settings, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_by_token(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_staff_venue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_staff_venue_on() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_staff_entry(uuid, uuid, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_clean_name(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waitlist_admin_venue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guest_get_waitlist() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_join_waitlist(text, integer, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_waitlist_status(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_leave_waitlist(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_waitlist_board() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_waitlist_add(text, integer, text, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_waitlist_call(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_waitlist_seat(uuid, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_waitlist_no_show(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_waitlist_remove(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_waitlist_move(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_waitlist_quote(uuid, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_get_waitlist() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_waitlist(jsonb, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.waitlist_hash(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_settings_of(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_signal(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_purge() TO service_role;
GRANT EXECUTE ON FUNCTION public.run_scheduled_waitlist_purge() TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_is_open(public.waitlist_settings, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_pace(uuid, public.waitlist_settings, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_estimate(integer, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_ahead(public.waitlist_entries) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_told_minutes(public.waitlist_entries, integer, jsonb, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_guest_view(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_staff_row(public.waitlist_entries, integer, jsonb, public.waitlist_settings, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_by_token(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_staff_venue() TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_staff_venue_on() TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_staff_entry(uuid, uuid, text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_clean_name(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_admin_venue() TO service_role;
GRANT EXECUTE ON FUNCTION public.guest_get_waitlist() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_join_waitlist(text, integer, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_waitlist_status(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_leave_waitlist(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_waitlist_board() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_waitlist_add(text, integer, text, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_waitlist_call(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_waitlist_seat(uuid, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_waitlist_no_show(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_waitlist_remove(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_waitlist_move(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_waitlist_quote(uuid, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_waitlist() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_waitlist(jsonb, text) TO authenticated, service_role;

-- Every 15 minutes where pg_cron exists: entries past 24 hours are deleted even with no screen open.
DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      EXECUTE $q$SELECT cron.schedule('tirumi-waitlist-purge', '*/15 * * * *', 'SELECT public.run_scheduled_waitlist_purge()')$q$;
    EXCEPTION WHEN others THEN NULL;
    END;
  END IF;
END $cron$;
