-- Round 3 (i3/reports): detailed reports for the restaurant's manager, and the export for the accountant.
--
-- What already existed and is NOT repeated here: the Daily report (day_reconciliation), Analytics
-- (sales_analytics: by day, by hour over a whole range, by category, top dishes, table turnover), Performance
-- (staff_performance), the till's X and Z reports (till_totals) and accounting_export (the Z reports as
-- csv_daily and the sold lines as csv_lines), and inventory's food cost. This migration adds what they do not
-- show:
--   reports_heat        orders and revenue by hour of the day x weekday, over the last N whole weeks
--   reports_sales       sales by dish (with its category and station): quantity, dish price, price for the
--                       day or sale, options, net; and the options sold
--   reports_exceptions  refunds, voided lines, cancelled orders, voided payments and discounts, with who and why
--   reports_tips        tips recorded at the till, by method, waiter and day (card tips are off in BiH)
--   reports_tables      table turn time and spend per check and per guest (table checks only)
--   reports_channels    pickup (take-away) against table: orders, net sales, average, by day
--   reports_accountant  everything the accountant's export needs for a period, in one answer: one row per
--                       trading day (till_totals, so it agrees with the Z report), the payments, the sold
--                       dishes, the exceptions, with the venue's currency and fiscal jurisdiction
--   reports_log_export  an audit row when someone downloads the export
--
-- Rules every function follows:
--   * Managers only: can_admin(current restaurant). No table is added, nothing is written except the audit row;
--     the other restaurant's rows are never read (every read names the venue).
--   * Money is bigint *_minor, with the restaurant's currency in the answer (till_currency).
--   * A sale is what completed_orders / E's till_totals call one: released to the kitchen, not cancelled, not
--     awaiting payment. Days are trading days (business_day: 05:00 to 05:00, Europe/Sarajevo).
--   * Not fiscal documents: these are tirumi's own totals for the owner and the accountant. The screens and the
--     export files say so; no number here is a fiscal receipt or a fiscal daily report.

-- ------------------------------------------------------------- helpers

/** The restaurant of a report call, for its manager; or an error. */
CREATE FUNCTION public.reports_venue() RETURNS uuid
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
    RAISE EXCEPTION 'Only a manager of this restaurant can read these reports' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  RETURN v_venue;
END;
$$;

/** A period of trading days must be well formed and not longer than _max days. */
CREATE FUNCTION public.reports_check_range(_from date, _to date, _max integer DEFAULT 366) RETURNS void
    LANGUAGE plpgsql IMMUTABLE
    AS $$
BEGIN
  IF _from IS NULL OR _to IS NULL OR _to < _from THEN
    RAISE EXCEPTION 'Pick a period: the end must not be before the start' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _to - _from + 1 > _max THEN
    RAISE EXCEPTION 'Pick a period of at most % days', _max USING ERRCODE = 'invalid_parameter_value';
  END IF;
END;
$$;

/** Who a user id is, for a report: their waiter name, else the part of their e-mail before the @. */
CREATE FUNCTION public.reports_person(_user uuid, _venue uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN _user IS NULL THEN NULL ELSE COALESCE(
    (SELECT w.display_name FROM public.waiters w WHERE w.user_id = _user AND w.venue_id = _venue LIMIT 1),
    (SELECT split_part(u.email, '@', 1) FROM auth.users u WHERE u.id = _user),
    'Unknown') END;
$$;

/** The money moved by a payment-shaped number, safely: a missing amount is 0. */
CREATE FUNCTION public.reports_minor(_amount numeric) RETURNS bigint
    LANGUAGE sql IMMUTABLE
    AS $$ SELECT COALESCE(public.to_minor(_amount), 0)::bigint $$;

-- ------------------------------------------------------------- 1. busy hours

/**
 * Orders and revenue by hour of the day x weekday over the last _weeks whole
 * weeks (default 4: the 28 complete trading days before today). weekday is
 * ISO (1 = Monday) of the TRADING day, hour is the wall-clock hour (so 01:00
 * on Saturday belongs to Friday's evening). revenue_minor is net sales: what
 * was sold less tips and refunds, as Analytics measures it. Only cells with
 * orders are listed; days_per_weekday says how many of each weekday the window holds.
 */
CREATE FUNCTION public.reports_heat(_weeks integer DEFAULT 4) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.reports_venue();
  v_weeks integer := LEAST(GREATEST(COALESCE(_weeks, 4), 1), 12);
  v_to_day date := public.business_day() - 1;
  v_from_day date := public.business_day() - LEAST(GREATEST(COALESCE(_weeks, 4), 1), 12) * 7;
  v_from timestamptz;
  v_to timestamptz;
BEGIN
  SELECT starts_at INTO v_from FROM public.business_day_range(v_from_day);
  SELECT ends_at INTO v_to FROM public.business_day_range(v_to_day);
  RETURN jsonb_build_object(
    'from', v_from_day, 'to', v_to_day, 'weeks', v_weeks,
    'currency', public.till_currency(v_venue),
    'measure', 'net_sales_excl_tips_and_refunds',
    'days_per_weekday', (SELECT COALESCE(jsonb_object_agg(d.wd::text, d.n), '{}'::jsonb)
                           FROM (SELECT extract(isodow FROM g)::int AS wd, count(*)::int AS n
                                   FROM generate_series(v_from_day::timestamp, v_to_day::timestamp, interval '1 day') g
                                  GROUP BY 1) d),
    'cells', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('weekday', c.wd, 'hour', c.hr, 'orders', c.orders, 'revenue_minor', c.rev)
                       ORDER BY c.wd, c.hr)
        FROM (
          SELECT extract(isodow FROM public.business_day(co.created_at))::int AS wd,
                 extract(hour FROM (co.created_at AT TIME ZONE 'Europe/Sarajevo'))::int AS hr,
                 count(*)::int AS orders,
                 COALESCE(sum(public.reports_minor(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0))), 0)::bigint AS rev
            FROM public.completed_orders co
            JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
           WHERE co.created_at >= v_from AND co.created_at < v_to
           GROUP BY 1, 2
        ) c), '[]'::jsonb));
END;
$$;

-- ------------------------------------------------------------- 2. sales by dish, category, station

/**
 * Sales by dish over a period of trading days. For each dish (with its
 * category and the station that made it): quantity sold, net of voided
 * quantity, and
 *   gross_minor        the dish at its menu price (before options),
 *   price_rule_minor   what a price for the day or a sale took off that,
 *   options_minor      what the chosen options added (may be negative),
 *   net_minor          what the lines were charged = gross - price_rule + options.
 * day_price_qty is the part of the quantity sold on a day when the dish was
 * on that day's published daily menu with its own price. Voided quantity does
 * not count as sold; check-level discounts are not on a line: they are
 * summed in totals.discounts_minor, and net_after_discounts_minor is the
 * figure E's X and Z reports call net sales. Also the options sold.
 */
CREATE FUNCTION public.reports_sales(_from date, _to date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.reports_venue();
  v_from timestamptz;
  v_to timestamptz;
BEGIN
  PERFORM public.reports_check_range(_from, _to);
  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);

  RETURN (
    WITH lines AS (
      SELECT o.id AS order_id, oi.menu_item_id, oi.station, (oi.quantity - oi.voided_quantity)::int AS q,
             COALESCE(oi.unit_price_minor, public.reports_minor(oi.unit_price)) AS unit_minor,
             -- An order line with no recorded menu price (older orders, seeded history) has no price rule: its menu price is what it was charged.
             COALESCE(public.to_minor(oi.regular_unit_price), oi.unit_price_minor, public.reports_minor(oi.unit_price)) AS regular_minor,
             COALESCE((SELECT sum((m ->> 'price_delta_minor')::bigint * COALESCE((m ->> 'quantity')::int, 1))
                         FROM jsonb_array_elements(CASE WHEN jsonb_typeof(oi.modifiers) = 'array' THEN oi.modifiers ELSE '[]'::jsonb END) m), 0)::bigint AS opt_minor,
             EXISTS (SELECT 1 FROM public.daily_menus dm JOIN public.daily_menu_entries de ON de.daily_menu_id = dm.id
                      WHERE dm.venue_id = v_venue AND dm.day = public.business_day(o.created_at) AND dm.published
                        AND de.menu_item_id = oi.menu_item_id AND de.price_override_minor IS NOT NULL) AS day_price,
             CASE WHEN jsonb_typeof(oi.modifiers) = 'array' THEN oi.modifiers ELSE '[]'::jsonb END AS modifiers
        FROM public.order_items oi
        JOIN public.completed_orders co ON co.id = oi.order_id
        JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
       WHERE co.created_at >= v_from AND co.created_at < v_to AND oi.quantity > oi.voided_quantity
    ), disc AS (
      SELECT COALESCE(sum(a.amount_minor), 0)::bigint AS amount
        FROM public.check_adjustments a
       WHERE a.venue_id = v_venue AND a.created_at >= v_from AND a.created_at < v_to AND a.voided_at IS NULL
    )
    SELECT jsonb_build_object(
      'from', _from, 'to', _to, 'currency', public.till_currency(v_venue),
      'items', COALESCE((
        SELECT jsonb_agg(x.j ORDER BY x.net DESC, x.name) FROM (
          SELECT jsonb_build_object(
                   'menu_item_id', l.menu_item_id, 'name', COALESCE(mi.name, 'Unknown'), 'name_bs', mi.name_bs,
                   'category', COALESCE(c.name, 'Other'), 'station', COALESCE(l.station, mi.station, 'kitchen'),
                   'quantity', sum(l.q)::int,
                   'gross_minor', sum(l.q * (l.regular_minor - l.opt_minor))::bigint,
                   'price_rule_minor', sum(l.q * (l.regular_minor - l.unit_minor))::bigint,
                   'options_minor', sum(l.q * l.opt_minor)::bigint,
                   'net_minor', sum(l.q * l.unit_minor)::bigint,
                   'day_price_qty', COALESCE(sum(l.q) FILTER (WHERE l.day_price AND l.regular_minor > l.unit_minor), 0)::int,
                   'deleted', mi.deleted_at IS NOT NULL) AS j,
                 sum(l.q * l.unit_minor) AS net, COALESCE(mi.name, 'Unknown') AS name
            FROM lines l
            LEFT JOIN public.menu_items mi ON mi.id = l.menu_item_id
            LEFT JOIN public.subcategories sc ON sc.id = mi.subcategory_id
            LEFT JOIN public.categories c ON c.id = sc.category_id
           GROUP BY l.menu_item_id, mi.name, mi.name_bs, c.name, COALESCE(l.station, mi.station, 'kitchen'), mi.deleted_at
        ) x), '[]'::jsonb),
      'options', COALESCE((
        SELECT jsonb_agg(x.j ORDER BY x.qty DESC, x.name) FROM (
          SELECT jsonb_build_object('name', o.name, 'group', o.grp, 'quantity', sum(o.qty)::int, 'revenue_minor', sum(o.rev)::bigint) AS j,
                 sum(o.qty) AS qty, o.name AS name
            FROM (
              SELECT m ->> 'name' AS name, m ->> 'group_name' AS grp,
                     l.q * COALESCE((m ->> 'quantity')::int, 1) AS qty,
                     l.q * COALESCE((m ->> 'quantity')::int, 1) * COALESCE((m ->> 'price_delta_minor')::bigint, 0) AS rev
                FROM lines l, jsonb_array_elements(l.modifiers) m
               WHERE m ->> 'name' IS NOT NULL
            ) o
           GROUP BY o.name, o.grp
           ORDER BY sum(o.qty) DESC, o.name
           LIMIT 40
        ) x), '[]'::jsonb),
      'totals', jsonb_build_object(
        'quantity', COALESCE((SELECT sum(q) FROM lines), 0)::int,
        'orders', (SELECT count(DISTINCT order_id) FROM lines)::int,
        'gross_minor', COALESCE((SELECT sum(q * (regular_minor - opt_minor)) FROM lines), 0)::bigint,
        'price_rule_minor', COALESCE((SELECT sum(q * (regular_minor - unit_minor)) FROM lines), 0)::bigint,
        'options_minor', COALESCE((SELECT sum(q * opt_minor) FROM lines), 0)::bigint,
        'net_minor', COALESCE((SELECT sum(q * unit_minor) FROM lines), 0)::bigint,
        'discounts_minor', (SELECT amount FROM disc),
        'net_after_discounts_minor', COALESCE((SELECT sum(q * unit_minor) FROM lines), 0)::bigint - (SELECT amount FROM disc),
        'voided_quantity', (SELECT COALESCE(sum(oi.voided_quantity), 0)::int
                              FROM public.order_items oi JOIN public.completed_orders co ON co.id = oi.order_id
                              JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
                             WHERE co.created_at >= v_from AND co.created_at < v_to)))
  );
END;
$$;

-- ------------------------------------------------------------- 3. refunds, voids, discounts

/**
 * Refunds, voided lines, cancelled orders (by staff), voided payments and
 * discounts of a period, newest first, each with who did it, who approved a
 * discount, and the reason that was required. kind is refund | line_void |
 * order_cancel | payment_void | discount. A voided discount is listed
 * (voided = true) and not counted in the summaries. At most 1000 rows
 * (truncated says so); the summaries count them all.
 */
CREATE FUNCTION public.reports_exceptions(_from date, _to date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.reports_venue();
  v_from timestamptz;
  v_to timestamptz;
BEGIN
  PERFORM public.reports_check_range(_from, _to);
  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);

  RETURN (
    WITH exc AS (
      SELECT p.created_at AS at, 'refund'::text AS kind, p.amount_minor AS amount_minor, NULL::numeric AS quantity, p.reason AS reason,
             p.recorded_by AS by_user, NULL::uuid AS approved_by, p.check_id AS check_id, NULL::uuid AS order_id, NULL::text AS item_name,
             p.method AS method, NULL::text AS adj_kind, NULL::integer AS adj_value, false AS voided
        FROM public.payments p
       WHERE p.venue_id = v_venue AND p.kind = 'refund' AND p.status = 'recorded' AND p.created_at >= v_from AND p.created_at < v_to
      UNION ALL
      SELECT a.created_at, 'payment_void', COALESCE((a.before_state ->> 'amount_minor')::bigint, p.amount_minor), NULL, a.reason,
             a.actor_user_id, NULL, p.check_id, NULL, NULL, COALESCE(a.before_state ->> 'method', p.method), NULL, NULL, false
        FROM public.audit_log a JOIN public.payments p ON p.id = a.entity_id
       WHERE a.venue_id = v_venue AND a.action = 'payment.voided' AND a.created_at >= v_from AND a.created_at < v_to
      UNION ALL
      SELECT a.created_at, 'line_void', COALESCE((a.after_state ->> 'amount_minor')::bigint, 0),
             (a.after_state ->> 'voided_quantity')::numeric - (a.before_state ->> 'voided_quantity')::numeric,
             a.reason, a.actor_user_id, NULL, o.table_session_id, o.id, mi.name, NULL, NULL, NULL, false
        FROM public.audit_log a
        JOIN public.order_items oi ON oi.id = a.entity_id
        JOIN public.orders o ON o.id = oi.order_id
        LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
       WHERE a.venue_id = v_venue AND a.action = 'line.voided' AND a.created_at >= v_from AND a.created_at < v_to
      UNION ALL
      SELECT a.created_at, 'order_cancel', public.reports_minor((a.before_state ->> 'total')::numeric), NULL, a.reason,
             a.actor_user_id, NULL, o.table_session_id, o.id, NULL, NULL, NULL, NULL, false
        FROM public.audit_log a JOIN public.orders o ON o.id = a.entity_id
       WHERE a.venue_id = v_venue AND a.action = 'order.cancelled' AND a.created_at >= v_from AND a.created_at < v_to
      UNION ALL
      SELECT x.created_at, 'discount', x.amount_minor, NULL, x.reason, x.created_by, x.approved_by, x.check_id, NULL, NULL, NULL,
             x.kind, x.value, x.voided_at IS NOT NULL
        FROM public.check_adjustments x
       WHERE x.venue_id = v_venue AND x.created_at >= v_from AND x.created_at < v_to
    )
    SELECT jsonb_build_object(
      'from', _from, 'to', _to, 'currency', public.till_currency(v_venue),
      'total_rows', (SELECT count(*) FROM exc)::int,
      'truncated', (SELECT count(*) FROM exc) > 1000,
      'rows', COALESCE((
        SELECT jsonb_agg(r.j ORDER BY r.at DESC) FROM (
          SELECT e.at, jsonb_build_object(
                   'at', e.at, 'day', public.business_day(e.at), 'kind', e.kind, 'amount_minor', e.amount_minor, 'quantity', e.quantity,
                   'reason', e.reason, 'by', public.reports_person(e.by_user, v_venue), 'approved_by', public.reports_person(e.approved_by, v_venue),
                   'channel', CASE WHEN e.check_id IS NULL THEN NULL
                                   WHEN EXISTS (SELECT 1 FROM public.pickup_orders po WHERE po.check_id = e.check_id) THEN 'pickup' ELSE 'table' END,
                   'table_number', (SELECT t.table_number FROM public.table_sessions ts JOIN public.tables t ON t.id = ts.table_id WHERE ts.id = e.check_id),
                   'order_code', COALESCE((SELECT o.order_code FROM public.orders o WHERE o.id = e.order_id),
                                          (SELECT string_agg(o.order_code, ', ' ORDER BY o.created_at) FROM public.orders o
                                            WHERE o.table_session_id = e.check_id AND o.status <> 'cancelled')),
                   'item', e.item_name, 'method', e.method, 'adjustment', e.adj_kind, 'value', e.adj_value, 'voided', e.voided) AS j
            FROM exc e ORDER BY e.at DESC LIMIT 1000
        ) r), '[]'::jsonb),
      'by_kind', COALESCE((
        SELECT jsonb_agg(k.j ORDER BY k.kind) FROM (
          SELECT e.kind, jsonb_build_object('kind', e.kind, 'count', count(*)::int, 'amount_minor', COALESCE(sum(e.amount_minor), 0)::bigint) AS j
            FROM exc e WHERE NOT e.voided GROUP BY e.kind
        ) k), '[]'::jsonb),
      'by_person', COALESCE((
        SELECT jsonb_agg(p.j ORDER BY p.amount DESC, p.who) FROM (
          SELECT COALESCE(public.reports_person(e.by_user, v_venue), 'Unknown') AS who, COALESCE(sum(e.amount_minor), 0) AS amount,
                 jsonb_build_object(
                   'by', COALESCE(public.reports_person(e.by_user, v_venue), 'Unknown'),
                   'count', count(*)::int, 'amount_minor', COALESCE(sum(e.amount_minor), 0)::bigint,
                   'by_kind', COALESCE((SELECT jsonb_object_agg(z.kind, z.amt)
                                          FROM (SELECT e2.kind, sum(e2.amount_minor)::bigint AS amt FROM exc e2
                                                 WHERE NOT e2.voided AND e2.by_user IS NOT DISTINCT FROM e.by_user GROUP BY e2.kind) z), '{}'::jsonb)) AS j
            FROM exc e WHERE NOT e.voided GROUP BY e.by_user
        ) p), '[]'::jsonb))
  );
END;
$$;

-- ------------------------------------------------------------- 4. tips

/**
 * Tips recorded at the till in a period (a payment's tip_minor), by method,
 * by waiter and by trading day. In Bosnia and Herzegovina a tip on a card
 * payment is refused by the server (the legal fixes), so what is recorded
 * there is cash: card_tips_allowed says whether this restaurant's
 * jurisdiction would take card tips at all.
 */
CREATE FUNCTION public.reports_tips(_from date, _to date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.reports_venue();
  v_from timestamptz;
  v_to timestamptz;
  v_jur text := COALESCE((SELECT fiscal_jurisdiction FROM public.restaurant_settings WHERE venue_id = v_venue), 'ba-fbih');
BEGIN
  PERFORM public.reports_check_range(_from, _to);
  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);
  RETURN (
    WITH t AS (
      SELECT p.method, p.tip_minor, p.amount_minor, p.waiter_id, p.recorded_by, p.created_at
        FROM public.payments p
       WHERE p.venue_id = v_venue AND p.kind = 'sale' AND p.status = 'recorded' AND p.tip_minor > 0
         AND p.created_at >= v_from AND p.created_at < v_to
    )
    SELECT jsonb_build_object(
      'from', _from, 'to', _to, 'currency', public.till_currency(v_venue), 'jurisdiction', v_jur,
      'card_tips_allowed', v_jur NOT LIKE 'ba-%',
      'totals', jsonb_build_object(
        'tips_minor', COALESCE((SELECT sum(tip_minor) FROM t), 0)::bigint,
        'cash_minor', COALESCE((SELECT sum(tip_minor) FROM t WHERE method = 'cash'), 0)::bigint,
        'payments', (SELECT count(*) FROM t)::int,
        'avg_tip_pct', COALESCE((SELECT round(100.0 * sum(tip_minor) / NULLIF(sum(amount_minor - tip_minor), 0), 1) FROM t), 0),
        'payments_in_period', (SELECT count(*) FROM public.payments p WHERE p.venue_id = v_venue AND p.kind = 'sale' AND p.status = 'recorded'
                                  AND p.created_at >= v_from AND p.created_at < v_to)::int),
      'by_method', COALESCE((SELECT jsonb_agg(jsonb_build_object('method', x.method, 'tips_minor', x.tips, 'payments', x.n) ORDER BY x.tips DESC)
                               FROM (SELECT method, sum(tip_minor)::bigint AS tips, count(*)::int AS n FROM t GROUP BY method) x), '[]'::jsonb),
      'by_waiter', COALESCE((SELECT jsonb_agg(jsonb_build_object('waiter', x.who, 'tips_minor', x.tips, 'payments', x.n,
                                                                  'avg_tip_minor', (x.tips / NULLIF(x.n, 0))::bigint) ORDER BY x.tips DESC)
                               FROM (SELECT COALESCE(w.display_name, public.reports_person(t.recorded_by, v_venue), 'Unknown') AS who,
                                            sum(t.tip_minor)::bigint AS tips, count(*)::int AS n
                                       FROM t LEFT JOIN public.waiters w ON w.id = t.waiter_id
                                      GROUP BY 1) x), '[]'::jsonb),
      'by_day', COALESCE((SELECT jsonb_agg(jsonb_build_object('day', x.day, 'tips_minor', x.tips, 'payments', x.n) ORDER BY x.day)
                            FROM (SELECT public.business_day(created_at) AS day, sum(tip_minor)::bigint AS tips, count(*)::int AS n
                                    FROM t GROUP BY 1) x), '[]'::jsonb))
  );
END;
$$;

-- ------------------------------------------------------------- 5. table turn time and spend

/**
 * Table checks opened in a period (take-away checks are left out: they are
 * not a table): how long a sitting lasts and what a check and a guest spend.
 * Only checks that sold something count. A sitting counts as turned when
 * the check was closed within 8 hours; one closed later or still open is
 * "left open" and not in the minutes. Guests come from the covers the
 * waiter entered: spend per guest uses only checks that have them.
 */
CREATE FUNCTION public.reports_tables(_from date, _to date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.reports_venue();
  v_from timestamptz;
  v_to timestamptz;
BEGIN
  PERFORM public.reports_check_range(_from, _to);
  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);
  RETURN (
    WITH checks AS (
      SELECT ts.id, t.table_number, ts.covers,
             extract(isodow FROM public.business_day(ts.opened_at))::int AS wd,
             (SELECT COALESCE(sum(public.reports_minor(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0))), 0)
                FROM public.completed_orders co WHERE co.table_session_id = ts.id)::bigint AS spend,
             CASE WHEN ts.closed_at IS NOT NULL THEN extract(epoch FROM ts.closed_at - ts.opened_at) / 60.0 END AS minutes
        FROM public.table_sessions ts JOIN public.tables t ON t.id = ts.table_id
       WHERE ts.venue_id = v_venue AND ts.opened_at >= v_from AND ts.opened_at < v_to
         AND NOT EXISTS (SELECT 1 FROM public.pickup_orders po WHERE po.check_id = ts.id)
    ), paid AS (SELECT * FROM checks WHERE spend > 0),
    turned AS (SELECT * FROM paid WHERE minutes IS NOT NULL AND minutes <= 480)
    SELECT jsonb_build_object(
      'from', _from, 'to', _to, 'currency', public.till_currency(v_venue),
      'summary', jsonb_build_object(
        'checks', (SELECT count(*) FROM paid)::int,
        'turned', (SELECT count(*) FROM turned)::int,
        'left_open', (SELECT count(*) FROM paid WHERE minutes IS NULL OR minutes > 480)::int,
        'avg_minutes', (SELECT round(avg(minutes)) FROM turned),
        'median_minutes', (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY minutes))::numeric) FROM turned),
        'p90_minutes', (SELECT round((percentile_cont(0.9) WITHIN GROUP (ORDER BY minutes))::numeric) FROM turned),
        'avg_spend_minor', (SELECT round(avg(spend))::bigint FROM paid),
        'median_spend_minor', (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY spend))::numeric)::bigint FROM paid),
        'spend_minor', COALESCE((SELECT sum(spend) FROM paid), 0)::bigint,
        'checks_with_guests', (SELECT count(*) FROM paid WHERE covers > 0)::int,
        'guests', COALESCE((SELECT sum(covers) FROM paid WHERE covers > 0), 0)::int,
        'spend_per_guest_minor', (SELECT round(sum(spend)::numeric / NULLIF(sum(covers), 0))::bigint FROM paid WHERE covers > 0)),
      'buckets', jsonb_build_array(
        jsonb_build_object('label', 'under_30', 'checks', (SELECT count(*) FROM turned WHERE minutes < 30)::int),
        jsonb_build_object('label', '30_60', 'checks', (SELECT count(*) FROM turned WHERE minutes >= 30 AND minutes < 60)::int),
        jsonb_build_object('label', '60_90', 'checks', (SELECT count(*) FROM turned WHERE minutes >= 60 AND minutes < 90)::int),
        jsonb_build_object('label', '90_120', 'checks', (SELECT count(*) FROM turned WHERE minutes >= 90 AND minutes < 120)::int),
        jsonb_build_object('label', 'over_120', 'checks', (SELECT count(*) FROM turned WHERE minutes >= 120)::int)),
      'by_table', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'table_number', x.table_number, 'checks', x.n, 'avg_minutes', x.avg_min, 'avg_spend_minor', x.avg_spend,
            'guests', x.guests, 'spend_per_guest_minor', x.per_guest) ORDER BY x.table_number)
          FROM (SELECT p.table_number, count(*)::int AS n,
                       (SELECT round(avg(u.minutes)) FROM turned u WHERE u.table_number = p.table_number) AS avg_min,
                       round(avg(p.spend))::bigint AS avg_spend,
                       COALESCE(sum(p.covers) FILTER (WHERE p.covers > 0), 0)::int AS guests,
                       round(sum(p.spend) FILTER (WHERE p.covers > 0)::numeric / NULLIF(sum(p.covers) FILTER (WHERE p.covers > 0), 0))::bigint AS per_guest
                  FROM paid p GROUP BY p.table_number) x), '[]'::jsonb),
      'by_weekday', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'weekday', x.wd, 'checks', x.n, 'avg_minutes', x.avg_min, 'avg_spend_minor', x.avg_spend) ORDER BY x.wd)
          FROM (SELECT p.wd, count(*)::int AS n,
                       (SELECT round(avg(u.minutes)) FROM turned u WHERE u.wd = p.wd) AS avg_min,
                       round(avg(p.spend))::bigint AS avg_spend
                  FROM paid p GROUP BY p.wd) x), '[]'::jsonb))
  );
END;
$$;

-- ------------------------------------------------------------- 6. pickup against table

/**
 * Orders sold in a period, split by where they came from: a table (waiter or
 * QR) or take-away. Orders, net sales (less tips and refunds), items, the
 * average per order, and per day. Take-away also says how many orders were
 * placed ahead (a slot on a later day), how many were cancelled and what they were worth.
 */
CREATE FUNCTION public.reports_channels(_from date, _to date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.reports_venue();
  v_from timestamptz;
  v_to timestamptz;
BEGIN
  PERFORM public.reports_check_range(_from, _to);
  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);
  RETURN (
    WITH s AS (
      SELECT co.id, co.created_at, public.business_day(co.created_at) AS day,
             public.reports_minor(co.total - COALESCE(co.tip_amount, 0) - COALESCE(co.refunded_amount, 0)) AS net,
             CASE WHEN po.id IS NULL THEN 'table' ELSE 'pickup' END AS channel,
             po.asap, po.pickup_at,
             (SELECT COALESCE(sum(oi.quantity - oi.voided_quantity), 0) FROM public.order_items oi WHERE oi.order_id = co.id)::int AS items
        FROM public.completed_orders co
        JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
        LEFT JOIN public.pickup_orders po ON po.order_id = co.id
       WHERE co.created_at >= v_from AND co.created_at < v_to
    )
    SELECT jsonb_build_object(
      'from', _from, 'to', _to, 'currency', public.till_currency(v_venue),
      'channels', (SELECT jsonb_agg(jsonb_build_object(
            'channel', c.channel,
            'orders', COALESCE(x.n, 0), 'net_minor', COALESCE(x.net, 0), 'items', COALESCE(x.items, 0),
            'avg_order_minor', CASE WHEN COALESCE(x.n, 0) > 0 THEN (x.net / x.n)::bigint ELSE 0 END,
            'share_pct', CASE WHEN COALESCE(t.net, 0) > 0 THEN round(100.0 * COALESCE(x.net, 0) / t.net, 1) ELSE 0 END)
            ORDER BY c.ord)
          FROM (VALUES ('table', 1), ('pickup', 2)) AS c(channel, ord)
          LEFT JOIN (SELECT channel, count(*)::int AS n, sum(net)::bigint AS net, sum(items)::int AS items FROM s GROUP BY channel) x
                 ON x.channel = c.channel
          CROSS JOIN (SELECT sum(net) AS net FROM s) t),
      'by_day', COALESCE((SELECT jsonb_agg(jsonb_build_object('day', d.day, 'table_minor', d.tbl, 'pickup_minor', d.pck,
                                                              'table_orders', d.tn, 'pickup_orders', d.pn) ORDER BY d.day)
                            FROM (SELECT day,
                                         COALESCE(sum(net) FILTER (WHERE channel = 'table'), 0)::bigint AS tbl,
                                         COALESCE(sum(net) FILTER (WHERE channel = 'pickup'), 0)::bigint AS pck,
                                         (count(*) FILTER (WHERE channel = 'table'))::int AS tn,
                                         (count(*) FILTER (WHERE channel = 'pickup'))::int AS pn
                                    FROM s GROUP BY day) d), '[]'::jsonb),
      'pickup', jsonb_build_object(
        'asap', (SELECT count(*) FROM s WHERE channel = 'pickup' AND asap)::int,
        'ahead', (SELECT count(*) FROM s WHERE channel = 'pickup' AND NOT asap)::int,
        'placed_for_later_day', (SELECT count(*) FROM s WHERE channel = 'pickup'
                                    AND public.business_day(pickup_at) > day)::int,
        'cancelled', (SELECT count(*) FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id
                       WHERE po.venue_id = v_venue AND o.status = 'cancelled' AND po.created_at >= v_from AND po.created_at < v_to)::int,
        'cancelled_minor', COALESCE((SELECT sum(public.reports_minor(o.total)) FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id
                       WHERE po.venue_id = v_venue AND o.status = 'cancelled' AND po.created_at >= v_from AND po.created_at < v_to), 0)::bigint))
  );
END;
$$;

-- ------------------------------------------------------------- 7. the export for the accountant

/**
 * Everything the accountant's export holds for a period of trading days
 * (at most 366), in one answer; the screen builds the CSV and the XLSX from it
 * (decimal comma and Bosnian headings for a restaurant in Bosnia and
 * Herzegovina, by default).
 *   daily      one row per trading day with sales, from E's till_totals (the same numbers as that day's Z
 *              report): orders, gross (at line prices, before discounts), discounts, net sales, VAT, the
 *              money received by method (less tips, less refunds), refunds, tips, cash tips, voided lines;
 *   vat        the VAT of each day by rate (calculated on the gross lines, as the Z report does);
 *   payments   the till's payments and refunds of the period (at most 20000), with the order numbers;
 *   items      sales by dish (reports_sales);
 *   exceptions the refunds, voids, cancels and discounts (reports_exceptions).
 * Not a fiscal document: the answer says so in `notice`.
 */
CREATE FUNCTION public.reports_accountant(_from date, _to date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.reports_venue();
  v_from timestamptz;
  v_to timestamptz;
  v_day date;
  v_s timestamptz;
  v_e timestamptz;
  v_t jsonb;
  v_daily jsonb := '[]'::jsonb;
  v_vat jsonb := '[]'::jsonb;
  v_pay jsonb;
  v_pay_total integer;
BEGIN
  PERFORM public.reports_check_range(_from, _to);
  SELECT starts_at INTO v_from FROM public.business_day_range(_from);
  SELECT ends_at INTO v_to FROM public.business_day_range(_to);

  FOR v_day IN SELECT g::date FROM generate_series(_from::timestamp, _to::timestamp, interval '1 day') g LOOP
    SELECT starts_at, ends_at INTO v_s, v_e FROM public.business_day_range(v_day);
    v_t := public.till_totals(v_venue, v_s, v_e, NULL);
    IF COALESCE((v_t #>> '{sales,orders}')::int, 0) > 0 OR COALESCE((v_t ->> 'refunds_minor')::bigint, 0) > 0
       OR v_t -> 'payments' <> '{}'::jsonb THEN
      v_daily := v_daily || jsonb_build_object(
        'day', v_day,
        'orders', COALESCE((v_t #>> '{sales,orders}')::int, 0),
        'checks', COALESCE((v_t #>> '{sales,checks}')::int, 0),
        'gross_minor', COALESCE((v_t #>> '{sales,gross_minor}')::bigint, 0),
        'discounts_minor', COALESCE((v_t #>> '{discounts,amount_minor}')::bigint, 0),
        'net_sales_minor', COALESCE((v_t ->> 'net_sales_minor')::bigint, 0),
        'vat_minor', COALESCE((SELECT sum((x ->> 'vat_minor')::bigint) FROM jsonb_array_elements(v_t -> 'vat') x), 0)::bigint,
        'payments', COALESCE(v_t -> 'payments', '{}'::jsonb),
        'refunds_minor', COALESCE((v_t ->> 'refunds_minor')::bigint, 0),
        'tips_minor', COALESCE((v_t ->> 'tips_minor')::bigint, 0),
        'cash_tips_minor', COALESCE((v_t #>> '{cash,cash_tips_minor}')::bigint, 0),
        'voids_minor', COALESCE((v_t #>> '{voids,amount_minor}')::bigint, 0),
        'voids_count', COALESCE((v_t #>> '{voids,count}')::int, 0));
      v_vat := v_vat || COALESCE((SELECT jsonb_agg(jsonb_build_object(
                 'day', v_day, 'rate_bp', (x ->> 'rate_bp')::int, 'gross_minor', (x ->> 'gross_minor')::bigint,
                 'net_minor', (x ->> 'net_minor')::bigint, 'vat_minor', (x ->> 'vat_minor')::bigint))
               FROM jsonb_array_elements(v_t -> 'vat') x), '[]'::jsonb);
    END IF;
  END LOOP;

  SELECT count(*)::int INTO v_pay_total FROM public.payments p
   WHERE p.venue_id = v_venue AND p.status = 'recorded' AND p.created_at >= v_from AND p.created_at < v_to;
  SELECT COALESCE(jsonb_agg(r.j ORDER BY r.at), '[]'::jsonb) INTO v_pay FROM (
    SELECT p.created_at AS at, jsonb_build_object(
             'at', p.created_at, 'day', public.business_day(p.created_at), 'kind', p.kind, 'method', p.method,
             'amount_minor', p.amount_minor, 'tip_minor', p.tip_minor,
             'channel', CASE WHEN EXISTS (SELECT 1 FROM public.pickup_orders po WHERE po.check_id = p.check_id) THEN 'pickup' ELSE 'table' END,
             'table_number', (SELECT t.table_number FROM public.table_sessions ts JOIN public.tables t ON t.id = ts.table_id WHERE ts.id = p.check_id),
             'orders', (SELECT string_agg(o.order_code, ', ' ORDER BY o.created_at) FROM public.orders o
                         WHERE o.table_session_id = p.check_id AND o.status <> 'cancelled'),
             'by', COALESCE((SELECT w.display_name FROM public.waiters w WHERE w.id = p.waiter_id), public.reports_person(p.recorded_by, v_venue)),
             'fiscal_receipt_number', p.fiscal_receipt_number, 'reason', p.reason) AS j
      FROM public.payments p
     WHERE p.venue_id = v_venue AND p.status = 'recorded' AND p.created_at >= v_from AND p.created_at < v_to
     ORDER BY p.created_at
     LIMIT 20000
  ) r;

  RETURN jsonb_build_object(
    'notice', 'Not a fiscal document. Totals from tirumi for the restaurant''s own control and its accountant; the fiscal daily report comes only from the fiscal device.',
    'venue_name', (SELECT name FROM public.venues WHERE id = v_venue),
    'currency', public.till_currency(v_venue),
    'jurisdiction', COALESCE((SELECT fiscal_jurisdiction FROM public.restaurant_settings WHERE venue_id = v_venue), 'ba-fbih'),
    'from', _from, 'to', _to, 'generated_at', now(),
    'daily', v_daily, 'vat', v_vat,
    'payments', v_pay, 'payments_total', v_pay_total, 'payments_truncated', v_pay_total > 20000,
    'items', public.reports_sales(_from, _to) -> 'items',
    'sales_totals', public.reports_sales(_from, _to) -> 'totals',
    'exceptions', public.reports_exceptions(_from, _to));
END;
$$;

/** Notes who downloaded which export and for which period (audit trail; no data is stored). */
CREATE FUNCTION public.reports_log_export(_kind text, _from date, _to date, _format text, _idempotency_key text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.reports_venue();
BEGIN
  IF _format NOT IN ('csv', 'xlsx') OR COALESCE(_kind, '') = '' OR char_length(_kind) > 40 THEN
    RAISE EXCEPTION 'Unknown export' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.reports_check_range(_from, _to);
  PERFORM public.write_audit('report.exported', 'report', NULL, NULL,
    jsonb_build_object('kind', _kind, 'format', _format, 'from', _from, 'to', _to), NULL, NULL, _idempotency_key);
  RETURN jsonb_build_object('logged', true, 'venue_id', v_venue);
END;
$$;

-- ------------------------------------------------------------- grants

REVOKE ALL ON FUNCTION public.reports_venue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reports_check_range(date, date, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reports_person(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reports_minor(numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reports_heat(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reports_sales(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reports_exceptions(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reports_tips(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reports_tables(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reports_channels(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reports_accountant(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reports_log_export(text, date, date, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.reports_venue() TO service_role;
GRANT EXECUTE ON FUNCTION public.reports_check_range(date, date, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.reports_person(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.reports_minor(numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.reports_heat(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reports_sales(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reports_exceptions(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reports_tips(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reports_tables(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reports_channels(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reports_accountant(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reports_log_export(text, date, date, text, text) TO authenticated, service_role;
