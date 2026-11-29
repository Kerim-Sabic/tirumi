# Resetting the floor after a demo or rehearsal

After a demo or a staff rehearsal, every table is still open and the test
orders are still waiting to be paid. This page frees them all at once, so that
real service starts with an empty floor.

`supabase/tests/demo-reset.test.ts` reads the SQL below straight from this
file and runs it against a test database. What you paste is exactly what was
tested. If you edit the SQL here, run that test again.

### Free every table before a demo or rehearsal

**Never during service.** The reset ends every open table and cancels every
unpaid order on those tables. The app can do the same thing one table at a
time: Orders → cancel each unpaid order with a reason, then Tables → **Free**.
Paid orders stay exactly as they are, and nothing is deleted. Cancelled orders
keep the reason "Demo reset" and do not count in sales figures.

Run it in the restaurant's Supabase project (SQL editor) as the project owner.

```sql
-- 1. What is open now (read-only).
SELECT
  (SELECT count(*) FROM public.table_sessions WHERE is_active) AS open_tables,
  (SELECT count(*) FROM public.orders o JOIN public.table_sessions s ON s.id = o.table_session_id
    WHERE s.is_active AND o.status <> 'cancelled'
      AND o.payment_status NOT IN ('paid', 'refunded', 'partially_refunded')) AS unpaid_orders_to_cancel,
  (SELECT count(*) FROM public.orders o JOIN public.table_sessions s ON s.id = o.table_session_id
    WHERE s.is_active AND o.payment_status = 'paid') AS paid_orders_left_alone;

-- 2. The reset, in one transaction.
DO $reset$
DECLARE
  v_orders int;
  v_tables int;
BEGIN
  -- The same authorised context close_stale_orders() uses to cancel orders.
  PERFORM set_config('tirumi.financial_ctx', 'on', true);

  UPDATE public.orders o
     SET status = 'cancelled', cancelled_at = now(), cancel_reason = 'Demo reset'
    FROM public.table_sessions s
   WHERE s.id = o.table_session_id AND s.is_active
     AND o.status <> 'cancelled'
     AND o.payment_status NOT IN ('paid', 'refunded', 'partially_refunded');
  GET DIAGNOSTICS v_orders = ROW_COUNT;

  UPDATE public.waiter_calls SET status = 'resolved', resolved_at = now()
   WHERE status <> 'resolved'
     AND table_session_id IN (SELECT id FROM public.table_sessions WHERE is_active);
  UPDATE public.bill_requests SET status = 'resolved', resolved_at = now()
   WHERE status <> 'resolved'
     AND table_session_id IN (SELECT id FROM public.table_sessions WHERE is_active);

  UPDATE public.table_sessions SET is_active = false, closed_at = now() WHERE is_active;
  GET DIAGNOSTICS v_tables = ROW_COUNT;

  RAISE NOTICE 'Demo reset: % orders cancelled, % tables freed', v_orders, v_tables;
END
$reset$;

-- 3. Check: expect 0.
SELECT count(*) AS open_tables FROM public.table_sessions WHERE is_active;
```

Phones that were on those tables notice at their next check, within a minute,
and the guests need to scan again.
