-- Print safety and take-away (round 3): a pickup order goes through print safety like any other ticket, and its alert says what it is:
-- "Pickup order 047 (Amra, 12:30) did not print", not "table 0". Pickup's data (20261223000100_pickup.sql: pickup_orders) is read by a trigger
-- on print_failures when the alert is opened, so the failure engine and the sweep are unchanged; print_state() (this feature's own function,
-- 20261224000100) now also says, for each open alert, whether it is a pickup order and its name, time and ASAP flag.

ALTER TABLE public.print_failures
  ADD COLUMN is_pickup boolean NOT NULL DEFAULT false,
  ADD COLUMN pickup_name text,
  ADD COLUMN pickup_at timestamptz,
  ADD COLUMN pickup_asap boolean NOT NULL DEFAULT false;

/** A failed ticket of a take-away order: a pickup row, or an order on the restaurant's take-away table (is_takeaway), carries its details. */
CREATE FUNCTION public.print_failure_pickup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  p public.pickup_orders;
  v_takeaway boolean;
BEGIN
  SELECT * INTO p FROM public.pickup_orders WHERE order_id = NEW.order_id;
  SELECT COALESCE(t.is_takeaway, false) INTO v_takeaway
    FROM public.orders o
    JOIN public.table_sessions s ON s.id = o.table_session_id
    JOIN public.tables t ON t.id = s.table_id
   WHERE o.id = NEW.order_id;
  NEW.is_pickup := p.id IS NOT NULL OR COALESCE(v_takeaway, false);
  IF p.id IS NOT NULL THEN
    NEW.pickup_name := p.guest_name;
    NEW.pickup_at := p.pickup_at;
    NEW.pickup_asap := p.asap;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER aa_print_failure_pickup BEFORE INSERT ON public.print_failures
  FOR EACH ROW EXECUTE FUNCTION public.print_failure_pickup();

REVOKE ALL ON FUNCTION public.print_failure_pickup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.print_failure_pickup() TO service_role;

CREATE OR REPLACE FUNCTION public.print_state() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_start timestamptz;
BEGIN
  IF v_venue IS NULL OR NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can see the print state' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Reading the state is also what notices a silent printer, so a screen that is open finds out within its poll.
  PERFORM public.print_sweep_venue(v_venue);
  SELECT starts_at INTO v_start FROM public.business_day_range(public.business_day());

  RETURN jsonb_build_object(
    'now', now(),
    'printers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'station', p.station, 'protocol', p.protocol, 'enabled', p.enabled,
               'online', public.print_printer_online(p),
               'last_seen_at', p.last_seen_at, 'last_status', p.last_status, 'last_error', p.last_error,
               'last_test_printed_at', p.last_test_printed_at, 'test_requested_at', p.test_requested_at,
               'waiting', (SELECT count(*) FROM public.order_ticket_events t
                            WHERE t.venue_id = p.venue_id AND t.status = 'queued'
                              AND ((t.route_printer_id IS NULL AND t.ticket_type = ANY (public.printer_ticket_types(p.station))) OR t.route_printer_id = p.id)),
               'last_success_at', (SELECT max(t.printed_at) FROM public.order_ticket_events t
                                    WHERE t.venue_id = p.venue_id AND t.status = 'printed' AND t.claimed_by_device = left('cloud:' || p.name, 80)),
               'failed_today', (SELECT count(*) FROM public.order_ticket_events t
                                 WHERE t.venue_id = p.venue_id AND t.failed_at >= v_start AND t.failed_device = left('cloud:' || p.name, 80))
             ) ORDER BY p.created_at)
        FROM public.printers p WHERE p.venue_id = v_venue), '[]'::jsonb),
    'stations', (
      SELECT jsonb_object_agg(s.station, jsonb_build_object(
               'batch_window_seconds', c.batch_window_seconds, 'fallback_printer_id', c.fallback_printer_id,
               'ack_timeout_seconds', c.ack_timeout_seconds, 'max_retries', c.max_retries,
               'has_printer', EXISTS (SELECT 1 FROM public.printers p WHERE p.venue_id = v_venue AND p.enabled AND (p.station = 'all' OR p.station = s.station)),
               'online', EXISTS (SELECT 1 FROM public.printers p WHERE p.venue_id = v_venue AND public.print_printer_online(p) AND (p.station = 'all' OR p.station = s.station)),
               'fallback_online', COALESCE((SELECT public.print_printer_online(p) FROM public.printers p WHERE p.id = c.fallback_printer_id), false)))
        FROM (VALUES ('kitchen'), ('bar')) AS s(station)
        CROSS JOIN LATERAL public.print_station_cfg(v_venue, s.station) c),
    'failures', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', f.id, 'ticket_id', f.ticket_id, 'order_id', f.order_id, 'station', f.station, 'printer', f.printer_name,
               'kind', f.kind, 'reason', f.reason, 'table_number', f.table_number, 'order_code', f.order_code,
               'created_at', f.created_at, 'reprint_requested_at', f.reprint_requested_at,
               'is_pickup', f.is_pickup, 'pickup_name', f.pickup_name, 'pickup_at', f.pickup_at, 'pickup_asap', f.pickup_asap,
               'ticket_status', t.status) ORDER BY f.created_at)
        FROM public.print_failures f JOIN public.order_ticket_events t ON t.id = f.ticket_id
       WHERE f.venue_id = v_venue AND f.status = 'open'), '[]'::jsonb),
    'counts', jsonb_build_object(
      'failed_today', (SELECT count(*) FROM public.print_failures f WHERE f.venue_id = v_venue AND f.created_at >= v_start),
      'open', (SELECT count(*) FROM public.print_failures f WHERE f.venue_id = v_venue AND f.status = 'open'),
      'printed_today', (SELECT count(*) FROM public.order_ticket_events t WHERE t.venue_id = v_venue AND t.status = 'printed' AND t.printed_at >= v_start))
  );
END;
$$;
