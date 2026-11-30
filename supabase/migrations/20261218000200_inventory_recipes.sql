-- Inventory, slice 2: recipes (normativi), their option lines, and the food cost they give a dish.
--
-- A dish's recipe lists ingredients for its whole yield ("portions": the quantities make this many
-- portions), each with a waste % (what is lost peeling, trimming or boiling away: the stock used is the
-- quantity divided by what is left once the waste is gone). An option (oat milk, an extra shot) has lines of
-- its own, per option unit: they ADD an ingredient, or REPLACE one of the dish's own ("oat milk replaces cow
-- milk": the dish's cow milk line is dropped for that order and the oat milk line is added).
--
-- Food cost per dish = its recipe (and the options a dish comes with, A's default options) at the current
-- average cost, written to menu_items.food_cost and marked food_cost_source = 'recipe' so menu engineering
-- uses a real cost instead of an estimate. A dish without a recipe keeps the cost typed by hand. While a
-- dish has a recipe its cost cannot be typed over: change the recipe.

ALTER TABLE public.menu_items
  ADD COLUMN food_cost_source text NOT NULL DEFAULT 'manual' CHECK (food_cost_source IN ('manual', 'recipe'));
COMMENT ON COLUMN public.menu_items.food_cost_source IS 'manual: typed by hand. recipe: computed from the dish''s recipe at the current average cost (inventory); it cannot be typed over while the recipe exists.';

CREATE TABLE public.recipes (
    menu_item_id uuid PRIMARY KEY REFERENCES public.menu_items(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    -- The recipe's quantities make this many portions (a pot of soup for 20).
    portions numeric(10, 3) NOT NULL DEFAULT 1 CHECK (portions > 0 AND portions <= 1000),
    note text CHECK (note IS NULL OR length(note) <= 500),
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.recipe_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    -- A dish's own line, or an option's line: exactly one.
    menu_item_id uuid REFERENCES public.menu_items(id) ON DELETE CASCADE,
    option_id uuid REFERENCES public.modifier_options(id) ON DELETE CASCADE,
    ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
    -- As typed (7 g, 0.15 l) and in the ingredient's base unit; for a dish: for the whole yield, for an option: per option unit.
    quantity numeric(18, 4) NOT NULL CHECK (quantity > 0),
    unit text NOT NULL CHECK (unit IN ('g', 'kg', 'ml', 'l', 'piece')),
    quantity_base numeric(18, 4) NOT NULL CHECK (quantity_base > 0),
    waste_pct numeric(5, 2) NOT NULL DEFAULT 0 CHECK (waste_pct >= 0 AND waste_pct <= 90),
    -- Option lines only: the dish's own line for this ingredient is dropped when the option is chosen.
    replaces_ingredient_id uuid REFERENCES public.ingredients(id) ON DELETE RESTRICT,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT recipe_lines_one_owner CHECK ((menu_item_id IS NULL) <> (option_id IS NULL)),
    CONSTRAINT recipe_lines_replace_on_option CHECK (replaces_ingredient_id IS NULL OR option_id IS NOT NULL)
);
CREATE UNIQUE INDEX recipe_lines_dish_ingredient ON public.recipe_lines (menu_item_id, ingredient_id) WHERE menu_item_id IS NOT NULL;
CREATE UNIQUE INDEX recipe_lines_option_ingredient ON public.recipe_lines (option_id, ingredient_id) WHERE option_id IS NOT NULL;
CREATE INDEX idx_recipe_lines_ingredient ON public.recipe_lines (ingredient_id);
CREATE INDEX idx_recipe_lines_replaces ON public.recipe_lines (replaces_ingredient_id) WHERE replaces_ingredient_id IS NOT NULL;

CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.recipes
  FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('menu_item_id', 'menu_items');
CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.recipe_lines
  FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('menu_item_id', 'menu_items', 'ingredient_id', 'ingredients',
                                                         'option_id', 'modifier_options', 'replaces_ingredient_id', 'ingredients');

ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read recipes" ON public.recipes FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read recipe lines" ON public.recipe_lines FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
REVOKE ALL ON TABLE public.recipes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.recipe_lines FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.recipes TO authenticated;
GRANT SELECT ON TABLE public.recipe_lines TO authenticated;
GRANT ALL ON TABLE public.recipes TO service_role;
GRANT ALL ON TABLE public.recipe_lines TO service_role;

-- ------------------------------------------------------------- the maths

/** What a quantity needs in stock once the waste is gone: 20 g with 20 % waste needs 25 g. */
CREATE FUNCTION public.inv_with_waste(_quantity_base numeric, _waste_pct numeric) RETURNS numeric
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT _quantity_base / (1 - COALESCE(_waste_pct, 0) / 100);
$$;

/**
 * The options a dish comes with when nothing is chosen (A's rule: each active group's default options, at
 * most max_select a group) as [{option_id, quantity: 1}].
 */
CREATE FUNCTION public.inv_default_options(_menu_item_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('option_id', d.id, 'quantity', 1) ORDER BY d.group_sort, d.group_id, d.sort_order, d.id), '[]'::jsonb)
    FROM (
      SELECT o.id, o.group_id, o.sort_order, g.sort_order AS group_sort, g.max_select,
             row_number() OVER (PARTITION BY o.group_id ORDER BY o.sort_order, o.id) AS rn
        FROM public.menu_item_modifier_groups l
        JOIN public.modifier_groups g ON g.id = l.group_id AND g.is_active
        JOIN public.modifier_options o ON o.group_id = g.id AND o.is_default AND o.is_available
       WHERE l.menu_item_id = _menu_item_id
    ) d
   WHERE d.rn <= d.max_select;
$$;

/**
 * What ONE portion of a dish uses, per ingredient, in base units: the dish's recipe divided by its yield, with
 * waste, minus the lines an option replaces, plus the lines of the options chosen.
 * _options: [{option_id, quantity}] as the order line stores them (an empty list is "no options").
 */
CREATE FUNCTION public.inv_line_usage(_menu_item_id uuid, _options jsonb) RETURNS TABLE(ingredient_id uuid, qty_base numeric)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH picked AS (
    SELECT lower(e ->> 'option_id')::uuid AS option_id, GREATEST(COALESCE((e ->> 'quantity')::numeric, 1), 0) AS qty
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_options) = 'array' THEN _options ELSE '[]'::jsonb END) e
     WHERE e ? 'option_id'
  ),
  opt AS (
    SELECT rl.ingredient_id, rl.replaces_ingredient_id, public.inv_with_waste(rl.quantity_base, rl.waste_pct) * p.qty AS q
      FROM picked p JOIN public.recipe_lines rl ON rl.option_id = p.option_id
  ),
  base AS (
    SELECT rl.ingredient_id, public.inv_with_waste(rl.quantity_base, rl.waste_pct) / COALESCE(r.portions, 1) AS q
      FROM public.recipe_lines rl LEFT JOIN public.recipes r ON r.menu_item_id = rl.menu_item_id
     WHERE rl.menu_item_id = _menu_item_id
       AND rl.ingredient_id NOT IN (SELECT o.replaces_ingredient_id FROM opt o WHERE o.replaces_ingredient_id IS NOT NULL)
  )
  SELECT u.ingredient_id, sum(u.q)
    FROM (SELECT b.ingredient_id, b.q FROM base b UNION ALL SELECT o.ingredient_id, o.q FROM opt o) u
   GROUP BY u.ingredient_id;
$$;

/** The cost of one portion of a dish as it comes (its default options), in minor units, at the current average cost. */
CREATE FUNCTION public.inv_recipe_cost_minor(_menu_item_id uuid) RETURNS numeric
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(sum(u.qty_base * i.avg_cost_base), 0)
    FROM public.inv_line_usage(_menu_item_id, public.inv_default_options(_menu_item_id)) u
    JOIN public.ingredients i ON i.id = u.ingredient_id;
$$;

/**
 * Writes the dish's food cost from its recipe (source 'recipe'). A dish with no recipe lines is left alone, except
 * that a cost that was computed becomes a hand-typed one again (the last computed value stays). Returns the cost
 * in minor units, or NULL when the dish has no recipe.
 */
CREATE FUNCTION public.inv_recompute_food_cost(_menu_item_id uuid) RETURNS numeric
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_cost numeric;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.recipe_lines WHERE menu_item_id = _menu_item_id) THEN
    PERFORM set_config('tirumi.inventory_ctx', 'on', true);
    UPDATE public.menu_items SET food_cost_source = 'manual' WHERE id = _menu_item_id AND food_cost_source <> 'manual';
    PERFORM set_config('tirumi.inventory_ctx', '', true);
    RETURN NULL;
  END IF;
  v_cost := public.inv_recipe_cost_minor(_menu_item_id);
  PERFORM set_config('tirumi.inventory_ctx', 'on', true);
  UPDATE public.menu_items
     SET food_cost = round(v_cost / 100, 2), food_cost_source = 'recipe'
   WHERE id = _menu_item_id
     AND (food_cost IS DISTINCT FROM round(v_cost / 100, 2) OR food_cost_source <> 'recipe');
  PERFORM set_config('tirumi.inventory_ctx', '', true);
  RETURN v_cost;
END;
$$;

/** The dishes whose cost depends on any of these ingredients: their own recipe, or an option they offer. */
CREATE FUNCTION public.inv_dishes_using(_ingredients uuid[]) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT DISTINCT d.id FROM (
    SELECT rl.menu_item_id AS id FROM public.recipe_lines rl
     WHERE rl.menu_item_id IS NOT NULL AND (rl.ingredient_id = ANY (_ingredients) OR rl.replaces_ingredient_id = ANY (_ingredients))
    UNION ALL
    SELECT l.menu_item_id FROM public.recipe_lines rl
      JOIN public.modifier_options o ON o.id = rl.option_id
      JOIN public.menu_item_modifier_groups l ON l.group_id = o.group_id
     WHERE rl.option_id IS NOT NULL AND (rl.ingredient_id = ANY (_ingredients) OR rl.replaces_ingredient_id = ANY (_ingredients))
  ) d
  WHERE EXISTS (SELECT 1 FROM public.recipe_lines b WHERE b.menu_item_id = d.id);
$$;

/** Recomputes the food cost of every dish that uses one of these ingredients (a new average cost, a changed option line). */
CREATE FUNCTION public.inv_recompute_for_ingredients(_ingredients uuid[]) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_dish uuid;
  v_n integer := 0;
BEGIN
  FOR v_dish IN SELECT * FROM public.inv_dishes_using(_ingredients) LOOP
    PERFORM public.inv_recompute_food_cost(v_dish);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

-- Slice 1 asked this; now there are recipes to look in.
CREATE OR REPLACE FUNCTION public.inv_ingredient_used_in(_ingredient uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT string_agg(DISTINCT COALESCE(mi.name, o.name), ', ')
    FROM public.recipe_lines rl
    LEFT JOIN public.menu_items mi ON mi.id = rl.menu_item_id
    LEFT JOIN public.modifier_options o ON o.id = rl.option_id
   WHERE rl.ingredient_id = _ingredient OR rl.replaces_ingredient_id = _ingredient;
$$;

/** A dish's computed food cost cannot be typed over while it has a recipe. */
CREATE FUNCTION public.inv_guard_food_cost() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF COALESCE(current_setting('tirumi.inventory_ctx', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  IF NEW.food_cost_source IS DISTINCT FROM OLD.food_cost_source THEN
    NEW.food_cost_source := OLD.food_cost_source;
  END IF;
  IF OLD.food_cost_source = 'recipe' AND NEW.food_cost IS DISTINCT FROM OLD.food_cost THEN
    RAISE EXCEPTION 'The food cost of % comes from its recipe: change the recipe (Menu, Inventory, Recipes), not the cost', OLD.name
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ad_food_cost_from_recipe BEFORE UPDATE OF food_cost, food_cost_source ON public.menu_items
  FOR EACH ROW EXECUTE FUNCTION public.inv_guard_food_cost();

-- -------------------------------------------------------------- admin RPCs

/** Checks and reads a recipe's lines: [{ingredient_id, quantity, unit, waste_pct?, replaces_ingredient_id?}] -> one row each, in base units. */
CREATE FUNCTION public.inv_parse_lines(_venue uuid, _lines jsonb, _allow_replace boolean)
    RETURNS TABLE(ingredient_id uuid, quantity numeric, unit text, quantity_base numeric, waste_pct numeric, replaces_ingredient_id uuid, sort_order integer)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_line jsonb;
  v_i integer := 0;
  v_ing public.ingredients;
  v_seen uuid[] := '{}';
  v_repl uuid;
  v_waste numeric;
  v_qty numeric;
BEGIN
  IF _lines IS NULL OR jsonb_typeof(_lines) <> 'array' THEN
    RAISE EXCEPTION 'The recipe needs a list of ingredients' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_array_length(_lines) > 60 THEN
    RAISE EXCEPTION 'A recipe can have at most 60 ingredients' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  FOR v_line IN SELECT value FROM jsonb_array_elements(_lines) LOOP
    v_i := v_i + 1;
    SELECT * INTO v_ing FROM public.ingredients i WHERE i.id = nullif(v_line ->> 'ingredient_id', '')::uuid AND i.venue_id = _venue;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Line %: pick an ingredient from your list', v_i USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF NOT v_ing.is_active THEN
      RAISE EXCEPTION '%: switched off, so it cannot be in a recipe', v_ing.name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_ing.id = ANY (v_seen) THEN
      RAISE EXCEPTION '%: it is in this recipe twice, use one line', v_ing.name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_seen := v_seen || v_ing.id;
    v_qty := (v_line ->> 'quantity')::numeric;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION '%: the quantity must be more than zero', v_ing.name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_waste := COALESCE((v_line ->> 'waste_pct')::numeric, 0);
    IF v_waste < 0 OR v_waste > 90 THEN
      RAISE EXCEPTION '%: waste must be between 0 and 90 %%', v_ing.name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_repl := CASE WHEN _allow_replace THEN nullif(v_line ->> 'replaces_ingredient_id', '')::uuid END;
    IF v_repl IS NOT NULL THEN
      IF v_repl = v_ing.id THEN
        RAISE EXCEPTION '%: an option cannot replace itself', v_ing.name USING ERRCODE = 'invalid_parameter_value';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.ingredients i WHERE i.id = v_repl AND i.venue_id = _venue) THEN
        RAISE EXCEPTION '%: the ingredient it replaces is not on your list', v_ing.name USING ERRCODE = 'invalid_parameter_value';
      END IF;
    END IF;
    ingredient_id := v_ing.id;
    quantity := v_qty;
    unit := v_line ->> 'unit';
    quantity_base := public.inv_to_base(v_qty, v_line ->> 'unit', v_ing.unit);
    waste_pct := v_waste;
    replaces_ingredient_id := v_repl;
    sort_order := v_i;
    RETURN NEXT;
  END LOOP;
END;
$$;

/** A dish's recipe as the screens read it. */
CREATE FUNCTION public.inv_recipe_json(_menu_item_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'menu_item_id', mi.id,
    'portions', COALESCE(r.portions, 1),
    'note', r.note,
    'food_cost', mi.food_cost,
    'food_cost_source', mi.food_cost_source,
    'cost_minor', CASE WHEN EXISTS (SELECT 1 FROM public.recipe_lines WHERE menu_item_id = mi.id)
                       THEN public.inv_round_minor(public.inv_recipe_cost_minor(mi.id)) END,
    'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('ingredient_id', rl.ingredient_id, 'quantity', rl.quantity, 'unit', rl.unit,
                                                           'waste_pct', rl.waste_pct) ORDER BY rl.sort_order, rl.created_at)
                         FROM public.recipe_lines rl WHERE rl.menu_item_id = mi.id), '[]'::jsonb))
    FROM public.menu_items mi LEFT JOIN public.recipes r ON r.menu_item_id = mi.id
   WHERE mi.id = _menu_item_id;
$$;

/**
 * Saves a dish's recipe (replacing the old one). _recipe: { menu_item_id, portions?, note?, lines: [{ingredient_id, quantity,
 * unit, waste_pct?}] }. No lines removes the recipe: the cost stays as it was computed, as a typed cost.
 */
CREATE FUNCTION public.admin_save_recipe(_recipe jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_dish public.menu_items;
  v_portions numeric := COALESCE((_recipe ->> 'portions')::numeric, 1);
  v_before jsonb;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_save_recipe', _idempotency_key, _recipe);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_dish FROM public.menu_items WHERE id = nullif(_recipe ->> 'menu_item_id', '')::uuid AND venue_id = v_venue AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dish not found' USING ERRCODE = 'no_data_found'; END IF;
  IF v_portions <= 0 OR v_portions > 1000 THEN
    RAISE EXCEPTION 'A recipe makes between 0 and 1000 portions' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_before := public.inv_recipe_json(v_dish.id);
  DELETE FROM public.recipe_lines WHERE menu_item_id = v_dish.id;
  INSERT INTO public.recipe_lines(venue_id, menu_item_id, ingredient_id, quantity, unit, quantity_base, waste_pct, sort_order)
  SELECT v_venue, v_dish.id, p.ingredient_id, p.quantity, p.unit, p.quantity_base, p.waste_pct, p.sort_order
    FROM public.inv_parse_lines(v_venue, _recipe -> 'lines', false) p;
  IF EXISTS (SELECT 1 FROM public.recipe_lines WHERE menu_item_id = v_dish.id) THEN
    INSERT INTO public.recipes(menu_item_id, venue_id, portions, note, updated_by, updated_at)
    VALUES (v_dish.id, v_venue, v_portions, nullif(left(btrim(COALESCE(_recipe ->> 'note', '')), 500), ''), auth.uid(), now())
    ON CONFLICT (menu_item_id) DO UPDATE SET portions = EXCLUDED.portions, note = EXCLUDED.note,
      updated_by = EXCLUDED.updated_by, updated_at = now();
  ELSE
    DELETE FROM public.recipes WHERE menu_item_id = v_dish.id;
  END IF;
  PERFORM public.inv_recompute_food_cost(v_dish.id);

  v_result := public.inv_recipe_json(v_dish.id);
  PERFORM public.write_audit('recipe.saved', 'menu_item', v_dish.id,
    jsonb_build_object('portions', v_before -> 'portions', 'food_cost', v_before -> 'food_cost', 'lines', v_before -> 'lines'),
    jsonb_build_object('portions', v_result -> 'portions', 'food_cost', v_result -> 'food_cost', 'lines', v_result -> 'lines'),
    NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_save_recipe', _idempotency_key, v_result);
END;
$$;

/** An option's recipe lines as the screens read them. */
CREATE FUNCTION public.inv_option_recipe_json(_option_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'option_id', o.id,
    'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('ingredient_id', rl.ingredient_id, 'quantity', rl.quantity, 'unit', rl.unit,
                                                           'waste_pct', rl.waste_pct, 'replaces_ingredient_id', rl.replaces_ingredient_id)
                                         ORDER BY rl.sort_order, rl.created_at)
                         FROM public.recipe_lines rl WHERE rl.option_id = o.id), '[]'::jsonb))
    FROM public.modifier_options o WHERE o.id = _option_id;
$$;

/**
 * Saves what an option uses (replacing the old lines), per option unit. _option: { option_id, lines: [{ingredient_id,
 * quantity, unit, waste_pct?, replaces_ingredient_id?}] }. replaces_ingredient_id: the dish's own line for that
 * ingredient is dropped when the option is chosen (oat milk replaces cow milk).
 */
CREATE FUNCTION public.admin_save_option_recipe(_option jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_opt public.modifier_options;
  v_before jsonb;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_save_option_recipe', _idempotency_key, _option);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_opt FROM public.modifier_options WHERE id = nullif(_option ->> 'option_id', '')::uuid AND venue_id = v_venue;
  IF NOT FOUND THEN RAISE EXCEPTION 'Option not found' USING ERRCODE = 'no_data_found'; END IF;

  v_before := public.inv_option_recipe_json(v_opt.id);
  DELETE FROM public.recipe_lines WHERE option_id = v_opt.id;
  INSERT INTO public.recipe_lines(venue_id, option_id, ingredient_id, quantity, unit, quantity_base, waste_pct, replaces_ingredient_id, sort_order)
  SELECT v_venue, v_opt.id, p.ingredient_id, p.quantity, p.unit, p.quantity_base, p.waste_pct, p.replaces_ingredient_id, p.sort_order
    FROM public.inv_parse_lines(v_venue, _option -> 'lines', true) p;
  -- Every dish that offers this option costs something else now.
  PERFORM public.inv_recompute_for_ingredients(ARRAY(
    SELECT x FROM (
      SELECT ingredient_id AS x FROM public.recipe_lines WHERE option_id = v_opt.id
      UNION SELECT replaces_ingredient_id FROM public.recipe_lines WHERE option_id = v_opt.id AND replaces_ingredient_id IS NOT NULL
      UNION SELECT (e ->> 'ingredient_id')::uuid FROM jsonb_array_elements(v_before -> 'lines') e) y WHERE x IS NOT NULL));

  v_result := public.inv_option_recipe_json(v_opt.id);
  PERFORM public.write_audit('option_recipe.saved', 'modifier_option', v_opt.id,
    jsonb_build_object('lines', v_before -> 'lines'), jsonb_build_object('lines', v_result -> 'lines'), NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_save_option_recipe', _idempotency_key, v_result);
END;
$$;

/**
 * Every dish of the menu with what its recipe and cost say: for the Recipes list and the food cost report.
 * cost_pct is the food cost as a share of the price WITHOUT VAT (the figure a restaurant compares with its target).
 */
CREATE FUNCTION public.admin_recipes_overview() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
BEGIN
  RETURN jsonb_build_object(
    'currency', public.till_currency(v_venue),
    'dishes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'menu_item_id', d.id, 'name', d.name, 'category', d.category, 'section', d.section, 'price', d.price,
               'food_cost', d.food_cost, 'food_cost_source', d.food_cost_source,
               'has_recipe', d.lines > 0, 'lines', d.lines,
               'net_price', round(d.price / (1 + d.tax_bp / 10000.0), 2),
               'cost_pct', CASE WHEN d.food_cost IS NOT NULL AND d.price > 0
                                THEN round(d.food_cost / (d.price / (1 + d.tax_bp / 10000.0)) * 100, 1) END)
             ORDER BY d.category_order, d.section_order, d.sort_order, d.name)
        FROM (
          SELECT mi.id, mi.name, mi.price, mi.food_cost, mi.food_cost_source, mi.sort_order,
                 c.name AS category, c.sort_order AS category_order, s.name AS section, s.sort_order AS section_order,
                 COALESCE(mi.tax_rate_bp, rs.default_tax_rate_bp, 1700) AS tax_bp,
                 (SELECT count(*) FROM public.recipe_lines rl WHERE rl.menu_item_id = mi.id) AS lines
            FROM public.menu_items mi
            JOIN public.subcategories s ON s.id = mi.subcategory_id
            JOIN public.categories c ON c.id = s.category_id
            LEFT JOIN public.restaurant_settings rs ON rs.venue_id = mi.venue_id
           WHERE mi.venue_id = v_venue AND mi.deleted_at IS NULL AND s.deleted_at IS NULL AND c.deleted_at IS NULL
        ) d), '[]'::jsonb));
END;
$$;

-- ------------------------------------------------------------- privileges

REVOKE ALL ON FUNCTION public.inv_with_waste(numeric, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_default_options(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_line_usage(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_recipe_cost_minor(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_recompute_food_cost(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_dishes_using(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_recompute_for_ingredients(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_ingredient_used_in(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_guard_food_cost() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_parse_lines(uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_recipe_json(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_option_recipe_json(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inv_with_waste(numeric, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_default_options(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_line_usage(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_recipe_cost_minor(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_recompute_food_cost(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_dishes_using(uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_recompute_for_ingredients(uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_ingredient_used_in(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_guard_food_cost() TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_parse_lines(uuid, jsonb, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_recipe_json(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_option_recipe_json(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.admin_save_recipe(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_option_recipe(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_recipes_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_recipe(jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_option_recipe(jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_recipes_overview() TO authenticated, service_role;
