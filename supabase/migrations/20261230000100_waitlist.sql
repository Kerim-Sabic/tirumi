-- Round 7 (i7/waitlist): the walk-in waitlist.
--
-- When the room is full, a guest who walks in joins a queue at the door. Staff add a
-- party at the host stand (name, party size, a note), or the guest scans the door QR
-- and joins on their own phone with a first name and a party size. They follow their
-- place on their own phone: no SMS, no WhatsApp, no e-mail, no phone number anywhere.
--
-- What this migration holds: the switch 'waitlist' (off by default), the event
-- types, the tables (settings, entries, a one-row-per-venue "something changed"
-- signal) and their access rules. The functions are in 20261230000200.
--
-- Replaced here (each starts from its LATEST definition on main, adds only 'waitlist'
-- or the five waitlist.* names, and keeps everything else):
--   * venue_features_feature_check (20261229000100 courses: + 'waitlist')
--   * feature_switches()           (20261229000100 courses, the latest: + ('waitlist', false, 28))
--   * domain_events_type_check     (20261229000100 courses: + waitlist.*)
--   * connector_event_types()      (20261229000100 courses: + waitlist.*, the same
--                                   names in the same order as the CHECK)
--
-- Privacy: an entry holds a first name or nickname (30 characters at most) and a party
-- size. It is deleted within 24 hours of joining, whatever its state (a job every 15
-- minutes, and every call into the waitlist clears what is past). The guest's own link
-- carries a random token; only its SHA-256 is stored, so even a person who can read the
-- table cannot open a guest's page. Entries are never readable through the table API:
-- staff and guests go through the functions, which check who is asking.

-- ------------------------------------------------------------- the switch

ALTER TABLE public.venue_features DROP CONSTRAINT venue_features_feature_check;
ALTER TABLE public.venue_features ADD CONSTRAINT venue_features_feature_check CHECK (feature IN (
  'modifiers', 'waiter_ordering', 'shared_cart', 'crm', 'crm.whatsapp', 'crm.viber', 'crm.email',
  'loyalty', 'discount_codes', 'dayparts', 'stock_86', 'till', 'card_tips', 'connector.pos_api',
  'fiscal.hr', 'fiscal.rs_esir', 'fiscal.ba_srp_ofs', 'fiscal.ba_fbih_tring', 'pickup', 'delivery', 'courses', 'waitlist'));

CREATE OR REPLACE FUNCTION public.feature_switches() RETURNS TABLE(feature text, default_on boolean, sort_order integer)
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT * FROM (VALUES
    ('waiter_ordering', true, 10),
    ('shared_cart', true, 20),
    ('pickup', false, 25),
    ('delivery', false, 26),
    ('courses', false, 27),
    ('waitlist', false, 28),
    ('dayparts', false, 30),
    ('stock_86', false, 40),
    ('till', false, 50),
    ('crm', false, 60),
    ('crm.whatsapp', false, 70),
    ('crm.email', false, 80),
    ('loyalty', false, 90),
    ('discount_codes', false, 100),
    ('connector.pos_api', false, 110)
  ) AS v(feature, default_on, sort_order);
$$;

-- ------------------------------------------------------------- events

ALTER TABLE public.domain_events DROP CONSTRAINT domain_events_type_check;
ALTER TABLE public.domain_events ADD CONSTRAINT domain_events_type_check CHECK (type IN (
  'check.opened', 'check.closed',
  'order.placed', 'order.status_changed', 'order.cancelled',
  'line.voided', 'adjustment.applied', 'adjustment.voided',
  'payment.recorded', 'payment.voided', 'refund.recorded',
  'shift.opened', 'shift.closed', 'day.closed',
  'menu.changed', 'item.availability_changed',
  'fiscal.requested', 'fiscal.issued', 'fiscal.failed', 'fiscal.unknown',
  'guest.joined',
  'print.failed', 'print.reprinted', 'print.recovered',
  'course.fired',
  'waitlist.joined', 'waitlist.called', 'waitlist.seated', 'waitlist.left', 'waitlist.no_show'));

CREATE OR REPLACE FUNCTION public.connector_event_types() RETURNS text[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT ARRAY['check.opened', 'check.closed',
               'order.placed', 'order.status_changed', 'order.cancelled',
               'line.voided', 'adjustment.applied', 'adjustment.voided',
               'payment.recorded', 'payment.voided', 'refund.recorded',
               'shift.opened', 'shift.closed', 'day.closed',
               'menu.changed', 'item.availability_changed',
               'fiscal.requested', 'fiscal.issued', 'fiscal.failed', 'fiscal.unknown',
               'guest.joined',
               'print.failed', 'print.reprinted', 'print.recovered',
               'course.fired',
               'waitlist.joined', 'waitlist.called', 'waitlist.seated', 'waitlist.left', 'waitlist.no_show'];
$$;

-- ------------------------------------------------------------- tables

CREATE TABLE public.waitlist_settings (
    venue_id uuid NOT NULL DEFAULT public.current_venue() PRIMARY KEY REFERENCES public.venues(id) ON DELETE CASCADE,
    max_party_size smallint NOT NULL DEFAULT 8 CHECK (max_party_size BETWEEN 1 AND 30),
    call_timeout_minutes smallint NOT NULL DEFAULT 10 CHECK (call_timeout_minutes BETWEEN 1 AND 60),
    queue_cap smallint NOT NULL DEFAULT 40 CHECK (queue_cap BETWEEN 1 AND 200),
    -- The estimate when the venue has too little history to measure: minutes added per party ahead.
    minutes_per_party smallint NOT NULL DEFAULT 10 CHECK (minutes_per_party BETWEEN 2 AND 60),
    -- The queue takes guests only while the venue is open (restaurant_settings.service_open / service_close).
    only_when_open boolean NOT NULL DEFAULT true,
    -- Staff stop new guests joining without switching the feature off.
    paused boolean NOT NULL DEFAULT false,
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.waitlist_settings IS 'Walk-in waitlist: largest party, minutes before a called party is flagged, queue length cap, default minutes per party, open only in service hours, pause. Written by admin_save_waitlist only.';

CREATE SEQUENCE public.waitlist_order_seq;

CREATE TABLE public.waitlist_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    -- SHA-256 of the token in the guest's link (hex). The token itself is never stored.
    token_hash text NOT NULL UNIQUE,
    -- SHA-256 of a random id the guest's browser keeps; counts a device's joins. Null for a party staff added.
    device_hash text,
    client_id uuid,
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 30),
    party_size smallint NOT NULL CHECK (party_size BETWEEN 1 AND 50),
    note text CHECK (note IS NULL OR char_length(note) <= 80),
    source text NOT NULL CHECK (source IN ('staff', 'guest')),
    status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'called', 'seated', 'left', 'no_show')),
    -- Place in the queue: the lower, the sooner. Move up / down swaps two values.
    sort_key bigint NOT NULL DEFAULT nextval('public.waitlist_order_seq'),
    quoted_minutes smallint CHECK (quoted_minutes IS NULL OR quoted_minutes BETWEEN 0 AND 240),
    quote_source text NOT NULL DEFAULT 'auto' CHECK (quote_source IN ('auto', 'staff')),
    quoted_at timestamptz,
    joined_at timestamptz NOT NULL DEFAULT now(),
    called_at timestamptz,
    ended_at timestamptz,
    table_number integer,
    CONSTRAINT waitlist_entries_client_key UNIQUE (venue_id, client_id)
);
CREATE INDEX idx_waitlist_entries_queue ON public.waitlist_entries (venue_id, sort_key) WHERE status IN ('waiting', 'called');
CREATE INDEX idx_waitlist_entries_joined ON public.waitlist_entries (joined_at);
CREATE INDEX idx_waitlist_entries_device ON public.waitlist_entries (venue_id, device_hash, joined_at) WHERE device_hash IS NOT NULL;
COMMENT ON TABLE public.waitlist_entries IS 'One row per party in the walk-in queue: a first name or nickname and a party size, nothing else about the guest. Deleted within 24 hours of joining.';

/** One row per restaurant, bumped when its queue changes: the guests' pages read their own place again. The row says nothing but "changed at". */
CREATE TABLE public.waitlist_signals (
    venue_id uuid NOT NULL PRIMARY KEY REFERENCES public.venues(id) ON DELETE CASCADE,
    changed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.waitlist_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waitlist_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waitlist_signals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read waitlist settings" ON public.waitlist_settings FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
-- No policy for entries: nobody reads the table directly. Every read is a function that checks who is asking.
CREATE POLICY "Anyone hears a waitlist signal" ON public.waitlist_signals FOR SELECT USING (true);

REVOKE ALL ON TABLE public.waitlist_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.waitlist_entries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.waitlist_signals FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.waitlist_order_seq FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.waitlist_settings TO authenticated;
GRANT SELECT ON TABLE public.waitlist_signals TO anon, authenticated;
GRANT ALL ON TABLE public.waitlist_settings TO service_role;
GRANT ALL ON TABLE public.waitlist_entries TO service_role;
GRANT ALL ON TABLE public.waitlist_signals TO service_role;
GRANT ALL ON SEQUENCE public.waitlist_order_seq TO service_role;

DO $pub$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.waitlist_signals; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $pub$;
