-- Phase 1, workstream C: guest CRM, schema (docs/architecture/phase1.md 2.7 and 3C).
--
-- One venue, one guest list: a guest row belongs to one restaurant (the
-- controller); tirumi is the processor. Consent is an append-only ledger:
-- the current state is the latest event per (guest, channel, purpose) and is
-- never stored. Phone numbers and e-mail addresses live only in
-- crm_guest_identifiers, which staff can read only with crm.export (list
-- views go through functions that mask them). Nothing here holds allergy,
-- diet or religion data (special-category data on a named profile).
--
-- Every table: venue_id NOT NULL DEFAULT current_venue(), row level security,
-- no access for anon, staff reads gated by has_permission('crm.view'), writes
-- only through the SECURITY DEFINER functions of 20261205000200.

-- ---------------------------------------------------------------- settings

CREATE TABLE public.crm_settings (
    venue_id uuid PRIMARY KEY DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    -- The restaurant's WhatsApp Business number, digits only with country code (wa.me link target).
    whatsapp_number text,
    -- Country calling code used when a guest types a local number ("061 123 456").
    phone_country_code text NOT NULL DEFAULT '387',
    -- Share of guests kept out of every campaign, fixed per guest at enrolment (hash).
    holdout_pct integer NOT NULL DEFAULT 15,
    quiet_from time NOT NULL DEFAULT '21:00',
    quiet_to time NOT NULL DEFAULT '09:00',
    -- One automated marketing message per guest per this many days (Toast's cap).
    marketing_cap_days integer NOT NULL DEFAULT 28,
    winback_min_days integer NOT NULL DEFAULT 21,
    privacy_contact text,
    -- The guest app's address ("https://order.example.com"): unsubscribe and guest-page links in messages.
    public_url text,
    -- Owner alert on a visit rating at or below this (the review ask itself is shown to everyone).
    low_rating_alert_at integer NOT NULL DEFAULT 2,
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT crm_settings_whatsapp_check CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^[1-9][0-9]{6,14}$'),
    CONSTRAINT crm_settings_cc_check CHECK (phone_country_code ~ '^[1-9][0-9]{0,2}$'),
    CONSTRAINT crm_settings_holdout_check CHECK (holdout_pct BETWEEN 5 AND 50),
    CONSTRAINT crm_settings_cap_check CHECK (marketing_cap_days BETWEEN 7 AND 90),
    CONSTRAINT crm_settings_winback_check CHECK (winback_min_days BETWEEN 14 AND 180),
    CONSTRAINT crm_settings_alert_check CHECK (low_rating_alert_at BETWEEN 0 AND 4),
    CONSTRAINT crm_settings_url_check CHECK (public_url IS NULL OR public_url ~ '^https?://[^\s/]+(/[^\s]*)?$')
);

-- ------------------------------------------------------------------ guests

CREATE TABLE public.crm_guests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    first_seen_source text NOT NULL DEFAULT 'order_sent',
    language text NOT NULL DEFAULT 'bs',
    first_name text,
    birthday_md text,
    status text NOT NULL DEFAULT 'active',
    -- Fixed at enrolment by hash, for every campaign measure (phase1.md 2.7, crm-research 6.2 M9).
    holdout boolean NOT NULL DEFAULT false,
    anonymised_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT crm_guests_language_check CHECK (language IN ('bs', 'en', 'ar')),
    CONSTRAINT crm_guests_status_check CHECK (status IN ('active', 'anonymised')),
    CONSTRAINT crm_guests_birthday_check CHECK (birthday_md IS NULL OR birthday_md ~ '^\d{2}-\d{2}$'),
    CONSTRAINT crm_guests_first_name_check CHECK (first_name IS NULL OR char_length(first_name) <= 40),
    CONSTRAINT crm_guests_source_check CHECK (first_seen_source IN ('order_sent', 'tab', 'import', 'demo')),
    CONSTRAINT crm_guests_anon_check CHECK (status = 'active' OR (first_name IS NULL AND birthday_md IS NULL))
);
CREATE INDEX idx_crm_guests_venue ON public.crm_guests (venue_id, created_at DESC);

ALTER TABLE public.table_sessions
  ADD CONSTRAINT table_sessions_crm_guest_fkey FOREIGN KEY (crm_guest_id) REFERENCES public.crm_guests(id) ON DELETE SET NULL;
CREATE INDEX idx_table_sessions_crm_guest ON public.table_sessions (crm_guest_id) WHERE crm_guest_id IS NOT NULL;

CREATE TABLE public.crm_guest_identifiers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id uuid NOT NULL REFERENCES public.crm_guests(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    type text NOT NULL,
    -- phone: E.164 ("+38761123456"); email: lower-case; device: sha256 hex of the device token.
    value text NOT NULL,
    verified_at timestamptz,
    verification_method text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT crm_guest_identifiers_type_check CHECK (type IN ('phone', 'email', 'device')),
    CONSTRAINT crm_guest_identifiers_value_check CHECK (
      (type = 'phone' AND value ~ '^\+[1-9][0-9]{6,14}$')
      OR (type = 'email' AND value ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND value = lower(value) AND char_length(value) <= 254)
      OR (type = 'device' AND value ~ '^[0-9a-f]{64}$')),
    CONSTRAINT crm_guest_identifiers_method_check CHECK (verification_method IS NULL OR verification_method IN
      ('whatsapp_message', 'email_link', 'sms_code', 'device', 'message_link', 'demo')),
    CONSTRAINT crm_guest_identifiers_uniq UNIQUE (venue_id, type, value)
);
CREATE INDEX idx_crm_guest_identifiers_guest ON public.crm_guest_identifiers (guest_id);

-- A short code the guest sends from WhatsApp to prove the number is theirs.
CREATE TABLE public.crm_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id uuid NOT NULL REFERENCES public.crm_guests(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    channel text NOT NULL DEFAULT 'whatsapp',
    code text NOT NULL,
    -- sha256 of the device token that asked, so verifying also verifies that device.
    device_hash text,
    session_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    CONSTRAINT crm_verifications_channel_check CHECK (channel IN ('whatsapp', 'email', 'sms')),
    CONSTRAINT crm_verifications_code_check CHECK (code ~ '^[A-Z0-9]{6}$'),
    CONSTRAINT crm_verifications_code_uniq UNIQUE (venue_id, code)
);
CREATE INDEX idx_crm_verifications_session ON public.crm_verifications (session_id);

-- ----------------------------------------------------------------- consent

-- The exact wording shown, versioned; immutable once published.
CREATE TABLE public.crm_consent_texts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- NULL = tirumi's default text, used by every venue that has not published its own.
    venue_id uuid REFERENCES public.venues(id) ON DELETE CASCADE,
    channel text NOT NULL,
    purpose text NOT NULL,
    language text NOT NULL,
    version integer NOT NULL,
    body text NOT NULL,
    -- Draft wording pending a lawyer's review (crm-research.md [LAWYER] items); shown, and marked in the admin.
    legal_review_pending boolean NOT NULL DEFAULT true,
    published_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT crm_consent_texts_channel_check CHECK (channel IN ('whatsapp', 'viber', 'sms', 'email')),
    CONSTRAINT crm_consent_texts_purpose_check CHECK (purpose IN ('marketing', 'loyalty_service')),
    CONSTRAINT crm_consent_texts_language_check CHECK (language IN ('bs', 'en', 'ar')),
    CONSTRAINT crm_consent_texts_body_check CHECK (char_length(btrim(body)) BETWEEN 20 AND 2000),
    CONSTRAINT crm_consent_texts_version_check CHECK (version > 0)
);
CREATE UNIQUE INDEX crm_consent_texts_uniq ON public.crm_consent_texts
  (COALESCE(venue_id, '00000000-0000-0000-0000-000000000000'::uuid), channel, purpose, language, version);

CREATE TABLE public.crm_consent_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id uuid NOT NULL REFERENCES public.crm_guests(id),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    channel text NOT NULL,
    purpose text NOT NULL,
    action text NOT NULL,
    text_id uuid NOT NULL REFERENCES public.crm_consent_texts(id),
    -- How: 'checkbox' (the guest's own tap), 'whatsapp_message', 'stop_reply', 'guest_page', 'unsubscribe_link', 'erasure'.
    method text NOT NULL,
    source_screen text NOT NULL,
    session_id uuid,
    -- sha256 of venue + the contact it covers: the minimal proof that survives erasure.
    identifier_hash text,
    -- The guest confirmed being 16 or older (marketing only).
    age_confirmed boolean NOT NULL DEFAULT false,
    -- clock_timestamp: two events in one transaction still have an order.
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT crm_consent_events_channel_check CHECK (channel IN ('whatsapp', 'viber', 'sms', 'email')),
    CONSTRAINT crm_consent_events_purpose_check CHECK (purpose IN ('marketing', 'loyalty_service')),
    CONSTRAINT crm_consent_events_action_check CHECK (action IN ('granted', 'withdrawn')),
    CONSTRAINT crm_consent_events_method_check CHECK (method IN
      ('checkbox', 'whatsapp_message', 'stop_reply', 'guest_page', 'unsubscribe_link', 'erasure', 'demo')),
    CONSTRAINT crm_consent_events_age_check CHECK (action <> 'granted' OR purpose <> 'marketing' OR age_confirmed)
);
CREATE INDEX idx_crm_consent_events_guest ON public.crm_consent_events (guest_id, channel, purpose, occurred_at DESC);

-- Checked before every send; survives erasure, hashed.
CREATE TABLE public.crm_suppressions (
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    identifier_hash text NOT NULL,
    channel text NOT NULL,
    reason text NOT NULL,
    at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue_id, identifier_hash, channel),
    CONSTRAINT crm_suppressions_channel_check CHECK (channel IN ('whatsapp', 'viber', 'sms', 'email')),
    CONSTRAINT crm_suppressions_reason_check CHECK (reason IN ('unsubscribed', 'objected', 'bounced', 'complaint', 'erased'))
);

-- ------------------------------------------------------------------ visits

CREATE TABLE public.crm_visits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id uuid NOT NULL REFERENCES public.crm_guests(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    check_id uuid NOT NULL REFERENCES public.table_sessions(id),
    first_paid_at timestamptz NOT NULL,
    total_minor bigint NOT NULL DEFAULT 0,
    qualifying boolean NOT NULL DEFAULT false,
    -- Why it did or did not earn a stamp.
    stamp_status text NOT NULL DEFAULT 'none',
    CONSTRAINT crm_visits_total_check CHECK (total_minor >= 0),
    CONSTRAINT crm_visits_stamp_status_check CHECK (stamp_status IN
      ('earned', 'capped', 'below_minimum', 'no_programme', 'reversed', 'none')),
    CONSTRAINT crm_visits_check_uniq UNIQUE (check_id)
);
CREATE INDEX idx_crm_visits_guest ON public.crm_visits (guest_id, first_paid_at DESC);
CREATE INDEX idx_crm_visits_venue ON public.crm_visits (venue_id, first_paid_at DESC);

-- ----------------------------------------------------------------- loyalty

CREATE TABLE public.loyalty_programs (
    venue_id uuid PRIMARY KEY DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    stamps_required integer NOT NULL DEFAULT 6,
    head_start integer NOT NULL DEFAULT 1,
    min_order_minor bigint NOT NULL DEFAULT 300,
    reward_kind text NOT NULL DEFAULT 'amount',
    reward_item_id uuid REFERENCES public.menu_items(id) ON DELETE SET NULL,
    reward_amount_minor bigint NOT NULL DEFAULT 0,
    reward_label text,
    reward_label_bs text,
    daily_cap integer NOT NULL DEFAULT 2,
    reward_valid_days integer NOT NULL DEFAULT 90,
    is_active boolean NOT NULL DEFAULT false,
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT loyalty_programs_stamps_check CHECK (stamps_required BETWEEN 2 AND 20),
    CONSTRAINT loyalty_programs_head_start_check CHECK (head_start >= 0 AND head_start < stamps_required),
    CONSTRAINT loyalty_programs_min_check CHECK (min_order_minor >= 0),
    CONSTRAINT loyalty_programs_kind_check CHECK (reward_kind IN ('item', 'amount')),
    CONSTRAINT loyalty_programs_reward_check CHECK (
      (reward_kind = 'item' AND reward_item_id IS NOT NULL) OR (reward_kind = 'amount' AND reward_amount_minor > 0)
      OR NOT is_active),
    CONSTRAINT loyalty_programs_cap_check CHECK (daily_cap BETWEEN 1 AND 10),
    CONSTRAINT loyalty_programs_valid_check CHECK (reward_valid_days BETWEEN 7 AND 365)
);

-- Append-only: a balance is always recomputed from it.
CREATE TABLE public.loyalty_stamp_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id uuid NOT NULL REFERENCES public.crm_guests(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    check_id uuid REFERENCES public.table_sessions(id),
    payment_id uuid REFERENCES public.payments(id),
    reward_id uuid,
    kind text NOT NULL,
    stamps integer NOT NULL,
    business_day date NOT NULL DEFAULT public.business_day(),
    by_staff uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    reason text,
    at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT loyalty_stamp_events_kind_check CHECK (kind IN ('earned', 'head_start', 'manual', 'reversed', 'redeemed')),
    CONSTRAINT loyalty_stamp_events_sign_check CHECK (
      (kind IN ('earned', 'head_start') AND stamps > 0) OR (kind IN ('reversed', 'redeemed') AND stamps < 0)
      OR (kind = 'manual' AND stamps <> 0)),
    CONSTRAINT loyalty_stamp_events_reason_check CHECK (kind <> 'manual' OR nullif(btrim(coalesce(reason, '')), '') IS NOT NULL)
);
CREATE INDEX idx_loyalty_stamp_events_guest ON public.loyalty_stamp_events (guest_id, at);
CREATE INDEX idx_loyalty_stamp_events_check ON public.loyalty_stamp_events (check_id) WHERE check_id IS NOT NULL;
-- One earned stamp per check: replaying payment events never stamps twice.
CREATE UNIQUE INDEX loyalty_stamp_events_earned_once ON public.loyalty_stamp_events (check_id) WHERE kind = 'earned';

CREATE TABLE public.loyalty_rewards (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id uuid NOT NULL REFERENCES public.crm_guests(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    issued_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    -- The short-lived single-use code the guest shows; NULL until they ask for one.
    code text,
    code_expires_at timestamptz,
    redeemed_at timestamptz,
    redeemed_check_id uuid REFERENCES public.table_sessions(id),
    redeemed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    adjustment_id uuid REFERENCES public.check_adjustments(id),
    CONSTRAINT loyalty_rewards_code_check CHECK (code IS NULL OR code ~ '^[0-9]{6}$')
);
CREATE UNIQUE INDEX loyalty_rewards_code_uniq ON public.loyalty_rewards (venue_id, code) WHERE code IS NOT NULL AND redeemed_at IS NULL;
CREATE INDEX idx_loyalty_rewards_guest ON public.loyalty_rewards (guest_id, issued_at DESC);

-- ------------------------------------------------------------------- codes

CREATE TABLE public.discount_codes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    code text NOT NULL,
    kind text NOT NULL,
    value integer NOT NULL,
    starts_at timestamptz,
    ends_at timestamptz,
    max_uses integer,
    per_guest_limit integer,
    min_order_minor bigint NOT NULL DEFAULT 0,
    campaign_id uuid,
    note text,
    is_active boolean NOT NULL DEFAULT true,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT discount_codes_code_check CHECK (code ~ '^[A-Za-z0-9-]{3,24}$'),
    CONSTRAINT discount_codes_kind_check CHECK (kind IN ('percent', 'amount')),
    CONSTRAINT discount_codes_value_check CHECK (value > 0 AND (kind <> 'percent' OR value <= 10000)),
    CONSTRAINT discount_codes_window_check CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at),
    CONSTRAINT discount_codes_max_check CHECK (max_uses IS NULL OR max_uses > 0),
    CONSTRAINT discount_codes_per_guest_check CHECK (per_guest_limit IS NULL OR per_guest_limit > 0),
    CONSTRAINT discount_codes_min_check CHECK (min_order_minor >= 0)
);
-- No citext (the baseline and PGlite do not load it): unique on lower(code).
CREATE UNIQUE INDEX discount_codes_code_uniq ON public.discount_codes (venue_id, lower(code));

CREATE TABLE public.discount_code_uses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code_id uuid NOT NULL REFERENCES public.discount_codes(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    guest_id uuid REFERENCES public.crm_guests(id) ON DELETE SET NULL,
    check_id uuid NOT NULL REFERENCES public.table_sessions(id),
    adjustment_id uuid NOT NULL REFERENCES public.check_adjustments(id),
    at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT discount_code_uses_once_per_check UNIQUE (code_id, check_id)
);
CREATE INDEX idx_discount_code_uses_code ON public.discount_code_uses (code_id, guest_id);

-- --------------------------------------------------------------- campaigns

CREATE TABLE public.crm_templates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    name text NOT NULL,
    purpose text NOT NULL DEFAULT 'marketing',
    -- Words per language; {first_name}, {venue}, {stamps}, {stamps_left} are filled in.
    body_bs text NOT NULL,
    body_en text,
    body_ar text,
    -- WhatsApp: the approved template's name at Meta (NULL until approved; sandbox sends without it).
    provider_template text,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT crm_templates_name_check CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
    CONSTRAINT crm_templates_purpose_check CHECK (purpose IN ('marketing', 'loyalty_service')),
    CONSTRAINT crm_templates_body_check CHECK (char_length(btrim(body_bs)) BETWEEN 1 AND 1000
      AND (body_en IS NULL OR char_length(body_en) <= 1000) AND (body_ar IS NULL OR char_length(body_ar) <= 1000))
);

CREATE TABLE public.crm_campaigns (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    type text NOT NULL,
    name text NOT NULL,
    segment jsonb NOT NULL DEFAULT '{}'::jsonb,
    channel text NOT NULL,
    template_id uuid REFERENCES public.crm_templates(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'draft',
    -- The venue's holdout share when the campaign was set up (guests' arms are fixed in crm_guests.holdout).
    holdout_pct integer NOT NULL DEFAULT 15,
    scheduled_at timestamptz,
    queued_at timestamptz,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT crm_campaigns_type_check CHECK (type IN ('one_off', 'welcome', 'winback', 'review_ask')),
    CONSTRAINT crm_campaigns_channel_check CHECK (channel IN ('whatsapp', 'viber', 'sms', 'email')),
    CONSTRAINT crm_campaigns_status_check CHECK (status IN ('draft', 'active', 'paused', 'queued', 'done', 'cancelled')),
    CONSTRAINT crm_campaigns_segment_check CHECK (jsonb_typeof(segment) = 'object'),
    CONSTRAINT crm_campaigns_name_check CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
    CONSTRAINT crm_campaigns_holdout_check CHECK (holdout_pct BETWEEN 0 AND 50)
);
-- One automation of each kind per venue and channel.
CREATE UNIQUE INDEX crm_campaigns_automation_uniq ON public.crm_campaigns (venue_id, type, channel) WHERE type <> 'one_off';

ALTER TABLE public.discount_codes
  ADD CONSTRAINT discount_codes_campaign_fkey FOREIGN KEY (campaign_id) REFERENCES public.crm_campaigns(id) ON DELETE SET NULL;

CREATE TABLE public.crm_message_sends (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id uuid REFERENCES public.crm_guests(id) ON DELETE SET NULL,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    campaign_id uuid REFERENCES public.crm_campaigns(id) ON DELETE SET NULL,
    channel text NOT NULL,
    purpose text NOT NULL,
    -- What was meant to go out: 'welcome', 'winback', 'review_ask', 'campaign', 'join_confirmed', 'confirm_email', 'reward_ready'.
    template text NOT NULL,
    -- queued → sending → sent → delivered | failed; blocked = the gate said no (logged, never sent);
    -- holdout = the guest's control arm (never sent, counted in the result).
    status text NOT NULL DEFAULT 'queued',
    blocked_reason text,
    body text,
    first_marketing boolean NOT NULL DEFAULT false,
    provider_message_id text,
    sandbox boolean NOT NULL DEFAULT true,
    price_minor bigint,
    currency char(3),
    created_at timestamptz NOT NULL DEFAULT now(),
    claimed_at timestamptz,
    sent_at timestamptz,
    delivered_at timestamptz,
    failed_reason text,
    CONSTRAINT crm_message_sends_channel_check CHECK (channel IN ('whatsapp', 'viber', 'sms', 'email')),
    CONSTRAINT crm_message_sends_purpose_check CHECK (purpose IN ('marketing', 'loyalty_service')),
    CONSTRAINT crm_message_sends_status_check CHECK (status IN
      ('queued', 'sending', 'sent', 'delivered', 'failed', 'blocked', 'holdout')),
    CONSTRAINT crm_message_sends_blocked_check CHECK (status <> 'blocked' OR blocked_reason IS NOT NULL)
);
CREATE INDEX idx_crm_message_sends_queue ON public.crm_message_sends (created_at) WHERE status = 'queued';
CREATE INDEX idx_crm_message_sends_guest ON public.crm_message_sends (guest_id, created_at DESC);
CREATE INDEX idx_crm_message_sends_campaign ON public.crm_message_sends (campaign_id, status);

-- ------------------------------------------------------- rights and alerts

CREATE TABLE public.crm_data_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id uuid REFERENCES public.crm_guests(id) ON DELETE SET NULL,
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    type text NOT NULL,
    -- 'guest_page' (the guest did it themselves) or 'staff' (received by phone, e-mail, letter).
    channel text NOT NULL DEFAULT 'guest_page',
    note text,
    received_at timestamptz NOT NULL DEFAULT now(),
    -- BiH ZZLP Art 14(3): answer within 30 days.
    due_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
    done_at timestamptz,
    handled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    CONSTRAINT crm_data_requests_type_check CHECK (type IN ('access', 'correction', 'erasure', 'objection')),
    CONSTRAINT crm_data_requests_channel_check CHECK (channel IN ('guest_page', 'staff', 'retention')),
    CONSTRAINT crm_data_requests_note_check CHECK (note IS NULL OR char_length(note) <= 500)
);
CREATE INDEX idx_crm_data_requests_open ON public.crm_data_requests (venue_id, due_at) WHERE done_at IS NULL;

-- A low visit rating tells the owner (the review ask itself is the same for everyone).
CREATE TABLE public.crm_feedback_alerts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id) ON DELETE CASCADE,
    check_id uuid REFERENCES public.table_sessions(id) ON DELETE SET NULL,
    rating integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    seen_at timestamptz,
    seen_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    CONSTRAINT crm_feedback_alerts_rating_check CHECK (rating BETWEEN 1 AND 5)
);
CREATE INDEX idx_crm_feedback_alerts_open ON public.crm_feedback_alerts (venue_id, created_at DESC) WHERE seen_at IS NULL;

-- Where the event worker has got to in domain_events (one row).
CREATE TABLE public.crm_worker_state (
    id boolean PRIMARY KEY DEFAULT true,
    last_event_id bigint NOT NULL DEFAULT 0,
    last_retention_day date,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT crm_worker_state_one_row CHECK (id)
);
INSERT INTO public.crm_worker_state(id, last_event_id) VALUES (true, 0);

-- ------------------------------------------------------------------ guards

/**
 * CRM rows change only inside C's functions (they set tirumi.crm_write).
 * The consent ledger and the stamp ledger are append-only: never updated,
 * never deleted. The one exception is erasure, which may clear a consent
 * event's session link (tirumi.crm_write = 'erase').
 */
CREATE FUNCTION public.crm_guard_write() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_ctx text := COALESCE(current_setting('tirumi.crm_write', true), '');
BEGIN
  IF v_ctx NOT IN ('on', 'erase') THEN
    RAISE EXCEPTION '% can only be changed through the guest CRM functions', TG_TABLE_NAME
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE FUNCTION public.crm_guard_ledger() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(current_setting('tirumi.crm_write', true), '') NOT IN ('on', 'erase') THEN
      RAISE EXCEPTION '% can only be written through the guest CRM functions', TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  -- Erasure reduces a consent event to the minimal proof: the session link goes, nothing else changes.
  -- (Nested: a record's fields are resolved per table, so the consent columns are read only for that table.)
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'crm_consent_events'
     AND COALESCE(current_setting('tirumi.crm_write', true), '') = 'erase' THEN
    IF to_jsonb(NEW) - 'session_id' = to_jsonb(OLD) - 'session_id' AND NEW.session_id IS NULL THEN
      RETURN NEW;
    END IF;
  END IF;
  -- A guest row deleted by the venue's own deletion cascades: only the CRM erase path may do that.
  IF TG_OP = 'DELETE' AND TG_TABLE_NAME = 'loyalty_stamp_events'
     AND COALESCE(current_setting('tirumi.crm_write', true), '') = 'erase' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% is append-only: rows are never changed or deleted', TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE FUNCTION public.crm_guard_consent_text() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(current_setting('tirumi.crm_write', true), '') <> 'on' AND auth.uid() IS NOT NULL THEN
      RAISE EXCEPTION 'Consent texts are published through the CRM settings' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A published consent text never changes: publish a new version' USING ERRCODE = 'insufficient_privilege';
END;
$$;

DO $guards$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['crm_guests', 'crm_guest_identifiers', 'crm_verifications', 'crm_suppressions', 'crm_visits',
                           'loyalty_rewards', 'discount_code_uses', 'crm_message_sends', 'crm_data_requests',
                           'crm_feedback_alerts', 'crm_worker_state'] LOOP
    EXECUTE format('CREATE TRIGGER ab_crm_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.crm_guard_write()', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['crm_consent_events', 'loyalty_stamp_events'] LOOP
    EXECUTE format('CREATE TRIGGER ab_crm_ledger BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.crm_guard_ledger()', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['crm_settings', 'crm_guests', 'crm_guest_identifiers', 'crm_verifications', 'crm_consent_events',
                           'crm_suppressions', 'crm_visits', 'loyalty_programs', 'loyalty_stamp_events', 'loyalty_rewards',
                           'discount_codes', 'discount_code_uses', 'crm_templates', 'crm_campaigns', 'crm_message_sends',
                           'crm_data_requests', 'crm_feedback_alerts'] LOOP
    EXECUTE format('CREATE TRIGGER ac_venue_access BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access()', t);
  END LOOP;
END $guards$;

CREATE TRIGGER ab_crm_consent_text BEFORE INSERT OR UPDATE OR DELETE ON public.crm_consent_texts
  FOR EACH ROW EXECUTE FUNCTION public.crm_guard_consent_text();

-- ------------------------------------------------------- row level security

ALTER TABLE public.crm_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_guest_identifiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_consent_texts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_consent_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_suppressions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_stamp_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_code_uses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_message_sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_data_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_feedback_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_worker_state ENABLE ROW LEVEL SECURITY;

-- Read with crm.view (masking happens in the list functions); identifiers and
-- verification codes only with crm.export; no table is ever writable directly.
CREATE POLICY "CRM staff read settings" ON public.crm_settings FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read guests" ON public.crm_guests FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM export reads identifiers" ON public.crm_guest_identifiers FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.export')));
CREATE POLICY "CRM staff read consent texts" ON public.crm_consent_texts FOR SELECT TO authenticated
  USING ((venue_id IS NULL OR venue_id = (SELECT public.current_venue())) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read consent events" ON public.crm_consent_events FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read suppressions" ON public.crm_suppressions FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read visits" ON public.crm_visits FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read loyalty" ON public.loyalty_programs FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "CRM staff read stamps" ON public.loyalty_stamp_events FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read rewards" ON public.loyalty_rewards FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read codes" ON public.discount_codes FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read code uses" ON public.discount_code_uses FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read templates" ON public.crm_templates FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read campaigns" ON public.crm_campaigns FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read sends" ON public.crm_message_sends FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read data requests" ON public.crm_data_requests FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));
CREATE POLICY "CRM staff read alerts" ON public.crm_feedback_alerts FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.has_permission(public.current_venue(), 'crm.view')));

REVOKE ALL ON TABLE public.crm_settings FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_guests FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_guest_identifiers FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_verifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.crm_consent_texts FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_consent_events FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_suppressions FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_visits FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.loyalty_programs FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.loyalty_stamp_events FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.loyalty_rewards FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.discount_codes FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.discount_code_uses FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_templates FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_campaigns FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_message_sends FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_data_requests FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_feedback_alerts FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.crm_worker_state FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.crm_settings, public.crm_guests, public.crm_guest_identifiers, public.crm_consent_texts,
  public.crm_consent_events, public.crm_suppressions, public.crm_visits, public.loyalty_programs, public.loyalty_stamp_events,
  public.loyalty_rewards, public.discount_codes, public.discount_code_uses, public.crm_templates, public.crm_campaigns,
  public.crm_message_sends, public.crm_data_requests, public.crm_feedback_alerts TO authenticated;

GRANT ALL ON TABLE public.crm_settings TO service_role;
GRANT ALL ON TABLE public.crm_guests TO service_role;
GRANT ALL ON TABLE public.crm_guest_identifiers TO service_role;
GRANT ALL ON TABLE public.crm_verifications TO service_role;
GRANT ALL ON TABLE public.crm_consent_texts TO service_role;
GRANT ALL ON TABLE public.crm_consent_events TO service_role;
GRANT ALL ON TABLE public.crm_suppressions TO service_role;
GRANT ALL ON TABLE public.crm_visits TO service_role;
GRANT ALL ON TABLE public.loyalty_programs TO service_role;
GRANT ALL ON TABLE public.loyalty_stamp_events TO service_role;
GRANT ALL ON TABLE public.loyalty_rewards TO service_role;
GRANT ALL ON TABLE public.discount_codes TO service_role;
GRANT ALL ON TABLE public.discount_code_uses TO service_role;
GRANT ALL ON TABLE public.crm_templates TO service_role;
GRANT ALL ON TABLE public.crm_campaigns TO service_role;
GRANT ALL ON TABLE public.crm_message_sends TO service_role;
GRANT ALL ON TABLE public.crm_data_requests TO service_role;
GRANT ALL ON TABLE public.crm_feedback_alerts TO service_role;
GRANT ALL ON TABLE public.crm_worker_state TO service_role;

-- ---------------------------------------------- tirumi's default consent texts
-- Drafts pending a lawyer's review (crm-research.md 6.5, [LAWYER]); a venue may publish its own versions.

INSERT INTO public.crm_consent_texts(venue_id, channel, purpose, language, version, body, legal_review_pending) VALUES
  (NULL, 'whatsapp', 'marketing', 'bs', 1,
   'Želim primati ponude i novosti od {venue} putem WhatsAppa. Imam najmanje 16 godina. Saglasnost mogu povući u svakom trenutku odgovorom STOP ili na svojoj stranici gosta.', true),
  (NULL, 'whatsapp', 'marketing', 'en', 1,
   'I want to receive offers and news from {venue} on WhatsApp. I am 16 or older. I can withdraw at any time by replying STOP or on my guest page.', true),
  (NULL, 'whatsapp', 'marketing', 'ar', 1,
   'أرغب في تلقي العروض والأخبار من {venue} عبر واتساب. عمري 16 عامًا أو أكثر. يمكنني سحب موافقتي في أي وقت بالرد بكلمة STOP أو من صفحتي كضيف.', true),
  (NULL, 'email', 'marketing', 'bs', 1,
   'Želim primati ponude i novosti od {venue} e-mailom. Imam najmanje 16 godina. Saglasnost mogu povući u svakom trenutku putem linka u svakom e-mailu ili na svojoj stranici gosta.', true),
  (NULL, 'email', 'marketing', 'en', 1,
   'I want to receive offers and news from {venue} by e-mail. I am 16 or older. I can withdraw at any time with the link in every e-mail or on my guest page.', true),
  (NULL, 'email', 'marketing', 'ar', 1,
   'أرغب في تلقي العروض والأخبار من {venue} عبر البريد الإلكتروني. عمري 16 عامًا أو أكثر. يمكنني سحب موافقتي في أي وقت عبر الرابط في كل رسالة أو من صفحتي كضيف.', true),
  (NULL, 'whatsapp', 'loyalty_service', 'bs', 1,
   'Potvrđujem svoj broj porukom na WhatsAppu. {venue} mi na ovaj broj šalje samo poruke o pečatima i nagradama, ne reklame.', true),
  (NULL, 'whatsapp', 'loyalty_service', 'en', 1,
   'I confirm my number with a WhatsApp message. {venue} uses this number only for messages about my stamps and rewards, not for advertising.', true),
  (NULL, 'whatsapp', 'loyalty_service', 'ar', 1,
   'أؤكد رقمي برسالة واتساب. يستخدم {venue} هذا الرقم فقط لرسائل الأختام والمكافآت، وليس للإعلانات.', true);
