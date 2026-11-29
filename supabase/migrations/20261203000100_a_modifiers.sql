-- Phase 1, workstream A: menu modifiers and options (docs/architecture/phase1.md, sections 2.3 and 3A).
--
-- A dish can carry modifier groups ("Milk", "Size", "Extras", "Leave out"), each with
-- options that may change the price. The guest picks them on the dish sheet; the server
-- validates every pick (the group belongs to the dish, min/max per group, availability),
-- adds the price deltas to the unit price and writes a snapshot of what was chosen into
-- order_items.modifiers, so a later change to the menu never changes an order.
--
-- References only the baseline and W0's pinned contract (order_items.modifiers, emit_event,
-- idem_begin/idem_finish). W0's objects are created with the same definition here if
-- missing (the column), or called only when present (the functions), so this file applies
-- before and after W0.

-- ---------------------------------------------------------------------------------------
-- The line snapshot column (W0 contract 2.3; identical definition, a no-op once W0 ran)
-- ---------------------------------------------------------------------------------------
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS modifiers jsonb NOT NULL DEFAULT '[]'::jsonb;

-- ---------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------
CREATE TABLE public.modifier_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  name_bs text CHECK (name_bs IS NULL OR length(name_bs) <= 60),
  name_ar text CHECK (name_ar IS NULL OR length(name_ar) <= 60),
  -- required <=> min_select > 0
  min_select integer NOT NULL DEFAULT 0 CHECK (min_select >= 0),
  max_select integer NOT NULL DEFAULT 1 CHECK (max_select >= 1),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT modifier_groups_min_le_max CHECK (min_select <= max_select)
);
CREATE INDEX idx_modifier_groups_venue ON public.modifier_groups (venue_id, sort_order);

CREATE TABLE public.modifier_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.modifier_groups(id) ON DELETE CASCADE,
  venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  name_bs text CHECK (name_bs IS NULL OR length(name_bs) <= 60),
  name_ar text CHECK (name_ar IS NULL OR length(name_ar) <= 60),
  -- May be negative ("no cheese -0.50"); the line's unit price never goes below 0.
  price_delta_minor bigint NOT NULL DEFAULT 0 CHECK (price_delta_minor BETWEEN -100000 AND 100000),
  is_default boolean NOT NULL DEFAULT false,
  max_quantity smallint NOT NULL DEFAULT 1 CHECK (max_quantity BETWEEN 1 AND 10),
  is_available boolean NOT NULL DEFAULT true,
  -- What the kitchen ticket says instead of the name, when set ("OAT", "NO ONION").
  kitchen_label text CHECK (kitchen_label IS NULL OR length(kitchen_label) <= 40),
  -- Something taken away ("no onion"): the kitchen ticket emphasises it.
  is_removal boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_modifier_options_group ON public.modifier_options (group_id, sort_order);

CREATE TABLE public.menu_item_modifier_groups (
  menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.modifier_groups(id) ON DELETE CASCADE,
  venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (menu_item_id, group_id)
);
CREATE INDEX idx_menu_item_modifier_groups_group ON public.menu_item_modifier_groups (group_id);

-- Options and links live in their group's / dish's restaurant, whatever the client says.
CREATE OR REPLACE FUNCTION public.modifier_inherit_venue() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_TABLE_NAME = 'modifier_options' THEN
    SELECT g.venue_id INTO NEW.venue_id FROM public.modifier_groups g WHERE g.id = NEW.group_id;
  ELSIF TG_TABLE_NAME = 'menu_item_modifier_groups' THEN
    SELECT mi.venue_id INTO NEW.venue_id FROM public.menu_items mi WHERE mi.id = NEW.menu_item_id;
    IF NOT EXISTS (SELECT 1 FROM public.modifier_groups g WHERE g.id = NEW.group_id AND g.venue_id = NEW.venue_id) THEN
      RAISE EXCEPTION 'A modifier group belongs to one restaurant' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.modifier_inherit_venue() FROM PUBLIC;

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.modifier_options
  FOR EACH ROW EXECUTE FUNCTION public.modifier_inherit_venue();
CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.menu_item_modifier_groups
  FOR EACH ROW EXECUTE FUNCTION public.modifier_inherit_venue();
CREATE TRIGGER update_modifier_groups_updated_at BEFORE UPDATE ON public.modifier_groups
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------------------------------------------------------------------------------
-- Access: read like menu_items (the menu's restaurant for guests, staff for their own);
-- write only through the admin RPCs below (SECURITY DEFINER, can_admin).
-- ---------------------------------------------------------------------------------------
ALTER TABLE public.modifier_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modifier_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_modifier_groups ENABLE ROW LEVEL SECURITY;

-- Guests (anon) see the menu's restaurant; staff also see the restaurants they work at.
CREATE POLICY "Anyone can view the menu's modifier groups" ON public.modifier_groups FOR SELECT
  USING (venue_id = (SELECT public.menu_venue()));
CREATE POLICY "Staff can view their modifier groups" ON public.modifier_groups FOR SELECT TO authenticated
  USING (public.can_staff(venue_id));
CREATE POLICY "Anyone can view the menu's modifier options" ON public.modifier_options FOR SELECT
  USING (venue_id = (SELECT public.menu_venue()));
CREATE POLICY "Staff can view their modifier options" ON public.modifier_options FOR SELECT TO authenticated
  USING (public.can_staff(venue_id));
CREATE POLICY "Anyone can view which dishes carry which groups" ON public.menu_item_modifier_groups FOR SELECT
  USING (venue_id = (SELECT public.menu_venue()));
CREATE POLICY "Staff can view their dishes' modifier links" ON public.menu_item_modifier_groups FOR SELECT TO authenticated
  USING (public.can_staff(venue_id));

REVOKE ALL ON TABLE public.modifier_groups FROM PUBLIC;
REVOKE ALL ON TABLE public.modifier_options FROM PUBLIC;
REVOKE ALL ON TABLE public.menu_item_modifier_groups FROM PUBLIC;
GRANT SELECT ON TABLE public.modifier_groups TO anon, authenticated;
GRANT SELECT ON TABLE public.modifier_options TO anon, authenticated;
GRANT SELECT ON TABLE public.menu_item_modifier_groups TO anon, authenticated;
GRANT ALL ON TABLE public.modifier_groups TO service_role;
GRANT ALL ON TABLE public.modifier_options TO service_role;
GRANT ALL ON TABLE public.menu_item_modifier_groups TO service_role;

-- ---------------------------------------------------------------------------------------
-- W0 seams, called only when W0 is in the database.
-- ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.a_emit_event(_type text, _aggregate_type text, _aggregate_id uuid, _payload jsonb, _key text)
  RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF to_regprocedure('public.emit_event(text,text,uuid,jsonb,text)') IS NOT NULL THEN
    EXECUTE 'SELECT public.emit_event($1, $2, $3, $4, $5)' USING _type, _aggregate_type, _aggregate_id, _payload, _key;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.a_emit_event(text, text, uuid, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.a_emit_event(text, text, uuid, jsonb, text) TO service_role;

-- The venue's currency (W0 adds restaurant_settings.currency; BAM until then).
CREATE OR REPLACE FUNCTION public.a_venue_currency(_venue uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE((SELECT to_jsonb(rs)->>'currency' FROM public.restaurant_settings rs WHERE rs.venue_id = _venue LIMIT 1), 'BAM');
$$;
REVOKE ALL ON FUNCTION public.a_venue_currency(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.a_venue_currency(uuid) TO service_role;

-- ---------------------------------------------------------------------------------------
-- Guest read: the groups and options of the dishes asked for (active groups, available options).
-- ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guest_get_modifiers(_item_ids uuid[]) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH items AS (
    SELECT mi.id, mi.venue_id FROM public.menu_items mi
     WHERE mi.id = ANY(COALESCE(_item_ids, '{}')) AND mi.deleted_at IS NULL
       AND mi.venue_id = (SELECT public.menu_venue())
     LIMIT 300
  ), links AS (
    SELECT l.menu_item_id, l.group_id, l.sort_order
      FROM public.menu_item_modifier_groups l
      JOIN items i ON i.id = l.menu_item_id
      JOIN public.modifier_groups g ON g.id = l.group_id AND g.is_active AND g.venue_id = i.venue_id
  )
  SELECT jsonb_build_object(
    'items', COALESCE((SELECT jsonb_object_agg(x.menu_item_id, x.groups) FROM (
        SELECT menu_item_id, jsonb_agg(group_id ORDER BY sort_order, group_id) AS groups FROM links GROUP BY menu_item_id) x), '{}'::jsonb),
    'groups', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'name_bs', g.name_bs, 'name_ar', g.name_ar,
        'min_select', g.min_select, 'max_select', g.max_select, 'sort_order', g.sort_order,
        'options', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'id', o.id, 'name', o.name, 'name_bs', o.name_bs, 'name_ar', o.name_ar,
            'price_delta_minor', o.price_delta_minor, 'is_default', o.is_default,
            'max_quantity', o.max_quantity, 'is_removal', o.is_removal) ORDER BY o.sort_order, o.id)
          FROM public.modifier_options o WHERE o.group_id = g.id AND o.is_available), '[]'::jsonb)
      ) ORDER BY g.sort_order, g.id)
      FROM public.modifier_groups g WHERE g.id IN (SELECT group_id FROM links)), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.guest_get_modifiers(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_get_modifiers(uuid[]) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- Admin writes
-- ---------------------------------------------------------------------------------------
-- One group with all its options, as the admin's library editor sends it:
--   { id?, name, name_bs?, name_ar?, min_select, max_select, sort_order?, is_active?,
--     options: [{ id?, name, name_bs?, name_ar?, price_delta_minor, is_default?, max_quantity?,
--                 is_available?, kitchen_label?, is_removal? }] }
-- Options left out of `options` are deleted (an order keeps its own snapshot).
CREATE OR REPLACE FUNCTION public.admin_save_modifier_group(_group jsonb, _idempotency_key text DEFAULT NULL)
  RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_id uuid;
  v_before jsonb;
  v_after jsonb;
  v_opt jsonb;
  v_idx bigint;
  v_keep uuid[] := '{}';
  v_opt_id uuid;
  v_replay jsonb;
  v_items uuid[];
BEGIN
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only an admin can change modifiers' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _group IS NULL OR jsonb_typeof(_group) <> 'object' OR jsonb_typeof(COALESCE(_group->'options', '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'A modifier group must be an object with an options array' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_array_length(COALESCE(_group->'options', '[]'::jsonb)) > 40 THEN
    RAISE EXCEPTION 'At most 40 options in a group' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF _idempotency_key IS NOT NULL AND to_regprocedure('public.idem_begin(text,text,jsonb)') IS NOT NULL THEN
    EXECUTE 'SELECT public.idem_begin($1, $2, $3)' INTO v_replay USING 'admin_save_modifier_group', _idempotency_key, _group;
    IF v_replay IS NOT NULL AND v_replay <> 'null'::jsonb AND v_replay ? 'id' THEN
      RETURN v_replay;
    END IF;
  END IF;

  v_id := nullif(_group->>'id', '')::uuid;
  IF v_id IS NOT NULL THEN
    SELECT to_jsonb(g) || jsonb_build_object('options', COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.sort_order) FROM public.modifier_options o WHERE o.group_id = g.id), '[]'))
      INTO v_before FROM public.modifier_groups g WHERE g.id = v_id AND g.venue_id = v_venue FOR UPDATE;
    IF v_before IS NULL THEN
      RAISE EXCEPTION 'Unknown modifier group' USING ERRCODE = 'no_data_found';
    END IF;
    UPDATE public.modifier_groups SET
      name = btrim(_group->>'name'),
      name_bs = nullif(btrim(COALESCE(_group->>'name_bs', '')), ''),
      name_ar = nullif(btrim(COALESCE(_group->>'name_ar', '')), ''),
      min_select = COALESCE((_group->>'min_select')::int, 0),
      max_select = COALESCE((_group->>'max_select')::int, 1),
      sort_order = COALESCE((_group->>'sort_order')::int, sort_order),
      is_active = COALESCE((_group->>'is_active')::boolean, is_active)
    WHERE id = v_id;
  ELSE
    INSERT INTO public.modifier_groups(venue_id, name, name_bs, name_ar, min_select, max_select, sort_order, is_active)
    VALUES (v_venue, btrim(_group->>'name'),
            nullif(btrim(COALESCE(_group->>'name_bs', '')), ''), nullif(btrim(COALESCE(_group->>'name_ar', '')), ''),
            COALESCE((_group->>'min_select')::int, 0), COALESCE((_group->>'max_select')::int, 1),
            COALESCE((_group->>'sort_order')::int, 0), COALESCE((_group->>'is_active')::boolean, true))
    RETURNING id INTO v_id;
  END IF;

  FOR v_opt, v_idx IN SELECT value, ordinality FROM jsonb_array_elements(COALESCE(_group->'options', '[]'::jsonb)) WITH ORDINALITY LOOP
    v_opt_id := nullif(v_opt->>'id', '')::uuid;
    IF v_opt_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.modifier_options o WHERE o.id = v_opt_id AND o.group_id = v_id) THEN
      UPDATE public.modifier_options SET
        name = btrim(v_opt->>'name'),
        name_bs = nullif(btrim(COALESCE(v_opt->>'name_bs', '')), ''),
        name_ar = nullif(btrim(COALESCE(v_opt->>'name_ar', '')), ''),
        price_delta_minor = COALESCE((v_opt->>'price_delta_minor')::bigint, 0),
        is_default = COALESCE((v_opt->>'is_default')::boolean, false),
        max_quantity = COALESCE((v_opt->>'max_quantity')::smallint, 1),
        is_available = COALESCE((v_opt->>'is_available')::boolean, true),
        kitchen_label = nullif(btrim(COALESCE(v_opt->>'kitchen_label', '')), ''),
        is_removal = COALESCE((v_opt->>'is_removal')::boolean, false),
        sort_order = v_idx::int
      WHERE id = v_opt_id;
    ELSE
      INSERT INTO public.modifier_options(group_id, name, name_bs, name_ar, price_delta_minor, is_default, max_quantity,
                                          is_available, kitchen_label, is_removal, sort_order)
      VALUES (v_id, btrim(v_opt->>'name'),
              nullif(btrim(COALESCE(v_opt->>'name_bs', '')), ''), nullif(btrim(COALESCE(v_opt->>'name_ar', '')), ''),
              COALESCE((v_opt->>'price_delta_minor')::bigint, 0), COALESCE((v_opt->>'is_default')::boolean, false),
              COALESCE((v_opt->>'max_quantity')::smallint, 1), COALESCE((v_opt->>'is_available')::boolean, true),
              nullif(btrim(COALESCE(v_opt->>'kitchen_label', '')), ''), COALESCE((v_opt->>'is_removal')::boolean, false),
              v_idx::int)
      RETURNING id INTO v_opt_id;
    END IF;
    v_keep := v_keep || v_opt_id;
  END LOOP;
  DELETE FROM public.modifier_options o WHERE o.group_id = v_id AND NOT (o.id = ANY(v_keep));

  SELECT to_jsonb(g) || jsonb_build_object('options', COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.sort_order) FROM public.modifier_options o WHERE o.group_id = g.id), '[]'))
    INTO v_after FROM public.modifier_groups g WHERE g.id = v_id;

  PERFORM public.write_audit('modifier_group.saved', 'modifier_group', v_id, v_before, v_after, NULL, NULL, _idempotency_key);
  SELECT array_agg(menu_item_id) INTO v_items FROM public.menu_item_modifier_groups WHERE group_id = v_id;
  PERFORM public.a_emit_event('menu.changed', 'modifier_group', v_id,
    jsonb_build_object('menu_item_ids', to_jsonb(COALESCE(v_items, '{}'::uuid[]))), _idempotency_key);

  IF _idempotency_key IS NOT NULL AND to_regprocedure('public.idem_finish(text,text,jsonb)') IS NOT NULL THEN
    EXECUTE 'SELECT public.idem_finish($1, $2, $3)' USING 'admin_save_modifier_group', _idempotency_key, v_after;
  END IF;
  RETURN v_after;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_save_modifier_group(jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_modifier_group(jsonb, text) TO authenticated, service_role;

-- Which groups a dish carries, in order (replaces the dish's whole list).
CREATE OR REPLACE FUNCTION public.admin_set_item_modifier_groups(_menu_item_id uuid, _group_ids uuid[], _idempotency_key text DEFAULT NULL)
  RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_before jsonb;
  v_after jsonb;
  v_i int;
BEGIN
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only an admin can change modifiers' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.menu_items mi WHERE mi.id = _menu_item_id AND mi.venue_id = v_venue) THEN
    RAISE EXCEPTION 'Unknown dish' USING ERRCODE = 'no_data_found';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(_group_ids, '{}')) gid
              WHERE NOT EXISTS (SELECT 1 FROM public.modifier_groups g WHERE g.id = gid AND g.venue_id = v_venue)) THEN
    RAISE EXCEPTION 'Unknown modifier group' USING ERRCODE = 'no_data_found';
  END IF;
  SELECT COALESCE(jsonb_agg(group_id ORDER BY sort_order), '[]') INTO v_before FROM public.menu_item_modifier_groups WHERE menu_item_id = _menu_item_id;

  DELETE FROM public.menu_item_modifier_groups WHERE menu_item_id = _menu_item_id;
  IF _group_ids IS NOT NULL THEN
    FOR v_i IN 1 .. COALESCE(array_length(_group_ids, 1), 0) LOOP
      INSERT INTO public.menu_item_modifier_groups(menu_item_id, group_id, sort_order)
      VALUES (_menu_item_id, _group_ids[v_i], v_i) ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;
  SELECT COALESCE(jsonb_agg(group_id ORDER BY sort_order), '[]') INTO v_after FROM public.menu_item_modifier_groups WHERE menu_item_id = _menu_item_id;

  IF v_after IS DISTINCT FROM v_before THEN
    PERFORM public.write_audit('modifier_group.linked', 'menu_item', _menu_item_id,
      jsonb_build_object('groups', v_before), jsonb_build_object('groups', v_after), NULL, NULL, _idempotency_key);
    PERFORM public.a_emit_event('menu.changed', 'menu_item', _menu_item_id,
      jsonb_build_object('menu_item_ids', jsonb_build_array(_menu_item_id)), _idempotency_key);
  END IF;
  RETURN v_after;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_item_modifier_groups(uuid, uuid[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_item_modifier_groups(uuid, uuid[], text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- A line's modifiers: validated, priced and snapshotted (one place, used by price_order_lines).
-- `_modifiers` is the line's own `modifiers`: NULL when the line has none (the dish as it comes:
-- the groups' defaults), an array when it lists them (taken at its word, even when empty).
-- Returns { delta_minor, snapshot } or raises:
--   'Unavailable: <dish> (<option>)'   option gone or switched off (a stale cart)  -> no_data_found, DETAIL [dish id]
--   'Invalid options: <dish> (<group>)' not this dish's, too few, too many, bad quantity -> no_data_found, DETAIL [dish id]
-- ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.price_line_modifiers(_item public.menu_items, _modifiers jsonb)
  RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $$
DECLARE
  v_mods jsonb;
  v_m jsonb;
  v_opt public.modifier_options;
  v_grp public.modifier_groups;
  v_qty int;
  v_delta bigint := 0;
  v_snap jsonb := '[]'::jsonb;
  v_picked jsonb := '{}'::jsonb;  -- group id -> count of distinct options
  v_seen uuid[] := '{}';
  v_g record;
BEGIN
  -- A line that says nothing about options is the dish "as it comes": the quick-add button, an
  -- order placed again, a suggestion taken, the waiter's or a till's line (contract 2.3: they may
  -- send no `modifiers`). It gets each group's default options, and is then checked like any
  -- other, so a required group without a default still refuses it. A line that does list its
  -- options, even none ([]), is taken at its word.
  IF _modifiers IS NULL OR jsonb_typeof(_modifiers) = 'null' THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('option_id', d.id) ORDER BY d.group_sort, d.group_id, d.sort_order, d.id), '[]'::jsonb)
      INTO v_mods
      FROM (
        SELECT o.id, o.group_id, o.sort_order, g.sort_order AS group_sort, g.max_select,
               row_number() OVER (PARTITION BY o.group_id ORDER BY o.sort_order, o.id) AS rn
          FROM public.menu_item_modifier_groups l
          JOIN public.modifier_groups g ON g.id = l.group_id AND g.is_active AND g.venue_id = _item.venue_id
          JOIN public.modifier_options o ON o.group_id = g.id AND o.is_default AND o.is_available
         WHERE l.menu_item_id = _item.id
      ) d
     WHERE d.rn <= d.max_select;
  ELSIF jsonb_typeof(_modifiers) = 'array' THEN
    v_mods := _modifiers;
  ELSE
    RAISE EXCEPTION 'Invalid options: % (%)', _item.name, 'not a list'
      USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(_item.id)::text;
  END IF;

  IF jsonb_array_length(v_mods) > 30 THEN
    RAISE EXCEPTION 'Invalid options: % (%)', _item.name, 'too many'
      USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(_item.id)::text;
  END IF;

  FOR v_m IN SELECT value FROM jsonb_array_elements(v_mods) LOOP
    SELECT o.* INTO v_opt FROM public.modifier_options o WHERE o.id::text = lower(v_m->>'option_id');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Unavailable: % (%)', _item.name, 'an option that is no longer on the menu'
        USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(_item.id)::text;
    END IF;
    SELECT g.* INTO v_grp FROM public.modifier_groups g
      JOIN public.menu_item_modifier_groups l ON l.group_id = g.id AND l.menu_item_id = _item.id
     WHERE g.id = v_opt.group_id AND g.is_active AND g.venue_id = _item.venue_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid options: % (%)', _item.name, v_opt.name
        USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(_item.id)::text;
    END IF;
    IF NOT v_opt.is_available THEN
      RAISE EXCEPTION 'Unavailable: % (%)', _item.name, v_opt.name
        USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(_item.id)::text;
    END IF;
    IF v_opt.id = ANY(v_seen) THEN
      RAISE EXCEPTION 'Invalid options: % (%)', _item.name, v_opt.name
        USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(_item.id)::text;
    END IF;
    v_seen := v_seen || v_opt.id;
    v_qty := COALESCE((v_m->>'quantity')::int, 1);
    IF v_qty < 1 OR v_qty > v_opt.max_quantity THEN
      RAISE EXCEPTION 'Invalid options: % (%)', _item.name, v_opt.name
        USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(_item.id)::text;
    END IF;
    v_picked := jsonb_set(v_picked, ARRAY[v_grp.id::text], to_jsonb(COALESCE((v_picked->>v_grp.id::text)::int, 0) + 1));
    v_delta := v_delta + v_opt.price_delta_minor * v_qty;
    v_snap := v_snap || jsonb_build_array(jsonb_build_object(
      'group_id', v_grp.id, 'group_name', v_grp.name,
      'option_id', v_opt.id, 'name', v_opt.name, 'name_bs', v_opt.name_bs, 'name_ar', v_opt.name_ar,
      'quantity', v_qty, 'price_delta_minor', v_opt.price_delta_minor,
      'kitchen_label', v_opt.kitchen_label, 'is_removal', v_opt.is_removal, 'is_default', v_opt.is_default,
      '_g', v_grp.sort_order, '_o', v_opt.sort_order));
  END LOOP;

  -- Every group of the dish: at least min, at most max distinct options.
  FOR v_g IN SELECT g.id, g.name, g.min_select, g.max_select
               FROM public.modifier_groups g JOIN public.menu_item_modifier_groups l ON l.group_id = g.id
              WHERE l.menu_item_id = _item.id AND g.is_active LOOP
    IF COALESCE((v_picked->>v_g.id::text)::int, 0) < v_g.min_select
       OR COALESCE((v_picked->>v_g.id::text)::int, 0) > v_g.max_select THEN
      RAISE EXCEPTION 'Invalid options: % (%)', _item.name, v_g.name
        USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(_item.id)::text;
    END IF;
  END LOOP;

  -- The snapshot in menu order, without the sort keys.
  SELECT COALESCE(jsonb_agg(e - '_g' - '_o' ORDER BY (e->>'_g')::int, e->>'group_id', (e->>'_o')::int, e->>'option_id'), '[]'::jsonb)
    INTO v_snap FROM jsonb_array_elements(v_snap) e;
  RETURN jsonb_build_object('delta_minor', v_delta, 'snapshot', v_snap);
END;
$$;
REVOKE ALL ON FUNCTION public.price_line_modifiers(public.menu_items, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.price_line_modifiers(public.menu_items, jsonb) TO service_role;

-- ---------------------------------------------------------------------------------------
-- price_order_lines: as the baseline, plus modifiers (validated, added to the unit price,
-- returned as the snapshot). The return type gains `modifiers`, so drop and create.
-- ---------------------------------------------------------------------------------------
DROP FUNCTION public.price_order_lines(jsonb, timestamp with time zone);

CREATE FUNCTION public.price_order_lines(_items jsonb, _at timestamp with time zone DEFAULT now())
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

    v_unit := GREATEST(round(public.menu_item_unit_price(v_mi, _at) + v_extra, 2), 0);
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
-- guest_place_order: as the baseline, plus the modifier snapshot on each line and the
-- order.placed event (W0's outbox, when present).
-- ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guest_place_order(_session_id uuid, _session_token text, _guest_name text, _payment_method text, _items jsonb, _tip numeric DEFAULT 0, _client_order_id uuid DEFAULT NULL::uuid) RETURNS jsonb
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
  v_lines jsonb;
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

  INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, notes, status, regular_unit_price, components, modifiers)
  SELECT v_order.id, pl.menu_item_id, pl.quantity, pl.unit_price, pl.notes, 'pending', pl.regular_unit_price, pl.components, pl.modifiers
    FROM public.price_order_lines(_items) pl
   ORDER BY pl.line_no;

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

  -- order.placed (contract 2.8): lines as the kitchen and connectors read them.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', oi.id, 'order_id', oi.order_id, 'check_id', v_session.id, 'menu_item_id', oi.menu_item_id,
           'name', mi.name, 'quantity', oi.quantity,
           'unit_price_minor', round(oi.unit_price * 100)::bigint,
           'line_total_minor', round(oi.unit_price * oi.quantity * 100)::bigint,
           'modifiers', oi.modifiers, 'components', oi.components, 'station', mi.station,
           'status', oi.status, 'notes', oi.notes, 'guest_label', NULL, 'added_via', 'guest',
           'voided_quantity', 0) ORDER BY oi.created_at, oi.id), '[]'::jsonb)
    INTO v_lines
    FROM public.order_items oi JOIN public.menu_items mi ON mi.id = oi.menu_item_id
   WHERE oi.order_id = v_order.id;
  PERFORM public.a_emit_event('order.placed', 'order', v_order.id, jsonb_build_object(
    'order_id', v_order.id, 'check_id', v_session.id, 'order_code', v_order.order_code, 'added_via', 'guest',
    'lines', v_lines, 'total_minor', round(v_order.total * 100)::bigint,
    'currency', public.a_venue_currency(v_session.venue_id)), _client_order_id::text);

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
REVOKE ALL ON FUNCTION public.guest_place_order(uuid, text, text, text, jsonb, numeric, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_place_order(uuid, text, text, text, jsonb, numeric, uuid) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- Station tickets carry each line's options, whichever path queued them (placing, a held
-- order released, a card order paid, a reprint). A combo part, seen from another station,
-- keeps its own name only: the options belong to the combo line.
-- ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ticket_payload_modifiers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF jsonb_typeof(NEW.payload->'items') = 'array' THEN
    NEW.payload := jsonb_set(NEW.payload, '{items}', (
      SELECT COALESCE(jsonb_agg(
               CASE WHEN it.value ? 'part_of' OR jsonb_array_length(COALESCE(oi.modifiers, '[]'::jsonb)) = 0
                    THEN it.value
                    ELSE it.value || jsonb_build_object('modifiers', oi.modifiers) END
               ORDER BY it.ordinality), '[]'::jsonb)
        FROM jsonb_array_elements(NEW.payload->'items') WITH ORDINALITY AS it(value, ordinality)
        LEFT JOIN public.order_items oi ON oi.id::text = it.value->>'id' AND oi.order_id = NEW.order_id));
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.ticket_payload_modifiers() FROM PUBLIC;

CREATE TRIGGER ab_ticket_modifiers BEFORE INSERT OR UPDATE OF payload ON public.order_ticket_events
  FOR EACH ROW EXECUTE FUNCTION public.ticket_payload_modifiers();
