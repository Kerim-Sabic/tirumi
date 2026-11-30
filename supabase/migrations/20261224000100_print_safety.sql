-- Print safety (round 3, PrintSafe): no kitchen or bar ticket is lost silently, and staff always know what to do.
--
-- What already existed (docs/print-safety.md, section 1): order_ticket_events is the ticket table
-- (queued, claimed, printed, failed, cancelled), claim_ticket_print() / cloud_print_claim() claim a ticket,
-- the printer or tablet reports back, printers.last_seen_at is the printer's heartbeat. What was missing:
--   * a printer that dies leaves its tickets "queued" with nobody looking: after 60 minutes they stop being
--     offered at all and nothing says so;
--   * a ticket a printer fetched and never confirmed was only noticed when the same printer came back;
--   * a failed ticket was never retried, never moved to another printer, and told nobody off the kitchen screen;
--   * no batching window, no failed-ticket audit, no count.
--
-- Added AROUND the existing functions (claim_ticket_print is not touched):
--   print_station_settings   per station: batching window, fallback printer, how long to wait for a confirmation, retries
--   order_ticket_events      + route / retry / hold / failure columns, and three triggers (hold + backoff guard on claim,
--                              failure classification, failure engine: retry -> fallback printer -> alert)
--   print_failures           one open alert per ticket that needs a person (Reprint / Mark handled), kept as history
--   print_sweep()            detects what nobody reported: unconfirmed tickets, tickets with no printer online, tickets nobody picked up
--   print_checkin / print_claim / print_report   what the cloudprnt edge function now calls (routing, holds, batches)
--   print_state / print_reprint / print_failure_handle / print_save_station   the staff and admin screens
--
-- A ticket is never printed twice without a person asking: only a failure the printer itself reported, or a ticket that
-- never reached a printer, is retried or moved on its own. A ticket that was sent and never confirmed MAY have printed:
-- it is never retried automatically, it raises the alert instead.

-- ============================================================ events

ALTER TABLE public.domain_events DROP CONSTRAINT domain_events_type_check;
ALTER TABLE public.domain_events ADD CONSTRAINT domain_events_type_check CHECK (type IN (
  'check.opened', 'check.closed',
  'order.placed', 'order.status_changed', 'order.cancelled',
  'line.voided', 'adjustment.applied', 'adjustment.voided',
  'payment.recorded', 'payment.voided', 'refund.recorded',
  'shift.opened', 'shift.closed', 'day.closed',
  'menu.changed', 'item.availability_changed',
  'fiscal.requested', 'fiscal.issued', 'fiscal.failed', 'fiscal.unknown',
  'guest.joined',
  'print.failed', 'print.reprinted', 'print.recovered'));

-- F's list of the event types a connector may subscribe to (20261208000100) is the CHECK above, so it gets the same three names, appended
-- at the end and nothing else changed (agreed with the lead; supabase/tests/f-connectors.test.ts keeps the two lists equal).
CREATE OR REPLACE FUNCTION public.connector_event_types() RETURNS text[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT ARRAY['check.opened', 'check.closed',
               'order.placed', 'order.status_changed', 'order.cancelled',
               'line.voided', 'adjustment.applied', 'adjustment.voided',
               'payment.recorded', 'payment.voided', 'refund.recorded',
               'shift.opened', 'shift.closed', 'day.closed',
               'menu.changed', 'item.availability_changed',
               'fiscal.requested', 'fiscal.issued', 'fiscal.failed', 'fiscal.unknown',
               'guest.joined',
               'print.failed', 'print.reprinted', 'print.recovered'];
$$;

ALTER TABLE public.staff_push_sent DROP CONSTRAINT staff_push_sent_source_check;
ALTER TABLE public.staff_push_sent ADD CONSTRAINT staff_push_sent_source_check CHECK (source = ANY (ARRAY[
  'orders', 'waiter_calls', 'bill_requests', 'reservations', 'reservation_reminders', 'reservation_cancellations', 'print_failures']));

-- ============================================================ settings

CREATE TABLE public.print_station_settings (
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    station text NOT NULL CHECK (station IN ('kitchen', 'bar')),
    -- 0 = off: every order prints at once, as before. Otherwise orders for this station that arrive within the window
    -- (counted from the first one) print as one ticket on a network printer. The board shows them at once either way.
    batch_window_seconds integer NOT NULL DEFAULT 0 CHECK (batch_window_seconds BETWEEN 0 AND 60),
    -- Where this station's tickets go when its printer cannot print them. NULL = nowhere: the alert only.
    fallback_printer_id uuid REFERENCES public.printers(id) ON DELETE SET NULL,
    -- A ticket the printer took and did not confirm within this many seconds counts as failed.
    ack_timeout_seconds integer NOT NULL DEFAULT 90 CHECK (ack_timeout_seconds BETWEEN 30 AND 600),
    -- How many times a failure the printer itself reported is retried on that printer (15 s, 45 s, ...) before the fallback.
    max_retries integer NOT NULL DEFAULT 2 CHECK (max_retries BETWEEN 0 AND 5),
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue_id, station)
);

-- ============================================================ tickets

ALTER TABLE public.order_ticket_events
  ADD COLUMN route_printer_id uuid REFERENCES public.printers(id) ON DELETE SET NULL,   -- set when the ticket was moved to the fallback printer
  ADD COLUMN retry_count integer NOT NULL DEFAULT 0,
  ADD COLUMN next_attempt_at timestamptz,                                               -- retry delay: not claimable before
  ADD COLUMN hold_until timestamptz,                                                    -- batching window: not claimable before
  ADD COLUMN batch_id uuid,                                                             -- tickets of one window print together
  ADD COLUMN failure_kind text,
  ADD COLUMN failed_at timestamptz,
  ADD COLUMN failed_device text,
  ADD COLUMN fallback_used boolean NOT NULL DEFAULT false,
  ADD COLUMN reprint_requested_at timestamptz;                                          -- a person asked: prints whatever the order's state

ALTER TABLE public.order_ticket_events ADD CONSTRAINT order_ticket_events_failure_kind_check
  CHECK (failure_kind IS NULL OR failure_kind IN ('printer_error', 'no_printer', 'no_ack'));
CREATE INDEX idx_order_ticket_events_batch ON public.order_ticket_events (batch_id) WHERE batch_id IS NOT NULL;
CREATE INDEX idx_order_ticket_events_open ON public.order_ticket_events (venue_id, ticket_type) WHERE status IN ('queued', 'claimed');

COMMENT ON COLUMN public.order_ticket_events.failure_kind IS
  'printer_error: the printer said it did not print (safe to retry). no_printer: no printer was online, nothing was sent (safe to retry). no_ack: sent, never confirmed (MAY have printed: never retried by itself).';

-- ============================================================ alerts

CREATE TABLE public.print_failures (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    ticket_id uuid NOT NULL REFERENCES public.order_ticket_events(id) ON DELETE CASCADE,
    order_id uuid NOT NULL,
    station text NOT NULL,
    printer_name text,
    kind text NOT NULL CHECK (kind IN ('printer_error', 'no_printer', 'no_ack')),
    reason text,
    table_number integer,
    order_code text,
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'handled', 'resolved')),
    created_at timestamptz NOT NULL DEFAULT now(),
    reprint_requested_at timestamptz,
    handled_by uuid,
    handled_at timestamptz,
    resolved_at timestamptz,
    resolved_how text CHECK (resolved_how IS NULL OR resolved_how IN ('printed', 'cancelled'))
);
CREATE UNIQUE INDEX print_failures_one_open ON public.print_failures (ticket_id) WHERE status = 'open';
CREATE INDEX print_failures_venue_day ON public.print_failures (venue_id, created_at);

ALTER TABLE public.print_station_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_failures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read print settings" ON public.print_station_settings FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read print failures" ON public.print_failures FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
REVOKE ALL ON TABLE public.print_station_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.print_failures FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.print_station_settings TO authenticated;
GRANT SELECT ON TABLE public.print_failures TO authenticated;
GRANT ALL ON TABLE public.print_station_settings TO service_role;
GRANT ALL ON TABLE public.print_failures TO service_role;

-- ============================================================ helpers

/** A station's settings, with the defaults for a station nobody has configured. */
CREATE FUNCTION public.print_station_cfg(_venue uuid, _station text) RETURNS public.print_station_settings
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  r public.print_station_settings;
BEGIN
  SELECT * INTO r FROM public.print_station_settings WHERE venue_id = _venue AND station = _station;
  IF NOT FOUND THEN
    r.venue_id := _venue;
    r.station := _station;
    r.batch_window_seconds := 0;
    r.fallback_printer_id := NULL;
    r.ack_timeout_seconds := 90;
    r.max_retries := 2;
  END IF;
  RETURN r;
END;
$$;

/** A printer is online when it asked for work within the last minute (its poll is every few seconds). */
CREATE FUNCTION public.print_printer_online(p public.printers) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(p.enabled AND p.last_seen_at > now() - interval '60 seconds', false);
$$;

/** The first number in a ticket's payload, as an integer (the table). */
CREATE FUNCTION public.print_payload_int(_payload jsonb, _key text) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE WHEN _payload ->> _key ~ '^[0-9]{1,6}$' THEN (_payload ->> _key)::integer END;
$$;

-- ============================================================ batching: a new ticket joins the open window

CREATE FUNCTION public.print_hold_new_ticket() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_window integer;
  v_open record;
BEGIN
  IF NEW.ticket_type NOT IN ('kitchen', 'bar') OR NEW.venue_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT batch_window_seconds INTO v_window FROM public.print_station_settings
   WHERE venue_id = NEW.venue_id AND station = NEW.ticket_type;
  IF COALESCE(v_window, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT batch_id, hold_until INTO v_open
    FROM public.order_ticket_events
   WHERE venue_id = NEW.venue_id AND ticket_type = NEW.ticket_type AND status = 'queued'
     AND batch_id IS NOT NULL AND hold_until > now()
   ORDER BY hold_until
   LIMIT 1;
  IF FOUND THEN
    NEW.batch_id := v_open.batch_id;
    NEW.hold_until := v_open.hold_until;
  ELSE
    NEW.batch_id := gen_random_uuid();
    NEW.hold_until := now() + make_interval(secs => v_window);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER zz_print_hold BEFORE INSERT ON public.order_ticket_events
  FOR EACH ROW EXECUTE FUNCTION public.print_hold_new_ticket();

-- ============================================================ tracking: what every status change means

CREATE FUNCTION public.print_track_ticket() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_internal boolean := COALESCE(current_setting('tirumi.print_internal', true), '') = 'on';
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  -- No claim, by a tablet or anything else, while the ticket waits for its batch window or out a retry delay:
  -- the claim simply loses, as it does against another printer.
  IF NEW.status = 'claimed' AND OLD.status IN ('queued', 'failed')
     AND ((OLD.hold_until IS NOT NULL AND OLD.hold_until > now())
          OR (OLD.next_attempt_at IS NOT NULL AND OLD.next_attempt_at > now())) THEN
    RETURN NULL;
  END IF;

  IF NEW.status = 'failed' THEN
    -- A failure reported by a printer or a tablet, or found by a baseline sweep: classify it here.
    -- Ours (print_sweep) sets failed_at itself and says what it found.
    IF NEW.failed_at IS NOT DISTINCT FROM OLD.failed_at THEN
      NEW.failure_kind := CASE
        WHEN OLD.status = 'claimed' AND COALESCE(NEW.last_error, '') ~* '(never confirmed|never reported back)' THEN 'no_ack'
        ELSE 'printer_error' END;
      NEW.failed_at := clock_timestamp();
      NEW.failed_device := OLD.claimed_by_device;
    END IF;
    NEW.next_attempt_at := NULL;
  ELSIF NEW.status = 'printed' THEN
    NEW.next_attempt_at := NULL;
    NEW.hold_until := NULL;
  ELSIF NEW.status = 'queued' AND OLD.status IN ('failed', 'printed', 'claimed') AND NOT v_internal THEN
    -- Somebody asked for it again (the Reprint button): it goes at once, to the station's own printer, and prints
    -- whatever the order's state is. The engine may retry and move it again if this one fails too.
    NEW.hold_until := NULL;
    NEW.next_attempt_at := NULL;
    NEW.retry_count := 0;
    NEW.route_printer_id := NULL;
    NEW.fallback_used := false;
    NEW.reprint_requested_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER zy_print_track BEFORE UPDATE ON public.order_ticket_events
  FOR EACH ROW EXECUTE FUNCTION public.print_track_ticket();

-- ============================================================ the failure engine: retry, then fallback, then alert

CREATE FUNCTION public.print_handle_failure(_ticket_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  t public.order_ticket_events;
  cfg public.print_station_settings;
  fb public.printers;
  v_failed_printer text;
  v_opened uuid;
  v_prev text := COALESCE(current_setting('tirumi.print_internal', true), '');
BEGIN
  SELECT * INTO t FROM public.order_ticket_events WHERE id = _ticket_id;
  IF NOT FOUND OR t.status <> 'failed' THEN
    RETURN 'none';
  END IF;
  PERFORM public.use_venue(t.venue_id);
  PERFORM set_config('tirumi.print_internal', 'on', true);
  cfg := public.print_station_cfg(t.venue_id, t.ticket_type);
  v_failed_printer := CASE WHEN t.failed_device LIKE 'cloud:%' THEN substr(t.failed_device, 7) END;

  -- 1. The printer said "not printed": try again on the same printer, with a growing delay.
  IF t.failure_kind = 'printer_error' AND t.retry_count < cfg.max_retries THEN
    UPDATE public.order_ticket_events
       SET status = 'queued', retry_count = retry_count + 1,
           next_attempt_at = now() + make_interval(secs => 15 * power(3, retry_count)),
           claimed_by_device = NULL, claimed_at = NULL, updated_at = now()
     WHERE id = t.id;
    PERFORM set_config('tirumi.print_internal', v_prev, true);
    RETURN 'retry';
  END IF;

  -- 2. Nothing reached paper and nothing may have: the station's fallback printer, if it is there.
  IF t.failure_kind IN ('printer_error', 'no_printer') AND NOT t.fallback_used AND cfg.fallback_printer_id IS NOT NULL THEN
    SELECT * INTO fb FROM public.printers
     WHERE id = cfg.fallback_printer_id AND venue_id = t.venue_id AND enabled;
    IF FOUND AND public.print_printer_online(fb) AND fb.name IS DISTINCT FROM v_failed_printer THEN
      UPDATE public.order_ticket_events
         SET status = 'queued', route_printer_id = fb.id, fallback_used = true, retry_count = 0,
             next_attempt_at = NULL, claimed_by_device = NULL, claimed_at = NULL, updated_at = now()
       WHERE id = t.id;
      PERFORM public.write_audit('ticket.print_rerouted', 'order', t.order_id, NULL,
        jsonb_build_object('ticket_id', t.id, 'station', t.ticket_type, 'to_printer', fb.name, 'was', v_failed_printer, 'kind', t.failure_kind),
        t.last_error, 'print watchdog');
      PERFORM set_config('tirumi.print_internal', v_prev, true);
      RETURN 'fallback';
    END IF;
  END IF;

  -- 3. A person has to look: one open alert per ticket, kept until it prints or somebody handles it.
  INSERT INTO public.print_failures(venue_id, ticket_id, order_id, station, printer_name, kind, reason, table_number, order_code)
  VALUES (t.venue_id, t.id, t.order_id, t.ticket_type, v_failed_printer, t.failure_kind, t.last_error,
          public.print_payload_int(t.payload, 'table_number'), t.payload ->> 'order_code')
  ON CONFLICT (ticket_id) WHERE status = 'open'
  DO UPDATE SET kind = EXCLUDED.kind, reason = EXCLUDED.reason, printer_name = EXCLUDED.printer_name, reprint_requested_at = NULL
  RETURNING id INTO v_opened;

  PERFORM public.write_audit('ticket.print_failed', 'order', t.order_id, NULL,
    jsonb_build_object('ticket_id', t.id, 'station', t.ticket_type, 'printer', v_failed_printer, 'kind', t.failure_kind,
                       'retries', t.retry_count, 'fallback_tried', t.fallback_used),
    t.last_error, 'print watchdog');
  PERFORM public.emit_event('print.failed', 'order', t.order_id,
    jsonb_build_object('ticket_id', t.id, 'station', t.ticket_type, 'kind', t.failure_kind, 'printer', v_failed_printer,
                       'table_number', public.print_payload_int(t.payload, 'table_number'), 'order_code', t.payload ->> 'order_code'));
  PERFORM set_config('tirumi.print_internal', v_prev, true);
  RETURN 'alert';
END;
$$;

CREATE FUNCTION public.print_after_ticket() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_resolved integer := 0;
BEGIN
  IF NEW.status = 'failed' THEN
    PERFORM public.print_handle_failure(NEW.id);
  ELSIF NEW.status IN ('printed', 'cancelled') THEN
    UPDATE public.print_failures
       SET status = 'resolved', resolved_at = now(), resolved_how = CASE WHEN NEW.status = 'printed' THEN 'printed' ELSE 'cancelled' END
     WHERE ticket_id = NEW.id AND status = 'open';
    GET DIAGNOSTICS v_resolved = ROW_COUNT;
    IF v_resolved > 0 AND NEW.status = 'printed' THEN
      PERFORM public.use_venue(NEW.venue_id);
      PERFORM public.write_audit('ticket.print_recovered', 'order', NEW.order_id, NULL,
        jsonb_build_object('ticket_id', NEW.id, 'station', NEW.ticket_type, 'fallback', NEW.fallback_used), NULL, 'print watchdog');
      PERFORM public.emit_event('print.recovered', 'order', NEW.order_id,
        jsonb_build_object('ticket_id', NEW.id, 'station', NEW.ticket_type, 'fallback', NEW.fallback_used));
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER zz_print_after AFTER UPDATE OF status ON public.order_ticket_events
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.print_after_ticket();

-- ============================================================ detection: what nobody reported

/** The seconds a station waits for a printer's confirmation. */
CREATE FUNCTION public.print_ack_timeout(_venue uuid, _type text) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT ack_timeout_seconds FROM public.print_station_settings WHERE venue_id = _venue AND station = _type), 90);
$$;

CREATE FUNCTION public.print_sweep_venue(_venue uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  n_released integer := 0;
  n_ack integer := 0;
  n_none integer := 0;
  n_old integer := 0;
  v_prev text := COALESCE(current_setting('tirumi.print_internal', true), '');
BEGIN
  PERFORM public.use_venue(_venue);
  PERFORM set_config('tirumi.print_internal', 'on', true);

  -- A batching window or a retry delay that has run out is written down (and the row changes), so that a tablet
  -- that tried and lost the claim while the ticket was held sees a new ticket and tries again.
  UPDATE public.order_ticket_events
     SET hold_until = NULL, next_attempt_at = NULL, updated_at = now()
   WHERE venue_id = _venue AND status = 'queued'
     AND ((hold_until IS NOT NULL AND hold_until <= now()) OR (next_attempt_at IS NOT NULL AND next_attempt_at <= now()));
  GET DIAGNOSTICS n_released = ROW_COUNT;

  -- Taken by a printer or a tablet and never confirmed in time: it may or may not have printed.
  UPDATE public.order_ticket_events t
     SET status = 'failed', failure_kind = 'no_ack', failed_at = clock_timestamp(), failed_device = t.claimed_by_device,
         last_error = format('The ticket was sent but not confirmed within %s seconds. It may have printed: look at the printer before you reprint.',
                             public.print_ack_timeout(t.venue_id, t.ticket_type)),
         updated_at = now()
   WHERE t.venue_id = _venue AND t.status = 'claimed'
     AND t.claimed_at < now() - make_interval(secs => public.print_ack_timeout(t.venue_id, t.ticket_type));
  GET DIAGNOSTICS n_ack = ROW_COUNT;

  -- Waiting for a printer that is not there: every enabled printer for the ticket is silent. Nothing was sent.
  UPDATE public.order_ticket_events t
     SET status = 'failed', failure_kind = 'no_printer', failed_at = clock_timestamp(), failed_device = NULL,
         last_error = 'No printer for this station is online, so the ticket was not sent.',
         updated_at = now()
   WHERE t.venue_id = _venue AND t.status = 'queued' AND t.ticket_type IN ('kitchen', 'bar')
     AND greatest(t.updated_at, COALESCE(t.hold_until, t.updated_at), COALESCE(t.next_attempt_at, t.updated_at))
         < now() - make_interval(secs => public.print_ack_timeout(t.venue_id, t.ticket_type))
     AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = t.order_id AND (o.status IN ('pending', 'confirmed', 'preparing') OR t.reprint_requested_at IS NOT NULL))
     AND EXISTS (SELECT 1 FROM public.printers p
                  WHERE p.venue_id = t.venue_id AND p.enabled
                    AND CASE WHEN t.route_printer_id IS NOT NULL THEN p.id = t.route_printer_id
                             ELSE p.station = 'all' OR p.station = t.ticket_type END)
     AND NOT EXISTS (SELECT 1 FROM public.printers p
                      WHERE p.venue_id = t.venue_id AND public.print_printer_online(p)
                        AND CASE WHEN t.route_printer_id IS NOT NULL THEN p.id = t.route_printer_id
                                 ELSE p.station = 'all' OR p.station = t.ticket_type END);
  GET DIAGNOSTICS n_none = ROW_COUNT;

  -- A backstop: whatever the reason, a ticket nobody picked up in five times the wait is not left to age out.
  UPDATE public.order_ticket_events t
     SET status = 'failed', failure_kind = 'no_printer', failed_at = clock_timestamp(), failed_device = NULL,
         last_error = 'Nothing picked this ticket up.',
         updated_at = now()
   WHERE t.venue_id = _venue AND t.status = 'queued' AND t.ticket_type IN ('kitchen', 'bar')
     AND greatest(t.updated_at, COALESCE(t.hold_until, t.updated_at), COALESCE(t.next_attempt_at, t.updated_at))
         < now() - make_interval(secs => 5 * public.print_ack_timeout(t.venue_id, t.ticket_type))
     AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = t.order_id AND (o.status IN ('pending', 'confirmed', 'preparing') OR t.reprint_requested_at IS NOT NULL));
  GET DIAGNOSTICS n_old = ROW_COUNT;

  PERFORM set_config('tirumi.print_internal', v_prev, true);
  RETURN jsonb_build_object('released', n_released, 'unconfirmed', n_ack, 'no_printer', n_none, 'unclaimed', n_old);
END;
$$;

/** Run the sweep for one restaurant (staff of it) or for all of them (the scheduler and the service role). */
CREATE FUNCTION public.print_sweep(_venue uuid DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v record;
  v_out jsonb := '[]'::jsonb;
BEGIN
  IF _venue IS NULL THEN
    IF NOT public.is_owner_or_scheduler() THEN
      RAISE EXCEPTION 'Only the scheduler can sweep every restaurant' USING ERRCODE = 'insufficient_privilege';
    END IF;
    FOR v IN SELECT DISTINCT venue_id FROM public.order_ticket_events WHERE status IN ('queued', 'claimed') LOOP
      v_out := v_out || jsonb_build_array(public.print_sweep_venue(v.venue_id) || jsonb_build_object('venue_id', v.venue_id));
    END LOOP;
    RETURN v_out;
  END IF;
  IF NOT (public.is_owner_or_scheduler() OR public.can_staff(_venue)) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN public.print_sweep_venue(_venue);
END;
$$;

-- ============================================================ the network printer's side (the cloudprnt edge function)

/** A ticket this printer may be given now: its own station's, or one moved to it; not held; not waiting out a retry. */
CREATE FUNCTION public.print_next_ticket(_printer_id uuid, _only_ticket uuid DEFAULT NULL) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT t.id
    FROM public.printers p
    JOIN public.order_ticket_events t ON t.venue_id = p.venue_id
    JOIN public.orders o ON o.id = t.order_id
   WHERE p.id = _printer_id AND p.enabled
     AND t.status = 'queued'
     AND (_only_ticket IS NULL OR t.id = _only_ticket)
     AND ((t.route_printer_id IS NULL AND t.ticket_type = ANY (public.printer_ticket_types(p.station))) OR t.route_printer_id = p.id)
     AND (t.hold_until IS NULL OR t.hold_until <= now())
     AND (t.next_attempt_at IS NULL OR t.next_attempt_at <= now())
     -- A new printer does not print the restaurant's history; a person's reprint always prints.
     AND (t.reprint_requested_at IS NOT NULL
          OR (t.updated_at > now() - interval '60 minutes' AND o.status IN ('pending', 'confirmed', 'preparing')))
   ORDER BY t.updated_at ASC, t.created_at ASC
   LIMIT 1;
$$;

/** A printer that was silent has come back: tickets it never received are sent again (they cannot print twice). */
CREATE FUNCTION public.print_printer_back(_printer_id uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  p public.printers;
  n integer := 0;
  v_prev text := COALESCE(current_setting('tirumi.print_internal', true), '');
BEGIN
  SELECT * INTO p FROM public.printers WHERE id = _printer_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  PERFORM public.use_venue(p.venue_id);
  PERFORM set_config('tirumi.print_internal', 'on', true);
  UPDATE public.order_ticket_events t
     SET status = 'queued', retry_count = 0, next_attempt_at = NULL, claimed_by_device = NULL, claimed_at = NULL, updated_at = now()
   WHERE t.venue_id = p.venue_id AND t.status = 'failed' AND t.failure_kind = 'no_printer'
     AND t.failed_at > now() - interval '20 minutes'
     AND ((t.route_printer_id IS NULL AND t.ticket_type = ANY (public.printer_ticket_types(p.station))) OR t.route_printer_id = p.id)
     AND EXISTS (SELECT 1 FROM public.print_failures f WHERE f.ticket_id = t.id AND f.status = 'open')
     AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = t.order_id AND o.status IN ('pending', 'confirmed', 'preparing'));
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN
    PERFORM public.write_audit('print.printer_back', 'printer', p.id, NULL,
      jsonb_build_object('printer', p.name, 'tickets_sent_again', n), NULL, 'print watchdog');
  END IF;
  PERFORM set_config('tirumi.print_internal', v_prev, true);
  RETURN n;
END;
$$;

CREATE FUNCTION public.print_checkin(_token text, _protocol text DEFAULT NULL, _mac text DEFAULT NULL, _status text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_printer public.printers;
  v_was_online boolean;
BEGIN
  IF _token IS NULL OR length(_token) < 32 THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_printer FROM public.printers WHERE poll_token = _token AND enabled;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  PERFORM public.use_venue(v_printer.venue_id);
  v_was_online := public.print_printer_online(v_printer);

  UPDATE public.printers
     SET last_seen_at = now(),
         protocol = COALESCE(CASE WHEN _protocol IN ('star_cloudprnt', 'epson_sdp') THEN _protocol END, protocol),
         device_mac = COALESCE(nullif(left(btrim(coalesce(_mac, '')), 40), ''), device_mac),
         last_status = COALESCE(nullif(left(btrim(coalesce(_status, '')), 120), ''), last_status)
   WHERE id = v_printer.id
  RETURNING * INTO v_printer;

  -- Every poll is also a look at the restaurant's whole queue: a dead printer cannot report itself, a live one can.
  PERFORM public.print_sweep_venue(v_printer.venue_id);
  IF NOT v_was_online THEN
    PERFORM public.print_printer_back(v_printer.id);
  END IF;

  RETURN jsonb_build_object(
    'id', v_printer.id,
    'name', v_printer.name,
    'station', v_printer.station,
    'paper_width', v_printer.paper_width,
    'plain_text', v_printer.plain_text,
    'device', left('cloud:' || v_printer.name, 80),
    'next_ticket_id', public.print_next_ticket(v_printer.id),
    'test_pending', v_printer.test_requested_at IS NOT NULL
      AND (v_printer.last_test_printed_at IS NULL OR v_printer.last_test_printed_at < v_printer.test_requested_at)
  );
END;
$$;

/** Claim the next ticket for this printer, with every other ticket of its batching window (they print as one). */
CREATE FUNCTION public.print_claim(_token text, _ticket_id uuid DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_printer public.printers;
  v_device text;
  v_lead uuid;
  v_batch uuid;
  v_rows jsonb;
BEGIN
  SELECT * INTO v_printer FROM public.printers WHERE poll_token = _token AND enabled;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  PERFORM public.use_venue(v_printer.venue_id);
  v_device := left('cloud:' || v_printer.name, 80);

  v_lead := public.print_next_ticket(v_printer.id, _ticket_id);
  IF v_lead IS NOT NULL THEN
    SELECT batch_id INTO v_batch FROM public.order_ticket_events WHERE id = v_lead;
    WITH claimed AS (
      UPDATE public.order_ticket_events
         SET status = 'claimed', claimed_by_device = v_device, claimed_at = now(),
             attempts = attempts + 1, last_error = NULL, updated_at = now()
       WHERE venue_id = v_printer.venue_id AND status = 'queued'
         AND (id = v_lead OR (v_batch IS NOT NULL AND batch_id = v_batch AND ticket_type = (SELECT ticket_type FROM public.order_ticket_events WHERE id = v_lead)
                              AND route_printer_id IS NOT DISTINCT FROM (SELECT route_printer_id FROM public.order_ticket_events WHERE id = v_lead)))
      RETURNING id, order_id, ticket_type, original_printed_at, attempts, created_at
    )
    SELECT jsonb_agg(jsonb_build_object('ticket_id', id, 'order_id', order_id, 'ticket_type', ticket_type,
                                        'original_printed_at', original_printed_at, 'attempts', attempts)
                     ORDER BY (id = v_lead) DESC, created_at, id)
      INTO v_rows FROM claimed;
  ELSIF _ticket_id IS NOT NULL THEN
    -- The printer asking again for the job it already has (a retried GET after a dropped connection) gets the same job back.
    SELECT jsonb_agg(jsonb_build_object('ticket_id', t.id, 'order_id', t.order_id, 'ticket_type', t.ticket_type,
                                        'original_printed_at', t.original_printed_at, 'attempts', t.attempts)
                     ORDER BY (t.id = _ticket_id) DESC, t.created_at, t.id)
      INTO v_rows
      FROM public.order_ticket_events t
     WHERE t.venue_id = v_printer.venue_id AND t.status = 'claimed' AND t.claimed_by_device = v_device
       AND (t.id = _ticket_id OR (t.batch_id IS NOT NULL AND t.batch_id = (SELECT batch_id FROM public.order_ticket_events WHERE id = _ticket_id)));
  END IF;

  IF v_rows IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN (v_rows -> 0) || jsonb_build_object('paper_width', v_printer.paper_width, 'plain_text', v_printer.plain_text, 'batch', v_rows);
END;
$$;

/** The printer's answer for the job it was given (all of a batch's tickets are one job). */
CREATE FUNCTION public.print_report(_token text, _ticket_id uuid, _ok boolean, _error text DEFAULT NULL) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_printer public.printers;
  v_device text;
  v_lead uuid;
  v_batch uuid;
BEGIN
  SELECT * INTO v_printer FROM public.printers WHERE poll_token = _token;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  PERFORM public.use_venue(v_printer.venue_id);
  v_device := left('cloud:' || v_printer.name, 80);

  SELECT id, batch_id INTO v_lead, v_batch
    FROM public.order_ticket_events
   WHERE claimed_by_device = v_device AND venue_id = v_printer.venue_id AND status = 'claimed'
     AND (_ticket_id IS NULL OR id = _ticket_id)
   ORDER BY claimed_at ASC
   LIMIT 1;
  IF v_lead IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.order_ticket_events
     SET status = CASE WHEN _ok THEN 'printed' ELSE 'failed' END,
         printed_at = CASE WHEN _ok THEN now() ELSE NULL END,
         print_verified = CASE WHEN _ok THEN true ELSE NULL END,
         last_error = CASE WHEN _ok THEN NULL ELSE left(coalesce(nullif(btrim(_error), ''), 'The printer reported a problem'), 300) END,
         updated_at = now()
   WHERE venue_id = v_printer.venue_id AND claimed_by_device = v_device AND status = 'claimed'
     AND (id = v_lead OR (v_batch IS NOT NULL AND batch_id = v_batch));

  UPDATE public.printers
     SET last_error = CASE WHEN _ok THEN NULL ELSE left(coalesce(_error, 'print failed'), 300) END, updated_at = now()
   WHERE id = v_printer.id;
  RETURN v_lead;
END;
$$;

-- ============================================================ the screens

CREATE FUNCTION public.print_state() RETURNS jsonb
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

/** Reprint a ticket, once. The same key answers the same; a ticket already on its way is not queued a second time. */
CREATE FUNCTION public.print_reprint(_ticket_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  t public.order_ticket_events;
  v_replay jsonb;
  v_result jsonb;
  v_previous timestamptz;
BEGIN
  SELECT venue_id INTO v_venue FROM public.order_ticket_events WHERE id = _ticket_id;
  IF v_venue IS NULL THEN
    RAISE EXCEPTION 'Ticket not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  v_replay := public.idem_begin('print_reprint', _idempotency_key, jsonb_build_object('ticket', _ticket_id));
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  SELECT * INTO t FROM public.order_ticket_events WHERE id = _ticket_id FOR UPDATE;
  IF t.status IN ('queued', 'claimed') THEN
    -- On its way already: asking again must not print it a second time.
    v_result := jsonb_build_object('requeued', false, 'state', t.status, 'already_in_progress', true);
  ELSIF t.status = 'cancelled' THEN
    v_result := jsonb_build_object('requeued', false, 'state', 'cancelled');
  ELSE
    v_previous := t.printed_at;
    UPDATE public.order_ticket_events
       SET status = 'queued', original_printed_at = COALESCE(original_printed_at, printed_at), printed_at = NULL, print_verified = NULL,
           claimed_by_device = NULL, claimed_at = NULL, updated_at = now()
     WHERE id = t.id;   -- the tracking trigger clears the route, the hold and the retries: a person asked
    UPDATE public.print_failures SET reprint_requested_at = now() WHERE ticket_id = t.id AND status = 'open';
    PERFORM public.write_audit('ticket.reprint_requested', 'order', t.order_id, NULL,
      jsonb_build_object('ticket_id', t.id, 'ticket_type', t.ticket_type, 'previous_status', t.status, 'previous_printed_at', v_previous));
    PERFORM public.emit_event('print.reprinted', 'order', t.order_id,
      jsonb_build_object('ticket_id', t.id, 'station', t.ticket_type, 'previous_status', t.status), _idempotency_key);
    v_result := jsonb_build_object('requeued', true, 'state', 'queued', 'previous_printed_at', v_previous);
  END IF;
  PERFORM public.idem_finish('print_reprint', _idempotency_key, v_result);
  RETURN v_result;
END;
$$;

/** "Mark handled": somebody dealt with it (cooked from the screen, wrote it down). The ticket itself is left as it is. */
CREATE FUNCTION public.print_failure_handle(_failure_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  f public.print_failures;
  v_replay jsonb;
  v_result jsonb;
BEGIN
  SELECT * INTO f FROM public.print_failures WHERE id = _failure_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Alert not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(f.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(f.venue_id);
  v_replay := public.idem_begin('print_failure_handle', _idempotency_key, jsonb_build_object('failure', _failure_id));
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  IF f.status = 'open' THEN
    UPDATE public.print_failures SET status = 'handled', handled_by = auth.uid(), handled_at = now() WHERE id = f.id;
    PERFORM public.write_audit('print.failure_handled', 'order', f.order_id, NULL,
      jsonb_build_object('ticket_id', f.ticket_id, 'station', f.station, 'kind', f.kind));
    v_result := jsonb_build_object('handled', true, 'state', 'handled');
  ELSE
    v_result := jsonb_build_object('handled', false, 'state', f.status);
  END IF;
  PERFORM public.idem_finish('print_failure_handle', _idempotency_key, v_result);
  RETURN v_result;
END;
$$;

/** Admin: one station's batching window, fallback printer, confirmation wait and retries. */
CREATE FUNCTION public.print_save_station(_station text, _settings jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_replay jsonb;
  v_before public.print_station_settings;
  v_new public.print_station_settings;
  v_fb uuid;
  v_result jsonb;
BEGIN
  IF v_venue IS NULL OR NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only an admin can change print settings' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _station NOT IN ('kitchen', 'bar') THEN
    RAISE EXCEPTION 'Unknown station' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_typeof(_settings) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Settings must be an object' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_replay := public.idem_begin('print_save_station', _idempotency_key, jsonb_build_object('station', _station, 'settings', _settings));
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  v_before := public.print_station_cfg(v_venue, _station);
  v_new := v_before;
  IF _settings ? 'batch_window_seconds' THEN v_new.batch_window_seconds := (_settings ->> 'batch_window_seconds')::integer; END IF;
  IF _settings ? 'ack_timeout_seconds' THEN v_new.ack_timeout_seconds := (_settings ->> 'ack_timeout_seconds')::integer; END IF;
  IF _settings ? 'max_retries' THEN v_new.max_retries := (_settings ->> 'max_retries')::integer; END IF;
  IF _settings ? 'fallback_printer_id' THEN
    v_fb := nullif(_settings ->> 'fallback_printer_id', '')::uuid;
    IF v_fb IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.printers WHERE id = v_fb AND venue_id = v_venue) THEN
      RAISE EXCEPTION 'That printer is not one of this restaurant''s' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_new.fallback_printer_id := v_fb;
  END IF;

  IF v_new.batch_window_seconds NOT BETWEEN 0 AND 60 THEN
    RAISE EXCEPTION 'The batching window is 0 to 60 seconds' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_new.ack_timeout_seconds NOT BETWEEN 30 AND 600 THEN
    RAISE EXCEPTION 'The confirmation wait is 30 to 600 seconds' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_new.max_retries NOT BETWEEN 0 AND 5 THEN
    RAISE EXCEPTION 'Retries are 0 to 5' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  INSERT INTO public.print_station_settings(venue_id, station, batch_window_seconds, fallback_printer_id, ack_timeout_seconds, max_retries, updated_by)
  VALUES (v_venue, _station, v_new.batch_window_seconds, v_new.fallback_printer_id, v_new.ack_timeout_seconds, v_new.max_retries, auth.uid())
  ON CONFLICT (venue_id, station) DO UPDATE
     SET batch_window_seconds = EXCLUDED.batch_window_seconds, fallback_printer_id = EXCLUDED.fallback_printer_id,
         ack_timeout_seconds = EXCLUDED.ack_timeout_seconds, max_retries = EXCLUDED.max_retries,
         updated_by = EXCLUDED.updated_by, updated_at = now();

  PERFORM public.write_audit('print.settings_changed', 'venue', v_venue,
    jsonb_build_object('station', _station, 'batch_window_seconds', v_before.batch_window_seconds, 'fallback_printer_id', v_before.fallback_printer_id,
                       'ack_timeout_seconds', v_before.ack_timeout_seconds, 'max_retries', v_before.max_retries),
    jsonb_build_object('station', _station, 'batch_window_seconds', v_new.batch_window_seconds, 'fallback_printer_id', v_new.fallback_printer_id,
                       'ack_timeout_seconds', v_new.ack_timeout_seconds, 'max_retries', v_new.max_retries));
  v_result := jsonb_build_object('station', _station, 'batch_window_seconds', v_new.batch_window_seconds, 'fallback_printer_id', v_new.fallback_printer_id,
                                 'ack_timeout_seconds', v_new.ack_timeout_seconds, 'max_retries', v_new.max_retries);
  PERFORM public.idem_finish('print_save_station', _idempotency_key, v_result);
  RETURN v_result;
END;
$$;

-- ============================================================ lock-screen alert for a failed ticket (the existing notify-staff function)

CREATE FUNCTION public.print_failure_push() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
BEGIN
  IF to_regnamespace('net') IS NULL THEN
    RETURN NEW;
  END IF;
  BEGIN
    EXECUTE 'SELECT net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := $4)'
      USING public.staff_push_url(),
            jsonb_build_object('table', 'print_failures', 'id', NEW.id),
            '{"Content-Type": "application/json"}'::jsonb,
            5000;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'lock-screen alert not queued for the failed ticket %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$_$;

CREATE TRIGGER print_failure_push AFTER INSERT ON public.print_failures
  FOR EACH ROW EXECUTE FUNCTION public.print_failure_push();

-- ============================================================ schedule + grants

CREATE FUNCTION public.run_scheduled_print() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_out jsonb;
BEGIN
  PERFORM set_config('tirumi.scheduled_job', 'on', true);
  v_out := public.print_sweep(NULL);
  PERFORM set_config('tirumi.scheduled_job', '', true);
  RETURN v_out;
END;
$$;

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      EXECUTE $q$SELECT cron.schedule('tirumi-print-sweep', '* * * * *', 'SELECT public.run_scheduled_print()')$q$;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron is installed but tirumi-print-sweep could not be scheduled (%)', SQLERRM;
    END;
  ELSE
    RAISE NOTICE 'pg_cron is not available: run public.run_scheduled_print() every minute from another scheduler';
  END IF;
END $cron$;

DO $grants$
DECLARE
  f text;
BEGIN
  -- Internal: the engine, the sweep of one restaurant, and what the printers' edge function calls (the poll token is its credential).
  FOREACH f IN ARRAY ARRAY[
    'print_station_cfg(uuid, text)', 'print_printer_online(public.printers)', 'print_payload_int(jsonb, text)',
    'print_hold_new_ticket()', 'print_track_ticket()', 'print_handle_failure(uuid)', 'print_after_ticket()',
    'print_ack_timeout(uuid, text)', 'print_sweep_venue(uuid)', 'print_next_ticket(uuid, uuid)', 'print_printer_back(uuid)',
    'print_checkin(text, text, text, text)', 'print_claim(text, uuid)', 'print_report(text, uuid, boolean, text)',
    'print_failure_push()', 'run_scheduled_print()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  -- Staff and admins (the permission is checked inside).
  FOREACH f IN ARRAY ARRAY[
    'print_sweep(uuid)', 'print_state()', 'print_reprint(uuid, text)', 'print_failure_handle(uuid, text)', 'print_save_station(text, jsonb, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $grants$;
