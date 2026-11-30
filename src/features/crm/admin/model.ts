/**
 * The admin side of the guest CRM (workstream C): what the screens need that is not a
 * screen. Segment words, the KM ↔ minor-unit boundary, rates and lift as the owner
 * reads them, data-request deadlines, the server's refusals as plain sentences, and
 * the default words of the three automations.
 *
 * Pure: no network, no React, so all of it is unit-tested (model.test.ts).
 */
import { formatMoney } from '@/contracts/money';
import type { ConsentChannel, ConsentPurpose, GuestLanguage } from '@/contracts/guest';
import type {
  Campaign, CampaignStatus, CampaignType, ConsentTextRow, CrmSettings, DataRequest, DiscountCode, DiscountCodeInput,
  LoyaltyProgram, MarketingChannel, Segment,
} from '../api';

// ---------------------------------------------------------------- words

/** The page's tabs, in order; ?tab=<id> opens one. */
export const CRM_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'guests', label: 'Guests' },
  { id: 'campaigns', label: 'Campaigns' },
  { id: 'loyalty', label: 'Loyalty' },
  { id: 'codes', label: 'Codes' },
  { id: 'privacy', label: 'Privacy' },
] as const;

export type CrmTabId = (typeof CRM_TABS)[number]['id'];


export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

export const CHANNEL_LABEL: Record<ConsentChannel, string> = { whatsapp: 'WhatsApp', viber: 'Viber', sms: 'SMS', email: 'E-mail' };
export const PURPOSE_LABEL: Record<ConsentPurpose, string> = { marketing: 'Offers (marketing)', loyalty_service: 'Stamp card messages' };
export const LANGUAGE_LABEL: Record<GuestLanguage, string> = { bs: 'Bosnian', en: 'English', ar: 'Arabic' };
export const MARKETING_CHANNELS: readonly MarketingChannel[] = ['whatsapp', 'email'];

export type PresetId = NonNullable<Segment['preset']>;

export const SEGMENT_PRESETS: readonly { id: PresetId; label: string; hint: string }[] = [
  { id: 'all', label: 'All', hint: 'Every guest on the list' },
  { id: 'new', label: 'New', hint: 'One visit so far' },
  { id: 'regular', label: 'Regular', hint: '3 or more visits' },
  { id: 'lapsed', label: 'Lapsed', hint: 'Has not been back for a while' },
];

/** One line that says who a segment is: "Regulars · last visit within 30 days · Bosnian". */
export function segmentSummary(s: Segment, currency = 'BAM'): string {
  const parts: string[] = [];
  const preset = s.preset ?? 'all';
  parts.push(preset === 'all' ? 'Every guest' : preset === 'new' ? 'New guests' : preset === 'regular' ? 'Regulars (3+ visits)' : 'Lapsed guests');
  if (s.min_visits && s.max_visits) parts.push(`${s.min_visits} to ${s.max_visits} visits`);
  else if (s.min_visits) parts.push(`${s.min_visits}+ visits`);
  else if (s.max_visits) parts.push(`at most ${plural(s.max_visits, 'visit')}`);
  if (s.visited_within_days) parts.push(`last visit within ${plural(s.visited_within_days, 'day')}`);
  if (s.not_visited_days) parts.push(`no visit for ${plural(s.not_visited_days, 'day')} or more`);
  if (s.language) parts.push(LANGUAGE_LABEL[s.language]);
  if (s.min_spend_minor) parts.push(`spent ${formatMoney(s.min_spend_minor, currency)} or more`);
  return parts.join(' · ');
}

/** A segment without empty or zero filters, so the server and the cache key see one shape per meaning. */
export function cleanSegment(s: Segment): Segment {
  const out: Segment = {};
  if (s.preset && s.preset !== 'all') out.preset = s.preset;
  for (const k of ['min_visits', 'max_visits', 'visited_within_days', 'not_visited_days', 'min_spend_minor'] as const) {
    const v = s[k];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = Math.floor(v);
  }
  if (s.language) out.language = s.language;
  return out;
}

// ---------------------------------------------------------------- money and numbers

/**
 * An amount as an owner types it, in KM: "12", "12,50", "12.5", "12.50 KM". Empty is 0.
 * Returns minor units, or null when it is not an amount (or negative).
 */
export function parseMoney(raw: string): number | null {
  const s = raw.trim().replace(/\s*(km|bam)$/i, '').replace(/\s+/g, '');
  if (s === '') return 0;
  const m = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number(((m[2] ?? '') + '00').slice(0, 2));
}

/** Minor units as a money field shows them for editing: "12.50"; empty for 0. */
export function moneyInput(minor: number): string {
  if (!minor) return '';
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;
}

/** A whole number field: "" → fallback, digits → the number, anything else → null. */
export function parseWhole(raw: string, fallback: number | null = 0): number | null {
  const s = raw.trim();
  if (s === '') return fallback;
  return /^\d{1,6}$/.test(s) ? Number(s) : null;
}

/** "42%" of a part in a whole; "—" when there is no whole. */
export function pct(part: number, whole: number, digits = 0): string {
  if (!whole) return '—';
  return `${(Math.round((part / whole) * 100 * 10 ** digits) / 10 ** digits).toFixed(digits)}%`;
}

/** A share 0..1 as "12.5%". */
export function shareText(share: number, digits = 1): string {
  if (!Number.isFinite(share)) return '—';
  return `${(share * 100).toFixed(digits)}%`;
}

/** Percentage points with a sign and a real minus: "+4.2 pts", "−1.0 pts"; null until measurable. */
export function liftText(pts: number | null): string {
  if (pts === null || !Number.isFinite(pts)) return 'Not measurable yet';
  const r = Math.round(pts * 10) / 10;
  if (r === 0) return '0.0 pts';
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(1)} pts`;
}

/** The return rate of one arm of a campaign, from its own counts (not trusting a rounded rate). */
export function armRate(arm: { guests: number; returned: number }): string {
  return arm.guests ? pct(arm.returned, arm.guests, 1) : '—';
}

/** "1.4" visits, one decimal, "0" for none. */
export function oneDecimal(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** Basis points as an owner reads them: 1000 → "10%", 1250 → "12.5%". */
export function percentFromBp(bp: number): string {
  const v = bp / 100;
  return `${Number.isInteger(v) ? v : v.toFixed(2).replace(/0$/, '')}%`;
}

/** "10", "12,5" → basis points; null when it is not a percentage between 0 and 100. */
export function parsePercent(raw: string): number | null {
  const s = raw.trim().replace(/\s*%$/, '');
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const bp = Number(m[1]) * 100 + Number(((m[2] ?? '') + '00').slice(0, 2));
  return bp > 0 && bp <= 10_000 ? bp : null;
}

/** What one code takes off: "10%" or "5.00 KM". */
export function codeValueText(c: Pick<DiscountCode, 'kind' | 'value'>, currency = 'BAM'): string {
  return c.kind === 'percent' ? percentFromBp(c.value) : formatMoney(c.value, currency);
}

// ---------------------------------------------------------------- dates

const DAY = 86_400_000;

/** "3 Dec 2026"; "—" for none. */
export function dateText(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "3 Dec 2026, 14:05". */
export function dateTimeText(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${dateText(iso)}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

/** "today", "yesterday", "5 days ago", "3 months ago"; "never" for none. */
export function agoText(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return 'never';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  const days = Math.floor((now - t) / DAY);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 60) return `${days} days ago`;
  const months = Math.round(days / 30);
  if (months < 24) return `${months} months ago`;
  return `${Math.round(days / 365)} years ago`;
}

/** A date field's "2026-12-03" from an ISO time (local day); "" for none. */
export function dateInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A date field's day as an ISO time: the start of that local day, or its last second for an end. */
export function fromDateInput(value: string, end = false): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const d = end
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59)
    : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0);
  return d.toISOString();
}

// ---------------------------------------------------------------- data requests

export type RequestState = 'done' | 'overdue' | 'due_soon' | 'open';

/** Where a data request stands against its 30-day answer deadline (BiH ZZLP Art 14(3)). */
export function requestState(r: Pick<DataRequest, 'due_at' | 'done_at'>, now: number = Date.now()): RequestState {
  if (r.done_at) return 'done';
  const due = new Date(r.due_at).getTime();
  if (due < now) return 'overdue';
  if (due - now < 7 * DAY) return 'due_soon';
  return 'open';
}

/** "Due in 12 days", "Due today", "3 days overdue", "Answered 3 Dec 2026". */
export function requestDueText(r: Pick<DataRequest, 'due_at' | 'done_at'>, now: number = Date.now()): string {
  if (r.done_at) return `Answered ${dateText(r.done_at)}`;
  const diff = new Date(r.due_at).getTime() - now;
  const days = Math.floor(Math.abs(diff) / DAY);
  if (diff < 0) return days === 0 ? 'Overdue since today' : `${plural(days, 'day')} overdue`;
  return days === 0 ? 'Due today' : `Due in ${plural(days, 'day')}`;
}

/** Open first (most urgent first), then the answered ones, newest first. */
export function sortRequests(rows: readonly DataRequest[]): DataRequest[] {
  return [...rows].sort((a, b) => {
    if (!!a.done_at !== !!b.done_at) return a.done_at ? 1 : -1;
    if (!a.done_at) return a.due_at.localeCompare(b.due_at);
    return (b.done_at ?? '').localeCompare(a.done_at ?? '');
  });
}

export const REQUEST_TYPE_LABEL: Record<DataRequest['type'], string> = {
  access: 'See or export their data',
  correction: 'Correct their data',
  erasure: 'Delete their data',
  objection: 'Object to marketing',
};

export const REQUEST_CHANNEL_LABEL: Record<DataRequest['channel'], string> = {
  guest_page: 'From the guest page',
  staff: 'Logged by staff',
  retention: 'Retention rule',
};

// ---------------------------------------------------------------- consent texts

export interface TextGroup {
  key: string;
  channel: ConsentChannel;
  purpose: ConsentPurpose;
  language: GuestLanguage;
  current: ConsentTextRow | null;
  /** Older versions, newest first. */
  history: ConsentTextRow[];
}

/** Consent texts grouped by channel, purpose and language, each with the one guests see now. */
export function groupTexts(rows: readonly ConsentTextRow[]): TextGroup[] {
  const map = new Map<string, TextGroup>();
  for (const r of rows) {
    const key = `${r.channel}:${r.purpose}:${r.language}`;
    let g = map.get(key);
    if (!g) { g = { key, channel: r.channel, purpose: r.purpose, language: r.language, current: null, history: [] }; map.set(key, g); }
    if (r.current && (!g.current || r.version > g.current.version)) {
      if (g.current) g.history.push(g.current);
      g.current = r;
    } else g.history.push(r);
  }
  const order = (c: ConsentChannel) => ['whatsapp', 'email', 'viber', 'sms'].indexOf(c);
  const lang = (l: GuestLanguage) => ['bs', 'en', 'ar'].indexOf(l);
  return [...map.values()]
    .map((g) => ({ ...g, history: g.history.sort((a, b) => b.version - a.version) }))
    .sort((a, b) => order(a.channel) - order(b.channel) || a.purpose.localeCompare(b.purpose) || lang(a.language) - lang(b.language));
}

// ---------------------------------------------------------------- campaigns

export const AUTOMATIONS: readonly { type: Exclude<CampaignType, 'one_off'>; title: string; when: string }[] = [
  { type: 'welcome', title: 'Welcome', when: 'After a guest’s first paid order, to guests who ticked offers on this channel.' },
  { type: 'winback', title: 'Win-back', when: 'When a regular has not come back for longer than usual (at least the win-back minimum in Privacy settings).' },
  { type: 'review_ask', title: 'Review ask', when: 'After a visit, the same neutral words to every guest who ticked this channel.' },
];

/** The words a new automation starts with; the owner edits them before switching it on. */
export const DEFAULT_WORDS: Record<Exclude<CampaignType, 'one_off'>, { body_bs: string; body_en: string }> = {
  welcome: {
    body_bs: 'Zdravo {first_name}, hvala što ste svratili u {venue}! Imate {stamps} pečata; još {stamps_left} do nagrade.',
    body_en: 'Hi {first_name}, thanks for visiting {venue}! You have {stamps} stamps; {stamps_left} more to your reward.',
  },
  winback: {
    body_bs: 'Zdravo {first_name}, nedostajete nam u {venue}. Vaša kartica čeka: {stamps} pečata.',
    body_en: 'Hi {first_name}, we miss you at {venue}. Your card is waiting: {stamps} stamps.',
  },
  review_ask: {
    body_bs: 'Hvala na posjeti, {first_name}. Ako želite, ostavite recenziju za {venue} na Googleu.',
    body_en: 'Thank you for visiting, {first_name}. If you like, leave {venue} a review on Google.',
  },
};

export const PLACEHOLDERS = ['{first_name}', '{venue}', '{stamps}', '{stamps_left}'] as const;

/** Placeholders written that the server does not know, e.g. "{name}". */
export function unknownPlaceholders(body: string): string[] {
  const found = body.match(/\{[^{}]*\}/g) ?? [];
  return [...new Set(found.filter((p) => !(PLACEHOLDERS as readonly string[]).includes(p)))];
}

/** The words with sample values, as a guest would read them. */
export function previewWords(body: string, sample: { first_name?: string; venue: string; stamps?: number; stamps_left?: number }): string {
  return body
    .replace(/\{first_name\}/g, sample.first_name ?? 'Amra')
    .replace(/\{venue\}/g, sample.venue)
    .replace(/\{stamps\}/g, String(sample.stamps ?? 3))
    .replace(/\{stamps_left\}/g, String(sample.stamps_left ?? 2));
}

// Words of a message (Bosnian required).

export interface Words { body_bs: string; body_en: string; body_ar: string }

export const toWords = (t: { body_bs: string; body_en?: string | null; body_ar?: string | null } | null | undefined): Words => ({
  body_bs: t?.body_bs ?? '', body_en: t?.body_en ?? '', body_ar: t?.body_ar ?? '',
});

export const wordsPayload = (w: Words) => ({
  body_bs: w.body_bs.trim(), body_en: w.body_en.trim() || null, body_ar: w.body_ar.trim() || null,
});

/** The problem with these words, if any. */
export function wordsProblem(w: Words): string | null {
  if (!w.body_bs.trim()) return 'Write the message in Bosnian: every guest without another language gets it.';
  const unknown = [...unknownPlaceholders(w.body_bs), ...unknownPlaceholders(w.body_en), ...unknownPlaceholders(w.body_ar)];
  if (unknown.length) return `${[...new Set(unknown)].join(', ')} is not a placeholder. Use ${PLACEHOLDERS.join(' ')}.`;
  return null;
}

export const STATUS_LABEL: Record<CampaignStatus, string> = {
  draft: 'Draft', active: 'On', paused: 'Paused', queued: 'Queued', done: 'Done', cancelled: 'Cancelled',
};

/** The automation of this type on this channel, if the venue has made one. */
export function automationFor(campaigns: readonly Campaign[], type: CampaignType, channel: ConsentChannel): Campaign | null {
  return campaigns.find((c) => c.type === type && c.channel === channel) ?? null;
}

/** One-off campaigns, newest first. */
export function oneOffs(campaigns: readonly Campaign[]): Campaign[] {
  return campaigns.filter((c) => c.type === 'one_off').sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** "120 sent · 4 blocked · 14 held out": only the counts that are not zero. */
export function countsText(c: Campaign['counts']): string {
  const parts = [
    c.queued && `${c.queued.toLocaleString('en-GB')} waiting`,
    c.sent && `${c.sent.toLocaleString('en-GB')} sent`,
    c.delivered && `${c.delivered.toLocaleString('en-GB')} delivered`,
    c.failed && `${c.failed.toLocaleString('en-GB')} failed`,
    c.blocked && `${c.blocked.toLocaleString('en-GB')} blocked`,
    c.holdout && `${c.holdout.toLocaleString('en-GB')} held out`,
  ].filter(Boolean) as string[];
  return parts.length ? parts.join(' · ') : 'Nothing sent yet';
}

export const BLOCK_REASON: Record<string, string> = {
  no_consent: 'No consent on this channel',
  withdrawn: 'Consent withdrawn',
  suppressed: 'On the do-not-contact list',
  suppression: 'On the do-not-contact list',
  quiet_hours: 'Quiet hours',
  frequency_cap: 'Already had a message in the last 28 days',
  cap: 'Already had a message in the last 28 days',
  holdout: 'Held out for measuring',
  no_identifier: 'No number or address',
  sandbox: 'Sandbox: not sent',
  feature_off: 'Channel switched off',
  crm_off: 'The guest list is switched off',
  channel_off: 'Channel switched off',
  no_contact: 'No number or address',
  unverified: 'Number not confirmed',
  no_guest: 'Guest erased',
  erased: 'Guest erased',
  cancelled: 'Campaign cancelled',
  no_unsubscribe_link: 'No unsubscribe link in the words',
};

/** A blocked reason as a sentence; unknown codes become readable words. */
export function blockReasonText(code: string | null): string {
  if (!code) return '';
  return BLOCK_REASON[code] ?? humanize(code);
}

// ---------------------------------------------------------------- loyalty

export const LOYALTY_DEFAULTS: LoyaltyProgram = {
  stamps_required: 6,
  head_start: 1,
  min_order_minor: 0,
  reward_kind: 'item',
  reward_item_id: null,
  reward_amount_minor: 0,
  reward_label: null,
  reward_label_bs: null,
  reward_label_ar: null,
  daily_cap: 2,
  reward_valid_days: 30,
  is_active: false,
};

export interface LoyaltyProblem { field: keyof LoyaltyProgram | 'min_order' | 'reward_amount'; message: string }

/** What stops a programme from being saved, in the owner's words. */
export function checkLoyalty(p: LoyaltyProgram): LoyaltyProblem[] {
  const out: LoyaltyProblem[] = [];
  if (!(p.stamps_required >= 2 && p.stamps_required <= 20)) out.push({ field: 'stamps_required', message: 'A card needs between 2 and 20 stamps.' });
  if (!(p.head_start >= 0 && p.head_start < p.stamps_required)) out.push({ field: 'head_start', message: 'The head start must be fewer stamps than the card has.' });
  if (!(p.daily_cap >= 1 && p.daily_cap <= 10)) out.push({ field: 'daily_cap', message: 'Allow between 1 and 10 stamps per guest per day.' });
  if (!(p.reward_valid_days >= 1 && p.reward_valid_days <= 365)) out.push({ field: 'reward_valid_days', message: 'A reward stays valid between 1 and 365 days.' });
  if (p.reward_kind === 'item' && !p.reward_item_id) out.push({ field: 'reward_item_id', message: 'Choose the dish or drink guests get free.' });
  if (p.reward_kind === 'amount' && !(p.reward_amount_minor > 0)) out.push({ field: 'reward_amount', message: 'Say how much the reward takes off the bill.' });
  return out;
}

/** The reward in the owner's words: the label they wrote, else the item or amount. */
export function rewardText(p: Pick<LoyaltyProgram, 'reward_kind' | 'reward_amount_minor' | 'reward_label'>, itemName: string | null, currency = 'BAM'): string {
  if (p.reward_label?.trim()) return p.reward_label.trim();
  if (p.reward_kind === 'amount') return p.reward_amount_minor > 0 ? `${formatMoney(p.reward_amount_minor, currency)} off the bill` : 'An amount off the bill';
  return itemName ? `A free ${itemName}` : 'A free dish or drink';
}

// ---------------------------------------------------------------- codes

export interface CodeDraft {
  id?: string;
  code: string;
  kind: 'percent' | 'amount';
  value: string;
  starts: string;
  ends: string;
  max_uses: string;
  per_guest_limit: string;
  min_order: string;
  note: string;
  is_active: boolean;
}

export const newCodeDraft = (): CodeDraft => ({
  code: '', kind: 'percent', value: '10', starts: '', ends: '', max_uses: '', per_guest_limit: '1', min_order: '', note: '', is_active: true,
});

export function toCodeDraft(c: DiscountCode): CodeDraft {
  return {
    id: c.id,
    code: c.code,
    kind: c.kind,
    value: c.kind === 'percent' ? String(c.value / 100).replace('.', ',') : moneyInput(c.value),
    starts: dateInput(c.starts_at),
    ends: dateInput(c.ends_at),
    max_uses: c.max_uses == null ? '' : String(c.max_uses),
    per_guest_limit: c.per_guest_limit == null ? '' : String(c.per_guest_limit),
    min_order: moneyInput(c.min_order_minor),
    note: c.note ?? '',
    is_active: c.is_active,
  };
}

export interface CodeProblem { field: keyof CodeDraft; message: string }

/** Checks a code draft; returns the payload when it is right. */
export function checkCode(d: CodeDraft): { problems: CodeProblem[]; input: DiscountCodeInput | null } {
  const problems: CodeProblem[] = [];
  const code = d.code.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{2,23}$/.test(code)) problems.push({ field: 'code', message: 'A code is 3 to 24 letters or digits (dashes allowed), e.g. SUMMER10.' });
  const value = d.kind === 'percent' ? parsePercent(d.value) : parseMoney(d.value);
  if (value === null || value <= 0) problems.push({ field: 'value', message: d.kind === 'percent' ? 'Give a percentage between 0 and 100, e.g. 10.' : 'Give the amount it takes off, e.g. 5,00.' });
  const starts = d.starts ? fromDateInput(d.starts) : null;
  const ends = d.ends ? fromDateInput(d.ends, true) : null;
  if (starts && ends && ends < starts) problems.push({ field: 'ends', message: 'The last day is before the first day.' });
  const maxUses = parseWhole(d.max_uses, null);
  if (d.max_uses.trim() && (maxUses === null || maxUses < 1)) problems.push({ field: 'max_uses', message: 'Uses in total is a whole number, or empty for no limit.' });
  const perGuest = parseWhole(d.per_guest_limit, null);
  if (d.per_guest_limit.trim() && (perGuest === null || perGuest < 1)) problems.push({ field: 'per_guest_limit', message: 'Uses per guest is a whole number, or empty for no limit.' });
  const minOrder = parseMoney(d.min_order);
  if (minOrder === null) problems.push({ field: 'min_order', message: 'The minimum order is an amount, e.g. 20,00, or empty for none.' });
  if (problems.length) return { problems, input: null };
  return {
    problems,
    input: {
      ...(d.id ? { id: d.id } : {}),
      code,
      kind: d.kind,
      value: value as number,
      starts_at: starts,
      ends_at: ends,
      max_uses: maxUses,
      per_guest_limit: perGuest,
      min_order_minor: minOrder as number,
      note: d.note.trim() || null,
      is_active: d.is_active,
    },
  };
}

/** Where a code stands today: "Off", "Not started", "Ended", "Used up", "Live". */
export function codeState(c: DiscountCode, now: number = Date.now()): 'off' | 'scheduled' | 'ended' | 'used_up' | 'live' {
  if (!c.is_active) return 'off';
  if (c.starts_at && new Date(c.starts_at).getTime() > now) return 'scheduled';
  if (c.ends_at && new Date(c.ends_at).getTime() < now) return 'ended';
  if (c.max_uses != null && c.uses >= c.max_uses) return 'used_up';
  return 'live';
}

export const CODE_STATE_LABEL = { off: 'Off', scheduled: 'Not started', ended: 'Ended', used_up: 'Used up', live: 'Live' } as const;

// ---------------------------------------------------------------- settings

/** "22:00" from "22:00:00"; the form keeps HH:MM. */
export const hhmm = (t: string | null | undefined) => (t ?? '').slice(0, 5);

export interface SettingsDraft {
  whatsapp_number: string; phone_country_code: string; quiet_from: string; quiet_to: string;
  holdout_pct: string; marketing_cap_days: string; winback_min_days: string; privacy_contact: string; public_url: string; low_rating_alert_at: string;
}

export const settingsDraft = (s: CrmSettings): SettingsDraft => ({
  whatsapp_number: s.whatsapp_number ?? '', phone_country_code: s.phone_country_code ?? '', quiet_from: hhmm(s.quiet_from), quiet_to: hhmm(s.quiet_to),
  holdout_pct: String(s.holdout_pct), marketing_cap_days: String(s.marketing_cap_days), winback_min_days: String(s.winback_min_days),
  privacy_contact: s.privacy_contact ?? '', public_url: s.public_url ?? '', low_rating_alert_at: String(s.low_rating_alert_at),
});

export type SettingsProblem = { field: keyof SettingsDraft; message: string };

export function checkSettings(d: SettingsDraft): { problems: SettingsProblem[]; value: CrmSettings | null } {
  const problems: SettingsProblem[] = [];
  const int = (v: string) => (/^\d{1,4}$/.test(v.trim()) ? Number(v.trim()) : NaN);
  const wa = d.whatsapp_number.replace(/[\s()-]/g, '');
  if (wa && !/^\+?\d{8,15}$/.test(wa)) problems.push({ field: 'whatsapp_number', message: 'Write the number with its country code, e.g. +387 61 234 567.' });
  const cc = d.phone_country_code.trim().replace(/^\+/, '');
  if (!/^\d{1,3}$/.test(cc)) problems.push({ field: 'phone_country_code', message: 'A country code is 1 to 3 digits, e.g. 387.' });
  if (!/^\d{2}:\d{2}$/.test(d.quiet_from) || !/^\d{2}:\d{2}$/.test(d.quiet_to)) problems.push({ field: 'quiet_from', message: 'Give both times of the quiet hours.' });
  const holdout = int(d.holdout_pct);
  if (!(holdout >= 0 && holdout <= 50)) problems.push({ field: 'holdout_pct', message: 'Hold out between 0 and 50% of guests (10 to 20 is usual).' });
  const cap = int(d.marketing_cap_days);
  if (!(cap >= 28 && cap <= 365)) problems.push({ field: 'marketing_cap_days', message: 'At least 28 days between marketing messages, at most 365.' });
  const winback = int(d.winback_min_days);
  if (!(winback >= 7 && winback <= 365)) problems.push({ field: 'winback_min_days', message: 'Between 7 and 365 days.' });
  const url = d.public_url.trim();
  if (url && !/^https?:\/\/[^\s/$.?#][^\s]*\.[^\s]+$/i.test(url)) problems.push({ field: 'public_url', message: 'Write the full address, starting with https://' });
  const low = int(d.low_rating_alert_at);
  if (!(low >= 1 && low <= 5)) problems.push({ field: 'low_rating_alert_at', message: 'Choose a rating from 1 to 5.' });
  if (problems.length) return { problems, value: null };
  return {
    problems,
    value: {
      // The server keeps the old number for null; an empty string clears it.
      whatsapp_number: wa ? (wa.startsWith('+') ? wa : `+${wa}`) : '',
      phone_country_code: cc,
      quiet_from: d.quiet_from,
      quiet_to: d.quiet_to,
      holdout_pct: holdout,
      marketing_cap_days: cap,
      winback_min_days: winback,
      privacy_contact: d.privacy_contact.trim() || null,
      public_url: url ? url.replace(/\/+$/, '') : null,
      low_rating_alert_at: low,
    },
  };
}

// ---------------------------------------------------------------- errors

function humanize(code: string): string {
  const s = code.replace(/[_.]+/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/**
 * What the server said, as a sentence the manager can act on. Permission refusals and
 * bare codes become plain words; a sentence the server already wrote is kept.
 */
export function errorText(error: unknown): string {
  const e = error as { message?: unknown; code?: unknown } | null;
  const raw = e && typeof e.message === 'string' && e.message.trim() ? e.message.trim() : error == null ? '' : String(error);
  const m = raw.toLowerCase();
  if (/crm\.export/.test(m)) return 'Your account may not see whole phone numbers or export guests. Ask the owner to allow it.';
  if (/crm\.campaign/.test(m)) return 'Your account may not send or change campaigns. Ask the owner to allow it.';
  if (/crm\.view/.test(m)) return 'Your account may not see the guest list. Ask the owner to allow it.';
  // Function names (admin_crm_…) say nothing about who may call them.
  const prose = m.replace(/\S*_\S*/g, '');
  if (/\b(admin|owner)\b/.test(prose) && /(only|required|must|permission|not allowed|denied)/.test(prose)) return 'Only an admin of this restaurant can do this.';
  if (e?.code === '42501' || /permission denied|not allowed|forbidden|insufficient_privilege|^42501$|not authori[sz]ed/.test(m)) {
    return 'Your account is not allowed to do this. Ask the owner of the restaurant.';
  }
  if (/failed to fetch|network|load failed|timeout/.test(m)) return 'No connection to the server. Check the internet and try again.';
  if (/idempotency/.test(m) && /conflict|differ|reused/.test(m)) return 'This was already sent with different details. Close the form and start again.';
  if (!raw) return 'Something went wrong.';
  // A bare code ("feature_off", "crm.not_enabled"): words, not an identifier.
  if (!/\s/.test(raw) && /[_.]/.test(raw)) return `${humanize(raw)}.`;
  return raw;
}
