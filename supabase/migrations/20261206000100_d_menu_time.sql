-- Phase 1, workstream D: dayparts, the daily menu ("dnevni meni") and stock-based 86ing.
-- docs/architecture/phase1.md section 3D. References only the baseline, W0 and its own objects.
--
-- Decisions written down here (also in src/features/menu-time/model.ts):
--
-- * The clock. Everything here reads public.menu_time_now(): the setting
--   tirumi.now when a test sets it, now() otherwise. Times of day are the
--   restaurant's wall clock (Europe/Sarajevo, as the baseline's
--   business_day()); the business day turns at 05:00 (business_day()).
--
-- * Dayparts. A daypart runs on its days_of_week (1 = Monday … 7 = Sunday;
--   NULL = every day; an empty list = no day: its dishes are then served
--   only through a daily menu) from starts_at up to, not including, ends_at.
--   ends_at <= starts_at crosses midnight, and the night belongs to the day it
--   started on (Friday 22:00-02:00 runs Saturday 01:30). starts_at = ends_at
--   runs the whole day. A dish linked to no active daypart is always on
--   (today's behaviour); a dish linked to some is on while any of them runs.
--   An inactive daypart (is_active = false) is ignored, as if deleted. The
--   restriction applies only where the venue's feature 'dayparts' is on.
--
-- * The daily menu. A dish on today's (business day) published daily menu
--   is orderable all of today whatever its dayparts say; it is never made
--   orderable when it is sold out or switched off.
--   price_override_minor is stored and shown to the restaurant only: the
--   price the guest is charged comes from price_order_lines(), workstream A's
--   function, which this branch may not replace. So every guest and public
--   read shows price_minor = what the server charges (menu_item_unit_price),
--   never the override. public.daily_menu_price_override() gives the override
--   for the integrator to honour in price_order_lines() once A and D are on
--   main; until then an override is a note to the restaurant.
--
-- * "End of service" (staff_set_item_availability(_until => 'service')): the
--   end of the dish's own daypart that is running now (the latest end when
--   several run); else the end of the venue's daypart that is running now
--   (the earliest end); else the end of the business day (05:00 next
--   morning). 'day' = the end of the business day; 'tomorrow' = the end of
--   tomorrow's business day (off today and tomorrow, back the day after).
--
-- * Stock. menu_item_stock.remaining NULL = not counted. Each order line of
--   a counted dish takes its quantity (trigger on order_items, only where the
--   feature 'stock_86' is on); a line asking for more than is left refuses
--   the whole order with the menu's own sold-out error ('Unavailable: <dish>',
--   no_data_found, DETAIL = JSON array of dish ids). At 0 the dish is switched
--   off (is_available = false, closed_by_stock = true) and
--   item.availability_changed { reason: 'stock' } is emitted. Two orders for
--   the last portion: the row lock makes the second wait and then find
--   nothing left. stock_restore() gives back what a line took, at most once
--   (menu_item_stock_takes), and only into the same count (a reset or a new
--   count since then makes it a no-op); it switches the dish back on only if
--   stock switched it off. An order that becomes cancelled gives back its
--   lines that the kitchen had not started (status 'pending').
--   Combos count the combo line itself, not the dishes chosen inside it.

-- ----------------------------------------------------------------- clock

CREATE FUNCTION public.menu_time_now() RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(NULLIF(current_setting('tirumi.now', true), '')::timestamptz, now());
$$;

-- --------------------------------------------------------------- tables

ALTER TABLE public.menu_items ADD COLUMN unavailable_until timestamp with time zone;
COMMENT ON COLUMN public.menu_items.unavailable_until IS 'Sold out until then (end of service, day, tomorrow): staff_set_item_availability. Past = on again; nothing has to clear it.';

CREATE TABLE public.menu_dayparts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    name text NOT NULL,
    name_bs text,
    name_ar text,
    days_of_week smallint[],
    starts_at time without time zone NOT NULL,
    ends_at time without time zone NOT NULL,
    priority integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT menu_dayparts_name_check CHECK (char_length(btrim(name)) BETWEEN 1 AND 60
      AND COALESCE(char_length(name_bs), 0) <= 60 AND COALESCE(char_length(name_ar), 0) <= 60),
    CONSTRAINT menu_dayparts_days_check CHECK (days_of_week IS NULL OR days_of_week <@ '{1,2,3,4,5,6,7}'::smallint[])
);
CREATE INDEX idx_menu_dayparts_venue ON public.menu_dayparts (venue_id) WHERE is_active;
COMMENT ON TABLE public.menu_dayparts IS 'Times of day the menu changes (Breakfast 07:00-11:30). Written by admin_save_daypart / admin_delete_daypart only.';
COMMENT ON COLUMN public.menu_dayparts.days_of_week IS '1 = Monday … 7 = Sunday. NULL = every day; empty = no day (dishes only through a daily menu).';

CREATE TABLE public.menu_item_dayparts (
    menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
    daypart_id uuid NOT NULL REFERENCES public.menu_dayparts(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    PRIMARY KEY (menu_item_id, daypart_id)
);
CREATE INDEX idx_menu_item_dayparts_daypart ON public.menu_item_dayparts (daypart_id);

CREATE TABLE public.daily_menus (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    day date NOT NULL,
    title text NOT NULL DEFAULT 'Daily menu',
    title_bs text,
    title_ar text,
    note text,
    note_bs text,
    note_ar text,
    published boolean NOT NULL DEFAULT false,
    published_at timestamptz,
    updated_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (venue_id, day),
    CONSTRAINT daily_menus_text_check CHECK (char_length(btrim(title)) BETWEEN 1 AND 80
      AND COALESCE(char_length(title_bs), 0) <= 80 AND COALESCE(char_length(title_ar), 0) <= 80
      AND COALESCE(char_length(note), 0) <= 500
      AND COALESCE(char_length(note_bs), 0) <= 500 AND COALESCE(char_length(note_ar), 0) <= 500)
);
COMMENT ON TABLE public.daily_menus IS '"Dnevni meni": one per venue and business day. Published = on the guest menu and the website. Written by admin_save_daily_menu / admin_publish_daily_menu only.';

CREATE TABLE public.daily_menu_entries (
    daily_menu_id uuid NOT NULL REFERENCES public.daily_menus(id) ON DELETE CASCADE,
    menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    price_override_minor bigint CHECK (price_override_minor IS NULL OR price_override_minor >= 0),
    sort_order integer NOT NULL DEFAULT 0,
    PRIMARY KEY (daily_menu_id, menu_item_id)
);
CREATE INDEX idx_daily_menu_entries_item ON public.daily_menu_entries (menu_item_id);
COMMENT ON COLUMN public.daily_menu_entries.price_override_minor IS 'Stored and shown to the restaurant; NOT charged until price_order_lines() (workstream A) reads daily_menu_price_override(). Guests are shown the price they are charged.';

CREATE TABLE public.menu_item_stock (
    menu_item_id uuid PRIMARY KEY REFERENCES public.menu_items(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    remaining integer CHECK (remaining IS NULL OR remaining >= 0),
    reset_to integer CHECK (reset_to IS NULL OR reset_to >= 0),
    reset_policy text NOT NULL DEFAULT 'none' CHECK (reset_policy IN ('none', 'daily', 'service')),
    low_threshold integer CHECK (low_threshold IS NULL OR low_threshold >= 0),
    closed_by_stock boolean NOT NULL DEFAULT false,
    count_period integer NOT NULL DEFAULT 0,
    last_reset_day date,
    last_reset_at timestamptz,
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT menu_item_stock_reset_check CHECK (reset_policy = 'none' OR reset_to IS NOT NULL)
);
COMMENT ON TABLE public.menu_item_stock IS 'Portions left (NULL = not counted). Written by admin_set_stock, staff_adjust_stock, the order_items trigger, stock_restore and stock_daily_reset. Phase 2 may derive remaining from recipe stock; the 86 path stays.';
COMMENT ON COLUMN public.menu_item_stock.closed_by_stock IS 'Stock switched the dish off (is_available = false); only then does stock switch it back on.';
COMMENT ON COLUMN public.menu_item_stock.count_period IS 'Bumped by every new count (set, reset): a line taken under an older count is not given back into a newer one.';
COMMENT ON COLUMN public.menu_item_stock.reset_policy IS 'none | daily (once per business day) | service (once per business day and at the start of each of the venue''s dayparts).';

CREATE TABLE public.menu_item_stock_takes (
    order_item_id uuid PRIMARY KEY REFERENCES public.order_items(id) ON DELETE CASCADE,
    menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    quantity integer NOT NULL CHECK (quantity > 0),
    restored integer NOT NULL DEFAULT 0 CHECK (restored >= 0),
    count_period integer NOT NULL,
    taken_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT menu_item_stock_takes_restored_le_quantity CHECK (restored <= quantity)
);
COMMENT ON TABLE public.menu_item_stock_takes IS 'What each order line took from a counted dish, and how much of it was given back (stock_restore gives back at most once).';

CREATE TRIGGER update_menu_dayparts_updated_at BEFORE UPDATE ON public.menu_dayparts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_daily_menus_updated_at BEFORE UPDATE ON public.daily_menus
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.menu_item_dayparts
  FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('menu_item_id', 'menu_items', 'daypart_id', 'menu_dayparts');
CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.daily_menu_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('menu_item_id', 'menu_items', 'daily_menu_id', 'daily_menus');
CREATE TRIGGER ab_same_venue BEFORE INSERT OR UPDATE ON public.menu_item_stock
  FOR EACH ROW EXECUTE FUNCTION public.guard_same_venue('menu_item_id', 'menu_items');

CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.menu_dayparts
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.menu_item_dayparts
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.daily_menus
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.daily_menu_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.menu_item_stock
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();

-- Reads. Guests read dayparts and their dishes (the menu shows "from 12:00");
-- daily menus and stock reach guests through guest_get_menu_time() and
-- public_get_daily_menu() only (no override price, no counts). Writes: only
-- the SECURITY DEFINER functions below.
ALTER TABLE public.menu_dayparts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_dayparts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_menu_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_stock_takes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone reads the menu's dayparts" ON public.menu_dayparts FOR SELECT TO anon, authenticated
  USING (venue_id = (SELECT public.menu_venue()));
CREATE POLICY "Anyone reads which dishes are in a daypart" ON public.menu_item_dayparts FOR SELECT TO anon, authenticated
  USING (venue_id = (SELECT public.menu_venue()));
CREATE POLICY "Staff read daily menus" ON public.daily_menus FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read daily menu entries" ON public.daily_menu_entries FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read stock" ON public.menu_item_stock FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));

REVOKE ALL ON TABLE public.menu_dayparts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.menu_item_dayparts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.daily_menus FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.daily_menu_entries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.menu_item_stock FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.menu_item_stock_takes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.menu_dayparts TO anon, authenticated;
GRANT SELECT ON TABLE public.menu_item_dayparts TO anon, authenticated;
GRANT SELECT ON TABLE public.daily_menus TO authenticated;
GRANT SELECT ON TABLE public.daily_menu_entries TO authenticated;
GRANT SELECT ON TABLE public.menu_item_stock TO authenticated;
GRANT ALL ON TABLE public.menu_dayparts TO service_role;
GRANT ALL ON TABLE public.menu_item_dayparts TO service_role;
GRANT ALL ON TABLE public.daily_menus TO service_role;
GRANT ALL ON TABLE public.daily_menu_entries TO service_role;
GRANT ALL ON TABLE public.menu_item_stock TO service_role;
GRANT ALL ON TABLE public.menu_item_stock_takes TO service_role;

-- -------------------------------------------------------------- helpers

/** Each run of a daypart on the local days around _at: [starts_at, ends_at). */
CREATE FUNCTION public.daypart_occurrences(_dp public.menu_dayparts, _at timestamptz, _back integer DEFAULT 1, _ahead integer DEFAULT 0)
    RETURNS TABLE(starts_at timestamptz, ends_at timestamptz)
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT ((g.d + _dp.starts_at) AT TIME ZONE 'Europe/Sarajevo'),
         ((g.d + _dp.ends_at + CASE WHEN _dp.ends_at <= _dp.starts_at THEN interval '1 day' ELSE interval '0' END)
            AT TIME ZONE 'Europe/Sarajevo')
    FROM (SELECT ((_at AT TIME ZONE 'Europe/Sarajevo')::date + k) AS d
            FROM generate_series(-GREATEST(_back, 0), GREATEST(_ahead, 0)) AS k) g
   WHERE _dp.days_of_week IS NULL OR extract(isodow FROM g.d)::smallint = ANY (_dp.days_of_week)
   ORDER BY 1;
$$;

/** Whether the daypart runs at _at. */
CREATE FUNCTION public.daypart_is_on(_dp public.menu_dayparts, _at timestamptz DEFAULT NULL) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (SELECT 1 FROM public.daypart_occurrences(_dp, COALESCE(_at, public.menu_time_now()), 1, 0) o
                  WHERE COALESCE(_at, public.menu_time_now()) >= o.starts_at
                    AND COALESCE(_at, public.menu_time_now()) < o.ends_at);
$$;

/** When the run going on at _at ends (NULL when it is not on). */
CREATE FUNCTION public.daypart_current_end(_dp public.menu_dayparts, _at timestamptz DEFAULT NULL) RETURNS timestamptz
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT max(o.ends_at) FROM public.daypart_occurrences(_dp, COALESCE(_at, public.menu_time_now()), 1, 0) o
   WHERE COALESCE(_at, public.menu_time_now()) >= o.starts_at AND COALESCE(_at, public.menu_time_now()) < o.ends_at;
$$;

/** The next time the daypart starts after _at, within eight days (NULL: no day of the week). */
CREATE FUNCTION public.daypart_next_start(_dp public.menu_dayparts, _at timestamptz DEFAULT NULL) RETURNS timestamptz
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT min(o.starts_at) FROM public.daypart_occurrences(_dp, COALESCE(_at, public.menu_time_now()), 0, 8) o
   WHERE o.starts_at > COALESCE(_at, public.menu_time_now());
$$;

/** Whether a dish is on today's (business day) published daily menu. */
CREATE FUNCTION public.on_daily_menu(_menu_item_id uuid, _at timestamptz DEFAULT NULL) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (SELECT 1 FROM public.daily_menu_entries e
                   JOIN public.daily_menus m ON m.id = e.daily_menu_id
                  WHERE e.menu_item_id = _menu_item_id AND m.published
                    AND m.day = public.business_day(COALESCE(_at, public.menu_time_now())));
$$;

/**
 * The daypart rule alone: true when the dish is linked to no active daypart,
 * one of its dayparts runs at _at, or it is on today's published daily menu.
 */
CREATE FUNCTION public.menu_item_daypart_ok(_menu_item_id uuid, _at timestamptz DEFAULT NULL) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.menu_item_dayparts l JOIN public.menu_dayparts d ON d.id = l.daypart_id
                      WHERE l.menu_item_id = _menu_item_id AND d.is_active)
      OR EXISTS (SELECT 1 FROM public.menu_item_dayparts l JOIN public.menu_dayparts d ON d.id = l.daypart_id
                  WHERE l.menu_item_id = _menu_item_id AND d.is_active
                    AND public.daypart_is_on(d, COALESCE(_at, public.menu_time_now())))
      OR public.on_daily_menu(_menu_item_id, _at);
$$;

/** The next time the dish's dayparts make it orderable (NULL: on now, not restricted, or never). */
CREATE FUNCTION public.menu_item_next_start(_menu_item_id uuid, _at timestamptz DEFAULT NULL) RETURNS timestamptz
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN public.menu_item_daypart_ok(_menu_item_id, _at) THEN NULL ELSE
    (SELECT min(public.daypart_next_start(d, COALESCE(_at, public.menu_time_now())))
       FROM public.menu_item_dayparts l JOIN public.menu_dayparts d ON d.id = l.daypart_id
      WHERE l.menu_item_id = _menu_item_id AND d.is_active) END;
$$;

/** "End of service" for a dish at _at; see the head of this file. */
CREATE FUNCTION public.menu_item_service_end(_menu_item_id uuid, _at timestamptz DEFAULT NULL) RETURNS timestamptz
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_at timestamptz := COALESCE(_at, public.menu_time_now());
  v_venue uuid;
  v_end timestamptz;
BEGIN
  SELECT venue_id INTO v_venue FROM public.menu_items WHERE id = _menu_item_id;
  SELECT max(public.daypart_current_end(d, v_at)) INTO v_end
    FROM public.menu_item_dayparts l JOIN public.menu_dayparts d ON d.id = l.daypart_id
   WHERE l.menu_item_id = _menu_item_id AND d.is_active;
  IF v_end IS NULL THEN
    SELECT min(public.daypart_current_end(d, v_at)) INTO v_end
      FROM public.menu_dayparts d WHERE d.venue_id = v_venue AND d.is_active;
  END IF;
  IF v_end IS NULL THEN
    SELECT r.ends_at INTO v_end FROM public.business_day_range(public.business_day(v_at)) r;
  END IF;
  RETURN v_end;
END;
$$;

/** The override price of a dish on today's published daily menu (minor units), for the integrator; NULL = none. */
CREATE FUNCTION public.daily_menu_price_override(_menu_item_id uuid, _at timestamptz DEFAULT NULL) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT e.price_override_minor FROM public.daily_menu_entries e
    JOIN public.daily_menus m ON m.id = e.daily_menu_id
   WHERE e.menu_item_id = _menu_item_id AND m.published
     AND m.day = public.business_day(COALESCE(_at, public.menu_time_now()))
   LIMIT 1;
$$;

-- emit_event() and write_audit() take the venue from current_venue(); a
-- trigger (a guest's order, a scheduled reset) states it.
CREATE FUNCTION public.menu_time_emit(_venue uuid, _type text, _aggregate_type text, _aggregate_id uuid,
                                      _payload jsonb, _idempotency_key text DEFAULT NULL) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_prev text := COALESCE(current_setting('tirumi.venue', true), '');
BEGIN
  PERFORM set_config('tirumi.venue', _venue::text, true);
  PERFORM public.emit_event(_type, _aggregate_type, _aggregate_id, _payload, _idempotency_key);
  PERFORM set_config('tirumi.venue', v_prev, true);
END;
$$;

CREATE FUNCTION public.menu_time_audit(_venue uuid, _action text, _entity_type text, _entity_id uuid,
                                       _before jsonb, _after jsonb, _correlation_id text DEFAULT NULL) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_prev text := COALESCE(current_setting('tirumi.venue', true), '');
BEGIN
  PERFORM set_config('tirumi.venue', _venue::text, true);
  PERFORM public.write_audit(_action, _entity_type, _entity_id, _before, _after, NULL, NULL, _correlation_id);
  PERFORM set_config('tirumi.venue', v_prev, true);
END;
$$;

/**
 * Switches a dish on or off for D's own reasons. tirumi.menu_time_ctx tells
 * log_menu_item_availability() that the caller emits the event itself.
 */
CREATE FUNCTION public.menu_time_set_available(_menu_item_id uuid, _available boolean) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_changed boolean;
BEGIN
  PERFORM set_config('tirumi.menu_time_ctx', 'on', true);
  UPDATE public.menu_items SET is_available = _available
   WHERE id = _menu_item_id AND is_available IS DISTINCT FROM _available;
  v_changed := FOUND;
  PERFORM set_config('tirumi.menu_time_ctx', '', true);
  RETURN v_changed;
END;
$$;

-- ---------------------------------------- replaced: menu_item_orderable()

-- Same signature and meaning as before (is_available, available_from/to,
-- a window may cross midnight), plus: unavailable_until, stock at 0 (feature
-- 'stock_86'), dayparts and the daily menu (feature 'dayparts'). _at, when
-- given, is a time of day on the clock's date (the reco engine passes its own).
CREATE OR REPLACE FUNCTION public.menu_item_orderable(_item public.menu_items, _at time without time zone DEFAULT NULL::time without time zone) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH c AS (SELECT public.menu_time_now() AS now_ts),
  t AS (
    SELECT c.now_ts,
           COALESCE(_at, (c.now_ts AT TIME ZONE 'Europe/Sarajevo')::time) AS at,
           CASE WHEN _at IS NULL THEN c.now_ts
                ELSE (((c.now_ts AT TIME ZONE 'Europe/Sarajevo')::date + _at) AT TIME ZONE 'Europe/Sarajevo') END AS at_ts
      FROM c)
  SELECT _item.is_available
     AND (_item.unavailable_until IS NULL OR _item.unavailable_until <= t.now_ts)
     AND CASE
           WHEN _item.available_from IS NULL AND _item.available_to IS NULL THEN true
           WHEN _item.available_from IS NULL THEN t.at <= _item.available_to
           WHEN _item.available_to IS NULL THEN t.at >= _item.available_from
           WHEN _item.available_from <= _item.available_to
             THEN t.at BETWEEN _item.available_from AND _item.available_to
           -- Crosses midnight: 22:00–02:00 means after ten OR before two.
           ELSE t.at >= _item.available_from OR t.at <= _item.available_to
         END
     AND NOT EXISTS (SELECT 1 FROM public.menu_item_stock s
                      WHERE s.menu_item_id = _item.id AND s.remaining IS NOT NULL AND s.remaining <= 0
                        AND public.feature_enabled(_item.venue_id, 'stock_86'))
     AND (NOT public.feature_enabled(_item.venue_id, 'dayparts') OR public.menu_item_daypart_ok(_item.id, t.at_ts))
    FROM t;
$$;

-- -------------------------------- replaced: log_menu_item_availability()

-- As before (one history row per change of is_available, never blocking the
-- change), now with the dish's venue, and for a change made outside D's own
-- functions (the menu editor's switch): the event item.availability_changed
-- { reason: 'manual' }, and stock no longer owns the dish's "off".
CREATE OR REPLACE FUNCTION public.log_menu_item_availability() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.is_available IS DISTINCT FROM OLD.is_available THEN
    BEGIN
      INSERT INTO public.menu_item_availability_log(menu_item_id, is_available, changed_by, venue_id)
      VALUES (NEW.id, NEW.is_available, auth.uid(), NEW.venue_id);
    EXCEPTION WHEN others THEN
      RAISE WARNING 'availability history not recorded for %: %', NEW.id, SQLERRM;
    END;
    IF COALESCE(current_setting('tirumi.menu_time_ctx', true), '') <> 'on' THEN
      UPDATE public.menu_item_stock SET closed_by_stock = false WHERE menu_item_id = NEW.id AND closed_by_stock;
      BEGIN
        PERFORM public.menu_time_emit(NEW.venue_id, 'item.availability_changed', 'menu_item', NEW.id,
          jsonb_build_object('menu_item_id', NEW.id, 'available', NEW.is_available,
                             'until', NEW.unavailable_until, 'reason', 'manual'));
      EXCEPTION WHEN others THEN
        RAISE WARNING 'availability event not recorded for %: %', NEW.id, SQLERRM;
      END;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

-- ------------------------------------------------------------ item state

/**
 * What D says about one dish now, for guests and staff:
 * { menu_item_id, orderable, reason: 'manual'|'stock'|'until'|'daypart'|null,
 *   until, available_from, remaining, low_stock, on_daily_menu }.
 * remaining is the count for staff (_staff = true); for guests only when low.
 */
CREATE FUNCTION public.menu_time_item_state(_item public.menu_items, _staff boolean DEFAULT false) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_now timestamptz := public.menu_time_now();
  v_stock public.menu_item_stock;
  v_stock_on boolean := public.feature_enabled(_item.venue_id, 'stock_86');
  v_dayparts_on boolean := public.feature_enabled(_item.venue_id, 'dayparts');
  v_counted boolean;
  v_low boolean;
  v_reason text;
  v_daypart_ok boolean := true;
BEGIN
  SELECT * INTO v_stock FROM public.menu_item_stock WHERE menu_item_id = _item.id;
  v_counted := v_stock_on AND v_stock.remaining IS NOT NULL;
  v_low := v_counted AND v_stock.low_threshold IS NOT NULL AND v_stock.remaining <= v_stock.low_threshold;
  IF v_dayparts_on THEN
    v_daypart_ok := public.menu_item_daypart_ok(_item.id, v_now);
  END IF;
  v_reason := CASE
    WHEN NOT _item.is_available AND COALESCE(v_stock.closed_by_stock, false) THEN 'stock'
    WHEN NOT _item.is_available THEN 'manual'
    WHEN v_counted AND v_stock.remaining <= 0 THEN 'stock'
    WHEN _item.unavailable_until > v_now THEN 'until'
    WHEN NOT v_daypart_ok THEN 'daypart'
    ELSE NULL END;
  RETURN jsonb_build_object(
    'menu_item_id', _item.id,
    'orderable', public.menu_item_orderable(_item),
    'reason', v_reason,
    'until', CASE WHEN _item.unavailable_until > v_now THEN _item.unavailable_until END,
    'available_from', CASE WHEN v_reason = 'daypart' THEN public.menu_item_next_start(_item.id, v_now) END,
    'remaining', CASE WHEN v_counted AND (_staff OR v_low) THEN v_stock.remaining END,
    'low_stock', COALESCE(v_low, false),
    'on_daily_menu', public.on_daily_menu(_item.id, v_now));
END;
$$;

-- ------------------------------------------------------------- stock path

/** Takes an order line's portions from a counted dish; refuses the order when there are not enough. */
CREATE FUNCTION public.take_menu_item_stock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_stock public.menu_item_stock;
  v_left integer;
  v_name text;
BEGIN
  IF NEW.menu_item_id IS NULL OR COALESCE(NEW.quantity, 0) <= 0 THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_stock FROM public.menu_item_stock WHERE menu_item_id = NEW.menu_item_id;
  IF NOT FOUND OR v_stock.remaining IS NULL OR NOT public.feature_enabled(v_stock.venue_id, 'stock_86') THEN
    RETURN NULL;
  END IF;

  -- The row lock serialises two orders for the last portions: the second
  -- waits, then finds too few left and is refused.
  UPDATE public.menu_item_stock
     SET remaining = remaining - NEW.quantity, updated_at = now()
   WHERE menu_item_id = NEW.menu_item_id AND remaining IS NOT NULL AND remaining >= NEW.quantity
  RETURNING * INTO v_stock;
  IF NOT FOUND THEN
    SELECT * INTO v_stock FROM public.menu_item_stock WHERE menu_item_id = NEW.menu_item_id;
    IF v_stock.remaining IS NOT NULL THEN
      SELECT name INTO v_name FROM public.menu_items WHERE id = NEW.menu_item_id;
      RAISE EXCEPTION 'Unavailable: %', COALESCE(v_name, 'Unknown item')
        USING ERRCODE = 'no_data_found', DETAIL = jsonb_build_array(NEW.menu_item_id)::text,
              HINT = format('%s left', v_stock.remaining);
    END IF;
    RETURN NULL;
  END IF;
  v_left := v_stock.remaining;

  INSERT INTO public.menu_item_stock_takes(order_item_id, menu_item_id, venue_id, quantity, count_period)
  VALUES (NEW.id, NEW.menu_item_id, v_stock.venue_id, NEW.quantity, v_stock.count_period)
  ON CONFLICT (order_item_id) DO NOTHING;

  IF v_left = 0 AND public.menu_time_set_available(NEW.menu_item_id, false) THEN
    UPDATE public.menu_item_stock SET closed_by_stock = true WHERE menu_item_id = NEW.menu_item_id;
    PERFORM public.menu_time_emit(v_stock.venue_id, 'item.availability_changed', 'menu_item', NEW.menu_item_id,
      jsonb_build_object('menu_item_id', NEW.menu_item_id, 'available', false, 'until', NULL, 'reason', 'stock'));
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER zz_take_menu_item_stock AFTER INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.take_menu_item_stock();

/** Reopens a dish stock had closed once there is some again; returns whether it did. */
CREATE FUNCTION public.menu_time_reopen_if_stocked(_menu_item_id uuid, _idempotency_key text DEFAULT NULL) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_stock public.menu_item_stock;
BEGIN
  SELECT * INTO v_stock FROM public.menu_item_stock WHERE menu_item_id = _menu_item_id;
  IF NOT FOUND OR NOT v_stock.closed_by_stock OR (v_stock.remaining IS NOT NULL AND v_stock.remaining <= 0) THEN
    RETURN false;
  END IF;
  UPDATE public.menu_item_stock SET closed_by_stock = false WHERE menu_item_id = _menu_item_id;
  IF public.menu_time_set_available(_menu_item_id, true) THEN
    PERFORM public.menu_time_emit(v_stock.venue_id, 'item.availability_changed', 'menu_item', _menu_item_id,
      jsonb_build_object('menu_item_id', _menu_item_id, 'available', true, 'until', NULL, 'reason', 'stock'),
      _idempotency_key);
    RETURN true;
  END IF;
  RETURN false;
END;
$$;

/** Closes a counted dish at 0 (stock owns the "off" then); returns whether it did. */
CREATE FUNCTION public.menu_time_close_if_empty(_menu_item_id uuid, _idempotency_key text DEFAULT NULL) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_stock public.menu_item_stock;
BEGIN
  SELECT * INTO v_stock FROM public.menu_item_stock WHERE menu_item_id = _menu_item_id;
  IF NOT FOUND OR v_stock.remaining IS NULL OR v_stock.remaining > 0 THEN
    RETURN false;
  END IF;
  IF public.menu_time_set_available(_menu_item_id, false) THEN
    UPDATE public.menu_item_stock SET closed_by_stock = true WHERE menu_item_id = _menu_item_id;
    PERFORM public.menu_time_emit(v_stock.venue_id, 'item.availability_changed', 'menu_item', _menu_item_id,
      jsonb_build_object('menu_item_id', _menu_item_id, 'available', false, 'until', NULL, 'reason', 'stock'),
      _idempotency_key);
    RETURN true;
  END IF;
  RETURN false;
END;
$$;

/**
 * Gives back what an order line took (workstream E calls this on a void and a
 * cancel). At most what the line took, at most once in total, and only into
 * the count it was taken from. _quantity NULL = all of it.
 * Returns { order_item_id, restored, remaining, reopened, reason? }.
 */
CREATE FUNCTION public.stock_restore(_order_item_id uuid, _quantity integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_take public.menu_item_stock_takes;
  v_stock public.menu_item_stock;
  v_qty integer;
  v_reopened boolean := false;
BEGIN
  SELECT * INTO v_take FROM public.menu_item_stock_takes WHERE order_item_id = _order_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('order_item_id', _order_item_id, 'restored', 0, 'remaining', NULL,
                              'reopened', false, 'reason', 'not_counted');
  END IF;
  v_qty := LEAST(GREATEST(COALESCE(_quantity, v_take.quantity), 0), v_take.quantity - v_take.restored);
  IF v_qty = 0 THEN
    RETURN jsonb_build_object('order_item_id', _order_item_id, 'restored', 0, 'remaining', NULL,
                              'reopened', false, 'reason', 'nothing_left_to_restore');
  END IF;
  UPDATE public.menu_item_stock_takes SET restored = restored + v_qty WHERE order_item_id = _order_item_id;

  SELECT * INTO v_stock FROM public.menu_item_stock WHERE menu_item_id = v_take.menu_item_id FOR UPDATE;
  IF NOT FOUND OR v_stock.remaining IS NULL OR v_stock.count_period <> v_take.count_period THEN
    RETURN jsonb_build_object('order_item_id', _order_item_id, 'restored', 0, 'remaining', v_stock.remaining,
                              'reopened', false, 'reason', 'counted_again_since');
  END IF;
  UPDATE public.menu_item_stock SET remaining = remaining + v_qty, updated_at = now()
   WHERE menu_item_id = v_take.menu_item_id RETURNING * INTO v_stock;
  v_reopened := public.menu_time_reopen_if_stocked(v_take.menu_item_id);
  RETURN jsonb_build_object('order_item_id', _order_item_id, 'restored', v_qty, 'remaining', v_stock.remaining,
                            'reopened', v_reopened);
END;
$$;

/** A cancelled order gives back the lines the kitchen had not started. */
CREATE FUNCTION public.restore_stock_on_cancel() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_line record;
BEGIN
  FOR v_line IN
    SELECT oi.id, oi.quantity FROM public.order_items oi
      JOIN public.menu_item_stock_takes t ON t.order_item_id = oi.id
     WHERE oi.order_id = NEW.id AND oi.status = 'pending'
  LOOP
    PERFORM public.stock_restore(v_line.id, v_line.quantity);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE TRIGGER zz_restore_stock_on_cancel AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.status = 'cancelled'::public.order_status AND OLD.status IS DISTINCT FROM 'cancelled'::public.order_status)
  EXECUTE FUNCTION public.restore_stock_on_cancel();

/**
 * Starts a new count where one is due: 'daily' rows once per business day,
 * 'service' rows also when one of the venue's dayparts has started since
 * their last reset. Idempotent: run it as often as you like.
 * Returns { business_day, reset, reopened }.
 */
CREATE FUNCTION public.stock_daily_reset() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_now timestamptz := public.menu_time_now();
  v_day date := public.business_day(public.menu_time_now());
  v_row public.menu_item_stock;
  v_reset integer := 0;
  v_reopened integer := 0;
  v_venues jsonb := '{}'::jsonb;
  v_venue text;
BEGIN
  FOR v_row IN
    SELECT s.* FROM public.menu_item_stock s
     WHERE s.reset_policy <> 'none' AND s.reset_to IS NOT NULL
       AND (s.last_reset_day IS DISTINCT FROM v_day
            OR (s.reset_policy = 'service' AND EXISTS (
                  SELECT 1 FROM public.menu_dayparts d, LATERAL public.daypart_occurrences(d, v_now, 1, 0) o
                   WHERE d.venue_id = s.venue_id AND d.is_active
                     AND o.starts_at <= v_now AND o.starts_at > COALESCE(s.last_reset_at, '-infinity'::timestamptz))))
     ORDER BY s.menu_item_id
     FOR UPDATE OF s
  LOOP
    UPDATE public.menu_item_stock
       SET remaining = v_row.reset_to, count_period = count_period + 1,
           last_reset_day = v_day, last_reset_at = v_now, updated_at = now()
     WHERE menu_item_id = v_row.menu_item_id;
    v_reset := v_reset + 1;
    v_venues := jsonb_set(v_venues, ARRAY[v_row.venue_id::text],
                          to_jsonb(COALESCE((v_venues ->> v_row.venue_id::text)::int, 0) + 1));
    IF v_row.reset_to > 0 AND public.menu_time_reopen_if_stocked(v_row.menu_item_id) THEN
      v_reopened := v_reopened + 1;
    ELSIF v_row.reset_to = 0 THEN
      PERFORM public.menu_time_close_if_empty(v_row.menu_item_id);
    END IF;
  END LOOP;

  FOR v_venue IN SELECT jsonb_object_keys(v_venues) LOOP
    PERFORM public.menu_time_audit(v_venue::uuid, 'stock.reset', 'venue', v_venue::uuid, NULL,
      jsonb_build_object('business_day', v_day, 'dishes', (v_venues ->> v_venue)::int));
  END LOOP;
  RETURN jsonb_build_object('business_day', v_day, 'reset', v_reset, 'reopened', v_reopened);
END;
$$;

-- -------------------------------------------------------- shared checks

/** The dish, for someone who works at its restaurant (admin: _admin); sets the request's venue to it. */
CREATE FUNCTION public.menu_time_dish_for_staff(_menu_item_id uuid, _admin boolean) RETURNS public.menu_items
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_item public.menu_items;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_item FROM public.menu_items WHERE id = _menu_item_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dish not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF (_admin AND NOT public.can_admin(v_item.venue_id)) OR (NOT _admin AND NOT public.can_staff(v_item.venue_id)) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_item.venue_id);
  RETURN v_item;
END;
$$;

/** The request's restaurant, for one of its admins. */
CREATE FUNCTION public.menu_time_admin_venue() RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF auth.uid() IS NULL OR v_venue IS NULL OR NOT public.can_admin(v_venue) THEN
    RAISE EXCEPTION 'Only a manager of this restaurant can change this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  RETURN v_venue;
END;
$$;

CREATE FUNCTION public.menu_time_stock_json(_menu_item_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'menu_item_id', mi.id,
    'remaining', s.remaining, 'reset_to', s.reset_to, 'reset_policy', COALESCE(s.reset_policy, 'none'),
    'low_threshold', s.low_threshold, 'closed_by_stock', COALESCE(s.closed_by_stock, false),
    'is_available', mi.is_available, 'unavailable_until', mi.unavailable_until,
    'low_stock', s.remaining IS NOT NULL AND s.low_threshold IS NOT NULL AND s.remaining <= s.low_threshold,
    'orderable', public.menu_item_orderable(mi),
    'updated_at', s.updated_at)
    FROM public.menu_items mi LEFT JOIN public.menu_item_stock s ON s.menu_item_id = mi.id
   WHERE mi.id = _menu_item_id;
$$;

CREATE FUNCTION public.menu_time_daypart_json(_daypart_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'id', d.id, 'venue_id', d.venue_id, 'name', d.name, 'name_bs', d.name_bs, 'name_ar', d.name_ar,
    'days_of_week', to_jsonb(d.days_of_week),
    'starts_at', to_char(d.starts_at, 'HH24:MI'), 'ends_at', to_char(d.ends_at, 'HH24:MI'),
    'priority', d.priority, 'is_active', d.is_active,
    'item_ids', COALESCE((SELECT jsonb_agg(l.menu_item_id ORDER BY l.menu_item_id)
                            FROM public.menu_item_dayparts l WHERE l.daypart_id = d.id), '[]'::jsonb))
    FROM public.menu_dayparts d WHERE d.id = _daypart_id;
$$;

CREATE FUNCTION public.menu_time_daily_menu_json(_daily_menu_id uuid, _staff boolean) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'id', m.id, 'venue_id', m.venue_id, 'day', m.day, 'title', m.title, 'title_bs', m.title_bs, 'title_ar', m.title_ar,
    'note', m.note, 'note_bs', m.note_bs, 'note_ar', m.note_ar,
    'published', m.published, 'published_at', m.published_at,
    'currency', COALESCE((SELECT rs.currency FROM public.restaurant_settings rs WHERE rs.venue_id = m.venue_id), 'BAM'),
    'entries', COALESCE((
      SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'menu_item_id', e.menu_item_id, 'sort_order', e.sort_order,
               'name', mi.name, 'name_bs', mi.name_bs, 'name_ar', mi.name_ar,
               'description', mi.description, 'description_bs', mi.description_bs, 'description_ar', mi.description_ar,
               'image_url', mi.image_url,
               'price_minor', public.to_minor(public.menu_item_unit_price(mi))))
             || CASE WHEN _staff THEN jsonb_build_object('price_override_minor', e.price_override_minor) ELSE '{}'::jsonb END
             ORDER BY e.sort_order, mi.name)
        FROM public.daily_menu_entries e JOIN public.menu_items mi ON mi.id = e.menu_item_id
       WHERE e.daily_menu_id = m.id AND mi.deleted_at IS NULL), '[]'::jsonb))
    FROM public.daily_menus m WHERE m.id = _daily_menu_id;
$$;

/** For admin_save_daypart: which of these dishes are orderable now. */
CREATE FUNCTION public.menu_time_orderable_map(_ids uuid[]) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(jsonb_object_agg(mi.id, public.menu_item_orderable(mi)), '{}'::jsonb)
    FROM public.menu_items mi WHERE mi.id = ANY (COALESCE(_ids, '{}'::uuid[]));
$$;

/** Emits item.availability_changed { reason } for every dish whose orderable-now changed. */
CREATE FUNCTION public.menu_time_emit_flips(_venue uuid, _before jsonb, _reason text, _idempotency_key text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_after jsonb;
  v_id text;
BEGIN
  v_after := public.menu_time_orderable_map(ARRAY(SELECT k::uuid FROM jsonb_object_keys(COALESCE(_before, '{}'::jsonb)) k));
  FOR v_id IN SELECT k FROM jsonb_object_keys(v_after) k ORDER BY k LOOP
    IF (v_after ->> v_id) IS DISTINCT FROM (_before ->> v_id) THEN
      PERFORM public.menu_time_emit(_venue, 'item.availability_changed', 'menu_item', v_id::uuid,
        jsonb_build_object('menu_item_id', v_id::uuid, 'available', (v_after ->> v_id)::boolean,
                           'until', NULL, 'reason', _reason), _idempotency_key);
    END IF;
  END LOOP;
END;
$$;

-- ------------------------------------------------------------ admin RPCs

/**
 * Creates or changes a daypart and the dishes on it.
 * _daypart: { id?, name, name_bs?, name_ar?, days_of_week?: int[]|null,
 *             starts_at: 'HH:MM', ends_at: 'HH:MM', priority?, is_active?, item_ids: uuid[] }
 * Returns the daypart (menu_time_daypart_json) plus { replayed? }.
 */
CREATE FUNCTION public.admin_save_daypart(_daypart jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_replay jsonb;
  v_id uuid := NULLIF(_daypart ->> 'id', '')::uuid;
  v_old public.menu_dayparts;
  v_before jsonb;
  v_name text := btrim(COALESCE(_daypart ->> 'name', ''));
  v_days smallint[];
  v_starts time;
  v_ends time;
  v_items uuid[];
  v_bad integer;
  v_old_items uuid[] := '{}';
  v_result jsonb;
BEGIN
  IF jsonb_typeof(_daypart) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'A daypart is needed' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_id IS NOT NULL THEN
    SELECT * INTO v_old FROM public.menu_dayparts WHERE id = v_id;
    IF FOUND THEN PERFORM public.use_venue(v_old.venue_id); END IF;
  END IF;
  v_venue := public.menu_time_admin_venue();
  IF v_old.id IS NOT NULL AND v_old.venue_id <> v_venue THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_replay := public.idem_begin('admin_save_daypart', _idempotency_key, _daypart);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  IF char_length(v_name) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'A daypart needs a name of 1 to 60 characters' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  BEGIN
    v_starts := (_daypart ->> 'starts_at')::time;
    v_ends := (_daypart ->> 'ends_at')::time;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Start and end must be times like 07:00' USING ERRCODE = 'invalid_parameter_value';
  END;
  IF v_starts IS NULL OR v_ends IS NULL THEN
    RAISE EXCEPTION 'Start and end must be times like 07:00' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_typeof(_daypart -> 'days_of_week') = 'array' THEN
    SELECT array_agg(DISTINCT x::smallint ORDER BY x::smallint) INTO v_days
      FROM jsonb_array_elements_text(_daypart -> 'days_of_week') x;
    v_days := COALESCE(v_days, '{}'::smallint[]);
    IF NOT v_days <@ '{1,2,3,4,5,6,7}'::smallint[] THEN
      RAISE EXCEPTION 'Days of the week are 1 (Monday) to 7 (Sunday)' USING ERRCODE = 'invalid_parameter_value';
    END IF;
  END IF;
  SELECT COALESCE(array_agg(DISTINCT x::uuid), '{}') INTO v_items
    FROM jsonb_array_elements_text(COALESCE(_daypart -> 'item_ids', '[]'::jsonb)) x;
  SELECT count(*) INTO v_bad FROM unnest(v_items) i
   WHERE NOT EXISTS (SELECT 1 FROM public.menu_items mi WHERE mi.id = i AND mi.venue_id = v_venue AND mi.deleted_at IS NULL);
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'A dish on this daypart is not on this restaurant''s menu' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF v_old.id IS NOT NULL THEN
    SELECT COALESCE(array_agg(menu_item_id), '{}') INTO v_old_items FROM public.menu_item_dayparts WHERE daypart_id = v_old.id;
  END IF;
  v_before := public.menu_time_orderable_map(v_items || v_old_items);

  IF v_old.id IS NULL THEN
    INSERT INTO public.menu_dayparts(id, venue_id, name, name_bs, name_ar, days_of_week, starts_at, ends_at, priority, is_active)
    VALUES (COALESCE(v_id, gen_random_uuid()), v_venue, v_name,
            NULLIF(btrim(_daypart ->> 'name_bs'), ''), NULLIF(btrim(_daypart ->> 'name_ar'), ''),
            v_days, v_starts, v_ends, COALESCE((_daypart ->> 'priority')::int, 0),
            COALESCE((_daypart ->> 'is_active')::boolean, true))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.menu_dayparts
       SET name = v_name, name_bs = NULLIF(btrim(_daypart ->> 'name_bs'), ''), name_ar = NULLIF(btrim(_daypart ->> 'name_ar'), ''),
           days_of_week = v_days, starts_at = v_starts, ends_at = v_ends,
           priority = COALESCE((_daypart ->> 'priority')::int, priority),
           is_active = COALESCE((_daypart ->> 'is_active')::boolean, is_active)
     WHERE id = v_id;
  END IF;
  DELETE FROM public.menu_item_dayparts WHERE daypart_id = v_id AND menu_item_id <> ALL (v_items);
  INSERT INTO public.menu_item_dayparts(menu_item_id, daypart_id, venue_id)
  SELECT i, v_id, v_venue FROM unnest(v_items) i
  ON CONFLICT DO NOTHING;

  v_result := public.menu_time_daypart_json(v_id);
  PERFORM public.write_audit('daypart.saved', 'menu_daypart', v_id,
    CASE WHEN v_old.id IS NULL THEN NULL ELSE to_jsonb(v_old) || jsonb_build_object('item_ids', to_jsonb(v_old_items)) END,
    v_result, NULL, NULL, _idempotency_key);
  PERFORM public.emit_event('menu.changed', 'menu_daypart', v_id,
    jsonb_build_object('menu_item_ids', to_jsonb(ARRAY(SELECT DISTINCT x FROM unnest(v_items || v_old_items) x ORDER BY x))),
    _idempotency_key);
  PERFORM public.menu_time_emit_flips(v_venue, v_before, 'daypart', _idempotency_key);
  RETURN public.idem_finish('admin_save_daypart', _idempotency_key, v_result);
END;
$$;

/** Deletes a daypart (its dishes are then on all day again). Returns { id, deleted }. */
CREATE FUNCTION public.admin_delete_daypart(_daypart_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_replay jsonb;
  v_old public.menu_dayparts;
  v_before jsonb;
  v_items uuid[];
  v_result jsonb;
BEGIN
  SELECT * INTO v_old FROM public.menu_dayparts WHERE id = _daypart_id;
  IF FOUND THEN PERFORM public.use_venue(v_old.venue_id); END IF;
  v_venue := public.menu_time_admin_venue();
  IF v_old.id IS NOT NULL AND v_old.venue_id <> v_venue THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_replay := public.idem_begin('admin_delete_daypart', _idempotency_key, jsonb_build_object('id', _daypart_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_old.id IS NULL THEN
    RAISE EXCEPTION 'Daypart not found' USING ERRCODE = 'no_data_found';
  END IF;
  SELECT COALESCE(array_agg(menu_item_id ORDER BY menu_item_id), '{}') INTO v_items FROM public.menu_item_dayparts WHERE daypart_id = _daypart_id;
  v_before := public.menu_time_orderable_map(v_items);
  DELETE FROM public.menu_dayparts WHERE id = _daypart_id;
  v_result := jsonb_build_object('id', _daypart_id, 'deleted', true);
  PERFORM public.write_audit('daypart.deleted', 'menu_daypart', _daypart_id,
    to_jsonb(v_old) || jsonb_build_object('item_ids', to_jsonb(v_items)), NULL, NULL, NULL, _idempotency_key);
  PERFORM public.emit_event('menu.changed', 'menu_daypart', _daypart_id,
    jsonb_build_object('menu_item_ids', to_jsonb(v_items)), _idempotency_key);
  PERFORM public.menu_time_emit_flips(v_venue, v_before, 'daypart', _idempotency_key);
  RETURN public.idem_finish('admin_delete_daypart', _idempotency_key, v_result);
END;
$$;

/**
 * Creates or changes the daily menu of one day, with its dishes.
 * _menu: { day: 'YYYY-MM-DD' (default today's business day), title?, title_bs?, title_ar?, note?, note_bs?, note_ar?,
 *          published?: boolean (default: unchanged, new = false),
 *          entries: [{ menu_item_id, price_override_minor?: int|null, sort_order?: int }] }
 * Returns the menu as staff see it (menu_time_daily_menu_json, with price_override_minor).
 */
CREATE FUNCTION public.admin_save_daily_menu(_menu jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_replay jsonb;
  v_day date;
  v_old public.daily_menus;
  v_old_json jsonb;
  v_id uuid;
  v_published boolean;
  v_bad integer;
  v_items uuid[];
  v_old_items uuid[] := '{}';
  v_before jsonb;
  v_result jsonb;
BEGIN
  v_venue := public.menu_time_admin_venue();
  IF jsonb_typeof(_menu) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'A daily menu is needed' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_replay := public.idem_begin('admin_save_daily_menu', _idempotency_key, _menu);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  BEGIN
    v_day := COALESCE(NULLIF(_menu ->> 'day', '')::date, public.business_day(public.menu_time_now()));
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'The day must be a date like 2026-12-06' USING ERRCODE = 'invalid_parameter_value';
  END;
  IF jsonb_typeof(COALESCE(_menu -> 'entries', '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'entries must be a list' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT count(*) INTO v_bad FROM jsonb_array_elements(COALESCE(_menu -> 'entries', '[]'::jsonb)) e
   WHERE NOT EXISTS (SELECT 1 FROM public.menu_items mi
                      WHERE mi.id::text = e ->> 'menu_item_id' AND mi.venue_id = v_venue AND mi.deleted_at IS NULL)
      OR (e ? 'price_override_minor' AND e ->> 'price_override_minor' IS NOT NULL
          AND (e ->> 'price_override_minor')::numeric < 0);
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'A dish on this daily menu is not on this restaurant''s menu, or has a price below zero'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT COALESCE(array_agg(DISTINCT (e ->> 'menu_item_id')::uuid), '{}') INTO v_items
    FROM jsonb_array_elements(COALESCE(_menu -> 'entries', '[]'::jsonb)) e;

  SELECT * INTO v_old FROM public.daily_menus WHERE venue_id = v_venue AND day = v_day FOR UPDATE;
  IF v_old.id IS NOT NULL THEN
    v_old_json := public.menu_time_daily_menu_json(v_old.id, true);
    SELECT COALESCE(array_agg(menu_item_id), '{}') INTO v_old_items FROM public.daily_menu_entries WHERE daily_menu_id = v_old.id;
  END IF;
  v_before := public.menu_time_orderable_map(v_items || v_old_items);
  v_published := COALESCE((_menu ->> 'published')::boolean, v_old.published, false);

  IF v_old.id IS NULL THEN
    INSERT INTO public.daily_menus(venue_id, day, title, title_bs, title_ar, note, note_bs, note_ar, published, published_at, updated_by)
    VALUES (v_venue, v_day, COALESCE(NULLIF(btrim(_menu ->> 'title'), ''), 'Daily menu'),
            NULLIF(btrim(_menu ->> 'title_bs'), ''), NULLIF(btrim(_menu ->> 'title_ar'), ''), NULLIF(btrim(_menu ->> 'note'), ''),
            NULLIF(btrim(_menu ->> 'note_bs'), ''), NULLIF(btrim(_menu ->> 'note_ar'), ''),
            v_published, CASE WHEN v_published THEN now() END, auth.uid())
    RETURNING id INTO v_id;
  ELSE
    v_id := v_old.id;
    UPDATE public.daily_menus
       SET title = COALESCE(NULLIF(btrim(_menu ->> 'title'), ''), title),
           title_bs = CASE WHEN _menu ? 'title_bs' THEN NULLIF(btrim(_menu ->> 'title_bs'), '') ELSE title_bs END,
           title_ar = CASE WHEN _menu ? 'title_ar' THEN NULLIF(btrim(_menu ->> 'title_ar'), '') ELSE title_ar END,
           note = CASE WHEN _menu ? 'note' THEN NULLIF(btrim(_menu ->> 'note'), '') ELSE note END,
           note_bs = CASE WHEN _menu ? 'note_bs' THEN NULLIF(btrim(_menu ->> 'note_bs'), '') ELSE note_bs END,
           note_ar = CASE WHEN _menu ? 'note_ar' THEN NULLIF(btrim(_menu ->> 'note_ar'), '') ELSE note_ar END,
           published = v_published,
           published_at = CASE WHEN v_published AND NOT published THEN now() WHEN v_published THEN published_at END,
           updated_by = auth.uid()
     WHERE id = v_id;
  END IF;
  IF _menu ? 'entries' THEN
    DELETE FROM public.daily_menu_entries WHERE daily_menu_id = v_id;
    INSERT INTO public.daily_menu_entries(daily_menu_id, menu_item_id, venue_id, price_override_minor, sort_order)
    SELECT v_id, (e ->> 'menu_item_id')::uuid, v_venue,
           round((e ->> 'price_override_minor')::numeric)::bigint,
           COALESCE((e ->> 'sort_order')::int, (o.n)::int)
      FROM jsonb_array_elements(_menu -> 'entries') WITH ORDINALITY AS o(e, n)
    ON CONFLICT (daily_menu_id, menu_item_id) DO NOTHING;
  END IF;

  v_result := public.menu_time_daily_menu_json(v_id, true);
  PERFORM public.write_audit(CASE WHEN v_published AND NOT COALESCE(v_old.published, false) THEN 'daily_menu.published'
                                  WHEN NOT v_published AND COALESCE(v_old.published, false) THEN 'daily_menu.unpublished'
                                  ELSE 'daily_menu.saved' END,
    'daily_menu', v_id, v_old_json, v_result, NULL, NULL, _idempotency_key);
  IF v_published OR COALESCE(v_old.published, false) THEN
    PERFORM public.emit_event('menu.changed', 'daily_menu', v_id,
      jsonb_build_object('menu_item_ids', to_jsonb(ARRAY(SELECT DISTINCT x FROM unnest(v_items || v_old_items) x ORDER BY x))),
      _idempotency_key);
    PERFORM public.menu_time_emit_flips(v_venue, v_before, 'daypart', _idempotency_key);
  END IF;
  RETURN public.idem_finish('admin_save_daily_menu', _idempotency_key, v_result);
END;
$$;

/** admin_save_daily_menu with published = true. */
CREATE FUNCTION public.admin_publish_daily_menu(_menu jsonb, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN public.admin_save_daily_menu(COALESCE(_menu, '{}'::jsonb) || jsonb_build_object('published', true), _idempotency_key);
END;
$$;

/**
 * Sets a dish's count. _remaining NULL = stop counting. _reset_policy
 * 'none'|'daily'|'service' (NULL = 'none'); 'daily'/'service' need _reset_to.
 * Returns menu_time_stock_json(): { menu_item_id, remaining, reset_to, reset_policy, low_threshold,
 *   closed_by_stock, is_available, unavailable_until, low_stock, orderable, updated_at }.
 */
CREATE FUNCTION public.admin_set_stock(_menu_item_id uuid, _remaining integer, _reset_to integer, _reset_policy text,
                                       _low_threshold integer, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_item public.menu_items;
  v_replay jsonb;
  v_before jsonb;
  v_policy text := COALESCE(NULLIF(_reset_policy, ''), 'none');
  v_result jsonb;
  v_now timestamptz := public.menu_time_now();
BEGIN
  v_item := public.menu_time_dish_for_staff(_menu_item_id, true);
  v_replay := public.idem_begin('admin_set_stock', _idempotency_key, jsonb_build_object(
    'menu_item_id', _menu_item_id, 'remaining', _remaining, 'reset_to', _reset_to,
    'reset_policy', v_policy, 'low_threshold', _low_threshold));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_policy NOT IN ('none', 'daily', 'service') THEN
    RAISE EXCEPTION 'reset_policy is none, daily or service' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_policy <> 'none' AND _reset_to IS NULL THEN
    RAISE EXCEPTION 'A count that resets needs the number it resets to' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _remaining < 0 OR _reset_to < 0 OR _low_threshold < 0 THEN
    RAISE EXCEPTION 'Counts cannot be below zero' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_before := public.menu_time_stock_json(_menu_item_id);
  INSERT INTO public.menu_item_stock AS s (menu_item_id, venue_id, remaining, reset_to, reset_policy, low_threshold,
                                           count_period, last_reset_day, last_reset_at, updated_by, updated_at)
  VALUES (_menu_item_id, v_item.venue_id, _remaining, _reset_to, v_policy, _low_threshold,
          1, public.business_day(v_now), v_now, auth.uid(), now())
  ON CONFLICT (menu_item_id) DO UPDATE
     SET remaining = EXCLUDED.remaining, reset_to = EXCLUDED.reset_to, reset_policy = EXCLUDED.reset_policy,
         low_threshold = EXCLUDED.low_threshold, count_period = s.count_period + 1,
         last_reset_day = EXCLUDED.last_reset_day, last_reset_at = EXCLUDED.last_reset_at,
         updated_by = EXCLUDED.updated_by, updated_at = now();

  IF _remaining IS NULL OR _remaining > 0 THEN
    -- Some left, or not counted any more: stock no longer holds the dish off.
    PERFORM public.menu_time_reopen_if_stocked(_menu_item_id, _idempotency_key);
  ELSIF public.feature_enabled(v_item.venue_id, 'stock_86') THEN
    PERFORM public.menu_time_close_if_empty(_menu_item_id, _idempotency_key);
  END IF;

  v_result := public.menu_time_stock_json(_menu_item_id);
  PERFORM public.write_audit('stock.set', 'menu_item', _menu_item_id, v_before, v_result, NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('admin_set_stock', _idempotency_key, v_result);
END;
$$;

/** Quick +/− on a counted dish (kitchen display, waiter phone). Returns menu_time_stock_json(). */
CREATE FUNCTION public.staff_adjust_stock(_menu_item_id uuid, _delta integer, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_item public.menu_items;
  v_replay jsonb;
  v_before jsonb;
  v_stock public.menu_item_stock;
  v_result jsonb;
BEGIN
  v_item := public.menu_time_dish_for_staff(_menu_item_id, false);
  v_replay := public.idem_begin('staff_adjust_stock', _idempotency_key,
    jsonb_build_object('menu_item_id', _menu_item_id, 'delta', _delta));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF _delta IS NULL OR _delta = 0 OR abs(_delta) > 10000 THEN
    RAISE EXCEPTION 'Change the count by a whole number' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO v_stock FROM public.menu_item_stock WHERE menu_item_id = _menu_item_id FOR UPDATE;
  IF NOT FOUND OR v_stock.remaining IS NULL THEN
    RAISE EXCEPTION 'This dish is not counted. A manager sets a count first.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_before := public.menu_time_stock_json(_menu_item_id);
  UPDATE public.menu_item_stock SET remaining = GREATEST(remaining + _delta, 0), updated_by = auth.uid(), updated_at = now()
   WHERE menu_item_id = _menu_item_id;
  IF _delta > 0 THEN
    PERFORM public.menu_time_reopen_if_stocked(_menu_item_id, _idempotency_key);
  ELSIF public.feature_enabled(v_item.venue_id, 'stock_86') THEN
    PERFORM public.menu_time_close_if_empty(_menu_item_id, _idempotency_key);
  END IF;
  v_result := public.menu_time_stock_json(_menu_item_id);
  PERFORM public.write_audit('stock.adjusted', 'menu_item', _menu_item_id, v_before, v_result, NULL, NULL, _idempotency_key);
  RETURN public.idem_finish('staff_adjust_stock', _idempotency_key, v_result);
END;
$$;

/**
 * 86 a dish, or bring it back (kitchen display, waiter phone; any staff).
 * _until: 'service' | 'day' | 'tomorrow' (sold out until then; on again by
 * itself) | 'manual' (off until someone switches it on) | 'on' (back now:
 * clears the "until", switches it on, and a count at 0 stops being counted).
 * Returns { menu_item_id, available, until, reason, orderable } (reason 'manual').
 */
CREATE FUNCTION public.staff_set_item_availability(_menu_item_id uuid, _until text, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_item public.menu_items;
  v_replay jsonb;
  v_now timestamptz := public.menu_time_now();
  v_until timestamptz;
  v_available boolean;
  v_before jsonb;
  v_result jsonb;
BEGIN
  v_item := public.menu_time_dish_for_staff(_menu_item_id, false);
  v_before := jsonb_build_object('is_available', v_item.is_available, 'unavailable_until', v_item.unavailable_until);
  v_replay := public.idem_begin('staff_set_item_availability', _idempotency_key,
    jsonb_build_object('menu_item_id', _menu_item_id, 'until', _until));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  CASE _until
    WHEN 'service' THEN v_until := public.menu_item_service_end(_menu_item_id, v_now); v_available := true;
    WHEN 'day' THEN SELECT r.ends_at INTO v_until FROM public.business_day_range(public.business_day(v_now)) r; v_available := true;
    WHEN 'tomorrow' THEN SELECT r.ends_at INTO v_until FROM public.business_day_range(public.business_day(v_now) + 1) r; v_available := true;
    WHEN 'manual' THEN v_until := NULL; v_available := false;
    WHEN 'on' THEN v_until := NULL; v_available := true;
    ELSE RAISE EXCEPTION 'until is service, day, tomorrow, manual or on' USING ERRCODE = 'invalid_parameter_value';
  END CASE;

  PERFORM set_config('tirumi.menu_time_ctx', 'on', true);
  UPDATE public.menu_items SET is_available = v_available, unavailable_until = v_until WHERE id = _menu_item_id;
  PERFORM set_config('tirumi.menu_time_ctx', '', true);
  UPDATE public.menu_item_stock
     SET closed_by_stock = false,
         remaining = CASE WHEN _until = 'on' AND remaining IS NOT NULL AND remaining <= 0 THEN NULL ELSE remaining END,
         updated_at = now()
   WHERE menu_item_id = _menu_item_id;

  SELECT * INTO v_item FROM public.menu_items WHERE id = _menu_item_id;
  v_result := jsonb_build_object('menu_item_id', _menu_item_id, 'available', _until = 'on',
    'until', v_until, 'reason', 'manual', 'orderable', public.menu_item_orderable(v_item));
  PERFORM public.write_audit('menu_item.availability_set', 'menu_item', _menu_item_id,
    v_before, v_result, NULL, NULL, _idempotency_key);
  PERFORM public.emit_event('item.availability_changed', 'menu_item', _menu_item_id,
    jsonb_build_object('menu_item_id', _menu_item_id, 'available', _until = 'on', 'until', v_until, 'reason', 'manual'),
    _idempotency_key);
  RETURN public.idem_finish('staff_set_item_availability', _idempotency_key, v_result);
END;
$$;

-- ----------------------------------------------------------- guest reads

/**
 * Everything the guest menu needs from D in one call (anyone; the menu's restaurant):
 * { venue_id, now, business_day, time_zone, dayparts_enabled, stock_enabled,
 *   dayparts: [{ id, name, name_bs, name_ar, days_of_week, starts_at, ends_at, priority,
 *                on_now, current_ends_at, next_starts_at, item_ids }],   -- active ones; [] when dayparts are off
 *   items: [menu_time_item_state() of every dish D affects: on a daypart, counted, sold out until, switched off, on the daily menu],
 *   daily_menu: { id, day, title, title_bs, title_ar, note, note_bs, note_ar, currency,
 *                 entries: [{ menu_item_id, sort_order, name…, price_minor }] } | null }
 * price_minor is what the guest is charged; the override is not shown (see the head of this file).
 */
CREATE FUNCTION public.guest_get_menu_time() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.menu_venue();
  v_now timestamptz := public.menu_time_now();
  v_dayparts_on boolean;
  v_stock_on boolean;
  v_menu_id uuid;
BEGIN
  IF v_venue IS NULL THEN
    RETURN NULL;
  END IF;
  v_dayparts_on := public.feature_enabled(v_venue, 'dayparts');
  v_stock_on := public.feature_enabled(v_venue, 'stock_86');
  SELECT id INTO v_menu_id FROM public.daily_menus
   WHERE venue_id = v_venue AND day = public.business_day(v_now) AND published;
  RETURN jsonb_build_object(
    'venue_id', v_venue,
    'now', v_now,
    'business_day', public.business_day(v_now),
    'time_zone', 'Europe/Sarajevo',
    'dayparts_enabled', v_dayparts_on,
    'stock_enabled', v_stock_on,
    'dayparts', CASE WHEN NOT v_dayparts_on THEN '[]'::jsonb ELSE COALESCE((
      SELECT jsonb_agg(public.menu_time_daypart_json(d.id)
               || jsonb_build_object('on_now', public.daypart_is_on(d, v_now),
                                     'current_ends_at', public.daypart_current_end(d, v_now),
                                     'next_starts_at', public.daypart_next_start(d, v_now))
               ORDER BY d.priority DESC, d.starts_at, d.name)
        FROM public.menu_dayparts d WHERE d.venue_id = v_venue AND d.is_active), '[]'::jsonb) END,
    'items', COALESCE((
      SELECT jsonb_agg(public.menu_time_item_state(mi, false) ORDER BY mi.sort_order, mi.name)
        FROM public.menu_items mi
       WHERE mi.venue_id = v_venue AND mi.deleted_at IS NULL
         AND (NOT mi.is_available
              OR mi.unavailable_until > v_now
              OR (v_stock_on AND EXISTS (SELECT 1 FROM public.menu_item_stock s WHERE s.menu_item_id = mi.id AND s.remaining IS NOT NULL))
              OR (v_dayparts_on AND EXISTS (SELECT 1 FROM public.menu_item_dayparts l JOIN public.menu_dayparts d ON d.id = l.daypart_id
                                            WHERE l.menu_item_id = mi.id AND d.is_active))
              OR EXISTS (SELECT 1 FROM public.daily_menu_entries e WHERE e.daily_menu_id = v_menu_id AND e.menu_item_id = mi.id))),
      '[]'::jsonb),
    'daily_menu', CASE WHEN v_menu_id IS NULL THEN NULL ELSE public.menu_time_daily_menu_json(v_menu_id, false) END);
END;
$$;

/**
 * The published daily menu for the restaurant's website (anyone).
 * _venue: slug or id (NULL: the request's restaurant); _day: NULL = today's business day.
 * Returns menu_time_daily_menu_json() without override prices, or NULL when nothing is published.
 */
CREATE FUNCTION public.public_get_daily_menu(_venue text DEFAULT NULL, _day date DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_id uuid;
BEGIN
  IF NULLIF(btrim(_venue), '') IS NULL THEN
    v_venue := public.menu_venue();
  ELSE
    SELECT id INTO v_venue FROM public.venues WHERE slug = _venue OR id::text = _venue;
  END IF;
  IF v_venue IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT id INTO v_id FROM public.daily_menus
   WHERE venue_id = v_venue AND published AND day = COALESCE(_day, public.business_day(public.menu_time_now()));
  IF v_id IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN public.menu_time_daily_menu_json(v_id, false);
END;
$$;

-- ------------------------------------------------------------- the job

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      -- Often, because 'service' counts reset at each daypart's start; a
      -- 'daily' count still resets once per business day (the function is idempotent).
      EXECUTE $q$SELECT cron.schedule('tirumi-stock-reset', '*/10 * * * *', 'SELECT public.stock_daily_reset()')$q$;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron is installed but tirumi-stock-reset could not be scheduled (%)', SQLERRM;
    END;
  ELSE
    RAISE NOTICE 'pg_cron is not available: run public.stock_daily_reset() from another scheduler';
  END IF;
END $cron$;

-- ---------------------------------------------------------------- grants

REVOKE ALL ON FUNCTION public.menu_time_now() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.daypart_occurrences(public.menu_dayparts, timestamptz, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.daypart_is_on(public.menu_dayparts, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.daypart_current_end(public.menu_dayparts, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.daypart_next_start(public.menu_dayparts, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.on_daily_menu(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.menu_item_daypart_ok(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.menu_item_next_start(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.menu_item_service_end(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guest_get_menu_time() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.public_get_daily_menu(text, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.menu_time_now() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.daypart_occurrences(public.menu_dayparts, timestamptz, integer, integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.daypart_is_on(public.menu_dayparts, timestamptz) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.daypart_current_end(public.menu_dayparts, timestamptz) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.daypart_next_start(public.menu_dayparts, timestamptz) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.on_daily_menu(uuid, timestamptz) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.menu_item_daypart_ok(uuid, timestamptz) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.menu_item_next_start(uuid, timestamptz) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.menu_item_service_end(uuid, timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_get_menu_time() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_get_daily_menu(text, date) TO anon, authenticated, service_role;

-- Internal: only other functions (as their owner) and the server.
REVOKE ALL ON FUNCTION public.daily_menu_price_override(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_emit(uuid, text, text, uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_audit(uuid, text, text, uuid, jsonb, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_set_available(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_item_state(public.menu_items, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.take_menu_item_stock() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_reopen_if_stocked(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_close_if_empty(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.stock_restore(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_stock_on_cancel() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.stock_daily_reset() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_dish_for_staff(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_admin_venue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_stock_json(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_daypart_json(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_daily_menu_json(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_orderable_map(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.menu_time_emit_flips(uuid, jsonb, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.daily_menu_price_override(uuid, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_emit(uuid, text, text, uuid, jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_audit(uuid, text, text, uuid, jsonb, jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_set_available(uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_item_state(public.menu_items, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.take_menu_item_stock() TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_reopen_if_stocked(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_close_if_empty(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.stock_restore(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_stock_on_cancel() TO service_role;
GRANT EXECUTE ON FUNCTION public.stock_daily_reset() TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_dish_for_staff(uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_admin_venue() TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_stock_json(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_daypart_json(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_daily_menu_json(uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_orderable_map(uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_emit_flips(uuid, jsonb, text, text) TO service_role;

-- Staff and admin writes: the functions check who is asking.
REVOKE ALL ON FUNCTION public.admin_save_daypart(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_delete_daypart(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_daily_menu(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_publish_daily_menu(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_stock(uuid, integer, integer, text, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_adjust_stock(uuid, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_set_item_availability(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_daypart(jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_daypart(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_daily_menu(jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_publish_daily_menu(jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_stock(uuid, integer, integer, text, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_adjust_stock(uuid, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_set_item_availability(uuid, text, text) TO authenticated, service_role;
