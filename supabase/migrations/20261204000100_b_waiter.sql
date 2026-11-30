-- Phase 1, workstream B: waiter ordering, the shared check, the table's shared cart and
-- "another round" (docs/architecture/phase1.md 3B).
--
--   table_sessions.opened_via     who opened the check: guest · waiter · till
--   session_cart_lines            the table's shared cart: one row per line, every phone at
--                                 the table reads and edits it through token-checked RPCs
--   session_cart_state            one row per check: a revision that moves with every change
--                                 (what phones poll and staff subscribe to) and the last order
--                                 the cart was sent as
--   session_cart_holds            "this phone's lines have just been sent": stops the same
--                                 lines being sent a second time from that phone
--
--   staff_open_check              open (or return) the check of a table
--   staff_place_order             a waiter's round: priced by price_order_lines, released,
--                                 idempotent, emits order.placed
--   staff_cart_view               the table's cart, for the waiter
--   staff_quick_keys              the most-sold dishes, for the order pad's quick keys
--   guest_cart_get / _upsert_line / _remove_line / _place
--   another_round                 the last round's drinks (or one order) as cart lines
--
-- Replaces (B's list in 3B, nobody else's): guest_get_tab, guest_request_join,
-- guest_resolve_join_request, guest_auto_approve_join_request, staff_take_table.
--
-- References only the baseline, W0 and its own objects. Where it meets another workstream
-- (A's modifier snapshot from price_order_lines, E's ledger totals) it reads through
-- to_jsonb() or a to_regprocedure() guard, so it applies in any merge order.

-- ------------------------------------------------------------------ schema

ALTER TABLE public.table_sessions
  ADD COLUMN opened_via text NOT NULL DEFAULT 'guest',
  ADD CONSTRAINT table_sessions_opened_via_check CHECK (opened_via IN ('guest', 'waiter', 'till'));

CREATE TABLE public.session_cart_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    check_id uuid NOT NULL REFERENCES public.table_sessions(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    client_line_id uuid NOT NULL,
    line jsonb NOT NULL,                      -- OrderLineInput (contract 2.3)
    added_by_client text,                     -- the phone that added it (cart-store clientId)
    added_by_staff uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    guest_label text,
    client_tag text,                          -- the first 13 characters of that phone's checkout keys
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT session_cart_lines_client_line_id_key UNIQUE (client_line_id),
    CONSTRAINT session_cart_lines_line_check CHECK (jsonb_typeof(line) = 'object'),
    CONSTRAINT session_cart_lines_guest_label_check CHECK (guest_label IS NULL OR char_length(guest_label) <= 40),
    CONSTRAINT session_cart_lines_client_tag_check CHECK (client_tag IS NULL OR client_tag ~ '^[0-9a-f]{8}-[0-9a-f]{4}$')
);
CREATE INDEX idx_session_cart_lines_check ON public.session_cart_lines (check_id, created_at);

CREATE TABLE public.session_cart_state (
    check_id uuid PRIMARY KEY REFERENCES public.table_sessions(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    rev bigint NOT NULL DEFAULT 0,
    last_order_id uuid,
    last_order_code text,
    last_placed_by text,
    last_placed_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.session_cart_holds (
    check_id uuid NOT NULL REFERENCES public.table_sessions(id) ON DELETE CASCADE,
    client_tag text NOT NULL,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    -- 'table': somebody else sent this phone's lines (the whole table's order, or the waiter).
    -- 'own': this phone sent its own lines from its cart page.
    kind text NOT NULL,
    order_id uuid,
    order_code text,
    placed_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (check_id, client_tag),
    CONSTRAINT session_cart_holds_kind_check CHECK (kind IN ('table', 'own'))
);

CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.session_cart_lines
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('table_sessions', 'check_id');
CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.session_cart_state
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('table_sessions', 'check_id');
CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.session_cart_holds
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('table_sessions', 'check_id');

-- Guests have no access to the tables: they read and write through the token-checked RPCs.
-- Staff of the restaurant may read (the waiter's table view, realtime).
ALTER TABLE public.session_cart_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_cart_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_cart_holds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read the table's cart" ON public.session_cart_lines FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read the cart's state" ON public.session_cart_state FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
REVOKE ALL ON TABLE public.session_cart_lines FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.session_cart_state FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.session_cart_holds FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.session_cart_lines TO authenticated;
GRANT SELECT ON TABLE public.session_cart_state TO authenticated;
GRANT ALL ON TABLE public.session_cart_lines TO service_role;
GRANT ALL ON TABLE public.session_cart_state TO service_role;
GRANT ALL ON TABLE public.session_cart_holds TO service_role;

-- Realtime for staff (the waiter's table view), where the publication exists.
DO $pub$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.session_cart_state; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.session_cart_lines; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $pub$;

-- ----------------------------------------------------------------- helpers

/**
 * waiter_ordering and shared_cart are part of the product: on unless the restaurant's
 * venue_features row switches them off. (feature_enabled() alone reads "no row" as off, and
 * nothing provisions rows for these two yet.)
 */
CREATE FUNCTION public.b_feature_on(_venue uuid, _feature text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT enabled FROM public.venue_features WHERE venue_id = _venue AND feature = _feature), true);
$$;

/** The first 13 characters of a checkout key ("xxxxxxxx-xxxx"): the phone it came from. */
CREATE FUNCTION public.b_client_tag(_key uuid) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT left(_key::text, 13);
$$;

/** Every change to a cart moves its revision. */
CREATE FUNCTION public.b_cart_touch() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_check uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.check_id ELSE NEW.check_id END;
BEGIN
  -- The session may be going away with its cart (ON DELETE CASCADE).
  IF EXISTS (SELECT 1 FROM public.table_sessions WHERE id = v_check) THEN
    INSERT INTO public.session_cart_state(check_id, rev) VALUES (v_check, 1)
    ON CONFLICT (check_id) DO UPDATE SET rev = public.session_cart_state.rev + 1, updated_at = now();
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER b_cart_touch AFTER INSERT OR DELETE OR UPDATE ON public.session_cart_lines
  FOR EACH ROW EXECUTE FUNCTION public.b_cart_touch();

/** A table that has been freed has no cart. */
CREATE FUNCTION public.b_cart_clear_on_close() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  DELETE FROM public.session_cart_lines WHERE check_id = NEW.id;
  DELETE FROM public.session_cart_holds WHERE check_id = NEW.id;
  RETURN NULL;
END;
$$;
CREATE TRIGGER b_cart_clear_on_close AFTER UPDATE OF is_active ON public.table_sessions
  FOR EACH ROW WHEN (old.is_active AND NOT new.is_active) EXECUTE FUNCTION public.b_cart_clear_on_close();

/**
 * One cart line as an OrderLineInput the pricing function takes: the stored line plus its
 * client_line_id and label.
 */
CREATE FUNCTION public.b_cart_input(_row public.session_cart_lines) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT (_row.line - 'unit_price_seen')
         || jsonb_build_object('client_line_id', _row.client_line_id)
         || CASE WHEN _row.guest_label IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('guest_label', _row.guest_label) END;
$$;

/**
 * The table's cart as every screen shows it: each line with its dish's names, today's unit
 * price (options and combo surcharges included) and the option snapshot. A line that could
 * not be ordered right now says why in `problem` ('sold_out' | 'options') instead of a price.
 * `_client_id`: the phone asking, so its own lines are marked `mine`.
 */
CREATE FUNCTION public.b_cart_view(_check_id uuid, _client_id text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_row public.session_cart_lines;
  v_mi public.menu_items;
  v_priced jsonb;
  v_problem text;
  v_lines jsonb := '[]'::jsonb;
  v_total bigint := 0;
  v_count int := 0;
  v_qty int;
  v_unit bigint;
  v_state public.session_cart_state;
BEGIN
  FOR v_row IN SELECT * FROM public.session_cart_lines WHERE check_id = _check_id ORDER BY created_at, id LOOP
    v_problem := NULL;
    v_priced := NULL;
    v_qty := LEAST(GREATEST(COALESCE((v_row.line->>'quantity')::int, 1), 1), 10);
    SELECT * INTO v_mi FROM public.menu_items mi WHERE mi.id::text = lower(v_row.line->>'menu_item_id');
    IF NOT FOUND OR NOT public.menu_item_orderable(v_mi) THEN
      v_problem := 'sold_out';
    ELSE
      BEGIN
        SELECT to_jsonb(pl) INTO v_priced
          FROM public.price_order_lines(jsonb_build_array(v_row.line - 'unit_price_seen')) pl LIMIT 1;
      EXCEPTION WHEN OTHERS THEN
        v_problem := 'options';
      END;
    END IF;
    v_unit := CASE WHEN v_priced IS NULL THEN NULL ELSE round((v_priced->>'unit_price')::numeric * 100)::bigint END;
    IF v_unit IS NOT NULL THEN
      v_total := v_total + v_unit * v_qty;
    END IF;
    v_count := v_count + v_qty;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'client_line_id', v_row.client_line_id,
      'menu_item_id', v_row.line->>'menu_item_id',
      'quantity', v_qty,
      'notes', nullif(v_row.line->>'notes', ''),
      'guest_label', v_row.guest_label,
      'mine', _client_id IS NOT NULL AND v_row.added_by_client = _client_id,
      'by', CASE WHEN v_row.added_by_staff IS NOT NULL THEN 'waiter' ELSE 'guest' END,
      'name', v_mi.name, 'name_bs', v_mi.name_bs, 'name_ar', v_mi.name_ar,
      'unit_price_minor', v_unit,
      'line_total_minor', CASE WHEN v_unit IS NULL THEN NULL ELSE v_unit * v_qty END,
      'modifiers', COALESCE(v_priced->'modifiers', '[]'::jsonb),
      'components', v_priced->'components',
      'problem', v_problem,
      'line', public.b_cart_input(v_row),
      'updated_at', v_row.updated_at));
  END LOOP;

  SELECT * INTO v_state FROM public.session_cart_state WHERE check_id = _check_id;
  RETURN jsonb_build_object(
    'check_id', _check_id,
    'rev', COALESCE(v_state.rev, 0),
    'lines', v_lines,
    'count', v_count,
    'total_minor', v_total,
    'currency', COALESCE((SELECT rs.currency FROM public.restaurant_settings rs
                           JOIN public.table_sessions ts ON ts.venue_id = rs.venue_id WHERE ts.id = _check_id), 'BAM'),
    'last_order', CASE WHEN v_state.last_order_id IS NULL THEN NULL ELSE jsonb_build_object(
      'order_id', v_state.last_order_id, 'order_code', v_state.last_order_code,
      'by', v_state.last_placed_by, 'at', v_state.last_placed_at) END);
END;
$$;

/** The lines of an order in the OrderLineView shape (contract 2.3), for order.placed. */
CREATE FUNCTION public.b_order_lines(_order_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', oi.id, 'order_id', oi.order_id, 'check_id', o.table_session_id, 'menu_item_id', oi.menu_item_id,
           'name', mi.name, 'quantity', oi.quantity,
           'unit_price_minor', oi.unit_price_minor, 'line_total_minor', oi.unit_price_minor * oi.quantity,
           'modifiers', oi.modifiers, 'components', oi.components, 'station', oi.station,
           'status', oi.status, 'notes', oi.notes, 'guest_label', oi.guest_label, 'added_via', oi.added_via,
           'voided_quantity', 0) ORDER BY oi.created_at, oi.id), '[]'::jsonb)
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
   WHERE oi.order_id = _order_id;
$$;

-- ------------------------------------------- the cart and the order tables

/**
 * guest_cart_place sends the cart through guest_place_order (workstream A's), which knows
 * nothing of client_line_id or guest_label. It sets tirumi.cart_ctx to the lines in order,
 * and this trigger stamps each inserted line from it: the n-th line inserted is the n-th
 * line sent (price_order_lines returns one row per line, in order).
 */
CREATE FUNCTION public.b_stamp_cart_line() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_ctx text := nullif(current_setting('tirumi.cart_ctx', true), '');
  v_n int;
  v_meta jsonb;
BEGIN
  IF v_ctx IS NULL THEN
    RETURN NEW;
  END IF;
  v_n := COALESCE(nullif(current_setting('tirumi.cart_ctx_n', true), '')::int, 0);
  v_meta := v_ctx::jsonb -> v_n;
  PERFORM set_config('tirumi.cart_ctx_n', (v_n + 1)::text, true);
  IF v_meta IS NOT NULL AND lower(v_meta->>'menu_item_id') = NEW.menu_item_id::text THEN
    NEW.client_line_id := (v_meta->>'client_line_id')::uuid;
    NEW.guest_label := nullif(left(btrim(COALESCE(v_meta->>'guest_label', '')), 40), '');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER b_stamp_cart_line BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.b_stamp_cart_line();

/**
 * A phone's own cart page still sends its own lines with guest_place_order. Two guards keep
 * that and "send for the whole table" from sending a line twice. Both recognise the phone by
 * the first 13 characters of the order's client_order_id (src/lib/shared-cart.ts makes the
 * phone's checkout keys start with its tag).
 *
 * Before: if somebody else has just sent this phone's lines (a 'table' hold the phone has not
 * yet acknowledged), the order is refused: those dishes are already on their way.
 */
CREATE FUNCTION public.b_order_cart_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.client_order_id IS NULL OR nullif(current_setting('tirumi.cart_ctx', true), '') IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.session_cart_holds h
              WHERE h.check_id = NEW.table_session_id AND h.kind = 'table'
                AND h.client_tag = public.b_client_tag(NEW.client_order_id)) THEN
    RAISE EXCEPTION 'Already sent with the order for the whole table' USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER b_order_cart_guard BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.b_order_cart_guard();

/**
 * After: the phone's lines leave the table's cart in the same transaction as its order, and
 * an 'own' hold stops a late upsert from that phone putting one back.
 */
CREATE FUNCTION public.b_order_cart_sweep() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_tag text;
  v_n int;
BEGIN
  IF NEW.client_order_id IS NULL OR nullif(current_setting('tirumi.cart_ctx', true), '') IS NOT NULL THEN
    RETURN NULL;
  END IF;
  v_tag := public.b_client_tag(NEW.client_order_id);
  DELETE FROM public.session_cart_lines WHERE check_id = NEW.table_session_id AND client_tag = v_tag;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN
    INSERT INTO public.session_cart_holds(check_id, client_tag, kind, order_id, order_code, placed_by)
    VALUES (NEW.table_session_id, v_tag, 'own', NEW.id, NEW.order_code, NEW.guest_name)
    ON CONFLICT (check_id, client_tag) DO UPDATE
      SET kind = 'own', order_id = EXCLUDED.order_id, order_code = EXCLUDED.order_code,
          placed_by = EXCLUDED.placed_by, created_at = now();
    UPDATE public.session_cart_state
       SET last_order_id = NEW.id, last_order_code = NEW.order_code, last_placed_by = NEW.guest_name, last_placed_at = now()
     WHERE check_id = NEW.table_session_id;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER b_order_cart_sweep AFTER INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.b_order_cart_sweep();

/**
 * Lines of the cart have been sent as `_order`: they leave the cart, every phone that had
 * one gets a 'table' hold (except `_except_tag`, the phone that sent them), and the cart
 * remembers the order. Returns how many lines left.
 */
CREATE FUNCTION public.b_cart_placed(_check_id uuid, _client_line_ids uuid[], _order public.orders,
                                     _by text, _except_tag text DEFAULT NULL) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_n int;
BEGIN
  INSERT INTO public.session_cart_holds(check_id, client_tag, kind, order_id, order_code, placed_by)
  SELECT DISTINCT _check_id, l.client_tag, 'table', _order.id, _order.order_code, _by
    FROM public.session_cart_lines l
   WHERE l.check_id = _check_id AND l.client_line_id = ANY(_client_line_ids)
     AND l.client_tag IS NOT NULL AND l.client_tag IS DISTINCT FROM _except_tag
  ON CONFLICT (check_id, client_tag) DO UPDATE
    SET kind = 'table', order_id = EXCLUDED.order_id, order_code = EXCLUDED.order_code,
        placed_by = EXCLUDED.placed_by, created_at = now();

  DELETE FROM public.session_cart_lines
   WHERE check_id = _check_id AND client_line_id = ANY(_client_line_ids);
  GET DIAGNOSTICS v_n = ROW_COUNT;

  INSERT INTO public.session_cart_state(check_id, rev, last_order_id, last_order_code, last_placed_by, last_placed_at)
  VALUES (_check_id, 1, _order.id, _order.order_code, _by, now())
  ON CONFLICT (check_id) DO UPDATE
    SET last_order_id = EXCLUDED.last_order_id, last_order_code = EXCLUDED.last_order_code,
        last_placed_by = EXCLUDED.last_placed_by, last_placed_at = now(),
        rev = public.session_cart_state.rev + 1, updated_at = now();
  RETURN v_n;
END;
$$;

-- --------------------------------------------------------- the guest's cart

/**
 * The cart for a phone at the table, with its hold if it has one. `_ack_order`: the phone
 * has dealt with that order (dropped the lines that were sent), so its hold is lifted.
 */
CREATE FUNCTION public.guest_cart_get(_session_id uuid, _session_token text, _client_id text DEFAULT NULL,
                                      _client_tag text DEFAULT NULL, _ack_order uuid DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_hold public.session_cart_holds;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);
  IF _client_tag IS NOT NULL AND _ack_order IS NOT NULL THEN
    DELETE FROM public.session_cart_holds
     WHERE check_id = v_session.id AND client_tag = _client_tag AND order_id = _ack_order;
  END IF;
  IF _client_tag IS NOT NULL THEN
    SELECT * INTO v_hold FROM public.session_cart_holds WHERE check_id = v_session.id AND client_tag = _client_tag;
  END IF;
  RETURN public.b_cart_view(v_session.id, _client_id) || jsonb_build_object(
    'enabled', public.b_feature_on(v_session.venue_id, 'shared_cart'),
    'hold', CASE WHEN v_hold.check_id IS NULL THEN NULL ELSE jsonb_build_object(
      'kind', v_hold.kind, 'order_id', v_hold.order_id, 'order_code', v_hold.order_code, 'by', v_hold.placed_by) END);
END;
$$;

/**
 * Add a line to the table's cart, or change one (same client_line_id). Quantity 0 removes
 * it. Any phone at the table may change any line. Returns the cart.
 *
 * Refused quietly (the cart comes back unchanged, with `refused`): 'hold' while the phone has
 * a hold (its lines have just been sent and it has to drop them first, then it may write
 * again); 'sent' for a line that is already on an order of this table (never put back).
 */
CREATE FUNCTION public.guest_cart_upsert_line(_session_id uuid, _session_token text, _line jsonb,
                                              _client_id text DEFAULT NULL, _client_tag text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_mi public.menu_items;
  v_id uuid;
  v_qty int;
  v_clean jsonb;
  v_label text;
  v_tag text := CASE WHEN _client_tag ~ '^[0-9a-f]{8}-[0-9a-f]{4}$' THEN _client_tag ELSE NULL END;
  v_lines int;
  v_units int;
  v_n int;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);
  IF NOT public.b_feature_on(v_session.venue_id, 'shared_cart') THEN
    RAISE EXCEPTION 'The shared cart is switched off' USING ERRCODE = 'feature_not_supported';
  END IF;
  IF _line IS NULL OR jsonb_typeof(_line) <> 'object' THEN
    RAISE EXCEPTION 'A cart line must be an object' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- One change to a table's cart at a time, and never in the middle of it being sent.
  PERFORM 1 FROM public.table_sessions WHERE id = v_session.id FOR UPDATE;

  BEGIN
    v_id := COALESCE(nullif(_line->>'client_line_id', '')::uuid, gen_random_uuid());
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'client_line_id must be a UUID' USING ERRCODE = 'invalid_parameter_value';
  END;
  v_qty := LEAST(GREATEST(COALESCE((_line->>'quantity')::int, 1), 0), 10);

  IF v_qty = 0 THEN
    DELETE FROM public.session_cart_lines WHERE check_id = v_session.id AND client_line_id = v_id;
    RETURN public.guest_cart_get(_session_id, _session_token, _client_id, v_tag);
  END IF;

  -- This very line is already on an order of the table: never put back.
  IF EXISTS (SELECT 1 FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
              WHERE o.table_session_id = v_session.id AND oi.client_line_id = v_id) THEN
    RETURN public.guest_cart_get(_session_id, _session_token, _client_id, v_tag) || jsonb_build_object('refused', 'sent');
  END IF;
  -- The phone's lines have just been sent and it has not dropped them yet: nothing is taken
  -- from it until it has (guest_cart_get with _ack_order), or a sent line could come back.
  IF v_tag IS NOT NULL AND EXISTS (SELECT 1 FROM public.session_cart_holds h
                                    WHERE h.check_id = v_session.id AND h.client_tag = v_tag) THEN
    RETURN public.guest_cart_get(_session_id, _session_token, _client_id, v_tag) || jsonb_build_object('refused', 'hold');
  END IF;

  SELECT * INTO v_mi FROM public.menu_items mi
   WHERE mi.id::text = lower(_line->>'menu_item_id') AND mi.venue_id = v_session.venue_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unavailable: %', 'Unknown item'
      USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(_line->>'menu_item_id')::text;
  END IF;

  v_label := nullif(left(btrim(COALESCE(_line->>'guest_label', '')), 40), '');
  v_clean := jsonb_build_object('menu_item_id', v_mi.id, 'quantity', v_qty);
  IF nullif(btrim(COALESCE(_line->>'notes', '')), '') IS NOT NULL THEN
    v_clean := v_clean || jsonb_build_object('notes', left(btrim(_line->>'notes'), 200));
  END IF;
  IF jsonb_typeof(_line->'choices') = 'array' THEN
    v_clean := v_clean || jsonb_build_object('choices', _line->'choices');
  END IF;
  -- No `modifiers` key means "as it comes" (the server's defaults); a list is taken at its word.
  IF jsonb_typeof(_line->'modifiers') = 'array' THEN
    v_clean := v_clean || jsonb_build_object('modifiers', _line->'modifiers');
  END IF;
  IF jsonb_typeof(_line->'from_suggestion') = 'object' THEN
    v_clean := v_clean || jsonb_build_object('from_suggestion', _line->'from_suggestion');
  END IF;

  INSERT INTO public.session_cart_lines(check_id, venue_id, client_line_id, line, added_by_client, guest_label, client_tag)
  VALUES (v_session.id, v_session.venue_id, v_id, v_clean, nullif(_client_id, ''), v_label, v_tag)
  ON CONFLICT (client_line_id) DO UPDATE
    SET line = EXCLUDED.line,
        -- Whose line it is does not change when somebody else at the table edits it.
        guest_label = COALESCE(public.session_cart_lines.guest_label, EXCLUDED.guest_label),
        updated_at = now()
    WHERE public.session_cart_lines.check_id = EXCLUDED.check_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN
    RAISE EXCEPTION 'This cart line belongs to another table' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- What one order may carry (guest_place_order: 20 lines, 60 portions).
  SELECT count(*), COALESCE(sum(LEAST(GREATEST(COALESCE((l.line->>'quantity')::int, 1), 1), 10)), 0)
    INTO v_lines, v_units FROM public.session_cart_lines l WHERE l.check_id = v_session.id;
  IF v_lines > 20 OR v_units > 60 THEN
    RAISE EXCEPTION 'The cart is full: send it before adding more' USING ERRCODE = 'program_limit_exceeded';
  END IF;

  UPDATE public.table_sessions SET last_heartbeat_at = now() WHERE id = v_session.id;
  RETURN public.guest_cart_get(_session_id, _session_token, _client_id, v_tag);
END;
$$;

CREATE FUNCTION public.guest_cart_remove_line(_session_id uuid, _session_token text, _client_line_id uuid,
                                              _client_id text DEFAULT NULL, _client_tag text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);
  PERFORM 1 FROM public.table_sessions WHERE id = v_session.id FOR UPDATE;
  DELETE FROM public.session_cart_lines WHERE check_id = v_session.id AND client_line_id = _client_line_id;
  RETURN public.guest_cart_get(_session_id, _session_token, _client_id, _client_tag);
END;
$$;

/**
 * Send the table's whole cart as one order, through guest_place_order. Two phones pressing
 * at once: the second finds the cart empty and is told which order it went as. A retry with
 * the same `_client_order_id` returns the first answer. A sold-out dish or a stale option
 * refuses the whole order and names the dish (as guest_place_order does), so nothing is
 * dropped without a word.
 */
CREATE FUNCTION public.guest_cart_place(_session_id uuid, _session_token text, _client_order_id uuid,
                                        _guest_name text DEFAULT NULL, _payment_method text DEFAULT 'cash',
                                        _client_id text DEFAULT NULL, _client_tag text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_order public.orders;
  v_items jsonb;
  v_meta jsonb;
  v_ids uuid[];
  v_result jsonb;
  v_method text := CASE WHEN _payment_method = 'pos_terminal' THEN 'pos_terminal' ELSE 'cash' END;
  v_name text := nullif(left(btrim(COALESCE(_guest_name, '')), 80), '');
  v_n int;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);
  IF NOT public.b_feature_on(v_session.venue_id, 'shared_cart') THEN
    RAISE EXCEPTION 'The shared cart is switched off' USING ERRCODE = 'feature_not_supported';
  END IF;
  IF _client_order_id IS NULL THEN
    RAISE EXCEPTION 'A client order id is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM 1 FROM public.table_sessions WHERE id = v_session.id FOR UPDATE;

  -- A retry of a send that went through.
  SELECT * INTO v_order FROM public.orders o
   WHERE o.table_session_id = v_session.id AND o.client_order_id = _client_order_id;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'placed', 'replayed', true, 'order_id', v_order.id, 'order_code', v_order.order_code,
      'total', v_order.total, 'payment_method', v_order.payment_method, 'payment_status', v_order.payment_status,
      'held', v_order.held_reason IS NOT NULL AND v_order.released_to_kitchen_at IS NULL,
      'cart', public.b_cart_view(v_session.id, _client_id));
  END IF;

  SELECT COALESCE(jsonb_agg(public.b_cart_input(l) ORDER BY l.created_at, l.id), '[]'::jsonb),
         COALESCE(jsonb_agg(jsonb_build_object('client_line_id', l.client_line_id, 'guest_label', l.guest_label,
                                               'menu_item_id', l.line->>'menu_item_id') ORDER BY l.created_at, l.id), '[]'::jsonb),
         array_agg(l.client_line_id)
    INTO v_items, v_meta, v_ids
    FROM public.session_cart_lines l WHERE l.check_id = v_session.id;

  IF jsonb_array_length(v_items) = 0 THEN
    -- Somebody else has just sent it (or there was nothing to send).
    RETURN jsonb_build_object('status', 'empty', 'cart', public.b_cart_view(v_session.id, _client_id));
  END IF;

  PERFORM set_config('tirumi.cart_ctx', v_meta::text, true);
  PERFORM set_config('tirumi.cart_ctx_n', '0', true);
  v_result := public.guest_place_order(_session_id, _session_token, v_name, v_method, v_items, 0, _client_order_id);
  PERFORM set_config('tirumi.cart_ctx', '', true);

  SELECT * INTO v_order FROM public.orders WHERE id = (v_result->>'order_id')::uuid;
  v_n := public.b_cart_placed(v_session.id, v_ids, v_order, v_name,
                              CASE WHEN _client_tag ~ '^[0-9a-f]{8}-[0-9a-f]{4}$' THEN _client_tag ELSE NULL END);

  RETURN v_result || jsonb_build_object('status', 'placed', 'lines', v_n,
                                        'cart', public.b_cart_view(v_session.id, _client_id));
END;
$$;

-- ------------------------------------------------------- the waiter's side

/** The table's cart, for the staff of its restaurant. */
CREATE FUNCTION public.staff_cart_view(_check_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_session.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_session.venue_id);
  RETURN public.b_cart_view(_check_id, NULL);
END;
$$;

/**
 * The dishes this restaurant sells most (28 days), for the order pad's quick keys: only
 * dishes that can be ordered now. Fewer than `_limit` sold: filled up from the menu's order.
 */
CREATE FUNCTION public.staff_quick_keys(_limit integer DEFAULT 12) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_limit int := LEAST(GREATEST(COALESCE(_limit, 12), 1), 48);
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can read the quick keys' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('menu_item_id', t.id, 'units', t.units) ORDER BY t.units DESC, t.sort_order, t.name)
      FROM (
        SELECT mi.id, mi.name, mi.sort_order,
               COALESCE((SELECT sum(oi.quantity) FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
                          WHERE oi.menu_item_id = mi.id AND o.status <> 'cancelled'
                            AND o.created_at > now() - interval '28 days'), 0)::int AS units
          FROM public.menu_items mi
         WHERE mi.venue_id = v_venue AND mi.deleted_at IS NULL AND public.menu_item_orderable(mi)
         ORDER BY 4 DESC, mi.sort_order, mi.name
         LIMIT v_limit
      ) t), '[]'::jsonb);
END;
$$;

/**
 * Open the check of a table, or return the one that is open. A waiter who opens a table is
 * its waiter. Emits check.opened for a new check.
 */
CREATE FUNCTION public.staff_open_check(_table_id uuid, _covers integer DEFAULT NULL,
                                        _idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_table public.tables;
  v_session public.table_sessions;
  v_waiter uuid;
  v_timeout int;
  v_replay jsonb;
  v_response jsonb;
  v_opened boolean := false;
  v_covers int := CASE WHEN _covers BETWEEN 1 AND 50 THEN _covers ELSE NULL END;
BEGIN
  SELECT * INTO v_table FROM public.tables WHERE id = _table_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Table not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_table.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_table.venue_id);
  IF NOT public.has_permission(v_table.venue_id, 'order.take') THEN
    RAISE EXCEPTION 'You are not allowed to do this (%): ask a manager', 'order.take' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT public.b_feature_on(v_table.venue_id, 'waiter_ordering') THEN
    RAISE EXCEPTION 'Waiter ordering is switched off' USING ERRCODE = 'feature_not_supported';
  END IF;

  v_replay := public.idem_begin('staff_open_check', _idempotency_key,
                                jsonb_build_object('table_id', _table_id, 'covers', v_covers));
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  -- The same lock a guest's first scan takes: a waiter and a phone opening the same table
  -- in the same second get one check.
  PERFORM pg_advisory_xact_lock(hashtext(v_table.id::text));
  v_timeout := public.session_idle_timeout();
  SELECT w.id INTO v_waiter FROM public.waiters w
   WHERE w.user_id = auth.uid() AND w.venue_id = v_table.venue_id AND w.is_active LIMIT 1;

  SELECT * INTO v_session FROM public.table_sessions
   WHERE table_id = v_table.id AND is_active = true AND blocked_at IS NULL
     AND COALESCE(last_heartbeat_at, opened_at) > now() - make_interval(mins => v_timeout)
   ORDER BY opened_at DESC LIMIT 1;

  IF FOUND THEN
    UPDATE public.table_sessions
       SET last_heartbeat_at = now(),
           staff_seen_at = COALESCE(staff_seen_at, now()),
           covers = COALESCE(v_covers, covers),
           assigned_waiter_id = COALESCE(assigned_waiter_id, v_waiter)
     WHERE id = v_session.id
     RETURNING * INTO v_session;
  ELSE
    -- Anything stale on the table closes first, as when a guest scans.
    UPDATE public.table_sessions
       SET is_active = false, closed_at = COALESCE(closed_at, now())
     WHERE table_id = v_table.id AND is_active = true;
    INSERT INTO public.table_sessions(table_id, venue_id, opened_via, covers, staff_seen_at, assigned_waiter_id)
    VALUES (v_table.id, v_table.venue_id, 'waiter', v_covers, now(), v_waiter)
    RETURNING * INTO v_session;
    v_opened := true;
    PERFORM public.emit_event('check.opened', 'check', v_session.id, jsonb_build_object(
      'check_id', v_session.id, 'table_id', v_table.id, 'table_number', v_table.table_number,
      'opened_by', 'waiter', 'covers', v_covers), _idempotency_key);
  END IF;

  v_response := jsonb_build_object(
    'check_id', v_session.id, 'table_id', v_table.id, 'table_number', v_table.table_number,
    'opened', v_opened, 'opened_via', v_session.opened_via);
  RETURN public.idem_finish('staff_open_check', _idempotency_key, v_response);
END;
$$;

/**
 * A waiter's round on a check: priced by price_order_lines, released to the kitchen at once
 * (pay at the table), tickets queued as for a guest's order, order.placed emitted.
 *
 * `_items`: OrderLineInput[] (contract 2.3). A line of more than 10 is split into lines of
 * at most 10 (the pricing function's limit per line), so nothing is cut off. A line that
 * carries the client_line_id of a line in the table's cart takes that line out of the cart
 * (the waiter sent what the guests had put together).
 */
CREATE FUNCTION public.staff_place_order(_check_id uuid, _items jsonb, _idempotency_key text,
                                         _guest_label text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_order public.orders;
  v_waiter uuid;
  v_waiter_name text;
  v_replay jsonb;
  v_response jsonb;
  v_expanded jsonb := '[]'::jsonb;
  v_line jsonb;
  v_qty int;
  v_take int;
  v_first boolean;
  v_units int := 0;
  v_total numeric(10,2);
  v_unavailable text;
  v_unavailable_ids text;
  v_ticket uuid;
  v_label text := nullif(left(btrim(COALESCE(_guest_label, '')), 40), '');
  v_ids uuid[];
  v_currency text;
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_session.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_session.venue_id);
  IF NOT public.has_permission(v_session.venue_id, 'order.take') THEN
    RAISE EXCEPTION 'You are not allowed to do this (%): ask a manager', 'order.take' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT public.b_feature_on(v_session.venue_id, 'waiter_ordering') THEN
    RAISE EXCEPTION 'Waiter ordering is switched off' USING ERRCODE = 'feature_not_supported';
  END IF;

  v_replay := public.idem_begin('staff_place_order', _idempotency_key,
                                jsonb_build_object('check_id', _check_id, 'items', _items, 'guest_label', v_label));
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  IF NOT v_session.is_active THEN
    RAISE EXCEPTION 'This table has been freed: open it again to order' USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) < 1 THEN
    RAISE EXCEPTION 'Order items must be a list with at least one line' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_array_length(_items) > 40 THEN
    RAISE EXCEPTION 'Invalid order size' USING ERRCODE = 'program_limit_exceeded';
  END IF;

  -- Lines of more than 10 become several lines; the first keeps the client_line_id.
  FOR v_line IN SELECT value FROM jsonb_array_elements(_items) LOOP
    IF jsonb_typeof(v_line) <> 'object' THEN
      RAISE EXCEPTION 'An order line must be an object' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_qty := LEAST(GREATEST(COALESCE((v_line->>'quantity')::int, 1), 1), 50);
    v_units := v_units + v_qty;
    v_first := true;
    WHILE v_qty > 0 LOOP
      v_take := LEAST(v_qty, 10);
      v_expanded := v_expanded || jsonb_build_array(
        (CASE WHEN v_first THEN v_line ELSE v_line - 'client_line_id' END) - 'unit_price_seen'
        || jsonb_build_object('quantity', v_take));
      v_qty := v_qty - v_take;
      v_first := false;
    END LOOP;
  END LOOP;
  IF v_units > 200 THEN
    RAISE EXCEPTION 'Invalid order size' USING ERRCODE = 'program_limit_exceeded';
  END IF;

  WITH requested AS (
    SELECT DISTINCT lower(item->>'menu_item_id') AS menu_item_id FROM jsonb_array_elements(v_expanded) AS item
  )
  SELECT string_agg(COALESCE(mi.name, 'Unknown item'), ', '), jsonb_agg(r.menu_item_id)::text
    INTO v_unavailable, v_unavailable_ids
    FROM requested r
    LEFT JOIN public.menu_items mi ON mi.id::text = r.menu_item_id
   WHERE mi.id IS NULL OR mi.venue_id <> v_session.venue_id OR NOT public.menu_item_orderable(mi);
  IF v_unavailable IS NOT NULL THEN
    RAISE EXCEPTION 'Unavailable: %', v_unavailable USING ERRCODE = 'no_data_found', DETAIL = v_unavailable_ids;
  END IF;

  SELECT round(sum(pl.unit_price * pl.quantity)::numeric, 2) INTO v_total FROM public.price_order_lines(v_expanded) pl;
  IF v_total IS NULL THEN
    RAISE EXCEPTION 'No available menu items found';
  END IF;

  SELECT w.id, w.display_name INTO v_waiter, v_waiter_name FROM public.waiters w
   WHERE w.user_id = auth.uid() AND w.venue_id = v_session.venue_id AND w.is_active LIMIT 1;

  -- The table is alive and a member of staff is at it: nothing of it is held from here on.
  UPDATE public.table_sessions
     SET last_heartbeat_at = now(),
         staff_seen_at = COALESCE(staff_seen_at, now()),
         assigned_waiter_id = COALESCE(assigned_waiter_id, v_waiter)
   WHERE id = v_session.id;

  INSERT INTO public.orders(table_session_id, total, tip_amount, status, guest_name, payment_method, payment_status,
                            order_code, released_to_kitchen_at, assigned_waiter_id)
  VALUES (v_session.id, v_total, 0, 'pending', v_label, NULL, 'unpaid',
          public.next_order_code(v_session.venue_id), now(), COALESCE(v_session.assigned_waiter_id, v_waiter))
  RETURNING * INTO v_order;

  -- price_order_lines returns one row per line, in order: the n-th row is the n-th line sent.
  INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, notes, status, regular_unit_price,
                                 components, modifiers, added_via, added_by, guest_label, client_line_id)
  SELECT v_order.id, pl.menu_item_id, pl.quantity, pl.unit_price, pl.notes, 'pending', pl.regular_unit_price,
         pl.components, COALESCE(to_jsonb(pl)->'modifiers', '[]'::jsonb), 'waiter', auth.uid(),
         COALESCE(nullif(left(btrim(COALESCE(src.line->>'guest_label', '')), 40), ''), v_label),
         CASE WHEN src.line->>'client_line_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              THEN (src.line->>'client_line_id')::uuid ELSE NULL END
    FROM public.price_order_lines(v_expanded) pl
    JOIN jsonb_array_elements(v_expanded) WITH ORDINALITY AS src(line, n) ON src.n = pl.line_no
   ORDER BY pl.line_no;

  v_ticket := public.enqueue_station_tickets(v_order.id);

  -- Lines that came from the table's cart leave it; their phones are told.
  SELECT array_agg(oi.client_line_id) INTO v_ids
    FROM public.order_items oi
   WHERE oi.order_id = v_order.id AND oi.client_line_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.session_cart_lines l
                  WHERE l.check_id = v_session.id AND l.client_line_id = oi.client_line_id);
  IF v_ids IS NOT NULL THEN
    PERFORM public.b_cart_placed(v_session.id, v_ids, v_order, COALESCE(v_waiter_name, 'Your waiter'));
  END IF;

  SELECT COALESCE(rs.currency, 'BAM') INTO v_currency FROM public.restaurant_settings rs WHERE rs.venue_id = v_session.venue_id;
  v_currency := COALESCE(v_currency, 'BAM');

  PERFORM public.emit_event('order.placed', 'order', v_order.id, jsonb_build_object(
    'order_id', v_order.id, 'check_id', v_session.id, 'order_code', v_order.order_code, 'added_via', 'waiter',
    'lines', public.b_order_lines(v_order.id), 'total_minor', v_order.total_minor, 'currency', v_currency),
    _idempotency_key);
  PERFORM public.write_audit('order.placed', 'order', v_order.id, NULL,
    jsonb_build_object('check_id', v_session.id, 'order_code', v_order.order_code, 'total_minor', v_order.total_minor,
                       'lines', jsonb_array_length(v_expanded), 'added_via', 'waiter'),
    NULL, NULL, _idempotency_key);

  v_response := jsonb_build_object(
    'order_id', v_order.id, 'order_code', v_order.order_code, 'check_id', v_session.id, 'status', v_order.status,
    'total_minor', v_order.total_minor, 'currency', v_currency,
    'lines', jsonb_array_length(v_expanded), 'ticket_id', v_ticket);
  RETURN public.idem_finish('staff_place_order', _idempotency_key, v_response);
END;
$$;

-- ------------------------------------------------------------ another round

/**
 * The last round's drinks, or the lines of one order, as cart lines ready to send again.
 *
 * With no `_from_order_id`: the most recent order of the check that has drinks (bar lines),
 * and only its drinks; a check with no drinks yet gives its latest order whole. With one: all
 * the lines of that order. A dish that is sold out, off the menu or whose options changed is
 * listed under `unavailable` with the reason, never dropped without a word. A counted dish (stock
 * 86) that has fewer portions left than the round asks for gives what is left, and the rest is
 * listed as sold_out with its quantity.
 *
 * A guest calls it with the table's token; staff (order.take) without one.
 * Returns { from_order_id, order_code, drinks_only, lines: [{ line: OrderLineInput, name, name_bs,
 * name_ar, quantity, unit_price_minor, modifiers, components }], unavailable: [{ menu_item_id, name,
 * name_bs, name_ar, quantity, reason: 'sold_out' | 'options' }] }.
 */
CREATE FUNCTION public.another_round(_check_id uuid, _from_order_id uuid DEFAULT NULL,
                                     _session_token text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_order public.orders;
  v_drinks boolean := false;
  v_oi record;
  v_mi public.menu_items;
  v_qty int;
  v_line jsonb;
  v_choices jsonb;
  v_priced jsonb;
  v_reason text;
  v_lines jsonb := '[]'::jsonb;
  v_unavailable jsonb := '[]'::jsonb;
  v_left integer;
  v_short integer;
BEGIN
  IF _session_token IS NOT NULL THEN
    v_session := public.assert_guest_session(_check_id, _session_token);
  ELSE
    SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.can_staff(v_session.venue_id) THEN
      RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
    END IF;
    PERFORM public.use_venue(v_session.venue_id);
    IF NOT public.has_permission(v_session.venue_id, 'order.take') THEN
      RAISE EXCEPTION 'You are not allowed to do this (%): ask a manager', 'order.take' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  IF _from_order_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public.orders o
     WHERE o.id = _from_order_id AND o.table_session_id = v_session.id
       AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That order is not on this table' USING ERRCODE = 'no_data_found';
    END IF;
  ELSE
    SELECT o.* INTO v_order FROM public.orders o
     WHERE o.table_session_id = v_session.id
       AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
       AND EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id = o.id AND oi.station = 'bar'
                      AND oi.quantity > COALESCE((to_jsonb(oi)->>'voided_quantity')::int, 0))
     ORDER BY o.created_at DESC, o.id DESC LIMIT 1;
    IF FOUND THEN
      v_drinks := true;
    ELSE
      SELECT o.* INTO v_order FROM public.orders o
       WHERE o.table_session_id = v_session.id
         AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
       ORDER BY o.created_at DESC, o.id DESC LIMIT 1;
      IF NOT FOUND THEN
        RETURN jsonb_build_object('from_order_id', NULL, 'order_code', NULL, 'drinks_only', false,
                                  'lines', '[]'::jsonb, 'unavailable', '[]'::jsonb);
      END IF;
    END IF;
  END IF;

  FOR v_oi IN
    SELECT oi.*, to_jsonb(oi) AS j FROM public.order_items oi
     WHERE oi.order_id = v_order.id AND (NOT v_drinks OR oi.station = 'bar')
     ORDER BY oi.created_at, oi.id
  LOOP
    v_qty := v_oi.quantity - COALESCE((v_oi.j->>'voided_quantity')::int, 0);
    CONTINUE WHEN v_qty <= 0;
    v_reason := NULL;
    v_priced := NULL;
    v_short := 0;
    SELECT * INTO v_mi FROM public.menu_items mi WHERE mi.id = v_oi.menu_item_id;

    v_line := jsonb_build_object('menu_item_id', v_oi.menu_item_id, 'quantity', LEAST(v_qty, 10));
    IF v_oi.notes IS NOT NULL THEN
      v_line := v_line || jsonb_build_object('notes', left(v_oi.notes, 200));
    END IF;
    -- The options it was ordered with. A line that had none says nothing: "as it comes".
    IF jsonb_typeof(v_oi.j->'modifiers') = 'array' AND jsonb_array_length(v_oi.j->'modifiers') > 0 THEN
      v_line := v_line || jsonb_build_object('modifiers', (
        SELECT jsonb_agg(jsonb_build_object('option_id', m->>'option_id', 'quantity', COALESCE((m->>'quantity')::int, 1)))
          FROM jsonb_array_elements(v_oi.j->'modifiers') m));
    END IF;
    -- A combo: the same dish for each part, found again by the part's name.
    IF jsonb_typeof(v_oi.components) = 'array' AND jsonb_array_length(v_oi.components) > 0 THEN
      SELECT jsonb_agg(jsonb_build_object('slot_id', s.id, 'item_id', c->>'item_id'))
        INTO v_choices
        FROM jsonb_array_elements(v_oi.components) c
        JOIN public.menu_combo_slots s ON s.combo_item_id = v_oi.menu_item_id AND s.label = c->>'slot_label';
      IF v_choices IS NULL OR jsonb_array_length(v_choices) <> jsonb_array_length(v_oi.components) THEN
        v_reason := 'options';
      ELSE
        v_line := v_line || jsonb_build_object('choices', v_choices);
      END IF;
    END IF;

    IF v_mi.id IS NULL OR v_mi.deleted_at IS NOT NULL OR NOT public.menu_item_orderable(v_mi) THEN
      v_reason := 'sold_out';
    ELSIF v_reason IS NULL THEN
      BEGIN
        SELECT to_jsonb(pl) INTO v_priced FROM public.price_order_lines(jsonb_build_array(v_line)) pl LIMIT 1;
      EXCEPTION WHEN OTHERS THEN
        v_reason := 'options';
      END;
    END IF;

    -- A counted dish (stock 86) gives what is left now; the rest is reported as sold out, not dropped.
    IF v_reason IS NULL THEN
      SELECT s.remaining INTO v_left FROM public.menu_item_stock s
       WHERE s.menu_item_id = v_mi.id AND s.remaining IS NOT NULL
         AND public.feature_enabled(v_mi.venue_id, 'stock_86');
      IF v_left IS NOT NULL AND v_left < LEAST(v_qty, 10) THEN
        IF v_left <= 0 THEN
          v_reason := 'sold_out';
        ELSE
          v_short := LEAST(v_qty, 10) - v_left;
          v_line := jsonb_set(v_line, '{quantity}', to_jsonb(v_left));
        END IF;
      END IF;
    END IF;

    IF v_reason IS NOT NULL THEN
      v_unavailable := v_unavailable || jsonb_build_array(jsonb_build_object(
        'menu_item_id', v_oi.menu_item_id, 'name', v_mi.name, 'name_bs', v_mi.name_bs, 'name_ar', v_mi.name_ar,
        'quantity', v_qty, 'reason', v_reason));
    ELSE
      IF v_short > 0 THEN
        v_unavailable := v_unavailable || jsonb_build_array(jsonb_build_object(
          'menu_item_id', v_oi.menu_item_id, 'name', v_mi.name, 'name_bs', v_mi.name_bs, 'name_ar', v_mi.name_ar,
          'quantity', v_short, 'reason', 'sold_out'));
      END IF;
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'line', v_line, 'name', v_mi.name, 'name_bs', v_mi.name_bs, 'name_ar', v_mi.name_ar,
        'quantity', (v_line->>'quantity')::int, 'station', v_oi.station,
        'unit_price_minor', round((v_priced->>'unit_price')::numeric * 100)::bigint,
        'modifiers', COALESCE(v_priced->'modifiers', '[]'::jsonb), 'components', v_priced->'components'));
    END IF;
  END LOOP;

  RETURN jsonb_build_object('from_order_id', v_order.id, 'order_code', v_order.order_code, 'drinks_only', v_drinks,
                            'lines', v_lines, 'unavailable', v_unavailable);
END;
$$;

-- ------------------------------------------------------ replaced: the tab

/**
 * The guest's tab. As before (orders, bill_request, members), and now also: each line's
 * options, label and who added it; the table's shared cart; and what the till has recorded
 * (payments and what is still due), once workstream E's ledger is in the database.
 */
CREATE OR REPLACE FUNCTION public.guest_get_tab(_session_id uuid, _session_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_orders jsonb;
  v_bill jsonb;
  v_members jsonb;
  v_payments jsonb;
  v_totals jsonb;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

  SELECT COALESCE(jsonb_agg(
           jsonb_build_object(
             'id', o.id,
             'order_code', o.order_code,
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
                          'menu_item_id', oi.menu_item_id,
                          'quantity', oi.quantity,
                          'unit_price', oi.unit_price,
                          'notes', oi.notes,
                          'components', oi.components,
                          'modifiers', oi.modifiers,
                          'guest_label', oi.guest_label,
                          'added_via', oi.added_via,
                          'station', oi.station,
                          'voided_quantity', COALESCE((to_jsonb(oi)->>'voided_quantity')::int, 0),
                          'status', oi.status,
                          'menu_items', jsonb_build_object(
                            'name', mi.name,
                            'name_ar', mi.name_ar,
                            'name_bs', mi.name_bs
                          )
                        ) ORDER BY oi.created_at ASC, oi.id)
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

  -- What the till has recorded for this table (W0's ledger; E writes it).
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'kind', p.kind, 'method', p.method, 'amount_minor', p.amount_minor, 'tip_minor', p.tip_minor,
           'created_at', p.created_at) ORDER BY p.created_at), '[]'::jsonb)
    INTO v_payments
    FROM public.payments p WHERE p.check_id = v_session.id AND p.status = 'recorded';

  -- Gross, adjustments, paid and due from E's ledger arithmetic, when it is there.
  IF to_regprocedure('public.till_check_totals(uuid)') IS NOT NULL THEN
    EXECUTE 'SELECT to_jsonb(t) FROM public.till_check_totals($1) t' INTO v_totals USING v_session.id;
  END IF;

  RETURN jsonb_build_object(
    'orders', v_orders,
    'bill_request', v_bill,
    'members', v_members,
    'cart', public.b_cart_view(v_session.id, NULL),
    'payments', v_payments,
    'totals', v_totals,
    'currency', COALESCE((SELECT rs.currency FROM public.restaurant_settings rs WHERE rs.venue_id = v_session.venue_id), 'BAM'),
    'opened_via', v_session.opened_via
  );
END;
$$;

-- ------------------------------------------------- replaced: joining a table

/** What somebody who has just been let in sees at once: the table's cart and what is on the tab. */
CREATE FUNCTION public.b_join_snapshot(_session public.table_sessions, _client_id text) RETURNS jsonb
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'cart', public.b_cart_view(_session.id, _client_id),
    'tab', jsonb_build_object(
      'orders', (SELECT count(*) FROM public.orders o WHERE o.table_session_id = _session.id
                  AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')),
      'total_minor', COALESCE((SELECT sum(o.total_minor) FROM public.orders o WHERE o.table_session_id = _session.id
                  AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')), 0)));
$$;

/**
 * Ask to join the table's session. Rules as before (the host or anyone at the table lets the
 * newcomer in). New: an approved answer carries the table's cart and tab, so a late joiner
 * sees both at once; and a check a waiter opened has no host phone, so the first phone to
 * scan the table becomes it instead of waiting for an approval nobody can give.
 */
CREATE OR REPLACE FUNCTION public.guest_request_join(_table_number integer, _qr_token text, _client_id text, _guest_name text) RETURNS jsonb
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
    ) || CASE WHEN v_request.status = 'approved' THEN public.b_join_snapshot(v_session, _client_id) ELSE '{}'::jsonb END;
  END IF;

  -- A check the waiter opened, with no phone at it yet: this phone is the table's first.
  IF v_session.opened_via <> 'guest' AND v_session.host_client_id IS NULL AND v_session.blocked_at IS NULL
     AND nullif(_client_id, '') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.session_join_requests r
                      WHERE r.table_session_id = v_session.id AND r.status = 'approved') THEN
    PERFORM 1 FROM public.table_sessions WHERE id = v_session.id FOR UPDATE;
    UPDATE public.table_sessions
       SET host_client_id = _client_id, guest_name = COALESCE(guest_name, v_name), last_heartbeat_at = now()
     WHERE id = v_session.id AND host_client_id IS NULL
     RETURNING * INTO v_session;
    IF FOUND THEN
      INSERT INTO public.session_join_requests(table_session_id, guest_name, client_id, status, resolved_at, resolved_by_name)
      VALUES (v_session.id, v_name, _client_id, 'approved', now(), 'waiter')
      RETURNING * INTO v_request;
      RETURN jsonb_build_object(
        'status', 'approved', 'request_id', v_request.id,
        'session_id', v_session.id, 'session_token', v_session.token, 'guest_name', v_name
      ) || public.b_join_snapshot(v_session, _client_id);
    END IF;
    SELECT * INTO v_session FROM public.table_sessions WHERE table_id = v_table.id AND is_active = true
     ORDER BY opened_at DESC LIMIT 1;
  END IF;

  INSERT INTO public.session_join_requests(table_session_id, guest_name, client_id, status)
  VALUES (v_session.id, v_name, _client_id, 'pending')
  RETURNING * INTO v_request;

  RETURN jsonb_build_object('status', 'pending', 'request_id', v_request.id, 'session_id', v_session.id);
END;
$$;

/** Let a newcomer in, or not. As before; the answer also says who it was and what they now see. */
CREATE OR REPLACE FUNCTION public.guest_resolve_join_request(_session_id uuid, _session_token text, _request_id uuid, _status text, _resolved_by_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_request public.session_join_requests;
  v_session public.table_sessions;
BEGIN
  v_session := public.assert_guest_session(_session_id, _session_token);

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

  RETURN jsonb_build_object('status', v_request.status, 'request_id', v_request.id, 'guest_name', v_request.guest_name,
                            'cart_lines', (SELECT count(*) FROM public.session_cart_lines l WHERE l.check_id = v_session.id));
END;
$$;

/** Nobody answered: the newcomer is let in after the wait. As before; the answer carries the cart and tab. */
CREATE OR REPLACE FUNCTION public.guest_auto_approve_join_request(_table_number integer, _qr_token text, _session_id uuid, _request_id uuid, _client_id text) RETURNS jsonb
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
    v_request := NULL;
    SELECT * INTO v_request FROM public.session_join_requests
     WHERE id = _request_id AND table_session_id = _session_id AND client_id = _client_id;
    RETURN public.guest_get_join_request(_session_id, _request_id, _client_id)
           || CASE WHEN v_request.status = 'approved' THEN public.b_join_snapshot(v_session, _client_id) ELSE '{}'::jsonb END;
  END IF;

  UPDATE public.table_sessions
     SET auto_admitted_at = COALESCE(auto_admitted_at, now())
   WHERE id = v_session.id;

  RETURN jsonb_build_object(
    'status', 'approved',
    'session_id', v_session.id,
    'session_token', v_session.token,
    'guest_name', v_request.guest_name
  ) || public.b_join_snapshot(v_session, _client_id);
END;
$$;

-- ---------------------------------------------- replaced: taking a table

/** Make a table nobody has this waiter's. As before; the answer also names the check. */
CREATE OR REPLACE FUNCTION public.staff_take_table(_session_id uuid) RETURNS jsonb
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

  RETURN jsonb_build_object('taken', true, 'check_id', v_session.id, 'table_id', v_session.table_id);
END;
$$;

-- ------------------------------------------------------------------ grants

REVOKE ALL ON FUNCTION public.b_feature_on(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.b_feature_on(uuid, text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.b_client_tag(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.b_client_tag(uuid) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.b_cart_touch() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.b_cart_clear_on_close() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.b_stamp_cart_line() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.b_order_cart_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.b_order_cart_sweep() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.b_cart_input(public.session_cart_lines) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.b_cart_view(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.b_order_lines(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.b_cart_placed(uuid, uuid[], public.orders, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.b_join_snapshot(public.table_sessions, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.b_cart_input(public.session_cart_lines) TO service_role;
GRANT EXECUTE ON FUNCTION public.b_cart_view(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.b_order_lines(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.b_cart_placed(uuid, uuid[], public.orders, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.b_join_snapshot(public.table_sessions, text) TO service_role;

REVOKE ALL ON FUNCTION public.guest_cart_get(uuid, text, text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_cart_upsert_line(uuid, text, jsonb, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_cart_remove_line(uuid, text, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_cart_place(uuid, text, uuid, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.another_round(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_cart_get(uuid, text, text, text, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_cart_upsert_line(uuid, text, jsonb, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_cart_remove_line(uuid, text, uuid, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_cart_place(uuid, text, uuid, text, text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.another_round(uuid, uuid, text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.staff_cart_view(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_quick_keys(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_open_check(uuid, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_place_order(uuid, jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_cart_view(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_quick_keys(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_open_check(uuid, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_place_order(uuid, jsonb, text, text) TO authenticated, service_role;

-- The replaced functions keep their grants (CREATE OR REPLACE leaves them); stated again so
-- this file reads whole.
REVOKE ALL ON FUNCTION public.guest_get_tab(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_request_join(integer, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_resolve_join_request(uuid, text, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_auto_approve_join_request(integer, text, uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_take_table(uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_get_tab(uuid, text) TO anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.guest_request_join(integer, text, text, text) TO anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.guest_resolve_join_request(uuid, text, uuid, text, text) TO anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.guest_auto_approve_join_request(integer, text, uuid, uuid, text) TO anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.staff_take_table(uuid) TO authenticated, service_role;
