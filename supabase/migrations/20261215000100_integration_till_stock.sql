-- Phase 1 integration (lead only, docs/architecture/phase1.md 4.2): the till (E) meets stock (D).
--
-- E gave stock back itself, behind a guard, for every line of a cancelled
-- order and every voided line. D's rule is narrower and is the right one for a
-- stock count: only what the kitchen had not started goes back. With both on
-- main, a cancelled order that was already cooking handed its portions back.
--   - cancel_order: no stock call; D's trigger (restore_stock_on_cancel) does it.
--   - void_order_line: restores only a line that is still pending; the guard is gone.
-- Everything else in the two functions is unchanged from 20261207000200.

CREATE OR REPLACE FUNCTION public.cancel_order(_order_id uuid, _reason text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_is_admin boolean;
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

  -- Stock: workstream D's trigger on the order's cancellation gives back the
  -- lines the kitchen had not started (restore_stock_on_cancel). Nothing to do here.

  PERFORM public.write_audit('order.cancelled', 'order', _order_id,
    to_jsonb(v_order), jsonb_build_object('status', 'cancelled'), _reason);
  PERFORM public.emit_event('order.cancelled', 'order', _order_id, jsonb_build_object(
    'order_id', _order_id, 'check_id', v_order.table_session_id, 'reason', left(trim(_reason), 500)));

  RETURN jsonb_build_object('status', 'cancelled',
    'requires_refund', v_order.payment_status = 'paid',
    'total', v_order.total);
END;
$$;

CREATE OR REPLACE FUNCTION public.void_order_line(_order_item_id uuid, _quantity integer, _reason text, _idempotency_key text)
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

  -- Stock (workstream D): a line the kitchen had not started goes back to the
  -- count; one it has started is used up, as on a cancelled order.
  IF v_item.status = 'pending' THEN
    PERFORM public.stock_restore(_order_item_id, _quantity);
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
