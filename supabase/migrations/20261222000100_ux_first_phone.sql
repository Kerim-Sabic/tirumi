-- UX round 2 (i2/ux): the menu opens without a name.
--
-- The first phone at a free table no longer types a name before the menu (it is asked at the
-- first send). A table the WAITER opened, with no phone at it yet, is the same situation:
-- guest_request_join lets that phone in at once (workstream B, 20261204000100), so asking it for
-- a name first only slowed it down. guest_inspect_table now says so ('first_phone': true) with
-- exactly B's condition, and the app sends the join without waiting for a name.
--
-- Additive: one more key on the 'join_required' answer; every other answer is unchanged.

CREATE OR REPLACE FUNCTION public.guest_inspect_table(_table_number integer, _qr_token text, _client_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_table public.tables;
  v_session public.table_sessions;
  v_join public.session_join_requests;
  v_timeout int;
BEGIN
  v_table := public.resolve_table_for_token(_table_number, _qr_token);
  IF v_table.id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;
  v_timeout := public.session_idle_timeout();

  SELECT *
    INTO v_session
    FROM public.table_sessions
   WHERE table_id = v_table.id
     AND is_active = true
     AND COALESCE(last_heartbeat_at, opened_at) > now() - make_interval(mins => v_timeout)
   ORDER BY opened_at DESC
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'empty');
  END IF;

  IF v_session.host_client_id = _client_id THEN
    RETURN jsonb_build_object(
      'status', 'returning', 'role', 'host',
      'session_id', v_session.id, 'session_token', v_session.token,
      'guest_name', v_session.guest_name
    );
  END IF;

  SELECT *
    INTO v_join
    FROM public.session_join_requests
   WHERE table_session_id = v_session.id
     AND client_id = _client_id
     AND status = 'approved'
   ORDER BY resolved_at DESC NULLS LAST, created_at DESC
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'returning', 'role', 'joiner',
      'session_id', v_session.id, 'session_token', v_session.token,
      'guest_name', v_join.guest_name
    );
  END IF;

  RETURN jsonb_build_object(
    'status', 'join_required', 'session_id', v_session.id,
    -- guest_request_join's own test for "a check the waiter opened, with no phone at it yet".
    'first_phone', (
      v_session.opened_via <> 'guest' AND v_session.host_client_id IS NULL AND v_session.blocked_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.session_join_requests r
                       WHERE r.table_session_id = v_session.id AND r.status = 'approved')
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.guest_inspect_table(integer, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_inspect_table(integer, text, text) TO anon, authenticated, service_role;
