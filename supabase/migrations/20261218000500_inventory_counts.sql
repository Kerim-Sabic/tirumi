-- Inventory, slice 5: counts (popis) with shortages and surpluses, and write-offs (otpis).
--
-- A COUNT is taken for one storage location (or all of them) in shelf order: starting one lists the
-- location's ingredients, entering the counted quantities saves them as you go (a phone in a store room),
-- and posting corrects the stock. For each counted ingredient the difference is what was counted minus what
-- the books expected AT THE MOMENT OF POSTING (so a sale made while counting is not mistaken for a shortage):
-- negative is a shortage (manjak), positive a surplus (visak), valued at the average cost. The correction is a
-- stock card row; counted ingredients start a new count period (a sale taken before the count is not given
-- back after it, see slice 4). An ingredient left uncounted is left alone, or counted as zero if you say so.
-- A posted count is never edited; to correct it count again.
--
-- A WRITE-OFF takes stock out for a reason (breakage, spoilage, a staff drink or meal, other), with a note and,
-- for staff drinks and meals, who had it. It is a document of its own and a stock card row per line; the
-- person who entered it is recorded too.
--
-- Stock records for the restaurant's own control; the accountant keeps the books.

CREATE TABLE public.stock_counts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    -- NULL: every location, including ingredients kept nowhere in particular.
    location_id uuid REFERENCES public.inventory_locations(id) ON DELETE SET NULL,
    name text CHECK (name IS NULL OR length(btrim(name)) BETWEEN 1 AND 80),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'posted', 'cancelled')),
    uncounted text CHECK (uncounted IS NULL OR uncounted IN ('skip', 'zero')),
    business_day date NOT NULL DEFAULT public.business_day(),
    started_by uuid,
    started_at timestamptz NOT NULL DEFAULT now(),
    posted_by uuid,
    posted_at timestamptz,
    cancelled_at timestamptz,
    -- Filled when it is posted: how many ingredients were counted, and what the differences are worth (minor units).
    lines_counted integer,
    shortage_minor bigint,
    surplus_minor bigint,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT stock_counts_posted_check CHECK ((status = 'posted') = (posted_at IS NOT NULL))
);
CREATE INDEX idx_stock_counts_venue ON public.stock_counts (venue_id, started_at DESC);
CREATE UNIQUE INDEX stock_counts_one_open_per_location ON public.stock_counts (venue_id, COALESCE(location_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status = 'open';

CREATE TABLE public.stock_count_lines (
    count_id uuid NOT NULL REFERENCES public.stock_counts(id) ON DELETE CASCADE,
    ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    sort_order integer NOT NULL DEFAULT 0,
    -- Base units; NULL until counted.
    counted_base numeric(18, 4) CHECK (counted_base IS NULL OR counted_base >= 0),
    -- Set when posted: what the books expected, the difference, the average cost it is valued at, and its value.
    expected_base numeric(18, 4),
    difference_base numeric(18, 4),
    unit_cost_base numeric(20, 8),
    difference_minor bigint,
    PRIMARY KEY (count_id, ingredient_id)
);
CREATE INDEX idx_stock_count_lines_ingredient ON public.stock_count_lines (ingredient_id);

CREATE TABLE public.stock_write_offs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    reason_code text NOT NULL CHECK (reason_code IN ('breakage', 'spoilage', 'staff_drink', 'staff_meal', 'other')),
    note text CHECK (note IS NULL OR length(note) <= 500),
    -- Who had it (a staff drink): a name typed in; the person who entered it is created_by.
    person_label text CHECK (person_label IS NULL OR length(person_label) <= 80),
    business_day date NOT NULL DEFAULT public.business_day(),
    -- What it is worth at the average cost, minor units.
    total_minor bigint NOT NULL DEFAULT 0,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_stock_write_offs_venue ON public.stock_write_offs (venue_id, created_at DESC);

CREATE TABLE public.stock_write_off_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    write_off_id uuid NOT NULL REFERENCES public.stock_write_offs(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
    quantity numeric(18, 4) NOT NULL CHECK (quantity > 0),
    unit text NOT NULL CHECK (unit IN ('g', 'kg', 'ml', 'l', 'piece')),
    quantity_base numeric(18, 4) NOT NULL CHECK (quantity_base > 0),
    value_minor bigint NOT NULL,
    sort_order integer NOT NULL DEFAULT 0
);
CREATE INDEX idx_stock_write_off_lines_doc ON public.stock_write_off_lines (write_off_id);
CREATE INDEX idx_stock_write_off_lines_ingredient ON public.stock_write_off_lines (ingredient_id);

CREATE TRIGGER update_stock_counts_updated_at BEFORE UPDATE ON public.stock_counts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.stock_counts
  FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('location_id', 'inventory_locations');
CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.stock_count_lines
  FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('count_id', 'stock_counts', 'ingredient_id', 'ingredients');
CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.stock_write_off_lines
  FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('write_off_id', 'stock_write_offs', 'ingredient_id', 'ingredients');

/** A count that has been posted or cancelled is never edited; write-offs are never edited at all. */
CREATE FUNCTION public.inv_count_immutable() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_TABLE_NAME = 'stock_count_lines' THEN
    IF EXISTS (SELECT 1 FROM public.stock_counts c WHERE c.id = NEW.count_id AND c.status <> 'open')
       AND COALESCE(current_setting('tirumi.inventory_ctx', true), '') <> 'on' THEN
      RAISE EXCEPTION 'A posted count is never edited: count again' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  ELSIF TG_TABLE_NAME = 'stock_counts' THEN
    IF OLD.status <> 'open' THEN
      RAISE EXCEPTION 'A posted count is never edited: count again' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  -- A write-off: only its own function sets the total once the lines are in.
  IF COALESCE(current_setting('tirumi.inventory_ctx', true), '') = 'on' AND TG_TABLE_NAME = 'stock_write_offs' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A write-off is never edited' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER aa_immutable BEFORE UPDATE ON public.stock_counts FOR EACH ROW EXECUTE FUNCTION public.inv_count_immutable();
CREATE TRIGGER aa_immutable BEFORE UPDATE ON public.stock_count_lines FOR EACH ROW EXECUTE FUNCTION public.inv_count_immutable();
CREATE TRIGGER aa_immutable BEFORE UPDATE ON public.stock_write_offs FOR EACH ROW EXECUTE FUNCTION public.inv_count_immutable();
CREATE TRIGGER aa_immutable BEFORE UPDATE ON public.stock_write_off_lines FOR EACH ROW EXECUTE FUNCTION public.inv_count_immutable();

ALTER TABLE public.stock_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_count_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_write_offs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_write_off_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read counts" ON public.stock_counts FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read count lines" ON public.stock_count_lines FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read write-offs" ON public.stock_write_offs FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read write-off lines" ON public.stock_write_off_lines FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
REVOKE ALL ON TABLE public.stock_counts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.stock_count_lines FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.stock_write_offs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.stock_write_off_lines FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.stock_counts TO authenticated;
GRANT SELECT ON TABLE public.stock_count_lines TO authenticated;
GRANT SELECT ON TABLE public.stock_write_offs TO authenticated;
GRANT SELECT ON TABLE public.stock_write_off_lines TO authenticated;
GRANT ALL ON TABLE public.stock_counts TO service_role;
GRANT ALL ON TABLE public.stock_count_lines TO service_role;
GRANT ALL ON TABLE public.stock_write_offs TO service_role;
GRANT ALL ON TABLE public.stock_write_off_lines TO service_role;

-- ---------------------------------------------------------------- helpers

/**
 * A count as the screens read it, lines in shelf order. While it is open, `expected` is what the books say now;
 * once posted, what they said when it was posted. quantities are in each ingredient's own unit (kg for kg).
 */
CREATE FUNCTION public.inv_count_json(_count_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT to_jsonb(c) - 'started_by' - 'posted_by'
         || jsonb_build_object(
              'location_name', l.name,
              'counted_lines', (SELECT count(*) FROM public.stock_count_lines x WHERE x.count_id = c.id AND x.counted_base IS NOT NULL),
              'total_lines', (SELECT count(*) FROM public.stock_count_lines x WHERE x.count_id = c.id),
              'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                  'ingredient_id', x.ingredient_id, 'name', i.name, 'unit', i.unit,
                  'location_name', il.name,
                  'expected', round(COALESCE(x.expected_base, i.on_hand_base) / public.inv_unit_factor(i.unit), 4),
                  'counted', round(x.counted_base / public.inv_unit_factor(i.unit), 4),
                  'difference', CASE WHEN c.status = 'posted' THEN round(x.difference_base / public.inv_unit_factor(i.unit), 4)
                                     WHEN x.counted_base IS NOT NULL THEN round((x.counted_base - i.on_hand_base) / public.inv_unit_factor(i.unit), 4) END,
                  'difference_minor', CASE WHEN c.status = 'posted' THEN x.difference_minor
                                           WHEN x.counted_base IS NOT NULL THEN public.inv_round_minor((x.counted_base - i.on_hand_base) * i.avg_cost_base) END)
                  ORDER BY x.sort_order, i.name)
                FROM public.stock_count_lines x
                JOIN public.ingredients i ON i.id = x.ingredient_id
                LEFT JOIN public.inventory_locations il ON il.id = i.location_id
               WHERE x.count_id = c.id), '[]'::jsonb))
    FROM public.stock_counts c LEFT JOIN public.inventory_locations l ON l.id = c.location_id
   WHERE c.id = _count_id;
$$;

-- -------------------------------------------------------------- admin RPCs

/**
 * Starts a count of one location (NULL: all). Its lines are the location's active ingredients in shelf order.
 * Only one count of a location is open at a time.
 */
CREATE FUNCTION public.admin_start_stock_count(_location_id uuid, _name text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_name text := nullif(left(btrim(COALESCE(_name, '')), 80), '');
  v_count public.stock_counts;
  v_loc text;
  v_n integer;
BEGIN
  v_replay := public.idem_begin('admin_start_stock_count', _idempotency_key, jsonb_build_object('location', _location_id, 'name', v_name));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF _location_id IS NOT NULL THEN
    SELECT name INTO v_loc FROM public.inventory_locations WHERE id = _location_id AND venue_id = v_venue;
    IF NOT FOUND THEN RAISE EXCEPTION 'Location not found' USING ERRCODE = 'no_data_found'; END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.stock_counts c WHERE c.venue_id = v_venue AND c.status = 'open' AND c.location_id IS NOT DISTINCT FROM _location_id) THEN
    RAISE EXCEPTION 'There is already an open count of %: finish it or cancel it first', COALESCE(v_loc, 'all locations') USING ERRCODE = 'unique_violation';
  END IF;
  INSERT INTO public.stock_counts(venue_id, location_id, name, started_by) VALUES (v_venue, _location_id, v_name, auth.uid()) RETURNING * INTO v_count;
  INSERT INTO public.stock_count_lines(count_id, ingredient_id, venue_id, sort_order)
  SELECT v_count.id, i.id, v_venue, row_number() OVER (ORDER BY COALESCE(l.sort_order, 1000000), lower(COALESCE(l.name, '')), i.shelf_order, lower(i.name), i.id)
    FROM public.ingredients i LEFT JOIN public.inventory_locations l ON l.id = i.location_id
   WHERE i.venue_id = v_venue AND i.is_active AND (_location_id IS NULL OR i.location_id = _location_id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN
    RAISE EXCEPTION 'There is nothing to count: add ingredients to %', COALESCE(v_loc, 'your list') USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.write_audit('stock_count.started', 'stock_count', v_count.id, NULL,
    jsonb_build_object('location_id', _location_id, 'name', v_name, 'lines', v_n), NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_start_stock_count', _idempotency_key, public.inv_count_json(v_count.id));
END;
$$;

/**
 * Saves counted quantities as they are entered. _lines: [{ingredient_id, counted, unit}]; counted null/'' clears a line.
 * Returns the count.
 */
CREATE FUNCTION public.admin_save_count_lines(_count_id uuid, _lines jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_count public.stock_counts;
  v_line jsonb;
  v_ing public.ingredients;
  v_counted numeric;
BEGIN
  v_replay := public.idem_begin('admin_save_count_lines', _idempotency_key, jsonb_build_object('count', _count_id, 'lines', _lines));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_count FROM public.stock_counts WHERE id = _count_id AND venue_id = v_venue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Count not found' USING ERRCODE = 'no_data_found'; END IF;
  IF v_count.status <> 'open' THEN
    RAISE EXCEPTION 'This count is %: start a new one', v_count.status USING ERRCODE = 'check_violation';
  END IF;
  IF _lines IS NULL OR jsonb_typeof(_lines) <> 'array' OR jsonb_array_length(_lines) > 500 THEN
    RAISE EXCEPTION 'Send the counted lines as a list (at most 500)' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  FOR v_line IN SELECT value FROM jsonb_array_elements(_lines) LOOP
    SELECT i.* INTO v_ing FROM public.ingredients i
      JOIN public.stock_count_lines x ON x.ingredient_id = i.id AND x.count_id = _count_id
     WHERE i.id = nullif(v_line ->> 'ingredient_id', '')::uuid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That ingredient is not in this count' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_counted := nullif(btrim(COALESCE(v_line ->> 'counted', '')), '')::numeric;
    IF v_counted IS NOT NULL AND v_counted < 0 THEN
      RAISE EXCEPTION '%: a count cannot be below zero', v_ing.name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    UPDATE public.stock_count_lines
       SET counted_base = CASE WHEN v_counted IS NULL THEN NULL ELSE public.inv_to_base(v_counted, COALESCE(v_line ->> 'unit', v_ing.unit), v_ing.unit) END
     WHERE count_id = _count_id AND ingredient_id = v_ing.id;
  END LOOP;
  RETURN public.idem_finish('admin_save_count_lines', _idempotency_key, public.inv_count_json(_count_id));
END;
$$;

/**
 * Posts a count: every counted ingredient's stock becomes what was counted (a stock card row for the difference,
 * valued at the average cost) and starts a new count period. _uncounted: 'skip' leaves what was not counted alone,
 * 'zero' counts it as none.
 */
CREATE FUNCTION public.admin_post_stock_count(_count_id uuid, _uncounted text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_mode text := COALESCE(_uncounted, 'skip');
  v_count public.stock_counts;
  v_line public.stock_count_lines;
  v_ing public.ingredients;
  v_counted numeric;
  v_diff numeric;
  v_value bigint;
  v_n integer := 0;
  v_short bigint := 0;
  v_surplus bigint := 0;
  v_touched uuid[] := '{}';
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_post_stock_count', _idempotency_key, jsonb_build_object('count', _count_id, 'uncounted', v_mode));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_mode NOT IN ('skip', 'zero') THEN
    RAISE EXCEPTION 'Leave what was not counted alone, or count it as none' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO v_count FROM public.stock_counts WHERE id = _count_id AND venue_id = v_venue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Count not found' USING ERRCODE = 'no_data_found'; END IF;
  IF v_count.status <> 'open' THEN
    RAISE EXCEPTION 'This count is already %', v_count.status USING ERRCODE = 'check_violation';
  END IF;
  IF v_mode = 'skip' AND NOT EXISTS (SELECT 1 FROM public.stock_count_lines WHERE count_id = _count_id AND counted_base IS NOT NULL) THEN
    RAISE EXCEPTION 'Nothing has been counted yet' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  FOR v_line IN SELECT * FROM public.stock_count_lines WHERE count_id = _count_id ORDER BY ingredient_id LOOP
    v_counted := CASE WHEN v_line.counted_base IS NOT NULL THEN v_line.counted_base WHEN v_mode = 'zero' THEN 0 END;
    CONTINUE WHEN v_counted IS NULL;
    SELECT * INTO v_ing FROM public.ingredients WHERE id = v_line.ingredient_id FOR UPDATE;
    v_diff := v_counted - v_ing.on_hand_base;
    v_value := public.inv_round_minor(v_diff * v_ing.avg_cost_base);
    IF v_diff <> 0 THEN
      PERFORM public.inv_move(v_ing.id, 'count', v_diff, NULL, 'stock_count', _count_id, NULL, NULL, COALESCE(v_count.name, 'Count ' || v_count.business_day), NULL);
    END IF;
    UPDATE public.ingredients SET count_period = count_period + 1 WHERE id = v_ing.id;
    PERFORM set_config('tirumi.inventory_ctx', 'on', true);
    UPDATE public.stock_count_lines
       SET counted_base = v_counted, expected_base = v_ing.on_hand_base, difference_base = v_diff,
           unit_cost_base = v_ing.avg_cost_base, difference_minor = v_value
     WHERE count_id = _count_id AND ingredient_id = v_ing.id;
    PERFORM set_config('tirumi.inventory_ctx', '', true);
    v_n := v_n + 1;
    IF v_value < 0 THEN v_short := v_short - v_value; ELSIF v_value > 0 THEN v_surplus := v_surplus + v_value; END IF;
    v_touched := v_touched || v_ing.id;
  END LOOP;

  UPDATE public.stock_counts
     SET status = 'posted', posted_at = now(), posted_by = auth.uid(), uncounted = v_mode,
         lines_counted = v_n, shortage_minor = v_short, surplus_minor = v_surplus
   WHERE id = _count_id;
  PERFORM public.inv_after_stock_change(v_touched);

  v_result := public.inv_count_json(_count_id);
  PERFORM public.write_audit('stock_count.posted', 'stock_count', _count_id, NULL,
    jsonb_build_object('location_id', v_count.location_id, 'name', v_count.name, 'lines_counted', v_n, 'uncounted', v_mode,
                       'shortage_minor', v_short, 'surplus_minor', v_surplus), NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_post_stock_count', _idempotency_key, v_result);
END;
$$;

/** Cancels an open count: nothing was changed, nothing is kept but the record. */
CREATE FUNCTION public.admin_cancel_stock_count(_count_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_count public.stock_counts;
BEGIN
  v_replay := public.idem_begin('admin_cancel_stock_count', _idempotency_key, jsonb_build_object('count', _count_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_count FROM public.stock_counts WHERE id = _count_id AND venue_id = v_venue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Count not found' USING ERRCODE = 'no_data_found'; END IF;
  IF v_count.status <> 'open' THEN
    RAISE EXCEPTION 'This count is already %', v_count.status USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.stock_counts SET status = 'cancelled', cancelled_at = now() WHERE id = _count_id;
  PERFORM public.write_audit('stock_count.cancelled', 'stock_count', _count_id, NULL,
    jsonb_build_object('location_id', v_count.location_id, 'name', v_count.name), NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_cancel_stock_count', _idempotency_key, public.inv_count_json(_count_id));
END;
$$;

/**
 * Writes stock off. _write_off: { reason_code: breakage|spoilage|staff_drink|staff_meal|other, note?, person?,
 * lines: [{ingredient_id, quantity, unit}] }. "other" needs a note; a staff drink or meal needs who had it.
 */
CREATE FUNCTION public.admin_write_off(_write_off jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_reason text := _write_off ->> 'reason_code';
  v_note text := nullif(left(btrim(COALESCE(_write_off ->> 'note', '')), 500), '');
  v_person text := nullif(left(btrim(COALESCE(_write_off ->> 'person', '')), 80), '');
  v_doc public.stock_write_offs;
  v_line jsonb;
  v_i integer := 0;
  v_ing public.ingredients;
  v_seen uuid[] := '{}';
  v_qty numeric;
  v_base numeric;
  v_value bigint;
  v_total bigint := 0;
  v_touched uuid[] := '{}';
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_write_off', _idempotency_key, _write_off);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_reason IS NULL OR v_reason NOT IN ('breakage', 'spoilage', 'staff_drink', 'staff_meal', 'other') THEN
    RAISE EXCEPTION 'Say why: breakage, spoilage, a staff drink or meal, or other' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_reason = 'other' AND v_note IS NULL THEN
    RAISE EXCEPTION 'Write a note for what is written off as other' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_reason IN ('staff_drink', 'staff_meal') AND v_person IS NULL THEN
    RAISE EXCEPTION 'Say who had it' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _write_off -> 'lines' IS NULL OR jsonb_typeof(_write_off -> 'lines') <> 'array' OR jsonb_array_length(_write_off -> 'lines') = 0
     OR jsonb_array_length(_write_off -> 'lines') > 100 THEN
    RAISE EXCEPTION 'Add what is written off (at most 100 lines)' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  INSERT INTO public.stock_write_offs(venue_id, reason_code, note, person_label, created_by)
  VALUES (v_venue, v_reason, v_note, v_person, auth.uid()) RETURNING * INTO v_doc;
  FOR v_line IN SELECT value FROM jsonb_array_elements(_write_off -> 'lines') LOOP
    v_i := v_i + 1;
    SELECT * INTO v_ing FROM public.ingredients i WHERE i.id = nullif(v_line ->> 'ingredient_id', '')::uuid AND i.venue_id = v_venue FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Line %: pick an ingredient from your list', v_i USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_ing.id = ANY (v_seen) THEN
      RAISE EXCEPTION '%: it is here twice, use one line', v_ing.name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_seen := v_seen || v_ing.id;
    v_qty := (v_line ->> 'quantity')::numeric;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION '%: the quantity must be more than zero', v_ing.name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_base := public.inv_to_base(v_qty, v_line ->> 'unit', v_ing.unit);
    v_value := public.inv_round_minor(v_base * v_ing.avg_cost_base);
    INSERT INTO public.stock_write_off_lines(write_off_id, venue_id, ingredient_id, quantity, unit, quantity_base, value_minor, sort_order)
    VALUES (v_doc.id, v_venue, v_ing.id, v_qty, v_line ->> 'unit', v_base, v_value, v_i);
    PERFORM public.inv_move(v_ing.id, 'write_off', -v_base, NULL, 'write_off', v_doc.id, NULL, v_reason, v_note, v_person);
    v_total := v_total + v_value;
    v_touched := v_touched || v_ing.id;
  END LOOP;
  PERFORM set_config('tirumi.inventory_ctx', 'on', true);
  UPDATE public.stock_write_offs SET total_minor = v_total WHERE id = v_doc.id;
  PERFORM set_config('tirumi.inventory_ctx', '', true);
  PERFORM public.inv_after_stock_change(v_touched);

  v_result := (SELECT to_jsonb(w) - 'created_by' || jsonb_build_object('lines', (
                 SELECT jsonb_agg(jsonb_build_object('ingredient_id', l.ingredient_id, 'name', i.name, 'quantity', l.quantity, 'unit', l.unit,
                                                     'value_minor', l.value_minor) ORDER BY l.sort_order)
                   FROM public.stock_write_off_lines l JOIN public.ingredients i ON i.id = l.ingredient_id WHERE l.write_off_id = w.id))
                 FROM public.stock_write_offs w WHERE w.id = v_doc.id);
  PERFORM public.write_audit('stock.written_off', 'stock_write_off', v_doc.id, NULL,
    jsonb_build_object('reason_code', v_reason, 'person', v_person, 'total_minor', v_total,
      'lines', (SELECT jsonb_agg(jsonb_build_object('ingredient_id', l.ingredient_id, 'quantity_base', l.quantity_base, 'value_minor', l.value_minor) ORDER BY l.sort_order)
                  FROM public.stock_write_off_lines l WHERE l.write_off_id = v_doc.id)),
    v_note, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_write_off', _idempotency_key, v_result);
END;
$$;

/** A count, for the screens (an open one reads the live stock as "expected"). */
CREATE FUNCTION public.admin_stock_count(_count_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stock_counts WHERE id = _count_id AND venue_id = v_venue) THEN
    RAISE EXCEPTION 'Count not found' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN public.inv_count_json(_count_id);
END;
$$;

-- ------------------------------------------------------------- privileges

REVOKE ALL ON FUNCTION public.inv_count_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_count_json(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inv_count_immutable() TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_count_json(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.admin_start_stock_count(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_count_lines(uuid, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_post_stock_count(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_cancel_stock_count(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_write_off(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_stock_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_start_stock_count(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_count_lines(uuid, jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_post_stock_count(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_cancel_stock_count(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_write_off(jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_stock_count(uuid) TO authenticated, service_role;
