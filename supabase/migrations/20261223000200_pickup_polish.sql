-- Round 3 (i3/pickup), polish: the take-away table stays out of every list of tables, the Features page
-- asks before pickup is switched off with orders open, and guests can order ahead for the coming days.
--
-- 1. The hidden take-away table. tables.is_takeaway marks it (set only by pickup_table()). Every list of
--    tables, every count of tables and every per-table report leaves it out: the client reads the real tables
--    through one helper (src/lib/dining-tables.ts, .eq('is_takeaway', false)) and the functions below
--    filter it in SQL. Pickup orders themselves still show wherever ORDERS are listed (the kitchen, the
--    counter list), labelled take-away there. Functions replaced here were copied from their latest
--    definition with only the marked filter added: sales_analytics (table turnover), staff_open_tables
--    (close all tables), till_open_checks (the till lists tables; pickup has its own counter list),
--    admin_get_onboarding / admin_onboarding_test_start / admin_go_live (the test order and the go-live
--    check need a real table).
-- 2. feature_switch_state (the Features page) gets a 'pickup' branch: open orders and orders waiting for a
--    later day make it "in use", so the page asks before switching it off.
-- 3. Order ahead: pickup_settings.max_days_ahead (0 = today only, up to 7). pickup_slot_grid_day() is the
--    slot grid of any one day; guest_get_pickup lists the coming days; guest_place_pickup_order accepts a
--    slot of any allowed day (the order waits, held, until its slot minus the prep time, as for a later slot
--    today). The nightly stale-order cleanup and the "needs attention" list now count an order's age from
--    its pickup time, so an order placed for Friday is not cancelled on Tuesday night.


-- ------------------------------------------------------------- 1. the hidden take-away table

ALTER TABLE public.tables ADD COLUMN is_takeaway boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.tables.is_takeaway IS 'The restaurant''s hidden take-away table (see pickup_table()): checks of pickup orders sit on it. Never listed or counted as a table.';

UPDATE public.tables t SET is_takeaway = true FROM public.pickup_settings s WHERE s.table_id = t.id;
CREATE UNIQUE INDEX tables_one_takeaway_per_venue ON public.tables (venue_id) WHERE is_takeaway;

/** Only pickup_table() may mark a table as the take-away table (or change it): staff can neither hide a real table nor reveal this one. */
CREATE FUNCTION public.guard_takeaway_table() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.is_takeaway) OR (TG_OP = 'UPDATE' AND NEW.is_takeaway IS DISTINCT FROM OLD.is_takeaway) THEN
    IF COALESCE(current_setting('tirumi.takeaway_ctx', true), '') <> 'on' THEN
      RAISE EXCEPTION 'The take-away table is managed by take-away itself' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ad_takeaway_guard BEFORE INSERT OR UPDATE OF is_takeaway ON public.tables
  FOR EACH ROW EXECUTE FUNCTION public.guard_takeaway_table();
REVOKE ALL ON FUNCTION public.guard_takeaway_table() FROM PUBLIC, anon, authenticated;

/** The take-away table of a restaurant (table_number 0, or the next free number below it), made on first use and marked is_takeaway. */
CREATE OR REPLACE FUNCTION public.pickup_table(_venue uuid) RETURNS uuid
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
  PERFORM set_config('tirumi.takeaway_ctx', 'on', true);
  INSERT INTO public.tables(table_number, venue_id, is_takeaway) VALUES (v_no, _venue, true) RETURNING id INTO v_id;
  PERFORM set_config('tirumi.takeaway_ctx', '', true);
  INSERT INTO public.pickup_settings(venue_id, table_id) VALUES (_venue, v_id)
  ON CONFLICT (venue_id) DO UPDATE SET table_id = EXCLUDED.table_id;
  RETURN v_id;
END;
$$;


CREATE OR REPLACE FUNCTION public.sales_analytics(_from date DEFAULT (public.business_day() - 6), _to date DEFAULT public.business_day()) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_from timestamptz;
  v_to timestamptz;
  v_result jsonb;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read analytics' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Guard against an inverted or absurd range rather than scanning everything.
  IF _to < _from THEN
    RAISE EXCEPTION 'End date is before start date';
  END IF;
  IF (_to - _from) > 400 THEN
    RAISE EXCEPTION 'Range is limited to 400 days';
  END IF;

  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);

  WITH sales AS (
    SELECT co.id, co.total, co.tip_amount, co.refunded_amount, co.created_at, co.table_session_id,
           co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0) AS net,
           public.business_day(co.created_at) AS trading_day,
           extract(hour FROM (co.created_at AT TIME ZONE 'Europe/Sarajevo'))::int AS local_hour
      FROM public.completed_orders co
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE co.created_at >= v_from AND co.created_at < v_to
  ),
  lines AS (
    SELECT oi.menu_item_id, oi.quantity, oi.unit_price, s.id AS order_id
      FROM public.order_items oi
      JOIN sales s ON s.id = oi.order_id
  )
  SELECT jsonb_build_object(
    'from', _from,
    'to', _to,
    'today', public.business_day(),
    'measure', 'net_sales_excl_tips_and_refunds',

    'totals', (
      SELECT jsonb_build_object(
        'net_sales', COALESCE(round(sum(net), 2), 0),
        'revenue', COALESCE(round(sum(total), 2), 0),
        'tips', COALESCE(round(sum(tip_amount), 2), 0),
        'refunded', COALESCE(round(sum(refunded_amount), 2), 0),
        'orders', count(*),
        'average_order', COALESCE(round(avg(net), 2), 0),
        'items_per_order', COALESCE(
          round((SELECT sum(quantity)::numeric FROM lines) / NULLIF(count(*), 0), 2), 0)
      ) FROM sales
    ),

    -- Every trading day in the range is present even when it took nothing — a
    -- missing bar reads as missing data, a zero bar reads as a quiet Tuesday.
    'by_day', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
                         'day', d.day,
                         'net_sales', COALESCE(r.net_sales, 0),
                         'revenue', COALESCE(r.revenue, 0),
                         'tips', COALESCE(r.tips, 0),
                         'orders', COALESCE(r.orders, 0))
                       ORDER BY d.day)
        FROM (SELECT g::date AS day
                FROM generate_series(_from::timestamp, _to::timestamp, interval '1 day') g) d
        LEFT JOIN (
          SELECT trading_day AS day,
                 round(sum(net), 2) AS net_sales,
                 round(sum(total), 2) AS revenue,
                 round(sum(tip_amount), 2) AS tips,
                 count(*) AS orders
            FROM sales GROUP BY 1
        ) r ON r.day = d.day
    ), '[]'::jsonb),

    -- Wall-clock hour in Sarajevo.
    'by_hour', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
                         'hour', h,
                         'orders', COALESCE(o.orders, 0),
                         'net_sales', COALESCE(o.net_sales, 0),
                         'revenue', COALESCE(o.revenue, 0))
                       ORDER BY h)
        FROM generate_series(0, 23) h
        LEFT JOIN (
          SELECT local_hour AS hour,
                 count(*) AS orders,
                 round(sum(net), 2) AS net_sales,
                 round(sum(total), 2) AS revenue
            FROM sales GROUP BY 1
        ) o ON o.hour = h
    ), '[]'::jsonb),

    'by_category', COALESCE((
      SELECT jsonb_agg(x ORDER BY (x->>'revenue')::numeric DESC) FROM (
        SELECT jsonb_build_object(
                 'name', COALESCE(c.name, 'Other'),
                 'revenue', round(sum(l.quantity * l.unit_price), 2),
                 'units', sum(l.quantity)
               ) AS x
          FROM lines l
          LEFT JOIN public.menu_items mi ON mi.id = l.menu_item_id
          LEFT JOIN public.subcategories sc ON sc.id = mi.subcategory_id
          LEFT JOIN public.categories c ON c.id = sc.category_id
         GROUP BY c.name
      ) t
    ), '[]'::jsonb),

    'top_items', COALESCE((
      SELECT jsonb_agg(x ORDER BY (x->>'units')::int DESC) FROM (
        SELECT jsonb_build_object(
                 'item_id', l.menu_item_id,
                 'name', COALESCE(mi.name, 'Unknown'),
                 'units', sum(l.quantity)::int,
                 'revenue', round(sum(l.quantity * l.unit_price), 2)
               ) AS x
          FROM lines l
          LEFT JOIN public.menu_items mi ON mi.id = l.menu_item_id
         GROUP BY l.menu_item_id, mi.name
         ORDER BY sum(l.quantity) DESC
         LIMIT 12
      ) t
    ), '[]'::jsonb),

    -- Turnover is sittings per table, and the average length of a sitting —
    -- a bare session count was labelled "turnover" and told you nothing about
    -- how long a table was held.
    'table_turnover', COALESCE((
      SELECT jsonb_agg(x ORDER BY (x->>'table_number')::int) FROM (
        SELECT jsonb_build_object(
                 'table_number', t.table_number,
                 'sittings', count(*)::int,
                 'avg_minutes', round(avg(
                   EXTRACT(EPOCH FROM (COALESCE(ts.closed_at, now()) - ts.opened_at)) / 60
                 ))
               ) AS x
          FROM public.table_sessions ts
          JOIN public.tables t ON t.id = ts.table_id AND NOT t.is_takeaway
         WHERE ts.venue_id = v_venue
           AND ts.opened_at >= v_from AND ts.opened_at < v_to
         GROUP BY t.table_number
      ) t
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;


CREATE OR REPLACE FUNCTION public.staff_open_tables() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_venue uuid := public.current_venue();
  v_tables jsonb;
  v_auto boolean := false;
BEGIN
  IF NOT public.is_staff_member() OR NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can see the open tables' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'session_id', ts.id,
           'table_number', t.table_number,
           'opened_at', ts.opened_at,
           'outstanding', o.outstanding,
           'unpaid_orders', o.unpaid_orders,
           'overnight', public.business_day(ts.opened_at) < public.business_day(now()))
           ORDER BY t.table_number), '[]'::jsonb)
    INTO v_tables
    FROM public.table_sessions ts
    JOIN public.tables t ON t.id = ts.table_id AND NOT t.is_takeaway
    CROSS JOIN LATERAL public.session_outstanding(ts.id) o
   WHERE ts.venue_id = v_venue AND ts.is_active;

  -- Whether the overnight close below is scheduled here, so the notice only
  -- promises it where it will happen.
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      EXECUTE $q$SELECT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'tirumi-close-tables' AND active)$q$ INTO v_auto;
    EXCEPTION WHEN OTHERS THEN
      v_auto := false;
    END;
  END IF;

  RETURN jsonb_build_object(
    'local_time', to_char(now() AT TIME ZONE 'Europe/Sarajevo', 'HH24:MI'),
    -- Of the trading day: half past midnight on Saturday is still Friday's service.
    'weekday', extract(isodow FROM public.business_day(now()))::int,
    'closes_overnight', v_auto,
    'day_ends_at', (SELECT to_char(rs.day_ends_at, 'HH24:MI') FROM public.restaurant_settings rs WHERE rs.venue_id = v_venue),
    'tables', v_tables);
END;
$_$;


CREATE OR REPLACE FUNCTION public.till_open_checks() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can see the open checks' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'check_id', ts.id, 'table_id', ts.table_id, 'table_number', t.table_number,
             'guest_name', ts.guest_name, 'opened_at', ts.opened_at,
             'gross_minor', tot.gross_minor, 'paid_minor', tot.paid_minor + tot.adjustments_minor,
             'due_minor', tot.due_minor,
             'bill_requested', EXISTS (SELECT 1 FROM public.bill_requests b
                                        WHERE b.table_session_id = ts.id AND b.status IN ('pending', 'acknowledged')),
             'waiter', (SELECT w.display_name FROM public.waiters w WHERE w.id = ts.assigned_waiter_id))
             ORDER BY t.table_number), '[]'::jsonb)
      FROM public.table_sessions ts
      JOIN public.tables t ON t.id = ts.table_id AND NOT t.is_takeaway
      CROSS JOIN LATERAL public.till_check_totals(ts.id) tot
     WHERE ts.venue_id = v_venue AND ts.is_active);
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_get_onboarding() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_state public.onboarding_state;
  v_venue_row public.venues;
  v_settings public.restaurant_settings;
  v_table public.tables;
BEGIN
  v_venue := public.onboarding_admin_venue();
  v_state := public.onboarding_state_row(v_venue);
  SELECT * INTO v_venue_row FROM public.venues WHERE id = v_venue;
  SELECT * INTO v_settings FROM public.restaurant_settings WHERE venue_id = v_venue;
  IF v_state.test_table_id IS NOT NULL THEN
    SELECT * INTO v_table FROM public.tables WHERE id = v_state.test_table_id;
  END IF;
  RETURN jsonb_build_object(
    'venue', jsonb_build_object('id', v_venue, 'name', v_venue_row.name, 'slug', v_venue_row.slug, 'is_live', v_venue_row.is_live,
                                'currency', COALESCE((SELECT rs.currency FROM public.restaurant_settings rs WHERE rs.venue_id = v_venue), 'BAM')),
    'counts', jsonb_build_object(
      'categories', (SELECT count(*) FROM public.categories WHERE venue_id = v_venue AND deleted_at IS NULL),
      'items', (SELECT count(*) FROM public.menu_items WHERE venue_id = v_venue AND deleted_at IS NULL),
      'items_available', (SELECT count(*) FROM public.menu_items WHERE venue_id = v_venue AND deleted_at IS NULL AND is_available),
      'tables', (SELECT count(*) FROM public.tables WHERE venue_id = v_venue AND NOT is_takeaway),
      'sections', (SELECT count(*) FROM public.sections WHERE venue_id = v_venue),
      'waiters', (SELECT count(*) FROM public.waiters WHERE venue_id = v_venue AND is_active),
      'waiters_with_pin', (SELECT count(*) FROM public.waiters WHERE venue_id = v_venue AND is_active AND has_pin),
      'printers', (SELECT count(*) FROM public.printers WHERE venue_id = v_venue AND enabled),
      'printers_seen', (SELECT count(*) FROM public.printers WHERE venue_id = v_venue AND enabled AND last_seen_at IS NOT NULL),
      'orders', (SELECT count(*) FROM public.orders WHERE venue_id = v_venue)),
    'settings', jsonb_build_object(
      'print_header', COALESCE(v_settings.print_header, ''),
      'service_open', v_settings.service_open,
      'service_close', v_settings.service_close,
      'ordering_enabled', COALESCE(v_settings.ordering_enabled, true)),
    'state', jsonb_build_object(
      'marks', v_state.marks, 'test_started_at', v_state.test_started_at, 'test_seen_at', v_state.test_seen_at,
      'test_cleared_at', v_state.test_cleared_at, 'live_at', v_state.live_at,
      'test_table', CASE WHEN v_table.id IS NULL THEN NULL
                         ELSE jsonb_build_object('id', v_table.id, 'number', v_table.table_number, 'qr_token', v_table.qr_token) END),
    'test_order', public.onboarding_test_order(v_venue));
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_onboarding_test_start(_idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_replay jsonb;
  v_table public.tables;
  v_result jsonb;
BEGIN
  v_venue := public.onboarding_admin_venue();
  v_replay := public.idem_begin('admin_onboarding_test_start', _idempotency_key, '{}'::jsonb);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE venue_id = v_venue AND deleted_at IS NULL AND is_available) THEN
    RAISE EXCEPTION 'Add a dish to the menu first: a test order needs something to order' USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  SELECT t.* INTO v_table FROM public.tables t
   WHERE t.venue_id = v_venue AND NOT t.is_takeaway
     AND NOT EXISTS (SELECT 1 FROM public.table_sessions s WHERE s.table_id = t.id AND s.is_active)
   ORDER BY t.table_number LIMIT 1;
  IF v_table.id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.tables WHERE venue_id = v_venue AND NOT is_takeaway) THEN
      RAISE EXCEPTION 'Add a table first: a test order is placed at a table' USING ERRCODE = 'object_not_in_prerequisite_state';
    END IF;
    RAISE EXCEPTION 'Every table has guests at it: free one first' USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  PERFORM public.onboarding_state_row(v_venue);
  UPDATE public.onboarding_state
     SET test_table_id = v_table.id, test_started_at = now(), test_cleared_at = NULL, updated_at = now()
   WHERE venue_id = v_venue;
  v_result := jsonb_build_object('table_id', v_table.id, 'table_number', v_table.table_number, 'qr_token', v_table.qr_token);
  RETURN public.idem_finish('admin_onboarding_test_start', _idempotency_key, v_result);
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_go_live(_idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_replay jsonb;
  v_result jsonb;
BEGIN
  v_venue := public.onboarding_admin_venue();
  v_replay := public.idem_begin('admin_go_live', _idempotency_key, '{}'::jsonb);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE venue_id = v_venue AND deleted_at IS NULL AND is_available) THEN
    RAISE EXCEPTION 'Add a dish to the menu before you go live' USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tables WHERE venue_id = v_venue AND NOT is_takeaway) THEN
    RAISE EXCEPTION 'Add a table before you go live' USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  PERFORM public.onboarding_state_row(v_venue);
  UPDATE public.venues SET is_live = true WHERE id = v_venue;
  UPDATE public.onboarding_state SET live_at = COALESCE(live_at, now()), updated_at = now() WHERE venue_id = v_venue;
  PERFORM public.write_audit('venue.went_live', 'venue', v_venue, NULL, jsonb_build_object('is_live', true), NULL, NULL, _idempotency_key);
  v_result := jsonb_build_object('is_live', true);
  RETURN public.idem_finish('admin_go_live', _idempotency_key, v_result);
END;
$$;


-- ------------------------------------------------------------- 2. the Features page asks before pickup is switched off


CREATE OR REPLACE FUNCTION public.feature_switch_state(_venue uuid, _feature text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_row public.venue_features;
  v_on boolean := public.feature_effective(_venue, _feature);
  v_jur text := COALESCE((SELECT fiscal_jurisdiction FROM public.restaurant_settings WHERE venue_id = _venue), 'ba-fbih');
  v_since timestamptz := now() - interval '30 days';
  v_usage jsonb := '{}'::jsonb;
  v_needs text[] := ARRAY[]::text[];
  v_in_use boolean := false;
  v_locked boolean := public.feature_is_locked(_feature);
  v_reason text;
  v_note text;
  n integer;
  m integer;
  k integer;
BEGIN
  SELECT * INTO v_row FROM public.venue_features WHERE venue_id = _venue AND feature = _feature;

  IF _feature = 'dayparts' THEN
    SELECT count(*) INTO n FROM public.menu_dayparts WHERE venue_id = _venue AND is_active;
    SELECT count(DISTINCT l.menu_item_id) INTO m
      FROM public.menu_item_dayparts l JOIN public.menu_dayparts d ON d.id = l.daypart_id
      JOIN public.menu_items mi ON mi.id = l.menu_item_id AND mi.deleted_at IS NULL
     WHERE l.venue_id = _venue AND d.is_active;
    v_usage := jsonb_build_object('menu_times', n, 'dishes', m);
    IF n = 0 THEN v_needs := v_needs || 'menu_time'::text; END IF;
    v_in_use := v_on AND m > 0;
  ELSIF _feature = 'stock_86' THEN
    -- held_off: dishes the count itself sold out; they stay sold out when counting is switched off.
    SELECT count(*), count(*) FILTER (WHERE s.remaining <= 0), count(*) FILTER (WHERE s.closed_by_stock AND NOT mi.is_available)
      INTO n, m, k
      FROM public.menu_item_stock s JOIN public.menu_items mi ON mi.id = s.menu_item_id AND mi.deleted_at IS NULL
     WHERE s.venue_id = _venue AND s.remaining IS NOT NULL;
    v_usage := jsonb_build_object('counted', n, 'at_zero', m, 'held_off', k);
    IF n = 0 THEN v_needs := v_needs || 'stock_count'::text; END IF;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'waiter_ordering' THEN
    SELECT count(DISTINCT oi.order_id) INTO n FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
     WHERE o.venue_id = _venue AND oi.added_via = 'waiter' AND o.created_at > v_since;
    v_usage := jsonb_build_object('orders_30_days', n);
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'shared_cart' THEN
    SELECT count(*) INTO n FROM public.session_cart_state WHERE venue_id = _venue AND last_placed_at > v_since;
    SELECT count(DISTINCT l.check_id) INTO m FROM public.session_cart_lines l
      JOIN public.table_sessions s ON s.id = l.check_id AND s.is_active
     WHERE l.venue_id = _venue;
    v_usage := jsonb_build_object('sent_30_days', n, 'open_now', m);
    v_in_use := v_on AND (n > 0 OR m > 0);
  ELSIF _feature = 'till' THEN
    SELECT count(*) FILTER (WHERE status = 'open'), count(*) FILTER (WHERE opened_at > v_since) INTO n, m
      FROM public.shifts WHERE venue_id = _venue;
    v_usage := jsonb_build_object('open_shifts', n, 'shifts_30_days', m);
    v_in_use := v_on AND (n > 0 OR m > 0);
  ELSIF _feature = 'crm' THEN
    SELECT count(*) INTO n FROM public.crm_guests WHERE venue_id = _venue AND status = 'active';
    v_usage := jsonb_build_object('members', n);
    v_in_use := v_on AND n > 0;
  ELSIF _feature IN ('crm.whatsapp', 'crm.email') THEN
    SELECT count(*) INTO n FROM public.crm_guests g
     WHERE g.venue_id = _venue AND g.status = 'active'
       AND public.crm_consent_now(g.id, CASE _feature WHEN 'crm.whatsapp' THEN 'whatsapp' ELSE 'email' END, 'marketing');
    v_usage := jsonb_build_object('consents', n);
    IF NOT public.feature_effective(_venue, 'crm') THEN v_needs := v_needs || 'guest_list'::text; END IF;
    IF _feature = 'crm.whatsapp' AND (public.crm_settings_of(_venue)).whatsapp_number IS NULL THEN
      v_needs := v_needs || 'whatsapp_number'::text;
    END IF;
    -- No live sender exists yet (supabase/functions/crm-send is sandbox only): messages are test sends.
    v_needs := v_needs || 'live_sender'::text;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'loyalty' THEN
    SELECT count(*) INTO n FROM public.loyalty_programs WHERE venue_id = _venue AND is_active;
    SELECT count(*) INTO m FROM public.loyalty_rewards WHERE venue_id = _venue AND redeemed_at IS NULL AND expires_at > now();
    v_usage := jsonb_build_object('active_cards', n, 'open_rewards', m);
    IF NOT public.feature_effective(_venue, 'crm') THEN v_needs := v_needs || 'guest_list'::text; END IF;
    IF n = 0 THEN v_needs := v_needs || 'stamp_card'::text; END IF;
    v_in_use := v_on AND (n > 0 OR m > 0);
  ELSIF _feature = 'discount_codes' THEN
    SELECT count(*) INTO n FROM public.discount_codes
     WHERE venue_id = _venue AND is_active AND (ends_at IS NULL OR ends_at > now());
    v_usage := jsonb_build_object('active_codes', n);
    IF n = 0 THEN v_needs := v_needs || 'code'::text; END IF;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'connector.pos_api' THEN
    SELECT count(*) INTO n FROM public.connectors WHERE venue_id = _venue AND enabled AND kind IN ('webhook', 'agent');
    v_usage := jsonb_build_object('connections', n);
    IF n = 0 THEN v_needs := v_needs || 'connection'::text; END IF;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'pickup' THEN
    -- open: placed, not yet collected or cancelled; later_days: of those, waiting for a day after today.
    SELECT count(*) FILTER (WHERE po.collected_at IS NULL AND o.status <> 'cancelled'),
           count(*) FILTER (WHERE po.collected_at IS NULL AND o.status <> 'cancelled'
                              AND po.pickup_at >= ((((public.menu_time_now() AT TIME ZONE public.pickup_tz())::date + 1)::timestamp) AT TIME ZONE public.pickup_tz())),
           count(*) FILTER (WHERE po.created_at > v_since)
      INTO n, m, k
      FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id
     WHERE po.venue_id = _venue;
    v_usage := jsonb_build_object('open_now', n, 'later_days', m, 'orders_30_days', k);
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'card_tips' THEN
    v_reason := CASE WHEN v_jur LIKE 'ba-%' THEN 'legal_opinion' ELSE 'platform' END;
  ELSIF _feature LIKE 'fiscal.%' THEN
    v_reason := CASE WHEN _feature = 'fiscal.ba_fbih_tring' THEN 'legal_opinion' ELSE 'platform' END;
  END IF;

  -- Offers on WhatsApp / e-mail wait for a lawyer's review of the consent wording (guard_venue_feature refuses them too).
  IF _feature IN ('crm.whatsapp', 'crm.email') AND NOT v_on
     AND NOT public.crm_channel_texts_reviewed(_venue, substr(_feature, 5)) THEN
    v_locked := true;
    v_reason := 'consent_review';
  END IF;

  IF v_locked THEN
    v_note := CASE
      WHEN v_reason = 'consent_review'
        THEN 'Consent texts need a lawyer''s review before messages can be switched on.'
      WHEN _feature = 'card_tips' AND v_reason = 'legal_opinion'
        THEN 'Card tips in Bosnia and Herzegovina wait for a written opinion from the tax administration. tirumi switches them on once one is on file.'
      WHEN _feature = 'card_tips'
        THEN 'tirumi switches card tips on for you, once the tax rules for tips where you are have been checked.'
      WHEN _feature = 'fiscal.ba_fbih_tring'
        THEN 'Your certified fiscal device issues the receipts; staff type its number into the till. The device link stays off until a tax administration opinion is on file.'
      ELSE 'Your fiscal device or service is connected by tirumi after a test with its provider. Until then, staff type the receipt number into the till.'
    END;
  END IF;

  RETURN jsonb_build_object(
    'feature', _feature,
    'enabled', v_on,
    'default_on', COALESCE((SELECT default_on FROM public.feature_switches() s WHERE s.feature = _feature), false),
    'locked', v_locked,
    'locked_reason', v_reason,
    'locked_note', v_note,
    'needs', to_jsonb(v_needs),
    'in_use', v_in_use,
    'usage', v_usage,
    'updated_at', v_row.updated_at);
END;
$$;


-- ------------------------------------------------------------- 3. order ahead

ALTER TABLE public.pickup_settings ADD COLUMN max_days_ahead integer NOT NULL DEFAULT 0 CHECK (max_days_ahead BETWEEN 0 AND 7);
COMMENT ON COLUMN public.pickup_settings.max_days_ahead IS 'How many days after today a guest may pick a slot for: 0 = today only, 7 = up to a week ahead.';


CREATE OR REPLACE FUNCTION public.pickup_settings_of(_venue uuid) RETURNS public.pickup_settings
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
    v.max_days_ahead := 0;
  END IF;
  RETURN v;
END;
$$;


/** The slots of one day (the restaurant's calendar date _day): start, end, orders and items already in each, full, and whether it can still be picked. */
CREATE FUNCTION public.pickup_slot_grid_day(_venue uuid, _now timestamptz, _day date)
RETURNS TABLE(slot_start timestamptz, slot_end timestamptz, orders integer, items integer, is_full boolean, open boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_set public.pickup_settings := public.pickup_settings_of(_venue);
  v_dow integer := extract(isodow FROM _day)::integer;
  v_len interval := make_interval(mins => v_set.slot_minutes);
BEGIN
  RETURN QUERY
  WITH grid AS (
    SELECT DISTINCT (g AT TIME ZONE public.pickup_tz()) AS s
      FROM public.pickup_hours h
      CROSS JOIN LATERAL generate_series(_day + h.opens_at, _day + h.closes_at - v_len, v_len) AS g
     WHERE h.venue_id = _venue AND h.day_of_week = v_dow
  ), taken AS (
    SELECT po.slot_start AS s, count(*)::integer AS n, COALESCE(sum(po.item_count), 0)::integer AS q
      FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id
     WHERE po.venue_id = _venue AND o.status <> 'cancelled'
       AND po.slot_start >= (_day::timestamp AT TIME ZONE public.pickup_tz())
       AND po.slot_start < ((_day + 1)::timestamp AT TIME ZONE public.pickup_tz())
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

/** Today's slots (the restaurant's day at _now). */
CREATE OR REPLACE FUNCTION public.pickup_slot_grid(_venue uuid, _now timestamptz)
RETURNS TABLE(slot_start timestamptz, slot_end timestamptz, orders integer, items integer, is_full boolean, open boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT * FROM public.pickup_slot_grid_day(_venue, _now, (_now AT TIME ZONE public.pickup_tz())::date);
$$;


CREATE OR REPLACE FUNCTION public.guest_get_pickup() RETURNS jsonb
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
  v_today date;
  v_days jsonb := '[]'::jsonb;
BEGIN
  IF v_venue IS NULL THEN RETURN jsonb_build_object('enabled', false); END IF;
  v_set := public.pickup_settings_of(v_venue);
  v_on := public.feature_enabled(v_venue, 'pickup');
  v_paused := v_set.paused_until IS NOT NULL AND v_set.paused_until > v_now;
  v_ready := v_now + make_interval(mins => v_set.lead_minutes);
  v_today := (v_now AT TIME ZONE public.pickup_tz())::date;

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

  -- The coming days a guest may order for (max_days_ahead): only days that have slots.
  IF v_on AND v_set.max_days_ahead > 0 THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('date', d.day, 'slots', d.slots) ORDER BY d.day), '[]'::jsonb) INTO v_days
      FROM (
        SELECT v_today + n AS day,
               (SELECT jsonb_agg(jsonb_build_object('start', g.slot_start, 'end', g.slot_end,
                         'available', g.open AND NOT g.is_full AND NOT v_paused, 'full', g.is_full) ORDER BY g.slot_start)
                  FROM public.pickup_slot_grid_day(v_venue, v_now, v_today + n) g) AS slots
          FROM generate_series(1, v_set.max_days_ahead) AS n
      ) d WHERE d.slots IS NOT NULL;
  END IF;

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
    'max_days_ahead', v_set.max_days_ahead,
    'today', v_today,
    'days', v_days,
    'currency', public.a_venue_currency(v_venue),
    'ordering_enabled', COALESCE((SELECT ordering_enabled FROM public.restaurant_settings WHERE venue_id = v_venue), true));
END;
$$;


CREATE OR REPLACE FUNCTION public.guest_place_pickup_order(_items jsonb, _pickup_at timestamptz, _guest_name text, _phone text,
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
  v_day date;
  v_today date;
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
    -- A slot of today or of one of the next max_days_ahead days.
    v_day := (_pickup_at AT TIME ZONE public.pickup_tz())::date;
    v_today := (v_now AT TIME ZONE public.pickup_tz())::date;
    IF v_day < v_today OR v_day > v_today + v_set.max_days_ahead THEN
      RAISE EXCEPTION 'Pickup slot unavailable' USING ERRCODE = 'check_violation';
    END IF;
    SELECT * INTO v_slot FROM public.pickup_slot_grid_day(v_venue, v_now, v_day) g WHERE g.slot_start = _pickup_at;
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
       AND o.status <> 'cancelled' AND (po.created_at > now() - interval '1 day' OR po.pickup_at > v_now);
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


CREATE OR REPLACE FUNCTION public.admin_get_pickup() RETURNS jsonb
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
      'prep_minutes', v_set.prep_minutes, 'require_phone', v_set.require_phone, 'max_days_ahead', v_set.max_days_ahead,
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


CREATE OR REPLACE FUNCTION public.admin_save_pickup(_settings jsonb, _hours jsonb, _idempotency_key text) RETURNS jsonb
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
                                             lead_minutes, prep_minutes, require_phone, max_days_ahead, updated_by, updated_at)
    VALUES (v_venue,
            COALESCE((_settings->>'slot_minutes')::integer, 15),
            (_settings->>'max_orders_per_slot')::integer,
            (_settings->>'max_items_per_slot')::integer,
            COALESCE((_settings->>'lead_minutes')::integer, 15),
            COALESCE((_settings->>'prep_minutes')::integer, 10),
            COALESCE((_settings->>'require_phone')::boolean, true),
            COALESCE((_settings->>'max_days_ahead')::integer, 0),
            auth.uid(), now())
    ON CONFLICT (venue_id) DO UPDATE SET
      slot_minutes = EXCLUDED.slot_minutes, max_orders_per_slot = EXCLUDED.max_orders_per_slot,
      max_items_per_slot = EXCLUDED.max_items_per_slot, lead_minutes = EXCLUDED.lead_minutes,
      prep_minutes = EXCLUDED.prep_minutes, require_phone = EXCLUDED.require_phone,
      max_days_ahead = EXCLUDED.max_days_ahead, updated_by = EXCLUDED.updated_by, updated_at = now();

    DELETE FROM public.pickup_hours WHERE venue_id = v_venue;
    FOR v_h IN SELECT value FROM jsonb_array_elements(_hours) LOOP
      INSERT INTO public.pickup_hours(venue_id, day_of_week, opens_at, closes_at)
      VALUES (v_venue, (v_h->>'day_of_week')::smallint, (v_h->>'opens_at')::time, (v_h->>'closes_at')::time);
      v_n := v_n + 1;
    END LOOP;
  EXCEPTION
    WHEN check_violation THEN
      RAISE EXCEPTION 'Check the numbers: slot length 5 to 60 minutes, lead up to 240, prep up to 120, order ahead 0 to 7 days, and every window must close after it opens'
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


/** When an order started to count as open: its placement, or for a pickup order the pickup time if later (an order for Friday is not stale on Tuesday). */
CREATE FUNCTION public.order_open_since(_order_id uuid, _created_at timestamptz) RETURNS timestamptz
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT GREATEST(_created_at, COALESCE((SELECT po.pickup_at FROM public.pickup_orders po WHERE po.order_id = _order_id), _created_at));
$$;


CREATE OR REPLACE FUNCTION public.close_stale_orders(_hours integer DEFAULT NULL::integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v record;
  v_hours int;
  v_venue_hours int;
  v_cutoff timestamptz;
  v_abandoned int := 0;
  v_never_served int := 0;
  v_venue_abandoned int;
  v_venue_never_served int;
  v_ids uuid[];
BEGIN
  IF NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'Only staff can close stale orders' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF auth.uid() IS NOT NULL AND NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can close stale orders' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_hours := COALESCE(_hours,
    (SELECT stale_order_hours FROM public.restaurant_settings WHERE venue_id = v_venue), 6);

  -- A floor, so a bad settings write cannot cancel the current service.
  IF v_hours < 2 THEN
    RAISE EXCEPTION 'Refusing to close orders younger than 2 hours (asked for %)', v_hours;
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  -- A signed-in caller closes their own restaurant's orders; the scheduler
  -- (no user) every restaurant's, each by its own stale_order_hours.
  FOR v IN
    SELECT id FROM public.venues
     WHERE auth.uid() IS NULL OR id = v_venue
     ORDER BY created_at, id
  LOOP
    PERFORM public.use_venue(v.id);

    v_venue_hours := COALESCE(_hours,
      (SELECT stale_order_hours FROM public.restaurant_settings WHERE venue_id = v.id), 6);
    IF v_venue_hours < 2 THEN
      RAISE EXCEPTION 'Refusing to close orders younger than 2 hours (asked for %)', v_venue_hours;
    END IF;

    v_cutoff := now() - make_interval(hours => v_venue_hours);

    /*
     * 1. Card orders that never got paid for. These never reached the kitchen —
     *    `release_order_to_kitchen` is gated on payment — so nothing was cooked
     *    and nothing is owed.
     */
    WITH doomed AS (
      SELECT id FROM public.orders
       WHERE venue_id = v.id
         AND status IN ('awaiting_payment', 'payment_failed')
         AND payment_status <> 'paid'
         AND created_at < v_cutoff
       FOR UPDATE
    ), done AS (
      UPDATE public.orders o
         SET status = 'cancelled',
             cancelled_at = now(),
             cancel_reason = format('Auto-closed: payment never completed (open %s h)', v_venue_hours)
        FROM doomed d WHERE o.id = d.id
      RETURNING o.id
    )
    SELECT count(*)::int, array_agg(id) INTO v_venue_abandoned, v_ids FROM done;

    /*
     * 2. Unpaid orders that sat in the kitchen flow and were never served.
     *    Unpaid means no money moved, so closing them costs nothing and stops
     *    them being reported as outstanding forever.
     */
    WITH doomed AS (
      SELECT id FROM public.orders
       WHERE venue_id = v.id
         AND status IN ('pending', 'confirmed', 'preparing', 'ready')
         AND payment_status <> 'paid'
         AND public.order_open_since(id, created_at) < v_cutoff
       FOR UPDATE
    ), done AS (
      UPDATE public.orders o
         SET status = 'cancelled',
             cancelled_at = now(),
             cancel_reason = format('Auto-closed: never served, unpaid (open %s h)', v_venue_hours)
        FROM doomed d WHERE o.id = d.id
      RETURNING o.id
    )
    SELECT count(*)::int INTO v_venue_never_served FROM done;

    -- Any queued kitchen ticket for a cancelled order stops being printable.
    UPDATE public.order_ticket_events te
       SET status = 'cancelled', updated_at = now()
      FROM public.orders o
     WHERE te.order_id = o.id
       AND o.venue_id = v.id
       AND o.status = 'cancelled'
       AND te.status IN ('queued', 'exported');

    IF v_venue_abandoned + v_venue_never_served > 0 THEN
      PERFORM public.write_audit('order.auto_closed', 'order', NULL, NULL,
        jsonb_build_object('abandoned_payment', v_venue_abandoned,
                           'never_served', v_venue_never_served,
                           'older_than_hours', v_venue_hours),
        format('Nightly cleanup closed %s unpaid orders open longer than %s hours',
               v_venue_abandoned + v_venue_never_served, v_venue_hours));
    END IF;

    v_abandoned := v_abandoned + v_venue_abandoned;
    v_never_served := v_never_served + v_venue_never_served;
  END LOOP;

  PERFORM public.use_venue(v_venue);

  RETURN jsonb_build_object(
    'abandoned_payment', v_abandoned,
    'never_served', v_never_served,
    'total', v_abandoned + v_never_served,
    'older_than_hours', v_hours);
END;
$$;


CREATE OR REPLACE FUNCTION public.orders_needing_attention(_hours integer DEFAULT NULL::integer) RETURNS TABLE(id uuid, order_code text, table_number integer, status public.order_status, payment_status text, total numeric, hours_open numeric, problem text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  /*
   * The RETURNS TABLE names (id, status, total, …) are OUT parameters, and
   * PL/pgSQL resolves a bare identifier to the variable before the column.
   * Every reference below is qualified, but the ORDER BY and the join
   * conditions still trip it, so say plainly which one wins.
   */
  #variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
  v_hours int;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read this' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_hours := COALESCE(_hours,
    (SELECT stale_order_hours FROM public.restaurant_settings WHERE venue_id = v_venue), 6);

  RETURN QUERY
  SELECT o.id,
         o.order_code,
         t.table_number,
         o.status,
         o.payment_status,
         o.total,
         round(EXTRACT(EPOCH FROM (now() - public.order_open_since(o.id, o.created_at))) / 3600.0, 1),
         CASE
           WHEN o.payment_status = 'paid' THEN
             'Paid but never marked served — confirm the food went out, then close it'
           ELSE
             'Open and unpaid — the nightly cleanup will close this'
         END
    FROM public.orders o
    LEFT JOIN public.table_sessions s ON s.id = o.table_session_id
    LEFT JOIN public.tables t ON t.id = s.table_id
   WHERE o.venue_id = v_venue
     AND o.status NOT IN ('served', 'cancelled')
     AND public.order_open_since(o.id, o.created_at) < now() - make_interval(hours => v_hours)
   ORDER BY o.payment_status = 'paid' DESC, o.created_at;
END;
$$;


-- ------------------------------------------------------------- grants

REVOKE ALL ON FUNCTION public.pickup_slot_grid_day(uuid, timestamptz, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pickup_slot_grid_day(uuid, timestamptz, date) TO service_role;
REVOKE ALL ON FUNCTION public.order_open_since(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.order_open_since(uuid, timestamptz) TO service_role;
