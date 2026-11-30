-- Round 3 (i3/pickup): take-away and pickup ordering with order-ahead slots.
--
-- A guest with no table (a separate QR or a link from the menu or website)
-- builds a cart, picks "as soon as possible" or a pickup time, gives a name and
-- a phone number, and confirms. They pay when they collect, in cash or on the
-- card terminal, and staff record it through the till's own path. No online
-- card payment here.
--
-- How it fits the existing order path (nothing of another workstream replaced):
--   * Each pickup order is its own check: a table_sessions row on the
--     restaurant's take-away table (tables.table_number 0, made on first use).
--     check_id = table_sessions.id (phase1.md 0), so E's record_payment,
--     check_view, the pay sheet, the till and the reports work unchanged.
--   * guest_place_pickup_order validates what is pickup's own (switch on, not
--     paused, hours, the slot not full, name and phone) under a per-restaurant
--     lock, then places the order through guest_place_order: options, menu
--     times, sold-out, prices for the day and every price rule are the same
--     server rules as at a table, and its errors reach the guest unchanged.
--   * The session is marked seen by staff, so the table-shaped hold heuristics
--     (second session on the same table, burst of sessions) never hold a
--     counter order; pickup has its own limits (capacity, 3 open orders per
--     phone, the pause).
--   * An order for a later slot is accepted at once and then held as
--     'pickup_scheduled' until fire_at (the slot minus the kitchen's prep
--     minutes): no ticket prints before then. pickup_release_due() releases
--     due orders; the staff pickup list, the guest status page and a pg_cron
--     job (where pg_cron exists) call it, so it runs in the offline demo too.
--   * Ready is the kitchen's own "ready" (staff_update_order_status), from the
--     kitchen display or the counter list. Collected needs the check paid in
--     full through record_payment, then serves the order and closes the check.
--
-- Personal data: the name and phone number are only what the order needs.
-- They go when the 90-day retention job (20261218000100) clears the order's
-- guest_name: a trigger on orders clears the pickup row's name and phone too.
--
-- Feature switch 'pickup' (off by default): venue_features' name check and
-- feature_switches() gain it (same rows as 20261217000200 plus 'pickup').

-- ------------------------------------------------------------- the switch

ALTER TABLE public.venue_features DROP CONSTRAINT venue_features_feature_check;
ALTER TABLE public.venue_features ADD CONSTRAINT venue_features_feature_check CHECK (feature IN (
  'modifiers', 'waiter_ordering', 'shared_cart', 'crm', 'crm.whatsapp', 'crm.viber', 'crm.email',
  'loyalty', 'discount_codes', 'dayparts', 'stock_86', 'till', 'card_tips', 'connector.pos_api',
  'fiscal.hr', 'fiscal.rs_esir', 'fiscal.ba_srp_ofs', 'fiscal.ba_fbih_tring', 'pickup'));

CREATE OR REPLACE FUNCTION public.feature_switches() RETURNS TABLE(feature text, default_on boolean, sort_order integer)
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT * FROM (VALUES
    ('waiter_ordering', true, 10),
    ('shared_cart', true, 20),
    ('pickup', false, 25),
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

-- ------------------------------------------------------------- tables

CREATE TABLE public.pickup_settings (
    venue_id uuid NOT NULL DEFAULT public.current_venue() PRIMARY KEY REFERENCES public.venues(id) ON DELETE CASCADE,
    slot_minutes integer NOT NULL DEFAULT 15 CHECK (slot_minutes IN (5, 10, 15, 20, 30, 60)),
    max_orders_per_slot integer CHECK (max_orders_per_slot IS NULL OR max_orders_per_slot BETWEEN 1 AND 200),
    max_items_per_slot integer CHECK (max_items_per_slot IS NULL OR max_items_per_slot BETWEEN 1 AND 1000),
    lead_minutes integer NOT NULL DEFAULT 15 CHECK (lead_minutes BETWEEN 0 AND 240),
    prep_minutes integer NOT NULL DEFAULT 10 CHECK (prep_minutes BETWEEN 0 AND 120),
    require_phone boolean NOT NULL DEFAULT true,
    paused_until timestamptz,
    table_id uuid REFERENCES public.tables(id) ON DELETE SET NULL,
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.pickup_settings IS 'Take-away: slot length, capacity, lead and prep time, pause. Written by admin_save_pickup / staff_pause_pickup only.';
COMMENT ON COLUMN public.pickup_settings.table_id IS 'The take-away table (table_number 0) every pickup check sits on; made by pickup_table() on first use.';

CREATE TABLE public.pickup_hours (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
    opens_at time without time zone NOT NULL,
    closes_at time without time zone NOT NULL,
    CONSTRAINT pickup_hours_order_check CHECK (closes_at > opens_at)
);
CREATE INDEX idx_pickup_hours_venue ON public.pickup_hours (venue_id, day_of_week);
COMMENT ON TABLE public.pickup_hours IS 'When guests can collect, per weekday (1 = Monday). Several windows a day allowed; no window crosses midnight.';

CREATE TABLE public.pickup_orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
    check_id uuid NOT NULL REFERENCES public.table_sessions(id) ON DELETE CASCADE,
    asap boolean NOT NULL DEFAULT false,
    pickup_at timestamptz NOT NULL,
    slot_start timestamptz NOT NULL,
    slot_end timestamptz NOT NULL,
    fire_at timestamptz NOT NULL,
    guest_name text CHECK (guest_name IS NULL OR char_length(guest_name) BETWEEN 1 AND 60),
    guest_phone text CHECK (guest_phone IS NULL OR guest_phone ~ '^\+?[0-9]{6,15}$'),
    item_count integer NOT NULL DEFAULT 0,
    status_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(18), 'hex'),
    client_order_id uuid NOT NULL,
    ready_at timestamptz,
    collected_at timestamptz,
    collected_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pickup_orders_client_key UNIQUE (venue_id, client_order_id)
);
CREATE INDEX idx_pickup_orders_slot ON public.pickup_orders (venue_id, slot_start);
CREATE INDEX idx_pickup_orders_open ON public.pickup_orders (venue_id, pickup_at) WHERE collected_at IS NULL;
CREATE INDEX idx_pickup_orders_phone ON public.pickup_orders (venue_id, guest_phone) WHERE collected_at IS NULL;
COMMENT ON TABLE public.pickup_orders IS 'One row per take-away order: its slot, the name and phone it needs, the guest''s status token. Name and phone cleared by the 90-day retention job (via orders.guest_name).';

/** One tiny row per pickup order, bumped when its status may have changed: the guest's status page listens to it. */
CREATE TABLE public.pickup_signals (
    pickup_id uuid PRIMARY KEY REFERENCES public.pickup_orders(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_pickup_signals_venue ON public.pickup_signals (venue_id);

ALTER TABLE public.pickup_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pickup_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pickup_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pickup_signals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read pickup settings" ON public.pickup_settings FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read pickup hours" ON public.pickup_hours FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read pickup orders" ON public.pickup_orders FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
-- The row says only "pickup <random id> changed at <time>": no name, number, dish or amount.
CREATE POLICY "Anyone hears a pickup signal" ON public.pickup_signals FOR SELECT USING (true);

REVOKE ALL ON TABLE public.pickup_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.pickup_hours FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.pickup_orders FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.pickup_signals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.pickup_settings TO authenticated;
GRANT SELECT ON TABLE public.pickup_hours TO authenticated;
GRANT SELECT ON TABLE public.pickup_orders TO authenticated;
GRANT SELECT ON TABLE public.pickup_signals TO anon, authenticated;
GRANT ALL ON TABLE public.pickup_settings TO service_role;
GRANT ALL ON TABLE public.pickup_hours TO service_role;
GRANT ALL ON TABLE public.pickup_orders TO service_role;
GRANT ALL ON TABLE public.pickup_signals TO service_role;

DO $pub$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.pickup_signals; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $pub$;

-- ------------------------------------------------------------- helpers

/** The restaurant's wall clock zone (the same one menu times use). */
CREATE FUNCTION public.pickup_tz() RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$ SELECT 'Europe/Sarajevo'::text $$;

/** The restaurant's pickup settings, or the defaults when it has saved none. */
CREATE FUNCTION public.pickup_settings_of(_venue uuid) RETURNS public.pickup_settings
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v public.pickup_settings;
BEGIN
  SELECT * INTO v FROM public.pickup_settings WHERE venue_id = _venue;
  IF NOT FOUND THEN
    v.venue_id := _venue;
    v.slot_minutes := 15;
    v.max_orders_per_slot := 6;
    v.max_items_per_slot := NULL;
    v.lead_minutes := 15;
    v.prep_minutes := 10;
    v.require_phone := true;
    v.paused_until := NULL;
    v.table_id := NULL;
  END IF;
  RETURN v;
END;
$$;

/**
 * Today's slots (the restaurant's day at _now): start, end, the orders and
 * items already in each (cancelled orders do not count), whether it is full,
 * and whether it can still be picked (starts at least lead_minutes from now).
 */
CREATE FUNCTION public.pickup_slot_grid(_venue uuid, _now timestamptz)
RETURNS TABLE(slot_start timestamptz, slot_end timestamptz, orders integer, items integer, is_full boolean, open boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_set public.pickup_settings := public.pickup_settings_of(_venue);
  v_local timestamp := _now AT TIME ZONE public.pickup_tz();
  v_day date := v_local::date;
  v_dow integer := extract(isodow FROM v_local)::integer;
  v_len interval := make_interval(mins => v_set.slot_minutes);
BEGIN
  RETURN QUERY
  WITH grid AS (
    SELECT DISTINCT (g AT TIME ZONE public.pickup_tz()) AS s
      FROM public.pickup_hours h
      CROSS JOIN LATERAL generate_series(v_day + h.opens_at, v_day + h.closes_at - v_len, v_len) AS g
     WHERE h.venue_id = _venue AND h.day_of_week = v_dow
  ), taken AS (
    SELECT po.slot_start AS s, count(*)::integer AS n, COALESCE(sum(po.item_count), 0)::integer AS q
      FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id
     WHERE po.venue_id = _venue AND o.status <> 'cancelled'
       AND po.slot_start >= (v_day::timestamp AT TIME ZONE public.pickup_tz())
       AND po.slot_start < ((v_day + 1)::timestamp AT TIME ZONE public.pickup_tz())
     GROUP BY po.slot_start
  )
  SELECT g.s, g.s + v_len, COALESCE(t.n, 0), COALESCE(t.q, 0),
         (v_set.max_orders_per_slot IS NOT NULL AND COALESCE(t.n, 0) >= v_set.max_orders_per_slot)
           OR (v_set.max_items_per_slot IS NOT NULL AND COALESCE(t.q, 0) >= v_set.max_items_per_slot),
         g.s >= _now + make_interval(mins => v_set.lead_minutes)
    FROM grid g LEFT JOIN taken t ON t.s = g.s
   ORDER BY g.s;
END;
$$;

/** The take-away table of a restaurant (table_number 0, or the next free number below it), made on first use. */
CREATE FUNCTION public.pickup_table(_venue uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_id uuid;
  v_no integer;
BEGIN
  SELECT s.table_id INTO v_id FROM public.pickup_settings s
    JOIN public.tables t ON t.id = s.table_id AND t.venue_id = _venue
   WHERE s.venue_id = _venue;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  SELECT COALESCE(min(table_number) - 1, 0) INTO v_no FROM public.tables WHERE venue_id = _venue AND table_number <= 0;
  INSERT INTO public.tables(table_number, venue_id) VALUES (v_no, _venue) RETURNING id INTO v_id;
  INSERT INTO public.pickup_settings(venue_id, table_id) VALUES (_venue, v_id)
  ON CONFLICT (venue_id) DO UPDATE SET table_id = EXCLUDED.table_id;
  RETURN v_id;
END;
$$;

/** Bump a pickup order's signal (the guest's status page reads its status again). */
CREATE FUNCTION public.pickup_signal(_pickup_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO public.pickup_signals AS s (pickup_id, venue_id, changed_at)
  SELECT po.id, po.venue_id, clock_timestamp() FROM public.pickup_orders po WHERE po.id = _pickup_id
  ON CONFLICT (pickup_id) DO UPDATE SET changed_at = EXCLUDED.changed_at;
END;
$$;

/**
 * Where a pickup order stands for its guest:
 * received (with the restaurant, or scheduled) · preparing · ready · collected · cancelled.
 */
CREATE FUNCTION public.pickup_status_of(_collected_at timestamptz, _status public.order_status) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE
    WHEN _collected_at IS NOT NULL THEN 'collected'
    WHEN _status = 'cancelled' THEN 'cancelled'
    WHEN _status IN ('ready', 'served') THEN 'ready'
    WHEN _status IN ('confirmed', 'preparing') THEN 'preparing'
    ELSE 'received' END;
$$;

/** The lines of an order as a pickup screen shows them (names in three languages, options, quantity). */
CREATE FUNCTION public.pickup_lines(_order_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'name', mi.name, 'name_bs', mi.name_bs, 'name_ar', mi.name_ar,
           'quantity', oi.quantity - COALESCE(oi.voided_quantity, 0),
           'modifiers', oi.modifiers, 'notes', oi.notes,
           'line_total_minor', round(oi.unit_price * (oi.quantity - COALESCE(oi.voided_quantity, 0)) * 100)::bigint)
           ORDER BY oi.created_at, oi.id), '[]'::jsonb)
    FROM public.order_items oi JOIN public.menu_items mi ON mi.id = oi.menu_item_id
   WHERE oi.order_id = _order_id AND oi.quantity > COALESCE(oi.voided_quantity, 0);
$$;

/** What the guest's status page and the placement answer carry. */
CREATE FUNCTION public.pickup_guest_view(_pickup_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'pickup_id', po.id,
    'status_token', po.status_token,
    'pickup_number', o.order_code,
    'status', public.pickup_status_of(po.collected_at, o.status),
    'scheduled', o.released_to_kitchen_at IS NULL AND o.status <> 'cancelled',
    'asap', po.asap,
    'pickup_at', po.pickup_at,
    'slot_start', po.slot_start,
    'slot_end', po.slot_end,
    'guest_name', po.guest_name,
    'venue_name', v.name,
    'lines', public.pickup_lines(o.id),
    'total_minor', public.to_minor(o.total),
    'currency', public.a_venue_currency(po.venue_id),
    'paid', o.payment_status = 'paid',
    'created_at', po.created_at,
    'ready_at', po.ready_at,
    'collected_at', po.collected_at)
    FROM public.pickup_orders po
    JOIN public.orders o ON o.id = po.order_id
    JOIN public.venues v ON v.id = po.venue_id
   WHERE po.id = _pickup_id;
$$;

-- --------------------------------------------------------- release

/**
 * Send to the kitchen every scheduled pickup order of a restaurant whose time
 * has come (fire_at = slot start minus prep minutes). Idempotent; returns how
 * many it released. Called by the staff pickup list, the guest status page and
 * the pg_cron job; never releases a cancelled order or one held for another reason.
 */
CREATE FUNCTION public.pickup_release_due(_venue uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_row record;
  v_n integer := 0;
BEGIN
  FOR v_row IN
    SELECT po.id AS pickup_id, o.id AS order_id
      FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id
     WHERE po.venue_id = _venue
       AND o.held_reason = 'pickup_scheduled' AND o.released_to_kitchen_at IS NULL
       AND o.status <> 'cancelled'
       AND po.fire_at <= public.menu_time_now()
     ORDER BY po.fire_at
     FOR UPDATE OF o SKIP LOCKED
  LOOP
    PERFORM set_config('tirumi.financial_ctx', 'on', true);
    UPDATE public.orders SET released_to_kitchen_at = now(), held_reason = NULL WHERE id = v_row.order_id;
    PERFORM public.enqueue_station_tickets(v_row.order_id);
    PERFORM public.write_audit('pickup.released', 'order', v_row.order_id, NULL,
      jsonb_build_object('pickup_id', v_row.pickup_id), NULL);
    PERFORM public.pickup_signal(v_row.pickup_id);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

CREATE FUNCTION public.run_scheduled_pickup_release() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_n integer := 0;
BEGIN
  FOR v_venue IN
    SELECT DISTINCT po.venue_id FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id
     WHERE o.held_reason = 'pickup_scheduled' AND o.released_to_kitchen_at IS NULL AND po.fire_at <= public.menu_time_now()
  LOOP
    PERFORM public.use_venue(v_venue);
    v_n := v_n + public.pickup_release_due(v_venue);
  END LOOP;
  RETURN v_n;
END;
$$;

-- ------------------------------------------------------------- guest

/** What the guest's take-away screen needs: is it on, today's slots (full or free, never counts), ASAP. */
CREATE FUNCTION public.guest_get_pickup() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.menu_venue();
  v_now timestamptz := public.menu_time_now();
  v_set public.pickup_settings;
  v_on boolean;
  v_paused boolean;
  v_ready timestamptz;
  v_asap boolean := false;
  v_slots jsonb;
  v_any boolean;
BEGIN
  IF v_venue IS NULL THEN RETURN jsonb_build_object('enabled', false); END IF;
  v_set := public.pickup_settings_of(v_venue);
  v_on := public.feature_enabled(v_venue, 'pickup');
  v_paused := v_set.paused_until IS NOT NULL AND v_set.paused_until > v_now;
  v_ready := v_now + make_interval(mins => v_set.lead_minutes);

  SELECT COALESCE(jsonb_agg(jsonb_build_object('start', g.slot_start, 'end', g.slot_end,
           'available', g.open AND NOT g.is_full AND NOT v_paused, 'full', g.is_full) ORDER BY g.slot_start)
           FILTER (WHERE g.slot_end > v_now), '[]'::jsonb),
         bool_or(g.slot_start <= v_ready AND v_ready < g.slot_end AND NOT g.is_full AND g.slot_start <= v_now + make_interval(mins => v_set.lead_minutes))
    INTO v_slots, v_any
    FROM public.pickup_slot_grid(v_venue, v_now) g;
  -- ASAP: the kitchen is collecting now (a window is open), and the slot it would be ready in has room.
  v_asap := v_on AND NOT v_paused AND COALESCE(v_any, false) AND EXISTS (
    SELECT 1 FROM public.pickup_hours h
     WHERE h.venue_id = v_venue
       AND h.day_of_week = extract(isodow FROM v_now AT TIME ZONE public.pickup_tz())::integer
       AND h.opens_at <= (v_now AT TIME ZONE public.pickup_tz())::time
       AND (v_ready AT TIME ZONE public.pickup_tz())::time < h.closes_at
       AND (v_ready AT TIME ZONE public.pickup_tz())::date = (v_now AT TIME ZONE public.pickup_tz())::date);

  RETURN jsonb_build_object(
    'enabled', v_on,
    'venue_id', v_venue,
    'venue_name', (SELECT name FROM public.venues WHERE id = v_venue),
    'now', v_now,
    'time_zone', public.pickup_tz(),
    'paused_until', CASE WHEN v_paused THEN v_set.paused_until END,
    'slot_minutes', v_set.slot_minutes,
    'lead_minutes', v_set.lead_minutes,
    'require_phone', v_set.require_phone,
    'asap', jsonb_build_object('available', v_asap, 'ready_by', v_ready),
    'slots', CASE WHEN v_on THEN v_slots ELSE '[]'::jsonb END,
    'currency', public.a_venue_currency(v_venue),
    'ordering_enabled', COALESCE((SELECT ordering_enabled FROM public.restaurant_settings WHERE venue_id = v_venue), true));
END;
$$;

/**
 * Place a take-away order. _pickup_at NULL = as soon as possible, otherwise the
 * start of one of today's slots. _client_order_id is the checkout's key: a
 * replay returns the order already placed. Errors a screen can say:
 *   'Pickup off' · 'Pickup paused' · 'Pickup slot full' · 'Pickup slot unavailable'
 *   · 'Pickup name required' · 'Pickup phone invalid' · 'Pickup too many open orders'
 * and every error of guest_place_order (Unavailable: …, Prices changed, Ordering is paused, …).
 */
CREATE FUNCTION public.guest_place_pickup_order(_items jsonb, _pickup_at timestamptz, _guest_name text, _phone text,
                                                 _client_order_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.menu_venue();
  v_now timestamptz := public.menu_time_now();
  v_set public.pickup_settings;
  v_existing uuid;
  v_name text := nullif(left(btrim(coalesce(_guest_name, '')), 60), '');
  v_phone text := nullif(regexp_replace(coalesce(_phone, ''), '[^0-9+]', '', 'g'), '');
  v_qty integer;
  v_ready timestamptz;
  v_slot record;
  v_asap boolean := _pickup_at IS NULL;
  v_open integer;
  v_table uuid;
  v_session uuid;
  v_token text;
  v_order jsonb;
  v_order_id uuid;
  v_pickup uuid;
  v_fire timestamptz;
BEGIN
  IF v_venue IS NULL THEN
    RAISE EXCEPTION 'Pickup off' USING ERRCODE = 'feature_not_supported';
  END IF;
  PERFORM public.use_venue(v_venue);
  IF _client_order_id IS NULL THEN
    RAISE EXCEPTION 'A checkout key is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A retry of a checkout that already went through: the same order, nothing new.
  SELECT id INTO v_existing FROM public.pickup_orders WHERE venue_id = v_venue AND client_order_id = _client_order_id;
  IF FOUND THEN
    RETURN public.pickup_guest_view(v_existing) || jsonb_build_object('replayed', true);
  END IF;

  IF NOT public.feature_enabled(v_venue, 'pickup') THEN
    RAISE EXCEPTION 'Pickup off' USING ERRCODE = 'feature_not_supported';
  END IF;
  v_set := public.pickup_settings_of(v_venue);
  IF v_set.paused_until IS NOT NULL AND v_set.paused_until > v_now THEN
    RAISE EXCEPTION 'Pickup paused' USING ERRCODE = 'object_not_in_prerequisite_state',
      DETAIL = to_char(v_set.paused_until AT TIME ZONE public.pickup_tz(), 'HH24:MI');
  END IF;

  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Pickup name required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_phone IS NOT NULL AND v_phone !~ '^\+?[0-9]{6,15}$' THEN
    RAISE EXCEPTION 'Pickup phone invalid' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_phone IS NULL AND v_set.require_phone THEN
    RAISE EXCEPTION 'Pickup phone invalid' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_typeof(_items) <> 'array' THEN
    RAISE EXCEPTION 'Order items must be an array';
  END IF;
  -- Counted as guest_place_order counts them (1 to 10 per line).
  SELECT COALESCE(sum(LEAST(GREATEST(COALESCE((item->>'quantity')::int, 1), 1), 10)), 0)::int
    INTO v_qty FROM jsonb_array_elements(_items) AS item;

  -- One placement at a time per restaurant: two guests cannot both take the last place in a slot.
  PERFORM pg_advisory_xact_lock(hashtext('tirumi.pickup:' || v_venue::text));

  v_ready := v_now + make_interval(mins => v_set.lead_minutes);
  IF v_asap THEN
    SELECT * INTO v_slot FROM public.pickup_slot_grid(v_venue, v_now) g
     WHERE g.slot_start <= v_ready AND v_ready < g.slot_end
     ORDER BY g.slot_start LIMIT 1;
    IF NOT FOUND OR NOT EXISTS (
      SELECT 1 FROM public.pickup_hours h
       WHERE h.venue_id = v_venue
         AND h.day_of_week = extract(isodow FROM v_now AT TIME ZONE public.pickup_tz())::integer
         AND h.opens_at <= (v_now AT TIME ZONE public.pickup_tz())::time
         AND (v_ready AT TIME ZONE public.pickup_tz())::time < h.closes_at)
    THEN
      RAISE EXCEPTION 'Pickup slot unavailable' USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    SELECT * INTO v_slot FROM public.pickup_slot_grid(v_venue, v_now) g WHERE g.slot_start = _pickup_at;
    IF NOT FOUND OR NOT v_slot.open THEN
      RAISE EXCEPTION 'Pickup slot unavailable' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF (v_set.max_orders_per_slot IS NOT NULL AND v_slot.orders + 1 > v_set.max_orders_per_slot)
     OR (v_set.max_items_per_slot IS NOT NULL AND v_slot.items + v_qty > v_set.max_items_per_slot) THEN
    RAISE EXCEPTION 'Pickup slot full' USING ERRCODE = 'check_violation',
      DETAIL = to_char(v_slot.slot_start AT TIME ZONE public.pickup_tz(), 'HH24:MI');
  END IF;

  IF v_phone IS NOT NULL THEN
    SELECT count(*) INTO v_open FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id
     WHERE po.venue_id = v_venue AND po.guest_phone = v_phone AND po.collected_at IS NULL
       AND o.status <> 'cancelled' AND po.created_at > now() - interval '1 day';
    IF v_open >= 3 THEN
      RAISE EXCEPTION 'Pickup too many open orders' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- The order's own check, on the take-away table. Seen by staff: a counter
  -- order is not a stranger at a table, and pickup has its own limits above.
  v_table := public.pickup_table(v_venue);
  INSERT INTO public.table_sessions(table_id, venue_id, guest_name, staff_seen_at)
  VALUES (v_table, v_venue, v_name, now())
  RETURNING id, token INTO v_session, v_token;

  -- The same placement as at a table: options, menu times, sold out, prices for the day.
  v_order := public.guest_place_order(v_session, v_token, v_name, 'cash', _items, 0, _client_order_id);
  v_order_id := (v_order->>'order_id')::uuid;

  v_fire := CASE WHEN v_asap THEN v_now
                 ELSE v_slot.slot_start - make_interval(mins => v_set.prep_minutes) END;

  INSERT INTO public.pickup_orders(venue_id, order_id, check_id, asap, pickup_at, slot_start, slot_end, fire_at,
                                   guest_name, guest_phone, item_count, client_order_id)
  VALUES (v_venue, v_order_id, v_session, v_asap, CASE WHEN v_asap THEN v_ready ELSE v_slot.slot_start END,
          v_slot.slot_start, v_slot.slot_end, v_fire, v_name, v_phone, v_qty, _client_order_id)
  RETURNING id INTO v_pickup;

  -- Later than its fire time: no ticket yet. The order waits, held, until pickup_release_due sends it.
  IF v_fire > v_now AND (v_order->>'held')::boolean IS NOT TRUE THEN
    PERFORM set_config('tirumi.financial_ctx', 'on', true);
    UPDATE public.orders SET released_to_kitchen_at = NULL, held_reason = 'pickup_scheduled', held_at = now()
     WHERE id = v_order_id AND released_to_kitchen_at IS NOT NULL;
    DELETE FROM public.order_ticket_events WHERE order_id = v_order_id AND status = 'queued';
  END IF;

  PERFORM public.pickup_signal(v_pickup);
  RETURN public.pickup_guest_view(v_pickup);
END;
$$;

/** The guest's status page: their order by its token (no sign-in; the token is the proof). */
CREATE FUNCTION public.guest_pickup_status(_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_po public.pickup_orders;
BEGIN
  IF _token IS NULL OR char_length(_token) < 20 OR char_length(_token) > 80 THEN
    RAISE EXCEPTION 'Pickup order not found' USING ERRCODE = 'no_data_found';
  END IF;
  SELECT * INTO v_po FROM public.pickup_orders WHERE status_token = _token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pickup order not found' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM public.use_venue(v_po.venue_id);
  -- Its time may have come while nobody had the pickup list open.
  PERFORM public.pickup_release_due(v_po.venue_id);
  RETURN public.pickup_guest_view(v_po.id);
END;
$$;

-- ------------------------------------------------------------- staff

/** The restaurant a staff call is for, or an error. */
CREATE FUNCTION public.pickup_staff_venue() RETURNS uuid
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

/** A pickup order a member of staff may act on (their restaurant), locked. */
CREATE FUNCTION public.pickup_staff_order(_pickup_id uuid) RETURNS public.pickup_orders
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_po public.pickup_orders;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_po FROM public.pickup_orders WHERE id = _pickup_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pickup order not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_po.venue_id) OR v_po.venue_id IS DISTINCT FROM public.current_venue() THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_po.venue_id);
  RETURN v_po;
END;
$$;

/** One order as the counter list shows it. */
CREATE FUNCTION public.pickup_staff_view(_pickup_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'pickup_id', po.id, 'order_id', o.id, 'check_id', po.check_id,
    'pickup_number', o.order_code,
    'status', public.pickup_status_of(po.collected_at, o.status),
    'order_status', o.status,
    'scheduled', o.released_to_kitchen_at IS NULL AND o.status <> 'cancelled',
    'asap', po.asap, 'pickup_at', po.pickup_at, 'slot_start', po.slot_start, 'slot_end', po.slot_end, 'fire_at', po.fire_at,
    'guest_name', po.guest_name, 'guest_phone', po.guest_phone,
    'item_count', po.item_count,
    'lines', public.pickup_lines(o.id),
    'total_minor', public.to_minor(o.total),
    'due_minor', (SELECT t.due_minor FROM public.till_check_totals(po.check_id) t),
    'paid', o.payment_status = 'paid',
    'currency', public.a_venue_currency(po.venue_id),
    'created_at', po.created_at, 'ready_at', po.ready_at, 'collected_at', po.collected_at)
    FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id
   WHERE po.id = _pickup_id;
$$;

/**
 * The counter's pickup list: today's pickup orders and any still waiting to be
 * collected, by pickup time, plus the pause. Releases due scheduled orders first.
 */
CREATE FUNCTION public.staff_pickup_board() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.pickup_staff_venue();
  v_now timestamptz := public.menu_time_now();
  v_set public.pickup_settings;
  v_day_start timestamptz;
BEGIN
  PERFORM public.pickup_release_due(v_venue);
  v_set := public.pickup_settings_of(v_venue);
  v_day_start := ((v_now AT TIME ZONE public.pickup_tz())::date)::timestamp AT TIME ZONE public.pickup_tz();
  RETURN jsonb_build_object(
    'enabled', public.feature_enabled(v_venue, 'pickup'),
    'venue_id', v_venue,
    'now', v_now,
    'paused_until', CASE WHEN v_set.paused_until > v_now THEN v_set.paused_until END,
    'orders', COALESCE((
      SELECT jsonb_agg(public.pickup_staff_view(po.id) ORDER BY po.pickup_at, po.created_at)
        FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id
       WHERE po.venue_id = v_venue
         AND (po.pickup_at >= v_day_start
              OR (po.collected_at IS NULL AND o.status <> 'cancelled' AND po.created_at > now() - interval '2 days'))), '[]'::jsonb));
END;
$$;

/** Mark a pickup order ready (sends a scheduled one to the kitchen first). The kitchen's own "ready" does the same. */
CREATE FUNCTION public.staff_pickup_ready(_pickup_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_po public.pickup_orders := public.pickup_staff_order(_pickup_id);
  v_replay jsonb;
  v_order public.orders;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('staff_pickup_ready', _idempotency_key, jsonb_build_object('pickup', _pickup_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_po.order_id FOR UPDATE;
  IF v_order.status = 'cancelled' OR v_po.collected_at IS NOT NULL THEN
    RAISE EXCEPTION 'This pickup order is closed' USING ERRCODE = 'check_violation';
  END IF;
  IF v_order.released_to_kitchen_at IS NULL AND v_order.held_reason = 'pickup_scheduled' THEN
    PERFORM set_config('tirumi.financial_ctx', 'on', true);
    UPDATE public.orders SET released_to_kitchen_at = now(), held_reason = NULL WHERE id = v_order.id;
    PERFORM public.enqueue_station_tickets(v_order.id);
    PERFORM set_config('tirumi.financial_ctx', '', true);
  END IF;
  IF v_order.status NOT IN ('ready', 'served') THEN
    PERFORM public.staff_update_order_status(v_order.id, 'ready');
  END IF;
  UPDATE public.pickup_orders SET ready_at = COALESCE(ready_at, now()) WHERE id = _pickup_id;
  PERFORM public.write_audit('pickup.ready', 'pickup_order', _pickup_id, NULL,
    jsonb_build_object('order_id', v_order.id), NULL, NULL, _idempotency_key);
  PERFORM public.pickup_signal(_pickup_id);
  v_result := public.pickup_staff_view(_pickup_id);
  RETURN public.idem_finish('staff_pickup_ready', _idempotency_key, v_result);
END;
$$;

/**
 * The guest has their order. The check must be paid in full first, through
 * the till's record_payment (cash or card terminal); then the order is served
 * and its check closed.
 */
CREATE FUNCTION public.staff_pickup_collect(_pickup_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_po public.pickup_orders := public.pickup_staff_order(_pickup_id);
  v_replay jsonb;
  v_order public.orders;
  v_due bigint;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('staff_pickup_collect', _idempotency_key, jsonb_build_object('pickup', _pickup_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_po.order_id FOR UPDATE;
  IF v_order.status = 'cancelled' THEN
    RAISE EXCEPTION 'This pickup order was cancelled' USING ERRCODE = 'check_violation';
  END IF;
  IF v_po.collected_at IS NOT NULL THEN
    RAISE EXCEPTION 'This pickup order was already collected' USING ERRCODE = 'check_violation';
  END IF;
  IF v_order.released_to_kitchen_at IS NULL THEN
    RAISE EXCEPTION 'This order has not been made yet' USING ERRCODE = 'check_violation';
  END IF;
  SELECT t.due_minor INTO v_due FROM public.till_check_totals(v_po.check_id) t;
  IF v_due > 0 THEN
    RAISE EXCEPTION 'Pickup not paid' USING ERRCODE = 'check_violation', DETAIL = v_due::text;
  END IF;

  IF v_order.status NOT IN ('ready', 'served') THEN
    PERFORM public.staff_update_order_status(v_order.id, 'ready');
  END IF;
  IF v_order.status <> 'served' THEN
    PERFORM public.staff_update_order_status(v_order.id, 'served');
  END IF;
  UPDATE public.pickup_orders
     SET ready_at = COALESCE(ready_at, now()), collected_at = now(), collected_by = auth.uid()
   WHERE id = _pickup_id;
  PERFORM public.staff_close_session(v_po.check_id);
  PERFORM public.write_audit('pickup.collected', 'pickup_order', _pickup_id, NULL,
    jsonb_build_object('order_id', v_order.id, 'check_id', v_po.check_id), NULL, NULL, _idempotency_key);
  PERFORM public.pickup_signal(_pickup_id);
  v_result := public.pickup_staff_view(_pickup_id);
  RETURN public.idem_finish('staff_pickup_collect', _idempotency_key, v_result);
END;
$$;

/** Cancel a pickup order (never collected, or the guest called), with a reason, through the till's cancel_order; frees its check. */
CREATE FUNCTION public.staff_pickup_cancel(_pickup_id uuid, _reason text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_po public.pickup_orders := public.pickup_staff_order(_pickup_id);
  v_replay jsonb;
  v_reason text := nullif(left(btrim(coalesce(_reason, '')), 500), '');
  v_result jsonb;
BEGIN
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'A reason is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_replay := public.idem_begin('staff_pickup_cancel', _idempotency_key, jsonb_build_object('pickup', _pickup_id, 'reason', v_reason));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_po.collected_at IS NOT NULL THEN
    RAISE EXCEPTION 'This pickup order was already collected' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM public.cancel_order(v_po.order_id, v_reason);
  PERFORM public.staff_close_session(v_po.check_id);
  PERFORM public.write_audit('pickup.cancelled', 'pickup_order', _pickup_id, NULL,
    jsonb_build_object('order_id', v_po.order_id), v_reason, NULL, _idempotency_key);
  PERFORM public.pickup_signal(_pickup_id);
  v_result := public.pickup_staff_view(_pickup_id);
  RETURN public.idem_finish('staff_pickup_cancel', _idempotency_key, v_result);
END;
$$;

/** "Not taking pickup orders for 30 min": any member of staff. 0 = take them again. */
CREATE FUNCTION public.staff_pause_pickup(_minutes integer, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.pickup_staff_venue();
  v_replay jsonb;
  v_until timestamptz;
  v_result jsonb;
BEGIN
  IF _minutes IS NULL OR _minutes < 0 OR _minutes > 240 THEN
    RAISE EXCEPTION 'Pause for 0 to 240 minutes' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_replay := public.idem_begin('staff_pause_pickup', _idempotency_key, jsonb_build_object('minutes', _minutes));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  v_until := CASE WHEN _minutes = 0 THEN NULL ELSE public.menu_time_now() + make_interval(mins => _minutes) END;
  INSERT INTO public.pickup_settings AS s (venue_id, paused_until, updated_by, updated_at)
  VALUES (v_venue, v_until, auth.uid(), now())
  ON CONFLICT (venue_id) DO UPDATE SET paused_until = EXCLUDED.paused_until, updated_by = EXCLUDED.updated_by, updated_at = now();
  PERFORM public.write_audit(CASE WHEN v_until IS NULL THEN 'pickup.resumed' ELSE 'pickup.paused' END,
    'venue', v_venue, NULL, jsonb_build_object('paused_until', v_until, 'minutes', _minutes), NULL, NULL, _idempotency_key);
  -- Open menus and take-away screens read again (the menu's own live signal).
  IF to_regprocedure('public.menu_time_signal(uuid)') IS NOT NULL THEN
    PERFORM public.menu_time_signal(v_venue);
  END IF;
  v_result := jsonb_build_object('paused_until', v_until);
  RETURN public.idem_finish('staff_pause_pickup', _idempotency_key, v_result);
END;
$$;

-- ------------------------------------------------------------- admin

CREATE FUNCTION public.pickup_admin_venue() RETURNS uuid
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
    RAISE EXCEPTION 'Only a manager of this restaurant can change take-away' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  RETURN v_venue;
END;
$$;

/** The admin's take-away settings: the switch, the settings, the hours, and today's slots with their counts. */
CREATE FUNCTION public.admin_get_pickup() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.pickup_admin_venue();
  v_set public.pickup_settings := public.pickup_settings_of(v_venue);
  v_now timestamptz := public.menu_time_now();
BEGIN
  RETURN jsonb_build_object(
    'enabled', public.feature_enabled(v_venue, 'pickup'),
    'venue_slug', (SELECT slug FROM public.venues WHERE id = v_venue),
    'settings', jsonb_build_object(
      'slot_minutes', v_set.slot_minutes, 'max_orders_per_slot', v_set.max_orders_per_slot,
      'max_items_per_slot', v_set.max_items_per_slot, 'lead_minutes', v_set.lead_minutes,
      'prep_minutes', v_set.prep_minutes, 'require_phone', v_set.require_phone,
      'paused_until', CASE WHEN v_set.paused_until > v_now THEN v_set.paused_until END,
      'updated_at', (SELECT updated_at FROM public.pickup_settings WHERE venue_id = v_venue)),
    'hours', COALESCE((SELECT jsonb_agg(jsonb_build_object('day_of_week', h.day_of_week,
               'opens_at', to_char(h.opens_at, 'HH24:MI'), 'closes_at', to_char(h.closes_at, 'HH24:MI'))
               ORDER BY h.day_of_week, h.opens_at) FROM public.pickup_hours h WHERE h.venue_id = v_venue), '[]'::jsonb),
    'today', COALESCE((SELECT jsonb_agg(jsonb_build_object('start', g.slot_start, 'end', g.slot_end, 'orders', g.orders,
               'items', g.items, 'full', g.is_full) ORDER BY g.slot_start)
               FROM public.pickup_slot_grid(v_venue, v_now) g), '[]'::jsonb),
    'now', v_now);
END;
$$;

/**
 * Save the take-away settings and hours (the hours list replaces the old one).
 * _settings: { slot_minutes, max_orders_per_slot (null = no limit), max_items_per_slot, lead_minutes, prep_minutes, require_phone }
 * _hours:    [{ day_of_week 1-7, opens_at 'HH:MM', closes_at 'HH:MM' }]
 */
CREATE FUNCTION public.admin_save_pickup(_settings jsonb, _hours jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.pickup_admin_venue();
  v_replay jsonb;
  v_before jsonb;
  v_h jsonb;
  v_n integer := 0;
BEGIN
  IF jsonb_typeof(_settings) IS DISTINCT FROM 'object' OR jsonb_typeof(_hours) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Settings must be an object and hours a list' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_array_length(_hours) > 42 THEN
    RAISE EXCEPTION 'At most 6 windows a day' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_replay := public.idem_begin('admin_save_pickup', _idempotency_key, jsonb_build_object('settings', _settings, 'hours', _hours));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  v_before := to_jsonb(public.pickup_settings_of(v_venue)) - 'table_id' - 'updated_by' - 'updated_at' - 'venue_id';

  BEGIN
    INSERT INTO public.pickup_settings AS s (venue_id, slot_minutes, max_orders_per_slot, max_items_per_slot,
                                             lead_minutes, prep_minutes, require_phone, updated_by, updated_at)
    VALUES (v_venue,
            COALESCE((_settings->>'slot_minutes')::integer, 15),
            (_settings->>'max_orders_per_slot')::integer,
            (_settings->>'max_items_per_slot')::integer,
            COALESCE((_settings->>'lead_minutes')::integer, 15),
            COALESCE((_settings->>'prep_minutes')::integer, 10),
            COALESCE((_settings->>'require_phone')::boolean, true),
            auth.uid(), now())
    ON CONFLICT (venue_id) DO UPDATE SET
      slot_minutes = EXCLUDED.slot_minutes, max_orders_per_slot = EXCLUDED.max_orders_per_slot,
      max_items_per_slot = EXCLUDED.max_items_per_slot, lead_minutes = EXCLUDED.lead_minutes,
      prep_minutes = EXCLUDED.prep_minutes, require_phone = EXCLUDED.require_phone,
      updated_by = EXCLUDED.updated_by, updated_at = now();

    DELETE FROM public.pickup_hours WHERE venue_id = v_venue;
    FOR v_h IN SELECT value FROM jsonb_array_elements(_hours) LOOP
      INSERT INTO public.pickup_hours(venue_id, day_of_week, opens_at, closes_at)
      VALUES (v_venue, (v_h->>'day_of_week')::smallint, (v_h->>'opens_at')::time, (v_h->>'closes_at')::time);
      v_n := v_n + 1;
    END LOOP;
  EXCEPTION
    WHEN check_violation THEN
      RAISE EXCEPTION 'Check the numbers: slot length 5 to 60 minutes, lead up to 240, prep up to 120, and every window must close after it opens'
        USING ERRCODE = 'invalid_parameter_value';
    WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN
      RAISE EXCEPTION 'A number or a time is not readable' USING ERRCODE = 'invalid_parameter_value';
  END;
  IF EXISTS (SELECT 1 FROM public.pickup_hours a JOIN public.pickup_hours b
              ON a.venue_id = b.venue_id AND a.day_of_week = b.day_of_week AND a.id < b.id
             AND a.opens_at < b.closes_at AND b.opens_at < a.closes_at
             WHERE a.venue_id = v_venue) THEN
    RAISE EXCEPTION 'Two windows on the same day overlap' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  PERFORM public.write_audit('pickup.settings_saved', 'venue', v_venue, v_before,
    to_jsonb(public.pickup_settings_of(v_venue)) - 'table_id' - 'updated_by' - 'updated_at' - 'venue_id' - 'paused_until'
      || jsonb_build_object('windows', v_n), NULL, NULL, _idempotency_key);
  IF to_regprocedure('public.menu_time_signal(uuid)') IS NOT NULL THEN
    PERFORM public.menu_time_signal(v_venue);
  END IF;
  RETURN public.idem_finish('admin_save_pickup', _idempotency_key, public.admin_get_pickup());
END;
$$;

-- ------------------------------------------------------------- triggers on orders

/**
 * A pickup order's status changed (the kitchen started it, made it ready,
 * staff released it): stamp ready_at and bump the guest's signal. And when the
 * retention job clears the order's guest name, the pickup row's name and phone go too.
 */
CREATE FUNCTION public.pickup_on_order_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_id uuid;
BEGIN
  SELECT id INTO v_id FROM public.pickup_orders WHERE order_id = NEW.id;
  IF v_id IS NULL THEN RETURN NULL; END IF;
  IF OLD.guest_name IS NOT NULL AND NEW.guest_name IS NULL THEN
    UPDATE public.pickup_orders SET guest_name = NULL, guest_phone = NULL WHERE id = v_id;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status OR NEW.released_to_kitchen_at IS DISTINCT FROM OLD.released_to_kitchen_at THEN
    IF NEW.status IN ('ready', 'served') THEN
      UPDATE public.pickup_orders SET ready_at = COALESCE(ready_at, now()) WHERE id = v_id AND ready_at IS NULL;
    END IF;
    PERFORM public.pickup_signal(v_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER zz_pickup_on_order_change AFTER UPDATE ON public.orders
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status
                     OR OLD.released_to_kitchen_at IS DISTINCT FROM NEW.released_to_kitchen_at
                     OR (OLD.guest_name IS NOT NULL AND NEW.guest_name IS NULL))
  EXECUTE FUNCTION public.pickup_on_order_change();

-- ------------------------------------------------------------- grants

REVOKE ALL ON FUNCTION public.pickup_tz() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pickup_settings_of(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pickup_slot_grid(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pickup_table(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pickup_signal(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pickup_status_of(timestamptz, public.order_status) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pickup_lines(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pickup_guest_view(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pickup_release_due(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.run_scheduled_pickup_release() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pickup_staff_venue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pickup_staff_order(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pickup_staff_view(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pickup_admin_venue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pickup_on_order_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guest_get_pickup() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_place_pickup_order(jsonb, timestamptz, text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_pickup_status(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_pickup_board() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_pickup_ready(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_pickup_collect(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_pickup_cancel(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_pause_pickup(integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_get_pickup() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_pickup(jsonb, jsonb, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.pickup_tz() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.pickup_status_of(timestamptz, public.order_status) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.pickup_settings_of(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.pickup_slot_grid(uuid, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.pickup_table(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.pickup_signal(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.pickup_lines(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.pickup_guest_view(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.pickup_release_due(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.run_scheduled_pickup_release() TO service_role;
GRANT EXECUTE ON FUNCTION public.pickup_staff_venue() TO service_role;
GRANT EXECUTE ON FUNCTION public.pickup_staff_order(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.pickup_staff_view(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.pickup_admin_venue() TO service_role;
GRANT EXECUTE ON FUNCTION public.guest_get_pickup() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_place_pickup_order(jsonb, timestamptz, text, text, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_pickup_status(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_pickup_board() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_pickup_ready(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_pickup_collect(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_pickup_cancel(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_pause_pickup(integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_pickup() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_pickup(jsonb, jsonb, text) TO authenticated, service_role;

-- Every minute where pg_cron exists: scheduled pickup orders reach the kitchen on time even with no screen open.
DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      EXECUTE $q$SELECT cron.schedule('tirumi-pickup-release', '* * * * *', 'SELECT public.run_scheduled_pickup_release()')$q$;
    EXCEPTION WHEN others THEN NULL;
    END;
  END IF;
END $cron$;
