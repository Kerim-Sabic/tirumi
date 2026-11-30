/**
 * Workstream C — the guest CRM's calls (supabase/migrations/20261205000200_c_crm_functions.sql).
 *
 * Guest calls are checked by the table session's token and the guest's own device token
 * (kept on the phone, never shown). Staff calls are checked by permission: crm.view to read,
 * crm.export to see whole phone numbers and export, crm.campaign to send, admin for settings.
 * Every staff write takes an idempotency key kept for one intent.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { ConsentChannel, ConsentPurpose, GuestLanguage } from '@/contracts/guest';

const call = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error(error.message);
  return data as T;
};

export const newIdempotencyKey = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `crm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

// ------------------------------------------------------------------ shapes

export type MarketingChannel = Extract<ConsentChannel, 'whatsapp' | 'email'>;
export type ConsentMap = Partial<Record<ConsentChannel, Partial<Record<ConsentPurpose, boolean>>>>;

export interface ConsentText { id: string; body: string; version: number; legal_review_pending: boolean }

export interface LoyaltyOffer {
  stamps_required: number;
  head_start: number;
  min_order_minor: number;
  reward_kind: 'item' | 'amount';
  reward_amount_minor: number;
  /** Most stamps one guest can earn in a business day. */
  daily_cap: number;
  /** In the guest's language when the venue wrote it; else null (the UI words it from the amount). */
  reward_label: string | null;
  currency: string;
}

export interface GuestReward {
  id: string;
  expires_at: string;
  /** The short-lived code, when the guest asked for one and it is still valid. */
  code: string | null;
  code_expires_at: string | null;
}

export interface GuestMember {
  guest_id: string;
  first_name: string | null;
  language: GuestLanguage;
  /** Proved by the guest's WhatsApp message (or an earlier verified device). */
  verified: boolean;
  /** Only when verified. */
  stamps: number | null;
  rewards: GuestReward[];
  consents: ConsentMap;
  /** While not verified: the code to send and the wa.me link that sends it. */
  verification: { code: string; expires_at: string; wa_link: string | null } | null;
}

/** What the guest's phone shows at this table (crm_guest_state). */
export interface GuestCrmState {
  enabled: boolean;
  venue_name: string;
  currency: string;
  /** The join card is offered: an order was sent and this phone is not a member yet. */
  join_offered: boolean;
  loyalty: LoyaltyOffer | null;
  codes_enabled: boolean;
  /** Marketing channels this restaurant uses (one separate unticked box each). */
  channels: MarketingChannel[];
  whatsapp_number: string | null;
  texts: {
    marketing: Partial<Record<MarketingChannel, ConsentText>>;
    service: ConsentText | null;
  };
  member: GuestMember | null;
}

export interface JoinResult {
  guest_id: string;
  /** Kept on this phone (localStorage) to be recognised next time. */
  guest_token: string;
  existing: boolean;
  verified: boolean;
  verification: { code: string; expires_at: string; wa_link: string | null } | null;
}

/** The guest's own page: everything held about them (crm_guest_page). */
export interface GuestPage {
  verified: boolean;
  venue_name: string;
  privacy_contact: string | null;
  guest?: {
    guest_id: string;
    first_name: string | null;
    language: GuestLanguage;
    birthday_md: string | null;
    phone: string | null;
    email: string | null;
    email_verified: boolean;
    created_at: string;
    holdout: boolean;
  };
  consents?: ConsentMap;
  consent_history?: { channel: ConsentChannel; purpose: ConsentPurpose; action: 'granted' | 'withdrawn'; method: string; occurred_at: string; text_version: number }[];
  stamps?: number;
  loyalty?: LoyaltyOffer | null;
  rewards?: GuestReward[];
  visits?: { at: string; total_minor: number; stamp_status: string }[];
  texts?: { marketing: Partial<Record<MarketingChannel, ConsentText>> };
  channels?: MarketingChannel[];
}

// Staff

export interface CheckGuest {
  member: boolean;
  first_name: string | null;
  phone_masked: string | null;
  verified: boolean;
  stamps: number | null;
  stamps_required: number | null;
  rewards_ready: number;
  codes_enabled: boolean;
  loyalty_enabled: boolean;
  /** Codes and rewards already on this check. */
  applied: { kind: 'code' | 'loyalty_reward'; amount_minor: number; reason: string }[];
}

export interface RedeemResult { adjustment_id: string; amount_minor: number; due_minor: number; replayed?: boolean; label?: string }

export interface Segment {
  preset?: 'all' | 'new' | 'regular' | 'lapsed';
  min_visits?: number;
  max_visits?: number;
  /** Last visit within this many days. */
  visited_within_days?: number;
  /** No visit for at least this many days. */
  not_visited_days?: number;
  language?: GuestLanguage;
  min_spend_minor?: number;
}

export interface CrmOverview {
  currency: string;
  members: number;
  verified: number;
  joined_last_30: number;
  /** Checks with an order in the last 30 days, and how many of them had a member. */
  checks_last_30: number;
  member_checks_last_30: number;
  consent: Partial<Record<ConsentChannel, number>>;
  holdout: number;
  visits_per_member_30: number;
  rewards_issued: number;
  rewards_redeemed: number;
  codes_redeemed: number;
  sends_30: { sent: number; blocked: number; holdout: number; cost_minor: number };
  open_data_requests: number;
  overdue_data_requests: number;
  unseen_alerts: number;
  loyalty_active: boolean;
  features: { crm: boolean; loyalty: boolean; discount_codes: boolean; whatsapp: boolean; email: boolean };
}

export interface GuestRow {
  guest_id: string;
  first_name: string | null;
  phone_masked: string | null;
  email_masked: string | null;
  language: GuestLanguage;
  visits: number;
  last_visit_at: string | null;
  total_minor: number;
  stamps: number;
  verified: boolean;
  consents: Partial<Record<ConsentChannel, boolean>>;
  holdout: boolean;
  status: 'active' | 'anonymised';
  created_at: string;
}

export interface GuestList { total: number; can_export: boolean; rows: GuestRow[] }

export interface GuestDetail {
  can_export: boolean;
  guest: GuestRow & { birthday_md: string | null; phone: string | null; email: string | null; first_seen_source: string };
  visits: { check_id: string; at: string; total_minor: number; stamp_status: string }[];
  stamps: { kind: string; stamps: number; at: string; reason: string | null; by: string | null }[];
  rewards: { id: string; issued_at: string; expires_at: string; redeemed_at: string | null }[];
  consent_history: { channel: ConsentChannel; purpose: ConsentPurpose; action: 'granted' | 'withdrawn'; method: string; source_screen: string; occurred_at: string; text_version: number }[];
  sends: { id: string; channel: ConsentChannel; template: string; status: string; blocked_reason: string | null; created_at: string; sent_at: string | null }[];
  data_requests: DataRequest[];
}

export interface SegmentPreview { total: number; reachable: number; holdout: number; no_consent: number }

export type CampaignType = 'one_off' | 'welcome' | 'winback' | 'review_ask';
export type CampaignStatus = 'draft' | 'active' | 'paused' | 'queued' | 'done' | 'cancelled';

export interface Campaign {
  id: string;
  type: CampaignType;
  name: string;
  segment: Segment;
  channel: ConsentChannel;
  status: CampaignStatus;
  holdout_pct: number;
  template: { id: string | null; body_bs: string; body_en: string | null; body_ar: string | null };
  created_at: string;
  queued_at: string | null;
  counts: { queued: number; sent: number; delivered: number; failed: number; blocked: number; holdout: number };
  cost_minor: number;
}

export interface CampaignInput {
  id?: string;
  type: CampaignType;
  name: string;
  segment: Segment;
  channel: ConsentChannel;
  status?: CampaignStatus;
  template: { body_bs: string; body_en?: string | null; body_ar?: string | null };
}

export interface CampaignReport {
  campaign_id: string;
  window_days: number;
  treated: { guests: number; returned: number; rate: number };
  holdout: { guests: number; returned: number; rate: number };
  /** treated.rate − holdout.rate, in percentage points; null until both arms have guests. */
  lift_pts: number | null;
  /** Below about 600 guests per arm only a large effect can be told from chance (crm-research 5). */
  small_sample: boolean;
  cost_minor: number;
}

export interface LoyaltyProgram {
  stamps_required: number;
  head_start: number;
  min_order_minor: number;
  reward_kind: 'item' | 'amount';
  reward_item_id: string | null;
  reward_amount_minor: number;
  /** The venue's own text; empty: worded from the dish or amount. */
  reward_label: string | null;
  /** Optional translations, like menu_items.name_bs / name_ar; empty: guests read reward_label. */
  reward_label_bs: string | null;
  reward_label_ar: string | null;
  daily_cap: number;
  reward_valid_days: number;
  is_active: boolean;
}

export interface DiscountCode {
  id: string;
  code: string;
  kind: 'percent' | 'amount';
  /** Basis points for percent (1000 = 10 %), minor units for amount. */
  value: number;
  starts_at: string | null;
  ends_at: string | null;
  max_uses: number | null;
  per_guest_limit: number | null;
  min_order_minor: number;
  note: string | null;
  is_active: boolean;
  uses: number;
  discount_minor: number;
  created_at: string;
}

export type DiscountCodeInput = Omit<DiscountCode, 'id' | 'uses' | 'discount_minor' | 'created_at'> & { id?: string };

export interface CrmSettings {
  whatsapp_number: string | null;
  phone_country_code: string;
  holdout_pct: number;
  quiet_from: string;
  quiet_to: string;
  marketing_cap_days: number;
  winback_min_days: number;
  privacy_contact: string | null;
  /** The guest app's address, for the guest-page and unsubscribe links in messages. E-mail offers are held until it is set. */
  public_url: string | null;
  low_rating_alert_at: number;
}

export interface ConsentTextRow {
  id: string;
  venue_id: string | null;
  channel: ConsentChannel;
  purpose: ConsentPurpose;
  language: GuestLanguage;
  version: number;
  body: string;
  legal_review_pending: boolean;
  published_at: string;
  /** The one guests see now for this channel, purpose and language. */
  current: boolean;
}

export interface DataRequest {
  id: string;
  guest_id: string | null;
  guest_label: string | null;
  type: 'access' | 'correction' | 'erasure' | 'objection';
  channel: 'guest_page' | 'staff' | 'retention';
  note: string | null;
  received_at: string;
  due_at: string;
  done_at: string | null;
}

export interface MisuseReport {
  days: number;
  staff: { user_id: string | null; name: string; manual_stamps: number; rewards_confirmed: number; codes_confirmed: number; stamps_from_payments: number }[];
  alerts: { guest_id: string; guest_label: string; stamp_events_24h: number; last_at: string }[];
}

export interface FeedbackAlert { id: string; rating: number; created_at: string; table_number: number | null; seen_at: string | null }

// ------------------------------------------------------------ guest calls

export const guestState = (sessionId: string, sessionToken: string, guestToken: string | null, language: GuestLanguage | null = null) =>
  call<GuestCrmState>('crm_guest_state', { _session_id: sessionId, _token: sessionToken, _guest_token: guestToken, _language: language });

export const joinGuest = (a: { sessionId: string; sessionToken: string; phone: string; language: GuestLanguage; firstName?: string | null; clientId?: string | null }) =>
  call<JoinResult>('crm_join', {
    _session_id: a.sessionId, _token: a.sessionToken, _phone: a.phone, _language: a.language,
    _first_name: a.firstName ?? null, _client_id: a.clientId ?? null,
  });

export const grantConsent = (a: { sessionId: string; sessionToken: string; guestToken: string; channel: ConsentChannel; purpose: ConsentPurpose; textId: string; ageConfirmed: boolean; email?: string | null }) =>
  call<{ granted: boolean }>('crm_grant_consent', {
    _session_id: a.sessionId, _token: a.sessionToken, _channel: a.channel, _purpose: a.purpose, _text_id: a.textId,
    _guest_token: a.guestToken, _age_confirmed: a.ageConfirmed, _email: a.email ?? null,
  });

export const withdrawConsent = (guestToken: string, channel: ConsentChannel, purpose: ConsentPurpose, via: 'guest_page' | 'unsubscribe_link' = 'guest_page') =>
  call<{ withdrawn: boolean }>('crm_withdraw', { _guest_token: guestToken, _channel: channel, _purpose: purpose, _via: via });

export const guestGrant = (a: { guestToken: string; channel: ConsentChannel; textId: string; ageConfirmed: boolean; email?: string | null }) =>
  call<{ granted: boolean }>('crm_guest_grant', {
    _guest_token: a.guestToken, _channel: a.channel, _purpose: 'marketing', _text_id: a.textId,
    _age_confirmed: a.ageConfirmed, _email: a.email ?? null,
  });

/** Double opt-in: the code from the confirmation e-mail, typed on the guest's page. */
export const verifyEmail = (guestToken: string, code: string) =>
  call<{ status: 'verified' | 'already' | 'expired' | 'unknown_code' }>('crm_verify_email', { _guest_token: guestToken, _code: code });

/** The guest's page, worded in `language` (the phone's language now); null: the language saved on the card. */
export const guestPage = (guestToken: string, language: GuestLanguage | null = null) =>
  call<GuestPage>('crm_guest_page', { _guest_token: guestToken, _language: language });

export const guestUpdate = (guestToken: string, patch: { first_name?: string | null; language?: GuestLanguage; birthday_md?: string | null; email?: string | null },
  language: GuestLanguage | null = null) =>
  call<GuestPage>('crm_guest_update', { _guest_token: guestToken, _patch: patch, _language: language });

export const guestExport = (guestToken: string) => call<Record<string, unknown>>('crm_guest_export', { _guest_token: guestToken });

export const guestDelete = (guestToken: string) => call<{ erased: boolean }>('crm_guest_delete', { _guest_token: guestToken });

export const rewardCode = (guestToken: string, rewardId: string) =>
  call<{ code: string; code_expires_at: string }>('crm_reward_code', { _guest_token: guestToken, _reward_id: rewardId });

export const guestRedeemCode = (a: { sessionId: string; sessionToken: string; code: string; key: string }) =>
  call<RedeemResult>('crm_guest_redeem_code', { _session_id: a.sessionId, _token: a.sessionToken, _code: a.code, _idempotency_key: a.key });

// ------------------------------------------------------------ staff calls

export const checkGuest = (checkId: string) => call<CheckGuest>('crm_check_guest', { _check_id: checkId });

export const redeemCode = (checkId: string, code: string, key: string) =>
  call<RedeemResult>('crm_redeem_code', { _check_id: checkId, _code: code, _idempotency_key: key });

export const redeemReward = (checkId: string, code: string, key: string) =>
  call<RedeemResult>('crm_redeem_reward', { _check_id: checkId, _code: code, _idempotency_key: key });

export const crmOverview = () => call<CrmOverview>('admin_crm_overview');

export const listGuests = (a: { search?: string; segment?: Segment; limit?: number; offset?: number }) =>
  call<GuestList>('admin_crm_guests', { _search: a.search ?? null, _segment: a.segment ?? {}, _limit: a.limit ?? 50, _offset: a.offset ?? 0 });

export const guestDetail = (guestId: string) => call<GuestDetail>('admin_crm_guest', { _guest_id: guestId });

export const segmentPreview = (segment: Segment, channel: ConsentChannel) =>
  call<SegmentPreview>('admin_crm_segment_preview', { _segment: segment, _channel: channel });

export const listCampaigns = async () => (await call<Campaign[] | null>('admin_crm_campaigns')) ?? [];

export const saveCampaign = (c: CampaignInput, key: string) =>
  call<{ campaign_id: string }>('admin_crm_save_campaign', { _campaign: c, _idempotency_key: key });

export const queueCampaign = (campaignId: string, key: string) =>
  call<{ queued: number; blocked: number; holdout: number }>('admin_crm_queue_campaign', { _campaign_id: campaignId, _idempotency_key: key });

export const setCampaignStatus = (campaignId: string, status: CampaignStatus, key: string) =>
  call<{ status: CampaignStatus }>('admin_crm_set_campaign_status', { _campaign_id: campaignId, _status: status, _idempotency_key: key });

export const campaignReport = (campaignId: string) => call<CampaignReport>('admin_crm_campaign_report', { _campaign_id: campaignId });

export const getLoyalty = () => call<LoyaltyProgram | null>('admin_crm_loyalty');

export const saveLoyalty = (p: LoyaltyProgram, key: string) =>
  call<LoyaltyProgram>('admin_crm_save_loyalty', { _program: p, _idempotency_key: key });

export const listCodes = async () => (await call<DiscountCode[] | null>('admin_crm_codes')) ?? [];

export const saveCode = (c: DiscountCodeInput, key: string) =>
  call<{ code_id: string }>('admin_crm_save_code', { _code: c, _idempotency_key: key });

export const getSettings = () => call<CrmSettings>('admin_crm_settings');

export const saveSettings = (s: CrmSettings, key: string) =>
  call<CrmSettings>('admin_crm_save_settings', { _settings: s, _idempotency_key: key });

export const listConsentTexts = async () => (await call<ConsentTextRow[] | null>('admin_crm_consent_texts')) ?? [];

export const publishConsentText = (a: { channel: ConsentChannel; purpose: ConsentPurpose; language: GuestLanguage; body: string }, key: string) =>
  call<{ text_id: string; version: number }>('admin_crm_publish_consent_text', {
    _channel: a.channel, _purpose: a.purpose, _language: a.language, _body: a.body, _idempotency_key: key,
  });

export const listDataRequests = async () => (await call<DataRequest[] | null>('admin_crm_data_requests')) ?? [];

export const logDataRequest = (guestId: string, type: DataRequest['type'], note: string | null, key: string) =>
  call<{ request_id: string }>('admin_crm_log_data_request', { _guest_id: guestId, _type: type, _note: note, _idempotency_key: key });

export const closeDataRequest = (requestId: string, key: string) =>
  call<{ done: boolean }>('admin_crm_close_data_request', { _request_id: requestId, _idempotency_key: key });

export const exportGuest = (guestId: string, key: string) =>
  call<Record<string, unknown>>('admin_crm_export_guest', { _guest_id: guestId, _idempotency_key: key });

export const eraseGuest = (guestId: string, reason: string, key: string) =>
  call<{ erased: boolean }>('admin_crm_erase_guest', { _guest_id: guestId, _reason: reason, _idempotency_key: key });

export const manualStamp = (guestId: string, stamps: number, reason: string, key: string) =>
  call<{ stamps: number }>('admin_crm_manual_stamp', { _guest_id: guestId, _stamps: stamps, _reason: reason, _idempotency_key: key });

export const misuseReport = (days = 30) => call<MisuseReport>('admin_crm_misuse', { _days: days });

export const listAlerts = async () => (await call<FeedbackAlert[] | null>('admin_crm_alerts')) ?? [];

export const markAlertSeen = (alertId: string) => call<{ seen: boolean }>('admin_crm_mark_alert_seen', { _alert_id: alertId });

// ------------------------------------------------------------ react-query

export const CRM_KEYS = {
  overview: ['crm', 'overview'] as const,
  guests: (q: unknown) => ['crm', 'guests', q] as const,
  guest: (id: string) => ['crm', 'guest', id] as const,
  campaigns: ['crm', 'campaigns'] as const,
  report: (id: string) => ['crm', 'report', id] as const,
  loyalty: ['crm', 'loyalty'] as const,
  codes: ['crm', 'codes'] as const,
  settings: ['crm', 'settings'] as const,
  texts: ['crm', 'texts'] as const,
  requests: ['crm', 'requests'] as const,
  misuse: (days: number) => ['crm', 'misuse', days] as const,
  alerts: ['crm', 'alerts'] as const,
  checkGuest: (checkId: string) => ['crm', 'check-guest', checkId] as const,
};

export const useCrmOverview = () => useQuery({ queryKey: CRM_KEYS.overview, queryFn: crmOverview });
export const useGuests = (q: { search?: string; segment?: Segment; limit?: number; offset?: number }) =>
  useQuery({ queryKey: CRM_KEYS.guests(q), queryFn: () => listGuests(q) });
export const useGuestDetail = (id: string | null) =>
  useQuery({ queryKey: CRM_KEYS.guest(id ?? ''), queryFn: () => guestDetail(id as string), enabled: !!id });
export const useCampaigns = () => useQuery({ queryKey: CRM_KEYS.campaigns, queryFn: listCampaigns });
export const useCampaignReport = (id: string | null) =>
  useQuery({ queryKey: CRM_KEYS.report(id ?? ''), queryFn: () => campaignReport(id as string), enabled: !!id });
export const useLoyalty = () => useQuery({ queryKey: CRM_KEYS.loyalty, queryFn: getLoyalty });
export const useCodes = () => useQuery({ queryKey: CRM_KEYS.codes, queryFn: listCodes });
export const useCrmSettings = () => useQuery({ queryKey: CRM_KEYS.settings, queryFn: getSettings });
export const useConsentTexts = () => useQuery({ queryKey: CRM_KEYS.texts, queryFn: listConsentTexts });
export const useDataRequests = () => useQuery({ queryKey: CRM_KEYS.requests, queryFn: listDataRequests });
export const useMisuse = (days = 30) => useQuery({ queryKey: CRM_KEYS.misuse(days), queryFn: () => misuseReport(days) });
export const useAlerts = () => useQuery({ queryKey: CRM_KEYS.alerts, queryFn: listAlerts });
export const useCheckGuest = (checkId: string | null) =>
  useQuery({ queryKey: CRM_KEYS.checkGuest(checkId ?? ''), queryFn: () => checkGuest(checkId as string), enabled: !!checkId });

/** After any CRM write: everything under ['crm'] is read again. */
export const useInvalidateCrm = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['crm'] });
};
