/**
 * Pure helpers of the guest card on the guest's phone (workstream C): the
 * device token kept per restaurant, the stamp card's slots, the reward's
 * words, and the code kinds the waiter types. No React, no network.
 */
import { formatMoney } from '@/contracts/money';
import type { Locale } from '@/lib/i18n';
import type { LoyaltyOffer } from './api';
import { crmText } from './strings';

const STORE_KEY = 'tirumi.crm.guest';

type TokenMap = Record<string, string>;

interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }

const storage = (): StorageLike | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

function readMap(store: StorageLike | null = storage()): TokenMap {
  try {
    const raw = store?.getItem(STORE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).filter(([, v]) => typeof v === 'string' && /^[0-9a-f]{32,128}$/.test(v))) as TokenMap;
  } catch {
    return {};
  }
}

/** This phone's guest token at a restaurant (its database id), or null. */
export function guestToken(venueId: string, store: StorageLike | null = storage()): string | null {
  return readMap(store)[venueId] ?? null;
}

/** Every restaurant's token on this phone (the guest page opened without a link picks the one it can). */
export function allGuestTokens(store: StorageLike | null = storage()): TokenMap {
  return readMap(store);
}

export function saveGuestToken(venueId: string, token: string, store: StorageLike | null = storage()): void {
  try {
    store?.setItem(STORE_KEY, JSON.stringify({ ...readMap(store), [venueId]: token }));
  } catch { /* private mode: the card works for this visit only */ }
}

export function forgetGuestToken(venueId: string, store: StorageLike | null = storage()): void {
  const map = readMap(store);
  delete map[venueId];
  try {
    if (Object.keys(map).length) store?.setItem(STORE_KEY, JSON.stringify(map)); else store?.removeItem(STORE_KEY);
  } catch { /* nothing kept anyway */ }
}

/** The card's slots: true = stamped. Never more slots than the card has; extra stamps fill it. */
export function stampSlots(stamps: number, required: number): boolean[] {
  const n = Math.max(1, Math.min(20, Math.floor(required)));
  const s = Math.max(0, Math.floor(stamps));
  return Array.from({ length: n }, (_, i) => i < s);
}

/** "Free coffee", "3,00 KM popusta", or the generic word: the reward as the guest reads it. */
export function rewardWords(loyalty: LoyaltyOffer, locale: Locale): string {
  if (loyalty.reward_label && loyalty.reward_label.trim()) return loyalty.reward_label.trim();
  if (loyalty.reward_kind === 'amount' && loyalty.reward_amount_minor > 0) {
    return crmText('reward_amount', locale, { amount: formatMoney(loyalty.reward_amount_minor, loyalty.currency as 'BAM', locale) });
  }
  return crmText('reward_generic', locale);
}

/** Paid visits still needed for the next reward. */
export const stampsLeft = (stamps: number, required: number) => Math.max(0, required - Math.max(0, stamps));

/** A reward code is six digits; anything else is a discount code. */
export const isRewardCode = (code: string) => /^\d{6}$/.test(code.trim());

/** A discount code as typed: letters, digits and dashes, 3 to 24. */
export const looksLikeDiscountCode = (code: string) => /^[A-Za-z0-9-]{3,24}$/.test(code.trim());

/** Light check before the server's: digits, spaces, dashes, dots, brackets and one leading +; 8 to 15 digits. */
export function plausiblePhone(raw: string): boolean {
  const v = raw.trim();
  if (!/^\+?[0-9 ().-]+$/.test(v)) return false;
  const digits = v.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15;
}

export const plausibleEmail = (raw: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw.trim()) && raw.trim().length <= 254;

/** Whole minutes left until a time (never below 0). */
export const minutesUntil = (iso: string, now: number = Date.now()) => Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 60_000));

/** "23.04." style day for a reward's expiry, in the guest's language. */
export function shortDate(iso: string, locale: Locale): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (locale === 'en') return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  if (locale === 'ar') return d.toLocaleDateString('ar', { day: 'numeric', month: 'long', year: 'numeric' });
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}.`;
}

/** "04-23" from a date input's "2026-04-23", and back to a value for the input (any year). */
export const toBirthdayMd = (dateInput: string) => (/^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? dateInput.slice(5) : null);
export const fromBirthdayMd = (md: string | null) => (md && /^\d{2}-\d{2}$/.test(md) ? `2000-${md}` : '');
