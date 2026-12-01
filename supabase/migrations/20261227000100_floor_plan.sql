-- Round 5 (i5/floor): the room drawn as it is.
--
-- Until now tirumi laid tables out as a grid. A floor plan keeps where each table stands, so every staff screen can
-- show the room (src/features/floor):
--   sections.plan_cols / plan_rows   the size of a section's canvas in grid cells (default 24 x 16)
--   tables.plan_x, plan_y, plan_w, plan_h, plan_shape, seats
--                                    where a table stands (top-left cell and size in cells), its shape and its seats.
--                                    NULL position = not placed by hand yet: the screens put such a table in a row
--                                    of its own until a manager places it. Table numbers and QR codes are unchanged.
--   floor_plan_items                 walls, a bar counter, doors and pillars: shapes that are not tables.
-- Written only through admin_save_floor_plan (a manager of the restaurant; idempotency key; audit). A guard keeps
-- the position columns from being changed any other way by staff (a direct UPDATE through the API).
--
-- Reads are plain selects (staff of the restaurant). The plan changes between services, not during one, so the screens
-- reload it with their other once-a-minute data and when they come back to the foreground; nothing here is polled.

-- ------------------------------------------------------------- columns

ALTER TABLE public.sections
  ADD COLUMN plan_cols integer NOT NULL DEFAULT 24,
  ADD COLUMN plan_rows integer NOT NULL DEFAULT 16,
  ADD CONSTRAINT sections_plan_size CHECK (plan_cols BETWEEN 8 AND 60 AND plan_rows BETWEEN 6 AND 40);

ALTER TABLE public.tables
  ADD COLUMN seats integer,
  ADD COLUMN plan_x integer,
  ADD COLUMN plan_y integer,
  ADD COLUMN plan_w integer,
  ADD COLUMN plan_h integer,
  ADD COLUMN plan_shape text,
  ADD CONSTRAINT tables_seats_range CHECK (seats IS NULL OR seats BETWEEN 1 AND 40),
  ADD CONSTRAINT tables_plan_shape_values CHECK (plan_shape IS NULL OR plan_shape IN ('round', 'square', 'long')),
  ADD CONSTRAINT tables_plan_placed_together CHECK (
    (plan_x IS NULL AND plan_y IS NULL AND plan_w IS NULL AND plan_h IS NULL)
    OR (plan_x IS NOT NULL AND plan_y IS NOT NULL AND plan_w IS NOT NULL AND plan_h IS NOT NULL
        AND plan_x >= 0 AND plan_y >= 0 AND plan_w BETWEEN 1 AND 12 AND plan_h BETWEEN 1 AND 12));

COMMENT ON COLUMN public.tables.plan_x IS 'Floor plan: left cell of the table on its section''s canvas; NULL = not placed by hand (shown in a row of its own).';
COMMENT ON COLUMN public.tables.seats IS 'How many people the table seats (the floor plan editor); NULL = not said.';

CREATE TABLE public.floor_plan_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('wall', 'bar', 'door', 'pillar')),
    x integer NOT NULL CHECK (x >= 0),
    y integer NOT NULL CHECK (y >= 0),
    w integer NOT NULL CHECK (w BETWEEN 1 AND 60),
    h integer NOT NULL CHECK (h BETWEEN 1 AND 40),
    label text CHECK (label IS NULL OR char_length(label) <= 40),
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_floor_plan_items_section ON public.floor_plan_items (venue_id, section_id);
COMMENT ON TABLE public.floor_plan_items IS 'Floor plan: walls, a bar counter, doors and pillars of a section (not tables). Written only by admin_save_floor_plan.';

ALTER TABLE public.floor_plan_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read floor plan items" ON public.floor_plan_items FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
REVOKE ALL ON TABLE public.floor_plan_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.floor_plan_items TO authenticated;
GRANT ALL ON TABLE public.floor_plan_items TO service_role;

-- ------------------------------------------------------------- guard

/**
 * The position, size, shape and seats of a table are changed by admin_save_floor_plan, not by an UPDATE through the
 * API (staff can update tables for other reasons). The database itself (no signed-in user: the demo's seed, a
 * migration, the service role) is not held back.
 */
CREATE FUNCTION public.guard_floor_plan_columns() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND COALESCE(current_setting('tirumi.floor_ctx', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Save the floor plan from Admin > Tables > Floor plan' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ad_floor_plan_guard BEFORE UPDATE OF plan_x, plan_y, plan_w, plan_h, plan_shape, seats ON public.tables
  FOR EACH ROW WHEN (
    OLD.plan_x IS DISTINCT FROM NEW.plan_x OR OLD.plan_y IS DISTINCT FROM NEW.plan_y OR OLD.plan_w IS DISTINCT FROM NEW.plan_w
    OR OLD.plan_h IS DISTINCT FROM NEW.plan_h OR OLD.plan_shape IS DISTINCT FROM NEW.plan_shape OR OLD.seats IS DISTINCT FROM NEW.seats)
  EXECUTE FUNCTION public.guard_floor_plan_columns();

CREATE TRIGGER ad_floor_plan_guard_sections BEFORE UPDATE OF plan_cols, plan_rows ON public.sections
  FOR EACH ROW WHEN (OLD.plan_cols IS DISTINCT FROM NEW.plan_cols OR OLD.plan_rows IS DISTINCT FROM NEW.plan_rows)
  EXECUTE FUNCTION public.guard_floor_plan_columns();

-- ------------------------------------------------------------- admin

CREATE FUNCTION public.floor_admin_venue() RETURNS uuid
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
    RAISE EXCEPTION 'Only a manager of this restaurant can change the floor plan' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  RETURN v_venue;
END;
$$;

/** A section's plan as it is saved: its canvas, its tables with positions, its items. */
CREATE FUNCTION public.floor_plan_of(_section uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'section_id', s.id, 'cols', s.plan_cols, 'rows', s.plan_rows,
    'tables', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                 'id', t.id, 'table_number', t.table_number, 'seats', t.seats, 'shape', t.plan_shape,
                 'x', t.plan_x, 'y', t.plan_y, 'w', t.plan_w, 'h', t.plan_h) ORDER BY t.table_number)
                 FROM public.tables t WHERE t.section_id = s.id AND NOT t.is_takeaway), '[]'::jsonb),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                 'id', i.id, 'kind', i.kind, 'x', i.x, 'y', i.y, 'w', i.w, 'h', i.h, 'label', i.label) ORDER BY i.sort_order, i.created_at)
                 FROM public.floor_plan_items i WHERE i.section_id = s.id), '[]'::jsonb))
  FROM public.sections s WHERE s.id = _section AND s.venue_id = public.current_venue();
$$;

/**
 * Saves one section's floor plan.
 *   _plan = { cols, rows,
 *             tables: [ { id, x, y, w, h, shape, seats } | { id, x: null, shape, seats } ],   -- x null = not placed
 *             items:  [ { kind: wall|bar|door|pillar, x, y, w, h, label } ] }
 * The section's items are replaced by the given ones. Tables not named are left as they are. A table must belong
 * to this section of this restaurant (never the take-away table); everything must fit the canvas; a round or square
 * table is as wide as it is long and a long one is not; two tables must not overlap.
 */
CREATE FUNCTION public.admin_save_floor_plan(_section_id uuid, _plan jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.floor_admin_venue();
  v_replay jsonb;
  v_section public.sections;
  v_cols integer;
  v_rows integer;
  v_t jsonb;
  v_i jsonb;
  v_row public.tables;
  v_ids uuid[] := '{}';
  v_x integer; v_y integer; v_w integer; v_h integer;
  v_shape text;
  v_seats integer;
  v_kind text;
  v_before jsonb;
  v_n_items integer := 0;
  v_n_placed integer := 0;
  v_clash record;
BEGIN
  SELECT * INTO v_section FROM public.sections WHERE id = _section_id AND venue_id = v_venue;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That section is not in this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF jsonb_typeof(_plan) IS DISTINCT FROM 'object'
     OR jsonb_typeof(COALESCE(_plan->'tables', '[]'::jsonb)) <> 'array'
     OR jsonb_typeof(COALESCE(_plan->'items', '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'The plan must hold a list of tables and a list of shapes' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_array_length(COALESCE(_plan->'tables', '[]'::jsonb)) > 300 OR jsonb_array_length(COALESCE(_plan->'items', '[]'::jsonb)) > 300 THEN
    RAISE EXCEPTION 'A plan holds at most 300 tables and 300 shapes' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_replay := public.idem_begin('admin_save_floor_plan', _idempotency_key, jsonb_build_object('section', _section_id, 'plan', _plan));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  BEGIN
    v_cols := COALESCE((_plan->>'cols')::integer, v_section.plan_cols);
    v_rows := COALESCE((_plan->>'rows')::integer, v_section.plan_rows);
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'The size of the room is not a number' USING ERRCODE = 'invalid_parameter_value';
  END;
  IF v_cols NOT BETWEEN 8 AND 60 OR v_rows NOT BETWEEN 6 AND 40 THEN
    RAISE EXCEPTION 'A room is 8 to 60 squares wide and 6 to 40 long' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_before := public.floor_plan_of(_section_id);
  PERFORM set_config('tirumi.floor_ctx', 'on', true);

  -- Tables: validate and write each (the whole call is one transaction: a refusal below undoes them).
  BEGIN
    FOR v_t IN SELECT value FROM jsonb_array_elements(COALESCE(_plan->'tables', '[]'::jsonb)) LOOP
      SELECT * INTO v_row FROM public.tables
       WHERE id = (v_t->>'id')::uuid AND venue_id = v_venue AND NOT is_takeaway;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'A table in the plan is not in this restaurant' USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF v_row.section_id IS DISTINCT FROM _section_id THEN
        RAISE EXCEPTION 'Table % is not in this section', v_row.table_number USING ERRCODE = 'invalid_parameter_value';
      END IF;
      IF v_row.id = ANY (v_ids) THEN
        RAISE EXCEPTION 'Table % is in the plan twice', v_row.table_number USING ERRCODE = 'invalid_parameter_value';
      END IF;
      v_ids := v_ids || v_row.id;

      v_shape := NULLIF(v_t->>'shape', '');
      IF v_shape IS NOT NULL AND v_shape NOT IN ('round', 'square', 'long') THEN
        RAISE EXCEPTION 'Table %: a table is round, square or long', v_row.table_number USING ERRCODE = 'invalid_parameter_value';
      END IF;
      v_seats := (v_t->>'seats')::integer;
      IF v_seats IS NOT NULL AND v_seats NOT BETWEEN 1 AND 40 THEN
        RAISE EXCEPTION 'Table %: seats are 1 to 40', v_row.table_number USING ERRCODE = 'invalid_parameter_value';
      END IF;

      IF v_t->>'x' IS NULL THEN
        UPDATE public.tables SET plan_x = NULL, plan_y = NULL, plan_w = NULL, plan_h = NULL, plan_shape = v_shape, seats = v_seats
         WHERE id = v_row.id;
      ELSE
        v_x := (v_t->>'x')::integer; v_y := (v_t->>'y')::integer; v_w := (v_t->>'w')::integer; v_h := (v_t->>'h')::integer;
        IF v_x IS NULL OR v_y IS NULL OR v_w IS NULL OR v_h IS NULL OR v_x < 0 OR v_y < 0 OR v_w NOT BETWEEN 1 AND 12 OR v_h NOT BETWEEN 1 AND 12 THEN
          RAISE EXCEPTION 'Table %: the place or the size is not right', v_row.table_number USING ERRCODE = 'invalid_parameter_value';
        END IF;
        IF v_x + v_w > v_cols OR v_y + v_h > v_rows THEN
          RAISE EXCEPTION 'Table % does not fit in the room', v_row.table_number USING ERRCODE = 'invalid_parameter_value';
        END IF;
        IF COALESCE(v_shape, 'square') IN ('round', 'square') AND v_w <> v_h THEN
          RAISE EXCEPTION 'Table %: a round or square table is as wide as it is long', v_row.table_number USING ERRCODE = 'invalid_parameter_value';
        END IF;
        IF v_shape = 'long' AND v_w = v_h THEN
          RAISE EXCEPTION 'Table %: a long table is longer than it is wide', v_row.table_number USING ERRCODE = 'invalid_parameter_value';
        END IF;
        UPDATE public.tables SET plan_x = v_x, plan_y = v_y, plan_w = v_w, plan_h = v_h, plan_shape = COALESCE(v_shape, 'square'), seats = v_seats
         WHERE id = v_row.id;
      END IF;
    END LOOP;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'A place, a size or the seats is not a number' USING ERRCODE = 'invalid_parameter_value';
  END;

  -- Against every placed table of the section, those named in the plan and those left as they were.
  SELECT a.table_number AS a_no, b.table_number AS b_no INTO v_clash
    FROM public.tables a JOIN public.tables b ON b.section_id = a.section_id AND a.id < b.id
     AND a.plan_x < b.plan_x + b.plan_w AND b.plan_x < a.plan_x + a.plan_w AND a.plan_y < b.plan_y + b.plan_h AND b.plan_y < a.plan_y + a.plan_h
   WHERE a.section_id = _section_id AND a.venue_id = v_venue AND NOT a.is_takeaway AND NOT b.is_takeaway
     AND a.plan_x IS NOT NULL AND b.plan_x IS NOT NULL
   ORDER BY a.table_number, b.table_number LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Tables % and % overlap', v_clash.a_no, v_clash.b_no USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tables t WHERE t.section_id = _section_id AND t.plan_x IS NOT NULL AND (t.plan_x + t.plan_w > v_cols OR t.plan_y + t.plan_h > v_rows)) THEN
    RAISE EXCEPTION 'A table is outside the room: make the room bigger, or move it in' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT count(*) INTO v_n_placed FROM public.tables t WHERE t.section_id = _section_id AND t.plan_x IS NOT NULL AND NOT t.is_takeaway;

  -- Shapes that are not tables replace the section's.
  DELETE FROM public.floor_plan_items WHERE section_id = _section_id AND venue_id = v_venue;
  BEGIN
    FOR v_i IN SELECT value FROM jsonb_array_elements(COALESCE(_plan->'items', '[]'::jsonb)) LOOP
      v_kind := v_i->>'kind';
      v_x := (v_i->>'x')::integer; v_y := (v_i->>'y')::integer; v_w := (v_i->>'w')::integer; v_h := (v_i->>'h')::integer;
      IF v_kind IS NULL OR v_kind NOT IN ('wall', 'bar', 'door', 'pillar') THEN
        RAISE EXCEPTION 'A shape is a wall, a bar, a door or a pillar' USING ERRCODE = 'invalid_parameter_value';
      END IF;
      IF v_x IS NULL OR v_y IS NULL OR v_w IS NULL OR v_h IS NULL OR v_x < 0 OR v_y < 0 OR v_w < 1 OR v_h < 1 OR v_x + v_w > v_cols OR v_y + v_h > v_rows THEN
        RAISE EXCEPTION 'A % does not fit in the room', v_kind USING ERRCODE = 'invalid_parameter_value';
      END IF;
      IF char_length(COALESCE(v_i->>'label', '')) > 40 THEN
        RAISE EXCEPTION 'A label is at most 40 characters' USING ERRCODE = 'invalid_parameter_value';
      END IF;
      INSERT INTO public.floor_plan_items(venue_id, section_id, kind, x, y, w, h, label, sort_order)
      VALUES (v_venue, _section_id, v_kind, v_x, v_y, v_w, v_h, NULLIF(btrim(COALESCE(v_i->>'label', '')), ''), v_n_items);
      v_n_items := v_n_items + 1;
    END LOOP;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'A place or a size of a shape is not a number' USING ERRCODE = 'invalid_parameter_value';
  END;

  UPDATE public.sections SET plan_cols = v_cols, plan_rows = v_rows WHERE id = _section_id;

  PERFORM public.write_audit('floor_plan.saved', 'section', _section_id,
    jsonb_build_object('cols', v_before->'cols', 'rows', v_before->'rows',
      'placed', (SELECT count(*) FROM jsonb_array_elements(v_before->'tables') x WHERE x->>'x' IS NOT NULL),
      'items', jsonb_array_length(v_before->'items')),
    jsonb_build_object('cols', v_cols, 'rows', v_rows, 'placed', v_n_placed, 'items', v_n_items, 'tables', cardinality(v_ids)),
    v_section.name, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_save_floor_plan', _idempotency_key, public.floor_plan_of(_section_id));
END;
$$;

-- ------------------------------------------------------------- grants

REVOKE ALL ON FUNCTION public.guard_floor_plan_columns() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.floor_admin_venue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.floor_plan_of(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_save_floor_plan(uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.floor_admin_venue() TO service_role;
GRANT EXECUTE ON FUNCTION public.floor_plan_of(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_floor_plan(uuid, jsonb, text) TO authenticated, service_role;
