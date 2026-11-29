-- tirumi: the database schema, as one migration.
--
-- This baseline is the schema the project's earlier migrations built, squashed
-- (pg_dump of the `public` schema, PostgreSQL 17.5), plus what lives
-- outside it: the menu-images storage bucket and its policies, the realtime
-- publication and the scheduled jobs (where pg_cron exists).
-- 56 tables, 285 functions. New changes go in new migrations after this one.

SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
-- pg_dump writes every name in full; pgcrypto (public in tests, extensions on
-- Supabase) is found on the path. For this transaction only.
SELECT pg_catalog.set_config('search_path', 'public, extensions', true);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

--
-- Name: app_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.app_role AS ENUM (
    'admin',
    'staff'
);


--
-- Name: meal_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.meal_role AS ENUM (
    'starter',
    'main',
    'side',
    'dessert',
    'hot_drink',
    'cold_drink',
    'alcohol'
);


--
-- Name: order_item_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.order_item_status AS ENUM (
    'pending',
    'preparing',
    'ready',
    'served'
);


--
-- Name: order_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.order_status AS ENUM (
    'awaiting_payment',
    'payment_failed',
    'pending',
    'confirmed',
    'preparing',
    'ready',
    'served',
    'cancelled'
);


--
-- Name: table_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.table_status AS ENUM (
    'available',
    'occupied',
    'reserved'
);


--
-- Name: acceptance_for_ranking(uuid, text, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acceptance_for_ranking(_item_id uuid, _placement text, _source_item_id uuid, _daypart text, _seed text) RETURNS numeric
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_sampling boolean;
  v_accepted int;
  v_shown int;
  v_alpha0 numeric;
  v_beta0 numeric;
BEGIN
  SELECT COALESCE(reco_sampling_enabled, false) INTO v_sampling
    FROM public.restaurant_settings WHERE venue_id = public.current_venue();

  IF NOT COALESCE(v_sampling, false) THEN
    RETURN public.daypart_acceptance(_item_id, _placement, _source_item_id, _daypart);
  END IF;

  SELECT st.accepted, st.shown INTO v_accepted, v_shown
    FROM public.suggestion_stats st
   WHERE st.recommended_item_id = _item_id
     AND st.placement = _placement
     AND st.source_item_id IS NOT DISTINCT FROM _source_item_id
     AND st.daypart = _daypart;

  IF NOT FOUND THEN
    SELECT st.accepted, st.shown INTO v_accepted, v_shown
      FROM public.suggestion_stats st
     WHERE st.recommended_item_id = _item_id
       AND st.placement = _placement
       AND st.source_item_id IS NOT DISTINCT FROM _source_item_id
       AND st.daypart IS NULL;
  END IF;

  SELECT pr.alpha0, pr.beta0 INTO v_alpha0, v_beta0
    FROM public.suggestion_prior(_item_id, _placement) pr;

  RETURN public.sample_acceptance(
    COALESCE(v_accepted, 0), COALESCE(v_shown, 0),
    _seed || ':' || _item_id::text || ':' || COALESCE(_daypart, ''),
    v_alpha0, v_beta0);
END;
$$;


--
-- Name: acceptance_retired(integer, integer, numeric, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acceptance_retired(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric, _min_acceptance numeric) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT public.acceptance_upper95(_accepted, _shown, _alpha0, _beta0) < COALESCE(_min_acceptance, 0.03);
$$;


--
-- Name: acceptance_upper95(integer, integer, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.acceptance_upper95(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  WITH b AS (
    SELECT COALESCE(_accepted, 0) + GREATEST(COALESCE(_alpha0, 1), 0.000001) AS a,
           GREATEST(COALESCE(_beta0, 12), 0.000001)
             + GREATEST(COALESCE(_shown, 0) - COALESCE(_accepted, 0), 0) AS b
  )
  SELECT round(a / (a + b) + 1.645 * sqrt(a * b / ((a + b) * (a + b) * (a + b + 1))), 4) FROM b;
$$;


--
-- Name: admin_delete_menu_entry(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_delete_menu_entry(_kind text, _id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_name text;
  v_was timestamptz;
  v_at timestamptz := now();
  v_subs int := 0;
  v_items int := 0;
BEGIN
  IF _kind = 'category' THEN
    SELECT venue_id, name, deleted_at INTO v_venue, v_name, v_was FROM public.categories WHERE id = _id FOR UPDATE;
  ELSIF _kind = 'subcategory' THEN
    SELECT venue_id, name, deleted_at INTO v_venue, v_name, v_was FROM public.subcategories WHERE id = _id FOR UPDATE;
  ELSIF _kind = 'item' THEN
    SELECT venue_id, name, deleted_at INTO v_venue, v_name, v_was FROM public.menu_items WHERE id = _id FOR UPDATE;
  ELSE
    RAISE EXCEPTION 'Unknown kind of menu entry: %', _kind USING ERRCODE = '22023';
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That menu entry no longer exists' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only this restaurant''s admin can delete from its menu' USING ERRCODE = '42501';
  END IF;
  IF v_was IS NOT NULL THEN
    RETURN jsonb_build_object('kind', _kind, 'id', _id, 'name', v_name, 'deleted_at', v_was, 'already', true);
  END IF;
  PERFORM public.use_venue(v_venue);

  IF _kind = 'category' THEN
    UPDATE public.categories SET deleted_at = v_at, deleted_by = auth.uid() WHERE id = _id;
    UPDATE public.subcategories SET deleted_at = v_at, deleted_by = auth.uid()
     WHERE category_id = _id AND deleted_at IS NULL;
    GET DIAGNOSTICS v_subs = ROW_COUNT;
    UPDATE public.menu_items mi
       SET deleted_at = v_at, deleted_by = auth.uid(),
           available_before_delete = mi.is_available, is_available = false
      FROM public.subcategories s
     WHERE s.id = mi.subcategory_id AND s.category_id = _id AND mi.deleted_at IS NULL;
    GET DIAGNOSTICS v_items = ROW_COUNT;
  ELSIF _kind = 'subcategory' THEN
    UPDATE public.subcategories SET deleted_at = v_at, deleted_by = auth.uid() WHERE id = _id;
    UPDATE public.menu_items
       SET deleted_at = v_at, deleted_by = auth.uid(),
           available_before_delete = is_available, is_available = false
     WHERE subcategory_id = _id AND deleted_at IS NULL;
    GET DIAGNOSTICS v_items = ROW_COUNT;
  ELSE
    UPDATE public.menu_items
       SET deleted_at = v_at, deleted_by = auth.uid(),
           available_before_delete = is_available, is_available = false
     WHERE id = _id;
    v_items := 1;
  END IF;

  PERFORM public.write_audit(
    'menu.' || _kind || '.deleted', 'menu_' || _kind, _id,
    jsonb_build_object('name', v_name),
    jsonb_build_object('deleted_at', v_at, 'subcategories', v_subs, 'items', v_items));

  RETURN jsonb_build_object('kind', _kind, 'id', _id, 'name', v_name, 'deleted_at', v_at,
                            'subcategories', v_subs, 'items', v_items, 'already', false);
END;
$$;


--
-- Name: admin_restore_menu_entry(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_restore_menu_entry(_kind text, _id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_name text;
  v_was timestamptz;
  v_sub uuid;
  v_cat uuid;
  v_subs int := 0;
  v_items int := 0;
BEGIN
  IF _kind = 'category' THEN
    SELECT venue_id, name, deleted_at INTO v_venue, v_name, v_was FROM public.categories WHERE id = _id FOR UPDATE;
  ELSIF _kind = 'subcategory' THEN
    SELECT venue_id, name, deleted_at, category_id INTO v_venue, v_name, v_was, v_cat
      FROM public.subcategories WHERE id = _id FOR UPDATE;
  ELSIF _kind = 'item' THEN
    SELECT mi.venue_id, mi.name, mi.deleted_at, mi.subcategory_id, s.category_id
      INTO v_venue, v_name, v_was, v_sub, v_cat
      FROM public.menu_items mi JOIN public.subcategories s ON s.id = mi.subcategory_id
     WHERE mi.id = _id FOR UPDATE OF mi;
  ELSE
    RAISE EXCEPTION 'Unknown kind of menu entry: %', _kind USING ERRCODE = '22023';
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That menu entry no longer exists' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only this restaurant''s admin can restore its menu' USING ERRCODE = '42501';
  END IF;
  IF v_was IS NULL THEN
    RETURN jsonb_build_object('kind', _kind, 'id', _id, 'name', v_name, 'already', true);
  END IF;
  PERFORM public.use_venue(v_venue);

  IF _kind = 'category' THEN
    UPDATE public.categories SET deleted_at = NULL, deleted_by = NULL WHERE id = _id;
    -- Only what went with it; a section deleted on its own before stays in the bin.
    UPDATE public.subcategories SET deleted_at = NULL, deleted_by = NULL
     WHERE category_id = _id AND deleted_at = v_was;
    GET DIAGNOSTICS v_subs = ROW_COUNT;
    UPDATE public.menu_items mi
       SET deleted_at = NULL, deleted_by = NULL,
           is_available = COALESCE(mi.available_before_delete, true), available_before_delete = NULL
      FROM public.subcategories s
     WHERE s.id = mi.subcategory_id AND s.category_id = _id AND mi.deleted_at = v_was;
    GET DIAGNOSTICS v_items = ROW_COUNT;
  ELSIF _kind = 'subcategory' THEN
    UPDATE public.subcategories SET deleted_at = NULL, deleted_by = NULL WHERE id = _id;
    UPDATE public.menu_items
       SET deleted_at = NULL, deleted_by = NULL,
           is_available = COALESCE(available_before_delete, true), available_before_delete = NULL
     WHERE subcategory_id = _id AND deleted_at = v_was;
    GET DIAGNOSTICS v_items = ROW_COUNT;
    -- Its course comes back with it, without the course's other sections.
    UPDATE public.categories SET deleted_at = NULL, deleted_by = NULL WHERE id = v_cat AND deleted_at IS NOT NULL;
  ELSE
    UPDATE public.menu_items
       SET deleted_at = NULL, deleted_by = NULL,
           is_available = COALESCE(available_before_delete, true), available_before_delete = NULL
     WHERE id = _id;
    v_items := 1;
    -- Its section and course come back with it, without their other dishes.
    UPDATE public.subcategories SET deleted_at = NULL, deleted_by = NULL WHERE id = v_sub AND deleted_at IS NOT NULL;
    UPDATE public.categories SET deleted_at = NULL, deleted_by = NULL WHERE id = v_cat AND deleted_at IS NOT NULL;
  END IF;

  PERFORM public.write_audit(
    'menu.' || _kind || '.restored', 'menu_' || _kind, _id,
    jsonb_build_object('name', v_name, 'deleted_at', v_was),
    jsonb_build_object('subcategories', v_subs, 'items', v_items));

  RETURN jsonb_build_object('kind', _kind, 'id', _id, 'name', v_name,
                            'subcategories', v_subs, 'items', v_items, 'already', false);
END;
$$;


--
-- Name: admin_save_combo(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_save_combo(_combo_item_id uuid, _slots jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_slot jsonb;
  v_idx bigint;
  v_opt jsonb;
  v_oidx bigint;
  v_slot_id uuid;
  v_item_id uuid;
  v_label text;
  v_surcharge numeric;
  v_name text;
  v_venue uuid;
  v_count int := 0;
BEGIN
  SELECT venue_id INTO v_venue FROM public.menu_items WHERE id = _combo_item_id;
  IF FOUND AND NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Admin only' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Gone: only someone who manages a restaurant learns that.
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.user_roles
                                WHERE user_id = auth.uid() AND role = 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admin only' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT name INTO v_name FROM public.menu_items WHERE id = _combo_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That dish no longer exists' USING ERRCODE = 'no_data_found';
  END IF;

  IF _slots IS NULL OR jsonb_typeof(_slots) <> 'array' THEN
    RAISE EXCEPTION 'Combo parts must be a list';
  END IF;
  IF jsonb_array_length(_slots) > 6 THEN
    RAISE EXCEPTION 'A combo can have at most 6 parts';
  END IF;

  IF jsonb_array_length(_slots) > 0 AND EXISTS (
    SELECT 1 FROM public.menu_combo_options o
      JOIN public.menu_combo_slots s ON s.id = o.slot_id
     WHERE o.item_id = _combo_item_id AND s.combo_item_id <> _combo_item_id
  ) THEN
    RAISE EXCEPTION '% is a choice inside another combo, so it cannot be a combo itself', v_name;
  END IF;

  DELETE FROM public.menu_combo_slots WHERE combo_item_id = _combo_item_id;

  FOR v_slot, v_idx IN SELECT value, ordinality FROM jsonb_array_elements(_slots) WITH ORDINALITY LOOP
    v_label := nullif(btrim(COALESCE(v_slot->>'label', '')), '');
    IF v_label IS NULL THEN
      RAISE EXCEPTION 'Every part of a combo needs a name (part %)', v_idx;
    END IF;
    IF jsonb_typeof(v_slot->'options') IS DISTINCT FROM 'array'
       OR jsonb_array_length(v_slot->'options') = 0 THEN
      RAISE EXCEPTION '"%" needs at least one dish to choose from', v_label;
    END IF;
    IF jsonb_array_length(v_slot->'options') > 60 THEN
      RAISE EXCEPTION '"%" has too many choices (at most 60)', v_label;
    END IF;

    INSERT INTO public.menu_combo_slots(combo_item_id, sort_order, label, label_bs, label_ar)
    VALUES (_combo_item_id, v_idx::smallint, left(v_label, 40),
            nullif(left(btrim(COALESCE(v_slot->>'label_bs', '')), 40), ''),
            nullif(left(btrim(COALESCE(v_slot->>'label_ar', '')), 40), ''))
    RETURNING id INTO v_slot_id;

    FOR v_opt, v_oidx IN SELECT value, ordinality FROM jsonb_array_elements(v_slot->'options') WITH ORDINALITY LOOP
      v_item_id := (v_opt->>'item_id')::uuid;
      IF v_item_id = _combo_item_id THEN
        RAISE EXCEPTION 'A combo cannot be a choice inside itself';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE id = v_item_id) THEN
        RAISE EXCEPTION 'A dish chosen for "%" no longer exists', v_label USING ERRCODE = 'no_data_found';
      END IF;
      IF EXISTS (SELECT 1 FROM public.menu_combo_slots WHERE combo_item_id = v_item_id) THEN
        RAISE EXCEPTION 'A combo cannot be a choice inside another combo ("%")', v_label;
      END IF;
      v_surcharge := round(COALESCE(nullif(v_opt->>'surcharge', '')::numeric, 0), 2);
      IF v_surcharge < 0 OR v_surcharge > 100 THEN
        RAISE EXCEPTION 'An extra charge must be between 0 and 100 KM';
      END IF;
      INSERT INTO public.menu_combo_options(slot_id, item_id, surcharge, sort_order)
      VALUES (v_slot_id, v_item_id, v_surcharge, v_oidx::smallint)
      ON CONFLICT (slot_id, item_id) DO NOTHING;
    END LOOP;
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('combo_item_id', _combo_item_id, 'slots', v_count);
END;
$$;


--
-- Name: admin_set_waiter_pin(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_set_waiter_pin(_waiter_id uuid, _pin text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
DECLARE
  v_venue uuid;
BEGIN
  SELECT venue_id INTO v_venue FROM public.waiters WHERE id = _waiter_id;
  IF NOT FOUND OR NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Admin only' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'PIN must be exactly 4 digits';
  END IF;
  UPDATE public.waiters
     SET pin_hash = extensions.crypt(_pin, extensions.gen_salt('bf')),
         pin_set_at = now()
   WHERE id = _waiter_id;
END;
$_$;


--
-- Name: after_meal_moment(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.after_meal_moment(_session_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((
    SELECT sc.has_served_main
       AND sc.minutes_since_served >= COALESCE(
             (SELECT rs.after_meal_prompt_minutes FROM public.restaurant_settings rs
                JOIN public.table_sessions ts ON ts.venue_id = rs.venue_id
               WHERE ts.id = _session_id), 8)
      FROM public.session_context(_session_id) sc
  ), false)
  AND NOT EXISTS (
    SELECT 1
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
      JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     WHERE o.table_session_id = _session_id
       AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
       AND mi.meal_role IN ('dessert', 'hot_drink')
       AND o.created_at > (
         SELECT max(mo.created_at)
           FROM public.orders mo
           JOIN public.order_items moi ON moi.order_id = mo.id
           JOIN public.menu_items mmi ON mmi.id = moi.menu_item_id
          WHERE mo.table_session_id = _session_id
            AND mo.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
            AND mmi.meal_role = 'main')
  );
$$;


--
-- Name: analytics_event_allowed(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.analytics_event_allowed(_event text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT _event IN (
    'menu_viewed', 'category_viewed', 'search_performed', 'search_no_results', 'item_viewed',
    'item_added', 'cart_item_removed', 'cart_viewed',
    'suggestion_shown', 'suggestion_accepted', 'suggestion_dismissed',
    'checkout_opened', 'checkout_submitted', 'order_placed', 'order_failed',
    'payment_started', 'payment_confirmed', 'payment_failed', 'payment_delayed', 'payment_switched_to_table',
    'tab_viewed', 'reorder_tapped', 'waiter_called', 'bill_requested', 'feedback_submitted'
  );
$$;


--
-- Name: analytics_item_days(date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.analytics_item_days(_from date, _to date) RETURNS TABLE(item_id uuid, day date, visits integer, basis text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
  v_from timestamptz;
  v_to timestamptz;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read analytics' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _from IS NULL OR _to IS NULL OR _to < _from THEN
    RETURN;
  END IF;

  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);

  RETURN QUERY
  WITH td AS (
    -- analytics_trading_days keeps to current_venue(), the same restaurant as v_venue.
    SELECT t.day AS t_day, t.visits AS t_visits, r.starts_at AS t_start, r.ends_at AS t_end
      FROM public.analytics_trading_days(_from, _to) t
      CROSS JOIN LATERAL public.business_day_range(t.day) r
  ),
  sold AS (
    SELECT DISTINCT oi.menu_item_id AS s_item, public.business_day(co.created_at) AS s_day
      FROM public.order_items oi
      JOIN public.completed_orders co ON co.id = oi.order_id
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE co.created_at >= v_from AND co.created_at < v_to
  ),
  last_sold AS (
    SELECT s_item AS ls_item, max(s_day) AS ls_day FROM sold GROUP BY 1
  ),
  logged AS (
    SELECT DISTINCT l.menu_item_id AS lg_item FROM public.menu_item_availability_log l
     WHERE l.venue_id = v_venue
  ),
  grid AS (
    SELECT mi.id AS g_item, mi.is_available AS g_now, td.*,
           (lg.lg_item IS NOT NULL) AS g_logged,
           ls.ls_day AS g_last_sold,
           EXISTS (SELECT 1 FROM sold s WHERE s.s_item = mi.id AND s.s_day = td.t_day) AS g_sold
      FROM public.menu_items mi
      CROSS JOIN td
      LEFT JOIN logged lg ON lg.lg_item = mi.id
      LEFT JOIN last_sold ls ON ls.ls_item = mi.id
     WHERE mi.venue_id = v_venue
       AND td.t_day >= public.business_day(mi.created_at)
  ),
  judged AS (
    SELECT g.*,
           CASE
             WHEN g.g_sold THEN 'sold'
             WHEN g.g_logged AND (
                    -- State at the start of the day: the last change before it,
                    -- or, if every change came later, the opposite of the first.
                    COALESCE(
                      (SELECT l.is_available FROM public.menu_item_availability_log l
                        WHERE l.menu_item_id = g.g_item AND l.changed_at < g.t_start
                        ORDER BY l.changed_at DESC, l.id DESC LIMIT 1),
                      (SELECT NOT l.is_available FROM public.menu_item_availability_log l
                        WHERE l.menu_item_id = g.g_item
                        ORDER BY l.changed_at, l.id LIMIT 1))
                    -- …or switched back on at some point during it.
                    OR EXISTS (SELECT 1 FROM public.menu_item_availability_log l
                                WHERE l.menu_item_id = g.g_item
                                  AND l.changed_at >= g.t_start AND l.changed_at < g.t_end
                                  AND l.is_available))
               THEN 'logged'
             WHEN NOT g.g_logged AND (g.g_now OR g.t_day <= g.g_last_sold) THEN 'assumed'
           END AS g_basis
      FROM grid g
  )
  SELECT j.g_item, j.t_day, j.t_visits, j.g_basis
    FROM judged j
   WHERE j.g_basis IS NOT NULL;
END;
$$;


--
-- Name: analytics_timestamptz(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.analytics_timestamptz(_value text) RETURNS timestamp with time zone
    LANGUAGE plpgsql STABLE
    AS $$
BEGIN
  IF _value IS NULL OR length(_value) > 64 THEN
    RETURN NULL;
  END IF;
  RETURN _value::timestamptz;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;


--
-- Name: analytics_trading_days(date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.analytics_trading_days(_from date, _to date) RETURNS TABLE(day date, visits integer, orders integer)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
  v_from timestamptz;
  v_to timestamptz;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read analytics' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _from IS NULL OR _to IS NULL OR _to < _from THEN
    RETURN;
  END IF;

  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);

  RETURN QUERY
  SELECT public.business_day(co.created_at),
         count(DISTINCT co.table_session_id)::int,
         count(*)::int
    FROM public.completed_orders co
    JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
   WHERE co.created_at >= v_from AND co.created_at < v_to
   GROUP BY 1;
END;
$$;


--
-- Name: analytics_uuid(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.analytics_uuid(_value text) RETURNS uuid
    LANGUAGE sql IMMUTABLE
    AS $_$
  SELECT CASE
    WHEN _value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN _value::uuid
  END;
$_$;


--
-- Name: analytics_window_start(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.analytics_window_start(_days integer) RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    AS $$
  SELECT r.starts_at
    FROM public.business_day_range(public.business_day() - (GREATEST(COALESCE(_days, 30), 1) - 1)) r;
$$;


--
-- Name: ancova_interval(bigint, numeric, numeric, numeric, numeric, numeric, bigint, numeric, numeric, numeric, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ancova_interval(_n_a bigint, _mean_y_a numeric, _mean_x_a numeric, _var_y_a numeric, _var_x_a numeric, _cov_a numeric, _n_b bigint, _mean_y_b numeric, _mean_x_b numeric, _var_y_b numeric, _var_x_b numeric, _cov_b numeric) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    AS $$
DECLARE
  v_den numeric;
  v_theta numeric;
  v_diff numeric;
  v_va numeric;
  v_vb numeric;
  v_se numeric;
  v_plain_se numeric;
BEGIN
  IF COALESCE(_n_a, 0) < 3 OR COALESCE(_n_b, 0) < 3 THEN
    RETURN jsonb_build_object('difference', NULL, 'ci_low', NULL, 'ci_high', NULL,
                              'significant', false, 'theta', NULL, 'variance_reduction_pct', NULL);
  END IF;

  v_den := (_n_a - 1) * COALESCE(_var_x_a, 0) + (_n_b - 1) * COALESCE(_var_x_b, 0);
  v_theta := CASE WHEN v_den > 0
    THEN ((_n_a - 1) * COALESCE(_cov_a, 0) + (_n_b - 1) * COALESCE(_cov_b, 0)) / v_den
    ELSE 0 END;

  v_diff := (_mean_y_a - _mean_y_b) - v_theta * (COALESCE(_mean_x_a, 0) - COALESCE(_mean_x_b, 0));
  v_va := GREATEST(COALESCE(_var_y_a, 0) - 2 * v_theta * COALESCE(_cov_a, 0)
                   + v_theta * v_theta * COALESCE(_var_x_a, 0), 0);
  v_vb := GREATEST(COALESCE(_var_y_b, 0) - 2 * v_theta * COALESCE(_cov_b, 0)
                   + v_theta * v_theta * COALESCE(_var_x_b, 0), 0);
  v_se := sqrt(v_va / _n_a + v_vb / _n_b);
  v_plain_se := sqrt(COALESCE(_var_y_a, 0) / _n_a + COALESCE(_var_y_b, 0) / _n_b);

  IF v_se = 0 THEN
    RETURN jsonb_build_object('difference', round(v_diff, 2), 'ci_low', round(v_diff, 2),
                              'ci_high', round(v_diff, 2), 'std_error', 0,
                              'significant', v_diff <> 0, 'theta', round(v_theta, 4),
                              'variance_reduction_pct', 100);
  END IF;

  RETURN jsonb_build_object(
    'difference', round(v_diff, 2),
    'ci_low',  round(v_diff - 1.96 * v_se, 2),
    'ci_high', round(v_diff + 1.96 * v_se, 2),
    'std_error', round(v_se, 3),
    'significant', (v_diff - 1.96 * v_se) > 0 OR (v_diff + 1.96 * v_se) < 0,
    'theta', round(v_theta, 4),
    'variance_reduction_pct', CASE WHEN v_plain_se > 0
      THEN round(100 * (1 - (v_se * v_se) / (v_plain_se * v_plain_se)), 1) END
  );
END;
$$;


--
-- Name: app_impact_summary(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.app_impact_summary(_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_since timestamptz := now() - make_interval(days => GREATEST(COALESCE(_days, 30), 1));
  v_causal jsonb;
  v_attributed jsonb;
  v_funnel jsonb;
  v_sessions int;
  v_net numeric;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read the impact summary' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_causal := public.reco_holdout_comparison(_days);

  SELECT count(*), COALESCE(sum(so.net_sales), 0)
    INTO v_sessions, v_net
    FROM public.session_outcomes so
    JOIN public.table_sessions ts ON ts.id = so.session_id
   WHERE so.opened_at > v_since AND so.orders > 0
     AND ts.venue_id = v_venue;

  -- The upper bound, kept and labelled rather than hidden. It is useful — it
  -- is just not causal, and the difference has to be on the page.
  SELECT jsonb_build_object(
           'revenue', COALESCE(round(sum(sc.line_total), 2), 0),
           'orders', count(DISTINCT sc.order_id))
    INTO v_attributed
    FROM public.suggestion_conversions sc
    JOIN public.completed_orders co ON co.id = sc.order_id
    JOIN public.orders o ON o.id = co.id
   WHERE sc.created_at > v_since
     AND o.venue_id = v_venue;

  /*
   * Money left on the table: dishes people look at and do not order.
   *
   * The single most actionable thing on the page, because the fix is usually a
   * description or a price rather than anything technical.
   */
  SELECT COALESCE(jsonb_agg(x ORDER BY x.views DESC), '[]'::jsonb)
    INTO v_funnel
    FROM (
      SELECT mi.name,
             count(*) FILTER (WHERE e.event = 'item_viewed') AS views,
             count(*) FILTER (WHERE e.event = 'item_added') AS adds
        FROM public.analytics_events e
        JOIN public.menu_items mi ON mi.id = public.analytics_uuid(e.props->>'item_id')
       WHERE e.occurred_at > v_since
         AND mi.venue_id = v_venue
         AND e.event IN ('item_viewed', 'item_added')
       GROUP BY mi.id, mi.name
      HAVING count(*) FILTER (WHERE e.event = 'item_viewed') >= 20
         AND count(*) FILTER (WHERE e.event = 'item_added')
             < count(*) FILTER (WHERE e.event = 'item_viewed') * 0.03
       ORDER BY 2 DESC
       LIMIT 5
    ) x;

  RETURN jsonb_build_object(
    'days', _days,
    'sessions', v_sessions,
    'net_sales', round(v_net, 2),
    -- First, and allowed to say "I do not know yet".
    'causal', v_causal,
    'attributed', v_attributed || jsonb_build_object('is_causal', false),
    'looked_at_not_ordered', v_funnel,
    'food_cost', public.food_cost_coverage()
  );
END;
$$;


--
-- Name: current_venue(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_venue() RETURNS uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_set text := nullif(current_setting('tirumi.venue', true), '');
  v_asked text;
  v_id uuid;
BEGIN
  -- 1. What this request already proved.
  IF v_set IS NOT NULL THEN
    RETURN v_set::uuid;
  END IF;

  -- 2. The restaurant the app is showing: any restaurant for a guest, only
  --    one they work at for someone signed in. A waiter whose phone still
  --    asks for the other restaurant (the owner used it last) gets their own.
  BEGIN
    v_asked := nullif(current_setting('request.headers', true), '')::json ->> 'x-venue';
  EXCEPTION WHEN others THEN
    v_asked := NULL;
  END;
  IF v_asked IS NOT NULL THEN
    SELECT id INTO v_id FROM public.venues WHERE slug = v_asked OR id::text = v_asked;
    IF FOUND AND (auth.uid() IS NULL OR public.can_staff(v_id)) THEN
      RETURN v_id;
    END IF;
  END IF;

  -- 3. The restaurant a waiter or restaurant admin works at.
  SELECT venue_id INTO v_id FROM public.user_roles
   WHERE user_id = auth.uid() AND venue_id IS NOT NULL
   ORDER BY role, venue_id
   LIMIT 1;

  RETURN COALESCE(v_id, public.default_venue());
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: table_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.table_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    table_id uuid NOT NULL,
    token text DEFAULT encode(gen_random_bytes(32), 'hex'::text) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    closed_at timestamp with time zone,
    guest_name text,
    assigned_waiter_id uuid,
    first_order_at timestamp with time zone,
    last_served_at timestamp with time zone,
    last_heartbeat_at timestamp with time zone DEFAULT now() NOT NULL,
    host_client_id text,
    covers integer,
    staff_seen_at timestamp with time zone,
    blocked_at timestamp with time zone,
    auto_admitted_at timestamp with time zone,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT table_sessions_covers_check CHECK (((covers IS NULL) OR ((covers > 0) AND (covers <= 50))))
);


--
-- Name: COLUMN table_sessions.covers; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.table_sessions.covers IS 'Staff-entered head count. NULL means unknown and must never be treated as zero.';


--
-- Name: COLUMN table_sessions.staff_seen_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.table_sessions.staff_seen_at IS 'First time a member of staff did anything for this session. From then on nothing is held.';


--
-- Name: COLUMN table_sessions.blocked_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.table_sessions.blocked_at IS 'Staff blocked this session as fake. Every guest RPC refuses it.';


--
-- Name: COLUMN table_sessions.auto_admitted_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.table_sessions.auto_admitted_at IS 'Someone joined this session through auto-approval, without the host or staff saying yes.';


--
-- Name: assert_guest_session(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assert_guest_session(_session_id uuid, _session_token text) RETURNS public.table_sessions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
BEGIN
  SELECT *
    INTO v_session
    FROM public.table_sessions
   WHERE id = _session_id
     AND token = _session_token
     AND is_active = true
     AND blocked_at IS NULL;

  IF FOUND THEN
    -- Everything this guest does from here happens at this table's restaurant,
    -- and its idle timeout is that restaurant's.
    PERFORM public.use_venue(v_session.venue_id);
    IF COALESCE(v_session.last_heartbeat_at, v_session.opened_at)
         > now() - make_interval(mins => public.session_idle_timeout()) THEN
      RETURN v_session;
    END IF;
  END IF;

  RAISE EXCEPTION 'Invalid or expired table session';
END;
$$;


--
-- Name: assign_new_session(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assign_new_session() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM public.assign_session_to_experiment(NEW.id);
  RETURN NEW;
END;
$$;


--
-- Name: assign_session_to_experiment(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assign_session_to_experiment(_session_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_exp public.experiments;
  v_venue uuid;
  v_arm text;
BEGIN
  SELECT venue_id INTO v_venue FROM public.table_sessions WHERE id = _session_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- One running per restaurant (experiments_one_running_per_venue).
  SELECT * INTO v_exp FROM public.experiments WHERE ended_at IS NULL AND venue_id = v_venue LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT arm INTO v_arm FROM public.session_experiment_assignment WHERE session_id = _session_id;
  IF FOUND THEN RETURN v_arm; END IF;

  v_arm := CASE WHEN random() * 100 < v_exp.holdout_pct THEN 'holdout' ELSE 'treatment' END;

  INSERT INTO public.session_experiment_assignment(session_id, experiment_id, arm)
  VALUES (_session_id, v_exp.id, v_arm)
  ON CONFLICT (session_id) DO NOTHING;

  SELECT arm INTO v_arm FROM public.session_experiment_assignment WHERE session_id = _session_id;
  RETURN v_arm;
END;
$$;


--
-- Name: assign_session_waiter(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assign_session_waiter() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE v_section uuid; v_waiter uuid;
BEGIN
  IF NEW.assigned_waiter_id IS NULL THEN
    SELECT section_id INTO v_section FROM public.tables WHERE id = NEW.table_id;
    IF v_section IS NOT NULL THEN
      SELECT sa.waiter_id INTO v_waiter
        FROM public.section_assignments sa
        LEFT JOIN public.table_sessions ts
          ON ts.assigned_waiter_id = sa.waiter_id AND ts.is_active = true
       WHERE sa.section_id = v_section AND sa.shift_date = public.business_day()
       GROUP BY sa.waiter_id
       ORDER BY COUNT(ts.id) ASC, random()
       LIMIT 1;
      NEW.assigned_waiter_id := v_waiter;
    END IF;
  END IF;
  RETURN NEW;
END; $$;


--
-- Name: bandit_readiness(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bandit_readiness() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_decisions bigint;
  v_impressions bigint;
  v_verified_conversions bigint;
  v_with_probability bigint;
  v_pairs_with_support bigint;
  v_stats_shown bigint;
  v_stats_ledger bigint;
  v_sampling boolean;
  v_min_decisions constant int := 2000;
  v_min_pairs constant int := 15;
  v_checks jsonb;
BEGIN
  -- Trusted rather than staff-only: maybe_enable_sampling() calls this from
  -- the nightly job. Signed-in staff read only a restaurant they work at.
  IF NOT public.is_trusted_caller()
     OR (public.is_staff_member() AND NOT public.can_staff(v_venue)) THEN
    RAISE EXCEPTION 'Only staff can read the readiness gate' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- v4 samples whenever the exploration dial is above 0.
  SELECT COALESCE(reco_sampling_enabled, false)
         OR (COALESCE(reco_learner, 'v3') = 'v4' AND COALESCE(reco_exploration, 15) > 0)
    INTO v_sampling
    FROM public.restaurant_settings WHERE venue_id = v_venue;

  SELECT count(*), count(*) FILTER (WHERE d.action_probability IS NOT NULL)
    INTO v_decisions, v_with_probability
    FROM public.recommendation_decisions d
    JOIN public.table_sessions ts ON ts.id = d.session_id
   WHERE ts.venue_id = v_venue;

  SELECT count(*) INTO v_impressions
    FROM public.recommendation_impressions i
    JOIN public.recommendation_decisions d ON d.id = i.decision_id
    JOIN public.table_sessions ts ON ts.id = d.session_id
   WHERE ts.venue_id = v_venue;

  SELECT count(*) INTO v_verified_conversions
    FROM public.suggestion_conversions sc
    JOIN public.completed_orders co ON co.id = sc.order_id
    JOIN public.orders o ON o.id = co.id
   WHERE sc.decision_id IS NOT NULL
     AND o.venue_id = v_venue;

  SELECT count(*) INTO v_pairs_with_support
    FROM (
      SELECT d.chosen_item_id, d.source_item_id
        FROM public.recommendation_decisions d
        JOIN public.table_sessions ts ON ts.id = d.session_id
        JOIN public.recommendation_impressions i ON i.decision_id = d.id
       WHERE d.chosen_item_id IS NOT NULL
         AND ts.venue_id = v_venue
       GROUP BY d.chosen_item_id, d.source_item_id
      HAVING count(*) >= 50
    ) x;

  SELECT COALESCE(sum(st.shown), 0), COALESCE(sum(st.shown_ledger), 0)
    INTO v_stats_shown, v_stats_ledger
    FROM public.suggestion_stats st
    JOIN public.menu_items mi ON mi.id = st.recommended_item_id
   WHERE st.daypart IS NULL
     AND mi.venue_id = v_venue;

  v_checks := jsonb_build_array(
    jsonb_build_object(
      'check', 'impressions_are_server_verified', 'pass', true,
      'note', 'recommendation_impressions is written server-side and deduped by primary key'),
    jsonb_build_object(
      'check', 'acceptance_linked_to_paid_outcome', 'pass', true,
      'note', 'suggestion_conversions.decision_id joins to completed_orders'),
    jsonb_build_object(
      'check', 'stats_learn_from_ledger',
      'pass', v_stats_shown > 0 AND v_stats_ledger >= 0.9 * v_stats_shown,
      'have', v_stats_ledger, 'of', v_stats_shown,
      'note', format('%s of %s counted sightings in suggestion_stats come from the server ledger; '
                     'browser-era rows age out of the 90-day window', v_stats_ledger, v_stats_shown)),
    jsonb_build_object(
      'check', 'action_probabilities_logged',
      'pass', v_decisions = 0 OR v_with_probability = v_decisions,
      'note', format('%s of %s decisions carry a propensity', v_with_probability, v_decisions)),
    jsonb_build_object(
      'check', 'enough_decisions', 'pass', v_decisions >= v_min_decisions,
      'have', v_decisions, 'need', v_min_decisions),
    jsonb_build_object(
      'check', 'enough_pairs_with_support', 'pass', v_pairs_with_support >= v_min_pairs,
      'have', v_pairs_with_support, 'need', v_min_pairs,
      'note', 'distinct pairs with 50+ verified impressions each'),
    jsonb_build_object(
      'check', 'conversions_observed', 'pass', v_verified_conversions > 0,
      'have', v_verified_conversions)
  );

  RETURN jsonb_build_object(
    'ready', NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_checks) c WHERE (c ->> 'pass')::boolean IS NOT TRUE),
    'checks', v_checks,
    'decisions', v_decisions,
    'impressions', v_impressions,
    'verified_conversions', v_verified_conversions,
    'sampling_enabled', v_sampling,
    'policy_version', public.reco_policy_version(),
    'note', CASE WHEN v_sampling
      THEN 'Sampling is live. Propensities are not logged as numbers; the '
           'posterior inputs per candidate are, so they can be reconstructed.'
      ELSE 'Until every check passes the fixed ranker stays. A bandit fed '
           'unreliable counts learns to maximise the noise in them.' END
  );
END;
$$;


--
-- Name: basket_weight(timestamp with time zone, timestamp with time zone, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.basket_weight(_at timestamp with time zone, _now timestamp with time zone DEFAULT now(), _half_life_days numeric DEFAULT 45) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT power(0.5::numeric,
               GREATEST(EXTRACT(EPOCH FROM (_now - _at)) / 86400.0, 0)::numeric
               / GREATEST(COALESCE(_half_life_days, 45), 1));
$$;


--
-- Name: business_day(timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.business_day(_at timestamp with time zone DEFAULT now()) RETURNS date
    LANGUAGE sql STABLE
    AS $$ SELECT ((_at AT TIME ZONE 'Europe/Sarajevo') - interval '5 hours')::date $$;


--
-- Name: business_day_range(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.business_day_range(_day date) RETURNS TABLE(starts_at timestamp with time zone, ends_at timestamp with time zone)
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT ((_day + time '05:00')::timestamp AT TIME ZONE 'Europe/Sarajevo'),
         (((_day + 1) + time '05:00')::timestamp AT TIME ZONE 'Europe/Sarajevo');
$$;


--
-- Name: can_admin(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_admin(_venue uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
     WHERE user_id = auth.uid() AND role = 'admin'::public.app_role
       AND (venue_id IS NULL OR venue_id = _venue)
  );
$$;


--
-- Name: can_manage_menu_image(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_manage_menu_image(_name text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN f.venue IS NOT NULL THEN public.can_admin(f.venue)
              ELSE public.is_super_admin() END
    FROM (SELECT (SELECT v.id FROM public.venues v
                   WHERE strpos(COALESCE(_name, ''), '/') > 1
                     AND v.slug = split_part(_name, '/', 1)) AS venue) f;
$$;


--
-- Name: can_staff(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_staff(_venue uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
     WHERE user_id = auth.uid()
       AND (venue_id = _venue OR (venue_id IS NULL AND role = 'admin'::public.app_role))
  );
$$;


--
-- Name: cancel_order(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_order(_order_id uuid, _reason text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_is_admin boolean;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can cancel an order' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF nullif(trim(coalesce(_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A cancellation reason is required';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF NOT public.can_staff(v_order.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- The manager's override is this restaurant's manager's.
  v_is_admin := public.can_admin(v_order.venue_id);
  PERFORM public.use_venue(v_order.venue_id);

  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('status', 'already_cancelled');
  END IF;

  -- Once the kitchen has started, or money has moved, a manager must decide.
  IF NOT v_is_admin AND (v_order.status IN ('preparing', 'ready', 'served') OR v_order.payment_status = 'paid') THEN
    RAISE EXCEPTION 'A manager must cancel an order that is in production or already paid'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  UPDATE public.orders
     SET status = 'cancelled',
         cancelled_at = now(),
         cancelled_by = auth.uid(),
         cancel_reason = left(trim(_reason), 500)
   WHERE id = _order_id;

  UPDATE public.order_ticket_events
     SET status = 'cancelled', updated_at = now()
   WHERE order_id = _order_id AND status IN ('queued', 'exported');

  PERFORM public.write_audit('order.cancelled', 'order', _order_id,
    to_jsonb(v_order), jsonb_build_object('status', 'cancelled'), _reason);

  RETURN jsonb_build_object('status', 'cancelled',
    'requires_refund', v_order.payment_status = 'paid',
    'total', v_order.total);
END;
$$;


--
-- Name: cart_diet(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cart_diet(_cart_item_ids uuid[]) RETURNS text
    LANGUAGE sql STABLE
    AS $$
  WITH items AS (
    SELECT dietary_tags, station
      FROM public.menu_items
     WHERE id = ANY(COALESCE(_cart_item_ids, '{}'::uuid[]))
  )
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM items WHERE station = 'kitchen') THEN NULL
    -- Vegan first: it is the stricter claim, and a vegan cart is also vegetarian.
    WHEN NOT EXISTS (SELECT 1 FROM items WHERE NOT ('vegan' = ANY(dietary_tags))) THEN 'vegan'
    WHEN NOT EXISTS (SELECT 1 FROM items WHERE NOT ('vegetarian' = ANY(dietary_tags) OR 'vegan' = ANY(dietary_tags))) THEN 'vegetarian'
    ELSE NULL
  END;
$$;


--
-- Name: cart_has_drink(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cart_has_drink(_cart_item_ids uuid[]) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.menu_items mi
     WHERE mi.id = ANY(COALESCE(_cart_item_ids, '{}'::uuid[]))
       AND mi.station = 'bar'
  );
$$;


--
-- Name: claim_ticket_print(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.claim_ticket_print(_order_id uuid, _device_id text, _ticket_type text DEFAULT 'kitchen'::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_rows int := 0;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can print tickets' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.order_ticket_events
     SET status = 'claimed',
         claimed_by_device = left(coalesce(_device_id, 'unknown'), 80),
         claimed_at = now(),
         attempts = attempts + 1,
         updated_at = now()
   WHERE order_id = _order_id
     AND ticket_type = COALESCE(nullif(_ticket_type, ''), 'kitchen')
     AND status IN ('queued', 'failed');

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows > 0;
END;
$$;


--
-- Name: close_settled_sessions(uuid, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.close_settled_sessions(_venue uuid, _idle_only boolean, _reason text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  s record;
  v_outstanding numeric;
  v_unpaid int;
  v_last timestamptz;
  v_timeout int;
  v_closed int := 0;
  v_kept jsonb := '[]'::jsonb;
  v_me uuid := auth.uid();
BEGIN
  PERFORM public.use_venue(_venue);
  v_timeout := public.session_idle_timeout();

  FOR s IN
    SELECT ts.id, ts.table_id, t.table_number, ts.opened_at, ts.last_heartbeat_at, ts.last_served_at
      FROM public.table_sessions ts
      JOIN public.tables t ON t.id = ts.table_id
     WHERE ts.venue_id = _venue AND ts.is_active
     ORDER BY t.table_number
       -- A table being paid or freed right now is left to whoever has it.
       FOR UPDATE OF ts SKIP LOCKED
  LOOP
    SELECT o.outstanding, o.unpaid_orders INTO v_outstanding, v_unpaid
      FROM public.session_outstanding(s.id) o;

    IF v_unpaid > 0 THEN
      v_kept := v_kept || jsonb_build_object(
        'session_id', s.id, 'table_number', s.table_number,
        'outstanding', v_outstanding, 'unpaid_orders', v_unpaid);
      CONTINUE;
    END IF;

    IF _idle_only THEN
      SELECT GREATEST(
               s.opened_at,
               COALESCE(s.last_heartbeat_at, s.opened_at),
               COALESCE(s.last_served_at, s.opened_at),
               COALESCE((SELECT max(o.created_at) FROM public.orders o WHERE o.table_session_id = s.id), s.opened_at))
        INTO v_last;
      IF v_last > now() - make_interval(mins => v_timeout) THEN
        CONTINUE;
      END IF;
    END IF;

    UPDATE public.table_sessions
       SET is_active = false, closed_at = now()
     WHERE id = s.id;

    UPDATE public.waiter_calls
       SET status = 'resolved', resolved_at = now(), resolved_by = v_me
     WHERE table_session_id = s.id AND status <> 'resolved';

    UPDATE public.bill_requests
       SET status = 'resolved', resolved_at = now(), resolved_by = v_me
     WHERE table_session_id = s.id AND status <> 'resolved';

    PERFORM public.write_audit('table.freed', 'table_session', s.id,
      jsonb_build_object('is_active', true, 'table_id', s.table_id),
      jsonb_build_object('is_active', false), _reason);

    v_closed := v_closed + 1;
  END LOOP;

  RETURN jsonb_build_object('closed', v_closed, 'kept', v_kept);
END;
$$;


--
-- Name: close_shift(date, numeric, numeric, text, text, boolean, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.close_shift(_day date DEFAULT NULL::date, _counted_cash numeric DEFAULT NULL::numeric, _counted_terminal numeric DEFAULT NULL::numeric, _terminal_batch_reference text DEFAULT NULL::text, _notes text DEFAULT NULL::text, _acknowledge_issues boolean DEFAULT false, _venue uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := COALESCE(_venue, public.current_venue());
  v_day date := COALESCE(_day, public.business_day());
  v_snapshot jsonb;
  v_id uuid;
  v_cash numeric;
  v_terminal numeric;
  v_online numeric;
BEGIN
  -- Closing the day is a manager's act — that restaurant's manager. A waiter
  -- with a phone must not be able to sign off the drawer.
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can close the day' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- The reconciliation reads the restaurant of the request: make it this one.
  PERFORM public.use_venue(v_venue);
  v_snapshot := public.day_reconciliation(v_day);

  v_cash := COALESCE((v_snapshot ->> 'paid_cash')::numeric, 0);
  v_terminal := COALESCE((v_snapshot ->> 'paid_pos_terminal')::numeric, 0);
  v_online := COALESCE((v_snapshot ->> 'paid_online')::numeric, 0);

  INSERT INTO public.shift_closes(
    venue_id, day, closed_by, expected_cash, expected_terminal, expected_online,
    counted_cash, counted_terminal, terminal_batch_reference, notes,
    acknowledged_issues, snapshot
  )
  VALUES (
    v_venue, v_day, auth.uid(), v_cash, v_terminal, v_online,
    _counted_cash, _counted_terminal, nullif(btrim(coalesce(_terminal_batch_reference, '')), ''),
    nullif(btrim(coalesce(_notes, '')), ''), COALESCE(_acknowledge_issues, false), v_snapshot
  )
  ON CONFLICT (venue_id, day) DO UPDATE SET
    closed_by = EXCLUDED.closed_by,
    closed_at = now(),
    expected_cash = EXCLUDED.expected_cash,
    expected_terminal = EXCLUDED.expected_terminal,
    expected_online = EXCLUDED.expected_online,
    counted_cash = EXCLUDED.counted_cash,
    counted_terminal = EXCLUDED.counted_terminal,
    terminal_batch_reference = EXCLUDED.terminal_batch_reference,
    notes = EXCLUDED.notes,
    acknowledged_issues = EXCLUDED.acknowledged_issues,
    snapshot = EXCLUDED.snapshot
  RETURNING id INTO v_id;

  PERFORM public.write_audit('shift.closed', 'shift', v_id, NULL,
    jsonb_build_object(
      'venue_id', v_venue,
      'day', v_day,
      'expected_cash', v_cash,
      'counted_cash', _counted_cash,
      'cash_difference', COALESCE(_counted_cash, 0) - v_cash,
      'expected_terminal', v_terminal,
      'counted_terminal', _counted_terminal,
      'acknowledged_issues', COALESCE(_acknowledge_issues, false)
    ), _notes);

  RETURN jsonb_build_object(
    'id', v_id,
    'day', v_day,
    'expected_cash', v_cash,
    'expected_terminal', v_terminal,
    'expected_online', v_online,
    -- Reported, never corrected. If the drawer is short, that is the finding.
    'cash_difference', CASE WHEN _counted_cash IS NULL THEN NULL ELSE _counted_cash - v_cash END,
    'terminal_difference', CASE WHEN _counted_terminal IS NULL THEN NULL ELSE _counted_terminal - v_terminal END
  );
END;
$$;


--
-- Name: close_stale_orders(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.close_stale_orders(_hours integer DEFAULT NULL::integer) RETURNS jsonb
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
         AND created_at < v_cutoff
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


--
-- Name: close_stale_sessions(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.close_stale_sessions() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v record;
  v_rows int := 0;
  v_count int := 0;
  v_timeout int;
BEGIN
  -- A signed-in caller closes their own restaurant's sessions; the scheduler
  -- (no user) every restaurant's, each by its own idle timeout.
  FOR v IN
    SELECT id FROM public.venues
     WHERE auth.uid() IS NULL OR id = v_venue
     ORDER BY created_at, id
  LOOP
    PERFORM public.use_venue(v.id);
    v_timeout := public.session_idle_timeout();

    UPDATE public.table_sessions
       SET is_active = false, closed_at = now()
     WHERE venue_id = v.id
       AND is_active = true
       AND COALESCE(last_heartbeat_at, opened_at) <= now() - make_interval(mins => v_timeout);

    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_rows := v_rows + v_count;
  END LOOP;

  PERFORM public.use_venue(v_venue);
  RETURN v_rows;
END;
$$;


--
-- Name: close_tables_overnight(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.close_tables_overnight() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v record;
  v_one jsonb;
  v_result jsonb := '{}'::jsonb;
BEGIN
  IF auth.uid() IS NOT NULL OR NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'The overnight close is the scheduler''s' USING ERRCODE = 'insufficient_privilege';
  END IF;

  FOR v IN SELECT id, slug FROM public.venues ORDER BY created_at, id LOOP
    v_one := public.close_settled_sessions(v.id, true, 'Closed overnight: left open after the work day');
    v_result := v_result || jsonb_build_object(v.slug, jsonb_build_object(
      'closed', v_one -> 'closed', 'kept', jsonb_array_length(v_one -> 'kept')));
  END LOOP;

  INSERT INTO public.maintenance_runs(job, last_run_at, last_result)
  VALUES ('close_tables', now(), v_result)
  ON CONFLICT (job) DO UPDATE SET last_run_at = now(), last_result = EXCLUDED.last_result;

  RETURN v_result;
END;
$$;


--
-- Name: order_ticket_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_ticket_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    ticket_type text DEFAULT 'kitchen'::text NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    format text DEFAULT 'json'::text NOT NULL,
    destination text,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    last_error text,
    exported_at timestamp with time zone,
    printed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    claimed_by_device text,
    claimed_at timestamp with time zone,
    print_verified boolean,
    original_printed_at timestamp with time zone,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT order_ticket_events_format_check CHECK ((format = ANY (ARRAY['json'::text, 'text'::text, 'csv'::text, 'escpos'::text]))),
    CONSTRAINT order_ticket_events_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'claimed'::text, 'exported'::text, 'printed'::text, 'failed'::text, 'cancelled'::text])))
);


--
-- Name: COLUMN order_ticket_events.print_verified; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.order_ticket_events.print_verified IS 'True when the printer itself confirmed the ticket; false when we only know bytes were written to a device that cannot be queried. NULL for tickets that predate the distinction.';


--
-- Name: COLUMN order_ticket_events.original_printed_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.order_ticket_events.original_printed_at IS 'When this ticket FIRST printed, kept across reprints so every printer can print "REPRINT — original 20:14".';


--
-- Name: cloud_print_candidates(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cloud_print_candidates(_types text[]) RETURNS SETOF public.order_ticket_events
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT t.*
    FROM public.order_ticket_events t
    JOIN public.orders o ON o.id = t.order_id
   WHERE t.status = 'queued'
     AND t.venue_id = public.current_venue()
     AND t.ticket_type = ANY(_types)
     AND t.updated_at > now() - interval '60 minutes'
     AND o.status IN ('pending', 'confirmed', 'preparing')
   ORDER BY t.updated_at ASC, t.created_at ASC;
$$;


--
-- Name: cloud_print_claim(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cloud_print_claim(_token text, _ticket_id uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_printer public.printers;
  v_device text;
  v_ticket public.order_ticket_events;
BEGIN
  SELECT * INTO v_printer FROM public.printers WHERE poll_token = _token AND enabled;
  IF v_printer.id IS NULL THEN
    RETURN NULL;
  END IF;
  -- A printer prints only its own restaurant's tickets.
  PERFORM public.use_venue(v_printer.venue_id);
  v_device := left('cloud:' || v_printer.name, 80);

  UPDATE public.order_ticket_events t
     SET status = 'claimed',
         claimed_by_device = v_device,
         claimed_at = now(),
         attempts = t.attempts + 1,
         last_error = NULL,
         updated_at = now()
   WHERE t.id = (
           SELECT c.id
             FROM public.cloud_print_candidates(public.printer_ticket_types(v_printer.station)) c
            WHERE c.venue_id = v_printer.venue_id
              AND (_ticket_id IS NULL OR c.id = _ticket_id)
            LIMIT 1
         )
     AND t.status = 'queued'
  RETURNING t.* INTO v_ticket;

  -- The printer asking again for the job it already has (a retried GET after
  -- a dropped connection) gets the same job back, not the next one — which
  -- would leave the first claimed by nobody who will ever print it.
  IF v_ticket.id IS NULL AND _ticket_id IS NOT NULL THEN
    SELECT * INTO v_ticket
      FROM public.order_ticket_events
     WHERE id = _ticket_id AND status = 'claimed' AND claimed_by_device = v_device
       AND venue_id = v_printer.venue_id;
  END IF;

  IF v_ticket.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'ticket_id', v_ticket.id,
    'order_id', v_ticket.order_id,
    'ticket_type', v_ticket.ticket_type,
    'original_printed_at', v_ticket.original_printed_at,
    'attempts', v_ticket.attempts,
    'paper_width', v_printer.paper_width,
    'plain_text', v_printer.plain_text
  );
END;
$$;


--
-- Name: cloud_print_report(text, uuid, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cloud_print_report(_token text, _ticket_id uuid, _ok boolean, _error text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_printer public.printers;
  v_device text;
  v_id uuid;
BEGIN
  SELECT * INTO v_printer FROM public.printers WHERE poll_token = _token;
  IF v_printer.id IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM public.use_venue(v_printer.venue_id);
  v_device := left('cloud:' || v_printer.name, 80);

  -- Device names are only unique within a restaurant.
  SELECT id INTO v_id
    FROM public.order_ticket_events
   WHERE claimed_by_device = v_device
     AND venue_id = v_printer.venue_id
     AND status = 'claimed'
     AND (_ticket_id IS NULL OR id = _ticket_id)
   ORDER BY claimed_at ASC
   LIMIT 1;

  IF v_id IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.order_ticket_events
     SET status = CASE WHEN _ok THEN 'printed' ELSE 'failed' END,
         printed_at = CASE WHEN _ok THEN now() ELSE NULL END,
         print_verified = CASE WHEN _ok THEN true ELSE NULL END,
         last_error = CASE WHEN _ok THEN NULL ELSE left(coalesce(nullif(btrim(_error), ''), 'The printer reported a problem'), 300) END,
         updated_at = now()
   WHERE id = v_id;

  UPDATE public.printers
     SET last_error = CASE WHEN _ok THEN NULL ELSE left(coalesce(_error, 'print failed'), 300) END,
         updated_at = now()
   WHERE id = v_printer.id;

  RETURN v_id;
END;
$$;


--
-- Name: cloud_printer_checkin(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cloud_printer_checkin(_token text, _protocol text DEFAULT NULL::text, _mac text DEFAULT NULL::text, _status text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_printer public.printers;
  v_device text;
  v_next uuid;
BEGIN
  IF _token IS NULL OR length(_token) < 32 THEN
    RETURN NULL;
  END IF;

  UPDATE public.printers
     SET last_seen_at = now(),
         protocol = COALESCE(CASE WHEN _protocol IN ('star_cloudprnt', 'epson_sdp') THEN _protocol END, protocol),
         device_mac = COALESCE(nullif(left(btrim(coalesce(_mac, '')), 40), ''), device_mac),
         last_status = COALESCE(nullif(left(btrim(coalesce(_status, '')), 120), ''), last_status)
   WHERE poll_token = _token AND enabled
  RETURNING * INTO v_printer;

  IF v_printer.id IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM public.use_venue(v_printer.venue_id);
  v_device := left('cloud:' || v_printer.name, 80);

  -- Device names are only unique within a restaurant.
  UPDATE public.order_ticket_events
     SET status = 'failed',
         last_error = 'The printer fetched this ticket but never confirmed it printed',
         updated_at = now()
   WHERE status = 'claimed'
     AND venue_id = v_printer.venue_id
     AND claimed_by_device = v_device
     AND claimed_at < now() - interval '90 seconds';

  SELECT c.id INTO v_next
    FROM public.cloud_print_candidates(public.printer_ticket_types(v_printer.station)) c
   WHERE c.venue_id = v_printer.venue_id
   LIMIT 1;

  RETURN jsonb_build_object(
    'id', v_printer.id,
    'name', v_printer.name,
    'station', v_printer.station,
    'paper_width', v_printer.paper_width,
    'plain_text', v_printer.plain_text,
    'device', v_device,
    'next_ticket_id', v_next,
    'test_pending', v_printer.test_requested_at IS NOT NULL
      AND (v_printer.last_test_printed_at IS NULL OR v_printer.last_test_printed_at < v_printer.test_requested_at)
  );
END;
$$;


--
-- Name: cloud_printer_test_done(text, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cloud_printer_test_done(_token text, _ok boolean, _error text DEFAULT NULL::text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  UPDATE public.printers
     SET last_test_printed_at = CASE WHEN _ok THEN now() ELSE last_test_printed_at END,
         -- A failed test is not retried forever: clear the request, keep the error.
         test_requested_at = CASE WHEN _ok THEN test_requested_at ELSE NULL END,
         last_error = CASE WHEN _ok THEN NULL ELSE left(coalesce(_error, 'test print failed'), 300) END,
         updated_at = now()
   WHERE poll_token = _token;
$$;


--
-- Name: covers_summary(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.covers_summary(_day date DEFAULT NULL::date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_day date := COALESCE(_day, public.business_day());
  v_result jsonb;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read covers' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT jsonb_build_object(
           'day', v_day,
           'sittings', count(*),
           'counted', count(*) FILTER (WHERE s.covers IS NOT NULL),
           'covers', COALESCE(sum(s.covers), 0),
           'coverage', CASE WHEN count(*) = 0 THEN 0
                            ELSE round(count(*) FILTER (WHERE s.covers IS NOT NULL)::numeric
                                       / count(*)::numeric, 3) END
         )
    INTO v_result
    FROM public.table_sessions s
   WHERE s.venue_id = v_venue
     AND public.business_day(s.opened_at) = v_day;

  RETURN v_result;
END;
$$;


--
-- Name: daily_anomalies(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.daily_anomalies() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_today date := public.business_day();
  v_today_start timestamptz;
  v_start timestamptz;
  v_offset interval;
  v_days jsonb;
  v_pace jsonb;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read analytics' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT starts_at INTO v_today_start FROM public.business_day_range(v_today);
  SELECT starts_at INTO v_start FROM public.business_day_range(v_today - 56);
  v_offset := now() - v_today_start;

  -- The last fourteen complete trading days, each against its own weekday.
  WITH daily AS (
    SELECT public.business_day(co.created_at) AS day,
           sum(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0)) AS net
      FROM public.completed_orders co
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE co.created_at >= v_start AND co.created_at < v_today_start
     GROUP BY 1
  ),
  eval AS (
    SELECT g::date AS d FROM generate_series(v_today - 14, v_today - 1, interval '1 day') g
  ),
  hist AS (
    SELECT e.d, h.net
      FROM eval e
      JOIN daily h ON h.day = ANY (ARRAY[e.d - 7, e.d - 14, e.d - 21, e.d - 28, e.d - 35, e.d - 42])
  ),
  med AS (
    SELECT d, count(*)::int AS n, percentile_cont(0.5) WITHIN GROUP (ORDER BY net) AS med
      FROM hist GROUP BY d
  ),
  mad AS (
    SELECT h.d, percentile_cont(0.5) WITHIN GROUP (ORDER BY abs(h.net - m.med)) AS mad
      FROM hist h JOIN med m ON m.d = h.d GROUP BY h.d
  ),
  scored AS (
    SELECT e.d, COALESCE(dl.net, 0) AS net, dl.day IS NOT NULL AS traded,
           COALESCE(m.n, 0) AS n, m.med,
           GREATEST(1.4826 * COALESCE(md.mad, 0), 0.05 * COALESCE(m.med, 0), 1) AS scale
      FROM eval e
      LEFT JOIN daily dl ON dl.day = e.d
      LEFT JOIN med m ON m.d = e.d
      LEFT JOIN mad md ON md.d = e.d
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'day', s.d,
           'weekday', to_char(s.d, 'FMDay'),
           'net', round(s.net::numeric, 2),
           'traded', s.traded,
           'history', s.n,
           'median', round(s.med::numeric, 2),
           'z', CASE WHEN s.med IS NOT NULL THEN round(((s.net - s.med) / s.scale)::numeric, 2) END,
           'status', CASE
                       WHEN NOT s.traded THEN 'closed'
                       WHEN s.n < 4 THEN 'learning'
                       WHEN abs((s.net - s.med) / s.scale) >= 3 THEN
                         CASE WHEN s.net < s.med THEN 'low' ELSE 'high' END
                       ELSE 'normal' END,
           'alert', s.traded AND s.n >= 4 AND abs((s.net - s.med) / s.scale) >= 3)
         ORDER BY s.d DESC), '[]'::jsonb)
    INTO v_days
    FROM scored s;

  -- Today so far, against the same moment of the same previous weekdays.
  WITH past AS (
    SELECT k, r.starts_at AS s0, r.ends_at AS s1
      FROM generate_series(1, 6) k
      CROSS JOIN LATERAL public.business_day_range(v_today - 7 * k) r
  ),
  past_net AS (
    SELECT p.k,
           sum(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0)) AS full_net,
           COALESCE(sum(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0))
                      FILTER (WHERE co.created_at < p.s0 + v_offset), 0) AS part_net
      FROM past p
      JOIN public.completed_orders co ON co.created_at >= p.s0 AND co.created_at < p.s1
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     GROUP BY p.k
    HAVING sum(co.total) > 0
  ),
  stats AS (
    SELECT count(*)::int AS n,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY full_net) AS usual_full,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY part_net) AS usual_part,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY part_net / NULLIF(full_net, 0)) AS usual_share
      FROM past_net
  ),
  spread AS (
    SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY abs(p.part_net - s.usual_part)) AS mad
      FROM past_net p CROSS JOIN stats s
  ),
  today AS (
    SELECT COALESCE(sum(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0)), 0) AS so_far
      FROM public.completed_orders co
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE co.created_at >= v_today_start AND co.created_at < now()
  ),
  scored AS (
    SELECT t.so_far, s.n, s.usual_full, s.usual_part, s.usual_share,
           GREATEST(1.4826 * COALESCE(sp.mad, 0), 0.05 * COALESCE(s.usual_part, 0), 1) AS scale
      FROM today t CROSS JOIN stats s CROSS JOIN spread sp
  )
  SELECT jsonb_build_object(
           'day', v_today,
           'so_far', round(s.so_far::numeric, 2),
           'history', s.n,
           'usual_so_far', round(s.usual_part::numeric, 2),
           'usual_total', round(s.usual_full::numeric, 2),
           'usual_share', round(s.usual_share::numeric, 3),
           'pace', CASE WHEN s.usual_part > 0 THEN round((s.so_far / s.usual_part)::numeric, 2) END,
           'projected', CASE WHEN s.usual_share >= 0.2 THEN round((s.so_far / s.usual_share)::numeric, 0) END,
           'z', CASE WHEN s.usual_part IS NOT NULL THEN round(((s.so_far - s.usual_part) / s.scale)::numeric, 2) END,
           'status', CASE
                       WHEN s.n < 4 THEN 'learning'
                       WHEN COALESCE(s.usual_share, 0) < 0.2 THEN 'too_early'
                       WHEN abs((s.so_far - s.usual_part) / s.scale) >= 3 THEN
                         CASE WHEN s.so_far < s.usual_part THEN 'behind' ELSE 'ahead' END
                       ELSE 'normal' END,
           'alert', s.n >= 4 AND COALESCE(s.usual_share, 0) >= 0.2
                    AND abs((s.so_far - s.usual_part) / s.scale) >= 3)
    INTO v_pace
    FROM scored s;

  RETURN jsonb_build_object('today', v_pace, 'days', v_days);
END;
$$;


--
-- Name: day_reconciliation(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.day_reconciliation(_day date DEFAULT public.business_day()) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_result jsonb;
  v_from timestamptz;
  v_to timestamptz;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read reconciliation' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT starts_at, ends_at INTO v_from, v_to FROM public.business_day_range(_day);

  WITH day_orders AS (
    SELECT co.*
      FROM public.completed_orders co
     WHERE co.created_at >= v_from AND co.created_at < v_to
       AND EXISTS (SELECT 1 FROM public.orders vo WHERE vo.id = co.id AND vo.venue_id = v_venue)
  ),
  given_back AS (
    SELECT r.method, sum(r.amount) AS amount
      FROM public.order_refunds r
      JOIN day_orders d ON d.id = r.order_id
     WHERE r.status = 'completed'
     GROUP BY r.method
  ),
  taken AS (
    SELECT d.payment_method AS method, sum(d.total) AS amount
      FROM day_orders d
     WHERE d.payment_status IN ('paid', 'partially_refunded', 'refunded')
     GROUP BY d.payment_method
  )
  SELECT jsonb_build_object(
    'day', _day,
    'orders', count(*),
    'gross', COALESCE(sum(total), 0),
    'tips', COALESCE(sum(tip_amount), 0),
    'refunded', COALESCE(sum(refunded_amount), 0),
    'net', COALESCE(sum(total) - sum(refunded_amount), 0),
    'paid_online', COALESCE((SELECT amount FROM taken WHERE method = 'card_online'), 0)
                   - COALESCE((SELECT amount FROM given_back WHERE method = 'card_online'), 0),
    'paid_cash', COALESCE((SELECT amount FROM taken WHERE method = 'cash'), 0)
                 - COALESCE((SELECT amount FROM given_back WHERE method = 'cash'), 0),
    'paid_pos_terminal', COALESCE((SELECT amount FROM taken WHERE method = 'pos_terminal'), 0)
                         - COALESCE((SELECT amount FROM given_back WHERE method = 'pos_terminal'), 0),
    'outstanding', COALESCE(sum(total) FILTER (WHERE payment_status IN ('unpaid', 'pending')), 0),
    'outstanding_orders', count(*) FILTER (WHERE payment_status IN ('unpaid', 'pending')),
    'unfiscalized', COALESCE(sum(total) FILTER (WHERE fiscalization_status <> 'fiscalized'), 0),
    'unfiscalized_orders', count(*) FILTER (WHERE fiscalization_status <> 'fiscalized'),
    'average_order', COALESCE(round(avg(total), 2), 0)
  )
  INTO v_result
  FROM day_orders;

  -- Money that started but never landed: the queue staff must clear.
  SELECT v_result || jsonb_build_object(
    'stuck_payments', COALESCE(count(*), 0),
    'stuck_amount', COALESCE(round(sum(o.total), 2), 0),
    'cancelled_orders', (SELECT count(*) FROM public.orders c
                          WHERE c.venue_id = v_venue
                            AND c.status = 'cancelled'
                            AND c.created_at >= v_from AND c.created_at < v_to),
    -- A callback naming no order we know has no restaurant; the default
    -- restaurant, which received every callback before there were two, keeps counting those.
    'callback_problems', (SELECT count(*) FROM public.payment_callback_events e
                           WHERE (e.venue_id = v_venue
                                  OR (e.venue_id IS NULL AND v_venue = public.default_venue()))
                             AND e.outcome IN ('amount_mismatch', 'currency_mismatch', 'unknown_transaction')
                             AND e.created_at >= v_from AND e.created_at < v_to)
  )
  INTO v_result
  FROM public.orders o
  WHERE o.venue_id = v_venue
    AND o.status IN ('awaiting_payment', 'payment_failed')
    AND o.created_at >= v_from AND o.created_at < v_to;

  RETURN v_result;
END;
$$;


--
-- Name: daypart_acceptance(uuid, text, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.daypart_acceptance(_item_id uuid, _placement text, _source_item_id uuid, _daypart text) RETURNS numeric
    LANGUAGE sql STABLE
    AS $$
  WITH rows AS (
    SELECT st.daypart, st.accepted, st.shown
      FROM public.suggestion_stats st
     WHERE st.recommended_item_id = _item_id
       AND st.placement = _placement
       AND st.source_item_id IS NOT DISTINCT FROM _source_item_id
       AND (st.daypart = _daypart OR st.daypart IS NULL)
  ),
  pr AS (SELECT * FROM public.suggestion_prior(_item_id, _placement))
  SELECT public.smoothed_acceptance(
           COALESCE((SELECT accepted FROM rows WHERE daypart = _daypart), (SELECT accepted FROM rows WHERE daypart IS NULL), 0),
           COALESCE((SELECT shown FROM rows WHERE daypart = _daypart), (SELECT shown FROM rows WHERE daypart IS NULL), 0),
           pr.alpha0, pr.beta0)
    FROM pr;
$$;


--
-- Name: daypart_of(timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.daypart_of(_at timestamp with time zone DEFAULT now()) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE
    WHEN EXTRACT(HOUR FROM (_at AT TIME ZONE 'Europe/Sarajevo')) < 5  THEN 'late'
    WHEN EXTRACT(HOUR FROM (_at AT TIME ZONE 'Europe/Sarajevo')) < 11 THEN 'morning'
    WHEN EXTRACT(HOUR FROM (_at AT TIME ZONE 'Europe/Sarajevo')) < 16 THEN 'lunch'
    WHEN EXTRACT(HOUR FROM (_at AT TIME ZONE 'Europe/Sarajevo')) < 18 THEN 'afternoon'
    WHEN EXTRACT(HOUR FROM (_at AT TIME ZONE 'Europe/Sarajevo')) < 23 THEN 'evening'
    ELSE 'late'
  END;
$$;


--
-- Name: decision_performance(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.decision_performance(_days integer DEFAULT 30) RETURNS TABLE(placement text, policy_version text, decisions bigint, with_suggestion bigint, seen bigint, accepted bigint, acceptance_pct numeric, revenue numeric)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_since timestamptz := now() - make_interval(days => GREATEST(COALESCE(_days, 30), 1));
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT
    d.placement,
    d.policy_version,
    count(*),
    count(*) FILTER (WHERE d.chosen_item_id IS NOT NULL),
    count(i.decision_id),
    count(sc.decision_id),
    CASE WHEN count(i.decision_id) > 0
         THEN round(100.0 * count(sc.decision_id) / count(i.decision_id), 1) ELSE 0 END,
    COALESCE(round(sum(sc.line_total), 2), 0)
  FROM public.recommendation_decisions d
  JOIN public.table_sessions ts ON ts.id = d.session_id
  LEFT JOIN public.recommendation_impressions i ON i.decision_id = d.id
  -- Only conversions on orders that became sales: a cancelled or abandoned
  -- order is not money the suggestion earned.
  LEFT JOIN (SELECT sc0.*
               FROM public.suggestion_conversions sc0
               JOIN public.completed_orders co ON co.id = sc0.order_id) sc ON sc.decision_id = d.id
  WHERE d.created_at > v_since
    AND ts.venue_id = v_venue
  GROUP BY d.placement, d.policy_version
  ORDER BY 8 DESC;
END;
$$;


--
-- Name: default_cost_share(public.meal_role); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.default_cost_share(_role public.meal_role) RETURNS numeric
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT LEAST(GREATEST(COALESCE(
           (s.default_cost_pct ->> COALESCE(_role::text, 'other'))::numeric,
           (s.default_cost_pct ->> 'other')::numeric,
           0.30), 0), 0.95)
    FROM (SELECT default_cost_pct FROM public.restaurant_settings WHERE venue_id = public.current_venue()
          UNION ALL SELECT NULL::jsonb LIMIT 1) s;
$$;


--
-- Name: default_staff_venue(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.default_staff_venue() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.role = 'staff' AND NEW.venue_id IS NULL THEN
    NEW.venue_id := public.default_venue();
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: default_venue(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.default_venue() RETURNS uuid
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT 'a5000000-0000-4000-8000-000000000001'::uuid;
$$;


--
-- Name: eb_lower05(numeric, numeric, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.eb_lower05(_n numeric, _e numeric, _alpha numeric DEFAULT 1, _beta numeric DEFAULT 1) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE WHEN _n IS NULL OR _e IS NULL THEN NULL ELSE
    round(
      ((GREATEST(_n, 0) + _alpha) / (GREATEST(_e, 0) + _beta))
      * power(GREATEST(1 - 1 / (9 * (GREATEST(_n, 0) + _alpha))
                         - 1.645 * sqrt(1 / (9 * (GREATEST(_n, 0) + _alpha))), 0), 3),
      4)
  END;
$$;


--
-- Name: eb_posterior_mean(numeric, numeric, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.eb_posterior_mean(_n numeric, _e numeric, _alpha numeric DEFAULT 1, _beta numeric DEFAULT 1) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE WHEN _n IS NULL OR _e IS NULL THEN NULL
    ELSE round((GREATEST(_n, 0) + _alpha) / (GREATEST(_e, 0) + _beta), 4) END;
$$;


--
-- Name: enforce_bill_request_limits(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_bill_request_limits() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_pending int;
BEGIN
  SELECT count(*) INTO v_pending
    FROM public.bill_requests
   WHERE table_session_id = NEW.table_session_id
     AND status = 'pending';

  IF v_pending > 0 THEN
    RAISE EXCEPTION 'A bill request is already pending';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: enforce_join_request_limits(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_join_request_limits() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_active boolean;
  v_pending int;
  v_open_requests int;
  v_hour_requests int;
BEGIN
  SELECT is_active INTO v_active
    FROM public.table_sessions WHERE id = NEW.table_session_id;
  IF NOT FOUND OR NOT v_active THEN
    RAISE EXCEPTION 'Table is no longer active';
  END IF;

  SELECT count(*) INTO v_pending
    FROM public.session_join_requests
   WHERE table_session_id = NEW.table_session_id
     AND client_id = NEW.client_id
     AND status = 'pending';
  IF v_pending > 0 THEN
    RAISE EXCEPTION 'You already have a pending request';
  END IF;

  SELECT count(*) FILTER (WHERE status = 'pending'),
         count(*) FILTER (WHERE created_at > now() - interval '1 hour')
    INTO v_open_requests, v_hour_requests
    FROM public.session_join_requests
   WHERE table_session_id = NEW.table_session_id;
  IF v_open_requests >= 5 OR v_hour_requests >= 20 THEN
    RAISE EXCEPTION 'Too many requests to join this table — please ask a waiter';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: enforce_order_integrity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_order_integrity() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_privileged boolean := coalesce(current_setting('tirumi.financial_ctx', true), '') = 'on';
  v_reverting boolean := coalesce(current_setting('tirumi.revert_ctx', true), '') = 'on';
BEGIN
  IF NOT v_privileged THEN
    IF NEW.total IS DISTINCT FROM OLD.total
       OR NEW.tip_amount IS DISTINCT FROM OLD.tip_amount
       OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
       OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
       OR NEW.paid_at IS DISTINCT FROM OLD.paid_at
       OR NEW.paid_by IS DISTINCT FROM OLD.paid_by
       OR NEW.refunded_amount IS DISTINCT FROM OLD.refunded_amount
       OR NEW.released_to_kitchen_at IS DISTINCT FROM OLD.released_to_kitchen_at
       OR NEW.order_code IS DISTINCT FROM OLD.order_code
       OR NEW.fiscalization_status IS DISTINCT FROM OLD.fiscalization_status
       OR NEW.fiscal_receipt_number IS DISTINCT FROM OLD.fiscal_receipt_number
       OR NEW.fiscalized IS DISTINCT FROM OLD.fiscalized
    THEN
      RAISE EXCEPTION 'Financial fields can only be changed through an authorised operation'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status
       AND (OLD.status IN ('awaiting_payment', 'payment_failed')
            OR NEW.status IN ('awaiting_payment', 'payment_failed'))
    THEN
      RAISE EXCEPTION 'Payment-gated status changes require an authorised operation'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF OLD.status = 'served' AND NEW.status = 'cancelled' THEN
      RAISE EXCEPTION 'Voiding a served order requires an authorised operation'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT public.order_transition_allowed(OLD.status, NEW.status)
     AND NOT (v_reverting AND public.order_revert_allowed(OLD.status, NEW.status))
  THEN
    RAISE EXCEPTION 'Illegal order transition % -> %', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: enforce_order_item_integrity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_order_item_integrity() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.order_id IS DISTINCT FROM OLD.order_id
     OR NEW.menu_item_id IS DISTINCT FROM OLD.menu_item_id
     OR NEW.unit_price IS DISTINCT FROM OLD.unit_price
     OR NEW.quantity IS DISTINCT FROM OLD.quantity
  THEN
    RAISE EXCEPTION 'Order lines cannot be re-priced or re-pointed once placed'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND coalesce(current_setting('tirumi.item_ctx', true), '') <> 'on'
  THEN
    RAISE EXCEPTION 'Item status is changed by bumping it, not by writing to it'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: enforce_order_limits(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_order_limits() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_active boolean;
  v_heartbeat timestamptz;
  v_recent int;
BEGIN
  SELECT is_active, last_heartbeat_at
    INTO v_active, v_heartbeat
    FROM public.table_sessions
   WHERE id = NEW.table_session_id;

  IF NOT FOUND OR NOT v_active THEN
    RAISE EXCEPTION 'Session is not active';
  END IF;

  IF v_heartbeat < now() - interval '2 minutes' THEN
    RAISE EXCEPTION 'Session inactive — please reopen the menu at the table';
  END IF;

  SELECT count(*) INTO v_recent
    FROM public.orders
   WHERE table_session_id = NEW.table_session_id
     AND created_at > now() - interval '60 seconds';

  IF v_recent >= 5 THEN
    RAISE EXCEPTION 'Too many orders — please wait a moment';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: enforce_settings_integrity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_settings_integrity() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  -- The venue QR token may only change through rotate_venue_qr_token(), which
  -- sets this transaction-local GUC. Same pattern as tirumi.financial_ctx.
  IF NEW.venue_qr_token IS DISTINCT FROM OLD.venue_qr_token
     AND coalesce(current_setting('tirumi.qr_ctx', true), '') <> 'on'
  THEN
    RAISE EXCEPTION 'The venue QR token can only be changed by rotating it'
      USING ERRCODE = 'insufficient_privilege',
            HINT = 'Use Admin → QR Codes → New code, which calls rotate_venue_qr_token().';
  END IF;

  -- Keep the singleton a singleton.
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'restaurant_settings is a single row';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;


--
-- Name: enforce_waiter_call_limits(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_waiter_call_limits() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_pending int;
  v_last timestamptz;
BEGIN
  SELECT count(*) INTO v_pending
    FROM public.waiter_calls
   WHERE table_session_id = NEW.table_session_id
     AND status = 'pending';

  IF v_pending > 0 THEN
    RAISE EXCEPTION 'A waiter has already been called';
  END IF;

  SELECT max(resolved_at) INTO v_last
    FROM public.waiter_calls
   WHERE table_session_id = NEW.table_session_id;

  IF v_last IS NOT NULL AND v_last > now() - interval '60 seconds' THEN
    RAISE EXCEPTION 'Please wait a minute before calling again';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: enqueue_order_ticket(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enqueue_order_ticket(_order_id uuid, _ticket_type text DEFAULT 'kitchen'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_type text := COALESCE(nullif(_ticket_type, ''), 'kitchen');
  v_station text;
  v_payload jsonb;
  v_items jsonb;
  v_ticket_id uuid;
BEGIN
  -- 'kitchen' and 'bar' are station tickets; anything else (e.g. a future
  -- 'receipt') gets every line.
  v_station := CASE WHEN v_type IN ('kitchen', 'bar') THEN v_type ELSE NULL END;

  SELECT COALESCE(jsonb_agg(line.item ORDER BY line.created_at ASC, line.id, line.part_no), '[]'::jsonb)
    INTO v_items
    FROM (
      -- The order's own lines for this station, as before. A combo line also
      -- says what it contained.
      SELECT oi.created_at, oi.id, 0::bigint AS part_no,
             jsonb_build_object(
               'id', oi.id,
               'menu_item_id', oi.menu_item_id,
               'name', mi.name,
               'quantity', oi.quantity,
               'notes', oi.notes,
               'status', oi.status,
               'station', oi.station,
               'allergens', COALESCE(to_jsonb(mi.allergens), '[]'::jsonb)
             )
             || CASE WHEN jsonb_typeof(oi.components) = 'array'
                     THEN jsonb_build_object('components', oi.components)
                     ELSE '{}'::jsonb END AS item
        FROM public.order_items oi
        JOIN public.menu_items mi ON mi.id = oi.menu_item_id
       WHERE oi.order_id = _order_id
         AND (v_station IS NULL OR oi.station = v_station)

      UNION ALL

      -- Combo parts made at this station, under a combo line made elsewhere.
      -- The part keeps its line's id: it is that line, seen from here.
      SELECT oi.created_at, oi.id, part.ordinality AS part_no,
             jsonb_build_object(
               'id', oi.id,
               'menu_item_id', pmi.id,
               'name', COALESCE(nullif(part.value->>'name', ''), pmi.name, 'Item'),
               'quantity', oi.quantity,
               'notes', oi.notes,
               'status', oi.status,
               'station', part.value->>'station',
               'allergens', COALESCE(to_jsonb(pmi.allergens), '[]'::jsonb),
               'slot_label', part.value->>'slot_label',
               'part_of', mi.name,
               'combo_menu_item_id', oi.menu_item_id
             ) AS item
        FROM public.order_items oi
        JOIN public.menu_items mi ON mi.id = oi.menu_item_id
        CROSS JOIN LATERAL jsonb_array_elements(
               CASE WHEN jsonb_typeof(oi.components) = 'array' THEN oi.components ELSE '[]'::jsonb END
             ) WITH ORDINALITY AS part(value, ordinality)
        LEFT JOIN public.menu_items pmi ON pmi.id::text = part.value->>'item_id'
       WHERE oi.order_id = _order_id
         AND v_station IS NOT NULL
         AND oi.station IS DISTINCT FROM v_station
         AND part.value->>'station' = v_station
    ) line;

  IF jsonb_array_length(v_items) = 0 THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
           'order_id', o.id,
           'order_code', o.order_code,
           'ticket_type', v_type,
           'station', v_station,
           'created_at', o.created_at,
           'status', o.status,
           'payment_method', o.payment_method,
           'payment_status', o.payment_status,
           'guest_name', o.guest_name,
           'notes', o.notes,
           'total', o.total,
           'table_number', t.table_number,
           'section_id', t.section_id,
           'items', v_items
         )
    INTO v_payload
    FROM public.orders o
    JOIN public.table_sessions s ON s.id = o.table_session_id
    JOIN public.tables t ON t.id = s.table_id
   WHERE o.id = _order_id;

  IF v_payload IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  INSERT INTO public.order_ticket_events(order_id, ticket_type, status, format, payload)
  VALUES (_order_id, v_type, 'queued', 'json', v_payload)
  ON CONFLICT (order_id, ticket_type)
  DO UPDATE SET
    payload = EXCLUDED.payload,
    updated_at = now()
  RETURNING id INTO v_ticket_id;

  RETURN v_ticket_id;
END;
$$;


--
-- Name: enqueue_station_tickets(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enqueue_station_tickets(_order_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_kitchen uuid;
  v_bar uuid;
BEGIN
  v_kitchen := public.enqueue_order_ticket(_order_id, 'kitchen');
  v_bar := public.enqueue_order_ticket(_order_id, 'bar');
  RETURN COALESCE(v_kitchen, v_bar);
END;
$$;


--
-- Name: experiment_power(uuid, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.experiment_power(_experiment_id uuid, _mde_pct numeric DEFAULT 5) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_started timestamptz;
  v_ended timestamptz;
  v_pct numeric;
  v_n bigint; v_mean numeric; v_sd numeric;
  v_delta numeric; v_needed_per_arm numeric;
  v_days numeric; v_rate numeric;
  v_h numeric;
  v_base numeric;
  v_total_current numeric;
  v_total_even numeric;
  c_z2 constant numeric := 7.849;  -- (1.960 + 0.842)²
BEGIN
  SELECT venue_id, started_at, ended_at, holdout_pct INTO v_venue, v_started, v_ended, v_pct
    FROM public.experiments WHERE id = _experiment_id;
  IF v_started IS NULL THEN RETURN NULL; END IF;

  -- A signed-in user reads only the experiments of a restaurant they work at.
  IF auth.uid() IS NOT NULL AND NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT count(*), avg(so.net_sales), stddev_samp(so.net_sales)
    INTO v_n, v_mean, v_sd
    FROM public.session_outcomes so
    JOIN public.session_experiment_assignment a ON a.session_id = so.session_id
    JOIN public.table_sessions ts ON ts.id = so.session_id
   WHERE a.experiment_id = _experiment_id AND so.orders > 0
     AND ts.venue_id = v_venue;

  IF COALESCE(v_n, 0) < 10 OR COALESCE(v_sd, 0) = 0 OR COALESCE(v_mean, 0) = 0 THEN
    RETURN jsonb_build_object('ready', false, 'sessions', COALESCE(v_n, 0));
  END IF;

  v_delta := v_mean * COALESCE(_mde_pct, 5) / 100.0;
  v_needed_per_arm := ceil(15.7 * power(v_sd, 2) / power(v_delta, 2));
  v_base := c_z2 * power(v_sd, 2) / power(v_delta, 2);
  v_h := LEAST(GREATEST(COALESCE(v_pct, 10), 1), 50) / 100.0;
  v_total_current := ceil(v_base * (1 / v_h + 1 / (1 - v_h)));
  v_total_even := ceil(v_base * 4);

  v_days := GREATEST(EXTRACT(EPOCH FROM (LEAST(now(), COALESCE(v_ended, now())) - v_started)) / 86400.0, 0.5);
  v_rate := v_n / v_days;

  RETURN jsonb_build_object(
    'ready', true,
    'mde_pct', COALESCE(_mde_pct, 5),
    'sessions_so_far', v_n,
    'sessions_needed_per_arm', v_needed_per_arm,
    'sessions_per_day', round(v_rate, 1),
    'days_remaining', CASE WHEN v_rate > 0
      THEN GREATEST(0, ceil((v_total_current - v_n) / v_rate)) ELSE NULL END,
    'days_to_answer', jsonb_build_object(
      'holdout_pct', v_pct,
      'sessions_needed', v_total_current,
      'days', CASE WHEN v_rate > 0 THEN ceil(v_total_current / v_rate) END,
      'days_remaining', CASE WHEN v_rate > 0
        THEN GREATEST(0, ceil((v_total_current - v_n) / v_rate)) END),
    'days_to_answer_at_50', jsonb_build_object(
      'holdout_pct', 50,
      'sessions_needed', v_total_even,
      'days', CASE WHEN v_rate > 0 THEN ceil(v_total_even / v_rate) END)
  );
END;
$$;


--
-- Name: experiment_srm(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.experiment_srm(_experiment_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_pct numeric;
  v_venue uuid;
  v_n_hold bigint; v_n_treat bigint; v_n bigint;
  v_exp_hold numeric; v_exp_treat numeric;
  v_chi numeric;
BEGIN
  IF NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'Only staff can read an experiment' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT holdout_pct, venue_id INTO v_pct, v_venue FROM public.experiments WHERE id = _experiment_id;
  IF v_pct IS NULL THEN RETURN NULL; END IF;

  IF auth.uid() IS NOT NULL AND NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read an experiment' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT count(*) FILTER (WHERE arm = 'holdout'), count(*) FILTER (WHERE arm = 'treatment')
    INTO v_n_hold, v_n_treat
    FROM public.session_experiment_assignment WHERE experiment_id = _experiment_id;

  v_n := v_n_hold + v_n_treat;
  IF v_n < 50 THEN
    RETURN jsonb_build_object('checked', false, 'reason', 'too_few_sessions',
                              'holdout', v_n_hold, 'treatment', v_n_treat);
  END IF;

  v_exp_hold := v_n * v_pct / 100.0;
  v_exp_treat := v_n - v_exp_hold;
  v_chi := power(v_n_hold - v_exp_hold, 2) / NULLIF(v_exp_hold, 0)
         + power(v_n_treat - v_exp_treat, 2) / NULLIF(v_exp_treat, 0);

  RETURN jsonb_build_object(
    'checked', true,
    'holdout', v_n_hold,
    'treatment', v_n_treat,
    'expected_holdout_pct', v_pct,
    'observed_holdout_pct', round(100.0 * v_n_hold / v_n, 1),
    'chi_square', round(v_chi, 2),
    'healthy', v_chi < 10.83
  );
END;
$$;


--
-- Name: food_cost_coverage(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.food_cost_coverage() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'items', count(*),
    'with_cost', count(*) FILTER (WHERE food_cost IS NOT NULL),
    'coverage', CASE WHEN count(*) = 0 THEN 0
                     ELSE round(count(*) FILTER (WHERE food_cost IS NOT NULL)::numeric / count(*), 3) END)
    FROM public.menu_items WHERE is_available AND venue_id = public.current_venue();
$$;


--
-- Name: freeze_assignment(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.freeze_assignment() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  RAISE EXCEPTION 'An experiment assignment cannot be changed after the fact'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;


--
-- Name: freeze_reco_holdout(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.freeze_reco_holdout() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.reco_holdout IS DISTINCT FROM OLD.reco_holdout THEN
    RAISE EXCEPTION 'An order''s experiment group cannot be changed after the fact'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: freeze_venue(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.freeze_venue() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.venue_id IS DISTINCT FROM OLD.venue_id THEN
    RAISE EXCEPTION 'A % row cannot move to another restaurant', TG_TABLE_NAME
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: funnel_summary(date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.funnel_summary(_from date DEFAULT (public.business_day() - 6), _to date DEFAULT public.business_day()) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_from timestamptz;
  v_to timestamptz;
  v_steps jsonb;
  v_visits bigint;
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read analytics' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _to < _from THEN
    RAISE EXCEPTION 'End date is before start date';
  END IF;
  IF (_to - _from) > 400 THEN
    RAISE EXCEPTION 'Range is limited to 400 days';
  END IF;

  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);

  SELECT count(DISTINCT e.visit_id) INTO v_visits
    FROM public.analytics_events e
   WHERE e.occurred_at >= v_from AND e.occurred_at < v_to
     AND COALESCE(e.venue_id, public.default_venue()) = v_venue;

  WITH steps(step, ord) AS (
    VALUES ('menu_viewed', 1), ('category_viewed', 2), ('item_viewed', 3), ('item_added', 4),
           ('cart_viewed', 5), ('checkout_opened', 6), ('order_placed', 7)
  ),
  counted AS (
    SELECT e.event, count(DISTINCT e.visit_id) AS n
      FROM public.analytics_events e
     WHERE e.occurred_at >= v_from AND e.occurred_at < v_to
       AND COALESCE(e.venue_id, public.default_venue()) = v_venue
       AND e.event IN ('menu_viewed', 'category_viewed', 'item_viewed', 'item_added',
                       'cart_viewed', 'checkout_opened', 'order_placed')
     GROUP BY e.event
  )
  SELECT jsonb_agg(jsonb_build_object('step', s.step, 'visits', COALESCE(c.n, 0)) ORDER BY s.ord)
    INTO v_steps
    FROM steps s
    LEFT JOIN counted c ON c.event = s.step;

  RETURN jsonb_build_object(
    'from', _from,
    'to', _to,
    'visits', COALESCE(v_visits, 0),
    'steps', v_steps
  );
END;
$$;


--
-- Name: get_popular_items(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_popular_items(_limit integer DEFAULT 8, _days integer DEFAULT 30) RETURNS TABLE(menu_item_id uuid, qty bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT oi.menu_item_id, sum(oi.quantity)::bigint AS qty
    FROM public.completed_orders o
    JOIN public.order_items oi ON oi.order_id = o.id
   WHERE o.created_at > now() - make_interval(days => GREATEST(COALESCE(_days, 30), 1))
     AND oi.venue_id = public.menu_venue()
   GROUP BY oi.menu_item_id
  HAVING count(DISTINCT o.id) >= 3
   ORDER BY qty DESC, oi.menu_item_id
   LIMIT LEAST(GREATEST(COALESCE(_limit, 8), 1), 50);
$$;


--
-- Name: get_waiter_id(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_waiter_id(_user_id uuid) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT id FROM public.waiters
   WHERE user_id = _user_id
     AND (_user_id = auth.uid() OR public.can_staff(venue_id))
   ORDER BY (venue_id = public.current_venue()) DESC, created_at, id
   LIMIT 1
$$;


--
-- Name: guard_held_order(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_held_order() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF OLD.held_reason IS NOT NULL AND OLD.released_to_kitchen_at IS NULL
     AND NEW.released_to_kitchen_at IS NULL AND NEW.status <> 'cancelled'
     AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.held_reason IS NULL)
  THEN
    RAISE EXCEPTION 'This order is waiting for a member of staff to confirm it'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_order_item_promotion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_order_item_promotion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.regular_unit_price IS DISTINCT FROM OLD.regular_unit_price
     OR NEW.components IS DISTINCT FROM OLD.components
  THEN
    RAISE EXCEPTION 'Order lines cannot be re-priced or re-pointed once placed'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_same_venue(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_same_venue() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  i int := 0;
  v_ref uuid;
  v_venue uuid;
BEGIN
  WHILE i + 1 < TG_NARGS LOOP
    v_ref := (to_jsonb(NEW) ->> TG_ARGV[i])::uuid;
    IF v_ref IS NOT NULL THEN
      EXECUTE format('SELECT venue_id FROM public.%I WHERE id = $1', TG_ARGV[i + 1]) INTO v_venue USING v_ref;
      IF v_venue IS NOT NULL AND v_venue IS DISTINCT FROM NEW.venue_id THEN
        RAISE EXCEPTION 'Not available at this restaurant'
          USING ERRCODE = 'check_violation',
                DETAIL = format('%s.%s belongs to another restaurant', TG_TABLE_NAME, TG_ARGV[i]);
      END IF;
    END IF;
    i := i + 2;
  END LOOP;
  RETURN NEW;
END;
$_$;


--
-- Name: guard_venue_access(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_venue_access() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF auth.uid() IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid()) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.venue_id IS NOT NULL AND NOT public.can_staff(OLD.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.venue_id IS NOT NULL AND NOT public.can_staff(NEW.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;


--
-- Name: guest_auto_approve_join_request(integer, text, uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_auto_approve_join_request(_table_number integer, _qr_token text, _session_id uuid, _request_id uuid, _client_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_table public.tables;
  v_session public.table_sessions;
  v_request public.session_join_requests;
BEGIN
  v_table := public.resolve_table_for_token(_table_number, _qr_token);
  IF v_table.id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  SELECT * INTO v_session
    FROM public.table_sessions
   WHERE id = _session_id AND table_id = v_table.id AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  UPDATE public.session_join_requests
     SET status = 'approved', resolved_by_name = 'auto'
   WHERE id = _request_id
     AND table_session_id = _session_id
     AND client_id = _client_id
     AND status = 'pending'
     AND created_at <= now() - interval '30 seconds'
     AND COALESCE(v_session.last_heartbeat_at, v_session.opened_at) <= now() - interval '2 minutes'
     AND v_session.blocked_at IS NULL
   RETURNING * INTO v_request;

  IF NOT FOUND THEN
    RETURN public.guest_get_join_request(_session_id, _request_id, _client_id);
  END IF;

  UPDATE public.table_sessions
     SET auto_admitted_at = COALESCE(auto_admitted_at, now())
   WHERE id = v_session.id;

  RETURN jsonb_build_object(
    'status', 'approved',
    'session_id', v_session.id,
    'session_token', v_session.token,
    'guest_name', v_request.guest_name
  );
END;
$$;


--
-- Name: guest_call_waiter(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_call_waiter(_session_id uuid, _session_token text, _reason text DEFAULT 'assist'::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_call public.waiter_calls;
  v_reason text := CASE WHEN _reason IN ('assist', 'pay') THEN _reason ELSE 'assist' END;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

  UPDATE public.table_sessions
     SET last_heartbeat_at = now()
   WHERE id = v_session.id;

  INSERT INTO public.waiter_calls(table_session_id, reason)
  VALUES (v_session.id, v_reason)
  RETURNING * INTO v_call;

  RETURN jsonb_build_object('call_id', v_call.id, 'status', v_call.status);
END;
$$;


--
-- Name: guest_cancel_reservation(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_cancel_reservation(_id uuid, _token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  UPDATE public.reservations
     SET status = 'cancelled', cancelled_by = 'guest', updated_at = now()
   WHERE id = _id AND token = _token
     AND status IN ('pending', 'confirmed') AND reserved_for > now();
  RETURN public.guest_reservation(_id, _token);
END;
$$;


--
-- Name: guest_check_venue_token(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_check_venue_token(_token text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_settings public.restaurant_settings;
  v_valid boolean := true;
BEGIN
  SELECT * INTO v_settings FROM public.restaurant_settings
   WHERE _token IS NOT NULL AND venue_qr_token = _token;
  IF NOT FOUND THEN
    v_valid := false;
    SELECT * INTO v_settings FROM public.restaurant_settings WHERE venue_id = public.default_venue();
  END IF;

  RETURN jsonb_build_object(
    'valid', v_valid,
    'venue', (SELECT slug FROM public.venues WHERE id = v_settings.venue_id),
    'ordering_enabled', COALESCE(v_settings.ordering_enabled, true),
    'paused_message', v_settings.ordering_paused_message,
    -- So the entry screen can reject "table 97" before a round trip.
    'max_table_number', (SELECT max(table_number) FROM public.tables WHERE venue_id = v_settings.venue_id)
  );
END;
$$;


--
-- Name: guest_forget_me(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_forget_me(_client_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_sessions int := 0;
  v_profile int := 0;
BEGIN
  IF _client_id IS NULL OR length(trim(_client_id)) = 0 THEN
    RETURN jsonb_build_object('forgotten', false, 'reason', 'no_client_id');
  END IF;

  UPDATE public.table_sessions SET host_client_id = NULL WHERE host_client_id = _client_id;
  GET DIAGNOSTICS v_sessions = ROW_COUNT;

  DELETE FROM public.session_join_requests WHERE client_id = _client_id;

  DELETE FROM public.guest_profiles WHERE client_id = _client_id;
  GET DIAGNOSTICS v_profile = ROW_COUNT;

  RETURN jsonb_build_object(
    'forgotten', true,
    'sessions_unlinked', v_sessions,
    'profile_removed', v_profile > 0);
END;
$$;


--
-- Name: guest_get_combos(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_get_combos() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(jsonb_agg(c.combo ORDER BY c.combo_item_id), '[]'::jsonb)
    FROM (
      SELECT s.combo_item_id,
             jsonb_build_object(
               'combo_item_id', s.combo_item_id,
               'slots', jsonb_agg(jsonb_build_object(
                 'id', s.id,
                 'label', s.label,
                 'label_bs', s.label_bs,
                 'label_ar', s.label_ar,
                 'sort_order', s.sort_order,
                 'options', (
                   SELECT COALESCE(jsonb_agg(jsonb_build_object(
                            'item_id', mi.id,
                            'surcharge', o.surcharge,
                            'name', mi.name,
                            'name_bs', mi.name_bs,
                            'name_ar', mi.name_ar,
                            'price', mi.price,
                            'image_url', mi.image_url,
                            'is_available', mi.is_available,
                            'available_from', mi.available_from,
                            'available_to', mi.available_to,
                            'sale_kind', mi.sale_kind,
                            'sale_value', mi.sale_value,
                            'sale_starts_at', mi.sale_starts_at,
                            'sale_ends_at', mi.sale_ends_at,
                            'station', mi.station
                          ) ORDER BY o.sort_order, mi.name), '[]'::jsonb)
                     FROM public.menu_combo_options o
                     JOIN public.menu_items mi ON mi.id = o.item_id AND mi.deleted_at IS NULL
                    WHERE o.slot_id = s.id
                 )
               ) ORDER BY s.sort_order, s.id)
             ) AS combo
        FROM public.menu_combo_slots s
       WHERE s.venue_id = public.menu_venue()
       GROUP BY s.combo_item_id
    ) c;
$$;


--
-- Name: guest_get_join_request(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_get_join_request(_session_id uuid, _request_id uuid, _client_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_request public.session_join_requests;
  v_session public.table_sessions;
BEGIN
  SELECT *
    INTO v_request
    FROM public.session_join_requests
   WHERE id = _request_id
     AND table_session_id = _session_id
     AND client_id = _client_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'missing');
  END IF;

  SELECT *
    INTO v_session
    FROM public.table_sessions
   WHERE id = v_request.table_session_id
     AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  RETURN jsonb_build_object(
    'status', v_request.status,
    'session_id', v_session.id,
    'session_token', CASE WHEN v_request.status = 'approved' THEN v_session.token ELSE NULL END,
    'guest_name', v_request.guest_name
  );
END;
$$;


--
-- Name: guest_get_order_payment(uuid, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_get_order_payment(_session_id uuid, _session_token text, _order_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_order public.orders;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

  SELECT * INTO v_order
    FROM public.orders
   WHERE id = _order_id AND table_session_id = v_session.id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'order_status', v_order.status,
    'payment_status', v_order.payment_status,
    'payment_method', v_order.payment_method,
    'total', v_order.total,
    'released', v_order.released_to_kitchen_at IS NOT NULL
  );
END;
$$;


--
-- Name: guest_get_recommendations(uuid, text, uuid[], text, text, integer, text[], text[], uuid[], integer[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_get_recommendations(_session_id uuid, _session_token text, _cart_item_ids uuid[] DEFAULT '{}'::uuid[], _placement text DEFAULT 'cart'::text, _language text DEFAULT 'en'::text, _limit integer DEFAULT 4, _exclude_allergens text[] DEFAULT '{}'::text[], _require_tags text[] DEFAULT '{}'::text[], _exclude_item_ids uuid[] DEFAULT '{}'::uuid[], _cart_quantities integer[] DEFAULT NULL::integer[]) RETURNS TABLE(decision_id uuid, id uuid, name text, name_bs text, name_ar text, price numeric, image_url text, dietary_tags text[], recommendation_type text, reason text, source_item_id uuid, suggested_quantity integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_decision_id uuid;
  v_top record;
  v_candidates jsonb;
  v_arm text;
  v_experiment uuid;
  v_limit int := LEAST(GREATEST(COALESCE(_limit, 4), 1), 8);
  v_allergens text[] := COALESCE(_exclude_allergens, '{}'::text[]);
  v_cart_value numeric;
  -- The menu is taken as halal and alcohol-free throughout, so those are not
  -- filters here: a dish nobody got round to tagging "halal" is still halal
  -- and must not drop out of the suggestions for it.
  v_tags text[] := ARRAY(SELECT tg FROM unnest(COALESCE(_require_tags, '{}'::text[])) tg
                          WHERE tg NOT IN ('halal', 'alcohol_free', 'no_alcohol'));
  v_declined text[];
  v_probability numeric := 1.0;
  -- v4 (20261116130000_reco_learner_v4.sql): which ranker, and the guest's language.
  v_learner text := public.reco_learner_for(public.current_venue());
  v_lang text := CASE WHEN _language IN ('en', 'bs', 'ar') THEN _language ELSE 'en' END;
BEGIN
  PERFORM public.assert_guest_session(_session_id, _session_token);

  -- Twice in one transaction must not fail on the temp tables.
  DROP TABLE IF EXISTS pg_temp._ranked;
  DROP TABLE IF EXISTS pg_temp._scored;

  -- What the guest said no to this visit, as groups.
  v_declined := ARRAY(
    SELECT DISTINCT public.reco_kind_group(public.reco_kind(mi.name, sub.name, mi.meal_role, mi.station))
      FROM public.menu_items mi
      LEFT JOIN public.subcategories sub ON sub.id = mi.subcategory_id
     WHERE mi.id = ANY(COALESCE(_exclude_item_ids, '{}'::uuid[])));

  IF v_learner = 'v4' THEN
    CREATE TEMP TABLE _scored ON COMMIT DROP AS
      SELECT r.*, (r.grp = ANY(v_declined)) AS declined
        FROM public.reco_rank_scored_v4(
               _cart_item_ids, _placement, _language, 24, _session_id, v_allergens, _cart_quantities) r
       WHERE NOT (r.id = ANY(COALESCE(_exclude_item_ids, '{}'::uuid[])))
         AND v_tags <@ COALESCE(r.dietary_tags, '{}'::text[]);
  ELSE
    CREATE TEMP TABLE _scored ON COMMIT DROP AS
      SELECT r.*, (r.grp = ANY(v_declined)) AS declined
        FROM public.reco_rank_scored(
               _cart_item_ids, _placement, _language, 24, _session_id, v_allergens, _cart_quantities) r
       WHERE NOT (r.id = ANY(COALESCE(_exclude_item_ids, '{}'::uuid[])))
         AND v_tags <@ COALESCE(r.dietary_tags, '{}'::text[]);
  END IF;

  CREATE TEMP TABLE _ranked ON COMMIT DROP AS
    SELECT f.*, row_number() OVER (ORDER BY f.declined, f.ord) AS rnk
      FROM (SELECT sc.* FROM _scored sc ORDER BY sc.declined, sc.ord LIMIT v_limit) f;

  SELECT a.arm, a.experiment_id INTO v_arm, v_experiment
    FROM public.session_experiment_assignment a WHERE a.session_id = _session_id;

  SELECT round(sum(mi.price), 2) INTO v_cart_value
    FROM public.menu_items mi
   WHERE mi.id = ANY(COALESCE(_cart_item_ids, '{}'::uuid[]));

  -- The shortlist, not just the winner, in the order it was ranked: needed
  -- to estimate a policy you did not run.
  IF v_learner = 'v4' THEN
    -- With each candidate's posterior, so the choice can be re-run offline.
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'item_id', r.id, 'type', r.recommendation_type, 'price', r.price, 'rank', r.rnk,
             'qty', r.suggested_quantity, 'p_mean', r.p_mean, 'p_sd', r.p_sd
           ) ORDER BY r.rnk), '[]'::jsonb)
      INTO v_candidates FROM _ranked r;
  ELSE
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'item_id', r.id, 'type', r.recommendation_type, 'price', r.price, 'rank', r.rnk,
             'qty', r.suggested_quantity
           ) ORDER BY r.rnk), '[]'::jsonb)
      INTO v_candidates FROM _ranked r;
  END IF;

  SELECT * INTO v_top FROM _ranked r ORDER BY r.rnk LIMIT 1;

  /*
   * The chance this dish was chosen: it comes first when its score, with its
   * own exploration draw u (uniform within its room), beats every rival's
   * with theirs. Integrated over u at 200 points; rivals are the dishes it
   * could have lost to (the same side of "no thanks"). Without exploration
   * it is 1.
   */
  IF v_top.id IS NOT NULL AND v_learner = 'v4' THEN
    /*
     * v4: the chance this dish comes first when every rival's P(taken) is
     * drawn again from its posterior (200 joint draws). The rest of each score
     * does not depend on the draw (score_fixed); the house-scale term and the
     * expected-profit share are recomputed per draw, the latter against the
     * best of that draw. Rivals: the same side of "no thanks".
     */
    WITH c AS (SELECT * FROM _scored sc WHERE sc.declined = v_top.declined),
    pz AS (
      SELECT g.k, c.id AS cid, c.price AS cprice, c.score_fixed, c.coef_cur, c.coef_val, c.cm_factor, c.base_accept,
             LEAST(1, GREATEST(0.001, c.p_mean + c.p_k * c.p_sd
                    * sqrt(-2 * ln(1 - random())) * cos(2 * pi() * random()))) AS pp
        FROM generate_series(1, 200) g(k) CROSS JOIN c
    ),
    ev AS (
      SELECT pz.*, pz.pp * pz.cm_factor AS e, max(pz.pp * pz.cm_factor) OVER (PARTITION BY pz.k) AS emax FROM pz
    ),
    sc AS (
      SELECT ev.k, ev.cid, ev.cprice,
             ev.score_fixed + ev.coef_cur * COALESCE(LEAST(0.6, 0.5 * ev.pp / NULLIF(ev.base_accept, 0)), 0)
               + ev.coef_val * COALESCE(ev.e / NULLIF(ev.emax, 0), 0) AS s
        FROM ev
    ),
    win AS (SELECT DISTINCT ON (sc.k) sc.k, sc.cid FROM sc ORDER BY sc.k, sc.s DESC, sc.cprice ASC, sc.cid)
    SELECT round(count(*) FILTER (WHERE win.cid = v_top.id)::numeric / 200, 4) INTO v_probability FROM win;
  ELSIF v_top.id IS NOT NULL THEN
    SELECT COALESCE(round(avg(x.pr), 4), 1.0) INTO v_probability
      FROM (
        SELECT g.u,
               CASE WHEN bool_or(o.f <= 0) THEN 0 ELSE exp(sum(ln(GREATEST(o.f, 1e-300)))) END AS pr
          FROM (SELECT (k - 0.5) / 200.0 AS u
                  FROM generate_series(1, CASE WHEN v_top.explore_room > 0 THEN 200 ELSE 1 END) k) g
          CROSS JOIN LATERAL (
            SELECT CASE
                     WHEN c.explore_room > 0 THEN
                       LEAST(1, GREATEST(0, ((v_top.score - v_top.explore) + v_top.explore_room * g.u
                                             - (c.score - c.explore)) / c.explore_room))
                     WHEN (c.score - c.explore) < (v_top.score - v_top.explore) + v_top.explore_room * g.u THEN 1
                     WHEN (c.score - c.explore) = (v_top.score - v_top.explore) + v_top.explore_room * g.u
                          AND c.ord > v_top.ord THEN 1
                     ELSE 0
                   END AS f
              FROM _scored c
             WHERE c.id <> v_top.id AND c.declined = v_top.declined
          ) o
         GROUP BY g.u
      ) x;
  END IF;

  INSERT INTO public.recommendation_decisions(
    session_id, placement, policy_version, experiment_id, arm,
    candidates, chosen_item_id, source_item_id, recommendation_type, action_probability,
    cart_value, suggested_quantity, language)
  VALUES (
    _session_id, _placement, public.reco_policy_version(), v_experiment, v_arm,
    v_candidates, v_top.id, v_top.source_item_id, v_top.recommendation_type,
    v_probability,
    COALESCE(v_cart_value, 0),
    v_top.suggested_quantity,
    v_lang)
  RETURNING recommendation_decisions.id INTO v_decision_id;

  RETURN QUERY
    SELECT v_decision_id, r.id, r.name, r.name_bs, r.name_ar, r.price, r.image_url,
           r.dietary_tags, r.recommendation_type, r.reason, r.source_item_id, r.suggested_quantity
      FROM _ranked r
     ORDER BY r.rnk;
END;
$$;


--
-- Name: guest_get_service_status(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_get_service_status() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'ordering_enabled', COALESCE(s.ordering_enabled, true),
    'online_card_enabled', COALESCE(s.online_card_enabled, false),
    'pay_at_table_enabled', COALESCE(s.pay_at_table_enabled, true),
    'paused_message', s.ordering_paused_message,
    'last_order_time', s.last_order_time,
    'kitchen_delay_minutes', COALESCE(s.kitchen_delay_minutes, 0),
    'recommendations_enabled', COALESCE(s.recommendations_enabled, true),
    'menu_only', COALESCE(s.menu_only, false)
  )
  FROM public.restaurant_settings s
  WHERE s.venue_id = public.menu_venue();
$$;


--
-- Name: guest_get_substitutes(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_get_substitutes(_item_id uuid, _limit integer DEFAULT 3) RETURNS TABLE(id uuid, name text, name_bs text, name_ar text, price numeric, image_url text, dietary_tags text[], match_reason text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH src AS (
    SELECT * FROM public.menu_items WHERE id = _item_id
  ),
  curated AS (
    SELECT r.recommended_item_id AS item_id, 1 AS rank, 'chosen by us'::text AS why
      FROM public.menu_item_recommendations r
     WHERE r.enabled
       AND r.recommendation_type = 'alternative'
       AND r.source_item_id = _item_id
  ),
  near_match AS (
    SELECT mi.id AS item_id, 2 AS rank, 'similar dish'::text AS why
      FROM public.menu_items mi, src
     WHERE mi.subcategory_id = src.subcategory_id
       AND mi.id <> src.id
       -- Within 40% on price. A guest looking at a 9 KM side does not want a
       -- 30 KM main offered as "similar".
       AND mi.price BETWEEN src.price * 0.6 AND src.price * 1.4
  ),
  merged AS (
    SELECT item_id, min(rank) AS rank, (array_agg(why ORDER BY rank))[1] AS why
      FROM (SELECT * FROM curated UNION ALL SELECT * FROM near_match) u
     GROUP BY item_id
  )
  SELECT mi.id, mi.name, mi.name_bs, mi.name_ar, mi.price, mi.image_url, mi.dietary_tags, m.why
    FROM merged m
    JOIN public.menu_items mi ON mi.id = m.item_id
   WHERE public.menu_item_orderable(mi, (now() AT TIME ZONE 'Europe/Sarajevo')::time)
     AND mi.venue_id = (SELECT s2.venue_id FROM src s2)
   ORDER BY m.rank, mi.margin_score DESC, mi.price
   LIMIT LEAST(GREATEST(COALESCE(_limit, 3), 1), 6);
$$;


--
-- Name: guest_get_tab(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_get_tab(_session_id uuid, _session_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_orders jsonb;
  v_bill jsonb;
  v_members jsonb;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

  SELECT COALESCE(jsonb_agg(
           jsonb_build_object(
             'id', o.id,
             'status', o.status,
             'total', o.total,
             'notes', o.notes,
             'guest_name', o.guest_name,
             'payment_method', o.payment_method,
             'payment_status', o.payment_status,
             'created_at', o.created_at,
             'held', o.held_reason IS NOT NULL AND o.released_to_kitchen_at IS NULL,
             'order_items', COALESCE(
               (
                 SELECT jsonb_agg(jsonb_build_object(
                          'id', oi.id,
                          'quantity', oi.quantity,
                          'unit_price', oi.unit_price,
                          'notes', oi.notes,
                          'components', oi.components,
                          'status', oi.status,
                          'menu_items', jsonb_build_object(
                            'name', mi.name,
                            'name_ar', mi.name_ar,
                            'name_bs', mi.name_bs
                          )
                        ) ORDER BY oi.created_at ASC)
                   FROM public.order_items oi
                   JOIN public.menu_items mi ON mi.id = oi.menu_item_id
                  WHERE oi.order_id = o.id
               ),
               '[]'::jsonb
             )
           )
           ORDER BY o.created_at DESC
         ), '[]'::jsonb)
    INTO v_orders
    FROM public.orders o
   WHERE o.table_session_id = v_session.id;

  SELECT to_jsonb(b)
    INTO v_bill
    FROM public.bill_requests b
   WHERE b.table_session_id = v_session.id
     AND b.status = 'pending'
   ORDER BY b.created_at DESC
   LIMIT 1;

  SELECT COALESCE(jsonb_agg(name), '[]'::jsonb)
    INTO v_members
    FROM (
      SELECT DISTINCT name
        FROM (
          SELECT v_session.guest_name AS name
          UNION ALL
          SELECT guest_name
            FROM public.session_join_requests
           WHERE table_session_id = v_session.id
             AND status = 'approved'
        ) n
       WHERE name IS NOT NULL AND trim(name) <> ''
    ) names;

  RETURN jsonb_build_object(
    'orders', v_orders,
    'bill_request', v_bill,
    'members', v_members
  );
END;
$$;


--
-- Name: guest_get_waiter_for_review(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_get_waiter_for_review(_session_id uuid, _session_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_waiter jsonb;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

  SELECT jsonb_build_object('id', w.id, 'display_name', w.display_name)
    INTO v_waiter
    FROM public.waiters w
   WHERE w.id = v_session.assigned_waiter_id
     AND w.is_active = true;

  RETURN COALESCE(v_waiter, 'null'::jsonb);
END;
$$;


--
-- Name: guest_in_reco_holdout(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_in_reco_holdout(_session_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(
    (SELECT a.arm = 'holdout'
       FROM public.session_experiment_assignment a
      WHERE a.session_id = _session_id),
    false);
$$;


--
-- Name: guest_inspect_table(integer, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_inspect_table(_table_number integer, _qr_token text, _client_id text) RETURNS jsonb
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

  RETURN jsonb_build_object('status', 'join_required', 'session_id', v_session.id);
END;
$$;


--
-- Name: guest_leave_session(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_leave_session(_session_id uuid, _session_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Deliberately does NOT close the session: other phones may still be on this
  -- table, and an unpaid tab must survive one guest putting their phone away.
  -- The device simply forgets it; the server keeps the tab for staff.
  PERFORM 1 FROM public.table_sessions WHERE id = _session_id AND token = _session_token;
  RETURN jsonb_build_object('status', 'left');
END;
$$;


--
-- Name: guest_list_pending_join_requests(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_list_pending_join_requests(_session_id uuid, _session_token text, _client_id text) RETURNS TABLE(id uuid, guest_name text, client_id text, status text, created_at timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM public.assert_guest_session(_session_id, _session_token);

  RETURN QUERY
  SELECT r.id, r.guest_name, r.client_id, r.status, r.created_at
    FROM public.session_join_requests r
   WHERE r.table_session_id = _session_id
     AND r.status = 'pending'
     AND r.client_id IS DISTINCT FROM _client_id
   ORDER BY r.created_at ASC;
END;
$$;


--
-- Name: guest_mark_suggestion_seen(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_mark_suggestion_seen(_decision_id uuid, _session_id uuid, _session_token text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM public.assert_guest_session(_session_id, _session_token);

  INSERT INTO public.recommendation_impressions(decision_id)
  SELECT _decision_id
    FROM public.recommendation_decisions d
   WHERE d.id = _decision_id
     AND d.session_id = _session_id
  ON CONFLICT (decision_id) DO NOTHING;
END;
$$;


--
-- Name: guest_order_eta(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_order_eta(_order_id uuid, _session_token text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_base numeric;
  v_known int := 0;
  v_total int := 0;
  v_observed int := 0;
  v_backlog numeric := 0;
  v_capacity numeric;
  v_delay int;
  v_queue numeric;
  v_low int;
  v_high int;
  v_confidence text;
BEGIN
  IF nullif(btrim(COALESCE(_session_token, '')), '') IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT o.* INTO v_order
    FROM public.orders o
    JOIN public.table_sessions s ON s.id = o.table_session_id
   WHERE o.id = _order_id AND s.token = _session_token;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Nothing to wait for.
  IF v_order.status IN ('served', 'cancelled', 'awaiting_payment', 'payment_failed')
     OR v_order.released_to_kitchen_at IS NULL THEN
    RETURN jsonb_build_object('confidence', 'none', 'reason', 'not_in_kitchen');
  END IF;

  SELECT COALESCE(max(e.minutes), 0),
         count(*) FILTER (WHERE e.minutes IS NOT NULL),
         count(*),
         count(*) FILTER (WHERE e.source = 'observed')
    INTO v_base, v_known, v_total, v_observed
    FROM public.order_items oi
    CROSS JOIN LATERAL public.item_prep_estimate(oi.menu_item_id) e
   WHERE oi.order_id = _order_id
     AND oi.status IN ('pending', 'preparing');

  IF v_total = 0 THEN
    RETURN jsonb_build_object('confidence', 'none', 'reason', 'nothing_outstanding');
  END IF;

  -- The whole order is only as fast as its slowest dish, but if we know
  -- nothing about any dish on it we say so rather than inventing a figure.
  IF v_known = 0 THEN
    RETURN jsonb_build_object('confidence', 'none', 'reason', 'no_prep_data');
  END IF;

  SELECT COALESCE(kitchen_capacity_minutes, 25)::numeric, COALESCE(kitchen_delay_minutes, 0)
    INTO v_capacity, v_delay
    FROM public.restaurant_settings WHERE venue_id = v_order.venue_id;

  -- Work ahead of this order, excluding its own lines.
  SELECT COALESCE(sum(oi.quantity * COALESCE(e.minutes, 8)), 0)
    INTO v_backlog
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    CROSS JOIN LATERAL public.item_prep_estimate(oi.menu_item_id) e
   WHERE oi.status IN ('pending', 'preparing')
     AND o.released_to_kitchen_at IS NOT NULL
     AND o.released_to_kitchen_at < v_order.released_to_kitchen_at
     AND o.status IN ('pending', 'confirmed', 'preparing')
     AND o.venue_id = v_order.venue_id;

  v_queue := v_backlog / GREATEST(v_capacity, 1);

  -- The manager's manual "we are slammed" dial still applies on top; it exists
  -- for the things no model sees, like one cook off sick.
  v_low := GREATEST(1, ceil(v_base + v_queue + v_delay))::int;
  v_high := GREATEST(v_low + 2, ceil((v_base * 1.35) + v_queue + v_delay))::int;

  v_confidence := CASE
    WHEN v_known < v_total THEN 'low'      -- some dish on the order is unknown
    WHEN v_observed = v_total THEN 'high'  -- every dish has real history
    ELSE 'medium'                          -- menu settings only
  END;

  RETURN jsonb_build_object(
    'confidence', v_confidence,
    'low_minutes', v_low,
    'high_minutes', v_high,
    'backlog_minutes', round(v_backlog, 1),
    'based_on', CASE WHEN v_observed = v_total THEN 'our own kitchen'
                     WHEN v_observed > 0 THEN 'part history, part menu'
                     ELSE 'menu settings' END,
    -- Enough to render "ready around 20:35" without a second round trip.
    'ready_from', now() + make_interval(mins => v_low),
    'ready_to', now() + make_interval(mins => v_high)
  );
END;
$$;


--
-- Name: guest_place_order(uuid, text, text, text, jsonb, numeric, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_place_order(_session_id uuid, _session_token text, _guest_name text, _payment_method text, _items jsonb, _tip numeric DEFAULT 0, _client_order_id uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_order public.orders;
  v_item_count int;
  v_order_count int;
  v_items_total numeric(10,2);
  v_tip numeric(10,2);
  v_method text;
  v_is_card boolean;
  v_status public.order_status;
  v_ticket_id uuid;
  v_unavailable text;
  v_unavailable_ids text;
  v_qty int;
  v_hold text;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

  IF _client_order_id IS NOT NULL THEN
    SELECT * INTO v_order
      FROM public.orders o
     WHERE o.table_session_id = v_session.id AND o.client_order_id = _client_order_id;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'order_id', v_order.id,
        'order_code', v_order.order_code,
        'status', v_order.status,
        'total', v_order.total,
        'tip_amount', v_order.tip_amount,
        'payment_method', v_order.payment_method,
        'payment_status', v_order.payment_status,
        'awaiting_payment', v_order.status = 'awaiting_payment',
        'ticket_id', NULL,
        'replayed', true,
        'held', v_order.held_reason IS NOT NULL AND v_order.released_to_kitchen_at IS NULL
      );
    END IF;
  END IF;

  IF NOT COALESCE((SELECT ordering_enabled FROM public.restaurant_settings WHERE venue_id = v_session.venue_id), true) THEN
    RAISE EXCEPTION 'Ordering is paused' USING ERRCODE = 'feature_not_supported';
  END IF;

  v_method := CASE
    WHEN _payment_method IN ('card', 'card_online') THEN 'card_online'
    WHEN _payment_method = 'pos_terminal' THEN 'pos_terminal'
    ELSE 'cash'
  END;
  v_is_card := v_method = 'card_online';

  IF v_is_card AND NOT public.online_card_payments_enabled() THEN
    RAISE EXCEPTION 'Online card payment is currently unavailable' USING ERRCODE = 'feature_not_supported';
  END IF;

  IF jsonb_typeof(_items) <> 'array' THEN
    RAISE EXCEPTION 'Order items must be an array';
  END IF;

  SELECT jsonb_array_length(_items) INTO v_item_count;
  IF v_item_count < 1 OR v_item_count > 20 THEN
    RAISE EXCEPTION 'Invalid order size';
  END IF;

  SELECT COALESCE(sum(LEAST(GREATEST(COALESCE((item->>'quantity')::int, 1), 1), 10)), 0)::int
    INTO v_qty
    FROM jsonb_array_elements(_items) AS item;
  IF v_qty > 60 THEN
    RAISE EXCEPTION 'Invalid order size';
  END IF;

  UPDATE public.table_sessions SET last_heartbeat_at = now() WHERE id = v_session.id;

  SELECT count(*) INTO v_order_count
    FROM public.orders
   WHERE table_session_id = v_session.id;
  IF v_order_count >= 30 THEN
    RAISE EXCEPTION 'Maximum orders reached for this session';
  END IF;

  WITH requested AS (
    SELECT DISTINCT (item->>'menu_item_id')::uuid AS menu_item_id
      FROM jsonb_array_elements(_items) AS item
  )
  SELECT string_agg(COALESCE(mi.name, 'Unknown item'), ', '),
         jsonb_agg(r.menu_item_id)::text
    INTO v_unavailable, v_unavailable_ids
    FROM requested r
    LEFT JOIN public.menu_items mi ON mi.id = r.menu_item_id
   WHERE mi.id IS NULL OR mi.venue_id <> v_session.venue_id OR NOT public.menu_item_orderable(mi);

  IF v_unavailable IS NOT NULL THEN
    RAISE EXCEPTION 'Unavailable: %', v_unavailable
      USING ERRCODE = 'no_data_found', DETAIL = v_unavailable_ids;
  END IF;

  WITH requested AS (
    SELECT
      (item->>'menu_item_id')::uuid AS menu_item_id,
      LEAST(GREATEST(COALESCE((item->>'quantity')::int, 1), 1), 10) AS quantity
    FROM jsonb_array_elements(_items) AS item
  )
  SELECT round(sum(pl.unit_price * pl.quantity)::numeric, 2)
    INTO v_items_total
    FROM public.price_order_lines(_items) pl;

  IF v_items_total IS NULL OR v_items_total <= 0 THEN
    RAISE EXCEPTION 'No available menu items found';
  END IF;

  v_tip := round(GREATEST(COALESCE(_tip, 0), 0)::numeric, 2);
  v_tip := LEAST(v_tip, round(v_items_total * 0.40, 2), 200);

  v_status := CASE WHEN v_is_card THEN 'awaiting_payment'::public.order_status
                   ELSE 'pending'::public.order_status END;

  -- Pay-at-table orders print on arrival. The suspicious ones wait for staff
  -- instead (see order_hold_reason). Card orders are already gated on money.
  IF NOT v_is_card THEN
    v_hold := public.order_hold_reason(v_session.id, v_items_total, v_qty);
  END IF;

  INSERT INTO public.orders(
    table_session_id, total, tip_amount, status, guest_name,
    payment_method, payment_status, order_code, released_to_kitchen_at, client_order_id,
    held_reason, held_at
  )
  VALUES (
    v_session.id, v_items_total + v_tip, v_tip, v_status,
    nullif(left(trim(coalesce(_guest_name, '')), 80), ''),
    v_method,
    CASE WHEN v_is_card THEN 'pending' ELSE 'unpaid' END,
    public.next_order_code(v_session.venue_id),
    CASE WHEN v_is_card OR v_hold IS NOT NULL THEN NULL ELSE now() END,
    _client_order_id,
    v_hold,
    CASE WHEN v_hold IS NULL THEN NULL ELSE now() END
  )
  RETURNING * INTO v_order;

  WITH requested AS (
    SELECT
      (item->>'menu_item_id')::uuid AS menu_item_id,
      LEAST(GREATEST(COALESCE((item->>'quantity')::int, 1), 1), 10) AS quantity,
      nullif(left(trim(coalesce(item->>'notes', '')), 500), '') AS notes
    FROM jsonb_array_elements(_items) AS item
  )
  INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, notes, status, regular_unit_price, components)
  SELECT v_order.id, pl.menu_item_id, pl.quantity, pl.unit_price, pl.notes, 'pending', pl.regular_unit_price, pl.components
    FROM public.price_order_lines(_items) pl
   ORDER BY pl.line_no;

  -- Attribution. Priced from menu_items, never from the client; the
  -- suggestion and its source dish only when they are this table's own.
  INSERT INTO public.suggestion_conversions(
    order_id, source_item_id, recommended_item_id, placement, quantity, line_total, decision_id)
  SELECT
    v_order.id,
    (SELECT src.id FROM public.menu_items src
      WHERE src.id = public.analytics_uuid(item->'from_suggestion'->>'source_item_id')
        AND src.venue_id = v_session.venue_id),
    (item->>'menu_item_id')::uuid,
    COALESCE(nullif(item->'from_suggestion'->>'placement', ''), 'cart'),
    LEAST(GREATEST(COALESCE((item->>'quantity')::int, 1), 1), 10),
    round(public.menu_item_unit_price(mi) * LEAST(GREATEST(COALESCE((item->>'quantity')::int, 1), 1), 10), 2),
    (SELECT d.id FROM public.recommendation_decisions d
      WHERE d.id = public.analytics_uuid(item->'from_suggestion'->>'decision_id')
        AND d.session_id = v_session.id
        AND (d.chosen_item_id = mi.id
             OR d.candidates @> jsonb_build_array(jsonb_build_object('item_id', mi.id))))
  FROM jsonb_array_elements(_items) AS item
  JOIN public.menu_items mi ON mi.id = (item->>'menu_item_id')::uuid
  WHERE jsonb_typeof(item->'from_suggestion') = 'object';

  IF NOT v_is_card AND v_hold IS NULL THEN
    v_ticket_id := public.enqueue_station_tickets(v_order.id);
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'status', v_order.status,
    'total', v_order.total,
    'tip_amount', v_order.tip_amount,
    'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status,
    'awaiting_payment', v_is_card,
    'ticket_id', v_ticket_id,
    'held', v_hold IS NOT NULL,
    'held_reason', v_hold
  );
END;
$$;


--
-- Name: guest_request_bill(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_request_bill(_session_id uuid, _session_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_bill public.bill_requests;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

  SELECT *
    INTO v_bill
    FROM public.bill_requests
   WHERE table_session_id = v_session.id
     AND status = 'pending'
   ORDER BY created_at DESC
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object('bill_request_id', v_bill.id, 'status', v_bill.status);
  END IF;

  INSERT INTO public.bill_requests(table_session_id)
  VALUES (v_session.id)
  RETURNING * INTO v_bill;

  RETURN jsonb_build_object('bill_request_id', v_bill.id, 'status', v_bill.status);
END;
$$;


--
-- Name: guest_request_join(integer, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_request_join(_table_number integer, _qr_token text, _client_id text, _guest_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_table public.tables;
  v_session public.table_sessions;
  v_request public.session_join_requests;
  v_timeout int;
  v_name text := COALESCE(nullif(left(trim(coalesce(_guest_name, '')), 80), ''), 'Guest');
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
    RETURN jsonb_build_object('status', 'not_active');
  END IF;

  SELECT *
    INTO v_request
    FROM public.session_join_requests
   WHERE table_session_id = v_session.id
     AND client_id = _client_id
     AND status IN ('pending', 'approved')
   ORDER BY created_at DESC
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', v_request.status,
      'request_id', v_request.id,
      'session_id', v_session.id,
      'session_token', CASE WHEN v_request.status = 'approved' THEN v_session.token ELSE NULL END
    );
  END IF;

  INSERT INTO public.session_join_requests(table_session_id, guest_name, client_id, status)
  VALUES (v_session.id, v_name, _client_id, 'pending')
  RETURNING * INTO v_request;

  RETURN jsonb_build_object('status', 'pending', 'request_id', v_request.id, 'session_id', v_session.id);
END;
$$;


--
-- Name: guest_request_reservation(text, text, text, integer, date, time without time zone, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_request_reservation(_venue text, _name text, _phone text, _party integer, _day date, _time time without time zone, _note text DEFAULT NULL::text, _locale text DEFAULT 'en'::text, _trap text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  rs public.restaurant_settings%ROWTYPE;
  v_name text := regexp_replace(trim(coalesce(_name, '')), '\s+', ' ', 'g');
  v_phone text := public.reservation_phone(_phone);
  v_note text := nullif(left(regexp_replace(trim(coalesce(_note, '')), '\s+', ' ', 'g'), 300), '');
  v_locale text := CASE WHEN _locale IN ('en', 'bs', 'ar') THEN _locale ELSE 'en' END;
  v_for timestamptz;
  v_today date := (now() AT TIME ZONE 'Europe/Sarajevo')::date;
  v_row public.reservations%ROWTYPE;
BEGIN
  IF nullif(trim(coalesce(_trap, '')), '') IS NOT NULL THEN
    RETURN jsonb_build_object('id', gen_random_uuid(), 'token', replace(gen_random_uuid()::text, '-', ''),
                              'code', 'R' || lpad((floor(random() * 100000))::int::text, 5, '0'), 'status', 'pending');
  END IF;

  SELECT id INTO v_venue FROM public.venues WHERE slug = _venue;
  IF v_venue IS NULL THEN
    RAISE EXCEPTION 'RESERVATION:disabled' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO rs FROM public.restaurant_settings WHERE venue_id = v_venue;
  IF NOT FOUND OR NOT rs.reservations_enabled THEN
    RAISE EXCEPTION 'RESERVATION:disabled' USING ERRCODE = '22023';
  END IF;

  IF length(v_name) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'RESERVATION:name' USING ERRCODE = '22023';
  END IF;
  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'RESERVATION:phone' USING ERRCODE = '22023';
  END IF;
  IF _party IS NULL OR _party < 1 OR _party > rs.reservations_max_party THEN
    RAISE EXCEPTION 'RESERVATION:party' USING ERRCODE = '22023';
  END IF;
  -- On the quarter hour, as the page offers them.
  IF _day IS NULL OR _time IS NULL OR extract(minute FROM _time)::int % 15 <> 0 OR extract(second FROM _time) <> 0 THEN
    RAISE EXCEPTION 'RESERVATION:time' USING ERRCODE = '22023';
  END IF;
  IF _time < rs.reservations_open OR _time > rs.reservations_close THEN
    RAISE EXCEPTION 'RESERVATION:hours' USING ERRCODE = '22023';
  END IF;
  -- The restaurant's own clock: the naive day and time, read as Sarajevo's.
  v_for := (_day + _time) AT TIME ZONE 'Europe/Sarajevo';
  IF v_for < now() + make_interval(mins => rs.reservations_lead_minutes) THEN
    RAISE EXCEPTION 'RESERVATION:soon' USING ERRCODE = '22023';
  END IF;
  IF _day > v_today + rs.reservations_days_ahead THEN
    RAISE EXCEPTION 'RESERVATION:far' USING ERRCODE = '22023';
  END IF;

  -- One request at a time per restaurant, so two cannot both pass the counts below.
  PERFORM pg_advisory_xact_lock(hashtext('reservations:' || v_venue::text));

  -- The same request sent twice (a double tap, a reload): the first one is the answer.
  SELECT * INTO v_row FROM public.reservations
   WHERE venue_id = v_venue AND guest_phone = v_phone AND reserved_for = v_for
     AND party_size = _party AND status IN ('pending', 'confirmed')
   ORDER BY created_at DESC LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('id', v_row.id, 'token', v_row.token, 'code', v_row.code, 'status', v_row.status);
  END IF;

  IF (SELECT count(*) FROM public.reservations
       WHERE venue_id = v_venue AND guest_phone = v_phone
         AND status IN ('pending', 'confirmed') AND reserved_for > now()) >= 3
     OR (SELECT count(*) FROM public.reservations
          WHERE venue_id = v_venue AND guest_phone = v_phone
            AND created_at > now() - interval '24 hours') >= 6 THEN
    RAISE EXCEPTION 'RESERVATION:repeat' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.reservations
       WHERE venue_id = v_venue AND created_at > now() - interval '1 hour') >= 40 THEN
    RAISE EXCEPTION 'RESERVATION:busy' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.reservations(venue_id, code, token, guest_name, guest_phone, party_size, reserved_for, note, locale)
  VALUES (v_venue,
          'R' || lpad((floor(random() * 90000) + 10000)::int::text, 5, '0'),
          replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
          v_name, v_phone, _party, v_for, v_note, v_locale)
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('id', v_row.id, 'token', v_row.token, 'code', v_row.code, 'status', v_row.status);
END;
$$;


--
-- Name: guest_reservation(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_reservation(_id uuid, _token text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'id', r.id,
    'code', r.code,
    'venue', v.slug,
    'status', CASE WHEN r.status = 'pending' AND r.reserved_for < now() THEN 'expired' ELSE r.status END,
    'name', r.guest_name,
    'party_size', r.party_size,
    'day', to_char(r.reserved_for AT TIME ZONE 'Europe/Sarajevo', 'YYYY-MM-DD'),
    'time', to_char(r.reserved_for AT TIME ZONE 'Europe/Sarajevo', 'HH24:MI'),
    'reserved_for', r.reserved_for,
    'note', r.note,
    'reply', r.reply,
    'cancelled_by', r.cancelled_by,
    'asked_at', r.created_at,
    'waited_seconds', floor(extract(epoch FROM (COALESCE(r.decided_at, now()) - r.created_at)))::int,
    'phone', nullif(trim(rs.reservations_phone), ''))
    FROM public.reservations r
    JOIN public.venues v ON v.id = r.venue_id
    LEFT JOIN public.restaurant_settings rs ON rs.venue_id = r.venue_id
   WHERE r.id = _id AND r.token = _token;
$$;


--
-- Name: guest_reservation_options(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_reservation_options(_venue text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((
    SELECT jsonb_build_object(
      'enabled', rs.reservations_enabled,
      'venue', v.slug,
      'open', to_char(rs.reservations_open, 'HH24:MI'),
      'close', to_char(rs.reservations_close, 'HH24:MI'),
      'max_party', rs.reservations_max_party,
      'days_ahead', rs.reservations_days_ahead,
      'lead_minutes', rs.reservations_lead_minutes,
      'phone', nullif(trim(rs.reservations_phone), ''),
      'note', nullif(trim(rs.reservations_note), ''),
      'whatsapp', rs.reservations_whatsapp_guest,
      'today', to_char(now() AT TIME ZONE 'Europe/Sarajevo', 'YYYY-MM-DD'),
      'now', to_char(now() AT TIME ZONE 'Europe/Sarajevo', 'HH24:MI'))
      FROM public.venues v
      JOIN public.restaurant_settings rs ON rs.venue_id = v.id
     WHERE v.slug = _venue
  ), jsonb_build_object('enabled', false));
$$;


--
-- Name: guest_resolve_join_request(uuid, text, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_resolve_join_request(_session_id uuid, _session_token text, _request_id uuid, _status text, _resolved_by_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_request public.session_join_requests;
BEGIN
  PERFORM public.assert_guest_session(_session_id, _session_token);

  IF _status NOT IN ('approved', 'declined') THEN
    RAISE EXCEPTION 'Invalid join request status';
  END IF;

  UPDATE public.session_join_requests
     SET status = _status,
         resolved_by_name = nullif(left(trim(coalesce(_resolved_by_name, '')), 80), '')
   WHERE id = _request_id
     AND table_session_id = _session_id
     AND status = 'pending'
   RETURNING * INTO v_request;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'missing');
  END IF;

  RETURN jsonb_build_object('status', v_request.status, 'request_id', v_request.id);
END;
$$;


--
-- Name: guest_resume_session(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_resume_session(_session_id uuid, _session_token text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_timeout int;
  v_table_number int;
BEGIN
  SELECT * INTO v_session
    FROM public.table_sessions
   WHERE id = _session_id AND token = _session_token;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'unknown');
  END IF;

  IF NOT v_session.is_active THEN
    RETURN jsonb_build_object('status', 'closed');
  END IF;

  v_timeout := COALESCE((SELECT session_idle_timeout_minutes FROM public.restaurant_settings
                          WHERE venue_id = v_session.venue_id), 180);

  IF COALESCE(v_session.last_heartbeat_at, v_session.opened_at) <= now() - make_interval(mins => v_timeout) THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  SELECT table_number INTO v_table_number FROM public.tables WHERE id = v_session.table_id;

  RETURN jsonb_build_object(
    'status', 'active',
    'session_id', v_session.id,
    'table_number', v_table_number,
    'guest_name', v_session.guest_name,
    'opened_at', v_session.opened_at
  );
END;
$$;


--
-- Name: guest_search_menu(text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_search_menu(_query text, _limit integer DEFAULT 20) RETURNS TABLE(id uuid, name text, name_bs text, name_ar text, description text, description_bs text, description_ar text, price numeric, image_url text, dietary_tags text[], merchandising_tags text[], is_available boolean, subcategory_id uuid, category_name text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT mi.id, mi.name, mi.name_bs, mi.name_ar,
         mi.description, mi.description_bs, mi.description_ar,
         mi.price, mi.image_url, mi.dietary_tags, mi.merchandising_tags,
         mi.is_available, mi.subcategory_id, c.name
    FROM public.menu_items mi
    JOIN public.subcategories s ON s.id = mi.subcategory_id
    JOIN public.categories c ON c.id = s.category_id
   WHERE length(btrim(COALESCE(_query, ''))) >= 2
     AND mi.venue_id = public.menu_venue()
     AND mi.deleted_at IS NULL AND s.deleted_at IS NULL AND c.deleted_at IS NULL
     AND (
       mi.name ILIKE '%' || btrim(_query) || '%'
       OR COALESCE(mi.name_bs, '') ILIKE '%' || btrim(_query) || '%'
       OR COALESCE(mi.name_ar, '') ILIKE '%' || btrim(_query) || '%'
       OR COALESCE(mi.description, '') ILIKE '%' || btrim(_query) || '%'
       OR s.name ILIKE '%' || btrim(_query) || '%'
     )
   ORDER BY mi.is_available DESC,
            (mi.name ILIKE btrim(_query) || '%') DESC,
            mi.sort_order ASC
   LIMIT LEAST(GREATEST(COALESCE(_limit, 20), 1), 50);
$$;


--
-- Name: guest_start_table_session(integer, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_start_table_session(_table_number integer, _qr_token text, _client_id text, _guest_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_table public.tables;
  v_session public.table_sessions;
  v_join public.session_join_requests;
  v_timeout int;
  v_name text := nullif(left(trim(coalesce(_guest_name, '')), 80), '');
BEGIN
  v_table := public.resolve_table_for_token(_table_number, _qr_token);
  IF v_table.id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;
  v_timeout := public.session_idle_timeout();

  -- Two phones scanning the same table in the same second both found no
  -- session and both opened one. Held until commit, so the second caller sees
  -- the first one's session and is offered a join instead.
  PERFORM pg_advisory_xact_lock(hashtext(v_table.id::text));

  IF nullif(_client_id, '') IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.table_sessions bs
      LEFT JOIN public.session_join_requests jr
        ON jr.table_session_id = bs.id AND jr.status = 'approved' AND jr.client_id = _client_id
     WHERE bs.table_id = v_table.id
       AND bs.blocked_at > now() - interval '12 hours'
       AND (bs.host_client_id = _client_id OR jr.id IS NOT NULL)
  ) THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  SELECT *
    INTO v_session
    FROM public.table_sessions
   WHERE table_id = v_table.id
     AND is_active = true
     AND COALESCE(last_heartbeat_at, opened_at) > now() - make_interval(mins => v_timeout)
   ORDER BY opened_at DESC
   LIMIT 1;

  IF NOT FOUND THEN
    -- Close anything stale on this table first, so a forgotten session from
    -- lunch cannot resurface underneath the dinner guests.
    UPDATE public.table_sessions
       SET is_active = false, closed_at = COALESCE(closed_at, now())
     WHERE table_id = v_table.id AND is_active = true;

    INSERT INTO public.table_sessions(table_id, host_client_id, guest_name)
    VALUES (v_table.id, nullif(_client_id, ''), COALESCE(v_name, 'Guest'))
    RETURNING * INTO v_session;

    RETURN jsonb_build_object(
      'status', 'created', 'role', 'host',
      'session_id', v_session.id, 'session_token', v_session.token,
      'guest_name', v_session.guest_name
    );
  END IF;

  IF v_session.host_client_id = _client_id THEN
    IF v_name IS NOT NULL AND v_session.guest_name IS DISTINCT FROM v_name THEN
      UPDATE public.table_sessions SET guest_name = v_name WHERE id = v_session.id
      RETURNING * INTO v_session;
    END IF;

    RETURN jsonb_build_object(
      'status', 'returning', 'role', 'host',
      'session_id', v_session.id, 'session_token', v_session.token,
      'guest_name', COALESCE(v_session.guest_name, v_name)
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
      'guest_name', COALESCE(v_join.guest_name, v_name)
    );
  END IF;

  RETURN jsonb_build_object('status', 'join_required', 'session_id', v_session.id);
END;
$$;


--
-- Name: guest_submit_server_rating(uuid, text, uuid, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_submit_server_rating(_session_id uuid, _session_token text, _waiter_id uuid, _rating integer, _comment text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_rating public.server_ratings;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

  IF _waiter_id IS NULL OR _waiter_id IS DISTINCT FROM v_session.assigned_waiter_id THEN
    RAISE EXCEPTION 'Invalid waiter for this session';
  END IF;

  INSERT INTO public.server_ratings(table_session_id, waiter_id, rating, comment)
  VALUES (v_session.id, _waiter_id, _rating, nullif(left(trim(coalesce(_comment, '')), 500), ''))
  RETURNING * INTO v_rating;

  RETURN jsonb_build_object('rating_id', v_rating.id);
END;
$$;


--
-- Name: guest_submit_visit_rating(uuid, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_submit_visit_rating(_session_id uuid, _session_token text, _rating integer) RETURNS jsonb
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

  RETURN jsonb_build_object('rating_id', v_rating.id);
END;
$$;


--
-- Name: guest_switch_to_pay_at_table(uuid, text, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_switch_to_pay_at_table(_session_id uuid, _session_token text, _order_id uuid, _method text DEFAULT 'cash'::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_order public.orders;
  v_method text := CASE WHEN _method = 'pos_terminal' THEN 'pos_terminal' ELSE 'cash' END;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

  SELECT * INTO v_order
    FROM public.orders
   WHERE id = _order_id
     AND table_session_id = v_session.id
     AND status IN ('awaiting_payment', 'payment_failed');

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_switchable');
  END IF;

  -- Never abandon a card payment that is still in flight or already taken.
  IF EXISTS (
    SELECT 1 FROM public.payment_transactions
     WHERE order_id = v_order.id AND status IN ('pending', 'approved')
  ) THEN
    RETURN jsonb_build_object('status', 'payment_in_flight');
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  UPDATE public.orders
     SET payment_method = v_method,
         payment_status = 'unpaid'
   WHERE id = v_order.id;

  PERFORM public.release_order_to_kitchen(v_order.id);
  PERFORM public.write_audit('order.switched_to_pay_at_table', 'order', v_order.id,
                             to_jsonb(v_order), NULL, v_method, 'guest');

  SELECT * INTO v_order FROM public.orders WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'status', 'released',
    'order_code', v_order.order_code,
    'payment_method', v_order.payment_method
  );
END;
$$;


--
-- Name: guest_table_venue(integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_table_venue(_table_number integer, _qr_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_table public.tables;
BEGIN
  v_table := public.resolve_table_for_token(_table_number, _qr_token);
  RETURN jsonb_build_object(
    'venue', (SELECT v.slug FROM public.venues v WHERE v.id = v_table.venue_id)
  );
END;
$$;


--
-- Name: handle_order_session_stamps(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_order_session_stamps() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_waiter uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- copy assigned_waiter from session if not set
    IF NEW.assigned_waiter_id IS NULL THEN
      SELECT assigned_waiter_id INTO v_waiter FROM public.table_sessions WHERE id = NEW.table_session_id;
      NEW.assigned_waiter_id := v_waiter;
    END IF;
    -- session first_order_at
    UPDATE public.table_sessions
      SET first_order_at = COALESCE(first_order_at, now())
      WHERE id = NEW.table_session_id;
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'served' AND OLD.status IS DISTINCT FROM 'served' THEN
    UPDATE public.table_sessions
      SET last_served_at = now()
      WHERE id = NEW.table_session_id;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: has_role(uuid, public.app_role); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;


--
-- Name: hash_uniforms(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hash_uniforms(_seed text) RETURNS TABLE(u1 numeric, u2 numeric)
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT
    -- Never exactly 0: ln(0) is undefined and Box-Muller needs the log.
    GREATEST(1e-9, (('x' || substr(md5(_seed || ':a'), 1, 8))::bit(32)::bigint % 1000000)::numeric / 1000000),
    GREATEST(1e-9, (('x' || substr(md5(_seed || ':b'), 1, 8))::bit(32)::bigint % 1000000)::numeric / 1000000);
$$;


--
-- Name: in_service_hours(time without time zone, time without time zone, time without time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.in_service_hours(_at time without time zone, _open time without time zone, _close time without time zone) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE
    WHEN _open IS NULL OR _close IS NULL OR _open = _close THEN true
    WHEN _open < _close THEN _at >= _open AND _at < _close
    ELSE _at >= _open OR _at < _close
  END;
$$;


--
-- Name: inherit_venue(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inherit_venue() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_parent uuid := (to_jsonb(NEW) ->> TG_ARGV[1])::uuid;
  v_venue uuid;
BEGIN
  IF v_parent IS NULL THEN
    RETURN NEW;
  END IF;
  EXECUTE format('SELECT venue_id FROM public.%I WHERE id = $1', TG_ARGV[0]) INTO v_venue USING v_parent;
  IF v_venue IS NOT NULL THEN
    NEW.venue_id := v_venue;
  END IF;
  RETURN NEW;
END;
$_$;


--
-- Name: is_owner_or_scheduler(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_owner_or_scheduler() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(public.is_super_admin(), false)
      OR COALESCE(COALESCE(
           NULLIF(current_setting('request.jwt.claim.role', true), ''),
           NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
         ) = 'service_role', false)
      OR (session_user::text IN ('postgres', 'supabase_admin')
          AND COALESCE(current_setting('tirumi.scheduled_job', true), '') = 'on');
$$;


--
-- Name: is_staff_member(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_staff_member() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_role(auth.uid(), 'staff'::public.app_role);
$$;


--
-- Name: is_super_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_super_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
     WHERE user_id = auth.uid() AND role = 'admin'::public.app_role AND venue_id IS NULL
  );
$$;


--
-- Name: is_trusted_caller(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_trusted_caller() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  -- Every branch is COALESCEd to false: a NULL here would make the callers'
  -- `IF NOT is_trusted_caller()` skip the RAISE, i.e. fail open.
  SELECT COALESCE(public.is_staff_member(), false)
      OR COALESCE(COALESCE(
           NULLIF(current_setting('request.jwt.claim.role', true), ''),
           NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
         ) = 'service_role', false)
      OR (session_user::text IN ('postgres', 'supabase_admin')
          AND COALESCE(current_setting('tirumi.scheduled_job', true), '') = 'on');
$$;


--
-- Name: item_prep_estimate(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.item_prep_estimate(_item_id uuid) RETURNS TABLE(minutes numeric, source text)
    LANGUAGE sql STABLE
    AS $$
  SELECT
    CASE
      WHEN ps.samples >= public.prep_confidence_threshold() THEN ps.median_minutes
      ELSE mi.prep_minutes::numeric
    END,
    CASE
      WHEN ps.samples >= public.prep_confidence_threshold() THEN 'observed'
      WHEN mi.prep_minutes IS NOT NULL THEN 'menu'
      ELSE 'unknown'
    END
  FROM public.menu_items mi
  LEFT JOIN public.menu_item_prep_stats ps ON ps.menu_item_id = mi.id
  WHERE mi.id = _item_id;
$$;


--
-- Name: item_trends(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.item_trends(_recent_days integer DEFAULT 14, _prior_days integer DEFAULT 56) RETURNS TABLE(item_id uuid, name text, is_available boolean, k1 bigint, k0 bigint, e1 bigint, e0 bigint, days1 integer, days0 integer, units1 bigint, price numeric, unit_cm numeric, cost_estimated boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
  v_recent int := LEAST(GREATEST(COALESCE(_recent_days, 14), 7), 60);
  v_prior int := LEAST(GREATEST(COALESCE(_prior_days, 56), 7), 180);
  v_to date := public.business_day() - 1;
  v_split date;
  v_from date;
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_split := v_to - v_recent + 1;           -- first day of the recent window
  v_from := v_split - v_prior;              -- first day of the prior window
  SELECT starts_at INTO v_start FROM public.business_day_range(v_from);
  SELECT ends_at INTO v_end FROM public.business_day_range(v_to);

  RETURN QUERY
  WITH days AS (
    SELECT d.item_id AS d_item, d.day AS d_day, d.visits AS d_visits
      FROM public.analytics_item_days(v_from, v_to) d
  ),
  sold AS (
    SELECT oi.menu_item_id AS s_item,
           public.business_day(co.created_at) AS s_day,
           count(DISTINCT co.id)::bigint AS s_orders,
           sum(oi.quantity)::bigint AS s_units
      FROM public.order_items oi
      JOIN public.completed_orders co ON co.id = oi.order_id
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE co.created_at >= v_start AND co.created_at < v_end
     GROUP BY 1, 2
  ),
  per_item AS (
    SELECT d.d_item AS p_item,
           COALESCE(sum(s.s_orders) FILTER (WHERE d.d_day >= v_split), 0)::bigint AS p_k1,
           COALESCE(sum(s.s_orders) FILTER (WHERE d.d_day <  v_split), 0)::bigint AS p_k0,
           COALESCE(sum(d.d_visits) FILTER (WHERE d.d_day >= v_split), 0)::bigint AS p_e1,
           COALESCE(sum(d.d_visits) FILTER (WHERE d.d_day <  v_split), 0)::bigint AS p_e0,
           (count(*) FILTER (WHERE d.d_day >= v_split))::int AS p_days1,
           (count(*) FILTER (WHERE d.d_day <  v_split))::int AS p_days0,
           COALESCE(sum(s.s_units) FILTER (WHERE d.d_day >= v_split), 0)::bigint AS p_units1
      FROM days d
      LEFT JOIN sold s ON s.s_item = d.d_item AND s.s_day = d.d_day
     GROUP BY d.d_item
  )
  SELECT mi.id, mi.name, mi.is_available,
         p.p_k1, p.p_k0, p.p_e1, p.p_e0, p.p_days1, p.p_days0, p.p_units1,
         m.price, m.unit_cm, m.cost_estimated
    FROM per_item p
    JOIN public.menu_items mi ON mi.id = p.p_item
    JOIN public.menu_unit_margins() m ON m.item_id = mi.id
   WHERE mi.venue_id = v_venue
   ORDER BY mi.name, mi.id;
END;
$$;


--
-- Name: kds_all_day(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.kds_all_day(_station text DEFAULT NULL::text) RETURNS TABLE(menu_item_id uuid, name text, station text, qty_pending integer, qty_preparing integer, qty_ready integer, oldest_at timestamp with time zone, pending_ids uuid[], open_ids uuid[])
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read the kitchen view' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH open_lines AS (
    SELECT oi.id AS line_id, oi.menu_item_id AS line_item_id, oi.station AS line_station,
           oi.status AS line_status, oi.quantity AS line_qty, oi.components AS line_components,
           o.created_at AS order_at
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
     WHERE o.venue_id = v_venue
       AND o.status IN ('pending', 'confirmed', 'preparing', 'ready')
       AND o.released_to_kitchen_at IS NOT NULL
       AND oi.status <> 'served'
  ),
  work AS (
    -- A line at its own station: counted, and what the buttons act on.
    SELECT l.line_item_id AS w_item_id,
           COALESCE(mi.name, 'Unknown') AS w_name,
           l.line_station AS w_station,
           l.line_status AS w_status,
           l.line_qty AS w_qty,
           l.order_at AS w_at,
           l.line_id AS w_line_id
      FROM open_lines l
      LEFT JOIN public.menu_items mi ON mi.id = l.line_item_id
     WHERE _station IS NULL OR l.line_station = _station

    UNION ALL

    -- A combo part made at another station than its line: counted, never bumped.
    SELECT pmi.id,
           COALESCE(pmi.name, nullif(part.value->>'name', ''), 'Unknown'),
           part.value->>'station',
           l.line_status,
           l.line_qty,
           l.order_at,
           NULL::uuid
      FROM open_lines l
      CROSS JOIN LATERAL jsonb_array_elements(
             CASE WHEN jsonb_typeof(l.line_components) = 'array' THEN l.line_components ELSE '[]'::jsonb END
           ) AS part(value)
      LEFT JOIN public.menu_items pmi ON pmi.id::text = part.value->>'item_id'
     WHERE part.value->>'station' IS NOT NULL
       AND part.value->>'station' IS DISTINCT FROM l.line_station
       AND (_station IS NULL OR part.value->>'station' = _station)
  )
  SELECT w.w_item_id,
         w.w_name,
         w.w_station,
         COALESCE(sum(w.w_qty) FILTER (WHERE w.w_status = 'pending'), 0)::int,
         COALESCE(sum(w.w_qty) FILTER (WHERE w.w_status = 'preparing'), 0)::int,
         COALESCE(sum(w.w_qty) FILTER (WHERE w.w_status = 'ready'), 0)::int,
         min(w.w_at),
         COALESCE(array_agg(w.w_line_id ORDER BY w.w_at)
                    FILTER (WHERE w.w_status = 'pending' AND w.w_line_id IS NOT NULL), '{}'),
         COALESCE(array_agg(w.w_line_id ORDER BY w.w_at)
                    FILTER (WHERE w.w_status IN ('pending', 'preparing') AND w.w_line_id IS NOT NULL), '{}')
    FROM work w
   GROUP BY w.w_item_id, w.w_name, w.w_station
   ORDER BY min(w.w_at);
END;
$$;


--
-- Name: kitchen_load(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.kitchen_load() RETURNS TABLE(station text, open_items integer, backlog_minutes numeric, load_factor numeric)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH cap AS (
    SELECT COALESCE(kitchen_capacity_minutes, 25)::numeric AS capacity
      FROM public.restaurant_settings WHERE venue_id = public.current_venue()
  ),
  open_lines AS (
    SELECT oi.station,
           oi.quantity,
           COALESCE(
             (SELECT e.minutes FROM public.item_prep_estimate(oi.menu_item_id) e),
             8
           ) AS minutes
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
     WHERE oi.status IN ('pending', 'preparing')
       AND o.released_to_kitchen_at IS NOT NULL
       AND o.status IN ('pending', 'confirmed', 'preparing')
       AND o.venue_id = public.current_venue()
  )
  SELECT s.station,
         COALESCE(sum(l.quantity), 0)::int,
         COALESCE(sum(l.quantity * l.minutes), 0)::numeric(8,2),
         round(COALESCE(sum(l.quantity * l.minutes), 0) / (SELECT capacity FROM cap), 2)
    FROM (VALUES ('kitchen'), ('bar')) AS s(station)
    LEFT JOIN open_lines l ON l.station = s.station
   GROUP BY s.station;
$$;


--
-- Name: log_menu_item_availability(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.log_menu_item_availability() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.is_available IS DISTINCT FROM OLD.is_available THEN
    BEGIN
      INSERT INTO public.menu_item_availability_log(menu_item_id, is_available, changed_by)
      VALUES (NEW.id, NEW.is_available, auth.uid());
    EXCEPTION WHEN others THEN
      RAISE WARNING 'availability history not recorded for %: %', NEW.id, SQLERRM;
    END;
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: looked_at_not_ordered(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.looked_at_not_ordered(_days integer DEFAULT 30, _limit integer DEFAULT 8) RETURNS TABLE(item_id uuid, name text, views bigint, adds bigint, orders bigint, order_rate numeric)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT p.item_id, p.name, p.views, p.adds, p.orders, p.order_rate
    FROM public.menu_item_performance(_days) p
   WHERE p.is_available
     AND p.views >= 20
     AND COALESCE(p.order_rate, 0) < 10
   ORDER BY p.views DESC, p.name
   LIMIT LEAST(GREATEST(COALESCE(_limit, 8), 1), 50);
END;
$$;


--
-- Name: management_insights(integer, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.management_insights(_days integer DEFAULT 28, _min_km numeric DEFAULT 20) RETURNS TABLE(kind text, item_id uuid, related_item_id uuid, headline text, why text, action text, est_km_per_week numeric, confidence text, evidence integer, evidence_label text, link text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
  v_days int := LEAST(GREATEST(COALESCE(_days, 28), 7), 120);
  v_floor numeric := GREATEST(COALESCE(_min_km, 20), 0);
  v_trading_per_week numeric;
  v_take_up numeric;
  v_seen bigint;
  v_paid bigint;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT count(*)::numeric * 7 / v_days INTO v_trading_per_week
    FROM public.analytics_trading_days(public.business_day() - v_days, public.business_day() - 1);

  -- Measured suggestion take-up: paid of seen over the last 90 days.
  SELECT count(*),
         count(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM public.suggestion_conversions sc
             JOIN public.completed_orders co ON co.id = sc.order_id
            WHERE sc.decision_id = i.decision_id))
    INTO v_seen, v_paid
    FROM public.recommendation_impressions i
    JOIN public.recommendation_decisions d ON d.id = i.decision_id
    LEFT JOIN public.table_sessions ts ON ts.id = d.session_id
    LEFT JOIN public.menu_items dm ON dm.id = d.chosen_item_id
   WHERE i.seen_at > now() - interval '90 days'
     -- A decision without a session belongs to its dish's restaurant, else the default one.
     AND COALESCE(ts.venue_id, dm.venue_id, public.default_venue()) = v_venue;
  v_take_up := CASE WHEN v_seen >= 200 THEN v_paid::numeric / v_seen ELSE 0.05 END;

  RETURN QUERY
  WITH me AS (
    SELECT * FROM public.menu_engineering(v_days)
  ),
  class_name AS (
    SELECT m.item_id AS cn_item,
           CASE m.menu_class
             WHEN 'main' THEN 'mains' WHEN 'starter' THEN 'starters' WHEN 'side' THEN 'sides'
             WHEN 'dessert' THEN 'desserts' WHEN 'hot_drink' THEN 'hot drinks'
             WHEN 'cold_drink' THEN 'cold drinks' WHEN 'alcohol' THEN 'alcoholic drinks'
             ELSE 'other items' END AS cn_label
      FROM me m
  ),
  puzzles AS (
    SELECT 'puzzle'::text AS k, m.item_id AS i1, NULL::uuid AS i2,
           format('%s earns well but few order it', m.name) AS h,
           format('It keeps %s KM a portion against %s KM for the average of your %s, but only %s%% of %s orders pick it (popular starts at %s%%).%s',
                  round(m.unit_cm, 2), round(m.class_avg_cm, 2), cn.cn_label,
                  round(100 * m.menu_mix, 1), cn.cn_label, round(100 * m.popularity_threshold, 1),
                  CASE WHEN m.cost_estimated THEN ' Margin uses an estimated food cost.' ELSE '' END) AS w,
           format('Rename %s, give it a better photo and move it up its section', m.name) AS a,
           GREATEST(m.popularity_threshold * m.class_units_per_week - m.units_per_week, 0)
             * (m.unit_cm - m.class_avg_cm) AS km,
           'high'::text AS c, m.class_lines::int AS ev, format('%s orders', cn.cn_label) AS evl,
           '/admin/menu-intelligence#engineering'::text AS l
      FROM me m JOIN class_name cn ON cn.cn_item = m.item_id
     WHERE m.quadrant = 'puzzle'
  ),
  dogs AS (
    SELECT 'dog'::text, m.item_id, NULL::uuid,
           format('%s sells little and earns little', m.name),
           format('%s%% of %s orders, and %s KM a portion against a %s KM average.%s',
                  round(100 * m.menu_mix, 1), cn.cn_label, round(m.unit_cm, 2), round(m.class_avg_cm, 2),
                  CASE WHEN m.cost_estimated THEN ' Margin uses an estimated food cost.' ELSE '' END),
           format('Take %s off the menu, unless it is there on purpose as a cheaper anchor', m.name),
           m.units_per_week * GREATEST(m.class_avg_cm - m.unit_cm, 0),
           'high'::text, m.class_lines::int, format('%s orders', cn.cn_label),
           '/admin/menu-intelligence#engineering'::text
      FROM me m JOIN class_name cn ON cn.cn_item = m.item_id
     WHERE m.quadrant = 'dog'
  ),
  perf AS (
    SELECT p.*, mu.unit_cm AS cm
      FROM public.menu_item_performance(v_days) p
      JOIN public.menu_unit_margins() mu ON mu.item_id = p.item_id
  ),
  typical AS (
    SELECT (percentile_cont(0.5) WITHIN GROUP (ORDER BY p.orders::numeric / p.views))::numeric AS rate
      FROM perf p WHERE p.is_available AND p.views >= 20
  ),
  leaks AS (
    SELECT 'leak'::text, p.item_id, NULL::uuid,
           format('%s is looked at but rarely ordered', p.name),
           format('%s looks and %s %s: %s%% against %s%% for a typical dish. Usually the photo, the description or the price.',
                  p.views, p.orders, CASE WHEN p.orders = 1 THEN 'order' ELSE 'orders' END,
                  round(100.0 * p.orders / p.views, 1), round(100 * t.rate, 1)),
           format('Rewrite the description of %s, re-photograph it, or check its price', p.name),
           p.views * 7.0 / v_days * GREATEST(t.rate - p.orders::numeric / p.views, 0) * p.cm,
           'high'::text, p.views::int, 'looks at the dish'::text,
           '/admin/menu-intelligence#leaks'::text
      FROM perf p
      CROSS JOIN typical t
      CROSS JOIN LATERAL public.wilson_interval(p.orders::numeric / p.views, p.views::numeric) w
     WHERE p.is_available AND p.views >= 20 AND t.rate > 0
       AND w.high < t.rate
  ),
  sold_out AS (
    SELECT 'sold_out'::text, s.item_id, NULL::uuid,
           format('%s has been sold out', s.name),
           format('While it was on, it took about %s KM on a typical trading day (%s days of sales). Some guests will have ordered something else, so this is the most it is costing.',
                  round(s.avg_daily_revenue_when_available, 0), s.selling_days),
           format('Bring %s back, or replace it with something similar', s.name),
           s.avg_daily_revenue_when_available * (mu.unit_cm / NULLIF(mu.price, 0)) * v_trading_per_week,
           'medium'::text, s.selling_days, 'trading days of sales'::text,
           '/admin/menu'::text
      FROM public.sold_out_impact(v_days) s
      JOIN public.menu_unit_margins() mu ON mu.item_id = s.item_id
     WHERE s.selling_days >= 3
  ),
  anomalies AS (
    SELECT 'anomaly'::text, NULL::uuid, NULL::uuid,
           format('%s was %s%% %s a usual %s',
                  to_char((d ->> 'day')::date, 'FMDay DD Mon'),
                  abs(round(100 * ((d ->> 'net')::numeric / NULLIF((d ->> 'median')::numeric, 0) - 1))),
                  CASE WHEN (d ->> 'net')::numeric < (d ->> 'median')::numeric THEN 'below' ELSE 'above' END,
                  d ->> 'weekday'),
           format('%s KM against a median of %s KM over the last %s %ss — further out than ordinary weeks go.',
                  round((d ->> 'net')::numeric, 0), round((d ->> 'median')::numeric, 0),
                  d ->> 'history', d ->> 'weekday'),
           CASE WHEN (d ->> 'net')::numeric < (d ->> 'median')::numeric
                THEN 'Find out what was different that day: staffing, weather, an event nearby, a closed section, the QR codes'
                ELSE 'Find out what went right that day, and whether it can be repeated' END,
           abs((d ->> 'net')::numeric - (d ->> 'median')::numeric),
           'high'::text, (d ->> 'history')::int, format('previous %ss', d ->> 'weekday'),
           '/admin/analytics'::text
      FROM jsonb_array_elements(public.daily_anomalies() -> 'days') d
     WHERE (d ->> 'alert')::boolean
       AND (d ->> 'day')::date >= public.business_day() - 7
  ),
  pairs AS (
    SELECT a.item_a, a.item_b, ma.name AS name_a, mb.name AS name_b,
           a.pair_orders, a.a_orders, a.confidence, a.lift, mu.unit_cm AS cm_b,
           public.wilson_lower(a.pair_orders, a.a_orders, 1.2816)
             / NULLIF(a.confidence / NULLIF(a.lift, 0), 0) AS lift_low,
           -- menu_item_affinity is rebuilt over the last 90 days of orders.
           a.a_orders * 7.0 / 90 * (1 - a.confidence) * v_take_up * mu.unit_cm AS km
      FROM public.menu_item_affinity a
      JOIN public.menu_items ma ON ma.id = a.item_a AND ma.is_available AND ma.venue_id = v_venue
      JOIN public.menu_items mb ON mb.id = a.item_b AND mb.is_available AND mb.venue_id = v_venue
      JOIN public.menu_unit_margins() mu ON mu.item_id = a.item_b
     WHERE a.pair_orders >= 10
       AND NOT EXISTS (
         SELECT 1 FROM public.menu_item_recommendations r
          WHERE r.enabled
            AND ((r.source_item_id = a.item_a AND r.recommended_item_id = a.item_b)
              OR (r.source_item_id = a.item_b AND r.recommended_item_id = a.item_a)))
  ),
  best_pairs AS (
    -- One direction per pair: the one worth more.
    SELECT DISTINCT ON (LEAST(p.item_a, p.item_b), GREATEST(p.item_a, p.item_b)) p.*
      FROM pairs p
     WHERE p.lift_low >= 1.2
     ORDER BY LEAST(p.item_a, p.item_b), GREATEST(p.item_a, p.item_b), p.km DESC
  ),
  pairings AS (
    SELECT 'pairing'::text, p.item_a, p.item_b,
           format('Suggest %s with %s', p.name_b, p.name_a),
           format('%s of %s orders with %s also had %s — %s× more often than chance. It is not a suggestion yet.',
                  p.pair_orders, p.a_orders, p.name_a, p.name_b, round(p.lift, 1)),
           format('Add %s as a suggestion for %s', p.name_b, p.name_a),
           p.km,
           'medium'::text, p.a_orders, format('orders with %s', p.name_a),
           '/admin/menu-intelligence#pairings'::text
      FROM best_pairs p
  ),
  placement_avg AS (
    SELECT st.placement AS pa_placement,
           sum(st.attributed_revenue) / NULLIF(sum(st.shown), 0) AS pa_rpi
      FROM public.suggestion_stats st
      JOIN public.menu_items mi ON mi.id = st.recommended_item_id AND mi.venue_id = v_venue
     WHERE st.daypart IS NULL
     GROUP BY 1
  ),
  retired AS (
    SELECT 'retired'::text, st.recommended_item_id, st.source_item_id,
           format('The suggestion %s → %s is not working', COALESCE(ms.name, 'any order'), mr.name),
           format('Shown %s times, taken %s times (%s%%). The engine has stopped trusting it, but your rule keeps it switched on.',
                  st.shown, st.accepted, round(100.0 * st.accepted / NULLIF(st.shown, 0), 1)),
           format('Switch off the rule %s → %s in Service & suggestions', COALESCE(ms.name, 'any order'), mr.name),
           st.shown * 7.0 / 90 * GREATEST(pa.pa_rpi - st.attributed_revenue / NULLIF(st.shown, 0), 0),
           'high'::text, st.shown, 'times shown'::text,
           '/admin/service'::text
      FROM public.suggestion_stats st
      JOIN public.menu_items mr ON mr.id = st.recommended_item_id AND mr.venue_id = v_venue
      LEFT JOIN public.menu_items ms ON ms.id = st.source_item_id
      JOIN placement_avg pa ON pa.pa_placement = st.placement
      CROSS JOIN public.restaurant_settings rs
      -- The engine's own rule (20261025100000_reco_learning_v3.sql): enough
      -- sightings, and even the optimistic end of its acceptance, under the
      -- dish's own prior, is below the floor.
      CROSS JOIN LATERAL public.suggestion_prior(st.recommended_item_id, st.placement) pr
     WHERE rs.venue_id = v_venue
       AND st.daypart IS NULL
       AND st.shown >= rs.reco_retire_after_impressions
       AND public.acceptance_retired(st.accepted, st.shown, pr.alpha0, pr.beta0, rs.reco_min_acceptance)
       AND EXISTS (SELECT 1 FROM public.menu_item_recommendations r
                    WHERE r.enabled
                      AND r.recommended_item_id = st.recommended_item_id
                      AND r.source_item_id IS NOT DISTINCT FROM st.source_item_id)
  ),
  everything AS (
    SELECT * FROM puzzles
    UNION ALL SELECT * FROM dogs
    UNION ALL SELECT * FROM leaks
    UNION ALL SELECT * FROM sold_out
    UNION ALL SELECT * FROM anomalies
    UNION ALL SELECT * FROM pairings
    UNION ALL SELECT * FROM retired
  )
  SELECT e.k, e.i1, e.i2, e.h, e.w, e.a, round(e.km, 0), e.c, e.ev, e.evl, e.l
    FROM everything e
   WHERE e.km IS NOT NULL AND e.km >= v_floor
   ORDER BY round(e.km, 0) DESC, e.k, e.h, e.i1;
END;
$$;


--
-- Name: mark_session_seen(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mark_session_seen(_session_id uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  UPDATE public.table_sessions
     SET staff_seen_at = now()
   WHERE id = _session_id AND staff_seen_at IS NULL;
$$;


--
-- Name: mark_session_seen_by_staff(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mark_session_seen_by_staff() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session uuid;
BEGIN
  IF NOT public.is_staff_member() THEN
    RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'orders' THEN
    IF NEW.status = 'cancelled' THEN RETURN NULL; END IF;
    v_session := NEW.table_session_id;
  ELSIF TG_TABLE_NAME = 'order_items' THEN
    SELECT o.table_session_id INTO v_session
      FROM public.orders o WHERE o.id = NEW.order_id AND o.status <> 'cancelled';
  ELSE
    -- waiter_calls, bill_requests
    v_session := NEW.table_session_id;
  END IF;

  IF v_session IS NOT NULL THEN
    PERFORM public.mark_session_seen(v_session);
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: mark_session_seen_on_covers(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mark_session_seen_on_covers() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF public.is_staff_member() THEN
    NEW.staff_seen_at := COALESCE(NEW.staff_seen_at, now());
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: maybe_enable_sampling(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.maybe_enable_sampling() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_enabled boolean;
  v_ready boolean;
  v_version text;
  v_home uuid := public.current_venue();
  v_prev text := current_setting('tirumi.venue', true);
  v record;
  v_result jsonb;
  v_home_result jsonb;
  v_changed jsonb;
BEGIN
  IF NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'Only staff can change the ranking policy' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Each restaurant on its own gate and its own settings. The nightly job has
  -- no user and covers every restaurant; a signed-in caller only those they
  -- work at.
  FOR v IN
    SELECT ve.id FROM public.venues ve
     WHERE auth.uid() IS NULL OR public.can_staff(ve.id)
     ORDER BY ve.id
  LOOP
    PERFORM public.use_venue(v.id);

    -- v4 always samples (on the exploration dial): nothing to switch, and the
    -- running experiment is not closed for a change that did not happen.
    IF public.reco_learner_for(v.id) = 'v4' THEN
      v_result := jsonb_build_object('changed', false, 'reason', 'v4_samples_always');
      IF v.id = v_home OR v_home_result IS NULL THEN
        v_home_result := v_result;
      END IF;
      CONTINUE;
    END IF;

    v_enabled := NULL;
    SELECT COALESCE(reco_sampling_enabled, false) INTO v_enabled
      FROM public.restaurant_settings WHERE venue_id = v.id;

    IF v_enabled THEN
      v_result := jsonb_build_object('changed', false, 'reason', 'already_on');
    ELSE
      SELECT (public.bandit_readiness() ->> 'ready')::boolean INTO v_ready;
      IF NOT COALESCE(v_ready, false) THEN
        v_result := jsonb_build_object('changed', false, 'reason', 'gate_not_passed');
      ELSE
        UPDATE public.restaurant_settings SET reco_sampling_enabled = true WHERE venue_id = v.id;
        v_version := public.reco_policy_version();

        -- A policy change invalidates the running comparison, so it is closed.
        -- Starting the next one is a deliberate act by a manager.
        UPDATE public.experiments SET ended_at = now(),
               notes = COALESCE(notes, '') || ' [closed automatically: ranking policy changed to ' || v_version || ']'
         WHERE ended_at IS NULL AND venue_id = v.id;

        PERFORM public.write_audit('reco.sampling_enabled', 'settings', NULL::uuid, NULL::jsonb,
          jsonb_build_object('policy_version', v_version),
          'bandit_readiness gate passed');

        v_result := jsonb_build_object('changed', true, 'policy_version', v_version);
        v_changed := COALESCE(v_changed, v_result);
      END IF;
    END IF;

    IF v.id = v_home OR v_home_result IS NULL THEN
      v_home_result := v_result;
    END IF;
  END LOOP;

  -- The rest of the caller's transaction is about the restaurant it was about.
  PERFORM set_config('tirumi.venue', COALESCE(v_prev, ''), true);

  -- One answer, as before: a change anywhere, otherwise this restaurant's reason.
  RETURN COALESCE(v_changed, v_home_result,
                  jsonb_build_object('changed', false, 'reason', 'gate_not_passed'));
END;
$$;


--
-- Name: maybe_refresh_menu_intelligence(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.maybe_refresh_menu_intelligence(_max_age_minutes integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_age interval := make_interval(mins => LEAST(GREATEST(COALESCE(_max_age_minutes, 30), 10), 1440));
  v_last timestamptz;
  v_result jsonb;
BEGIN
  IF NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'Only staff can refresh menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT m.last_run_at INTO v_last FROM public.maintenance_runs m WHERE m.job = 'menu_intelligence';
  IF v_last IS NOT NULL AND v_last > now() - v_age THEN
    RETURN jsonb_build_object('ran', false, 'reason', 'fresh', 'refreshed_at', v_last);
  END IF;
  IF v_last IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.created_at > v_last)
     AND NOT EXISTS (SELECT 1 FROM public.recommendation_decisions d WHERE d.created_at > v_last) THEN
    RETURN jsonb_build_object('ran', false, 'reason', 'nothing_new', 'refreshed_at', v_last);
  END IF;

  IF NOT pg_try_advisory_xact_lock(hashtext('tirumi.menu_intelligence')) THEN
    RETURN jsonb_build_object('ran', false, 'reason', 'running', 'refreshed_at', v_last);
  END IF;
  -- Someone may have finished one between the check and the lock.
  SELECT m.last_run_at INTO v_last FROM public.maintenance_runs m WHERE m.job = 'menu_intelligence';
  IF v_last IS NOT NULL AND v_last > now() - v_age THEN
    RETURN jsonb_build_object('ran', false, 'reason', 'fresh', 'refreshed_at', v_last);
  END IF;

  v_result := public.refresh_menu_intelligence();
  RETURN jsonb_build_object('ran', true, 'refreshed_at', now(), 'result', v_result);
END;
$$;


--
-- Name: menu_deleted_asked(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.menu_deleted_asked() RETURNS boolean
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN COALESCE(nullif(current_setting('request.headers', true), '')::json ->> 'x-menu-deleted', '') = 'show';
EXCEPTION WHEN others THEN
  RETURN false;
END;
$$;


--
-- Name: menu_engineering(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.menu_engineering(_days integer DEFAULT 28) RETURNS TABLE(item_id uuid, name text, menu_class text, category_name text, is_available boolean, units bigint, lines bigint, revenue numeric, available_days integer, trading_days integer, availability_basis text, class_units bigint, class_lines bigint, class_items integer, menu_mix numeric, mix_low numeric, mix_high numeric, popularity_threshold numeric, price numeric, unit_cost numeric, unit_cm numeric, class_avg_cm numeric, cost_estimated boolean, popularity text, profitability text, quadrant text, units_per_week numeric, class_units_per_week numeric)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
  v_days int := LEAST(GREATEST(COALESCE(_days, 28), 7), 120);
  -- Complete trading days only: today is still being written.
  v_to date := public.business_day() - 1;
  v_from date := public.business_day() - LEAST(GREATEST(COALESCE(_days, 28), 7), 120);
  v_start timestamptz;
  v_end timestamptz;
  v_trading int;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT starts_at INTO v_start FROM public.business_day_range(v_from);
  SELECT ends_at INTO v_end FROM public.business_day_range(v_to);
  SELECT count(*)::int INTO v_trading FROM public.analytics_trading_days(v_from, v_to);

  RETURN QUERY
  WITH items AS (
    SELECT mi.id AS i_id, mi.name AS i_name, mi.is_available AS i_avail,
           COALESCE(mi.meal_role::text, 'other') AS i_class,
           c.name AS i_category,
           m.price AS i_price, m.unit_cost AS i_cost, m.unit_cm AS i_cm, m.cost_estimated AS i_est
      FROM public.menu_items mi
      JOIN public.menu_unit_margins() m ON m.item_id = mi.id
      LEFT JOIN public.subcategories s ON s.id = mi.subcategory_id
      LEFT JOIN public.categories c ON c.id = s.category_id
     WHERE mi.venue_id = v_venue
  ),
  days AS (
    SELECT d.item_id AS d_item, d.day AS d_day, d.basis AS d_basis
      FROM public.analytics_item_days(v_from, v_to) d
  ),
  sold AS (
    SELECT oi.menu_item_id AS s_item,
           public.business_day(co.created_at) AS s_day,
           sum(oi.quantity)::bigint AS s_units,
           count(*)::bigint AS s_lines,
           sum(oi.quantity * oi.unit_price) AS s_revenue
      FROM public.order_items oi
      JOIN public.completed_orders co ON co.id = oi.order_id
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE co.created_at >= v_start AND co.created_at < v_end
     GROUP BY 1, 2
  ),
  class_day AS (
    SELECT i.i_class AS cd_class, s.s_day AS cd_day,
           sum(s.s_units)::bigint AS cd_units, sum(s.s_lines)::bigint AS cd_lines
      FROM sold s JOIN items i ON i.i_id = s.s_item
     GROUP BY 1, 2
  ),
  per_item AS (
    SELECT i.*,
           count(d.d_day)::int AS p_days,
           CASE WHEN bool_or(d.d_basis = 'assumed') THEN 'assumed' ELSE 'logged' END AS p_basis,
           COALESCE(sum(s.s_units), 0)::bigint AS p_units,
           COALESCE(sum(s.s_lines), 0)::bigint AS p_lines,
           COALESCE(sum(s.s_revenue), 0)::numeric AS p_revenue,
           COALESCE(sum(cd.cd_units), 0)::bigint AS p_class_units,
           COALESCE(sum(cd.cd_lines), 0)::bigint AS p_class_lines
      FROM items i
      JOIN days d ON d.d_item = i.i_id
      LEFT JOIN sold s ON s.s_item = i.i_id AND s.s_day = d.d_day
      LEFT JOIN class_day cd ON cd.cd_class = i.i_class AND cd.cd_day = d.d_day
     GROUP BY i.i_id, i.i_name, i.i_avail, i.i_class, i.i_category, i.i_price, i.i_cost, i.i_cm, i.i_est
  ),
  per_class AS (
    SELECT p.i_class AS c_class,
           count(*)::int AS c_items,
           CASE WHEN sum(p.p_units) > 0
                THEN sum(p.p_units * p.i_cm) / sum(p.p_units)
                ELSE avg(p.i_cm) END AS c_avg_cm
      FROM per_item p
     WHERE p.p_days > 0
     GROUP BY 1
  ),
  scored AS (
    SELECT p.*, pc.c_items, pc.c_avg_cm,
           0.7 / pc.c_items AS thr,
           CASE WHEN p.p_class_units > 0 THEN p.p_units::numeric / p.p_class_units END AS mix,
           w.low AS w_low, w.high AS w_high
      FROM per_item p
      JOIN per_class pc ON pc.c_class = p.i_class
      CROSS JOIN LATERAL public.wilson_interval(
        CASE WHEN p.p_class_units > 0 THEN p.p_units::numeric / p.p_class_units ELSE 0 END,
        p.p_class_lines::numeric) w
     WHERE p.p_days > 0
  ),
  labelled AS (
    SELECT s.*,
           CASE WHEN s.mix IS NULL OR s.p_class_lines = 0 THEN 'insufficient'
                WHEN s.w_low >= s.thr THEN 'high'
                WHEN s.w_high < s.thr THEN 'low'
                ELSE 'insufficient' END AS pop,
           CASE WHEN s.i_cm >= s.c_avg_cm THEN 'high' ELSE 'low' END AS prof
      FROM scored s
  )
  SELECT l.i_id, l.i_name, l.i_class, l.i_category, l.i_avail,
         l.p_units, l.p_lines, round(l.p_revenue, 2),
         l.p_days, v_trading, l.p_basis,
         l.p_class_units, l.p_class_lines, l.c_items,
         round(l.mix, 4), round(l.w_low, 4), round(l.w_high, 4), round(l.thr, 4),
         l.i_price, l.i_cost, l.i_cm, round(l.c_avg_cm, 2), l.i_est,
         l.pop, l.prof,
         CASE
           WHEN l.pop = 'insufficient' THEN 'insufficient'
           WHEN l.pop = 'high' AND l.prof = 'high' THEN 'star'
           WHEN l.pop = 'high' THEN 'plowhorse'
           WHEN l.prof = 'high' THEN 'puzzle'
           ELSE 'dog'
         END,
         -- Per week of trading, so a quiet month and a busy one compare.
         round(l.p_units::numeric / l.p_days * (v_trading::numeric * 7 / v_days), 2),
         round(l.p_class_units::numeric / l.p_days * (v_trading::numeric * 7 / v_days), 2)
    FROM labelled l
   ORDER BY l.i_class, l.p_units DESC, l.i_name;
END;
$$;


--
-- Name: menu_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    subcategory_id uuid NOT NULL,
    name text NOT NULL,
    name_bs text,
    description text,
    description_bs text,
    price numeric(10,2) NOT NULL,
    image_url text,
    is_available boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    name_ar text,
    description_ar text,
    dietary_tags text[] DEFAULT '{}'::text[] NOT NULL,
    merchandising_tags text[] DEFAULT '{}'::text[] NOT NULL,
    margin_score smallint DEFAULT 0 NOT NULL,
    prep_minutes smallint,
    allergens text[] DEFAULT '{}'::text[] NOT NULL,
    portion_note text,
    available_from time without time zone,
    available_to time without time zone,
    station text DEFAULT 'kitchen'::text NOT NULL,
    meal_role public.meal_role,
    food_cost numeric(10,2),
    sale_kind text,
    sale_value numeric(10,2),
    sale_starts_at timestamp with time zone,
    sale_ends_at timestamp with time zone,
    sale_label text,
    new_until date,
    featured_rank smallint,
    featured_note text,
    featured_note_bs text,
    featured_note_ar text,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    available_before_delete boolean,
    CONSTRAINT menu_items_featured_note_length CHECK (((COALESCE(char_length(featured_note), 0) <= 80) AND (COALESCE(char_length(featured_note_bs), 0) <= 80) AND (COALESCE(char_length(featured_note_ar), 0) <= 80))),
    CONSTRAINT menu_items_featured_rank_range CHECK (((featured_rank IS NULL) OR ((featured_rank >= 1) AND (featured_rank <= 3)))),
    CONSTRAINT menu_items_food_cost_check CHECK (((food_cost IS NULL) OR (food_cost >= (0)::numeric))),
    CONSTRAINT menu_items_margin_score_check CHECK (((margin_score >= 0) AND (margin_score <= 100))),
    CONSTRAINT menu_items_no_alcohol CHECK ((meal_role IS DISTINCT FROM 'alcohol'::public.meal_role)),
    CONSTRAINT menu_items_prep_minutes_check CHECK (((prep_minutes IS NULL) OR ((prep_minutes >= 0) AND (prep_minutes <= 240)))),
    CONSTRAINT menu_items_sale_label_key CHECK (((sale_label IS NULL) OR (sale_label ~ '^[a-z][a-z_]{0,29}$'::text))),
    CONSTRAINT menu_items_sale_shape CHECK (((sale_kind IS NULL) OR ((sale_kind = 'percent'::text) AND (sale_value IS NOT NULL) AND (sale_value >= (1)::numeric) AND (sale_value <= (90)::numeric) AND (sale_value = trunc(sale_value))) OR ((sale_kind = 'price'::text) AND (sale_value IS NOT NULL) AND (sale_value > (0)::numeric)))),
    CONSTRAINT menu_items_sale_window CHECK (((sale_starts_at IS NULL) OR (sale_ends_at IS NULL) OR (sale_ends_at > sale_starts_at))),
    CONSTRAINT menu_items_station_check CHECK ((station = ANY (ARRAY['kitchen'::text, 'bar'::text])))
);


--
-- Name: COLUMN menu_items.margin_score; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.menu_items.margin_score IS 'Internal merchandising weight (0-100). Never exposed to guests — see guest_get_recommendations.';


--
-- Name: COLUMN menu_items.meal_role; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.menu_items.meal_role IS 'What kind of thing this is, for coursing and repeat rules. NULL means unclassified — rules that need it skip the item rather than guessing.';


--
-- Name: COLUMN menu_items.food_cost; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.menu_items.food_cost IS 'What the ingredients cost, per portion. Optional. When set for enough of the menu, the impact page can report contribution margin instead of net sales. NULL means unknown — never treated as zero.';


--
-- Name: COLUMN menu_items.sale_kind; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.menu_items.sale_kind IS 'percent | price. NULL = not on sale. Priced by menu_item_sale_price().';


--
-- Name: COLUMN menu_items.sale_label; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.menu_items.sale_label IS 'Key from the guest app''s fixed list (happy_hour, weekend_offer, lunch_deal, ramadan_offer, intro_price). NULL shows "Sale".';


--
-- Name: COLUMN menu_items.new_until; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.menu_items.new_until IS 'Last trading day (business_day) the "new" badge shows. NULL with the badge = no end.';


--
-- Name: COLUMN menu_items.deleted_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.menu_items.deleted_at IS 'In the bin since then (admin_delete_menu_entry): hidden from the menu, kept for order history, restorable.';


--
-- Name: COLUMN menu_items.available_before_delete; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.menu_items.available_before_delete IS 'is_available when the dish was deleted; admin_restore_menu_entry puts it back.';


--
-- Name: menu_item_orderable(public.menu_items, time without time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.menu_item_orderable(_item public.menu_items, _at time without time zone DEFAULT NULL::time without time zone) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  WITH t AS (SELECT COALESCE(_at, (now() AT TIME ZONE 'Europe/Sarajevo')::time) AS at)
  SELECT _item.is_available
     AND CASE
           WHEN _item.available_from IS NULL AND _item.available_to IS NULL THEN true
           WHEN _item.available_from IS NULL THEN t.at <= _item.available_to
           WHEN _item.available_to IS NULL THEN t.at >= _item.available_from
           WHEN _item.available_from <= _item.available_to
             THEN t.at BETWEEN _item.available_from AND _item.available_to
           -- Crosses midnight: 22:00–02:00 means after ten OR before two.
           ELSE t.at >= _item.available_from OR t.at <= _item.available_to
         END
    FROM t;
$$;


--
-- Name: menu_item_performance(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.menu_item_performance(_days integer DEFAULT 30) RETURNS TABLE(item_id uuid, name text, category_name text, subcategory_name text, price numeric, is_available boolean, margin_score smallint, created_at timestamp with time zone, views bigint, adds bigint, removes bigint, orders bigint, units bigint, revenue numeric, add_rate numeric, order_rate numeric, abandon_rate numeric)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
  v_since timestamptz := public.analytics_window_start(_days);
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH ev AS (
    SELECT public.analytics_uuid(e.props->>'item_id') AS ev_item,
           count(*) FILTER (WHERE e.event = 'item_viewed')       AS n_views,
           count(*) FILTER (WHERE e.event = 'item_added')        AS n_adds,
           count(*) FILTER (WHERE e.event = 'cart_item_removed') AS n_removes
      FROM public.analytics_events e
     WHERE e.occurred_at >= v_since
       AND COALESCE(e.venue_id, public.default_venue()) = v_venue
       AND e.event IN ('item_viewed', 'item_added', 'cart_item_removed')
       AND public.analytics_uuid(e.props->>'item_id') IS NOT NULL
     GROUP BY 1
  ),
  sold AS (
    SELECT oi.menu_item_id                  AS sold_item,
           count(DISTINCT oi.order_id)      AS n_orders,
           sum(oi.quantity)::bigint         AS n_units,
           sum(oi.quantity * oi.unit_price) AS n_revenue
      FROM public.order_items oi
      JOIN public.completed_orders co ON co.id = oi.order_id
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE co.created_at >= v_since
     GROUP BY 1
  )
  SELECT
    mi.id, mi.name, c.name, s.name, mi.price, mi.is_available, mi.margin_score, mi.created_at,
    COALESCE(ev.n_views, 0), COALESCE(ev.n_adds, 0), COALESCE(ev.n_removes, 0),
    COALESCE(sold.n_orders, 0), COALESCE(sold.n_units, 0), COALESCE(sold.n_revenue, 0)::numeric,
    -- Of the guests who looked, how many added it?
    CASE WHEN COALESCE(ev.n_views, 0) > 0
         THEN round(100.0 * COALESCE(ev.n_adds, 0) / ev.n_views, 1) END,
    -- Of the guests who looked, how many ended up buying it?
    CASE WHEN COALESCE(ev.n_views, 0) > 0
         THEN round(100.0 * COALESCE(sold.n_orders, 0) / ev.n_views, 1) END,
    -- Of the guests who added it, how many took it back out?
    CASE WHEN COALESCE(ev.n_adds, 0) > 0
         THEN round(100.0 * COALESCE(ev.n_removes, 0) / ev.n_adds, 1) END
  FROM public.menu_items mi
  JOIN public.subcategories s ON s.id = mi.subcategory_id
  JOIN public.categories c ON c.id = s.category_id
  LEFT JOIN ev   ON ev.ev_item = mi.id
  LEFT JOIN sold ON sold.sold_item = mi.id
  WHERE mi.venue_id = v_venue
  ORDER BY COALESCE(sold.n_revenue, 0) DESC, COALESCE(ev.n_views, 0) DESC;
END;
$$;


--
-- Name: menu_item_sale_price(public.menu_items, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.menu_item_sale_price(_item public.menu_items, _at timestamp with time zone DEFAULT now()) RETURNS numeric
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE
           WHEN _item.sale_kind IS NULL OR _item.sale_value IS NULL OR _item.price IS NULL THEN NULL
           WHEN _item.sale_starts_at IS NOT NULL AND _at < _item.sale_starts_at THEN NULL
           WHEN _item.sale_ends_at IS NOT NULL AND _at >= _item.sale_ends_at THEN NULL
           ELSE (SELECT CASE WHEN s.p < _item.price THEN s.p END
                   FROM (SELECT CASE _item.sale_kind
                                  WHEN 'percent' THEN round(_item.price * (100 - _item.sale_value) / 100, 2)
                                  ELSE round(_item.sale_value, 2)
                                END AS p) s)
         END;
$$;


--
-- Name: menu_item_unit_price(public.menu_items, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.menu_item_unit_price(_item public.menu_items, _at timestamp with time zone DEFAULT now()) RETURNS numeric
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(public.menu_item_sale_price(_item, _at), _item.price);
$$;


--
-- Name: menu_pairings(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.menu_pairings(_limit integer DEFAULT 30) RETURNS TABLE(item_a uuid, name_a text, item_b uuid, name_b text, pair_orders integer, confidence numeric, lift numeric, already_curated boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH everyone AS (
    SELECT GREATEST(COALESCE(max(public.reco_decayed(r.w, r.w_at, now())), 0), 1) AS w
      FROM (SELECT * FROM public.reco_learning WHERE venue_id = v_venue) r
     WHERE r.ctx_level = 'all' AND r.ctx_key = '*' AND r.item_id IS NULL
  ),
  dish AS (
    SELECT r.ctx_key AS id, r.tables, public.reco_decayed(r.w, r.w_at, now()) AS w
      FROM (SELECT * FROM public.reco_learning WHERE venue_id = v_venue) r
     WHERE r.ctx_level = 'item' AND r.item_id IS NULL
  ),
  learned AS (
    SELECT r.ctx_key::uuid AS a, r.item_id AS b, r.tables AS together,
           public.reco_decayed(r.w, r.w_at, now()) AS w_ab,
           da.tables AS a_tables, da.w AS w_a, db.w AS w_b, e.w AS w_all
      FROM (SELECT * FROM public.reco_learning WHERE venue_id = v_venue) r
      JOIN dish da ON da.id = r.ctx_key
      JOIN dish db ON db.id = r.item_id::text
      CROSS JOIN everyone e
     WHERE r.ctx_level = 'item' AND r.item_id IS NOT NULL
       AND r.ctx_key < r.item_id::text
       AND r.tables >= 3
  ),
  listed AS (
    SELECT l.a, l.b, l.together,
           round(l.together::numeric / NULLIF(l.a_tables, 0), 4) AS conf,
           round((l.w_ab / NULLIF(l.w_a, 0)) / NULLIF(l.w_b / l.w_all, 0), 4) AS lft,
           public.eb_lower05(l.w_ab, l.w_a * l.w_b / l.w_all) AS strength
      FROM learned l
     WHERE public.eb_lower05(l.w_ab, l.w_a * l.w_b / l.w_all) > 1
    UNION ALL
    SELECT a.item_a, a.item_b, a.pair_orders, a.confidence, a.lift, a.eb05
      FROM public.menu_item_affinity a
     WHERE a.eb05 > 1
       AND a.item_a < a.item_b
       AND NOT EXISTS (
             SELECT 1 FROM learned l WHERE l.a = a.item_a AND l.b = a.item_b
               AND public.eb_lower05(l.w_ab, l.w_a * l.w_b / l.w_all) > 1)
  )
  SELECT x.a, ma.name, x.b, mb.name, x.together, x.conf, x.lft,
         EXISTS (
           SELECT 1 FROM public.menu_item_recommendations r
            WHERE r.source_item_id = x.a
              AND r.recommended_item_id = x.b
              AND r.enabled
         )
    FROM listed x
    JOIN public.menu_items ma ON ma.id = x.a
    JOIN public.menu_items mb ON mb.id = x.b
   WHERE ma.venue_id = v_venue
     AND mb.venue_id = v_venue
   ORDER BY x.strength DESC, x.together DESC
   LIMIT LEAST(GREATEST(COALESCE(_limit, 30), 1), 100);
END;
$$;


--
-- Name: menu_unit_margins(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.menu_unit_margins() RETURNS TABLE(item_id uuid, price numeric, unit_cost numeric, unit_cm numeric, cost_estimated boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT m.id,
         m.price,
         round(COALESCE(m.food_cost, m.price * public.default_cost_share(m.meal_role)), 2),
         round(GREATEST(m.price - COALESCE(m.food_cost, m.price * public.default_cost_share(m.meal_role)), 0), 2),
         m.food_cost IS NULL
    FROM public.menu_items m
   WHERE m.venue_id = public.current_venue();
$$;


--
-- Name: menu_venue(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.menu_venue() RETURNS uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_set text := nullif(current_setting('tirumi.venue', true), '');
  v_asked text;
  v_id uuid;
BEGIN
  IF v_set IS NOT NULL THEN
    RETURN v_set::uuid;
  END IF;
  BEGIN
    v_asked := nullif(current_setting('request.headers', true), '')::json ->> 'x-venue';
  EXCEPTION WHEN others THEN
    v_asked := NULL;
  END;
  IF v_asked IS NOT NULL THEN
    SELECT id INTO v_id FROM public.venues WHERE slug = v_asked OR id::text = v_asked;
    IF FOUND THEN
      RETURN v_id;
    END IF;
  END IF;
  RETURN public.current_venue();
END;
$$;


--
-- Name: monri_apply_callback(text, text, text, text, integer, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.monri_apply_callback(_event_hash text, _monri_order_number text, _monri_payment_id text, _normalized_status text, _amount_minor integer, _currency text, _raw jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_tx public.payment_transactions;
  v_order public.orders;
  v_outcome text;
  v_detail text;
  v_released boolean := false;
  v_currency text := upper(COALESCE(nullif(trim(_currency), ''), ''));
  v_new_payment_status text;
BEGIN
  IF _event_hash IS NULL OR _event_hash = '' THEN
    RAISE EXCEPTION 'event_hash is required';
  END IF;

  -- Replay guard. Reserve the hash first; a duplicate raises unique_violation.
  BEGIN
    INSERT INTO public.payment_callback_events(
      event_hash, monri_order_number, normalized_status, amount_minor, currency, outcome, raw_payload
    )
    VALUES (_event_hash, _monri_order_number, _normalized_status, _amount_minor, v_currency, 'processing', COALESCE(_raw, '{}'::jsonb));
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('outcome', 'duplicate', 'released', false);
  END;

  SELECT * INTO v_tx
    FROM public.payment_transactions
   WHERE monri_order_number = _monri_order_number;

  IF NOT FOUND THEN
    UPDATE public.payment_callback_events
       SET outcome = 'unknown_transaction'
     WHERE event_hash = _event_hash AND provider = 'monri';
    RETURN jsonb_build_object('outcome', 'unknown_transaction', 'released', false);
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_tx.order_id;
  PERFORM public.use_venue(v_order.venue_id);

  -- --- Verification: the money must match what we asked for. ---
  IF _normalized_status = 'approved' THEN
    IF _amount_minor IS DISTINCT FROM v_tx.amount_minor THEN
      v_outcome := 'amount_mismatch';
      v_detail := format('expected %s, callback %s', v_tx.amount_minor, COALESCE(_amount_minor::text, 'null'));
    ELSIF v_currency <> v_tx.currency THEN
      v_outcome := 'currency_mismatch';
      v_detail := format('expected %s, callback %s', v_tx.currency, COALESCE(nullif(v_currency, ''), 'null'));
    END IF;

    IF v_outcome IS NOT NULL THEN
      UPDATE public.payment_transactions
         SET status = 'error',
             failure_reason = v_outcome || ': ' || v_detail,
             provider_payload = COALESCE(_raw, '{}'::jsonb),
             updated_at = now()
       WHERE id = v_tx.id;

      UPDATE public.payment_callback_events
         SET outcome = v_outcome, detail = v_detail,
             payment_transaction_id = v_tx.id, order_id = v_tx.order_id
       WHERE event_hash = _event_hash AND provider = 'monri';

      PERFORM public.write_audit('payment.callback_rejected', 'order', v_tx.order_id,
        to_jsonb(v_tx), COALESCE(_raw, '{}'::jsonb), v_outcome || ': ' || v_detail, 'monri');

      -- Explicitly NOT released. The guest sees "confirmation delayed"; staff
      -- see the order in the payment-problem queue.
      RETURN jsonb_build_object('outcome', v_outcome, 'detail', v_detail, 'released', false);
    END IF;
  END IF;

  -- --- Monotonic status: never move backwards. ---
  IF public.payment_status_rank(_normalized_status) <= public.payment_status_rank(v_tx.status)
     AND _normalized_status <> v_tx.status
  THEN
    UPDATE public.payment_callback_events
       SET outcome = 'stale_status',
           detail = format('%s after %s', _normalized_status, v_tx.status),
           payment_transaction_id = v_tx.id, order_id = v_tx.order_id
     WHERE event_hash = _event_hash AND provider = 'monri';
    RETURN jsonb_build_object('outcome', 'stale_status', 'released', false);
  END IF;

  UPDATE public.payment_transactions
     SET status = _normalized_status,
         monri_payment_id = COALESCE(_monri_payment_id, monri_payment_id),
         provider_payload = COALESCE(_raw, provider_payload),
         approved_at = CASE WHEN _normalized_status = 'approved' THEN COALESCE(approved_at, now()) ELSE approved_at END,
         failure_reason = CASE WHEN _normalized_status IN ('declined', 'cancelled', 'error')
                               THEN left(COALESCE(_raw->>'response_message', _raw->>'message', _normalized_status), 500)
                               ELSE failure_reason END,
         updated_at = now()
   WHERE id = v_tx.id;

  v_new_payment_status := CASE _normalized_status
    WHEN 'approved'  THEN 'paid'
    WHEN 'refunded'  THEN 'refunded'
    WHEN 'declined'  THEN 'failed'
    WHEN 'cancelled' THEN 'failed'
    WHEN 'error'     THEN 'failed'
    ELSE 'pending'
  END;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  UPDATE public.orders
     SET payment_status = v_new_payment_status,
         paid_at = CASE WHEN _normalized_status = 'approved' THEN COALESCE(paid_at, now()) ELSE paid_at END
   WHERE id = v_tx.order_id;

  IF _normalized_status = 'approved' THEN
    v_released := public.release_order_to_kitchen(v_tx.order_id);
    v_outcome := CASE WHEN v_released THEN 'approved_released' ELSE 'approved_already_released' END;
  ELSIF _normalized_status IN ('declined', 'cancelled', 'error') THEN
    -- Park the order out of the kitchen's way; the guest can retry or switch.
    PERFORM set_config('tirumi.financial_ctx', 'on', true);
    UPDATE public.orders
       SET status = 'payment_failed'
     WHERE id = v_tx.order_id
       AND status = 'awaiting_payment';
    v_outcome := 'payment_failed';
  ELSE
    v_outcome := 'pending';
  END IF;

  UPDATE public.payment_callback_events
     SET outcome = v_outcome,
         payment_transaction_id = v_tx.id,
         order_id = v_tx.order_id
   WHERE event_hash = _event_hash AND provider = 'monri';

  PERFORM public.write_audit('payment.callback_applied', 'order', v_tx.order_id, NULL,
    jsonb_build_object('status', _normalized_status, 'outcome', v_outcome, 'released', v_released),
    NULL, 'monri');

  SELECT * INTO v_order FROM public.orders WHERE id = v_tx.order_id;

  RETURN jsonb_build_object(
    'outcome', v_outcome,
    'released', v_released,
    'order_id', v_tx.order_id,
    'order_code', v_order.order_code,
    'payment_status', v_order.payment_status
  );
END;
$$;


--
-- Name: monri_record_attempt_response(uuid, boolean, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.monri_record_attempt_response(_payment_transaction_id uuid, _ok boolean, _monri_payment_id text, _payload jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  UPDATE public.payment_transactions
     SET status = CASE WHEN _ok THEN 'pending' ELSE 'error' END,
         monri_payment_id = COALESCE(_monri_payment_id, monri_payment_id),
         provider_payload = COALESCE(_payload, '{}'::jsonb),
         failure_reason = CASE WHEN _ok THEN NULL ELSE left(COALESCE(_payload->>'message', 'provider error'), 500) END,
         updated_at = now()
   WHERE id = _payment_transaction_id
     AND status IN ('created', 'pending');
END;
$$;


--
-- Name: monri_register_attempt(uuid, uuid, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.monri_register_attempt(_order_id uuid, _session_id uuid, _session_token text, _currency text DEFAULT 'BAM'::text, _transaction_type text DEFAULT 'purchase'::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_session public.table_sessions;
  v_existing public.payment_transactions;
  v_amount_minor int;
  v_currency text := upper(COALESCE(nullif(trim(_currency), ''), 'BAM'));
  v_type text := CASE WHEN _transaction_type = 'authorize' THEN 'authorize' ELSE 'purchase' END;
  v_number text;
  v_id uuid;
BEGIN
  IF NOT public.online_card_payments_enabled() THEN
    RETURN jsonb_build_object('status', 'card_disabled');
  END IF;

  SELECT * INTO v_session
    FROM public.table_sessions
   WHERE id = _session_id AND token = _session_token AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'invalid_session');
  END IF;

  SELECT * INTO v_order
    FROM public.orders
   WHERE id = _order_id AND table_session_id = v_session.id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'order_not_found');
  END IF;

  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object('status', 'already_paid');
  END IF;

  IF v_order.status NOT IN ('awaiting_payment', 'payment_failed') THEN
    RETURN jsonb_build_object('status', 'not_payable', 'order_status', v_order.status);
  END IF;

  v_amount_minor := round(v_order.total * 100)::int;
  IF v_amount_minor IS NULL OR v_amount_minor <= 0 THEN
    RETURN jsonb_build_object('status', 'invalid_amount');
  END IF;

  SELECT * INTO v_existing
    FROM public.payment_transactions
   WHERE order_id = v_order.id
     AND status IN ('created', 'pending')
     AND amount_minor = v_amount_minor
     AND currency = v_currency
   ORDER BY created_at DESC
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'ok',
      'reuse', true,
      'payment_transaction_id', v_existing.id,
      'monri_order_number', v_existing.monri_order_number,
      'amount_minor', v_existing.amount_minor,
      'currency', v_existing.currency,
      'provider_payload', v_existing.provider_payload
    );
  END IF;

  -- Any stale live attempt at a different amount is void: the order changed.
  UPDATE public.payment_transactions
     SET status = 'cancelled',
         failure_reason = 'superseded by a new amount',
         updated_at = now()
   WHERE order_id = v_order.id AND status IN ('created', 'pending');

  v_number := 'LS-' || upper(substr(replace(v_order.id::text, '-', ''), 1, 8))
              || '-' || to_char(now(), 'YYYYMMDDHH24MISS');

  INSERT INTO public.payment_transactions(
    order_id, monri_order_number, amount_minor, currency, transaction_type, status
  )
  VALUES (v_order.id, v_number, v_amount_minor, v_currency, v_type, 'created')
  RETURNING id INTO v_id;

  PERFORM public.write_audit('payment.attempt_created', 'order', v_order.id, NULL,
    jsonb_build_object('payment_transaction_id', v_id, 'amount_minor', v_amount_minor, 'currency', v_currency),
    NULL, 'monri');

  RETURN jsonb_build_object(
    'status', 'ok',
    'reuse', false,
    'payment_transaction_id', v_id,
    'monri_order_number', v_number,
    'amount_minor', v_amount_minor,
    'currency', v_currency
  );
END;
$$;


--
-- Name: next_order_code(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.next_order_code(_venue uuid DEFAULT NULL::uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_value int;
BEGIN
  INSERT INTO public.order_code_counters(venue_id, day, last_value)
  VALUES (COALESCE(_venue, public.default_venue()), CURRENT_DATE, 1)
  ON CONFLICT (venue_id, day) DO UPDATE SET last_value = public.order_code_counters.last_value + 1
  RETURNING last_value INTO v_value;

  RETURN lpad(((v_value - 1) % 999 + 1)::text, 3, '0');
END;
$$;


--
-- Name: online_card_payments_enabled(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.online_card_payments_enabled() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT online_card_enabled FROM public.restaurant_settings WHERE venue_id = public.current_venue()), false);
$$;


--
-- Name: order_hold_reason(uuid, numeric, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.order_hold_reason(_session_id uuid, _items_total numeric, _item_count integer) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_cfg public.restaurant_settings;
  v_timeout int;
  v_prior int;
  v_exposure numeric;
  v_burst int;
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _session_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- A member of staff has dealt with this table: it is real.
  IF v_session.staff_seen_at IS NOT NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_cfg FROM public.restaurant_settings WHERE venue_id = v_session.venue_id;
  v_timeout := COALESCE(v_cfg.session_idle_timeout_minutes, 180);

  IF NOT public.in_service_hours((now() AT TIME ZONE 'Europe/Sarajevo')::time,
                                 v_cfg.service_open, v_cfg.service_close) THEN
    RETURN 'outside_hours';
  END IF;

  -- Blocking a session ends it; the same person can scan again and start a
  -- fresh one on the same table. For an hour, that fresh one waits.
  IF EXISTS (
    SELECT 1 FROM public.table_sessions s
     WHERE s.table_id = v_session.table_id
       AND s.id <> v_session.id
       AND s.blocked_at > now() - interval '1 hour'
  ) THEN
    RETURN 'table_recently_blocked';
  END IF;

  IF COALESCE(v_cfg.hold_auto_admitted, false) AND v_session.auto_admitted_at IS NOT NULL THEN
    RETURN 'auto_admitted';
  END IF;

  IF COALESCE(v_cfg.hold_second_session, false) AND EXISTS (
    SELECT 1 FROM public.table_sessions s
     WHERE s.table_id = v_session.table_id
       AND s.id <> v_session.id
       AND s.is_active
       AND s.blocked_at IS NULL
       AND COALESCE(s.last_heartbeat_at, s.opened_at) > now() - make_interval(mins => v_timeout)
  ) THEN
    RETURN 'second_session';
  END IF;

  -- Many tables appearing at once is what a script, or a photo of the QR
  -- passed around a group chat, looks like. The window is anchored on THIS
  -- session's opening rather than on now(), so opening ten sessions and
  -- waiting five minutes before ordering does not get under it, and an old
  -- table is not held because of an unrelated rush.
  IF v_cfg.hold_burst_sessions IS NOT NULL THEN
    SELECT count(*) INTO v_burst
      FROM public.table_sessions s
     WHERE s.staff_seen_at IS NULL
       AND s.venue_id = v_session.venue_id
       AND s.opened_at BETWEEN v_session.opened_at - interval '5 minutes'
                           AND v_session.opened_at + interval '5 minutes';
    IF v_burst > v_cfg.hold_burst_sessions THEN
      RETURN 'venue_burst';
    END IF;
  END IF;

  SELECT count(*) INTO v_prior
    FROM public.orders o
   WHERE o.table_session_id = _session_id AND o.status <> 'cancelled';
  IF v_prior = 0 AND (
       (v_cfg.hold_first_order_km IS NOT NULL AND _items_total > v_cfg.hold_first_order_km)
    OR (v_cfg.hold_first_order_items IS NOT NULL AND _item_count > v_cfg.hold_first_order_items)
  ) THEN
    RETURN 'large_first_order';
  END IF;

  -- Released and held orders the table has not paid for. Card orders still
  -- waiting for money are not exposure; nothing was cooked for them.
  IF v_cfg.hold_unpaid_km IS NOT NULL THEN
    SELECT COALESCE(sum(o.total), 0) INTO v_exposure
      FROM public.orders o
     WHERE o.table_session_id = _session_id
       AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
       AND o.payment_status NOT IN ('paid', 'refunded', 'partially_refunded');
    IF v_exposure + _items_total > v_cfg.hold_unpaid_km THEN
      -- The threshold travels with the reason so the staff card can say
      -- "Over 150 KM unpaid" without a second query.
      RETURN 'unpaid_exposure:' || rtrim(rtrim(v_cfg.hold_unpaid_km::text, '0'), '.');
    END IF;
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: order_item_status_rank(public.order_item_status); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.order_item_status_rank(_s public.order_item_status) RETURNS integer
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE _s
    WHEN 'pending' THEN 10 WHEN 'preparing' THEN 20
    WHEN 'ready' THEN 30 WHEN 'served' THEN 40 ELSE -1 END;
$$;


--
-- Name: order_revert_allowed(public.order_status, public.order_status); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.order_revert_allowed(_from public.order_status, _to public.order_status) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE
    WHEN _from = 'ready'     AND _to IN ('preparing', 'confirmed') THEN true
    WHEN _from = 'preparing' AND _to IN ('confirmed', 'pending')   THEN true
    WHEN _from = 'confirmed' AND _to = 'pending'                   THEN true
    WHEN _from = 'served'    AND _to IN ('ready', 'preparing')     THEN true
    -- Never to or from the payment-gated states, and never out of cancelled.
    ELSE false
  END;
$$;


--
-- Name: order_status_rank(public.order_status); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.order_status_rank(_s public.order_status) RETURNS integer
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE _s
    WHEN 'pending' THEN 10 WHEN 'confirmed' THEN 20 WHEN 'preparing' THEN 30
    WHEN 'ready' THEN 40 WHEN 'served' THEN 50 ELSE -1 END;
$$;


--
-- Name: order_transition_allowed(public.order_status, public.order_status); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.order_transition_allowed(_from public.order_status, _to public.order_status) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE
    WHEN _from = _to THEN true
    -- Card orders wait for money.
    WHEN _from = 'awaiting_payment' AND _to IN ('pending', 'payment_failed', 'cancelled') THEN true
    -- A declined card can be retried or converted to pay-at-table.
    WHEN _from = 'payment_failed'   AND _to IN ('awaiting_payment', 'pending', 'cancelled') THEN true
    -- Normal kitchen flow.
    WHEN _from = 'pending'          AND _to IN ('confirmed', 'preparing', 'ready', 'cancelled') THEN true
    WHEN _from = 'confirmed'        AND _to IN ('preparing', 'ready', 'cancelled') THEN true
    WHEN _from = 'preparing'        AND _to IN ('ready', 'served', 'cancelled') THEN true
    WHEN _from = 'ready'            AND _to IN ('served', 'cancelled') THEN true
    -- A served order can only be voided by a manager through cancel_order();
    -- the trigger additionally requires an authorised context for this one.
    WHEN _from = 'served'           AND _to = 'cancelled' THEN true
    -- 'cancelled' is terminal.
    ELSE false
  END;
$$;


--
-- Name: orders_needing_attention(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.orders_needing_attention(_hours integer DEFAULT NULL::integer) RETURNS TABLE(id uuid, order_code text, table_number integer, status public.order_status, payment_status text, total numeric, hours_open numeric, problem text)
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
         round(EXTRACT(EPOCH FROM (now() - o.created_at)) / 3600.0, 1),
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
     AND o.created_at < now() - make_interval(hours => v_hours)
   ORDER BY o.payment_status = 'paid' DESC, o.created_at;
END;
$$;


--
-- Name: owner_overview(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.owner_overview(_day date DEFAULT NULL::date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_today date := public.business_day();
  v_day date := COALESCE(_day, public.business_day());
  -- The restaurant this request was about before; put back at the end, so a
  -- caller in the same transaction is not left looking at the last one.
  v_prior text := current_setting('tirumi.venue', true);
  v_today_start timestamptz;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_week_start timestamptz;
  v_week_end timestamptz;
  v_week_cutoff timestamptz;
  v_venue record;
  v_money jsonb;
  v_last_week jsonb;
  v_sales jsonb;
  v_covers jsonb;
  v_paid bigint;
  v_week_by_now jsonb;
  v_seated jsonb;
  v_kitchen jsonb;
  v_floor jsonb;
  v_rating jsonb;
  v_printers jsonb;
  v_stale bigint;
  v_result jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only the owner can see every restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT starts_at INTO v_today_start FROM public.business_day_range(v_today);
  SELECT starts_at, ends_at INTO v_day_start, v_day_end FROM public.business_day_range(v_day);
  SELECT starts_at, ends_at INTO v_week_start, v_week_end FROM public.business_day_range(v_day - 7);
  -- The same weekday last week, as far into its trading day as today has
  -- gone: at 14:00 a whole Friday is not what this Friday should be beside.
  -- A day already over is compared whole.
  v_week_cutoff := CASE WHEN v_day = v_today
                        THEN LEAST(v_week_end, v_week_start + (now() - v_today_start))
                        ELSE v_week_end END;

  FOR v_venue IN SELECT id, slug, name, is_live FROM public.venues ORDER BY created_at, id LOOP
    -- From here on every report answers for this restaurant.
    PERFORM public.use_venue(v_venue.id);

    -- The money: the same figures as that restaurant's Dashboard and Daily Report.
    v_money := public.day_reconciliation(v_day);
    v_last_week := public.day_reconciliation(v_day - 7);
    v_sales := public.sales_analytics(v_day, v_day);
    v_covers := public.covers_summary(v_day);

    SELECT count(*) FILTER (WHERE o.payment_status = 'paid')
      INTO v_paid
      FROM public.completed_orders co
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue.id
     WHERE co.created_at >= v_day_start AND co.created_at < v_day_end;

    SELECT jsonb_build_object(
             'gross', COALESCE(round(sum(co.total), 2), 0),
             'orders', count(*))
      INTO v_week_by_now
      FROM public.completed_orders co
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue.id
     WHERE co.created_at >= v_week_start AND co.created_at < v_week_cutoff;

    -- Who is sitting down now. Covers are what staff entered; unknown stays
    -- unknown (null), never zero.
    SELECT jsonb_build_object(
             'tables_now', count(*),
             'covers_now', sum(s.covers),
             'sittings_today', COALESCE((v_covers ->> 'sittings')::int, 0),
             'covers_today', COALESCE((v_covers ->> 'covers')::int, 0))
      INTO v_seated
      FROM public.table_sessions s
     WHERE s.venue_id = v_venue.id AND s.is_active;

    -- What the kitchen has in hand, from today's trading day: an order left
    -- open from an earlier day is a forgotten one (stale_orders), not a wait.
    -- An order held for staff to confirm has not reached the kitchen at all.
    SELECT jsonb_build_object(
             'new', count(*) FILTER (WHERE o.status = 'pending' AND o.released_to_kitchen_at IS NOT NULL),
             'accepted', count(*) FILTER (WHERE o.status = 'confirmed' AND o.released_to_kitchen_at IS NOT NULL),
             'preparing', count(*) FILTER (WHERE o.status = 'preparing' AND o.released_to_kitchen_at IS NOT NULL),
             'ready', count(*) FILTER (WHERE o.status = 'ready' AND o.released_to_kitchen_at IS NOT NULL),
             'held', count(*) FILTER (WHERE o.status = 'pending' AND o.released_to_kitchen_at IS NULL
                                        AND o.held_reason IS NOT NULL),
             'oldest_wait_minutes', round(max(EXTRACT(EPOCH FROM (now() - o.released_to_kitchen_at)) / 60)
                                            FILTER (WHERE o.released_to_kitchen_at IS NOT NULL))::int)
      INTO v_kitchen
      FROM public.orders o
     WHERE o.venue_id = v_venue.id
       AND o.status IN ('pending', 'confirmed', 'preparing', 'ready')
       AND o.created_at >= v_today_start;

    -- Guests waiting for someone: a call nobody has acknowledged, a bill asked
    -- for, at a table still sitting. Freeing a table resolves both; a table
    -- the night closed on its own leaves nobody waiting.
    SELECT jsonb_build_object(
             'calls', (SELECT count(*) FROM public.waiter_calls c
                         JOIN public.table_sessions s ON s.id = c.table_session_id AND s.is_active
                        WHERE c.venue_id = v_venue.id AND c.status = 'pending'),
             'oldest_call_minutes', (SELECT round(max(EXTRACT(EPOCH FROM (now() - c.created_at)) / 60))::int
                                       FROM public.waiter_calls c
                                       JOIN public.table_sessions s ON s.id = c.table_session_id AND s.is_active
                                      WHERE c.venue_id = v_venue.id AND c.status = 'pending'),
             'bills', (SELECT count(*) FROM public.bill_requests b
                         JOIN public.table_sessions s ON s.id = b.table_session_id AND s.is_active
                        WHERE b.venue_id = v_venue.id AND b.status = 'pending'),
             'oldest_bill_minutes', (SELECT round(max(EXTRACT(EPOCH FROM (now() - b.created_at)) / 60))::int
                                       FROM public.bill_requests b
                                       JOIN public.table_sessions s ON s.id = b.table_session_id AND s.is_active
                                      WHERE b.venue_id = v_venue.id AND b.status = 'pending'))
      INTO v_floor;

    -- The guests' own rating of the visit (1–5), given that trading day.
    SELECT jsonb_build_object('average', round(avg(r.rating)::numeric, 1), 'count', count(*))
      INTO v_rating
      FROM public.ratings r
     WHERE r.venue_id = v_venue.id
       AND r.created_at >= v_day_start AND r.created_at < v_day_end;

    -- A printer switched on that has not polled in the last minute is down.
    SELECT jsonb_build_object(
             'total', count(*),
             'enabled', count(*) FILTER (WHERE p.enabled),
             'online', count(*) FILTER (WHERE p.online),
             'down', COALESCE(jsonb_agg(p.name ORDER BY p.name) FILTER (WHERE p.enabled AND NOT p.online), '[]'::jsonb),
             'waiting', COALESCE(sum(p.waiting), 0))
      INTO v_printers
      FROM public.printer_health() p;

    SELECT count(*) INTO v_stale FROM public.orders_needing_attention();

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'venue_id', v_venue.id,
      'slug', v_venue.slug,
      'name', v_venue.name,
      'is_live', v_venue.is_live,
      'day', v_day,
      'sales', jsonb_build_object(
        'gross', v_money -> 'gross',
        'net', v_money -> 'net',
        'orders', v_money -> 'orders',
        'average_order', v_money -> 'average_order',
        'paid', v_paid,
        'open', v_money -> 'outstanding_orders',
        'cancelled', v_money -> 'cancelled_orders',
        'stuck_payments', v_money -> 'stuck_payments'),
      'last_week', jsonb_build_object(
        'day', v_day - 7,
        'gross', v_last_week -> 'gross',
        'orders', v_last_week -> 'orders',
        'gross_by_now', v_week_by_now -> 'gross',
        'orders_by_now', v_week_by_now -> 'orders'),
      'seated', v_seated,
      'kitchen', v_kitchen,
      'floor', v_floor,
      'rating', v_rating,
      'top_dish', v_sales -> 'top_items' -> 0,
      'printers', v_printers,
      'stale_orders', v_stale
    ));
  END LOOP;

  PERFORM set_config('tirumi.venue', COALESCE(v_prior, ''), true);
  RETURN v_result;
END;
$$;


--
-- Name: pair_strength(numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pair_strength(_eb05 numeric) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE WHEN _eb05 IS NULL OR _eb05 <= 1 THEN 0
    ELSE round(LEAST(ln(_eb05) / ln(3::numeric), 1), 4) END;
$$;


--
-- Name: payment_status_rank(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payment_status_rank(_status text) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE _status
    WHEN 'created'   THEN 0
    WHEN 'pending'   THEN 1
    WHEN 'declined'  THEN 2
    WHEN 'cancelled' THEN 2
    WHEN 'error'     THEN 2
    WHEN 'approved'  THEN 3
    WHEN 'refunded'  THEN 4
    ELSE -1
  END;
$$;


--
-- Name: popular_items_for_daypart(text, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.popular_items_for_daypart(_daypart text, _limit integer DEFAULT 12, _days integer DEFAULT 45) RETURNS TABLE(menu_item_id uuid, qty bigint, share numeric, relative numeric)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH lines AS (
    SELECT oi.menu_item_id, o.id AS order_id, oi.quantity, public.daypart_of(o.created_at) AS dp
      FROM public.completed_orders o
      JOIN public.order_items oi ON oi.order_id = o.id
     WHERE o.created_at > now() - make_interval(days => GREATEST(COALESCE(_days, 45), 1))
       AND oi.venue_id = public.current_venue()
  ),
  per_item AS (
    SELECT l.menu_item_id,
           sum(l.quantity)::bigint AS qty,
           count(DISTINCT l.order_id) AS orders,
           COALESCE(sum(l.quantity) FILTER (WHERE l.dp = _daypart), 0)::numeric AS qty_dp
      FROM lines l
     GROUP BY l.menu_item_id
  ),
  totals AS (SELECT sum(qty)::numeric AS q_all, sum(qty_dp) AS q_dp FROM per_item),
  scored AS (
    SELECT pi.menu_item_id, pi.qty,
           (pi.qty_dp + 5 * pi.qty / NULLIF(t.q_all, 0)) / (t.q_dp + 5) AS share
      FROM per_item pi CROSS JOIN totals t
     WHERE pi.orders >= 3
  )
  SELECT s.menu_item_id, s.qty, round(s.share, 6),
         round(s.share / NULLIF(max(s.share) OVER (), 0), 6)
    FROM scored s
   ORDER BY s.share DESC, s.qty DESC, s.menu_item_id
   LIMIT LEAST(GREATEST(COALESCE(_limit, 12), 1), 50);
$$;


--
-- Name: prep_confidence_threshold(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prep_confidence_threshold() RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$ SELECT 5 $$;


--
-- Name: prep_history(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prep_history(_day date DEFAULT NULL::date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_today date := public.business_day();
  v_day date := COALESCE(_day, public.business_day() + 1);
  v_from date;
  v_to date;
  v_start timestamptz;
  v_end timestamptz;
  v_recent timestamptz;
  v_items jsonb;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read analytics' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_day > v_today + 7 OR v_day < v_today - 400 THEN
    RAISE EXCEPTION 'Forecast day out of range';
  END IF;

  v_from := v_day - 70;
  -- Only complete trading days are history.
  v_to := LEAST(v_day - 7, v_today - 1);
  SELECT starts_at INTO v_start FROM public.business_day_range(LEAST(v_from, v_today - 28));
  SELECT ends_at INTO v_end FROM public.business_day_range(GREATEST(v_to, v_today - 1));
  SELECT starts_at INTO v_recent FROM public.business_day_range(v_today - 28);

  WITH weeks AS (
    SELECT k, v_day - 7 * k AS d FROM generate_series(1, 10) k
  ),
  parts(dp, ord) AS (
    VALUES ('morning', 1), ('lunch', 2), ('afternoon', 3), ('evening', 4), ('late', 5)
  ),
  avail AS (
    SELECT a.item_id AS a_item, a.day AS a_day FROM public.analytics_item_days(v_from, v_to) a
  ),
  sold AS (
    SELECT oi.menu_item_id AS s_item,
           public.business_day(co.created_at) AS s_day,
           public.daypart_of(co.created_at) AS s_part,
           sum(oi.quantity)::numeric AS s_units
      FROM public.order_items oi
      JOIN public.completed_orders co ON co.id = oi.order_id
     WHERE co.created_at >= v_start AND co.created_at < v_end
       AND oi.venue_id = v_venue
     GROUP BY 1, 2, 3
  ),
  items AS (
    SELECT mi.id, mi.name, mi.is_available, mi.subcategory_id, s.name AS subcategory,
           m.unit_cm, m.unit_cost, m.cost_estimated
      FROM public.menu_items mi
      JOIN public.menu_unit_margins() m ON m.item_id = mi.id
      LEFT JOIN public.subcategories s ON s.id = mi.subcategory_id
     WHERE mi.venue_id = v_venue
       AND EXISTS (SELECT 1 FROM sold WHERE sold.s_item = mi.id)
  ),
  cells AS (
    SELECT i.id, p.dp, p.ord, w.k,
           CASE WHEN a.a_item IS NOT NULL THEN COALESCE(s.s_units, 0) END AS v
      FROM items i
      CROSS JOIN parts p
      CROSS JOIN weeks w
      LEFT JOIN avail a ON a.a_item = i.id AND a.a_day = w.d AND w.d <= v_to
      LEFT JOIN sold s ON s.s_item = i.id AND s.s_day = w.d AND s.s_part = p.dp
  ),
  series AS (
    SELECT id, jsonb_object_agg(dp, arr ORDER BY ord) AS s
      FROM (SELECT id, dp, ord, jsonb_agg(v ORDER BY k) AS arr FROM cells GROUP BY id, dp, ord) x
     GROUP BY id
  ),
  last28 AS (
    SELECT i.id, jsonb_object_agg(p.dp, COALESCE(t.units, 0) ORDER BY p.ord) AS l
      FROM items i
      CROSS JOIN parts p
      LEFT JOIN (
        SELECT s_item, s_part, sum(s_units) AS units
          FROM sold
         WHERE s_day >= v_today - 28 AND s_day <= v_today - 1
         GROUP BY 1, 2
      ) t ON t.s_item = i.id AND t.s_part = p.dp
     GROUP BY i.id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'item_id', i.id,
           'name', i.name,
           'is_available', i.is_available,
           'subcategory_id', i.subcategory_id,
           'subcategory', i.subcategory,
           'unit_cm', i.unit_cm,
           'unit_cost', i.unit_cost,
           'cost_estimated', i.cost_estimated,
           'series', sr.s,
           'last28', l.l)
         ORDER BY i.name, i.id), '[]'::jsonb)
    INTO v_items
    FROM items i
    JOIN series sr ON sr.id = i.id
    JOIN last28 l ON l.id = i.id;

  RETURN jsonb_build_object(
    'day', v_day,
    'weekday', to_char(v_day, 'FMDay'),
    'weeks', (SELECT jsonb_agg(d ORDER BY k) FROM (SELECT k, v_day - 7 * k AS d FROM generate_series(1, 10) k) w),
    'items', v_items);
END;
$$;


--
-- Name: price_order_lines(jsonb, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.price_order_lines(_items jsonb, _at timestamp with time zone DEFAULT now()) RETURNS TABLE(line_no integer, menu_item_id uuid, quantity integer, notes text, unit_price numeric, regular_unit_price numeric, components jsonb)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_line jsonb;
  v_idx bigint;
  v_mi public.menu_items;
  v_ci public.menu_items;
  v_slot public.menu_combo_slots;
  v_choices jsonb;
  v_choice_item text;
  v_opt_item uuid;
  v_surcharge numeric;
  v_extra numeric;
  v_unit numeric;
  v_components jsonb;
  v_changed jsonb := '[]'::jsonb;
BEGIN
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' THEN
    RAISE EXCEPTION 'Order items must be an array';
  END IF;

  FOR v_line, v_idx IN SELECT value, ordinality FROM jsonb_array_elements(_items) WITH ORDINALITY LOOP
    SELECT * INTO v_mi FROM public.menu_items mi WHERE mi.id = (v_line->>'menu_item_id')::uuid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Unavailable: %', 'Unknown item'
        USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(v_line->>'menu_item_id')::text;
    END IF;

    v_choices := CASE WHEN jsonb_typeof(v_line->'choices') = 'array' THEN v_line->'choices' ELSE '[]'::jsonb END;
    v_extra := 0;
    v_components := NULL;

    IF EXISTS (SELECT 1 FROM public.menu_combo_slots s WHERE s.combo_item_id = v_mi.id) THEN
      -- Every choice names a slot of THIS combo, and no slot twice.
      IF EXISTS (
           SELECT 1 FROM jsonb_array_elements(v_choices) c
            WHERE NOT EXISTS (SELECT 1 FROM public.menu_combo_slots s
                               WHERE s.combo_item_id = v_mi.id AND s.id::text = lower(c->>'slot_id')))
         OR (SELECT count(*) FROM jsonb_array_elements(v_choices))
            <> (SELECT count(DISTINCT lower(c->>'slot_id')) FROM jsonb_array_elements(v_choices) c)
      THEN
        RAISE EXCEPTION 'Invalid combo choice: %', v_mi.name
          USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(v_mi.id)::text;
      END IF;

      v_components := '[]'::jsonb;
      FOR v_slot IN SELECT * FROM public.menu_combo_slots s WHERE s.combo_item_id = v_mi.id ORDER BY s.sort_order, s.id LOOP
        v_choice_item := (SELECT lower(c->>'item_id') FROM jsonb_array_elements(v_choices) c
                           WHERE lower(c->>'slot_id') = v_slot.id::text LIMIT 1);
        v_opt_item := NULL;
        IF v_choice_item IS NOT NULL THEN
          SELECT o.item_id, o.surcharge INTO v_opt_item, v_surcharge
            FROM public.menu_combo_options o
           WHERE o.slot_id = v_slot.id AND o.item_id::text = v_choice_item;
        ELSIF (SELECT count(*) FROM public.menu_combo_options o WHERE o.slot_id = v_slot.id) = 1 THEN
          -- Included, not chosen.
          SELECT o.item_id, o.surcharge INTO v_opt_item, v_surcharge
            FROM public.menu_combo_options o WHERE o.slot_id = v_slot.id;
        END IF;
        IF v_opt_item IS NULL THEN
          RAISE EXCEPTION 'Invalid combo choice: % (%)', v_mi.name, v_slot.label
            USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(v_mi.id)::text;
        END IF;

        SELECT * INTO v_ci FROM public.menu_items mi WHERE mi.id = v_opt_item;
        IF NOT public.menu_item_orderable(v_ci) THEN
          RAISE EXCEPTION 'Unavailable: % (%)', v_ci.name, v_mi.name
            USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(v_mi.id)::text;
        END IF;

        v_extra := v_extra + COALESCE(v_surcharge, 0);
        v_components := v_components || jsonb_build_array(jsonb_build_object(
          'slot_label', v_slot.label,
          'item_id', v_ci.id,
          'name', v_ci.name,
          'name_bs', v_ci.name_bs,
          'name_ar', v_ci.name_ar,
          'station', v_ci.station
        ));
      END LOOP;
    ELSIF jsonb_array_length(v_choices) > 0 THEN
      -- Choices for something that is not (or no longer) a combo: the cart is
      -- stale, and silently dropping them would lose the guest's drink.
      RAISE EXCEPTION 'Invalid combo choice: %', v_mi.name
        USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(v_mi.id)::text;
    END IF;

    v_unit := round(public.menu_item_unit_price(v_mi, _at) + v_extra, 2);

    IF jsonb_typeof(v_line->'unit_price_seen') = 'number'
       AND abs((v_line->>'unit_price_seen')::numeric - v_unit) > 0.005 THEN
      v_changed := v_changed || jsonb_build_array(jsonb_build_object(
        'line', v_idx - 1, 'menu_item_id', v_mi.id, 'unit_price', v_unit,
        'regular_unit_price', round(v_mi.price + v_extra, 2)));
    END IF;

    line_no := v_idx::int;
    menu_item_id := v_mi.id;
    quantity := LEAST(GREATEST(COALESCE((v_line->>'quantity')::int, 1), 1), 10);
    notes := nullif(left(btrim(COALESCE(v_line->>'notes', '')), 500), '');
    unit_price := v_unit;
    regular_unit_price := round(v_mi.price + v_extra, 2);
    components := v_components;
    RETURN NEXT;
  END LOOP;

  IF jsonb_array_length(v_changed) > 0 THEN
    RAISE EXCEPTION 'Prices changed'
      USING DETAIL = v_changed::text,
            HINT = 'Show the guest the new prices before they send again.';
  END IF;
END;
$$;


--
-- Name: printer_health(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.printer_health() RETURNS TABLE(id uuid, name text, station text, protocol text, enabled boolean, online boolean, last_seen_at timestamp with time zone, last_status text, last_error text, waiting integer)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can see printer health' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT p.id, p.name, p.station, p.protocol, p.enabled,
         COALESCE(p.enabled AND p.last_seen_at > now() - interval '60 seconds', false) AS online,
         p.last_seen_at, p.last_status, p.last_error,
         (SELECT count(*)::int
            FROM public.cloud_print_candidates(public.printer_ticket_types(p.station)) c
           WHERE c.venue_id = p.venue_id) AS waiting
    FROM public.printers p
   WHERE p.venue_id = v_venue
   ORDER BY p.created_at;
END;
$$;


--
-- Name: printer_ticket_types(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.printer_ticket_types(_station text) RETURNS text[]
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE _station WHEN 'bar' THEN ARRAY['bar'] WHEN 'kitchen' THEN ARRAY['kitchen']
                       ELSE ARRAY['kitchen', 'bar'] END;
$$;


--
-- Name: prune_analytics_events(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prune_analytics_events(_days integer DEFAULT 400) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_days int := GREATEST(120, COALESCE(_days, 400));
  v_rows int := 0;
BEGIN
  IF NOT public.is_owner_or_scheduler() THEN
    RAISE EXCEPTION '%', CASE WHEN public.is_trusted_caller()
      THEN 'Only the owner can prune analytics: it removes both restaurants'' history'
      ELSE 'Only staff can prune analytics' END
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  DELETE FROM public.analytics_events
   WHERE occurred_at < now() - make_interval(days => v_days);

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;


--
-- Name: prune_recommendation_decisions(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prune_recommendation_decisions(_days integer DEFAULT 400) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_days int := GREATEST(120, COALESCE(_days, 400));
  v_rows int := 0;
BEGIN
  IF NOT public.is_owner_or_scheduler() THEN
    RAISE EXCEPTION '%', CASE WHEN public.is_trusted_caller()
      THEN 'Only the owner can prune decisions: it removes both restaurants'' history'
      ELSE 'Only staff can prune decisions' END
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Never remove a decision that a completed sale points at; the join from
  -- revenue back to the decision is the whole value of the ledger.
  DELETE FROM public.recommendation_decisions d
   WHERE d.created_at < now() - make_interval(days => v_days)
     AND NOT EXISTS (SELECT 1 FROM public.suggestion_conversions sc WHERE sc.decision_id = d.id);

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;


--
-- Name: rank_recommendations(uuid[], text, text, integer, uuid, text[], integer[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rank_recommendations(_cart_item_ids uuid[] DEFAULT '{}'::uuid[], _placement text DEFAULT 'cart'::text, _language text DEFAULT 'en'::text, _limit integer DEFAULT 4, _session_id uuid DEFAULT NULL::uuid, _exclude_allergens text[] DEFAULT '{}'::text[], _cart_quantities integer[] DEFAULT NULL::integer[]) RETURNS TABLE(id uuid, name text, name_bs text, name_ar text, price numeric, image_url text, dietary_tags text[], recommendation_type text, reason text, source_item_id uuid, suggested_quantity integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  -- house pairing source: resolved inside reco_rank_scored (20261031120000_reco_quality.sql)
  SELECT r.id, r.name, r.name_bs, r.name_ar, r.price, r.image_url, r.dietary_tags,
         r.recommendation_type, r.reason, r.source_item_id, r.suggested_quantity
    FROM public.reco_rank_scored(_cart_item_ids, _placement, _language,
                                 LEAST(GREATEST(COALESCE(_limit, 4), 1), 8),
                                 _session_id, _exclude_allergens, _cart_quantities) r
   ORDER BY r.ord;
$$;


--
-- Name: rebuild_reco_learning(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rebuild_reco_learning(_days integer DEFAULT 365) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_days int := LEAST(GREATEST(COALESCE(_days, 365), 30), 730);
  v_visits int;
  v_pairs int;
BEGIN
  IF NOT (public.is_owner_or_scheduler()
          OR (COALESCE(current_setting('tirumi.paced_refresh', true), '') = 'on'
              AND public.is_trusted_caller())) THEN
    RAISE EXCEPTION '%', CASE WHEN public.is_trusted_caller()
      THEN 'Only the owner can rebuild what the suggestions learned: it spans both restaurants'
      ELSE 'Only staff can refresh menu intelligence' END
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('tirumi.reco_learning'));

  DROP TABLE IF EXISTS pg_temp._rl_vi;
  CREATE TEMP TABLE _rl_vi ON COMMIT DROP AS
    WITH lines AS (
      SELECT COALESCE(o.table_session_id, o.id) AS visit, ov.venue_id AS venue, o.created_at, oi.menu_item_id AS item_id
        FROM public.completed_orders o
        JOIN public.orders ov ON ov.id = o.id
        JOIN public.order_items oi ON oi.order_id = o.id
       WHERE o.created_at > now() - make_interval(days => v_days)
         AND NOT EXISTS (
               SELECT 1 FROM public.suggestion_conversions sc
                WHERE sc.order_id = o.id AND sc.recommended_item_id = oi.menu_item_id)
    ),
    visits AS (
      SELECT visit, min(created_at) AS started, max(created_at) AS last_at FROM lines GROUP BY visit
    )
    SELECT DISTINCT l.visit, l.venue, v.started, v.last_at, l.item_id,
           mi.subcategory_id::text AS sub,
           public.reco_kind(mi.name, sub.name, mi.meal_role, mi.station) AS kind,
           public.basket_weight(v.started, now(), 45) AS w
      FROM lines l
      JOIN visits v ON v.visit = l.visit
      JOIN public.menu_items mi ON mi.id = l.item_id
      LEFT JOIN public.subcategories sub ON sub.id = mi.subcategory_id;

  DELETE FROM public.reco_learning;

  INSERT INTO public.reco_learning(venue_id, ctx_level, ctx_key, item_id, tables, w, w_at, last_at)
  SELECT k.venue, k.lvl, k.key, k.item_id, count(*)::int, round(sum(k.w), 6), now(), max(k.last_at)
    FROM (
      SELECT visit, venue, w, last_at, 'all'::text AS lvl, '*'::text AS key, NULL::uuid AS item_id FROM _rl_vi
      UNION
      SELECT visit, venue, w, last_at, 'item', item_id::text, NULL::uuid FROM _rl_vi
      UNION
      SELECT visit, venue, w, last_at, 'section', sub, NULL::uuid FROM _rl_vi WHERE sub IS NOT NULL
      UNION
      SELECT visit, venue, w, last_at, 'kind', kind, NULL::uuid FROM _rl_vi
      UNION
      SELECT a.visit, a.venue, a.w, a.last_at, 'item', a.item_id::text, b.item_id
        FROM _rl_vi a JOIN _rl_vi b ON b.visit = a.visit AND b.item_id <> a.item_id
      UNION
      SELECT a.visit, a.venue, a.w, a.last_at, 'section', a.sub, b.item_id
        FROM _rl_vi a JOIN _rl_vi b ON b.visit = a.visit AND b.item_id <> a.item_id
       WHERE a.sub IS NOT NULL AND b.sub IS DISTINCT FROM a.sub
      UNION
      SELECT a.visit, a.venue, a.w, a.last_at, 'kind', a.kind, b.item_id
        FROM _rl_vi a JOIN _rl_vi b ON b.visit = a.visit AND b.item_id <> a.item_id
       WHERE b.kind <> a.kind
    ) k
   GROUP BY k.venue, k.lvl, k.key, k.item_id;

  GET DIAGNOSTICS v_pairs = ROW_COUNT;

  -- The learner's memory of today's visits, consistent with the counters.
  DELETE FROM public.reco_learned_visits;
  INSERT INTO public.reco_learned_visits(visit_id, item_id)
  SELECT DISTINCT visit, item_id FROM _rl_vi WHERE started > now() - interval '24 hours';

  SELECT count(DISTINCT visit) INTO v_visits FROM _rl_vi;

  RETURN jsonb_build_object('visits', v_visits, 'counters', v_pairs);
END;
$$;


--
-- Name: reclassify_meal_roles(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reclassify_meal_roles() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_counts jsonb;
BEGIN
  WITH classified AS (
    SELECT m.id,
           m.meal_role AS current_role,
           d.default_role,
           d.is_drink_subcategory,
           lower(btrim(s.name)) IN ('iced coffee', 'iced tea', 'frappe') AS iced_subcategory,
           m.name ~* '(\miced?\M|\mcold\M|frapp)' AS says_cold,
           m.name ~* '\mhot\M' AS says_hot
      FROM public.menu_items m
      JOIN public.subcategories s ON s.id = m.subcategory_id
      CROSS JOIN LATERAL (
        SELECT CASE lower(btrim(s.name))
                 WHEN 'breakfast' THEN 'main'
                 WHEN 'risotto' THEN 'main'
                 WHEN 'sliders' THEN 'main'
                 WHEN 'burgers' THEN 'main'
                 WHEN 'pasta' THEN 'main'
                 WHEN 'kids menu' THEN 'main'
                 WHEN 'kids' THEN 'main'
                 WHEN 'salads' THEN 'starter'
                 WHEN 'soups' THEN 'starter'
                 WHEN 'appetizer' THEN 'starter'
                 WHEN 'appetizers' THEN 'starter'
                 WHEN 'fries' THEN 'side'
                 WHEN 'desserts' THEN 'dessert'
                 WHEN 'coffee' THEN 'hot_drink'
                 WHEN 'filter coffee' THEN 'hot_drink'
                 WHEN 'hot drinks' THEN 'hot_drink'
                 WHEN 'tea' THEN 'hot_drink'
                 WHEN 'iced coffee' THEN 'cold_drink'
                 WHEN 'iced tea' THEN 'cold_drink'
                 WHEN 'fresh juice' THEN 'cold_drink'
                 WHEN 'mojito' THEN 'cold_drink'
                 WHEN 'frappe' THEN 'cold_drink'
                 WHEN 'lemonade' THEN 'cold_drink'
                 WHEN 'other' THEN 'cold_drink'
                 WHEN 'special drinks' THEN 'cold_drink'
               END::public.meal_role AS default_role,
               lower(btrim(s.name)) IN (
                 'coffee', 'filter coffee', 'hot drinks', 'tea', 'iced coffee', 'iced tea',
                 'fresh juice', 'mojito', 'frappe', 'lemonade', 'other', 'special drinks'
               ) AS is_drink_subcategory
      ) d
     WHERE d.default_role IS NOT NULL
  ),
  targeted AS (
    SELECT c.id,
           CASE
             WHEN NOT c.is_drink_subcategory THEN
               CASE
                 WHEN c.current_role IS NULL THEN c.default_role
                 -- A drink role on a dish is the classifier's mistake, not a choice.
                 WHEN c.current_role IN ('hot_drink', 'cold_drink') THEN c.default_role
               END
             -- Drinks: the name decides temperature when it says so.
             WHEN c.current_role IS NULL THEN
               CASE WHEN c.says_cold THEN 'cold_drink'::public.meal_role
                    WHEN c.says_hot THEN 'hot_drink'::public.meal_role
                    ELSE c.default_role END
             WHEN c.current_role = 'hot_drink' AND (c.says_cold OR (c.iced_subcategory AND NOT c.says_hot))
               THEN 'cold_drink'::public.meal_role
             WHEN c.current_role = 'cold_drink' AND c.says_hot AND NOT c.says_cold
               THEN 'hot_drink'::public.meal_role
           END AS new_role
      FROM classified c
  ),
  changed AS (
    UPDATE public.menu_items m
       SET meal_role = t.new_role, updated_at = now()
      FROM targeted t
     WHERE m.id = t.id
       AND t.new_role IS NOT NULL
       AND m.meal_role IS DISTINCT FROM t.new_role
    RETURNING t.new_role
  )
  SELECT COALESCE(jsonb_object_agg(new_role, n), '{}'::jsonb) INTO v_counts
    FROM (SELECT new_role::text, count(*) AS n FROM changed GROUP BY new_role) x;

  RETURN v_counts;
END;
$$;


--
-- Name: reco_decayed(numeric, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_decayed(_w numeric, _w_at timestamp with time zone, _at timestamp with time zone) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT COALESCE(_w, 0) * power(0.5::numeric,
           GREATEST(EXTRACT(EPOCH FROM (_at - _w_at)), 0)::numeric / (86400.0 * 45));
$$;


--
-- Name: reco_funnel(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_funnel(_days integer DEFAULT 28) RETURNS TABLE(placement text, week_start date, decisions bigint, with_suggestion bigint, seen bigint, tapped bigint, paid bigint, paid_km numeric, km_per_1000_seen numeric)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_since timestamptz := public.analytics_window_start(LEAST(GREATEST(COALESCE(_days, 28), 1), 180));
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH d AS (
    SELECT rd.id AS d_id, rd.placement AS d_placement, rd.chosen_item_id AS d_chosen, rd.created_at AS d_at,
           rd.candidates AS d_candidates
      FROM public.recommendation_decisions rd
     WHERE rd.created_at >= v_since
       -- A decision is its table's restaurant's; one with no table, its dish's.
       AND COALESCE((SELECT s.venue_id FROM public.table_sessions s WHERE s.id = rd.session_id),
                    (SELECT mi.venue_id FROM public.menu_items mi WHERE mi.id = rd.chosen_item_id),
                    public.default_venue()) = v_venue
  ),
  sightings AS (
    SELECT DISTINCT i.decision_id AS s_id
      FROM public.recommendation_impressions i
      JOIN d ON d.d_id = i.decision_id
  ),
  taps AS (
    -- A tap belongs to a decision only when it carries the decision's id AND
    -- is on the dish that decision chose. The guest app sends the id only in
    -- that case (CartSuggestion); requiring the dish as well keeps older
    -- clients, which sent the id with any card, from crediting a decision
    -- with a tap on something it did not pick. Taps on other cards have no
    -- session on them (analytics is per phone visit, not per table), so they
    -- cannot be tied to a decision honestly and are not counted here.
    SELECT DISTINCT d.d_id AS t_id
      FROM public.analytics_events e
      JOIN d ON d.d_id = public.analytics_uuid(e.props->>'decision_id')
     WHERE e.event = 'suggestion_accepted'
       AND e.occurred_at >= v_since - interval '1 day'
       AND (public.analytics_uuid(e.props->>'item_id') IS NULL
            OR public.analytics_uuid(e.props->>'item_id') = d.d_chosen)
  ),
  conv AS (
    SELECT sc.decision_id AS c_id, sum(sc.line_total) AS c_km
      FROM public.suggestion_conversions sc
      JOIN public.completed_orders co ON co.id = sc.order_id
      JOIN public.orders ov ON ov.id = sc.order_id AND ov.venue_id = v_venue
      JOIN d ON d.d_id = sc.decision_id
     WHERE sc.recommended_item_id = d.d_chosen
        OR d.d_candidates @> jsonb_build_array(jsonb_build_object('item_id', sc.recommended_item_id))
     GROUP BY sc.decision_id
  ),
  flagged AS (
    SELECT d.*,
           c.c_id IS NOT NULL AS is_paid,
           COALESCE(c.c_km, 0) AS km,
           (t.t_id IS NOT NULL OR c.c_id IS NOT NULL) AS is_tapped,
           (s.s_id IS NOT NULL OR t.t_id IS NOT NULL OR c.c_id IS NOT NULL) AS is_seen
      FROM d
      LEFT JOIN sightings s ON s.s_id = d.d_id
      LEFT JOIN taps t ON t.t_id = d.d_id
      LEFT JOIN conv c ON c.c_id = d.d_id
  )
  SELECT f.d_placement,
         date_trunc('week', public.business_day(f.d_at)::timestamp)::date,
         count(*)::bigint,
         (count(*) FILTER (WHERE f.d_chosen IS NOT NULL OR f.is_seen))::bigint,
         (count(*) FILTER (WHERE f.is_seen))::bigint,
         (count(*) FILTER (WHERE f.is_tapped))::bigint,
         (count(*) FILTER (WHERE f.is_paid))::bigint,
         round(sum(f.km), 2),
         CASE WHEN count(*) FILTER (WHERE f.is_seen) > 0
              THEN round(1000 * sum(f.km) / count(*) FILTER (WHERE f.is_seen), 2) END
    FROM flagged f
   GROUP BY 1, 2
   ORDER BY 2 DESC, 1;
END;
$$;


--
-- Name: reco_holdout_comparison(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_holdout_comparison(_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_since timestamptz := now() - make_interval(days => GREATEST(COALESCE(_days, 30), 1));
  v_exp public.experiments;
  v_treated_n bigint; v_treated_mean numeric; v_treated_var numeric;
  v_held_n bigint;    v_held_mean numeric;    v_held_var numeric;
  v_stats jsonb; v_srm jsonb; v_power jsonb;
  v_status text;
  v_measured_days numeric;
  v_sessions_per_day numeric;
  v_projection numeric;
  v_guard jsonb;
  -- Adjusted comparison
  v_ta_n bigint; v_ta_y numeric; v_ta_x numeric; v_ta_vy numeric; v_ta_vx numeric; v_ta_c numeric;
  v_hb_n bigint; v_hb_y numeric; v_hb_x numeric; v_hb_vy numeric; v_hb_vx numeric; v_hb_c numeric;
  v_adj jsonb;
  v_adj_status text;
  v_vr numeric;
  -- Attach rates
  v_am_tn bigint; v_am_tx bigint; v_am_hn bigint; v_am_hx bigint;
  v_dr_tn bigint; v_dr_tx bigint; v_dr_hn bigint; v_dr_hx bigint;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- The most recent experiment that overlaps the window.
  SELECT * INTO v_exp FROM public.experiments
   WHERE venue_id = v_venue
     AND started_at <= now() AND (ended_at IS NULL OR ended_at > v_since)
   ORDER BY started_at DESC LIMIT 1;

  IF v_exp.id IS NULL THEN
    RETURN jsonb_build_object('status', 'not_running', 'days', _days);
  END IF;

  SELECT
    count(*) FILTER (WHERE a.arm = 'treatment'),
    avg(so.net_sales) FILTER (WHERE a.arm = 'treatment'),
    var_samp(so.net_sales) FILTER (WHERE a.arm = 'treatment'),
    count(*) FILTER (WHERE a.arm = 'holdout'),
    avg(so.net_sales) FILTER (WHERE a.arm = 'holdout'),
    var_samp(so.net_sales) FILTER (WHERE a.arm = 'holdout')
  INTO v_treated_n, v_treated_mean, v_treated_var, v_held_n, v_held_mean, v_held_var
  FROM public.session_outcomes so
  JOIN public.session_experiment_assignment a ON a.session_id = so.session_id
  JOIN public.table_sessions ts ON ts.id = so.session_id
  WHERE a.experiment_id = v_exp.id
    AND ts.venue_id = v_venue
    AND so.opened_at > v_since
    -- A table that never ordered says nothing about suggestions.
    AND so.orders > 0;

  v_stats := public.welch_interval(
    COALESCE(v_treated_mean, 0), COALESCE(v_treated_var, 0), COALESCE(v_treated_n, 0),
    COALESCE(v_held_mean, 0),    COALESCE(v_held_var, 0),    COALESCE(v_held_n, 0));

  /*
   * The adjusted comparison. One predicted spend per visit from what was
   * known before any suggestion could act:
   *   * the visit's cell — daypart and weekday/weekend of its business day —
   *     as a leave-one-out cell mean, shrunk to the overall mean;
   *   * covers and the first decision's cart value, by pooled least squares
   *     within cells (a missing value is the pooled mean, so it carries no
   *     information rather than wrong information).
   * Nothing here uses the arm, so the prediction is the same function in
   * both; θ then rescales it per ancova_interval.
   */
  WITH visits AS (
    SELECT a.arm,
           so.net_sales::numeric AS y,
           so.covers::numeric AS covers,
           public.daypart_of(so.opened_at)
             || CASE WHEN EXTRACT(ISODOW FROM public.business_day(so.opened_at)) >= 6
                     THEN ':weekend' ELSE ':weekday' END AS cell,
           (SELECT d.cart_value FROM public.recommendation_decisions d
             WHERE d.session_id = so.session_id
             ORDER BY d.created_at, d.id LIMIT 1)::numeric AS first_cart
      FROM public.session_outcomes so
      JOIN public.session_experiment_assignment a ON a.session_id = so.session_id
      JOIN public.table_sessions ts ON ts.id = so.session_id
     WHERE a.experiment_id = v_exp.id
       AND ts.venue_id = v_venue
       AND so.opened_at > v_since
       AND so.orders > 0
  ),
  filled AS (
    SELECT v.arm, v.y, v.cell,
           COALESCE(v.covers, avg(v.covers) OVER (), 0) AS c,
           COALESCE(v.first_cart, avg(v.first_cart) OVER (), 0) AS f
      FROM visits v
  ),
  grand AS (SELECT avg(y) AS gy, avg(c) AS gc, avg(f) AS gf FROM filled),
  cells AS (
    SELECT cell, count(*) AS n, sum(y) AS sy, sum(c) AS sc, sum(f) AS sf
      FROM filled GROUP BY cell
  ),
  resid AS (
    SELECT fl.arm, fl.y,
           -- leave-one-out, shrunk with ten visits' worth of the overall mean
           (ce.sy - fl.y + 10 * g.gy) / (ce.n - 1 + 10) AS my,
           fl.y - (ce.sy - fl.y + 10 * g.gy) / (ce.n - 1 + 10) AS ry,
           fl.c - (ce.sc - fl.c + 10 * g.gc) / (ce.n - 1 + 10) AS rc,
           fl.f - (ce.sf - fl.f + 10 * g.gf) / (ce.n - 1 + 10) AS rf
      FROM filled fl
      JOIN cells ce ON ce.cell = fl.cell
      CROSS JOIN grand g
  ),
  moments AS (
    SELECT sum(rf * rf) AS sff, sum(rc * rc) AS scc, sum(rf * rc) AS sfc,
           sum(rf * ry) AS sfy, sum(rc * ry) AS scy
      FROM resid
  ),
  coef AS (
    SELECT CASE
             WHEN sff > 0 AND scc > 0 AND sff * scc - sfc * sfc > 1e-9 * sff * scc
               THEN (scc * sfy - sfc * scy) / (sff * scc - sfc * sfc)
             WHEN sff > 0 THEN sfy / sff
             ELSE 0 END AS bf,
           CASE
             WHEN sff > 0 AND scc > 0 AND sff * scc - sfc * sfc > 1e-9 * sff * scc
               THEN (sff * scy - sfc * sfy) / (sff * scc - sfc * sfc)
             WHEN COALESCE(sff, 0) = 0 AND scc > 0 THEN scy / scc
             ELSE 0 END AS bc
      FROM moments
  ),
  predicted AS (
    SELECT r.arm, r.y, r.my + COALESCE(k.bf, 0) * r.rf + COALESCE(k.bc, 0) * r.rc AS x
      FROM resid r CROSS JOIN coef k
  )
  SELECT
    count(*) FILTER (WHERE arm = 'treatment'),
    avg(y) FILTER (WHERE arm = 'treatment'), avg(x) FILTER (WHERE arm = 'treatment'),
    var_samp(y) FILTER (WHERE arm = 'treatment'), var_samp(x) FILTER (WHERE arm = 'treatment'),
    covar_samp(x, y) FILTER (WHERE arm = 'treatment'),
    count(*) FILTER (WHERE arm = 'holdout'),
    avg(y) FILTER (WHERE arm = 'holdout'), avg(x) FILTER (WHERE arm = 'holdout'),
    var_samp(y) FILTER (WHERE arm = 'holdout'), var_samp(x) FILTER (WHERE arm = 'holdout'),
    covar_samp(x, y) FILTER (WHERE arm = 'holdout')
  INTO v_ta_n, v_ta_y, v_ta_x, v_ta_vy, v_ta_vx, v_ta_c,
       v_hb_n, v_hb_y, v_hb_x, v_hb_vy, v_hb_vx, v_hb_c
  FROM predicted;

  v_adj := public.ancova_interval(
    COALESCE(v_ta_n, 0), COALESCE(v_ta_y, 0), COALESCE(v_ta_x, 0),
    COALESCE(v_ta_vy, 0), COALESCE(v_ta_vx, 0), COALESCE(v_ta_c, 0),
    COALESCE(v_hb_n, 0), COALESCE(v_hb_y, 0), COALESCE(v_hb_x, 0),
    COALESCE(v_hb_vy, 0), COALESCE(v_hb_vx, 0), COALESCE(v_hb_c, 0));

  -- Attach: after the meal (dessert or hot drink once a main was served).
  WITH v AS (
    SELECT a.arm, so.session_id
      FROM public.session_outcomes so
      JOIN public.session_experiment_assignment a ON a.session_id = so.session_id
      JOIN public.table_sessions ts ON ts.id = so.session_id
     WHERE a.experiment_id = v_exp.id AND ts.venue_id = v_venue
       AND so.opened_at > v_since AND so.orders > 0
  ),
  lines AS (
    SELECT co.table_session_id AS session_id, co.id AS order_id, co.created_at,
           oi.served_at, mi.meal_role, mi.station
      FROM public.completed_orders co
      JOIN public.order_items oi ON oi.order_id = co.id
      JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     WHERE co.table_session_id IN (SELECT session_id FROM v)
  ),
  served_main AS (
    SELECT session_id, min(served_at) AS at
      FROM lines WHERE meal_role = 'main' AND served_at IS NOT NULL
     GROUP BY session_id
  ),
  flagged AS (
    SELECT v.arm,
           EXISTS (SELECT 1 FROM lines l
                    WHERE l.session_id = sm.session_id
                      AND l.meal_role IN ('dessert', 'hot_drink')
                      AND l.created_at > sm.at) AS attached
      FROM served_main sm JOIN v ON v.session_id = sm.session_id
  )
  SELECT count(*) FILTER (WHERE arm = 'treatment'),
         count(*) FILTER (WHERE arm = 'treatment' AND attached),
         count(*) FILTER (WHERE arm = 'holdout'),
         count(*) FILTER (WHERE arm = 'holdout' AND attached)
    INTO v_am_tn, v_am_tx, v_am_hn, v_am_hx
    FROM flagged;

  -- Attach: a drink in the first round that had a main.
  WITH v AS (
    SELECT a.arm, so.session_id
      FROM public.session_outcomes so
      JOIN public.session_experiment_assignment a ON a.session_id = so.session_id
      JOIN public.table_sessions ts ON ts.id = so.session_id
     WHERE a.experiment_id = v_exp.id AND ts.venue_id = v_venue
       AND so.opened_at > v_since AND so.orders > 0
  ),
  lines AS (
    SELECT co.table_session_id AS session_id, co.id AS order_id, co.created_at,
           mi.meal_role, mi.station
      FROM public.completed_orders co
      JOIN public.order_items oi ON oi.order_id = co.id
      JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     WHERE co.table_session_id IN (SELECT session_id FROM v)
  ),
  first_main_round AS (
    SELECT DISTINCT ON (session_id) session_id, order_id
      FROM lines WHERE meal_role = 'main'
     ORDER BY session_id, created_at, order_id
  ),
  flagged AS (
    SELECT v.arm,
           EXISTS (SELECT 1 FROM lines l
                    WHERE l.order_id = fm.order_id
                      AND (public.role_is_drink(l.meal_role)
                           OR (l.meal_role IS NULL AND l.station = 'bar'))) AS attached
      FROM first_main_round fm JOIN v ON v.session_id = fm.session_id
  )
  SELECT count(*) FILTER (WHERE arm = 'treatment'),
         count(*) FILTER (WHERE arm = 'treatment' AND attached),
         count(*) FILTER (WHERE arm = 'holdout'),
         count(*) FILTER (WHERE arm = 'holdout' AND attached)
    INTO v_dr_tn, v_dr_tx, v_dr_hn, v_dr_hx
    FROM flagged;

  v_srm := public.experiment_srm(v_exp.id);
  v_power := public.experiment_power(v_exp.id, 5);

  SELECT jsonb_build_object(
    'rating_treatment',  round(avg(so.avg_rating) FILTER (WHERE a.arm = 'treatment'), 2),
    'rating_holdout',    round(avg(so.avg_rating) FILTER (WHERE a.arm = 'holdout'), 2),
    'minutes_treatment', round(avg(so.avg_minutes_to_served) FILTER (WHERE a.arm = 'treatment'), 1),
    'minutes_holdout',   round(avg(so.avg_minutes_to_served) FILTER (WHERE a.arm = 'holdout'), 1))
    INTO v_guard
    FROM public.session_outcomes so
    JOIN public.session_experiment_assignment a ON a.session_id = so.session_id
    JOIN public.table_sessions ts ON ts.id = so.session_id
   WHERE a.experiment_id = v_exp.id AND ts.venue_id = v_venue
     AND so.opened_at > v_since;

  v_status := CASE
    -- Health first. A broken split makes the effect estimate meaningless, so
    -- it is suppressed rather than shown with a warning nobody reads.
    WHEN (v_srm ->> 'checked')::boolean AND NOT (v_srm ->> 'healthy')::boolean THEN 'invalid_srm'
    WHEN COALESCE(v_held_n, 0) < 30 OR COALESCE(v_treated_n, 0) < 30 THEN 'too_early'
    WHEN NOT (v_stats ->> 'significant')::boolean THEN 'no_measurable_effect'
    WHEN (v_stats ->> 'difference')::numeric > 0 THEN 'positive'
    ELSE 'negative'
  END;

  v_adj_status := CASE
    WHEN v_status IN ('invalid_srm', 'too_early') THEN v_status
    WHEN NOT COALESCE((v_adj ->> 'significant')::boolean, false) THEN 'no_measurable_effect'
    WHEN (v_adj ->> 'difference')::numeric > 0 THEN 'positive'
    ELSE 'negative'
  END;

  v_vr := LEAST(GREATEST(COALESCE((v_adj ->> 'variance_reduction_pct')::numeric, 0), 0), 99) / 100;

  -- Days of the window during which this experiment was collecting.
  v_measured_days := GREATEST(
    EXTRACT(EPOCH FROM (LEAST(now(), COALESCE(v_exp.ended_at, now()))
                        - GREATEST(v_since, v_exp.started_at))) / 86400.0,
    1);
  v_sessions_per_day :=
    (COALESCE(v_treated_n, 0) + COALESCE(v_held_n, 0))::numeric / v_measured_days;
  -- Conservative: the low end of the interval, never the point estimate.
  v_projection := CASE WHEN v_status = 'positive'
    THEN round((v_stats ->> 'ci_low')::numeric * v_sessions_per_day * 30, 0) ELSE NULL END;

  RETURN jsonb_build_object(
    'days', _days,
    'measured_days', round(v_measured_days, 1),
    'status', v_status,
    'experiment', jsonb_build_object(
      'id', v_exp.id, 'name', v_exp.name,
      'policy_version', v_exp.policy_version,
      'started_at', v_exp.started_at, 'ended_at', v_exp.ended_at),
    'holdout_pct', v_exp.holdout_pct,
    'unit', 'table_session',
    'measure', 'net_sales_excl_tips_and_refunds',
    'with_suggestions', jsonb_build_object(
      'sessions', COALESCE(v_treated_n, 0),
      'avg_net_sales', COALESCE(round(v_treated_mean, 2), 0)),
    'holdout', jsonb_build_object(
      'sessions', COALESCE(v_held_n, 0),
      'avg_net_sales', COALESCE(round(v_held_mean, 2), 0)),
    'difference', v_stats -> 'difference',
    'ci_low', v_stats -> 'ci_low',
    'ci_high', v_stats -> 'ci_high',
    'significant', v_stats -> 'significant',
    'conservative_monthly_value', v_projection,
    'srm', v_srm,
    'power', v_power,
    'guardrails', v_guard,
    'reliable', (v_stats ->> 'significant')::boolean,
    'adjusted', v_adj || jsonb_build_object(
      'status', v_adj_status,
      'method', 'ANCOVA (CUPED): covers, daypart, weekday/weekend, first cart value',
      'days_to_answer', CASE WHEN v_power ? 'days_to_answer'
        THEN ceil(((v_power -> 'days_to_answer' ->> 'days')::numeric) * (1 - v_vr)) END,
      'days_to_answer_at_50', CASE WHEN v_power ? 'days_to_answer_at_50'
        THEN ceil(((v_power -> 'days_to_answer_at_50' ->> 'days')::numeric) * (1 - v_vr)) END),
    'attach', jsonb_build_object(
      'after_meal', jsonb_build_object(
        'measure', 'visits with a main served that then ordered a dessert or hot drink')
        || public.two_proportion_interval(v_am_tx, v_am_tn, v_am_hx, v_am_hn),
      'drink_with_main', jsonb_build_object(
        'measure', 'visits whose first round with a main also had a drink')
        || public.two_proportion_interval(v_dr_tx, v_dr_tn, v_dr_hx, v_dr_hn))
  );
END;
$$;


--
-- Name: reco_keep_measuring(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_keep_measuring() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  -- The scheduler, the service role or the owner of both restaurants covers
  -- every restaurant; a manager only their own.
  v_scheduler boolean := COALESCE(public.is_owner_or_scheduler(), false);
  v record;
  v_exp public.experiments;
  v_policy text;
  v_action text;
  v_out jsonb := '{}'::jsonb;
BEGIN
  IF NOT v_scheduler AND NOT public.can_admin(public.current_venue()) THEN
    RAISE EXCEPTION 'Only a manager or the scheduler can start measuring' USING ERRCODE = 'insufficient_privilege';
  END IF;

  FOR v IN
    SELECT s.venue_id,
           COALESCE(s.reco_auto_holdout_pct, 0) AS pct,
           COALESCE(s.recommendations_enabled, true) AS enabled
      FROM public.restaurant_settings s
     WHERE s.venue_id IS NOT NULL
       AND (v_scheduler OR s.venue_id = public.current_venue())
     ORDER BY s.venue_id
  LOOP
    v_action := 'unchanged';
    v_policy := public.reco_policy_version_for(v.venue_id);

    SELECT * INTO v_exp FROM public.experiments
     WHERE ended_at IS NULL AND venue_id = v.venue_id LIMIT 1;

    -- An always-on check that no longer describes what runs is closed: a new
    -- policy, a new holdout, or measuring switched off.
    IF v_exp.id IS NOT NULL AND v_exp.auto
       AND (v_exp.policy_version <> v_policy OR v_exp.holdout_pct <> v.pct OR v.pct = 0 OR NOT v.enabled) THEN
      UPDATE public.experiments
         SET ended_at = now(),
             notes = COALESCE(notes || ' ', '') || '[closed: '
                     || CASE WHEN v_exp.policy_version <> v_policy THEN 'policy changed to ' || v_policy
                             WHEN v.pct = 0 OR NOT v.enabled THEN 'measuring switched off'
                             ELSE 'holdout changed to ' || v.pct || '%' END || ']'
       WHERE id = v_exp.id;
      v_exp := NULL;
      v_action := 'closed';
    END IF;

    IF v_exp.id IS NULL AND v.pct > 0 AND v.enabled THEN
      BEGIN
        INSERT INTO public.experiments(name, policy_version, holdout_pct, venue_id, auto, notes)
        VALUES ('Always-on check', v_policy, v.pct, v.venue_id, true,
                'Opened automatically: ' || v.pct || '% of tables see no suggestions, so what they earn is measured.')
        RETURNING * INTO v_exp;
        UPDATE public.restaurant_settings SET reco_holdout_pct = v.pct WHERE venue_id = v.venue_id;
        v_action := CASE WHEN v_action = 'closed' THEN 'restarted' ELSE 'started' END;
      EXCEPTION WHEN unique_violation THEN
        -- Someone else opened one a moment ago: theirs stands.
        v_action := 'unchanged';
      END;
    END IF;

    v_out := v_out || jsonb_build_object(v.venue_id::text, jsonb_build_object(
      'action', v_action, 'holdout_pct', v.pct, 'policy_version', v_policy));
  END LOOP;

  RETURN v_out;
END;
$$;


--
-- Name: reco_kind(text, text, public.meal_role, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_kind(_name text, _section text, _role public.meal_role, _station text DEFAULT NULL::text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE
    -- A combo already comes with its drink and fries.
    WHEN n ~ '\mcombo\M' THEN 'combo'
    WHEN s ~ '(kid|djec|dječ|dijete|child)' THEN 'kids'
    WHEN n ~ '(red bull|energy|nescaf)' THEN 'no_suggest'
    -- A breakfast for two is breakfast: coffee or juice with it, no cake after it.
    WHEN n ~ '(box set|for two|for 2|to share)' AND s <> 'breakfast' THEN 'sharing'
    WHEN n ~ '\mwater\M' THEN 'water'
    WHEN n ~ 'croissant' AND s <> 'breakfast' THEN 'pastry'
    WHEN n ~ 'affogato' THEN 'dessert'
    WHEN n ~ '(avocado|\mavo\M)' AND (r IN ('cold_drink', 'hot_drink') OR st = 'bar') THEN 'smoothie'
    WHEN s = 'breakfast' THEN 'breakfast'
    WHEN s IN ('burgers', 'sliders', 'sandwiches', 'wraps') THEN 'handheld'
    WHEN s IN ('pasta', 'risotto', 'mains') THEN 'plate'
    WHEN s ~ '^(appetizer|starter|antipast)' THEN 'appetizer'
    WHEN s ~ '(salad|insalat)' THEN 'salad'
    WHEN s ~ 'soup' THEN 'soup'
    -- An extra goes on a dish ("grilled chicken on any pasta"); it is not fries.
    WHEN s IN ('extras', 'dodaci') THEN 'extra'
    WHEN s = 'fries' THEN 'fries'
    WHEN s IN ('iced tea', 'lemonade', 'mojito') THEN 'refresher'
    WHEN s = 'frappe' THEN 'frappe'
    WHEN s = 'fresh juice' THEN 'juice'
    WHEN s ~ 'dessert' THEN 'dessert'
    WHEN s = 'special drinks' THEN CASE WHEN n ~ 'matcha' THEN 'iced_coffee' ELSE 'mocktail' END
    WHEN s = 'iced coffee' OR (n ~ '(\miced\M|cold brew|\mcold\M|frozen)' AND r IN ('cold_drink', 'hot_drink'))
      THEN 'iced_coffee'
    WHEN s IN ('coffee', 'filter coffee', 'hot drinks', 'tea', 'hot')
      THEN CASE WHEN r = 'cold_drink' THEN 'iced_coffee' ELSE 'hot' END
    WHEN s IN ('other', 'soft drinks', 'drinks', 'juices') THEN 'soft'
    WHEN r = 'main' THEN 'plate'
    WHEN r = 'starter' THEN 'appetizer'
    WHEN r = 'side' THEN 'fries'
    WHEN r = 'dessert' THEN 'dessert'
    WHEN r = 'hot_drink' THEN 'hot'
    WHEN r = 'cold_drink' THEN 'soft'
    WHEN st = 'bar' THEN 'soft'
    ELSE 'other_food'
  END
  FROM (SELECT lower(btrim(COALESCE(_name, ''))) AS n,
               lower(btrim(COALESCE(_section, ''))) AS s,
               COALESCE(_role::text, '') AS r,
               COALESCE(_station, '') AS st) x;
$$;


--
-- Name: reco_kind_family(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_kind_family(_kind text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE
    WHEN _kind = 'breakfast' THEN 'breakfast'
    WHEN _kind IN ('dessert', 'pastry') THEN 'sweet'
    WHEN _kind IN ('hot', 'iced_coffee', 'frappe', 'refresher', 'juice', 'smoothie', 'mocktail', 'soft', 'water', 'no_suggest')
      THEN 'drink'
    ELSE 'savoury'
  END;
$$;


--
-- Name: reco_kind_group(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_kind_group(_kind text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE
    WHEN _kind IN ('refresher', 'soft', 'mocktail', 'juice', 'smoothie', 'water', 'no_suggest') THEN 'cold_drink'
    WHEN _kind IN ('iced_coffee', 'frappe') THEN 'iced_coffee'
    WHEN _kind = 'hot' THEN 'hot_drink'
    WHEN _kind IN ('dessert', 'pastry') THEN 'sweet'
    WHEN _kind IN ('appetizer', 'soup') THEN 'starter'
    WHEN _kind IN ('handheld', 'plate', 'breakfast', 'kids', 'combo', 'sharing', 'other_food') THEN 'main'
    ELSE COALESCE(_kind, 'other')
  END;
$$;


--
-- Name: reco_learn_visit(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_learn_visit(_visit uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_items uuid[];
  v_known uuid[];
  v_started timestamptz;
  v_rows int := 0;
  v_venue uuid;
BEGIN
  IF _visit IS NULL THEN
    RETURN 0;
  END IF;
  IF NOT pg_try_advisory_xact_lock_shared(hashtext('tirumi.reco_learning')) THEN
    RETURN 0;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tirumi.reco_visit'), hashtext(_visit::text));

  SELECT array_agg(DISTINCT oi.menu_item_id), min(o.created_at)
    INTO v_items, v_started
    FROM public.completed_orders o
    JOIN public.order_items oi ON oi.order_id = o.id
   WHERE (o.table_session_id = _visit OR (o.table_session_id IS NULL AND o.id = _visit))
     AND NOT EXISTS (
           SELECT 1 FROM public.suggestion_conversions sc
            WHERE sc.order_id = o.id AND sc.recommended_item_id = oi.menu_item_id);

  IF v_items IS NULL OR v_started < now() - interval '24 hours' THEN
    RETURN 0;
  END IF;

  -- Whose visit it is: a table session, and every order in it, is one restaurant's.
  SELECT o.venue_id INTO v_venue
    FROM public.orders o
   WHERE o.table_session_id = _visit OR (o.table_session_id IS NULL AND o.id = _visit)
   LIMIT 1;

  SELECT COALESCE(array_agg(lv.item_id), '{}'::uuid[]) INTO v_known
    FROM public.reco_learned_visits lv WHERE lv.visit_id = _visit;

  IF v_items <@ v_known THEN
    RETURN 0;
  END IF;

  INSERT INTO public.reco_learned_visits(visit_id, item_id)
  SELECT _visit, i FROM unnest(v_items) i WHERE NOT (i = ANY(v_known))
  ON CONFLICT DO NOTHING;

  INSERT INTO public.reco_learning AS l (venue_id, ctx_level, ctx_key, item_id, tables, w, w_at, last_at)
  SELECT v_venue, k.ctx_level, k.ctx_key, k.item_id, 1, public.basket_weight(v_started, now(), 45), now(), now()
    FROM (
      SELECT * FROM public.reco_learning_keys(v_items)
      EXCEPT
      SELECT * FROM public.reco_learning_keys(v_known)
    ) k
   ORDER BY k.ctx_level, k.ctx_key, k.item_id NULLS FIRST
  ON CONFLICT (venue_id, ctx_level, ctx_key, (COALESCE(item_id, '00000000-0000-0000-0000-000000000000'::uuid)))
  DO UPDATE SET tables = l.tables + 1,
                w = public.reco_decayed(l.w, l.w_at, now()) + EXCLUDED.w,
                w_at = now(),
                last_at = now();

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;


--
-- Name: reco_learned_pairs(uuid[], timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_learned_pairs(_context uuid[], _at timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS TABLE(item_id uuid, source_item_id uuid, level text, tables integer, attach numeric, lift numeric, strength numeric)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH prm AS (
    SELECT COALESCE(_at, public.reco_now()) AS at,
           5::numeric    AS m,         -- pseudo-tables of prior at each level
           3             AS support,   -- tables before a pair is believed
           0.12::numeric AS ref        -- strength 1 − exp(−share / ref): 0.81 at one in five
  ),
  ctx AS (
    SELECT DISTINCT mi.id AS a, mi.venue_id AS v, mi.subcategory_id::text AS s,
           public.reco_kind(mi.name, sub.name, mi.meal_role, mi.station) AS k
      FROM public.menu_items mi
      LEFT JOIN public.subcategories sub ON sub.id = mi.subcategory_id
     WHERE mi.id = ANY(COALESCE(_context, '{}'::uuid[]))
  ),
  keyed AS (
    SELECT c.a, 'item'::text AS lvl, c.a::text AS key FROM ctx c
    UNION ALL
    SELECT c.a, 'section', c.s FROM ctx c WHERE c.s IS NOT NULL
    UNION ALL
    SELECT c.a, 'kind', c.k FROM ctx c
  ),
  counted AS (
    SELECT kd.a, kd.lvl, r.item_id AS b, r.tables, public.reco_decayed(r.w, r.w_at, prm.at) AS w
      FROM keyed kd
      JOIN (SELECT * FROM public.reco_learning WHERE venue_id IN (SELECT cv.v FROM ctx cv)) r ON r.ctx_level = kd.lvl AND r.ctx_key = kd.key
      CROSS JOIN prm
  ),
  -- A pair never crosses restaurants: B is a dish of A's restaurant.
  cand AS (
    SELECT DISTINCT c.a, c.b
      FROM counted c
      JOIN ctx x ON x.a = c.a
      JOIN public.menu_items mb ON mb.id = c.b AND mb.venue_id = x.v
     WHERE c.b IS NOT NULL
  ),
  base AS (
    SELECT r.ctx_key AS b, public.reco_decayed(r.w, r.w_at, prm.at) AS w
      FROM (SELECT * FROM public.reco_learning WHERE venue_id IN (SELECT cv.v FROM ctx cv)) r CROSS JOIN prm
     WHERE r.ctx_level = 'item' AND r.item_id IS NULL
       AND r.ctx_key IN (SELECT c.b::text FROM cand c)
  ),
  everyone AS (
    SELECT COALESCE(max(public.reco_decayed(r.w, r.w_at, prm.at)), 0) AS w
      FROM (SELECT * FROM public.reco_learning WHERE venue_id IN (SELECT cv.v FROM ctx cv)) r CROSS JOIN prm
     WHERE r.ctx_level = 'all' AND r.ctx_key = '*' AND r.item_id IS NULL
  ),
  /*
   * What comparable tables order: B's share among visits with food of the
   * same family as A (breakfast, other savoury food, something sweet, a
   * drink) but of another kind — or, where the family is A's kind alone,
   * among its other dishes' tables — leaving out B's own kind. A pair is
   * specific when A's tables take B more often than that, on a pessimistic
   * reading of how many tables say so: Coca-Cola, taken with every kind of
   * meal alike, is not a pasta pairing however often pasta tables order it,
   * and one drink of twenty that happened to come up a few times more with
   * a salad is not one either.
   */
  kind_tot AS (
    SELECT r.ctx_key AS kk, public.reco_kind_family(r.ctx_key) AS fam, public.reco_decayed(r.w, r.w_at, prm.at) AS w
      FROM (SELECT * FROM public.reco_learning WHERE venue_id IN (SELECT cv.v FROM ctx cv)) r CROSS JOIN prm
     WHERE r.ctx_level = 'kind' AND r.item_id IS NULL
  ),
  kind_b AS (
    SELECT r.ctx_key AS kk, public.reco_kind_family(r.ctx_key) AS fam, r.item_id AS b,
           public.reco_decayed(r.w, r.w_at, prm.at) AS w
      FROM (SELECT * FROM public.reco_learning WHERE venue_id IN (SELECT cv.v FROM ctx cv)) r CROSS JOIN prm
     WHERE r.ctx_level = 'kind' AND r.item_id IN (SELECT c.b FROM cand c)
  ),
  b_kind AS (
    SELECT DISTINCT c.b, public.reco_kind(mi.name, sub.name, mi.meal_role, mi.station) AS bk
      FROM cand c
      JOIN public.menu_items mi ON mi.id = c.b
      LEFT JOIN public.subcategories sub ON sub.id = mi.subcategory_id
  ),
  fam AS (
    SELECT c.a, c.b,
           COALESCE((SELECT sum(kb.w) FROM kind_b kb
                      WHERE kb.b = c.b AND kb.fam = public.reco_kind_family(x.k) AND kb.kk <> bk.bk), 0) AS w_fb,
           COALESCE((SELECT sum(kt.w) FROM kind_tot kt
                      WHERE kt.fam = public.reco_kind_family(x.k) AND kt.kk <> bk.bk), 0) AS w_f,
           COALESCE((SELECT sum(kb.w) FROM kind_b kb WHERE kb.b = c.b AND kb.kk = x.k AND kb.kk <> bk.bk), 0) AS w_fb_own_kind,
           COALESCE((SELECT sum(kt.w) FROM kind_tot kt WHERE kt.kk = x.k AND kt.kk <> bk.bk), 0) AS w_f_own_kind,
           -- A's own tables are in those sums unless A is of B's kind.
           (x.k <> bk.bk) AS a_counted
      FROM cand c
      JOIN ctx x ON x.a = c.a
      JOIN b_kind bk ON bk.b = c.b
  ),
  m AS (
    SELECT c.a, c.b,
           COALESCE(pi.w, 0) AS w_ab, COALESCE(pi.tables, 0) AS n_ab, COALESCE(ti.w, 0) AS w_a,
           COALESCE(ps.w, 0) AS w_sb, COALESCE(ps.tables, 0) AS n_sb, COALESCE(ts.w, 0) AS w_s,
           COALESCE(pk.w, 0) AS w_kb, COALESCE(pk.tables, 0) AS n_kb, COALESCE(tk.w, 0) AS w_k,
           COALESCE(bs.w, 0) AS w_b,
           GREATEST(e.w, 1) AS w_all
      FROM cand c
      CROSS JOIN everyone e
      LEFT JOIN counted pi ON pi.a = c.a AND pi.lvl = 'item'    AND pi.b = c.b
      LEFT JOIN counted ps ON ps.a = c.a AND ps.lvl = 'section' AND ps.b = c.b
      LEFT JOIN counted pk ON pk.a = c.a AND pk.lvl = 'kind'    AND pk.b = c.b
      LEFT JOIN counted ti ON ti.a = c.a AND ti.lvl = 'item'    AND ti.b IS NULL
      LEFT JOIN counted ts ON ts.a = c.a AND ts.lvl = 'section' AND ts.b IS NULL
      LEFT JOIN counted tk ON tk.a = c.a AND tk.lvl = 'kind'    AND tk.b IS NULL
      LEFT JOIN base bs ON bs.b = c.b::text
  ),
  shrunk AS (
    SELECT m.*, x.beta, y.th_k, z.th_s, t.th_a,
           (m.n_ab >= prm.support AND public.eb_lower05(m.w_ab, m.w_a * m.w_b / m.w_all) > 1) AS item_ok,
           (m.n_sb >= prm.support AND public.eb_lower05(m.w_sb, m.w_s * m.w_b / m.w_all) > 1) AS section_ok,
           (m.n_kb >= prm.support AND public.eb_lower05(m.w_kb, m.w_k * m.w_b / m.w_all) > 1) AS kind_ok,
           prm.ref
      FROM m
      CROSS JOIN prm
      CROSS JOIN LATERAL (SELECT (m.w_b + 0.5) / (m.w_all + 1) AS beta) x
      CROSS JOIN LATERAL (SELECT (m.w_kb + prm.m * x.beta) / (m.w_k + prm.m) AS th_k) y
      CROSS JOIN LATERAL (SELECT (m.w_sb + prm.m * y.th_k) / (m.w_s + prm.m) AS th_s) z
      CROSS JOIN LATERAL (SELECT (m.w_ab + prm.m * z.th_s) / (m.w_a + prm.m) AS th_a) t
  )
  SELECT s.b, s.a,
         CASE WHEN s.item_ok THEN 'item' WHEN s.section_ok THEN 'section' ELSE 'kind' END,
         CASE WHEN s.item_ok THEN s.n_ab WHEN s.section_ok THEN s.n_sb ELSE s.n_kb END,
         round(s.th_a, 4),
         round(s.th_a / NULLIF(s.beta, 0), 2),
         -- As before, how likely a table with A is to want B — counted in
         -- full once the tables that carry the pair take B at least 1.5 times
         -- as often as comparable tables, on the same pessimistic reading as
         -- every other pair (eb_lower05), and not at all when no more often.
         round((1 - exp(-s.th_a / s.ref))
               * LEAST(1, GREATEST(0, (public.eb_lower05(ff.n_lvl, ff.w_lvl * ff.th_fam) - 1) / 0.5)), 4)
    FROM shrunk s
    JOIN fam f ON f.a = s.a AND f.b = s.b
    CROSS JOIN LATERAL (
      SELECT CASE WHEN f.w_f - f.w_f_own_kind >= 10
                  THEN (GREATEST(f.w_fb - f.w_fb_own_kind, 0) + 0.5) / (GREATEST(f.w_f - f.w_f_own_kind, 0) + 1)
                  ELSE (GREATEST(f.w_fb - CASE WHEN f.a_counted THEN s.w_ab ELSE 0 END, 0) + 0.5)
                     / (GREATEST(f.w_f - CASE WHEN f.a_counted THEN s.w_a ELSE 0 END, 0) + 1)
             END AS th_fam,
             -- The tables that carry the pair: A's own, its section's or its kind's.
             CASE WHEN s.item_ok THEN s.w_ab WHEN s.section_ok THEN s.w_sb ELSE s.w_kb END AS n_lvl,
             CASE WHEN s.item_ok THEN s.w_a WHEN s.section_ok THEN s.w_s ELSE s.w_k END AS w_lvl
    ) ff
   WHERE s.item_ok OR s.section_ok OR s.kind_ok;
$$;


--
-- Name: reco_learner_for(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_learner_for(_venue uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT reco_learner FROM public.restaurant_settings WHERE venue_id = _venue), 'v3');
$$;


--
-- Name: reco_learning_keys(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_learning_keys(_items uuid[]) RETURNS TABLE(ctx_level text, ctx_key text, item_id uuid)
    LANGUAGE sql STABLE
    AS $$
  WITH x AS (
    SELECT DISTINCT mi.id, mi.subcategory_id::text AS sub,
           public.reco_kind(mi.name, sub.name, mi.meal_role, mi.station) AS kind
      FROM public.menu_items mi
      LEFT JOIN public.subcategories sub ON sub.id = mi.subcategory_id
     WHERE mi.id = ANY(COALESCE(_items, '{}'::uuid[]))
  )
  SELECT 'all'::text, '*'::text, NULL::uuid FROM x HAVING count(*) > 0
  UNION
  SELECT 'item', x.id::text, NULL::uuid FROM x
  UNION
  SELECT 'section', x.sub, NULL::uuid FROM x WHERE x.sub IS NOT NULL
  UNION
  SELECT 'kind', x.kind, NULL::uuid FROM x
  UNION
  SELECT 'item', a.id::text, b.id FROM x a JOIN x b ON b.id <> a.id
  UNION
  SELECT 'section', a.sub, b.id FROM x a JOIN x b ON b.id <> a.id
   WHERE a.sub IS NOT NULL AND b.sub IS DISTINCT FROM a.sub
  UNION
  SELECT 'kind', a.kind, b.id FROM x a JOIN x b ON b.id <> a.id
   WHERE b.kind <> a.kind;
$$;


--
-- Name: reco_now(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_now() RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    AS $$
  SELECT COALESCE(NULLIF(current_setting('tirumi.reco_now', true), '')::timestamptz, now());
$$;


--
-- Name: reco_policy_version(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_policy_version() RETURNS text
    LANGUAGE sql STABLE
    AS $$
  SELECT public.reco_policy_version_for(public.current_venue());
$$;


--
-- Name: reco_policy_version_for(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_policy_version_for(_venue uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE
    WHEN public.reco_learner_for(_venue) = 'v4' THEN 'v4-thompson-context'
    WHEN COALESCE((SELECT reco_sampling_enabled FROM public.restaurant_settings
                    WHERE venue_id = _venue), false)
    THEN 'v3-profit-thompson'
    ELSE 'v3-profit'
  END;
$$;


--
-- Name: reco_posterior_v4(uuid, text, uuid, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_posterior_v4(_item_id uuid, _placement text, _source_item_id uuid, _daypart text, _lang text, _seed text) RETURNS TABLE(mean numeric, sd numeric, z numeric, alpha numeric, beta numeric)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH pr AS (
    SELECT p.alpha0, p.beta0, p.alpha0 / NULLIF(p.alpha0 + p.beta0, 0) AS m0, p.alpha0 + p.beta0 AS n0
      FROM public.suggestion_prior(_item_id, _placement) p
  ),
  ctx AS (SELECT 'lang:' || CASE WHEN _lang IN ('en', 'bs', 'ar') THEN _lang ELSE 'en' END AS c),
  dl AS (
    SELECT COALESCE(sum(cs.shown), 0)::numeric AS shown, COALESCE(sum(cs.accepted), 0)::numeric AS acc
      FROM public.suggestion_context_stats cs, ctx
     WHERE cs.scope = 'dish' AND cs.recommended_item_id = _item_id
       AND cs.placement = _placement AND cs.context = ctx.c
  ),
  pl AS (
    SELECT COALESCE(sum(cs.shown), 0)::numeric AS shown, COALESCE(sum(cs.accepted), 0)::numeric AS acc
      FROM public.suggestion_context_stats cs, ctx
     WHERE cs.scope = 'pair' AND cs.recommended_item_id = _item_id
       AND cs.source_item_id IS NOT DISTINCT FROM _source_item_id
       AND cs.placement = _placement AND cs.context = ctx.c
  ),
  rows AS (
    SELECT st.daypart, st.accepted, st.shown
      FROM public.suggestion_stats st
     WHERE st.recommended_item_id = _item_id
       AND st.placement = _placement
       AND st.source_item_id IS NOT DISTINCT FROM _source_item_id
       AND (st.daypart = _daypart OR st.daypart IS NULL)
  ),
  pair AS (
    SELECT COALESCE((SELECT shown FROM rows WHERE daypart = _daypart), (SELECT shown FROM rows WHERE daypart IS NULL), 0)::numeric AS shown,
           COALESCE((SELECT accepted FROM rows WHERE daypart = _daypart), (SELECT accepted FROM rows WHERE daypart IS NULL), 0)::numeric AS acc
  ),
  lvl AS (
    SELECT pr.n0,
           (20 * COALESCE(pr.m0, 1.0 / 13) + dl.acc) / (20 + dl.shown) AS m_dl,
           GREATEST(pair.shown - pl.shown, 0) AS o_shown,
           LEAST(GREATEST(pair.acc - pl.acc, 0), GREATEST(pair.shown - pl.shown, 0)) AS o_acc,
           pl.shown AS l_shown, LEAST(pl.acc, pl.shown) AS l_acc
      FROM pr, dl, pl, pair
  ),
  parent AS (
    SELECT l.*, l.n0 * l.m_dl + l.o_acc AS a, l.n0 * (1 - l.m_dl) + (l.o_shown - l.o_acc) AS b FROM lvl l
  ),
  post AS (
    SELECT LEAST(a + b, 40) * a / (a + b) + l_acc AS a2,
           LEAST(a + b, 40) * b / (a + b) + (l_shown - l_acc) AS b2
      FROM parent
  ),
  u AS (
    SELECT * FROM public.hash_uniforms(COALESCE(_seed, 'anon') || ':v4:' || _item_id::text || ':'
                                       || COALESCE(_source_item_id::text, '') || ':' || COALESCE(_placement, ''))
  )
  SELECT round(post.a2 / (post.a2 + post.b2), 6),
         round(sqrt(post.a2 * post.b2 / ((post.a2 + post.b2) * (post.a2 + post.b2) * (post.a2 + post.b2 + 1))), 6),
         round((sqrt(-2 * ln(u.u1)) * cos(2 * pi() * u.u2))::numeric, 6),
         round(post.a2, 4), round(post.b2, 4)
    FROM post, u;
$$;


--
-- Name: reco_profit_check(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_profit_check(_days integer DEFAULT 28) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_days int := LEAST(GREATEST(COALESCE(_days, 28), 1), 365);
  v_since timestamptz := now() - make_interval(days => LEAST(GREATEST(COALESCE(_days, 28), 1), 365));
  v_exp public.experiments;
  v_auto smallint;
  v_min constant int := 30;
  t_n bigint; t_m numeric; t_v numeric; t_sales numeric;
  h_n bigint; h_m numeric; h_v numeric; h_sales numeric;
  v_est numeric; v_sold numeric;
  v_diff numeric; v_se numeric; v_low numeric; v_high numeric;
  v_from timestamptz; v_measured_days numeric;
  v_treated_per_week numeric;
  v_status text;
  v_more bigint;
  v_attach jsonb;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read what suggestions earned' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT COALESCE(reco_auto_holdout_pct, 0) INTO v_auto
    FROM public.restaurant_settings WHERE venue_id = v_venue;

  -- Attach per daypart and arm, whether or not an experiment runs.
  WITH visits AS (
    SELECT so.session_id, public.daypart_of(so.opened_at) AS daypart,
           COALESCE(a.arm, 'none') AS arm
      FROM public.session_outcomes so
      JOIN public.table_sessions ts ON ts.id = so.session_id
      LEFT JOIN public.session_experiment_assignment a ON a.session_id = so.session_id
     WHERE ts.venue_id = v_venue AND so.opened_at > v_since AND so.orders > 0
  ),
  lines AS (
    SELECT v.session_id, v.daypart, v.arm,
           bool_or(mi.meal_role = 'main') AS has_main,
           bool_or(mi.meal_role IN ('main', 'starter', 'side')
                   OR (mi.meal_role IS NULL AND mi.station = 'kitchen')) AS has_food,
           bool_or(public.role_is_drink(mi.meal_role)
                   OR (mi.meal_role IS NULL AND mi.station = 'bar')) AS has_drink,
           bool_or(mi.meal_role = 'dessert') AS has_dessert,
           bool_or(mi.meal_role = 'hot_drink') AS has_coffee
      FROM visits v
      JOIN public.completed_orders co ON co.table_session_id = v.session_id
      JOIN public.order_items oi ON oi.order_id = co.id
      JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     GROUP BY v.session_id, v.daypart, v.arm
  ),
  cells AS (
    SELECT daypart, arm,
           count(*) AS visits,
           count(*) FILTER (WHERE has_food) AS food_visits,
           count(*) FILTER (WHERE has_food AND has_drink) AS with_drink,
           count(*) FILTER (WHERE has_main) AS main_visits,
           count(*) FILTER (WHERE has_main AND has_dessert) AS with_dessert,
           count(*) FILTER (WHERE has_main AND has_coffee) AS with_coffee
      FROM lines GROUP BY daypart, arm
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'daypart', daypart, 'arm', arm, 'visits', visits,
           'drink_with_food', CASE WHEN food_visits > 0 THEN round(with_drink::numeric / food_visits, 3) END,
           'dessert_after_main', CASE WHEN main_visits > 0 THEN round(with_dessert::numeric / main_visits, 3) END,
           'coffee_after_main', CASE WHEN main_visits > 0 THEN round(with_coffee::numeric / main_visits, 3) END,
           'food_visits', food_visits, 'main_visits', main_visits)
         ORDER BY CASE daypart WHEN 'morning' THEN 1 WHEN 'lunch' THEN 2 WHEN 'afternoon' THEN 3
                               WHEN 'evening' THEN 4 ELSE 5 END, arm), '[]'::jsonb)
    INTO v_attach FROM cells;

  SELECT * INTO v_exp FROM public.experiments
   WHERE venue_id = v_venue
     AND started_at <= now() AND (ended_at IS NULL OR ended_at > v_since)
   ORDER BY (ended_at IS NULL) DESC, started_at DESC LIMIT 1;

  IF v_exp.id IS NULL THEN
    RETURN jsonb_build_object('status', 'not_running', 'days', v_days,
                              'auto_holdout_pct', v_auto, 'attach', v_attach);
  END IF;

  WITH visits AS (
    SELECT a.arm, so.net_sales::numeric AS sales,
           so.net_sales::numeric - COALESCE(c.cost, 0) AS margin,
           COALESCE(c.estimated_sales, 0) AS estimated_sales,
           COALESCE(c.sold, 0) AS sold
      FROM public.session_outcomes so
      JOIN public.session_experiment_assignment a ON a.session_id = so.session_id
      JOIN public.table_sessions ts ON ts.id = so.session_id
      LEFT JOIN LATERAL (
        SELECT sum(oi.quantity * COALESCE(mi.food_cost, oi.unit_price * public.default_cost_share(mi.meal_role))) AS cost,
               sum(oi.quantity * oi.unit_price) FILTER (WHERE mi.food_cost IS NULL) AS estimated_sales,
               sum(oi.quantity * oi.unit_price) AS sold
          FROM public.completed_orders co
          JOIN public.order_items oi ON oi.order_id = co.id
          JOIN public.menu_items mi ON mi.id = oi.menu_item_id
         WHERE co.table_session_id = so.session_id
      ) c ON true
     WHERE a.experiment_id = v_exp.id
       AND ts.venue_id = v_venue
       AND so.opened_at > v_since
       AND so.orders > 0
  )
  SELECT count(*) FILTER (WHERE arm = 'treatment'), avg(margin) FILTER (WHERE arm = 'treatment'),
         var_samp(margin) FILTER (WHERE arm = 'treatment'), avg(sales) FILTER (WHERE arm = 'treatment'),
         count(*) FILTER (WHERE arm = 'holdout'), avg(margin) FILTER (WHERE arm = 'holdout'),
         var_samp(margin) FILTER (WHERE arm = 'holdout'), avg(sales) FILTER (WHERE arm = 'holdout'),
         sum(estimated_sales), sum(sold)
    INTO t_n, t_m, t_v, t_sales, h_n, h_m, h_v, h_sales, v_est, v_sold
    FROM visits;

  v_from := GREATEST(v_exp.started_at, v_since);
  v_measured_days := GREATEST(EXTRACT(EPOCH FROM (COALESCE(v_exp.ended_at, now()) - v_from)) / 86400.0, 1);
  v_treated_per_week := COALESCE(t_n, 0) / v_measured_days * 7;

  IF COALESCE(t_n, 0) >= 2 AND COALESCE(h_n, 0) >= 2 THEN
    v_diff := t_m - h_m;
    v_se := sqrt(COALESCE(t_v, 0) / t_n + COALESCE(h_v, 0) / h_n);
    v_low := v_diff - 1.96 * v_se;
    v_high := v_diff + 1.96 * v_se;
  END IF;

  IF COALESCE(t_n, 0) < v_min OR COALESCE(h_n, 0) < v_min OR v_measured_days < 7 THEN
    v_status := 'too_early';
    -- Tables still to come before the smaller side has its 30, at this split.
    v_more := GREATEST(
      CEIL((v_min - LEAST(COALESCE(h_n, 0), v_min)) / GREATEST(v_exp.holdout_pct / 100.0, 0.01)),
      CEIL((v_min - LEAST(COALESCE(t_n, 0), v_min)) / GREATEST(1 - v_exp.holdout_pct / 100.0, 0.01)))::bigint;
  ELSIF v_low > 0 THEN
    v_status := 'positive';
  ELSIF v_high < 0 THEN
    v_status := 'negative';
  ELSE
    v_status := 'no_clear_difference';
    -- At the difference seen so far, the interval would clear zero after
    -- (1.96·se/|diff|)² times the visits so far.
    IF v_diff IS NOT NULL AND abs(v_diff) > 0.005 AND v_se > 0 THEN
      v_more := GREATEST(CEIL((t_n + h_n) * (power(1.96 * v_se / abs(v_diff), 2) - 1)), 0)::bigint;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'status', v_status,
    'days', v_days,
    'auto_holdout_pct', v_auto,
    'experiment', jsonb_build_object(
      'id', v_exp.id, 'name', v_exp.name, 'auto', v_exp.auto, 'policy_version', v_exp.policy_version,
      'holdout_pct', v_exp.holdout_pct, 'started_at', v_exp.started_at, 'ended_at', v_exp.ended_at,
      'measured_days', round(v_measured_days, 1)),
    'with_suggestions', jsonb_build_object('visits', COALESCE(t_n, 0),
      'margin_per_visit', round(t_m, 2), 'sales_per_visit', round(t_sales, 2)),
    'without', jsonb_build_object('visits', COALESCE(h_n, 0),
      'margin_per_visit', round(h_m, 2), 'sales_per_visit', round(h_sales, 2)),
    'margin_per_visit', jsonb_build_object('difference', round(v_diff, 2),
      'low', round(v_low, 2), 'high', round(v_high, 2)),
    -- Per week, at the number of tables that saw suggestions per week.
    'per_week', jsonb_build_object(
      'treated_visits', round(v_treated_per_week, 1),
      'estimate', round(v_diff * v_treated_per_week, 0),
      'low', round(v_low * v_treated_per_week, 0),
      'high', round(v_high * v_treated_per_week, 0)),
    'tables_needed', v_more,
    'cost_estimated_share', CASE WHEN COALESCE(v_sold, 0) > 0 THEN round(v_est / v_sold, 3) END,
    'attach', v_attach
  );
END;
$$;


--
-- Name: reco_rank_scored(uuid[], text, text, integer, uuid, text[], integer[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_rank_scored(_cart_item_ids uuid[] DEFAULT '{}'::uuid[], _placement text DEFAULT 'cart'::text, _language text DEFAULT 'en'::text, _limit integer DEFAULT 4, _session_id uuid DEFAULT NULL::uuid, _exclude_allergens text[] DEFAULT '{}'::text[], _cart_quantities integer[] DEFAULT NULL::integer[]) RETURNS TABLE(id uuid, name text, name_bs text, name_ar text, price numeric, image_url text, dietary_tags text[], recommendation_type text, reason text, source_item_id uuid, suggested_quantity integer, score numeric, explore numeric, explore_room numeric, grp text, kind text, curated_score numeric, learned_score numeric, observed_score numeric, evidence numeric, p_accept numeric, ord integer)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
BEGIN
  IF public.reco_learner_for(public.current_venue()) = 'v4' THEN
    RETURN QUERY
      SELECT r.id, r.name, r.name_bs, r.name_ar, r.price, r.image_url, r.dietary_tags, r.recommendation_type,
             r.reason, r.source_item_id, r.suggested_quantity, r.score, r.explore, r.explore_room, r.grp, r.kind,
             r.curated_score, r.learned_score, r.observed_score, r.evidence, r.p_accept, r.ord
        FROM public.reco_rank_scored_v4(_cart_item_ids, _placement, _language, _limit, _session_id,
                                        _exclude_allergens, _cart_quantities) r
       ORDER BY r.ord;
  ELSE
    RETURN QUERY
      SELECT r.* FROM public.reco_rank_scored_v3(_cart_item_ids, _placement, _language, _limit, _session_id,
                                                 _exclude_allergens, _cart_quantities) r
       ORDER BY r.ord;
  END IF;
END;
$$;


--
-- Name: reco_rank_scored_v3(uuid[], text, text, integer, uuid, text[], integer[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_rank_scored_v3(_cart_item_ids uuid[] DEFAULT '{}'::uuid[], _placement text DEFAULT 'cart'::text, _language text DEFAULT 'en'::text, _limit integer DEFAULT 4, _session_id uuid DEFAULT NULL::uuid, _exclude_allergens text[] DEFAULT '{}'::text[], _cart_quantities integer[] DEFAULT NULL::integer[]) RETURNS TABLE(id uuid, name text, name_bs text, name_ar text, price numeric, image_url text, dietary_tags text[], recommendation_type text, reason text, source_item_id uuid, suggested_quantity integer, score numeric, explore numeric, explore_room numeric, grp text, kind text, curated_score numeric, learned_score numeric, observed_score numeric, evidence numeric, p_accept numeric, ord integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH here AS (
    SELECT public.current_venue() AS venue
  ),
  s AS (
    SELECT
      COALESCE(recommendations_enabled, true) AS enabled,
      COALESCE(reco_weight_curated, 40)::numeric  / 100 AS w_curated,
      COALESCE(reco_weight_observed, 25)::numeric / 100 AS w_observed,
      (COALESCE(reco_weight_learned, 25) + COALESCE(reco_weight_margin, 10))::numeric / 100 AS w_value,
      COALESCE(reco_exploration, 15)::numeric     / 100 AS w_explore,
      COALESCE(reco_min_acceptance, 0.03)               AS min_acceptance,
      COALESCE(reco_retire_after_impressions, 60)       AS retire_after
    FROM public.restaurant_settings WHERE venue_id = (SELECT venue FROM here)
  ),
  -- Only this restaurant's dishes are on the table, whatever the request
  -- says: the cart and what the table ordered, less any other restaurant's.
  own AS (
    SELECT here.venue,
           ARRAY(SELECT c.id
                   FROM unnest(COALESCE(_cart_item_ids, '{}'::uuid[])) WITH ORDINALITY AS c(id, n)
                  WHERE NOT EXISTS (SELECT 1 FROM public.menu_items x
                                     WHERE x.id = c.id AND x.venue_id <> here.venue)
                  ORDER BY c.n) AS cart
      FROM here
  ),
  p AS (
    SELECT
      LEAST(GREATEST(COALESCE(_limit, 4), 1), 24) AS lim,
      own.venue,
      own.cart,
      CASE WHEN _placement IN ('cart', 'after_meal', 'item', 'tab') THEN _placement ELSE 'cart' END AS placement,
      CASE WHEN _language IN ('en', 'bs', 'ar') THEN _language ELSE 'en' END AS lang,
      public.reco_now() AS at,
      (public.reco_now() AT TIME ZONE 'Europe/Sarajevo')::time AS now_time,
      public.daypart_of(public.reco_now()) AS daypart,
      COALESCE(_session_id::text, 'anon') AS seed,
      public.guest_in_reco_holdout(_session_id) AS held_out,
      public.cart_diet(own.cart) AS diet,
      COALESCE(_exclude_allergens, '{}'::text[]) AS blocked_allergens,
      -- The wrapper adds 'alcohol' when the guest's diet filter excludes it.
      'alcohol' = ANY(COALESCE(_exclude_allergens, '{}'::text[])) AS no_alcohol,
      public.cart_has_drink(own.cart) AS has_drink,
      sc.ordered_item_ids,
      sc.served_item_ids,
      sc.minutes_since_served,
      -- The average line price includes what is in the cart right now, so the
      -- price check runs from the first round.
      (SELECT round((COALESCE(sc.running_total, 0) + COALESCE(sum(cm.price), 0))
                    / NULLIF(COALESCE(sc.line_count, 0) + count(cm.id), 0), 2)
         FROM public.menu_items cm
        WHERE cm.id = ANY(own.cart)) AS avg_line_price,
      -- Cart plus what the table already ordered: at the after-meal moment
      -- the cart is empty and this is all there is to pair against.
      (own.cart || ARRAY(SELECT t.id
                           FROM unnest(COALESCE(sc.ordered_item_ids, '{}'::uuid[])) WITH ORDINALITY AS t(id, n)
                          WHERE NOT EXISTS (SELECT 1 FROM public.menu_items x
                                             WHERE x.id = t.id AND x.venue_id <> own.venue)
                          ORDER BY t.n)) AS context,
      -- Portions on the table, this round and earlier ones: who is eating,
      -- and how many of them already have a drink.
      u.food_units,
      u.drink_units,
      -- Drinks for the grown-ups at the table: a child's meal is counted for
      -- the child's own drink (kids_qty), not for another lemonade.
      CASE WHEN GREATEST(COALESCE(sc.covers, 0), u.main_units) - u.kids_units >= 2
           THEN LEAST(GREATEST(GREATEST(COALESCE(sc.covers, 0), u.main_units) - u.kids_units - u.drink_units, 1), 6)
           ELSE 1 END AS table_qty,
      LEAST(GREATEST(u.kids_units, 1), 6) AS kids_qty,
      -- Cold drinks already on the table this visit (a combo comes with one),
      -- and how many people are eating: no second soft drink each.
      u.cold_units,
      GREATEST(COALESCE(sc.covers, 0), u.main_units, 1) AS people,
      -- The dish page asks about the dish first in the list; the rest is the cart.
      CASE WHEN _placement = 'item' AND cardinality(own.cart) > 1 THEN own.cart[1] END AS viewed,
      -- How often this restaurant's guests take a suggestion here at all: what
      -- a pair's own record is measured against.
      COALESCE((SELECT sp.alpha0 / NULLIF(sp.alpha0 + sp.beta0, 0)
                  FROM public.suggestion_priors sp
                 WHERE sp.recommended_item_id IS NULL
                   AND sp.venue_id = own.venue
                   AND sp.placement = CASE WHEN _placement IN ('cart', 'after_meal', 'item', 'tab') THEN _placement ELSE 'cart' END
                 LIMIT 1), 1.0 / 13) AS base_accept
    FROM public.session_context(_session_id) sc
    CROSS JOIN own
    CROSS JOIN LATERAL (
      SELECT COALESCE(sum(l.qty) FILTER (WHERE mi.meal_role = 'main'), 0)::int AS main_units,
             COALESCE(sum(l.qty) FILTER (WHERE mi.meal_role IN ('main', 'starter', 'side')
                                           OR (mi.meal_role IS NULL AND mi.station = 'kitchen')), 0)::int AS food_units,
             COALESCE(sum(l.qty) FILTER (WHERE public.role_is_drink(mi.meal_role)
                                           OR (mi.meal_role IS NULL AND mi.station = 'bar')), 0)::int AS drink_units,
             COALESCE(sum(l.qty) FILTER (WHERE mi.meal_role = 'cold_drink'
                                           OR (mi.meal_role IS NULL AND mi.station = 'bar')
                                           OR mi.name ~* '\mcombo\M'), 0)::int AS cold_units,
             COALESCE(sum(l.qty) FILTER (WHERE ks.name ~* '(kid|djec|dječ|dijete|child)'
                                           AND mi.name !~* '\mcombo\M'), 0)::int AS kids_units
        FROM (
          SELECT c.item_id, LEAST(GREATEST(COALESCE(c.qty, 1), 1), 10) AS qty
            FROM unnest(COALESCE(_cart_item_ids, '{}'::uuid[]), COALESCE(_cart_quantities, '{}'::int[]))
                 AS c(item_id, qty)
           WHERE c.item_id IS NOT NULL
          UNION ALL
          SELECT oi.menu_item_id, oi.quantity
            FROM public.order_items oi
            JOIN public.orders o ON o.id = oi.order_id
           WHERE _session_id IS NOT NULL
             AND o.table_session_id = _session_id
             AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
        ) l
        JOIN public.menu_items mi ON mi.id = l.item_id
        LEFT JOIN public.subcategories ks ON ks.id = mi.subcategory_id
       WHERE mi.venue_id = own.venue
    ) u
  ),
  -- How overloaded the kitchen is right now. Biases AWAY from slow dishes
  -- under load; never hides anything.
  load AS (
    SELECT COALESCE(max(kl.load_factor), 0) AS factor
      FROM public.kitchen_load() kl
     WHERE kl.station = 'kitchen'
  ),
  -- What kind of thing each dish is (see reco_kind), and the kinds on the table.
  kinds AS (
    SELECT mi.id, public.reco_kind(mi.name, sub.name, mi.meal_role, mi.station) AS kind
      FROM public.menu_items mi
      LEFT JOIN public.subcategories sub ON sub.id = mi.subcategory_id
     WHERE mi.venue_id = (SELECT venue FROM here)
  ),
  context_kinds AS (
    SELECT DISTINCT k.kind FROM kinds k, p WHERE k.id = ANY(p.context)
  ),
  cart_subcategories AS (
    SELECT DISTINCT mi.subcategory_id
      FROM public.menu_items mi, p
     WHERE mi.id = ANY(p.cart)
  ),
  -- What a section rule may match: the cart, or on the running tab (where
  -- the cart is usually empty) what the table has ordered.
  rule_subcategories AS (
    SELECT DISTINCT mi.subcategory_id
      FROM public.menu_items mi, p
     WHERE mi.id = ANY(CASE WHEN p.placement = 'tab' THEN p.context ELSE p.cart END)
  ),
  curated AS (
    SELECT r.recommended_item_id AS item_id,
           -- house pairing source: a section rule names the cart dish it matched
           COALESCE(r.source_item_id,
                    (SELECT ci.id FROM public.menu_items ci
                      WHERE ci.id = ANY(CASE WHEN p.placement = 'tab' THEN p.context ELSE p.cart END)
                        AND ci.subcategory_id = r.source_subcategory_id
                      ORDER BY ci.price DESC, ci.id LIMIT 1)) AS source_item_id,
           r.recommendation_type AS rtype,
           max(r.priority)::numeric / 100 AS curated_score
      FROM public.menu_item_recommendations r, p
     WHERE r.enabled
       AND (r.language IS NULL OR r.language = p.lang)
       AND (r.start_time IS NULL OR p.now_time >= r.start_time)
       AND (r.end_time IS NULL OR p.now_time <= r.end_time)
       -- `alternative` is for the substitution path only.
       AND r.recommendation_type <> 'alternative'
       AND (
         (p.placement = 'after_meal' AND r.recommendation_type = 'after_meal')
         OR (p.placement <> 'after_meal' AND r.recommendation_type <> 'after_meal'
             AND (r.source_item_id = ANY(p.context)
                  OR r.source_subcategory_id IN (SELECT rs.subcategory_id FROM rule_subcategories rs)))
       )
     GROUP BY 1, 2, 3
  ),
  -- Visit-grain pairs, for the after-meal moment.
  observed_session AS (
    SELECT sa.item_b AS item_id,
           sa.item_a AS source_item_id,
           'after_meal'::text AS rtype,
           public.pair_strength(sa.eb05) AS observed_score
      FROM public.session_item_affinity sa, p
     WHERE sa.item_a = ANY(p.context)
       AND p.placement = 'after_meal'
       AND sa.eb05 > 1
  ),
  -- Order-grain pairs, for the cart and the dish page.
  observed AS (
    SELECT a.item_b AS item_id,
           a.item_a AS source_item_id,
           'frequently_bought_together'::text AS rtype,
           public.pair_strength(a.eb05) AS observed_score
      FROM public.menu_item_affinity a, p
     WHERE a.item_a = ANY(p.context)
       AND p.placement <> 'after_meal'
       AND a.eb05 > 1
  ),
  -- The sections on the table, each represented by its dearest dish there.
  context_sections AS (
    SELECT DISTINCT ON (mi.subcategory_id) mi.subcategory_id, mi.id AS source_item_id
      FROM public.menu_items mi, p
     WHERE mi.id = ANY(p.context) AND mi.subcategory_id IS NOT NULL
     ORDER BY mi.subcategory_id, mi.price DESC, mi.id
  ),
  /*
   * Section evidence, for dishes with no pair history of their own: a section
   * that goes with one on the table, offered as the dish that section sells
   * in this daypart. 0.6 × section strength × the dish's daypart share.
   */
  observed_family AS (
    SELECT sh.item_id,
           cs.source_item_id,
           'frequently_bought_together'::text AS rtype,
           round(0.6 * public.pair_strength(sf.eb05) * sh.share, 6) AS observed_score
      FROM context_sections cs
      JOIN public.subcategory_affinity sf ON sf.sub_a = cs.subcategory_id AND sf.eb05 > 1
      JOIN public.item_section_share sh ON sh.subcategory_id = sf.sub_b
      CROSS JOIN p
     WHERE p.placement <> 'after_meal'
       AND sh.daypart = p.daypart
       AND sh.share > 0
  ),
  /*
   * What tables taught it (reco_learned_pairs): dishes that tables with a
   * dish on this table — or, failing a record of its own, with a dish of
   * its section or kind — went on to order, beyond chance and from at least
   * three tables. Proposes and ranks; the gate below still decides.
   */
  learned AS (
    SELECT lp.item_id,
           lp.source_item_id,
           CASE WHEN p.placement = 'after_meal' THEN 'after_meal' ELSE 'frequently_bought_together' END::text AS rtype,
           lp.strength AS learned_score
      FROM p
      CROSS JOIN LATERAL public.reco_learned_pairs(p.context, p.at) lp
     WHERE lp.strength > 0
  ),
  -- Basket completion: a cart with food and no drink is a gap no pair table
  -- can see, because it is about something ABSENT.
  cart_kinds AS (
    SELECT DISTINCT k.kind FROM kinds k, p WHERE k.id = ANY(p.cart)
  ),
  /*
   * The fit graph also proposes, so that on the first night — no history,
   * nothing curated for this section — the right kind of thing is still on
   * the shortlist: a croissant for a fresh juice, a salad for a risotto.
   * It proposes and adds nothing to the score: fitting is the entry ticket,
   * not a merit, so margin and the price rule choose among these.
   */
  grammar AS (
    SELECT k.id AS item_id,
           (SELECT ci.id FROM public.menu_items ci JOIN kinds ck ON ck.id = ci.id
             WHERE ci.id = ANY(p.context) AND ck.kind = f.context_kind
             ORDER BY ci.price DESC, ci.id LIMIT 1) AS source_item_id,
           'goes_with'::text AS rtype,
           0::numeric AS observed_score
      FROM kinds k
      JOIN public.reco_fit f ON f.candidate_kind = k.kind
                             AND (f.venue_id IS NULL OR f.venue_id = (SELECT venue FROM here))
      CROSS JOIN p
     WHERE (p.placement = 'after_meal' AND f.context_kind = 'after_meal')
        OR (p.placement <> 'after_meal' AND f.context_kind IN (SELECT ck.kind FROM context_kinds ck))
  ),
  completion AS (
    SELECT mi.id AS item_id,
           -- The dish it is for, so the card can say "Goes with your burger".
           (SELECT ci.id FROM public.menu_items ci
             WHERE ci.id = ANY(p.context) AND ci.station = 'kitchen'
               AND ci.meal_role IS DISTINCT FROM 'dessert'
             ORDER BY ci.price DESC, ci.id LIMIT 1) AS source_item_id,
           'add_on'::text AS rtype,
           0.55::numeric AS observed_score
      FROM public.menu_items mi, p
     WHERE ((p.placement IN ('cart', 'item') AND cardinality(p.cart) > 0 AND NOT p.has_drink
             AND p.cold_units < p.people)
            -- On the running tab: the table ordered food and nothing to drink.
            OR (p.placement = 'tab' AND p.food_units > 0 AND p.drink_units = 0))
       AND mi.venue_id = p.venue
       AND public.role_is_drink(mi.meal_role)
  ),
  fallback AS (
    SELECT pop.menu_item_id AS item_id,
           NULL::uuid AS source_item_id,
           -- Labelled for what it is everywhere, the after-meal moment included.
           'popular'::text AS rtype,
           (0.08 + 0.02 * COALESCE(pop.relative, 1))::numeric AS observed_score
      FROM p
      CROSS JOIN LATERAL public.popular_items_for_daypart(p.daypart, 12, 45) pop
     WHERE NOT EXISTS (SELECT 1 FROM curated c WHERE c.item_id = pop.menu_item_id)
       AND NOT EXISTS (SELECT 1 FROM observed o WHERE o.item_id = pop.menu_item_id)
       AND NOT EXISTS (SELECT 1 FROM observed_family f WHERE f.item_id = pop.menu_item_id)
       AND NOT EXISTS (SELECT 1 FROM learned l WHERE l.item_id = pop.menu_item_id)
  ),
  candidates AS (
    SELECT item_id, source_item_id, rtype, curated_score, 0::numeric AS observed_score,
           0::numeric AS learned_score FROM curated
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM observed
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM observed_session
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM observed_family
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, 0::numeric, learned_score FROM learned
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM grammar
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM completion
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM fallback
  ),
  rolled AS (
    SELECT item_id,
           -- Say where it came from, strongest claim first: the owner's pairing
           -- or what tables taught it, whichever is stronger, then evidence,
           -- then completing the order, then the fit graph, then popularity.
           (array_agg(source_item_id ORDER BY GREATEST(curated_score, learned_score) DESC NULLS LAST,
                      CASE rtype WHEN 'frequently_bought_together' THEN 0 WHEN 'after_meal' THEN 0
                                 WHEN 'add_on' THEN 1 WHEN 'goes_with' THEN 2 ELSE 3 END,
                      observed_score DESC))[1] AS source_item_id,
           (array_agg(rtype ORDER BY GREATEST(curated_score, learned_score) DESC,
                      CASE rtype WHEN 'frequently_bought_together' THEN 0 WHEN 'after_meal' THEN 0
                                 WHEN 'add_on' THEN 1 WHEN 'goes_with' THEN 2 ELSE 3 END,
                      observed_score DESC))[1] AS rtype,
           max(curated_score)  AS curated_score,
           max(observed_score) AS observed_score,
           max(learned_score)  AS learned_score,
           -- The owner's own add-on for a dish on the table: chicken on the pasta.
           bool_or(rtype = 'add_on' AND curated_score > 0) AS curated_add_on
      FROM candidates
     GROUP BY item_id
  ),
  -- Everything that passed the guardrails, with what scoring needs.
  eligible AS (
    SELECT
      mi.id, mi.name, mi.name_bs, mi.name_ar, mi.price, mi.image_url, mi.dietary_tags,
      mi.margin_score,
      r.rtype, r.source_item_id, r.curated_score, r.observed_score, r.learned_score,
      -- Drinks for the table: one for each person still without one, when the
      -- whole order is in view (the cart before sending, or the running tab).
      CASE WHEN p.placement IN ('cart', 'tab') AND public.role_is_drink(mi.meal_role)
           THEN CASE WHEN EXISTS (SELECT 1 FROM public.menu_items si
                                    JOIN public.subcategories ss ON ss.id = si.subcategory_id
                                   WHERE si.id = r.source_item_id
                                     AND ss.name ~* '(kid|djec|dječ|dijete|child)')
                     THEN p.kids_qty ELSE p.table_qty END
           ELSE 1 END AS suggested_quantity,
      k.kind,
      public.reco_kind_group(k.kind) AS grp,
      -- How far exploration can lift this dish (the draw below is a share of it).
      s.w_explore * (30.0 / (30 + COALESCE(st.shown, 0))) AS explore_room,
      -- The dish page answers "what goes with THIS?": something that only goes
      -- with another dish in the cart is pushed down, not hidden.
      CASE
        WHEN p.viewed IS NULL OR r.source_item_id IS NOT DISTINCT FROM p.viewed THEN 0
        WHEN EXISTS (SELECT 1 FROM public.reco_fit vf JOIN kinds vk ON vk.id = p.viewed
                      WHERE vf.context_kind = vk.kind AND vf.candidate_kind = k.kind
                        AND (vf.venue_id IS NULL OR vf.venue_id = p.venue)) THEN 0
        ELSE 0.60
      END AS anchor_penalty,
      /*
       * How likely a guest is to take something at this price next to this
       * meal, before there is any record to say. Up to a comfortable share of
       * the table's average line (40% for a drink or side, 80% for a dessert
       * or starter, 100% for a main) price does not matter; beyond it the
       * chance falls with the square of the overshoot, so past that point a
       * dearer dish is expected to earn less, not more. It fades as the
       * pair's own record grows.
       */
      CASE WHEN p.avg_line_price IS NULL OR p.avg_line_price <= 0 OR mi.price <= 0 THEN 1
           ELSE LEAST(1, GREATEST(0.01, power(
                  (CASE WHEN mi.meal_role = 'main' THEN 1.0
                        WHEN mi.meal_role IN ('dessert', 'starter') THEN 0.8
                        ELSE 0.4 END) * p.avg_line_price / mi.price, 2)))
      END AS price_fit,
      COALESCE(st.shown, 0) AS shown,
      public.acceptance_for_ranking(mi.id, p.placement, r.source_item_id, p.daypart, p.seed) AS p_accept,
      -- Never zero for a missing food cost: menu_unit_margins() falls back
      -- to the role's default cost share.
      COALESCE(um.unit_cm, mi.price * (1 - public.default_cost_share(mi.meal_role)), 0) AS unit_cm,
      -- How much of the acceptance estimate is evidence (pair, then dish)
      -- rather than prior: 0 with no history, towards 1 with plenty.
      1 - ((pr.alpha0 + pr.beta0) / (pr.alpha0 + pr.beta0 + COALESCE(st.shown, 0)))
          * (50.0 / (50 + COALESCE(pr.item_shown, 0))) AS evidence,
      -- Sightings this visit that the guest passed on.
      (SELECT count(*)
         FROM public.recommendation_decisions d
         JOIN public.recommendation_impressions i ON i.decision_id = d.id
        WHERE _session_id IS NOT NULL
          AND d.session_id = _session_id
          AND d.chosen_item_id = mi.id
          AND NOT EXISTS (SELECT 1 FROM public.suggestion_conversions sc WHERE sc.decision_id = d.id)
      ) AS passed_over,
      -- Exploration: room for what has not been shown much, stable per visit.
      s.w_explore * (30.0 / (30 + COALESCE(st.shown, 0)))
                  * (('x' || substr(md5(p.seed || mi.id::text), 1, 8))::bit(32)::bigint % 1000)::numeric / 1000
        AS explore,
      -- Kitchen load: only once the kitchen is genuinely behind, only against
      -- slow dishes, never against the bar.
      CASE
        WHEN mi.station = 'bar' THEN 0
        WHEN (SELECT factor FROM load) <= 1 THEN 0
        ELSE LEAST(0.35,
               0.05 * ((SELECT factor FROM load) - 1)
                    * (COALESCE((SELECT e.minutes FROM public.item_prep_estimate(mi.id) e), 8) / 10.0))
      END AS load_penalty,
      -- Inferred diet: a nudge, not a wall; one salad must not hide the meat
      -- from the rest of the table. Never against the owner's own add-on for
      -- a dish on the table: where every pasta and risotto is
      -- vegetarian, so the inferred diet buried the chicken that exists to go
      -- on them. A guest's own filter (_require_tags) still removes it.
      CASE
        WHEN p.diet IS NULL THEN 0
        WHEN r.curated_add_on THEN 0
        WHEN p.diet = 'vegan' AND 'vegan' = ANY(mi.dietary_tags) THEN 0
        WHEN p.diet = 'vegetarian'
             AND ('vegetarian' = ANY(mi.dietary_tags) OR 'vegan' = ANY(mi.dietary_tags)) THEN 0
        ELSE 0.30
      END AS diet_penalty,
      -- Price proportionality. Something that goes WITH the meal should cost
      -- clearly less than the table's average line; another main may cost
      -- half as much again. Capped, so it pushes down rather than hides.
      CASE
        WHEN p.avg_line_price IS NULL OR p.avg_line_price <= 0 THEN 0
        -- A dessert or a starter is a course of its own, not a side: it may
        -- cost a little more than the average line before this bites.
        WHEN mi.meal_role IN ('dessert', 'starter') THEN
          CASE
            WHEN mi.price <= p.avg_line_price * 1.2 THEN 0
            ELSE LEAST(0.25, 0.30 * (mi.price / p.avg_line_price - 1.2))
          END
        WHEN mi.meal_role IS NOT NULL AND mi.meal_role <> 'main' THEN
          CASE
            WHEN mi.price <= p.avg_line_price * 0.75 THEN 0
            ELSE LEAST(0.25, 0.30 * (mi.price / p.avg_line_price - 0.75))
          END
        WHEN mi.price <= p.avg_line_price * 1.5 THEN 0
        ELSE LEAST(0.30, 0.15 * (mi.price / p.avg_line_price - 1.5))
      END AS price_penalty
    FROM rolled r
    JOIN public.menu_items mi ON mi.id = r.item_id
    JOIN kinds k ON k.id = mi.id
    CROSS JOIN p
    CROSS JOIN s
    CROSS JOIN LATERAL public.suggestion_prior(mi.id, p.placement) pr
    LEFT JOIN public.menu_unit_margins() um ON um.item_id = mi.id
    LEFT JOIN public.suggestion_stats st
           ON st.recommended_item_id = mi.id
          AND st.placement = p.placement
          AND st.source_item_id IS NOT DISTINCT FROM r.source_item_id
          AND st.daypart IS NULL
    WHERE s.enabled
      AND NOT p.held_out
      -- Never another restaurant's dish, whichever source proposed it.
      AND mi.venue_id = p.venue
      -- ---- Relevance first: a candidate is only scored if it belongs. ----
      -- Never volunteered: see reco_vetoed.
      AND NOT public.reco_vetoed(k.kind, mi.meal_role, r.curated_score > 0, p.at, p.placement)
      -- A reason to be here: the owner paired it, or the fit graph says it
      -- goes with something on the table (or after the meal). Popularity,
      -- co-occurrence and margin only ever rank what passed this.
      AND (r.curated_score > 0 OR EXISTS (
            SELECT 1 FROM public.reco_fit f
             WHERE f.candidate_kind = k.kind
               AND (f.venue_id IS NULL OR f.venue_id = p.venue)
               AND CASE WHEN p.placement = 'after_meal'
                        THEN f.context_kind = 'after_meal'
                        ELSE f.context_kind IN (SELECT ck.kind FROM context_kinds ck) END))
      -- Nothing that clashes with what is on the table, curated or not.
      AND NOT EXISTS (
            SELECT 1 FROM public.reco_clash c
             WHERE c.candidate_kind = k.kind
               AND (c.venue_id IS NULL OR c.venue_id = p.venue)
               AND c.context_kind IN (SELECT ck.kind FROM context_kinds ck))
      -- No second of a kind already in this round: we can add, not swap, so
      -- an "upgrade" to truffle fries next to regular fries is a second side.
      AND (p.placement = 'after_meal' OR k.kind NOT IN (SELECT kk.kind FROM cart_kinds kk))
      -- ---- Guardrails. Scoring cannot override any of these. ----
      AND public.menu_item_orderable(mi, p.now_time)
      -- Never re-suggest what is in the cart right now; beyond that, ask the
      -- role (a second coffee is ordinary café behaviour).
      AND NOT (mi.id = ANY(p.cart))
      -- No second soft drink each: once the table has as many cold drinks as
      -- people (this round or an earlier one), none is offered with the food.
      AND NOT (p.placement IN ('cart', 'item') AND mi.meal_role = 'cold_drink' AND p.cold_units >= p.people)
      AND NOT public.repeat_blocked(mi.id, _session_id)
      AND (r.rtype IN ('upgrade_to', 'add_on', 'after_meal')
           OR mi.subcategory_id NOT IN (SELECT cs.subcategory_id FROM cart_subcategories cs))
      -- Retired: shown fairly often, and even an optimistic reading of the
      -- record is below the floor.
      AND NOT (
        COALESCE(st.shown, 0) >= s.retire_after
        AND public.acceptance_retired(COALESCE(st.accepted, 0), COALESCE(st.shown, 0),
                                      pr.alpha0, pr.beta0, s.min_acceptance)
      )
      -- Never suggest around an allergen the guest has filtered out.
      AND NOT (mi.allergens && p.blocked_allergens)
      -- Coursing and the alcohol rule. See reco_role_fits.
      AND public.reco_role_fits(
            mi.meal_role,
            p.placement,
            CASE WHEN EXISTS (SELECT 1 FROM observed ob WHERE ob.item_id = mi.id)
                   OR EXISTS (SELECT 1 FROM observed_session obs WHERE obs.item_id = mi.id)
                   OR EXISTS (SELECT 1 FROM observed_family obf WHERE obf.item_id = mi.id)
                   OR EXISTS (SELECT 1 FROM learned lr WHERE lr.item_id = mi.id)
                 THEN 'observed' ELSE r.rtype END,
            r.curated_score > 0,
            p.cart,
            _session_id,
            p.at,
            p.no_alcohol)
      -- A kids' meal is for a child the menu cannot see: only when curated.
      AND (r.curated_score > 0 OR NOT EXISTS (
            SELECT 1 FROM public.subcategories ks
             WHERE ks.id = mi.subcategory_id
               AND ks.name ~* '(kid|djec|dječ|dijete|child)'))
  ),
  valued AS (
    SELECT e.*,
           e.p_accept * e.unit_cm * (1 - (1 - e.price_fit) * (1 - e.evidence)) AS expected_value
      FROM eligible e
  ),
  scored AS (
    SELECT v.*,
      -- Curated priority and observed strength stand in for "guests will take
      -- this". Once a pair has a record of its own they give way to it, down
      -- to a fifth, and measured expected profit decides. What tables taught
      -- it ranks on the curated scale: the stronger of the two counts.
      ( (1 - v.evidence) * (s.w_curated * GREATEST(v.curated_score, v.learned_score)
                            + s.w_observed * v.observed_score)
      -- ...and what its own record says, on the scale of a house priority:
      -- taken as often as suggestions are taken here = 0.5, at most 0.6 (a
      -- good house priority); beyond that, what it earns (below, with how
      -- often it is taken) decides. A pair guests keep taking rises; one they
      -- ignore falls; exploration can still give a new dish its turn.
      + v.evidence * s.w_curated * LEAST(0.6, 0.5 * v.p_accept / NULLIF(p.base_accept, 0))
      -- Expected profit: a light hand while it rests on assumptions, the
      -- full weight once the pair has a record.
      + s.w_value * (0.3 + 0.7 * v.evidence)
                  * COALESCE(v.expected_value / NULLIF(max(v.expected_value) OVER (), 0), 0)
      + (0.10 * COALESCE(v.margin_score, 0)::numeric / 100 - 0.05)
      + v.explore
      - v.load_penalty
      - v.diet_penalty
      - v.price_penalty
      - v.anchor_penalty
      - 0.15 * v.passed_over
      ) AS score
    FROM valued v
    CROSS JOIN s
    CROSS JOIN p
  ),
  /*
   * One of each before two of anything: the best stays first; after it, the
   * best of each other group with a pairing behind it (the house's, what
   * tables taught, or co-occurrence) comes before a second of any group, or a
   * filler with no pairing behind it, unless those lead by more than 0.15.
   * Burger: a drink, then fries. Pasta: a drink, then the salad. A dessert:
   * an espresso, a cappuccino — not a bottle of water for variety's sake.
   */
  diversified AS (
    SELECT sc.*,
           row_number() OVER (ORDER BY sc.score DESC, sc.price ASC, sc.id) AS overall,
           row_number() OVER (PARTITION BY sc.grp ORDER BY sc.score DESC, sc.price ASC, sc.id) AS grp_rank
      FROM scored sc
  )
  SELECT d.id, d.name, d.name_bs, d.name_ar, d.price, d.image_url, d.dietary_tags,
         d.rtype AS recommendation_type,
         d.rtype AS reason,
         d.source_item_id,
         d.suggested_quantity,
         round(d.score, 6) AS score,
         round(d.explore, 6) AS explore,
         round(d.explore_room, 6) AS explore_room,
         d.grp,
         d.kind,
         round(d.curated_score, 4) AS curated_score,
         round(d.learned_score, 4) AS learned_score,
         round(d.observed_score, 4) AS observed_score,
         round(d.evidence, 4) AS evidence,
         round(d.p_accept, 4) AS p_accept,
         (row_number() OVER (ORDER BY CASE WHEN d.overall = 1 THEN 1e9
                                           WHEN d.grp_rank = 1
                                                AND (d.curated_score > 0 OR d.learned_score > 0
                                                     OR d.rtype IN ('frequently_bought_together', 'after_meal'))
                                             THEN d.score
                                           ELSE d.score - 0.15 END DESC,
                                      d.score DESC, d.price ASC, d.id))::int AS ord
    FROM diversified d
   ORDER BY ord
   LIMIT (SELECT lim FROM p);
$$;


--
-- Name: reco_rank_scored_v4(uuid[], text, text, integer, uuid, text[], integer[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_rank_scored_v4(_cart_item_ids uuid[] DEFAULT '{}'::uuid[], _placement text DEFAULT 'cart'::text, _language text DEFAULT 'en'::text, _limit integer DEFAULT 4, _session_id uuid DEFAULT NULL::uuid, _exclude_allergens text[] DEFAULT '{}'::text[], _cart_quantities integer[] DEFAULT NULL::integer[]) RETURNS TABLE(id uuid, name text, name_bs text, name_ar text, price numeric, image_url text, dietary_tags text[], recommendation_type text, reason text, source_item_id uuid, suggested_quantity integer, score numeric, explore numeric, explore_room numeric, grp text, kind text, curated_score numeric, learned_score numeric, observed_score numeric, evidence numeric, p_accept numeric, ord integer, p_mean numeric, p_sd numeric, p_k numeric, base_accept numeric, coef_cur numeric, coef_val numeric, cm_factor numeric, score_fixed numeric)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH here AS (
    SELECT public.current_venue() AS venue
  ),
  s AS (
    SELECT
      COALESCE(recommendations_enabled, true) AS enabled,
      COALESCE(reco_weight_curated, 40)::numeric  / 100 AS w_curated,
      COALESCE(reco_weight_observed, 25)::numeric / 100 AS w_observed,
      (COALESCE(reco_weight_learned, 25) + COALESCE(reco_weight_margin, 10))::numeric / 100 AS w_value,
      COALESCE(reco_exploration, 15)::numeric     / 100 AS w_explore,
      COALESCE(reco_min_acceptance, 0.03)               AS min_acceptance,
      COALESCE(reco_retire_after_impressions, 60)       AS retire_after
    FROM public.restaurant_settings WHERE venue_id = (SELECT venue FROM here)
  ),
  -- Only this restaurant's dishes are on the table, whatever the request
  -- says: the cart and what the table ordered, less any other restaurant's.
  own AS (
    SELECT here.venue,
           ARRAY(SELECT c.id
                   FROM unnest(COALESCE(_cart_item_ids, '{}'::uuid[])) WITH ORDINALITY AS c(id, n)
                  WHERE NOT EXISTS (SELECT 1 FROM public.menu_items x
                                     WHERE x.id = c.id AND x.venue_id <> here.venue)
                  ORDER BY c.n) AS cart
      FROM here
  ),
  p AS (
    SELECT
      LEAST(GREATEST(COALESCE(_limit, 4), 1), 24) AS lim,
      own.venue,
      own.cart,
      CASE WHEN _placement IN ('cart', 'after_meal', 'item', 'tab') THEN _placement ELSE 'cart' END AS placement,
      CASE WHEN _language IN ('en', 'bs', 'ar') THEN _language ELSE 'en' END AS lang,
      public.reco_now() AS at,
      (public.reco_now() AT TIME ZONE 'Europe/Sarajevo')::time AS now_time,
      public.daypart_of(public.reco_now()) AS daypart,
      COALESCE(_session_id::text, 'anon') AS seed,
      public.guest_in_reco_holdout(_session_id) AS held_out,
      public.cart_diet(own.cart) AS diet,
      COALESCE(_exclude_allergens, '{}'::text[]) AS blocked_allergens,
      -- The wrapper adds 'alcohol' when the guest's diet filter excludes it.
      'alcohol' = ANY(COALESCE(_exclude_allergens, '{}'::text[])) AS no_alcohol,
      public.cart_has_drink(own.cart) AS has_drink,
      sc.ordered_item_ids,
      sc.served_item_ids,
      sc.minutes_since_served,
      -- The average line price includes what is in the cart right now, so the
      -- price check runs from the first round.
      (SELECT round((COALESCE(sc.running_total, 0) + COALESCE(sum(cm.price), 0))
                    / NULLIF(COALESCE(sc.line_count, 0) + count(cm.id), 0), 2)
         FROM public.menu_items cm
        WHERE cm.id = ANY(own.cart)) AS avg_line_price,
      -- Cart plus what the table already ordered: at the after-meal moment
      -- the cart is empty and this is all there is to pair against.
      (own.cart || ARRAY(SELECT t.id
                           FROM unnest(COALESCE(sc.ordered_item_ids, '{}'::uuid[])) WITH ORDINALITY AS t(id, n)
                          WHERE NOT EXISTS (SELECT 1 FROM public.menu_items x
                                             WHERE x.id = t.id AND x.venue_id <> own.venue)
                          ORDER BY t.n)) AS context,
      -- Portions on the table, this round and earlier ones: who is eating,
      -- and how many of them already have a drink.
      u.food_units,
      u.drink_units,
      -- Drinks for the grown-ups at the table: a child's meal is counted for
      -- the child's own drink (kids_qty), not for another lemonade.
      CASE WHEN GREATEST(COALESCE(sc.covers, 0), u.main_units) - u.kids_units >= 2
           THEN LEAST(GREATEST(GREATEST(COALESCE(sc.covers, 0), u.main_units) - u.kids_units - u.drink_units, 1), 6)
           ELSE 1 END AS table_qty,
      LEAST(GREATEST(u.kids_units, 1), 6) AS kids_qty,
      -- Cold drinks already on the table this visit (a combo comes with one),
      -- and how many people are eating: no second soft drink each.
      u.cold_units,
      GREATEST(COALESCE(sc.covers, 0), u.main_units, 1) AS people,
      -- The dish page asks about the dish first in the list; the rest is the cart.
      CASE WHEN _placement = 'item' AND cardinality(own.cart) > 1 THEN own.cart[1] END AS viewed,
      -- How often this restaurant's guests take a suggestion here at all: what
      -- a pair's own record is measured against.
      COALESCE((SELECT sp.alpha0 / NULLIF(sp.alpha0 + sp.beta0, 0)
                  FROM public.suggestion_priors sp
                 WHERE sp.recommended_item_id IS NULL
                   AND sp.venue_id = own.venue
                   AND sp.placement = CASE WHEN _placement IN ('cart', 'after_meal', 'item', 'tab') THEN _placement ELSE 'cart' END
                 LIMIT 1), 1.0 / 13) AS base_accept
    FROM public.session_context(_session_id) sc
    CROSS JOIN own
    CROSS JOIN LATERAL (
      SELECT COALESCE(sum(l.qty) FILTER (WHERE mi.meal_role = 'main'), 0)::int AS main_units,
             COALESCE(sum(l.qty) FILTER (WHERE mi.meal_role IN ('main', 'starter', 'side')
                                           OR (mi.meal_role IS NULL AND mi.station = 'kitchen')), 0)::int AS food_units,
             COALESCE(sum(l.qty) FILTER (WHERE public.role_is_drink(mi.meal_role)
                                           OR (mi.meal_role IS NULL AND mi.station = 'bar')), 0)::int AS drink_units,
             COALESCE(sum(l.qty) FILTER (WHERE mi.meal_role = 'cold_drink'
                                           OR (mi.meal_role IS NULL AND mi.station = 'bar')
                                           OR mi.name ~* '\mcombo\M'), 0)::int AS cold_units,
             COALESCE(sum(l.qty) FILTER (WHERE ks.name ~* '(kid|djec|dječ|dijete|child)'
                                           AND mi.name !~* '\mcombo\M'), 0)::int AS kids_units
        FROM (
          SELECT c.item_id, LEAST(GREATEST(COALESCE(c.qty, 1), 1), 10) AS qty
            FROM unnest(COALESCE(_cart_item_ids, '{}'::uuid[]), COALESCE(_cart_quantities, '{}'::int[]))
                 AS c(item_id, qty)
           WHERE c.item_id IS NOT NULL
          UNION ALL
          SELECT oi.menu_item_id, oi.quantity
            FROM public.order_items oi
            JOIN public.orders o ON o.id = oi.order_id
           WHERE _session_id IS NOT NULL
             AND o.table_session_id = _session_id
             AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
        ) l
        JOIN public.menu_items mi ON mi.id = l.item_id
        LEFT JOIN public.subcategories ks ON ks.id = mi.subcategory_id
       WHERE mi.venue_id = own.venue
    ) u
  ),
  -- How overloaded the kitchen is right now. Biases AWAY from slow dishes
  -- under load; never hides anything.
  load AS (
    SELECT COALESCE(max(kl.load_factor), 0) AS factor
      FROM public.kitchen_load() kl
     WHERE kl.station = 'kitchen'
  ),
  -- What kind of thing each dish is (see reco_kind), and the kinds on the table.
  kinds AS (
    SELECT mi.id, public.reco_kind(mi.name, sub.name, mi.meal_role, mi.station) AS kind
      FROM public.menu_items mi
      LEFT JOIN public.subcategories sub ON sub.id = mi.subcategory_id
     WHERE mi.venue_id = (SELECT venue FROM here)
  ),
  context_kinds AS (
    SELECT DISTINCT k.kind FROM kinds k, p WHERE k.id = ANY(p.context)
  ),
  cart_subcategories AS (
    SELECT DISTINCT mi.subcategory_id
      FROM public.menu_items mi, p
     WHERE mi.id = ANY(p.cart)
  ),
  -- What a section rule may match: the cart, or on the running tab (where
  -- the cart is usually empty) what the table has ordered.
  rule_subcategories AS (
    SELECT DISTINCT mi.subcategory_id
      FROM public.menu_items mi, p
     WHERE mi.id = ANY(CASE WHEN p.placement = 'tab' THEN p.context ELSE p.cart END)
  ),
  curated AS (
    SELECT r.recommended_item_id AS item_id,
           -- house pairing source: a section rule names the cart dish it matched
           COALESCE(r.source_item_id,
                    (SELECT ci.id FROM public.menu_items ci
                      WHERE ci.id = ANY(CASE WHEN p.placement = 'tab' THEN p.context ELSE p.cart END)
                        AND ci.subcategory_id = r.source_subcategory_id
                      ORDER BY ci.price DESC, ci.id LIMIT 1)) AS source_item_id,
           r.recommendation_type AS rtype,
           max(r.priority)::numeric / 100 AS curated_score
      FROM public.menu_item_recommendations r, p
     WHERE r.enabled
       AND (r.language IS NULL OR r.language = p.lang)
       AND (r.start_time IS NULL OR p.now_time >= r.start_time)
       AND (r.end_time IS NULL OR p.now_time <= r.end_time)
       -- `alternative` is for the substitution path only.
       AND r.recommendation_type <> 'alternative'
       AND (
         (p.placement = 'after_meal' AND r.recommendation_type = 'after_meal')
         OR (p.placement <> 'after_meal' AND r.recommendation_type <> 'after_meal'
             AND (r.source_item_id = ANY(p.context)
                  OR r.source_subcategory_id IN (SELECT rs.subcategory_id FROM rule_subcategories rs)))
       )
     GROUP BY 1, 2, 3
  ),
  -- Visit-grain pairs, for the after-meal moment.
  observed_session AS (
    SELECT sa.item_b AS item_id,
           sa.item_a AS source_item_id,
           'after_meal'::text AS rtype,
           public.pair_strength(sa.eb05) AS observed_score
      FROM public.session_item_affinity sa, p
     WHERE sa.item_a = ANY(p.context)
       AND p.placement = 'after_meal'
       AND sa.eb05 > 1
  ),
  -- Order-grain pairs, for the cart and the dish page.
  observed AS (
    SELECT a.item_b AS item_id,
           a.item_a AS source_item_id,
           'frequently_bought_together'::text AS rtype,
           public.pair_strength(a.eb05) AS observed_score
      FROM public.menu_item_affinity a, p
     WHERE a.item_a = ANY(p.context)
       AND p.placement <> 'after_meal'
       AND a.eb05 > 1
  ),
  -- The sections on the table, each represented by its dearest dish there.
  context_sections AS (
    SELECT DISTINCT ON (mi.subcategory_id) mi.subcategory_id, mi.id AS source_item_id
      FROM public.menu_items mi, p
     WHERE mi.id = ANY(p.context) AND mi.subcategory_id IS NOT NULL
     ORDER BY mi.subcategory_id, mi.price DESC, mi.id
  ),
  /*
   * Section evidence, for dishes with no pair history of their own: a section
   * that goes with one on the table, offered as the dish that section sells
   * in this daypart. 0.6 × section strength × the dish's daypart share.
   */
  observed_family AS (
    SELECT sh.item_id,
           cs.source_item_id,
           'frequently_bought_together'::text AS rtype,
           round(0.6 * public.pair_strength(sf.eb05) * sh.share, 6) AS observed_score
      FROM context_sections cs
      JOIN public.subcategory_affinity sf ON sf.sub_a = cs.subcategory_id AND sf.eb05 > 1
      JOIN public.item_section_share sh ON sh.subcategory_id = sf.sub_b
      CROSS JOIN p
     WHERE p.placement <> 'after_meal'
       AND sh.daypart = p.daypart
       AND sh.share > 0
  ),
  /*
   * What tables taught it (reco_learned_pairs): dishes that tables with a
   * dish on this table — or, failing a record of its own, with a dish of
   * its section or kind — went on to order, beyond chance and from at least
   * three tables. Proposes and ranks; the gate below still decides.
   */
  learned AS (
    SELECT lp.item_id,
           lp.source_item_id,
           CASE WHEN p.placement = 'after_meal' THEN 'after_meal' ELSE 'frequently_bought_together' END::text AS rtype,
           lp.strength AS learned_score
      FROM p
      CROSS JOIN LATERAL public.reco_learned_pairs(p.context, p.at) lp
     WHERE lp.strength > 0
  ),
  -- Basket completion: a cart with food and no drink is a gap no pair table
  -- can see, because it is about something ABSENT.
  cart_kinds AS (
    SELECT DISTINCT k.kind FROM kinds k, p WHERE k.id = ANY(p.cart)
  ),
  /*
   * The fit graph also proposes, so that on the first night — no history,
   * nothing curated for this section — the right kind of thing is still on
   * the shortlist: a croissant for a fresh juice, a salad for a risotto.
   * It proposes and adds nothing to the score: fitting is the entry ticket,
   * not a merit, so margin and the price rule choose among these.
   */
  grammar AS (
    SELECT k.id AS item_id,
           (SELECT ci.id FROM public.menu_items ci JOIN kinds ck ON ck.id = ci.id
             WHERE ci.id = ANY(p.context) AND ck.kind = f.context_kind
             ORDER BY ci.price DESC, ci.id LIMIT 1) AS source_item_id,
           'goes_with'::text AS rtype,
           0::numeric AS observed_score
      FROM kinds k
      JOIN public.reco_fit f ON f.candidate_kind = k.kind
                             AND (f.venue_id IS NULL OR f.venue_id = (SELECT venue FROM here))
      CROSS JOIN p
     WHERE (p.placement = 'after_meal' AND f.context_kind = 'after_meal')
        OR (p.placement <> 'after_meal' AND f.context_kind IN (SELECT ck.kind FROM context_kinds ck))
  ),
  completion AS (
    SELECT mi.id AS item_id,
           -- The dish it is for, so the card can say "Goes with your burger".
           (SELECT ci.id FROM public.menu_items ci
             WHERE ci.id = ANY(p.context) AND ci.station = 'kitchen'
               AND ci.meal_role IS DISTINCT FROM 'dessert'
             ORDER BY ci.price DESC, ci.id LIMIT 1) AS source_item_id,
           'add_on'::text AS rtype,
           0.55::numeric AS observed_score
      FROM public.menu_items mi, p
     WHERE ((p.placement IN ('cart', 'item') AND cardinality(p.cart) > 0 AND NOT p.has_drink
             AND p.cold_units < p.people)
            -- On the running tab: the table ordered food and nothing to drink.
            OR (p.placement = 'tab' AND p.food_units > 0 AND p.drink_units = 0))
       AND mi.venue_id = p.venue
       AND public.role_is_drink(mi.meal_role)
  ),
  fallback AS (
    SELECT pop.menu_item_id AS item_id,
           NULL::uuid AS source_item_id,
           -- Labelled for what it is everywhere, the after-meal moment included.
           'popular'::text AS rtype,
           (0.08 + 0.02 * COALESCE(pop.relative, 1))::numeric AS observed_score
      FROM p
      CROSS JOIN LATERAL public.popular_items_for_daypart(p.daypart, 12, 45) pop
     WHERE NOT EXISTS (SELECT 1 FROM curated c WHERE c.item_id = pop.menu_item_id)
       AND NOT EXISTS (SELECT 1 FROM observed o WHERE o.item_id = pop.menu_item_id)
       AND NOT EXISTS (SELECT 1 FROM observed_family f WHERE f.item_id = pop.menu_item_id)
       AND NOT EXISTS (SELECT 1 FROM learned l WHERE l.item_id = pop.menu_item_id)
  ),
  candidates AS (
    SELECT item_id, source_item_id, rtype, curated_score, 0::numeric AS observed_score,
           0::numeric AS learned_score FROM curated
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM observed
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM observed_session
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM observed_family
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, 0::numeric, learned_score FROM learned
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM grammar
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM completion
    UNION ALL
    SELECT item_id, source_item_id, rtype, 0::numeric, observed_score, 0::numeric FROM fallback
  ),
  rolled AS (
    SELECT item_id,
           -- Say where it came from, strongest claim first: the owner's pairing
           -- or what tables taught it, whichever is stronger, then evidence,
           -- then completing the order, then the fit graph, then popularity.
           (array_agg(source_item_id ORDER BY GREATEST(curated_score, learned_score) DESC NULLS LAST,
                      CASE rtype WHEN 'frequently_bought_together' THEN 0 WHEN 'after_meal' THEN 0
                                 WHEN 'add_on' THEN 1 WHEN 'goes_with' THEN 2 ELSE 3 END,
                      observed_score DESC))[1] AS source_item_id,
           (array_agg(rtype ORDER BY GREATEST(curated_score, learned_score) DESC,
                      CASE rtype WHEN 'frequently_bought_together' THEN 0 WHEN 'after_meal' THEN 0
                                 WHEN 'add_on' THEN 1 WHEN 'goes_with' THEN 2 ELSE 3 END,
                      observed_score DESC))[1] AS rtype,
           max(curated_score)  AS curated_score,
           max(observed_score) AS observed_score,
           max(learned_score)  AS learned_score,
           -- The owner's own add-on for a dish on the table: chicken on the pasta.
           bool_or(rtype = 'add_on' AND curated_score > 0) AS curated_add_on
      FROM candidates
     GROUP BY item_id
  ),
  -- Everything that passed the guardrails, with what scoring needs.
  eligible AS (
    SELECT
      mi.id, mi.name, mi.name_bs, mi.name_ar, mi.price, mi.image_url, mi.dietary_tags,
      mi.margin_score,
      r.rtype, r.source_item_id, r.curated_score, r.observed_score, r.learned_score,
      -- Drinks for the table: one for each person still without one, when the
      -- whole order is in view (the cart before sending, or the running tab).
      CASE WHEN p.placement IN ('cart', 'tab') AND public.role_is_drink(mi.meal_role)
           THEN CASE WHEN EXISTS (SELECT 1 FROM public.menu_items si
                                    JOIN public.subcategories ss ON ss.id = si.subcategory_id
                                   WHERE si.id = r.source_item_id
                                     AND ss.name ~* '(kid|djec|dječ|dijete|child)')
                     THEN p.kids_qty ELSE p.table_qty END
           ELSE 1 END AS suggested_quantity,
      k.kind,
      public.reco_kind_group(k.kind) AS grp,
      -- How far exploration can lift this dish (the draw below is a share of it).
      -- v4: no blind novelty bonus; the posterior draw above explores.
      0::numeric AS explore_room,
      -- The dish page answers "what goes with THIS?": something that only goes
      -- with another dish in the cart is pushed down, not hidden.
      CASE
        WHEN p.viewed IS NULL OR r.source_item_id IS NOT DISTINCT FROM p.viewed THEN 0
        WHEN EXISTS (SELECT 1 FROM public.reco_fit vf JOIN kinds vk ON vk.id = p.viewed
                      WHERE vf.context_kind = vk.kind AND vf.candidate_kind = k.kind
                        AND (vf.venue_id IS NULL OR vf.venue_id = p.venue)) THEN 0
        ELSE 0.60
      END AS anchor_penalty,
      /*
       * How likely a guest is to take something at this price next to this
       * meal, before there is any record to say. Up to a comfortable share of
       * the table's average line (40% for a drink or side, 80% for a dessert
       * or starter, 100% for a main) price does not matter; beyond it the
       * chance falls with the square of the overshoot, so past that point a
       * dearer dish is expected to earn less, not more. It fades as the
       * pair's own record grows.
       */
      CASE WHEN p.avg_line_price IS NULL OR p.avg_line_price <= 0 OR mi.price <= 0 THEN 1
           ELSE LEAST(1, GREATEST(0.01, power(
                  (CASE WHEN mi.meal_role = 'main' THEN 1.0
                        WHEN mi.meal_role IN ('dessert', 'starter') THEN 0.8
                        ELSE 0.4 END) * p.avg_line_price / mi.price, 2)))
      END AS price_fit,
      COALESCE(st.shown, 0) AS shown,
      -- v4: a draw from the pair's posterior in this guest's language (reco_posterior_v4),
      -- as far from its mean as the exploration dial allows (15 = a full Thompson draw,
      -- 0 = the mean). Stable for the visit: the seed is the table session.
      LEAST(1, GREATEST(0.001, pv.mean + (s.w_explore / 0.15) * pv.z * pv.sd)) AS p_accept,
      pv.mean AS p_mean,
      pv.sd AS p_sd,
      s.w_explore / 0.15 AS p_k,
      -- Never zero for a missing food cost: menu_unit_margins() falls back
      -- to the role's default cost share.
      COALESCE(um.unit_cm, mi.price * (1 - public.default_cost_share(mi.meal_role)), 0) AS unit_cm,
      -- How much of the acceptance estimate is evidence (pair, then dish)
      -- rather than prior: 0 with no history, towards 1 with plenty.
      1 - ((pr.alpha0 + pr.beta0) / (pr.alpha0 + pr.beta0 + COALESCE(st.shown, 0)))
          * (50.0 / (50 + COALESCE(pr.item_shown, 0))) AS evidence,
      -- Sightings this visit that the guest passed on.
      (SELECT count(*)
         FROM public.recommendation_decisions d
         JOIN public.recommendation_impressions i ON i.decision_id = d.id
        WHERE _session_id IS NOT NULL
          AND d.session_id = _session_id
          AND d.chosen_item_id = mi.id
          AND NOT EXISTS (SELECT 1 FROM public.suggestion_conversions sc WHERE sc.decision_id = d.id)
      ) AS passed_over,
      0::numeric AS explore,
      -- Kitchen load: only once the kitchen is genuinely behind, only against
      -- slow dishes, never against the bar.
      CASE
        WHEN mi.station = 'bar' THEN 0
        WHEN (SELECT factor FROM load) <= 1 THEN 0
        ELSE LEAST(0.35,
               0.05 * ((SELECT factor FROM load) - 1)
                    * (COALESCE((SELECT e.minutes FROM public.item_prep_estimate(mi.id) e), 8) / 10.0))
      END AS load_penalty,
      -- Inferred diet: a nudge, not a wall; one salad must not hide the meat
      -- from the rest of the table. Never against the owner's own add-on for
      -- a dish on the table: where every pasta and risotto is
      -- vegetarian, so the inferred diet buried the chicken that exists to go
      -- on them. A guest's own filter (_require_tags) still removes it.
      CASE
        WHEN p.diet IS NULL THEN 0
        WHEN r.curated_add_on THEN 0
        WHEN p.diet = 'vegan' AND 'vegan' = ANY(mi.dietary_tags) THEN 0
        WHEN p.diet = 'vegetarian'
             AND ('vegetarian' = ANY(mi.dietary_tags) OR 'vegan' = ANY(mi.dietary_tags)) THEN 0
        ELSE 0.30
      END AS diet_penalty,
      -- Price proportionality. Something that goes WITH the meal should cost
      -- clearly less than the table's average line; another main may cost
      -- half as much again. Capped, so it pushes down rather than hides.
      CASE
        WHEN p.avg_line_price IS NULL OR p.avg_line_price <= 0 THEN 0
        -- A dessert or a starter is a course of its own, not a side: it may
        -- cost a little more than the average line before this bites.
        WHEN mi.meal_role IN ('dessert', 'starter') THEN
          CASE
            WHEN mi.price <= p.avg_line_price * 1.2 THEN 0
            ELSE LEAST(0.25, 0.30 * (mi.price / p.avg_line_price - 1.2))
          END
        WHEN mi.meal_role IS NOT NULL AND mi.meal_role <> 'main' THEN
          CASE
            WHEN mi.price <= p.avg_line_price * 0.75 THEN 0
            ELSE LEAST(0.25, 0.30 * (mi.price / p.avg_line_price - 0.75))
          END
        WHEN mi.price <= p.avg_line_price * 1.5 THEN 0
        ELSE LEAST(0.30, 0.15 * (mi.price / p.avg_line_price - 1.5))
      END AS price_penalty
    FROM rolled r
    JOIN public.menu_items mi ON mi.id = r.item_id
    JOIN kinds k ON k.id = mi.id
    CROSS JOIN p
    CROSS JOIN s
    CROSS JOIN LATERAL public.suggestion_prior(mi.id, p.placement) pr
    CROSS JOIN LATERAL public.reco_posterior_v4(mi.id, p.placement, r.source_item_id, p.daypart, p.lang, p.seed) pv
    LEFT JOIN public.menu_unit_margins() um ON um.item_id = mi.id
    LEFT JOIN public.suggestion_stats st
           ON st.recommended_item_id = mi.id
          AND st.placement = p.placement
          AND st.source_item_id IS NOT DISTINCT FROM r.source_item_id
          AND st.daypart IS NULL
    WHERE s.enabled
      AND NOT p.held_out
      -- Never another restaurant's dish, whichever source proposed it.
      AND mi.venue_id = p.venue
      -- ---- Relevance first: a candidate is only scored if it belongs. ----
      -- Never volunteered: see reco_vetoed.
      AND NOT public.reco_vetoed(k.kind, mi.meal_role, r.curated_score > 0, p.at, p.placement)
      -- A reason to be here: the owner paired it, or the fit graph says it
      -- goes with something on the table (or after the meal). Popularity,
      -- co-occurrence and margin only ever rank what passed this.
      AND (r.curated_score > 0 OR EXISTS (
            SELECT 1 FROM public.reco_fit f
             WHERE f.candidate_kind = k.kind
               AND (f.venue_id IS NULL OR f.venue_id = p.venue)
               AND CASE WHEN p.placement = 'after_meal'
                        THEN f.context_kind = 'after_meal'
                        ELSE f.context_kind IN (SELECT ck.kind FROM context_kinds ck) END))
      -- Nothing that clashes with what is on the table, curated or not.
      AND NOT EXISTS (
            SELECT 1 FROM public.reco_clash c
             WHERE c.candidate_kind = k.kind
               AND (c.venue_id IS NULL OR c.venue_id = p.venue)
               AND c.context_kind IN (SELECT ck.kind FROM context_kinds ck))
      -- No second of a kind already in this round: we can add, not swap, so
      -- an "upgrade" to truffle fries next to regular fries is a second side.
      AND (p.placement = 'after_meal' OR k.kind NOT IN (SELECT kk.kind FROM cart_kinds kk))
      -- ---- Guardrails. Scoring cannot override any of these. ----
      AND public.menu_item_orderable(mi, p.now_time)
      -- Never re-suggest what is in the cart right now; beyond that, ask the
      -- role (a second coffee is ordinary café behaviour).
      AND NOT (mi.id = ANY(p.cart))
      -- No second soft drink each: once the table has as many cold drinks as
      -- people (this round or an earlier one), none is offered with the food.
      AND NOT (p.placement IN ('cart', 'item') AND mi.meal_role = 'cold_drink' AND p.cold_units >= p.people)
      AND NOT public.repeat_blocked(mi.id, _session_id)
      AND (r.rtype IN ('upgrade_to', 'add_on', 'after_meal')
           OR mi.subcategory_id NOT IN (SELECT cs.subcategory_id FROM cart_subcategories cs))
      -- Retired: shown fairly often, and even an optimistic reading of the
      -- record is below the floor.
      AND NOT (
        COALESCE(st.shown, 0) >= s.retire_after
        AND public.acceptance_retired(COALESCE(st.accepted, 0), COALESCE(st.shown, 0),
                                      pr.alpha0, pr.beta0, s.min_acceptance)
      )
      -- Never suggest around an allergen the guest has filtered out.
      AND NOT (mi.allergens && p.blocked_allergens)
      -- Coursing and the alcohol rule. See reco_role_fits.
      AND public.reco_role_fits(
            mi.meal_role,
            p.placement,
            CASE WHEN EXISTS (SELECT 1 FROM observed ob WHERE ob.item_id = mi.id)
                   OR EXISTS (SELECT 1 FROM observed_session obs WHERE obs.item_id = mi.id)
                   OR EXISTS (SELECT 1 FROM observed_family obf WHERE obf.item_id = mi.id)
                   OR EXISTS (SELECT 1 FROM learned lr WHERE lr.item_id = mi.id)
                 THEN 'observed' ELSE r.rtype END,
            r.curated_score > 0,
            p.cart,
            _session_id,
            p.at,
            p.no_alcohol)
      -- A kids' meal is for a child the menu cannot see: only when curated.
      AND (r.curated_score > 0 OR NOT EXISTS (
            SELECT 1 FROM public.subcategories ks
             WHERE ks.id = mi.subcategory_id
               AND ks.name ~* '(kid|djec|dječ|dijete|child)'))
  ),
  valued AS (
    SELECT e.*,
           e.p_accept * e.unit_cm * (1 - (1 - e.price_fit) * (1 - e.evidence)) AS expected_value
      FROM eligible e
  ),
  scored AS (
    SELECT v.*,
      -- Curated priority and observed strength stand in for "guests will take
      -- this". Once a pair has a record of its own they give way to it, down
      -- to a fifth, and measured expected profit decides. What tables taught
      -- it ranks on the curated scale: the stronger of the two counts.
      ( (1 - v.evidence) * (s.w_curated * GREATEST(v.curated_score, v.learned_score)
                            + s.w_observed * v.observed_score)
      -- ...and what its own record says, on the scale of a house priority:
      -- taken as often as suggestions are taken here = 0.5, at most 0.6 (a
      -- good house priority); beyond that, what it earns (below, with how
      -- often it is taken) decides. A pair guests keep taking rises; one they
      -- ignore falls; exploration can still give a new dish its turn.
      + v.evidence * s.w_curated * LEAST(0.6, 0.5 * v.p_accept / NULLIF(p.base_accept, 0))
      -- Expected profit: a light hand while it rests on assumptions, the
      -- full weight once the pair has a record.
      + s.w_value * (0.3 + 0.7 * v.evidence)
                  * COALESCE(v.expected_value / NULLIF(max(v.expected_value) OVER (), 0), 0)
      + (0.10 * COALESCE(v.margin_score, 0)::numeric / 100 - 0.05)
      + v.explore
      - v.load_penalty
      - v.diet_penalty
      - v.price_penalty
      - v.anchor_penalty
      - 0.15 * v.passed_over
      ) AS score,
      v.evidence * s.w_curated AS coef_cur,
      s.w_value * (0.3 + 0.7 * v.evidence) AS coef_val,
      v.unit_cm * (1 - (1 - v.price_fit) * (1 - v.evidence)) AS cm_factor,
      p.base_accept AS base_acc,
      COALESCE(LEAST(0.6, 0.5 * v.p_accept / NULLIF(p.base_accept, 0)), 0) AS cur_share,
      COALESCE(v.expected_value / NULLIF(max(v.expected_value) OVER (), 0), 0) AS ev_share
    FROM valued v
    CROSS JOIN s
    CROSS JOIN p
  ),
  /*
   * One of each before two of anything: the best stays first; after it, the
   * best of each other group with a pairing behind it (the house's, what
   * tables taught, or co-occurrence) comes before a second of any group, or a
   * filler with no pairing behind it, unless those lead by more than 0.15.
   * Burger: a drink, then fries. Pasta: a drink, then the salad. A dessert:
   * an espresso, a cappuccino — not a bottle of water for variety's sake.
   */
  diversified AS (
    SELECT sc.*,
           row_number() OVER (ORDER BY sc.score DESC, sc.price ASC, sc.id) AS overall,
           row_number() OVER (PARTITION BY sc.grp ORDER BY sc.score DESC, sc.price ASC, sc.id) AS grp_rank
      FROM scored sc
  )
  SELECT d.id, d.name, d.name_bs, d.name_ar, d.price, d.image_url, d.dietary_tags,
         d.rtype AS recommendation_type,
         d.rtype AS reason,
         d.source_item_id,
         d.suggested_quantity,
         round(d.score, 6) AS score,
         round(d.explore, 6) AS explore,
         round(d.explore_room, 6) AS explore_room,
         d.grp,
         d.kind,
         round(d.curated_score, 4) AS curated_score,
         round(d.learned_score, 4) AS learned_score,
         round(d.observed_score, 4) AS observed_score,
         round(d.evidence, 4) AS evidence,
         round(d.p_accept, 4) AS p_accept,
         (row_number() OVER (ORDER BY CASE WHEN d.overall = 1 THEN 1e9
                                           WHEN d.grp_rank = 1
                                                AND (d.curated_score > 0 OR d.learned_score > 0
                                                     OR d.rtype IN ('frequently_bought_together', 'after_meal'))
                                             THEN d.score
                                           ELSE d.score - 0.15 END DESC,
                                      d.score DESC, d.price ASC, d.id))::int AS ord,
         round(d.p_mean, 6) AS p_mean,
         round(d.p_sd, 6) AS p_sd,
         round(d.p_k, 4) AS p_k,
         round(d.base_acc, 6) AS base_accept,
         round(d.coef_cur, 6) AS coef_cur,
         round(d.coef_val, 6) AS coef_val,
         round(d.cm_factor, 6) AS cm_factor,
         round(d.score - d.coef_cur * d.cur_share - d.coef_val * d.ev_share, 6) AS score_fixed
    FROM diversified d
   ORDER BY ord
   LIMIT (SELECT lim FROM p);
$$;


--
-- Name: reco_role_fits(public.meal_role, text, text, boolean, uuid[], uuid, timestamp with time zone, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_role_fits(_candidate_role public.meal_role, _placement text, _rtype text, _is_curated boolean, _cart uuid[], _session_id uuid, _at timestamp with time zone DEFAULT now(), _no_alcohol boolean DEFAULT false) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_evidence boolean := COALESCE(_rtype IN ('observed', 'frequently_bought_together'), false);
  v_cart_main boolean;
  v_cart_starter boolean;
  v_cart_drink boolean;
  v_cart_dessert boolean;
  v_visit_drink boolean;
  v_visit_meal boolean;
  v_morning boolean := EXTRACT(HOUR FROM (COALESCE(_at, now()) AT TIME ZONE 'Europe/Sarajevo')) < 11;
BEGIN
  -- Halal and alcohol-free: menu_items_no_alcohol makes such a dish
  -- impossible; this keeps the ranker from ever being the thing that offers one.
  IF _candidate_role = 'alcohol' THEN
    RETURN false;
  END IF;

  SELECT COALESCE(bool_or(mi.meal_role = 'main'), false),
         COALESCE(bool_or(mi.meal_role = 'starter'), false),
         -- An unclassified bar item still counts as a drink, and so does a
         -- combo, which comes with one.
         COALESCE(bool_or(public.role_is_drink(mi.meal_role)
                          OR (mi.meal_role IS NULL AND mi.station = 'bar')
                          OR mi.name ~* '\mcombo\M'), false),
         COALESCE(bool_or(mi.meal_role = 'dessert'), false)
    INTO v_cart_main, v_cart_starter, v_cart_drink, v_cart_dessert
    FROM public.menu_items mi
   WHERE mi.id = ANY(COALESCE(_cart, '{}'::uuid[]));

  IF _placement = 'tab' THEN
    IF NOT COALESCE(public.role_is_drink(_candidate_role), false) THEN
      RETURN false;
    END IF;
    SELECT COALESCE(bool_or(public.role_is_drink(mi.meal_role)
                            OR (mi.meal_role IS NULL AND mi.station = 'bar')
                            OR mi.name ~* '\mcombo\M'), false),
           COALESCE(bool_or(mi.meal_role IN ('main', 'starter')), false)
      INTO v_visit_drink, v_visit_meal
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
      JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     WHERE o.table_session_id = _session_id
       AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed');
    IF COALESCE(v_visit_drink, false) OR v_cart_drink THEN
      RETURN false;
    END IF;
    RETURN _candidate_role = 'cold_drink'
        OR v_morning
        OR NOT (COALESCE(v_visit_meal, false) OR v_cart_main OR v_cart_starter);
  END IF;

  IF COALESCE(_is_curated, false) THEN
    -- The owner chose the pairing, so the moment is theirs to decide — but a
    -- second serving of the same course is never what they meant, and a cake
    -- or a croissant next to a meal still in the cart belongs after it.
    RETURN NOT (
         COALESCE(public.role_is_drink(_candidate_role) AND v_cart_drink, false)
      OR COALESCE(_candidate_role = 'main' AND v_cart_main, false)
      OR COALESCE(_candidate_role = 'dessert' AND (v_cart_dessert OR v_cart_main OR v_cart_starter), false)
    );
  END IF;

  IF _placement = 'after_meal' THEN
    IF _candidate_role IN ('dessert', 'hot_drink') THEN
      RETURN true;
    END IF;
    IF _candidate_role = 'cold_drink' THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.order_items oi
          JOIN public.orders o ON o.id = oi.order_id
          JOIN public.menu_items mi ON mi.id = oi.menu_item_id
         WHERE o.table_session_id = _session_id
           AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
           AND (public.role_is_drink(mi.meal_role) OR (mi.meal_role IS NULL AND mi.station = 'bar'))
      ) OR v_cart_drink INTO v_visit_drink;
      RETURN NOT v_visit_drink;
    END IF;
    RETURN false;
  END IF;

  IF _candidate_role IS NULL THEN
    RETURN v_evidence;
  END IF;

  RETURN CASE _candidate_role
    WHEN 'hot_drink'  THEN NOT v_cart_drink AND (NOT (v_cart_main OR v_cart_starter) OR v_morning)
    WHEN 'cold_drink' THEN NOT v_cart_drink
    WHEN 'side'       THEN v_cart_main
    WHEN 'starter'    THEN v_cart_main
    WHEN 'main'       THEN NOT (v_cart_main OR v_cart_starter)
    -- Coffee and cake: something sweet for a cart of drinks only; with a
    -- meal it waits for the after-meal moment.
    WHEN 'dessert'    THEN NOT (v_cart_main OR v_cart_starter OR v_cart_dessert)
    ELSE false
  END;
END;
$$;


--
-- Name: reco_vetoed(text, public.meal_role, boolean, timestamp with time zone, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reco_vetoed(_kind text, _role public.meal_role, _curated boolean, _at timestamp with time zone, _placement text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT COALESCE(_role = 'alcohol', false)
      OR (_kind = 'breakfast' AND h NOT BETWEEN 5 AND 11)
      OR (_kind = 'dessert' AND h BETWEEN 5 AND 10)
      OR (_kind = 'pastry' AND (h >= 18 OR h < 5))
      OR (_placement = 'after_meal' AND _kind = 'pastry' AND h BETWEEN 5 AND 10)
      OR (NOT COALESCE(_curated, false)
          AND (_kind IN ('no_suggest', 'sharing', 'kids', 'combo') OR COALESCE(_role = 'main', false)))
    FROM (SELECT EXTRACT(HOUR FROM (COALESCE(_at, now()) AT TIME ZONE 'Europe/Sarajevo')) AS h) x;
$$;


--
-- Name: recommendation_engine_health(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recommendation_engine_health() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v jsonb;
  v_learning jsonb;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Every learned counter is one restaurant's (20261030130000).
  SELECT jsonb_build_object(
    'tables', COALESCE((SELECT r.tables FROM (SELECT * FROM public.reco_learning WHERE venue_id = v_venue) r
                         WHERE r.ctx_level = 'all' AND r.ctx_key = '*' AND r.item_id IS NULL), 0),
    'dish_pairs', (SELECT count(*) FROM (SELECT * FROM public.reco_learning WHERE venue_id = v_venue) r
                     JOIN public.menu_items mi ON mi.id = r.item_id
                    WHERE r.ctx_level = 'item' AND r.item_id IS NOT NULL AND r.tables >= 3
                      AND r.ctx_key < r.item_id::text
                      AND mi.venue_id = v_venue),
    'family_pairs', (SELECT count(*) FROM (SELECT * FROM public.reco_learning WHERE venue_id = v_venue) r
                       JOIN public.menu_items mi ON mi.id = r.item_id
                      WHERE r.ctx_level IN ('section', 'kind') AND r.item_id IS NOT NULL AND r.tables >= 3
                        AND mi.venue_id = v_venue),
    'last_learned_at', (SELECT max(r.last_at) FROM (SELECT * FROM public.reco_learning WHERE venue_id = v_venue) r
                          JOIN public.menu_items mi ON mi.id::text = r.ctx_key
                         WHERE r.ctx_level = 'item'
                           AND mi.venue_id = v_venue),
    'refreshed_at', (SELECT m.last_run_at FROM public.maintenance_runs m WHERE m.job = 'menu_intelligence'),
    'scheduler', CASE WHEN EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
                      THEN 'pg_cron and staff screens' ELSE 'staff screens' END
  ) INTO v_learning;

  SELECT jsonb_build_object(
    'enabled', COALESCE(s.recommendations_enabled, true),
    'weights', jsonb_build_object(
      'curated',  s.reco_weight_curated,
      'observed', s.reco_weight_observed,
      'learned',  s.reco_weight_learned,
      'margin',   s.reco_weight_margin,
      'exploration', s.reco_exploration
    ),
    'retire_below_acceptance_pct', round(100 * s.reco_min_acceptance, 1),
    'retire_after_impressions', s.reco_retire_after_impressions,
    'alcohol_from', s.reco_alcohol_from,
    'curated_rules', (SELECT count(*) FROM public.menu_item_recommendations r
                        JOIN public.menu_items mi ON mi.id = r.recommended_item_id
                       WHERE r.enabled AND mi.venue_id = v_venue),
    'learned_pairs', (SELECT count(*) FROM public.menu_item_affinity a
                        JOIN public.menu_items mi ON mi.id = a.item_a
                       WHERE a.eb05 > 1 AND mi.venue_id = v_venue),
    'learned_section_pairs', (SELECT count(*) FROM public.subcategory_affinity sa
                                JOIN public.subcategories sub ON sub.id = sa.sub_a
                               WHERE sa.eb05 > 1 AND sub.venue_id = v_venue),
    'tracked_pairs', (SELECT count(*) FROM public.suggestion_stats st
                        JOIN public.menu_items mi ON mi.id = st.recommended_item_id
                       WHERE st.daypart IS NULL AND mi.venue_id = v_venue),
    'pairs_still_learning', (SELECT count(*) FROM public.suggestion_stats st
                               JOIN public.menu_items mi ON mi.id = st.recommended_item_id
                              WHERE st.daypart IS NULL AND st.shown < 20 AND mi.venue_id = v_venue),
    'pairs_retired', (
      SELECT count(*) FROM public.suggestion_stats st
        JOIN public.menu_items mi ON mi.id = st.recommended_item_id
      CROSS JOIN LATERAL public.suggestion_prior(st.recommended_item_id, st.placement) pr
       WHERE st.daypart IS NULL
         AND mi.venue_id = v_venue
         AND st.shown >= s.reco_retire_after_impressions
         AND public.acceptance_retired(st.accepted, st.shown, pr.alpha0, pr.beta0, s.reco_min_acceptance)),
    'affinity_computed_at', (SELECT max(a.computed_at) FROM public.menu_item_affinity a
                               JOIN public.menu_items mi ON mi.id = a.item_a
                              WHERE mi.venue_id = v_venue),
    'stats_updated_at', (SELECT max(st.updated_at) FROM public.suggestion_stats st
                           JOIN public.menu_items mi ON mi.id = st.recommended_item_id
                          WHERE mi.venue_id = v_venue),
    'window_days', 90,
    'orders_analysed', (SELECT count(*) FROM public.completed_orders co
                          JOIN public.orders o ON o.id = co.id
                         WHERE co.created_at > now() - interval '90 days'
                           AND o.venue_id = v_venue),
    'learning', v_learning
  ) INTO v
  FROM public.restaurant_settings s WHERE s.venue_id = v_venue;

  RETURN v;
END;
$$;


--
-- Name: record_analytics_events(text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_analytics_events(_visit_id text, _events jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_visit text := left(COALESCE(nullif(trim(_visit_id), ''), 'anonymous'), 64);
  v_recent int;
  v_venue_recent int;
  v_inserted int := 0;
BEGIN
  IF _events IS NULL OR jsonb_typeof(_events) <> 'array' OR jsonb_array_length(_events) = 0 THEN
    RETURN 0;
  END IF;
  IF jsonb_array_length(_events) > 25 THEN
    RETURN 0;
  END IF;

  -- Volume cap per visit per hour: a bored client cannot fill the table.
  SELECT count(*) INTO v_recent
    FROM public.analytics_events
   WHERE visit_id = v_visit AND created_at > now() - interval '1 hour';
  IF v_recent > 500 THEN
    RETURN 0;
  END IF;

  -- Bounded count: stop at the cap rather than counting a flood.
  SELECT count(*) INTO v_venue_recent
    FROM (SELECT 1 FROM public.analytics_events
           WHERE created_at > now() - interval '1 minute'
           LIMIT 3000) recent;
  IF v_venue_recent >= 3000 THEN
    RETURN 0;
  END IF;

  WITH incoming AS (
    SELECT CASE WHEN jsonb_typeof(e) = 'object' THEN e->>'event' END AS event,
           COALESCE(
             (SELECT jsonb_object_agg(k, v)
                FROM jsonb_each(CASE WHEN jsonb_typeof(e->'props') = 'object'
                                     THEN e->'props' ELSE '{}'::jsonb END) AS kv(k, v)
               WHERE jsonb_typeof(v) IN ('string', 'number', 'boolean', 'null')
                 AND length(k) <= 40
                 -- An id that is not an id is worse than no id: drop the key.
                 AND (k NOT IN ('item_id', 'source_item_id')
                      OR (jsonb_typeof(v) = 'string' AND public.analytics_uuid(v #>> '{}') IS NOT NULL))),
             '{}'::jsonb
           ) AS props,
           CASE WHEN jsonb_typeof(e) = 'object' AND jsonb_typeof(e->'at') = 'string'
                THEN public.analytics_timestamptz(e->>'at') END AS claimed_at
      FROM jsonb_array_elements(_events) AS e
  )
  INSERT INTO public.analytics_events(visit_id, event, props, occurred_at, venue_id)
  SELECT v_visit, i.event, i.props,
         LEAST(GREATEST(COALESCE(i.claimed_at, now()), now() - interval '1 hour'),
               now() + interval '1 minute'),
         public.menu_venue()
    FROM incoming i
   WHERE i.event IS NOT NULL
     AND public.analytics_event_allowed(i.event);

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;


--
-- Name: record_order_refund(uuid, numeric, text, text, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_order_refund(_order_id uuid, _amount numeric, _method text, _reason text, _mark_completed boolean DEFAULT false, _provider_reference text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_amount numeric(10,2) := round(COALESCE(_amount, 0)::numeric, 2);
  v_refundable numeric(10,2);
  v_method text := CASE WHEN _method IN ('card_online', 'cash', 'pos_terminal') THEN _method ELSE NULL END;
  v_id uuid;
BEGIN
  -- Nobody who manages no restaurant gets further than this.
  IF NOT EXISTS (SELECT 1 FROM public.user_roles
                  WHERE user_id = auth.uid() AND role = 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only a manager can refund an order' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_method IS NULL THEN RAISE EXCEPTION 'Invalid refund method'; END IF;
  IF nullif(trim(coalesce(_reason, '')), '') IS NULL THEN RAISE EXCEPTION 'A refund reason is required'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  -- Someone who does not work at this order's restaurant learns nothing of it;
  -- someone who does must manage it: an admin elsewhere is not a manager here.
  IF NOT public.can_staff(v_order.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT public.can_admin(v_order.venue_id) THEN
    RAISE EXCEPTION 'Only a manager can refund an order' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_order.venue_id);

  IF v_order.payment_status NOT IN ('paid', 'partially_refunded') THEN
    RAISE EXCEPTION 'Only a paid order can be refunded';
  END IF;

  v_refundable := v_order.total - v_order.refunded_amount;
  IF v_amount <= 0 OR v_amount > v_refundable THEN
    RAISE EXCEPTION 'Refund must be between 0 and % KM', v_refundable;
  END IF;

  INSERT INTO public.order_refunds(order_id, amount, method, reason, status, provider_reference, requested_by, completed_by, completed_at)
  VALUES (_order_id, v_amount, v_method, left(trim(_reason), 500),
          CASE WHEN _mark_completed THEN 'completed' ELSE 'requested' END,
          nullif(trim(coalesce(_provider_reference, '')), ''),
          auth.uid(),
          CASE WHEN _mark_completed THEN auth.uid() ELSE NULL END,
          CASE WHEN _mark_completed THEN now() ELSE NULL END)
  RETURNING id INTO v_id;

  IF _mark_completed THEN
    PERFORM set_config('tirumi.financial_ctx', 'on', true);
    UPDATE public.orders
       SET refunded_amount = refunded_amount + v_amount,
           payment_status = CASE WHEN refunded_amount + v_amount >= total THEN 'refunded' ELSE 'partially_refunded' END
     WHERE id = _order_id;
  END IF;

  PERFORM public.write_audit(
    CASE WHEN _mark_completed THEN 'refund.completed' ELSE 'refund.requested' END,
    'order', _order_id, to_jsonb(v_order),
    jsonb_build_object('refund_id', v_id, 'amount', v_amount, 'method', v_method), _reason);

  RETURN jsonb_build_object('refund_id', v_id, 'amount', v_amount,
    'status', CASE WHEN _mark_completed THEN 'completed' ELSE 'requested' END);
END;
$$;


--
-- Name: record_table_payment(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_table_payment(_order_id uuid, _method text, _note text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_method text;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can record a payment' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_method := CASE WHEN _method IN ('cash', 'pos_terminal') THEN _method ELSE NULL END;
  IF v_method IS NULL THEN
    RAISE EXCEPTION 'Payment method must be cash or pos_terminal';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF NOT public.can_staff(v_order.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_order.venue_id);

  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object('status', 'already_paid', 'payment_method', v_order.payment_method);
  END IF;

  -- Paid, then given back. Recording it as paid again would count the same
  -- money twice and leave the drawer short by exactly the refund.
  IF v_order.payment_status IN ('refunded', 'partially_refunded')
     OR COALESCE(v_order.refunded_amount, 0) > 0
  THEN
    RAISE EXCEPTION 'This order has been refunded — it cannot be marked paid again'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_order.payment_method = 'card_online'
     AND EXISTS (SELECT 1 FROM public.payment_transactions
                  WHERE order_id = v_order.id AND status IN ('pending', 'approved'))
  THEN
    RAISE EXCEPTION 'An online card payment is still in flight for this order — resolve it first';
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  UPDATE public.orders
     SET payment_method = v_method,
         payment_status = 'paid',
         paid_at = now(),
         paid_by = auth.uid(),
         payment_note = nullif(left(trim(coalesce(_note, '')), 300), '')
   WHERE id = _order_id;

  -- A card order that was never paid online still needs to reach the kitchen
  -- if the guest ended up paying at the table.
  PERFORM public.release_order_to_kitchen(_order_id);

  PERFORM public.write_audit(
    CASE v_method WHEN 'cash' THEN 'payment.recorded_cash' ELSE 'payment.recorded_pos_terminal' END,
    'order', _order_id, to_jsonb(v_order),
    jsonb_build_object('payment_method', v_method, 'total', v_order.total), _note);

  RETURN jsonb_build_object('status', 'paid', 'payment_method', v_method, 'total', v_order.total);
END;
$$;


--
-- Name: refresh_guest_profiles(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refresh_guest_profiles() RETURNS integer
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
  RETURN v_rows;
END;
$$;


--
-- Name: refresh_menu_affinity(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refresh_menu_affinity(_days integer DEFAULT 90, _min_pair_orders integer DEFAULT 3) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_rows int := 0;
  v_count int;
  v_venue uuid;
  v_total_orders int;
  v_recent_orders int;
  v_n numeric;
BEGIN
  IF NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'Only staff can refresh menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Each restaurant against its own orders: its pairs, and the totals they are
  -- measured against, never the other restaurant's.
  FOR v_venue IN SELECT id FROM public.venues ORDER BY id LOOP
    DROP TABLE IF EXISTS pg_temp._basket, pg_temp._item_counts, pg_temp._sbasket, pg_temp._sub_counts;

    CREATE TEMP TABLE _basket ON COMMIT DROP AS
      SELECT co.id AS order_id,
             oi.menu_item_id AS item_id,
             mi.subcategory_id,
             public.daypart_of(co.created_at) AS daypart,
             public.basket_weight(co.created_at, now(), 45) AS w,
             co.created_at > now() - interval '90 days' AS recent
        FROM public.completed_orders co
        JOIN public.order_items oi ON oi.order_id = co.id
        JOIN public.menu_items mi ON mi.id = oi.menu_item_id
       WHERE co.created_at > now() - make_interval(days => GREATEST(COALESCE(_days, 90), 1))
         AND mi.venue_id = v_venue
       GROUP BY co.id, co.created_at, oi.menu_item_id, mi.subcategory_id;

    SELECT count(DISTINCT order_id) INTO v_total_orders FROM _basket;
    IF COALESCE(v_total_orders, 0) < 5 THEN
      -- Not enough history to say anything honest yet.
      CONTINUE;
    END IF;

    SELECT sum(w) INTO v_n FROM (SELECT max(w) AS w FROM _basket GROUP BY order_id) o;
    SELECT count(DISTINCT order_id) INTO v_recent_orders FROM _basket WHERE recent;

    CREATE TEMP TABLE _item_counts ON COMMIT DROP AS
      SELECT item_id, count(*) FILTER (WHERE recent)::int AS orders, sum(w) AS w
        FROM _basket GROUP BY item_id;

    DELETE FROM public.menu_item_affinity a USING public.menu_items mi
     WHERE mi.id = a.item_a AND mi.venue_id = v_venue;

    INSERT INTO public.menu_item_affinity(
      item_a, item_b, pair_orders, a_orders, confidence, lift,
      w_pair, w_expected, eb05, eb_mean, computed_at)
    SELECT p.item_a,
           p.item_b,
           p.pair_orders,
           ca.orders,
           COALESCE(round(p.pair_orders::numeric / NULLIF(ca.orders, 0), 4), 0),
           COALESCE(round((p.pair_orders::numeric / NULLIF(ca.orders, 0))
                          / NULLIF(cb.orders::numeric / NULLIF(v_recent_orders, 0), 0), 4), 0),
           round(p.w_pair, 4),
           round(ca.w * cb.w / v_n, 4),
           public.eb_lower05(p.w_pair, ca.w * cb.w / v_n),
           public.eb_posterior_mean(p.w_pair, ca.w * cb.w / v_n),
           now()
      FROM (
        SELECT b1.item_id AS item_a, b2.item_id AS item_b,
               count(*) FILTER (WHERE b1.recent)::int AS pair_orders, sum(b1.w) AS w_pair
          FROM _basket b1
          JOIN _basket b2 ON b2.order_id = b1.order_id AND b2.item_id <> b1.item_id
         GROUP BY b1.item_id, b2.item_id
        HAVING count(*) >= GREATEST(COALESCE(_min_pair_orders, 3), 1)
      ) p
      JOIN _item_counts ca ON ca.item_id = p.item_a
      JOIN _item_counts cb ON cb.item_id = p.item_b;

    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_rows := v_rows + v_count;

    -- The same computation one level up: sections, one basket each per order.
    CREATE TEMP TABLE _sbasket ON COMMIT DROP AS
      SELECT order_id, subcategory_id, max(w) AS w
        FROM _basket WHERE subcategory_id IS NOT NULL
       GROUP BY order_id, subcategory_id;

    CREATE TEMP TABLE _sub_counts ON COMMIT DROP AS
      SELECT subcategory_id, count(*)::int AS orders, sum(w) AS w FROM _sbasket GROUP BY subcategory_id;

    DELETE FROM public.subcategory_affinity a USING public.subcategories s
     WHERE s.id = a.sub_a AND s.venue_id = v_venue;

    INSERT INTO public.subcategory_affinity(
      sub_a, sub_b, pair_orders, a_orders, w_pair, w_expected, eb05, eb_mean, computed_at)
    SELECT p.sub_a, p.sub_b, p.pair_orders, ca.orders,
           round(p.w_pair, 4),
           round(ca.w * cb.w / v_n, 4),
           public.eb_lower05(p.w_pair, ca.w * cb.w / v_n),
           public.eb_posterior_mean(p.w_pair, ca.w * cb.w / v_n),
           now()
      FROM (
        SELECT s1.subcategory_id AS sub_a, s2.subcategory_id AS sub_b,
               count(*)::int AS pair_orders, sum(s1.w) AS w_pair
          FROM _sbasket s1
          JOIN _sbasket s2 ON s2.order_id = s1.order_id AND s2.subcategory_id <> s1.subcategory_id
         GROUP BY s1.subcategory_id, s2.subcategory_id
        HAVING count(*) >= GREATEST(COALESCE(_min_pair_orders, 3), 1)
      ) p
      JOIN _sub_counts ca ON ca.subcategory_id = p.sub_a
      JOIN _sub_counts cb ON cb.subcategory_id = p.sub_b;

    -- Which dish of a section to offer, by daypart.
    DELETE FROM public.item_section_share x USING public.menu_items mi
     WHERE mi.id = x.item_id AND mi.venue_id = v_venue;

    WITH dayparts(dp) AS (VALUES ('morning'), ('lunch'), ('afternoon'), ('evening'), ('late')),
    item_all AS (
      SELECT item_id, subcategory_id, sum(w) AS n FROM _basket
       WHERE subcategory_id IS NOT NULL GROUP BY item_id, subcategory_id
    ),
    item_dp AS (
      SELECT item_id, daypart, sum(w) AS n FROM _basket
       WHERE subcategory_id IS NOT NULL GROUP BY item_id, daypart
    ),
    sub_all AS (SELECT subcategory_id, sum(n) AS n FROM item_all GROUP BY subcategory_id),
    sub_dp AS (
      SELECT subcategory_id, daypart, sum(w) AS n FROM _basket
       WHERE subcategory_id IS NOT NULL GROUP BY subcategory_id, daypart
    ),
    base AS (
      SELECT ia.item_id, ia.subcategory_id, ia.n / NULLIF(sa.n, 0) AS s_all
        FROM item_all ia JOIN sub_all sa ON sa.subcategory_id = ia.subcategory_id
    )
    INSERT INTO public.item_section_share(item_id, subcategory_id, daypart, share, computed_at)
    SELECT b.item_id, b.subcategory_id, NULL, round(COALESCE(b.s_all, 0), 6), now()
      FROM base b
    UNION ALL
    SELECT b.item_id, b.subcategory_id, d.dp,
           round((COALESCE(idp.n, 0) + 5 * COALESCE(b.s_all, 0)) / (COALESCE(sdp.n, 0) + 5), 6),
           now()
      FROM base b
      CROSS JOIN dayparts d
      LEFT JOIN item_dp idp ON idp.item_id = b.item_id AND idp.daypart = d.dp
      LEFT JOIN sub_dp sdp ON sdp.subcategory_id = b.subcategory_id AND sdp.daypart = d.dp;

  END LOOP;

  RETURN v_rows;
END;
$$;


--
-- Name: refresh_menu_intelligence(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refresh_menu_intelligence() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_pairs int;
  v_session_pairs int;
  v_stats int;
  v_context int;
  v_learning jsonb;
  v_result jsonb;
  v_last public.maintenance_runs;
  v_mark text := COALESCE(current_setting('tirumi.paced_refresh', true), '');
BEGIN
  IF NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'Only staff can refresh menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT public.is_owner_or_scheduler() THEN
    SELECT * INTO v_last FROM public.maintenance_runs WHERE job = 'menu_intelligence';
    IF v_last.last_run_at > now() - interval '10 minutes' THEN
      RETURN v_last.last_result || jsonb_build_object('paced', true);
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('tirumi.menu_intelligence'));

  v_pairs := public.refresh_menu_affinity(365, 2);
  v_session_pairs := public.refresh_session_affinity(365, 2);
  v_stats := public.refresh_suggestion_stats(90);
  v_context := public.refresh_suggestion_context_stats(90);
  PERFORM set_config('tirumi.paced_refresh', 'on', true);
  v_learning := public.rebuild_reco_learning(365);
  PERFORM set_config('tirumi.paced_refresh', v_mark, true);

  v_result := jsonb_build_object(
    'pairs', v_pairs,
    'session_pairs', v_session_pairs,
    'section_pairs', (SELECT count(*) FROM public.subcategory_affinity WHERE eb05 > 1),
    'suggestion_rows', v_stats,
    'context_rows', v_context,
    'learned_visits', v_learning -> 'visits',
    'refreshed_at', now());

  INSERT INTO public.maintenance_runs(job, last_run_at, last_result)
  VALUES ('menu_intelligence', now(), v_result)
  ON CONFLICT (job) DO UPDATE SET last_run_at = now(), last_result = v_result;

  RETURN v_result;
END;
$$;


--
-- Name: refresh_prep_stats(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refresh_prep_stats(_days integer DEFAULT 30) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_rows int := 0;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can refresh prep stats' USING ERRCODE = 'insufficient_privilege';
  END IF;

  WITH observed AS (
    SELECT oi.menu_item_id,
           EXTRACT(EPOCH FROM (oi.ready_at - oi.started_at)) / 60.0 AS minutes
      FROM public.order_items oi
     WHERE oi.started_at IS NOT NULL
       AND oi.ready_at IS NOT NULL
       AND oi.ready_at > oi.started_at
       AND oi.ready_at >= now() - make_interval(days => GREATEST(1, LEAST(365, _days)))
       -- A line left open across a shift change is not a cooking time.
       AND oi.ready_at - oi.started_at < interval '2 hours'
  ),
  agg AS (
    SELECT menu_item_id,
           count(*)::int AS samples,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY minutes)::numeric(6,2) AS median_minutes,
           percentile_cont(0.8) WITHIN GROUP (ORDER BY minutes)::numeric(6,2) AS p80_minutes
      FROM observed
     GROUP BY menu_item_id
  )
  INSERT INTO public.menu_item_prep_stats(menu_item_id, samples, median_minutes, p80_minutes, computed_at)
  SELECT menu_item_id, samples, median_minutes, p80_minutes, now() FROM agg
  ON CONFLICT (menu_item_id) DO UPDATE SET
    samples = EXCLUDED.samples,
    median_minutes = EXCLUDED.median_minutes,
    p80_minutes = EXCLUDED.p80_minutes,
    computed_at = now();

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;


--
-- Name: refresh_session_affinity(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refresh_session_affinity(_days integer DEFAULT 90, _min_pair_sessions integer DEFAULT 3) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_rows int := 0;
  v_count int;
  v_venue uuid;
  v_total int;
  v_recent int;
  v_n numeric;
BEGIN
  IF NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'Only staff can refresh menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Each restaurant against its own orders: its pairs, and the totals they are
  -- measured against, never the other restaurant's.
  FOR v_venue IN SELECT id FROM public.venues ORDER BY id LOOP
    DROP TABLE IF EXISTS pg_temp._vbasket, pg_temp._vcounts;

    -- One basket per VISIT, not per round.
    CREATE TEMP TABLE _vbasket ON COMMIT DROP AS
      WITH lines AS (
        SELECT co.table_session_id AS session_id, oi.menu_item_id AS item_id, co.created_at
          FROM public.completed_orders co
          JOIN public.order_items oi ON oi.order_id = co.id
          JOIN public.menu_items mi ON mi.id = oi.menu_item_id
         WHERE co.created_at > now() - make_interval(days => GREATEST(COALESCE(_days, 90), 1))
           AND co.table_session_id IS NOT NULL
           AND mi.venue_id = v_venue
      ),
      visit AS (
        SELECT session_id, public.basket_weight(min(created_at), now(), 45) AS w,
               min(created_at) > now() - interval '90 days' AS recent
          FROM lines GROUP BY session_id
      )
      SELECT DISTINCT l.session_id, l.item_id, v.w, v.recent
        FROM lines l JOIN visit v ON v.session_id = l.session_id;

    SELECT count(DISTINCT session_id) INTO v_total FROM _vbasket;
    IF COALESCE(v_total, 0) < 5 THEN
      CONTINUE;   -- not enough history to say anything honest
    END IF;

    SELECT sum(w) INTO v_n FROM (SELECT max(w) AS w FROM _vbasket GROUP BY session_id) s;
    SELECT count(DISTINCT session_id) INTO v_recent FROM _vbasket WHERE recent;

    CREATE TEMP TABLE _vcounts ON COMMIT DROP AS
      SELECT item_id, count(*) FILTER (WHERE recent)::int AS sessions, sum(w) AS w
        FROM _vbasket GROUP BY item_id;

    DELETE FROM public.session_item_affinity a USING public.menu_items mi
     WHERE mi.id = a.item_a AND mi.venue_id = v_venue;

    INSERT INTO public.session_item_affinity(
      item_a, item_b, pair_sessions, a_sessions, confidence, lift, confidence_low,
      w_pair, w_expected, eb05, eb_mean, computed_at)
    SELECT p.item_a,
           p.item_b,
           p.pair_sessions,
           ca.sessions,
           COALESCE(round(p.pair_sessions::numeric / NULLIF(ca.sessions, 0), 4), 0),
           COALESCE(round((p.pair_sessions::numeric / NULLIF(ca.sessions, 0))
                          / NULLIF(cb.sessions::numeric / NULLIF(v_recent, 0), 0), 4), 0),
           public.wilson_lower(p.pair_sessions, ca.sessions),
           round(p.w_pair, 4),
           round(ca.w * cb.w / v_n, 4),
           public.eb_lower05(p.w_pair, ca.w * cb.w / v_n),
           public.eb_posterior_mean(p.w_pair, ca.w * cb.w / v_n),
           now()
      FROM (
        SELECT b1.item_id AS item_a, b2.item_id AS item_b,
               count(*) FILTER (WHERE b1.recent)::int AS pair_sessions, sum(b1.w) AS w_pair
          FROM _vbasket b1
          JOIN _vbasket b2 ON b2.session_id = b1.session_id AND b2.item_id <> b1.item_id
         GROUP BY b1.item_id, b2.item_id
        HAVING count(*) >= GREATEST(COALESCE(_min_pair_sessions, 3), 1)
      ) p
      JOIN _vcounts ca ON ca.item_id = p.item_a
      JOIN _vcounts cb ON cb.item_id = p.item_b;

    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_rows := v_rows + v_count;
  END LOOP;

  RETURN v_rows;
END;
$$;


--
-- Name: refresh_suggestion_context_stats(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refresh_suggestion_context_stats(_days integer DEFAULT 90) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_rows int;
BEGIN
  IF NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'Only staff can refresh suggestion statistics' USING ERRCODE = 'insufficient_privilege';
  END IF;

  DELETE FROM public.suggestion_context_stats;

  WITH d AS (
    SELECT d.chosen_item_id, d.source_item_id, d.placement, 'lang:' || d.language AS context,
           EXISTS (SELECT 1 FROM public.suggestion_conversions sc
                     JOIN public.completed_orders co ON co.id = sc.order_id
                    WHERE sc.decision_id = d.id) AS took,
           EXISTS (SELECT 1 FROM public.recommendation_impressions i WHERE i.decision_id = d.id) AS seen
      FROM public.recommendation_decisions d
     WHERE d.created_at > now() - make_interval(days => GREATEST(COALESCE(_days, 90), 1))
       AND d.chosen_item_id IS NOT NULL
       AND d.language IN ('en', 'bs', 'ar')
  ),
  pairs AS (
    SELECT 'pair'::text AS scope, chosen_item_id, source_item_id, placement, context,
           count(*) FILTER (WHERE seen OR took)::int AS shown, count(*) FILTER (WHERE took)::int AS accepted
      FROM d GROUP BY chosen_item_id, source_item_id, placement, context
  ),
  dishes AS (
    SELECT 'dish'::text AS scope, chosen_item_id, NULL::uuid AS source_item_id, placement, context,
           count(*) FILTER (WHERE seen OR took)::int AS shown, count(*) FILTER (WHERE took)::int AS accepted
      FROM d GROUP BY chosen_item_id, placement, context
  )
  INSERT INTO public.suggestion_context_stats(scope, recommended_item_id, source_item_id, placement, context, shown, accepted)
  SELECT * FROM pairs WHERE shown > 0
  UNION ALL
  SELECT * FROM dishes WHERE shown > 0;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;


--
-- Name: refresh_suggestion_priors(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refresh_suggestion_priors() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_rows int := 0;
  v_count int;
  v_venue uuid;
BEGIN
  IF NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'Only staff can refresh menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Each restaurant's guests, each restaurant's rate: its own fallback per placement.
  FOR v_venue IN SELECT id FROM public.venues ORDER BY id LOOP
    DELETE FROM public.suggestion_priors WHERE venue_id = v_venue;

    WITH item AS (
      SELECT st.recommended_item_id, st.placement,
             sum(GREATEST(st.shown, 0))::int AS shown,
             -- Browser-era rows could hold more taps than sightings.
             sum(LEAST(GREATEST(st.accepted, 0), GREATEST(st.shown, 0)))::int AS accepted
        FROM public.suggestion_stats st
        JOIN public.menu_items mi ON mi.id = st.recommended_item_id
       WHERE st.daypart IS NULL AND st.recommended_item_id IS NOT NULL
         AND mi.venue_id = v_venue
       GROUP BY 1, 2
    ),
    base AS (
      SELECT placement, (sum(accepted) + 1)::numeric / (sum(shown) + 13) AS m_p
        FROM item GROUP BY placement
    ),
    ins AS (
      INSERT INTO public.suggestion_priors(venue_id, recommended_item_id, placement, alpha0, beta0, item_shown, item_accepted)
      SELECT v_venue, NULL::uuid, b.placement, round(20 * b.m_p, 6), round(20 * (1 - b.m_p), 6), 0, 0
        FROM base b
      UNION ALL
      SELECT v_venue, i.recommended_item_id, i.placement,
             round(20 * ((i.accepted + 50 * b.m_p) / (i.shown + 50)), 6),
             round(20 * (1 - (i.accepted + 50 * b.m_p) / (i.shown + 50)), 6),
             i.shown, i.accepted
        FROM item i JOIN base b ON b.placement = i.placement
      RETURNING 1
    )
    SELECT count(*) INTO v_count FROM ins;
    v_rows := v_rows + v_count;

  END LOOP;

  RETURN v_rows;
END;
$$;


--
-- Name: refresh_suggestion_stats(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refresh_suggestion_stats(_days integer DEFAULT 90) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_rows int := 0;
  v_since timestamptz := now() - make_interval(days => GREATEST(COALESCE(_days, 90), 1));
  v_ledger_from timestamptz;
BEGIN
  IF NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'Only staff can refresh menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT min(d.created_at) INTO v_ledger_from FROM public.recommendation_decisions d;

  DELETE FROM public.suggestion_stats;

  WITH paid AS (
    SELECT DISTINCT sc.decision_id, sc.recommended_item_id
      FROM public.suggestion_conversions sc
      JOIN public.completed_orders co ON co.id = sc.order_id
     WHERE sc.decision_id IS NOT NULL
  ),
  dismissals AS (
    SELECT DISTINCT public.analytics_uuid(e.props->>'decision_id') AS decision_id,
                    public.analytics_uuid(e.props->>'item_id') AS item_id
      FROM public.analytics_events e
     WHERE e.event = 'suggestion_dismissed'
       AND e.occurred_at > v_since
       AND public.analytics_uuid(e.props->>'decision_id') IS NOT NULL
  ),
  ledger AS (
    SELECT d.source_item_id,
           d.chosen_item_id AS recommended_item_id,
           CASE WHEN d.placement IN ('cart', 'after_meal', 'item', 'tab') THEN d.placement ELSE 'cart' END AS placement,
           public.daypart_of(d.created_at) AS daypart,
           (pd.decision_id IS NOT NULL) AS was_paid,
           (ds.decision_id IS NOT NULL) AS was_dismissed,
           (i.decision_id IS NOT NULL) AS was_seen
      FROM public.recommendation_decisions d
      LEFT JOIN public.recommendation_impressions i ON i.decision_id = d.id
      LEFT JOIN paid pd ON pd.decision_id = d.id AND pd.recommended_item_id = d.chosen_item_id
      LEFT JOIN dismissals ds ON ds.decision_id = d.id AND ds.item_id = d.chosen_item_id
     WHERE d.created_at > v_since
       AND d.chosen_item_id IS NOT NULL
  ),
  browser AS (
    SELECT public.analytics_uuid(e.props->>'source_item_id') AS source_item_id,
           public.analytics_uuid(e.props->>'item_id')        AS recommended_item_id,
           COALESCE(e.props->>'placement', 'cart')           AS placement,
           public.daypart_of(e.occurred_at)                  AS daypart,
           e.event
      FROM public.analytics_events e
     WHERE e.event IN ('suggestion_shown', 'suggestion_accepted', 'suggestion_dismissed')
       AND e.occurred_at > v_since
       -- Superseded by the ledger from its first row on.
       AND (v_ledger_from IS NULL OR e.occurred_at < v_ledger_from)
       AND public.analytics_uuid(e.props->>'item_id') IS NOT NULL
  ),
  unified AS (
    SELECT source_item_id, recommended_item_id, placement, daypart,
           1 AS shown, was_paid::int AS accepted, was_dismissed::int AS dismissed, 1 AS shown_ledger
      FROM ledger
     WHERE was_seen OR was_paid OR was_dismissed
    UNION ALL
    SELECT source_item_id, recommended_item_id, placement, daypart,
           (event = 'suggestion_shown')::int,
           (event = 'suggestion_accepted')::int,
           (event = 'suggestion_dismissed')::int,
           0
      FROM browser
  ),
  -- Per daypart, and again with the daypart rolled up to NULL.
  counted AS (
    SELECT source_item_id, recommended_item_id, placement, daypart,
           sum(shown) AS shown, sum(accepted) AS accepted, sum(dismissed) AS dismissed,
           sum(shown_ledger) AS shown_ledger
      FROM unified
     GROUP BY 1, 2, 3, 4
    UNION ALL
    SELECT source_item_id, recommended_item_id, placement, NULL::text,
           sum(shown), sum(accepted), sum(dismissed), sum(shown_ledger)
      FROM unified
     GROUP BY 1, 2, 3
  ),
  money AS (
    SELECT sc.source_item_id, sc.recommended_item_id, sc.placement,
           sum(sc.line_total)  AS revenue,
           count(DISTINCT sc.order_id) AS orders
      FROM public.suggestion_conversions sc
      JOIN public.completed_orders co ON co.id = sc.order_id
     WHERE sc.created_at > v_since
     GROUP BY 1, 2, 3
  ),
  merged AS (
    SELECT
      COALESCE(c.source_item_id, m.source_item_id)           AS source_item_id,
      COALESCE(c.recommended_item_id, m.recommended_item_id) AS recommended_item_id,
      COALESCE(c.placement, m.placement)                     AS placement,
      c.daypart                                              AS daypart,
      COALESCE(c.shown, 0)::int         AS shown,
      COALESCE(c.accepted, 0)::int      AS accepted,
      COALESCE(c.dismissed, 0)::int     AS dismissed,
      COALESCE(c.shown_ledger, 0)::int  AS shown_ledger,
      CASE WHEN c.daypart IS NULL THEN COALESCE(m.revenue, 0) ELSE 0 END::numeric AS revenue,
      CASE WHEN c.daypart IS NULL THEN COALESCE(m.orders, 0) ELSE 0 END::int      AS orders
    FROM counted c
    FULL OUTER JOIN money m
      ON m.recommended_item_id = c.recommended_item_id
     AND m.placement = c.placement
     AND m.source_item_id IS NOT DISTINCT FROM c.source_item_id
     AND c.daypart IS NULL
  )
  INSERT INTO public.suggestion_stats(
    source_item_id, recommended_item_id, placement, daypart,
    shown, accepted, dismissed, shown_ledger, attributed_revenue, attributed_orders, updated_at)
  SELECT source_item_id, recommended_item_id, placement, daypart,
         shown, accepted, dismissed, shown_ledger, revenue, orders, now()
    FROM merged
   WHERE recommended_item_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.menu_items mi WHERE mi.id = merged.recommended_item_id);

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  PERFORM public.refresh_suggestion_priors();

  RETURN v_rows;
END;
$$;


--
-- Name: refuse_when_menu_only(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refuse_when_menu_only() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF COALESCE((SELECT s.menu_only FROM public.restaurant_settings s WHERE s.venue_id = NEW.venue_id), false) THEN
    RAISE EXCEPTION 'This restaurant shows its menu only: % are switched off (Admin → Service)', TG_TABLE_NAME
      USING ERRCODE = 'P0001', HINT = 'menu_only';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: release_order_to_kitchen(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.release_order_to_kitchen(_order_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_rows int := 0;
  v_released boolean := false;
BEGIN
  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  PERFORM public.use_venue((SELECT venue_id FROM public.orders WHERE id = _order_id));

  UPDATE public.orders
     SET status = 'pending',
         released_to_kitchen_at = now(),
         order_code = COALESCE(order_code, public.next_order_code(venue_id))
   WHERE id = _order_id
     AND status IN ('awaiting_payment', 'payment_failed')
     AND released_to_kitchen_at IS NULL;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  v_released := v_rows > 0;

  IF v_released THEN
    PERFORM public.enqueue_station_tickets(_order_id);
    PERFORM public.write_audit('order.released_to_kitchen', 'order', _order_id);
  END IF;

  RETURN v_released;
END;
$$;


--
-- Name: repeat_blocked(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.repeat_blocked(_item_id uuid, _session_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH last_seen AS (
    SELECT max(COALESCE(oi.served_at, oi.created_at)) AS at
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
     WHERE o.table_session_id = _session_id
       AND oi.menu_item_id = _item_id
       AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
  )
  SELECT CASE
    WHEN (SELECT at FROM last_seen) IS NULL THEN false
    WHEN public.role_repeat_minutes((SELECT meal_role FROM public.menu_items WHERE id = _item_id)) IS NULL
      THEN true
    ELSE (SELECT at FROM last_seen) >
         now() - make_interval(mins => public.role_repeat_minutes(
           (SELECT meal_role FROM public.menu_items WHERE id = _item_id)))
  END;
$$;


--
-- Name: report_ticket_print(uuid, boolean, text, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.report_ticket_print(_order_id uuid, _ok boolean, _error text DEFAULT NULL::text, _ticket_type text DEFAULT 'kitchen'::text, _verified boolean DEFAULT NULL::boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can report a print' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.order_ticket_events
     SET status = CASE WHEN _ok THEN 'printed' ELSE 'failed' END,
         printed_at = CASE WHEN _ok THEN now() ELSE NULL END,
         print_verified = CASE WHEN _ok THEN COALESCE(_verified, false) ELSE NULL END,
         last_error = CASE WHEN _ok THEN NULL ELSE left(coalesce(_error, 'print failed'), 300) END,
         updated_at = now()
   WHERE order_id = _order_id
     AND ticket_type = COALESCE(nullif(_ticket_type, ''), 'kitchen');
END;
$$;


--
-- Name: requeue_stale_ticket_prints(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.requeue_stale_ticket_prints(_older_than_seconds integer DEFAULT 90) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_rows int := 0;
  v_cutoff int := GREATEST(30, LEAST(600, COALESCE(_older_than_seconds, 90)));
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can sweep the print queue' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.order_ticket_events
     SET status = 'failed',
         last_error = 'The device that claimed this ticket never reported back',
         claimed_by_device = NULL,
         claimed_at = NULL,
         updated_at = now()
   WHERE status = 'claimed'
     AND venue_id = v_venue
     AND claimed_at < now() - make_interval(secs => v_cutoff);

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;


--
-- Name: requeue_ticket_print(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.requeue_ticket_print(_order_id uuid, _ticket_type text DEFAULT 'kitchen'::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_previous timestamptz;
  v_attempts int := 0;
  v_rows int := 0;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can reprint' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT printed_at, attempts INTO v_previous, v_attempts
    FROM public.order_ticket_events
   WHERE order_id = _order_id
     AND ticket_type = COALESCE(nullif(_ticket_type, ''), 'kitchen');

  UPDATE public.order_ticket_events
     SET status = 'queued',
         original_printed_at = COALESCE(original_printed_at, printed_at),
         printed_at = NULL,
         print_verified = NULL,
         claimed_by_device = NULL,
         claimed_at = NULL,
         updated_at = now()
   WHERE order_id = _order_id
     AND ticket_type = COALESCE(nullif(_ticket_type, ''), 'kitchen');

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  PERFORM public.write_audit('ticket.reprint_requested', 'order', _order_id,
    jsonb_build_object('ticket_type', COALESCE(nullif(_ticket_type, ''), 'kitchen'),
                       'previous_printed_at', v_previous));

  RETURN jsonb_build_object(
    'requeued', v_rows > 0,
    'previous_printed_at', v_previous,
    'attempts', COALESCE(v_attempts, 0)
  );
END;
$$;


--
-- Name: reservation_alerts_subscribe(text, jsonb, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reservation_alerts_subscribe(_endpoint text, _keys jsonb, _venue uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL OR NOT public.can_admin(_venue) THEN
    RAISE EXCEPTION 'Reservation alerts are for this restaurant''s admins' USING ERRCODE = '42501';
  END IF;
  IF NOT public.staff_push_endpoint_ok(_endpoint) THEN
    RAISE EXCEPTION 'Not a push service address' USING ERRCODE = '22023';
  END IF;
  IF coalesce(_keys ->> 'p256dh', '') !~ '^[A-Za-z0-9_-]{86,88}={0,2}$'
     OR coalesce(_keys ->> 'auth', '') !~ '^[A-Za-z0-9_-]{21,24}={0,2}$' THEN
    RAISE EXCEPTION 'Not a browser''s push keys' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.reservation_alert_phones WHERE endpoint = _endpoint AND user_id <> v_user;

  INSERT INTO public.reservation_alert_phones(user_id, venue_id, endpoint, keys)
  VALUES (v_user, _venue, _endpoint,
          jsonb_build_object('p256dh', _keys ->> 'p256dh', 'auth', _keys ->> 'auth'))
  ON CONFLICT (endpoint, venue_id) DO UPDATE
    SET keys = EXCLUDED.keys, last_seen_at = now();

  RETURN jsonb_build_object('subscribed', true, 'venue_id', _venue);
END;
$_$;


--
-- Name: reservation_messages_notify(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reservation_messages_notify() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
BEGIN
  IF to_regnamespace('net') IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.restaurant_settings rs
     WHERE rs.venue_id = NEW.venue_id
       AND (rs.reservations_whatsapp_guest OR nullif(trim(rs.reservations_whatsapp_admin), '') IS NOT NULL)
  ) THEN
    RETURN NEW;
  END IF;
  BEGIN
    EXECUTE 'SELECT net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := $4)'
      USING public.reservation_messages_url(),
            jsonb_build_object('id', NEW.id),
            '{"Content-Type": "application/json"}'::jsonb,
            5000;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'reservation message not queued for %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$_$;


--
-- Name: reservation_messages_url(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reservation_messages_url() RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  -- WhatsApp messages about a reservation: no project is called until scripts/provision aims this at one.
  SELECT NULL::text;
$$;


--
-- Name: reservation_phone(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reservation_phone(_raw text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $_$
  SELECT CASE
    WHEN _raw IS NULL OR _raw !~ '^[0-9+() ./-]{6,30}$' THEN NULL
    WHEN length(regexp_replace(_raw, '[^0-9]', '', 'g')) NOT BETWEEN 8 AND 15 THEN NULL
    ELSE (CASE WHEN trim(_raw) LIKE '+%' THEN '+' ELSE '' END) || regexp_replace(_raw, '[^0-9]', '', 'g')
  END;
$_$;


--
-- Name: reservations_sweep(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reservations_sweep() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_expired int;
  v_reminded int := 0;
  r record;
BEGIN
  IF auth.uid() IS NOT NULL OR NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'The reservations sweep is the scheduler''s' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.reservations
     SET status = 'expired', updated_at = now()
   WHERE status = 'pending' AND reserved_for < now();
  GET DIAGNOSTICS v_expired = ROW_COUNT;

  FOR r IN
    UPDATE public.reservations
       SET reminded_at = now()
     WHERE status = 'pending' AND reminded_at IS NULL AND reserved_for > now()
       AND created_at < now() - interval '5 minutes'
       AND created_at > now() - interval '60 minutes'
    RETURNING id
  LOOP
    v_reminded := v_reminded + 1;
    IF to_regnamespace('net') IS NOT NULL THEN
      BEGIN
        EXECUTE 'SELECT net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := $4)'
          USING public.staff_push_url(),
                jsonb_build_object('table', 'reservations', 'id', r.id, 'reminder', true),
                '{"Content-Type": "application/json"}'::jsonb,
                5000;
      EXCEPTION WHEN others THEN
        RAISE WARNING 'reservation reminder not queued for %: %', r.id, SQLERRM;
      END;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('expired', v_expired, 'reminded', v_reminded);
END;
$_$;


--
-- Name: tables; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tables (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    table_number integer NOT NULL,
    status public.table_status DEFAULT 'available'::public.table_status NOT NULL,
    qr_token text DEFAULT encode(gen_random_bytes(32), 'hex'::text) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    section_id uuid,
    venue_id uuid DEFAULT public.current_venue() NOT NULL
);


--
-- Name: resolve_table_for_token(integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.resolve_table_for_token(_table_number integer, _token text) RETURNS public.tables
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_table public.tables;
BEGIN
  IF _token IS NULL OR btrim(_token) = '' THEN
    RETURN NULL;
  END IF;

  -- Per-table sticker.
  SELECT * INTO v_table FROM public.tables
   WHERE table_number = _table_number AND qr_token = _token;

  -- Room code: it names the restaurant; the table number is what the guest told us.
  IF NOT FOUND THEN
    SELECT t.* INTO v_table
      FROM public.restaurant_settings s
      JOIN public.tables t ON t.venue_id = s.venue_id AND t.table_number = _table_number
     WHERE s.venue_qr_token = _token;
  END IF;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Everything the guest does from here happens at this table's restaurant.
  PERFORM public.use_venue(v_table.venue_id);
  RETURN v_table;
END;
$$;


--
-- Name: returning_guest_stats(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.returning_guest_stats(_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_since timestamptz := now() - make_interval(days => GREATEST(COALESCE(_days, 30), 1));
  v jsonb;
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

  RETURN v;
END;
$$;


--
-- Name: role_is_drink(public.meal_role); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.role_is_drink(_role public.meal_role) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT _role IN ('hot_drink', 'cold_drink', 'alcohol');
$$;


--
-- Name: role_repeat_minutes(public.meal_role); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.role_repeat_minutes(_role public.meal_role) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE _role
    WHEN 'hot_drink'  THEN 25
    WHEN 'cold_drink' THEN 20
    WHEN 'alcohol'    THEN 20
    WHEN 'side'       THEN 45
    WHEN 'dessert'    THEN 60
    WHEN 'starter'    THEN 60
    ELSE NULL           -- mains, and anything unclassified
  END;
$$;


--
-- Name: rotate_table_qr_token(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rotate_table_qr_token(_table_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_venue uuid;
BEGIN
  SELECT venue_id INTO v_venue FROM public.tables WHERE id = _table_id;
  IF FOUND AND NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can rotate a table QR' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT FOUND THEN
    IF NOT EXISTS (SELECT 1 FROM public.user_roles
                    WHERE user_id = auth.uid() AND role = 'admin'::public.app_role) THEN
      RAISE EXCEPTION 'Only a manager can rotate a table QR' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RAISE EXCEPTION 'Table not found';
  END IF;

  -- The audit entry is the table's restaurant's, whatever the app is showing.
  PERFORM public.use_venue(v_venue);

  UPDATE public.tables SET qr_token = v_token WHERE id = _table_id;

  PERFORM public.write_audit('qr.table_rotated', 'table', _table_id);
  RETURN v_token;
END;
$$;


--
-- Name: rotate_venue_qr_token(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rotate_venue_qr_token() RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can rotate the venue QR' USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM set_config('tirumi.qr_ctx', 'on', true);

  UPDATE public.restaurant_settings
     SET venue_qr_token = v_token, venue_qr_rotated_at = now()
   WHERE venue_id = v_venue;

  PERFORM public.write_audit('qr.venue_rotated', 'restaurant_settings', NULL, NULL, NULL,
                             'Venue QR rotated — reprint required');
  RETURN v_token;
END;
$$;


--
-- Name: run_daily_maintenance(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.run_daily_maintenance() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v record;
  v_last timestamptz;
  v_events int := 0;
  v_stale jsonb;
  v_decisions int := 0;
  v_intel jsonb;
  v_result jsonb;
BEGIN
  IF NOT public.is_trusted_caller() THEN
    RAISE EXCEPTION 'Only staff can run maintenance' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'The nightly maintenance is the scheduler''s: it covers both restaurants'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- A second caller returns immediately rather than queueing behind the first.
  IF NOT pg_try_advisory_lock(hashtext('tirumi.daily_maintenance')) THEN
    RETURN jsonb_build_object('ran', false, 'reason', 'already_running');
  END IF;

  BEGIN
    SELECT last_run_at INTO v_last FROM public.maintenance_runs WHERE job = 'daily';

    IF v_last IS NOT NULL AND v_last > now() - interval '20 hours' THEN
      PERFORM pg_advisory_unlock(hashtext('tirumi.daily_maintenance'));
      RETURN jsonb_build_object('ran', false, 'reason', 'already_ran_today', 'last_run_at', v_last);
    END IF;

    -- Covers every restaurant, each with its own settings.
    v_stale := public.close_stale_orders();
    v_events := public.prune_analytics_events();
    v_decisions := public.prune_recommendation_decisions();
    PERFORM public.refresh_guest_profiles();

    -- Per restaurant: every one.
    FOR v IN
      SELECT id FROM public.venues
       ORDER BY created_at, id
    LOOP
      PERFORM public.use_venue(v.id);
      PERFORM public.maybe_enable_sampling();
    END LOOP;
    PERFORM public.use_venue(v_venue);

    BEGIN
      v_intel := public.refresh_menu_intelligence();
    EXCEPTION WHEN OTHERS THEN
      v_intel := jsonb_build_object('error', SQLERRM);
    END;

    v_result := jsonb_build_object(
      'ran', true,
      'stale_orders_closed', v_stale,
      'analytics_events_pruned', v_events,
      'decisions_pruned', v_decisions,
      'menu_intelligence', v_intel,
      'at', now());

    INSERT INTO public.maintenance_runs(job, last_run_at, last_result)
    VALUES ('daily', now(), v_result)
    ON CONFLICT (job) DO UPDATE SET last_run_at = now(), last_result = v_result;

    PERFORM pg_advisory_unlock(hashtext('tirumi.daily_maintenance'));
    RETURN v_result;
  EXCEPTION WHEN OTHERS THEN
    -- Never strand the lock; the next caller must be able to try again.
    PERFORM pg_advisory_unlock(hashtext('tirumi.daily_maintenance'));
    RAISE;
  END;
END;
$$;


--
-- Name: run_scheduled_learning_refresh(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.run_scheduled_learning_refresh() RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_prev text := COALESCE(current_setting('tirumi.scheduled_job', true), '');
  v_result jsonb;
BEGIN
  PERFORM set_config('tirumi.scheduled_job', 'on', true);
  v_result := public.maybe_refresh_menu_intelligence(30);
  PERFORM set_config('tirumi.scheduled_job', v_prev, true);
  RETURN v_result;
END;
$$;


--
-- Name: run_scheduled_maintenance(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.run_scheduled_maintenance() RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_prev text := COALESCE(current_setting('tirumi.scheduled_job', true), '');
  v_result jsonb;
BEGIN
  PERFORM set_config('tirumi.scheduled_job', 'on', true);
  v_result := public.run_daily_maintenance();
  PERFORM set_config('tirumi.scheduled_job', v_prev, true);
  RETURN v_result;
END;
$$;


--
-- Name: run_scheduled_reco_measuring(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.run_scheduled_reco_measuring() RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_prev text := COALESCE(current_setting('tirumi.scheduled_job', true), '');
  v_result jsonb;
BEGIN
  PERFORM set_config('tirumi.scheduled_job', 'on', true);
  v_result := public.reco_keep_measuring();
  PERFORM set_config('tirumi.scheduled_job', v_prev, true);
  RETURN v_result;
END;
$$;


--
-- Name: run_scheduled_reservation_sweep(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.run_scheduled_reservation_sweep() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM set_config('tirumi.scheduled_job', 'on', true);
  v_result := public.reservations_sweep();
  PERFORM set_config('tirumi.scheduled_job', '', true);

  -- A job that runs every minute writes 1,440 lines a day to pg_cron's own
  -- log. Keep a day of them.
  BEGIN
    EXECUTE $q$DELETE FROM cron.job_run_details d USING cron.job j
                WHERE j.jobid = d.jobid AND j.jobname = 'tirumi-reservations'
                  AND d.end_time < now() - interval '1 day'$q$;
  EXCEPTION WHEN others THEN
    NULL; -- no pg_cron here, or its log is not ours to trim
  END;

  RETURN v_result;
END;
$_$;


--
-- Name: run_scheduled_table_close(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.run_scheduled_table_close() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM set_config('tirumi.scheduled_job', 'on', true);
  v_result := public.close_tables_overnight();
  PERFORM set_config('tirumi.scheduled_job', '', true);
  RETURN v_result;
END;
$$;


--
-- Name: sales_analytics(date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sales_analytics(_from date DEFAULT (public.business_day() - 6), _to date DEFAULT public.business_day()) RETURNS jsonb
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
          JOIN public.tables t ON t.id = ts.table_id
         WHERE ts.venue_id = v_venue
           AND ts.opened_at >= v_from AND ts.opened_at < v_to
         GROUP BY t.table_number
      ) t
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;


--
-- Name: sales_change_terms(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sales_change_terms(_net numeric, _visits numeric, _units numeric, _covered numeric, _covers numeric, _cmp_net numeric, _cmp_visits numeric, _cmp_units numeric, _cmp_covered numeric, _cmp_covers numeric, _scale numeric, _use_covers boolean) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_cmp_net numeric := _cmp_net * _scale;
  v_cmp_visits numeric := _cmp_visits * _scale;
  v_terms jsonb := '[]'::jsonb;
  v_cur numeric[];
  v_old numeric[];
  v_keys text[];
  i int;
BEGIN
  IF COALESCE(_net, 0) <= 0 OR COALESCE(_visits, 0) <= 0 OR COALESCE(_units, 0) <= 0
     OR COALESCE(v_cmp_net, 0) <= 0 OR COALESCE(v_cmp_visits, 0) <= 0 OR COALESCE(_cmp_units, 0) <= 0 THEN
    RETURN jsonb_build_object(
      'comparable', false,
      'net', round(COALESCE(_net, 0), 2),
      'compare_net', round(COALESCE(v_cmp_net, 0), 2),
      'change_pct', CASE WHEN COALESCE(v_cmp_net, 0) > 0
                         THEN round(100 * (COALESCE(_net, 0) / v_cmp_net - 1), 1) END,
      'terms', '[]'::jsonb);
  END IF;

  IF _use_covers AND COALESCE(_covered, 0) > 0 AND COALESCE(_cmp_covered, 0) > 0
     AND COALESCE(_covers, 0) > 0 AND COALESCE(_cmp_covers, 0) > 0 THEN
    -- Guests per visit from the visits that recorded one; items per guest is
    -- then whatever makes the product exact.
    v_keys := ARRAY['visits', 'guests_per_visit', 'items_per_guest', 'net_per_item'];
    v_cur := ARRAY[_visits, _covers / _covered,
                   _units / (_visits * (_covers / _covered)), _net / _units];
    v_old := ARRAY[v_cmp_visits, _cmp_covers / _cmp_covered,
                   _cmp_units / (_cmp_visits * (_cmp_covers / _cmp_covered)), _cmp_net / _cmp_units];
  ELSE
    v_keys := ARRAY['visits', 'items_per_visit', 'net_per_item'];
    v_cur := ARRAY[_visits, _units / _visits, _net / _units];
    v_old := ARRAY[v_cmp_visits, _cmp_units / _cmp_visits, _cmp_net / _cmp_units];
  END IF;

  FOR i IN 1 .. array_length(v_keys, 1) LOOP
    v_terms := v_terms || jsonb_build_object(
      'key', v_keys[i],
      'current', round(v_cur[i], 4),
      'compare', round(v_old[i], 4),
      'dlog', ln(v_cur[i] / v_old[i]),
      'change_pct', round(100 * (v_cur[i] / v_old[i] - 1), 1));
  END LOOP;

  RETURN jsonb_build_object(
    'comparable', true,
    'net', round(_net, 2),
    'compare_net', round(v_cmp_net, 2),
    'change_pct', round(100 * (_net / v_cmp_net - 1), 1),
    'dlog', ln(_net / v_cmp_net),
    'terms', v_terms);
END;
$$;


--
-- Name: sales_components(date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sales_components(_from date, _to date) RETURNS TABLE(daypart text, net numeric, visits integer, units bigint, covered_visits integer, covers bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
  v_from timestamptz;
  v_to timestamptz;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read analytics' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _from IS NULL OR _to IS NULL OR _to < _from THEN
    RETURN;
  END IF;

  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);

  RETURN QUERY
  WITH s AS (
    SELECT co.id AS o_id,
           co.table_session_id AS o_session,
           public.business_day(co.created_at) AS o_day,
           public.daypart_of(co.created_at) AS o_part,
           co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0) AS o_net
      FROM public.completed_orders co
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE co.created_at >= v_from AND co.created_at < v_to
  ),
  q AS (
    SELECT oi.order_id AS q_order, sum(oi.quantity)::bigint AS q_units
      FROM public.order_items oi
      JOIN s ON s.o_id = oi.order_id
     GROUP BY 1
  ),
  x AS (
    SELECT s.*, COALESCE(q.q_units, 0) AS o_units,
           CASE WHEN ts.covers > 0 THEN ts.covers END AS o_covers
      FROM s
      LEFT JOIN q ON q.q_order = s.o_id
      LEFT JOIN public.table_sessions ts ON ts.id = s.o_session
  ),
  visit_all AS (
    SELECT 'all'::text AS v_part, sum(o_net) AS v_net, sum(o_units) AS v_units, max(o_covers) AS v_covers
      FROM x GROUP BY o_session, o_day
  ),
  visit_part AS (
    SELECT o_part AS v_part, sum(o_net) AS v_net, sum(o_units) AS v_units, max(o_covers) AS v_covers
      FROM x GROUP BY o_session, o_day, o_part
  )
  SELECT v.v_part,
         COALESCE(sum(v.v_net), 0),
         count(*)::int,
         COALESCE(sum(v.v_units), 0)::bigint,
         (count(*) FILTER (WHERE v.v_covers IS NOT NULL))::int,
         COALESCE(sum(v.v_covers), 0)::bigint
    FROM (SELECT * FROM visit_all UNION ALL SELECT * FROM visit_part) v
   GROUP BY v.v_part;
END;
$$;


--
-- Name: sales_decomposition(date, date, date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sales_decomposition(_from date DEFAULT NULL::date, _to date DEFAULT NULL::date, _cmp_from date DEFAULT NULL::date, _cmp_to date DEFAULT NULL::date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_to date := COALESCE(_to, public.business_day() - 1);
  v_from date;
  v_cmp_to date;
  v_cmp_from date;
  v_scale numeric;
  v_use_covers boolean;
  v_cur jsonb;
  v_cmp jsonb;
  v_all jsonb;
  v_old jsonb;
  v_parts jsonb := '[]'::jsonb;
  r record;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can read analytics' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_from := COALESCE(_from, v_to - 6);
  v_cmp_to := COALESCE(_cmp_to, v_from - 1);
  v_cmp_from := COALESCE(_cmp_from, v_cmp_to - (v_to - v_from));

  IF v_to < v_from OR v_cmp_to < v_cmp_from THEN
    RAISE EXCEPTION 'End date is before start date';
  END IF;
  IF (v_to - v_from) > 400 OR (v_cmp_to - v_cmp_from) > 400 THEN
    RAISE EXCEPTION 'Range is limited to 400 days';
  END IF;

  v_scale := (v_to - v_from + 1)::numeric / (v_cmp_to - v_cmp_from + 1);

  SELECT COALESCE(jsonb_object_agg(c.daypart, to_jsonb(c)), '{}'::jsonb) INTO v_cur
    FROM public.sales_components(v_from, v_to) c;
  SELECT COALESCE(jsonb_object_agg(c.daypart, to_jsonb(c)), '{}'::jsonb) INTO v_cmp
    FROM public.sales_components(v_cmp_from, v_cmp_to) c;

  v_all := COALESCE(v_cur -> 'all', '{}'::jsonb);
  v_old := COALESCE(v_cmp -> 'all', '{}'::jsonb);

  -- Head counts are only trusted when recorded on most visits on both sides.
  v_use_covers := COALESCE((v_all ->> 'visits')::numeric, 0) > 0
    AND COALESCE((v_old ->> 'visits')::numeric, 0) > 0
    AND (v_all ->> 'covered_visits')::numeric / (v_all ->> 'visits')::numeric >= 0.7
    AND (v_old ->> 'covered_visits')::numeric / (v_old ->> 'visits')::numeric >= 0.7;

  FOR r IN
    SELECT d.daypart AS part, v_cur -> d.daypart AS c, v_cmp -> d.daypart AS o
      FROM (VALUES ('morning', 1), ('lunch', 2), ('afternoon', 3), ('evening', 4), ('late', 5)) d(daypart, ord)
     WHERE v_cur ? d.daypart OR v_cmp ? d.daypart
     ORDER BY d.ord
  LOOP
    v_parts := v_parts || (jsonb_build_object(
        'daypart', r.part,
        'visits', COALESCE((r.c ->> 'visits')::int, 0),
        'compare_visits', round(COALESCE((r.o ->> 'visits')::numeric, 0) * v_scale, 1))
      || public.sales_change_terms(
           (r.c ->> 'net')::numeric, (r.c ->> 'visits')::numeric, (r.c ->> 'units')::numeric, 0, 0,
           (r.o ->> 'net')::numeric, (r.o ->> 'visits')::numeric, (r.o ->> 'units')::numeric, 0, 0,
           v_scale, false));
  END LOOP;

  RETURN jsonb_build_object(
    'from', v_from, 'to', v_to,
    'cmp_from', v_cmp_from, 'cmp_to', v_cmp_to,
    'scale', v_scale,
    'basis', CASE WHEN v_use_covers THEN 'covers' ELSE 'visits' END,
    'measure', 'net_sales_excl_tips_and_refunds',
    'current', jsonb_build_object(
      'net', round(COALESCE((v_all ->> 'net')::numeric, 0), 2),
      'visits', COALESCE((v_all ->> 'visits')::int, 0),
      'units', COALESCE((v_all ->> 'units')::bigint, 0),
      'covered_visits', COALESCE((v_all ->> 'covered_visits')::int, 0),
      'covers', COALESCE((v_all ->> 'covers')::bigint, 0)),
    'compare', jsonb_build_object(
      'net', round(COALESCE((v_old ->> 'net')::numeric, 0), 2),
      'visits', COALESCE((v_old ->> 'visits')::int, 0),
      'units', COALESCE((v_old ->> 'units')::bigint, 0),
      'covered_visits', COALESCE((v_old ->> 'covered_visits')::int, 0),
      'covers', COALESCE((v_old ->> 'covers')::bigint, 0)),
    'total', public.sales_change_terms(
      (v_all ->> 'net')::numeric, (v_all ->> 'visits')::numeric, (v_all ->> 'units')::numeric,
      (v_all ->> 'covered_visits')::numeric, (v_all ->> 'covers')::numeric,
      (v_old ->> 'net')::numeric, (v_old ->> 'visits')::numeric, (v_old ->> 'units')::numeric,
      (v_old ->> 'covered_visits')::numeric, (v_old ->> 'covers')::numeric,
      v_scale, v_use_covers),
    'dayparts', v_parts
  );
END;
$$;


--
-- Name: sample_acceptance(integer, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sample_acceptance(_accepted integer, _shown integer, _seed text) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT public.sample_acceptance(_accepted, _shown, _seed, 1::numeric, 12::numeric);
$$;


--
-- Name: sample_acceptance(integer, integer, text, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sample_acceptance(_accepted integer, _shown integer, _seed text, _alpha0 numeric, _beta0 numeric) RETURNS numeric
    LANGUAGE plpgsql IMMUTABLE
    AS $$
DECLARE
  v_alpha numeric := COALESCE(_accepted, 0) + GREATEST(COALESCE(_alpha0, 1), 0.000001);
  v_beta  numeric := GREATEST(COALESCE(_beta0, 12), 0.000001)
                     + GREATEST(COALESCE(_shown, 0) - COALESCE(_accepted, 0), 0);
  v_n     numeric := v_alpha + v_beta;
  v_mean  numeric;
  v_sd    numeric;
  v_u     record;
  v_z     numeric;
BEGIN
  v_mean := v_alpha / v_n;
  v_sd := sqrt(v_alpha * v_beta / (v_n * v_n * (v_n + 1)));

  SELECT * INTO v_u FROM public.hash_uniforms(_seed);
  v_z := sqrt(-2 * ln(v_u.u1)) * cos(2 * pi() * v_u.u2);

  -- A probability, whatever the tail does.
  RETURN LEAST(1, GREATEST(0, round(v_mean + v_z * v_sd, 6)));
END;
$$;


--
-- Name: session_context(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.session_context(_session_id uuid) RETURNS TABLE(ordered_item_ids uuid[], served_item_ids uuid[], minutes_since_served numeric, running_total numeric, avg_line_price numeric, has_served_main boolean, covers integer, line_count integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH lines AS (
    SELECT oi.menu_item_id, oi.unit_price, oi.served_at, mi.meal_role
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
      JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     WHERE o.table_session_id = _session_id
       AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
  )
  SELECT
    COALESCE(array_agg(DISTINCT l.menu_item_id), '{}'),
    COALESCE(array_agg(DISTINCT l.menu_item_id) FILTER (WHERE l.served_at IS NOT NULL), '{}'),
    round(EXTRACT(EPOCH FROM (now() - max(l.served_at))) / 60.0, 1),
    COALESCE(sum(l.unit_price), 0),
    round(avg(l.unit_price), 2),
    COALESCE(bool_or(l.meal_role = 'main' AND l.served_at IS NOT NULL), false),
    (SELECT s.covers FROM public.table_sessions s WHERE s.id = _session_id),
    count(l.menu_item_id)::int
  FROM lines l;
$$;


--
-- Name: session_idle_timeout(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.session_idle_timeout() RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT session_idle_timeout_minutes FROM public.restaurant_settings WHERE venue_id = public.current_venue()), 180);
$$;


--
-- Name: session_outstanding(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.session_outstanding(_session_id uuid) RETURNS TABLE(outstanding numeric, unpaid_orders integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(sum(o.total), 0)::numeric, count(*)::int
    FROM public.orders o
   WHERE o.table_session_id = _session_id
     AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
     AND o.payment_status NOT IN ('paid', 'refunded', 'partially_refunded')
     AND o.total > 0;
$$;


--
-- Name: set_order_fiscalization(uuid, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_order_fiscalization(_order_id uuid, _status text, _receipt_number text DEFAULT NULL::text, _provider_reference text DEFAULT NULL::text, _error text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_status text := CASE WHEN _status IN ('not_fiscalized', 'fiscalized', 'failed') THEN _status ELSE NULL END;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can record fiscalization' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Invalid fiscalization status'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  UPDATE public.orders
     SET fiscalization_status = v_status,
         fiscalized = (v_status = 'fiscalized'),
         fiscalized_at = CASE WHEN v_status = 'fiscalized' THEN now() ELSE NULL END,
         fiscalized_by = CASE WHEN v_status = 'fiscalized' THEN auth.uid() ELSE NULL END,
         fiscal_receipt_number = nullif(trim(coalesce(_receipt_number, '')), ''),
         fiscal_provider_reference = nullif(trim(coalesce(_provider_reference, '')), ''),
         fiscalization_error = CASE WHEN v_status = 'failed'
                                    THEN nullif(left(trim(coalesce(_error, '')), 500), '') END
   WHERE id = _order_id;

  PERFORM public.write_audit('order.fiscalization_set', 'order', _order_id,
    jsonb_build_object('fiscalization_status', v_order.fiscalization_status),
    jsonb_build_object('fiscalization_status', v_status, 'receipt', _receipt_number));

  RETURN jsonb_build_object('fiscalization_status', v_status);
END;
$$;


--
-- Name: set_order_item_station(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_order_item_station() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  SELECT station INTO NEW.station FROM public.menu_items WHERE id = NEW.menu_item_id;
  NEW.station := COALESCE(NEW.station, 'kitchen');
  RETURN NEW;
END;
$$;


--
-- Name: set_reco_auto_holdout(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_reco_auto_holdout(_pct integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_pct smallint := GREATEST(0, LEAST(50, COALESCE(_pct, 0)))::smallint;
BEGIN
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can change measuring' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.restaurant_settings SET reco_auto_holdout_pct = v_pct WHERE venue_id = v_venue;
  PERFORM public.write_audit('experiment.auto_holdout', 'settings', NULL::uuid, NULL::jsonb,
    jsonb_build_object('reco_auto_holdout_pct', v_pct));
  RETURN public.reco_keep_measuring() -> v_venue::text;
END;
$$;


--
-- Name: shift_close_for(date, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.shift_close_for(_day date DEFAULT NULL::date, _venue uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := COALESCE(_venue, public.current_venue());
  v_day date := COALESCE(_day, public.business_day());
  v_row public.shift_closes;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read a shift close' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_row FROM public.shift_closes WHERE venue_id = v_venue AND day = v_day;
  IF NOT FOUND THEN RETURN NULL; END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'day', v_row.day,
    'closed_at', v_row.closed_at,
    'closed_by', v_row.closed_by,
    'expected_cash', v_row.expected_cash,
    'counted_cash', v_row.counted_cash,
    'expected_terminal', v_row.expected_terminal,
    'counted_terminal', v_row.counted_terminal,
    'terminal_batch_reference', v_row.terminal_batch_reference,
    'notes', v_row.notes,
    'acknowledged_issues', v_row.acknowledged_issues
  );
END;
$$;


--
-- Name: smoothed_acceptance(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.smoothed_acceptance(_accepted integer, _shown integer) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT public.smoothed_acceptance(_accepted, _shown, 1::numeric, 12::numeric);
$$;


--
-- Name: smoothed_acceptance(integer, integer, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.smoothed_acceptance(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT round(
    (COALESCE(_accepted, 0) + GREATEST(COALESCE(_alpha0, 1), 0.000001))::numeric
    / (COALESCE(_shown, 0) + GREATEST(COALESCE(_alpha0, 1), 0.000001)
                           + GREATEST(COALESCE(_beta0, 12), 0.000001))::numeric,
    4);
$$;


--
-- Name: sold_out_impact(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sold_out_impact(_days integer DEFAULT 30) RETURNS TABLE(item_id uuid, name text, views bigint, revenue numeric, last_sold_day date, selling_days integer, avg_daily_revenue_when_available numeric, estimated_lost_revenue numeric)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
  v_since timestamptz := public.analytics_window_start(_days);
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH trading AS (
    SELECT DISTINCT public.business_day(co.created_at) AS day
      FROM public.completed_orders co
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE co.created_at >= v_since
  ),
  hist AS (
    SELECT oi.menu_item_id                               AS hist_item,
           sum(oi.quantity * oi.unit_price)              AS hist_revenue,
           max(public.business_day(co.created_at))       AS hist_last_day
      FROM public.order_items oi
      JOIN public.completed_orders co ON co.id = oi.order_id
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE co.created_at >= v_since
     GROUP BY 1
  ),
  looks AS (
    SELECT public.analytics_uuid(e.props->>'item_id') AS look_item, count(*) AS n_views
      FROM public.analytics_events e
     WHERE e.occurred_at >= v_since AND e.event = 'item_viewed'
       AND COALESCE(e.venue_id, public.default_venue()) = v_venue
       AND public.analytics_uuid(e.props->>'item_id') IS NOT NULL
     GROUP BY 1
  ),
  candidates AS (
    SELECT mi.id AS r_item, mi.name AS r_name,
           COALESCE(looks.n_views, 0) AS r_views,
           COALESCE(hist.hist_revenue, 0)::numeric AS r_revenue,
           hist.hist_last_day AS r_last_day,
           (SELECT count(*)::int FROM trading t
             WHERE t.day >= public.business_day(GREATEST(v_since, mi.created_at))
               AND t.day <= hist.hist_last_day) AS r_days
      FROM public.menu_items mi
      LEFT JOIN hist  ON hist.hist_item = mi.id
      LEFT JOIN looks ON looks.look_item = mi.id
     WHERE mi.venue_id = v_venue AND mi.is_available = false
  )
  SELECT r_item, r_name, r_views, round(r_revenue, 2), r_last_day, COALESCE(r_days, 0),
         COALESCE(round(r_revenue / NULLIF(r_days, 0), 2), 0),
         COALESCE(round(r_revenue / NULLIF(r_days, 0), 2), 0)
    FROM candidates
   ORDER BY 7 DESC, 3 DESC;
END;
$$;


--
-- Name: staff_ack_bill_request(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_ack_bill_request(_request_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_req public.bill_requests;
  v_me uuid := auth.uid();
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can take a bill request' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req FROM public.bill_requests WHERE id = _request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bill request not found'; END IF;

  IF NOT public.can_staff(v_req.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_req.venue_id);

  IF v_req.status = 'resolved' THEN
    RETURN jsonb_build_object('status', 'resolved', 'claimed_by', v_req.resolved_by, 'mine', false);
  END IF;

  IF v_req.acknowledged_by IS NOT NULL
     AND v_req.acknowledged_by <> v_me
     AND v_req.acknowledged_at > now() - interval '3 minutes'
  THEN
    RETURN jsonb_build_object('status', 'acknowledged', 'claimed_by', v_req.acknowledged_by, 'mine', false);
  END IF;

  UPDATE public.bill_requests
     SET status = 'acknowledged', acknowledged_by = v_me, acknowledged_at = now()
   WHERE id = _request_id;

  RETURN jsonb_build_object('status', 'acknowledged', 'claimed_by', v_me, 'mine', true);
END;
$$;


--
-- Name: staff_ack_waiter_call(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_ack_waiter_call(_call_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_call public.waiter_calls;
  v_me uuid := auth.uid();
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can take a call' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_call FROM public.waiter_calls WHERE id = _call_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Call not found'; END IF;

  IF NOT public.can_staff(v_call.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_call.venue_id);

  IF v_call.status = 'resolved' THEN
    RETURN jsonb_build_object('status', 'resolved', 'claimed_by', v_call.resolved_by, 'mine', false);
  END IF;

  -- Someone else has it and is still plausibly walking there.
  IF v_call.acknowledged_by IS NOT NULL
     AND v_call.acknowledged_by <> v_me
     AND v_call.acknowledged_at > now() - interval '3 minutes'
  THEN
    RETURN jsonb_build_object('status', 'acknowledged', 'claimed_by', v_call.acknowledged_by, 'mine', false);
  END IF;

  UPDATE public.waiter_calls
     SET status = 'acknowledged', acknowledged_by = v_me, acknowledged_at = now()
   WHERE id = _call_id;

  RETURN jsonb_build_object('status', 'acknowledged', 'claimed_by', v_me, 'mine', true);
END;
$$;


--
-- Name: staff_block_session(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_block_session(_session_id uuid, _reason text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_reason text := COALESCE(nullif(left(trim(coalesce(_reason, '')), 400), ''), 'Blocked by staff');
  v_me uuid := auth.uid();
  v_cancelled uuid[];
  v_kept int;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can block a table' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_session FROM public.table_sessions WHERE id = _session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Table session not found';
  END IF;

  IF v_session.blocked_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'already_blocked', 'cancelled_orders', 0);
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  WITH doomed AS (
    SELECT o.id
      FROM public.orders o
     WHERE o.table_session_id = _session_id
       AND o.status IN ('pending', 'confirmed')
       AND o.payment_status NOT IN ('paid', 'refunded', 'partially_refunded')
       AND NOT EXISTS (
         SELECT 1 FROM public.order_ticket_events te
          WHERE te.order_id = o.id
            AND (te.printed_at IS NOT NULL OR te.status IN ('claimed', 'printed')))
     FOR UPDATE
  ), done AS (
    UPDATE public.orders o
       SET status = 'cancelled',
           cancelled_at = now(),
           cancelled_by = v_me,
           cancel_reason = left('Table blocked: ' || v_reason, 500)
      FROM doomed d
     WHERE o.id = d.id
    RETURNING o.id
  )
  SELECT COALESCE(array_agg(id), '{}') INTO v_cancelled FROM done;

  UPDATE public.order_ticket_events
     SET status = 'cancelled', updated_at = now()
   WHERE order_id = ANY(v_cancelled) AND status IN ('queued', 'exported', 'failed');

  SELECT count(*) INTO v_kept
    FROM public.orders
   WHERE table_session_id = _session_id AND status <> 'cancelled';

  UPDATE public.table_sessions
     SET is_active = false,
         closed_at = COALESCE(closed_at, now()),
         blocked_at = now()
   WHERE id = _session_id;

  UPDATE public.session_join_requests
     SET status = 'declined', resolved_by_name = 'staff'
   WHERE table_session_id = _session_id AND status = 'pending';

  UPDATE public.waiter_calls
     SET status = 'resolved', resolved_at = now(), resolved_by = v_me
   WHERE table_session_id = _session_id AND status <> 'resolved';

  UPDATE public.bill_requests
     SET status = 'resolved', resolved_at = now(), resolved_by = v_me
   WHERE table_session_id = _session_id AND status <> 'resolved';

  PERFORM public.write_audit('table_session.blocked', 'table_session', _session_id,
    jsonb_build_object('is_active', v_session.is_active, 'table_id', v_session.table_id),
    jsonb_build_object('blocked', true, 'cancelled_orders', to_jsonb(v_cancelled), 'orders_left', v_kept),
    v_reason);

  RETURN jsonb_build_object(
    'status', 'blocked',
    'cancelled_orders', COALESCE(array_length(v_cancelled, 1), 0),
    'orders_left', v_kept);
END;
$$;


--
-- Name: staff_bump_order_item(uuid, public.order_item_status); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_bump_order_item(_item_id uuid, _status public.order_item_status) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_item public.order_items;
  v_order public.orders;
  v_venue uuid;
  v_window int;
  v_backwards boolean;
  v_left_at timestamptz;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can bump items' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_item FROM public.order_items WHERE id = _item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order line not found'; END IF;

  v_venue := v_item.venue_id;
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can bump items' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);

  v_window := COALESCE((SELECT kitchen_undo_seconds FROM public.restaurant_settings WHERE venue_id = v_venue), 90);

  IF v_item.status = _status THEN
    RETURN jsonb_build_object('item_id', _item_id, 'item_status', _status, 'changed', false);
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_item.order_id;
  IF v_order.status IN ('awaiting_payment', 'payment_failed') THEN
    RAISE EXCEPTION 'This order has not been paid for yet — it is not in the kitchen';
  END IF;
  IF v_order.status = 'cancelled' THEN
    RAISE EXCEPTION 'This order was cancelled';
  END IF;

  v_backwards := public.order_item_status_rank(_status) < public.order_item_status_rank(v_item.status);

  IF v_backwards THEN
    -- Undo is time-boxed against the stamp of the state being left, so a
    -- mis-tap is recoverable and a half-hour-old mistake is not quietly rewritten.
    v_left_at := CASE v_item.status
      WHEN 'preparing' THEN v_item.started_at
      WHEN 'ready' THEN v_item.ready_at
      WHEN 'served' THEN v_item.served_at
      ELSE NULL END;

    IF v_left_at IS NULL OR v_left_at < now() - make_interval(secs => v_window) THEN
      RAISE EXCEPTION 'The undo window for this line has passed'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  PERFORM set_config('tirumi.item_ctx', 'on', true);

  UPDATE public.order_items
     SET status = _status,
         bumped_by = auth.uid(),
         started_at = CASE WHEN _status = 'preparing' THEN COALESCE(started_at, now())
                           WHEN v_backwards AND _status = 'pending' THEN NULL ELSE started_at END,
         ready_at   = CASE WHEN _status = 'ready' THEN COALESCE(ready_at, now())
                           WHEN v_backwards AND _status IN ('pending', 'preparing') THEN NULL ELSE ready_at END,
         served_at  = CASE WHEN _status = 'served' THEN COALESCE(served_at, now())
                           WHEN v_backwards THEN NULL ELSE served_at END
   WHERE id = _item_id;

  PERFORM public.write_audit(
    CASE WHEN v_backwards THEN 'order_item.reverted' ELSE 'order_item.bumped' END,
    'order_item', _item_id,
    jsonb_build_object('status', v_item.status),
    jsonb_build_object('status', _status));

  SELECT * INTO v_order FROM public.orders WHERE id = v_item.order_id;

  RETURN jsonb_build_object(
    'item_id', _item_id,
    'item_status', _status,
    'changed', true,
    'order_id', v_order.id,
    'order_status', v_order.status,
    'undo_seconds', v_window
  );
END;
$$;


--
-- Name: staff_bump_order_items(uuid[], public.order_item_status); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_bump_order_items(_item_ids uuid[], _status public.order_item_status) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_id uuid;
  v_updated int := 0;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can bump items' USING ERRCODE = 'insufficient_privilege';
  END IF;

  FOREACH v_id IN ARRAY COALESCE(_item_ids, '{}') LOOP
    -- Per-item so one ineligible line (cancelled order, closed undo window)
    -- does not silently abort the rest of the tray.
    BEGIN
      PERFORM public.staff_bump_order_item(v_id, _status);
      v_updated := v_updated + 1;
    EXCEPTION WHEN others THEN NULL;
    END;
  END LOOP;

  RETURN jsonb_build_object('updated', v_updated, 'requested', COALESCE(array_length(_item_ids, 1), 0));
END;
$$;


--
-- Name: staff_close_all_tables(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_close_all_tables() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.is_staff_member() OR NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can close the tables' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN public.close_settled_sessions(v_venue, false, 'Close all tables');
END;
$$;


--
-- Name: staff_close_session(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_close_session(_session_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_outstanding numeric := 0;
  v_unpaid int := 0;
  v_me uuid := auth.uid();
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can free a table' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Locked, so a payment and a close racing on the same table serialise.
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Table session not found'; END IF;

  IF NOT public.can_staff(v_session.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_session.venue_id);

  IF NOT v_session.is_active THEN
    RETURN jsonb_build_object('closed', true, 'already_closed', true, 'outstanding', 0, 'unpaid_orders', 0);
  END IF;

  SELECT s.outstanding, s.unpaid_orders INTO v_outstanding, v_unpaid
    FROM public.session_outstanding(_session_id) s;

  IF v_unpaid > 0 THEN
    RETURN jsonb_build_object(
      'closed', false, 'already_closed', false,
      'outstanding', v_outstanding, 'unpaid_orders', v_unpaid);
  END IF;

  UPDATE public.table_sessions
     SET is_active = false, closed_at = now()
   WHERE id = _session_id;

  UPDATE public.waiter_calls
     SET status = 'resolved', resolved_at = now(), resolved_by = v_me
   WHERE table_session_id = _session_id AND status <> 'resolved';

  UPDATE public.bill_requests
     SET status = 'resolved', resolved_at = now(), resolved_by = v_me
   WHERE table_session_id = _session_id AND status <> 'resolved';

  PERFORM public.write_audit('table.freed', 'table_session', _session_id,
    jsonb_build_object('is_active', true, 'table_id', v_session.table_id),
    jsonb_build_object('is_active', false), NULL);

  RETURN jsonb_build_object('closed', true, 'already_closed', false, 'outstanding', 0, 'unpaid_orders', 0);
END;
$$;


--
-- Name: staff_decide_reservation(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_decide_reservation(_id uuid, _decision text, _reply text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  r public.reservations%ROWTYPE;
  v_next text;
  v_reply text := nullif(left(regexp_replace(trim(coalesce(_reply, '')), '\s+', ' ', 'g'), 300), '');
BEGIN
  SELECT * INTO r FROM public.reservations WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.can_admin(r.venue_id) THEN
    RAISE EXCEPTION 'Only the restaurant''s admin can answer a reservation' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF r.reserved_for < now() THEN
    RAISE EXCEPTION 'The time of this reservation has passed' USING ERRCODE = '22023';
  END IF;

  v_next := CASE
    WHEN _decision = 'confirm' AND r.status IN ('pending', 'declined') THEN 'confirmed'
    WHEN _decision = 'decline' AND r.status = 'pending' THEN 'declined'
    WHEN _decision = 'cancel' AND r.status = 'confirmed' THEN 'cancelled'
  END;
  IF v_next IS NULL THEN
    RAISE EXCEPTION 'This reservation is % and cannot be %', r.status,
      CASE _decision WHEN 'confirm' THEN 'confirmed' WHEN 'decline' THEN 'declined' WHEN 'cancel' THEN 'cancelled' ELSE 'changed' END
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.reservations
     SET status = v_next,
         reply = v_reply,
         decided_at = now(),
         decided_by = auth.uid(),
         cancelled_by = CASE WHEN v_next = 'cancelled' THEN 'restaurant' END,
         updated_at = now()
   WHERE id = _id;

  PERFORM public.use_venue(r.venue_id);
  PERFORM public.write_audit('reservation.' || v_next, 'reservation', r.id,
    jsonb_build_object('status', r.status),
    jsonb_build_object('status', v_next, 'reserved_for', r.reserved_for, 'party_size', r.party_size),
    v_reply);

  RETURN jsonb_build_object('id', r.id, 'status', v_next);
END;
$$;


--
-- Name: staff_mark_session_seen(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_mark_session_seen(_session_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can do this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT venue_id INTO v_venue FROM public.table_sessions WHERE id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Table session not found';
  END IF;
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  PERFORM public.mark_session_seen(_session_id);
  RETURN jsonb_build_object('seen', true);
END;
$$;


--
-- Name: staff_open_tables(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_open_tables() RETURNS jsonb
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
    JOIN public.tables t ON t.id = ts.table_id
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


--
-- Name: staff_performance(date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_performance(_from date DEFAULT (public.business_day() - 6), _to date DEFAULT public.business_day()) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_from timestamptz;
  v_to timestamptz;
  v_waiters jsonb;
  v_unassigned jsonb;
  v_low jsonb;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read staff performance' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _to < _from THEN
    RAISE EXCEPTION 'End date is before start date';
  END IF;
  IF (_to - _from) > 400 THEN
    RAISE EXCEPTION 'Range is limited to 400 days';
  END IF;

  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);

  WITH sales AS (
    SELECT co.assigned_waiter_id AS waiter_id,
           co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0) AS net,
           COALESCE(co.tip_amount, 0) AS tip,
           EXTRACT(EPOCH FROM (co.confirmed_at - COALESCE(co.released_to_kitchen_at, co.created_at))) / 60.0 AS confirm_min,
           EXTRACT(EPOCH FROM (co.served_at - COALESCE(co.released_to_kitchen_at, co.created_at))) / 60.0 AS served_min
      FROM public.completed_orders co
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE co.created_at >= v_from AND co.created_at < v_to
  ),
  by_sales AS (
    SELECT waiter_id,
           count(*) AS orders,
           round(sum(net), 2) AS net_sales,
           round(sum(tip), 2) AS tips,
           round(avg(confirm_min) FILTER (WHERE confirm_min >= 0)::numeric, 1) AS avg_confirm_minutes,
           round(avg(served_min) FILTER (WHERE served_min >= 0)::numeric, 1) AS avg_served_minutes
      FROM sales
     WHERE waiter_id IS NOT NULL
     GROUP BY waiter_id
  ),
  by_sessions AS (
    SELECT ts.assigned_waiter_id AS waiter_id,
           count(*) AS tables,
           round(avg(EXTRACT(EPOCH FROM (ts.closed_at - ts.opened_at)) / 60.0)
                 FILTER (WHERE ts.closed_at IS NOT NULL)::numeric, 1) AS avg_turn_minutes
      FROM public.table_sessions ts
     WHERE ts.venue_id = v_venue
       AND ts.opened_at >= v_from AND ts.opened_at < v_to
       AND ts.assigned_waiter_id IS NOT NULL
     GROUP BY ts.assigned_waiter_id
  ),
  by_ratings AS (
    SELECT r.waiter_id, count(*) AS ratings, round(avg(r.rating)::numeric, 2) AS avg_rating
      FROM public.server_ratings r
     WHERE r.venue_id = v_venue
       AND r.created_at >= v_from AND r.created_at < v_to
       AND r.waiter_id IS NOT NULL
     GROUP BY r.waiter_id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'waiter_id', w.id,
           'name', w.display_name,
           'is_active', w.is_active,
           'orders', COALESCE(s.orders, 0),
           'net_sales', COALESCE(s.net_sales, 0),
           'tips', COALESCE(s.tips, 0),
           'tables', COALESCE(t.tables, 0),
           'ratings', COALESCE(r.ratings, 0),
           'avg_rating', r.avg_rating,
           'avg_confirm_minutes', s.avg_confirm_minutes,
           'avg_served_minutes', s.avg_served_minutes,
           'avg_turn_minutes', t.avg_turn_minutes
         ) ORDER BY COALESCE(s.net_sales, 0) DESC, w.display_name), '[]'::jsonb)
    INTO v_waiters
    FROM public.waiters w
    LEFT JOIN by_sales s    ON s.waiter_id = w.id
    LEFT JOIN by_sessions t ON t.waiter_id = w.id
    LEFT JOIN by_ratings r  ON r.waiter_id = w.id
   -- A former waiter still appears for a range in which they worked.
   WHERE (w.is_active AND w.venue_id = v_venue)
      OR s.waiter_id IS NOT NULL OR t.waiter_id IS NOT NULL OR r.waiter_id IS NOT NULL;

  -- Sales nobody was assigned to, so the per-waiter figures visibly do not
  -- have to add up to the day's total.
  SELECT jsonb_build_object(
           'orders', count(*),
           'net_sales', COALESCE(round(sum(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0)), 2), 0))
    INTO v_unassigned
    FROM public.completed_orders co
    JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
   WHERE co.created_at >= v_from AND co.created_at < v_to
     AND co.assigned_waiter_id IS NULL;

  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'created_at' DESC), '[]'::jsonb)
    INTO v_low
    FROM (
      SELECT jsonb_build_object(
               'waiter_id', r.waiter_id,
               'waiter_name', w.display_name,
               'rating', r.rating,
               'comment', r.comment,
               'created_at', r.created_at) AS x
        FROM public.server_ratings r
        LEFT JOIN public.waiters w ON w.id = r.waiter_id
       WHERE r.venue_id = v_venue
         AND r.created_at >= v_from AND r.created_at < v_to
         AND r.rating <= 2
       ORDER BY r.created_at DESC
       LIMIT 10
    ) t;

  RETURN jsonb_build_object(
    'from', _from,
    'to', _to,
    'today', public.business_day(),
    'waiters', v_waiters,
    'unassigned', v_unassigned,
    'low_ratings', v_low
  );
END;
$$;


--
-- Name: staff_push_claim(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_push_claim(_source text, _id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  DELETE FROM public.staff_push_sent WHERE sent_at < now() - interval '2 days';
  DELETE FROM public.staff_push_subscriptions s
   WHERE NOT EXISTS (SELECT 1 FROM public.waiters w
                      WHERE w.user_id = s.user_id AND w.venue_id = s.venue_id);
  INSERT INTO public.staff_push_sent(source, source_id) VALUES (_source, _id)
  ON CONFLICT DO NOTHING;
  RETURN FOUND;
END;
$$;


--
-- Name: staff_push_endpoint_ok(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_push_endpoint_ok(_endpoint text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT coalesce(
    length(_endpoint) <= 2048
    AND _endpoint ~* '^https://([a-z0-9-]+\.)*(googleapis\.com|mozilla\.com|push\.apple\.com|notify\.windows\.com)(:443)?/',
    false);
$$;


--
-- Name: staff_push_notify(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_push_notify() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
BEGIN
  IF TG_TABLE_NAME = 'orders' AND NEW.status::text IN ('awaiting_payment', 'payment_failed', 'cancelled') THEN
    RETURN NEW;
  END IF;
  IF to_regnamespace('net') IS NULL THEN
    RETURN NEW;
  END IF;
  BEGIN
    EXECUTE 'SELECT net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := $4)'
      USING public.staff_push_url(),
            jsonb_build_object('table', TG_TABLE_NAME, 'id', NEW.id),
            '{"Content-Type": "application/json"}'::jsonb,
            5000;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'lock-screen alert not queued for % %: %', TG_TABLE_NAME, NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$_$;


--
-- Name: staff_push_shift(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_push_shift(_venue uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'day_start', (SELECT r.starts_at FROM public.business_day_range(public.business_day()) r),
    'rota', coalesce((SELECT jsonb_agg(DISTINCT sa.waiter_id)
                        FROM public.section_assignments sa
                       WHERE sa.venue_id = _venue AND sa.shift_date = public.business_day()), '[]'::jsonb));
$$;


--
-- Name: staff_push_subscribe(text, jsonb, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_push_subscribe(_endpoint text, _keys jsonb, _venue uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Sign in to turn on lock-screen alerts' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.waiters w
                  WHERE w.user_id = v_user AND w.venue_id = _venue AND w.is_active) THEN
    RAISE EXCEPTION 'Lock-screen alerts are for this restaurant''s waiters' USING ERRCODE = '42501';
  END IF;
  IF NOT public.staff_push_endpoint_ok(_endpoint) THEN
    RAISE EXCEPTION 'Not a push service address' USING ERRCODE = '22023';
  END IF;
  -- A P-256 public key (65 bytes) and a 16-byte secret, base64url.
  IF coalesce(_keys ->> 'p256dh', '') !~ '^[A-Za-z0-9_-]{86,88}={0,2}$'
     OR coalesce(_keys ->> 'auth', '') !~ '^[A-Za-z0-9_-]{21,24}={0,2}$' THEN
    RAISE EXCEPTION 'Not a browser''s push keys' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.staff_push_subscriptions WHERE endpoint = _endpoint AND user_id <> v_user;

  INSERT INTO public.staff_push_subscriptions(user_id, venue_id, endpoint, keys)
  VALUES (v_user, _venue, _endpoint,
          jsonb_build_object('p256dh', _keys ->> 'p256dh', 'auth', _keys ->> 'auth'))
  ON CONFLICT (endpoint, venue_id) DO UPDATE
    SET keys = EXCLUDED.keys, last_seen_at = now();

  RETURN jsonb_build_object('subscribed', true, 'venue_id', _venue);
END;
$_$;


--
-- Name: staff_push_url(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_push_url() RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  -- Lock-screen alerts: no project is called until scripts/provision aims this at one.
  SELECT NULL::text;
$$;


--
-- Name: staff_release_held_order(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_release_held_order(_order_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_ticket uuid;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can confirm an order' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF NOT public.can_staff(v_order.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_order.venue_id);

  IF v_order.status = 'cancelled' THEN
    RAISE EXCEPTION 'This order was already rejected' USING ERRCODE = 'check_violation';
  END IF;

  IF v_order.released_to_kitchen_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'already_released', 'order_id', v_order.id);
  END IF;

  -- An unreleased order that is not held is a card order waiting for money.
  -- Staff confirming it would print food nobody has paid for.
  IF v_order.held_reason IS NULL THEN
    RAISE EXCEPTION 'This order is not waiting for confirmation' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  UPDATE public.orders
     SET released_to_kitchen_at = now(),
         held_reason = NULL
   WHERE id = _order_id;

  PERFORM public.mark_session_seen(v_order.table_session_id);

  -- The same call guest_place_order makes for an order that was never held.
  v_ticket := public.enqueue_station_tickets(_order_id);

  PERFORM public.write_audit('order.hold_released', 'order', _order_id,
    jsonb_build_object('held_reason', v_order.held_reason, 'held_at', v_order.held_at),
    jsonb_build_object('released_to_kitchen_at', now()), NULL);

  RETURN jsonb_build_object('status', 'released', 'order_id', _order_id, 'ticket_id', v_ticket);
END;
$$;


--
-- Name: staff_resolve_bill_request(uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_resolve_bill_request(_request_id uuid, _close_session boolean DEFAULT false) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_req public.bill_requests;
  v_me uuid := auth.uid();
  v_close jsonb;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can resolve a bill request' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req FROM public.bill_requests WHERE id = _request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bill request not found'; END IF;

  UPDATE public.bill_requests
     SET status = 'resolved', resolved_at = now(), resolved_by = v_me
   WHERE id = _request_id AND status <> 'resolved';

  IF NOT _close_session THEN
    RETURN jsonb_build_object('resolved', true, 'closed', false, 'outstanding', 0);
  END IF;

  v_close := public.staff_close_session(v_req.table_session_id);
  RETURN jsonb_build_object(
    'resolved', true,
    'closed', (v_close->>'closed')::boolean,
    'outstanding', (v_close->>'outstanding')::numeric);
END;
$$;


--
-- Name: staff_resolve_waiter_call(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_resolve_waiter_call(_call_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_me uuid := auth.uid();
  v_rows int := 0;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can resolve a call' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.waiter_calls
     SET status = 'resolved', resolved_at = now(), resolved_by = v_me
   WHERE id = _call_id AND status <> 'resolved';

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN jsonb_build_object('resolved', v_rows > 0);
END;
$$;


--
-- Name: staff_revert_order_status(uuid, public.order_status, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_revert_order_status(_order_id uuid, _to public.order_status, _reason text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_venue uuid;
  v_window int;
  v_left_at timestamptz;
  v_is_admin boolean;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can undo' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  v_venue := v_order.venue_id;
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can undo' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);

  v_window := COALESCE((SELECT kitchen_undo_seconds FROM public.restaurant_settings WHERE venue_id = v_venue), 90);
  -- A manager of this order's restaurant.
  v_is_admin := public.can_admin(v_venue);

  IF NOT public.order_revert_allowed(v_order.status, _to) THEN
    RAISE EXCEPTION 'Cannot undo % back to %', v_order.status, _to
      USING ERRCODE = 'check_violation';
  END IF;

  v_left_at := CASE v_order.status
    WHEN 'confirmed' THEN v_order.confirmed_at
    WHEN 'preparing' THEN v_order.preparing_at
    WHEN 'ready' THEN v_order.ready_at
    WHEN 'served' THEN v_order.served_at
    ELSE NULL END;

  IF v_left_at IS NULL OR v_left_at < now() - make_interval(secs => v_window) THEN
    RAISE EXCEPTION 'The undo window has passed — ask a manager'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Money already moved: a manager decision, not a line-cook one.
  IF v_order.status = 'served' AND v_order.payment_status = 'paid' AND NOT v_is_admin THEN
    RAISE EXCEPTION 'A manager must undo a served order that has been paid for'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM set_config('tirumi.revert_ctx', 'on', true);

  UPDATE public.orders
     SET status = _to,
         -- Clear only the stamp of the state being left. The earlier stamps
         -- stand: the order genuinely was in prep for that whole time.
         served_at    = CASE WHEN public.order_status_rank(_to) < 50 THEN NULL ELSE served_at END,
         ready_at     = CASE WHEN public.order_status_rank(_to) < 40 THEN NULL ELSE ready_at END,
         preparing_at = CASE WHEN public.order_status_rank(_to) < 30 THEN NULL ELSE preparing_at END,
         confirmed_at = CASE WHEN public.order_status_rank(_to) < 20 THEN NULL ELSE confirmed_at END
   WHERE id = _order_id;

  PERFORM set_config('tirumi.item_ctx', 'on', true);
  UPDATE public.order_items
     SET status = CASE
           WHEN _to = 'ready' THEN 'ready'
           WHEN _to IN ('preparing', 'confirmed') THEN 'preparing'
           ELSE 'pending' END::public.order_item_status,
         served_at = CASE WHEN public.order_status_rank(_to) < 50 THEN NULL ELSE served_at END,
         ready_at  = CASE WHEN public.order_status_rank(_to) < 40 THEN NULL ELSE ready_at END
   WHERE order_id = _order_id
     AND public.order_item_status_rank(status) > CASE
           WHEN _to = 'ready' THEN 30 WHEN _to IN ('preparing', 'confirmed') THEN 20 ELSE 10 END;

  PERFORM public.write_audit('order.status_reverted', 'order', _order_id,
    jsonb_build_object('status', v_order.status, 'age_seconds', round(EXTRACT(EPOCH FROM (now() - v_left_at)))),
    jsonb_build_object('status', _to), _reason);

  RETURN jsonb_build_object('status', _to, 'reverted_from', v_order.status);
END;
$$;


--
-- Name: staff_set_covers(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_set_covers(_session_id uuid, _covers integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can set covers' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF _covers IS NOT NULL AND (_covers < 1 OR _covers > 50) THEN
    RAISE EXCEPTION 'Covers must be between 1 and 50' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.table_sessions SET covers = _covers WHERE id = _session_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;

  RETURN jsonb_build_object('covers', _covers);
END;
$$;


--
-- Name: staff_take_table(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_take_table(_session_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_waiter uuid;
  v_session public.table_sessions;
  v_venue uuid;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can take a table' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT s.venue_id INTO v_venue FROM public.table_sessions s WHERE s.id = _session_id;
  IF v_venue IS NOT NULL AND NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can take a table' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Someone who waits in both restaurants takes the table as that restaurant's waiter.
  SELECT w.id INTO v_waiter FROM public.waiters w
   WHERE w.user_id = auth.uid() AND (v_venue IS NULL OR w.venue_id = v_venue)
   LIMIT 1;
  IF v_waiter IS NULL THEN
    RAISE EXCEPTION 'No waiter profile is linked to this account';
  END IF;

  -- Locked, so two waiters tapping the same table at once serialise.
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _session_id FOR UPDATE;
  IF NOT FOUND OR NOT v_session.is_active THEN
    RETURN jsonb_build_object('taken', false, 'reason', 'not_open');
  END IF;

  IF v_session.assigned_waiter_id IS NOT NULL AND v_session.assigned_waiter_id <> v_waiter THEN
    RETURN jsonb_build_object(
      'taken', false, 'reason', 'already_taken',
      'waiter', (SELECT w.display_name FROM public.waiters w WHERE w.id = v_session.assigned_waiter_id));
  END IF;

  UPDATE public.table_sessions
     SET assigned_waiter_id = v_waiter,
         staff_seen_at = COALESCE(staff_seen_at, now())
   WHERE id = _session_id;

  RETURN jsonb_build_object('taken', true);
END;
$$;


--
-- Name: staff_update_order_status(uuid, public.order_status); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.staff_update_order_status(_order_id uuid, _status public.order_status) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_item_status public.order_item_status;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can change an order status' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  IF NOT public.can_staff(v_order.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_order.venue_id);

  IF _status IN ('awaiting_payment', 'payment_failed') THEN
    RAISE EXCEPTION 'Payment states are set by the payment system, not by staff';
  END IF;

  IF v_order.status IN ('awaiting_payment', 'payment_failed') THEN
    RAISE EXCEPTION 'This order has not been paid for yet — it is not in the kitchen';
  END IF;

  IF NOT public.order_transition_allowed(v_order.status, _status) THEN
    RAISE EXCEPTION 'Cannot move an order from % to %', v_order.status, _status
      USING ERRCODE = 'check_violation';
  END IF;

  -- Order first, THEN items. See sync_order_status_from_items: this ordering is
  -- what prevents the derivation trigger from recursing.
  UPDATE public.orders SET status = _status WHERE id = _order_id;

  v_item_status := CASE _status
    WHEN 'served' THEN 'served' WHEN 'ready' THEN 'ready'
    WHEN 'preparing' THEN 'preparing' ELSE NULL END::public.order_item_status;

  IF v_item_status IS NOT NULL THEN
    PERFORM set_config('tirumi.item_ctx', 'on', true);
    UPDATE public.order_items
       SET status = v_item_status,
           started_at = CASE WHEN v_item_status >= 'preparing' THEN COALESCE(started_at, now()) ELSE started_at END,
           ready_at   = CASE WHEN v_item_status IN ('ready', 'served') THEN COALESCE(ready_at, now()) ELSE ready_at END,
           served_at  = CASE WHEN v_item_status = 'served' THEN COALESCE(served_at, now()) ELSE served_at END
     WHERE order_id = _order_id
       AND public.order_item_status_rank(status) < public.order_item_status_rank(v_item_status);
  END IF;

  PERFORM public.write_audit('order.status_changed', 'order', _order_id,
    jsonb_build_object('status', v_order.status), jsonb_build_object('status', _status));

  RETURN jsonb_build_object('status', _status);
END;
$$;


--
-- Name: stamp_join_request_resolved(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stamp_join_request_resolved() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.status <> 'pending' AND NEW.resolved_at IS NULL THEN
    NEW.resolved_at := now();
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: stamp_order_status_times(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stamp_order_status_times() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'confirmed' AND NEW.confirmed_at IS NULL THEN NEW.confirmed_at := now(); END IF;
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'confirmed' AND NEW.confirmed_at IS NULL THEN NEW.confirmed_at := now(); END IF;
    IF NEW.status = 'preparing' AND NEW.preparing_at IS NULL THEN NEW.preparing_at := now(); END IF;
    IF NEW.status = 'ready' AND NEW.ready_at IS NULL THEN NEW.ready_at := now(); END IF;
    IF NEW.status = 'served' AND NEW.served_at IS NULL THEN NEW.served_at := now(); END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: stamp_reco_holdout(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stamp_reco_holdout() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.reco_holdout IS NULL THEN
    NEW.reco_holdout := public.guest_in_reco_holdout(NEW.table_session_id);
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: start_experiment(text, text, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.start_experiment(_name text, _policy_version text, _holdout_pct smallint DEFAULT 10) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_id uuid;
BEGIN
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can start an experiment' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Close whatever is running. Two overlapping experiments assigning the same
  -- sessions would interfere and neither would mean anything.
  UPDATE public.experiments SET ended_at = now() WHERE ended_at IS NULL AND venue_id = v_venue;

  INSERT INTO public.experiments(name, policy_version, holdout_pct, venue_id)
  VALUES (_name, _policy_version, GREATEST(1, LEAST(50, _holdout_pct)), v_venue)
  RETURNING id INTO v_id;

  UPDATE public.restaurant_settings SET reco_holdout_pct = GREATEST(1, LEAST(50, _holdout_pct)) WHERE venue_id = v_venue;

  PERFORM public.write_audit('experiment.started', 'experiment', v_id, NULL,
    jsonb_build_object('name', _name, 'policy_version', _policy_version, 'holdout_pct', _holdout_pct));

  RETURN jsonb_build_object('id', v_id, 'name', _name, 'policy_version', _policy_version);
END;
$$;


--
-- Name: station_timings(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.station_timings(_days integer DEFAULT 28) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_days int := LEAST(GREATEST(COALESCE(_days, 28), 7), 90);
  v_today date := public.business_day();
  v_start timestamptz;
  v_now_part text := public.daypart_of(now());
  v_baseline jsonb;
  v_now jsonb;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read service times' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT starts_at INTO v_start FROM public.business_day_range(v_today - v_days);

  WITH tickets AS (
    SELECT o.id AS t_order,
           oi.station AS t_station,
           COALESCE(o.released_to_kitchen_at, o.created_at) AS t_sent,
           max(oi.ready_at) AS t_ready
      FROM public.completed_orders o
      JOIN public.order_items oi ON oi.order_id = o.id
     WHERE o.created_at >= v_start
       AND oi.venue_id = v_venue
     GROUP BY o.id, oi.station, COALESCE(o.released_to_kitchen_at, o.created_at)
    -- A ticket is done when every one of its lines is.
    HAVING count(*) = count(oi.ready_at)
  ),
  t AS (
    SELECT t_station AS station,
           public.business_day(t_sent) AS day,
           public.daypart_of(t_sent) AS part,
           t_ready AS ready,
           EXTRACT(EPOCH FROM (t_ready - t_sent)) / 60.0 AS minutes
      FROM tickets
     WHERE t_ready >= t_sent
  ),
  base AS (
    SELECT station, part, count(*)::int AS n,
           percentile_disc(0.5) WITHIN GROUP (ORDER BY minutes) AS p50,
           percentile_disc(0.9) WITHIN GROUP (ORDER BY minutes) AS p90
      FROM t WHERE day < v_today
     GROUP BY GROUPING SETS ((station, part), (station))
  ),
  recent AS (
    SELECT station, count(*)::int AS n,
           percentile_disc(0.5) WITHIN GROUP (ORDER BY minutes) AS p50,
           percentile_disc(0.9) WITHIN GROUP (ORDER BY minutes) AS p90
      FROM t WHERE ready >= now() - interval '2 hours'
     GROUP BY station
  ),
  compared AS (
    SELECT r.station, r.n, r.p50, r.p90,
           -- The same daypart's baseline when it has enough tickets, else the
           -- station's whole-day baseline.
           CASE WHEN bp.n >= 20 THEN bp.p90 ELSE ba.p90 END AS b_p90,
           CASE WHEN bp.n >= 20 THEN bp.n ELSE ba.n END AS b_n,
           CASE WHEN bp.n >= 20 THEN v_now_part ELSE 'all' END AS b_part
      FROM recent r
      LEFT JOIN base bp ON bp.station = r.station AND bp.part = v_now_part
      LEFT JOIN base ba ON ba.station = r.station AND ba.part IS NULL
  )
  SELECT
    (SELECT COALESCE(jsonb_agg(jsonb_build_object(
              'station', b.station, 'daypart', COALESCE(b.part, 'all'), 'tickets', b.n,
              'p50', round(b.p50::numeric, 1), 'p90', round(b.p90::numeric, 1))
            ORDER BY b.station, b.part NULLS FIRST), '[]'::jsonb) FROM base b),
    (SELECT COALESCE(jsonb_agg(jsonb_build_object(
              'station', c.station, 'daypart', v_now_part, 'tickets', c.n,
              'p50', round(c.p50::numeric, 1), 'p90', round(c.p90::numeric, 1),
              'baseline_p90', round(c.b_p90::numeric, 1), 'baseline_tickets', COALESCE(c.b_n, 0),
              'baseline_daypart', c.b_part,
              'ratio', CASE WHEN c.b_p90 > 0 THEN round((c.p90 / c.b_p90)::numeric, 2) END,
              'status', CASE
                          WHEN COALESCE(c.b_n, 0) < 20 THEN 'learning'
                          WHEN c.n < 10 THEN 'too_few_tickets'
                          WHEN c.p90 > 1.3 * c.b_p90 THEN 'slow'
                          ELSE 'normal' END,
              'alert', COALESCE(c.b_n, 0) >= 20 AND c.n >= 10 AND c.p90 > 1.3 * c.b_p90)
            ORDER BY c.station), '[]'::jsonb) FROM compared c)
    INTO v_baseline, v_now;

  RETURN jsonb_build_object(
    'window_days', v_days,
    'daypart_now', v_now_part,
    'baseline', v_baseline,
    'now', v_now);
END;
$$;


--
-- Name: stop_experiment(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.stop_experiment(_notes text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_id uuid;
BEGIN
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can stop an experiment' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.experiments SET ended_at = now(), notes = COALESCE(_notes, notes)
   WHERE ended_at IS NULL AND venue_id = v_venue RETURNING id INTO v_id;

  UPDATE public.restaurant_settings SET reco_holdout_pct = 0, reco_auto_holdout_pct = 0 WHERE venue_id = v_venue;
  PERFORM public.write_audit('experiment.stopped', 'experiment', v_id, NULL, NULL, _notes);
  RETURN jsonb_build_object('stopped', v_id IS NOT NULL, 'id', v_id);
END;
$$;


--
-- Name: suggestion_evidence(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.suggestion_evidence(_source_item_id uuid, _recommended_item_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_min int;
  v_row public.session_item_affinity;
  v_learned record;
  v_with_source int;
  v_low numeric;
BEGIN
  IF _source_item_id IS NULL OR _recommended_item_id IS NULL THEN
    RETURN jsonb_build_object('kind', 'none');
  END IF;

  SELECT venue_id INTO v_venue FROM public.menu_items WHERE id = _recommended_item_id;

  SELECT COALESCE(social_proof_min_sessions, 20) INTO v_min
    FROM public.restaurant_settings WHERE venue_id = COALESCE(v_venue, public.current_venue());

  SELECT lp.level, lp.tables INTO v_learned
    FROM public.reco_learned_pairs(ARRAY[_source_item_id], NULL) lp
   WHERE lp.item_id = _recommended_item_id AND lp.source_item_id = _source_item_id
   LIMIT 1;

  IF FOUND THEN
    IF v_learned.level <> 'item' THEN
      RETURN jsonb_build_object('kind', 'similar', 'level', v_learned.level, 'tables', v_learned.tables);
    END IF;

    SELECT r.tables INTO v_with_source
      FROM public.reco_learning r
     WHERE r.ctx_level = 'item' AND r.ctx_key = _source_item_id::text AND r.item_id IS NULL;
    v_low := public.wilson_lower(v_learned.tables, COALESCE(v_with_source, 0));

    IF COALESCE(v_with_source, 0) >= v_min AND v_low >= 0.20 THEN
      RETURN jsonb_build_object('kind', 'quantified', 'percent', round(v_low * 100), 'sessions', v_with_source);
    END IF;
    RETURN jsonb_build_object('kind', 'qualitative', 'sessions', v_with_source);
  END IF;

  SELECT * INTO v_row FROM public.session_item_affinity
   WHERE item_a = _source_item_id AND item_b = _recommended_item_id;

  -- No claim unless the pair beats chance on a pessimistic reading.
  IF NOT FOUND OR COALESCE(v_row.eb05, 0) <= 1 THEN
    RETURN jsonb_build_object('kind', 'none');
  END IF;

  IF v_row.a_sessions >= v_min AND v_row.confidence_low >= 0.20 THEN
    RETURN jsonb_build_object(
      'kind', 'quantified',
      -- Deliberately the conservative bound, and deliberately "visits".
      'percent', round(v_row.confidence_low * 100),
      'sessions', v_row.a_sessions);
  END IF;

  RETURN jsonb_build_object('kind', 'qualitative', 'sessions', v_row.a_sessions);
END;
$$;


--
-- Name: suggestion_impact(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.suggestion_impact(_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_since timestamptz := now() - make_interval(days => GREATEST(COALESCE(_days, 30), 1));
  v_net numeric;
  v_tips numeric;
  v_attributed numeric;
  v_orders int;
  v_orders_with int;
  v_shown bigint;
  v_accepted bigint;
  v_seen bigint;
  v_paid bigint;
  v_cover_sessions int;
  v_cover_treated numeric;
  v_cover_held numeric;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT COALESCE(sum(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0)), 0),
         COALESCE(sum(co.tip_amount), 0),
         count(*)
    INTO v_net, v_tips, v_orders
    FROM public.completed_orders co
    JOIN public.orders o ON o.id = co.id
   WHERE co.created_at > v_since
     AND o.venue_id = v_venue;

  SELECT COALESCE(sum(sc.line_total), 0), count(DISTINCT sc.order_id)
    INTO v_attributed, v_orders_with
    FROM public.suggestion_conversions sc
    JOIN public.completed_orders co ON co.id = sc.order_id
    JOIN public.orders o ON o.id = co.id
   WHERE sc.created_at > v_since
     AND o.venue_id = v_venue;

  -- Client taps. Kept because they are the only history before the ledger.
  -- Events from before there were two restaurants carry none, and are the default restaurant's.
  SELECT count(*) FILTER (WHERE event = 'suggestion_shown'),
         count(*) FILTER (WHERE event = 'suggestion_accepted')
    INTO v_shown, v_accepted
    FROM public.analytics_events
   WHERE occurred_at > v_since
     AND COALESCE(venue_id, public.default_venue()) = v_venue
     AND event IN ('suggestion_shown', 'suggestion_accepted');

  -- Server-verified: a sighting recorded once per decision, and a paid line.
  SELECT count(*),
         count(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM public.suggestion_conversions sc
             JOIN public.completed_orders co ON co.id = sc.order_id
            WHERE sc.decision_id = i.decision_id))
    INTO v_seen, v_paid
    FROM public.recommendation_impressions i
    JOIN public.recommendation_decisions d ON d.id = i.decision_id
    JOIN public.table_sessions ts ON ts.id = d.session_id
   WHERE i.seen_at > v_since
     AND ts.venue_id = v_venue;

  WITH visits AS (
    SELECT co.table_session_id,
           bool_or(o.reco_holdout) AS held,
           sum(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0)) AS net,
           max(s.covers) AS covers
      FROM public.completed_orders co
      JOIN public.orders o ON o.id = co.id
      JOIN public.table_sessions s ON s.id = co.table_session_id
     WHERE co.created_at > v_since
       AND o.venue_id = v_venue
       AND s.covers IS NOT NULL AND s.covers > 0
       AND o.reco_holdout IS NOT NULL
     GROUP BY co.table_session_id
  )
  SELECT count(*),
         avg(net / covers) FILTER (WHERE NOT held),
         avg(net / covers) FILTER (WHERE held)
    INTO v_cover_sessions, v_cover_treated, v_cover_held
    FROM visits;

  RETURN jsonb_build_object(
    'days', _days,
    'measure', 'net_sales_excl_tips_and_refunds',
    'total_revenue', round(v_net, 2),
    'net_sales', round(v_net, 2),
    'tips', round(v_tips, 2),
    'attributed_revenue', round(v_attributed, 2),
    'uplift_pct', CASE WHEN v_net > 0 THEN round(100 * v_attributed / v_net, 2) ELSE 0 END,
    'orders', v_orders,
    'orders_with_suggestion', v_orders_with,
    'attach_rate_pct', CASE WHEN v_orders > 0
                            THEN round(100.0 * v_orders_with / v_orders, 1) ELSE 0 END,
    'avg_order_with_suggestion', COALESCE((
      SELECT round(avg(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0)), 2)
        FROM public.completed_orders co
        JOIN public.orders o ON o.id = co.id
       WHERE co.created_at > v_since
         AND o.venue_id = v_venue
         AND EXISTS (SELECT 1 FROM public.suggestion_conversions sc WHERE sc.order_id = co.id)), 0),
    'avg_order_without_suggestion', COALESCE((
      SELECT round(avg(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0)), 2)
        FROM public.completed_orders co
        JOIN public.orders o ON o.id = co.id
       WHERE co.created_at > v_since
         AND o.venue_id = v_venue
         AND NOT EXISTS (SELECT 1 FROM public.suggestion_conversions sc WHERE sc.order_id = co.id)), 0),
    'shown', COALESCE(v_shown, 0),
    'accepted', COALESCE(v_accepted, 0),
    'overall_acceptance_pct', CASE WHEN COALESCE(v_shown, 0) > 0
                                   THEN round(100.0 * v_accepted / v_shown, 1) ELSE 0 END,
    'seen', COALESCE(v_seen, 0),
    'paid', COALESCE(v_paid, 0),
    'paid_acceptance_pct', CASE WHEN COALESCE(v_seen, 0) > 0
                                THEN round(100.0 * v_paid / v_seen, 1) END,
    'per_cover', jsonb_build_object(
      'sessions_counted', COALESCE(v_cover_sessions, 0),
      'orders_counted', COALESCE(v_cover_sessions, 0),
      'with_suggestions', COALESCE(round(v_cover_treated, 2), 0),
      'holdout', COALESCE(round(v_cover_held, 2), 0))
  );
END;
$$;


--
-- Name: suggestion_impact_by_placement(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.suggestion_impact_by_placement(_days integer DEFAULT 30) RETURNS TABLE(placement text, shown bigint, accepted bigint, acceptance_pct numeric, attributed_revenue numeric, revenue_per_impression numeric)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_since timestamptz := now() - make_interval(days => GREATEST(COALESCE(_days, 30), 1));
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH events AS (
    SELECT COALESCE(e.props ->> 'placement', 'cart') AS pl,
           e.event
      FROM public.analytics_events e
     WHERE e.occurred_at > v_since
       AND COALESCE(e.venue_id, public.default_venue()) = v_venue
       AND e.event IN ('suggestion_shown', 'suggestion_accepted')
  ),
  counted AS (
    SELECT pl,
           count(*) FILTER (WHERE event = 'suggestion_shown')    AS n_shown,
           count(*) FILTER (WHERE event = 'suggestion_accepted') AS n_accepted
      FROM events GROUP BY pl
  ),
  money AS (
    SELECT sc.placement AS pl, sum(sc.line_total) AS revenue
      FROM public.suggestion_conversions sc
      JOIN public.completed_orders co ON co.id = sc.order_id
      JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
     WHERE sc.created_at > v_since
     GROUP BY sc.placement
  )
  SELECT COALESCE(c.pl, m.pl),
         COALESCE(c.n_shown, 0),
         COALESCE(c.n_accepted, 0),
         CASE WHEN COALESCE(c.n_shown, 0) > 0
              THEN round(100.0 * c.n_accepted / c.n_shown, 1) ELSE 0 END,
         COALESCE(round(m.revenue, 2), 0),
         CASE WHEN COALESCE(c.n_shown, 0) > 0
              THEN round(COALESCE(m.revenue, 0) / c.n_shown, 3) ELSE 0 END
    FROM counted c
    FULL OUTER JOIN money m ON m.pl = c.pl
   ORDER BY 5 DESC;
END;
$$;


--
-- Name: suggestion_performance(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.suggestion_performance(_limit integer DEFAULT 50) RETURNS TABLE(source_item_id uuid, source_name text, recommended_item_id uuid, recommended_name text, placement text, shown integer, accepted integer, dismissed integer, acceptance_rate numeric, smoothed_rate numeric, attributed_revenue numeric, revenue_per_impression numeric, status text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_venue uuid := public.current_venue();
  v_retire_after int;
  v_min numeric;
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read menu intelligence' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT COALESCE(rs.reco_retire_after_impressions, 60), COALESCE(rs.reco_min_acceptance, 0.03)
    INTO v_retire_after, v_min
    FROM public.restaurant_settings rs WHERE rs.venue_id = v_venue;

  RETURN QUERY
  SELECT
    st.source_item_id,
    COALESCE(ms.name, 'Any order'),
    st.recommended_item_id,
    mr.name,
    st.placement,
    st.shown,
    st.accepted,
    st.dismissed,
    CASE WHEN st.shown > 0 THEN round(100.0 * st.accepted / st.shown, 1) END,
    round(100 * public.smoothed_acceptance(st.accepted, st.shown, pr.alpha0, pr.beta0), 1),
    st.attributed_revenue,
    CASE WHEN st.shown > 0 THEN round(st.attributed_revenue / st.shown, 2) END,
    CASE
      WHEN st.shown >= COALESCE(v_retire_after, 60)
       AND public.acceptance_retired(st.accepted, st.shown, pr.alpha0, pr.beta0, v_min)
        THEN 'retired'
      WHEN st.shown < 20 THEN 'learning'
      WHEN public.smoothed_acceptance(st.accepted, st.shown, pr.alpha0, pr.beta0) >= 0.15 THEN 'strong'
      WHEN public.smoothed_acceptance(st.accepted, st.shown, pr.alpha0, pr.beta0) >= 0.06 THEN 'working'
      ELSE 'weak'
    END
  FROM public.suggestion_stats st
  JOIN public.menu_items mr ON mr.id = st.recommended_item_id
  LEFT JOIN public.menu_items ms ON ms.id = st.source_item_id
  CROSS JOIN LATERAL public.suggestion_prior(st.recommended_item_id, st.placement) pr
  WHERE st.daypart IS NULL
    AND mr.venue_id = v_venue
  ORDER BY st.attributed_revenue DESC, st.shown DESC
  LIMIT LEAST(GREATEST(COALESCE(_limit, 50), 1), 200);
END;
$$;


--
-- Name: suggestion_prior(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.suggestion_prior(_item_id uuid, _placement text) RETURNS TABLE(alpha0 numeric, beta0 numeric, item_shown integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT x.alpha0, x.beta0, x.item_shown
    FROM (
      SELECT sp.alpha0, sp.beta0, sp.item_shown, 0 AS pref
        FROM public.suggestion_priors sp
       WHERE sp.recommended_item_id = _item_id AND sp.placement = _placement
      UNION ALL
      -- The cart and the dish page ask the same question of the same dish.
      SELECT sp.alpha0, sp.beta0, sp.item_shown, 1
        FROM public.suggestion_priors sp
       WHERE sp.recommended_item_id = _item_id
         AND sp.placement = CASE _placement WHEN 'cart' THEN 'item' WHEN 'item' THEN 'cart' END
      UNION ALL
      SELECT sp.alpha0, sp.beta0, 0, 2
        FROM public.suggestion_priors sp
       WHERE sp.recommended_item_id IS NULL AND sp.placement = _placement
         AND sp.venue_id = (SELECT mi.venue_id FROM public.menu_items mi WHERE mi.id = _item_id)
      UNION ALL
      SELECT 1::numeric, 12::numeric, 0, 3
    ) x
   ORDER BY x.pref
   LIMIT 1;
$$;


--
-- Name: sync_order_status_from_items(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_order_status_from_items() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_total int;
  v_ready int;
  v_working int;
  v_derived public.order_status;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = NEW.order_id;
  IF NOT FOUND OR v_order.status IN ('awaiting_payment', 'payment_failed', 'cancelled', 'served') THEN
    RETURN NULL;
  END IF;

  SELECT count(*),
         count(*) FILTER (WHERE status IN ('ready', 'served')),
         count(*) FILTER (WHERE status IN ('preparing', 'ready', 'served'))
    INTO v_total, v_ready, v_working
    FROM public.order_items WHERE order_id = NEW.order_id;

  IF v_total = 0 THEN RETURN NULL; END IF;

  v_derived := CASE
    WHEN v_ready = v_total THEN 'ready'::public.order_status
    WHEN v_working > 0 THEN 'preparing'::public.order_status
    ELSE v_order.status
  END;

  -- Forward only. Runs unelevated, so enforce_order_integrity still validates
  -- the move — defence in depth at no cost.
  IF public.order_status_rank(v_derived) > public.order_status_rank(v_order.status) THEN
    UPDATE public.orders SET status = v_derived WHERE id = NEW.order_id;
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: touch_session(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.touch_session(_id uuid, _token text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_timeout int;
  v_venue uuid;
BEGIN
  SELECT venue_id INTO v_venue FROM public.table_sessions WHERE id = _id AND token = _token;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  PERFORM public.use_venue(v_venue);
  v_timeout := public.session_idle_timeout();

  UPDATE public.table_sessions
     SET last_heartbeat_at = now()
   WHERE id = _id
     AND token = _token
     AND is_active = true
     AND COALESCE(last_heartbeat_at, opened_at) > now() - make_interval(mins => v_timeout);

  RETURN FOUND;
END;
$$;


--
-- Name: trg_reco_learn(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_reco_learn() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_visit uuid;
BEGIN
  BEGIN
    IF TG_TABLE_NAME = 'orders' THEN
      v_visit := COALESCE(NEW.table_session_id, NEW.id);
    ELSE
      SELECT COALESCE(o.table_session_id, o.id) INTO v_visit
        FROM public.completed_orders o WHERE o.id = NEW.order_id;
    END IF;
    PERFORM public.reco_learn_visit(v_visit);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'suggestion learning skipped for this order (%): %', SQLSTATE, SQLERRM;
  END;
  RETURN NULL;
END;
$$;


--
-- Name: trg_reco_learner_changed(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_reco_learner_changed() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.reco_learner IS DISTINCT FROM OLD.reco_learner THEN
    UPDATE public.experiments
       SET ended_at = now(),
           notes = COALESCE(notes || ' ', '') || '[closed: ranking policy changed to '
                   || public.reco_policy_version_for(NEW.venue_id) || ']'
     WHERE ended_at IS NULL AND venue_id = NEW.venue_id;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: two_proportion_interval(bigint, bigint, bigint, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.two_proportion_interval(_x_a bigint, _n_a bigint, _x_b bigint, _n_b bigint) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    AS $$
DECLARE
  v_pa numeric; v_pb numeric;
  v_ta numeric; v_tb numeric;
  v_se numeric; v_d numeric;
BEGIN
  IF COALESCE(_n_a, 0) < 1 OR COALESCE(_n_b, 0) < 1 THEN
    RETURN jsonb_build_object(
      'visits_a', COALESCE(_n_a, 0), 'attached_a', COALESCE(_x_a, 0), 'rate_a_pct', NULL,
      'visits_b', COALESCE(_n_b, 0), 'attached_b', COALESCE(_x_b, 0), 'rate_b_pct', NULL,
      'difference_pts', NULL, 'ci_low_pts', NULL, 'ci_high_pts', NULL, 'significant', false);
  END IF;

  v_pa := COALESCE(_x_a, 0)::numeric / _n_a;
  v_pb := COALESCE(_x_b, 0)::numeric / _n_b;
  v_ta := (COALESCE(_x_a, 0) + 1)::numeric / (_n_a + 2);
  v_tb := (COALESCE(_x_b, 0) + 1)::numeric / (_n_b + 2);
  v_se := sqrt(v_ta * (1 - v_ta) / (_n_a + 2) + v_tb * (1 - v_tb) / (_n_b + 2));
  v_d := v_ta - v_tb;

  RETURN jsonb_build_object(
    'visits_a', _n_a, 'attached_a', COALESCE(_x_a, 0), 'rate_a_pct', round(100 * v_pa, 1),
    'visits_b', _n_b, 'attached_b', COALESCE(_x_b, 0), 'rate_b_pct', round(100 * v_pb, 1),
    'difference_pts', round(100 * (v_pa - v_pb), 1),
    'ci_low_pts', round(100 * (v_d - 1.96 * v_se), 1),
    'ci_high_pts', round(100 * (v_d + 1.96 * v_se), 1),
    'significant', (v_d - 1.96 * v_se) > 0 OR (v_d + 1.96 * v_se) < 0);
END;
$$;


--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


--
-- Name: use_venue(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.use_venue(_venue uuid) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF _venue IS NOT NULL THEN
    PERFORM set_config('tirumi.venue', _venue::text, true);
  END IF;
  RETURN _venue;
END;
$$;


--
-- Name: validate_rating(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_rating() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.rating < 1 OR NEW.rating > 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: validate_server_rating(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_server_rating() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.rating < 1 OR NEW.rating > 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: venue_menu_item_ids(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.venue_menu_item_ids(_venue uuid) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT id FROM public.menu_items WHERE venue_id = _venue;
$$;


--
-- Name: verify_waiter_pin(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.verify_waiter_pin(_waiter_id uuid, _pin text) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
DECLARE
  v_hash text;
BEGIN
  IF _pin !~ '^[0-9]{4}$' THEN
    RETURN false;
  END IF;
  SELECT pin_hash INTO v_hash FROM public.waiters WHERE id = _waiter_id AND is_active = true;
  IF v_hash IS NULL THEN
    RETURN false;
  END IF;
  RETURN v_hash = extensions.crypt(_pin, v_hash);
END;
$_$;


--
-- Name: welch_interval(numeric, numeric, bigint, numeric, numeric, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.welch_interval(_mean_a numeric, _var_a numeric, _n_a bigint, _mean_b numeric, _var_b numeric, _n_b bigint) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    AS $$
DECLARE
  v_se numeric;
  v_diff numeric;
BEGIN
  IF _n_a < 2 OR _n_b < 2 THEN
    RETURN jsonb_build_object('difference', NULL, 'ci_low', NULL, 'ci_high', NULL, 'significant', false);
  END IF;

  v_diff := _mean_a - _mean_b;
  v_se := sqrt(COALESCE(_var_a, 0) / _n_a + COALESCE(_var_b, 0) / _n_b);

  IF v_se = 0 THEN
    RETURN jsonb_build_object('difference', round(v_diff, 2), 'ci_low', round(v_diff, 2),
                              'ci_high', round(v_diff, 2), 'significant', v_diff <> 0);
  END IF;

  RETURN jsonb_build_object(
    'difference', round(v_diff, 2),
    'ci_low',  round(v_diff - 1.96 * v_se, 2),
    'ci_high', round(v_diff + 1.96 * v_se, 2),
    'std_error', round(v_se, 3),
    'significant', (v_diff - 1.96 * v_se) > 0 OR (v_diff + 1.96 * v_se) < 0
  );
END;
$$;


--
-- Name: wilson_interval(numeric, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.wilson_interval(_p numeric, _n numeric, _z numeric DEFAULT 1.2816) RETURNS TABLE(low numeric, high numeric)
    LANGUAGE sql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN COALESCE(_n, 0) <= 0 THEN 0::numeric ELSE
           GREATEST(0, (_p + _z * _z / (2 * _n)
                        - _z * sqrt(GREATEST(_p * (1 - _p) / _n + _z * _z / (4 * _n * _n), 0)))
                       / (1 + _z * _z / _n)) END,
         CASE WHEN COALESCE(_n, 0) <= 0 THEN 1::numeric ELSE
           LEAST(1, (_p + _z * _z / (2 * _n)
                     + _z * sqrt(GREATEST(_p * (1 - _p) / _n + _z * _z / (4 * _n * _n), 0)))
                    / (1 + _z * _z / _n)) END;
$$;


--
-- Name: wilson_lower(integer, integer, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.wilson_lower(_successes integer, _trials integer, _z numeric DEFAULT 1.96) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE WHEN COALESCE(_trials, 0) = 0 THEN 0 ELSE
    GREATEST(0, round((
      (_successes::numeric / _trials)
      + (_z * _z) / (2 * _trials)
      - _z * sqrt(
          ((_successes::numeric / _trials) * (1 - _successes::numeric / _trials)
           + (_z * _z) / (4 * _trials)) / _trials)
    ) / (1 + (_z * _z) / _trials), 4))
  END;
$$;


--
-- Name: write_audit(text, text, uuid, jsonb, jsonb, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.write_audit(_action text, _entity_type text, _entity_id uuid, _before jsonb DEFAULT NULL::jsonb, _after jsonb DEFAULT NULL::jsonb, _reason text DEFAULT NULL::text, _actor_label text DEFAULT NULL::text, _correlation_id text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.audit_log(
    venue_id, actor_user_id, actor_label, action, entity_type, entity_id,
    before_state, after_state, reason, correlation_id
  )
  VALUES (
    public.current_venue(), auth.uid(), nullif(left(trim(coalesce(_actor_label, '')), 120), ''),
    _action, _entity_type, _entity_id, _before, _after,
    nullif(left(trim(coalesce(_reason, '')), 500), ''), _correlation_id
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;


--
-- Name: analytics_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.analytics_events (
    id bigint NOT NULL,
    visit_id text NOT NULL,
    event text NOT NULL,
    props jsonb DEFAULT '{}'::jsonb NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue()
);


--
-- Name: analytics_events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.analytics_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: analytics_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.analytics_events_id_seq OWNED BY public.analytics_events.id;


--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_user_id uuid,
    actor_label text,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid,
    before_state jsonb,
    after_state jsonb,
    reason text,
    correlation_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid
);


--
-- Name: bill_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bill_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    table_session_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    acknowledged_by uuid,
    acknowledged_at timestamp with time zone,
    resolved_by uuid,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT bill_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'acknowledged'::text, 'resolved'::text, 'cancelled'::text])))
);


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    name_bs text,
    image_url text,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    name_ar text,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);


--
-- Name: orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    table_session_id uuid NOT NULL,
    status public.order_status DEFAULT 'pending'::public.order_status NOT NULL,
    total numeric(10,2) DEFAULT 0 NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    guest_name text,
    confirmed_at timestamp with time zone,
    preparing_at timestamp with time zone,
    ready_at timestamp with time zone,
    served_at timestamp with time zone,
    assigned_waiter_id uuid,
    payment_method text,
    payment_status text DEFAULT 'unpaid'::text NOT NULL,
    tip_amount numeric(10,2) DEFAULT 0 NOT NULL,
    fiscalized boolean DEFAULT false NOT NULL,
    fiscalized_at timestamp with time zone,
    order_code text,
    released_to_kitchen_at timestamp with time zone,
    paid_at timestamp with time zone,
    paid_by uuid,
    payment_note text,
    cancelled_at timestamp with time zone,
    cancelled_by uuid,
    cancel_reason text,
    refunded_amount numeric(10,2) DEFAULT 0 NOT NULL,
    fiscalization_status text DEFAULT 'not_fiscalized'::text NOT NULL,
    fiscalized_by uuid,
    fiscal_receipt_number text,
    fiscal_provider_reference text,
    fiscalization_error text,
    reco_holdout boolean,
    client_order_id uuid,
    held_reason text,
    held_at timestamp with time zone,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT orders_fiscalization_status_check CHECK ((fiscalization_status = ANY (ARRAY['not_fiscalized'::text, 'fiscalized'::text, 'failed'::text]))),
    CONSTRAINT orders_payment_method_check CHECK (((payment_method IS NULL) OR (payment_method = ANY (ARRAY['card_online'::text, 'cash'::text, 'pos_terminal'::text, 'card'::text])))),
    CONSTRAINT orders_payment_status_check CHECK ((payment_status = ANY (ARRAY['unpaid'::text, 'pending'::text, 'paid'::text, 'failed'::text, 'refunded'::text, 'partially_refunded'::text]))),
    CONSTRAINT orders_refunded_amount_check CHECK ((refunded_amount >= (0)::numeric)),
    CONSTRAINT orders_tip_amount_check CHECK ((tip_amount >= (0)::numeric))
);


--
-- Name: COLUMN orders.reco_holdout; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.orders.reco_holdout IS 'Whether this order''s session was withheld from suggestions, stamped at creation. Immutable — the experiment must not re-bucket itself when the holdout percentage changes. NULL means the order predates the experiment.';


--
-- Name: COLUMN orders.held_reason; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.orders.held_reason IS 'Why this pay-at-table order is waiting for staff before it prints. NULL = not held. Cleared on release; held_at stays as history.';


--
-- Name: completed_orders; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.completed_orders WITH (security_invoker='true') AS
 SELECT id,
    table_session_id,
    status,
    total,
    notes,
    created_at,
    updated_at,
    guest_name,
    confirmed_at,
    preparing_at,
    ready_at,
    served_at,
    assigned_waiter_id,
    payment_method,
    payment_status,
    tip_amount,
    fiscalized,
    fiscalized_at,
    order_code,
    released_to_kitchen_at,
    paid_at,
    paid_by,
    payment_note,
    cancelled_at,
    cancelled_by,
    cancel_reason,
    refunded_amount,
    fiscalization_status,
    fiscalized_by,
    fiscal_receipt_number,
    fiscal_provider_reference,
    fiscalization_error
   FROM public.orders o
  WHERE ((status <> ALL (ARRAY['awaiting_payment'::public.order_status, 'payment_failed'::public.order_status, 'cancelled'::public.order_status])) AND (released_to_kitchen_at IS NOT NULL));


--
-- Name: experiments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.experiments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    policy_version text NOT NULL,
    holdout_pct smallint NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    auto boolean DEFAULT false NOT NULL,
    CONSTRAINT experiments_holdout_pct_check CHECK (((holdout_pct >= 1) AND (holdout_pct <= 50)))
);


--
-- Name: guest_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_profiles (
    client_id text NOT NULL,
    first_seen timestamp with time zone NOT NULL,
    last_seen timestamp with time zone NOT NULL,
    visits integer DEFAULT 0 NOT NULL,
    orders integer DEFAULT 0 NOT NULL,
    net_spend numeric(12,2) DEFAULT 0 NOT NULL,
    computed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE guest_profiles; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.guest_profiles IS 'One row per DEVICE that has opened a table. Pseudonymous and derived — it can be rebuilt from table_sessions at any time, and guest_forget_me removes both the row and the link back to it.';


--
-- Name: item_section_share; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.item_section_share (
    item_id uuid NOT NULL,
    subcategory_id uuid NOT NULL,
    daypart text,
    share numeric NOT NULL,
    computed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: maintenance_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.maintenance_runs (
    job text NOT NULL,
    last_run_at timestamp with time zone DEFAULT now() NOT NULL,
    last_result jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: menu_combo_options; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_combo_options (
    slot_id uuid NOT NULL,
    item_id uuid NOT NULL,
    surcharge numeric(10,2) DEFAULT 0 NOT NULL,
    sort_order smallint DEFAULT 0 NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT menu_combo_options_surcharge_check CHECK (((surcharge >= (0)::numeric) AND (surcharge <= (100)::numeric)))
);


--
-- Name: menu_combo_slots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_combo_slots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    combo_item_id uuid NOT NULL,
    sort_order smallint DEFAULT 0 NOT NULL,
    label text NOT NULL,
    label_bs text,
    label_ar text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT menu_combo_slots_label_ar_check CHECK (((label_ar IS NULL) OR (char_length(label_ar) <= 40))),
    CONSTRAINT menu_combo_slots_label_bs_check CHECK (((label_bs IS NULL) OR (char_length(label_bs) <= 40))),
    CONSTRAINT menu_combo_slots_label_check CHECK (((char_length(btrim(label)) >= 1) AND (char_length(btrim(label)) <= 40)))
);


--
-- Name: menu_item_affinity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_item_affinity (
    item_a uuid NOT NULL,
    item_b uuid NOT NULL,
    pair_orders integer DEFAULT 0 NOT NULL,
    a_orders integer DEFAULT 0 NOT NULL,
    confidence numeric(6,4) DEFAULT 0 NOT NULL,
    lift numeric(8,4) DEFAULT 0 NOT NULL,
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    w_pair numeric,
    w_expected numeric,
    eb05 numeric,
    eb_mean numeric
);


--
-- Name: COLUMN menu_item_affinity.eb05; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.menu_item_affinity.eb05 IS 'Lower 5% bound of the shrunk pair strength (observed/expected, Gamma(1,1) prior, age-weighted baskets). Above 1 means the pair co-occurs more than chance even on a pessimistic reading. The ranker uses this, not lift.';


--
-- Name: menu_item_availability_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_item_availability_log (
    id bigint NOT NULL,
    menu_item_id uuid NOT NULL,
    is_available boolean NOT NULL,
    changed_at timestamp with time zone DEFAULT now() NOT NULL,
    changed_by uuid,
    venue_id uuid DEFAULT public.current_venue() NOT NULL
);


--
-- Name: TABLE menu_item_availability_log; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.menu_item_availability_log IS 'One row per change of menu_items.is_available, written by trigger. Read by analytics_item_days() so a dish is only judged on the days it was on sale.';


--
-- Name: menu_item_availability_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.menu_item_availability_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: menu_item_availability_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.menu_item_availability_log_id_seq OWNED BY public.menu_item_availability_log.id;


--
-- Name: menu_item_prep_stats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_item_prep_stats (
    menu_item_id uuid NOT NULL,
    samples integer DEFAULT 0 NOT NULL,
    median_minutes numeric(6,2),
    p80_minutes numeric(6,2),
    computed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: menu_item_recommendations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_item_recommendations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    source_item_id uuid,
    source_subcategory_id uuid,
    recommended_item_id uuid NOT NULL,
    recommendation_type text DEFAULT 'pair_with'::text NOT NULL,
    priority smallint DEFAULT 50 NOT NULL,
    start_time time without time zone,
    end_time time without time zone,
    language text,
    enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT menu_item_recommendations_check CHECK (((source_item_id IS NOT NULL) OR (source_subcategory_id IS NOT NULL) OR (recommendation_type = 'after_meal'::text))),
    CONSTRAINT menu_item_recommendations_check1 CHECK ((source_item_id IS DISTINCT FROM recommended_item_id)),
    CONSTRAINT menu_item_recommendations_language_check CHECK (((language IS NULL) OR (language = ANY (ARRAY['en'::text, 'bs'::text, 'ar'::text])))),
    CONSTRAINT menu_item_recommendations_priority_check CHECK (((priority >= 0) AND (priority <= 100))),
    CONSTRAINT menu_item_recommendations_recommendation_type_check CHECK ((recommendation_type = ANY (ARRAY['pair_with'::text, 'upgrade_to'::text, 'frequently_bought_together'::text, 'after_meal'::text, 'alternative'::text, 'add_on'::text])))
);


--
-- Name: menu_machine_translations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_machine_translations (
    source_table text NOT NULL,
    row_id uuid NOT NULL,
    field text NOT NULL,
    value text NOT NULL,
    produced_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT menu_machine_translations_field_check CHECK ((field = ANY (ARRAY['name_bs'::text, 'name_ar'::text, 'description_bs'::text, 'description_ar'::text]))),
    CONSTRAINT menu_machine_translations_source_table_check CHECK ((source_table = ANY (ARRAY['categories'::text, 'subcategories'::text, 'menu_items'::text])))
);


--
-- Name: TABLE menu_machine_translations; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.menu_machine_translations IS 'The value the translate-menu edge function last wrote into a translation field. A field whose live value still equals this is machine output and may be refreshed by a forced re-translate; any other non-empty value was edited by a person and is kept. Written only by the service role.';


--
-- Name: order_code_counters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_code_counters (
    day date NOT NULL,
    last_value integer DEFAULT 0 NOT NULL,
    venue_id uuid DEFAULT 'a5000000-0000-4000-8000-000000000001'::uuid NOT NULL
);


--
-- Name: order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    menu_item_id uuid NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    unit_price numeric(10,2) NOT NULL,
    notes text,
    status public.order_item_status DEFAULT 'pending'::public.order_item_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    station text DEFAULT 'kitchen'::text NOT NULL,
    started_at timestamp with time zone,
    ready_at timestamp with time zone,
    served_at timestamp with time zone,
    bumped_by uuid,
    regular_unit_price numeric(10,2),
    components jsonb,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT order_items_station_check CHECK ((station = ANY (ARRAY['kitchen'::text, 'bar'::text])))
);


--
-- Name: COLUMN order_items.regular_unit_price; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.order_items.regular_unit_price IS 'The unit price without a sale (for a combo: the combo price plus surcharges). unit_price is what was charged.';


--
-- Name: COLUMN order_items.components; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.order_items.components IS 'For a combo line: [{slot_label, item_id, name, name_bs, name_ar, station}] in slot order. NULL otherwise.';


--
-- Name: order_refunds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_refunds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    payment_transaction_id uuid,
    amount numeric(10,2) NOT NULL,
    method text NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'requested'::text NOT NULL,
    provider_reference text,
    failure_reason text,
    requested_by uuid,
    completed_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT order_refunds_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT order_refunds_method_check CHECK ((method = ANY (ARRAY['card_online'::text, 'cash'::text, 'pos_terminal'::text]))),
    CONSTRAINT order_refunds_status_check CHECK ((status = ANY (ARRAY['requested'::text, 'completed'::text, 'failed'::text, 'cancelled'::text])))
);


--
-- Name: payment_callback_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_callback_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider text DEFAULT 'monri'::text NOT NULL,
    event_hash text NOT NULL,
    monri_order_number text,
    payment_transaction_id uuid,
    order_id uuid,
    normalized_status text,
    amount_minor integer,
    currency text,
    outcome text NOT NULL,
    detail text,
    raw_payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid
);


--
-- Name: payment_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    provider text DEFAULT 'monri'::text NOT NULL,
    monri_payment_id text,
    monri_order_number text NOT NULL,
    status text DEFAULT 'created'::text NOT NULL,
    amount_minor integer NOT NULL,
    currency text DEFAULT 'BAM'::text NOT NULL,
    transaction_type text DEFAULT 'purchase'::text NOT NULL,
    provider_payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    approved_at timestamp with time zone,
    failure_reason text,
    refunded_minor integer DEFAULT 0 NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT payment_transactions_amount_minor_check CHECK ((amount_minor > 0)),
    CONSTRAINT payment_transactions_refunded_minor_check CHECK ((refunded_minor >= 0)),
    CONSTRAINT payment_transactions_status_check CHECK ((status = ANY (ARRAY['created'::text, 'pending'::text, 'approved'::text, 'declined'::text, 'cancelled'::text, 'error'::text, 'refunded'::text]))),
    CONSTRAINT payment_transactions_transaction_type_check CHECK ((transaction_type = ANY (ARRAY['purchase'::text, 'authorize'::text])))
);


--
-- Name: printers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.printers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    station text DEFAULT 'kitchen'::text NOT NULL,
    paper_width integer DEFAULT 80 NOT NULL,
    plain_text boolean DEFAULT false NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    poll_token text DEFAULT (replace((gen_random_uuid())::text, '-'::text, ''::text) || replace((gen_random_uuid())::text, '-'::text, ''::text)) NOT NULL,
    protocol text,
    device_mac text,
    last_seen_at timestamp with time zone,
    last_status text,
    last_error text,
    test_requested_at timestamp with time zone,
    last_test_printed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT printers_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 60))),
    CONSTRAINT printers_paper_width_check CHECK ((paper_width = ANY (ARRAY[58, 80]))),
    CONSTRAINT printers_poll_token_check CHECK ((length(poll_token) >= 32)),
    CONSTRAINT printers_protocol_check CHECK ((protocol = ANY (ARRAY['star_cloudprnt'::text, 'epson_sdp'::text]))),
    CONSTRAINT printers_station_check CHECK ((station = ANY (ARRAY['kitchen'::text, 'bar'::text, 'all'::text])))
);


--
-- Name: TABLE printers; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.printers IS 'Network ticket printers that poll the cloudprnt Edge Function (Star CloudPRNT / Epson Server Direct Print).';


--
-- Name: COLUMN printers.poll_token; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.printers.poll_token IS 'Secret path segment of the poll URL: <project>/functions/v1/cloudprnt/<poll_token>. Rotate by writing a new value.';


--
-- Name: ratings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ratings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    table_session_id uuid NOT NULL,
    rating integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL
);


--
-- Name: reco_clash; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reco_clash (
    context_kind text NOT NULL,
    candidate_kind text NOT NULL,
    note text,
    venue_id uuid
);


--
-- Name: COLUMN reco_clash.venue_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.reco_clash.venue_id IS 'The one restaurant this row is for; NULL for both.';


--
-- Name: reco_fit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reco_fit (
    context_kind text NOT NULL,
    candidate_kind text NOT NULL,
    note text,
    venue_id uuid
);


--
-- Name: COLUMN reco_fit.venue_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.reco_fit.venue_id IS 'The one restaurant this row is for; NULL for both.';


--
-- Name: reco_learned_visits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reco_learned_visits (
    visit_id uuid NOT NULL,
    item_id uuid NOT NULL,
    learned_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: reco_learning; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reco_learning (
    ctx_level text NOT NULL,
    ctx_key text NOT NULL,
    item_id uuid,
    tables integer DEFAULT 0 NOT NULL,
    w numeric DEFAULT 0 NOT NULL,
    w_at timestamp with time zone DEFAULT now() NOT NULL,
    last_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT reco_learning_ctx_level_check CHECK ((ctx_level = ANY (ARRAY['all'::text, 'item'::text, 'section'::text, 'kind'::text])))
);


--
-- Name: recommendation_decisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recommendation_decisions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id uuid,
    placement text NOT NULL,
    policy_version text NOT NULL,
    experiment_id uuid,
    arm text,
    candidates jsonb DEFAULT '[]'::jsonb NOT NULL,
    chosen_item_id uuid,
    source_item_id uuid,
    recommendation_type text,
    action_probability numeric(6,4) DEFAULT 1.0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    cart_value numeric(10,2),
    suggested_quantity integer,
    language text
);


--
-- Name: COLUMN recommendation_decisions.suggested_quantity; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.recommendation_decisions.suggested_quantity IS 'How many of the chosen dish the card offered (drinks for the table). The order line, not this, says how many were bought.';


--
-- Name: recommendation_impressions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recommendation_impressions (
    decision_id uuid NOT NULL,
    seen_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: reservation_alert_phones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservation_alert_phones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    venue_id uuid NOT NULL,
    endpoint text NOT NULL,
    keys jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT reservation_alert_phones_endpoint_check CHECK (public.staff_push_endpoint_ok(endpoint)),
    CONSTRAINT reservation_alert_phones_keys_check CHECK (((jsonb_typeof((keys -> 'p256dh'::text)) = 'string'::text) AND (jsonb_typeof((keys -> 'auth'::text)) = 'string'::text)))
);


--
-- Name: reservation_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservation_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    venue_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    kind text NOT NULL,
    status text DEFAULT 'sending'::text NOT NULL,
    detail text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT reservation_messages_kind_check CHECK ((kind = ANY (ARRAY['guest_received'::text, 'guest_confirmed'::text, 'guest_declined'::text, 'guest_cancelled'::text, 'admin_new'::text, 'admin_cancelled'::text]))),
    CONSTRAINT reservation_messages_status_check CHECK ((status = ANY (ARRAY['sending'::text, 'sent'::text, 'failed'::text])))
);


--
-- Name: reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    venue_id uuid NOT NULL,
    code text NOT NULL,
    token text NOT NULL,
    guest_name text NOT NULL,
    guest_phone text NOT NULL,
    party_size integer NOT NULL,
    reserved_for timestamp with time zone NOT NULL,
    note text,
    locale text DEFAULT 'en'::text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    reply text,
    decided_at timestamp with time zone,
    decided_by uuid,
    cancelled_by text,
    reminded_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT reservations_cancelled_by_check CHECK (((cancelled_by IS NULL) OR (cancelled_by = ANY (ARRAY['guest'::text, 'restaurant'::text])))),
    CONSTRAINT reservations_locale_check CHECK ((locale = ANY (ARRAY['en'::text, 'bs'::text, 'ar'::text]))),
    CONSTRAINT reservations_party_check CHECK (((party_size >= 1) AND (party_size <= 50))),
    CONSTRAINT reservations_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'declined'::text, 'cancelled'::text, 'expired'::text])))
);


--
-- Name: restaurant_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.restaurant_settings (
    id integer DEFAULT 1 NOT NULL,
    print_enabled boolean DEFAULT true NOT NULL,
    print_auto boolean DEFAULT true NOT NULL,
    print_paper_width integer DEFAULT 80 NOT NULL,
    print_header text DEFAULT ''::text NOT NULL,
    print_footer text DEFAULT 'Hvala / Thank you'::text NOT NULL,
    print_show_prices boolean DEFAULT true NOT NULL,
    print_copies integer DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    ordering_enabled boolean DEFAULT true NOT NULL,
    online_card_enabled boolean DEFAULT false NOT NULL,
    pay_at_table_enabled boolean DEFAULT true NOT NULL,
    ordering_paused_message text,
    last_order_time time without time zone,
    kitchen_delay_minutes integer DEFAULT 0 NOT NULL,
    recommendations_enabled boolean DEFAULT true NOT NULL,
    venue_qr_token text DEFAULT encode(gen_random_bytes(32), 'hex'::text) NOT NULL,
    venue_qr_rotated_at timestamp with time zone DEFAULT now() NOT NULL,
    session_idle_timeout_minutes integer DEFAULT 180 NOT NULL,
    reco_weight_curated smallint DEFAULT 40 NOT NULL,
    reco_weight_observed smallint DEFAULT 25 NOT NULL,
    reco_weight_learned smallint DEFAULT 25 NOT NULL,
    reco_weight_margin smallint DEFAULT 10 NOT NULL,
    reco_exploration smallint DEFAULT 15 NOT NULL,
    reco_min_acceptance numeric(4,3) DEFAULT 0.030 NOT NULL,
    reco_retire_after_impressions integer DEFAULT 60 NOT NULL,
    reco_holdout_pct smallint DEFAULT 0 NOT NULL,
    kitchen_undo_seconds integer DEFAULT 90 NOT NULL,
    kitchen_capacity_minutes integer DEFAULT 25 NOT NULL,
    after_meal_prompt_minutes integer DEFAULT 8 NOT NULL,
    social_proof_min_sessions integer DEFAULT 20 NOT NULL,
    reco_sampling_enabled boolean DEFAULT false NOT NULL,
    stale_order_hours smallint DEFAULT 6 NOT NULL,
    hold_first_order_km numeric(10,2) DEFAULT 60,
    hold_first_order_items integer DEFAULT 10,
    hold_unpaid_km numeric(10,2) DEFAULT 150,
    hold_burst_sessions integer DEFAULT 8,
    hold_auto_admitted boolean DEFAULT true,
    hold_second_session boolean DEFAULT true,
    service_open time without time zone,
    service_close time without time zone,
    default_cost_pct jsonb DEFAULT '{"main": 0.32, "side": 0.28, "other": 0.30, "alcohol": 0.25, "dessert": 0.28, "starter": 0.30, "hot_drink": 0.15, "cold_drink": 0.25}'::jsonb NOT NULL,
    reco_alcohol_from time without time zone DEFAULT '12:00:00'::time without time zone NOT NULL,
    venue_id uuid DEFAULT 'a5000000-0000-4000-8000-000000000001'::uuid NOT NULL,
    menu_only boolean DEFAULT false NOT NULL,
    day_ends_at time without time zone,
    reservations_enabled boolean DEFAULT false NOT NULL,
    reservations_open time without time zone DEFAULT '11:00:00'::time without time zone NOT NULL,
    reservations_close time without time zone DEFAULT '21:00:00'::time without time zone NOT NULL,
    reservations_max_party integer DEFAULT 10 NOT NULL,
    reservations_days_ahead integer DEFAULT 30 NOT NULL,
    reservations_lead_minutes integer DEFAULT 60 NOT NULL,
    reservations_phone text,
    reservations_note text,
    reservations_whatsapp_guest boolean DEFAULT false NOT NULL,
    reservations_whatsapp_received boolean DEFAULT true NOT NULL,
    reservations_whatsapp_admin text,
    reco_auto_holdout_pct smallint DEFAULT 10 NOT NULL,
    reco_learner text DEFAULT 'v3'::text NOT NULL,
    CONSTRAINT restaurant_settings_after_meal_prompt_minutes_check CHECK (((after_meal_prompt_minutes >= 0) AND (after_meal_prompt_minutes <= 120))),
    CONSTRAINT restaurant_settings_hold_thresholds_positive CHECK ((((hold_first_order_km IS NULL) OR (hold_first_order_km > (0)::numeric)) AND ((hold_first_order_items IS NULL) OR (hold_first_order_items > 0)) AND ((hold_unpaid_km IS NULL) OR (hold_unpaid_km > (0)::numeric)) AND ((hold_burst_sessions IS NULL) OR (hold_burst_sessions > 0)))),
    CONSTRAINT restaurant_settings_kitchen_capacity_minutes_check CHECK (((kitchen_capacity_minutes >= 5) AND (kitchen_capacity_minutes <= 240))),
    CONSTRAINT restaurant_settings_kitchen_delay_minutes_check CHECK ((kitchen_delay_minutes >= 0)),
    CONSTRAINT restaurant_settings_kitchen_undo_seconds_check CHECK (((kitchen_undo_seconds >= 0) AND (kitchen_undo_seconds <= 300))),
    CONSTRAINT restaurant_settings_print_copies_check CHECK (((print_copies >= 1) AND (print_copies <= 3))),
    CONSTRAINT restaurant_settings_print_paper_width_check CHECK ((print_paper_width = ANY (ARRAY[58, 80]))),
    CONSTRAINT restaurant_settings_reco_auto_holdout_pct_check CHECK (((reco_auto_holdout_pct >= 0) AND (reco_auto_holdout_pct <= 50))),
    CONSTRAINT restaurant_settings_reco_exploration_check CHECK (((reco_exploration >= 0) AND (reco_exploration <= 50))),
    CONSTRAINT restaurant_settings_reco_holdout_pct_check CHECK (((reco_holdout_pct >= 0) AND (reco_holdout_pct <= 50))),
    CONSTRAINT restaurant_settings_reco_learner_check CHECK ((reco_learner = ANY (ARRAY['v3'::text, 'v4'::text]))),
    CONSTRAINT restaurant_settings_reco_min_acceptance_check CHECK (((reco_min_acceptance >= (0)::numeric) AND (reco_min_acceptance <= (1)::numeric))),
    CONSTRAINT restaurant_settings_reco_retire_after_impressions_check CHECK ((reco_retire_after_impressions >= 10)),
    CONSTRAINT restaurant_settings_reco_weight_curated_check CHECK (((reco_weight_curated >= 0) AND (reco_weight_curated <= 100))),
    CONSTRAINT restaurant_settings_reco_weight_learned_check CHECK (((reco_weight_learned >= 0) AND (reco_weight_learned <= 100))),
    CONSTRAINT restaurant_settings_reco_weight_margin_check CHECK (((reco_weight_margin >= 0) AND (reco_weight_margin <= 100))),
    CONSTRAINT restaurant_settings_reco_weight_observed_check CHECK (((reco_weight_observed >= 0) AND (reco_weight_observed <= 100))),
    CONSTRAINT restaurant_settings_reservations_check CHECK (((reservations_open < reservations_close) AND ((reservations_max_party >= 1) AND (reservations_max_party <= 50)) AND ((reservations_days_ahead >= 1) AND (reservations_days_ahead <= 365)) AND ((reservations_lead_minutes >= 0) AND (reservations_lead_minutes <= 1440)))),
    CONSTRAINT restaurant_settings_session_idle_timeout_minutes_check CHECK (((session_idle_timeout_minutes >= 15) AND (session_idle_timeout_minutes <= 1440))),
    CONSTRAINT restaurant_settings_social_proof_min_sessions_check CHECK (((social_proof_min_sessions >= 5) AND (social_proof_min_sessions <= 500))),
    CONSTRAINT restaurant_settings_stale_order_hours_sane CHECK (((stale_order_hours >= 2) AND (stale_order_hours <= 72))),
    CONSTRAINT restaurant_settings_whatsapp_admin_check CHECK (((reservations_whatsapp_admin IS NULL) OR ((reservations_whatsapp_admin ~ '^[+0-9][0-9 ()./-]{6,24}$'::text) AND ((length(regexp_replace(reservations_whatsapp_admin, '[^0-9]'::text, ''::text, 'g'::text)) >= 8) AND (length(regexp_replace(reservations_whatsapp_admin, '[^0-9]'::text, ''::text, 'g'::text)) <= 15)))))
);


--
-- Name: COLUMN restaurant_settings.kitchen_capacity_minutes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.kitchen_capacity_minutes IS 'Roughly how many minutes of prep the kitchen absorbs in parallel. Tune it against real service; it scales every ETA.';


--
-- Name: COLUMN restaurant_settings.after_meal_prompt_minutes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.after_meal_prompt_minutes IS 'How long after the mains are served before a dessert or coffee suggestion is worth making. Too soon reads as rushing the table.';


--
-- Name: COLUMN restaurant_settings.social_proof_min_sessions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.social_proof_min_sessions IS 'How many visits a pair needs before a percentage may be shown to a guest. Below this the copy stays qualitative.';


--
-- Name: COLUMN restaurant_settings.reco_sampling_enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reco_sampling_enabled IS 'Whether the ranker samples from the acceptance posterior instead of using its mean. Turned on automatically by daily maintenance once bandit_readiness() passes; can be turned off by hand at any time.';


--
-- Name: COLUMN restaurant_settings.stale_order_hours; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.stale_order_hours IS 'How long an unpaid order may sit unserved before the nightly job closes it. Must comfortably exceed the longest realistic service; 6 hours is longer than any single visit and shorter than the gap to the next day.';


--
-- Name: COLUMN restaurant_settings.default_cost_pct; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.default_cost_pct IS 'Ingredient cost as a share of price, per meal_role, used only for items with no food_cost recorded. Results built on it are marked estimated.';


--
-- Name: COLUMN restaurant_settings.reco_alcohol_from; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reco_alcohol_from IS 'Sarajevo time from which an alcoholic drink may be suggested (until the business day ends at 05:00). Applies to curated pairs too. Ordering is not affected — this only stops the app volunteering a drink at breakfast.';


--
-- Name: COLUMN restaurant_settings.menu_only; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.menu_only IS 'The guest app shows the menu only: no ordering, waiter calls, bills or table check-in (refused by zz_menu_only).';


--
-- Name: COLUMN restaurant_settings.day_ends_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.day_ends_at IS 'When the work day ends, local time. From then on staff screens say which tables are still open and offer to close them all. NULL: not set.';


--
-- Name: COLUMN restaurant_settings.reservations_enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reservations_enabled IS 'Guests may ask for a table on the website. Off until the admin switches it on.';


--
-- Name: COLUMN restaurant_settings.reservations_open; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reservations_open IS 'The earliest time of day a table can be asked for, local time.';


--
-- Name: COLUMN restaurant_settings.reservations_close; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reservations_close IS 'The latest time of day a table can be asked for, local time.';


--
-- Name: COLUMN restaurant_settings.reservations_lead_minutes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reservations_lead_minutes IS 'How long before the time itself a request must be made.';


--
-- Name: COLUMN restaurant_settings.reservations_phone; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reservations_phone IS 'Shown to a guest who is waiting for an answer or was declined. NULL: none shown.';


--
-- Name: COLUMN restaurant_settings.reservations_note; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reservations_note IS 'One line guests read before they ask, e.g. "We hold a table for 15 minutes."';


--
-- Name: COLUMN restaurant_settings.reservations_whatsapp_guest; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reservations_whatsapp_guest IS 'Message a guest on WhatsApp when their request for a table is confirmed, declined or cancelled.';


--
-- Name: COLUMN restaurant_settings.reservations_whatsapp_received; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reservations_whatsapp_received IS 'While guests are messaged: also when their request arrives, before it is answered.';


--
-- Name: COLUMN restaurant_settings.reservations_whatsapp_admin; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reservations_whatsapp_admin IS 'The WhatsApp number told about new requests for a table, or NULL for none.';


--
-- Name: COLUMN restaurant_settings.reco_auto_holdout_pct; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reco_auto_holdout_pct IS 'Share of tables (0-50) kept without suggestions by the always-on check, so what suggestions earn is always measured. 0 = off.';


--
-- Name: COLUMN restaurant_settings.reco_learner; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.restaurant_settings.reco_learner IS 'Suggestion ranker: v3 (default) = the ranker of 20261031120000; v4 = Thompson sampling with the guest''s language as context (20261116130000), opt-in: it did not beat v3 in the offline simulator.';


--
-- Name: section_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.section_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    section_id uuid NOT NULL,
    waiter_id uuid NOT NULL,
    shift_date date DEFAULT public.business_day() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL
);


--
-- Name: sections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    color text DEFAULT '#8FAE8B'::text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL
);


--
-- Name: server_ratings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.server_ratings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    table_session_id uuid NOT NULL,
    waiter_id uuid,
    rating integer NOT NULL,
    comment text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL
);


--
-- Name: session_experiment_assignment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.session_experiment_assignment (
    session_id uuid NOT NULL,
    experiment_id uuid NOT NULL,
    arm text NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT session_experiment_assignment_arm_check CHECK ((arm = ANY (ARRAY['treatment'::text, 'holdout'::text])))
);


--
-- Name: session_item_affinity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.session_item_affinity (
    item_a uuid NOT NULL,
    item_b uuid NOT NULL,
    pair_sessions integer NOT NULL,
    a_sessions integer NOT NULL,
    confidence numeric(6,4) NOT NULL,
    lift numeric(8,4) NOT NULL,
    confidence_low numeric(6,4) NOT NULL,
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    w_pair numeric,
    w_expected numeric,
    eb05 numeric,
    eb_mean numeric
);


--
-- Name: session_join_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.session_join_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    table_session_id uuid NOT NULL,
    guest_name text NOT NULL,
    client_id text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by_name text,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT session_join_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text])))
);


--
-- Name: session_outcomes; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.session_outcomes WITH (security_invoker='true') AS
 SELECT s.id AS session_id,
    s.table_id,
    s.opened_at,
    s.closed_at,
    s.covers,
    count(o.id) AS orders,
    (COALESCE(sum(((o.total - COALESCE(o.tip_amount, (0)::numeric)) - COALESCE(o.refunded_amount, (0)::numeric))), (0)::numeric))::numeric(12,2) AS net_sales,
    (COALESCE(sum(o.tip_amount), (0)::numeric))::numeric(12,2) AS tips,
    (COALESCE(sum(o.refunded_amount), (0)::numeric))::numeric(12,2) AS refunded,
    min(o.created_at) AS first_order_at,
    max(o.created_at) AS last_order_at,
    ( SELECT round(avg(r.rating), 2) AS round
           FROM public.server_ratings r
          WHERE (r.table_session_id = s.id)) AS avg_rating,
    ( SELECT round(avg((EXTRACT(epoch FROM (o2.served_at - o2.created_at)) / 60.0)), 1) AS round
           FROM public.orders o2
          WHERE ((o2.table_session_id = s.id) AND (o2.served_at IS NOT NULL))) AS avg_minutes_to_served
   FROM (public.table_sessions s
     LEFT JOIN public.completed_orders o ON ((o.table_session_id = s.id)))
  GROUP BY s.id, s.table_id, s.opened_at, s.closed_at, s.covers;


--
-- Name: shift_closes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shift_closes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    day date NOT NULL,
    closed_by uuid,
    closed_at timestamp with time zone DEFAULT now() NOT NULL,
    expected_cash numeric(10,2) DEFAULT 0 NOT NULL,
    expected_terminal numeric(10,2) DEFAULT 0 NOT NULL,
    expected_online numeric(10,2) DEFAULT 0 NOT NULL,
    counted_cash numeric(10,2),
    counted_terminal numeric(10,2),
    terminal_batch_reference text,
    notes text,
    acknowledged_issues boolean DEFAULT false NOT NULL,
    snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL
);


--
-- Name: staff_push_sent; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_push_sent (
    source text NOT NULL,
    source_id uuid NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT staff_push_sent_source_check CHECK ((source = ANY (ARRAY['orders'::text, 'waiter_calls'::text, 'bill_requests'::text, 'reservations'::text, 'reservation_reminders'::text, 'reservation_cancellations'::text])))
);


--
-- Name: staff_push_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    venue_id uuid NOT NULL,
    endpoint text NOT NULL,
    keys jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT staff_push_subscriptions_endpoint_check CHECK (public.staff_push_endpoint_ok(endpoint)),
    CONSTRAINT staff_push_subscriptions_keys_check CHECK (((jsonb_typeof((keys -> 'p256dh'::text)) = 'string'::text) AND (jsonb_typeof((keys -> 'auth'::text)) = 'string'::text)))
);


--
-- Name: subcategories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subcategories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    category_id uuid NOT NULL,
    name text NOT NULL,
    name_bs text,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    name_ar text,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);


--
-- Name: subcategory_affinity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subcategory_affinity (
    sub_a uuid NOT NULL,
    sub_b uuid NOT NULL,
    pair_orders integer NOT NULL,
    a_orders integer NOT NULL,
    w_pair numeric NOT NULL,
    w_expected numeric NOT NULL,
    eb05 numeric NOT NULL,
    eb_mean numeric NOT NULL,
    computed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: suggestion_context_stats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suggestion_context_stats (
    scope text NOT NULL,
    recommended_item_id uuid NOT NULL,
    source_item_id uuid,
    placement text NOT NULL,
    context text NOT NULL,
    shown integer DEFAULT 0 NOT NULL,
    accepted integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT suggestion_context_stats_scope_check CHECK ((scope = ANY (ARRAY['pair'::text, 'dish'::text])))
);


--
-- Name: suggestion_conversions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suggestion_conversions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    source_item_id uuid,
    recommended_item_id uuid NOT NULL,
    placement text NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    line_total numeric(10,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    decision_id uuid
);


--
-- Name: suggestion_priors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suggestion_priors (
    recommended_item_id uuid,
    placement text NOT NULL,
    alpha0 numeric NOT NULL,
    beta0 numeric NOT NULL,
    item_shown integer DEFAULT 0 NOT NULL,
    item_accepted integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT suggestion_priors_alpha0_check CHECK ((alpha0 > (0)::numeric)),
    CONSTRAINT suggestion_priors_beta0_check CHECK ((beta0 > (0)::numeric))
);


--
-- Name: suggestion_stats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suggestion_stats (
    source_item_id uuid,
    recommended_item_id uuid NOT NULL,
    placement text NOT NULL,
    shown integer DEFAULT 0 NOT NULL,
    accepted integer DEFAULT 0 NOT NULL,
    dismissed integer DEFAULT 0 NOT NULL,
    attributed_revenue numeric(12,2) DEFAULT 0 NOT NULL,
    attributed_orders integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    daypart text,
    shown_ledger integer DEFAULT 0 NOT NULL
);


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role public.app_role NOT NULL,
    venue_id uuid
);


--
-- Name: venues; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.venues (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug text NOT NULL,
    name text NOT NULL,
    is_live boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT venues_name_check CHECK ((btrim(name) <> ''::text)),
    CONSTRAINT venues_slug_check CHECK ((slug ~ '^[a-z0-9-]{2,40}$'::text))
);


--
-- Name: waiter_calls; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.waiter_calls (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    table_session_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    reason text,
    acknowledged_by uuid,
    acknowledged_at timestamp with time zone,
    resolved_by uuid,
    venue_id uuid DEFAULT public.current_venue() NOT NULL,
    CONSTRAINT waiter_calls_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'acknowledged'::text, 'resolved'::text])))
);


--
-- Name: waiters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.waiters (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    display_name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    username text,
    pin_hash text,
    pin_set_at timestamp with time zone,
    has_pin boolean GENERATED ALWAYS AS ((pin_hash IS NOT NULL)) STORED,
    venue_id uuid DEFAULT public.current_venue() NOT NULL
);


--
-- Name: analytics_events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.analytics_events ALTER COLUMN id SET DEFAULT nextval('public.analytics_events_id_seq'::regclass);


--
-- Name: menu_item_availability_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_availability_log ALTER COLUMN id SET DEFAULT nextval('public.menu_item_availability_log_id_seq'::regclass);


--
-- Rows the app needs to start: two placeholder restaurants (a new project is
-- set up as its own pack by scripts/provision, which takes these rows over),
-- their settings, and the general suggestion rules (which kinds of dish go
-- with which). No menu.
--

INSERT INTO public.venues (id, slug, name, is_live) VALUES
  ('a5000000-0000-4000-8000-000000000001', 'venue-1', 'Restaurant 1', true),
  ('a5000000-0000-4000-8000-000000000002', 'venue-2', 'Restaurant 2', false);

INSERT INTO public.restaurant_settings (id, print_enabled, print_auto, print_paper_width, print_header, print_footer, print_show_prices, print_copies, ordering_enabled, online_card_enabled, pay_at_table_enabled, ordering_paused_message, last_order_time, kitchen_delay_minutes, recommendations_enabled, session_idle_timeout_minutes, reco_weight_curated, reco_weight_observed, reco_weight_learned, reco_weight_margin, reco_exploration, reco_min_acceptance, reco_retire_after_impressions, reco_holdout_pct, kitchen_undo_seconds, kitchen_capacity_minutes, after_meal_prompt_minutes, social_proof_min_sessions, reco_sampling_enabled, stale_order_hours, hold_first_order_km, hold_first_order_items, hold_unpaid_km, hold_burst_sessions, hold_auto_admitted, hold_second_session, service_open, service_close, default_cost_pct, reco_alcohol_from, venue_id, menu_only, day_ends_at, reservations_enabled, reservations_open, reservations_close, reservations_max_party, reservations_days_ahead, reservations_lead_minutes, reservations_phone, reservations_note, reservations_whatsapp_guest, reservations_whatsapp_received, reservations_whatsapp_admin, reco_auto_holdout_pct, reco_learner) VALUES
  ('1', 'true', 'true', '80', 'Restaurant 1', 'Hvala / Thank you', 'true', '1', 'true', 'false', 'true', NULL, NULL, '0', 'true', '180', '40', '25', '25', '10', '15', '0.030', '60', '0', '90', '25', '8', '20', 'false', '6', '60.00', '10', '150.00', '8', 'true', 'true', NULL, NULL, '{"main": 0.32, "side": 0.28, "other": 0.30, "alcohol": 0.25, "dessert": 0.28, "starter": 0.30, "hot_drink": 0.15, "cold_drink": 0.25}', '12:00:00', 'a5000000-0000-4000-8000-000000000001', 'false', NULL, 'false', '11:00:00', '21:00:00', '10', '30', '60', NULL, NULL, 'false', 'true', NULL, '10', 'v3'),
  ('2', 'true', 'true', '80', 'Restaurant 2', 'Hvala / Thank you', 'true', '1', 'true', 'false', 'true', NULL, NULL, '0', 'true', '180', '40', '25', '25', '10', '15', '0.030', '60', '0', '90', '25', '8', '20', 'false', '6', '60.00', '10', '150.00', '8', 'true', 'true', NULL, NULL, '{"main": 0.32, "side": 0.28, "other": 0.30, "alcohol": 0.25, "dessert": 0.28, "starter": 0.30, "hot_drink": 0.15, "cold_drink": 0.25}', '12:00:00', 'a5000000-0000-4000-8000-000000000002', 'false', NULL, 'false', '11:00:00', '21:00:00', '10', '30', '60', NULL, NULL, 'false', 'true', NULL, '10', 'v3');

INSERT INTO public.reco_fit (context_kind, candidate_kind, note, venue_id) VALUES
  ('after_meal', 'dessert', 'dessert after the meal', NULL),
  ('after_meal', 'hot', 'coffee or tea after the meal', NULL),
  ('after_meal', 'iced_coffee', 'an iced coffee after the meal', NULL),
  ('appetizer', 'juice', 'a drink with savoury food', NULL),
  ('appetizer', 'mocktail', 'a drink with savoury food', NULL),
  ('appetizer', 'refresher', 'a drink with savoury food', NULL),
  ('appetizer', 'soft', 'a drink with savoury food', NULL),
  ('appetizer', 'water', 'a drink with savoury food', NULL),
  ('breakfast', 'hot', 'coffee or tea with breakfast', NULL),
  ('breakfast', 'iced_coffee', 'an iced coffee with breakfast', NULL),
  ('breakfast', 'juice', 'fresh juice with breakfast', NULL),
  ('breakfast', 'smoothie', 'a smoothie with breakfast', NULL),
  ('breakfast', 'water', 'water with breakfast', NULL),
  ('dessert', 'hot', 'coffee or tea with dessert', NULL),
  ('dessert', 'iced_coffee', 'an iced coffee with dessert', NULL),
  ('dessert', 'water', 'water with dessert', NULL),
  ('fries', 'juice', 'a drink with savoury food', NULL),
  ('fries', 'mocktail', 'a drink with savoury food', NULL),
  ('fries', 'refresher', 'a drink with savoury food', NULL),
  ('fries', 'soft', 'a drink with savoury food', NULL),
  ('fries', 'water', 'a drink with savoury food', NULL),
  ('handheld', 'fries', 'fries with a burger or slider', NULL),
  ('handheld', 'juice', 'a drink with savoury food', NULL),
  ('handheld', 'mocktail', 'a drink with savoury food', NULL),
  ('handheld', 'refresher', 'a drink with savoury food', NULL),
  ('handheld', 'soft', 'a drink with savoury food', NULL),
  ('handheld', 'water', 'a drink with savoury food', NULL),
  ('hot', 'dessert', 'something sweet with coffee', NULL),
  ('hot', 'pastry', 'a pastry with coffee', NULL),
  ('iced_coffee', 'dessert', 'something sweet with an iced coffee', NULL),
  ('iced_coffee', 'pastry', 'a pastry with an iced coffee', NULL),
  ('juice', 'pastry', 'a pastry with fresh juice', NULL),
  ('kids', 'fries', 'fries with a kids'' dish', NULL),
  ('kids', 'juice', 'a drink with savoury food', NULL),
  ('kids', 'mocktail', 'a drink with savoury food', NULL),
  ('kids', 'refresher', 'a drink with savoury food', NULL),
  ('kids', 'soft', 'a drink with savoury food', NULL),
  ('kids', 'water', 'a drink with savoury food', NULL),
  ('other_food', 'juice', 'a drink with savoury food', NULL),
  ('other_food', 'mocktail', 'a drink with savoury food', NULL),
  ('other_food', 'refresher', 'a drink with savoury food', NULL),
  ('other_food', 'soft', 'a drink with savoury food', NULL),
  ('other_food', 'water', 'a drink with savoury food', NULL),
  ('pastry', 'hot', 'coffee or tea with a pastry', NULL),
  ('pastry', 'iced_coffee', 'an iced coffee with a pastry', NULL),
  ('pastry', 'juice', 'fresh juice with a pastry', NULL),
  ('plate', 'juice', 'a drink with savoury food', NULL),
  ('plate', 'mocktail', 'a drink with savoury food', NULL),
  ('plate', 'refresher', 'a drink with savoury food', NULL),
  ('plate', 'salad', 'a salad with pasta or risotto', NULL),
  ('plate', 'soft', 'a drink with savoury food', NULL),
  ('plate', 'water', 'a drink with savoury food', NULL),
  ('salad', 'juice', 'a drink with savoury food', NULL),
  ('salad', 'mocktail', 'a drink with savoury food', NULL),
  ('salad', 'refresher', 'a drink with savoury food', NULL),
  ('salad', 'soft', 'a drink with savoury food', NULL),
  ('salad', 'water', 'a drink with savoury food', NULL),
  ('smoothie', 'pastry', 'a pastry with a smoothie', NULL),
  ('soup', 'juice', 'a drink with savoury food', NULL),
  ('soup', 'mocktail', 'a drink with savoury food', NULL),
  ('soup', 'refresher', 'a drink with savoury food', NULL),
  ('soup', 'soft', 'a drink with savoury food', NULL),
  ('soup', 'water', 'a drink with savoury food', NULL);

INSERT INTO public.reco_clash (context_kind, candidate_kind, note, venue_id) VALUES
  ('breakfast', 'dessert', 'breakfast is not followed by cake at the same order', NULL),
  ('frappe', 'dessert', 'a frappé is already dessert', NULL),
  ('smoothie', 'dessert', 'a smoothie is already a meal', NULL);


--
-- Name: analytics_events analytics_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.analytics_events
    ADD CONSTRAINT analytics_events_pkey PRIMARY KEY (id);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: bill_requests bill_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bill_requests
    ADD CONSTRAINT bill_requests_pkey PRIMARY KEY (id);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: experiments experiments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.experiments
    ADD CONSTRAINT experiments_pkey PRIMARY KEY (id);


--
-- Name: guest_profiles guest_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_profiles
    ADD CONSTRAINT guest_profiles_pkey PRIMARY KEY (client_id);


--
-- Name: maintenance_runs maintenance_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maintenance_runs
    ADD CONSTRAINT maintenance_runs_pkey PRIMARY KEY (job);


--
-- Name: menu_combo_options menu_combo_options_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_combo_options
    ADD CONSTRAINT menu_combo_options_pkey PRIMARY KEY (slot_id, item_id);


--
-- Name: menu_combo_slots menu_combo_slots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_combo_slots
    ADD CONSTRAINT menu_combo_slots_pkey PRIMARY KEY (id);


--
-- Name: menu_item_affinity menu_item_affinity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_affinity
    ADD CONSTRAINT menu_item_affinity_pkey PRIMARY KEY (item_a, item_b);


--
-- Name: menu_item_availability_log menu_item_availability_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_availability_log
    ADD CONSTRAINT menu_item_availability_log_pkey PRIMARY KEY (id);


--
-- Name: menu_item_prep_stats menu_item_prep_stats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_prep_stats
    ADD CONSTRAINT menu_item_prep_stats_pkey PRIMARY KEY (menu_item_id);


--
-- Name: menu_item_recommendations menu_item_recommendations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_recommendations
    ADD CONSTRAINT menu_item_recommendations_pkey PRIMARY KEY (id);


--
-- Name: menu_items menu_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_items
    ADD CONSTRAINT menu_items_pkey PRIMARY KEY (id);


--
-- Name: menu_machine_translations menu_machine_translations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_machine_translations
    ADD CONSTRAINT menu_machine_translations_pkey PRIMARY KEY (source_table, row_id, field);


--
-- Name: order_code_counters order_code_counters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_code_counters
    ADD CONSTRAINT order_code_counters_pkey PRIMARY KEY (venue_id, day);


--
-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);


--
-- Name: order_refunds order_refunds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refunds
    ADD CONSTRAINT order_refunds_pkey PRIMARY KEY (id);


--
-- Name: order_ticket_events order_ticket_events_order_id_ticket_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_ticket_events
    ADD CONSTRAINT order_ticket_events_order_id_ticket_type_key UNIQUE (order_id, ticket_type);


--
-- Name: order_ticket_events order_ticket_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_ticket_events
    ADD CONSTRAINT order_ticket_events_pkey PRIMARY KEY (id);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: payment_callback_events payment_callback_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_callback_events
    ADD CONSTRAINT payment_callback_events_pkey PRIMARY KEY (id);


--
-- Name: payment_callback_events payment_callback_events_provider_event_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_callback_events
    ADD CONSTRAINT payment_callback_events_provider_event_hash_key UNIQUE (provider, event_hash);


--
-- Name: payment_transactions payment_transactions_monri_order_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_monri_order_number_key UNIQUE (monri_order_number);


--
-- Name: payment_transactions payment_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_pkey PRIMARY KEY (id);


--
-- Name: printers printers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.printers
    ADD CONSTRAINT printers_pkey PRIMARY KEY (id);


--
-- Name: printers printers_poll_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.printers
    ADD CONSTRAINT printers_poll_token_key UNIQUE (poll_token);


--
-- Name: ratings ratings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ratings
    ADD CONSTRAINT ratings_pkey PRIMARY KEY (id);


--
-- Name: reco_clash reco_clash_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reco_clash
    ADD CONSTRAINT reco_clash_pkey PRIMARY KEY (context_kind, candidate_kind);


--
-- Name: reco_fit reco_fit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reco_fit
    ADD CONSTRAINT reco_fit_pkey PRIMARY KEY (context_kind, candidate_kind);


--
-- Name: reco_learned_visits reco_learned_visits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reco_learned_visits
    ADD CONSTRAINT reco_learned_visits_pkey PRIMARY KEY (visit_id, item_id);


--
-- Name: recommendation_decisions recommendation_decisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_decisions
    ADD CONSTRAINT recommendation_decisions_pkey PRIMARY KEY (id);


--
-- Name: recommendation_impressions recommendation_impressions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_impressions
    ADD CONSTRAINT recommendation_impressions_pkey PRIMARY KEY (decision_id);


--
-- Name: reservation_alert_phones reservation_alert_phones_endpoint_venue_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_alert_phones
    ADD CONSTRAINT reservation_alert_phones_endpoint_venue_key UNIQUE (endpoint, venue_id);


--
-- Name: reservation_alert_phones reservation_alert_phones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_alert_phones
    ADD CONSTRAINT reservation_alert_phones_pkey PRIMARY KEY (id);


--
-- Name: reservation_messages reservation_messages_once; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_messages
    ADD CONSTRAINT reservation_messages_once UNIQUE (reservation_id, kind);


--
-- Name: reservation_messages reservation_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_messages
    ADD CONSTRAINT reservation_messages_pkey PRIMARY KEY (id);


--
-- Name: reservations reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_pkey PRIMARY KEY (id);


--
-- Name: restaurant_settings restaurant_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.restaurant_settings
    ADD CONSTRAINT restaurant_settings_pkey PRIMARY KEY (id);


--
-- Name: section_assignments section_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.section_assignments
    ADD CONSTRAINT section_assignments_pkey PRIMARY KEY (id);


--
-- Name: section_assignments section_assignments_section_waiter_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.section_assignments
    ADD CONSTRAINT section_assignments_section_waiter_date_key UNIQUE (section_id, waiter_id, shift_date);


--
-- Name: sections sections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sections
    ADD CONSTRAINT sections_pkey PRIMARY KEY (id);


--
-- Name: server_ratings server_ratings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.server_ratings
    ADD CONSTRAINT server_ratings_pkey PRIMARY KEY (id);


--
-- Name: session_experiment_assignment session_experiment_assignment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session_experiment_assignment
    ADD CONSTRAINT session_experiment_assignment_pkey PRIMARY KEY (session_id);


--
-- Name: session_item_affinity session_item_affinity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session_item_affinity
    ADD CONSTRAINT session_item_affinity_pkey PRIMARY KEY (item_a, item_b);


--
-- Name: session_join_requests session_join_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session_join_requests
    ADD CONSTRAINT session_join_requests_pkey PRIMARY KEY (id);


--
-- Name: shift_closes shift_closes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shift_closes
    ADD CONSTRAINT shift_closes_pkey PRIMARY KEY (id);


--
-- Name: staff_push_sent staff_push_sent_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_push_sent
    ADD CONSTRAINT staff_push_sent_pkey PRIMARY KEY (source, source_id);


--
-- Name: staff_push_subscriptions staff_push_subscriptions_endpoint_venue_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_push_subscriptions
    ADD CONSTRAINT staff_push_subscriptions_endpoint_venue_key UNIQUE (endpoint, venue_id);


--
-- Name: staff_push_subscriptions staff_push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_push_subscriptions
    ADD CONSTRAINT staff_push_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: subcategories subcategories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subcategories
    ADD CONSTRAINT subcategories_pkey PRIMARY KEY (id);


--
-- Name: subcategory_affinity subcategory_affinity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subcategory_affinity
    ADD CONSTRAINT subcategory_affinity_pkey PRIMARY KEY (sub_a, sub_b);


--
-- Name: suggestion_conversions suggestion_conversions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestion_conversions
    ADD CONSTRAINT suggestion_conversions_pkey PRIMARY KEY (id);


--
-- Name: table_sessions table_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.table_sessions
    ADD CONSTRAINT table_sessions_pkey PRIMARY KEY (id);


--
-- Name: tables tables_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tables
    ADD CONSTRAINT tables_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: venues venues_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.venues
    ADD CONSTRAINT venues_pkey PRIMARY KEY (id);


--
-- Name: venues venues_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.venues
    ADD CONSTRAINT venues_slug_key UNIQUE (slug);


--
-- Name: waiter_calls waiter_calls_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waiter_calls
    ADD CONSTRAINT waiter_calls_pkey PRIMARY KEY (id);


--
-- Name: waiters waiters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waiters
    ADD CONSTRAINT waiters_pkey PRIMARY KEY (id);


--
-- Name: waiters waiters_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waiters
    ADD CONSTRAINT waiters_user_id_key UNIQUE (user_id);


--
-- Name: waiters waiters_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waiters
    ADD CONSTRAINT waiters_username_key UNIQUE (username);


--
-- Name: experiments_one_running_per_venue; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX experiments_one_running_per_venue ON public.experiments USING btree (venue_id) WHERE (ended_at IS NULL);


--
-- Name: idx_affinity_a_lift; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_affinity_a_lift ON public.menu_item_affinity USING btree (item_a, lift DESC);


--
-- Name: idx_analytics_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_analytics_created ON public.analytics_events USING btree (created_at);


--
-- Name: idx_analytics_event_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_analytics_event_time ON public.analytics_events USING btree (event, occurred_at DESC);


--
-- Name: idx_analytics_occurred; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_analytics_occurred ON public.analytics_events USING btree (occurred_at);


--
-- Name: idx_analytics_visit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_analytics_visit ON public.analytics_events USING btree (visit_id, occurred_at);


--
-- Name: idx_assignment_experiment; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_assignment_experiment ON public.session_experiment_assignment USING btree (experiment_id, arm);


--
-- Name: idx_audit_log_action; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_log_action ON public.audit_log USING btree (action, created_at DESC);


--
-- Name: idx_audit_log_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_log_created ON public.audit_log USING btree (created_at DESC);


--
-- Name: idx_audit_log_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_log_entity ON public.audit_log USING btree (entity_type, entity_id, created_at DESC);


--
-- Name: idx_bill_requests_open; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bill_requests_open ON public.bill_requests USING btree (created_at) WHERE (status <> 'resolved'::text);


--
-- Name: idx_categories_venue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_categories_venue ON public.categories USING btree (venue_id);


--
-- Name: idx_decisions_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_decisions_created ON public.recommendation_decisions USING btree (created_at DESC);


--
-- Name: idx_decisions_pair; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_decisions_pair ON public.recommendation_decisions USING btree (chosen_item_id, placement) WHERE (chosen_item_id IS NOT NULL);


--
-- Name: idx_decisions_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_decisions_session ON public.recommendation_decisions USING btree (session_id, created_at DESC);


--
-- Name: idx_menu_item_availability_log_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_menu_item_availability_log_item ON public.menu_item_availability_log USING btree (menu_item_id, changed_at);


--
-- Name: idx_menu_items_available; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_menu_items_available ON public.menu_items USING btree (is_available, subcategory_id);


--
-- Name: idx_menu_items_meal_role; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_menu_items_meal_role ON public.menu_items USING btree (meal_role) WHERE (meal_role IS NOT NULL);


--
-- Name: idx_menu_items_venue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_menu_items_venue ON public.menu_items USING btree (venue_id);


--
-- Name: idx_order_items_menu_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_menu_item ON public.order_items USING btree (menu_item_id);


--
-- Name: idx_order_items_open; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_open ON public.order_items USING btree (order_id) WHERE (status <> 'served'::public.order_item_status);


--
-- Name: idx_order_items_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_order ON public.order_items USING btree (order_id);


--
-- Name: idx_order_items_station_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_station_status ON public.order_items USING btree (station, status);


--
-- Name: idx_order_items_venue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_venue ON public.order_items USING btree (venue_id);


--
-- Name: idx_order_refunds_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_refunds_order ON public.order_refunds USING btree (order_id, created_at DESC);


--
-- Name: idx_order_ticket_events_claimed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_ticket_events_claimed ON public.order_ticket_events USING btree (claimed_at) WHERE (status = 'claimed'::text);


--
-- Name: idx_order_ticket_events_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_ticket_events_status ON public.order_ticket_events USING btree (status, created_at);


--
-- Name: idx_orders_code_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_code_day ON public.orders USING btree (order_code, created_at DESC);


--
-- Name: idx_orders_held; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_held ON public.orders USING btree (created_at) WHERE ((held_reason IS NOT NULL) AND (released_to_kitchen_at IS NULL));


--
-- Name: idx_orders_holdout; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_holdout ON public.orders USING btree (reco_holdout, created_at DESC);


--
-- Name: idx_orders_payment_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_payment_status ON public.orders USING btree (payment_status, created_at DESC);


--
-- Name: idx_orders_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_session ON public.orders USING btree (table_session_id, created_at DESC);


--
-- Name: idx_orders_status_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_status_created ON public.orders USING btree (status, created_at DESC);


--
-- Name: idx_orders_venue_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_venue_created ON public.orders USING btree (venue_id, created_at DESC);


--
-- Name: idx_orders_waiter; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_waiter ON public.orders USING btree (assigned_waiter_id);


--
-- Name: idx_payment_callback_events_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_callback_events_order ON public.payment_callback_events USING btree (order_id, created_at DESC);


--
-- Name: idx_payment_callback_events_outcome; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_callback_events_outcome ON public.payment_callback_events USING btree (outcome, created_at DESC);


--
-- Name: idx_payment_transactions_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_transactions_order ON public.payment_transactions USING btree (order_id, created_at DESC);


--
-- Name: idx_payment_transactions_provider_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_transactions_provider_id ON public.payment_transactions USING btree (provider, monri_payment_id);


--
-- Name: idx_payment_transactions_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_transactions_status ON public.payment_transactions USING btree (status, created_at DESC);


--
-- Name: idx_reco_source_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reco_source_item ON public.menu_item_recommendations USING btree (source_item_id) WHERE enabled;


--
-- Name: idx_reco_source_sub; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reco_source_sub ON public.menu_item_recommendations USING btree (source_subcategory_id) WHERE enabled;


--
-- Name: idx_reco_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reco_type ON public.menu_item_recommendations USING btree (recommendation_type) WHERE enabled;


--
-- Name: idx_reco_venue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reco_venue ON public.menu_item_recommendations USING btree (venue_id);


--
-- Name: idx_sessions_host_client; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sessions_host_client ON public.table_sessions USING btree (host_client_id) WHERE (host_client_id IS NOT NULL);


--
-- Name: idx_sessions_waiter; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sessions_waiter ON public.table_sessions USING btree (assigned_waiter_id);


--
-- Name: idx_shift_closes_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shift_closes_day ON public.shift_closes USING btree (day DESC);


--
-- Name: idx_sjr_session_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sjr_session_status ON public.session_join_requests USING btree (table_session_id, status);


--
-- Name: idx_suggestion_conversions_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_suggestion_conversions_created ON public.suggestion_conversions USING btree (created_at DESC);


--
-- Name: idx_suggestion_conversions_decision; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_suggestion_conversions_decision ON public.suggestion_conversions USING btree (decision_id) WHERE (decision_id IS NOT NULL);


--
-- Name: idx_suggestion_conversions_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_suggestion_conversions_order ON public.suggestion_conversions USING btree (order_id);


--
-- Name: idx_suggestion_conversions_pair; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_suggestion_conversions_pair ON public.suggestion_conversions USING btree (source_item_id, recommended_item_id, placement);


--
-- Name: idx_suggestion_stats_reco; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_suggestion_stats_reco ON public.suggestion_stats USING btree (recommended_item_id, placement);


--
-- Name: idx_suggestion_stats_unique_daypart; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_suggestion_stats_unique_daypart ON public.suggestion_stats USING btree (recommended_item_id, placement, COALESCE(source_item_id, '00000000-0000-0000-0000-000000000000'::uuid), COALESCE(daypart, ''::text));


--
-- Name: idx_table_sessions_active_heartbeat; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_table_sessions_active_heartbeat ON public.table_sessions USING btree (table_id, is_active, last_heartbeat_at DESC);


--
-- Name: idx_table_sessions_opened; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_table_sessions_opened ON public.table_sessions USING btree (opened_at DESC);


--
-- Name: idx_table_sessions_venue_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_table_sessions_venue_active ON public.table_sessions USING btree (venue_id, is_active);


--
-- Name: idx_tables_section; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tables_section ON public.tables USING btree (section_id);


--
-- Name: idx_user_roles_user_venue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_roles_user_venue ON public.user_roles USING btree (user_id, venue_id);


--
-- Name: idx_waiter_calls_open; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_waiter_calls_open ON public.waiter_calls USING btree (created_at) WHERE (status <> 'resolved'::text);


--
-- Name: item_section_share_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX item_section_share_key ON public.item_section_share USING btree (item_id, COALESCE(daypart, '*'::text));


--
-- Name: item_section_share_section; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX item_section_share_section ON public.item_section_share USING btree (subcategory_id, daypart);


--
-- Name: menu_combo_options_item_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX menu_combo_options_item_idx ON public.menu_combo_options USING btree (item_id);


--
-- Name: menu_combo_slots_combo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX menu_combo_slots_combo_idx ON public.menu_combo_slots USING btree (combo_item_id, sort_order);


--
-- Name: menu_items_featured_rank_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX menu_items_featured_rank_key ON public.menu_items USING btree (venue_id, featured_rank) WHERE (featured_rank IS NOT NULL);


--
-- Name: orders_client_order_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX orders_client_order_id_key ON public.orders USING btree (table_session_id, client_order_id) WHERE (client_order_id IS NOT NULL);


--
-- Name: reco_learning_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX reco_learning_key ON public.reco_learning USING btree (venue_id, ctx_level, ctx_key, COALESCE(item_id, '00000000-0000-0000-0000-000000000000'::uuid));


--
-- Name: reservation_alert_phones_venue_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservation_alert_phones_venue_user_idx ON public.reservation_alert_phones USING btree (venue_id, user_id);


--
-- Name: reservation_messages_venue_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservation_messages_venue_idx ON public.reservation_messages USING btree (venue_id, created_at DESC);


--
-- Name: reservations_venue_phone_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservations_venue_phone_idx ON public.reservations USING btree (venue_id, guest_phone, created_at);


--
-- Name: reservations_venue_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservations_venue_status_idx ON public.reservations USING btree (venue_id, status, reserved_for);


--
-- Name: restaurant_settings_venue_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX restaurant_settings_venue_key ON public.restaurant_settings USING btree (venue_id);


--
-- Name: shift_closes_day_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX shift_closes_day_key ON public.shift_closes USING btree (venue_id, day);


--
-- Name: staff_push_subscriptions_venue_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_push_subscriptions_venue_user_idx ON public.staff_push_subscriptions USING btree (venue_id, user_id);


--
-- Name: suggestion_context_stats_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX suggestion_context_stats_key ON public.suggestion_context_stats USING btree (scope, recommended_item_id, COALESCE(source_item_id, '00000000-0000-0000-0000-000000000000'::uuid), placement, context);


--
-- Name: suggestion_priors_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX suggestion_priors_key ON public.suggestion_priors USING btree (venue_id, placement, COALESCE(recommended_item_id, '00000000-0000-0000-0000-000000000000'::uuid));


--
-- Name: table_sessions_one_active_per_table; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX table_sessions_one_active_per_table ON public.table_sessions USING btree (table_id) WHERE (is_active AND (host_client_id IS NOT NULL));


--
-- Name: tables_table_number_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX tables_table_number_key ON public.tables USING btree (venue_id, table_number);


--
-- Name: user_roles_one_per_restaurant; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX user_roles_one_per_restaurant ON public.user_roles USING btree (user_id, role, venue_id) WHERE (venue_id IS NOT NULL);


--
-- Name: user_roles_one_without_restaurant; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX user_roles_one_without_restaurant ON public.user_roles USING btree (user_id, role) WHERE (venue_id IS NULL);


--
-- Name: user_roles aa_default_staff_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_default_staff_venue BEFORE INSERT OR UPDATE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.default_staff_venue();


--
-- Name: categories aa_freeze_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_freeze_venue BEFORE UPDATE OF venue_id ON public.categories FOR EACH ROW EXECUTE FUNCTION public.freeze_venue();


--
-- Name: printers aa_freeze_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_freeze_venue BEFORE UPDATE OF venue_id ON public.printers FOR EACH ROW EXECUTE FUNCTION public.freeze_venue();


--
-- Name: restaurant_settings aa_freeze_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_freeze_venue BEFORE UPDATE OF venue_id ON public.restaurant_settings FOR EACH ROW EXECUTE FUNCTION public.freeze_venue();


--
-- Name: sections aa_freeze_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_freeze_venue BEFORE UPDATE OF venue_id ON public.sections FOR EACH ROW EXECUTE FUNCTION public.freeze_venue();


--
-- Name: shift_closes aa_freeze_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_freeze_venue BEFORE UPDATE OF venue_id ON public.shift_closes FOR EACH ROW EXECUTE FUNCTION public.freeze_venue();


--
-- Name: tables aa_freeze_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_freeze_venue BEFORE UPDATE OF venue_id ON public.tables FOR EACH ROW EXECUTE FUNCTION public.freeze_venue();


--
-- Name: waiters aa_freeze_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_freeze_venue BEFORE UPDATE OF venue_id ON public.waiters FOR EACH ROW EXECUTE FUNCTION public.freeze_venue();


--
-- Name: bill_requests aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.bill_requests FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('table_sessions', 'table_session_id');


--
-- Name: menu_combo_options aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.menu_combo_options FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('menu_combo_slots', 'slot_id');


--
-- Name: menu_combo_slots aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.menu_combo_slots FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('menu_items', 'combo_item_id');


--
-- Name: menu_item_availability_log aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.menu_item_availability_log FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('menu_items', 'menu_item_id');


--
-- Name: menu_item_recommendations aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.menu_item_recommendations FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('menu_items', 'recommended_item_id');


--
-- Name: menu_items aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.menu_items FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('subcategories', 'subcategory_id');


--
-- Name: order_items aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('orders', 'order_id');


--
-- Name: order_refunds aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.order_refunds FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('orders', 'order_id');


--
-- Name: order_ticket_events aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.order_ticket_events FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('orders', 'order_id');


--
-- Name: orders aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('table_sessions', 'table_session_id');


--
-- Name: payment_callback_events aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.payment_callback_events FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('orders', 'order_id');


--
-- Name: payment_transactions aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.payment_transactions FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('orders', 'order_id');


--
-- Name: ratings aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.ratings FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('table_sessions', 'table_session_id');


--
-- Name: section_assignments aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.section_assignments FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('sections', 'section_id');


--
-- Name: server_ratings aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.server_ratings FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('table_sessions', 'table_session_id');


--
-- Name: session_join_requests aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.session_join_requests FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('table_sessions', 'table_session_id');


--
-- Name: subcategories aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.subcategories FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('categories', 'category_id');


--
-- Name: suggestion_priors aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.suggestion_priors FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('menu_items', 'recommended_item_id');


--
-- Name: table_sessions aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.table_sessions FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('tables', 'table_id');


--
-- Name: waiter_calls aa_inherit_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.waiter_calls FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('table_sessions', 'table_session_id');


--
-- Name: menu_combo_options ab_same_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.menu_combo_options FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('item_id', 'menu_items');


--
-- Name: menu_item_recommendations ab_same_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.menu_item_recommendations FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('source_item_id', 'menu_items', 'source_subcategory_id', 'subcategories');


--
-- Name: order_items ab_same_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('menu_item_id', 'menu_items');


--
-- Name: orders ab_same_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('assigned_waiter_id', 'waiters');


--
-- Name: section_assignments ab_same_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.section_assignments FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('waiter_id', 'waiters');


--
-- Name: server_ratings ab_same_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.server_ratings FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('waiter_id', 'waiters');


--
-- Name: table_sessions ab_same_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.table_sessions FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('assigned_waiter_id', 'waiters');


--
-- Name: tables ab_same_venue; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.tables FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('section_id', 'sections');


--
-- Name: bill_requests ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.bill_requests FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: categories ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: menu_combo_options ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.menu_combo_options FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: menu_combo_slots ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.menu_combo_slots FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: menu_item_availability_log ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.menu_item_availability_log FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: menu_item_recommendations ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.menu_item_recommendations FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: menu_items ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.menu_items FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: order_items ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: order_refunds ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.order_refunds FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: order_ticket_events ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.order_ticket_events FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: orders ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: payment_callback_events ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.payment_callback_events FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: payment_transactions ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.payment_transactions FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: printers ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.printers FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: ratings ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.ratings FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: restaurant_settings ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.restaurant_settings FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: section_assignments ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.section_assignments FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: sections ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.sections FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: server_ratings ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.server_ratings FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: session_join_requests ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.session_join_requests FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: shift_closes ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.shift_closes FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: subcategories ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.subcategories FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: table_sessions ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.table_sessions FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: tables ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.tables FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: waiter_calls ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.waiter_calls FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: waiters ac_venue_access; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.waiters FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();


--
-- Name: ratings check_rating_value; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER check_rating_value BEFORE INSERT OR UPDATE ON public.ratings FOR EACH ROW EXECUTE FUNCTION public.validate_rating();


--
-- Name: orders enforce_order_integrity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_order_integrity BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.enforce_order_integrity();


--
-- Name: order_items enforce_order_item_integrity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_order_item_integrity BEFORE UPDATE ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.enforce_order_item_integrity();


--
-- Name: restaurant_settings enforce_settings_integrity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_settings_integrity BEFORE UPDATE ON public.restaurant_settings FOR EACH ROW EXECUTE FUNCTION public.enforce_settings_integrity();


--
-- Name: reservations reservation_messages_on_answer; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER reservation_messages_on_answer AFTER UPDATE OF status ON public.reservations FOR EACH ROW WHEN (((old.status IS DISTINCT FROM new.status) AND (new.status = ANY (ARRAY['confirmed'::text, 'declined'::text, 'cancelled'::text])))) EXECUTE FUNCTION public.reservation_messages_notify();


--
-- Name: reservations reservation_messages_on_request; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER reservation_messages_on_request AFTER INSERT ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.reservation_messages_notify();


--
-- Name: order_items set_order_item_station; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_order_item_station BEFORE INSERT ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.set_order_item_station();


--
-- Name: bill_requests staff_push_on_bill_request; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_push_on_bill_request AFTER INSERT ON public.bill_requests FOR EACH ROW EXECUTE FUNCTION public.staff_push_notify();


--
-- Name: orders staff_push_on_order; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_push_on_order AFTER INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.staff_push_notify();


--
-- Name: orders staff_push_on_order_paid; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_push_on_order_paid AFTER UPDATE OF status ON public.orders FOR EACH ROW WHEN (((old.status = ANY (ARRAY['awaiting_payment'::public.order_status, 'payment_failed'::public.order_status])) AND (new.status <> ALL (ARRAY['awaiting_payment'::public.order_status, 'payment_failed'::public.order_status, 'cancelled'::public.order_status])))) EXECUTE FUNCTION public.staff_push_notify();


--
-- Name: reservations staff_push_on_reservation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_push_on_reservation AFTER INSERT ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.staff_push_notify();


--
-- Name: reservations staff_push_on_reservation_cancelled; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_push_on_reservation_cancelled AFTER UPDATE OF status ON public.reservations FOR EACH ROW WHEN (((old.status = 'confirmed'::text) AND (new.status = 'cancelled'::text) AND (new.cancelled_by = 'guest'::text))) EXECUTE FUNCTION public.staff_push_notify();


--
-- Name: waiter_calls staff_push_on_waiter_call; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_push_on_waiter_call AFTER INSERT ON public.waiter_calls FOR EACH ROW EXECUTE FUNCTION public.staff_push_notify();


--
-- Name: order_items sync_order_status_from_items; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_order_status_from_items AFTER UPDATE OF status ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.sync_order_status_from_items();


--
-- Name: table_sessions trg_assign_new_session; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_assign_new_session AFTER INSERT ON public.table_sessions FOR EACH ROW EXECUTE FUNCTION public.assign_new_session();


--
-- Name: table_sessions trg_assign_session_waiter; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_assign_session_waiter BEFORE INSERT ON public.table_sessions FOR EACH ROW EXECUTE FUNCTION public.assign_session_waiter();


--
-- Name: bill_requests trg_enforce_bill_request_limits; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_enforce_bill_request_limits BEFORE INSERT ON public.bill_requests FOR EACH ROW EXECUTE FUNCTION public.enforce_bill_request_limits();


--
-- Name: session_join_requests trg_enforce_join_request_limits; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_enforce_join_request_limits BEFORE INSERT ON public.session_join_requests FOR EACH ROW EXECUTE FUNCTION public.enforce_join_request_limits();


--
-- Name: orders trg_enforce_order_limits; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_enforce_order_limits BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.enforce_order_limits();


--
-- Name: waiter_calls trg_enforce_waiter_call_limits; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_enforce_waiter_call_limits BEFORE INSERT ON public.waiter_calls FOR EACH ROW EXECUTE FUNCTION public.enforce_waiter_call_limits();


--
-- Name: session_experiment_assignment trg_freeze_assignment; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_freeze_assignment BEFORE UPDATE ON public.session_experiment_assignment FOR EACH ROW EXECUTE FUNCTION public.freeze_assignment();


--
-- Name: orders trg_freeze_reco_holdout; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_freeze_reco_holdout BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.freeze_reco_holdout();


--
-- Name: orders trg_guard_held_order; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_guard_held_order BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.guard_held_order();


--
-- Name: order_items trg_guard_order_item_promotion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_guard_order_item_promotion BEFORE UPDATE ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.guard_order_item_promotion();


--
-- Name: menu_items trg_log_menu_item_availability; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_log_menu_item_availability AFTER UPDATE OF is_available ON public.menu_items FOR EACH ROW EXECUTE FUNCTION public.log_menu_item_availability();


--
-- Name: orders trg_order_session_served; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_session_served AFTER UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.handle_order_session_stamps();


--
-- Name: orders trg_order_session_stamps; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_session_stamps BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.handle_order_session_stamps();


--
-- Name: order_items trg_reco_learn_item; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER trg_reco_learn_item AFTER INSERT ON public.order_items DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.trg_reco_learn();


--
-- Name: orders trg_reco_learn_order_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER trg_reco_learn_order_insert AFTER INSERT ON public.orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (((new.released_to_kitchen_at IS NOT NULL) AND (new.status <> ALL (ARRAY['awaiting_payment'::public.order_status, 'payment_failed'::public.order_status, 'cancelled'::public.order_status])))) EXECUTE FUNCTION public.trg_reco_learn();


--
-- Name: orders trg_reco_learn_order_release; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER trg_reco_learn_order_release AFTER UPDATE OF released_to_kitchen_at, status ON public.orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (((new.released_to_kitchen_at IS NOT NULL) AND (new.status <> ALL (ARRAY['awaiting_payment'::public.order_status, 'payment_failed'::public.order_status, 'cancelled'::public.order_status])) AND ((old.released_to_kitchen_at IS NULL) OR (old.status = ANY (ARRAY['awaiting_payment'::public.order_status, 'payment_failed'::public.order_status, 'cancelled'::public.order_status]))))) EXECUTE FUNCTION public.trg_reco_learn();


--
-- Name: restaurant_settings trg_reco_learner_changed; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_reco_learner_changed AFTER UPDATE OF reco_learner ON public.restaurant_settings FOR EACH ROW EXECUTE FUNCTION public.trg_reco_learner_changed();


--
-- Name: bill_requests trg_staff_seen_bill_requests; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_staff_seen_bill_requests AFTER UPDATE ON public.bill_requests FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION public.mark_session_seen_by_staff();


--
-- Name: table_sessions trg_staff_seen_covers; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_staff_seen_covers BEFORE UPDATE ON public.table_sessions FOR EACH ROW WHEN ((old.covers IS DISTINCT FROM new.covers)) EXECUTE FUNCTION public.mark_session_seen_on_covers();


--
-- Name: order_items trg_staff_seen_order_items; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_staff_seen_order_items AFTER UPDATE ON public.order_items FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION public.mark_session_seen_by_staff();


--
-- Name: orders trg_staff_seen_orders; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_staff_seen_orders AFTER UPDATE ON public.orders FOR EACH ROW WHEN (((old.status IS DISTINCT FROM new.status) OR (old.payment_status IS DISTINCT FROM new.payment_status) OR (old.released_to_kitchen_at IS DISTINCT FROM new.released_to_kitchen_at))) EXECUTE FUNCTION public.mark_session_seen_by_staff();


--
-- Name: waiter_calls trg_staff_seen_waiter_calls; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_staff_seen_waiter_calls AFTER UPDATE ON public.waiter_calls FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION public.mark_session_seen_by_staff();


--
-- Name: session_join_requests trg_stamp_join_request_resolved; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stamp_join_request_resolved BEFORE UPDATE ON public.session_join_requests FOR EACH ROW EXECUTE FUNCTION public.stamp_join_request_resolved();


--
-- Name: orders trg_stamp_order_status; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stamp_order_status BEFORE INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.stamp_order_status_times();


--
-- Name: orders trg_stamp_reco_holdout; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stamp_reco_holdout BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.stamp_reco_holdout();


--
-- Name: server_ratings trg_validate_server_rating; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_validate_server_rating BEFORE INSERT OR UPDATE ON public.server_ratings FOR EACH ROW EXECUTE FUNCTION public.validate_server_rating();


--
-- Name: menu_items update_menu_items_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_menu_items_updated_at BEFORE UPDATE ON public.menu_items FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: orders update_orders_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_orders_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: bill_requests zz_menu_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_menu_only BEFORE INSERT ON public.bill_requests FOR EACH ROW EXECUTE FUNCTION public.refuse_when_menu_only();


--
-- Name: orders zz_menu_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_menu_only BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.refuse_when_menu_only();


--
-- Name: table_sessions zz_menu_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_menu_only BEFORE INSERT ON public.table_sessions FOR EACH ROW EXECUTE FUNCTION public.refuse_when_menu_only();


--
-- Name: waiter_calls zz_menu_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zz_menu_only BEFORE INSERT ON public.waiter_calls FOR EACH ROW EXECUTE FUNCTION public.refuse_when_menu_only();


--
-- Name: analytics_events analytics_events_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.analytics_events
    ADD CONSTRAINT analytics_events_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: audit_log audit_log_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: audit_log audit_log_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: bill_requests bill_requests_acknowledged_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bill_requests
    ADD CONSTRAINT bill_requests_acknowledged_by_fkey FOREIGN KEY (acknowledged_by) REFERENCES auth.users(id);


--
-- Name: bill_requests bill_requests_resolved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bill_requests
    ADD CONSTRAINT bill_requests_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES auth.users(id);


--
-- Name: bill_requests bill_requests_table_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bill_requests
    ADD CONSTRAINT bill_requests_table_session_id_fkey FOREIGN KEY (table_session_id) REFERENCES public.table_sessions(id);


--
-- Name: bill_requests bill_requests_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bill_requests
    ADD CONSTRAINT bill_requests_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: categories categories_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: experiments experiments_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.experiments
    ADD CONSTRAINT experiments_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: item_section_share item_section_share_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.item_section_share
    ADD CONSTRAINT item_section_share_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: item_section_share item_section_share_subcategory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.item_section_share
    ADD CONSTRAINT item_section_share_subcategory_id_fkey FOREIGN KEY (subcategory_id) REFERENCES public.subcategories(id) ON DELETE CASCADE;


--
-- Name: menu_combo_options menu_combo_options_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_combo_options
    ADD CONSTRAINT menu_combo_options_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: menu_combo_options menu_combo_options_slot_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_combo_options
    ADD CONSTRAINT menu_combo_options_slot_id_fkey FOREIGN KEY (slot_id) REFERENCES public.menu_combo_slots(id) ON DELETE CASCADE;


--
-- Name: menu_combo_options menu_combo_options_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_combo_options
    ADD CONSTRAINT menu_combo_options_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: menu_combo_slots menu_combo_slots_combo_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_combo_slots
    ADD CONSTRAINT menu_combo_slots_combo_item_id_fkey FOREIGN KEY (combo_item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: menu_combo_slots menu_combo_slots_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_combo_slots
    ADD CONSTRAINT menu_combo_slots_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: menu_item_affinity menu_item_affinity_item_a_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_affinity
    ADD CONSTRAINT menu_item_affinity_item_a_fkey FOREIGN KEY (item_a) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: menu_item_affinity menu_item_affinity_item_b_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_affinity
    ADD CONSTRAINT menu_item_affinity_item_b_fkey FOREIGN KEY (item_b) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: menu_item_availability_log menu_item_availability_log_menu_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_availability_log
    ADD CONSTRAINT menu_item_availability_log_menu_item_id_fkey FOREIGN KEY (menu_item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: menu_item_availability_log menu_item_availability_log_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_availability_log
    ADD CONSTRAINT menu_item_availability_log_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: menu_item_prep_stats menu_item_prep_stats_menu_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_prep_stats
    ADD CONSTRAINT menu_item_prep_stats_menu_item_id_fkey FOREIGN KEY (menu_item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: menu_item_recommendations menu_item_recommendations_recommended_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_recommendations
    ADD CONSTRAINT menu_item_recommendations_recommended_item_id_fkey FOREIGN KEY (recommended_item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: menu_item_recommendations menu_item_recommendations_source_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_recommendations
    ADD CONSTRAINT menu_item_recommendations_source_item_id_fkey FOREIGN KEY (source_item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: menu_item_recommendations menu_item_recommendations_source_subcategory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_recommendations
    ADD CONSTRAINT menu_item_recommendations_source_subcategory_id_fkey FOREIGN KEY (source_subcategory_id) REFERENCES public.subcategories(id) ON DELETE CASCADE;


--
-- Name: menu_item_recommendations menu_item_recommendations_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_recommendations
    ADD CONSTRAINT menu_item_recommendations_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id) ON DELETE CASCADE;


--
-- Name: menu_items menu_items_subcategory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_items
    ADD CONSTRAINT menu_items_subcategory_id_fkey FOREIGN KEY (subcategory_id) REFERENCES public.subcategories(id) ON DELETE CASCADE;


--
-- Name: menu_items menu_items_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_items
    ADD CONSTRAINT menu_items_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: order_code_counters order_code_counters_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_code_counters
    ADD CONSTRAINT order_code_counters_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: order_items order_items_bumped_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_bumped_by_fkey FOREIGN KEY (bumped_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: order_items order_items_menu_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_menu_item_id_fkey FOREIGN KEY (menu_item_id) REFERENCES public.menu_items(id);


--
-- Name: order_items order_items_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: order_refunds order_refunds_completed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refunds
    ADD CONSTRAINT order_refunds_completed_by_fkey FOREIGN KEY (completed_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: order_refunds order_refunds_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refunds
    ADD CONSTRAINT order_refunds_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_refunds order_refunds_payment_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refunds
    ADD CONSTRAINT order_refunds_payment_transaction_id_fkey FOREIGN KEY (payment_transaction_id) REFERENCES public.payment_transactions(id) ON DELETE SET NULL;


--
-- Name: order_refunds order_refunds_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refunds
    ADD CONSTRAINT order_refunds_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: order_refunds order_refunds_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refunds
    ADD CONSTRAINT order_refunds_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: order_ticket_events order_ticket_events_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_ticket_events
    ADD CONSTRAINT order_ticket_events_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_ticket_events order_ticket_events_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_ticket_events
    ADD CONSTRAINT order_ticket_events_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: orders orders_assigned_waiter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_assigned_waiter_id_fkey FOREIGN KEY (assigned_waiter_id) REFERENCES public.waiters(id) ON DELETE SET NULL;


--
-- Name: orders orders_cancelled_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_cancelled_by_fkey FOREIGN KEY (cancelled_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: orders orders_fiscalized_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_fiscalized_by_fkey FOREIGN KEY (fiscalized_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: orders orders_paid_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_paid_by_fkey FOREIGN KEY (paid_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: orders orders_table_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_table_session_id_fkey FOREIGN KEY (table_session_id) REFERENCES public.table_sessions(id) ON DELETE CASCADE;


--
-- Name: orders orders_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: payment_callback_events payment_callback_events_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_callback_events
    ADD CONSTRAINT payment_callback_events_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;


--
-- Name: payment_callback_events payment_callback_events_payment_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_callback_events
    ADD CONSTRAINT payment_callback_events_payment_transaction_id_fkey FOREIGN KEY (payment_transaction_id) REFERENCES public.payment_transactions(id) ON DELETE SET NULL;


--
-- Name: payment_callback_events payment_callback_events_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_callback_events
    ADD CONSTRAINT payment_callback_events_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: payment_transactions payment_transactions_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: payment_transactions payment_transactions_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: printers printers_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.printers
    ADD CONSTRAINT printers_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: ratings ratings_table_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ratings
    ADD CONSTRAINT ratings_table_session_id_fkey FOREIGN KEY (table_session_id) REFERENCES public.table_sessions(id) ON DELETE CASCADE;


--
-- Name: ratings ratings_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ratings
    ADD CONSTRAINT ratings_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: reco_clash reco_clash_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reco_clash
    ADD CONSTRAINT reco_clash_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id) ON DELETE CASCADE;


--
-- Name: reco_fit reco_fit_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reco_fit
    ADD CONSTRAINT reco_fit_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id) ON DELETE CASCADE;


--
-- Name: reco_learned_visits reco_learned_visits_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reco_learned_visits
    ADD CONSTRAINT reco_learned_visits_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: reco_learning reco_learning_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reco_learning
    ADD CONSTRAINT reco_learning_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: reco_learning reco_learning_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reco_learning
    ADD CONSTRAINT reco_learning_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id) ON DELETE CASCADE;


--
-- Name: recommendation_decisions recommendation_decisions_chosen_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_decisions
    ADD CONSTRAINT recommendation_decisions_chosen_item_id_fkey FOREIGN KEY (chosen_item_id) REFERENCES public.menu_items(id) ON DELETE SET NULL;


--
-- Name: recommendation_decisions recommendation_decisions_experiment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_decisions
    ADD CONSTRAINT recommendation_decisions_experiment_id_fkey FOREIGN KEY (experiment_id) REFERENCES public.experiments(id) ON DELETE SET NULL;


--
-- Name: recommendation_decisions recommendation_decisions_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_decisions
    ADD CONSTRAINT recommendation_decisions_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.table_sessions(id) ON DELETE CASCADE;


--
-- Name: recommendation_decisions recommendation_decisions_source_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_decisions
    ADD CONSTRAINT recommendation_decisions_source_item_id_fkey FOREIGN KEY (source_item_id) REFERENCES public.menu_items(id) ON DELETE SET NULL;


--
-- Name: recommendation_impressions recommendation_impressions_decision_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_impressions
    ADD CONSTRAINT recommendation_impressions_decision_id_fkey FOREIGN KEY (decision_id) REFERENCES public.recommendation_decisions(id) ON DELETE CASCADE;


--
-- Name: reservation_alert_phones reservation_alert_phones_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_alert_phones
    ADD CONSTRAINT reservation_alert_phones_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id) ON DELETE CASCADE;


--
-- Name: reservation_messages reservation_messages_reservation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_messages
    ADD CONSTRAINT reservation_messages_reservation_id_fkey FOREIGN KEY (reservation_id) REFERENCES public.reservations(id) ON DELETE CASCADE;


--
-- Name: reservation_messages reservation_messages_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_messages
    ADD CONSTRAINT reservation_messages_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id) ON DELETE CASCADE;


--
-- Name: reservations reservations_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id) ON DELETE CASCADE;


--
-- Name: restaurant_settings restaurant_settings_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.restaurant_settings
    ADD CONSTRAINT restaurant_settings_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: section_assignments section_assignments_section_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.section_assignments
    ADD CONSTRAINT section_assignments_section_id_fkey FOREIGN KEY (section_id) REFERENCES public.sections(id) ON DELETE CASCADE;


--
-- Name: section_assignments section_assignments_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.section_assignments
    ADD CONSTRAINT section_assignments_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: section_assignments section_assignments_waiter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.section_assignments
    ADD CONSTRAINT section_assignments_waiter_id_fkey FOREIGN KEY (waiter_id) REFERENCES public.waiters(id) ON DELETE CASCADE;


--
-- Name: sections sections_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sections
    ADD CONSTRAINT sections_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: server_ratings server_ratings_table_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.server_ratings
    ADD CONSTRAINT server_ratings_table_session_id_fkey FOREIGN KEY (table_session_id) REFERENCES public.table_sessions(id) ON DELETE CASCADE;


--
-- Name: server_ratings server_ratings_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.server_ratings
    ADD CONSTRAINT server_ratings_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: server_ratings server_ratings_waiter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.server_ratings
    ADD CONSTRAINT server_ratings_waiter_id_fkey FOREIGN KEY (waiter_id) REFERENCES public.waiters(id) ON DELETE SET NULL;


--
-- Name: session_experiment_assignment session_experiment_assignment_experiment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session_experiment_assignment
    ADD CONSTRAINT session_experiment_assignment_experiment_id_fkey FOREIGN KEY (experiment_id) REFERENCES public.experiments(id) ON DELETE CASCADE;


--
-- Name: session_experiment_assignment session_experiment_assignment_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session_experiment_assignment
    ADD CONSTRAINT session_experiment_assignment_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.table_sessions(id) ON DELETE CASCADE;


--
-- Name: session_item_affinity session_item_affinity_item_a_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session_item_affinity
    ADD CONSTRAINT session_item_affinity_item_a_fkey FOREIGN KEY (item_a) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: session_item_affinity session_item_affinity_item_b_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session_item_affinity
    ADD CONSTRAINT session_item_affinity_item_b_fkey FOREIGN KEY (item_b) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: session_join_requests session_join_requests_table_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session_join_requests
    ADD CONSTRAINT session_join_requests_table_session_id_fkey FOREIGN KEY (table_session_id) REFERENCES public.table_sessions(id) ON DELETE CASCADE;


--
-- Name: session_join_requests session_join_requests_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session_join_requests
    ADD CONSTRAINT session_join_requests_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: shift_closes shift_closes_closed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shift_closes
    ADD CONSTRAINT shift_closes_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES auth.users(id);


--
-- Name: shift_closes shift_closes_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shift_closes
    ADD CONSTRAINT shift_closes_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: staff_push_subscriptions staff_push_subscriptions_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_push_subscriptions
    ADD CONSTRAINT staff_push_subscriptions_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id) ON DELETE CASCADE;


--
-- Name: subcategories subcategories_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subcategories
    ADD CONSTRAINT subcategories_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;


--
-- Name: subcategories subcategories_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subcategories
    ADD CONSTRAINT subcategories_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: subcategory_affinity subcategory_affinity_sub_a_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subcategory_affinity
    ADD CONSTRAINT subcategory_affinity_sub_a_fkey FOREIGN KEY (sub_a) REFERENCES public.subcategories(id) ON DELETE CASCADE;


--
-- Name: subcategory_affinity subcategory_affinity_sub_b_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subcategory_affinity
    ADD CONSTRAINT subcategory_affinity_sub_b_fkey FOREIGN KEY (sub_b) REFERENCES public.subcategories(id) ON DELETE CASCADE;


--
-- Name: suggestion_context_stats suggestion_context_stats_recommended_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestion_context_stats
    ADD CONSTRAINT suggestion_context_stats_recommended_item_id_fkey FOREIGN KEY (recommended_item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: suggestion_conversions suggestion_conversions_decision_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestion_conversions
    ADD CONSTRAINT suggestion_conversions_decision_id_fkey FOREIGN KEY (decision_id) REFERENCES public.recommendation_decisions(id) ON DELETE SET NULL;


--
-- Name: suggestion_conversions suggestion_conversions_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestion_conversions
    ADD CONSTRAINT suggestion_conversions_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: suggestion_conversions suggestion_conversions_recommended_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestion_conversions
    ADD CONSTRAINT suggestion_conversions_recommended_item_id_fkey FOREIGN KEY (recommended_item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: suggestion_conversions suggestion_conversions_source_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestion_conversions
    ADD CONSTRAINT suggestion_conversions_source_item_id_fkey FOREIGN KEY (source_item_id) REFERENCES public.menu_items(id) ON DELETE SET NULL;


--
-- Name: suggestion_priors suggestion_priors_recommended_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestion_priors
    ADD CONSTRAINT suggestion_priors_recommended_item_id_fkey FOREIGN KEY (recommended_item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: suggestion_priors suggestion_priors_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestion_priors
    ADD CONSTRAINT suggestion_priors_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id) ON DELETE CASCADE;


--
-- Name: suggestion_stats suggestion_stats_recommended_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestion_stats
    ADD CONSTRAINT suggestion_stats_recommended_item_id_fkey FOREIGN KEY (recommended_item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: suggestion_stats suggestion_stats_source_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suggestion_stats
    ADD CONSTRAINT suggestion_stats_source_item_id_fkey FOREIGN KEY (source_item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: table_sessions table_sessions_assigned_waiter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.table_sessions
    ADD CONSTRAINT table_sessions_assigned_waiter_id_fkey FOREIGN KEY (assigned_waiter_id) REFERENCES public.waiters(id) ON DELETE SET NULL;


--
-- Name: table_sessions table_sessions_table_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.table_sessions
    ADD CONSTRAINT table_sessions_table_id_fkey FOREIGN KEY (table_id) REFERENCES public.tables(id) ON DELETE CASCADE;


--
-- Name: table_sessions table_sessions_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.table_sessions
    ADD CONSTRAINT table_sessions_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: tables tables_section_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tables
    ADD CONSTRAINT tables_section_id_fkey FOREIGN KEY (section_id) REFERENCES public.sections(id) ON DELETE SET NULL;


--
-- Name: tables tables_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tables
    ADD CONSTRAINT tables_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: user_roles user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: user_roles user_roles_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id) ON DELETE CASCADE;


--
-- Name: waiter_calls waiter_calls_acknowledged_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waiter_calls
    ADD CONSTRAINT waiter_calls_acknowledged_by_fkey FOREIGN KEY (acknowledged_by) REFERENCES auth.users(id);


--
-- Name: waiter_calls waiter_calls_resolved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waiter_calls
    ADD CONSTRAINT waiter_calls_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES auth.users(id);


--
-- Name: waiter_calls waiter_calls_table_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waiter_calls
    ADD CONSTRAINT waiter_calls_table_session_id_fkey FOREIGN KEY (table_session_id) REFERENCES public.table_sessions(id) ON DELETE CASCADE;


--
-- Name: waiter_calls waiter_calls_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waiter_calls
    ADD CONSTRAINT waiter_calls_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: waiters waiters_venue_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waiters
    ADD CONSTRAINT waiters_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venues(id);


--
-- Name: categories Admins can delete categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can delete categories" ON public.categories FOR DELETE TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: menu_items Admins can delete menu items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can delete menu items" ON public.menu_items FOR DELETE TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: subcategories Admins can delete subcategories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can delete subcategories" ON public.subcategories FOR DELETE TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: categories Admins can insert categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can insert categories" ON public.categories FOR INSERT TO authenticated WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: menu_items Admins can insert menu items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can insert menu items" ON public.menu_items FOR INSERT TO authenticated WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: subcategories Admins can insert subcategories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can insert subcategories" ON public.subcategories FOR INSERT TO authenticated WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: payment_transactions Admins can manage payment transactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage payment transactions" ON public.payment_transactions TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: user_roles Admins can manage roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage roles" ON public.user_roles TO authenticated USING ((public.is_super_admin() OR ((venue_id IS NOT NULL) AND (role <> 'admin'::public.app_role) AND public.can_admin(venue_id)))) WITH CHECK ((public.is_super_admin() OR ((venue_id IS NOT NULL) AND (role <> 'admin'::public.app_role) AND public.can_admin(venue_id))));


--
-- Name: section_assignments Admins can manage section assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage section assignments" ON public.section_assignments TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: waiters Admins can manage waiters; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage waiters" ON public.waiters TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: categories Admins can update categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can update categories" ON public.categories FOR UPDATE TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: menu_items Admins can update menu items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can update menu items" ON public.menu_items FOR UPDATE TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: subcategories Admins can update subcategories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can update subcategories" ON public.subcategories FOR UPDATE TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: user_roles Admins can view roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can view roles" ON public.user_roles FOR SELECT TO authenticated USING ((public.is_super_admin() OR ((venue_id IS NOT NULL) AND public.can_admin(venue_id))));


--
-- Name: menu_combo_options Admins manage combo options; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins manage combo options" ON public.menu_combo_options TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: menu_combo_slots Admins manage combo slots; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins manage combo slots" ON public.menu_combo_slots TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: printers Admins manage printers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins manage printers" ON public.printers TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: menu_item_recommendations Admins manage recommendations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins manage recommendations" ON public.menu_item_recommendations TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: order_refunds Admins manage refunds; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins manage refunds" ON public.order_refunds FOR SELECT TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: sections Admins manage sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins manage sections" ON public.sections TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: restaurant_settings Admins manage settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins manage settings" ON public.restaurant_settings TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: audit_log Admins read audit log; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins read audit log" ON public.audit_log FOR SELECT TO authenticated USING (((COALESCE(venue_id, public.default_venue()) = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_admin(public.current_venue()) AS can_admin)));


--
-- Name: payment_callback_events Admins read callback events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins read callback events" ON public.payment_callback_events FOR SELECT TO authenticated USING ((public.is_super_admin() OR ((venue_id IS NOT NULL) AND public.can_admin(venue_id))));


--
-- Name: reservation_alert_phones Admins remove their own alert phones; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins remove their own alert phones" ON public.reservation_alert_phones FOR DELETE TO authenticated USING ((user_id = auth.uid()));


--
-- Name: reservation_alert_phones Admins see their own alert phones; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins see their own alert phones" ON public.reservation_alert_phones FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: reservations Admins see their restaurant's reservations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins see their restaurant's reservations" ON public.reservations FOR SELECT TO authenticated USING (public.can_admin(venue_id));


--
-- Name: menu_items Anyone can view available menu items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view available menu items" ON public.menu_items FOR SELECT USING (((venue_id = ( SELECT public.menu_venue() AS menu_venue)) AND (deleted_at IS NULL)));


--
-- Name: categories Anyone can view categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view categories" ON public.categories FOR SELECT USING (((venue_id = ( SELECT public.menu_venue() AS menu_venue)) AND (deleted_at IS NULL)));


--
-- Name: menu_combo_options Anyone can view combo options; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view combo options" ON public.menu_combo_options FOR SELECT TO anon, authenticated USING ((venue_id = ( SELECT public.menu_venue() AS menu_venue)));


--
-- Name: menu_combo_slots Anyone can view combo slots; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view combo slots" ON public.menu_combo_slots FOR SELECT TO anon, authenticated USING ((venue_id = ( SELECT public.menu_venue() AS menu_venue)));


--
-- Name: sections Anyone can view sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view sections" ON public.sections FOR SELECT USING ((venue_id = ( SELECT public.current_venue() AS current_venue)));


--
-- Name: subcategories Anyone can view subcategories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view subcategories" ON public.subcategories FOR SELECT USING (((venue_id = ( SELECT public.menu_venue() AS menu_venue)) AND (deleted_at IS NULL)));


--
-- Name: venues Anyone can view venues; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view venues" ON public.venues FOR SELECT USING (true);


--
-- Name: menu_item_prep_stats Anyone reads prep stats; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone reads prep stats" ON public.menu_item_prep_stats FOR SELECT TO anon, authenticated USING (true);


--
-- Name: session_item_affinity Anyone reads session affinity; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone reads session affinity" ON public.session_item_affinity FOR SELECT TO anon, authenticated USING (true);


--
-- Name: staff_push_subscriptions Staff add their own push subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff add their own push subscriptions" ON public.staff_push_subscriptions FOR INSERT TO authenticated WITH CHECK (((user_id = auth.uid()) AND public.can_staff(venue_id)));


--
-- Name: bill_requests Staff can manage bill requests; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can manage bill requests" ON public.bill_requests TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: session_join_requests Staff can manage join requests; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can manage join requests" ON public.session_join_requests TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: order_items Staff can manage order items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can manage order items" ON public.order_items TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: orders Staff can manage orders; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can manage orders" ON public.orders TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: table_sessions Staff can manage table sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can manage table sessions" ON public.table_sessions TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: tables Staff can manage tables; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can manage tables" ON public.tables TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: order_ticket_events Staff can manage ticket events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can manage ticket events" ON public.order_ticket_events TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: waiter_calls Staff can manage waiter calls; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can manage waiter calls" ON public.waiter_calls TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff))) WITH CHECK (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: ratings Staff can view ratings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can view ratings" ON public.ratings FOR SELECT TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: section_assignments Staff can view section assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can view section assignments" ON public.section_assignments FOR SELECT TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: server_ratings Staff can view server ratings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can view server ratings" ON public.server_ratings FOR SELECT TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: restaurant_settings Staff can view settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can view settings" ON public.restaurant_settings FOR SELECT TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: waiters Staff can view waiters; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can view waiters" ON public.waiters FOR SELECT TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: menu_item_affinity Staff read affinity; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read affinity" ON public.menu_item_affinity FOR SELECT TO authenticated USING (((item_a IN ( SELECT public.venue_menu_item_ids(( SELECT public.current_venue() AS current_venue)) AS venue_menu_item_ids)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: analytics_events Staff read analytics; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read analytics" ON public.analytics_events FOR SELECT TO authenticated USING (((COALESCE(venue_id, public.default_venue()) = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: session_experiment_assignment Staff read assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read assignments" ON public.session_experiment_assignment FOR SELECT TO authenticated USING (((session_id IN ( SELECT s.id
   FROM public.table_sessions s
  WHERE (s.venue_id = ( SELECT public.current_venue() AS current_venue)))) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: menu_item_availability_log Staff read availability history; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read availability history" ON public.menu_item_availability_log FOR SELECT TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: recommendation_decisions Staff read decisions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read decisions" ON public.recommendation_decisions FOR SELECT TO authenticated USING ((((session_id IN ( SELECT s.id
   FROM public.table_sessions s
  WHERE (s.venue_id = ( SELECT public.current_venue() AS current_venue)))) OR ((session_id IS NULL) AND (chosen_item_id IN ( SELECT public.venue_menu_item_ids(( SELECT public.current_venue() AS current_venue)) AS venue_menu_item_ids)))) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: experiments Staff read experiments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read experiments" ON public.experiments FOR SELECT TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: recommendation_impressions Staff read impressions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read impressions" ON public.recommendation_impressions FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.recommendation_decisions d
  WHERE (d.id = recommendation_impressions.decision_id))));


--
-- Name: reco_learned_visits Staff read learned visits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read learned visits" ON public.reco_learned_visits FOR SELECT TO authenticated USING (public.is_staff_member());


--
-- Name: maintenance_runs Staff read maintenance; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read maintenance" ON public.maintenance_runs FOR SELECT TO authenticated USING (public.is_staff_member());


--
-- Name: reco_clash Staff read reco clash; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read reco clash" ON public.reco_clash FOR SELECT TO authenticated USING (public.is_staff_member());


--
-- Name: reco_fit Staff read reco fit; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read reco fit" ON public.reco_fit FOR SELECT TO authenticated USING (public.is_staff_member());


--
-- Name: reco_learning Staff read reco learning; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read reco learning" ON public.reco_learning FOR SELECT TO authenticated USING (public.can_staff(venue_id));


--
-- Name: menu_item_recommendations Staff read recommendations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read recommendations" ON public.menu_item_recommendations FOR SELECT TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: subcategory_affinity Staff read section affinity; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read section affinity" ON public.subcategory_affinity FOR SELECT TO authenticated USING (public.is_staff_member());


--
-- Name: item_section_share Staff read section share; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read section share" ON public.item_section_share FOR SELECT TO authenticated USING (public.is_staff_member());


--
-- Name: shift_closes Staff read shift closes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read shift closes" ON public.shift_closes FOR SELECT TO authenticated USING (((venue_id = ( SELECT public.current_venue() AS current_venue)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: suggestion_context_stats Staff read suggestion context stats; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read suggestion context stats" ON public.suggestion_context_stats FOR SELECT TO authenticated USING (public.is_staff_member());


--
-- Name: suggestion_conversions Staff read suggestion conversions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read suggestion conversions" ON public.suggestion_conversions FOR SELECT TO authenticated USING (((recommended_item_id IN ( SELECT public.venue_menu_item_ids(( SELECT public.current_venue() AS current_venue)) AS venue_menu_item_ids)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: suggestion_priors Staff read suggestion priors; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read suggestion priors" ON public.suggestion_priors FOR SELECT TO authenticated USING (public.can_staff(venue_id));


--
-- Name: suggestion_stats Staff read suggestion stats; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff read suggestion stats" ON public.suggestion_stats FOR SELECT TO authenticated USING (((recommended_item_id IN ( SELECT public.venue_menu_item_ids(( SELECT public.current_venue() AS current_venue)) AS venue_menu_item_ids)) AND ( SELECT public.can_staff(public.current_venue()) AS can_staff)));


--
-- Name: staff_push_subscriptions Staff remove their own push subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff remove their own push subscriptions" ON public.staff_push_subscriptions FOR DELETE TO authenticated USING ((user_id = auth.uid()));


--
-- Name: categories Staff see deleted categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff see deleted categories" ON public.categories FOR SELECT TO authenticated USING (((deleted_at IS NOT NULL) AND (venue_id = ( SELECT public.menu_venue() AS menu_venue)) AND ( SELECT public.menu_deleted_asked() AS menu_deleted_asked) AND public.can_staff(venue_id)));


--
-- Name: menu_items Staff see deleted menu items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff see deleted menu items" ON public.menu_items FOR SELECT TO authenticated USING (((deleted_at IS NOT NULL) AND (venue_id = ( SELECT public.menu_venue() AS menu_venue)) AND ( SELECT public.menu_deleted_asked() AS menu_deleted_asked) AND public.can_staff(venue_id)));


--
-- Name: subcategories Staff see deleted subcategories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff see deleted subcategories" ON public.subcategories FOR SELECT TO authenticated USING (((deleted_at IS NOT NULL) AND (venue_id = ( SELECT public.menu_venue() AS menu_venue)) AND ( SELECT public.menu_deleted_asked() AS menu_deleted_asked) AND public.can_staff(venue_id)));


--
-- Name: staff_push_subscriptions Staff see their own push subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff see their own push subscriptions" ON public.staff_push_subscriptions FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: staff_push_subscriptions Staff update their own push subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff update their own push subscriptions" ON public.staff_push_subscriptions FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK (((user_id = auth.uid()) AND public.can_staff(venue_id)));


--
-- Name: venues Super admins manage venues; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Super admins manage venues" ON public.venues TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());


--
-- Name: guest_profiles The owner reads guest profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "The owner reads guest profiles" ON public.guest_profiles FOR SELECT TO authenticated USING (public.is_super_admin());


--
-- Name: user_roles Users read their own roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users read their own roles" ON public.user_roles FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: analytics_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

--
-- Name: bill_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bill_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

--
-- Name: experiments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.experiments ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: item_section_share; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.item_section_share ENABLE ROW LEVEL SECURITY;

--
-- Name: maintenance_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.maintenance_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_combo_options; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_combo_options ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_combo_slots; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_combo_slots ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_item_affinity; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_item_affinity ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_item_availability_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_item_availability_log ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_item_prep_stats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_item_prep_stats ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_item_recommendations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_item_recommendations ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_machine_translations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_machine_translations ENABLE ROW LEVEL SECURITY;

--
-- Name: order_code_counters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_code_counters ENABLE ROW LEVEL SECURITY;

--
-- Name: order_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

--
-- Name: order_refunds; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_refunds ENABLE ROW LEVEL SECURITY;

--
-- Name: order_ticket_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_ticket_events ENABLE ROW LEVEL SECURITY;

--
-- Name: orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_callback_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_callback_events ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

--
-- Name: printers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.printers ENABLE ROW LEVEL SECURITY;

--
-- Name: ratings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ratings ENABLE ROW LEVEL SECURITY;

--
-- Name: reco_clash; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reco_clash ENABLE ROW LEVEL SECURITY;

--
-- Name: reco_fit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reco_fit ENABLE ROW LEVEL SECURITY;

--
-- Name: reco_learned_visits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reco_learned_visits ENABLE ROW LEVEL SECURITY;

--
-- Name: reco_learning; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reco_learning ENABLE ROW LEVEL SECURITY;

--
-- Name: recommendation_decisions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.recommendation_decisions ENABLE ROW LEVEL SECURITY;

--
-- Name: recommendation_impressions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.recommendation_impressions ENABLE ROW LEVEL SECURITY;

--
-- Name: reservation_alert_phones; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reservation_alert_phones ENABLE ROW LEVEL SECURITY;

--
-- Name: reservation_messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reservation_messages ENABLE ROW LEVEL SECURITY;

--
-- Name: reservation_messages reservation_messages_admin_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY reservation_messages_admin_read ON public.reservation_messages FOR SELECT TO authenticated USING (public.can_admin(venue_id));


--
-- Name: reservations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;

--
-- Name: restaurant_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.restaurant_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: section_assignments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.section_assignments ENABLE ROW LEVEL SECURITY;

--
-- Name: sections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sections ENABLE ROW LEVEL SECURITY;

--
-- Name: server_ratings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.server_ratings ENABLE ROW LEVEL SECURITY;

--
-- Name: session_experiment_assignment; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.session_experiment_assignment ENABLE ROW LEVEL SECURITY;

--
-- Name: session_item_affinity; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.session_item_affinity ENABLE ROW LEVEL SECURITY;

--
-- Name: session_join_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.session_join_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: shift_closes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.shift_closes ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_push_sent; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_push_sent ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_push_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_push_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: subcategories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.subcategories ENABLE ROW LEVEL SECURITY;

--
-- Name: subcategory_affinity; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.subcategory_affinity ENABLE ROW LEVEL SECURITY;

--
-- Name: suggestion_context_stats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.suggestion_context_stats ENABLE ROW LEVEL SECURITY;

--
-- Name: suggestion_conversions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.suggestion_conversions ENABLE ROW LEVEL SECURITY;

--
-- Name: suggestion_priors; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.suggestion_priors ENABLE ROW LEVEL SECURITY;

--
-- Name: suggestion_stats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.suggestion_stats ENABLE ROW LEVEL SECURITY;

--
-- Name: table_sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.table_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: tables; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tables ENABLE ROW LEVEL SECURITY;

--
-- Name: user_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

--
-- Name: venues; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.venues ENABLE ROW LEVEL SECURITY;

--
-- Name: waiter_calls; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.waiter_calls ENABLE ROW LEVEL SECURITY;

--
-- Name: waiters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.waiters ENABLE ROW LEVEL SECURITY;

--
-- A Supabase project grants its API roles everything on new objects in
-- `public` (default privileges). The grants below are the complete list, so
-- every object starts from none for those roles first.
--

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated, service_role;


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION acceptance_for_ranking(_item_id uuid, _placement text, _source_item_id uuid, _daypart text, _seed text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.acceptance_for_ranking(_item_id uuid, _placement text, _source_item_id uuid, _daypart text, _seed text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.acceptance_for_ranking(_item_id uuid, _placement text, _source_item_id uuid, _daypart text, _seed text) TO authenticated;
GRANT ALL ON FUNCTION public.acceptance_for_ranking(_item_id uuid, _placement text, _source_item_id uuid, _daypart text, _seed text) TO service_role;


--
-- Name: FUNCTION acceptance_retired(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric, _min_acceptance numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.acceptance_retired(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric, _min_acceptance numeric) TO anon;
GRANT ALL ON FUNCTION public.acceptance_retired(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric, _min_acceptance numeric) TO authenticated;
GRANT ALL ON FUNCTION public.acceptance_retired(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric, _min_acceptance numeric) TO service_role;


--
-- Name: FUNCTION acceptance_upper95(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.acceptance_upper95(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric) TO anon;
GRANT ALL ON FUNCTION public.acceptance_upper95(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric) TO authenticated;
GRANT ALL ON FUNCTION public.acceptance_upper95(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric) TO service_role;


--
-- Name: FUNCTION admin_delete_menu_entry(_kind text, _id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_delete_menu_entry(_kind text, _id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_delete_menu_entry(_kind text, _id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.admin_delete_menu_entry(_kind text, _id uuid) TO service_role;


--
-- Name: FUNCTION admin_restore_menu_entry(_kind text, _id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_restore_menu_entry(_kind text, _id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_restore_menu_entry(_kind text, _id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.admin_restore_menu_entry(_kind text, _id uuid) TO service_role;


--
-- Name: FUNCTION admin_save_combo(_combo_item_id uuid, _slots jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_save_combo(_combo_item_id uuid, _slots jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_save_combo(_combo_item_id uuid, _slots jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.admin_save_combo(_combo_item_id uuid, _slots jsonb) TO service_role;


--
-- Name: FUNCTION admin_set_waiter_pin(_waiter_id uuid, _pin text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_set_waiter_pin(_waiter_id uuid, _pin text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_set_waiter_pin(_waiter_id uuid, _pin text) TO authenticated;
GRANT ALL ON FUNCTION public.admin_set_waiter_pin(_waiter_id uuid, _pin text) TO service_role;


--
-- Name: FUNCTION after_meal_moment(_session_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.after_meal_moment(_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.after_meal_moment(_session_id uuid) TO anon;
GRANT ALL ON FUNCTION public.after_meal_moment(_session_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.after_meal_moment(_session_id uuid) TO service_role;


--
-- Name: FUNCTION analytics_event_allowed(_event text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.analytics_event_allowed(_event text) TO anon;
GRANT ALL ON FUNCTION public.analytics_event_allowed(_event text) TO authenticated;
GRANT ALL ON FUNCTION public.analytics_event_allowed(_event text) TO service_role;


--
-- Name: FUNCTION analytics_item_days(_from date, _to date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.analytics_item_days(_from date, _to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.analytics_item_days(_from date, _to date) TO authenticated;
GRANT ALL ON FUNCTION public.analytics_item_days(_from date, _to date) TO service_role;


--
-- Name: FUNCTION analytics_timestamptz(_value text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.analytics_timestamptz(_value text) TO anon;
GRANT ALL ON FUNCTION public.analytics_timestamptz(_value text) TO authenticated;
GRANT ALL ON FUNCTION public.analytics_timestamptz(_value text) TO service_role;


--
-- Name: FUNCTION analytics_trading_days(_from date, _to date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.analytics_trading_days(_from date, _to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.analytics_trading_days(_from date, _to date) TO authenticated;
GRANT ALL ON FUNCTION public.analytics_trading_days(_from date, _to date) TO service_role;


--
-- Name: FUNCTION analytics_uuid(_value text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.analytics_uuid(_value text) TO anon;
GRANT ALL ON FUNCTION public.analytics_uuid(_value text) TO authenticated;
GRANT ALL ON FUNCTION public.analytics_uuid(_value text) TO service_role;


--
-- Name: FUNCTION analytics_window_start(_days integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.analytics_window_start(_days integer) TO anon;
GRANT ALL ON FUNCTION public.analytics_window_start(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.analytics_window_start(_days integer) TO service_role;


--
-- Name: FUNCTION ancova_interval(_n_a bigint, _mean_y_a numeric, _mean_x_a numeric, _var_y_a numeric, _var_x_a numeric, _cov_a numeric, _n_b bigint, _mean_y_b numeric, _mean_x_b numeric, _var_y_b numeric, _var_x_b numeric, _cov_b numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.ancova_interval(_n_a bigint, _mean_y_a numeric, _mean_x_a numeric, _var_y_a numeric, _var_x_a numeric, _cov_a numeric, _n_b bigint, _mean_y_b numeric, _mean_x_b numeric, _var_y_b numeric, _var_x_b numeric, _cov_b numeric) TO anon;
GRANT ALL ON FUNCTION public.ancova_interval(_n_a bigint, _mean_y_a numeric, _mean_x_a numeric, _var_y_a numeric, _var_x_a numeric, _cov_a numeric, _n_b bigint, _mean_y_b numeric, _mean_x_b numeric, _var_y_b numeric, _var_x_b numeric, _cov_b numeric) TO authenticated;
GRANT ALL ON FUNCTION public.ancova_interval(_n_a bigint, _mean_y_a numeric, _mean_x_a numeric, _var_y_a numeric, _var_x_a numeric, _cov_a numeric, _n_b bigint, _mean_y_b numeric, _mean_x_b numeric, _var_y_b numeric, _var_x_b numeric, _cov_b numeric) TO service_role;


--
-- Name: FUNCTION app_impact_summary(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.app_impact_summary(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.app_impact_summary(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.app_impact_summary(_days integer) TO service_role;


--
-- Name: FUNCTION current_venue(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.current_venue() FROM PUBLIC;
GRANT ALL ON FUNCTION public.current_venue() TO anon;
GRANT ALL ON FUNCTION public.current_venue() TO authenticated;
GRANT ALL ON FUNCTION public.current_venue() TO service_role;


--
-- Name: TABLE table_sessions; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.table_sessions TO anon;
GRANT ALL ON TABLE public.table_sessions TO authenticated;
GRANT ALL ON TABLE public.table_sessions TO service_role;


--
-- Name: FUNCTION assert_guest_session(_session_id uuid, _session_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.assert_guest_session(_session_id uuid, _session_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.assert_guest_session(_session_id uuid, _session_token text) TO service_role;


--
-- Name: FUNCTION assign_new_session(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.assign_new_session() TO anon;
GRANT ALL ON FUNCTION public.assign_new_session() TO authenticated;
GRANT ALL ON FUNCTION public.assign_new_session() TO service_role;


--
-- Name: FUNCTION assign_session_to_experiment(_session_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.assign_session_to_experiment(_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.assign_session_to_experiment(_session_id uuid) TO anon;
GRANT ALL ON FUNCTION public.assign_session_to_experiment(_session_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.assign_session_to_experiment(_session_id uuid) TO service_role;


--
-- Name: FUNCTION assign_session_waiter(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.assign_session_waiter() TO anon;
GRANT ALL ON FUNCTION public.assign_session_waiter() TO authenticated;
GRANT ALL ON FUNCTION public.assign_session_waiter() TO service_role;


--
-- Name: FUNCTION bandit_readiness(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bandit_readiness() FROM PUBLIC;
GRANT ALL ON FUNCTION public.bandit_readiness() TO authenticated;
GRANT ALL ON FUNCTION public.bandit_readiness() TO service_role;


--
-- Name: FUNCTION basket_weight(_at timestamp with time zone, _now timestamp with time zone, _half_life_days numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.basket_weight(_at timestamp with time zone, _now timestamp with time zone, _half_life_days numeric) TO anon;
GRANT ALL ON FUNCTION public.basket_weight(_at timestamp with time zone, _now timestamp with time zone, _half_life_days numeric) TO authenticated;
GRANT ALL ON FUNCTION public.basket_weight(_at timestamp with time zone, _now timestamp with time zone, _half_life_days numeric) TO service_role;


--
-- Name: FUNCTION business_day(_at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.business_day(_at timestamp with time zone) TO anon;
GRANT ALL ON FUNCTION public.business_day(_at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.business_day(_at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION business_day_range(_day date); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.business_day_range(_day date) TO anon;
GRANT ALL ON FUNCTION public.business_day_range(_day date) TO authenticated;
GRANT ALL ON FUNCTION public.business_day_range(_day date) TO service_role;


--
-- Name: FUNCTION can_admin(_venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_admin(_venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_admin(_venue uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_admin(_venue uuid) TO service_role;


--
-- Name: FUNCTION can_manage_menu_image(_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_manage_menu_image(_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_manage_menu_image(_name text) TO authenticated;
GRANT ALL ON FUNCTION public.can_manage_menu_image(_name text) TO service_role;


--
-- Name: FUNCTION can_staff(_venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_staff(_venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_staff(_venue uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_staff(_venue uuid) TO service_role;


--
-- Name: FUNCTION cancel_order(_order_id uuid, _reason text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cancel_order(_order_id uuid, _reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cancel_order(_order_id uuid, _reason text) TO authenticated;
GRANT ALL ON FUNCTION public.cancel_order(_order_id uuid, _reason text) TO service_role;


--
-- Name: FUNCTION cart_diet(_cart_item_ids uuid[]); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cart_diet(_cart_item_ids uuid[]) TO anon;
GRANT ALL ON FUNCTION public.cart_diet(_cart_item_ids uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.cart_diet(_cart_item_ids uuid[]) TO service_role;


--
-- Name: FUNCTION cart_has_drink(_cart_item_ids uuid[]); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cart_has_drink(_cart_item_ids uuid[]) TO anon;
GRANT ALL ON FUNCTION public.cart_has_drink(_cart_item_ids uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.cart_has_drink(_cart_item_ids uuid[]) TO service_role;


--
-- Name: FUNCTION claim_ticket_print(_order_id uuid, _device_id text, _ticket_type text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.claim_ticket_print(_order_id uuid, _device_id text, _ticket_type text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_ticket_print(_order_id uuid, _device_id text, _ticket_type text) TO authenticated;
GRANT ALL ON FUNCTION public.claim_ticket_print(_order_id uuid, _device_id text, _ticket_type text) TO service_role;


--
-- Name: FUNCTION close_settled_sessions(_venue uuid, _idle_only boolean, _reason text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.close_settled_sessions(_venue uuid, _idle_only boolean, _reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.close_settled_sessions(_venue uuid, _idle_only boolean, _reason text) TO service_role;


--
-- Name: FUNCTION close_shift(_day date, _counted_cash numeric, _counted_terminal numeric, _terminal_batch_reference text, _notes text, _acknowledge_issues boolean, _venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.close_shift(_day date, _counted_cash numeric, _counted_terminal numeric, _terminal_batch_reference text, _notes text, _acknowledge_issues boolean, _venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.close_shift(_day date, _counted_cash numeric, _counted_terminal numeric, _terminal_batch_reference text, _notes text, _acknowledge_issues boolean, _venue uuid) TO authenticated;
GRANT ALL ON FUNCTION public.close_shift(_day date, _counted_cash numeric, _counted_terminal numeric, _terminal_batch_reference text, _notes text, _acknowledge_issues boolean, _venue uuid) TO service_role;


--
-- Name: FUNCTION close_stale_orders(_hours integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.close_stale_orders(_hours integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.close_stale_orders(_hours integer) TO authenticated;
GRANT ALL ON FUNCTION public.close_stale_orders(_hours integer) TO service_role;


--
-- Name: FUNCTION close_stale_sessions(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.close_stale_sessions() FROM PUBLIC;
GRANT ALL ON FUNCTION public.close_stale_sessions() TO authenticated;
GRANT ALL ON FUNCTION public.close_stale_sessions() TO service_role;


--
-- Name: FUNCTION close_tables_overnight(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.close_tables_overnight() FROM PUBLIC;
GRANT ALL ON FUNCTION public.close_tables_overnight() TO service_role;


--
-- Name: TABLE order_ticket_events; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.order_ticket_events TO anon;
GRANT ALL ON TABLE public.order_ticket_events TO authenticated;
GRANT ALL ON TABLE public.order_ticket_events TO service_role;


--
-- Name: FUNCTION cloud_print_candidates(_types text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cloud_print_candidates(_types text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cloud_print_candidates(_types text[]) TO service_role;


--
-- Name: FUNCTION cloud_print_claim(_token text, _ticket_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cloud_print_claim(_token text, _ticket_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cloud_print_claim(_token text, _ticket_id uuid) TO service_role;


--
-- Name: FUNCTION cloud_print_report(_token text, _ticket_id uuid, _ok boolean, _error text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cloud_print_report(_token text, _ticket_id uuid, _ok boolean, _error text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cloud_print_report(_token text, _ticket_id uuid, _ok boolean, _error text) TO service_role;


--
-- Name: FUNCTION cloud_printer_checkin(_token text, _protocol text, _mac text, _status text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cloud_printer_checkin(_token text, _protocol text, _mac text, _status text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cloud_printer_checkin(_token text, _protocol text, _mac text, _status text) TO service_role;


--
-- Name: FUNCTION cloud_printer_test_done(_token text, _ok boolean, _error text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cloud_printer_test_done(_token text, _ok boolean, _error text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cloud_printer_test_done(_token text, _ok boolean, _error text) TO service_role;


--
-- Name: FUNCTION covers_summary(_day date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.covers_summary(_day date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.covers_summary(_day date) TO authenticated;
GRANT ALL ON FUNCTION public.covers_summary(_day date) TO service_role;


--
-- Name: FUNCTION daily_anomalies(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.daily_anomalies() FROM PUBLIC;
GRANT ALL ON FUNCTION public.daily_anomalies() TO authenticated;
GRANT ALL ON FUNCTION public.daily_anomalies() TO service_role;


--
-- Name: FUNCTION day_reconciliation(_day date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.day_reconciliation(_day date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.day_reconciliation(_day date) TO authenticated;
GRANT ALL ON FUNCTION public.day_reconciliation(_day date) TO service_role;


--
-- Name: FUNCTION daypart_acceptance(_item_id uuid, _placement text, _source_item_id uuid, _daypart text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.daypart_acceptance(_item_id uuid, _placement text, _source_item_id uuid, _daypart text) TO anon;
GRANT ALL ON FUNCTION public.daypart_acceptance(_item_id uuid, _placement text, _source_item_id uuid, _daypart text) TO authenticated;
GRANT ALL ON FUNCTION public.daypart_acceptance(_item_id uuid, _placement text, _source_item_id uuid, _daypart text) TO service_role;


--
-- Name: FUNCTION daypart_of(_at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.daypart_of(_at timestamp with time zone) TO anon;
GRANT ALL ON FUNCTION public.daypart_of(_at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.daypart_of(_at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION decision_performance(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.decision_performance(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.decision_performance(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.decision_performance(_days integer) TO service_role;


--
-- Name: FUNCTION default_cost_share(_role public.meal_role); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.default_cost_share(_role public.meal_role) FROM PUBLIC;
GRANT ALL ON FUNCTION public.default_cost_share(_role public.meal_role) TO authenticated;
GRANT ALL ON FUNCTION public.default_cost_share(_role public.meal_role) TO service_role;


--
-- Name: FUNCTION default_staff_venue(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.default_staff_venue() FROM PUBLIC;
GRANT ALL ON FUNCTION public.default_staff_venue() TO service_role;


--
-- Name: FUNCTION default_venue(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.default_venue() TO anon;
GRANT ALL ON FUNCTION public.default_venue() TO authenticated;
GRANT ALL ON FUNCTION public.default_venue() TO service_role;


--
-- Name: FUNCTION eb_lower05(_n numeric, _e numeric, _alpha numeric, _beta numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.eb_lower05(_n numeric, _e numeric, _alpha numeric, _beta numeric) TO anon;
GRANT ALL ON FUNCTION public.eb_lower05(_n numeric, _e numeric, _alpha numeric, _beta numeric) TO authenticated;
GRANT ALL ON FUNCTION public.eb_lower05(_n numeric, _e numeric, _alpha numeric, _beta numeric) TO service_role;


--
-- Name: FUNCTION eb_posterior_mean(_n numeric, _e numeric, _alpha numeric, _beta numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.eb_posterior_mean(_n numeric, _e numeric, _alpha numeric, _beta numeric) TO anon;
GRANT ALL ON FUNCTION public.eb_posterior_mean(_n numeric, _e numeric, _alpha numeric, _beta numeric) TO authenticated;
GRANT ALL ON FUNCTION public.eb_posterior_mean(_n numeric, _e numeric, _alpha numeric, _beta numeric) TO service_role;


--
-- Name: FUNCTION enforce_bill_request_limits(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_bill_request_limits() TO anon;
GRANT ALL ON FUNCTION public.enforce_bill_request_limits() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_bill_request_limits() TO service_role;


--
-- Name: FUNCTION enforce_join_request_limits(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_join_request_limits() TO anon;
GRANT ALL ON FUNCTION public.enforce_join_request_limits() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_join_request_limits() TO service_role;


--
-- Name: FUNCTION enforce_order_integrity(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_order_integrity() TO anon;
GRANT ALL ON FUNCTION public.enforce_order_integrity() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_order_integrity() TO service_role;


--
-- Name: FUNCTION enforce_order_item_integrity(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_order_item_integrity() TO anon;
GRANT ALL ON FUNCTION public.enforce_order_item_integrity() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_order_item_integrity() TO service_role;


--
-- Name: FUNCTION enforce_order_limits(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_order_limits() TO anon;
GRANT ALL ON FUNCTION public.enforce_order_limits() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_order_limits() TO service_role;


--
-- Name: FUNCTION enforce_settings_integrity(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_settings_integrity() TO anon;
GRANT ALL ON FUNCTION public.enforce_settings_integrity() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_settings_integrity() TO service_role;


--
-- Name: FUNCTION enforce_waiter_call_limits(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.enforce_waiter_call_limits() TO anon;
GRANT ALL ON FUNCTION public.enforce_waiter_call_limits() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_waiter_call_limits() TO service_role;


--
-- Name: FUNCTION enqueue_order_ticket(_order_id uuid, _ticket_type text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enqueue_order_ticket(_order_id uuid, _ticket_type text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enqueue_order_ticket(_order_id uuid, _ticket_type text) TO authenticated;
GRANT ALL ON FUNCTION public.enqueue_order_ticket(_order_id uuid, _ticket_type text) TO service_role;


--
-- Name: FUNCTION enqueue_station_tickets(_order_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enqueue_station_tickets(_order_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enqueue_station_tickets(_order_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.enqueue_station_tickets(_order_id uuid) TO service_role;


--
-- Name: FUNCTION experiment_power(_experiment_id uuid, _mde_pct numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.experiment_power(_experiment_id uuid, _mde_pct numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.experiment_power(_experiment_id uuid, _mde_pct numeric) TO authenticated;
GRANT ALL ON FUNCTION public.experiment_power(_experiment_id uuid, _mde_pct numeric) TO service_role;


--
-- Name: FUNCTION experiment_srm(_experiment_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.experiment_srm(_experiment_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.experiment_srm(_experiment_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.experiment_srm(_experiment_id uuid) TO service_role;


--
-- Name: FUNCTION food_cost_coverage(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.food_cost_coverage() FROM PUBLIC;
GRANT ALL ON FUNCTION public.food_cost_coverage() TO authenticated;
GRANT ALL ON FUNCTION public.food_cost_coverage() TO service_role;


--
-- Name: FUNCTION freeze_assignment(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.freeze_assignment() TO anon;
GRANT ALL ON FUNCTION public.freeze_assignment() TO authenticated;
GRANT ALL ON FUNCTION public.freeze_assignment() TO service_role;


--
-- Name: FUNCTION freeze_reco_holdout(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.freeze_reco_holdout() TO anon;
GRANT ALL ON FUNCTION public.freeze_reco_holdout() TO authenticated;
GRANT ALL ON FUNCTION public.freeze_reco_holdout() TO service_role;


--
-- Name: FUNCTION freeze_venue(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.freeze_venue() FROM PUBLIC;
GRANT ALL ON FUNCTION public.freeze_venue() TO service_role;


--
-- Name: FUNCTION funnel_summary(_from date, _to date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.funnel_summary(_from date, _to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.funnel_summary(_from date, _to date) TO authenticated;
GRANT ALL ON FUNCTION public.funnel_summary(_from date, _to date) TO service_role;


--
-- Name: FUNCTION get_popular_items(_limit integer, _days integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_popular_items(_limit integer, _days integer) TO anon;
GRANT ALL ON FUNCTION public.get_popular_items(_limit integer, _days integer) TO authenticated;
GRANT ALL ON FUNCTION public.get_popular_items(_limit integer, _days integer) TO service_role;


--
-- Name: FUNCTION get_waiter_id(_user_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_waiter_id(_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_waiter_id(_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.get_waiter_id(_user_id uuid) TO service_role;


--
-- Name: FUNCTION guard_held_order(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.guard_held_order() TO anon;
GRANT ALL ON FUNCTION public.guard_held_order() TO authenticated;
GRANT ALL ON FUNCTION public.guard_held_order() TO service_role;


--
-- Name: FUNCTION guard_order_item_promotion(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.guard_order_item_promotion() TO anon;
GRANT ALL ON FUNCTION public.guard_order_item_promotion() TO authenticated;
GRANT ALL ON FUNCTION public.guard_order_item_promotion() TO service_role;


--
-- Name: FUNCTION guard_same_venue(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guard_same_venue() FROM PUBLIC;
GRANT ALL ON FUNCTION public.guard_same_venue() TO service_role;


--
-- Name: FUNCTION guard_venue_access(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guard_venue_access() FROM PUBLIC;
GRANT ALL ON FUNCTION public.guard_venue_access() TO service_role;


--
-- Name: FUNCTION guest_auto_approve_join_request(_table_number integer, _qr_token text, _session_id uuid, _request_id uuid, _client_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_auto_approve_join_request(_table_number integer, _qr_token text, _session_id uuid, _request_id uuid, _client_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_auto_approve_join_request(_table_number integer, _qr_token text, _session_id uuid, _request_id uuid, _client_id text) TO anon;
GRANT ALL ON FUNCTION public.guest_auto_approve_join_request(_table_number integer, _qr_token text, _session_id uuid, _request_id uuid, _client_id text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_auto_approve_join_request(_table_number integer, _qr_token text, _session_id uuid, _request_id uuid, _client_id text) TO service_role;


--
-- Name: FUNCTION guest_call_waiter(_session_id uuid, _session_token text, _reason text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_call_waiter(_session_id uuid, _session_token text, _reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_call_waiter(_session_id uuid, _session_token text, _reason text) TO anon;
GRANT ALL ON FUNCTION public.guest_call_waiter(_session_id uuid, _session_token text, _reason text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_call_waiter(_session_id uuid, _session_token text, _reason text) TO service_role;


--
-- Name: FUNCTION guest_cancel_reservation(_id uuid, _token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_cancel_reservation(_id uuid, _token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_cancel_reservation(_id uuid, _token text) TO anon;
GRANT ALL ON FUNCTION public.guest_cancel_reservation(_id uuid, _token text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_cancel_reservation(_id uuid, _token text) TO service_role;


--
-- Name: FUNCTION guest_check_venue_token(_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_check_venue_token(_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_check_venue_token(_token text) TO anon;
GRANT ALL ON FUNCTION public.guest_check_venue_token(_token text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_check_venue_token(_token text) TO service_role;


--
-- Name: FUNCTION guest_forget_me(_client_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_forget_me(_client_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_forget_me(_client_id text) TO anon;
GRANT ALL ON FUNCTION public.guest_forget_me(_client_id text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_forget_me(_client_id text) TO service_role;


--
-- Name: FUNCTION guest_get_combos(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_get_combos() FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_get_combos() TO anon;
GRANT ALL ON FUNCTION public.guest_get_combos() TO authenticated;
GRANT ALL ON FUNCTION public.guest_get_combos() TO service_role;


--
-- Name: FUNCTION guest_get_join_request(_session_id uuid, _request_id uuid, _client_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_get_join_request(_session_id uuid, _request_id uuid, _client_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_get_join_request(_session_id uuid, _request_id uuid, _client_id text) TO anon;
GRANT ALL ON FUNCTION public.guest_get_join_request(_session_id uuid, _request_id uuid, _client_id text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_get_join_request(_session_id uuid, _request_id uuid, _client_id text) TO service_role;


--
-- Name: FUNCTION guest_get_order_payment(_session_id uuid, _session_token text, _order_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_get_order_payment(_session_id uuid, _session_token text, _order_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_get_order_payment(_session_id uuid, _session_token text, _order_id uuid) TO anon;
GRANT ALL ON FUNCTION public.guest_get_order_payment(_session_id uuid, _session_token text, _order_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.guest_get_order_payment(_session_id uuid, _session_token text, _order_id uuid) TO service_role;


--
-- Name: FUNCTION guest_get_recommendations(_session_id uuid, _session_token text, _cart_item_ids uuid[], _placement text, _language text, _limit integer, _exclude_allergens text[], _require_tags text[], _exclude_item_ids uuid[], _cart_quantities integer[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_get_recommendations(_session_id uuid, _session_token text, _cart_item_ids uuid[], _placement text, _language text, _limit integer, _exclude_allergens text[], _require_tags text[], _exclude_item_ids uuid[], _cart_quantities integer[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_get_recommendations(_session_id uuid, _session_token text, _cart_item_ids uuid[], _placement text, _language text, _limit integer, _exclude_allergens text[], _require_tags text[], _exclude_item_ids uuid[], _cart_quantities integer[]) TO anon;
GRANT ALL ON FUNCTION public.guest_get_recommendations(_session_id uuid, _session_token text, _cart_item_ids uuid[], _placement text, _language text, _limit integer, _exclude_allergens text[], _require_tags text[], _exclude_item_ids uuid[], _cart_quantities integer[]) TO authenticated;
GRANT ALL ON FUNCTION public.guest_get_recommendations(_session_id uuid, _session_token text, _cart_item_ids uuid[], _placement text, _language text, _limit integer, _exclude_allergens text[], _require_tags text[], _exclude_item_ids uuid[], _cart_quantities integer[]) TO service_role;


--
-- Name: FUNCTION guest_get_service_status(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_get_service_status() FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_get_service_status() TO anon;
GRANT ALL ON FUNCTION public.guest_get_service_status() TO authenticated;
GRANT ALL ON FUNCTION public.guest_get_service_status() TO service_role;


--
-- Name: FUNCTION guest_get_substitutes(_item_id uuid, _limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_get_substitutes(_item_id uuid, _limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_get_substitutes(_item_id uuid, _limit integer) TO anon;
GRANT ALL ON FUNCTION public.guest_get_substitutes(_item_id uuid, _limit integer) TO authenticated;
GRANT ALL ON FUNCTION public.guest_get_substitutes(_item_id uuid, _limit integer) TO service_role;


--
-- Name: FUNCTION guest_get_tab(_session_id uuid, _session_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_get_tab(_session_id uuid, _session_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_get_tab(_session_id uuid, _session_token text) TO anon;
GRANT ALL ON FUNCTION public.guest_get_tab(_session_id uuid, _session_token text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_get_tab(_session_id uuid, _session_token text) TO service_role;


--
-- Name: FUNCTION guest_get_waiter_for_review(_session_id uuid, _session_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_get_waiter_for_review(_session_id uuid, _session_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_get_waiter_for_review(_session_id uuid, _session_token text) TO anon;
GRANT ALL ON FUNCTION public.guest_get_waiter_for_review(_session_id uuid, _session_token text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_get_waiter_for_review(_session_id uuid, _session_token text) TO service_role;


--
-- Name: FUNCTION guest_in_reco_holdout(_session_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_in_reco_holdout(_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_in_reco_holdout(_session_id uuid) TO anon;
GRANT ALL ON FUNCTION public.guest_in_reco_holdout(_session_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.guest_in_reco_holdout(_session_id uuid) TO service_role;


--
-- Name: FUNCTION guest_inspect_table(_table_number integer, _qr_token text, _client_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_inspect_table(_table_number integer, _qr_token text, _client_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_inspect_table(_table_number integer, _qr_token text, _client_id text) TO anon;
GRANT ALL ON FUNCTION public.guest_inspect_table(_table_number integer, _qr_token text, _client_id text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_inspect_table(_table_number integer, _qr_token text, _client_id text) TO service_role;


--
-- Name: FUNCTION guest_leave_session(_session_id uuid, _session_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_leave_session(_session_id uuid, _session_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_leave_session(_session_id uuid, _session_token text) TO anon;
GRANT ALL ON FUNCTION public.guest_leave_session(_session_id uuid, _session_token text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_leave_session(_session_id uuid, _session_token text) TO service_role;


--
-- Name: FUNCTION guest_list_pending_join_requests(_session_id uuid, _session_token text, _client_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_list_pending_join_requests(_session_id uuid, _session_token text, _client_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_list_pending_join_requests(_session_id uuid, _session_token text, _client_id text) TO anon;
GRANT ALL ON FUNCTION public.guest_list_pending_join_requests(_session_id uuid, _session_token text, _client_id text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_list_pending_join_requests(_session_id uuid, _session_token text, _client_id text) TO service_role;


--
-- Name: FUNCTION guest_mark_suggestion_seen(_decision_id uuid, _session_id uuid, _session_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_mark_suggestion_seen(_decision_id uuid, _session_id uuid, _session_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_mark_suggestion_seen(_decision_id uuid, _session_id uuid, _session_token text) TO anon;
GRANT ALL ON FUNCTION public.guest_mark_suggestion_seen(_decision_id uuid, _session_id uuid, _session_token text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_mark_suggestion_seen(_decision_id uuid, _session_id uuid, _session_token text) TO service_role;


--
-- Name: FUNCTION guest_order_eta(_order_id uuid, _session_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_order_eta(_order_id uuid, _session_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_order_eta(_order_id uuid, _session_token text) TO anon;
GRANT ALL ON FUNCTION public.guest_order_eta(_order_id uuid, _session_token text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_order_eta(_order_id uuid, _session_token text) TO service_role;


--
-- Name: FUNCTION guest_place_order(_session_id uuid, _session_token text, _guest_name text, _payment_method text, _items jsonb, _tip numeric, _client_order_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_place_order(_session_id uuid, _session_token text, _guest_name text, _payment_method text, _items jsonb, _tip numeric, _client_order_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_place_order(_session_id uuid, _session_token text, _guest_name text, _payment_method text, _items jsonb, _tip numeric, _client_order_id uuid) TO anon;
GRANT ALL ON FUNCTION public.guest_place_order(_session_id uuid, _session_token text, _guest_name text, _payment_method text, _items jsonb, _tip numeric, _client_order_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.guest_place_order(_session_id uuid, _session_token text, _guest_name text, _payment_method text, _items jsonb, _tip numeric, _client_order_id uuid) TO service_role;


--
-- Name: FUNCTION guest_request_bill(_session_id uuid, _session_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_request_bill(_session_id uuid, _session_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_request_bill(_session_id uuid, _session_token text) TO anon;
GRANT ALL ON FUNCTION public.guest_request_bill(_session_id uuid, _session_token text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_request_bill(_session_id uuid, _session_token text) TO service_role;


--
-- Name: FUNCTION guest_request_join(_table_number integer, _qr_token text, _client_id text, _guest_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_request_join(_table_number integer, _qr_token text, _client_id text, _guest_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_request_join(_table_number integer, _qr_token text, _client_id text, _guest_name text) TO anon;
GRANT ALL ON FUNCTION public.guest_request_join(_table_number integer, _qr_token text, _client_id text, _guest_name text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_request_join(_table_number integer, _qr_token text, _client_id text, _guest_name text) TO service_role;


--
-- Name: FUNCTION guest_request_reservation(_venue text, _name text, _phone text, _party integer, _day date, _time time without time zone, _note text, _locale text, _trap text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_request_reservation(_venue text, _name text, _phone text, _party integer, _day date, _time time without time zone, _note text, _locale text, _trap text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_request_reservation(_venue text, _name text, _phone text, _party integer, _day date, _time time without time zone, _note text, _locale text, _trap text) TO anon;
GRANT ALL ON FUNCTION public.guest_request_reservation(_venue text, _name text, _phone text, _party integer, _day date, _time time without time zone, _note text, _locale text, _trap text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_request_reservation(_venue text, _name text, _phone text, _party integer, _day date, _time time without time zone, _note text, _locale text, _trap text) TO service_role;


--
-- Name: FUNCTION guest_reservation(_id uuid, _token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_reservation(_id uuid, _token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_reservation(_id uuid, _token text) TO anon;
GRANT ALL ON FUNCTION public.guest_reservation(_id uuid, _token text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_reservation(_id uuid, _token text) TO service_role;


--
-- Name: FUNCTION guest_reservation_options(_venue text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_reservation_options(_venue text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_reservation_options(_venue text) TO anon;
GRANT ALL ON FUNCTION public.guest_reservation_options(_venue text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_reservation_options(_venue text) TO service_role;


--
-- Name: FUNCTION guest_resolve_join_request(_session_id uuid, _session_token text, _request_id uuid, _status text, _resolved_by_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_resolve_join_request(_session_id uuid, _session_token text, _request_id uuid, _status text, _resolved_by_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_resolve_join_request(_session_id uuid, _session_token text, _request_id uuid, _status text, _resolved_by_name text) TO anon;
GRANT ALL ON FUNCTION public.guest_resolve_join_request(_session_id uuid, _session_token text, _request_id uuid, _status text, _resolved_by_name text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_resolve_join_request(_session_id uuid, _session_token text, _request_id uuid, _status text, _resolved_by_name text) TO service_role;


--
-- Name: FUNCTION guest_resume_session(_session_id uuid, _session_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_resume_session(_session_id uuid, _session_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_resume_session(_session_id uuid, _session_token text) TO anon;
GRANT ALL ON FUNCTION public.guest_resume_session(_session_id uuid, _session_token text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_resume_session(_session_id uuid, _session_token text) TO service_role;


--
-- Name: FUNCTION guest_search_menu(_query text, _limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_search_menu(_query text, _limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_search_menu(_query text, _limit integer) TO anon;
GRANT ALL ON FUNCTION public.guest_search_menu(_query text, _limit integer) TO authenticated;
GRANT ALL ON FUNCTION public.guest_search_menu(_query text, _limit integer) TO service_role;


--
-- Name: FUNCTION guest_start_table_session(_table_number integer, _qr_token text, _client_id text, _guest_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_start_table_session(_table_number integer, _qr_token text, _client_id text, _guest_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_start_table_session(_table_number integer, _qr_token text, _client_id text, _guest_name text) TO anon;
GRANT ALL ON FUNCTION public.guest_start_table_session(_table_number integer, _qr_token text, _client_id text, _guest_name text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_start_table_session(_table_number integer, _qr_token text, _client_id text, _guest_name text) TO service_role;


--
-- Name: FUNCTION guest_submit_server_rating(_session_id uuid, _session_token text, _waiter_id uuid, _rating integer, _comment text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_submit_server_rating(_session_id uuid, _session_token text, _waiter_id uuid, _rating integer, _comment text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_submit_server_rating(_session_id uuid, _session_token text, _waiter_id uuid, _rating integer, _comment text) TO anon;
GRANT ALL ON FUNCTION public.guest_submit_server_rating(_session_id uuid, _session_token text, _waiter_id uuid, _rating integer, _comment text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_submit_server_rating(_session_id uuid, _session_token text, _waiter_id uuid, _rating integer, _comment text) TO service_role;


--
-- Name: FUNCTION guest_submit_visit_rating(_session_id uuid, _session_token text, _rating integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_submit_visit_rating(_session_id uuid, _session_token text, _rating integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_submit_visit_rating(_session_id uuid, _session_token text, _rating integer) TO anon;
GRANT ALL ON FUNCTION public.guest_submit_visit_rating(_session_id uuid, _session_token text, _rating integer) TO authenticated;
GRANT ALL ON FUNCTION public.guest_submit_visit_rating(_session_id uuid, _session_token text, _rating integer) TO service_role;


--
-- Name: FUNCTION guest_switch_to_pay_at_table(_session_id uuid, _session_token text, _order_id uuid, _method text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_switch_to_pay_at_table(_session_id uuid, _session_token text, _order_id uuid, _method text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_switch_to_pay_at_table(_session_id uuid, _session_token text, _order_id uuid, _method text) TO anon;
GRANT ALL ON FUNCTION public.guest_switch_to_pay_at_table(_session_id uuid, _session_token text, _order_id uuid, _method text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_switch_to_pay_at_table(_session_id uuid, _session_token text, _order_id uuid, _method text) TO service_role;


--
-- Name: FUNCTION guest_table_venue(_table_number integer, _qr_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_table_venue(_table_number integer, _qr_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_table_venue(_table_number integer, _qr_token text) TO anon;
GRANT ALL ON FUNCTION public.guest_table_venue(_table_number integer, _qr_token text) TO authenticated;
GRANT ALL ON FUNCTION public.guest_table_venue(_table_number integer, _qr_token text) TO service_role;


--
-- Name: FUNCTION handle_order_session_stamps(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.handle_order_session_stamps() TO anon;
GRANT ALL ON FUNCTION public.handle_order_session_stamps() TO authenticated;
GRANT ALL ON FUNCTION public.handle_order_session_stamps() TO service_role;


--
-- Name: FUNCTION has_role(_user_id uuid, _role public.app_role); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) TO anon;
GRANT ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) TO authenticated;
GRANT ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) TO service_role;


--
-- Name: FUNCTION hash_uniforms(_seed text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.hash_uniforms(_seed text) TO anon;
GRANT ALL ON FUNCTION public.hash_uniforms(_seed text) TO authenticated;
GRANT ALL ON FUNCTION public.hash_uniforms(_seed text) TO service_role;


--
-- Name: FUNCTION in_service_hours(_at time without time zone, _open time without time zone, _close time without time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.in_service_hours(_at time without time zone, _open time without time zone, _close time without time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.in_service_hours(_at time without time zone, _open time without time zone, _close time without time zone) TO anon;
GRANT ALL ON FUNCTION public.in_service_hours(_at time without time zone, _open time without time zone, _close time without time zone) TO authenticated;
GRANT ALL ON FUNCTION public.in_service_hours(_at time without time zone, _open time without time zone, _close time without time zone) TO service_role;


--
-- Name: FUNCTION inherit_venue(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.inherit_venue() FROM PUBLIC;
GRANT ALL ON FUNCTION public.inherit_venue() TO service_role;


--
-- Name: FUNCTION is_owner_or_scheduler(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_owner_or_scheduler() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_owner_or_scheduler() TO authenticated;
GRANT ALL ON FUNCTION public.is_owner_or_scheduler() TO service_role;


--
-- Name: FUNCTION is_staff_member(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_staff_member() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_staff_member() TO anon;
GRANT ALL ON FUNCTION public.is_staff_member() TO authenticated;
GRANT ALL ON FUNCTION public.is_staff_member() TO service_role;


--
-- Name: FUNCTION is_super_admin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_super_admin() TO authenticated;
GRANT ALL ON FUNCTION public.is_super_admin() TO service_role;


--
-- Name: FUNCTION is_trusted_caller(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_trusted_caller() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_trusted_caller() TO authenticated;
GRANT ALL ON FUNCTION public.is_trusted_caller() TO service_role;


--
-- Name: FUNCTION item_prep_estimate(_item_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.item_prep_estimate(_item_id uuid) TO anon;
GRANT ALL ON FUNCTION public.item_prep_estimate(_item_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.item_prep_estimate(_item_id uuid) TO service_role;


--
-- Name: FUNCTION item_trends(_recent_days integer, _prior_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.item_trends(_recent_days integer, _prior_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.item_trends(_recent_days integer, _prior_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.item_trends(_recent_days integer, _prior_days integer) TO service_role;


--
-- Name: FUNCTION kds_all_day(_station text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.kds_all_day(_station text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kds_all_day(_station text) TO authenticated;
GRANT ALL ON FUNCTION public.kds_all_day(_station text) TO service_role;


--
-- Name: FUNCTION kitchen_load(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.kitchen_load() FROM PUBLIC;
GRANT ALL ON FUNCTION public.kitchen_load() TO anon;
GRANT ALL ON FUNCTION public.kitchen_load() TO authenticated;
GRANT ALL ON FUNCTION public.kitchen_load() TO service_role;


--
-- Name: FUNCTION log_menu_item_availability(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.log_menu_item_availability() FROM PUBLIC;
GRANT ALL ON FUNCTION public.log_menu_item_availability() TO service_role;


--
-- Name: FUNCTION looked_at_not_ordered(_days integer, _limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.looked_at_not_ordered(_days integer, _limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.looked_at_not_ordered(_days integer, _limit integer) TO authenticated;
GRANT ALL ON FUNCTION public.looked_at_not_ordered(_days integer, _limit integer) TO service_role;


--
-- Name: FUNCTION management_insights(_days integer, _min_km numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.management_insights(_days integer, _min_km numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.management_insights(_days integer, _min_km numeric) TO authenticated;
GRANT ALL ON FUNCTION public.management_insights(_days integer, _min_km numeric) TO service_role;


--
-- Name: FUNCTION mark_session_seen(_session_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mark_session_seen(_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mark_session_seen(_session_id uuid) TO service_role;


--
-- Name: FUNCTION mark_session_seen_by_staff(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mark_session_seen_by_staff() FROM PUBLIC;
GRANT ALL ON FUNCTION public.mark_session_seen_by_staff() TO service_role;


--
-- Name: FUNCTION mark_session_seen_on_covers(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mark_session_seen_on_covers() FROM PUBLIC;
GRANT ALL ON FUNCTION public.mark_session_seen_on_covers() TO service_role;


--
-- Name: FUNCTION maybe_enable_sampling(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.maybe_enable_sampling() FROM PUBLIC;
GRANT ALL ON FUNCTION public.maybe_enable_sampling() TO authenticated;
GRANT ALL ON FUNCTION public.maybe_enable_sampling() TO service_role;


--
-- Name: FUNCTION maybe_refresh_menu_intelligence(_max_age_minutes integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.maybe_refresh_menu_intelligence(_max_age_minutes integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.maybe_refresh_menu_intelligence(_max_age_minutes integer) TO authenticated;
GRANT ALL ON FUNCTION public.maybe_refresh_menu_intelligence(_max_age_minutes integer) TO service_role;


--
-- Name: FUNCTION menu_deleted_asked(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.menu_deleted_asked() FROM PUBLIC;
GRANT ALL ON FUNCTION public.menu_deleted_asked() TO anon;
GRANT ALL ON FUNCTION public.menu_deleted_asked() TO authenticated;
GRANT ALL ON FUNCTION public.menu_deleted_asked() TO service_role;


--
-- Name: FUNCTION menu_engineering(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.menu_engineering(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.menu_engineering(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.menu_engineering(_days integer) TO service_role;


--
-- Name: TABLE menu_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.menu_items TO anon;
GRANT ALL ON TABLE public.menu_items TO authenticated;
GRANT ALL ON TABLE public.menu_items TO service_role;


--
-- Name: FUNCTION menu_item_orderable(_item public.menu_items, _at time without time zone); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.menu_item_orderable(_item public.menu_items, _at time without time zone) TO anon;
GRANT ALL ON FUNCTION public.menu_item_orderable(_item public.menu_items, _at time without time zone) TO authenticated;
GRANT ALL ON FUNCTION public.menu_item_orderable(_item public.menu_items, _at time without time zone) TO service_role;


--
-- Name: FUNCTION menu_item_performance(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.menu_item_performance(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.menu_item_performance(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.menu_item_performance(_days integer) TO service_role;


--
-- Name: FUNCTION menu_item_sale_price(_item public.menu_items, _at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.menu_item_sale_price(_item public.menu_items, _at timestamp with time zone) TO anon;
GRANT ALL ON FUNCTION public.menu_item_sale_price(_item public.menu_items, _at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.menu_item_sale_price(_item public.menu_items, _at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION menu_item_unit_price(_item public.menu_items, _at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.menu_item_unit_price(_item public.menu_items, _at timestamp with time zone) TO anon;
GRANT ALL ON FUNCTION public.menu_item_unit_price(_item public.menu_items, _at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.menu_item_unit_price(_item public.menu_items, _at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION menu_pairings(_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.menu_pairings(_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.menu_pairings(_limit integer) TO authenticated;
GRANT ALL ON FUNCTION public.menu_pairings(_limit integer) TO service_role;


--
-- Name: FUNCTION menu_unit_margins(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.menu_unit_margins() FROM PUBLIC;
GRANT ALL ON FUNCTION public.menu_unit_margins() TO authenticated;
GRANT ALL ON FUNCTION public.menu_unit_margins() TO service_role;


--
-- Name: FUNCTION menu_venue(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.menu_venue() FROM PUBLIC;
GRANT ALL ON FUNCTION public.menu_venue() TO anon;
GRANT ALL ON FUNCTION public.menu_venue() TO authenticated;
GRANT ALL ON FUNCTION public.menu_venue() TO service_role;


--
-- Name: FUNCTION monri_apply_callback(_event_hash text, _monri_order_number text, _monri_payment_id text, _normalized_status text, _amount_minor integer, _currency text, _raw jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.monri_apply_callback(_event_hash text, _monri_order_number text, _monri_payment_id text, _normalized_status text, _amount_minor integer, _currency text, _raw jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.monri_apply_callback(_event_hash text, _monri_order_number text, _monri_payment_id text, _normalized_status text, _amount_minor integer, _currency text, _raw jsonb) TO service_role;


--
-- Name: FUNCTION monri_record_attempt_response(_payment_transaction_id uuid, _ok boolean, _monri_payment_id text, _payload jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.monri_record_attempt_response(_payment_transaction_id uuid, _ok boolean, _monri_payment_id text, _payload jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.monri_record_attempt_response(_payment_transaction_id uuid, _ok boolean, _monri_payment_id text, _payload jsonb) TO service_role;


--
-- Name: FUNCTION monri_register_attempt(_order_id uuid, _session_id uuid, _session_token text, _currency text, _transaction_type text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.monri_register_attempt(_order_id uuid, _session_id uuid, _session_token text, _currency text, _transaction_type text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.monri_register_attempt(_order_id uuid, _session_id uuid, _session_token text, _currency text, _transaction_type text) TO service_role;


--
-- Name: FUNCTION next_order_code(_venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.next_order_code(_venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.next_order_code(_venue uuid) TO service_role;


--
-- Name: FUNCTION online_card_payments_enabled(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.online_card_payments_enabled() FROM PUBLIC;
GRANT ALL ON FUNCTION public.online_card_payments_enabled() TO anon;
GRANT ALL ON FUNCTION public.online_card_payments_enabled() TO authenticated;
GRANT ALL ON FUNCTION public.online_card_payments_enabled() TO service_role;


--
-- Name: FUNCTION order_hold_reason(_session_id uuid, _items_total numeric, _item_count integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.order_hold_reason(_session_id uuid, _items_total numeric, _item_count integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.order_hold_reason(_session_id uuid, _items_total numeric, _item_count integer) TO service_role;


--
-- Name: FUNCTION order_item_status_rank(_s public.order_item_status); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.order_item_status_rank(_s public.order_item_status) TO anon;
GRANT ALL ON FUNCTION public.order_item_status_rank(_s public.order_item_status) TO authenticated;
GRANT ALL ON FUNCTION public.order_item_status_rank(_s public.order_item_status) TO service_role;


--
-- Name: FUNCTION order_revert_allowed(_from public.order_status, _to public.order_status); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.order_revert_allowed(_from public.order_status, _to public.order_status) TO anon;
GRANT ALL ON FUNCTION public.order_revert_allowed(_from public.order_status, _to public.order_status) TO authenticated;
GRANT ALL ON FUNCTION public.order_revert_allowed(_from public.order_status, _to public.order_status) TO service_role;


--
-- Name: FUNCTION order_status_rank(_s public.order_status); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.order_status_rank(_s public.order_status) TO anon;
GRANT ALL ON FUNCTION public.order_status_rank(_s public.order_status) TO authenticated;
GRANT ALL ON FUNCTION public.order_status_rank(_s public.order_status) TO service_role;


--
-- Name: FUNCTION order_transition_allowed(_from public.order_status, _to public.order_status); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.order_transition_allowed(_from public.order_status, _to public.order_status) TO anon;
GRANT ALL ON FUNCTION public.order_transition_allowed(_from public.order_status, _to public.order_status) TO authenticated;
GRANT ALL ON FUNCTION public.order_transition_allowed(_from public.order_status, _to public.order_status) TO service_role;


--
-- Name: FUNCTION orders_needing_attention(_hours integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.orders_needing_attention(_hours integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.orders_needing_attention(_hours integer) TO authenticated;
GRANT ALL ON FUNCTION public.orders_needing_attention(_hours integer) TO service_role;


--
-- Name: FUNCTION owner_overview(_day date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.owner_overview(_day date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owner_overview(_day date) TO authenticated;
GRANT ALL ON FUNCTION public.owner_overview(_day date) TO service_role;


--
-- Name: FUNCTION pair_strength(_eb05 numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.pair_strength(_eb05 numeric) TO anon;
GRANT ALL ON FUNCTION public.pair_strength(_eb05 numeric) TO authenticated;
GRANT ALL ON FUNCTION public.pair_strength(_eb05 numeric) TO service_role;


--
-- Name: FUNCTION payment_status_rank(_status text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.payment_status_rank(_status text) TO anon;
GRANT ALL ON FUNCTION public.payment_status_rank(_status text) TO authenticated;
GRANT ALL ON FUNCTION public.payment_status_rank(_status text) TO service_role;


--
-- Name: FUNCTION popular_items_for_daypart(_daypart text, _limit integer, _days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.popular_items_for_daypart(_daypart text, _limit integer, _days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.popular_items_for_daypart(_daypart text, _limit integer, _days integer) TO authenticated;
GRANT ALL ON FUNCTION public.popular_items_for_daypart(_daypart text, _limit integer, _days integer) TO service_role;


--
-- Name: FUNCTION prep_confidence_threshold(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.prep_confidence_threshold() TO anon;
GRANT ALL ON FUNCTION public.prep_confidence_threshold() TO authenticated;
GRANT ALL ON FUNCTION public.prep_confidence_threshold() TO service_role;


--
-- Name: FUNCTION prep_history(_day date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.prep_history(_day date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.prep_history(_day date) TO authenticated;
GRANT ALL ON FUNCTION public.prep_history(_day date) TO service_role;


--
-- Name: FUNCTION price_order_lines(_items jsonb, _at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.price_order_lines(_items jsonb, _at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.price_order_lines(_items jsonb, _at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION printer_health(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.printer_health() FROM PUBLIC;
GRANT ALL ON FUNCTION public.printer_health() TO authenticated;
GRANT ALL ON FUNCTION public.printer_health() TO service_role;


--
-- Name: FUNCTION printer_ticket_types(_station text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.printer_ticket_types(_station text) TO anon;
GRANT ALL ON FUNCTION public.printer_ticket_types(_station text) TO authenticated;
GRANT ALL ON FUNCTION public.printer_ticket_types(_station text) TO service_role;


--
-- Name: FUNCTION prune_analytics_events(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.prune_analytics_events(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.prune_analytics_events(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.prune_analytics_events(_days integer) TO service_role;


--
-- Name: FUNCTION prune_recommendation_decisions(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.prune_recommendation_decisions(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.prune_recommendation_decisions(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.prune_recommendation_decisions(_days integer) TO service_role;


--
-- Name: FUNCTION rank_recommendations(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rank_recommendations(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rank_recommendations(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) TO authenticated;
GRANT ALL ON FUNCTION public.rank_recommendations(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) TO service_role;


--
-- Name: FUNCTION rebuild_reco_learning(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rebuild_reco_learning(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rebuild_reco_learning(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.rebuild_reco_learning(_days integer) TO service_role;


--
-- Name: FUNCTION reclassify_meal_roles(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reclassify_meal_roles() FROM PUBLIC;
GRANT ALL ON FUNCTION public.reclassify_meal_roles() TO service_role;


--
-- Name: FUNCTION reco_decayed(_w numeric, _w_at timestamp with time zone, _at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.reco_decayed(_w numeric, _w_at timestamp with time zone, _at timestamp with time zone) TO anon;
GRANT ALL ON FUNCTION public.reco_decayed(_w numeric, _w_at timestamp with time zone, _at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.reco_decayed(_w numeric, _w_at timestamp with time zone, _at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION reco_funnel(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_funnel(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_funnel(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.reco_funnel(_days integer) TO service_role;


--
-- Name: FUNCTION reco_holdout_comparison(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_holdout_comparison(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_holdout_comparison(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.reco_holdout_comparison(_days integer) TO service_role;


--
-- Name: FUNCTION reco_keep_measuring(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_keep_measuring() FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_keep_measuring() TO authenticated;
GRANT ALL ON FUNCTION public.reco_keep_measuring() TO service_role;


--
-- Name: FUNCTION reco_kind(_name text, _section text, _role public.meal_role, _station text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.reco_kind(_name text, _section text, _role public.meal_role, _station text) TO anon;
GRANT ALL ON FUNCTION public.reco_kind(_name text, _section text, _role public.meal_role, _station text) TO authenticated;
GRANT ALL ON FUNCTION public.reco_kind(_name text, _section text, _role public.meal_role, _station text) TO service_role;


--
-- Name: FUNCTION reco_kind_family(_kind text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.reco_kind_family(_kind text) TO anon;
GRANT ALL ON FUNCTION public.reco_kind_family(_kind text) TO authenticated;
GRANT ALL ON FUNCTION public.reco_kind_family(_kind text) TO service_role;


--
-- Name: FUNCTION reco_kind_group(_kind text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.reco_kind_group(_kind text) TO anon;
GRANT ALL ON FUNCTION public.reco_kind_group(_kind text) TO authenticated;
GRANT ALL ON FUNCTION public.reco_kind_group(_kind text) TO service_role;


--
-- Name: FUNCTION reco_learn_visit(_visit uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_learn_visit(_visit uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_learn_visit(_visit uuid) TO service_role;


--
-- Name: FUNCTION reco_learned_pairs(_context uuid[], _at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_learned_pairs(_context uuid[], _at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_learned_pairs(_context uuid[], _at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION reco_learner_for(_venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_learner_for(_venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_learner_for(_venue uuid) TO anon;
GRANT ALL ON FUNCTION public.reco_learner_for(_venue uuid) TO authenticated;
GRANT ALL ON FUNCTION public.reco_learner_for(_venue uuid) TO service_role;


--
-- Name: FUNCTION reco_learning_keys(_items uuid[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_learning_keys(_items uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_learning_keys(_items uuid[]) TO service_role;


--
-- Name: FUNCTION reco_now(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.reco_now() TO anon;
GRANT ALL ON FUNCTION public.reco_now() TO authenticated;
GRANT ALL ON FUNCTION public.reco_now() TO service_role;


--
-- Name: FUNCTION reco_policy_version(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_policy_version() FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_policy_version() TO authenticated;
GRANT ALL ON FUNCTION public.reco_policy_version() TO service_role;


--
-- Name: FUNCTION reco_policy_version_for(_venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_policy_version_for(_venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_policy_version_for(_venue uuid) TO authenticated;
GRANT ALL ON FUNCTION public.reco_policy_version_for(_venue uuid) TO service_role;


--
-- Name: FUNCTION reco_posterior_v4(_item_id uuid, _placement text, _source_item_id uuid, _daypart text, _lang text, _seed text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_posterior_v4(_item_id uuid, _placement text, _source_item_id uuid, _daypart text, _lang text, _seed text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_posterior_v4(_item_id uuid, _placement text, _source_item_id uuid, _daypart text, _lang text, _seed text) TO service_role;


--
-- Name: FUNCTION reco_profit_check(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_profit_check(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_profit_check(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.reco_profit_check(_days integer) TO service_role;


--
-- Name: FUNCTION reco_rank_scored(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_rank_scored(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_rank_scored(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) TO authenticated;
GRANT ALL ON FUNCTION public.reco_rank_scored(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) TO service_role;


--
-- Name: FUNCTION reco_rank_scored_v3(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_rank_scored_v3(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_rank_scored_v3(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) TO authenticated;
GRANT ALL ON FUNCTION public.reco_rank_scored_v3(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) TO service_role;


--
-- Name: FUNCTION reco_rank_scored_v4(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_rank_scored_v4(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_rank_scored_v4(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) TO authenticated;
GRANT ALL ON FUNCTION public.reco_rank_scored_v4(_cart_item_ids uuid[], _placement text, _language text, _limit integer, _session_id uuid, _exclude_allergens text[], _cart_quantities integer[]) TO service_role;


--
-- Name: FUNCTION reco_role_fits(_candidate_role public.meal_role, _placement text, _rtype text, _is_curated boolean, _cart uuid[], _session_id uuid, _at timestamp with time zone, _no_alcohol boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reco_role_fits(_candidate_role public.meal_role, _placement text, _rtype text, _is_curated boolean, _cart uuid[], _session_id uuid, _at timestamp with time zone, _no_alcohol boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reco_role_fits(_candidate_role public.meal_role, _placement text, _rtype text, _is_curated boolean, _cart uuid[], _session_id uuid, _at timestamp with time zone, _no_alcohol boolean) TO service_role;


--
-- Name: FUNCTION reco_vetoed(_kind text, _role public.meal_role, _curated boolean, _at timestamp with time zone, _placement text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.reco_vetoed(_kind text, _role public.meal_role, _curated boolean, _at timestamp with time zone, _placement text) TO anon;
GRANT ALL ON FUNCTION public.reco_vetoed(_kind text, _role public.meal_role, _curated boolean, _at timestamp with time zone, _placement text) TO authenticated;
GRANT ALL ON FUNCTION public.reco_vetoed(_kind text, _role public.meal_role, _curated boolean, _at timestamp with time zone, _placement text) TO service_role;


--
-- Name: FUNCTION recommendation_engine_health(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recommendation_engine_health() FROM PUBLIC;
GRANT ALL ON FUNCTION public.recommendation_engine_health() TO authenticated;
GRANT ALL ON FUNCTION public.recommendation_engine_health() TO service_role;


--
-- Name: FUNCTION record_analytics_events(_visit_id text, _events jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.record_analytics_events(_visit_id text, _events jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_analytics_events(_visit_id text, _events jsonb) TO anon;
GRANT ALL ON FUNCTION public.record_analytics_events(_visit_id text, _events jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.record_analytics_events(_visit_id text, _events jsonb) TO service_role;


--
-- Name: FUNCTION record_order_refund(_order_id uuid, _amount numeric, _method text, _reason text, _mark_completed boolean, _provider_reference text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.record_order_refund(_order_id uuid, _amount numeric, _method text, _reason text, _mark_completed boolean, _provider_reference text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_order_refund(_order_id uuid, _amount numeric, _method text, _reason text, _mark_completed boolean, _provider_reference text) TO authenticated;
GRANT ALL ON FUNCTION public.record_order_refund(_order_id uuid, _amount numeric, _method text, _reason text, _mark_completed boolean, _provider_reference text) TO service_role;


--
-- Name: FUNCTION record_table_payment(_order_id uuid, _method text, _note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.record_table_payment(_order_id uuid, _method text, _note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_table_payment(_order_id uuid, _method text, _note text) TO authenticated;
GRANT ALL ON FUNCTION public.record_table_payment(_order_id uuid, _method text, _note text) TO service_role;


--
-- Name: FUNCTION refresh_guest_profiles(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.refresh_guest_profiles() FROM PUBLIC;
GRANT ALL ON FUNCTION public.refresh_guest_profiles() TO authenticated;
GRANT ALL ON FUNCTION public.refresh_guest_profiles() TO service_role;


--
-- Name: FUNCTION refresh_menu_affinity(_days integer, _min_pair_orders integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.refresh_menu_affinity(_days integer, _min_pair_orders integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.refresh_menu_affinity(_days integer, _min_pair_orders integer) TO authenticated;
GRANT ALL ON FUNCTION public.refresh_menu_affinity(_days integer, _min_pair_orders integer) TO service_role;


--
-- Name: FUNCTION refresh_menu_intelligence(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.refresh_menu_intelligence() FROM PUBLIC;
GRANT ALL ON FUNCTION public.refresh_menu_intelligence() TO authenticated;
GRANT ALL ON FUNCTION public.refresh_menu_intelligence() TO service_role;


--
-- Name: FUNCTION refresh_prep_stats(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.refresh_prep_stats(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.refresh_prep_stats(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.refresh_prep_stats(_days integer) TO service_role;


--
-- Name: FUNCTION refresh_session_affinity(_days integer, _min_pair_sessions integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.refresh_session_affinity(_days integer, _min_pair_sessions integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.refresh_session_affinity(_days integer, _min_pair_sessions integer) TO authenticated;
GRANT ALL ON FUNCTION public.refresh_session_affinity(_days integer, _min_pair_sessions integer) TO service_role;


--
-- Name: FUNCTION refresh_suggestion_context_stats(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.refresh_suggestion_context_stats(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.refresh_suggestion_context_stats(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.refresh_suggestion_context_stats(_days integer) TO service_role;


--
-- Name: FUNCTION refresh_suggestion_priors(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.refresh_suggestion_priors() FROM PUBLIC;
GRANT ALL ON FUNCTION public.refresh_suggestion_priors() TO authenticated;
GRANT ALL ON FUNCTION public.refresh_suggestion_priors() TO service_role;


--
-- Name: FUNCTION refresh_suggestion_stats(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.refresh_suggestion_stats(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.refresh_suggestion_stats(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.refresh_suggestion_stats(_days integer) TO service_role;


--
-- Name: FUNCTION refuse_when_menu_only(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.refuse_when_menu_only() FROM PUBLIC;
GRANT ALL ON FUNCTION public.refuse_when_menu_only() TO service_role;


--
-- Name: FUNCTION release_order_to_kitchen(_order_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.release_order_to_kitchen(_order_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.release_order_to_kitchen(_order_id uuid) TO service_role;


--
-- Name: FUNCTION repeat_blocked(_item_id uuid, _session_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.repeat_blocked(_item_id uuid, _session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.repeat_blocked(_item_id uuid, _session_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.repeat_blocked(_item_id uuid, _session_id uuid) TO service_role;


--
-- Name: FUNCTION report_ticket_print(_order_id uuid, _ok boolean, _error text, _ticket_type text, _verified boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.report_ticket_print(_order_id uuid, _ok boolean, _error text, _ticket_type text, _verified boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.report_ticket_print(_order_id uuid, _ok boolean, _error text, _ticket_type text, _verified boolean) TO authenticated;
GRANT ALL ON FUNCTION public.report_ticket_print(_order_id uuid, _ok boolean, _error text, _ticket_type text, _verified boolean) TO service_role;


--
-- Name: FUNCTION requeue_stale_ticket_prints(_older_than_seconds integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.requeue_stale_ticket_prints(_older_than_seconds integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.requeue_stale_ticket_prints(_older_than_seconds integer) TO authenticated;
GRANT ALL ON FUNCTION public.requeue_stale_ticket_prints(_older_than_seconds integer) TO service_role;


--
-- Name: FUNCTION requeue_ticket_print(_order_id uuid, _ticket_type text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.requeue_ticket_print(_order_id uuid, _ticket_type text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.requeue_ticket_print(_order_id uuid, _ticket_type text) TO authenticated;
GRANT ALL ON FUNCTION public.requeue_ticket_print(_order_id uuid, _ticket_type text) TO service_role;


--
-- Name: FUNCTION reservation_alerts_subscribe(_endpoint text, _keys jsonb, _venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reservation_alerts_subscribe(_endpoint text, _keys jsonb, _venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reservation_alerts_subscribe(_endpoint text, _keys jsonb, _venue uuid) TO authenticated;
GRANT ALL ON FUNCTION public.reservation_alerts_subscribe(_endpoint text, _keys jsonb, _venue uuid) TO service_role;


--
-- Name: FUNCTION reservation_messages_notify(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reservation_messages_notify() FROM PUBLIC;
GRANT ALL ON FUNCTION public.reservation_messages_notify() TO service_role;


--
-- Name: FUNCTION reservation_messages_url(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reservation_messages_url() FROM PUBLIC;
GRANT ALL ON FUNCTION public.reservation_messages_url() TO service_role;


--
-- Name: FUNCTION reservation_phone(_raw text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.reservation_phone(_raw text) TO anon;
GRANT ALL ON FUNCTION public.reservation_phone(_raw text) TO authenticated;
GRANT ALL ON FUNCTION public.reservation_phone(_raw text) TO service_role;


--
-- Name: FUNCTION reservations_sweep(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reservations_sweep() FROM PUBLIC;
GRANT ALL ON FUNCTION public.reservations_sweep() TO service_role;


--
-- Name: TABLE tables; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.tables TO anon;
GRANT ALL ON TABLE public.tables TO authenticated;
GRANT ALL ON TABLE public.tables TO service_role;


--
-- Name: FUNCTION resolve_table_for_token(_table_number integer, _token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.resolve_table_for_token(_table_number integer, _token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.resolve_table_for_token(_table_number integer, _token text) TO anon;
GRANT ALL ON FUNCTION public.resolve_table_for_token(_table_number integer, _token text) TO authenticated;
GRANT ALL ON FUNCTION public.resolve_table_for_token(_table_number integer, _token text) TO service_role;


--
-- Name: FUNCTION returning_guest_stats(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.returning_guest_stats(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.returning_guest_stats(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.returning_guest_stats(_days integer) TO service_role;


--
-- Name: FUNCTION role_is_drink(_role public.meal_role); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.role_is_drink(_role public.meal_role) TO anon;
GRANT ALL ON FUNCTION public.role_is_drink(_role public.meal_role) TO authenticated;
GRANT ALL ON FUNCTION public.role_is_drink(_role public.meal_role) TO service_role;


--
-- Name: FUNCTION role_repeat_minutes(_role public.meal_role); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.role_repeat_minutes(_role public.meal_role) TO anon;
GRANT ALL ON FUNCTION public.role_repeat_minutes(_role public.meal_role) TO authenticated;
GRANT ALL ON FUNCTION public.role_repeat_minutes(_role public.meal_role) TO service_role;


--
-- Name: FUNCTION rotate_table_qr_token(_table_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rotate_table_qr_token(_table_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rotate_table_qr_token(_table_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.rotate_table_qr_token(_table_id uuid) TO service_role;


--
-- Name: FUNCTION rotate_venue_qr_token(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rotate_venue_qr_token() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rotate_venue_qr_token() TO authenticated;
GRANT ALL ON FUNCTION public.rotate_venue_qr_token() TO service_role;


--
-- Name: FUNCTION run_daily_maintenance(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.run_daily_maintenance() FROM PUBLIC;
GRANT ALL ON FUNCTION public.run_daily_maintenance() TO authenticated;
GRANT ALL ON FUNCTION public.run_daily_maintenance() TO service_role;


--
-- Name: FUNCTION run_scheduled_learning_refresh(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.run_scheduled_learning_refresh() FROM PUBLIC;
GRANT ALL ON FUNCTION public.run_scheduled_learning_refresh() TO service_role;


--
-- Name: FUNCTION run_scheduled_maintenance(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.run_scheduled_maintenance() FROM PUBLIC;
GRANT ALL ON FUNCTION public.run_scheduled_maintenance() TO service_role;


--
-- Name: FUNCTION run_scheduled_reco_measuring(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.run_scheduled_reco_measuring() FROM PUBLIC;
GRANT ALL ON FUNCTION public.run_scheduled_reco_measuring() TO service_role;


--
-- Name: FUNCTION run_scheduled_reservation_sweep(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.run_scheduled_reservation_sweep() FROM PUBLIC;
GRANT ALL ON FUNCTION public.run_scheduled_reservation_sweep() TO service_role;


--
-- Name: FUNCTION run_scheduled_table_close(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.run_scheduled_table_close() FROM PUBLIC;
GRANT ALL ON FUNCTION public.run_scheduled_table_close() TO service_role;


--
-- Name: FUNCTION sales_analytics(_from date, _to date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sales_analytics(_from date, _to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sales_analytics(_from date, _to date) TO authenticated;
GRANT ALL ON FUNCTION public.sales_analytics(_from date, _to date) TO service_role;


--
-- Name: FUNCTION sales_change_terms(_net numeric, _visits numeric, _units numeric, _covered numeric, _covers numeric, _cmp_net numeric, _cmp_visits numeric, _cmp_units numeric, _cmp_covered numeric, _cmp_covers numeric, _scale numeric, _use_covers boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sales_change_terms(_net numeric, _visits numeric, _units numeric, _covered numeric, _covers numeric, _cmp_net numeric, _cmp_visits numeric, _cmp_units numeric, _cmp_covered numeric, _cmp_covers numeric, _scale numeric, _use_covers boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sales_change_terms(_net numeric, _visits numeric, _units numeric, _covered numeric, _covers numeric, _cmp_net numeric, _cmp_visits numeric, _cmp_units numeric, _cmp_covered numeric, _cmp_covers numeric, _scale numeric, _use_covers boolean) TO authenticated;
GRANT ALL ON FUNCTION public.sales_change_terms(_net numeric, _visits numeric, _units numeric, _covered numeric, _covers numeric, _cmp_net numeric, _cmp_visits numeric, _cmp_units numeric, _cmp_covered numeric, _cmp_covers numeric, _scale numeric, _use_covers boolean) TO service_role;


--
-- Name: FUNCTION sales_components(_from date, _to date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sales_components(_from date, _to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sales_components(_from date, _to date) TO authenticated;
GRANT ALL ON FUNCTION public.sales_components(_from date, _to date) TO service_role;


--
-- Name: FUNCTION sales_decomposition(_from date, _to date, _cmp_from date, _cmp_to date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sales_decomposition(_from date, _to date, _cmp_from date, _cmp_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sales_decomposition(_from date, _to date, _cmp_from date, _cmp_to date) TO authenticated;
GRANT ALL ON FUNCTION public.sales_decomposition(_from date, _to date, _cmp_from date, _cmp_to date) TO service_role;


--
-- Name: FUNCTION sample_acceptance(_accepted integer, _shown integer, _seed text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.sample_acceptance(_accepted integer, _shown integer, _seed text) TO anon;
GRANT ALL ON FUNCTION public.sample_acceptance(_accepted integer, _shown integer, _seed text) TO authenticated;
GRANT ALL ON FUNCTION public.sample_acceptance(_accepted integer, _shown integer, _seed text) TO service_role;


--
-- Name: FUNCTION sample_acceptance(_accepted integer, _shown integer, _seed text, _alpha0 numeric, _beta0 numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.sample_acceptance(_accepted integer, _shown integer, _seed text, _alpha0 numeric, _beta0 numeric) TO anon;
GRANT ALL ON FUNCTION public.sample_acceptance(_accepted integer, _shown integer, _seed text, _alpha0 numeric, _beta0 numeric) TO authenticated;
GRANT ALL ON FUNCTION public.sample_acceptance(_accepted integer, _shown integer, _seed text, _alpha0 numeric, _beta0 numeric) TO service_role;


--
-- Name: FUNCTION session_context(_session_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.session_context(_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_context(_session_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.session_context(_session_id uuid) TO service_role;


--
-- Name: FUNCTION session_idle_timeout(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.session_idle_timeout() FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_idle_timeout() TO anon;
GRANT ALL ON FUNCTION public.session_idle_timeout() TO authenticated;
GRANT ALL ON FUNCTION public.session_idle_timeout() TO service_role;


--
-- Name: FUNCTION session_outstanding(_session_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.session_outstanding(_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_outstanding(_session_id uuid) TO service_role;


--
-- Name: FUNCTION set_order_fiscalization(_order_id uuid, _status text, _receipt_number text, _provider_reference text, _error text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_order_fiscalization(_order_id uuid, _status text, _receipt_number text, _provider_reference text, _error text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_order_fiscalization(_order_id uuid, _status text, _receipt_number text, _provider_reference text, _error text) TO authenticated;
GRANT ALL ON FUNCTION public.set_order_fiscalization(_order_id uuid, _status text, _receipt_number text, _provider_reference text, _error text) TO service_role;


--
-- Name: FUNCTION set_order_item_station(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.set_order_item_station() TO anon;
GRANT ALL ON FUNCTION public.set_order_item_station() TO authenticated;
GRANT ALL ON FUNCTION public.set_order_item_station() TO service_role;


--
-- Name: FUNCTION set_reco_auto_holdout(_pct integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_reco_auto_holdout(_pct integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_reco_auto_holdout(_pct integer) TO authenticated;
GRANT ALL ON FUNCTION public.set_reco_auto_holdout(_pct integer) TO service_role;


--
-- Name: FUNCTION shift_close_for(_day date, _venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.shift_close_for(_day date, _venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.shift_close_for(_day date, _venue uuid) TO authenticated;
GRANT ALL ON FUNCTION public.shift_close_for(_day date, _venue uuid) TO service_role;


--
-- Name: FUNCTION smoothed_acceptance(_accepted integer, _shown integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.smoothed_acceptance(_accepted integer, _shown integer) TO anon;
GRANT ALL ON FUNCTION public.smoothed_acceptance(_accepted integer, _shown integer) TO authenticated;
GRANT ALL ON FUNCTION public.smoothed_acceptance(_accepted integer, _shown integer) TO service_role;


--
-- Name: FUNCTION smoothed_acceptance(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.smoothed_acceptance(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric) TO anon;
GRANT ALL ON FUNCTION public.smoothed_acceptance(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric) TO authenticated;
GRANT ALL ON FUNCTION public.smoothed_acceptance(_accepted integer, _shown integer, _alpha0 numeric, _beta0 numeric) TO service_role;


--
-- Name: FUNCTION sold_out_impact(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sold_out_impact(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sold_out_impact(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.sold_out_impact(_days integer) TO service_role;


--
-- Name: FUNCTION staff_ack_bill_request(_request_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_ack_bill_request(_request_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_ack_bill_request(_request_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.staff_ack_bill_request(_request_id uuid) TO service_role;


--
-- Name: FUNCTION staff_ack_waiter_call(_call_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_ack_waiter_call(_call_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_ack_waiter_call(_call_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.staff_ack_waiter_call(_call_id uuid) TO service_role;


--
-- Name: FUNCTION staff_block_session(_session_id uuid, _reason text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_block_session(_session_id uuid, _reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_block_session(_session_id uuid, _reason text) TO anon;
GRANT ALL ON FUNCTION public.staff_block_session(_session_id uuid, _reason text) TO authenticated;
GRANT ALL ON FUNCTION public.staff_block_session(_session_id uuid, _reason text) TO service_role;


--
-- Name: FUNCTION staff_bump_order_item(_item_id uuid, _status public.order_item_status); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_bump_order_item(_item_id uuid, _status public.order_item_status) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_bump_order_item(_item_id uuid, _status public.order_item_status) TO authenticated;
GRANT ALL ON FUNCTION public.staff_bump_order_item(_item_id uuid, _status public.order_item_status) TO service_role;


--
-- Name: FUNCTION staff_bump_order_items(_item_ids uuid[], _status public.order_item_status); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_bump_order_items(_item_ids uuid[], _status public.order_item_status) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_bump_order_items(_item_ids uuid[], _status public.order_item_status) TO authenticated;
GRANT ALL ON FUNCTION public.staff_bump_order_items(_item_ids uuid[], _status public.order_item_status) TO service_role;


--
-- Name: FUNCTION staff_close_all_tables(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_close_all_tables() FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_close_all_tables() TO authenticated;
GRANT ALL ON FUNCTION public.staff_close_all_tables() TO service_role;


--
-- Name: FUNCTION staff_close_session(_session_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_close_session(_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_close_session(_session_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.staff_close_session(_session_id uuid) TO service_role;


--
-- Name: FUNCTION staff_decide_reservation(_id uuid, _decision text, _reply text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_decide_reservation(_id uuid, _decision text, _reply text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_decide_reservation(_id uuid, _decision text, _reply text) TO authenticated;
GRANT ALL ON FUNCTION public.staff_decide_reservation(_id uuid, _decision text, _reply text) TO service_role;


--
-- Name: FUNCTION staff_mark_session_seen(_session_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_mark_session_seen(_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_mark_session_seen(_session_id uuid) TO anon;
GRANT ALL ON FUNCTION public.staff_mark_session_seen(_session_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.staff_mark_session_seen(_session_id uuid) TO service_role;


--
-- Name: FUNCTION staff_open_tables(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_open_tables() FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_open_tables() TO authenticated;
GRANT ALL ON FUNCTION public.staff_open_tables() TO service_role;


--
-- Name: FUNCTION staff_performance(_from date, _to date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_performance(_from date, _to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_performance(_from date, _to date) TO authenticated;
GRANT ALL ON FUNCTION public.staff_performance(_from date, _to date) TO service_role;


--
-- Name: FUNCTION staff_push_claim(_source text, _id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_push_claim(_source text, _id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_push_claim(_source text, _id uuid) TO service_role;


--
-- Name: FUNCTION staff_push_endpoint_ok(_endpoint text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_push_endpoint_ok(_endpoint text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_push_endpoint_ok(_endpoint text) TO authenticated;
GRANT ALL ON FUNCTION public.staff_push_endpoint_ok(_endpoint text) TO service_role;


--
-- Name: FUNCTION staff_push_notify(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_push_notify() FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_push_notify() TO service_role;


--
-- Name: FUNCTION staff_push_shift(_venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_push_shift(_venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_push_shift(_venue uuid) TO service_role;


--
-- Name: FUNCTION staff_push_subscribe(_endpoint text, _keys jsonb, _venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_push_subscribe(_endpoint text, _keys jsonb, _venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_push_subscribe(_endpoint text, _keys jsonb, _venue uuid) TO authenticated;
GRANT ALL ON FUNCTION public.staff_push_subscribe(_endpoint text, _keys jsonb, _venue uuid) TO service_role;


--
-- Name: FUNCTION staff_push_url(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_push_url() FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_push_url() TO service_role;


--
-- Name: FUNCTION staff_release_held_order(_order_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_release_held_order(_order_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_release_held_order(_order_id uuid) TO anon;
GRANT ALL ON FUNCTION public.staff_release_held_order(_order_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.staff_release_held_order(_order_id uuid) TO service_role;


--
-- Name: FUNCTION staff_resolve_bill_request(_request_id uuid, _close_session boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_resolve_bill_request(_request_id uuid, _close_session boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_resolve_bill_request(_request_id uuid, _close_session boolean) TO authenticated;
GRANT ALL ON FUNCTION public.staff_resolve_bill_request(_request_id uuid, _close_session boolean) TO service_role;


--
-- Name: FUNCTION staff_resolve_waiter_call(_call_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_resolve_waiter_call(_call_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_resolve_waiter_call(_call_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.staff_resolve_waiter_call(_call_id uuid) TO service_role;


--
-- Name: FUNCTION staff_revert_order_status(_order_id uuid, _to public.order_status, _reason text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_revert_order_status(_order_id uuid, _to public.order_status, _reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_revert_order_status(_order_id uuid, _to public.order_status, _reason text) TO authenticated;
GRANT ALL ON FUNCTION public.staff_revert_order_status(_order_id uuid, _to public.order_status, _reason text) TO service_role;


--
-- Name: FUNCTION staff_set_covers(_session_id uuid, _covers integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_set_covers(_session_id uuid, _covers integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_set_covers(_session_id uuid, _covers integer) TO authenticated;
GRANT ALL ON FUNCTION public.staff_set_covers(_session_id uuid, _covers integer) TO service_role;


--
-- Name: FUNCTION staff_take_table(_session_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_take_table(_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_take_table(_session_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.staff_take_table(_session_id uuid) TO service_role;


--
-- Name: FUNCTION staff_update_order_status(_order_id uuid, _status public.order_status); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.staff_update_order_status(_order_id uuid, _status public.order_status) FROM PUBLIC;
GRANT ALL ON FUNCTION public.staff_update_order_status(_order_id uuid, _status public.order_status) TO authenticated;
GRANT ALL ON FUNCTION public.staff_update_order_status(_order_id uuid, _status public.order_status) TO service_role;


--
-- Name: FUNCTION stamp_join_request_resolved(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.stamp_join_request_resolved() TO anon;
GRANT ALL ON FUNCTION public.stamp_join_request_resolved() TO authenticated;
GRANT ALL ON FUNCTION public.stamp_join_request_resolved() TO service_role;


--
-- Name: FUNCTION stamp_order_status_times(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.stamp_order_status_times() TO anon;
GRANT ALL ON FUNCTION public.stamp_order_status_times() TO authenticated;
GRANT ALL ON FUNCTION public.stamp_order_status_times() TO service_role;


--
-- Name: FUNCTION stamp_reco_holdout(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.stamp_reco_holdout() TO anon;
GRANT ALL ON FUNCTION public.stamp_reco_holdout() TO authenticated;
GRANT ALL ON FUNCTION public.stamp_reco_holdout() TO service_role;


--
-- Name: FUNCTION start_experiment(_name text, _policy_version text, _holdout_pct smallint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.start_experiment(_name text, _policy_version text, _holdout_pct smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.start_experiment(_name text, _policy_version text, _holdout_pct smallint) TO authenticated;
GRANT ALL ON FUNCTION public.start_experiment(_name text, _policy_version text, _holdout_pct smallint) TO service_role;


--
-- Name: FUNCTION station_timings(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.station_timings(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.station_timings(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.station_timings(_days integer) TO service_role;


--
-- Name: FUNCTION stop_experiment(_notes text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.stop_experiment(_notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stop_experiment(_notes text) TO authenticated;
GRANT ALL ON FUNCTION public.stop_experiment(_notes text) TO service_role;


--
-- Name: FUNCTION suggestion_evidence(_source_item_id uuid, _recommended_item_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.suggestion_evidence(_source_item_id uuid, _recommended_item_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.suggestion_evidence(_source_item_id uuid, _recommended_item_id uuid) TO anon;
GRANT ALL ON FUNCTION public.suggestion_evidence(_source_item_id uuid, _recommended_item_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.suggestion_evidence(_source_item_id uuid, _recommended_item_id uuid) TO service_role;


--
-- Name: FUNCTION suggestion_impact(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.suggestion_impact(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.suggestion_impact(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.suggestion_impact(_days integer) TO service_role;


--
-- Name: FUNCTION suggestion_impact_by_placement(_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.suggestion_impact_by_placement(_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.suggestion_impact_by_placement(_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.suggestion_impact_by_placement(_days integer) TO service_role;


--
-- Name: FUNCTION suggestion_performance(_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.suggestion_performance(_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.suggestion_performance(_limit integer) TO authenticated;
GRANT ALL ON FUNCTION public.suggestion_performance(_limit integer) TO service_role;


--
-- Name: FUNCTION suggestion_prior(_item_id uuid, _placement text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.suggestion_prior(_item_id uuid, _placement text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.suggestion_prior(_item_id uuid, _placement text) TO service_role;


--
-- Name: FUNCTION sync_order_status_from_items(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.sync_order_status_from_items() TO anon;
GRANT ALL ON FUNCTION public.sync_order_status_from_items() TO authenticated;
GRANT ALL ON FUNCTION public.sync_order_status_from_items() TO service_role;


--
-- Name: FUNCTION touch_session(_id uuid, _token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.touch_session(_id uuid, _token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.touch_session(_id uuid, _token text) TO anon;
GRANT ALL ON FUNCTION public.touch_session(_id uuid, _token text) TO authenticated;
GRANT ALL ON FUNCTION public.touch_session(_id uuid, _token text) TO service_role;


--
-- Name: FUNCTION trg_reco_learn(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_reco_learn() FROM PUBLIC;
GRANT ALL ON FUNCTION public.trg_reco_learn() TO service_role;


--
-- Name: FUNCTION trg_reco_learner_changed(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_reco_learner_changed() FROM PUBLIC;
GRANT ALL ON FUNCTION public.trg_reco_learner_changed() TO service_role;


--
-- Name: FUNCTION two_proportion_interval(_x_a bigint, _n_a bigint, _x_b bigint, _n_b bigint); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.two_proportion_interval(_x_a bigint, _n_a bigint, _x_b bigint, _n_b bigint) TO anon;
GRANT ALL ON FUNCTION public.two_proportion_interval(_x_a bigint, _n_a bigint, _x_b bigint, _n_b bigint) TO authenticated;
GRANT ALL ON FUNCTION public.two_proportion_interval(_x_a bigint, _n_a bigint, _x_b bigint, _n_b bigint) TO service_role;


--
-- Name: FUNCTION update_updated_at_column(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.update_updated_at_column() TO anon;
GRANT ALL ON FUNCTION public.update_updated_at_column() TO authenticated;
GRANT ALL ON FUNCTION public.update_updated_at_column() TO service_role;


--
-- Name: FUNCTION use_venue(_venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.use_venue(_venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.use_venue(_venue uuid) TO service_role;


--
-- Name: FUNCTION validate_rating(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.validate_rating() TO anon;
GRANT ALL ON FUNCTION public.validate_rating() TO authenticated;
GRANT ALL ON FUNCTION public.validate_rating() TO service_role;


--
-- Name: FUNCTION validate_server_rating(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.validate_server_rating() TO anon;
GRANT ALL ON FUNCTION public.validate_server_rating() TO authenticated;
GRANT ALL ON FUNCTION public.validate_server_rating() TO service_role;


--
-- Name: FUNCTION venue_menu_item_ids(_venue uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.venue_menu_item_ids(_venue uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.venue_menu_item_ids(_venue uuid) TO authenticated;
GRANT ALL ON FUNCTION public.venue_menu_item_ids(_venue uuid) TO service_role;


--
-- Name: FUNCTION verify_waiter_pin(_waiter_id uuid, _pin text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.verify_waiter_pin(_waiter_id uuid, _pin text) TO anon;
GRANT ALL ON FUNCTION public.verify_waiter_pin(_waiter_id uuid, _pin text) TO authenticated;
GRANT ALL ON FUNCTION public.verify_waiter_pin(_waiter_id uuid, _pin text) TO service_role;


--
-- Name: FUNCTION welch_interval(_mean_a numeric, _var_a numeric, _n_a bigint, _mean_b numeric, _var_b numeric, _n_b bigint); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.welch_interval(_mean_a numeric, _var_a numeric, _n_a bigint, _mean_b numeric, _var_b numeric, _n_b bigint) TO anon;
GRANT ALL ON FUNCTION public.welch_interval(_mean_a numeric, _var_a numeric, _n_a bigint, _mean_b numeric, _var_b numeric, _n_b bigint) TO authenticated;
GRANT ALL ON FUNCTION public.welch_interval(_mean_a numeric, _var_a numeric, _n_a bigint, _mean_b numeric, _var_b numeric, _n_b bigint) TO service_role;


--
-- Name: FUNCTION wilson_interval(_p numeric, _n numeric, _z numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.wilson_interval(_p numeric, _n numeric, _z numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.wilson_interval(_p numeric, _n numeric, _z numeric) TO authenticated;
GRANT ALL ON FUNCTION public.wilson_interval(_p numeric, _n numeric, _z numeric) TO service_role;


--
-- Name: FUNCTION wilson_lower(_successes integer, _trials integer, _z numeric); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.wilson_lower(_successes integer, _trials integer, _z numeric) TO anon;
GRANT ALL ON FUNCTION public.wilson_lower(_successes integer, _trials integer, _z numeric) TO authenticated;
GRANT ALL ON FUNCTION public.wilson_lower(_successes integer, _trials integer, _z numeric) TO service_role;


--
-- Name: FUNCTION write_audit(_action text, _entity_type text, _entity_id uuid, _before jsonb, _after jsonb, _reason text, _actor_label text, _correlation_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.write_audit(_action text, _entity_type text, _entity_id uuid, _before jsonb, _after jsonb, _reason text, _actor_label text, _correlation_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.write_audit(_action text, _entity_type text, _entity_id uuid, _before jsonb, _after jsonb, _reason text, _actor_label text, _correlation_id text) TO service_role;


--
-- Name: TABLE analytics_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.analytics_events TO authenticated;
GRANT ALL ON TABLE public.analytics_events TO service_role;


--
-- Name: SEQUENCE analytics_events_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.analytics_events_id_seq TO anon;
GRANT ALL ON SEQUENCE public.analytics_events_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.analytics_events_id_seq TO service_role;


--
-- Name: TABLE audit_log; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE ON TABLE public.audit_log TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE ON TABLE public.audit_log TO authenticated;
GRANT ALL ON TABLE public.audit_log TO service_role;


--
-- Name: TABLE bill_requests; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.bill_requests TO anon;
GRANT ALL ON TABLE public.bill_requests TO authenticated;
GRANT ALL ON TABLE public.bill_requests TO service_role;


--
-- Name: TABLE categories; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.categories TO anon;
GRANT ALL ON TABLE public.categories TO authenticated;
GRANT ALL ON TABLE public.categories TO service_role;


--
-- Name: TABLE orders; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.orders TO anon;
GRANT ALL ON TABLE public.orders TO authenticated;
GRANT ALL ON TABLE public.orders TO service_role;


--
-- Name: TABLE completed_orders; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.completed_orders TO anon;
GRANT ALL ON TABLE public.completed_orders TO authenticated;
GRANT ALL ON TABLE public.completed_orders TO service_role;


--
-- Name: TABLE experiments; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.experiments TO anon;
GRANT ALL ON TABLE public.experiments TO authenticated;
GRANT ALL ON TABLE public.experiments TO service_role;


--
-- Name: TABLE guest_profiles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.guest_profiles TO authenticated;
GRANT ALL ON TABLE public.guest_profiles TO service_role;


--
-- Name: TABLE item_section_share; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.item_section_share TO authenticated;
GRANT ALL ON TABLE public.item_section_share TO service_role;


--
-- Name: TABLE maintenance_runs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.maintenance_runs TO authenticated;
GRANT ALL ON TABLE public.maintenance_runs TO service_role;


--
-- Name: TABLE menu_combo_options; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.menu_combo_options TO anon;
GRANT ALL ON TABLE public.menu_combo_options TO authenticated;
GRANT ALL ON TABLE public.menu_combo_options TO service_role;


--
-- Name: TABLE menu_combo_slots; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.menu_combo_slots TO anon;
GRANT ALL ON TABLE public.menu_combo_slots TO authenticated;
GRANT ALL ON TABLE public.menu_combo_slots TO service_role;


--
-- Name: TABLE menu_item_affinity; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.menu_item_affinity TO authenticated;
GRANT ALL ON TABLE public.menu_item_affinity TO service_role;


--
-- Name: TABLE menu_item_availability_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.menu_item_availability_log TO authenticated;
GRANT ALL ON TABLE public.menu_item_availability_log TO service_role;


--
-- Name: SEQUENCE menu_item_availability_log_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.menu_item_availability_log_id_seq TO anon;
GRANT ALL ON SEQUENCE public.menu_item_availability_log_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.menu_item_availability_log_id_seq TO service_role;


--
-- Name: TABLE menu_item_prep_stats; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.menu_item_prep_stats TO anon;
GRANT ALL ON TABLE public.menu_item_prep_stats TO authenticated;
GRANT ALL ON TABLE public.menu_item_prep_stats TO service_role;


--
-- Name: TABLE menu_item_recommendations; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.menu_item_recommendations TO authenticated;
GRANT ALL ON TABLE public.menu_item_recommendations TO service_role;


--
-- Name: TABLE menu_machine_translations; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.menu_machine_translations TO service_role;


--
-- Name: TABLE order_code_counters; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.order_code_counters TO service_role;


--
-- Name: TABLE order_items; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.order_items TO anon;
GRANT ALL ON TABLE public.order_items TO authenticated;
GRANT ALL ON TABLE public.order_items TO service_role;


--
-- Name: TABLE order_refunds; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.order_refunds TO authenticated;
GRANT ALL ON TABLE public.order_refunds TO service_role;


--
-- Name: TABLE payment_callback_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.payment_callback_events TO authenticated;
GRANT ALL ON TABLE public.payment_callback_events TO service_role;


--
-- Name: TABLE payment_transactions; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.payment_transactions TO anon;
GRANT ALL ON TABLE public.payment_transactions TO authenticated;
GRANT ALL ON TABLE public.payment_transactions TO service_role;


--
-- Name: TABLE printers; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.printers TO authenticated;
GRANT ALL ON TABLE public.printers TO service_role;


--
-- Name: TABLE ratings; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.ratings TO anon;
GRANT ALL ON TABLE public.ratings TO authenticated;
GRANT ALL ON TABLE public.ratings TO service_role;


--
-- Name: TABLE reco_clash; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.reco_clash TO authenticated;
GRANT ALL ON TABLE public.reco_clash TO service_role;


--
-- Name: TABLE reco_fit; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.reco_fit TO authenticated;
GRANT ALL ON TABLE public.reco_fit TO service_role;


--
-- Name: TABLE reco_learned_visits; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.reco_learned_visits TO authenticated;
GRANT ALL ON TABLE public.reco_learned_visits TO service_role;


--
-- Name: TABLE reco_learning; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.reco_learning TO authenticated;
GRANT ALL ON TABLE public.reco_learning TO service_role;


--
-- Name: TABLE recommendation_decisions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.recommendation_decisions TO anon;
GRANT ALL ON TABLE public.recommendation_decisions TO authenticated;
GRANT ALL ON TABLE public.recommendation_decisions TO service_role;


--
-- Name: TABLE recommendation_impressions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.recommendation_impressions TO anon;
GRANT ALL ON TABLE public.recommendation_impressions TO authenticated;
GRANT ALL ON TABLE public.recommendation_impressions TO service_role;


--
-- Name: TABLE reservation_alert_phones; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.reservation_alert_phones TO authenticated;
GRANT ALL ON TABLE public.reservation_alert_phones TO service_role;


--
-- Name: TABLE reservation_messages; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.reservation_messages TO service_role;
GRANT SELECT ON TABLE public.reservation_messages TO authenticated;


--
-- Name: TABLE reservations; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.reservations TO service_role;
GRANT SELECT ON TABLE public.reservations TO authenticated;


--
-- Name: TABLE restaurant_settings; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.restaurant_settings TO anon;
GRANT ALL ON TABLE public.restaurant_settings TO authenticated;
GRANT ALL ON TABLE public.restaurant_settings TO service_role;


--
-- Name: TABLE section_assignments; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.section_assignments TO anon;
GRANT ALL ON TABLE public.section_assignments TO authenticated;
GRANT ALL ON TABLE public.section_assignments TO service_role;


--
-- Name: TABLE sections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.sections TO anon;
GRANT ALL ON TABLE public.sections TO authenticated;
GRANT ALL ON TABLE public.sections TO service_role;


--
-- Name: TABLE server_ratings; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.server_ratings TO anon;
GRANT ALL ON TABLE public.server_ratings TO authenticated;
GRANT ALL ON TABLE public.server_ratings TO service_role;


--
-- Name: TABLE session_experiment_assignment; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.session_experiment_assignment TO anon;
GRANT ALL ON TABLE public.session_experiment_assignment TO authenticated;
GRANT ALL ON TABLE public.session_experiment_assignment TO service_role;


--
-- Name: TABLE session_item_affinity; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.session_item_affinity TO anon;
GRANT ALL ON TABLE public.session_item_affinity TO authenticated;
GRANT ALL ON TABLE public.session_item_affinity TO service_role;


--
-- Name: TABLE session_join_requests; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.session_join_requests TO anon;
GRANT ALL ON TABLE public.session_join_requests TO authenticated;
GRANT ALL ON TABLE public.session_join_requests TO service_role;


--
-- Name: TABLE session_outcomes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.session_outcomes TO anon;
GRANT ALL ON TABLE public.session_outcomes TO authenticated;
GRANT ALL ON TABLE public.session_outcomes TO service_role;


--
-- Name: TABLE shift_closes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.shift_closes TO anon;
GRANT ALL ON TABLE public.shift_closes TO authenticated;
GRANT ALL ON TABLE public.shift_closes TO service_role;


--
-- Name: TABLE staff_push_sent; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.staff_push_sent TO service_role;


--
-- Name: TABLE staff_push_subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.staff_push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.staff_push_subscriptions TO service_role;


--
-- Name: TABLE subcategories; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.subcategories TO anon;
GRANT ALL ON TABLE public.subcategories TO authenticated;
GRANT ALL ON TABLE public.subcategories TO service_role;


--
-- Name: TABLE subcategory_affinity; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.subcategory_affinity TO authenticated;
GRANT ALL ON TABLE public.subcategory_affinity TO service_role;


--
-- Name: TABLE suggestion_context_stats; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.suggestion_context_stats TO authenticated;
GRANT ALL ON TABLE public.suggestion_context_stats TO service_role;


--
-- Name: TABLE suggestion_conversions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.suggestion_conversions TO authenticated;
GRANT ALL ON TABLE public.suggestion_conversions TO service_role;


--
-- Name: TABLE suggestion_priors; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.suggestion_priors TO authenticated;
GRANT ALL ON TABLE public.suggestion_priors TO service_role;


--
-- Name: TABLE suggestion_stats; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.suggestion_stats TO authenticated;
GRANT ALL ON TABLE public.suggestion_stats TO service_role;


--
-- Name: TABLE user_roles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_roles TO anon;
GRANT ALL ON TABLE public.user_roles TO authenticated;
GRANT ALL ON TABLE public.user_roles TO service_role;


--
-- Name: TABLE venues; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.venues TO anon;
GRANT ALL ON TABLE public.venues TO authenticated;
GRANT ALL ON TABLE public.venues TO service_role;


--
-- Name: TABLE waiter_calls; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE ON TABLE public.waiter_calls TO anon;
GRANT ALL ON TABLE public.waiter_calls TO authenticated;
GRANT ALL ON TABLE public.waiter_calls TO service_role;


--
-- Name: TABLE waiters; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.waiters TO anon;
GRANT ALL ON TABLE public.waiters TO authenticated;
GRANT ALL ON TABLE public.waiters TO service_role;


--
-- Storage: the bucket menu photos are uploaded to, and who may change it.
--

INSERT INTO storage.buckets (id, name, public) VALUES ('menu-images', 'menu-images', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Admins can delete menu images" ON storage.objects;
CREATE POLICY "Admins can delete menu images" ON storage.objects FOR DELETE TO authenticated
  USING (((bucket_id = 'menu-images'::text) AND public.can_manage_menu_image(name)));

DROP POLICY IF EXISTS "Admins can update menu images" ON storage.objects;
CREATE POLICY "Admins can update menu images" ON storage.objects FOR UPDATE TO authenticated
  USING (((bucket_id = 'menu-images'::text) AND public.can_manage_menu_image(name)))
  WITH CHECK (((bucket_id = 'menu-images'::text) AND public.can_manage_menu_image(name)));

DROP POLICY IF EXISTS "Admins can upload menu images" ON storage.objects;
CREATE POLICY "Admins can upload menu images" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (((bucket_id = 'menu-images'::text) AND public.can_manage_menu_image(name)));

DROP POLICY IF EXISTS "Admins see their restaurant's menu images" ON storage.objects;
CREATE POLICY "Admins see their restaurant's menu images" ON storage.objects FOR SELECT TO authenticated
  USING (((bucket_id = 'menu-images'::text) AND public.can_manage_menu_image(name)));

--
-- Realtime: the tables staff screens follow live.
--

DO $pub$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.bill_requests; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.order_items; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.order_ticket_events; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.orders; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.restaurant_settings; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.session_join_requests; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.table_sessions (id, table_id, is_active, opened_at, closed_at, guest_name, assigned_waiter_id, first_order_at, last_heartbeat_at); EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.tables (id, table_number, status, created_at, section_id); EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.waiter_calls; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $pub$;

--
-- Scheduled jobs (pg_cron, where the project has it).
--

DO $cron$
BEGIN
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
       AND EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
      EXECUTE 'CREATE EXTENSION IF NOT EXISTS pg_cron';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron could not be enabled here (%)', SQLERRM;
  END;

  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      EXECUTE $q$SELECT cron.schedule('tirumi-daily-maintenance', '30 2 * * *', 'SELECT public.run_scheduled_maintenance()')$q$;
      EXECUTE $q$SELECT cron.schedule('tirumi-learning-refresh', '*/15 * * * *', 'SELECT public.run_scheduled_learning_refresh()')$q$;
      EXECUTE $q$SELECT cron.schedule('tirumi-close-tables', '10 3 * * *', 'SELECT public.run_scheduled_table_close()')$q$;
      EXECUTE $q$SELECT cron.schedule('tirumi-reservations', '* * * * *', 'SELECT public.run_scheduled_reservation_sweep()')$q$;
      EXECUTE $q$SELECT cron.schedule('tirumi-reco-measuring', '*/15 * * * *', 'SELECT public.run_scheduled_reco_measuring()')$q$;
      RAISE NOTICE 'scheduled jobs set with pg_cron';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron is installed but the jobs could not be scheduled (%)', SQLERRM;
    END;
  ELSE
    RAISE NOTICE 'pg_cron is not available: run the public.run_scheduled_* functions from another scheduler';
  END IF;
END $cron$;

RESET check_function_bodies;
RESET client_min_messages;
RESET xmloption;
RESET default_tablespace;
RESET default_table_access_method;
