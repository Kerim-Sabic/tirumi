-- Phase 1, workstream E: till core, functions (docs/architecture/phase1.md 3E).
--
-- Every money action here: checks a permission (has_permission), takes an
-- idempotency key (idem_begin / idem_finish), writes inside tirumi.financial_ctx,
-- writes an audit row with a reason where one is required, and emits its event.
--
-- The ledger (payments, payment_allocations, check_adjustments) is the source
-- of truth. Orders keep their old per-order payment fields in step
-- (till_sync_orders), so every existing screen and report keeps working.
-- Orders paid before the ledger existed (or by the online-card callback) count
-- as "legacy paid": paid, settled by no payment row, with no allocations.

ALTER TABLE public.orders ADD COLUMN settled_by_payment uuid REFERENCES public.payments(id);

-- ------------------------------------------------------------ line state

/** Each line of a check: what is left to pay, net of voids and of what payments already cover. */
CREATE FUNCTION public.till_lines(_check_id uuid)
RETURNS TABLE(order_item_id uuid, order_id uuid, menu_item_id uuid, unit_minor bigint, quantity integer,
              voided integer, net_qty integer, allocated_qty numeric, net_minor bigint, eligible boolean,
              tax_rate_bp integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT oi.id, oi.order_id, oi.menu_item_id, oi.unit_price_minor, oi.quantity, oi.voided_quantity,
         oi.quantity - oi.voided_quantity,
         COALESCE((SELECT sum(CASE p.kind WHEN 'sale' THEN pa.quantity ELSE -pa.quantity END)
                     FROM public.payment_allocations pa JOIN public.payments p ON p.id = pa.payment_id
                    WHERE pa.order_item_id = oi.id AND p.status = 'recorded'), 0),
         oi.unit_price_minor * (oi.quantity - oi.voided_quantity),
         o.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled') AND o.released_to_kitchen_at IS NOT NULL,
         COALESCE(mi.tax_rate_bp, rs.default_tax_rate_bp, 1700)
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
    LEFT JOIN public.restaurant_settings rs ON rs.venue_id = o.venue_id
   WHERE o.table_session_id = _check_id;
$$;

/** gross, adjustments, paid (net of tips) and due of a check, in minor units. */
CREATE FUNCTION public.till_check_totals(_check_id uuid,
  OUT gross_minor bigint, OUT adjustments_minor bigint, OUT paid_minor bigint, OUT due_minor bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_ledger bigint;
  v_legacy bigint;
BEGIN
  SELECT COALESCE(sum(l.net_minor), 0) INTO gross_minor FROM public.till_lines(_check_id) l WHERE l.eligible;
  -- An order with no lines (written by an import or an old path) counts by its total, without the tip.
  gross_minor := gross_minor + COALESCE((
    SELECT sum(o.total_minor - public.to_minor(o.tip_amount)) FROM public.orders o
     WHERE o.table_session_id = _check_id
       AND o.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled') AND o.released_to_kitchen_at IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id = o.id)), 0);
  SELECT COALESCE(sum(a.amount_minor), 0) INTO adjustments_minor
    FROM public.check_adjustments a WHERE a.check_id = _check_id AND a.voided_at IS NULL;
  SELECT COALESCE(sum(CASE p.kind WHEN 'sale' THEN p.amount_minor - p.tip_minor ELSE -(p.amount_minor - p.tip_minor) END), 0)
    INTO v_ledger FROM public.payments p WHERE p.check_id = _check_id AND p.status = 'recorded';
  SELECT COALESCE(sum(o.total_minor - public.to_minor(o.tip_amount) - public.to_minor(o.refunded_amount)), 0)
    INTO v_legacy
    FROM public.orders o
   WHERE o.table_session_id = _check_id
     AND o.payment_status IN ('paid', 'partially_refunded', 'refunded')
     AND o.status <> 'cancelled'
     AND o.settled_by_payment IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.payment_allocations pa JOIN public.order_items oi ON oi.id = pa.order_item_id
                      WHERE oi.order_id = o.id);
  paid_minor := v_ledger + v_legacy;
  due_minor := GREATEST(gross_minor - adjustments_minor - paid_minor, 0);
END;
$$;

/**
 * Keep orders.payment_status in step with the ledger. An order is settled when
 * the whole check is (due 0) or when payments cover every one of its lines.
 * Orders settled by the ledger fall back to unpaid if a void uncovers them.
 */
CREATE FUNCTION public.till_sync_orders(_check_id uuid, _payment_id uuid DEFAULT NULL, _method text DEFAULT NULL)
RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_due bigint;
  o record;
  v_covered boolean;
  v_changed integer := 0;
  v_method text := CASE WHEN _method IN ('cash', 'pos_terminal', 'card_online') THEN _method
                        WHEN _method IS NULL THEN NULL ELSE 'pos_terminal' END;
BEGIN
  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  SELECT t.due_minor INTO v_due FROM public.till_check_totals(_check_id) t;

  FOR o IN
    SELECT ord.* FROM public.orders ord
     WHERE ord.table_session_id = _check_id
       AND ord.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled')
       AND ord.released_to_kitchen_at IS NOT NULL
       AND (ord.payment_status = 'unpaid' OR (ord.payment_status = 'paid' AND ord.settled_by_payment IS NOT NULL))
  LOOP
    -- Covered: the whole check is settled, or payments cover every line of this order
    -- (an order with no lines is covered only by settling the check).
    v_covered := v_due <= 0 OR (
      EXISTS (SELECT 1 FROM public.till_lines(_check_id) l WHERE l.order_id = o.id AND l.net_qty > 0)
      AND NOT EXISTS (SELECT 1 FROM public.till_lines(_check_id) l
                       WHERE l.order_id = o.id AND l.net_qty > 0 AND l.allocated_qty < l.net_qty));
    IF o.payment_status = 'unpaid' AND v_covered AND _payment_id IS NOT NULL THEN
      UPDATE public.orders
         SET payment_status = 'paid', payment_method = COALESCE(v_method, payment_method, 'cash'),
             paid_at = now(), paid_by = auth.uid(), settled_by_payment = _payment_id
       WHERE id = o.id;
      v_changed := v_changed + 1;
    ELSIF o.payment_status = 'paid' AND NOT v_covered THEN
      UPDATE public.orders
         SET payment_status = 'unpaid', paid_at = NULL, paid_by = NULL, settled_by_payment = NULL
       WHERE id = o.id;
      v_changed := v_changed + 1;
    END IF;
  END LOOP;
  RETURN v_changed;
END;
$$;

/** The PaymentView of one payment (phase1.md 2.4). */
CREATE FUNCTION public.till_payment_view(_payment_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'id', p.id, 'check_id', p.check_id, 'kind', p.kind, 'method', p.method,
    'amount_minor', p.amount_minor, 'tip_minor', p.tip_minor, 'currency', p.currency, 'status', p.status,
    'fiscal_receipt_number', p.fiscal_receipt_number, 'external_ref', p.external_ref,
    'recorded_by', p.recorded_by, 'created_at', p.created_at,
    'allocations', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                      'order_item_id', pa.order_item_id, 'quantity', pa.quantity, 'amount_minor', pa.amount_minor)
                      ORDER BY pa.order_item_id), '[]'::jsonb)
                      FROM public.payment_allocations pa WHERE pa.payment_id = p.id))
    FROM public.payments p WHERE p.id = _payment_id;
$$;

/** The open shift of a register, or NULL. */
CREATE FUNCTION public.till_open_shift(_venue uuid, _register text DEFAULT 'main') RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT id FROM public.shifts WHERE venue_id = _venue AND register_name = _register AND status = 'open' LIMIT 1;
$$;

CREATE FUNCTION public.till_currency(_venue uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT currency FROM public.restaurant_settings WHERE venue_id = _venue), 'BAM');
$$;

/** Lock a check, prove the caller works there, and make it the request's venue. */
CREATE FUNCTION public.till_enter_check(_check_id uuid, _permission text) RETURNS public.table_sessions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_session.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_session.venue_id);
  IF NOT public.has_permission(v_session.venue_id, _permission) THEN
    RAISE EXCEPTION 'You are not allowed to do this (%): ask a manager', _permission USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN v_session;
END;
$$;

CREATE FUNCTION public.till_require_reason(_reason text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
BEGIN
  IF nullif(btrim(coalesce(_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A reason is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN left(btrim(_reason), 500);
END;
$$;

-- ---------------------------------------------------------- check_view

/** One check in the CheckView shape (phase1.md 2.3), ledger-aware, net of voids. */
CREATE OR REPLACE FUNCTION public.check_view(_check_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_t record;
  v_orders jsonb;
  v_adjustments jsonb;
  v_payments jsonb;
BEGIN
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_session.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_t FROM public.till_check_totals(_check_id);

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', o.id, 'order_code', o.order_code, 'status', o.status, 'created_at', o.created_at,
           'payment_status', o.payment_status,
           'lines', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                       'id', oi.id, 'order_id', oi.order_id, 'check_id', o.table_session_id,
                       'menu_item_id', oi.menu_item_id, 'name', mi.name, 'name_bs', mi.name_bs, 'name_ar', mi.name_ar,
                       'quantity', oi.quantity, 'unit_price_minor', oi.unit_price_minor,
                       'line_total_minor', oi.unit_price_minor * (oi.quantity - oi.voided_quantity),
                       'modifiers', oi.modifiers, 'components', oi.components,
                       'station', oi.station, 'status', oi.status, 'notes', oi.notes,
                       'guest_label', oi.guest_label, 'added_via', oi.added_via,
                       'voided_quantity', oi.voided_quantity,
                       'paid_quantity', (SELECT l.allocated_qty FROM public.till_lines(_check_id) l WHERE l.order_item_id = oi.id))
                       ORDER BY oi.created_at, oi.id), '[]'::jsonb)
                       FROM public.order_items oi
                       LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
                      WHERE oi.order_id = o.id))
           ORDER BY o.created_at, o.id), '[]'::jsonb)
    INTO v_orders
    FROM public.orders o
   WHERE o.table_session_id = _check_id
     AND o.status NOT IN ('awaiting_payment', 'payment_failed');

  SELECT COALESCE(jsonb_agg(to_jsonb(a) - 'venue_id' - 'idempotency_key' ORDER BY a.created_at), '[]'::jsonb)
    INTO v_adjustments FROM public.check_adjustments a WHERE a.check_id = _check_id;
  SELECT COALESCE(jsonb_agg(public.till_payment_view(p.id) ORDER BY p.created_at), '[]'::jsonb)
    INTO v_payments FROM public.payments p WHERE p.check_id = _check_id;

  RETURN jsonb_build_object(
    'check_id', v_session.id, 'table_id', v_session.table_id,
    'table_number', (SELECT table_number FROM public.tables WHERE id = v_session.table_id),
    'guest_name', v_session.guest_name, 'opened_at', v_session.opened_at,
    'status', CASE WHEN NOT v_session.is_active THEN 'closed'
                   WHEN EXISTS (SELECT 1 FROM public.bill_requests b
                                 WHERE b.table_session_id = v_session.id AND b.status IN ('pending', 'acknowledged'))
                   THEN 'settling' ELSE 'open' END,
    'orders', v_orders, 'adjustments', v_adjustments, 'payments', v_payments,
    'gross_minor', v_t.gross_minor, 'adjustments_minor', v_t.adjustments_minor,
    'paid_minor', v_t.paid_minor, 'due_minor', v_t.due_minor,
    'currency', public.till_currency(v_session.venue_id));
END;
$$;

/** The open checks of the caller's restaurant, for the till's list. */
CREATE FUNCTION public.till_open_checks() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'Only staff can see the open checks' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'check_id', ts.id, 'table_id', ts.table_id, 'table_number', t.table_number,
             'guest_name', ts.guest_name, 'opened_at', ts.opened_at,
             'gross_minor', tot.gross_minor, 'paid_minor', tot.paid_minor + tot.adjustments_minor,
             'due_minor', tot.due_minor,
             'bill_requested', EXISTS (SELECT 1 FROM public.bill_requests b
                                        WHERE b.table_session_id = ts.id AND b.status IN ('pending', 'acknowledged')),
             'waiter', (SELECT w.display_name FROM public.waiters w WHERE w.id = ts.assigned_waiter_id))
             ORDER BY t.table_number), '[]'::jsonb)
      FROM public.table_sessions ts
      JOIN public.tables t ON t.id = ts.table_id
      CROSS JOIN LATERAL public.till_check_totals(ts.id) tot
     WHERE ts.venue_id = v_venue AND ts.is_active);
END;
$$;

-- ------------------------------------------------------------- payments

CREATE FUNCTION public.record_payment(
  _check_id uuid, _method text, _amount_minor bigint, _tip_minor bigint DEFAULT 0,
  _allocations jsonb DEFAULT NULL, _external_ref text DEFAULT NULL, _fiscal_receipt_number text DEFAULT NULL,
  _idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_replay jsonb;
  v_settings public.restaurant_settings;
  v_shift uuid;
  v_t record;
  v_tip bigint := COALESCE(_tip_minor, 0);
  v_net bigint;
  v_alloc jsonb;
  v_line record;
  v_qty numeric;
  v_sum bigint := 0;
  v_rows jsonb := '[]'::jsonb;
  v_id uuid;
  v_view jsonb;
  v_result jsonb;
  v_fiscal text := nullif(btrim(coalesce(_fiscal_receipt_number, '')), '');
BEGIN
  v_session := public.till_enter_check(_check_id, 'payment.record');
  v_replay := public.idem_begin('record_payment', _idempotency_key, jsonb_build_object(
    'check', _check_id, 'method', _method, 'amount', _amount_minor, 'tip', v_tip, 'allocations', _allocations,
    'ref', _external_ref, 'fiscal', v_fiscal));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  IF _method NOT IN ('cash', 'pos_terminal', 'bank_transfer', 'voucher', 'on_account') THEN
    RAISE EXCEPTION 'Payment method must be cash, card terminal, bank transfer, voucher or on account'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _amount_minor IS NULL OR _amount_minor <= 0 OR v_tip < 0 OR v_tip > _amount_minor THEN
    RAISE EXCEPTION 'The amount must be more than 0 and include the tip' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT v_session.is_active THEN
    RAISE EXCEPTION 'This check is already closed' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_settings FROM public.restaurant_settings WHERE venue_id = v_session.venue_id;
  -- FBiH and Brčko: the sale goes through the venue's certified fiscal device; its number is recorded here.
  IF COALESCE(v_settings.require_fiscal_number, false)
     AND COALESCE(v_settings.fiscal_jurisdiction, 'ba-fbih') IN ('ba-fbih', 'ba-brcko') AND v_fiscal IS NULL THEN
    RAISE EXCEPTION 'Type the receipt number from the fiscal device' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_shift := public.till_open_shift(v_session.venue_id);
  IF v_shift IS NULL AND public.feature_enabled(v_session.venue_id, 'till') THEN
    RAISE EXCEPTION 'Open a shift before taking payments' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_t FROM public.till_check_totals(_check_id);
  v_net := _amount_minor - v_tip;

  IF _allocations IS NOT NULL AND jsonb_typeof(_allocations) = 'array' AND jsonb_array_length(_allocations) > 0 THEN
    FOR v_alloc IN SELECT value FROM jsonb_array_elements(_allocations) LOOP
      SELECT * INTO v_line FROM public.till_lines(_check_id) l WHERE l.order_item_id = (v_alloc->>'order_item_id')::uuid;
      IF NOT FOUND OR NOT v_line.eligible THEN
        RAISE EXCEPTION 'A line is not on this check' USING ERRCODE = 'invalid_parameter_value';
      END IF;
      v_qty := round(COALESCE((v_alloc->>'quantity')::numeric, 0), 3);
      IF v_qty <= 0 OR v_qty > v_line.net_qty - v_line.allocated_qty THEN
        RAISE EXCEPTION 'That line has only % left to pay', v_line.net_qty - v_line.allocated_qty
          USING ERRCODE = 'check_violation';
      END IF;
      v_rows := v_rows || jsonb_build_object('id', v_line.order_item_id, 'qty', v_qty, 'amount', round(v_line.unit_minor * v_qty)::bigint);
      v_sum := v_sum + round(v_line.unit_minor * v_qty)::bigint;
    END LOOP;
    IF v_net <> v_sum THEN
      RAISE EXCEPTION 'The items come to %, but the payment (without tip) is %', public.from_minor(v_sum), public.from_minor(v_net)
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF v_net > v_t.due_minor THEN
    RAISE EXCEPTION 'The check owes only % — give the rest back as change', public.from_minor(v_t.due_minor)
      USING ERRCODE = 'check_violation';
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  INSERT INTO public.payments(venue_id, check_id, kind, method, amount_minor, tip_minor, currency, shift_id,
                              external_ref, fiscal_receipt_number, recorded_by, waiter_id, idempotency_key)
  VALUES (v_session.venue_id, _check_id, 'sale', _method, _amount_minor, v_tip, public.till_currency(v_session.venue_id), v_shift,
          nullif(btrim(coalesce(_external_ref, '')), ''), v_fiscal, auth.uid(), public.get_waiter_id(auth.uid()), _idempotency_key)
  RETURNING id INTO v_id;

  INSERT INTO public.payment_allocations(payment_id, order_item_id, quantity, amount_minor, venue_id)
  SELECT v_id, (r->>'id')::uuid, (r->>'qty')::numeric, (r->>'amount')::bigint, v_session.venue_id
    FROM jsonb_array_elements(v_rows) r;

  PERFORM public.till_sync_orders(_check_id, v_id, _method);
  v_view := public.till_payment_view(v_id);
  PERFORM public.emit_event('payment.recorded', 'payment', v_id, v_view, _idempotency_key);
  PERFORM public.write_audit('payment.recorded', 'payment', v_id, NULL,
    jsonb_build_object('check_id', _check_id, 'method', _method, 'amount_minor', _amount_minor, 'tip_minor', v_tip,
                       'allocations', jsonb_array_length(v_rows), 'fiscal_receipt_number', v_fiscal),
    NULL, NULL, _idempotency_key);

  SELECT * INTO v_t FROM public.till_check_totals(_check_id);
  v_result := jsonb_build_object('payment_id', v_id, 'payment', v_view, 'due_minor', v_t.due_minor, 'paid_minor', v_t.paid_minor);
  RETURN public.idem_finish('record_payment', _idempotency_key, v_result);
END;
$$;

CREATE FUNCTION public.void_payment(_payment_id uuid, _reason text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_p public.payments;
  v_replay jsonb;
  v_reason text := public.till_require_reason(_reason);
  v_t record;
  v_result jsonb;
BEGIN
  SELECT * INTO v_p FROM public.payments WHERE id = _payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM public.till_enter_check(v_p.check_id, 'payment.void');
  v_replay := public.idem_begin('void_payment', _idempotency_key, jsonb_build_object('payment', _payment_id, 'reason', v_reason));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  IF v_p.status = 'voided' THEN RAISE EXCEPTION 'This payment is already voided' USING ERRCODE = 'check_violation'; END IF;
  IF v_p.kind <> 'sale' THEN RAISE EXCEPTION 'Only a sale can be voided' USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM public.payments r WHERE r.refund_of = v_p.id AND r.status = 'recorded') THEN
    RAISE EXCEPTION 'This payment has a refund: it cannot be voided' USING ERRCODE = 'check_violation';
  END IF;
  IF v_p.shift_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.shifts s WHERE s.id = v_p.shift_id AND s.status = 'closed') THEN
    RAISE EXCEPTION 'The shift of this payment is closed: refund it instead' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  UPDATE public.payments SET status = 'voided', reason = v_reason WHERE id = _payment_id;
  PERFORM public.till_sync_orders(v_p.check_id);
  PERFORM public.emit_event('payment.voided', 'payment', _payment_id,
    jsonb_build_object('payment_id', _payment_id, 'reason', v_reason), _idempotency_key);
  PERFORM public.write_audit('payment.voided', 'payment', _payment_id,
    jsonb_build_object('status', 'recorded', 'amount_minor', v_p.amount_minor, 'method', v_p.method),
    jsonb_build_object('status', 'voided'), v_reason, NULL, _idempotency_key);
  SELECT * INTO v_t FROM public.till_check_totals(v_p.check_id);
  v_result := jsonb_build_object('payment_id', _payment_id, 'status', 'voided', 'due_minor', v_t.due_minor);
  RETURN public.idem_finish('void_payment', _idempotency_key, v_result);
END;
$$;

CREATE FUNCTION public.record_refund(_payment_id uuid, _amount_minor bigint, _allocations jsonb, _reason text,
                                     _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_p public.payments;
  v_replay jsonb;
  v_reason text := public.till_require_reason(_reason);
  v_refundable bigint;
  v_alloc jsonb;
  v_orig record;
  v_qty numeric;
  v_amt bigint;
  v_sum bigint := 0;
  v_rows jsonb := '[]'::jsonb;
  v_id uuid;
  v_view jsonb;
  v_result jsonb;
  r jsonb;
BEGIN
  SELECT * INTO v_p FROM public.payments WHERE id = _payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM public.till_enter_check(v_p.check_id, 'refund.record');
  v_replay := public.idem_begin('record_refund', _idempotency_key, jsonb_build_object(
    'payment', _payment_id, 'amount', _amount_minor, 'allocations', _allocations, 'reason', v_reason));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  IF v_p.kind <> 'sale' OR v_p.status <> 'recorded' THEN
    RAISE EXCEPTION 'Only a recorded sale can be refunded' USING ERRCODE = 'check_violation';
  END IF;
  v_refundable := v_p.amount_minor - v_p.tip_minor - COALESCE((SELECT sum(r2.amount_minor) FROM public.payments r2
                                                                WHERE r2.refund_of = v_p.id AND r2.status = 'recorded'), 0);
  IF _amount_minor IS NULL OR _amount_minor <= 0 OR _amount_minor > v_refundable THEN
    RAISE EXCEPTION 'A refund must be between 0 and %', public.from_minor(v_refundable) USING ERRCODE = 'check_violation';
  END IF;

  IF _allocations IS NOT NULL AND jsonb_typeof(_allocations) = 'array' AND jsonb_array_length(_allocations) > 0 THEN
    FOR v_alloc IN SELECT value FROM jsonb_array_elements(_allocations) LOOP
      SELECT pa.quantity, pa.amount_minor, oi.unit_price_minor AS unit, oi.order_id,
             COALESCE((SELECT sum(ra.quantity) FROM public.payment_allocations ra JOIN public.payments rp ON rp.id = ra.payment_id
                        WHERE rp.refund_of = v_p.id AND rp.status = 'recorded' AND ra.order_item_id = pa.order_item_id), 0) AS refunded
        INTO v_orig
        FROM public.payment_allocations pa JOIN public.order_items oi ON oi.id = pa.order_item_id
       WHERE pa.payment_id = v_p.id AND pa.order_item_id = (v_alloc->>'order_item_id')::uuid;
      IF NOT FOUND THEN RAISE EXCEPTION 'That line was not paid by this payment' USING ERRCODE = 'check_violation'; END IF;
      v_qty := round(COALESCE((v_alloc->>'quantity')::numeric, 0), 3);
      IF v_qty <= 0 OR v_qty > v_orig.quantity - v_orig.refunded THEN
        RAISE EXCEPTION 'Only % of that line can be refunded', v_orig.quantity - v_orig.refunded USING ERRCODE = 'check_violation';
      END IF;
      v_amt := round(v_orig.unit * v_qty)::bigint;
      v_rows := v_rows || jsonb_build_object('id', v_alloc->>'order_item_id', 'qty', v_qty, 'amount', v_amt, 'order_id', v_orig.order_id);
      v_sum := v_sum + v_amt;
    END LOOP;
    IF v_sum <> _amount_minor THEN
      RAISE EXCEPTION 'The items come to %, the refund is %', public.from_minor(v_sum), public.from_minor(_amount_minor)
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  INSERT INTO public.payments(venue_id, check_id, kind, method, amount_minor, currency, shift_id, refund_of,
                              recorded_by, waiter_id, reason, idempotency_key)
  VALUES (v_p.venue_id, v_p.check_id, 'refund', v_p.method, _amount_minor, v_p.currency,
          public.till_open_shift(v_p.venue_id), v_p.id, auth.uid(), public.get_waiter_id(auth.uid()), v_reason, _idempotency_key)
  RETURNING id INTO v_id;
  INSERT INTO public.payment_allocations(payment_id, order_item_id, quantity, amount_minor, venue_id)
  SELECT v_id, (x->>'id')::uuid, (x->>'qty')::numeric, (x->>'amount')::bigint, v_p.venue_id FROM jsonb_array_elements(v_rows) x;

  -- The order keeps its old refund fields in step, so the old reports agree.
  FOR r IN SELECT jsonb_build_object('order_id', x->>'order_id', 'amount', sum((x->>'amount')::bigint))
             FROM jsonb_array_elements(v_rows) x GROUP BY x->>'order_id' LOOP
    UPDATE public.orders
       SET refunded_amount = refunded_amount + public.from_minor((r->>'amount')::bigint),
           payment_status = CASE WHEN refunded_amount + public.from_minor((r->>'amount')::bigint) >= total - tip_amount
                                 THEN 'refunded' ELSE 'partially_refunded' END
     WHERE id = (r->>'order_id')::uuid AND payment_status IN ('paid', 'partially_refunded');
  END LOOP;

  v_view := public.till_payment_view(v_id);
  PERFORM public.emit_event('refund.recorded', 'payment', v_id, v_view, _idempotency_key);
  PERFORM public.write_audit('refund.recorded', 'payment', v_id, NULL,
    jsonb_build_object('refund_of', v_p.id, 'amount_minor', _amount_minor, 'method', v_p.method), v_reason, NULL, _idempotency_key);
  v_result := jsonb_build_object('payment_id', v_id, 'payment', v_view);
  RETURN public.idem_finish('record_refund', _idempotency_key, v_result);
END;
$$;

-- ---------------------------------------------------------------- voids

CREATE FUNCTION public.void_order_line(_order_item_id uuid, _quantity integer, _reason text, _idempotency_key text)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_item public.order_items;
  v_order public.orders;
  v_session public.table_sessions;
  v_replay jsonb;
  v_reason text := public.till_require_reason(_reason);
  v_line record;
  v_amount bigint;
  v_all_void boolean;
  v_result jsonb;
BEGIN
  SELECT * INTO v_item FROM public.order_items WHERE id = _order_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Line not found' USING ERRCODE = 'no_data_found'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = v_item.order_id;
  v_session := public.till_enter_check(v_order.table_session_id, 'line.void');
  v_replay := public.idem_begin('void_order_line', _idempotency_key, jsonb_build_object(
    'line', _order_item_id, 'quantity', _quantity, 'reason', v_reason));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  IF v_order.status = 'cancelled' THEN RAISE EXCEPTION 'This order is cancelled' USING ERRCODE = 'check_violation'; END IF;
  SELECT * INTO v_line FROM public.till_lines(v_order.table_session_id) l WHERE l.order_item_id = _order_item_id;
  IF _quantity IS NULL OR _quantity < 1 OR _quantity > v_line.net_qty THEN
    RAISE EXCEPTION 'You can void 1 to % of this line', v_line.net_qty USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _quantity > floor(v_line.net_qty - v_line.allocated_qty) THEN
    RAISE EXCEPTION 'That is already paid: refund it instead' USING ERRCODE = 'check_violation';
  END IF;
  -- Once the kitchen has it, a manager decides.
  IF (v_item.status <> 'pending' OR v_order.status IN ('preparing', 'ready', 'served'))
     AND NOT public.can_admin(v_session.venue_id) THEN
    RAISE EXCEPTION 'The kitchen has started this: a manager must void it' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_amount := v_item.unit_price_minor * _quantity;
  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  UPDATE public.order_items
     SET voided_quantity = voided_quantity + _quantity, voided_at = now(), voided_by = auth.uid(), void_reason = v_reason
   WHERE id = _order_item_id;
  UPDATE public.orders SET total = GREATEST(total - public.from_minor(v_amount), 0) WHERE id = v_order.id;

  SELECT NOT EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id = v_order.id AND oi.voided_quantity < oi.quantity)
    INTO v_all_void;
  IF v_all_void THEN
    UPDATE public.orders
       SET status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = 'Every line voided: ' || v_reason
     WHERE id = v_order.id;
    UPDATE public.order_ticket_events SET status = 'cancelled', updated_at = now()
     WHERE order_id = v_order.id AND status IN ('queued', 'exported');
  END IF;

  -- Workstream D's stock counter, when it exists.
  IF to_regprocedure('public.stock_restore(uuid,integer)') IS NOT NULL THEN
    EXECUTE 'SELECT public.stock_restore($1, $2)' USING _order_item_id, _quantity;
  END IF;

  PERFORM public.till_sync_orders(v_order.table_session_id);
  PERFORM public.emit_event('line.voided', 'order_item', _order_item_id, jsonb_build_object(
    'order_item_id', _order_item_id, 'order_id', v_order.id, 'check_id', v_order.table_session_id,
    'quantity', _quantity, 'amount_minor', v_amount, 'reason', v_reason, 'by', auth.uid(),
    'currency', public.till_currency(v_session.venue_id)), _idempotency_key);
  PERFORM public.write_audit('line.voided', 'order_item', _order_item_id,
    jsonb_build_object('quantity', v_item.quantity, 'voided_quantity', v_item.voided_quantity),
    jsonb_build_object('voided_quantity', v_item.voided_quantity + _quantity, 'amount_minor', v_amount,
                       'order_cancelled', v_all_void), v_reason, NULL, _idempotency_key);
  v_result := jsonb_build_object('order_item_id', _order_item_id, 'voided', _quantity, 'amount_minor', v_amount,
                                 'order_cancelled', v_all_void);
  RETURN public.idem_finish('void_order_line', _idempotency_key, v_result);
END;
$$;

-- ---------------------------------------------------------- adjustments

/**
 * The only writer of check_adjustments. Discounts and comps need
 * discount.apply; loyalty rewards and codes are applied by workstream C's
 * functions, which set tirumi.crm_ctx after validating the code or reward.
 */
CREATE FUNCTION public.apply_adjustment(_check_id uuid, _order_item_id uuid, _kind text, _value integer, _reason text,
                                        _source_ref uuid DEFAULT NULL, _idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_replay jsonb;
  v_reason text := public.till_require_reason(_reason);
  v_t record;
  v_line record;
  v_base bigint;
  v_room bigint;
  v_amount bigint;
  v_id uuid;
  v_crm boolean := COALESCE(current_setting('tirumi.crm_ctx', true), '') = 'on';
  v_result jsonb;
BEGIN
  IF _kind IN ('loyalty_reward', 'code') AND v_crm THEN
    SELECT * INTO v_session FROM public.table_sessions WHERE id = _check_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Check not found' USING ERRCODE = 'no_data_found'; END IF;
    PERFORM public.use_venue(v_session.venue_id);
  ELSE
    v_session := public.till_enter_check(_check_id, CASE WHEN _kind IN ('loyalty_reward', 'code') THEN 'order.take' ELSE 'discount.apply' END);
  END IF;
  v_replay := public.idem_begin('apply_adjustment', _idempotency_key, jsonb_build_object(
    'check', _check_id, 'line', _order_item_id, 'kind', _kind, 'value', _value, 'reason', v_reason, 'source', _source_ref));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  IF _kind NOT IN ('discount_percent', 'discount_amount', 'comp', 'loyalty_reward', 'code') THEN
    RAISE EXCEPTION 'Unknown adjustment' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO v_t FROM public.till_check_totals(_check_id);
  IF _order_item_id IS NOT NULL THEN
    SELECT * INTO v_line FROM public.till_lines(_check_id) l WHERE l.order_item_id = _order_item_id AND l.eligible;
    IF NOT FOUND THEN RAISE EXCEPTION 'That line is not on this check' USING ERRCODE = 'invalid_parameter_value'; END IF;
    v_base := v_line.net_minor - COALESCE((SELECT sum(a.amount_minor) FROM public.check_adjustments a
                                            WHERE a.order_item_id = _order_item_id AND a.voided_at IS NULL), 0);
  ELSE
    v_base := v_t.gross_minor - v_t.adjustments_minor;
  END IF;
  -- Never more off than is still owed: an adjustment cannot make a check negative.
  v_room := LEAST(v_base, v_t.gross_minor - v_t.adjustments_minor - v_t.paid_minor);
  v_amount := CASE _kind
    WHEN 'discount_percent' THEN round(v_base * LEAST(GREATEST(COALESCE(_value, 0), 0), 10000) / 10000.0)::bigint
    WHEN 'comp' THEN v_base
    ELSE GREATEST(COALESCE(_value, 0), 0)::bigint END;
  IF v_amount <= 0 THEN RAISE EXCEPTION 'Nothing to take off' USING ERRCODE = 'check_violation'; END IF;
  IF v_amount > v_room THEN
    RAISE EXCEPTION 'That is more than is still owed (%)', public.from_minor(GREATEST(v_room, 0)) USING ERRCODE = 'check_violation';
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  INSERT INTO public.check_adjustments(venue_id, check_id, order_item_id, kind, value, amount_minor, source_ref, reason,
                                       created_by, approved_by, idempotency_key)
  VALUES (v_session.venue_id, _check_id, _order_item_id, _kind, GREATEST(COALESCE(_value, 0), 0), v_amount, _source_ref, v_reason,
          auth.uid(), CASE WHEN public.can_admin(v_session.venue_id) THEN auth.uid() END, _idempotency_key)
  RETURNING id INTO v_id;
  PERFORM public.till_sync_orders(_check_id, NULL, NULL);
  PERFORM public.emit_event('adjustment.applied', 'adjustment', v_id, jsonb_build_object(
    'adjustment_id', v_id, 'check_id', _check_id, 'order_item_id', _order_item_id, 'kind', _kind,
    'amount_minor', v_amount, 'reason', v_reason, 'currency', public.till_currency(v_session.venue_id)), _idempotency_key);
  PERFORM public.write_audit('adjustment.applied', 'adjustment', v_id, NULL,
    jsonb_build_object('check_id', _check_id, 'order_item_id', _order_item_id, 'kind', _kind, 'value', _value,
                       'amount_minor', v_amount), v_reason, NULL, _idempotency_key);
  SELECT * INTO v_t FROM public.till_check_totals(_check_id);
  v_result := jsonb_build_object('adjustment_id', v_id, 'amount_minor', v_amount, 'due_minor', v_t.due_minor);
  RETURN public.idem_finish('apply_adjustment', _idempotency_key, v_result);
END;
$$;

CREATE FUNCTION public.void_adjustment(_adjustment_id uuid, _reason text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_a public.check_adjustments;
  v_replay jsonb;
  v_reason text := public.till_require_reason(_reason);
  v_result jsonb;
BEGIN
  SELECT * INTO v_a FROM public.check_adjustments WHERE id = _adjustment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Adjustment not found' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM public.till_enter_check(v_a.check_id, 'discount.apply');
  v_replay := public.idem_begin('void_adjustment', _idempotency_key, jsonb_build_object('adjustment', _adjustment_id, 'reason', v_reason));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_a.voided_at IS NOT NULL THEN RAISE EXCEPTION 'Already removed' USING ERRCODE = 'check_violation'; END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  UPDATE public.check_adjustments SET voided_at = now(), voided_by = auth.uid() WHERE id = _adjustment_id;
  PERFORM public.till_sync_orders(v_a.check_id);
  PERFORM public.emit_event('adjustment.voided', 'adjustment', _adjustment_id, jsonb_build_object(
    'adjustment_id', _adjustment_id, 'check_id', v_a.check_id, 'order_item_id', v_a.order_item_id, 'kind', v_a.kind,
    'amount_minor', v_a.amount_minor, 'reason', v_reason, 'currency', public.till_currency(v_a.venue_id)), _idempotency_key);
  PERFORM public.write_audit('adjustment.voided', 'adjustment', _adjustment_id,
    jsonb_build_object('amount_minor', v_a.amount_minor), jsonb_build_object('voided', true), v_reason, NULL, _idempotency_key);
  v_result := jsonb_build_object('adjustment_id', _adjustment_id, 'voided', true);
  RETURN public.idem_finish('void_adjustment', _idempotency_key, v_result);
END;
$$;

-- ---------------------------------------------------- transfer and merge

/**
 * Move rounds to another table. Lines cannot leave their order (the order
 * integrity trigger), so the selection must cover whole orders; nothing on
 * them may be paid yet.
 */
CREATE FUNCTION public.transfer_lines(_from_check uuid, _to_check uuid, _order_item_ids uuid[], _idempotency_key text)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_from public.table_sessions;
  v_to public.table_sessions;
  v_replay jsonb;
  v_orders uuid[];
  v_result jsonb;
BEGIN
  IF _from_check = _to_check THEN RAISE EXCEPTION 'Pick another table' USING ERRCODE = 'invalid_parameter_value'; END IF;
  v_from := public.till_enter_check(_from_check, 'check.transfer');
  v_to := public.till_enter_check(_to_check, 'check.transfer');
  v_replay := public.idem_begin('transfer_lines', _idempotency_key, jsonb_build_object(
    'from', _from_check, 'to', _to_check, 'lines', to_jsonb(_order_item_ids)));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_from.venue_id <> v_to.venue_id OR NOT v_to.is_active OR NOT v_from.is_active THEN
    RAISE EXCEPTION 'Both tables must be open, in the same restaurant' USING ERRCODE = 'check_violation';
  END IF;

  SELECT array_agg(DISTINCT oi.order_id) INTO v_orders
    FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
   WHERE oi.id = ANY(_order_item_ids) AND o.table_session_id = _from_check;
  IF v_orders IS NULL OR (SELECT count(*) FROM public.order_items WHERE id = ANY(_order_item_ids)) <> cardinality(_order_item_ids) THEN
    RAISE EXCEPTION 'Those lines are not on this table' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id = ANY(v_orders) AND NOT (oi.id = ANY(_order_item_ids))) THEN
    RAISE EXCEPTION 'Move whole rounds: pick every line of the round' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payment_allocations pa JOIN public.order_items oi ON oi.id = pa.order_item_id
              WHERE oi.order_id = ANY(v_orders))
     OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = ANY(v_orders) AND o.payment_status <> 'unpaid') THEN
    RAISE EXCEPTION 'Part of that is already paid: it stays on this table' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  UPDATE public.orders SET table_session_id = _to_check WHERE id = ANY(v_orders);
  UPDATE public.check_adjustments SET check_id = _to_check
   WHERE check_id = _from_check AND order_item_id = ANY(_order_item_ids);
  PERFORM public.write_audit('check.lines_transferred', 'table_session', _from_check,
    jsonb_build_object('check_id', _from_check), jsonb_build_object('check_id', _to_check, 'orders', to_jsonb(v_orders)),
    NULL, NULL, _idempotency_key);
  v_result := jsonb_build_object('moved_orders', cardinality(v_orders), 'to_check', _to_check);
  RETURN public.idem_finish('transfer_lines', _idempotency_key, v_result);
END;
$$;

/** Put a whole table onto another one and free it. Nothing may be paid on it yet. */
CREATE FUNCTION public.merge_checks(_from_check uuid, _to_check uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_from public.table_sessions;
  v_to public.table_sessions;
  v_replay jsonb;
  v_n integer;
  v_result jsonb;
BEGIN
  IF _from_check = _to_check THEN RAISE EXCEPTION 'Pick another table' USING ERRCODE = 'invalid_parameter_value'; END IF;
  v_from := public.till_enter_check(_from_check, 'check.transfer');
  v_to := public.till_enter_check(_to_check, 'check.transfer');
  v_replay := public.idem_begin('merge_checks', _idempotency_key, jsonb_build_object('from', _from_check, 'to', _to_check));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_from.venue_id <> v_to.venue_id OR NOT v_to.is_active OR NOT v_from.is_active THEN
    RAISE EXCEPTION 'Both tables must be open, in the same restaurant' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payments p WHERE p.check_id = _from_check AND p.status = 'recorded')
     OR EXISTS (SELECT 1 FROM public.orders o WHERE o.table_session_id = _from_check
                 AND o.payment_status NOT IN ('unpaid') AND o.status <> 'cancelled') THEN
    RAISE EXCEPTION 'Something on that table is already paid: settle it on its own' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  UPDATE public.orders SET table_session_id = _to_check WHERE table_session_id = _from_check;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE public.check_adjustments SET check_id = _to_check WHERE check_id = _from_check;
  UPDATE public.table_sessions SET is_active = false, closed_at = now() WHERE id = _from_check;
  UPDATE public.waiter_calls SET status = 'resolved', resolved_at = now(), resolved_by = auth.uid()
   WHERE table_session_id = _from_check AND status <> 'resolved';
  UPDATE public.bill_requests SET status = 'resolved', resolved_at = now(), resolved_by = auth.uid()
   WHERE table_session_id = _from_check AND status <> 'resolved';
  PERFORM public.write_audit('check.merged', 'table_session', _from_check,
    jsonb_build_object('is_active', true), jsonb_build_object('merged_into', _to_check, 'orders', v_n), NULL, NULL, _idempotency_key);
  v_result := jsonb_build_object('merged_into', _to_check, 'moved_orders', v_n);
  RETURN public.idem_finish('merge_checks', _idempotency_key, v_result);
END;
$$;

-- -------------------------------------------------------- shifts, cash

CREATE FUNCTION public.open_shift(_register_name text DEFAULT 'main', _opening_float_minor bigint DEFAULT 0,
                                  _idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_replay jsonb;
  v_id uuid;
  v_register text := COALESCE(nullif(btrim(_register_name), ''), 'main');
  v_result jsonb;
BEGIN
  IF NOT public.has_permission(v_venue, 'shift.manage') THEN
    RAISE EXCEPTION 'You are not allowed to open a shift: ask a manager' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  v_replay := public.idem_begin('open_shift', _idempotency_key, jsonb_build_object('register', v_register, 'float', _opening_float_minor));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF public.till_open_shift(v_venue, v_register) IS NOT NULL THEN
    RAISE EXCEPTION 'A shift is already open on this register' USING ERRCODE = 'check_violation';
  END IF;
  IF COALESCE(_opening_float_minor, 0) < 0 THEN RAISE EXCEPTION 'The float cannot be negative' USING ERRCODE = 'invalid_parameter_value'; END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  INSERT INTO public.shifts(venue_id, register_name, opened_by, opening_float_minor, idempotency_key)
  VALUES (v_venue, v_register, auth.uid(), COALESCE(_opening_float_minor, 0), _idempotency_key)
  RETURNING id INTO v_id;
  PERFORM public.emit_event('shift.opened', 'shift', v_id, jsonb_build_object(
    'shift_id', v_id, 'opening_float_minor', COALESCE(_opening_float_minor, 0), 'currency', public.till_currency(v_venue)), _idempotency_key);
  PERFORM public.write_audit('shift.opened', 'shift', v_id, NULL,
    jsonb_build_object('register', v_register, 'opening_float_minor', COALESCE(_opening_float_minor, 0)), NULL, NULL, _idempotency_key);
  v_result := jsonb_build_object('shift_id', v_id);
  RETURN public.idem_finish('open_shift', _idempotency_key, v_result);
END;
$$;

CREATE FUNCTION public.move_cash(_shift_id uuid, _kind text, _amount_minor bigint, _reason text, _idempotency_key text)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_shift public.shifts;
  v_replay jsonb;
  v_reason text := public.till_require_reason(_reason);
  v_id uuid;
  v_result jsonb;
BEGIN
  SELECT * INTO v_shift FROM public.shifts WHERE id = _shift_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Shift not found' USING ERRCODE = 'no_data_found'; END IF;
  IF NOT public.has_permission(v_shift.venue_id, 'cash.move') THEN
    RAISE EXCEPTION 'You are not allowed to move cash: ask a manager' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_shift.venue_id);
  v_replay := public.idem_begin('move_cash', _idempotency_key, jsonb_build_object(
    'shift', _shift_id, 'kind', _kind, 'amount', _amount_minor, 'reason', v_reason));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_shift.status <> 'open' THEN RAISE EXCEPTION 'That shift is closed' USING ERRCODE = 'check_violation'; END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  INSERT INTO public.cash_movements(shift_id, venue_id, kind, amount_minor, reason, by_user, idempotency_key)
  VALUES (_shift_id, v_shift.venue_id, _kind, _amount_minor, v_reason, auth.uid(), _idempotency_key)
  RETURNING id INTO v_id;
  PERFORM public.write_audit('cash.moved', 'shift', _shift_id, NULL,
    jsonb_build_object('kind', _kind, 'amount_minor', _amount_minor), v_reason, NULL, _idempotency_key);
  v_result := jsonb_build_object('cash_movement_id', v_id);
  RETURN public.idem_finish('move_cash', _idempotency_key, v_result);
END;
$$;

/**
 * The totals the X and Z reports print, for a shift or a business day:
 * sales net of voids, by VAT rate; discounts; payments by method (the ledger,
 * plus orders paid the old way for a day); refunds; tips; cash.
 */
CREATE FUNCTION public.till_totals(_venue uuid, _from timestamptz, _to timestamptz, _shift_id uuid DEFAULT NULL)
RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_sales jsonb;
  v_vat jsonb;
  v_methods jsonb;
  v_legacy jsonb;
  v_refunds bigint;
  v_tips bigint;
  v_cash_tips bigint;
  v_voids jsonb;
  v_disc jsonb;
  v_cash_in bigint;
  v_moves jsonb;
  v_float bigint := 0;
  v_waiters jsonb;
BEGIN
  WITH lines AS (
    SELECT oi.unit_price_minor * (oi.quantity - oi.voided_quantity) AS amount,
           COALESCE(mi.tax_rate_bp, rs.default_tax_rate_bp, 1700) AS rate, o.id AS order_id, o.table_session_id
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
      LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
      LEFT JOIN public.restaurant_settings rs ON rs.venue_id = o.venue_id
     WHERE o.venue_id = _venue AND o.created_at >= _from AND o.created_at < _to
       AND o.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled') AND o.released_to_kitchen_at IS NOT NULL
  )
  SELECT jsonb_build_object('gross_minor', COALESCE(sum(amount), 0), 'orders', count(DISTINCT order_id),
                            'checks', count(DISTINCT table_session_id)),
         COALESCE((SELECT jsonb_agg(jsonb_build_object('rate_bp', g.rate, 'gross_minor', g.gross,
                     'net_minor', round(g.gross * 10000.0 / (10000 + g.rate))::bigint,
                     'vat_minor', g.gross - round(g.gross * 10000.0 / (10000 + g.rate))::bigint) ORDER BY g.rate)
                     FROM (SELECT rate, sum(amount) AS gross FROM lines GROUP BY rate) g), '[]'::jsonb)
    INTO v_sales, v_vat FROM lines;

  SELECT jsonb_build_object('count', count(*), 'amount_minor', COALESCE(sum(oi.unit_price_minor * oi.voided_quantity), 0))
    INTO v_voids
    FROM public.order_items oi
   WHERE oi.venue_id = _venue AND oi.voided_at >= _from AND oi.voided_at < _to AND oi.voided_quantity > 0;

  SELECT jsonb_build_object('count', count(*), 'amount_minor', COALESCE(sum(a.amount_minor), 0))
    INTO v_disc
    FROM public.check_adjustments a
   WHERE a.venue_id = _venue AND a.created_at >= _from AND a.created_at < _to AND a.voided_at IS NULL;
  v_disc := v_disc || jsonb_build_object('by_kind', COALESCE((SELECT jsonb_object_agg(x.kind, x.s) FROM (
              SELECT a.kind, sum(a.amount_minor) AS s FROM public.check_adjustments a
               WHERE a.venue_id = _venue AND a.created_at >= _from AND a.created_at < _to AND a.voided_at IS NULL
               GROUP BY a.kind) x), '{}'::jsonb));

  -- The ledger: a shift's own payments, or the day's.
  SELECT COALESCE(jsonb_object_agg(method, net), '{}'::jsonb) INTO v_methods FROM (
    SELECT p.method, sum(CASE p.kind WHEN 'sale' THEN p.amount_minor - p.tip_minor ELSE -p.amount_minor END) AS net
      FROM public.payments p
     WHERE p.venue_id = _venue AND p.status = 'recorded'
       AND (CASE WHEN _shift_id IS NOT NULL THEN p.shift_id = _shift_id ELSE p.created_at >= _from AND p.created_at < _to END)
     GROUP BY p.method) m;
  SELECT COALESCE(sum(p.amount_minor) FILTER (WHERE p.kind = 'refund'), 0),
         COALESCE(sum(p.tip_minor) FILTER (WHERE p.kind = 'sale'), 0),
         COALESCE(sum(p.tip_minor) FILTER (WHERE p.kind = 'sale' AND p.method = 'cash'), 0)
    INTO v_refunds, v_tips, v_cash_tips
    FROM public.payments p
   WHERE p.venue_id = _venue AND p.status = 'recorded'
     AND (CASE WHEN _shift_id IS NOT NULL THEN p.shift_id = _shift_id ELSE p.created_at >= _from AND p.created_at < _to END);

  -- A day also counts orders paid the old way (before the ledger, or by the online-card callback).
  IF _shift_id IS NULL THEN
    SELECT COALESCE(jsonb_object_agg(method, net), '{}'::jsonb) INTO v_legacy FROM (
      SELECT COALESCE(o.payment_method, 'cash') AS method,
             sum(o.total_minor - public.to_minor(o.tip_amount) - public.to_minor(o.refunded_amount)) AS net
        FROM public.orders o
       WHERE o.venue_id = _venue AND o.paid_at >= _from AND o.paid_at < _to
         AND o.payment_status IN ('paid', 'partially_refunded', 'refunded') AND o.status <> 'cancelled'
         AND o.settled_by_payment IS NULL
         AND NOT EXISTS (SELECT 1 FROM public.payment_allocations pa JOIN public.order_items oi ON oi.id = pa.order_item_id
                          WHERE oi.order_id = o.id)
       GROUP BY 1) l;
    SELECT COALESCE(jsonb_object_agg(k, COALESCE((v_methods ->> k)::bigint, 0) + COALESCE((v_legacy ->> k)::bigint, 0)), '{}'::jsonb)
      INTO v_methods
      FROM (SELECT jsonb_object_keys(v_methods) AS k UNION SELECT jsonb_object_keys(v_legacy)) keys;
  END IF;

  IF _shift_id IS NOT NULL THEN
    SELECT opening_float_minor INTO v_float FROM public.shifts WHERE id = _shift_id;
    SELECT jsonb_build_object(
             'pay_in', COALESCE(sum(amount_minor) FILTER (WHERE kind = 'pay_in'), 0),
             'pay_out', COALESCE(sum(amount_minor) FILTER (WHERE kind = 'pay_out'), 0),
             'drop', COALESCE(sum(amount_minor) FILTER (WHERE kind = 'drop'), 0))
      INTO v_moves FROM public.cash_movements WHERE shift_id = _shift_id;
  ELSE
    v_moves := jsonb_build_object('pay_in', 0, 'pay_out', 0, 'drop', 0);
  END IF;
  v_cash_in := v_float + COALESCE((v_methods ->> 'cash')::bigint, 0) + v_cash_tips
             + (v_moves ->> 'pay_in')::bigint - (v_moves ->> 'pay_out')::bigint - (v_moves ->> 'drop')::bigint;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('waiter', COALESCE(w.display_name, 'Manager'), 'payments_minor', x.net, 'count', x.n)
                            ORDER BY x.net DESC), '[]'::jsonb)
    INTO v_waiters
    FROM (SELECT p.waiter_id, sum(p.amount_minor - p.tip_minor) AS net, count(*) AS n
            FROM public.payments p
           WHERE p.venue_id = _venue AND p.status = 'recorded' AND p.kind = 'sale'
             AND (CASE WHEN _shift_id IS NOT NULL THEN p.shift_id = _shift_id ELSE p.created_at >= _from AND p.created_at < _to END)
           GROUP BY p.waiter_id) x
    LEFT JOIN public.waiters w ON w.id = x.waiter_id;

  RETURN jsonb_build_object(
    'from', _from, 'to', _to, 'currency', public.till_currency(_venue),
    'sales', v_sales, 'vat', v_vat, 'voids', v_voids, 'discounts', v_disc,
    'net_sales_minor', (v_sales ->> 'gross_minor')::bigint - (v_disc ->> 'amount_minor')::bigint,
    'payments', v_methods, 'refunds_minor', v_refunds, 'tips_minor', v_tips,
    'cash', jsonb_build_object('opening_float_minor', v_float, 'movements', v_moves, 'cash_tips_minor', v_cash_tips,
                               'expected_minor', v_cash_in),
    'waiters', v_waiters);
END;
$$;

/** The X report: a shift's totals so far. Prints nothing fiscal. */
CREATE FUNCTION public.x_report(_shift_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_shift public.shifts;
BEGIN
  SELECT * INTO v_shift FROM public.shifts WHERE id = _shift_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Shift not found' USING ERRCODE = 'no_data_found'; END IF;
  IF NOT (public.has_permission(v_shift.venue_id, 'report.view') OR public.has_permission(v_shift.venue_id, 'shift.manage')) THEN
    RAISE EXCEPTION 'You are not allowed to see reports: ask a manager' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN public.till_totals(v_shift.venue_id, v_shift.opened_at, COALESCE(v_shift.closed_at, now()), _shift_id)
         || jsonb_build_object('kind', 'X', 'shift_id', v_shift.id, 'register', v_shift.register_name,
                               'opened_at', v_shift.opened_at, 'closed_at', v_shift.closed_at, 'status', v_shift.status,
                               'counted_cash_minor', v_shift.counted_cash_minor, 'difference_minor', v_shift.difference_minor);
END;
$$;

CREATE FUNCTION public.close_shift_v2(_shift_id uuid, _counted_cash_minor bigint, _note text DEFAULT NULL,
                                      _idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_shift public.shifts;
  v_replay jsonb;
  v_totals jsonb;
  v_expected bigint;
  v_result jsonb;
BEGIN
  SELECT * INTO v_shift FROM public.shifts WHERE id = _shift_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Shift not found' USING ERRCODE = 'no_data_found'; END IF;
  IF NOT public.has_permission(v_shift.venue_id, 'shift.manage') THEN
    RAISE EXCEPTION 'You are not allowed to close a shift: ask a manager' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_shift.venue_id);
  v_replay := public.idem_begin('close_shift', _idempotency_key, jsonb_build_object('shift', _shift_id, 'counted', _counted_cash_minor));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_shift.status <> 'open' THEN RAISE EXCEPTION 'That shift is already closed' USING ERRCODE = 'check_violation'; END IF;
  IF _counted_cash_minor IS NULL OR _counted_cash_minor < 0 THEN
    RAISE EXCEPTION 'Count the cash in the drawer' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_totals := public.till_totals(v_shift.venue_id, v_shift.opened_at, now(), _shift_id);
  v_expected := (v_totals #>> '{cash,expected_minor}')::bigint;
  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  UPDATE public.shifts
     SET status = 'closed', closed_at = now(), closed_by = auth.uid(), expected_cash_minor = v_expected,
         counted_cash_minor = _counted_cash_minor, difference_minor = _counted_cash_minor - v_expected,
         close_note = nullif(btrim(coalesce(_note, '')), '')
   WHERE id = _shift_id;
  PERFORM public.emit_event('shift.closed', 'shift', _shift_id, jsonb_build_object(
    'shift_id', _shift_id, 'expected_cash_minor', v_expected, 'counted_cash_minor', _counted_cash_minor,
    'currency', public.till_currency(v_shift.venue_id)), _idempotency_key);
  PERFORM public.write_audit('shift.closed', 'shift', _shift_id, NULL, jsonb_build_object(
    'expected_cash_minor', v_expected, 'counted_cash_minor', _counted_cash_minor,
    'difference_minor', _counted_cash_minor - v_expected), _note, NULL, _idempotency_key);
  v_result := jsonb_build_object('shift_id', _shift_id, 'expected_cash_minor', v_expected,
                                 'counted_cash_minor', _counted_cash_minor, 'difference_minor', _counted_cash_minor - v_expected);
  RETURN public.idem_finish('close_shift', _idempotency_key, v_result);
END;
$$;

/**
 * Close the business day: a Z report with a gap-free number per restaurant.
 * Called "Dnevni izvještaj (tirumi)"; it is not a fiscal report: in FBiH the
 * fiscal daily report comes from the venue's certified device.
 */
CREATE FUNCTION public.close_day(_day date DEFAULT NULL, _idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_day date := COALESCE(_day, public.business_day());
  v_replay jsonb;
  v_from timestamptz;
  v_to timestamptz;
  v_number integer;
  v_totals jsonb;
  v_shifts uuid[];
  v_id uuid;
  v_result jsonb;
BEGIN
  IF NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager can close the day' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  v_replay := public.idem_begin('close_day', _idempotency_key, jsonb_build_object('day', v_day));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF EXISTS (SELECT 1 FROM public.shifts WHERE venue_id = v_venue AND status = 'open') THEN
    RAISE EXCEPTION 'Close every open shift first' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.z_reports WHERE venue_id = v_venue AND business_day = v_day) THEN
    RAISE EXCEPTION 'This day is already closed' USING ERRCODE = 'check_violation';
  END IF;

  SELECT starts_at, ends_at INTO v_from, v_to FROM public.business_day_range(v_day);
  -- Gap-free numbering, even with two managers closing at once.
  PERFORM pg_advisory_xact_lock(hashtext('tirumi.z.' || v_venue::text));
  SELECT COALESCE(max(z_number), 0) + 1 INTO v_number FROM public.z_reports WHERE venue_id = v_venue;
  SELECT COALESCE(array_agg(id ORDER BY opened_at), '{}') INTO v_shifts
    FROM public.shifts WHERE venue_id = v_venue AND opened_at >= v_from AND opened_at < v_to;
  v_totals := public.till_totals(v_venue, v_from, v_to, NULL)
              || jsonb_build_object('title', 'Dnevni izvještaj (tirumi)', 'business_day', v_day, 'z_number', v_number,
                                    'shifts', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                                                 'shift_id', s.id, 'register', s.register_name,
                                                 'expected_cash_minor', s.expected_cash_minor, 'counted_cash_minor', s.counted_cash_minor,
                                                 'difference_minor', s.difference_minor) ORDER BY s.opened_at), '[]'::jsonb)
                                                 FROM public.shifts s WHERE s.id = ANY(v_shifts)));

  PERFORM set_config('tirumi.financial_ctx', 'on', true);
  INSERT INTO public.z_reports(venue_id, business_day, z_number, shift_ids, totals, created_by)
  VALUES (v_venue, v_day, v_number, v_shifts, v_totals, auth.uid())
  RETURNING id INTO v_id;
  PERFORM public.emit_event('day.closed', 'z_report', v_id, jsonb_build_object(
    'business_day', v_day, 'z_number', v_number, 'totals', v_totals), _idempotency_key);
  PERFORM public.write_audit('day.closed', 'z_report', v_id, NULL,
    jsonb_build_object('business_day', v_day, 'z_number', v_number,
                       'net_sales_minor', v_totals ->> 'net_sales_minor'), NULL, NULL, _idempotency_key);
  v_result := jsonb_build_object('z_report_id', v_id, 'z_number', v_number, 'business_day', v_day, 'totals', v_totals);
  RETURN public.idem_finish('close_day', _idempotency_key, v_result);
END;
$$;

/**
 * For the accountant: semicolon-separated, decimal comma (what Excel opens in
 * bs/hr/sr locales). 'csv_daily': one row per closed day (Z). 'csv_lines':
 * every sold line in the period.
 */
CREATE FUNCTION public.accounting_export(_from date, _to date, _format text DEFAULT 'csv_daily') RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
  v_out text;
  v_from timestamptz;
  v_to timestamptz;
BEGIN
  IF NOT public.has_permission(v_venue, 'report.view') THEN
    RAISE EXCEPTION 'You are not allowed to export reports: ask a manager' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _from IS NULL OR _to IS NULL OR _to < _from OR _to - _from > 366 THEN
    RAISE EXCEPTION 'Pick a period of at most a year' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF _format = 'csv_daily' THEN
    SELECT 'date;z_number;currency;gross;discounts;net_sales;vat;cash;card_terminal;bank_transfer;voucher;on_account;card_online;refunds;tips' || E'\n'
           || COALESCE(string_agg(concat_ws(';',
                z.business_day::text, z.z_number::text, z.totals ->> 'currency',
                replace(public.from_minor((z.totals #>> '{sales,gross_minor}')::bigint)::text, '.', ','),
                replace(public.from_minor((z.totals #>> '{discounts,amount_minor}')::bigint)::text, '.', ','),
                replace(public.from_minor((z.totals ->> 'net_sales_minor')::bigint)::text, '.', ','),
                replace(public.from_minor((SELECT COALESCE(sum((v ->> 'vat_minor')::bigint), 0)::bigint FROM jsonb_array_elements(z.totals -> 'vat') v))::text, '.', ','),
                replace(public.from_minor(COALESCE((z.totals #>> '{payments,cash}')::bigint, 0))::text, '.', ','),
                replace(public.from_minor(COALESCE((z.totals #>> '{payments,pos_terminal}')::bigint, 0))::text, '.', ','),
                replace(public.from_minor(COALESCE((z.totals #>> '{payments,bank_transfer}')::bigint, 0))::text, '.', ','),
                replace(public.from_minor(COALESCE((z.totals #>> '{payments,voucher}')::bigint, 0))::text, '.', ','),
                replace(public.from_minor(COALESCE((z.totals #>> '{payments,on_account}')::bigint, 0))::text, '.', ','),
                replace(public.from_minor(COALESCE((z.totals #>> '{payments,card_online}')::bigint, 0))::text, '.', ','),
                replace(public.from_minor((z.totals ->> 'refunds_minor')::bigint)::text, '.', ','),
                replace(public.from_minor((z.totals ->> 'tips_minor')::bigint)::text, '.', ',')
              ), E'\n' ORDER BY z.business_day), '')
      INTO v_out
      FROM public.z_reports z
     WHERE z.venue_id = v_venue AND z.business_day BETWEEN _from AND _to;
  ELSIF _format = 'csv_lines' THEN
    SELECT starts_at INTO v_from FROM public.business_day_range(_from);
    SELECT ends_at INTO v_to FROM public.business_day_range(_to);
    SELECT 'date;time;order;table;item;quantity;voided;unit_price;line_total;vat_rate;payment_status' || E'\n'
           || COALESCE(string_agg(concat_ws(';',
                public.business_day(o.created_at)::text, to_char(o.created_at AT TIME ZONE 'Europe/Sarajevo', 'HH24:MI'),
                COALESCE(o.order_code, ''), t.table_number::text,
                '"' || replace(COALESCE(mi.name, ''), '"', '""') || '"',
                oi.quantity::text, oi.voided_quantity::text,
                replace(public.from_minor(oi.unit_price_minor)::text, '.', ','),
                replace(public.from_minor(oi.unit_price_minor * (oi.quantity - oi.voided_quantity))::text, '.', ','),
                (COALESCE(mi.tax_rate_bp, rs.default_tax_rate_bp, 1700) / 100.0)::numeric(5,2)::text,
                o.payment_status
              ), E'\n' ORDER BY o.created_at, oi.created_at), '')
      INTO v_out
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
      JOIN public.table_sessions ts ON ts.id = o.table_session_id
      JOIN public.tables t ON t.id = ts.table_id
      LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
      LEFT JOIN public.restaurant_settings rs ON rs.venue_id = o.venue_id
     WHERE o.venue_id = v_venue AND o.created_at >= v_from AND o.created_at < v_to
       AND o.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled') AND o.released_to_kitchen_at IS NOT NULL;
  ELSE
    RAISE EXCEPTION 'Unknown export format' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN v_out;
END;
$$;

/** Sales net of voids and discounts, one row per order line (phase-1 reports read this; completed_orders stays as it is). */
CREATE VIEW public.net_sales WITH (security_invoker = true) AS
  SELECT o.venue_id, o.id AS order_id, o.table_session_id AS check_id, oi.id AS order_item_id, o.created_at,
         oi.menu_item_id, oi.quantity - oi.voided_quantity AS quantity, oi.unit_price_minor,
         oi.unit_price_minor * (oi.quantity - oi.voided_quantity) AS line_total_minor
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
   WHERE o.status NOT IN ('awaiting_payment', 'payment_failed', 'cancelled') AND o.released_to_kitchen_at IS NOT NULL;

-- ------------------------------------------- replaced existing functions

/** What a table still owes: the ledger's due (the old shape: KM, and the count of unpaid orders). */
CREATE OR REPLACE FUNCTION public.session_outstanding(_session_id uuid) RETURNS TABLE(outstanding numeric, unpaid_orders integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.from_minor(t.due_minor),
         (SELECT count(*)::int FROM public.orders o
           WHERE o.table_session_id = _session_id
             AND o.status NOT IN ('cancelled', 'awaiting_payment', 'payment_failed')
             AND o.payment_status NOT IN ('paid', 'refunded', 'partially_refunded')
             AND o.total > 0)
    FROM public.till_check_totals(_session_id) t;
$$;

/**
 * Record that a table paid an order in cash or on the terminal (the waiter
 * phone's existing button). Now also a payment in the ledger, for the order's
 * remaining lines, on the open shift if there is one.
 */
CREATE OR REPLACE FUNCTION public.record_table_payment(_order_id uuid, _method text, _note text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_method text;
  v_pid uuid;
  v_alloc_sum bigint;
  v_tip bigint;
  v_amount bigint;
  v_key text;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can record a payment' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_method := CASE WHEN _method IN ('cash', 'pos_terminal') THEN _method ELSE NULL END;
  IF v_method IS NULL THEN
    RAISE EXCEPTION 'Payment method must be cash or pos_terminal';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF NOT public.can_staff(v_order.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_order.venue_id);

  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object('status', 'already_paid', 'payment_method', v_order.payment_method);
  END IF;

  -- Paid, then given back. Recording it as paid again would count the same
  -- money twice and leave the drawer short by exactly the refund.
  IF v_order.payment_status IN ('refunded', 'partially_refunded')
     OR COALESCE(v_order.refunded_amount, 0) > 0
  THEN
    RAISE EXCEPTION 'This order has been refunded — it cannot be marked paid again'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_order.payment_method = 'card_online'
     AND EXISTS (SELECT 1 FROM public.payment_transactions
                  WHERE order_id = v_order.id AND status IN ('pending', 'approved'))
  THEN
    RAISE EXCEPTION 'An online card payment is still in flight for this order — resolve it first';
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  -- A card order that was never paid online still needs to reach the kitchen
  -- if the guest ended up paying at the table.
  PERFORM public.release_order_to_kitchen(_order_id);

  -- The ledger: what is left of the order's lines, plus the guest's tip.
  SELECT COALESCE(sum(round(l.unit_minor * (l.net_qty - l.allocated_qty))), 0)::bigint INTO v_alloc_sum
    FROM public.till_lines(v_order.table_session_id) l
   WHERE l.order_id = _order_id AND l.net_qty - l.allocated_qty > 0;
  v_tip := public.to_minor(v_order.tip_amount);
  -- A card tip is recorded as a tip only where card tips are switched on; otherwise it stays in the amount.
  IF v_method = 'pos_terminal' AND NOT public.feature_enabled(v_order.venue_id, 'card_tips') THEN
    v_amount := v_alloc_sum + v_tip;
    v_tip := 0;
  ELSE
    v_amount := v_alloc_sum + v_tip;
  END IF;
  v_key := 'legacy-order-' || _order_id::text;

  IF v_amount > 0 AND NOT EXISTS (SELECT 1 FROM public.payments WHERE venue_id = v_order.venue_id AND idempotency_key = v_key) THEN
    INSERT INTO public.payments(venue_id, check_id, kind, method, amount_minor, tip_minor, currency, shift_id,
                                recorded_by, waiter_id, reason, idempotency_key)
    VALUES (v_order.venue_id, v_order.table_session_id, 'sale', v_method, v_amount, v_tip, public.till_currency(v_order.venue_id),
            public.till_open_shift(v_order.venue_id), auth.uid(), public.get_waiter_id(auth.uid()),
            nullif(left(trim(coalesce(_note, '')), 300), ''), v_key)
    RETURNING id INTO v_pid;
    INSERT INTO public.payment_allocations(payment_id, order_item_id, quantity, amount_minor, venue_id)
    SELECT v_pid, l.order_item_id, l.net_qty - l.allocated_qty, round(l.unit_minor * (l.net_qty - l.allocated_qty))::bigint, v_order.venue_id
      FROM public.till_lines(v_order.table_session_id) l
     WHERE l.order_id = _order_id AND l.net_qty - l.allocated_qty > 0;
  END IF;

  UPDATE public.orders
     SET payment_method = v_method,
         payment_status = 'paid',
         paid_at = now(),
         paid_by = auth.uid(),
         payment_note = nullif(left(trim(coalesce(_note, '')), 300), ''),
         settled_by_payment = COALESCE(v_pid, settled_by_payment)
   WHERE id = _order_id;

  PERFORM public.write_audit(
    CASE v_method WHEN 'cash' THEN 'payment.recorded_cash' ELSE 'payment.recorded_pos_terminal' END,
    'order', _order_id, to_jsonb(v_order),
    jsonb_build_object('payment_method', v_method, 'total', v_order.total, 'payment_id', v_pid), _note);
  IF v_pid IS NOT NULL THEN
    PERFORM public.emit_event('payment.recorded', 'payment', v_pid, public.till_payment_view(v_pid), v_key);
  END IF;

  RETURN jsonb_build_object('status', 'paid', 'payment_method', v_method);
END;
$$;

/** Cancel an order; as before, plus its event and (workstream D's) stock back. */
CREATE OR REPLACE FUNCTION public.cancel_order(_order_id uuid, _reason text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_is_admin boolean;
  v_line record;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can cancel an order' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF nullif(trim(coalesce(_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A cancellation reason is required';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF NOT public.can_staff(v_order.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- The manager's override is this restaurant's manager's.
  v_is_admin := public.can_admin(v_order.venue_id);
  PERFORM public.use_venue(v_order.venue_id);

  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('status', 'already_cancelled');
  END IF;

  -- Once the kitchen has started, or money has moved, a manager must decide.
  IF NOT v_is_admin AND (v_order.status IN ('preparing', 'ready', 'served') OR v_order.payment_status = 'paid') THEN
    RAISE EXCEPTION 'A manager must cancel an order that is in production or already paid'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  UPDATE public.orders
     SET status = 'cancelled',
         cancelled_at = now(),
         cancelled_by = auth.uid(),
         cancel_reason = left(trim(_reason), 500)
   WHERE id = _order_id;

  UPDATE public.order_ticket_events
     SET status = 'cancelled', updated_at = now()
   WHERE order_id = _order_id AND status IN ('queued', 'exported');

  IF to_regprocedure('public.stock_restore(uuid,integer)') IS NOT NULL THEN
    FOR v_line IN SELECT id, quantity - voided_quantity AS q FROM public.order_items WHERE order_id = _order_id AND quantity > voided_quantity LOOP
      EXECUTE 'SELECT public.stock_restore($1, $2)' USING v_line.id, v_line.q;
    END LOOP;
  END IF;

  PERFORM public.write_audit('order.cancelled', 'order', _order_id,
    to_jsonb(v_order), jsonb_build_object('status', 'cancelled'), _reason);
  PERFORM public.emit_event('order.cancelled', 'order', _order_id, jsonb_build_object(
    'order_id', _order_id, 'check_id', v_order.table_session_id, 'reason', left(trim(_reason), 500)));

  RETURN jsonb_build_object('status', 'cancelled',
    'requires_refund', v_order.payment_status = 'paid',
    'total', v_order.total);
END;
$$;

/** Free a table once nothing is owed; as before, plus check.closed. */
CREATE OR REPLACE FUNCTION public.staff_close_session(_session_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_session public.table_sessions;
  v_outstanding numeric := 0;
  v_unpaid int := 0;
  v_me uuid := auth.uid();
  v_t record;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can free a table' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Locked, so a payment and a close racing on the same table serialise.
  SELECT * INTO v_session FROM public.table_sessions WHERE id = _session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Table session not found'; END IF;

  IF NOT public.can_staff(v_session.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_session.venue_id);

  IF NOT v_session.is_active THEN
    RETURN jsonb_build_object('closed', true, 'already_closed', true, 'outstanding', 0, 'unpaid_orders', 0);
  END IF;

  SELECT s.outstanding, s.unpaid_orders INTO v_outstanding, v_unpaid
    FROM public.session_outstanding(_session_id) s;

  IF v_unpaid > 0 THEN
    RETURN jsonb_build_object(
      'closed', false, 'already_closed', false,
      'outstanding', v_outstanding, 'unpaid_orders', v_unpaid);
  END IF;

  UPDATE public.table_sessions
     SET is_active = false, closed_at = now()
   WHERE id = _session_id;

  UPDATE public.waiter_calls
     SET status = 'resolved', resolved_at = now(), resolved_by = v_me
   WHERE table_session_id = _session_id AND status <> 'resolved';

  UPDATE public.bill_requests
     SET status = 'resolved', resolved_at = now(), resolved_by = v_me
   WHERE table_session_id = _session_id AND status <> 'resolved';

  PERFORM public.write_audit('table.freed', 'table_session', _session_id,
    jsonb_build_object('is_active', true, 'table_id', v_session.table_id),
    jsonb_build_object('is_active', false), NULL);

  SELECT * INTO v_t FROM public.till_check_totals(_session_id);
  PERFORM public.emit_event('check.closed', 'check', _session_id, jsonb_build_object(
    'check_id', _session_id, 'gross_minor', v_t.gross_minor, 'adjustments_minor', v_t.adjustments_minor,
    'paid_minor', v_t.paid_minor, 'currency', public.till_currency(v_session.venue_id)));

  RETURN jsonb_build_object('closed', true, 'already_closed', false, 'outstanding', 0, 'unpaid_orders', 0);
END;
$$;

-- ------------------------------------------------------------- grants

REVOKE ALL ON FUNCTION public.till_lines(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.till_check_totals(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.till_sync_orders(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.till_payment_view(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.till_open_shift(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.till_currency(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.till_enter_check(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.till_totals(uuid, timestamptz, timestamptz, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.till_require_reason(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.till_open_shift(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.till_currency(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.till_require_reason(text) TO authenticated, service_role;

DO $grants$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.till_open_checks()',
    'public.record_payment(uuid, text, bigint, bigint, jsonb, text, text, text)',
    'public.void_payment(uuid, text, text)',
    'public.record_refund(uuid, bigint, jsonb, text, text)',
    'public.void_order_line(uuid, integer, text, text)',
    'public.apply_adjustment(uuid, uuid, text, integer, text, uuid, text)',
    'public.void_adjustment(uuid, text, text)',
    'public.transfer_lines(uuid, uuid, uuid[], text)',
    'public.merge_checks(uuid, uuid, text)',
    'public.open_shift(text, bigint, text)',
    'public.move_cash(uuid, text, bigint, text, text)',
    'public.x_report(uuid)',
    'public.close_shift_v2(uuid, bigint, text, text)',
    'public.close_day(date, text)',
    'public.accounting_export(date, date, text)']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $grants$;

REVOKE ALL ON TABLE public.net_sales FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.net_sales TO authenticated, service_role;
