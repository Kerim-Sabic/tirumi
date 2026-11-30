/**
 * Demo seed for phase-1 workstream "crm" (docs/architecture/phase1.md 2.12).
 * Casa Demo's guest card: the features switched on, a six-stamp card with a
 * coffee as the reward, a handful of made-up members (fictional first names,
 * numbers one digit too short to be anybody's, never messaged: the demo sends nothing) linked to paid
 * visits from the demo history, their consent ledger, one full card with a
 * reward waiting, the three automations, one finished campaign with its
 * holdout arm and its blocked rows, a discount code, a low-rating alert and
 * an open data request. Idempotent: once the members exist, nothing is added.
 * No locked flag (fiscal.*, card_tips) is touched.
 */
import type { SqlDb } from '../../backend/types';
import { RESTAURANT } from '../../brand';
import { asRestore } from '../util';

/** Made-up members: first name (or none), a fictional number, language, marketing channels, visits. */
const MEMBERS: { name: string | null; phone: string; lang: 'bs' | 'en' | 'ar'; wa: boolean; email: string | null; visits: number }[] = [
  { name: 'Amina', phone: '+3876055501', lang: 'bs', wa: true, email: null, visits: 7 },
  { name: 'Haris', phone: '+3876055502', lang: 'bs', wa: true, email: 'haris.demo@mail.example', visits: 5 },
  { name: 'Lejla', phone: '+3876055503', lang: 'bs', wa: false, email: null, visits: 4 },
  { name: 'Emir', phone: '+3876055504', lang: 'bs', wa: true, email: null, visits: 3 },
  { name: 'Sara', phone: '+3876055505', lang: 'en', wa: true, email: 'sara.demo@mail.example', visits: 2 },
  { name: null, phone: '+3876055506', lang: 'bs', wa: false, email: null, visits: 2 },
  { name: 'Tarik', phone: '+3876055507', lang: 'bs', wa: true, email: null, visits: 1 },
  { name: 'Yusuf', phone: '+3876055508', lang: 'ar', wa: false, email: null, visits: 1 },
];

const q = (s: string | null) => (s === null ? 'NULL' : `'${s.replace(/'/g, "''")}'`);

export async function seedCrm(db: SqlDb, now: Date): Promise<void> {
  const venue = RESTAURANT.dbId;
  if (!/^[0-9a-f-]{36}$/.test(venue)) return;
  const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.crm_guests WHERE venue_id = $1::text::uuid`, [venue]);

  await asRestore(db, async () => {
    // Offers on WhatsApp / e-mail need their consent texts marked reviewed before they can be switched on
    // (supabase/migrations/20261218000200). The demo's texts are sample data: the review says so.
    await db.exec(`
      SELECT public.crm_mark_text_reviewed(id, 'Demo build', 'Sample data in the demo build; not a lawyer''s review', CURRENT_DATE)
        FROM public.crm_consent_texts WHERE venue_id IS NULL;`);
    // The product features (never fiscal or card tips).
    await db.exec(`
      INSERT INTO public.venue_features(venue_id, feature, enabled)
      SELECT '${venue}'::uuid, f, true FROM unnest(ARRAY['crm', 'loyalty', 'discount_codes', 'crm.whatsapp', 'crm.email']) f
      ON CONFLICT (venue_id, feature) DO NOTHING;
      INSERT INTO public.crm_settings(venue_id, privacy_contact) VALUES ('${venue}', 'privatnost@casademo.example')
      ON CONFLICT (venue_id) DO NOTHING;`);
    if (rows[0]?.n) return;

    const members = MEMBERS.map((m) => `(${q(m.name)}, ${q(m.phone)}, ${q(m.lang)}, ${m.wa}, ${q(m.email)}, ${m.visits})`).join(',\n        ');
    await db.exec(`
DO $seed$
DECLARE
  v_venue uuid := '${venue}';
  v_now timestamptz := '${now.toISOString()}'::timestamptz;
  v_coffee uuid;
  m record;
  s record;
  g uuid;
  n integer;
  v_first boolean;
  t_wa uuid := (SELECT id FROM public.crm_consent_texts WHERE venue_id IS NULL AND channel = 'whatsapp' AND purpose = 'marketing' AND language = 'bs' ORDER BY version DESC LIMIT 1);
  t_mail uuid := (SELECT id FROM public.crm_consent_texts WHERE venue_id IS NULL AND channel = 'email' AND purpose = 'marketing' AND language = 'bs' ORDER BY version DESC LIMIT 1);
  t_service uuid := (SELECT id FROM public.crm_consent_texts WHERE venue_id IS NULL AND channel = 'whatsapp' AND purpose = 'loyalty_service' AND language = 'bs' ORDER BY version DESC LIMIT 1);
  v_tpl uuid;
  v_campaign uuid;
  v_reward uuid;
BEGIN
  SELECT id INTO v_coffee FROM public.menu_items
   WHERE venue_id = v_venue AND (name ILIKE '%espresso%' OR name ILIKE '%coffee%' OR name ILIKE '%kafa%' OR name ILIKE '%macchiato%')
   ORDER BY price LIMIT 1;
  INSERT INTO public.loyalty_programs(venue_id, stamps_required, head_start, min_order_minor, reward_kind, reward_item_id,
                                     reward_amount_minor, reward_label, reward_label_bs, reward_label_ar, daily_cap, reward_valid_days, is_active)
  VALUES (v_venue, 6, 1, 300, CASE WHEN v_coffee IS NULL THEN 'amount' ELSE 'item' END, v_coffee,
          CASE WHEN v_coffee IS NULL THEN 300 ELSE 0 END, 'A free coffee', 'Besplatna kafa', 'قهوة مجانية', 2, 90, true)
  ON CONFLICT (venue_id) DO NOTHING;

  FOR m IN SELECT * FROM (VALUES
        ${members}
      ) x(name, phone, lang, wa, email, visits) LOOP
    g := gen_random_uuid();
    INSERT INTO public.crm_guests(id, venue_id, created_at, first_seen_source, language, first_name, holdout)
    VALUES (g, v_venue, v_now - interval '60 days', 'demo', m.lang, m.name, public.crm_holdout_for(v_venue, g));
    INSERT INTO public.crm_guest_identifiers(guest_id, venue_id, type, value, verified_at, verification_method, created_at)
    VALUES (g, v_venue, 'phone', m.phone, v_now - interval '60 days', 'demo', v_now - interval '60 days');
    INSERT INTO public.crm_consent_events(guest_id, venue_id, channel, purpose, action, text_id, method, source_screen, identifier_hash, occurred_at)
    VALUES (g, v_venue, 'whatsapp', 'loyalty_service', 'granted', t_service, 'demo', 'whatsapp',
            public.crm_identifier_hash(v_venue, m.phone), v_now - interval '60 days');
    IF m.wa THEN
      INSERT INTO public.crm_consent_events(guest_id, venue_id, channel, purpose, action, text_id, method, source_screen, identifier_hash, age_confirmed, occurred_at)
      VALUES (g, v_venue, 'whatsapp', 'marketing', 'granted', t_wa, 'demo', 'order_sent', public.crm_identifier_hash(v_venue, m.phone), true, v_now - interval '60 days');
    END IF;
    IF m.email IS NOT NULL THEN
      INSERT INTO public.crm_guest_identifiers(guest_id, venue_id, type, value, verified_at, verification_method)
      VALUES (g, v_venue, 'email', m.email, v_now - interval '59 days', 'demo');
      INSERT INTO public.crm_consent_events(guest_id, venue_id, channel, purpose, action, text_id, method, source_screen, identifier_hash, age_confirmed, occurred_at)
      VALUES (g, v_venue, 'email', 'marketing', 'granted', t_mail, 'demo', 'order_sent', public.crm_identifier_hash(v_venue, m.email), true, v_now - interval '59 days');
    END IF;
    IF m.name = 'Lejla' THEN
      -- Lejla said yes to offers once, then turned them off on her guest page.
      INSERT INTO public.crm_consent_events(guest_id, venue_id, channel, purpose, action, text_id, method, source_screen, identifier_hash, age_confirmed, occurred_at)
      VALUES (g, v_venue, 'whatsapp', 'marketing', 'granted', t_wa, 'demo', 'order_sent', public.crm_identifier_hash(v_venue, m.phone), true, v_now - interval '50 days'),
             (g, v_venue, 'whatsapp', 'marketing', 'withdrawn', t_wa, 'guest_page', 'guest_page', public.crm_identifier_hash(v_venue, m.phone), false, v_now - interval '20 days');
    END IF;

    -- Their visits: paid checks from the demo history, one per day at most.
    n := 0;
    v_first := true;  -- the head start goes with the earliest of the visits picked
    -- The most recent ones, so the owner's 30-day figures have members in them.
    FOR s IN SELECT * FROM (SELECT DISTINCT ON (ts.closed_at::date) ts.id, ts.closed_at,
                    (SELECT COALESCE(sum(o.total_minor), 0) FROM public.orders o WHERE o.table_session_id = ts.id AND o.status <> 'cancelled') AS total
               FROM public.table_sessions ts
              WHERE ts.venue_id = v_venue AND NOT ts.is_active AND ts.crm_guest_id IS NULL AND ts.closed_at IS NOT NULL
                AND EXISTS (SELECT 1 FROM public.orders o WHERE o.table_session_id = ts.id AND o.payment_status = 'paid')
                AND ts.closed_at > v_now - interval '45 days'
                AND abs(hashtext(ts.id::text || m.phone)) % 5 = 0
              ORDER BY ts.closed_at::date, ts.closed_at) recent ORDER BY recent.closed_at DESC LOOP
      EXIT WHEN n >= m.visits;
      UPDATE public.table_sessions SET crm_guest_id = g WHERE id = s.id;
      INSERT INTO public.crm_visits(guest_id, venue_id, check_id, first_paid_at, total_minor, qualifying, stamp_status)
      VALUES (g, v_venue, s.id, s.closed_at, s.total, s.total >= 300, CASE WHEN s.total >= 300 THEN 'earned' ELSE 'below_minimum' END);
      IF s.total >= 300 THEN
        INSERT INTO public.loyalty_stamp_events(guest_id, venue_id, check_id, kind, stamps, business_day, at)
        VALUES (g, v_venue, s.id, 'earned', 1, public.business_day(s.closed_at), s.closed_at);
        IF v_first THEN
          INSERT INTO public.loyalty_stamp_events(guest_id, venue_id, check_id, kind, stamps, business_day, reason, at)
          VALUES (g, v_venue, s.id, 'head_start', 1, public.business_day(s.closed_at), 'Head start on the first paid visit', s.closed_at);
          v_first := false;
        END IF;
      END IF;
      n := n + 1;
    END LOOP;

    -- A full card becomes a reward waiting for the next visit.
    IF public.crm_stamp_balance(g) >= 6 THEN
      INSERT INTO public.loyalty_rewards(guest_id, venue_id, issued_at, expires_at)
      VALUES (g, v_venue, v_now - interval '2 days', v_now + interval '88 days') RETURNING id INTO v_reward;
      INSERT INTO public.loyalty_stamp_events(guest_id, venue_id, reward_id, kind, stamps, reason, at)
      VALUES (g, v_venue, v_reward, 'redeemed', -6, 'Card full: reward issued', v_now - interval '2 days');
    END IF;
  END LOOP;

  -- The three automations (welcome and review ask on, win-back paused) and one finished campaign.
  INSERT INTO public.crm_templates(venue_id, name, body_bs, body_en) VALUES
    (v_venue, 'Welcome', 'Dobro došli u {venue}, {first_name}! Imate {stamps} pečata: još {stamps_left} do besplatne kafe.',
     'Welcome to {venue}, {first_name}! You have {stamps} stamps: {stamps_left} more to a free coffee.') RETURNING id INTO v_tpl;
  INSERT INTO public.crm_campaigns(venue_id, type, name, channel, template_id, status) VALUES (v_venue, 'welcome', 'Welcome', 'whatsapp', v_tpl, 'active');
  INSERT INTO public.crm_templates(venue_id, name, body_bs, body_en) VALUES
    (v_venue, 'Review ask', 'Hvala na posjeti, {first_name}. Ako želite, napišite nam recenziju na Googleu: svako mišljenje je dobrodošlo.',
     'Thank you for visiting, {first_name}. If you like, write us a review on Google: every opinion is welcome.') RETURNING id INTO v_tpl;
  INSERT INTO public.crm_campaigns(venue_id, type, name, channel, template_id, status) VALUES (v_venue, 'review_ask', 'Review ask', 'whatsapp', v_tpl, 'active');
  INSERT INTO public.crm_templates(venue_id, name, body_bs, body_en) VALUES
    (v_venue, 'Win-back', 'Dugo vas nismo vidjeli, {first_name}. Vaša kartica čeka: {stamps} pečata.',
     'We have not seen you for a while, {first_name}. Your card is waiting: {stamps} stamps.') RETURNING id INTO v_tpl;
  INSERT INTO public.crm_campaigns(venue_id, type, name, channel, template_id, status) VALUES (v_venue, 'winback', 'Win-back', 'whatsapp', v_tpl, 'paused');

  INSERT INTO public.crm_templates(venue_id, name, body_bs, body_en) VALUES
    (v_venue, 'Jesenski meni', 'Stigao je jesenski meni, {first_name}: pečena paprika, gulaš i domaće pite. Vidimo se!',
     'Our autumn menu is here, {first_name}: roasted peppers, goulash and homemade pies. See you soon!') RETURNING id INTO v_tpl;
  INSERT INTO public.crm_campaigns(venue_id, type, name, segment, channel, template_id, status, queued_at, created_at)
  VALUES (v_venue, 'one_off', 'Jesenski meni', '{"preset":"all"}', 'whatsapp', v_tpl, 'done', v_now - interval '14 days', v_now - interval '15 days')
  RETURNING id INTO v_campaign;
  INSERT INTO public.crm_message_sends(guest_id, venue_id, campaign_id, channel, purpose, template, status, blocked_reason, sandbox,
                                       price_minor, currency, created_at, sent_at, delivered_at, first_marketing)
  SELECT cg.id, v_venue, v_campaign, 'whatsapp', 'marketing', 'campaign',
         CASE WHEN NOT public.crm_consent_now(cg.id, 'whatsapp', 'marketing') THEN 'blocked' WHEN cg.holdout THEN 'holdout' ELSE 'delivered' END,
         CASE WHEN NOT public.crm_consent_now(cg.id, 'whatsapp', 'marketing') THEN 'no_consent' END,
         true,
         CASE WHEN public.crm_consent_now(cg.id, 'whatsapp', 'marketing') AND NOT cg.holdout THEN 5 END, 'EUR',
         v_now - interval '14 days',
         CASE WHEN public.crm_consent_now(cg.id, 'whatsapp', 'marketing') AND NOT cg.holdout THEN v_now - interval '14 days' END,
         CASE WHEN public.crm_consent_now(cg.id, 'whatsapp', 'marketing') AND NOT cg.holdout THEN v_now - interval '14 days' + interval '1 minute' END,
         true
    FROM public.crm_guests cg WHERE cg.venue_id = v_venue;

  INSERT INTO public.discount_codes(venue_id, code, kind, value, ends_at, max_uses, per_guest_limit, min_order_minor, campaign_id, note)
  VALUES (v_venue, 'JESEN10', 'percent', 1000, v_now + interval '30 days', 200, 1, 1000, v_campaign, 'Autumn menu, 10 % off from 10 KM')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.crm_feedback_alerts(venue_id, check_id, rating, created_at)
  SELECT v_venue, ts.id, 2, ts.closed_at FROM public.table_sessions ts
   WHERE ts.venue_id = v_venue AND NOT ts.is_active AND ts.closed_at > v_now - interval '3 days'
   ORDER BY ts.closed_at DESC LIMIT 1;

  INSERT INTO public.crm_data_requests(guest_id, venue_id, type, channel, note, received_at, due_at)
  SELECT id, v_venue, 'access', 'staff', 'Asked by e-mail for a copy of her data', v_now - interval '3 days', v_now + interval '27 days'
    FROM public.crm_guests WHERE venue_id = v_venue AND first_name = 'Lejla';
END
$seed$;`);
  });
}
