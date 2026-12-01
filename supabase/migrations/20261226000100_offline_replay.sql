-- Offline replay (docs/offline.md): keyed, forward-only kitchen moves and floor alerts.
--
-- A staff screen that lost its connection keeps each tap as an intent with an
-- idempotency key made at the tap, and sends it again when the connection is
-- back (src/features/offline). Every write it replays must therefore:
--   1. apply once, whatever the number of attempts (idem_begin / idem_finish,
--      contract 2.9): the same key twice is one effect, the same key with a
--      different request is `idempotency_conflict`;
--   2. never move anything backwards when it arrives late.
--
-- Rounds, payments, voids, discounts and sold-out changes already take a key
-- (staff_place_order, staff_open_check, record_payment, void_order_line,
-- apply_adjustment, staff_set_item_availability, staff_adjust_stock). The
-- kitchen's bumps, an order's status and the floor's call and bill
-- acknowledgements do not, and the plain bump walks a line BACK when the
-- target is behind the line's state inside the undo window: a "start" replayed
-- after another screen marked the dish ready would un-ready it. These three
-- wrappers add the key and the forward-only rule around the existing
-- functions. Nothing is replaced.
--
-- Range 20261225900000+ (offline, task t137); 20261225000000-899999 is the reports workstream's.

-- ------------------------------------------------------------ helpers

/** An order's place in the kitchen flow; -1 for states that are not kitchen work. */
CREATE FUNCTION public.offline_order_rank(_s public.order_status) RETURNS integer
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE _s
    WHEN 'pending' THEN 10 WHEN 'confirmed' THEN 15 WHEN 'preparing' THEN 20
    WHEN 'ready' THEN 30 WHEN 'served' THEN 40 ELSE -1 END;
$$;

-- ------------------------------------------------- offline_bump_items()

/**
 * Move kitchen lines forward to `_status` ('preparing' | 'ready' | 'served'),
 * once per key. Per line:
 *   done     moved now (through staff_bump_order_item: stamps, audit, order status)
 *   already  the line is at or past `_status` (someone else got there first)
 *   refused  the order was cancelled, the line voided, or the move was refused
 * One line refused does not stop the others. Returns
 * {status, items: [{id, outcome, status, reason}], updated, already, refused}.
 */
CREATE FUNCTION public.offline_bump_items(_item_ids uuid[], _status public.order_item_status, _idempotency_key text)
    RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_ids uuid[] := COALESCE(_item_ids, '{}');
  v_venue uuid;
  v_replay jsonb;
  v_id uuid;
  v_item public.order_items;
  v_order public.orders;
  v_items jsonb := '[]'::jsonb;
  v_done integer := 0;
  v_already integer := 0;
  v_refused integer := 0;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can bump items' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _status IS NULL OR _status NOT IN ('preparing', 'ready', 'served') THEN
    RAISE EXCEPTION 'A replayed bump moves lines forward: preparing, ready or served' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF COALESCE(array_length(v_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'No lines to bump' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF array_length(v_ids, 1) > 200 THEN
    RAISE EXCEPTION 'Too many lines in one bump' USING ERRCODE = 'program_limit_exceeded';
  END IF;

  -- Idempotency keys are kept per restaurant: the restaurant is the first line's.
  SELECT oi.venue_id INTO v_venue FROM public.order_items oi WHERE oi.id = ANY (v_ids) LIMIT 1;
  IF v_venue IS NULL THEN
    RAISE EXCEPTION 'Order line not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);

  v_replay := public.idem_begin('offline_bump_items', _idempotency_key,
                                jsonb_build_object('items', to_jsonb(v_ids), 'status', _status));
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  FOREACH v_id IN ARRAY v_ids LOOP
    SELECT * INTO v_item FROM public.order_items WHERE id = v_id;
    IF NOT FOUND OR v_item.venue_id <> v_venue THEN
      v_items := v_items || jsonb_build_array(jsonb_build_object('id', v_id, 'outcome', 'refused', 'status', NULL, 'reason', 'missing'));
      v_refused := v_refused + 1;
      CONTINUE;
    END IF;
    SELECT * INTO v_order FROM public.orders WHERE id = v_item.order_id;

    IF v_order.status = 'cancelled' OR v_item.voided_quantity >= v_item.quantity THEN
      v_items := v_items || jsonb_build_array(jsonb_build_object('id', v_id, 'outcome', 'refused', 'status', v_item.status, 'reason', 'cancelled'));
      v_refused := v_refused + 1;
    ELSIF public.order_item_status_rank(v_item.status) >= public.order_item_status_rank(_status) THEN
      v_items := v_items || jsonb_build_array(jsonb_build_object('id', v_id, 'outcome', 'already', 'status', v_item.status, 'reason', NULL));
      v_already := v_already + 1;
    ELSE
      BEGIN
        PERFORM public.staff_bump_order_item(v_id, _status);
        v_items := v_items || jsonb_build_array(jsonb_build_object('id', v_id, 'outcome', 'done', 'status', _status, 'reason', NULL));
        v_done := v_done + 1;
      EXCEPTION WHEN others THEN
        v_items := v_items || jsonb_build_array(jsonb_build_object('id', v_id, 'outcome', 'refused', 'status', v_item.status, 'reason', SQLERRM));
        v_refused := v_refused + 1;
      END;
    END IF;
  END LOOP;

  RETURN public.idem_finish('offline_bump_items', _idempotency_key, jsonb_build_object(
    'status', _status, 'items', v_items, 'updated', v_done, 'already', v_already, 'refused', v_refused));
END;
$$;

-- ------------------------------------------- offline_set_order_status()

/**
 * Move a whole order forward to `_status` ('preparing' | 'ready' | 'served'),
 * once per key, through staff_update_order_status (the state machine, stamps,
 * audit). Returns {order_id, outcome: done | already | refused, status, reason}.
 */
CREATE FUNCTION public.offline_set_order_status(_order_id uuid, _status public.order_status, _idempotency_key text)
    RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_order public.orders;
  v_replay jsonb;
  v_outcome text;
  v_reason text;
  v_status public.order_status;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can change an order status' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _status IS NULL OR _status NOT IN ('preparing', 'ready', 'served') THEN
    RAISE EXCEPTION 'A replayed order change moves it forward: preparing, ready or served' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_order.venue_id) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_order.venue_id);

  v_replay := public.idem_begin('offline_set_order_status', _idempotency_key,
                                jsonb_build_object('order', _order_id, 'status', _status));
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  v_status := v_order.status;
  IF v_order.status = 'cancelled' THEN
    v_outcome := 'refused'; v_reason := 'cancelled';
  ELSIF public.offline_order_rank(v_order.status) < 0 THEN
    v_outcome := 'refused'; v_reason := 'not_in_kitchen';
  ELSIF public.offline_order_rank(v_order.status) >= public.offline_order_rank(_status) THEN
    v_outcome := 'already';
  ELSE
    BEGIN
      PERFORM public.staff_update_order_status(_order_id, _status);
      v_outcome := 'done'; v_status := _status;
    EXCEPTION WHEN others THEN
      v_outcome := 'refused'; v_reason := SQLERRM;
    END;
  END IF;

  RETURN public.idem_finish('offline_set_order_status', _idempotency_key, jsonb_build_object(
    'order_id', _order_id, 'outcome', v_outcome, 'status', v_status, 'reason', v_reason));
END;
$$;

-- ------------------------------------------------------ offline_alert()

/**
 * A call or a bill request: "I'm going" (_action 'ack') or "Done" ('resolve'),
 * once per key, through the existing claim and resolve functions. A resolve of
 * a bill request never frees the table (that stays a decision taken online).
 * Returns the existing function's answer plus
 * {kind, action, alert_id, outcome: done | already}: 'already' when someone
 * else had the call, or it was already done.
 */
CREATE FUNCTION public.offline_alert(_kind text, _action text, _alert_id uuid, _idempotency_key text)
    RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_was text;
  v_replay jsonb;
  v_res jsonb;
  v_outcome text;
BEGIN
  IF NOT public.is_staff_member() THEN
    RAISE EXCEPTION 'Only staff can answer a table' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _kind NOT IN ('call', 'bill') OR _action NOT IN ('ack', 'resolve') THEN
    RAISE EXCEPTION 'Unknown alert action %/%', _kind, _action USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF _kind = 'call' THEN
    SELECT c.venue_id, c.status::text INTO v_venue, v_was FROM public.waiter_calls c WHERE c.id = _alert_id;
  ELSE
    SELECT b.venue_id, b.status::text INTO v_venue, v_was FROM public.bill_requests b WHERE b.id = _alert_id;
  END IF;
  IF v_venue IS NULL THEN
    RAISE EXCEPTION 'That call is not there any more' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);

  v_replay := public.idem_begin('offline_alert', _idempotency_key,
                                jsonb_build_object('kind', _kind, 'action', _action, 'alert', _alert_id));
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  IF _action = 'ack' THEN
    v_res := CASE WHEN _kind = 'call' THEN public.staff_ack_waiter_call(_alert_id) ELSE public.staff_ack_bill_request(_alert_id) END;
    v_outcome := CASE WHEN COALESCE((v_res->>'mine')::boolean, false) THEN 'done' ELSE 'already' END;
  ELSE
    v_res := CASE WHEN _kind = 'call' THEN public.staff_resolve_waiter_call(_alert_id) ELSE public.staff_resolve_bill_request(_alert_id, false) END;
    v_outcome := CASE WHEN v_was = 'resolved' THEN 'already' ELSE 'done' END;
  END IF;

  RETURN public.idem_finish('offline_alert', _idempotency_key, COALESCE(v_res, '{}'::jsonb) || jsonb_build_object(
    'kind', _kind, 'action', _action, 'alert_id', _alert_id, 'outcome', v_outcome));
END;
$$;

-- -------------------------------------------------------------- grants

REVOKE ALL ON FUNCTION public.offline_order_rank(public.order_status) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.offline_bump_items(uuid[], public.order_item_status, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.offline_set_order_status(uuid, public.order_status, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.offline_alert(text, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.offline_order_rank(public.order_status) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.offline_bump_items(uuid[], public.order_item_status, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.offline_set_order_status(uuid, public.order_status, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.offline_alert(text, text, uuid, text) TO authenticated, service_role;
