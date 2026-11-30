-- Integration i2: the daily menu's price for the day is charged, shown and editable.
-- docs/architecture/phase1.md 2.1 (money in minor units), 3A, 3D, 4.2. Rules decided by the
-- lead (task t111, 2026-11-30):
--
--   1. A dish's price for the day applies when the dish is an entry of the venue's PUBLISHED
--      daily menu for the current business day and that entry has one
--      (daily_menu_entries.price_override_minor). It replaces the dish's price for that day: a
--      running sale does not stack, the day price wins. Option deltas and combo surcharges go on
--      top as always; never below zero. regular_unit_price keeps the menu price plus the same
--      extras, so a screen can show the saving.
--   2. Every ordering path prices through price_order_lines() (guest_place_order, the shared
--      cart, staff_place_order, another round, connector_post_order), so the price for the day
--      applies on each of them, whichever screen the dish was added from.
--   3. Outside the day, or while the menu is not published, nothing changes.
--   4. Money in minor units; numeric only at the boundary of the old functions.
--
-- Replaced here, same signatures (nothing else in them changes):
--   price_order_lines           A's definition (20261203000100) copied as it is on main, plus the
--                               price for the day. The 'Prices changed' refusal is unchanged: its
--                               DETAIL rows carry the price charged (unit_price, the price for the
--                               day when there is one) and regular_unit_price, as before.
--   menu_time_daily_menu_json   D's (20261206000100): each entry now carries
--                                 price_minor          what a guest pays for the dish on that
--                                                      menu's day: its price for the day when it
--                                                      has one, else the menu price with a
--                                                      running sale (as before, "what the guest
--                                                      is charged");
--                                 regular_price_minor  the menu price, for the strikethrough;
--                                 day_price_minor      the price for the day (absent when none).
--                               guest_get_menu_time() and public_get_daily_menu() return it, so
--                               both show the price charged and the regular price.
-- And a ceiling on price_override_minor that fits order_items.unit_price (numeric(10,2)).

ALTER TABLE public.daily_menu_entries
  ADD CONSTRAINT daily_menu_entries_price_override_max
  CHECK (price_override_minor IS NULL OR price_override_minor <= 99999999);
COMMENT ON COLUMN public.daily_menu_entries.price_override_minor IS
  'The price for the day, minor units: charged by price_order_lines() while the daily menu is published and it is its business day (NULL = the menu price).';

-- ---------------------------------------------------------------------------------------
-- price_order_lines: as 20261203000100_a_modifiers.sql, plus the price for the day.
-- ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.price_order_lines(_items jsonb, _at timestamp with time zone DEFAULT now())
  RETURNS TABLE(line_no integer, menu_item_id uuid, quantity integer, notes text, unit_price numeric,
                regular_unit_price numeric, components jsonb, modifiers jsonb)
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
  v_regular numeric;
  v_components jsonb;
  v_mods jsonb;
  v_day bigint;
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
      RAISE EXCEPTION 'Invalid combo choice: %', v_mi.name
        USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(v_mi.id)::text;
    END IF;

    -- Modifiers (workstream A): checked against the dish's groups, priced in minor units.
    v_mods := public.price_line_modifiers(v_mi, v_line->'modifiers');
    v_extra := v_extra + (v_mods->>'delta_minor')::bigint / 100.0;

    -- The price for the day (integration i2): an entry of the venue's published daily menu for
    -- the business day, with a price for the day, replaces the dish's price (a running sale does
    -- not stack). Options and combo surcharges go on top; never below zero. Minor units, made
    -- numeric only for the old columns. With no moment given (_at is the statement's now()), the
    -- day is read on D's clock, menu_time_now(), as menu_item_orderable() and guest_get_menu_time()
    -- read it, so the price shown and the price charged agree.
    v_day := public.daily_menu_price_override(v_mi.id, CASE WHEN _at = now() THEN NULL ELSE _at END);
    IF v_day IS NOT NULL THEN
      v_unit := public.from_minor(GREATEST(v_day + public.to_minor(v_extra), 0));
    ELSE
      v_unit := GREATEST(round(public.menu_item_unit_price(v_mi, _at) + v_extra, 2), 0);
    END IF;
    v_regular := GREATEST(round(v_mi.price + v_extra, 2), 0);

    IF jsonb_typeof(v_line->'unit_price_seen') = 'number'
       AND abs((v_line->>'unit_price_seen')::numeric - v_unit) > 0.005 THEN
      v_changed := v_changed || jsonb_build_array(jsonb_build_object(
        'line', v_idx - 1, 'menu_item_id', v_mi.id, 'unit_price', v_unit,
        'regular_unit_price', v_regular));
    END IF;

    line_no := v_idx::int;
    menu_item_id := v_mi.id;
    quantity := LEAST(GREATEST(COALESCE((v_line->>'quantity')::int, 1), 1), 10);
    notes := nullif(left(btrim(COALESCE(v_line->>'notes', '')), 500), '');
    unit_price := v_unit;
    regular_unit_price := v_regular;
    components := v_components;
    modifiers := v_mods->'snapshot';
    RETURN NEXT;
  END LOOP;

  IF jsonb_array_length(v_changed) > 0 THEN
    RAISE EXCEPTION 'Prices changed'
      USING DETAIL = v_changed::text,
            HINT = 'Show the guest the new prices before they send again.';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.price_order_lines(jsonb, timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.price_order_lines(jsonb, timestamp with time zone) TO service_role;

-- ---------------------------------------------------------------------------------------
-- menu_time_daily_menu_json: as 20261206000100_d_menu_time.sql, plus the regular price and the
-- price for the day on every entry; price_minor is what a guest pays on that menu's day.
-- ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.menu_time_daily_menu_json(_daily_menu_id uuid, _staff boolean) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'id', m.id, 'venue_id', m.venue_id, 'day', m.day, 'title', m.title, 'title_bs', m.title_bs, 'title_ar', m.title_ar,
    'note', m.note, 'note_bs', m.note_bs, 'note_ar', m.note_ar,
    'published', m.published, 'published_at', m.published_at,
    'currency', COALESCE((SELECT rs.currency FROM public.restaurant_settings rs WHERE rs.venue_id = m.venue_id), 'BAM'),
    'entries', COALESCE((
      SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'menu_item_id', e.menu_item_id, 'sort_order', e.sort_order,
               'name', mi.name, 'name_bs', mi.name_bs, 'name_ar', mi.name_ar,
               'description', mi.description, 'description_bs', mi.description_bs, 'description_ar', mi.description_ar,
               'image_url', mi.image_url,
               'price_minor', COALESCE(e.price_override_minor, public.to_minor(public.menu_item_unit_price(mi))),
               'regular_price_minor', public.to_minor(mi.price),
               'day_price_minor', e.price_override_minor))
             || CASE WHEN _staff THEN jsonb_build_object('price_override_minor', e.price_override_minor) ELSE '{}'::jsonb END
             ORDER BY e.sort_order, mi.name)
        FROM public.daily_menu_entries e JOIN public.menu_items mi ON mi.id = e.menu_item_id
       WHERE e.daily_menu_id = m.id AND mi.deleted_at IS NULL), '[]'::jsonb))
    FROM public.daily_menus m WHERE m.id = _daily_menu_id;
$$;
REVOKE ALL ON FUNCTION public.menu_time_daily_menu_json(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.menu_time_daily_menu_json(uuid, boolean) TO service_role;
