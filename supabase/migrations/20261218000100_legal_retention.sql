-- Legal round (i2/legal-fixes, 2026-11-30): storage limitation for the
-- personal data a guest types for one visit.
--
-- BiH Zakon o zaštiti ličnih podataka (Sl. glasnik BiH 12/25) Art 7(1)(e):
-- data "moraju biti čuvani u formi koja omogućava identifikaciju nosioca
-- podataka i to ne duže nego što je potrebno u svrhe u koje se lični podaci
-- obrađuju" (GDPR Art 5(1)(e) says the same for Croatian venues). Until now nothing ever removed the name
-- a guest types at the table, a reservation's name, phone number and note, or
-- the name on a request to join a table. They are needed during the visit and
-- for a short while after it (a question about the bill, a dispute, a no-show),
-- not for years. The guest privacy notice (src/lib/privacy.ts) states the
-- period, so the two must change together.
--
-- What it removes, LEGAL_RETENTION_DAYS (90) days after the visit:
--   * orders.guest_name and table_sessions.guest_name -> NULL (the order, its
--     lines and its money stay: they are the restaurant's sales records);
--   * session_join_requests: the whole request (a name and a device id);
--   * reservations: guest_name -> 'Anonimizirano', guest_phone -> '', note,
--     reply -> NULL (party size, time and status stay for the restaurant's
--     own counts); reservation_messages.detail -> NULL.
-- The 90 days are a proposal for the restaurant's lawyer, not a number from
-- any statute (none sets one); change it here and in src/lib/privacy.ts.
--
-- Runs nightly as 'tirumi-legal-retention' where pg_cron exists. The
-- consent ledger, the CRM card and analytics have their own rules
-- (20261205*, prune_analytics_events) and are not touched.

CREATE FUNCTION public.legal_retention_days() RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$ SELECT 90 $$;

COMMENT ON FUNCTION public.legal_retention_days() IS
  'Days after a visit that the guest''s typed name, reservation contact and join requests are kept (privacy notice, src/lib/privacy.ts).';

CREATE FUNCTION public.legal_retention_sweep(_now timestamptz DEFAULT now()) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_cutoff timestamptz := _now - make_interval(days => public.legal_retention_days());
  v_orders int := 0;
  v_sessions int := 0;
  v_joins int := 0;
  v_reservations int := 0;
  v_messages int := 0;
BEGIN
  -- Only the nightly job (or the database owner) may run it: it rewrites every restaurant's rows.
  IF COALESCE(current_setting('tirumi.scheduled_job', true), '') <> 'on'
     AND auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'Only the nightly job removes old guest details' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.orders
     SET guest_name = NULL
   WHERE guest_name IS NOT NULL AND created_at < v_cutoff;
  GET DIAGNOSTICS v_orders = ROW_COUNT;

  UPDATE public.table_sessions
     SET guest_name = NULL
   WHERE guest_name IS NOT NULL AND is_active = false AND opened_at < v_cutoff;
  GET DIAGNOSTICS v_sessions = ROW_COUNT;

  DELETE FROM public.session_join_requests WHERE created_at < v_cutoff;
  GET DIAGNOSTICS v_joins = ROW_COUNT;

  UPDATE public.reservations
     SET guest_name = 'Anonimizirano', guest_phone = '', note = NULL, reply = NULL
   WHERE reserved_for < v_cutoff
     AND (guest_name IS DISTINCT FROM 'Anonimizirano' OR guest_phone <> '' OR note IS NOT NULL OR reply IS NOT NULL);
  GET DIAGNOSTICS v_reservations = ROW_COUNT;

  UPDATE public.reservation_messages m
     SET detail = NULL
    FROM public.reservations r
   WHERE r.id = m.reservation_id AND r.reserved_for < v_cutoff AND m.detail IS NOT NULL;
  GET DIAGNOSTICS v_messages = ROW_COUNT;

  RETURN jsonb_build_object(
    'cutoff', v_cutoff,
    'order_names_removed', v_orders,
    'session_names_removed', v_sessions,
    'join_requests_deleted', v_joins,
    'reservations_anonymised', v_reservations,
    'reservation_messages_cleared', v_messages);
END;
$$;

CREATE FUNCTION public.run_scheduled_legal_retention() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_prev text := COALESCE(current_setting('tirumi.scheduled_job', true), '');
  v_result jsonb;
BEGIN
  PERFORM set_config('tirumi.scheduled_job', 'on', true);
  v_result := public.legal_retention_sweep();
  PERFORM set_config('tirumi.scheduled_job', v_prev, true);
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.legal_retention_days() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.legal_retention_sweep(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.run_scheduled_legal_retention() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.legal_retention_days() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_retention_sweep(timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.run_scheduled_legal_retention() TO service_role;

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      EXECUTE $q$SELECT cron.schedule('tirumi-legal-retention', '50 2 * * *', 'SELECT public.run_scheduled_legal_retention()')$q$;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'tirumi-legal-retention could not be scheduled (%)', SQLERRM;
    END;
  END IF;
END $cron$;
