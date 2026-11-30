-- The menu's live signal: a guest's open menu hears within seconds that what
-- it can order may have changed (a dish sold out, a count at 0, a menu time
-- switched), instead of at its next timed read.
--
-- menu_items is not on the realtime feed, and should not be: its rows carry
-- costs and notes guests never see. Instead one tiny row per restaurant,
-- (venue_id, changed_at), is bumped whenever what guests can order may have
-- changed, and that row is on the feed. A screen that hears it reads
-- guest_get_menu_time() again (src/features/menu-time/menu-time-signal.ts);
-- the row itself says nothing but "something changed, at this time": no dish,
-- no name, no count.
--
-- What bumps it (row triggers, so a statement that touches nothing relevant
-- costs nothing; at most one bump per transaction, so a statement that
-- changes forty dishes bumps once):
--   menu_items          is_available or unavailable_until changes
--   menu_item_stock     a count crosses 0 or its low threshold, either way
--                       (inserted or deleted at 0 or low too)
--   daily_menus         published or unpublished, or a published one moves day
--                       or is deleted; daily_menu_entries of a published menu
--   menu_dayparts       saved, deleted or switched; menu_item_dayparts changed
--   venue_features      a feature switched (on, off, or its row removed)
--
-- Read by anyone for the menu's restaurant only (menu_items' own rule:
-- venue_id = menu_venue()). On the supabase_realtime publication where it
-- exists (the baseline's and B's pattern), so PGlite applies it unchanged; the
-- offline demo turns every table on that publication into its own live feed
-- (src/demo/backend/sql/post.sql).

CREATE TABLE public.menu_time_signals (
    venue_id uuid NOT NULL DEFAULT public.current_venue() PRIMARY KEY REFERENCES public.venues(id) ON DELETE CASCADE,
    changed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.menu_time_signals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone reads the menu's signal" ON public.menu_time_signals FOR SELECT
  USING (venue_id = (SELECT public.menu_venue()));
REVOKE ALL ON TABLE public.menu_time_signals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.menu_time_signals TO anon, authenticated;
GRANT ALL ON TABLE public.menu_time_signals TO service_role;

INSERT INTO public.menu_time_signals(venue_id) SELECT id FROM public.venues ON CONFLICT (venue_id) DO NOTHING;

/**
 * Bump a restaurant's signal, once per transaction: a second change in the
 * same transaction finds changed_at already at now() and writes nothing.
 * Nothing for a restaurant that is being deleted.
 */
CREATE FUNCTION public.menu_time_signal(_venue uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF _venue IS NULL OR NOT EXISTS (SELECT 1 FROM public.venues WHERE id = _venue) THEN
    RETURN;
  END IF;
  INSERT INTO public.menu_time_signals AS s (venue_id, changed_at) VALUES (_venue, now())
  ON CONFLICT (venue_id) DO UPDATE SET changed_at = EXCLUDED.changed_at
   WHERE s.changed_at IS DISTINCT FROM EXCLUDED.changed_at;
END;
$$;

/** Where a count stands for a guest: 0 plenty or not counted, 1 low, 2 none left. */
CREATE FUNCTION public.menu_time_stock_band(_remaining integer, _low_threshold integer) RETURNS integer
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT CASE
    WHEN _remaining IS NULL THEN 0
    WHEN _remaining <= 0 THEN 2
    WHEN _low_threshold IS NOT NULL AND _remaining <= _low_threshold THEN 1
    ELSE 0 END;
$$;

/** The row trigger behind every cause: the WHEN clause on each trigger decides; this bumps the row's restaurant. */
CREATE FUNCTION public.menu_time_signal_on_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_menu uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_venue := OLD.venue_id;
  ELSE
    v_venue := NEW.venue_id;
  END IF;
  -- A daily menu's dishes matter to guests only while that menu is published.
  IF TG_TABLE_NAME = 'daily_menu_entries' THEN
    IF TG_OP = 'DELETE' THEN v_menu := OLD.daily_menu_id; ELSE v_menu := NEW.daily_menu_id; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.daily_menus WHERE id = v_menu AND published)
       AND NOT (TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM public.daily_menus WHERE id = OLD.daily_menu_id AND published)) THEN
      RETURN NULL;
    END IF;
  END IF;
  PERFORM public.menu_time_signal(v_venue);
  RETURN NULL;
END;
$$;

-- A dish sold out, back on, or sold out until later.
CREATE TRIGGER zz_menu_time_signal AFTER UPDATE OF is_available, unavailable_until ON public.menu_items
  FOR EACH ROW
  WHEN (OLD.is_available IS DISTINCT FROM NEW.is_available OR OLD.unavailable_until IS DISTINCT FROM NEW.unavailable_until)
  EXECUTE FUNCTION public.menu_time_signal_on_change();

-- A count crossing 0 or its low threshold, either way.
CREATE TRIGGER zz_menu_time_signal_ins AFTER INSERT ON public.menu_item_stock
  FOR EACH ROW WHEN (public.menu_time_stock_band(NEW.remaining, NEW.low_threshold) <> 0)
  EXECUTE FUNCTION public.menu_time_signal_on_change();
CREATE TRIGGER zz_menu_time_signal_upd AFTER UPDATE OF remaining, low_threshold ON public.menu_item_stock
  FOR EACH ROW
  WHEN (public.menu_time_stock_band(OLD.remaining, OLD.low_threshold) <> public.menu_time_stock_band(NEW.remaining, NEW.low_threshold))
  EXECUTE FUNCTION public.menu_time_signal_on_change();
CREATE TRIGGER zz_menu_time_signal_del AFTER DELETE ON public.menu_item_stock
  FOR EACH ROW WHEN (public.menu_time_stock_band(OLD.remaining, OLD.low_threshold) <> 0)
  EXECUTE FUNCTION public.menu_time_signal_on_change();

-- A daily menu published or unpublished (or a published one moved or deleted), and its dishes while published.
CREATE TRIGGER zz_menu_time_signal_ins AFTER INSERT ON public.daily_menus
  FOR EACH ROW WHEN (NEW.published)
  EXECUTE FUNCTION public.menu_time_signal_on_change();
CREATE TRIGGER zz_menu_time_signal_upd AFTER UPDATE OF published, day ON public.daily_menus
  FOR EACH ROW
  WHEN ((OLD.published OR NEW.published) AND (OLD.published IS DISTINCT FROM NEW.published OR OLD.day IS DISTINCT FROM NEW.day))
  EXECUTE FUNCTION public.menu_time_signal_on_change();
CREATE TRIGGER zz_menu_time_signal_del AFTER DELETE ON public.daily_menus
  FOR EACH ROW WHEN (OLD.published)
  EXECUTE FUNCTION public.menu_time_signal_on_change();
CREATE TRIGGER zz_menu_time_signal AFTER INSERT OR UPDATE OR DELETE ON public.daily_menu_entries
  FOR EACH ROW EXECUTE FUNCTION public.menu_time_signal_on_change();

-- A menu time saved, deleted or switched, or its dishes changed.
CREATE TRIGGER zz_menu_time_signal AFTER INSERT OR UPDATE OR DELETE ON public.menu_dayparts
  FOR EACH ROW EXECUTE FUNCTION public.menu_time_signal_on_change();
CREATE TRIGGER zz_menu_time_signal AFTER INSERT OR UPDATE OR DELETE ON public.menu_item_dayparts
  FOR EACH ROW EXECUTE FUNCTION public.menu_time_signal_on_change();

-- A feature switched.
CREATE TRIGGER zz_menu_time_signal AFTER INSERT OR DELETE ON public.venue_features
  FOR EACH ROW EXECUTE FUNCTION public.menu_time_signal_on_change();
CREATE TRIGGER zz_menu_time_signal_upd AFTER UPDATE OF enabled ON public.venue_features
  FOR EACH ROW WHEN (OLD.enabled IS DISTINCT FROM NEW.enabled)
  EXECUTE FUNCTION public.menu_time_signal_on_change();

-- On the live feed where the project has one (not on PGlite's bare database).
DO $pub$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.menu_time_signals; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $pub$;

REVOKE ALL ON FUNCTION public.menu_time_signal(uuid) FROM PUBLIC, anon, authenticated;
-- The stock triggers' WHEN clause runs as whoever writes the row: plain arithmetic, no data.
REVOKE ALL ON FUNCTION public.menu_time_stock_band(integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.menu_time_signal_on_change() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.menu_time_signal(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_stock_band(integer, integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.menu_time_signal_on_change() TO service_role;
