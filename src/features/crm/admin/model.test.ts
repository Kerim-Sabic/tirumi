import { describe, expect, it } from 'vitest';
import type { Campaign, ConsentTextRow, DataRequest, DiscountCode } from '../api';
import {
  LOYALTY_DEFAULTS, agoText, armRate, automationFor, blockReasonText, checkCode, checkLoyalty, checkSettings, cleanSegment, codeState,
  codeValueText, countsText, dateInput, errorText, fromDateInput, groupTexts, liftText, moneyInput, newCodeDraft, oneDecimal, oneOffs,
  parseMoney, parsePercent, parseWhole, pct, percentFromBp, previewWords, requestDueText, requestState, rewardText, segmentSummary,
  settingsDraft, shareText, sortRequests, toCodeDraft, unknownPlaceholders, wordsPayload, wordsProblem,
} from './model';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();

describe('money and numbers', () => {
  it('reads an amount as an owner types it, in minor units', () => {
    expect(parseMoney('')).toBe(0);
    expect(parseMoney('12')).toBe(1200);
    expect(parseMoney('12,5')).toBe(1250);
    expect(parseMoney('12.50 KM')).toBe(1250);
    expect(parseMoney(' 1 234,05 ')).toBe(123405);
    expect(parseMoney('-3')).toBeNull();
    expect(parseMoney('1.234')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
  });

  it('writes minor units back for editing', () => {
    expect(moneyInput(0)).toBe('');
    expect(moneyInput(1250)).toBe('12.50');
    expect(moneyInput(5)).toBe('0.05');
    expect(parseMoney(moneyInput(98765))).toBe(98765);
  });

  it('reads whole numbers with a fallback for empty', () => {
    expect(parseWhole('')).toBe(0);
    expect(parseWhole('', null)).toBeNull();
    expect(parseWhole('42')).toBe(42);
    expect(parseWhole('4.2')).toBeNull();
  });

  it('formats rates, shares, lift and averages', () => {
    expect(pct(1, 3)).toBe('33%');
    expect(pct(1, 3, 1)).toBe('33.3%');
    expect(pct(5, 0)).toBe('—');
    expect(shareText(0.125)).toBe('12.5%');
    expect(shareText(Number.NaN)).toBe('—');
    expect(liftText(4.24)).toBe('+4.2 pts');
    expect(liftText(-1)).toBe('−1.0 pts');
    expect(liftText(0.01)).toBe('0.0 pts');
    expect(liftText(null)).toBe('Not measurable yet');
    expect(armRate({ guests: 200, returned: 37 })).toBe('18.5%');
    expect(armRate({ guests: 0, returned: 0 })).toBe('—');
    expect(oneDecimal(1.44)).toBe('1.4');
    expect(oneDecimal(1.96)).toBe('2');
    expect(oneDecimal(Number.POSITIVE_INFINITY)).toBe('—');
  });

  it('reads and writes percentages in basis points', () => {
    expect(parsePercent('10')).toBe(1000);
    expect(parsePercent('12,5 %')).toBe(1250);
    expect(parsePercent('0')).toBeNull();
    expect(parsePercent('101')).toBeNull();
    expect(percentFromBp(1000)).toBe('10%');
    expect(percentFromBp(1250)).toBe('12.5%');
    expect(codeValueText({ kind: 'percent', value: 1500 })).toBe('15%');
    expect(codeValueText({ kind: 'amount', value: 500 })).toBe('5.00 KM');
  });
});

describe('segments', () => {
  it('says who a segment is in one line', () => {
    expect(segmentSummary({})).toBe('Every guest');
    expect(segmentSummary({ preset: 'regular', visited_within_days: 30, language: 'bs' })).toBe('Regulars (3+ visits) · last visit within 30 days · Bosnian');
    expect(segmentSummary({ preset: 'lapsed', not_visited_days: 60, min_spend_minor: 5000, min_visits: 2 })).toBe('Lapsed guests · 2+ visits · no visit for 60 days or more · spent 50.00 KM or more');
    expect(segmentSummary({ min_visits: 2, max_visits: 5 })).toContain('2 to 5 visits');
    expect(segmentSummary({ max_visits: 1, preset: 'new' })).toBe('New guests · at most 1 visit');
  });

  it('drops empty and zero filters so one meaning has one shape', () => {
    expect(cleanSegment({ preset: 'all', min_visits: 0, language: undefined })).toEqual({});
    expect(cleanSegment({ preset: 'new', min_visits: 2.7, min_spend_minor: -5, visited_within_days: 30 })).toEqual({ preset: 'new', min_visits: 2, visited_within_days: 30 });
  });
});

describe('dates and data requests', () => {
  it('says how long ago', () => {
    expect(agoText(null)).toBe('never');
    expect(agoText(iso(NOW - 1000), NOW)).toBe('today');
    expect(agoText(iso(NOW - DAY), NOW)).toBe('yesterday');
    expect(agoText(iso(NOW - 12 * DAY), NOW)).toBe('12 days ago');
    expect(agoText(iso(NOW - 90 * DAY), NOW)).toBe('3 months ago');
    expect(agoText(iso(NOW - 800 * DAY), NOW)).toBe('2 years ago');
    expect(agoText('nonsense', NOW)).toBe('—');
  });

  it('turns a date field into the start or the end of that day and back', () => {
    const start = fromDateInput('2026-12-03')!;
    const end = fromDateInput('2026-12-03', true)!;
    expect(new Date(end).getTime() - new Date(start).getTime()).toBe(DAY - 1000);
    expect(dateInput(start)).toBe('2026-12-03');
    expect(fromDateInput('3.12.2026')).toBeNull();
    expect(dateInput(null)).toBe('');
  });

  const req = (p: Partial<DataRequest>): DataRequest => ({
    id: 'r', guest_id: 'g', guest_label: 'Amra', type: 'access', channel: 'staff', note: null,
    received_at: iso(NOW - 10 * DAY), due_at: iso(NOW + 20 * DAY), done_at: null, ...p,
  });

  it('knows where a request stands against its 30 days', () => {
    expect(requestState(req({}), NOW)).toBe('open');
    expect(requestState(req({ due_at: iso(NOW + 3 * DAY) }), NOW)).toBe('due_soon');
    expect(requestState(req({ due_at: iso(NOW - 2 * DAY) }), NOW)).toBe('overdue');
    expect(requestState(req({ done_at: iso(NOW) }), NOW)).toBe('done');
    expect(requestDueText(req({}), NOW)).toBe('Due in 20 days');
    expect(requestDueText(req({ due_at: iso(NOW + 1000) }), NOW)).toBe('Due today');
    expect(requestDueText(req({ due_at: iso(NOW - 3 * DAY - 1000) }), NOW)).toBe('3 days overdue');
    expect(requestDueText(req({ due_at: iso(NOW - 1000) }), NOW)).toBe('Overdue since today');
    expect(requestDueText(req({ done_at: '2026-12-03T10:00:00Z' }), NOW)).toBe('Answered 3 Dec 2026');
  });

  it('puts open requests first, most urgent first, then answered newest first', () => {
    const rows = [
      req({ id: 'done-old', done_at: iso(NOW - 5 * DAY) }),
      req({ id: 'late', due_at: iso(NOW + 25 * DAY) }),
      req({ id: 'done-new', done_at: iso(NOW - DAY) }),
      req({ id: 'soon', due_at: iso(NOW + 2 * DAY) }),
    ];
    expect(sortRequests(rows).map((r) => r.id)).toEqual(['soon', 'late', 'done-new', 'done-old']);
  });
});

describe('consent texts', () => {
  const t = (p: Partial<ConsentTextRow>): ConsentTextRow => ({
    id: `t${p.version}`, venue_id: 'v', channel: 'whatsapp', purpose: 'marketing', language: 'bs', version: 1, body: 'x',
    legal_review_pending: true, published_at: '2026-12-01T00:00:00Z', current: false, ...p,
  });

  it('groups by channel, purpose and language with the current one apart and history newest first', () => {
    const groups = groupTexts([
      t({ version: 1 }), t({ version: 3, current: true }), t({ version: 2 }),
      t({ id: 'e1', channel: 'email', version: 1, current: true }),
      t({ id: 'en1', language: 'en', version: 1, current: true }),
    ]);
    expect(groups.map((g) => g.key)).toEqual(['whatsapp:marketing:bs', 'whatsapp:marketing:en', 'email:marketing:bs']);
    expect(groups[0].current?.version).toBe(3);
    expect(groups[0].history.map((h) => h.version)).toEqual([2, 1]);
  });

  it('keeps a group without a current version', () => {
    const [g] = groupTexts([t({ version: 1 })]);
    expect(g.current).toBeNull();
    expect(g.history).toHaveLength(1);
  });
});

describe('campaigns', () => {
  const c = (p: Partial<Campaign>): Campaign => ({
    id: 'c', type: 'one_off', name: 'X', segment: {}, channel: 'whatsapp', status: 'draft', holdout_pct: 10,
    template: { id: null, body_bs: 'Zdravo', body_en: null, body_ar: null }, created_at: '2026-12-01T00:00:00Z', queued_at: null,
    counts: { queued: 0, sent: 0, delivered: 0, failed: 0, blocked: 0, holdout: 0 }, cost_minor: 0, ...p,
  });

  it('finds an automation per type and channel and lists one-offs newest first', () => {
    const list = [
      c({ id: 'w-wa', type: 'welcome' }), c({ id: 'w-em', type: 'welcome', channel: 'email' }),
      c({ id: 'a', created_at: '2026-11-01T00:00:00Z' }), c({ id: 'b', created_at: '2026-11-20T00:00:00Z' }),
    ];
    expect(automationFor(list, 'welcome', 'email')?.id).toBe('w-em');
    expect(automationFor(list, 'winback', 'email')).toBeNull();
    expect(oneOffs(list).map((x) => x.id)).toEqual(['b', 'a']);
  });

  it('says what happened to the messages, leaving out the zeros', () => {
    expect(countsText(c({}).counts)).toBe('Nothing sent yet');
    expect(countsText({ queued: 0, sent: 120, delivered: 100, failed: 0, blocked: 4, holdout: 14 })).toBe('120 sent · 100 delivered · 4 blocked · 14 held out');
  });

  it('words a blocked reason, known or not', () => {
    expect(blockReasonText('no_consent')).toBe('No consent on this channel');
    expect(blockReasonText('frequency_cap')).toContain('28 days');
    expect(blockReasonText('provider_down')).toBe('Provider down');
    expect(blockReasonText(null)).toBe('');
  });

  it('checks the words: Bosnian required, only known placeholders', () => {
    expect(wordsProblem({ body_bs: ' ', body_en: 'Hi', body_ar: '' })).toMatch(/Bosnian/);
    expect(wordsProblem({ body_bs: 'Zdravo {name}', body_en: '', body_ar: '' })).toMatch(/\{name\} is not a placeholder/);
    expect(wordsProblem({ body_bs: 'Zdravo {first_name}, {stamps_left}', body_en: '', body_ar: '' })).toBeNull();
    expect(unknownPlaceholders('{venue} {x} {x}')).toEqual(['{x}']);
    expect(wordsPayload({ body_bs: ' a ', body_en: ' ', body_ar: 'b' })).toEqual({ body_bs: 'a', body_en: null, body_ar: 'b' });
    expect(previewWords('{first_name} @ {venue}: {stamps}/{stamps_left}', { venue: 'Casa' })).toBe('Amra @ Casa: 3/2');
  });
});

describe('loyalty', () => {
  it('accepts the suggested defaults once a reward is chosen', () => {
    expect(checkLoyalty(LOYALTY_DEFAULTS).map((p) => p.field)).toEqual(['reward_item_id']);
    expect(checkLoyalty({ ...LOYALTY_DEFAULTS, reward_item_id: 'coffee' })).toEqual([]);
  });

  it('refuses rules that cannot work', () => {
    const fields = checkLoyalty({ ...LOYALTY_DEFAULTS, stamps_required: 1, head_start: 1, daily_cap: 0, reward_valid_days: 0, reward_kind: 'amount', reward_amount_minor: 0 }).map((p) => p.field);
    expect(fields).toEqual(['stamps_required', 'head_start', 'daily_cap', 'reward_valid_days', 'reward_amount']);
  });

  it('words the reward from the label, the dish or the amount', () => {
    expect(rewardText({ reward_kind: 'item', reward_amount_minor: 0, reward_label: ' Free espresso ' }, 'Coffee')).toBe('Free espresso');
    expect(rewardText({ reward_kind: 'item', reward_amount_minor: 0, reward_label: null }, 'Coffee')).toBe('A free Coffee');
    expect(rewardText({ reward_kind: 'item', reward_amount_minor: 0, reward_label: null }, null)).toBe('A free dish or drink');
    expect(rewardText({ reward_kind: 'amount', reward_amount_minor: 300, reward_label: '' }, null)).toBe('3.00 KM off the bill');
    expect(rewardText({ reward_kind: 'amount', reward_amount_minor: 0, reward_label: null }, null)).toBe('An amount off the bill');
  });
});

describe('codes', () => {
  const code: DiscountCode = {
    id: 'k', code: 'SUMMER10', kind: 'percent', value: 1000, starts_at: null, ends_at: null, max_uses: 50, per_guest_limit: 1,
    min_order_minor: 2000, note: 'Flyer', is_active: true, uses: 3, discount_minor: 900, created_at: '2026-11-01T00:00:00Z',
  };

  it('turns a draft into the payload, upper-cased, with limits and dates', () => {
    const d = { ...newCodeDraft(), code: ' summer10', value: '12,5', starts: '2026-12-01', ends: '2026-12-31', max_uses: '100', min_order: '20' };
    const { problems, input } = checkCode(d);
    expect(problems).toEqual([]);
    expect(input).toMatchObject({ code: 'SUMMER10', kind: 'percent', value: 1250, max_uses: 100, per_guest_limit: 1, min_order_minor: 2000, note: null, is_active: true });
    expect(input?.starts_at).toBe(fromDateInput('2026-12-01'));
    expect(input?.ends_at).toBe(fromDateInput('2026-12-31', true));
    expect(input).not.toHaveProperty('id');
  });

  it('says what is wrong', () => {
    const { problems, input } = checkCode({ ...newCodeDraft(), code: 'a', kind: 'amount', value: '', starts: '2026-12-10', ends: '2026-12-01', max_uses: '0', per_guest_limit: 'x', min_order: 'lots' });
    expect(input).toBeNull();
    expect(problems.map((p) => p.field)).toEqual(['code', 'value', 'ends', 'max_uses', 'per_guest_limit', 'min_order']);
  });

  it('round-trips an existing code through the form', () => {
    const { input } = checkCode(toCodeDraft(code));
    expect(input).toMatchObject({ id: 'k', code: 'SUMMER10', kind: 'percent', value: 1000, max_uses: 50, per_guest_limit: 1, min_order_minor: 2000, note: 'Flyer' });
    expect(checkCode(toCodeDraft({ ...code, kind: 'amount', value: 550 })).input?.value).toBe(550);
  });

  it('knows whether a code works today', () => {
    expect(codeState(code, NOW)).toBe('live');
    expect(codeState({ ...code, is_active: false }, NOW)).toBe('off');
    expect(codeState({ ...code, starts_at: iso(NOW + DAY) }, NOW)).toBe('scheduled');
    expect(codeState({ ...code, ends_at: iso(NOW - DAY) }, NOW)).toBe('ended');
    expect(codeState({ ...code, uses: 50 }, NOW)).toBe('used_up');
  });
});

describe('settings', () => {
  const base = {
    whatsapp_number: '+38761234567', phone_country_code: '387', holdout_pct: 10, quiet_from: '21:00:00', quiet_to: '09:00:00',
    marketing_cap_days: 28, winback_min_days: 30, privacy_contact: null, public_url: 'https://menu.example.com', low_rating_alert_at: 2,
  };

  it('round-trips the settings through the form', () => {
    expect(checkSettings(settingsDraft(base)).value).toEqual({ ...base, quiet_from: '21:00', quiet_to: '09:00' });
  });

  it('cleans a typed number and refuses what the gate would not allow', () => {
    const d = settingsDraft(base);
    expect(checkSettings({ ...d, whatsapp_number: '387 61 234-567', phone_country_code: '+387' }).value).toMatchObject({ whatsapp_number: '+38761234567', phone_country_code: '387' });
    expect(checkSettings({ ...d, whatsapp_number: ' ', public_url: ' https://menu.example.com/ ' }).value).toMatchObject({ whatsapp_number: '', public_url: 'https://menu.example.com' });
    expect(checkSettings({ ...d, public_url: '' }).value?.public_url).toBeNull();
    expect(checkSettings({ ...d, public_url: 'menu.example' }).problems.map((p) => p.field)).toEqual(['public_url']);
    const { problems } = checkSettings({ ...d, whatsapp_number: '12', holdout_pct: '80', marketing_cap_days: '7', winback_min_days: '1', low_rating_alert_at: '9', quiet_to: '' });
    expect(problems.map((p) => p.field)).toEqual(['whatsapp_number', 'quiet_from', 'holdout_pct', 'marketing_cap_days', 'winback_min_days', 'low_rating_alert_at']);
  });
});

describe('errors', () => {
  it('turns permission refusals into sentences', () => {
    expect(errorText(new Error('permission crm.export required'))).toMatch(/may not see whole phone numbers/);
    expect(errorText(new Error('crm.campaign'))).toMatch(/may not send or change campaigns/);
    expect(errorText(new Error('crm.view required'))).toMatch(/may not see the guest list/);
    expect(errorText(new Error('Only an admin can add stamps by hand'))).toBe('Only an admin of this restaurant can do this.');
    expect(errorText({ message: 'denied', code: '42501' })).toMatch(/not allowed/);
    expect(errorText(new Error('permission denied for function admin_crm_guests'))).toMatch(/not allowed/);
  });

  it('keeps a sentence, words a bare code, and names a lost connection', () => {
    expect(errorText(new Error('This guest has no stamps to remove.'))).toBe('This guest has no stamps to remove.');
    expect(errorText(new Error('feature_off'))).toBe('Feature off.');
    expect(errorText(new Error('Failed to fetch'))).toMatch(/No connection/);
    expect(errorText(new Error('idempotency key reused with a different request: conflict'))).toMatch(/already sent/);
    expect(errorText(null)).toBe('Something went wrong.');
  });
});
