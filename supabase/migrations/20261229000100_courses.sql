-- Round 7 (i7/courses): courses, with hold and fire, for the kitchen.
--
-- A venue has an ordered list of up to six courses (by default Drinks, sent at once; Starters; Mains;
-- Desserts). Each category has a default course and each dish may override it. Every order line keeps the
-- course it was placed in (a snapshot, like its price). The first course of a table, and anything in a course
-- marked "at once", goes to the kitchen; later courses are HELD: the kitchen sees them as "Wait" and cannot
-- start them, the kitchen ticket leaves them off. They are FIRED by a waiter ("Fire mains", phone or till) or
-- by the venue's setting: off / when the previous course is ready / N minutes after it was sent. Firing is
-- idempotent, writes 'course.fired' and prints the course's kitchen ticket then, headed with its name.
--
-- Feature switch 'courses' (off by default). Off, no line gets a course: no trigger below changes a row
-- (every one of them returns at once for a line or an order with no course), tickets are byte for byte as
-- before (supabase/tests/i7-courses.test.ts proves it).
--
-- Only the KITCHEN is coursed. Bar lines are never held, and the bar ticket is never touched. A combo placed
-- at the bar keeps its kitchen part with it (the line is not held); a combo placed in the kitchen holds with
-- its line.
--
-- How a fired course prints without being lost or printed twice (order_ticket_events keeps ONE ticket per
-- order and station, and claim_ticket_print, frozen, claims by order and station):
--   * the kitchen ticket's payload gains a 'course' block: the ids of the lines this paper carries
--     ('lines'), the course names for its heading and the courses still held. Both renderers (the kitchen
--     tablet, src/pages/KitchenDisplay.tsx, and the network printer, supabase/functions/_shared/cloud-print.ts)
--     print exactly those lines, read from the ticket AFTER they claimed it;
--   * a claimed ticket's lines never change (a fire leaves a claimed ticket alone);
--   * when a ticket is reported printed, its lines are marked printed (order_items.course_printed_at) and, if
--     a course was fired meanwhile, the same ticket goes back to the queue with the fired lines only;
--   * a fire re-queues a printed ticket with the lines nobody has printed yet, through the print-safety path
--     (status 'queued', tirumi.print_internal so it is not counted as a person's reprint): retries, the
--     fallback printer and the alert apply to it like to any ticket. A queued or failed ticket just gets the
--     new lines added, so starters and mains that were never printed come out on one paper.
--
-- Nothing of another workstream is replaced except, from their latest definitions with one addition each:
--   feature_switches()        20261228000100_delivery_intake.sql   + ('courses', false, 27)
--   connector_event_types()   20261224000100_print_safety.sql      + 'course.fired'
-- and two CHECKs widened (venue_features.feature + 'courses' after delivery's 'delivery', domain_events.type + 'course.fired').
-- staff_place_order, guest_place_order, price_order_lines, enqueue_order_ticket and claim_ticket_print are
-- untouched: the course is set by a trigger on order_items, the waiter's choice of course reaches it through
-- staff_place_order_courses(), a thin wrapper that calls staff_place_order.

-- ============================================================ the switch and the event

ALTER TABLE public.venue_features DROP CONSTRAINT venue_features_feature_check;
ALTER TABLE public.venue_features ADD CONSTRAINT venue_features_feature_check CHECK (feature IN (
  'modifiers', 'waiter_ordering', 'shared_cart', 'crm', 'crm.whatsapp', 'crm.viber', 'crm.email',
  'loyalty', 'discount_codes', 'dayparts', 'stock_86', 'till', 'card_tips', 'connector.pos_api',
  'fiscal.hr', 'fiscal.rs_esir', 'fiscal.ba_srp_ofs', 'fiscal.ba_fbih_tring', 'pickup', 'delivery', 'courses'));

-- 20261228000100_delivery_intake.sql's list (the latest), plus 'courses' after 'delivery'.
CREATE OR REPLACE FUNCTION public.feature_switches() RETURNS TABLE(feature text, default_on boolean, sort_order integer)
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT * FROM (VALUES
    ('waiter_ordering', true, 10),
    ('shared_cart', true, 20),
    ('pickup', false, 25),
    ('delivery', false, 26),
    ('courses', false, 27),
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
  'print.failed', 'print.reprinted', 'print.recovered',
  'course.fired'));

-- 20261224000100_print_safety.sql's list, plus 'course.fired' at the end (f-connectors.test.ts keeps the two lists equal).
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
               'print.failed', 'print.reprinted', 'print.recovered',
               'course.fired'];
$$;

-- ============================================================ tables

CREATE TABLE public.venue_courses (
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    course smallint NOT NULL CHECK (course BETWEEN 1 AND 6),
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40),
    name_bs text CHECK (name_bs IS NULL OR char_length(name_bs) <= 40),
    name_ar text CHECK (name_ar IS NULL OR char_length(name_ar) <= 40),
    -- Sent with the order, never held (drinks, bread, a dish the guest wants with everything).
    fire_at_once boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue_id, course)
);
COMMENT ON TABLE public.venue_courses IS 'A venue''s courses in order (1 = first). No rows: the default list (courses_of()). Written by admin_save_courses only.';

CREATE TABLE public.course_settings (
    venue_id uuid NOT NULL DEFAULT public.current_venue() PRIMARY KEY REFERENCES public.venues(id) ON DELETE CASCADE,
    -- off: only a waiter fires. ready: the next course fires when the previous one is ready. minutes: N minutes after it was sent.
    auto_fire text NOT NULL DEFAULT 'off' CHECK (auto_fire IN ('off', 'ready', 'minutes')),
    auto_fire_minutes integer NOT NULL DEFAULT 15 CHECK (auto_fire_minutes BETWEEN 1 AND 120),
    -- The course of a kitchen dish whose category and dish say nothing.
    default_course smallint NOT NULL DEFAULT 3 CHECK (default_course BETWEEN 1 AND 6),
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.categories ADD COLUMN course smallint CHECK (course IS NULL OR course BETWEEN 1 AND 6);
ALTER TABLE public.menu_items ADD COLUMN course smallint CHECK (course IS NULL OR course BETWEEN 1 AND 6);
COMMENT ON COLUMN public.categories.course IS 'The course of this category''s dishes (venue_courses.course). NULL: the venue''s default course.';
COMMENT ON COLUMN public.menu_items.course IS 'This dish''s course when it differs from its category''s. NULL: the category''s.';

ALTER TABLE public.order_items
  ADD COLUMN course smallint CHECK (course IS NULL OR course BETWEEN 1 AND 6),
  ADD COLUMN course_held boolean,
  ADD COLUMN course_fired_at timestamptz,
  ADD COLUMN course_printed_at timestamptz;
COMMENT ON COLUMN public.order_items.course IS 'The course this line was placed in (snapshot). NULL: courses were off.';
COMMENT ON COLUMN public.order_items.course_held IS 'true: waits for its course to be fired. NULL: not decided yet (decided when the order reaches the kitchen). Kitchen lines only.';
COMMENT ON COLUMN public.order_items.course_printed_at IS 'When a kitchen ticket carrying this line was reported printed (courses on).';
CREATE INDEX idx_order_items_course_held ON public.order_items (order_id) WHERE course_held;

-- One row per course that reached the kitchen at a table: sent with an order, or fired.
CREATE TABLE public.course_fires (
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    check_id uuid NOT NULL REFERENCES public.table_sessions(id) ON DELETE CASCADE,
    course smallint NOT NULL CHECK (course BETWEEN 1 AND 6),
    fired_at timestamptz NOT NULL DEFAULT now(),
    how text NOT NULL CHECK (how IN ('sent', 'waiter', 'till', 'auto_ready', 'auto_minutes')),
    fired_by uuid,
    PRIMARY KEY (check_id, course)
);
CREATE INDEX idx_course_fires_venue ON public.course_fires (venue_id, fired_at);

ALTER TABLE public.venue_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_fires ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read courses" ON public.venue_courses FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read course settings" ON public.course_settings FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read course fires" ON public.course_fires FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
REVOKE ALL ON TABLE public.venue_courses FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.course_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.course_fires FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.venue_courses TO authenticated;
GRANT SELECT ON TABLE public.course_settings TO authenticated;
GRANT SELECT ON TABLE public.course_fires TO authenticated;
GRANT ALL ON TABLE public.venue_courses TO service_role;
GRANT ALL ON TABLE public.course_settings TO service_role;
GRANT ALL ON TABLE public.course_fires TO service_role;

-- ============================================================ reading the list

/** The venue's courses in order; the default list when it has none. */
CREATE FUNCTION public.courses_of(_venue uuid)
    RETURNS TABLE(course smallint, name text, name_bs text, name_ar text, fire_at_once boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT c.course, c.name, c.name_bs, c.name_ar, c.fire_at_once
    FROM public.venue_courses c WHERE c.venue_id = _venue
  UNION ALL
  SELECT d.course::smallint, d.name, d.name_bs, d.name_ar, d.fire_at_once
    FROM (VALUES (1, 'Drinks', 'Pića', 'المشروبات', true),
                 (2, 'Starters', 'Predjela', 'المقبلات', false),
                 (3, 'Mains', 'Glavna jela', 'الأطباق الرئيسية', false),
                 (4, 'Desserts', 'Deserti', 'الحلويات', false)) AS d(course, name, name_bs, name_ar, fire_at_once)
   WHERE NOT EXISTS (SELECT 1 FROM public.venue_courses x WHERE x.venue_id = _venue)
   ORDER BY 1;
$$;

CREATE FUNCTION public.course_settings_of(_venue uuid) RETURNS public.course_settings
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  r public.course_settings;
BEGIN
  SELECT * INTO r FROM public.course_settings WHERE venue_id = _venue;
  IF NOT FOUND THEN
    r.venue_id := _venue;
    r.auto_fire := 'off';
    r.auto_fire_minutes := 15;
    r.default_course := 3;
  END IF;
  RETURN r;
END;
$$;

/** The course's name as the kitchen reads it (the venue's own word, its first language). */
CREATE FUNCTION public.course_name(_venue uuid, _course smallint) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT c.name FROM public.courses_of(_venue) c WHERE c.course = _course), 'Course ' || _course);
$$;

CREATE FUNCTION public.course_at_once(_venue uuid, _course smallint) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT c.fire_at_once FROM public.courses_of(_venue) c WHERE c.course = _course), false);
$$;

/**
 * The course a dish is placed in: the dish's own, else its category's, else the venue's default course
 * (for a bar dish, the first course sent at once). Always a course the venue has.
 */
CREATE FUNCTION public.course_for_item(_venue uuid, _menu_item_id uuid, _station text) RETURNS smallint
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_course smallint;
  v_max smallint;
BEGIN
  SELECT max(c.course) INTO v_max FROM public.courses_of(_venue) c;
  SELECT COALESCE(mi.course, cat.course) INTO v_course
    FROM public.menu_items mi
    LEFT JOIN public.subcategories sc ON sc.id = mi.subcategory_id
    LEFT JOIN public.categories cat ON cat.id = sc.category_id
   WHERE mi.id = _menu_item_id;
  IF v_course IS NULL AND _station = 'bar' THEN
    SELECT min(c.course) INTO v_course FROM public.courses_of(_venue) c WHERE c.fire_at_once;
  END IF;
  v_course := COALESCE(v_course, (public.course_settings_of(_venue)).default_course);
  RETURN LEAST(v_course, v_max);
END;
$$;

-- ============================================================ placing: every line keeps its course

/**
 * BEFORE INSERT on order_items, after the venue and the station are set (aa_inherit_venue,
 * set_order_item_station). Courses off: nothing. On: the waiter's choice for this line
 * (staff_place_order_courses, by client_line_id, else by dish), else the menu's.
 */
CREATE FUNCTION public.course_snapshot_line() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_map jsonb;
  v_pick text;
BEGIN
  IF NEW.course IS NOT NULL OR NEW.venue_id IS NULL OR NOT public.feature_enabled(NEW.venue_id, 'courses') THEN
    RETURN NEW;
  END IF;
  BEGIN
    v_map := nullif(current_setting('tirumi.line_courses', true), '')::jsonb;
  EXCEPTION WHEN others THEN
    v_map := NULL;
  END;
  IF v_map IS NOT NULL THEN
    v_pick := COALESCE(v_map -> 'by_line' ->> NEW.client_line_id::text, v_map -> 'by_item' ->> NEW.menu_item_id::text);
    IF v_pick ~ '^[1-6]$' AND EXISTS (SELECT 1 FROM public.courses_of(NEW.venue_id) c WHERE c.course = v_pick::smallint) THEN
      NEW.course := v_pick::smallint;
    END IF;
  END IF;
  NEW.course := COALESCE(NEW.course, public.course_for_item(NEW.venue_id, NEW.menu_item_id, NEW.station));
  RETURN NEW;
END;
$$;

CREATE TRIGGER zc_course_snapshot BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.course_snapshot_line();

/** A line still to be cooked or served: not voided whole. */
CREATE FUNCTION public.course_line_live(_quantity integer, _voided integer) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT COALESCE(_voided, 0) < _quantity;
$$;

/**
 * Decide which kitchen lines of an order wait. Runs when the order reaches the kitchen (its kitchen ticket
 * is queued), once per line (course_held NULL = not decided yet).
 *
 * The table's "current course" is the highest one already sent or fired (course_fires). A table's first
 * order sends its lowest food course. A line of a later course waits; a line of the current course or an
 * earlier one, or of a course sent at once, goes now. With the venue's automatic firing, a course whose
 * condition already holds (the previous course is ready, or its minutes have passed) is fired here and now.
 */
CREATE FUNCTION public.course_settle_order(_order_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_check uuid;
  v_venue uuid;
  v_cur smallint;
  v_next smallint;
  v_cfg public.course_settings;
  v_ok boolean;
  v_guard integer := 0;
BEGIN
  SELECT o.table_session_id, o.venue_id INTO v_check, v_venue FROM public.orders o WHERE o.id = _order_id;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.order_items WHERE order_id = _order_id AND course IS NOT NULL AND course_held IS NULL) THEN
    RETURN;
  END IF;
  -- One table at a time: two orders of the same table reaching the kitchen together decide in turn.
  PERFORM 1 FROM public.table_sessions WHERE id = v_check FOR UPDATE;

  SELECT max(course) INTO v_cur FROM public.course_fires WHERE check_id = v_check;
  IF v_cur IS NULL THEN
    SELECT min(oi.course) INTO v_cur
      FROM public.order_items oi
     WHERE oi.order_id = _order_id AND oi.course IS NOT NULL AND oi.course_held IS NULL AND oi.station = 'kitchen'
       AND public.course_line_live(oi.quantity, oi.voided_quantity)
       AND NOT public.course_at_once(v_venue, oi.course);
    IF v_cur IS NOT NULL THEN
      INSERT INTO public.course_fires(venue_id, check_id, course, how, fired_by)
      VALUES (v_venue, v_check, v_cur, 'sent', auth.uid()) ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  -- The venue's automatic firing, for a course whose moment has already come.
  v_cfg := public.course_settings_of(v_venue);
  WHILE v_cur IS NOT NULL AND v_cfg.auto_fire <> 'off' AND v_guard < 6 LOOP
    v_guard := v_guard + 1;
    SELECT min(oi.course) INTO v_next
      FROM public.order_items oi
     WHERE oi.order_id = _order_id AND oi.course > v_cur AND oi.course_held IS NULL AND oi.station = 'kitchen'
       AND public.course_line_live(oi.quantity, oi.voided_quantity)
       AND NOT public.course_at_once(v_venue, oi.course);
    EXIT WHEN v_next IS NULL;
    -- Nothing of the table is held below it (the next course in line is this one).
    EXIT WHEN EXISTS (SELECT 1 FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
                       WHERE o.table_session_id = v_check AND oi.course_held AND oi.course < v_next
                         AND public.course_line_live(oi.quantity, oi.voided_quantity));
    IF v_cfg.auto_fire = 'ready' THEN
      -- The current course has lines at the table, and every one of them is ready or served.
      SELECT bool_and(oi.status IN ('ready', 'served')) INTO v_ok
        FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
       WHERE o.table_session_id = v_check AND o.id <> _order_id AND oi.station = 'kitchen'
         AND oi.course = v_cur AND NOT COALESCE(oi.course_held, false)
         AND public.course_line_live(oi.quantity, oi.voided_quantity);
    ELSE
      SELECT max(f.fired_at) + make_interval(mins => v_cfg.auto_fire_minutes) <= now() INTO v_ok
        FROM public.course_fires f WHERE f.check_id = v_check AND f.course = v_cur;
    END IF;
    EXIT WHEN NOT COALESCE(v_ok, false);
    INSERT INTO public.course_fires(venue_id, check_id, course, how)
    VALUES (v_venue, v_check, v_next, CASE WHEN v_cfg.auto_fire = 'ready' THEN 'auto_ready' ELSE 'auto_minutes' END)
    ON CONFLICT DO NOTHING;
    v_cur := v_next;
  END LOOP;

  UPDATE public.order_items oi
     SET course_held = (oi.station = 'kitchen' AND v_cur IS NOT NULL AND oi.course > v_cur
                        AND NOT public.course_at_once(v_venue, oi.course))
   WHERE oi.order_id = _order_id AND oi.course IS NOT NULL AND oi.course_held IS NULL;
END;
$$;

-- ============================================================ the kitchen: a held line cannot be started

/**
 * BEFORE UPDATE OF status on order_items. A held line stays 'pending' whatever asks: a tap on a stale
 * screen (staff_bump_order_item), "start all" on the order (staff_update_order_status moves every line).
 * It can still be cancelled. Fire it first.
 */
CREATE FUNCTION public.course_hold_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF COALESCE(OLD.course_held, false) AND NEW.course_held IS NOT DISTINCT FROM true
     AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('preparing', 'ready', 'served') THEN
    NEW.status := OLD.status;
    NEW.started_at := OLD.started_at;
    NEW.ready_at := OLD.ready_at;
    NEW.served_at := OLD.served_at;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER zc_course_hold_guard BEFORE UPDATE OF status ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.course_hold_guard();

-- ============================================================ tickets

/** The kitchen lines of an order a new paper would carry: not held, not printed yet, still live. */
CREATE FUNCTION public.course_unprinted_lines(_order_id uuid) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(array_agg(oi.id ORDER BY oi.created_at, oi.id), '{}')
    FROM public.order_items oi
   WHERE oi.order_id = _order_id
     AND NOT COALESCE(oi.course_held, false)
     AND oi.course_printed_at IS NULL
     AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = oi.order_id AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed'))
     AND public.course_line_live(oi.quantity, oi.voided_quantity)
     AND (oi.station = 'kitchen'
          OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(oi.components) = 'array' THEN oi.components ELSE '[]'::jsonb END) p
                      WHERE p.value ->> 'station' = 'kitchen'));
$$;

/** The 'course' block of a kitchen ticket for these lines. */
CREATE FUNCTION public.course_ticket_block(_order_id uuid, _lines uuid[]) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH o AS (SELECT venue_id, table_session_id FROM public.orders WHERE id = _order_id)
  SELECT jsonb_build_object(
    'lines', to_jsonb(COALESCE(_lines, '{}'::uuid[])),
    'courses', COALESCE((
      SELECT jsonb_agg(DISTINCT oi.course ORDER BY oi.course) FROM public.order_items oi
       WHERE oi.id = ANY(_lines) AND oi.course IS NOT NULL), '[]'::jsonb),
    'names', COALESCE((
      SELECT jsonb_agg(public.course_name(o.venue_id, x.course) ORDER BY x.course)
        FROM (SELECT DISTINCT oi.course FROM public.order_items oi WHERE oi.id = ANY(_lines) AND oi.course IS NOT NULL) x), '[]'::jsonb),
    -- What this order still has waiting, so the cook knows more is coming.
    'held', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('course', h.course, 'name', public.course_name(o.venue_id, h.course), 'lines', h.n) ORDER BY h.course)
        FROM (SELECT oi.course, count(*) AS n FROM public.order_items oi
               WHERE oi.order_id = _order_id AND oi.course_held
                 AND public.course_line_live(oi.quantity, oi.voided_quantity)
               GROUP BY oi.course) h), '[]'::jsonb))
  FROM o;
$$;

/**
 * BEFORE INSERT OR UPDATE OF payload on order_ticket_events (after ab_ticket_modifiers). Only kitchen tickets
 * of orders with coursed lines: anything else returns NEW untouched.
 *
 * Decides the order's holds, then writes which lines this paper carries. A ticket a printer holds (claimed)
 * or has printed keeps its lines unless a fire asked (tirumi.course_print). A new ticket with nothing to cook
 * now is not created: it is queued when its course is fired.
 */
CREATE FUNCTION public.course_ticket_payload() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_fire boolean := COALESCE(current_setting('tirumi.course_print', true), '') = 'on';
  v_lines uuid[];
  v_block jsonb;
BEGIN
  IF NEW.ticket_type <> 'kitchen'
     OR NOT EXISTS (SELECT 1 FROM public.order_items WHERE order_id = NEW.order_id AND course IS NOT NULL) THEN
    RETURN NEW;
  END IF;

  PERFORM public.course_settle_order(NEW.order_id);

  IF TG_OP = 'UPDATE' AND OLD.status IN ('claimed', 'printed', 'exported', 'cancelled') AND NOT v_fire
     AND jsonb_typeof(OLD.payload -> 'course') = 'object' THEN
    v_block := OLD.payload -> 'course';
  ELSE
    v_lines := public.course_unprinted_lines(NEW.order_id);
    IF TG_OP = 'INSERT' AND cardinality(v_lines) = 0
       AND NOT EXISTS (SELECT 1 FROM public.order_ticket_events t WHERE t.order_id = NEW.order_id AND t.ticket_type = NEW.ticket_type) THEN
      RETURN NULL;
    END IF;
    v_block := public.course_ticket_block(NEW.order_id, v_lines);
  END IF;

  NEW.payload := NEW.payload || jsonb_build_object('course', v_block);
  IF jsonb_typeof(NEW.payload -> 'items') = 'array' THEN
    NEW.payload := jsonb_set(NEW.payload, '{items}', COALESCE((
      SELECT jsonb_agg(it.value ORDER BY it.ordinality)
        FROM jsonb_array_elements(NEW.payload -> 'items') WITH ORDINALITY AS it(value, ordinality)
       WHERE (v_block -> 'lines') ? (it.value ->> 'id')), '[]'::jsonb));
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ac_ticket_courses BEFORE INSERT OR UPDATE OF payload ON public.order_ticket_events
  FOR EACH ROW EXECUTE FUNCTION public.course_ticket_payload();

/**
 * Send an order's kitchen lines that nobody has printed to the kitchen printer, through the print-safety
 * path. A ticket still waiting (queued, failed) gets them added; a printed one is queued again with them
 * alone, as a new ticket (not a reprint); a claimed one is left to its printer: when it reports back,
 * course_after_print() queues the rest. Returns the ticket, or NULL when there is nothing to print.
 */
CREATE FUNCTION public.course_print_kitchen(_order_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  t public.order_ticket_events;
  v_id uuid;
  v_had boolean;
  v_prev_fire text := COALESCE(current_setting('tirumi.course_print', true), '');
  v_prev_print text := COALESCE(current_setting('tirumi.print_internal', true), '');
BEGIN
  IF cardinality(public.course_unprinted_lines(_order_id)) = 0 THEN
    RETURN NULL;
  END IF;
  SELECT * INTO t FROM public.order_ticket_events WHERE order_id = _order_id AND ticket_type = 'kitchen' FOR UPDATE;
  v_had := FOUND;
  IF v_had AND t.status = 'claimed' THEN
    RETURN t.id;
  END IF;

  PERFORM set_config('tirumi.course_print', 'on', true);
  v_id := public.enqueue_order_ticket(_order_id, 'kitchen');
  IF v_had AND t.status IN ('printed', 'exported', 'cancelled') THEN
    PERFORM set_config('tirumi.print_internal', 'on', true);
    UPDATE public.order_ticket_events
       SET status = 'queued', printed_at = NULL, print_verified = NULL, original_printed_at = NULL,
           claimed_by_device = NULL, claimed_at = NULL, last_error = NULL,
           hold_until = NULL, next_attempt_at = NULL, retry_count = 0, route_printer_id = NULL, fallback_used = false,
           failure_kind = NULL, failed_at = NULL, failed_device = NULL, reprint_requested_at = NULL,
           updated_at = now()
     WHERE id = t.id;
    PERFORM set_config('tirumi.print_internal', v_prev_print, true);
  END IF;
  PERFORM set_config('tirumi.course_print', v_prev_fire, true);
  RETURN COALESCE(v_id, t.id);
END;
$$;

/**
 * AFTER UPDATE OF status on order_ticket_events: a kitchen ticket with a course block reported printed.
 * Its lines are on paper; anything fired while it was printing goes out on the next one.
 */
CREATE FUNCTION public.course_after_print() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM public.use_venue(NEW.venue_id);
  UPDATE public.order_items
     SET course_printed_at = now()
   WHERE order_id = NEW.order_id AND course_printed_at IS NULL
     AND id::text IN (SELECT jsonb_array_elements_text(NEW.payload -> 'course' -> 'lines'));
  PERFORM public.course_print_kitchen(NEW.order_id);
  RETURN NULL;
END;
$$;

CREATE TRIGGER zzz_course_after_print AFTER UPDATE OF status ON public.order_ticket_events
  FOR EACH ROW WHEN (NEW.status = 'printed' AND OLD.status IS DISTINCT FROM 'printed' AND NEW.ticket_type = 'kitchen'
                     AND jsonb_typeof(NEW.payload -> 'course') = 'object')
  EXECUTE FUNCTION public.course_after_print();

-- ============================================================ firing

/**
 * Fire a table's course: its held lines go to the kitchen, an order already marked ready or served comes
 * back to the board as 'preparing', the kitchen ticket prints. Firing a course already fired, or one with
 * nothing held, changes nothing and returns fired = false. Callers check who may fire; this does the work.
 */
CREATE FUNCTION public.course_fire(_check_id uuid, _course smallint, _how text, _key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_orders uuid[];
  v_lines integer := 0;
  v_order uuid;
  v_name text;
  v_prev_revert text := COALESCE(current_setting('tirumi.revert_ctx', true), '');
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM public.use_venue(v_session.venue_id);
  v_name := public.course_name(v_session.venue_id, _course);

  INSERT INTO public.course_fires(venue_id, check_id, course, how, fired_by)
  VALUES (v_session.venue_id, _check_id, _course, _how, auth.uid())
  ON CONFLICT (check_id, course) DO NOTHING;

  WITH fired AS (
    UPDATE public.order_items oi
       SET course_held = false, course_fired_at = now()
      FROM public.orders o
     WHERE o.id = oi.order_id AND o.table_session_id = _check_id
       AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
       AND oi.course_held AND oi.course <= _course
    RETURNING oi.order_id
  )
  SELECT array_agg(DISTINCT order_id), count(*) INTO v_orders, v_lines FROM fired;

  IF v_lines = 0 THEN
    RETURN jsonb_build_object('fired', false, 'check_id', _check_id, 'course', _course, 'name', v_name, 'lines', 0);
  END IF;

  -- Back on the kitchen's board: an order whose starters were all ready (or served) has work again.
  PERFORM set_config('tirumi.revert_ctx', 'on', true);
  UPDATE public.orders
     SET status = 'preparing', served_at = NULL, ready_at = NULL
   WHERE id = ANY(v_orders) AND status IN ('ready', 'served');
  PERFORM set_config('tirumi.revert_ctx', v_prev_revert, true);

  FOREACH v_order IN ARRAY v_orders LOOP
    PERFORM public.course_print_kitchen(v_order);
  END LOOP;

  PERFORM public.emit_event('course.fired', 'check', _check_id, jsonb_build_object(
    'check_id', _check_id, 'course', _course, 'name', v_name, 'how', _how,
    'order_ids', to_jsonb(v_orders), 'lines', v_lines), _key);
  PERFORM public.write_audit('course.fired', 'check', _check_id, NULL,
    jsonb_build_object('course', _course, 'name', v_name, 'how', _how, 'lines', v_lines), NULL,
    CASE WHEN _how LIKE 'auto_%' THEN 'course timer' END, _key);

  RETURN jsonb_build_object('fired', true, 'check_id', _check_id, 'course', _course, 'name', v_name,
                            'lines', v_lines, 'orders', to_jsonb(v_orders));
END;
$$;

/** The next course of a table that is held, or NULL. */
CREATE FUNCTION public.course_next_held(_check_id uuid) RETURNS smallint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT min(oi.course) FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
   WHERE o.table_session_id = _check_id AND oi.course_held
     AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
     AND public.course_line_live(oi.quantity, oi.voided_quantity);
$$;

/**
 * Fire a table's next held course (or the one named), from the waiter's phone or the till.
 * Safe to replay: the same key returns the first answer.
 */
CREATE FUNCTION public.staff_fire_course(_check_id uuid, _idempotency_key text, _course smallint DEFAULT NULL,
                                         _source text DEFAULT 'waiter') RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_replay jsonb;
  v_course smallint;
  v_result jsonb;
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_session.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_session.venue_id);
  IF NOT public.has_permission(v_session.venue_id, 'order.take') THEN
    RAISE EXCEPTION 'You are not allowed to do this (%): ask a manager', 'order.take' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_replay := public.idem_begin('staff_fire_course', _idempotency_key,
                                jsonb_build_object('check_id', _check_id, 'course', _course));
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  IF _course IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.courses_of(v_session.venue_id) c WHERE c.course = _course) THEN
    RAISE EXCEPTION 'This restaurant has no course %', _course USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_course := COALESCE(_course, public.course_next_held(_check_id));
  IF v_course IS NULL THEN
    v_result := jsonb_build_object('fired', false, 'check_id', _check_id, 'course', NULL, 'name', NULL, 'lines', 0);
  ELSE
    v_result := public.course_fire(_check_id, v_course,
                                   CASE WHEN _source = 'till' THEN 'till' ELSE 'waiter' END, _idempotency_key);
  END IF;
  RETURN public.idem_finish('staff_fire_course', _idempotency_key, v_result);
END;
$$;

/**
 * Automatic firing. 'ready': called when a kitchen line becomes ready or served; fires the table's next held
 * course once every line of the course before it is ready. 'minutes': fires it N minutes after the course
 * before it was sent (course_auto_fire_due, every minute).
 */
CREATE FUNCTION public.course_auto_check(_check_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_cfg public.course_settings;
  v_next smallint;
  v_prev smallint;
  v_ok boolean;
BEGIN
  SELECT venue_id INTO v_venue FROM public.table_sessions WHERE id = _check_id AND is_active;
  IF NOT FOUND OR NOT public.feature_enabled(v_venue, 'courses') THEN
    RETURN NULL;
  END IF;
  v_cfg := public.course_settings_of(v_venue);
  IF v_cfg.auto_fire = 'off' THEN
    RETURN NULL;
  END IF;
  v_next := public.course_next_held(_check_id);
  IF v_next IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT max(course) INTO v_prev FROM public.course_fires WHERE check_id = _check_id AND course < v_next;
  IF v_prev IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_cfg.auto_fire = 'ready' THEN
    SELECT bool_and(oi.status IN ('ready', 'served')) INTO v_ok
      FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
     WHERE o.table_session_id = _check_id AND oi.station = 'kitchen' AND oi.course <= v_prev
       AND NOT COALESCE(oi.course_held, false) AND oi.course IS NOT NULL
       AND public.course_line_live(oi.quantity, oi.voided_quantity);
  ELSE
    SELECT fired_at + make_interval(mins => v_cfg.auto_fire_minutes) <= now() INTO v_ok
      FROM public.course_fires WHERE check_id = _check_id AND course = v_prev;
  END IF;
  IF NOT COALESCE(v_ok, false) THEN
    RETURN NULL;
  END IF;
  RETURN public.course_fire(_check_id, v_next, CASE WHEN v_cfg.auto_fire = 'ready' THEN 'auto_ready' ELSE 'auto_minutes' END,
                            'auto:' || _check_id || ':' || v_next);
END;
$$;

CREATE FUNCTION public.course_on_line_ready() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_check uuid;
BEGIN
  SELECT table_session_id INTO v_check FROM public.orders WHERE id = NEW.order_id;
  IF v_check IS NOT NULL AND (public.course_settings_of(NEW.venue_id)).auto_fire = 'ready' THEN
    PERFORM public.course_auto_check(v_check);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER zzz_course_auto_ready AFTER UPDATE OF status ON public.order_items
  FOR EACH ROW WHEN (NEW.course IS NOT NULL AND NEW.station = 'kitchen' AND NEW.status IN ('ready', 'served')
                     AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.course_on_line_ready();

/** Every table with a held course whose minutes have passed (one venue, or all). Returns how many fired. */
CREATE FUNCTION public.course_auto_fire_due(_venue uuid DEFAULT NULL) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  r record;
  v_n integer := 0;
  v_res jsonb;
BEGIN
  FOR r IN
    SELECT DISTINCT o.table_session_id AS check_id
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
      JOIN public.table_sessions s ON s.id = o.table_session_id AND s.is_active
      JOIN public.course_settings cs ON cs.venue_id = s.venue_id AND cs.auto_fire <> 'off'
     WHERE oi.course_held AND (_venue IS NULL OR s.venue_id = _venue)
  LOOP
    v_res := public.course_auto_check(r.check_id);
    IF COALESCE((v_res ->> 'fired')::boolean, false) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN v_n;
END;
$$;

CREATE FUNCTION public.run_scheduled_courses() RETURNS integer
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.course_auto_fire_due(NULL);
$$;

/** From every open kitchen screen, every half minute: the timer runs in the offline demo and without pg_cron too. */
CREATE FUNCTION public.staff_courses_tick() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF v_venue IS NULL OR NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can do this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT public.feature_enabled(v_venue, 'courses') THEN
    RETURN 0;
  END IF;
  RETURN public.course_auto_fire_due(v_venue);
END;
$$;

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      EXECUTE $q$SELECT cron.schedule('tirumi-course-timer', '* * * * *', 'SELECT public.run_scheduled_courses()')$q$;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron is installed but tirumi-course-timer could not be scheduled (%)', SQLERRM;
    END;
  END IF;
END;
$cron$;

-- ============================================================ the waiter: choosing a line's course

/**
 * staff_place_order, with the waiter's course for some lines: each line may carry "course" (1-6). The
 * choice reaches course_snapshot_line() through a transaction setting keyed by the line's client_line_id
 * (by the dish when a line has none); staff_place_order itself is called unchanged, with the same key.
 */
CREATE FUNCTION public.staff_place_order_courses(_check_id uuid, _items jsonb, _idempotency_key text,
                                                 _guest_label text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_by_line jsonb := '{}'::jsonb;
  v_by_item jsonb := '{}'::jsonb;
  v_clean jsonb := '[]'::jsonb;
  v_line jsonb;
  v_result jsonb;
BEGIN
  IF _items IS NOT NULL AND jsonb_typeof(_items) = 'array' THEN
    FOR v_line IN SELECT value FROM jsonb_array_elements(_items) LOOP
      IF jsonb_typeof(v_line) = 'object' AND COALESCE(v_line ->> 'course', '') ~ '^[1-6]$' THEN
        IF COALESCE(v_line ->> 'client_line_id', '') <> '' THEN
          v_by_line := v_by_line || jsonb_build_object(lower(v_line ->> 'client_line_id'), (v_line ->> 'course')::int);
        ELSIF COALESCE(v_line ->> 'menu_item_id', '') <> '' THEN
          v_by_item := v_by_item || jsonb_build_object(lower(v_line ->> 'menu_item_id'), (v_line ->> 'course')::int);
        END IF;
      END IF;
      v_clean := v_clean || jsonb_build_array(CASE WHEN jsonb_typeof(v_line) = 'object' THEN v_line - 'course' ELSE v_line END);
    END LOOP;
  ELSE
    v_clean := _items;
  END IF;
  PERFORM set_config('tirumi.line_courses', jsonb_build_object('by_line', v_by_line, 'by_item', v_by_item)::text, true);
  v_result := public.staff_place_order(_check_id, v_clean, _idempotency_key, _guest_label);
  PERFORM set_config('tirumi.line_courses', '', true);
  RETURN v_result;
END;
$$;

-- ============================================================ what staff and guests read

/** The courses and the switch, for the kitchen, the waiter and the till. */
CREATE FUNCTION public.staff_courses(_with_items boolean DEFAULT false) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_cfg public.course_settings;
  v_on boolean;
BEGIN
  IF v_venue IS NULL OR NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can do this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_cfg := public.course_settings_of(v_venue);
  v_on := public.feature_enabled(v_venue, 'courses');
  RETURN jsonb_build_object(
    'enabled', v_on,
    'auto_fire', v_cfg.auto_fire, 'auto_fire_minutes', v_cfg.auto_fire_minutes, 'default_course', v_cfg.default_course,
    'courses', COALESCE((SELECT jsonb_agg(jsonb_build_object('course', c.course, 'name', c.name, 'name_bs', c.name_bs,
                                                             'name_ar', c.name_ar, 'fire_at_once', c.fire_at_once) ORDER BY c.course)
                           FROM public.courses_of(v_venue) c), '[]'::jsonb),
    -- Each dish's course as the menu sets it, for the waiter's pad only (asked for, and only while the switch is on).
    -- The same rule as course_for_item(), as one query: the kitchen and the till never ask for it.
    'items', CASE WHEN v_on AND _with_items THEN COALESCE((
               WITH c AS (SELECT * FROM public.courses_of(v_venue)),
                    lim AS (SELECT max(course) AS top, min(course) FILTER (WHERE fire_at_once) AS at_once FROM c)
               SELECT jsonb_object_agg(mi.id, LEAST(COALESCE(mi.course, cat.course,
                                                         CASE WHEN mi.station = 'bar' THEN lim.at_once END,
                                                         v_cfg.default_course), lim.top))
                 FROM public.menu_items mi
                 CROSS JOIN lim
                 LEFT JOIN public.subcategories sc ON sc.id = mi.subcategory_id
                 LEFT JOIN public.categories cat ON cat.id = sc.category_id
                WHERE mi.venue_id = v_venue AND mi.deleted_at IS NULL), '{}'::jsonb)
             ELSE '{}'::jsonb END);
END;
$$;

/** One table's courses: what went, what waits, and the next one to fire. */
CREATE FUNCTION public.staff_check_courses(_check_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_next smallint;
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id;
  IF NOT FOUND OR NOT public.can_staff(v_session.venue_id) THEN
    RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found';
  END IF;
  v_next := public.course_next_held(_check_id);
  RETURN jsonb_build_object(
    'check_id', _check_id,
    'enabled', public.feature_enabled(v_session.venue_id, 'courses'),
    'next', CASE WHEN v_next IS NULL THEN NULL ELSE jsonb_build_object('course', v_next, 'name', public.course_name(v_session.venue_id, v_next)) END,
    'courses', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'course', c.course, 'name', c.name, 'fire_at_once', c.fire_at_once,
               'held', COALESCE(x.held, 0), 'sent', COALESCE(x.sent, 0),
               'fired_at', f.fired_at, 'how', f.how) ORDER BY c.course)
        FROM public.courses_of(v_session.venue_id) c
        LEFT JOIN (SELECT oi.course,
                          sum(oi.quantity - oi.voided_quantity) FILTER (WHERE oi.course_held) AS held,
                          sum(oi.quantity - oi.voided_quantity) FILTER (WHERE NOT COALESCE(oi.course_held, false)) AS sent
                     FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
                    WHERE o.table_session_id = _check_id AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
                      AND public.course_line_live(oi.quantity, oi.voided_quantity)
                    GROUP BY oi.course) x ON x.course = c.course
        LEFT JOIN public.course_fires f ON f.check_id = _check_id AND f.course = c.course
       WHERE x.course IS NOT NULL), '[]'::jsonb));
END;
$$;

/**
 * The guest's tab: the courses of this table that wait, and the course they wait for, in the guest's three
 * languages. Nothing about staff, prices or other tables.
 */
CREATE FUNCTION public.guest_course_status(_session_id uuid, _session_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);
  IF NOT public.feature_enabled(v_session.venue_id, 'courses') THEN
    RETURN jsonb_build_object('enabled', false, 'held', '[]'::jsonb);
  END IF;
  RETURN jsonb_build_object('enabled', true, 'held', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
             'course', h.course,
             'name', c.name, 'name_bs', COALESCE(c.name_bs, c.name), 'name_ar', COALESCE(c.name_ar, c.name),
             'items', h.n,
             'after', CASE WHEN p.course IS NULL THEN NULL ELSE jsonb_build_object(
               'course', p.course, 'name', p.name, 'name_bs', COALESCE(p.name_bs, p.name), 'name_ar', COALESCE(p.name_ar, p.name)) END)
             ORDER BY h.course)
      FROM (SELECT oi.course, sum(oi.quantity - oi.voided_quantity) AS n
              FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
             WHERE o.table_session_id = v_session.id AND oi.course_held
               AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
               AND public.course_line_live(oi.quantity, oi.voided_quantity)
             GROUP BY oi.course) h
      JOIN public.courses_of(v_session.venue_id) c ON c.course = h.course
      LEFT JOIN LATERAL (
        SELECT pc.course, pc.name, pc.name_bs, pc.name_ar FROM public.courses_of(v_session.venue_id) pc
         WHERE pc.course < h.course AND NOT pc.fire_at_once
           AND EXISTS (SELECT 1 FROM public.order_items oi2 JOIN public.orders o2 ON o2.id = oi2.order_id
                        WHERE o2.table_session_id = v_session.id AND oi2.course = pc.course
                          AND public.course_line_live(oi2.quantity, oi2.voided_quantity))
         ORDER BY pc.course DESC LIMIT 1) p ON true), '[]'::jsonb));
END;
$$;

-- ============================================================ admin

CREATE FUNCTION public.admin_get_courses() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_cfg public.course_settings;
BEGIN
  IF v_venue IS NULL OR NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can do this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_cfg := public.course_settings_of(v_venue);
  RETURN jsonb_build_object(
    'enabled', public.feature_enabled(v_venue, 'courses'),
    'auto_fire', v_cfg.auto_fire, 'auto_fire_minutes', v_cfg.auto_fire_minutes, 'default_course', v_cfg.default_course,
    'courses', COALESCE((SELECT jsonb_agg(jsonb_build_object('course', c.course, 'name', c.name, 'name_bs', c.name_bs,
                                                             'name_ar', c.name_ar, 'fire_at_once', c.fire_at_once) ORDER BY c.course)
                           FROM public.courses_of(v_venue) c), '[]'::jsonb),
    'categories', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', cat.id, 'name', cat.name, 'name_bs', cat.name_bs, 'course', cat.course)
                                             ORDER BY cat.sort_order, cat.name)
                              FROM public.categories cat WHERE cat.venue_id = v_venue AND cat.deleted_at IS NULL), '[]'::jsonb),
    'overrides', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', mi.id, 'name', mi.name, 'course', mi.course) ORDER BY mi.name)
                             FROM public.menu_items mi WHERE mi.venue_id = v_venue AND mi.course IS NOT NULL AND mi.deleted_at IS NULL), '[]'::jsonb));
END;
$$;

/**
 * Save the course list (in order, 1 to 6 courses) and the firing setting. Categories and dishes that pointed
 * at a course that no longer exists fall back to the default course.
 */
CREATE FUNCTION public.admin_save_courses(_courses jsonb, _auto_fire text, _auto_fire_minutes integer,
                                          _default_course smallint, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_replay jsonb;
  v_n integer;
  v_before jsonb;
  c jsonb;
  i integer := 0;
BEGIN
  IF v_venue IS NULL OR NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can do this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_replay := public.idem_begin('admin_save_courses', _idempotency_key, jsonb_build_object(
    'courses', _courses, 'auto_fire', _auto_fire, 'minutes', _auto_fire_minutes, 'default', _default_course));
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  IF _courses IS NULL OR jsonb_typeof(_courses) <> 'array' THEN
    RAISE EXCEPTION 'Courses must be a list' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_n := jsonb_array_length(_courses);
  IF v_n < 1 OR v_n > 6 THEN
    RAISE EXCEPTION 'A restaurant has between 1 and 6 courses' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _auto_fire NOT IN ('off', 'ready', 'minutes') OR _auto_fire_minutes NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Automatic firing: off, when ready, or after 1 to 120 minutes' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _default_course IS NULL OR _default_course < 1 OR _default_course > v_n THEN
    RAISE EXCEPTION 'The default course must be one of the courses' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT jsonb_agg(to_jsonb(x)) INTO v_before FROM public.courses_of(v_venue) x;
  DELETE FROM public.venue_courses WHERE venue_id = v_venue;
  FOR c IN SELECT value FROM jsonb_array_elements(_courses) LOOP
    i := i + 1;
    IF char_length(btrim(COALESCE(c ->> 'name', ''))) NOT BETWEEN 1 AND 40 THEN
      RAISE EXCEPTION 'Every course needs a name of up to 40 characters' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    INSERT INTO public.venue_courses(venue_id, course, name, name_bs, name_ar, fire_at_once)
    VALUES (v_venue, i, btrim(c ->> 'name'),
            nullif(btrim(left(COALESCE(c ->> 'name_bs', ''), 40)), ''), nullif(btrim(left(COALESCE(c ->> 'name_ar', ''), 40)), ''),
            COALESCE((c ->> 'fire_at_once')::boolean, false));
  END LOOP;
  UPDATE public.categories SET course = NULL WHERE venue_id = v_venue AND course > v_n;
  UPDATE public.menu_items SET course = NULL WHERE venue_id = v_venue AND course > v_n;

  INSERT INTO public.course_settings(venue_id, auto_fire, auto_fire_minutes, default_course, updated_by, updated_at)
  VALUES (v_venue, _auto_fire, _auto_fire_minutes, _default_course, auth.uid(), now())
  ON CONFLICT (venue_id) DO UPDATE SET auto_fire = EXCLUDED.auto_fire, auto_fire_minutes = EXCLUDED.auto_fire_minutes,
    default_course = EXCLUDED.default_course, updated_by = EXCLUDED.updated_by, updated_at = now();

  PERFORM public.write_audit('courses.saved', 'venue', v_venue, jsonb_build_object('courses', v_before),
    jsonb_build_object('courses', _courses, 'auto_fire', _auto_fire, 'minutes', _auto_fire_minutes, 'default', _default_course),
    NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_save_courses', _idempotency_key, public.admin_get_courses());
END;
$$;

/** A category's default course, or a dish's own course (NULL: back to the category's / the default). */
CREATE FUNCTION public.admin_set_course(_target text, _id uuid, _course smallint) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_before smallint;
BEGIN
  IF v_venue IS NULL OR NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can do this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _course IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.courses_of(v_venue) c WHERE c.course = _course) THEN
    RAISE EXCEPTION 'This restaurant has no course %', _course USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _target = 'category' THEN
    SELECT course INTO v_before FROM public.categories WHERE id = _id AND venue_id = v_venue FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Category not found' USING ERRCODE = 'no_data_found'; END IF;
    UPDATE public.categories SET course = _course WHERE id = _id;
  ELSIF _target = 'item' THEN
    SELECT course INTO v_before FROM public.menu_items WHERE id = _id AND venue_id = v_venue FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Dish not found' USING ERRCODE = 'no_data_found'; END IF;
    UPDATE public.menu_items SET course = _course WHERE id = _id;
  ELSE
    RAISE EXCEPTION 'Set the course of a category or an item' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.write_audit('course.assigned', _target, _id, jsonb_build_object('course', v_before), jsonb_build_object('course', _course));
  RETURN jsonb_build_object('target', _target, 'id', _id, 'course', _course);
END;
$$;

-- ============================================================ grants

REVOKE ALL ON FUNCTION public.courses_of(uuid), public.course_settings_of(uuid), public.course_name(uuid, smallint),
  public.course_at_once(uuid, smallint), public.course_for_item(uuid, uuid, text), public.course_snapshot_line(),
  public.course_settle_order(uuid), public.course_hold_guard(), public.course_unprinted_lines(uuid),
  public.course_ticket_block(uuid, uuid[]), public.course_ticket_payload(), public.course_print_kitchen(uuid),
  public.course_after_print(), public.course_fire(uuid, smallint, text, text), public.course_next_held(uuid),
  public.course_auto_check(uuid), public.course_on_line_ready(), public.course_auto_fire_due(uuid),
  public.run_scheduled_courses() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_scheduled_courses(), public.course_auto_fire_due(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.staff_fire_course(uuid, text, smallint, text), public.staff_courses_tick(),
  public.staff_place_order_courses(uuid, jsonb, text, text), public.staff_courses(boolean), public.staff_check_courses(uuid),
  public.admin_get_courses(), public.admin_save_courses(jsonb, text, integer, smallint, text),
  public.admin_set_course(text, uuid, smallint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_fire_course(uuid, text, smallint, text), public.staff_courses_tick(),
  public.staff_place_order_courses(uuid, jsonb, text, text), public.staff_courses(boolean), public.staff_check_courses(uuid),
  public.admin_get_courses(), public.admin_save_courses(jsonb, text, integer, smallint, text),
  public.admin_set_course(text, uuid, smallint) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.guest_course_status(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_course_status(uuid, text) TO anon, authenticated, service_role;
