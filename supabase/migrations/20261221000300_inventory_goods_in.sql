-- Inventory, slice 3: goods in (primka).
--
-- A goods-in document records one delivery: the supplier, the supplier's document number and date, and a
-- line for each ingredient with the quantity and the net purchase price per unit and its VAT rate. It is
-- saved as a draft (a phone in a store room is interrupted), then posted: posting raises each ingredient's
-- stock and moves its weighted average cost.
--
--   new average = (stock x average + quantity x purchase cost) / (stock + quantity)
--   when stock is zero or negative the purchase cost IS the new average (nothing worth averaging with).
--
-- The purchase cost is the net price (a VAT payer takes the VAT back), or the price with VAT when the
-- restaurant says so in its inventory settings (outside the VAT system it pays the VAT for good).
--
-- A posted document is never edited and never deleted. A mistake is reversed by a counter-document (storno)
-- with a reason: it takes the same quantities out again and undoes their share of the average. The original
-- is marked reversed and stays in the list, with the storno next to it.
--
-- Stock records for the restaurant's own control; the accountant keeps the books.

CREATE TABLE public.goods_receipts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    supplier_id uuid REFERENCES public.inventory_suppliers(id) ON DELETE SET NULL,
    -- The supplier's own document (delivery note or invoice) number.
    document_number text CHECK (document_number IS NULL OR length(btrim(document_number)) BETWEEN 1 AND 60),
    document_date date NOT NULL,
    kind text NOT NULL DEFAULT 'receipt' CHECK (kind IN ('receipt', 'storno')),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'posted', 'reversed')),
    -- A storno points at what it reverses; the reversed document points back.
    reversal_of uuid REFERENCES public.goods_receipts(id),
    reversed_by uuid REFERENCES public.goods_receipts(id),
    reason text CHECK (reason IS NULL OR length(reason) <= 500),
    note text CHECK (note IS NULL OR length(note) <= 500),
    currency char(3) NOT NULL DEFAULT 'BAM',
    -- Totals in minor units, negative on a storno.
    net_minor bigint NOT NULL DEFAULT 0,
    vat_minor bigint NOT NULL DEFAULT 0,
    gross_minor bigint NOT NULL DEFAULT 0,
    -- What the average used when it was posted: net or gross (see inventory_settings.cost_basis).
    cost_basis text CHECK (cost_basis IS NULL OR cost_basis IN ('net', 'gross')),
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    posted_by uuid,
    posted_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT goods_receipts_storno_check CHECK ((kind = 'storno') = (reversal_of IS NOT NULL)),
    CONSTRAINT goods_receipts_posted_check CHECK ((status = 'draft') = (posted_at IS NULL))
);
CREATE INDEX idx_goods_receipts_venue_date ON public.goods_receipts (venue_id, document_date DESC, created_at DESC);
CREATE INDEX idx_goods_receipts_supplier ON public.goods_receipts (supplier_id);

CREATE TABLE public.goods_receipt_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_id uuid NOT NULL REFERENCES public.goods_receipts(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
    -- As typed on the delivery note, and in base units; negative on a storno.
    quantity numeric(18, 4) NOT NULL CHECK (quantity <> 0),
    unit text NOT NULL CHECK (unit IN ('g', 'kg', 'ml', 'l', 'piece')),
    quantity_base numeric(18, 4) NOT NULL,
    -- The net price per line unit (per kg for kg), minor units.
    unit_cost_minor numeric(20, 4) NOT NULL CHECK (unit_cost_minor >= 0),
    vat_rate_bp integer NOT NULL DEFAULT 1700 CHECK (vat_rate_bp BETWEEN 0 AND 10000),
    net_minor bigint NOT NULL,
    vat_minor bigint NOT NULL,
    gross_minor bigint NOT NULL,
    sort_order integer NOT NULL DEFAULT 0
);
CREATE INDEX idx_goods_receipt_lines_receipt ON public.goods_receipt_lines (receipt_id, sort_order);
CREATE INDEX idx_goods_receipt_lines_ingredient ON public.goods_receipt_lines (ingredient_id);

CREATE TRIGGER update_goods_receipts_updated_at BEFORE UPDATE ON public.goods_receipts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.goods_receipts
  FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('supplier_id', 'inventory_suppliers');
CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.goods_receipt_lines
  FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('ingredient_id', 'ingredients', 'receipt_id', 'goods_receipts');

/** A posted document is never edited: only the move to "reversed" (and its pointer) is allowed. */
CREATE FUNCTION public.inv_receipt_immutable() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_TABLE_NAME = 'goods_receipt_lines' THEN
    IF EXISTS (SELECT 1 FROM public.goods_receipts r WHERE r.id = COALESCE(NEW.receipt_id, OLD.receipt_id) AND r.status <> 'draft') THEN
      RAISE EXCEPTION 'A posted goods-in is never edited: reverse it and enter it again' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'draft' THEN
    RETURN NEW;
  END IF;
  IF OLD.status = 'posted' AND NEW.status = 'reversed' AND NEW.reversed_by IS NOT NULL
     AND to_jsonb(NEW) - 'status' - 'reversed_by' - 'updated_at' = to_jsonb(OLD) - 'status' - 'reversed_by' - 'updated_at' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A posted goods-in is never edited: reverse it and enter it again' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER aa_immutable BEFORE UPDATE ON public.goods_receipts
  FOR EACH ROW EXECUTE FUNCTION public.inv_receipt_immutable();
CREATE TRIGGER aa_immutable BEFORE INSERT OR UPDATE ON public.goods_receipt_lines
  FOR EACH ROW EXECUTE FUNCTION public.inv_receipt_immutable();

ALTER TABLE public.goods_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_receipt_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read goods in" ON public.goods_receipts FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
CREATE POLICY "Admins read goods in lines" ON public.goods_receipt_lines FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_admin(public.current_venue())));
REVOKE ALL ON TABLE public.goods_receipts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.goods_receipt_lines FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.goods_receipts TO authenticated;
GRANT SELECT ON TABLE public.goods_receipt_lines TO authenticated;
GRANT ALL ON TABLE public.goods_receipts TO service_role;
GRANT ALL ON TABLE public.goods_receipt_lines TO service_role;

-- ---------------------------------------------------------------- helpers

/**
 * What stock-changing code tells the rest of inventory after it moved some ingredients: a new average cost
 * changes dish costs, and (when the restaurant asks for it) a dish whose ingredient ran out or came back is
 * switched off or on. Slice 4 gives this its second half.
 */
CREATE FUNCTION public.inv_after_stock_change(_ingredients uuid[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM public.inv_recompute_for_ingredients(_ingredients);
END;
$$;

/** A goods-in document as the screens read it: its fields, supplier name and lines with ingredient names. */
CREATE FUNCTION public.inv_receipt_json(_receipt_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT to_jsonb(r) - 'created_by' - 'posted_by'
         || jsonb_build_object(
              'supplier_name', s.name,
              'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                          'id', l.id, 'ingredient_id', l.ingredient_id, 'ingredient_name', i.name, 'quantity', l.quantity, 'unit', l.unit,
                          'unit_cost_minor', l.unit_cost_minor, 'vat_rate_bp', l.vat_rate_bp,
                          'net_minor', l.net_minor, 'vat_minor', l.vat_minor, 'gross_minor', l.gross_minor) ORDER BY l.sort_order, l.id)
                        FROM public.goods_receipt_lines l JOIN public.ingredients i ON i.id = l.ingredient_id
                       WHERE l.receipt_id = r.id), '[]'::jsonb))
    FROM public.goods_receipts r LEFT JOIN public.inventory_suppliers s ON s.id = r.supplier_id
   WHERE r.id = _receipt_id;
$$;

-- -------------------------------------------------------------- admin RPCs

/**
 * Saves a goods-in DRAFT (a new one, or the lines and header of an existing draft).
 * _receipt: { id?, supplier_id?, document_number?, document_date (YYYY-MM-DD), note?,
 *             lines: [{ ingredient_id, quantity, unit, unit_cost_minor, vat_rate_bp? }] }
 * unit_cost_minor is the NET price per line unit; vat_rate_bp defaults to the restaurant's rate.
 * Totals are computed here: each line is rounded once, the document is the sum of its lines.
 */
CREATE FUNCTION public.admin_save_goods_receipt(_receipt jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_id uuid := nullif(_receipt ->> 'id', '')::uuid;
  v_row public.goods_receipts;
  v_date date := nullif(_receipt ->> 'document_date', '')::date;
  v_supplier uuid := nullif(_receipt ->> 'supplier_id', '')::uuid;
  v_default_vat integer := COALESCE((SELECT default_tax_rate_bp FROM public.restaurant_settings WHERE venue_id = v_venue), 1700);
  v_line jsonb;
  v_i integer := 0;
  v_ing public.ingredients;
  v_seen uuid[] := '{}';
  v_qty numeric;
  v_cost numeric;
  v_vat integer;
  v_net bigint;
  v_vat_amt bigint;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_save_goods_receipt', _idempotency_key, _receipt);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_date IS NULL OR v_date < date '2020-01-01' OR v_date > public.business_day() + 1 THEN
    RAISE EXCEPTION 'Enter the date on the supplier''s document' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _receipt -> 'lines' IS NULL OR jsonb_typeof(_receipt -> 'lines') <> 'array' OR jsonb_array_length(_receipt -> 'lines') > 200 THEN
    RAISE EXCEPTION 'A goods-in needs a list of lines (at most 200)' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_supplier IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.inventory_suppliers WHERE id = v_supplier AND venue_id = v_venue) THEN
    RAISE EXCEPTION 'Supplier not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.goods_receipts(venue_id, supplier_id, document_number, document_date, note, currency, created_by)
    VALUES (v_venue, v_supplier, nullif(left(btrim(COALESCE(_receipt ->> 'document_number', '')), 60), ''), v_date,
            nullif(left(btrim(COALESCE(_receipt ->> 'note', '')), 500), ''), public.till_currency(v_venue), auth.uid())
    RETURNING * INTO v_row;
  ELSE
    SELECT * INTO v_row FROM public.goods_receipts WHERE id = v_id AND venue_id = v_venue FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Goods-in not found' USING ERRCODE = 'no_data_found'; END IF;
    IF v_row.status <> 'draft' THEN
      RAISE EXCEPTION 'A posted goods-in is never edited: reverse it and enter it again' USING ERRCODE = 'check_violation';
    END IF;
    UPDATE public.goods_receipts
       SET supplier_id = v_supplier, document_number = nullif(left(btrim(COALESCE(_receipt ->> 'document_number', '')), 60), ''),
           document_date = v_date, note = nullif(left(btrim(COALESCE(_receipt ->> 'note', '')), 500), '')
     WHERE id = v_id RETURNING * INTO v_row;
    DELETE FROM public.goods_receipt_lines WHERE receipt_id = v_id;
  END IF;

  FOR v_line IN SELECT value FROM jsonb_array_elements(_receipt -> 'lines') LOOP
    v_i := v_i + 1;
    SELECT * INTO v_ing FROM public.ingredients i WHERE i.id = nullif(v_line ->> 'ingredient_id', '')::uuid AND i.venue_id = v_venue;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Line %: pick an ingredient from your list', v_i USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_ing.id = ANY (v_seen) THEN
      RAISE EXCEPTION '%: it is on this document twice, use one line', v_ing.name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_seen := v_seen || v_ing.id;
    v_qty := (v_line ->> 'quantity')::numeric;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION '%: the quantity must be more than zero', v_ing.name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_cost := COALESCE((v_line ->> 'unit_cost_minor')::numeric, -1);
    IF v_cost < 0 THEN
      RAISE EXCEPTION '%: enter the price', v_ing.name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_vat := COALESCE((v_line ->> 'vat_rate_bp')::integer, v_default_vat);
    IF v_vat < 0 OR v_vat > 10000 THEN
      RAISE EXCEPTION '%: the VAT rate must be between 0 and 100 %%', v_ing.name USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_net := public.inv_round_minor(v_qty * v_cost);
    v_vat_amt := public.inv_round_minor(v_net * v_vat / 10000.0);
    INSERT INTO public.goods_receipt_lines(receipt_id, venue_id, ingredient_id, quantity, unit, quantity_base, unit_cost_minor, vat_rate_bp,
                                           net_minor, vat_minor, gross_minor, sort_order)
    VALUES (v_row.id, v_venue, v_ing.id, v_qty, v_line ->> 'unit', public.inv_to_base(v_qty, v_line ->> 'unit', v_ing.unit), v_cost, v_vat,
            v_net, v_vat_amt, v_net + v_vat_amt, v_i);
  END LOOP;
  UPDATE public.goods_receipts r
     SET net_minor = COALESCE((SELECT sum(net_minor) FROM public.goods_receipt_lines WHERE receipt_id = r.id), 0),
         vat_minor = COALESCE((SELECT sum(vat_minor) FROM public.goods_receipt_lines WHERE receipt_id = r.id), 0),
         gross_minor = COALESCE((SELECT sum(gross_minor) FROM public.goods_receipt_lines WHERE receipt_id = r.id), 0)
   WHERE r.id = v_row.id;

  v_result := public.inv_receipt_json(v_row.id);
  RETURN public.idem_finish('admin_save_goods_receipt', _idempotency_key, v_result);
END;
$$;

/** Throws a draft away (a posted document cannot be deleted: reverse it). */
CREATE FUNCTION public.admin_delete_goods_receipt(_receipt_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_row public.goods_receipts;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_delete_goods_receipt', _idempotency_key, jsonb_build_object('id', _receipt_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_row FROM public.goods_receipts WHERE id = _receipt_id AND venue_id = v_venue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Goods-in not found' USING ERRCODE = 'no_data_found'; END IF;
  IF v_row.status <> 'draft' THEN
    RAISE EXCEPTION 'A posted goods-in cannot be deleted: reverse it' USING ERRCODE = 'check_violation';
  END IF;
  DELETE FROM public.goods_receipts WHERE id = _receipt_id;
  PERFORM public.write_audit('goods_in.deleted', 'goods_receipt', _receipt_id,
    jsonb_build_object('document_number', v_row.document_number, 'gross_minor', v_row.gross_minor), NULL, NULL, NULL, _idempotency_key);
  v_result := jsonb_build_object('id', _receipt_id, 'deleted', true);
  RETURN public.idem_finish('admin_delete_goods_receipt', _idempotency_key, v_result);
END;
$$;

/**
 * Posts a draft: raises the stock and moves the average cost of each ingredient. The document needs the
 * supplier's document number and at least one line, and the same document (same supplier, same number) is not
 * posted twice (reverse the first one if it was a mistake).
 */
CREATE FUNCTION public.admin_post_goods_receipt(_receipt_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_row public.goods_receipts;
  v_line public.goods_receipt_lines;
  v_ing public.ingredients;
  v_basis text := (public.inv_settings_of(v_venue)).cost_basis;
  v_cost_base numeric;
  v_new_avg numeric;
  v_touched uuid[] := '{}';
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_post_goods_receipt', _idempotency_key, jsonb_build_object('id', _receipt_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_row FROM public.goods_receipts WHERE id = _receipt_id AND venue_id = v_venue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Goods-in not found' USING ERRCODE = 'no_data_found'; END IF;
  IF v_row.status <> 'draft' THEN
    RAISE EXCEPTION 'This goods-in is already posted' USING ERRCODE = 'check_violation';
  END IF;
  IF v_row.document_number IS NULL THEN
    RAISE EXCEPTION 'Enter the supplier''s document number before posting' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.goods_receipt_lines WHERE receipt_id = _receipt_id) THEN
    RAISE EXCEPTION 'Add at least one ingredient before posting' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF EXISTS (SELECT 1 FROM public.goods_receipts o
              WHERE o.venue_id = v_venue AND o.id <> v_row.id AND o.kind = 'receipt' AND o.status = 'posted'
                AND o.supplier_id IS NOT DISTINCT FROM v_row.supplier_id
                AND lower(btrim(o.document_number)) = lower(btrim(v_row.document_number))) THEN
    RAISE EXCEPTION 'Document % from this supplier is already posted: reverse it first if it was a mistake', v_row.document_number
      USING ERRCODE = 'unique_violation';
  END IF;

  FOR v_line IN SELECT * FROM public.goods_receipt_lines WHERE receipt_id = _receipt_id ORDER BY ingredient_id LOOP
    SELECT * INTO v_ing FROM public.ingredients WHERE id = v_line.ingredient_id FOR UPDATE;
    -- The cost per BASE unit: the price per line unit (with VAT when that is what the restaurant pays) over what a line unit is.
    v_cost_base := v_line.unit_cost_minor * (1 + CASE WHEN v_basis = 'gross' THEN v_line.vat_rate_bp / 10000.0 ELSE 0 END)
                   / public.inv_unit_factor(v_line.unit);
    IF v_ing.on_hand_base <= 0 THEN
      v_new_avg := v_cost_base;
    ELSE
      v_new_avg := (v_ing.on_hand_base * v_ing.avg_cost_base + v_line.quantity_base * v_cost_base) / (v_ing.on_hand_base + v_line.quantity_base);
    END IF;
    UPDATE public.ingredients SET avg_cost_base = v_new_avg WHERE id = v_ing.id;
    PERFORM public.inv_move(v_ing.id, 'goods_in', v_line.quantity_base, v_cost_base, 'goods_receipt', v_row.id, NULL, NULL, v_row.document_number, NULL);
    v_touched := v_touched || v_ing.id;
  END LOOP;

  UPDATE public.goods_receipts SET status = 'posted', posted_at = now(), posted_by = auth.uid(), cost_basis = v_basis WHERE id = v_row.id;
  PERFORM public.inv_after_stock_change(v_touched);

  v_result := public.inv_receipt_json(v_row.id);
  PERFORM public.write_audit('goods_in.posted', 'goods_receipt', v_row.id, NULL,
    jsonb_build_object('document_number', v_row.document_number, 'document_date', v_row.document_date, 'supplier_id', v_row.supplier_id,
      'net_minor', v_row.net_minor, 'vat_minor', v_row.vat_minor, 'gross_minor', v_row.gross_minor, 'cost_basis', v_basis,
      'lines', (SELECT jsonb_agg(jsonb_build_object('ingredient_id', l.ingredient_id, 'quantity_base', l.quantity_base, 'unit_cost_minor', l.unit_cost_minor, 'unit', l.unit)
                                ORDER BY l.sort_order) FROM public.goods_receipt_lines l WHERE l.receipt_id = v_row.id)),
    NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_post_goods_receipt', _idempotency_key, v_result);
END;
$$;

/**
 * Reverses a posted goods-in with a counter-document (storno): the same lines with negative quantities, stock
 * taken out again, the average cost undone for their share. A reason is required. The original is marked
 * reversed; neither can be edited or reversed again.
 */
CREATE FUNCTION public.admin_reverse_goods_receipt(_receipt_id uuid, _reason text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.inv_admin_venue();
  v_replay jsonb;
  v_reason text := nullif(left(btrim(COALESCE(_reason, '')), 500), '');
  v_row public.goods_receipts;
  v_storno public.goods_receipts;
  v_line public.goods_receipt_lines;
  v_ing public.ingredients;
  v_cost_base numeric;
  v_new_on numeric;
  v_new_avg numeric;
  v_touched uuid[] := '{}';
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('admin_reverse_goods_receipt', _idempotency_key, jsonb_build_object('id', _receipt_id, 'reason', v_reason));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'Say why you are reversing it' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO v_row FROM public.goods_receipts WHERE id = _receipt_id AND venue_id = v_venue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Goods-in not found' USING ERRCODE = 'no_data_found'; END IF;
  IF v_row.status <> 'posted' OR v_row.kind <> 'receipt' THEN
    RAISE EXCEPTION 'Only a posted goods-in that has not been reversed can be reversed' USING ERRCODE = 'check_violation';
  END IF;

  -- Built as a draft (its lines go in), then posted: a posted document takes no new lines.
  INSERT INTO public.goods_receipts(venue_id, supplier_id, document_number, document_date, kind, status, reversal_of, reason, note,
                                    currency, net_minor, vat_minor, gross_minor, cost_basis, created_by)
  VALUES (v_venue, v_row.supplier_id, 'Storno ' || COALESCE(v_row.document_number, ''), public.business_day(), 'storno', 'draft', v_row.id,
          v_reason, NULL, v_row.currency, -v_row.net_minor, -v_row.vat_minor, -v_row.gross_minor, v_row.cost_basis, auth.uid())
  RETURNING * INTO v_storno;

  FOR v_line IN SELECT * FROM public.goods_receipt_lines WHERE receipt_id = _receipt_id ORDER BY ingredient_id LOOP
    INSERT INTO public.goods_receipt_lines(receipt_id, venue_id, ingredient_id, quantity, unit, quantity_base, unit_cost_minor, vat_rate_bp,
                                           net_minor, vat_minor, gross_minor, sort_order)
    VALUES (v_storno.id, v_venue, v_line.ingredient_id, -v_line.quantity, v_line.unit, -v_line.quantity_base, v_line.unit_cost_minor,
            v_line.vat_rate_bp, -v_line.net_minor, -v_line.vat_minor, -v_line.gross_minor, v_line.sort_order);
    SELECT * INTO v_ing FROM public.ingredients WHERE id = v_line.ingredient_id FOR UPDATE;
    v_cost_base := v_line.unit_cost_minor * (1 + CASE WHEN v_row.cost_basis = 'gross' THEN v_line.vat_rate_bp / 10000.0 ELSE 0 END)
                   / public.inv_unit_factor(v_line.unit);
    v_new_on := v_ing.on_hand_base - v_line.quantity_base;
    -- Take their share out of the average; with nothing left of it the average stays as it was.
    IF v_ing.on_hand_base > 0 AND v_new_on > 0 THEN
      v_new_avg := GREATEST((v_ing.on_hand_base * v_ing.avg_cost_base - v_line.quantity_base * v_cost_base) / v_new_on, 0);
      UPDATE public.ingredients SET avg_cost_base = v_new_avg WHERE id = v_ing.id;
    END IF;
    PERFORM public.inv_move(v_ing.id, 'goods_in_storno', -v_line.quantity_base, v_cost_base, 'goods_receipt', v_storno.id, NULL, v_reason,
                            'Storno of ' || COALESCE(v_row.document_number, 'goods-in'), NULL);
    v_touched := v_touched || v_ing.id;
  END LOOP;

  UPDATE public.goods_receipts SET status = 'posted', posted_at = now(), posted_by = auth.uid() WHERE id = v_storno.id;
  UPDATE public.goods_receipts SET status = 'reversed', reversed_by = v_storno.id WHERE id = v_row.id;
  PERFORM public.inv_after_stock_change(v_touched);

  v_result := jsonb_build_object('reversed', public.inv_receipt_json(v_row.id), 'storno', public.inv_receipt_json(v_storno.id));
  PERFORM public.write_audit('goods_in.reversed', 'goods_receipt', v_row.id,
    jsonb_build_object('status', 'posted', 'document_number', v_row.document_number, 'gross_minor', v_row.gross_minor),
    jsonb_build_object('status', 'reversed', 'storno_id', v_storno.id, 'gross_minor', v_storno.gross_minor), v_reason, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_reverse_goods_receipt', _idempotency_key, v_result);
END;
$$;

-- ------------------------------------------------------------- privileges

REVOKE ALL ON FUNCTION public.inv_receipt_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_after_stock_change(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inv_receipt_json(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inv_receipt_immutable() TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_after_stock_change(uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.inv_receipt_json(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.admin_save_goods_receipt(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_delete_goods_receipt(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_post_goods_receipt(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_reverse_goods_receipt(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_goods_receipt(jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_goods_receipt(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_post_goods_receipt(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_reverse_goods_receipt(uuid, text, text) TO authenticated, service_role;
