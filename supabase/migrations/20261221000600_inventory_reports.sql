-- Inventory, slice 6: reports and the accountant's export.
--
-- Stock records for the restaurant's own control; the accountant keeps the books. Nothing here is an
-- accounting document or a fiscal one.
--
--   admin_inventory_overview()     what the admin's home and the stock page show first: value, low stock, last count
--   admin_stock_report(location)   stock on hand with value, ingredient by ingredient
--   admin_stock_card(ingredient)   every movement of one ingredient, newest first, with the balance after it
--   admin_consumption_report(from,to)  per ingredient: received, used by sales (from the recipes), written off,
--                                      count differences, and the actual use they add up to
--   admin_food_cost_report(days)   food cost % per dish and per category, with what was sold
--   admin_inventory_export(kind, from, to, count)  CSV for the accountant: goods_in, stock_list, count_differences, write_offs
--
-- Quantities are in each ingredient's own unit (kg for kg); money is minor units of the restaurant's
-- currency. Stock value counts what is on the shelf (an ingredient below zero is worth nothing here, and is
-- listed as negative so it gets counted).

/** Quantity in an ingredient's unit, 4 decimals. */
CREATE FUNCTION public.inv_in_unit(_base numeric, _unit text) RETURNS numeric
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT round(_base / public.inv_unit_factor(_unit), 4);
$$;

/** Cost per ingredient unit (per kg for kg), minor units, 4 decimals. */
CREATE FUNCTION public.inv_cost_in_unit(_cost_base numeric, _unit text) RETURNS numeric
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT round(_cost_base * public.inv_unit_factor(_unit), 4);
$$;

/** A text field of the export: quoted, quotes doubled, and a leading = + - @ made harmless for a spreadsheet. */
CREATE FUNCTION public.inv_csv_text(_value text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT '"' || replace(CASE WHEN COALESCE(_value, '') ~ '^[=+@-]' THEN '''' || _value ELSE COALESCE(_value, '') END, '"', '""') || '"';
$$;

/** A number of the export: decimal comma, no trailing zeros. */
CREATE FUNCTION public.inv_csv_num(_value numeric) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN _value IS NULL THEN '' ELSE replace(trim_scale(round(_value, 4))::text, '.', ',') END;
$$;

/** A money amount of the export (minor units in, two decimals out, decimal comma). */
CREATE FUNCTION public.inv_csv_money(_minor numeric) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN _minor IS NULL THEN '' ELSE replace((round(_minor) / 100)::numeric(20, 2)::text, '.', ',') END;
$$;

-- ----------------------------------------------------------------- overview

CREATE FUNCTION public.admin_inventory_overview() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_settings public.inventory_settings := public.inv_settings_of(v_venue);
BEGIN
  RETURN jsonb_build_object(
    'currency', public.till_currency(v_venue),
    'settings', jsonb_build_object('sold_out_on_ingredient', v_settings.sold_out_on_ingredient, 'cost_basis', v_settings.cost_basis),
    'ingredients', (SELECT count(*) FROM public.ingredients WHERE venue_id = v_venue AND is_active),
    'stock_value_minor', (SELECT COALESCE(public.inv_round_minor(sum(GREATEST(on_hand_base, 0) * avg_cost_base)), 0)
                            FROM public.ingredients WHERE venue_id = v_venue AND is_active),
    'negative', (SELECT count(*) FROM public.ingredients WHERE venue_id = v_venue AND is_active AND on_hand_base < 0),
    'low_count', (SELECT count(*) FROM public.ingredients WHERE venue_id = v_venue AND is_active
                     AND low_threshold_base IS NOT NULL AND on_hand_base <= low_threshold_base),
    'low', COALESCE((SELECT jsonb_agg(jsonb_build_object('ingredient_id', i.id, 'name', i.name, 'unit', i.unit,
                       'on_hand', public.inv_in_unit(i.on_hand_base, i.unit), 'low_threshold', public.inv_in_unit(i.low_threshold_base, i.unit),
                       'location_name', l.name)
                       ORDER BY i.on_hand_base / NULLIF(i.low_threshold_base, 0), lower(i.name))
                       FROM (SELECT * FROM public.ingredients x WHERE x.venue_id = v_venue AND x.is_active
                                AND x.low_threshold_base IS NOT NULL AND x.on_hand_base <= x.low_threshold_base
                              ORDER BY x.on_hand_base / NULLIF(x.low_threshold_base, 0), lower(x.name) LIMIT 50) i
                       LEFT JOIN public.inventory_locations l ON l.id = i.location_id), '[]'::jsonb),
    'open_counts', (SELECT count(*) FROM public.stock_counts WHERE venue_id = v_venue AND status = 'open'),
    'goods_in_drafts', (SELECT count(*) FROM public.goods_receipts WHERE venue_id = v_venue AND status = 'draft'),
    'last_count', (SELECT jsonb_build_object('id', c.id, 'posted_at', c.posted_at, 'location_name', l.name, 'name', c.name,
                          'lines_counted', c.lines_counted, 'shortage_minor', c.shortage_minor, 'surplus_minor', c.surplus_minor)
                     FROM public.stock_counts c LEFT JOIN public.inventory_locations l ON l.id = c.location_id
                    WHERE c.venue_id = v_venue AND c.status = 'posted' ORDER BY c.posted_at DESC LIMIT 1));
END;
$$;

-- -------------------------------------------------------------- stock report

/** Every ingredient with what is on hand and what it is worth, in the ingredient's own unit. _location NULL: all. */
CREATE FUNCTION public.admin_stock_report(_location_id uuid DEFAULT NULL, _include_inactive boolean DEFAULT false) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
BEGIN
  RETURN jsonb_build_object(
    'currency', public.till_currency(v_venue),
    'ingredients', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', i.id, 'name', i.name, 'unit', i.unit, 'is_active', i.is_active,
               'location_id', i.location_id, 'location_name', l.name, 'supplier_id', i.supplier_id, 'supplier_name', s.name,
               'on_hand', public.inv_in_unit(i.on_hand_base, i.unit),
               'cost_minor', public.inv_cost_in_unit(i.avg_cost_base, i.unit),
               'value_minor', public.inv_round_minor(GREATEST(i.on_hand_base, 0) * i.avg_cost_base),
               'low_threshold', public.inv_in_unit(i.low_threshold_base, i.unit),
               'low', i.low_threshold_base IS NOT NULL AND i.on_hand_base <= i.low_threshold_base,
               'negative', i.on_hand_base < 0,
               'shelf_order', i.shelf_order)
             ORDER BY COALESCE(l.sort_order, 1000000), lower(COALESCE(l.name, '')), i.shelf_order, lower(i.name))
        FROM public.ingredients i
        LEFT JOIN public.inventory_locations l ON l.id = i.location_id
        LEFT JOIN public.inventory_suppliers s ON s.id = i.supplier_id
       WHERE i.venue_id = v_venue AND (i.is_active OR _include_inactive) AND (_location_id IS NULL OR i.location_id = _location_id)), '[]'::jsonb),
    'total_value_minor', (SELECT COALESCE(public.inv_round_minor(sum(GREATEST(i.on_hand_base, 0) * i.avg_cost_base)), 0)
                            FROM public.ingredients i
                           WHERE i.venue_id = v_venue AND i.is_active AND (_location_id IS NULL OR i.location_id = _location_id)));
END;
$$;

-- ---------------------------------------------------------------- stock card

/** One ingredient's movements, newest first, with the balance after each. */
CREATE FUNCTION public.admin_stock_card(_ingredient_id uuid, _limit integer DEFAULT 200) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_ing public.ingredients;
BEGIN
  SELECT * INTO v_ing FROM public.ingredients WHERE id = _ingredient_id AND venue_id = v_venue;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ingredient not found' USING ERRCODE = 'no_data_found'; END IF;
  RETURN jsonb_build_object(
    'ingredient', jsonb_build_object('id', v_ing.id, 'name', v_ing.name, 'unit', v_ing.unit,
                                     'on_hand', public.inv_in_unit(v_ing.on_hand_base, v_ing.unit),
                                     'cost_minor', public.inv_cost_in_unit(v_ing.avg_cost_base, v_ing.unit)),
    'movements', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', m.id, 'at', m.created_at, 'kind', m.kind,
               'quantity', public.inv_in_unit(m.quantity_base, v_ing.unit), 'value_minor', m.value_minor,
               'balance', public.inv_in_unit(m.balance_base, v_ing.unit),
               'reason_code', m.reason_code, 'note', m.note, 'person', m.person_label,
               'ref_type', m.ref_type, 'ref_id', m.ref_id, 'order_code', o.order_code) ORDER BY m.id DESC)
        FROM (SELECT * FROM public.stock_movements x WHERE x.ingredient_id = _ingredient_id ORDER BY x.id DESC
               LIMIT LEAST(GREATEST(COALESCE(_limit, 200), 1), 1000)) m
        LEFT JOIN public.order_items oi ON oi.id = m.order_item_id
        LEFT JOIN public.orders o ON o.id = oi.order_id), '[]'::jsonb));
END;
$$;

-- --------------------------------------------------------------- consumption

/**
 * Per ingredient for a period of business days: what came in, what the sales used according to the recipes
 * (net of what was given back), what was written off, what counts found (negative: a shortage), and the actual
 * use that adds up to: sales + write-offs - count differences. Values are the movements' own, minor units.
 */
CREATE FUNCTION public.admin_consumption_report(_from date, _to date) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  IF _from IS NULL OR _to IS NULL OR _to < _from OR _to - _from > 366 THEN
    RAISE EXCEPTION 'Pick a period of at most a year' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT starts_at INTO v_start FROM public.business_day_range(_from);
  SELECT ends_at INTO v_end FROM public.business_day_range(_to);
  RETURN jsonb_build_object(
    'currency', public.till_currency(v_venue), 'from', _from, 'to', _to,
    'ingredients', COALESCE((
      SELECT jsonb_agg(row_to_json(r)::jsonb ORDER BY lower(r.name)) FROM (
        SELECT i.id AS ingredient_id, i.name, i.unit,
               public.inv_in_unit(COALESCE(sum(m.quantity_base) FILTER (WHERE m.kind IN ('goods_in', 'goods_in_storno')), 0), i.unit) AS received,
               public.inv_in_unit(-COALESCE(sum(m.quantity_base) FILTER (WHERE m.kind IN ('sale', 'sale_return')), 0), i.unit) AS used_by_sales,
               public.inv_in_unit(-COALESCE(sum(m.quantity_base) FILTER (WHERE m.kind = 'write_off'), 0), i.unit) AS written_off,
               public.inv_in_unit(COALESCE(sum(m.quantity_base) FILTER (WHERE m.kind = 'count'), 0), i.unit) AS count_difference,
               public.inv_in_unit(-COALESCE(sum(m.quantity_base) FILTER (WHERE m.kind IN ('sale', 'sale_return', 'write_off', 'count')), 0), i.unit) AS actual_use,
               COALESCE(sum(m.value_minor) FILTER (WHERE m.kind IN ('goods_in', 'goods_in_storno')), 0) AS received_minor,
               -COALESCE(sum(m.value_minor) FILTER (WHERE m.kind IN ('sale', 'sale_return')), 0) AS used_by_sales_minor,
               -COALESCE(sum(m.value_minor) FILTER (WHERE m.kind = 'write_off'), 0) AS written_off_minor,
               COALESCE(sum(m.value_minor) FILTER (WHERE m.kind = 'count'), 0) AS count_difference_minor,
               -COALESCE(sum(m.value_minor) FILTER (WHERE m.kind IN ('sale', 'sale_return', 'write_off', 'count')), 0) AS actual_use_minor
          FROM public.ingredients i
          JOIN public.stock_movements m ON m.ingredient_id = i.id AND m.created_at >= v_start AND m.created_at < v_end
         WHERE i.venue_id = v_venue
         GROUP BY i.id, i.name, i.unit) r), '[]'::jsonb));
END;
$$;

-- ------------------------------------------------------------ food cost

/**
 * Food cost per dish and per category over the last _days days (default 28): the dish's cost (computed from its
 * recipe or typed by hand), its price without VAT, what share the cost is, and what was sold. A category's share
 * is its cost over its sales WITHOUT VAT, weighted by what was sold. Dishes with no cost at all are listed as such:
 * their share is not guessed.
 */
CREATE FUNCTION public.admin_food_cost_report(_days integer DEFAULT 28) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_days integer := LEAST(GREATEST(COALESCE(_days, 28), 1), 366);
  v_since timestamptz := now() - make_interval(days => v_days);
BEGIN
  RETURN (
    WITH dishes AS (
      SELECT mi.id, mi.name, c.id AS category_id, c.name AS category, c.sort_order AS category_order, s.name AS section, s.sort_order AS section_order,
             mi.sort_order, mi.price, mi.food_cost, mi.food_cost_source,
             COALESCE(mi.tax_rate_bp, rs.default_tax_rate_bp, 1700) AS tax_bp,
             COALESCE(sold.units, 0) AS units, COALESCE(sold.gross_minor, 0) AS gross_minor
        FROM public.menu_items mi
        JOIN public.subcategories s ON s.id = mi.subcategory_id AND s.deleted_at IS NULL
        JOIN public.categories c ON c.id = s.category_id AND c.deleted_at IS NULL
        LEFT JOIN public.restaurant_settings rs ON rs.venue_id = mi.venue_id
        LEFT JOIN LATERAL (SELECT sum(n.quantity)::bigint AS units, sum(n.line_total_minor)::bigint AS gross_minor
                             FROM public.net_sales n WHERE n.venue_id = v_venue AND n.menu_item_id = mi.id AND n.created_at >= v_since) sold ON true
       WHERE mi.venue_id = v_venue AND mi.deleted_at IS NULL
    ),
    priced AS (
      SELECT d.*, round(d.price / (1 + d.tax_bp / 10000.0), 2) AS net_price,
             -- What was sold, without VAT.
             d.gross_minor / (1 + d.tax_bp / 10000.0) AS net_sales_minor,
             d.units * d.food_cost * 100 AS cost_minor
        FROM dishes d
    )
    SELECT jsonb_build_object(
      'currency', public.till_currency(v_venue), 'days', v_days,
      'dishes', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                  'menu_item_id', p.id, 'name', p.name, 'category', p.category, 'section', p.section, 'price', p.price, 'net_price', p.net_price,
                  'food_cost', p.food_cost, 'food_cost_source', p.food_cost_source,
                  'cost_pct', CASE WHEN p.food_cost IS NOT NULL AND p.net_price > 0 THEN round(p.food_cost / p.net_price * 100, 1) END,
                  'margin', CASE WHEN p.food_cost IS NOT NULL THEN round(p.net_price - p.food_cost, 2) END,
                  'units', p.units, 'net_sales_minor', public.inv_round_minor(p.net_sales_minor),
                  'cost_minor', CASE WHEN p.food_cost IS NOT NULL THEN public.inv_round_minor(p.cost_minor) END)
                  ORDER BY p.category_order, p.section_order, p.sort_order, p.name) FROM priced p), '[]'::jsonb),
      'categories', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                  'category', x.category, 'dishes', x.dishes, 'with_cost', x.with_cost, 'with_recipe', x.with_recipe, 'units', x.units,
                  'net_sales_minor', public.inv_round_minor(x.net_sales_minor), 'cost_minor', public.inv_round_minor(x.cost_minor),
                  -- Only over what has a cost: a dish with no cost does not make the share look better.
                  'cost_pct', CASE WHEN x.costed_sales > 0 THEN round(x.cost_minor / x.costed_sales * 100, 1) END)
                  ORDER BY x.category_order) FROM (
                  SELECT p.category, p.category_order, count(*) AS dishes, count(*) FILTER (WHERE p.food_cost IS NOT NULL) AS with_cost,
                         count(*) FILTER (WHERE p.food_cost_source = 'recipe') AS with_recipe, COALESCE(sum(p.units), 0) AS units,
                         COALESCE(sum(p.net_sales_minor), 0) AS net_sales_minor,
                         COALESCE(sum(p.cost_minor) FILTER (WHERE p.food_cost IS NOT NULL), 0) AS cost_minor,
                         COALESCE(sum(p.net_sales_minor) FILTER (WHERE p.food_cost IS NOT NULL), 0) AS costed_sales
                    FROM priced p GROUP BY p.category, p.category_order) x), '[]'::jsonb),
      'coverage', (SELECT jsonb_build_object('dishes', count(*), 'with_cost', count(*) FILTER (WHERE p.food_cost IS NOT NULL),
                           'with_recipe', count(*) FILTER (WHERE p.food_cost_source = 'recipe')) FROM priced p),
      'total', (SELECT jsonb_build_object('units', COALESCE(sum(p.units), 0), 'net_sales_minor', public.inv_round_minor(COALESCE(sum(p.net_sales_minor), 0)),
                           'cost_minor', public.inv_round_minor(COALESCE(sum(p.cost_minor) FILTER (WHERE p.food_cost IS NOT NULL), 0)),
                           'cost_pct', CASE WHEN COALESCE(sum(p.net_sales_minor) FILTER (WHERE p.food_cost IS NOT NULL), 0) > 0
                                            THEN round(sum(p.cost_minor) FILTER (WHERE p.food_cost IS NOT NULL)
                                                       / sum(p.net_sales_minor) FILTER (WHERE p.food_cost IS NOT NULL) * 100, 1) END)
                  FROM priced p)));
END;
$$;

-- ------------------------------------------------------------------ export

/**
 * CSV for the accountant, as the till's accounting_export writes it (semicolons, decimal comma, quoted text).
 *   goods_in           every goods-in line posted in the period (storno lines negative)
 *   stock_list         what is on hand now and what it is worth (the period is ignored)
 *   count_differences  the lines of one posted count (_count_id), or of every count posted in the period
 *   write_offs         every write-off line in the period
 */
CREATE FUNCTION public.admin_inventory_export(_kind text, _from date, _to date, _count_id uuid DEFAULT NULL) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_out text;
BEGIN
  IF _kind NOT IN ('goods_in', 'stock_list', 'count_differences', 'write_offs') THEN
    RAISE EXCEPTION 'Unknown export' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _kind <> 'stock_list' AND _count_id IS NULL AND (_from IS NULL OR _to IS NULL OR _to < _from OR _to - _from > 366) THEN
    RAISE EXCEPTION 'Pick a period of at most a year' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF _kind = 'goods_in' THEN
    SELECT 'date;document;supplier;kind;status;ingredient;quantity;unit;price_net;vat_rate;net;vat;gross;currency'
           || COALESCE(E'\n' || string_agg(concat_ws(';',
                r.document_date::text, public.inv_csv_text(r.document_number), public.inv_csv_text(s.name), r.kind, r.status,
                public.inv_csv_text(i.name), public.inv_csv_num(l.quantity), l.unit, public.inv_csv_money(l.unit_cost_minor),
                public.inv_csv_num(l.vat_rate_bp / 100.0), public.inv_csv_money(l.net_minor), public.inv_csv_money(l.vat_minor),
                public.inv_csv_money(l.gross_minor), r.currency
              ), E'\n' ORDER BY r.document_date, r.posted_at, l.sort_order), '')
      INTO v_out
      FROM public.goods_receipts r
      JOIN public.goods_receipt_lines l ON l.receipt_id = r.id
      JOIN public.ingredients i ON i.id = l.ingredient_id
      LEFT JOIN public.inventory_suppliers s ON s.id = r.supplier_id
     WHERE r.venue_id = v_venue AND r.status <> 'draft' AND r.document_date BETWEEN _from AND _to;

  ELSIF _kind = 'stock_list' THEN
    SELECT 'ingredient;location;unit;on_hand;average_cost;value;low_level;currency'
           || COALESCE(E'\n' || string_agg(concat_ws(';',
                public.inv_csv_text(i.name), public.inv_csv_text(l.name), i.unit, public.inv_csv_num(public.inv_in_unit(i.on_hand_base, i.unit)),
                public.inv_csv_money(public.inv_cost_in_unit(i.avg_cost_base, i.unit)),
                public.inv_csv_money(GREATEST(i.on_hand_base, 0) * i.avg_cost_base),
                public.inv_csv_num(public.inv_in_unit(i.low_threshold_base, i.unit)), public.till_currency(v_venue)
              ), E'\n' ORDER BY COALESCE(l.sort_order, 1000000), lower(COALESCE(l.name, '')), i.shelf_order, lower(i.name)), '')
      INTO v_out
      FROM public.ingredients i LEFT JOIN public.inventory_locations l ON l.id = i.location_id
     WHERE i.venue_id = v_venue AND i.is_active;

  ELSIF _kind = 'count_differences' THEN
    SELECT 'date;count;location;ingredient;unit;expected;counted;difference;average_cost;difference_value;currency'
           || COALESCE(E'\n' || string_agg(concat_ws(';',
                c.business_day::text, public.inv_csv_text(COALESCE(c.name, 'Count')), public.inv_csv_text(cl.name), public.inv_csv_text(i.name), i.unit,
                public.inv_csv_num(public.inv_in_unit(x.expected_base, i.unit)), public.inv_csv_num(public.inv_in_unit(x.counted_base, i.unit)),
                public.inv_csv_num(public.inv_in_unit(x.difference_base, i.unit)),
                public.inv_csv_money(public.inv_cost_in_unit(x.unit_cost_base, i.unit)), public.inv_csv_money(x.difference_minor),
                public.till_currency(v_venue)
              ), E'\n' ORDER BY c.posted_at, c.id, x.sort_order), '')
      INTO v_out
      FROM public.stock_counts c
      JOIN public.stock_count_lines x ON x.count_id = c.id AND x.counted_base IS NOT NULL
      JOIN public.ingredients i ON i.id = x.ingredient_id
      LEFT JOIN public.inventory_locations cl ON cl.id = c.location_id
     WHERE c.venue_id = v_venue AND c.status = 'posted'
       AND ((_count_id IS NOT NULL AND c.id = _count_id) OR (_count_id IS NULL AND c.business_day BETWEEN _from AND _to));

  ELSE
    SELECT 'date;reason;person;note;ingredient;quantity;unit;value;currency'
           || COALESCE(E'\n' || string_agg(concat_ws(';',
                w.business_day::text, w.reason_code, public.inv_csv_text(w.person_label), public.inv_csv_text(w.note),
                public.inv_csv_text(i.name), public.inv_csv_num(l.quantity), l.unit, public.inv_csv_money(l.value_minor), public.till_currency(v_venue)
              ), E'\n' ORDER BY w.created_at, w.id, l.sort_order), '')
      INTO v_out
      FROM public.stock_write_offs w
      JOIN public.stock_write_off_lines l ON l.write_off_id = w.id
      JOIN public.ingredients i ON i.id = l.ingredient_id
     WHERE w.venue_id = v_venue AND w.business_day BETWEEN _from AND _to;
  END IF;

  PERFORM public.write_audit('inventory.exported', 'venue', v_venue, NULL,
    jsonb_build_object('kind', _kind, 'from', _from, 'to', _to, 'count_id', _count_id), NULL, NULL, NULL);
  RETURN v_out;
END;
$$;

-- ------------------------------------------------------------- privileges

REVOKE ALL ON FUNCTION public.inv_in_unit(numeric, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_cost_in_unit(numeric, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_csv_text(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_csv_num(numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_csv_money(numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inv_in_unit(numeric, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_cost_in_unit(numeric, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_csv_text(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_csv_num(numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_csv_money(numeric) TO service_role;

REVOKE ALL ON FUNCTION public.admin_inventory_overview() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_stock_report(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_stock_card(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_consumption_report(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_food_cost_report(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_inventory_export(text, date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_inventory_overview() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_stock_report(uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_stock_card(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_consumption_report(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_food_cost_report(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_inventory_export(text, date, date, uuid) TO authenticated, service_role;
