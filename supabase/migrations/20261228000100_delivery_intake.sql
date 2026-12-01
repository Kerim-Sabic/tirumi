-- Round 6 (i6/delivery), phase A: delivery orders from Wolt, Glovo, Korpa and the phone on the one kitchen screen.
--
-- Design: C:\Users\kerim\research-2026-11-30\delivery-intake-review.md (section 8, phase A) and docs/delivery-intake.md.
-- What this builds: an intake table with a natural key, a dormant service-side intake function, the kitchen order it
-- creates, the channel label's data, a counter list, and report numbers. What it does NOT build: a platform payment,
-- a fiscal receipt or call, a platform adapter, external pricing for tokens (phases B to D).
--
-- The rule: an inbound platform order is persisted FIRST, always. Where stock, availability, menu-only mode or a
-- session limit would refuse it, it is stored with the reason (needs_attention) and staff are alarmed; it is never
-- rolled back. For that, three existing triggers honour a transaction-local flag that only external_order_ingest /
-- external_order_to_kitchen can set. The flag's value is a per-transaction token derived from a secret nobody but the
-- database reads, so a guest, a member of staff or a till token cannot set it, even by writing the setting name.
--   * refuse_when_menu_only       (baseline)  : no refusal under the flag
--   * enforce_order_limits        (baseline)  : no refusal under the flag
--   * take_menu_item_stock        (D)         : under the flag stock is clamped at 0 and the take is what was there
-- Without the flag all three behave exactly as before (bodies below start from the originals).
--
-- Money: line prices are the platform's (minor units); the restaurant is owed the products after MERCHANT-funded
-- discounts; the platform's fees, tip and its own discounts are stored for information only. Nothing here records a
-- payment: "owed by platforms" is not "collected". Personal data: a display name (phone and address only for an
-- own-delivery order), cleared after 90 days by the retention sweep.

-- ------------------------------------------------------------- 1. the switch

ALTER TABLE public.venue_features DROP CONSTRAINT venue_features_feature_check;
ALTER TABLE public.venue_features ADD CONSTRAINT venue_features_feature_check CHECK (feature IN (
  'modifiers', 'waiter_ordering', 'shared_cart', 'crm', 'crm.whatsapp', 'crm.viber', 'crm.email',
  'loyalty', 'discount_codes', 'dayparts', 'stock_86', 'till', 'card_tips', 'connector.pos_api',
  'fiscal.hr', 'fiscal.rs_esir', 'fiscal.ba_srp_ofs', 'fiscal.ba_fbih_tring', 'pickup', 'delivery'));

CREATE OR REPLACE FUNCTION public.feature_switches() RETURNS TABLE(feature text, default_on boolean, sort_order integer)
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT * FROM (VALUES
    ('waiter_ordering', true, 10),
    ('shared_cart', true, 20),
    ('pickup', false, 25),
    ('delivery', false, 26),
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

-- ------------------------------------------------------------- 2. the intake flag

/** One row, written once: the secret the flag's token is made from. Nobody can read it but the functions below. */
CREATE TABLE public.external_intake_secret (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    secret text NOT NULL DEFAULT encode(gen_random_bytes(24), 'hex')
);
INSERT INTO public.external_intake_secret DEFAULT VALUES;
ALTER TABLE public.external_intake_secret ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.external_intake_secret FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.external_intake_secret TO service_role;

/** The value the flag must have in this transaction. */
CREATE FUNCTION public.external_intake_token() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT md5((SELECT secret FROM public.external_intake_secret) || ':' || txid_current()::text) $$;

/** True only between external_intake_enter() and external_intake_leave() of THIS transaction. */
CREATE FUNCTION public.external_intake_on() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT COALESCE(current_setting('tirumi.external_intake', true), '') = public.external_intake_token() $$;

CREATE FUNCTION public.external_intake_enter() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT set_config('tirumi.external_intake', public.external_intake_token(), true) $$;

CREATE FUNCTION public.external_intake_leave() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT set_config('tirumi.external_intake', '', true) $$;

REVOKE ALL ON FUNCTION public.external_intake_token() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_intake_on() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_intake_enter() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_intake_leave() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.external_intake_token() TO service_role;
GRANT EXECUTE ON FUNCTION public.external_intake_on() TO service_role;
GRANT EXECUTE ON FUNCTION public.external_intake_enter() TO service_role;
GRANT EXECUTE ON FUNCTION public.external_intake_leave() TO service_role;

-- The three refusing triggers, with the flag. Each is SECURITY DEFINER, so the call below needs no grant.

CREATE OR REPLACE FUNCTION public.refuse_when_menu_only() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF public.external_intake_on() THEN
    RETURN NEW;
  END IF;
  IF COALESCE((SELECT s.menu_only FROM public.restaurant_settings s WHERE s.venue_id = NEW.venue_id), false) THEN
    RAISE EXCEPTION 'This restaurant shows its menu only: % are switched off (Admin → Service)', TG_TABLE_NAME
      USING ERRCODE = 'P0001', HINT = 'menu_only';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_order_limits() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_active boolean;
  v_heartbeat timestamptz;
  v_recent int;
BEGIN
  IF public.external_intake_on() THEN
    RETURN NEW;
  END IF;

  SELECT is_active, last_heartbeat_at
    INTO v_active, v_heartbeat
    FROM public.table_sessions
   WHERE id = NEW.table_session_id;

  IF NOT FOUND OR NOT v_active THEN
    RAISE EXCEPTION 'Session is not active';
  END IF;

  IF v_heartbeat < now() - interval '2 minutes' THEN
    RAISE EXCEPTION 'Session inactive — please reopen the menu at the table';
  END IF;

  SELECT count(*) INTO v_recent
    FROM public.orders
   WHERE table_session_id = NEW.table_session_id
     AND created_at > now() - interval '60 seconds';

  IF v_recent >= 5 THEN
    RAISE EXCEPTION 'Too many orders — please wait a moment';
  END IF;

  RETURN NEW;
END;
$$;

/** Takes an order line's portions from a counted dish; refuses the order when there are not enough (never for a platform order). */
CREATE OR REPLACE FUNCTION public.take_menu_item_stock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_stock public.menu_item_stock;
  v_left integer;
  v_name text;
  v_taken integer;
BEGIN
  IF NEW.menu_item_id IS NULL OR COALESCE(NEW.quantity, 0) <= 0 THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_stock FROM public.menu_item_stock WHERE menu_item_id = NEW.menu_item_id;
  IF NOT FOUND OR v_stock.remaining IS NULL OR NOT public.feature_enabled(v_stock.venue_id, 'stock_86') THEN
    RETURN NULL;
  END IF;

  IF public.external_intake_on() THEN
    -- A platform order the restaurant cannot turn away: take what is there (never below 0); the order is flagged by the intake.
    SELECT * INTO v_stock FROM public.menu_item_stock WHERE menu_item_id = NEW.menu_item_id FOR UPDATE;
    v_taken := LEAST(NEW.quantity, GREATEST(COALESCE(v_stock.remaining, 0), 0));
    UPDATE public.menu_item_stock SET remaining = remaining - v_taken, updated_at = now()
     WHERE menu_item_id = NEW.menu_item_id RETURNING * INTO v_stock;
    v_left := v_stock.remaining;
    IF v_taken > 0 THEN
      INSERT INTO public.menu_item_stock_takes(order_item_id, menu_item_id, venue_id, quantity, count_period)
      VALUES (NEW.id, NEW.menu_item_id, v_stock.venue_id, v_taken, v_stock.count_period)
      ON CONFLICT (order_item_id) DO NOTHING;
    END IF;
  ELSE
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
  END IF;

  IF v_left = 0 AND public.menu_time_set_available(NEW.menu_item_id, false) THEN
    UPDATE public.menu_item_stock SET closed_by_stock = true WHERE menu_item_id = NEW.menu_item_id;
    PERFORM public.menu_time_emit(v_stock.venue_id, 'item.availability_changed', 'menu_item', NEW.menu_item_id,
      jsonb_build_object('menu_item_id', NEW.menu_item_id, 'available', false, 'until', NULL, 'reason', 'stock'));
  END IF;
  RETURN NULL;
END;
$$;

-- ------------------------------------------------------------- 3. tables

CREATE TABLE public.external_orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    channel text NOT NULL CHECK (channel IN ('wolt', 'glovo', 'korpa', 'zapp', 'phone', 'other')),
    external_order_id text NOT NULL CHECK (char_length(external_order_id) BETWEEN 1 AND 80),
    display_code text CHECK (display_code IS NULL OR char_length(display_code) BETWEEN 1 AND 12),
    state text NOT NULL DEFAULT 'received' CHECK (state IN (
      'received', 'scheduled', 'ordered_in_kitchen', 'ready', 'handed_over',
      'cancelled_by_platform', 'cancelled', 'needs_attention', 'needs_mapping')),
    attention_reason text CHECK (attention_reason IS NULL OR attention_reason IN (
      'unavailable', 'menu_only', 'unmapped_lines', 'kitchen_failed', 'invalid_lines',
      'changed_by_platform', 'cancelled_by_platform', 'cancelled_after_handover')),
    attention_detail jsonb,
    attention_since timestamptz,
    acknowledged_at timestamptz,
    acknowledged_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    order_id uuid UNIQUE REFERENCES public.orders(id) ON DELETE SET NULL,
    check_id uuid REFERENCES public.table_sessions(id) ON DELETE SET NULL,
    platform_version text,
    platform_status text,
    order_type text NOT NULL DEFAULT 'instant' CHECK (order_type IN ('instant', 'preorder')),
    pickup_eta timestamptz,
    fire_at timestamptz,
    own_delivery boolean NOT NULL DEFAULT false,
    guest_name text CHECK (guest_name IS NULL OR char_length(guest_name) BETWEEN 1 AND 60),
    guest_phone text CHECK (guest_phone IS NULL OR guest_phone ~ '^\+?[0-9]{6,15}$'),
    delivery_address text CHECK (delivery_address IS NULL OR char_length(delivery_address) <= 200),
    currency text NOT NULL DEFAULT 'BAM',
    items_minor bigint NOT NULL DEFAULT 0 CHECK (items_minor >= 0),
    merchant_discount_minor bigint NOT NULL DEFAULT 0 CHECK (merchant_discount_minor >= 0),
    owed_minor bigint NOT NULL DEFAULT 0 CHECK (owed_minor >= 0),
    platform_discount_minor bigint NOT NULL DEFAULT 0 CHECK (platform_discount_minor >= 0),
    fee_minor bigint NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
    tip_minor bigint NOT NULL DEFAULT 0 CHECK (tip_minor >= 0),
    lines jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(lines) = 'array'),
    payload jsonb,
    received_at timestamptz NOT NULL DEFAULT now(),
    ready_at timestamptz,
    handed_over_at timestamptz,
    handed_over_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT external_orders_natural_key UNIQUE (venue_id, channel, external_order_id)
);
CREATE INDEX idx_external_orders_open ON public.external_orders (venue_id, created_at)
  WHERE state NOT IN ('handed_over', 'cancelled_by_platform', 'cancelled');
CREATE INDEX idx_external_orders_day ON public.external_orders (venue_id, created_at);
CREATE INDEX idx_external_orders_due ON public.external_orders (fire_at) WHERE state = 'scheduled';
COMMENT ON TABLE public.external_orders IS 'One row per order a delivery platform (or the phone) sent: persisted first, always. Natural key (venue, channel, platform order id): a redelivery is never a second order. Name, phone and address cleared by the 90-day retention sweep.';
COMMENT ON COLUMN public.external_orders.owed_minor IS 'What the platform owes the restaurant for the products: lines less MERCHANT-funded discounts. Not collected money: nothing records a payment (phase A).';
COMMENT ON COLUMN public.external_orders.payload IS 'A pruned copy of what the platform sent, without personal data (name, phone, address, courier, company); NULL after 90 days.';

/** A platform's dish id (or the phone entry's) mapped to one of this restaurant's dishes, by a person. Never guessed. */
CREATE TABLE public.external_item_map (
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    channel text NOT NULL CHECK (channel IN ('wolt', 'glovo', 'korpa', 'zapp', 'phone', 'other')),
    external_id text NOT NULL CHECK (char_length(external_id) BETWEEN 1 AND 120),
    menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
    mapped_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue_id, channel, external_id)
);

ALTER TABLE public.external_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_item_map ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read external orders" ON public.external_orders FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read external item map" ON public.external_item_map FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
REVOKE ALL ON TABLE public.external_orders FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.external_item_map FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.external_orders TO authenticated;
GRANT SELECT ON TABLE public.external_item_map TO authenticated;
GRANT ALL ON TABLE public.external_orders TO service_role;
GRANT ALL ON TABLE public.external_item_map TO service_role;

DO $pub$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.external_orders; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $pub$;

-- The Features page asks before 'delivery' is switched off while delivery orders are open: feature_switch_state
-- (20261223000200) with one more branch.
CREATE OR REPLACE FUNCTION public.feature_switch_state(_venue uuid, _feature text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_row public.venue_features;
  v_on boolean := public.feature_effective(_venue, _feature);
  v_jur text := COALESCE((SELECT fiscal_jurisdiction FROM public.restaurant_settings WHERE venue_id = _venue), 'ba-fbih');
  v_since timestamptz := now() - interval '30 days';
  v_usage jsonb := '{}'::jsonb;
  v_needs text[] := ARRAY[]::text[];
  v_in_use boolean := false;
  v_locked boolean := public.feature_is_locked(_feature);
  v_reason text;
  v_note text;
  n integer;
  m integer;
  k integer;
BEGIN
  SELECT * INTO v_row FROM public.venue_features WHERE venue_id = _venue AND feature = _feature;

  IF _feature = 'dayparts' THEN
    SELECT count(*) INTO n FROM public.menu_dayparts WHERE venue_id = _venue AND is_active;
    SELECT count(DISTINCT l.menu_item_id) INTO m
      FROM public.menu_item_dayparts l JOIN public.menu_dayparts d ON d.id = l.daypart_id
      JOIN public.menu_items mi ON mi.id = l.menu_item_id AND mi.deleted_at IS NULL
     WHERE l.venue_id = _venue AND d.is_active;
    v_usage := jsonb_build_object('menu_times', n, 'dishes', m);
    IF n = 0 THEN v_needs := v_needs || 'menu_time'::text; END IF;
    v_in_use := v_on AND m > 0;
  ELSIF _feature = 'stock_86' THEN
    -- held_off: dishes the count itself sold out; they stay sold out when counting is switched off.
    SELECT count(*), count(*) FILTER (WHERE s.remaining <= 0), count(*) FILTER (WHERE s.closed_by_stock AND NOT mi.is_available)
      INTO n, m, k
      FROM public.menu_item_stock s JOIN public.menu_items mi ON mi.id = s.menu_item_id AND mi.deleted_at IS NULL
     WHERE s.venue_id = _venue AND s.remaining IS NOT NULL;
    v_usage := jsonb_build_object('counted', n, 'at_zero', m, 'held_off', k);
    IF n = 0 THEN v_needs := v_needs || 'stock_count'::text; END IF;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'waiter_ordering' THEN
    SELECT count(DISTINCT oi.order_id) INTO n FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
     WHERE o.venue_id = _venue AND oi.added_via = 'waiter' AND o.created_at > v_since;
    v_usage := jsonb_build_object('orders_30_days', n);
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'shared_cart' THEN
    SELECT count(*) INTO n FROM public.session_cart_state WHERE venue_id = _venue AND last_placed_at > v_since;
    SELECT count(DISTINCT l.check_id) INTO m FROM public.session_cart_lines l
      JOIN public.table_sessions s ON s.id = l.check_id AND s.is_active
     WHERE l.venue_id = _venue;
    v_usage := jsonb_build_object('sent_30_days', n, 'open_now', m);
    v_in_use := v_on AND (n > 0 OR m > 0);
  ELSIF _feature = 'till' THEN
    SELECT count(*) FILTER (WHERE status = 'open'), count(*) FILTER (WHERE opened_at > v_since) INTO n, m
      FROM public.shifts WHERE venue_id = _venue;
    v_usage := jsonb_build_object('open_shifts', n, 'shifts_30_days', m);
    v_in_use := v_on AND (n > 0 OR m > 0);
  ELSIF _feature = 'crm' THEN
    SELECT count(*) INTO n FROM public.crm_guests WHERE venue_id = _venue AND status = 'active';
    v_usage := jsonb_build_object('members', n);
    v_in_use := v_on AND n > 0;
  ELSIF _feature IN ('crm.whatsapp', 'crm.email') THEN
    SELECT count(*) INTO n FROM public.crm_guests g
     WHERE g.venue_id = _venue AND g.status = 'active'
       AND public.crm_consent_now(g.id, CASE _feature WHEN 'crm.whatsapp' THEN 'whatsapp' ELSE 'email' END, 'marketing');
    v_usage := jsonb_build_object('consents', n);
    IF NOT public.feature_effective(_venue, 'crm') THEN v_needs := v_needs || 'guest_list'::text; END IF;
    IF _feature = 'crm.whatsapp' AND (public.crm_settings_of(_venue)).whatsapp_number IS NULL THEN
      v_needs := v_needs || 'whatsapp_number'::text;
    END IF;
    -- No live sender exists yet (supabase/functions/crm-send is sandbox only): messages are test sends.
    v_needs := v_needs || 'live_sender'::text;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'loyalty' THEN
    SELECT count(*) INTO n FROM public.loyalty_programs WHERE venue_id = _venue AND is_active;
    SELECT count(*) INTO m FROM public.loyalty_rewards WHERE venue_id = _venue AND redeemed_at IS NULL AND expires_at > now();
    v_usage := jsonb_build_object('active_cards', n, 'open_rewards', m);
    IF NOT public.feature_effective(_venue, 'crm') THEN v_needs := v_needs || 'guest_list'::text; END IF;
    IF n = 0 THEN v_needs := v_needs || 'stamp_card'::text; END IF;
    v_in_use := v_on AND (n > 0 OR m > 0);
  ELSIF _feature = 'discount_codes' THEN
    SELECT count(*) INTO n FROM public.discount_codes
     WHERE venue_id = _venue AND is_active AND (ends_at IS NULL OR ends_at > now());
    v_usage := jsonb_build_object('active_codes', n);
    IF n = 0 THEN v_needs := v_needs || 'code'::text; END IF;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'connector.pos_api' THEN
    SELECT count(*) INTO n FROM public.connectors WHERE venue_id = _venue AND enabled AND kind IN ('webhook', 'agent');
    v_usage := jsonb_build_object('connections', n);
    IF n = 0 THEN v_needs := v_needs || 'connection'::text; END IF;
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'pickup' THEN
    -- open: placed, not yet collected or cancelled; later_days: of those, waiting for a day after today.
    SELECT count(*) FILTER (WHERE po.collected_at IS NULL AND o.status <> 'cancelled'),
           count(*) FILTER (WHERE po.collected_at IS NULL AND o.status <> 'cancelled'
                              AND po.pickup_at >= ((((public.menu_time_now() AT TIME ZONE public.pickup_tz())::date + 1)::timestamp) AT TIME ZONE public.pickup_tz())),
           count(*) FILTER (WHERE po.created_at > v_since)
      INTO n, m, k
      FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id
     WHERE po.venue_id = _venue;
    v_usage := jsonb_build_object('open_now', n, 'later_days', m, 'orders_30_days', k);
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'delivery' THEN
    -- open: delivery orders not yet handed over or cancelled; attention: with an alarm nobody has acknowledged.
    SELECT count(*) FILTER (WHERE e.state NOT IN ('handed_over', 'cancelled_by_platform', 'cancelled')),
           count(*) FILTER (WHERE e.attention_reason IS NOT NULL AND e.acknowledged_at IS NULL),
           count(*) FILTER (WHERE e.created_at > v_since)
      INTO n, m, k
      FROM public.external_orders e
     WHERE e.venue_id = _venue;
    v_usage := jsonb_build_object('open_now', n, 'attention', m, 'orders_30_days', k);
    v_in_use := v_on AND n > 0;
  ELSIF _feature = 'card_tips' THEN
    v_reason := CASE WHEN v_jur LIKE 'ba-%' THEN 'legal_opinion' ELSE 'platform' END;
  ELSIF _feature LIKE 'fiscal.%' THEN
    v_reason := CASE WHEN _feature = 'fiscal.ba_fbih_tring' THEN 'legal_opinion' ELSE 'platform' END;
  END IF;

  -- Offers on WhatsApp / e-mail wait for a lawyer's review of the consent wording (guard_venue_feature refuses them too).
  IF _feature IN ('crm.whatsapp', 'crm.email') AND NOT v_on
     AND NOT public.crm_channel_texts_reviewed(_venue, substr(_feature, 5)) THEN
    v_locked := true;
    v_reason := 'consent_review';
  END IF;

  IF v_locked THEN
    v_note := CASE
      WHEN v_reason = 'consent_review'
        THEN 'Consent texts need a lawyer''s review before messages can be switched on.'
      WHEN _feature = 'card_tips' AND v_reason = 'legal_opinion'
        THEN 'Card tips in Bosnia and Herzegovina wait for a written opinion from the tax administration. tirumi switches them on once one is on file.'
      WHEN _feature = 'card_tips'
        THEN 'tirumi switches card tips on for you, once the tax rules for tips where you are have been checked.'
      WHEN _feature = 'fiscal.ba_fbih_tring'
        THEN 'Your certified fiscal device issues the receipts; staff type its number into the till. The device link stays off until a tax administration opinion is on file.'
      ELSE 'Your fiscal device or service is connected by tirumi after a test with its provider. Until then, staff type the receipt number into the till.'
    END;
  END IF;

  RETURN jsonb_build_object(
    'feature', _feature,
    'enabled', v_on,
    'default_on', COALESCE((SELECT default_on FROM public.feature_switches() s WHERE s.feature = _feature), false),
    'locked', v_locked,
    'locked_reason', v_reason,
    'locked_note', v_note,
    'needs', to_jsonb(v_needs),
    'in_use', v_in_use,
    'usage', v_usage,
    'updated_at', v_row.updated_at);
END;
$$;

-- ------------------------------------------------------------- 4. helpers

/** True when the platform's version _new is later than the stored _old (numbers, then timestamps, then text). Equal or older: false. */
CREATE FUNCTION public.external_version_newer(_old text, _new text) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    AS $$
BEGIN
  IF nullif(btrim(coalesce(_new, '')), '') IS NULL THEN RETURN false; END IF;
  IF nullif(btrim(coalesce(_old, '')), '') IS NULL THEN RETURN true; END IF;
  IF _old ~ '^[0-9]{1,18}$' AND _new ~ '^[0-9]{1,18}$' THEN
    RETURN _new::bigint > _old::bigint;
  END IF;
  IF _old ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' AND _new ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN
    BEGIN
      RETURN _new::timestamptz > _old::timestamptz;
    EXCEPTION WHEN others THEN
      RETURN _new > _old;
    END;
  END IF;
  RETURN _new > _old;
END;
$$;

/** A non-negative whole amount in minor units from a text; 0 for anything else. */
CREATE FUNCTION public.external_minor(_v text) RETURNS bigint
    LANGUAGE sql IMMUTABLE
    AS $$ SELECT CASE WHEN _v ~ '^[0-9]{1,15}$' THEN _v::bigint ELSE 0 END $$;

/** The restaurant a staff call is for, or an error. */
CREATE FUNCTION public.external_staff_venue() RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.current_venue();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_venue IS NULL OR NOT public.can_staff(v_venue) THEN
    RAISE EXCEPTION 'You do not work at this restaurant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.use_venue(v_venue);
  RETURN v_venue;
END;
$$;

/** The dish a line of an intake row names: its menu_item_id, or the map's; NULL when it is not one of this restaurant's. */
CREATE FUNCTION public.external_line_item(_venue uuid, _channel text, _line jsonb) RETURNS uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_id uuid;
BEGIN
  IF (_line ->> 'menu_item_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_id := (_line ->> 'menu_item_id')::uuid;
  ELSIF nullif(_line ->> 'external_id', '') IS NOT NULL THEN
    SELECT m.menu_item_id INTO v_id FROM public.external_item_map m
     WHERE m.venue_id = _venue AND m.channel = _channel AND m.external_id = _line ->> 'external_id';
  END IF;
  IF v_id IS NULL THEN RETURN NULL; END IF;
  RETURN (SELECT mi.id FROM public.menu_items mi WHERE mi.id = v_id AND mi.venue_id = _venue);
END;
$$;

/** One intake row as the counter list shows it (no raw payload). */
CREATE FUNCTION public.external_order_view(_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'id', e.id, 'channel', e.channel, 'external_order_id', e.external_order_id, 'display_code', e.display_code,
    'state', e.state, 'attention_reason', e.attention_reason, 'attention_detail', e.attention_detail,
    'attention_since', e.attention_since, 'acknowledged_at', e.acknowledged_at, 'order_type', e.order_type,
    'pickup_eta', e.pickup_eta, 'fire_at', e.fire_at,
    'order_id', e.order_id, 'check_id', e.check_id,
    'order_code', o.order_code, 'order_status', o.status,
    'own_delivery', e.own_delivery, 'guest_name', e.guest_name,
    'guest_phone', CASE WHEN e.own_delivery THEN e.guest_phone END,
    'delivery_address', CASE WHEN e.own_delivery THEN e.delivery_address END,
    'currency', e.currency, 'items_minor', e.items_minor, 'merchant_discount_minor', e.merchant_discount_minor,
    'owed_minor', e.owed_minor, 'platform_discount_minor', e.platform_discount_minor,
    'fee_minor', e.fee_minor, 'tip_minor', e.tip_minor,
    'lines', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                'name', l ->> 'name', 'quantity', (l ->> 'quantity')::int, 'unit_price_minor', (l ->> 'unit_price_minor')::bigint,
                'notes', l ->> 'notes', 'mapped', public.external_line_item(e.venue_id, e.channel, l) IS NOT NULL,
                'external_id', l ->> 'external_id') ORDER BY n), '[]'::jsonb)
                FROM jsonb_array_elements(e.lines) WITH ORDINALITY AS t(l, n)),
    'platform_status', e.platform_status, 'received_at', e.received_at, 'ready_at', e.ready_at,
    'handed_over_at', e.handed_over_at, 'created_at', e.created_at)
    FROM public.external_orders e LEFT JOIN public.orders o ON o.id = e.order_id
   WHERE e.id = _id;
$$;

-- ------------------------------------------------------------- 5. the kitchen order

/**
 * Make (or re-make) the kitchen order of an intake row. Service side only, and only the intake functions call it.
 *   * a preorder before its fire time is held as 'scheduled' (no order yet);
 *   * lines are mapped to dishes by id or by the map; unmapped lines are written in the order's note and the row is
 *     flagged (no unmapped line ever blocks a mapped one); with NO mapped line there is no order: needs_mapping;
 *   * unavailable or short dishes, a menu-only restaurant: the order is still made (flag on), and flagged.
 * Never raises for what the restaurant cannot turn away; a database error is the caller's to flag (kitchen_failed).
 */
CREATE FUNCTION public.external_order_to_kitchen(_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  e public.external_orders;
  v_now timestamptz := public.menu_time_now();
  l jsonb;
  n integer := 0;
  v_item uuid;
  v_mapped jsonb := '[]'::jsonb;
  v_unmapped jsonb := '[]'::jsonb;
  v_unavail jsonb := '[]'::jsonb;
  v_note text;
  v_table uuid;
  v_session uuid;
  v_order public.orders;
  v_total bigint := 0;
  v_reason text;
  v_detail jsonb;
  v_state text;
  v_lines jsonb;
  v_mi public.menu_items;
  v_stock public.menu_item_stock;
  v_menu_only boolean;
BEGIN
  SELECT * INTO e FROM public.external_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'External order not found' USING ERRCODE = 'no_data_found'; END IF;
  PERFORM public.use_venue(e.venue_id);
  IF e.order_id IS NOT NULL OR e.state IN ('cancelled_by_platform', 'cancelled', 'handed_over') THEN
    RETURN jsonb_build_object('id', e.id, 'state', e.state, 'skipped', true);
  END IF;

  IF e.order_type = 'preorder' AND e.fire_at IS NOT NULL AND e.fire_at > v_now THEN
    UPDATE public.external_orders SET state = 'scheduled', updated_at = now() WHERE id = e.id;
    RETURN jsonb_build_object('id', e.id, 'state', 'scheduled', 'fire_at', e.fire_at);
  END IF;

  -- Lines: mapped to a dish of this restaurant, or not.
  FOR l IN SELECT value FROM jsonb_array_elements(e.lines) LOOP
    n := n + 1;
    v_item := public.external_line_item(e.venue_id, e.channel, l);
    IF v_item IS NULL THEN
      v_unmapped := v_unmapped || jsonb_build_array(jsonb_build_object('name', l ->> 'name', 'quantity', (l ->> 'quantity')::int, 'external_id', l ->> 'external_id'));
    ELSE
      v_mapped := v_mapped || jsonb_build_array(l || jsonb_build_object('menu_item_id', v_item));
      SELECT * INTO v_mi FROM public.menu_items WHERE id = v_item;
      SELECT * INTO v_stock FROM public.menu_item_stock WHERE menu_item_id = v_item;
      IF NOT public.menu_item_orderable(v_mi)
         OR (v_stock.remaining IS NOT NULL AND public.feature_enabled(e.venue_id, 'stock_86')
             AND v_stock.remaining < (l ->> 'quantity')::int) THEN
        v_unavail := v_unavail || jsonb_build_array(jsonb_build_object('menu_item_id', v_item, 'name', v_mi.name));
      END IF;
    END IF;
  END LOOP;
  v_menu_only := COALESCE((SELECT s.menu_only FROM public.restaurant_settings s WHERE s.venue_id = e.venue_id), false);

  IF jsonb_array_length(v_mapped) = 0 THEN
    UPDATE public.external_orders
       SET state = 'needs_mapping', attention_reason = 'unmapped_lines', attention_detail = jsonb_build_object('unmapped', v_unmapped),
           attention_since = COALESCE(attention_since, now()), acknowledged_at = NULL, updated_at = now()
     WHERE id = e.id;
    RETURN jsonb_build_object('id', e.id, 'state', 'needs_mapping');
  END IF;

  v_note := nullif(btrim(COALESCE(e.payload ->> 'comment', '')), '');
  IF jsonb_array_length(v_unmapped) > 0 THEN
    v_note := concat_ws(E'\n', v_note, 'NOT ON THE MENU: ' || (
      SELECT string_agg((u ->> 'quantity') || ' x ' || (u ->> 'name'), ', ') FROM jsonb_array_elements(v_unmapped) u));
  END IF;

  PERFORM public.external_intake_enter();
  v_table := public.pickup_table(e.venue_id);
  INSERT INTO public.table_sessions(table_id, venue_id, guest_name, staff_seen_at)
  VALUES (v_table, e.venue_id, e.guest_name, now())
  RETURNING id INTO v_session;

  SELECT COALESCE(sum(((m ->> 'unit_price_minor')::bigint * (m ->> 'quantity')::int)), 0) INTO v_total FROM jsonb_array_elements(v_mapped) m;
  INSERT INTO public.orders(table_session_id, total, tip_amount, status, guest_name, payment_method, payment_status,
                            order_code, released_to_kitchen_at, notes)
  VALUES (v_session, public.from_minor(v_total), 0, 'pending', e.guest_name, 'cash', 'unpaid',
          public.next_order_code(e.venue_id), now(), left(v_note, 500))
  RETURNING * INTO v_order;

  INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, notes, status, regular_unit_price, added_via)
  SELECT v_order.id, (m ->> 'menu_item_id')::uuid, (m ->> 'quantity')::int,
         public.from_minor((m ->> 'unit_price_minor')::bigint), nullif(left(btrim(COALESCE(m ->> 'notes', '')), 200), ''),
         'pending', public.from_minor((m ->> 'unit_price_minor')::bigint), 'connector'
    FROM jsonb_array_elements(v_mapped) m;
  PERFORM public.enqueue_station_tickets(v_order.id);
  PERFORM public.external_intake_leave();

  v_reason := CASE WHEN jsonb_array_length(v_unmapped) > 0 THEN 'unmapped_lines'
                   WHEN jsonb_array_length(v_unavail) > 0 THEN 'unavailable'
                   WHEN v_menu_only THEN 'menu_only' END;
  v_detail := CASE v_reason
                WHEN 'unmapped_lines' THEN jsonb_build_object('unmapped', v_unmapped, 'unavailable', v_unavail)
                WHEN 'unavailable' THEN jsonb_build_object('unavailable', v_unavail)
                WHEN 'menu_only' THEN jsonb_build_object('menu_only', true) END;
  v_state := CASE WHEN v_reason IS NULL THEN 'ordered_in_kitchen' ELSE 'needs_attention' END;
  UPDATE public.external_orders
     SET order_id = v_order.id, check_id = v_session, state = v_state,
         attention_reason = v_reason, attention_detail = v_detail,
         attention_since = CASE WHEN v_reason IS NULL THEN NULL ELSE COALESCE(attention_since, now()) END,
         acknowledged_at = NULL, updated_at = now()
   WHERE id = e.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', oi.id, 'order_id', oi.order_id, 'check_id', v_session, 'menu_item_id', oi.menu_item_id,
           'name', mi.name, 'quantity', oi.quantity, 'unit_price_minor', oi.unit_price_minor,
           'line_total_minor', oi.unit_price_minor * oi.quantity, 'station', COALESCE(oi.station, mi.station),
           'status', oi.status, 'notes', oi.notes, 'added_via', 'connector', 'voided_quantity', 0)
           ORDER BY oi.created_at, oi.id), '[]'::jsonb)
    INTO v_lines
    FROM public.order_items oi LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
   WHERE oi.order_id = v_order.id;
  -- No name, phone, address or customer comment leaves in an event.
  PERFORM public.emit_event('order.placed', 'order', v_order.id, jsonb_build_object(
    'order_id', v_order.id, 'check_id', v_session, 'order_code', v_order.order_code, 'added_via', 'connector',
    'external', true, 'channel', e.channel, 'display_code', e.display_code,
    'lines', v_lines, 'total_minor', v_order.total_minor, 'currency', e.currency));
  PERFORM public.write_audit('external_order.sent_to_kitchen', 'external_order', e.id, NULL,
    jsonb_build_object('channel', e.channel, 'order_id', v_order.id, 'state', v_state, 'attention', v_reason,
                       'lines', jsonb_array_length(v_mapped), 'unmapped', jsonb_array_length(v_unmapped)), NULL);
  RETURN jsonb_build_object('id', e.id, 'state', v_state, 'order_id', v_order.id, 'attention_reason', v_reason);
END;
$$;

/** Run the kitchen step, and never lose the row: a database error becomes needs_attention (kitchen_failed). */
CREATE FUNCTION public.external_order_try_kitchen(_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_res jsonb;
BEGIN
  BEGIN
    v_res := public.external_order_to_kitchen(_id);
  EXCEPTION WHEN others THEN
    PERFORM public.external_intake_leave();
    UPDATE public.external_orders
       SET state = 'needs_attention', attention_reason = 'kitchen_failed',
           attention_detail = jsonb_build_object('error', left(SQLERRM, 300)),
           attention_since = COALESCE(attention_since, now()), acknowledged_at = NULL, updated_at = now()
     WHERE id = _id AND order_id IS NULL;
    v_res := jsonb_build_object('id', _id, 'state', 'needs_attention', 'attention_reason', 'kitchen_failed');
  END;
  RETURN v_res;
END;
$$;

-- ------------------------------------------------------------- 6. the intake

/**
 * An order from a platform (or the phone), already in this shape (the platform adapter, phases B to D, builds it):
 *   { channel, external_order_id, display_code?, version?, status?, type?: instant|preorder, pickup_eta?, currency?,
 *     customer?: {name?, phone?, address?, own_delivery?}, comment?,
 *     lines: [{external_id?, menu_item_id?, name, quantity, unit_price_minor, notes?}],
 *     merchant_discount_minor?, platform_discount_minor?, fee_minor?, tip_minor?, payload? }
 * Persisted first. A redelivery of a known order is never a second order and never an error: it returns the stored
 * row ('replayed'); a newer version is applied monotonically (a platform cancel never moves backwards, a stale update
 * is ignored). Service role only; the restaurant's 'delivery' switch must be on.
 */
CREATE FUNCTION public.external_order_ingest(_venue uuid, _order jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_channel text;
  v_ext text;
  e public.external_orders;
  v_id uuid;
  v_line jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_invalid boolean := false;
  v_qty integer;
  v_price bigint;
  v_items bigint := 0;
  v_md bigint;
  v_cust jsonb := CASE WHEN jsonb_typeof(_order -> 'customer') = 'object' THEN _order -> 'customer' ELSE '{}'::jsonb END;
  v_own boolean;
  v_phone text;
  v_name text;
  v_type text;
  v_eta timestamptz;
  v_fire timestamptz;
  v_prep integer;
  v_status text;
  v_cancel boolean;
  v_newer boolean;
  v_payload jsonb;
  v_same boolean;
BEGIN
  IF jsonb_typeof(_order) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'An external order is an object' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _venue IS NULL OR NOT EXISTS (SELECT 1 FROM public.venues WHERE id = _venue) THEN
    RAISE EXCEPTION 'Unknown restaurant' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM public.use_venue(_venue);
  v_channel := lower(btrim(COALESCE(_order ->> 'channel', '')));
  v_ext := left(btrim(COALESCE(_order ->> 'external_order_id', '')), 80);
  IF v_channel NOT IN ('wolt', 'glovo', 'korpa', 'zapp', 'phone', 'other') THEN
    RAISE EXCEPTION 'Unknown channel' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_ext = '' THEN
    RAISE EXCEPTION 'The platform order id is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT public.feature_enabled(_venue, 'delivery') THEN
    RAISE EXCEPTION 'Delivery orders off' USING ERRCODE = 'feature_not_supported';
  END IF;

  -- One writer at a time per platform order: two parallel deliveries of it queue here.
  PERFORM pg_advisory_xact_lock(hashtext('tirumi.external:' || _venue::text || ':' || v_channel || ':' || v_ext));
  v_status := lower(nullif(btrim(COALESCE(_order ->> 'status', '')), ''));
  v_cancel := COALESCE(v_status IN ('cancelled', 'canceled', 'rejected'), false);

  SELECT * INTO e FROM public.external_orders WHERE venue_id = _venue AND channel = v_channel AND external_order_id = v_ext FOR UPDATE;
  IF FOUND THEN
    v_newer := public.external_version_newer(e.platform_version, _order ->> 'version');
    IF NOT v_newer THEN
      RETURN public.external_order_view(e.id) || jsonb_build_object('replayed', true, 'stale', true);
    END IF;
    -- A later version: apply it, never backwards.
    v_same := (SELECT COALESCE(jsonb_agg(jsonb_build_object('n', x ->> 'name', 'q', x ->> 'quantity', 'p', x ->> 'unit_price_minor') ORDER BY ord), '[]'::jsonb)
                 FROM jsonb_array_elements(e.lines) WITH ORDINALITY AS a(x, ord))
              = (SELECT COALESCE(jsonb_agg(jsonb_build_object('n', x ->> 'name', 'q', x ->> 'quantity', 'p', x ->> 'unit_price_minor') ORDER BY ord), '[]'::jsonb)
                   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_order -> 'lines') = 'array' THEN _order -> 'lines' ELSE '[]'::jsonb END) WITH ORDINALITY AS b(x, ord));
    UPDATE public.external_orders SET platform_version = _order ->> 'version', platform_status = COALESCE(v_status, platform_status), updated_at = now()
     WHERE id = e.id;
    IF v_cancel THEN
      IF e.state = 'handed_over' THEN
        UPDATE public.external_orders
           SET attention_reason = 'cancelled_after_handover', attention_detail = jsonb_build_object('platform_status', v_status),
               attention_since = now(), acknowledged_at = NULL WHERE id = e.id;
      ELSIF e.state NOT IN ('cancelled_by_platform', 'cancelled') THEN
        UPDATE public.external_orders
           SET state = 'cancelled_by_platform', attention_reason = 'cancelled_by_platform',
               attention_detail = jsonb_build_object('platform_status', v_status, 'had_order', e.order_id IS NOT NULL),
               attention_since = now(), acknowledged_at = NULL WHERE id = e.id;
        PERFORM public.write_audit('external_order.cancelled_by_platform', 'external_order', e.id, NULL,
          jsonb_build_object('channel', e.channel, 'state_before', e.state), NULL);
      END IF;
    ELSIF NOT v_same AND e.state NOT IN ('handed_over', 'cancelled_by_platform', 'cancelled') AND e.attention_reason IS NULL THEN
      UPDATE public.external_orders
         SET attention_reason = 'changed_by_platform', attention_detail = jsonb_build_object('note', 'The platform changed the lines after the order arrived.'),
             attention_since = now(), acknowledged_at = NULL,
             state = CASE WHEN state = 'ordered_in_kitchen' OR state = 'ready' THEN 'needs_attention' ELSE state END
       WHERE id = e.id;
    END IF;
    RETURN public.external_order_view(e.id) || jsonb_build_object('replayed', true, 'stale', false);
  END IF;

  -- A new order: normalise what can be, flag what cannot, persist either way.
  IF jsonb_typeof(_order -> 'lines') = 'array' AND jsonb_array_length(_order -> 'lines') BETWEEN 1 AND 100 THEN
    FOR v_line IN SELECT value FROM jsonb_array_elements(_order -> 'lines') LOOP
      BEGIN
        IF jsonb_typeof(v_line) <> 'object' THEN RAISE EXCEPTION 'line'; END IF;
        v_qty := (v_line ->> 'quantity')::integer;
        v_price := (v_line ->> 'unit_price_minor')::bigint;
        IF v_qty IS NULL OR v_qty < 1 OR v_qty > 99 OR v_price IS NULL OR v_price < 0
           OR nullif(btrim(COALESCE(v_line ->> 'name', '')), '') IS NULL THEN
          RAISE EXCEPTION 'line';
        END IF;
        v_lines := v_lines || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
          'external_id', nullif(left(btrim(COALESCE(v_line ->> 'external_id', '')), 120), ''),
          'menu_item_id', CASE WHEN (v_line ->> 'menu_item_id') ~* '^[0-9a-f-]{36}$' THEN v_line ->> 'menu_item_id' END,
          'name', left(btrim(v_line ->> 'name'), 120), 'quantity', v_qty, 'unit_price_minor', v_price,
          'notes', nullif(left(btrim(COALESCE(v_line ->> 'notes', '')), 200), ''))));
        v_items := v_items + v_qty * v_price;
      EXCEPTION WHEN others THEN
        v_invalid := true;
      END;
    END LOOP;
  ELSE
    v_invalid := true;
  END IF;

  v_md := LEAST(public.external_minor(_order ->> 'merchant_discount_minor'), v_items);
  v_own := COALESCE((v_cust ->> 'own_delivery') = 'true', false);
  v_name := nullif(left(btrim(COALESCE(v_cust ->> 'name', '')), 60), '');
  v_phone := CASE WHEN v_own THEN nullif(regexp_replace(COALESCE(v_cust ->> 'phone', ''), '[^0-9+]', '', 'g'), '') END;
  IF v_phone IS NOT NULL AND v_phone !~ '^\+?[0-9]{6,15}$' THEN v_phone := NULL; END IF;
  v_type := CASE WHEN _order ->> 'type' = 'preorder' THEN 'preorder' ELSE 'instant' END;
  BEGIN v_eta := (_order ->> 'pickup_eta')::timestamptz; EXCEPTION WHEN others THEN v_eta := NULL; END;
  v_prep := (public.pickup_settings_of(_venue)).prep_minutes;
  v_fire := CASE WHEN v_type = 'preorder' AND v_eta IS NOT NULL THEN v_eta - make_interval(mins => v_prep) END;
  -- A copy of what the platform sent, without anything personal; and not a large one.
  v_payload := COALESCE(CASE WHEN jsonb_typeof(_order -> 'payload') = 'object' THEN _order -> 'payload' END, '{}'::jsonb)
               - ARRAY['consumer_name', 'consumer_phone_number', 'customer', 'phone', 'address', 'delivery', 'courier',
                       'company_name', 'company_tax_id', 'company_address', 'name', 'email'];
  IF nullif(btrim(COALESCE(_order ->> 'comment', '')), '') IS NOT NULL THEN
    v_payload := v_payload || jsonb_build_object('comment', left(btrim(_order ->> 'comment'), 300));
  END IF;
  IF pg_column_size(v_payload) > 20000 THEN v_payload := NULL; END IF;

  INSERT INTO public.external_orders(venue_id, channel, external_order_id, display_code, state, platform_version, platform_status,
      order_type, pickup_eta, fire_at, own_delivery, guest_name, guest_phone, delivery_address, currency,
      items_minor, merchant_discount_minor, owed_minor, platform_discount_minor, fee_minor, tip_minor, lines, payload)
  VALUES (_venue, v_channel, v_ext, nullif(left(btrim(COALESCE(_order ->> 'display_code', '')), 12), ''),
      CASE WHEN v_cancel THEN 'cancelled_by_platform' WHEN v_invalid THEN 'needs_attention' ELSE 'received' END,
      nullif(btrim(COALESCE(_order ->> 'version', '')), ''), v_status,
      v_type, v_eta, v_fire, v_own, v_name, v_phone,
      CASE WHEN v_own THEN nullif(left(btrim(COALESCE(v_cust ->> 'address', '')), 200), '') END,
      COALESCE(nullif(upper(btrim(COALESCE(_order ->> 'currency', ''))), ''), public.a_venue_currency(_venue), 'BAM'),
      v_items, v_md, GREATEST(v_items - v_md, 0),
      public.external_minor(_order ->> 'platform_discount_minor'),
      public.external_minor(_order ->> 'fee_minor'),
      public.external_minor(_order ->> 'tip_minor'),
      v_lines, v_payload)
  RETURNING id INTO v_id;

  IF v_invalid THEN
    UPDATE public.external_orders
       SET attention_reason = 'invalid_lines', attention_since = now(),
           attention_detail = jsonb_build_object('note', 'Some lines could not be read; the kitchen needs the platform''s own screen for this order.')
     WHERE id = v_id;
  END IF;
  PERFORM public.write_audit('external_order.received', 'external_order', v_id, NULL,
    jsonb_build_object('channel', v_channel, 'display_code', _order ->> 'display_code', 'lines', jsonb_array_length(v_lines),
                       'owed_minor', GREATEST(v_items - v_md, 0), 'cancelled', v_cancel), NULL);

  IF NOT v_cancel AND NOT v_invalid THEN
    PERFORM public.external_order_try_kitchen(v_id);
  END IF;
  RETURN public.external_order_view(v_id) || jsonb_build_object('replayed', false);
END;
$$;

/** Scheduled (preorder) rows whose time has come reach the kitchen. */
CREATE FUNCTION public.external_order_release_due(_venue uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_id uuid;
  v_n integer := 0;
BEGIN
  FOR v_id IN
    SELECT id FROM public.external_orders
     WHERE venue_id = _venue AND state = 'scheduled' AND fire_at <= public.menu_time_now()
     ORDER BY fire_at FOR UPDATE SKIP LOCKED
  LOOP
    -- The row leaves 'scheduled' first so that the kitchen step does not hold it again.
    UPDATE public.external_orders SET state = 'received', order_type = 'instant' WHERE id = v_id;
    PERFORM public.external_order_try_kitchen(v_id);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

CREATE FUNCTION public.run_scheduled_external_release() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid;
  v_n integer := 0;
BEGIN
  FOR v_venue IN
    SELECT DISTINCT venue_id FROM public.external_orders WHERE state = 'scheduled' AND fire_at <= public.menu_time_now()
  LOOP
    PERFORM public.use_venue(v_venue);
    v_n := v_n + public.external_order_release_due(v_venue);
  END LOOP;
  RETURN v_n;
END;
$$;

-- ------------------------------------------------------------- 7. staff

/**
 * The counter's delivery list: every open row and today's, oldest eta first; rows that need someone first.
 * Releases due scheduled orders first. `attention` counts the rows with an open alarm.
 */
CREATE FUNCTION public.staff_delivery_board() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.external_staff_venue();
  v_now timestamptz := public.menu_time_now();
  v_day_start timestamptz := ((v_now AT TIME ZONE public.pickup_tz())::date)::timestamp AT TIME ZONE public.pickup_tz();
BEGIN
  PERFORM public.external_order_release_due(v_venue);
  RETURN jsonb_build_object(
    'enabled', public.feature_enabled(v_venue, 'delivery'),
    'venue_id', v_venue, 'now', v_now,
    'attention', (SELECT count(*) FROM public.external_orders e
                   WHERE e.venue_id = v_venue AND e.attention_reason IS NOT NULL AND e.acknowledged_at IS NULL)::int,
    'orders', COALESCE((
      SELECT jsonb_agg(public.external_order_view(e.id)
               ORDER BY (e.attention_reason IS NOT NULL AND e.acknowledged_at IS NULL) DESC,
                        e.state IN ('handed_over', 'cancelled_by_platform', 'cancelled'),
                        COALESCE(e.pickup_eta, e.created_at), e.created_at)
        FROM public.external_orders e
       WHERE e.venue_id = v_venue
         AND (e.created_at >= v_day_start
              OR e.state NOT IN ('handed_over', 'cancelled_by_platform', 'cancelled')
              OR (e.attention_reason IS NOT NULL AND e.acknowledged_at IS NULL))), '[]'::jsonb));
END;
$$;

/** Someone has seen the alarm (a platform cancel, a sold-out dish, an unmapped line): it stops being one. The order itself is untouched. */
CREATE FUNCTION public.staff_delivery_ack(_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.external_staff_venue();
  e public.external_orders;
  v_replay jsonb;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('staff_delivery_ack', _idempotency_key, jsonb_build_object('id', _id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO e FROM public.external_orders WHERE id = _id AND venue_id = v_venue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Delivery order not found' USING ERRCODE = 'no_data_found'; END IF;
  IF e.attention_reason IS NOT NULL AND e.acknowledged_at IS NULL THEN
    UPDATE public.external_orders
       SET acknowledged_at = now(), acknowledged_by = auth.uid(), updated_at = now(),
           state = CASE WHEN state = 'needs_attention' THEN CASE WHEN ready_at IS NOT NULL THEN 'ready' ELSE 'ordered_in_kitchen' END ELSE state END
     WHERE id = e.id;
    PERFORM public.write_audit('external_order.acknowledged', 'external_order', e.id, NULL,
      jsonb_build_object('reason', e.attention_reason), NULL, NULL, _idempotency_key);
  END IF;
  v_result := public.external_order_view(e.id);
  RETURN public.idem_finish('staff_delivery_ack', _idempotency_key, v_result);
END;
$$;

/** Try the kitchen step again (after a dish was mapped, or after a failure). Only for a row that has no kitchen order yet. */
CREATE FUNCTION public.staff_delivery_retry(_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.external_staff_venue();
  e public.external_orders;
  v_replay jsonb;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('staff_delivery_retry', _idempotency_key, jsonb_build_object('id', _id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO e FROM public.external_orders WHERE id = _id AND venue_id = v_venue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Delivery order not found' USING ERRCODE = 'no_data_found'; END IF;
  IF e.order_id IS NOT NULL OR e.state NOT IN ('needs_mapping', 'needs_attention', 'received', 'scheduled') THEN
    RAISE EXCEPTION 'This order already went to the kitchen' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.external_orders SET state = 'received', attention_reason = NULL, attention_detail = NULL,
         attention_since = NULL, acknowledged_at = NULL, order_type = 'instant' WHERE id = e.id;
  PERFORM public.external_order_try_kitchen(e.id);
  PERFORM public.write_audit('external_order.retried', 'external_order', e.id, NULL, NULL, NULL, NULL, _idempotency_key);
  v_result := public.external_order_view(e.id);
  RETURN public.idem_finish('staff_delivery_retry', _idempotency_key, v_result);
END;
$$;

/**
 * The courier has the bag. Phase A records ONLY that: no payment, no receipt, no fiscal call (those are phase B and
 * wait for the tax answers). The kitchen must have the order ready first.
 */
CREATE FUNCTION public.staff_delivery_handover(_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.external_staff_venue();
  e public.external_orders;
  v_replay jsonb;
  v_status public.order_status;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('staff_delivery_handover', _idempotency_key, jsonb_build_object('id', _id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO e FROM public.external_orders WHERE id = _id AND venue_id = v_venue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Delivery order not found' USING ERRCODE = 'no_data_found'; END IF;
  IF e.state IN ('cancelled_by_platform', 'cancelled') THEN
    RAISE EXCEPTION 'This order was cancelled' USING ERRCODE = 'check_violation';
  END IF;
  IF e.state <> 'handed_over' THEN
    SELECT status INTO v_status FROM public.orders WHERE id = e.order_id;
    IF e.order_id IS NULL OR v_status NOT IN ('ready', 'served') THEN
      RAISE EXCEPTION 'The kitchen has not marked this order ready' USING ERRCODE = 'check_violation';
    END IF;
    UPDATE public.external_orders SET state = 'handed_over', handed_over_at = now(), handed_over_by = auth.uid(),
           ready_at = COALESCE(ready_at, now()), updated_at = now() WHERE id = e.id;
    PERFORM public.write_audit('external_order.handed_over', 'external_order', e.id, NULL,
      jsonb_build_object('channel', e.channel), NULL, NULL, _idempotency_key);
  END IF;
  v_result := public.external_order_view(e.id);
  RETURN public.idem_finish('staff_delivery_handover', _idempotency_key, v_result);
END;
$$;

/** Map a platform dish to one of this restaurant's dishes (a person's decision, audited), and retry the orders held for it. */
CREATE FUNCTION public.staff_external_map_item(_channel text, _external_id text, _menu_item_id uuid, _idempotency_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_venue uuid := public.external_staff_venue();
  v_replay jsonb;
  v_ext text := left(btrim(COALESCE(_external_id, '')), 120);
  v_id uuid;
  v_n integer := 0;
  v_result jsonb;
BEGIN
  v_replay := public.idem_begin('staff_external_map_item', _idempotency_key,
                                jsonb_build_object('channel', _channel, 'external', v_ext, 'item', _menu_item_id));
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF _channel NOT IN ('wolt', 'glovo', 'korpa', 'zapp', 'phone', 'other') OR v_ext = '' THEN
    RAISE EXCEPTION 'Pick the channel and the platform''s dish id' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE id = _menu_item_id AND venue_id = v_venue) THEN
    RAISE EXCEPTION 'That dish is not on this restaurant''s menu' USING ERRCODE = 'no_data_found';
  END IF;
  INSERT INTO public.external_item_map(venue_id, channel, external_id, menu_item_id, mapped_by)
  VALUES (v_venue, _channel, v_ext, _menu_item_id, auth.uid())
  ON CONFLICT (venue_id, channel, external_id) DO UPDATE SET menu_item_id = EXCLUDED.menu_item_id, mapped_by = EXCLUDED.mapped_by;
  PERFORM public.write_audit('external_item.mapped', 'external_item_map', _menu_item_id, NULL,
    jsonb_build_object('channel', _channel, 'external_id', v_ext), NULL, NULL, _idempotency_key);
  -- Rows that had no kitchen order only because nothing was mapped.
  FOR v_id IN
    SELECT id FROM public.external_orders
     WHERE venue_id = v_venue AND channel = _channel AND state = 'needs_mapping' AND order_id IS NULL
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(lines) x WHERE x ->> 'external_id' = v_ext)
     FOR UPDATE
  LOOP
    UPDATE public.external_orders SET state = 'received', attention_reason = NULL, attention_detail = NULL,
           attention_since = NULL, order_type = 'instant' WHERE id = v_id;
    PERFORM public.external_order_try_kitchen(v_id);
    v_n := v_n + 1;
  END LOOP;
  v_result := jsonb_build_object('channel', _channel, 'external_id', v_ext, 'menu_item_id', _menu_item_id, 'released', v_n);
  RETURN public.idem_finish('staff_external_map_item', _idempotency_key, v_result);
END;
$$;

-- The kitchen's own "ready" / "cancelled" keeps the intake row in step (like pickup_on_order_change).
CREATE FUNCTION public.external_on_order_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.status IN ('ready', 'served') THEN
    UPDATE public.external_orders
       SET ready_at = COALESCE(ready_at, now()),
           state = CASE WHEN state = 'ordered_in_kitchen' THEN 'ready' ELSE state END, updated_at = now()
     WHERE order_id = NEW.id AND ready_at IS NULL;
  ELSIF NEW.status = 'cancelled' THEN
    UPDATE public.external_orders
       SET state = CASE WHEN state IN ('handed_over', 'cancelled_by_platform', 'cancelled') THEN state ELSE 'cancelled' END, updated_at = now()
     WHERE order_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER zz_external_on_order_change AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.external_on_order_change();

-- ------------------------------------------------------------- 8. 90 days

-- legal_retention_sweep (20261218000100) with one more block: the intake table's personal fields and payload copy.
CREATE OR REPLACE FUNCTION public.legal_retention_sweep(_now timestamptz DEFAULT now()) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_cutoff timestamptz := _now - make_interval(days => public.legal_retention_days());
  v_orders int := 0;
  v_sessions int := 0;
  v_joins int := 0;
  v_reservations int := 0;
  v_messages int := 0;
  v_external int := 0;
BEGIN
  -- Only the nightly job (or the database owner) may run it: it rewrites every restaurant's rows.
  IF COALESCE(current_setting('tirumi.scheduled_job', true), '') <> 'on'
     AND auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'Only the nightly job removes old guest details' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.orders
     SET guest_name = NULL
   WHERE guest_name IS NOT NULL AND created_at < v_cutoff;
  GET DIAGNOSTICS v_orders = ROW_COUNT;

  UPDATE public.table_sessions
     SET guest_name = NULL
   WHERE guest_name IS NOT NULL AND is_active = false AND opened_at < v_cutoff;
  GET DIAGNOSTICS v_sessions = ROW_COUNT;

  DELETE FROM public.session_join_requests WHERE created_at < v_cutoff;
  GET DIAGNOSTICS v_joins = ROW_COUNT;

  UPDATE public.reservations
     SET guest_name = 'Anonimizirano', guest_phone = '', note = NULL, reply = NULL
   WHERE reserved_for < v_cutoff
     AND (guest_name IS DISTINCT FROM 'Anonimizirano' OR guest_phone <> '' OR note IS NOT NULL OR reply IS NOT NULL);
  GET DIAGNOSTICS v_reservations = ROW_COUNT;

  UPDATE public.reservation_messages m
     SET detail = NULL
    FROM public.reservations r
   WHERE r.id = m.reservation_id AND r.reserved_for < v_cutoff AND m.detail IS NOT NULL;
  GET DIAGNOSTICS v_messages = ROW_COUNT;

  UPDATE public.external_orders
     SET guest_name = NULL, guest_phone = NULL, delivery_address = NULL, payload = NULL
   WHERE created_at < v_cutoff
     AND (guest_name IS NOT NULL OR guest_phone IS NOT NULL OR delivery_address IS NOT NULL OR payload IS NOT NULL);
  GET DIAGNOSTICS v_external = ROW_COUNT;

  RETURN jsonb_build_object(
    'cutoff', v_cutoff,
    'order_names_removed', v_orders,
    'session_names_removed', v_sessions,
    'join_requests_deleted', v_joins,
    'reservations_anonymised', v_reservations,
    'reservation_messages_cleared', v_messages,
    'delivery_orders_cleared', v_external);
END;
$$;

-- ------------------------------------------------------------- 9. reports

/**
 * Delivery orders in a period of trading days, by channel (manager only): orders, products at the platform's prices,
 * merchant-funded discounts, what the platform OWES (not collected: nothing records a payment yet, and settlements
 * are not tracked), cancelled by the platform, and orders still needing someone. Not a fiscal document. Only a platform
 * (Wolt, Glovo, Korpa, Zapp) owes anything: for a phone order the guest pays the restaurant, so its owed figure is 0.
 */
CREATE FUNCTION public.reports_delivery(_from date, _to date) RETURNS jsonb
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
      SELECT e.*, public.business_day(e.created_at) AS day
        FROM public.external_orders e
       WHERE e.venue_id = v_venue AND e.created_at >= v_from AND e.created_at < v_to
    )
    SELECT jsonb_build_object(
      'from', _from, 'to', _to, 'currency', public.till_currency(v_venue),
      'channels', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'channel', c.channel,
          'orders', COALESCE(x.n, 0), 'items_minor', COALESCE(x.items, 0), 'merchant_discount_minor', COALESCE(x.md, 0),
          'owed_minor', COALESCE(x.owed, 0), 'cancelled', COALESCE(x.cancelled, 0), 'cancelled_minor', COALESCE(x.cancelled_minor, 0),
          'needs_attention', COALESCE(x.attention, 0)) ORDER BY c.ord)
         FROM (VALUES ('wolt', 1), ('glovo', 2), ('korpa', 3), ('zapp', 4), ('phone', 5), ('other', 6)) AS c(channel, ord)
         LEFT JOIN (SELECT channel,
                           (count(*) FILTER (WHERE state NOT IN ('cancelled_by_platform', 'cancelled')))::int AS n,
                           COALESCE(sum(items_minor) FILTER (WHERE state NOT IN ('cancelled_by_platform', 'cancelled')), 0)::bigint AS items,
                           COALESCE(sum(merchant_discount_minor) FILTER (WHERE state NOT IN ('cancelled_by_platform', 'cancelled')), 0)::bigint AS md,
                           COALESCE(sum(owed_minor) FILTER (WHERE state NOT IN ('cancelled_by_platform', 'cancelled')
                                                              AND channel IN ('wolt', 'glovo', 'korpa', 'zapp')), 0)::bigint AS owed,
                           (count(*) FILTER (WHERE state IN ('cancelled_by_platform', 'cancelled')))::int AS cancelled,
                           COALESCE(sum(owed_minor) FILTER (WHERE state IN ('cancelled_by_platform', 'cancelled')), 0)::bigint AS cancelled_minor,
                           (count(*) FILTER (WHERE attention_reason IS NOT NULL AND acknowledged_at IS NULL))::int AS attention
                      FROM s GROUP BY channel) x ON x.channel = c.channel), '[]'::jsonb),
      'owed_minor', COALESCE((SELECT sum(owed_minor) FROM s WHERE state NOT IN ('cancelled_by_platform', 'cancelled')
                                                              AND channel IN ('wolt', 'glovo', 'korpa', 'zapp')), 0)::bigint,
      'settled_tracked', false,
      'notice', 'Owed by the platforms for the products, not money collected: no platform payment or payout is recorded here. Not a fiscal document.')
  );
END;
$$;

/**
 * reports_channels (20261225000100) with a third channel: an order that came from a delivery platform (or the phone)
 * is 'delivery', no longer counted as a table's. Same shape otherwise; `by_day` gains delivery_minor / delivery_orders.
 */
CREATE OR REPLACE FUNCTION public.reports_channels(_from date, _to date) RETURNS jsonb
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
             CASE WHEN po.id IS NOT NULL THEN 'pickup' WHEN eo.id IS NOT NULL THEN 'delivery' ELSE 'table' END AS channel,
             po.asap, po.pickup_at,
             (SELECT COALESCE(sum(oi.quantity - oi.voided_quantity), 0) FROM public.order_items oi WHERE oi.order_id = co.id)::int AS items
        FROM public.completed_orders co
        JOIN public.orders o ON o.id = co.id AND o.venue_id = v_venue
        LEFT JOIN public.pickup_orders po ON po.order_id = co.id
        LEFT JOIN public.external_orders eo ON eo.order_id = co.id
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
          FROM (VALUES ('table', 1), ('pickup', 2), ('delivery', 3)) AS c(channel, ord)
          LEFT JOIN (SELECT channel, count(*)::int AS n, sum(net)::bigint AS net, sum(items)::int AS items FROM s GROUP BY channel) x
                 ON x.channel = c.channel
          CROSS JOIN (SELECT sum(net) AS net FROM s) t),
      'by_day', COALESCE((SELECT jsonb_agg(jsonb_build_object('day', d.day, 'table_minor', d.tbl, 'pickup_minor', d.pck,
                                                              'table_orders', d.tn, 'pickup_orders', d.pn,
                                                              'delivery_minor', d.dlv, 'delivery_orders', d.dn) ORDER BY d.day)
                            FROM (SELECT day,
                                         COALESCE(sum(net) FILTER (WHERE channel = 'table'), 0)::bigint AS tbl,
                                         COALESCE(sum(net) FILTER (WHERE channel = 'pickup'), 0)::bigint AS pck,
                                         COALESCE(sum(net) FILTER (WHERE channel = 'delivery'), 0)::bigint AS dlv,
                                         (count(*) FILTER (WHERE channel = 'table'))::int AS tn,
                                         (count(*) FILTER (WHERE channel = 'pickup'))::int AS pn,
                                         (count(*) FILTER (WHERE channel = 'delivery'))::int AS dn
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

-- reports_exceptions, reports_tables and reports_accountant (20261225000100), each with one more line: a delivery order's
-- check (on the hidden take-away table) is channel 'delivery' in the exceptions and the accountant's payment list, and is
-- not counted as a table's check in the table-turn report. Nothing else in them changes.
CREATE OR REPLACE FUNCTION public.reports_exceptions(_from date, _to date) RETURNS jsonb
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
                                   WHEN EXISTS (SELECT 1 FROM public.pickup_orders po WHERE po.check_id = e.check_id) THEN 'pickup'
                                   WHEN EXISTS (SELECT 1 FROM public.external_orders eo WHERE eo.check_id = e.check_id) THEN 'delivery' ELSE 'table' END,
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
CREATE OR REPLACE FUNCTION public.reports_tables(_from date, _to date) RETURNS jsonb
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
         AND NOT EXISTS (SELECT 1 FROM public.external_orders eo WHERE eo.check_id = ts.id)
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
CREATE OR REPLACE FUNCTION public.reports_accountant(_from date, _to date) RETURNS jsonb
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
             'channel', CASE WHEN EXISTS (SELECT 1 FROM public.pickup_orders po WHERE po.check_id = p.check_id) THEN 'pickup'
                             WHEN EXISTS (SELECT 1 FROM public.external_orders eo WHERE eo.check_id = p.check_id) THEN 'delivery' ELSE 'table' END,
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

-- ------------------------------------------------------------- 11. the legacy payment label

-- till_sync_orders (20261207000200) wrote 'pos_terminal' on orders.payment_method for every method that was not
-- cash, pos_terminal or card_online: a transfer, a voucher or a sale on account showed in the old reports and badges
-- as a card-terminal sale. The label now names the method it was; PaymentBadge shows the three new ones.
ALTER TABLE public.orders DROP CONSTRAINT orders_payment_method_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_payment_method_check CHECK (
  payment_method IS NULL OR payment_method = ANY (ARRAY['card_online', 'cash', 'pos_terminal', 'card', 'bank_transfer', 'voucher', 'on_account']));

CREATE OR REPLACE FUNCTION public.till_sync_orders(_check_id uuid, _payment_id uuid DEFAULT NULL, _method text DEFAULT NULL)
RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_due bigint;
  o record;
  v_covered boolean;
  v_changed integer := 0;
  -- The legacy label is the real method. A method the old label cannot express (an unknown one) leaves the
  -- order's own label as it was; it is never turned into 'pos_terminal' (a card-terminal sale it was not).
  v_method text := CASE WHEN _method IN ('cash', 'pos_terminal', 'card_online', 'bank_transfer', 'voucher', 'on_account')
                        THEN _method ELSE NULL END;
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

-- ------------------------------------------------------------- 10. grants

REVOKE ALL ON FUNCTION public.external_version_newer(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_minor(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_staff_venue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_line_item(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_order_view(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_order_to_kitchen(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_order_try_kitchen(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_order_ingest(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_order_release_due(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.run_scheduled_external_release() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.external_on_order_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_delivery_board() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_delivery_ack(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_delivery_retry(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_delivery_handover(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_external_map_item(text, text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reports_delivery(date, date) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.external_version_newer(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.external_minor(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.external_staff_venue() TO service_role;
GRANT EXECUTE ON FUNCTION public.external_line_item(uuid, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.external_order_view(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.external_order_to_kitchen(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.external_order_try_kitchen(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.external_order_ingest(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.external_order_release_due(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.run_scheduled_external_release() TO service_role;
GRANT EXECUTE ON FUNCTION public.staff_delivery_board() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_delivery_ack(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_delivery_retry(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_delivery_handover(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_external_map_item(text, text, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reports_delivery(date, date) TO authenticated, service_role;

-- Every minute where pg_cron exists: scheduled delivery orders reach the kitchen on time even with no screen open.
DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      EXECUTE $q$SELECT cron.schedule('tirumi-external-release', '* * * * *', 'SELECT public.run_scheduled_external_release()')$q$;
    EXCEPTION WHEN others THEN NULL;
    END;
  END IF;
END $cron$;
