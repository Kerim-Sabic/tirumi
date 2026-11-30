-- Inventory, slice 4: use at sale, what is given back, and (off by default) "sold out when an ingredient runs out".
--
-- USE AT SALE. When an order line is placed, its recipe takes ingredients out of stock: the dish's recipe for
-- one portion (its yield and waste worked in) times the line's quantity, minus what the chosen options
-- replace, plus what the options add (the line's own option snapshot, so a later change to the menu never
-- changes an order). A combo line also takes the recipes of the dishes it was composed of.
--
-- It never refuses an order. Negative stock is allowed and shown. If something in this file goes wrong the
-- order still goes through and a warning is logged: stock records must never stop a restaurant serving.
--
-- GIVE-BACK, the rule of workstream D for portions (menu_item_stock_takes, stock_restore):
--   * a cancelled order gives back the lines the kitchen had NOT started (status 'pending');
--   * a voided line gives back what was voided, if the kitchen had not started it;
--   * a line the kitchen has started is used up: nothing goes back;
--   * at most what the line took, at most once;
--   * and only into the count it was taken from: a count posted since replaced the figure, so a sale
--     taken before it is not added back after it.
-- D's trigger and E's void already give back portions; these two triggers do the same for ingredients
-- from the same events without replacing either function.
--
-- SOLD OUT WHEN AN INGREDIENT RUNS OUT (inventory_settings.sold_out_on_ingredient, off by default). When on,
-- a dish whose own recipe uses an ingredient at zero or below is marked unavailable through D's availability
-- path (reason 'stock', event item.availability_changed) and comes back when the ingredient does. The dish
-- only goes off for ingredients in its own recipe, not for an option's. Switching it off brings those dishes
-- back.

CREATE TABLE public.ingredient_takes (
    order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE CASCADE,
    ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    -- Base units, for the whole line.
    quantity_base numeric(18, 4) NOT NULL CHECK (quantity_base > 0),
    restored_base numeric(18, 4) NOT NULL DEFAULT 0 CHECK (restored_base >= 0),
    count_period integer NOT NULL,
    taken_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (order_item_id, ingredient_id),
    CONSTRAINT ingredient_takes_restored_le_quantity CHECK (restored_base <= quantity_base)
);
CREATE INDEX idx_ingredient_takes_ingredient ON public.ingredient_takes (ingredient_id);
COMMENT ON TABLE public.ingredient_takes IS 'What each order line took from stock, and how much was given back (at most once, and only into the count it was taken from).';

CREATE TABLE public.inventory_closures (
    menu_item_id uuid PRIMARY KEY REFERENCES public.menu_items(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
    closed_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.inventory_closures IS 'Dishes inventory switched off because an ingredient ran out: only these come back when it does.';

ALTER TABLE public.ingredient_takes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_closures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read what orders took" ON public.ingredient_takes FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read dishes switched off for an ingredient" ON public.inventory_closures FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
REVOKE ALL ON TABLE public.ingredient_takes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.inventory_closures FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ingredient_takes TO authenticated;
GRANT SELECT ON TABLE public.inventory_closures TO authenticated;
GRANT ALL ON TABLE public.ingredient_takes TO service_role;
GRANT ALL ON TABLE public.inventory_closures TO service_role;

-- ---------------------------------------------- sold out for an ingredient

/** Marks the dishes whose own recipe uses one of these ingredients (at zero or below) unavailable, when the restaurant asks for it. */
CREATE FUNCTION public.inv_close_dishes_for(_ingredients uuid[]) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_row record;
  v_n integer := 0;
BEGIN
  FOR v_row IN
    SELECT DISTINCT ON (mi.id) mi.id AS dish, mi.venue_id, i.id AS ingredient
      FROM public.recipe_lines rl
      JOIN public.ingredients i ON i.id = rl.ingredient_id AND i.on_hand_base <= 0
      JOIN public.menu_items mi ON mi.id = rl.menu_item_id AND mi.deleted_at IS NULL AND mi.is_available
     WHERE rl.menu_item_id IS NOT NULL AND rl.ingredient_id = ANY (_ingredients)
       AND (public.inv_settings_of(mi.venue_id)).sold_out_on_ingredient
     ORDER BY mi.id, i.id
  LOOP
    -- D keeps who closed a dish in the dish's stock row (a row with no count is just that).
    INSERT INTO public.menu_item_stock(menu_item_id, venue_id) VALUES (v_row.dish, v_row.venue_id) ON CONFLICT (menu_item_id) DO NOTHING;
    IF public.menu_time_set_available(v_row.dish, false) THEN
      UPDATE public.menu_item_stock SET closed_by_stock = true WHERE menu_item_id = v_row.dish;
      INSERT INTO public.inventory_closures(menu_item_id, venue_id, ingredient_id) VALUES (v_row.dish, v_row.venue_id, v_row.ingredient)
        ON CONFLICT (menu_item_id) DO UPDATE SET ingredient_id = EXCLUDED.ingredient_id, closed_at = now();
      PERFORM public.menu_time_emit(v_row.venue_id, 'item.availability_changed', 'menu_item', v_row.dish,
        jsonb_build_object('menu_item_id', v_row.dish, 'available', false, 'until', NULL, 'reason', 'stock'));
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN v_n;
END;
$$;

/**
 * Brings back the dishes inventory switched off once every ingredient of their own recipe is above zero
 * (_all: every one of the restaurant's, whatever the stock: used when the setting is switched off).
 */
CREATE FUNCTION public.inv_reopen_dishes(_ingredients uuid[], _venue uuid DEFAULT NULL, _all boolean DEFAULT false) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_c record;
  v_n integer := 0;
BEGIN
  FOR v_c IN
    SELECT c.menu_item_id, c.venue_id FROM public.inventory_closures c
     WHERE (_all AND c.venue_id = _venue)
        OR (NOT _all AND (c.ingredient_id = ANY (_ingredients)
                          OR EXISTS (SELECT 1 FROM public.recipe_lines rl WHERE rl.menu_item_id = c.menu_item_id AND rl.ingredient_id = ANY (_ingredients))))
     ORDER BY c.menu_item_id
  LOOP
    IF _all OR NOT EXISTS (SELECT 1 FROM public.recipe_lines rl JOIN public.ingredients i ON i.id = rl.ingredient_id
                            WHERE rl.menu_item_id = v_c.menu_item_id AND i.on_hand_base <= 0) THEN
      DELETE FROM public.inventory_closures WHERE menu_item_id = v_c.menu_item_id;
      -- D's own rule: it only reopens what stock closed, and not while a count of portions holds it at zero.
      IF public.menu_time_reopen_if_stocked(v_c.menu_item_id) THEN
        v_n := v_n + 1;
      END IF;
    END IF;
  END LOOP;
  RETURN v_n;
END;
$$;

/**
 * Second half of slice 3's hook: after stock moved, dish costs follow the new average and (when the restaurant asks)
 * dishes go off or come back with their ingredients.
 */
CREATE OR REPLACE FUNCTION public.inv_after_stock_change(_ingredients uuid[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM public.inv_recompute_for_ingredients(_ingredients);
  PERFORM public.inv_close_dishes_for(_ingredients);
  PERFORM public.inv_reopen_dishes(_ingredients);
END;
$$;

-- ------------------------------------------------------------ use at sale

/** Takes what an order line's recipe uses out of stock, once. Never refuses the order. */
CREATE FUNCTION public.inv_take_for_line() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_u record;
  v_qty numeric;
  v_period integer;
  v_touched uuid[] := '{}';
BEGIN
  IF NEW.menu_item_id IS NULL OR COALESCE(NEW.quantity, 0) <= 0 THEN
    RETURN NULL;
  END IF;
  -- A restaurant with no recipes pays nothing for this.
  IF NOT EXISTS (SELECT 1 FROM public.recipe_lines rl WHERE rl.venue_id = NEW.venue_id) THEN
    RETURN NULL;
  END IF;
  BEGIN
    FOR v_u IN
      SELECT u.ingredient_id, sum(u.qty_base) AS q
        FROM (
          SELECT a.ingredient_id, a.qty_base FROM public.inv_line_usage(NEW.menu_item_id, NEW.modifiers) a
          UNION ALL
          -- A combo's dishes, as they come.
          SELECT b.ingredient_id, b.qty_base
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.components) = 'array' THEN NEW.components ELSE '[]'::jsonb END) comp,
                 LATERAL public.inv_line_usage((comp ->> 'item_id')::uuid, public.inv_default_options((comp ->> 'item_id')::uuid)) b
           WHERE comp ? 'item_id'
        ) u
       GROUP BY u.ingredient_id
       ORDER BY u.ingredient_id
    LOOP
      v_qty := round(v_u.q * NEW.quantity, 4);
      CONTINUE WHEN v_qty <= 0;
      PERFORM public.inv_move(v_u.ingredient_id, 'sale', -v_qty, NULL, 'order_item', NEW.id, NEW.id, NULL, NULL, NULL);
      SELECT count_period INTO v_period FROM public.ingredients WHERE id = v_u.ingredient_id;
      INSERT INTO public.ingredient_takes(order_item_id, ingredient_id, venue_id, quantity_base, count_period)
      VALUES (NEW.id, v_u.ingredient_id, NEW.venue_id, v_qty, v_period)
      ON CONFLICT (order_item_id, ingredient_id) DO NOTHING;
      v_touched := v_touched || v_u.ingredient_id;
    END LOOP;
    IF cardinality(v_touched) > 0 THEN
      PERFORM public.inv_close_dishes_for(v_touched);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Stock records must never stop an order.
    RAISE WARNING 'inventory: stock not taken for order line %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

-- After D's trigger on the same table (zz_take_menu_item_stock): if that refuses the order, this never runs.
CREATE TRIGGER zz_take_ingredient_stock AFTER INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.inv_take_for_line();

-- ------------------------------------------------------------ give-back

/**
 * Gives back _quantity of a line's portions: each ingredient's take in proportion, at most what is left of it,
 * and only into the count it was taken from. Called by the two triggers below, which apply D's rule about
 * what the kitchen had started.
 */
CREATE FUNCTION public.inv_restore_line(_order_item_id uuid, _quantity integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_line_qty integer;
  v_take public.ingredient_takes;
  v_give numeric;
  v_period integer;
  v_touched uuid[] := '{}';
BEGIN
  SELECT quantity INTO v_line_qty FROM public.order_items WHERE id = _order_item_id;
  IF NOT FOUND OR v_line_qty IS NULL OR v_line_qty <= 0 OR COALESCE(_quantity, 0) <= 0 THEN
    RETURN 0;
  END IF;
  FOR v_take IN SELECT * FROM public.ingredient_takes WHERE order_item_id = _order_item_id ORDER BY ingredient_id FOR UPDATE LOOP
    v_give := LEAST(round(v_take.quantity_base * LEAST(_quantity, v_line_qty) / v_line_qty, 4), v_take.quantity_base - v_take.restored_base);
    CONTINUE WHEN v_give <= 0;
    -- Marked given back at once, as D does: it is given back at most once, into the count or not.
    UPDATE public.ingredient_takes SET restored_base = restored_base + v_give
     WHERE order_item_id = v_take.order_item_id AND ingredient_id = v_take.ingredient_id;
    SELECT count_period INTO v_period FROM public.ingredients WHERE id = v_take.ingredient_id FOR UPDATE;
    IF v_period = v_take.count_period THEN
      PERFORM public.inv_move(v_take.ingredient_id, 'sale_return', v_give, NULL, 'order_item', _order_item_id, _order_item_id, NULL, NULL, NULL);
      v_touched := v_touched || v_take.ingredient_id;
    END IF;
  END LOOP;
  IF cardinality(v_touched) > 0 THEN
    PERFORM public.inv_reopen_dishes(v_touched);
  END IF;
  RETURN cardinality(v_touched);
END;
$$;

/** A cancelled order gives back the lines the kitchen had not started. */
CREATE FUNCTION public.inv_restore_on_cancel() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_line record;
BEGIN
  BEGIN
    FOR v_line IN
      SELECT oi.id, oi.quantity FROM public.order_items oi
       WHERE oi.order_id = NEW.id AND oi.status = 'pending'
         AND EXISTS (SELECT 1 FROM public.ingredient_takes t WHERE t.order_item_id = oi.id)
    LOOP
      PERFORM public.inv_restore_line(v_line.id, v_line.quantity);
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'inventory: stock not given back for cancelled order %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;
CREATE TRIGGER zz_restore_ingredient_stock_on_cancel AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.status = 'cancelled'::public.order_status AND OLD.status IS DISTINCT FROM 'cancelled'::public.order_status)
  EXECUTE FUNCTION public.inv_restore_on_cancel();

/** A voided line gives back what was voided, if the kitchen had not started it. */
CREATE FUNCTION public.inv_restore_on_void() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  BEGIN
    PERFORM public.inv_restore_line(NEW.id, NEW.voided_quantity - OLD.voided_quantity);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'inventory: stock not given back for voided line %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;
CREATE TRIGGER zz_restore_ingredient_stock_on_void AFTER UPDATE OF voided_quantity ON public.order_items
  FOR EACH ROW WHEN (NEW.voided_quantity > OLD.voided_quantity AND OLD.status = 'pending'::public.order_item_status)
  EXECUTE FUNCTION public.inv_restore_on_void();

-- ---------------------------------------------------------- admin RPCs

/**
 * Changes the restaurant's inventory settings. _settings: { sold_out_on_ingredient?: boolean, cost_basis?: 'net'|'gross' }.
 * Switching "sold out when an ingredient runs out" on closes the dishes whose ingredient is out right now; off brings
 * back every dish it closed.
 */
CREATE FUNCTION public.admin_save_inventory_settings(_settings jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_before public.inventory_settings := public.inv_settings_of(v_venue);
  v_sold boolean := COALESCE((_settings ->> 'sold_out_on_ingredient')::boolean, v_before.sold_out_on_ingredient);
  v_basis text := COALESCE(_settings ->> 'cost_basis', v_before.cost_basis);
  v_row public.inventory_settings;
  v_changed integer := 0;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_save_inventory_settings', _idempotency_key, _settings);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_basis NOT IN ('net', 'gross') THEN
    RAISE EXCEPTION 'The cost basis is net or gross' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  INSERT INTO public.inventory_settings AS s (venue_id, sold_out_on_ingredient, cost_basis, updated_by, updated_at)
  VALUES (v_venue, v_sold, v_basis, auth.uid(), now())
  ON CONFLICT (venue_id) DO UPDATE SET sold_out_on_ingredient = EXCLUDED.sold_out_on_ingredient, cost_basis = EXCLUDED.cost_basis,
    updated_by = EXCLUDED.updated_by, updated_at = now()
  RETURNING * INTO v_row;
  IF v_sold AND NOT v_before.sold_out_on_ingredient THEN
    v_changed := public.inv_close_dishes_for(ARRAY(SELECT id FROM public.ingredients WHERE venue_id = v_venue AND on_hand_base <= 0));
  ELSIF v_before.sold_out_on_ingredient AND NOT v_sold THEN
    v_changed := public.inv_reopen_dishes(NULL, v_venue, true);
  END IF;
  PERFORM public.write_audit('inventory.settings_saved', 'venue', v_venue,
    jsonb_build_object('sold_out_on_ingredient', v_before.sold_out_on_ingredient, 'cost_basis', v_before.cost_basis),
    jsonb_build_object('sold_out_on_ingredient', v_row.sold_out_on_ingredient, 'cost_basis', v_row.cost_basis, 'dishes_changed', v_changed),
    NULL, NULL, _idempotency_key);
  v_result := jsonb_build_object('sold_out_on_ingredient', v_row.sold_out_on_ingredient, 'cost_basis', v_row.cost_basis, 'dishes_changed', v_changed);
  RETURN public.idem_finish('admin_save_inventory_settings', _idempotency_key, v_result);
END;
$$;

-- ------------------------------------------------------------- privileges

REVOKE ALL ON FUNCTION public.inv_close_dishes_for(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_reopen_dishes(uuid[], uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_take_for_line() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_restore_line(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_restore_on_cancel() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_restore_on_void() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_after_stock_change(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inv_close_dishes_for(uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_reopen_dishes(uuid[], uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_take_for_line() TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_restore_line(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_restore_on_cancel() TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_restore_on_void() TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_after_stock_change(uuid[]) TO service_role;

REVOKE ALL ON FUNCTION public.admin_save_inventory_settings(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_inventory_settings(jsonb, text) TO authenticated, service_role;
