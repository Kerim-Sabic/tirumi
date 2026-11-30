-- Fast onboarding (integration i2, task t118): an owner gets from an empty restaurant to a first real
-- order. docs/architecture/phase1.md 2.9 (idempotency), 2.10 (audit), 2.12 (feature folders).
--
--   admin_import_menu(_payload, _mode, _idempotency_key)
--       The menu import's one write. Creates or merges categories, sections (subcategories) and dishes
--       in one transaction. Merge is by normalised name (lower case, spaces collapsed), so the same file
--       run twice changes nothing the second time. 'add' keeps what the restaurant already has: a dish
--       that exists is skipped (or, if the row says on_duplicate 'update', gets the new price).
--       'replace' is for a restaurant with no order yet: its menu goes to the bin (the editor's own
--       soft delete, admin_delete_menu_entry, so it can be restored) and the file becomes the menu.
--       Allergens and diet tags are taken only as the owner confirmed them in the review: the client
--       sends none it was not told to; here they must be from the app's lists.
--       Audit 'menu.imported', event menu.changed.
--   admin_get_onboarding()
--       Everything the "Get ready to open" page needs, from data: counts, settings, the test order.
--   admin_onboarding_mark(_step, _done, _idempotency_key)
--       The steps no data can show (QR codes printed, screens opened): the owner says so.
--   admin_onboarding_test_start / admin_onboarding_test_finish
--       The test order. The first picks the lowest-numbered table nobody is sitting at and remembers
--       when the test began; the second cancels what was ordered there since (cancel_order: no money
--       moved, D's stock trigger gives back what the kitchen had not started, completed_orders never
--       counted a cancelled order) and frees the table.
--   admin_go_live(_idempotency_key)
--       Marks the restaurant live (venues.is_live) once it has a menu and tables.
--
-- References only the baseline, W0 (idem_*, emit_event, write_audit), E's cancel_order and
-- staff_close_session (both on main) and its own objects.

-- ---------------------------------------------------------------------------------------------
-- What each restaurant has done of the checklist that no table of its own shows.
-- ---------------------------------------------------------------------------------------------
CREATE TABLE public.onboarding_state (
    venue_id uuid PRIMARY KEY REFERENCES public.venues(id) ON DELETE CASCADE,
    marks jsonb NOT NULL DEFAULT '{}'::jsonb,
    test_table_id uuid,
    test_started_at timestamptz,
    test_seen_at timestamptz,
    test_cleared_at timestamptz,
    live_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT onboarding_state_marks_check CHECK (jsonb_typeof(marks) = 'object')
);
COMMENT ON TABLE public.onboarding_state IS 'The "Get ready to open" checklist: the steps the owner confirmed by hand and the test order. Written by the admin_onboarding_* functions only.';

ALTER TABLE public.onboarding_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read their onboarding" ON public.onboarding_state FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
REVOKE ALL ON TABLE public.onboarding_state FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.onboarding_state TO authenticated;
GRANT ALL ON TABLE public.onboarding_state TO service_role;

-- ---------------------------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------------------------

/** A name as it is compared when merging: lower case, spaces collapsed. */
CREATE FUNCTION public.onboarding_norm(_s text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT lower(btrim(regexp_replace(COALESCE(_s, ''), '\s+', ' ', 'g')));
$$;

/** The request's restaurant, for one of its admins; sets it as the restaurant of this transaction. */
CREATE FUNCTION public.onboarding_admin_venue() RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF auth.uid() IS NULL OR v_venue IS NULL OR NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager of this restaurant can do this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  RETURN v_venue;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- admin_import_menu
-- ---------------------------------------------------------------------------------------------

/**
 * _payload: { source: 'csv'|'xlsx'|'pdf'|'photo'|'text'|'manual', source_name?: text,
 *             rows: [{ category, category_bs?, category_ar?, section, section_bs?, section_ar?,
 *                      name, name_bs?, name_ar?, description?, description_bs?, description_ar?,
 *                      price_minor, station?, meal_role?, allergens?[], dietary_tags?[], portion_note?,
 *                      on_duplicate?: 'skip'|'update' }] }
 * Returns { import_id, mode, categories_created, sections_created, items_created, items_updated,
 *           items_skipped, replaced: { categories, items } }.
 */
CREATE FUNCTION public.admin_import_menu(_payload jsonb, _mode text DEFAULT 'add', _idempotency_key text DEFAULT NULL)
    RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_replay jsonb;
  v_rows jsonb;
  v_row jsonb;
  v_n int;
  v_allergens text[] := ARRAY['gluten','dairy','eggs','fish','shellfish','nuts','peanuts','soy','sesame','celery','mustard','sulphites'];
  v_diets text[] := ARRAY['vegetarian','vegan','spicy','gluten_free','dairy_free','contains_nuts'];
  v_roles text[] := ARRAY['starter','main','side','dessert','hot_drink','cold_drink'];
  v_cat_name text;
  v_sec_name text;
  v_name text;
  v_price bigint;
  v_station text;
  v_role text;
  v_arr text[];
  v_cat uuid;
  v_sec uuid;
  v_item uuid;
  v_old_price numeric;
  v_old_desc text;
  v_new_price numeric;
  v_dupe text;
  v_import_id uuid := gen_random_uuid();
  v_cats_new int := 0;
  v_secs_new int := 0;
  v_items_new int := 0;
  v_items_upd int := 0;
  v_items_skip int := 0;
  v_replaced_cats int := 0;
  v_replaced_items int := 0;
  v_ids uuid[] := '{}';
  v_cat_ids uuid[];
  v_c record;
  v_result jsonb;
BEGIN
  v_venue := public.onboarding_admin_venue();
  IF jsonb_typeof(_payload) IS DISTINCT FROM 'object' OR jsonb_typeof(_payload -> 'rows') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'A menu to import is needed: { rows: [...] }' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _mode NOT IN ('add', 'replace') THEN
    RAISE EXCEPTION 'The mode is add or replace' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_rows := _payload -> 'rows';
  v_n := jsonb_array_length(v_rows);
  IF v_n < 1 THEN
    RAISE EXCEPTION 'There are no dishes to import' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_n > 1000 THEN
    RAISE EXCEPTION 'A menu of more than 1000 dishes is imported in parts' USING ERRCODE = 'program_limit_exceeded';
  END IF;

  v_replay := public.idem_begin('admin_import_menu', _idempotency_key, jsonb_build_object('payload', _payload, 'mode', _mode));
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  -- Check every row before anything is written, so a bad file changes nothing.
  FOR v_row, v_n IN SELECT value, ordinality FROM jsonb_array_elements(v_rows) WITH ORDINALITY LOOP
    IF jsonb_typeof(v_row) <> 'object' THEN
      RAISE EXCEPTION 'Row %: it is not a dish', v_n USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_name := btrim(COALESCE(v_row ->> 'name', ''));
    IF v_name = '' OR char_length(v_name) > 120 THEN
      RAISE EXCEPTION 'Row %: the dish needs a name of up to 120 characters', v_n USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF btrim(COALESCE(v_row ->> 'category', '')) = '' OR char_length(btrim(v_row ->> 'category')) > 60
       OR btrim(COALESCE(v_row ->> 'section', '')) = '' OR char_length(btrim(v_row ->> 'section')) > 60 THEN
      RAISE EXCEPTION 'Row % (%): it needs a category and a section of up to 60 characters', v_n, v_name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF jsonb_typeof(v_row -> 'price_minor') IS DISTINCT FROM 'number'
       OR (v_row ->> 'price_minor')::numeric <> trunc((v_row ->> 'price_minor')::numeric)
       OR (v_row ->> 'price_minor')::numeric < 0 OR (v_row ->> 'price_minor')::numeric > 9999999 THEN
      RAISE EXCEPTION 'Row % (%): the price must be a whole number of minor units from 0 to 9999999', v_n, v_name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_row ->> 'station' IS NOT NULL AND v_row ->> 'station' NOT IN ('kitchen', 'bar') THEN
      RAISE EXCEPTION 'Row % (%): the station is kitchen or bar', v_n, v_name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_row ->> 'meal_role' IS NOT NULL AND NOT (v_row ->> 'meal_role') = ANY (v_roles) THEN
      RAISE EXCEPTION 'Row % (%): "%" is not a kind of dish', v_n, v_name, v_row ->> 'meal_role' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_row ->> 'on_duplicate' IS NOT NULL AND v_row ->> 'on_duplicate' NOT IN ('skip', 'update') THEN
      RAISE EXCEPTION 'Row % (%): on_duplicate is skip or update', v_n, v_name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF jsonb_typeof(COALESCE(v_row -> 'allergens', '[]'::jsonb)) <> 'array'
       OR jsonb_typeof(COALESCE(v_row -> 'dietary_tags', '[]'::jsonb)) <> 'array' THEN
      RAISE EXCEPTION 'Row % (%): allergens and dietary_tags are lists', v_n, v_name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(v_row -> 'allergens', '[]'::jsonb)) a WHERE NOT a = ANY (v_allergens)) THEN
      RAISE EXCEPTION 'Row % (%): an allergen the app does not know', v_n, v_name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(v_row -> 'dietary_tags', '[]'::jsonb)) a WHERE NOT a = ANY (v_diets)) THEN
      RAISE EXCEPTION 'Row % (%): a dietary tag the app does not know', v_n, v_name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF char_length(COALESCE(v_row ->> 'description', '')) > 500 OR char_length(COALESCE(v_row ->> 'description_bs', '')) > 500
       OR char_length(COALESCE(v_row ->> 'description_ar', '')) > 500 THEN
      RAISE EXCEPTION 'Row % (%): a description is at most 500 characters', v_n, v_name USING ERRCODE = 'invalid_parameter_value';
    END IF;
  END LOOP;

  IF _mode = 'replace' THEN
    -- Only before the first order: afterwards the menu is what the orders were made from.
    IF EXISTS (SELECT 1 FROM public.orders WHERE venue_id = v_venue) THEN
      RAISE EXCEPTION 'The menu can only be replaced before the first order: add to it instead' USING ERRCODE = 'object_not_in_prerequisite_state';
    END IF;
    SELECT array_agg(id) INTO v_cat_ids FROM public.categories WHERE venue_id = v_venue AND deleted_at IS NULL;
    SELECT count(*)::int INTO v_replaced_items FROM public.menu_items WHERE venue_id = v_venue AND deleted_at IS NULL;
    FOR v_c IN SELECT unnest(COALESCE(v_cat_ids, '{}'::uuid[])) AS id LOOP
      PERFORM public.admin_delete_menu_entry('category', v_c.id);
      v_replaced_cats := v_replaced_cats + 1;
    END LOOP;
  END IF;

  FOR v_row IN SELECT value FROM jsonb_array_elements(v_rows) LOOP
    v_cat_name := btrim(v_row ->> 'category');
    v_sec_name := btrim(v_row ->> 'section');
    v_name := btrim(v_row ->> 'name');
    v_price := (v_row ->> 'price_minor')::bigint;
    v_station := COALESCE(v_row ->> 'station', 'kitchen');
    v_role := v_row ->> 'meal_role';

    -- Course
    SELECT id INTO v_cat FROM public.categories
     WHERE venue_id = v_venue AND deleted_at IS NULL AND public.onboarding_norm(name) = public.onboarding_norm(v_cat_name)
     ORDER BY created_at, id LIMIT 1;
    IF v_cat IS NULL THEN
      INSERT INTO public.categories(name, name_bs, name_ar, sort_order, venue_id)
      VALUES (v_cat_name, NULLIF(btrim(COALESCE(v_row ->> 'category_bs', '')), ''), NULLIF(btrim(COALESCE(v_row ->> 'category_ar', '')), ''),
              COALESCE((SELECT max(sort_order) + 1 FROM public.categories WHERE venue_id = v_venue AND deleted_at IS NULL), 0), v_venue)
      RETURNING id INTO v_cat;
      v_cats_new := v_cats_new + 1;
    END IF;

    -- Section
    SELECT id INTO v_sec FROM public.subcategories
     WHERE category_id = v_cat AND deleted_at IS NULL AND public.onboarding_norm(name) = public.onboarding_norm(v_sec_name)
     ORDER BY created_at, id LIMIT 1;
    IF v_sec IS NULL THEN
      INSERT INTO public.subcategories(category_id, name, name_bs, name_ar, sort_order, venue_id)
      VALUES (v_cat, v_sec_name, NULLIF(btrim(COALESCE(v_row ->> 'section_bs', '')), ''), NULLIF(btrim(COALESCE(v_row ->> 'section_ar', '')), ''),
              COALESCE((SELECT max(sort_order) + 1 FROM public.subcategories WHERE category_id = v_cat AND deleted_at IS NULL), 0), v_venue)
      RETURNING id INTO v_sec;
      v_secs_new := v_secs_new + 1;
    END IF;

    -- Dish: the same name anywhere on the menu is the same dish.
    SELECT id, price, description INTO v_item, v_old_price, v_old_desc FROM public.menu_items
     WHERE venue_id = v_venue AND deleted_at IS NULL AND public.onboarding_norm(name) = public.onboarding_norm(v_name)
     ORDER BY created_at, id LIMIT 1;
    IF v_item IS NOT NULL THEN
      v_new_price := public.from_minor(v_price);
      IF COALESCE(v_row ->> 'on_duplicate', 'skip') = 'update'
         AND (v_old_price IS DISTINCT FROM v_new_price OR (NULLIF(btrim(COALESCE(v_old_desc, '')), '') IS NULL AND NULLIF(btrim(COALESCE(v_row ->> 'description', '')), '') IS NOT NULL)) THEN
        UPDATE public.menu_items
           SET price = v_new_price,
               description = COALESCE(NULLIF(btrim(COALESCE(description, '')), ''), NULLIF(btrim(COALESCE(v_row ->> 'description', '')), ''))
         WHERE id = v_item;
        v_items_upd := v_items_upd + 1;
      ELSE
        v_items_skip := v_items_skip + 1;
      END IF;
      CONTINUE;
    END IF;

    SELECT COALESCE(array_agg(a), '{}') INTO v_arr FROM jsonb_array_elements_text(COALESCE(v_row -> 'allergens', '[]'::jsonb)) a;
    INSERT INTO public.menu_items(subcategory_id, name, name_bs, name_ar, description, description_bs, description_ar, price, station,
                                  meal_role, allergens, dietary_tags, portion_note, sort_order, is_available, venue_id)
    VALUES (v_sec, v_name,
            NULLIF(btrim(COALESCE(v_row ->> 'name_bs', '')), ''), NULLIF(btrim(COALESCE(v_row ->> 'name_ar', '')), ''),
            NULLIF(btrim(COALESCE(v_row ->> 'description', '')), ''), NULLIF(btrim(COALESCE(v_row ->> 'description_bs', '')), ''),
            NULLIF(btrim(COALESCE(v_row ->> 'description_ar', '')), ''),
            public.from_minor(v_price), v_station,
            v_role::public.meal_role, v_arr,
            COALESCE((SELECT array_agg(a) FROM jsonb_array_elements_text(COALESCE(v_row -> 'dietary_tags', '[]'::jsonb)) a), '{}'),
            NULLIF(btrim(COALESCE(v_row ->> 'portion_note', '')), ''),
            COALESCE((SELECT max(sort_order) + 1 FROM public.menu_items WHERE subcategory_id = v_sec AND deleted_at IS NULL), 0), true, v_venue)
    RETURNING id INTO v_item;
    v_items_new := v_items_new + 1;
    v_ids := v_ids || v_item;
  END LOOP;

  v_result := jsonb_build_object(
    'import_id', v_import_id, 'mode', _mode, 'source', COALESCE(_payload ->> 'source', 'manual'),
    'categories_created', v_cats_new, 'sections_created', v_secs_new,
    'items_created', v_items_new, 'items_updated', v_items_upd, 'items_skipped', v_items_skip,
    'replaced', jsonb_build_object('categories', v_replaced_cats, 'items', v_replaced_items));

  PERFORM public.write_audit('menu.imported', 'menu_import', v_import_id, NULL,
    v_result || jsonb_build_object('source_name', left(COALESCE(_payload ->> 'source_name', ''), 120)), NULL, NULL, _idempotency_key);
  IF v_items_new + v_items_upd + v_replaced_items > 0 THEN
    PERFORM public.emit_event('menu.changed', 'menu_import', v_import_id,
      jsonb_build_object('menu_item_ids', to_jsonb(v_ids[1:500]), 'source', COALESCE(_payload ->> 'source', 'manual')), _idempotency_key);
  END IF;
  RETURN public.idem_finish('admin_import_menu', _idempotency_key, v_result);
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- The checklist
-- ---------------------------------------------------------------------------------------------

/** One row of state for the restaurant, made when first needed. */
CREATE FUNCTION public.onboarding_state_row(_venue uuid) RETURNS public.onboarding_state
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_row public.onboarding_state;
BEGIN
  INSERT INTO public.onboarding_state(venue_id) VALUES (_venue) ON CONFLICT (venue_id) DO NOTHING;
  SELECT * INTO v_row FROM public.onboarding_state WHERE venue_id = _venue;
  RETURN v_row;
END;
$$;

/** The test order of the restaurant, if there is one: the latest order at the test table since the test began. */
CREATE FUNCTION public.onboarding_test_order(_venue uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT to_jsonb(t) FROM (
    SELECT o.id, o.order_code AS code, o.status::text AS status, o.created_at,
           o.released_to_kitchen_at, o.total,
           EXISTS (SELECT 1 FROM public.order_ticket_events e WHERE e.order_id = o.id) AS has_ticket
      FROM public.onboarding_state s
      JOIN public.table_sessions ts ON ts.table_id = s.test_table_id
      JOIN public.orders o ON o.table_session_id = ts.id
     WHERE s.venue_id = _venue AND s.test_started_at IS NOT NULL AND o.created_at >= s.test_started_at
     ORDER BY o.created_at DESC LIMIT 1
  ) t;
$$;

CREATE FUNCTION public.admin_get_onboarding() RETURNS jsonb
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
      'tables', (SELECT count(*) FROM public.tables WHERE venue_id = v_venue),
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

/** Steps the owner confirms by hand: 'qr' (codes printed and placed), 'screens' (a kitchen display was opened). */
CREATE FUNCTION public.admin_onboarding_mark(_step text, _done boolean DEFAULT true, _idempotency_key text DEFAULT NULL)
    RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_replay jsonb;
  v_state public.onboarding_state;
  v_result jsonb;
BEGIN
  v_venue := public.onboarding_admin_venue();
  IF _step NOT IN ('qr', 'screens') THEN
    RAISE EXCEPTION 'Unknown step: %', _step USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_replay := public.idem_begin('admin_onboarding_mark', _idempotency_key, jsonb_build_object('step', _step, 'done', _done));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  v_state := public.onboarding_state_row(v_venue);
  UPDATE public.onboarding_state
     SET marks = CASE WHEN COALESCE(_done, true) THEN marks || jsonb_build_object(_step, now()) ELSE marks - _step END,
         updated_at = now()
   WHERE venue_id = v_venue
   RETURNING marks INTO v_result;
  PERFORM public.write_audit('onboarding.marked', 'onboarding', v_venue, NULL,
    jsonb_build_object('step', _step, 'done', COALESCE(_done, true)), NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_onboarding_mark', _idempotency_key, jsonb_build_object('marks', v_result));
END;
$$;

/** Starts a test order: the lowest-numbered table nobody is sitting at. */
CREATE FUNCTION public.admin_onboarding_test_start(_idempotency_key text DEFAULT NULL) RETURNS jsonb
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
   WHERE t.venue_id = v_venue
     AND NOT EXISTS (SELECT 1 FROM public.table_sessions s WHERE s.table_id = t.id AND s.is_active)
   ORDER BY t.table_number LIMIT 1;
  IF v_table.id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.tables WHERE venue_id = v_venue) THEN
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

/**
 * Ends the test: what was ordered at the test table since it began is cancelled (cancel_order, as a
 * manager: no payment was made, so no money moves; D's trigger gives back stock the kitchen had not
 * started) and the table is freed. The step stays done.
 */
CREATE FUNCTION public.admin_onboarding_test_finish(_idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_replay jsonb;
  v_state public.onboarding_state;
  v_order record;
  v_session record;
  v_cancelled int := 0;
  v_seen boolean := false;
  v_result jsonb;
BEGIN
  v_venue := public.onboarding_admin_venue();
  v_replay := public.idem_begin('admin_onboarding_test_finish', _idempotency_key, '{}'::jsonb);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  v_state := public.onboarding_state_row(v_venue);
  IF v_state.test_table_id IS NULL OR v_state.test_started_at IS NULL THEN
    RAISE EXCEPTION 'No test order was started' USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  FOR v_order IN
    SELECT o.id, o.status, o.payment_status
      FROM public.orders o JOIN public.table_sessions s ON s.id = o.table_session_id
     WHERE s.table_id = v_state.test_table_id AND o.venue_id = v_venue AND o.created_at >= v_state.test_started_at
     ORDER BY o.created_at
  LOOP
    v_seen := true;
    IF v_order.status <> 'cancelled' THEN
      IF v_order.payment_status = 'paid' THEN
        RAISE EXCEPTION 'The test order was paid: refund it in Orders instead' USING ERRCODE = 'object_not_in_prerequisite_state';
      END IF;
      PERFORM public.cancel_order(v_order.id, 'Test order from the setup checklist');
      v_cancelled := v_cancelled + 1;
    END IF;
  END LOOP;

  FOR v_session IN SELECT id FROM public.table_sessions WHERE table_id = v_state.test_table_id AND is_active LOOP
    PERFORM public.staff_close_session(v_session.id);
  END LOOP;

  UPDATE public.onboarding_state
     SET test_seen_at = CASE WHEN v_seen THEN COALESCE(test_seen_at, now()) ELSE test_seen_at END,
         test_cleared_at = now(), updated_at = now()
   WHERE venue_id = v_venue;
  PERFORM public.write_audit('onboarding.test_cleared', 'onboarding', v_venue, NULL,
    jsonb_build_object('cancelled', v_cancelled, 'table_id', v_state.test_table_id), NULL, NULL, _idempotency_key);
  v_result := jsonb_build_object('cancelled', v_cancelled, 'seen', v_seen);
  RETURN public.idem_finish('admin_onboarding_test_finish', _idempotency_key, v_result);
END;
$$;

/** Notes that a test order reached the kitchen (called by the checklist as it sees one): the step stays green afterwards. */
CREATE FUNCTION public.admin_onboarding_test_seen(_idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_order jsonb;
BEGIN
  v_venue := public.onboarding_admin_venue();
  v_order := public.onboarding_test_order(v_venue);
  IF v_order IS NULL OR v_order ->> 'status' = 'cancelled' OR (v_order ->> 'has_ticket')::boolean IS NOT TRUE
     AND (v_order ->> 'released_to_kitchen_at') IS NULL THEN
    RETURN jsonb_build_object('seen', false);
  END IF;
  UPDATE public.onboarding_state SET test_seen_at = COALESCE(test_seen_at, now()), updated_at = now() WHERE venue_id = v_venue;
  RETURN jsonb_build_object('seen', true);
END;
$$;

CREATE FUNCTION public.admin_go_live(_idempotency_key text DEFAULT NULL) RETURNS jsonb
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
  IF NOT EXISTS (SELECT 1 FROM public.tables WHERE venue_id = v_venue) THEN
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

-- ---------------------------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.onboarding_norm(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.onboarding_admin_venue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.onboarding_state_row(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.onboarding_test_order(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_import_menu(jsonb, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_get_onboarding() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_onboarding_mark(text, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_onboarding_test_start(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_onboarding_test_finish(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_onboarding_test_seen(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_go_live(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.onboarding_norm(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.onboarding_admin_venue() TO service_role;
GRANT EXECUTE ON FUNCTION public.onboarding_state_row(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.onboarding_test_order(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_import_menu(jsonb, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_onboarding() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_onboarding_mark(text, boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_onboarding_test_start(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_onboarding_test_finish(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_onboarding_test_seen(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_go_live(text) TO authenticated, service_role;
