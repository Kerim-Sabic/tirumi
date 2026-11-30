-- Inventory, slice 1: ingredients and units, storage locations, suppliers, the stock ledger.
--
-- Stock records for the restaurant's own control; the accountant keeps the books. Nothing
-- here issues a fiscal receipt or touches the till's ledger.
--
-- Units. An ingredient is counted, bought and costed in one of g, kg, ml, l or piece. Stock
-- is kept in the base unit (g, ml, piece) so every conversion is one multiplication
-- (kg and l are 1000 of the base). A recipe or a goods-in line may use any unit of the same
-- kind (grams in the recipe, kilograms on the delivery note); a different kind is refused.
--
-- Money. Costs are minor units of the restaurant's currency (restaurant_settings.currency) per
-- BASE unit, kept as numeric because a gram of coffee costs a fraction of a minor unit; every
-- total shown or exported is rounded once, to a whole minor unit.
--
-- Negative stock is allowed and shown: real bars run that way until the next count.
--
-- Every write is a SECURITY DEFINER admin function (idempotency key, audit row); the tables
-- are read-only to the restaurant's admins through row level security and nothing else may
-- read them (purchase prices are the owner's business).

-- ------------------------------------------------------------------ units

/** How many base units one of _unit is: g and ml and piece 1, kg and l 1000; NULL for anything else. */
CREATE FUNCTION public.inv_unit_factor(_unit text) RETURNS numeric
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT CASE _unit WHEN 'g' THEN 1 WHEN 'kg' THEN 1000 WHEN 'ml' THEN 1 WHEN 'l' THEN 1000 WHEN 'piece' THEN 1 END::numeric;
$$;

/** The base unit of a unit: g for g and kg, ml for ml and l, piece for piece; NULL for anything else. */
CREATE FUNCTION public.inv_unit_base(_unit text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT CASE _unit WHEN 'g' THEN 'g' WHEN 'kg' THEN 'g' WHEN 'ml' THEN 'ml' WHEN 'l' THEN 'ml' WHEN 'piece' THEN 'piece' END;
$$;

/** A quantity in _unit as base units of the ingredient's unit; refuses another kind ("grams of a bottled drink"). */
CREATE FUNCTION public.inv_to_base(_quantity numeric, _unit text, _ingredient_unit text) RETURNS numeric
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
BEGIN
  IF public.inv_unit_factor(_unit) IS NULL THEN
    RAISE EXCEPTION 'Unknown unit: %', COALESCE(_unit, 'none') USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF public.inv_unit_base(_unit) IS DISTINCT FROM public.inv_unit_base(_ingredient_unit) THEN
    RAISE EXCEPTION 'Cannot use % for an ingredient counted in %', _unit, _ingredient_unit USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN _quantity * public.inv_unit_factor(_unit);
END;
$$;

/** A money amount in minor units to a whole minor unit, half away from zero. */
CREATE FUNCTION public.inv_round_minor(_minor numeric) RETURNS bigint
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT round(_minor)::bigint;
$$;

-- ----------------------------------------------------------------- tables

CREATE TABLE public.inventory_locations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 40),
    sort_order integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX inventory_locations_name_key ON public.inventory_locations (venue_id, lower(btrim(name)));
COMMENT ON TABLE public.inventory_locations IS 'Where stock is kept (bar, kitchen, store room): one list per restaurant. A count is taken per location.';

CREATE TABLE public.inventory_suppliers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
    contact text CHECK (contact IS NULL OR length(contact) <= 200),
    note text CHECK (note IS NULL OR length(note) <= 500),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX inventory_suppliers_name_key ON public.inventory_suppliers (venue_id, lower(btrim(name)));

CREATE TABLE public.inventory_settings (
    venue_id uuid PRIMARY KEY DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    -- Off by default: an order is never refused for ingredient stock. When on, a dish whose ingredient has run
    -- out is marked sold out (workstream D's path, reason 'stock') and comes back when the ingredient does.
    sold_out_on_ingredient boolean NOT NULL DEFAULT false,
    -- What a purchase costs for the average: 'net' (VAT excluded: a VAT payer takes the VAT back) or
    -- 'gross' (a restaurant outside the VAT system pays it for good).
    cost_basis text NOT NULL DEFAULT 'net' CHECK (cost_basis IN ('net', 'gross')),
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.ingredients (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
    unit text NOT NULL CHECK (unit IN ('g', 'kg', 'ml', 'l', 'piece')),
    supplier_id uuid REFERENCES public.inventory_suppliers(id) ON DELETE SET NULL,
    location_id uuid REFERENCES public.inventory_locations(id) ON DELETE SET NULL,
    -- Where it stands on the shelf of its location, so a count goes in shelf order.
    shelf_order integer NOT NULL DEFAULT 0,
    -- On hand in BASE units (g, ml, piece). Negative when more has been sold than bought or counted.
    on_hand_base numeric(18, 4) NOT NULL DEFAULT 0,
    -- Weighted average purchase cost: minor units per BASE unit.
    avg_cost_base numeric(20, 8) NOT NULL DEFAULT 0 CHECK (avg_cost_base >= 0),
    -- Low when on hand is at or under this (BASE units); NULL = not watched.
    low_threshold_base numeric(18, 4) CHECK (low_threshold_base IS NULL OR low_threshold_base >= 0),
    -- Bumped by every posted count: a sale taken before a count is not given back after it.
    count_period integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ingredients_name_key ON public.ingredients (venue_id, lower(btrim(name)));
CREATE INDEX idx_ingredients_location ON public.ingredients (venue_id, location_id, shelf_order, name);
COMMENT ON COLUMN public.ingredients.on_hand_base IS 'Base units (g, ml, piece); may be negative. Changed only by the inventory functions, each with a stock_movements row.';
COMMENT ON COLUMN public.ingredients.avg_cost_base IS 'Weighted average purchase cost, minor units of the restaurant''s currency per base unit (not rounded: a gram costs a fraction of a minor unit).';

CREATE TABLE public.stock_movements (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('goods_in', 'goods_in_storno', 'sale', 'sale_return', 'count', 'write_off')),
    -- Signed, base units.
    quantity_base numeric(18, 4) NOT NULL,
    -- The cost per base unit this movement is valued at (a delivery: its own price; the rest: the average).
    unit_cost_base numeric(20, 8) NOT NULL DEFAULT 0,
    value_minor bigint NOT NULL DEFAULT 0,
    balance_base numeric(18, 4) NOT NULL,
    -- The document or order line behind it (no foreign key: the ledger outlives them).
    ref_type text,
    ref_id uuid,
    order_item_id uuid,
    reason_code text,
    note text,
    person_label text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_stock_movements_ingredient ON public.stock_movements (ingredient_id, id DESC);
CREATE INDEX idx_stock_movements_venue_time ON public.stock_movements (venue_id, created_at);
CREATE INDEX idx_stock_movements_ref ON public.stock_movements (ref_type, ref_id);
COMMENT ON TABLE public.stock_movements IS 'The stock card: every change of an ingredient''s stock, signed, with the balance after it. Append only.';

CREATE TRIGGER update_inventory_locations_updated_at BEFORE UPDATE ON public.inventory_locations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_inventory_suppliers_updated_at BEFORE UPDATE ON public.inventory_suppliers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_ingredients_updated_at BEFORE UPDATE ON public.ingredients
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- A supplier or location belongs to the ingredient's own restaurant, whatever the client says.
CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.ingredients
  FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('supplier_id', 'inventory_suppliers', 'location_id', 'inventory_locations');

/** The ledger is append only: nobody rewrites or deletes a movement (a restaurant's cascade aside). */
CREATE FUNCTION public.inv_movements_append_only() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'A stock movement cannot be changed: post a correction instead' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER aa_append_only BEFORE UPDATE ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.inv_movements_append_only();

-- ---------------------------------------------------------------- access

ALTER TABLE public.inventory_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read locations" ON public.inventory_locations FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read suppliers" ON public.inventory_suppliers FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read inventory settings" ON public.inventory_settings FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read ingredients" ON public.ingredients FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read the stock card" ON public.stock_movements FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));

REVOKE ALL ON TABLE public.inventory_locations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.inventory_suppliers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.inventory_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ingredients FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.stock_movements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.inventory_locations TO authenticated;
GRANT SELECT ON TABLE public.inventory_suppliers TO authenticated;
GRANT SELECT ON TABLE public.inventory_settings TO authenticated;
GRANT SELECT ON TABLE public.ingredients TO authenticated;
GRANT SELECT ON TABLE public.stock_movements TO authenticated;
GRANT ALL ON TABLE public.inventory_locations TO service_role;
GRANT ALL ON TABLE public.inventory_suppliers TO service_role;
GRANT ALL ON TABLE public.inventory_settings TO service_role;
GRANT ALL ON TABLE public.ingredients TO service_role;
GRANT ALL ON TABLE public.stock_movements TO service_role;

-- ---------------------------------------------------------------- helpers

/** The request's restaurant, for one of its admins; everything the admin functions do is in it. */
CREATE FUNCTION public.inv_admin_venue() RETURNS uuid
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
    RAISE EXCEPTION 'Only a manager of this restaurant can change its inventory' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  RETURN v_venue;
END;
$$;

/** The restaurant's settings row (defaults when it has none yet). */
CREATE FUNCTION public.inv_settings_of(_venue uuid) RETURNS public.inventory_settings
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT s FROM public.inventory_settings s WHERE s.venue_id = _venue),
                  ROW(_venue, false, 'net', NULL, now())::public.inventory_settings);
$$;

/**
 * The dishes and options whose recipe uses an ingredient, as one line of names (NULL when none).
 * Slice 2 (recipes) replaces this with the real lookup.
 */
CREATE FUNCTION public.inv_ingredient_used_in(_ingredient uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT NULL::text;
$$;

/**
 * Changes an ingredient's stock by _delta base units and writes the stock card row. The one place stock
 * moves. _unit_cost: the cost per base unit this movement is valued at (NULL = the ingredient's average).
 * Returns the new balance.
 */
CREATE FUNCTION public.inv_move(_ingredient uuid, _kind text, _delta numeric, _unit_cost numeric, _ref_type text,
                                _ref_id uuid, _order_item uuid, _reason_code text, _note text, _person text) RETURNS numeric
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_ing public.ingredients;
  v_cost numeric;
BEGIN
  UPDATE public.ingredients SET on_hand_base = on_hand_base + _delta WHERE id = _ingredient RETURNING * INTO v_ing;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ingredient not found' USING ERRCODE = 'no_data_found';
  END IF;
  v_cost := COALESCE(_unit_cost, v_ing.avg_cost_base);
  INSERT INTO public.stock_movements(venue_id, ingredient_id, kind, quantity_base, unit_cost_base, value_minor, balance_base,
                                     ref_type, ref_id, order_item_id, reason_code, note, person_label, created_by)
  VALUES (v_ing.venue_id, _ingredient, _kind, _delta, v_cost, public.inv_round_minor(_delta * v_cost), v_ing.on_hand_base,
          _ref_type, _ref_id, _order_item, _reason_code, _note, _person, auth.uid());
  RETURN v_ing.on_hand_base;
END;
$$;

-- -------------------------------------------------------------- admin RPCs

/** Creates or changes a storage location. _location: { id?, name, sort_order?, is_active? }. */
CREATE FUNCTION public.admin_save_inventory_location(_location jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_name text := nullif(left(btrim(COALESCE(_location ->> 'name', '')), 40), '');
  v_row public.inventory_locations;
  v_before public.inventory_locations;
  v_id uuid := nullif(_location ->> 'id', '')::uuid;
BEGIN
  v_replay := public.idem_begin('admin_save_inventory_location', _idempotency_key, _location);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'A location needs a name' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  BEGIN
    IF v_id IS NULL THEN
      INSERT INTO public.inventory_locations(venue_id, name, sort_order)
      VALUES (v_venue, v_name, COALESCE((_location ->> 'sort_order')::int, (SELECT COALESCE(max(sort_order), 0) + 1 FROM public.inventory_locations WHERE venue_id = v_venue)))
      RETURNING * INTO v_row;
    ELSE
      SELECT * INTO v_before FROM public.inventory_locations WHERE id = v_id AND venue_id = v_venue;
      IF NOT FOUND THEN RAISE EXCEPTION 'Location not found' USING ERRCODE = 'no_data_found'; END IF;
      UPDATE public.inventory_locations
         SET name = v_name, sort_order = COALESCE((_location ->> 'sort_order')::int, sort_order),
             is_active = COALESCE((_location ->> 'is_active')::boolean, is_active)
       WHERE id = v_id RETURNING * INTO v_row;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'There is already a location called %', v_name USING ERRCODE = 'unique_violation';
  END;
  PERFORM public.write_audit('location.saved', 'inventory_location', v_row.id,
                             CASE WHEN v_before.id IS NULL THEN NULL ELSE to_jsonb(v_before) - 'venue_id' END, to_jsonb(v_row) - 'venue_id',
                             NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_save_inventory_location', _idempotency_key, to_jsonb(v_row));
END;
$$;

/** Creates or changes a supplier. _supplier: { id?, name, contact?, note?, is_active? }. */
CREATE FUNCTION public.admin_save_supplier(_supplier jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_name text := nullif(left(btrim(COALESCE(_supplier ->> 'name', '')), 80), '');
  v_row public.inventory_suppliers;
  v_before public.inventory_suppliers;
  v_id uuid := nullif(_supplier ->> 'id', '')::uuid;
BEGIN
  v_replay := public.idem_begin('admin_save_supplier', _idempotency_key, _supplier);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'A supplier needs a name' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  BEGIN
    IF v_id IS NULL THEN
      INSERT INTO public.inventory_suppliers(venue_id, name, contact, note)
      VALUES (v_venue, v_name, nullif(left(btrim(COALESCE(_supplier ->> 'contact', '')), 200), ''), nullif(left(btrim(COALESCE(_supplier ->> 'note', '')), 500), ''))
      RETURNING * INTO v_row;
    ELSE
      SELECT * INTO v_before FROM public.inventory_suppliers WHERE id = v_id AND venue_id = v_venue;
      IF NOT FOUND THEN RAISE EXCEPTION 'Supplier not found' USING ERRCODE = 'no_data_found'; END IF;
      UPDATE public.inventory_suppliers
         SET name = v_name,
             contact = CASE WHEN _supplier ? 'contact' THEN nullif(left(btrim(COALESCE(_supplier ->> 'contact', '')), 200), '') ELSE contact END,
             note = CASE WHEN _supplier ? 'note' THEN nullif(left(btrim(COALESCE(_supplier ->> 'note', '')), 500), '') ELSE note END,
             is_active = COALESCE((_supplier ->> 'is_active')::boolean, is_active)
       WHERE id = v_id RETURNING * INTO v_row;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'There is already a supplier called %', v_name USING ERRCODE = 'unique_violation';
  END;
  PERFORM public.write_audit('supplier.saved', 'inventory_supplier', v_row.id,
                             CASE WHEN v_before.id IS NULL THEN NULL ELSE to_jsonb(v_before) - 'venue_id' END, to_jsonb(v_row) - 'venue_id',
                             NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_save_supplier', _idempotency_key, to_jsonb(v_row));
END;
$$;

/**
 * Creates or changes an ingredient.
 * _ingredient: { id?, name, unit, cost_minor?, supplier_id?, location_id?, shelf_order?, low_threshold?, is_active? }
 *   cost_minor: the average purchase cost per ingredient UNIT (per kg for kg), minor units; left out = unchanged.
 *   low_threshold: in the ingredient's unit; null = not watched.
 * The unit may change inside its kind (g to kg); a different kind is refused once there is stock or a recipe.
 * An ingredient in a recipe cannot be switched off. Returns the row.
 */
CREATE FUNCTION public.admin_save_ingredient(_ingredient jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_id uuid := nullif(_ingredient ->> 'id', '')::uuid;
  v_name text := nullif(left(btrim(COALESCE(_ingredient ->> 'name', '')), 80), '');
  v_unit text := _ingredient ->> 'unit';
  v_before public.ingredients;
  v_row public.ingredients;
  v_factor numeric;
  v_cost numeric;
  v_low numeric;
  v_used text;
BEGIN
  v_replay := public.idem_begin('admin_save_ingredient', _idempotency_key, _ingredient);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'An ingredient needs a name' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF public.inv_unit_factor(v_unit) IS NULL THEN
    RAISE EXCEPTION 'Pick a unit: g, kg, ml, l or piece' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_factor := public.inv_unit_factor(v_unit);
  IF _ingredient ? 'cost_minor' AND jsonb_typeof(_ingredient -> 'cost_minor') = 'number' THEN
    IF (_ingredient ->> 'cost_minor')::numeric < 0 THEN
      RAISE EXCEPTION 'A cost cannot be below zero' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_cost := (_ingredient ->> 'cost_minor')::numeric / v_factor;
  END IF;
  IF jsonb_typeof(_ingredient -> 'low_threshold') = 'number' THEN
    IF (_ingredient ->> 'low_threshold')::numeric < 0 THEN
      RAISE EXCEPTION 'The low level cannot be below zero' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_low := (_ingredient ->> 'low_threshold')::numeric * v_factor;
  END IF;

  BEGIN
    IF v_id IS NULL THEN
      INSERT INTO public.ingredients(venue_id, name, unit, supplier_id, location_id, shelf_order, avg_cost_base, low_threshold_base)
      VALUES (v_venue, v_name, v_unit, nullif(_ingredient ->> 'supplier_id', '')::uuid, nullif(_ingredient ->> 'location_id', '')::uuid,
              COALESCE((_ingredient ->> 'shelf_order')::int, 0), COALESCE(v_cost, 0), v_low)
      RETURNING * INTO v_row;
    ELSE
      SELECT * INTO v_before FROM public.ingredients WHERE id = v_id AND venue_id = v_venue FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Ingredient not found' USING ERRCODE = 'no_data_found'; END IF;
      IF public.inv_unit_base(v_unit) IS DISTINCT FROM public.inv_unit_base(v_before.unit)
         AND (v_before.on_hand_base <> 0 OR EXISTS (SELECT 1 FROM public.stock_movements WHERE ingredient_id = v_id)
              OR public.inv_ingredient_used_in(v_id) IS NOT NULL) THEN
        RAISE EXCEPTION 'This ingredient already has stock or recipes in %: it cannot be counted in % now', v_before.unit, v_unit
          USING ERRCODE = 'check_violation';
      END IF;
      IF COALESCE((_ingredient ->> 'is_active')::boolean, v_before.is_active) = false AND v_before.is_active THEN
        v_used := public.inv_ingredient_used_in(v_id);
        IF v_used IS NOT NULL THEN
          RAISE EXCEPTION 'It is in a recipe (%): take it out there first', v_used USING ERRCODE = 'check_violation';
        END IF;
      END IF;
      UPDATE public.ingredients
         SET name = v_name, unit = v_unit,
             supplier_id = CASE WHEN _ingredient ? 'supplier_id' THEN nullif(_ingredient ->> 'supplier_id', '')::uuid ELSE supplier_id END,
             location_id = CASE WHEN _ingredient ? 'location_id' THEN nullif(_ingredient ->> 'location_id', '')::uuid ELSE location_id END,
             shelf_order = COALESCE((_ingredient ->> 'shelf_order')::int, shelf_order),
             avg_cost_base = COALESCE(v_cost, avg_cost_base),
             low_threshold_base = CASE WHEN _ingredient ? 'low_threshold' THEN v_low ELSE low_threshold_base END,
             is_active = COALESCE((_ingredient ->> 'is_active')::boolean, is_active)
       WHERE id = v_id RETURNING * INTO v_row;
    END IF;

  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'There is already an ingredient called %', v_name USING ERRCODE = 'unique_violation';
  END;

  PERFORM public.write_audit('ingredient.saved', 'ingredient', v_row.id,
    CASE WHEN v_before.id IS NULL THEN NULL ELSE jsonb_build_object('name', v_before.name, 'unit', v_before.unit,
      'avg_cost_base', v_before.avg_cost_base, 'is_active', v_before.is_active) END,
    jsonb_build_object('name', v_row.name, 'unit', v_row.unit, 'avg_cost_base', v_row.avg_cost_base, 'is_active', v_row.is_active),
    NULL, NULL, _idempotency_key);
  -- A new average cost changes the cost of every dish that uses it (slice 2 defines this; absent before it).
  IF v_before.id IS NOT NULL AND v_row.avg_cost_base IS DISTINCT FROM v_before.avg_cost_base
     AND to_regprocedure('public.inv_recompute_for_ingredients(uuid[])') IS NOT NULL THEN
    PERFORM public.inv_recompute_for_ingredients(ARRAY[v_row.id]);
  END IF;
  RETURN public.idem_finish('admin_save_ingredient', _idempotency_key, to_jsonb(v_row));
END;
$$;

-- ------------------------------------------------------------- privileges

REVOKE ALL ON FUNCTION public.inv_unit_factor(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_unit_base(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_to_base(numeric, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_round_minor(numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_movements_append_only() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_admin_venue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_settings_of(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_ingredient_used_in(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_move(uuid, text, numeric, numeric, text, uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inv_unit_factor(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_unit_base(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_to_base(numeric, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_round_minor(numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_movements_append_only() TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_admin_venue() TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_settings_of(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_ingredient_used_in(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_move(uuid, text, numeric, numeric, text, uuid, uuid, text, text, text) TO service_role;

-- The admin's calls: the functions check who is asking.
REVOKE ALL ON FUNCTION public.admin_save_inventory_location(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_supplier(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_ingredient(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_inventory_location(jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_supplier(jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_ingredient(jsonb, text) TO authenticated, service_role;
