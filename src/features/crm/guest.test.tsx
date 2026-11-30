/**
 * The guest card on the guest's phone (workstream C): pure helpers, the words
 * (standard Bosnian), and the join card's consent behaviour: every box starts
 * unticked, joining works with none ticked, and each ticked box records its
 * own consent with the exact wording shown.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GuestCrmState } from './api';

const api = vi.hoisted(() => ({ joinGuest: vi.fn(), grantConsent: vi.fn() }));
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), joinGuest: api.joinGuest, grantConsent: api.grantConsent }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

// Radix's checkbox measures itself; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import JoinCard from './guest/JoinCard';
import { CRM_STRINGS, crmText } from './strings';
import {
  allGuestTokens, forgetGuestToken, fromBirthdayMd, guestToken, isRewardCode, looksLikeDiscountCode, minutesUntil,
  plausibleEmail, plausiblePhone, rewardWords, saveGuestToken, shortDate, stampSlots, stampsLeft, toBirthdayMd,
} from './guest-model';

class MemoryStore {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}

const TOKEN = 'a'.repeat(64);
const loyalty = { stamps_required: 6, head_start: 1, min_order_minor: 300, reward_kind: 'item' as const, reward_amount_minor: 0, daily_cap: 2, reward_label: 'Besplatna kafa', currency: 'BAM' };

describe('guest-model', () => {
  it('keeps one token per restaurant and ignores anything that is not a token', () => {
    const s = new MemoryStore();
    expect(guestToken('v1', s)).toBeNull();
    saveGuestToken('v1', TOKEN, s);
    saveGuestToken('v2', 'b'.repeat(64), s);
    expect(guestToken('v1', s)).toBe(TOKEN);
    expect(Object.keys(allGuestTokens(s))).toEqual(['v1', 'v2']);
    s.setItem('tirumi.crm.guest', JSON.stringify({ v1: TOKEN, bad: '<script>' }));
    expect(allGuestTokens(s)).toEqual({ v1: TOKEN });
    forgetGuestToken('v1', s);
    expect(s.getItem('tirumi.crm.guest')).toBeNull();
    s.setItem('tirumi.crm.guest', 'not json');
    expect(guestToken('v1', s)).toBeNull();
  });

  it('draws the card: slots, what is left, and the reward in words', () => {
    expect(stampSlots(2, 6)).toEqual([true, true, false, false, false, false]);
    expect(stampSlots(9, 4)).toEqual([true, true, true, true]);
    expect(stampSlots(-1, 0)).toEqual([false]);
    expect(stampsLeft(2, 6)).toBe(4);
    expect(stampsLeft(8, 6)).toBe(0);
    expect(rewardWords(loyalty, 'bs')).toBe('Besplatna kafa');
    expect(rewardWords({ ...loyalty, reward_label: null, reward_kind: 'amount', reward_amount_minor: 300 }, 'bs')).toBe('3,00 KM popusta');
    expect(rewardWords({ ...loyalty, reward_label: null, reward_kind: 'item' }, 'en')).toBe('A reward');
  });

  it('tells a reward code from a discount code, and checks numbers and addresses lightly', () => {
    expect(isRewardCode(' 123456 ')).toBe(true);
    expect(isRewardCode('JESEN10')).toBe(false);
    expect(looksLikeDiscountCode('jesen-10')).toBe(true);
    expect(looksLikeDiscountCode('a b')).toBe(false);
    expect(plausiblePhone('061 234 567')).toBe(true);
    expect(plausiblePhone('+387 (61) 234-567')).toBe(true);
    expect(plausiblePhone('12345')).toBe(false);
    expect(plausiblePhone('061 abc')).toBe(false);
    expect(plausibleEmail('a@b.ba')).toBe(true);
    expect(plausibleEmail('a@b')).toBe(false);
  });

  it('dates and birthdays', () => {
    expect(minutesUntil(new Date(Date.now() + 9.2 * 60_000).toISOString())).toBe(10);
    expect(minutesUntil('2000-01-01T00:00:00Z')).toBe(0);
    expect(shortDate('2026-04-23T10:00:00Z', 'bs')).toBe('23.04.2026.');
    expect(shortDate('nope', 'bs')).toBe('');
    expect(toBirthdayMd('1990-04-23')).toBe('04-23');
    expect(toBirthdayMd('')).toBeNull();
    expect(fromBirthdayMd('04-23')).toBe('2000-04-23');
    expect(fromBirthdayMd(null)).toBe('');
  });
});

describe('words', () => {
  it('every string has all three languages and fills its placeholders', () => {
    for (const [key, entry] of Object.entries(CRM_STRINGS)) {
      for (const l of ['en', 'bs', 'ar'] as const) expect(entry[l], `${key}.${l}`).toBeTruthy();
    }
    expect(crmText('card_progress', 'bs', { stamps: 2, n: 6 })).toBe('2 od 6 pečata');
  });

  it('Bosnian is standard Bosnian: no Croatian or Serbian forms', () => {
    const bs = Object.values(CRM_STRINGS).map((e) => e.bs).join(' ').toLowerCase();
    // Croatian (kava, tjedan, tisuća, uvjeti, povijest, točno, spremi) and Serbian (nedelja for week, istorija) forms.
    for (const word of ['kava', 'tjedan', 'tisuć', 'uvjet', 'nedelj', 'spremi', 'povijest', 'istorij', 'točno']) {
      expect(new RegExp('(^|[^\\p{L}])' + word, 'u').test(bs), word).toBe(false);
    }
    expect(bs).toContain('historija');
  });

  it('the review ask is the same words whatever the guest rated, and offers nothing in return', () => {
    for (const l of ['en', 'bs', 'ar'] as const) {
      expect(CRM_STRINGS.review_body[l]).not.toMatch(/\{rating\}|stamp|pečat|popust|discount|ختم/i);
    }
  });
});

const state: GuestCrmState = {
  enabled: true, venue_name: 'Zelena Bašta', currency: 'BAM', join_offered: true, loyalty, codes_enabled: true,
  channels: ['whatsapp', 'email'], whatsapp_number: '38761000999',
  texts: {
    marketing: {
      whatsapp: { id: 't-wa', body: 'Želim ponude od Zelena Bašta na WhatsAppu. Imam najmanje 16 godina.', version: 1, legal_review_pending: true },
      email: { id: 't-mail', body: 'Želim ponude od Zelena Bašta e-mailom. Imam najmanje 16 godina.', version: 1, legal_review_pending: true },
    },
    service: null,
  },
  member: null,
};

const renderCard = (onJoined = vi.fn()) => render(
  <MemoryRouter><JoinCard state={state} sessionId="s1" sessionToken="tok" onJoined={onJoined} onDismiss={vi.fn()} /></MemoryRouter>);

afterEach(() => { api.joinGuest.mockReset(); api.grantConsent.mockReset(); });

describe('JoinCard', () => {
  it('shows one unticked box per channel with the exact wording, and the draft note', () => {
    renderCard();
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    for (const b of boxes) expect(b).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText(/na WhatsAppu\. Imam najmanje 16 godina\./)).toBeInTheDocument();
    expect(screen.getByText(/pravnu provjeru|pending legal review/)).toBeInTheDocument();
  });

  it('joins with no box ticked and records no consent', async () => {
    api.joinGuest.mockResolvedValue({ guest_id: 'g', guest_token: TOKEN, existing: false, verified: false, verification: null });
    const onJoined = vi.fn();
    renderCard(onJoined);
    fireEvent.change(screen.getByRole('textbox', { name: /mobile|mobitela|المحمول/i }), { target: { value: '061 234 567' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Join|Pridruži se|انضم)$/ }));
    await waitFor(() => expect(onJoined).toHaveBeenCalledWith(TOKEN));
    expect(api.grantConsent).not.toHaveBeenCalled();
  });

  it('a ticked box records that channel only, with its wording id; e-mail needs an address', async () => {
    api.joinGuest.mockResolvedValue({ guest_id: 'g', guest_token: TOKEN, existing: false, verified: false, verification: null });
    api.grantConsent.mockResolvedValue({ granted: true });
    const onJoined = vi.fn();
    renderCard(onJoined);
    fireEvent.change(screen.getByRole('textbox', { name: /mobile|mobitela|المحمول/i }), { target: { value: '061 234 567' } });
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    fireEvent.click(screen.getByRole('button', { name: /^(Join|Pridruži se|انضم)$/ }));
    expect(await screen.findByText(/e-mail/i, { selector: 'p.text-destructive' })).toBeInTheDocument();
    expect(api.joinGuest).not.toHaveBeenCalled();
    fireEvent.change(document.querySelector('input[type=email]') as HTMLInputElement, { target: { value: 'amina@mail.example' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Join|Pridruži se|انضم)$/ }));
    await waitFor(() => expect(onJoined).toHaveBeenCalled());
    expect(api.grantConsent).toHaveBeenCalledTimes(1);
    expect(api.grantConsent).toHaveBeenCalledWith(expect.objectContaining({
      channel: 'email', purpose: 'marketing', textId: 't-mail', guestToken: TOKEN, ageConfirmed: true, email: 'amina@mail.example',
    }));
  });

  it('refuses a number that is clearly not one, without calling the server', () => {
    renderCard();
    fireEvent.change(screen.getByRole('textbox', { name: /mobile|mobitela|المحمول/i }), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Join|Pridruži se|انضم)$/ }));
    expect(api.joinGuest).not.toHaveBeenCalled();
  });
});
