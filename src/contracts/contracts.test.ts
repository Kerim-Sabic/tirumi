import { describe, expect, it } from 'vitest';
import {
  addMinor, adapterAllowed, allocate, currentConsent, formatMoney, fromMinor, isIdempotencyConflict, isLockedFeature,
  isReplay, lineIdentity, lineTotal, minor, newIdempotencyKey, percentOf, splitEqually, toMinor, isEventType,
  AUDIT_ACTIONS, AUDIT_ACTION_PATTERN, type ConsentEvent,
} from '@/contracts';

describe('money (phase1.md 2.1)', () => {
  it('converts major units to minor units exactly, half away from zero', () => {
    expect(toMinor(12.5)).toBe(1250);
    expect(toMinor('12.50')).toBe(1250);
    expect(toMinor('12,5')).toBe(1250);
    expect(toMinor(1.005)).toBe(101);
    expect(toMinor(0.1 + 0.2)).toBe(30);
    expect(toMinor(-0.005)).toBe(-1);
    expect(toMinor('-3.456')).toBe(-346);
    expect(toMinor(1e-7)).toBe(0);
    expect(toMinor(0)).toBe(0);
    expect(() => toMinor('12.5 KM')).toThrow(RangeError);
    expect(() => toMinor(Number.NaN)).toThrow(RangeError);
  });

  it('converts back, and refuses non-integers as minor units', () => {
    expect(fromMinor(1250)).toBe(12.5);
    expect(() => fromMinor(12.5)).toThrow(RangeError);
    expect(() => minor(0.5)).toThrow(RangeError);
    expect(addMinor(100, 250, -50)).toBe(300);
    expect(() => addMinor(1, 0.5)).toThrow(RangeError);
  });

  it('rounds a line once, on its total', () => {
    expect(lineTotal(1850, 2)).toBe(3700);
    expect(lineTotal(1000, 1 / 3)).toBe(333);
    expect(lineTotal(1001, 0.5)).toBe(501);
    expect(lineTotal(-1001, 0.5)).toBe(-501);
  });

  it('takes a percentage in basis points', () => {
    expect(percentOf(1000, 1700)).toBe(170);
    expect(percentOf(999, 1000)).toBe(100);
    expect(percentOf(5, 1000)).toBe(1);
    expect(() => percentOf(1000, 17.5)).toThrow(RangeError);
  });

  it('allocates by largest remainder: shares always sum to the total', () => {
    expect(allocate(1000, [1, 1, 1])).toEqual([334, 333, 333]);
    expect(allocate(100, [1, 2, 3])).toEqual([17, 33, 50]);
    expect(allocate(-1000, [1, 1, 1])).toEqual([-334, -333, -333]);
    expect(allocate(5, [0, 1])).toEqual([0, 5]);
    expect(splitEqually(1001, 4)).toEqual([251, 250, 250, 250]);
    for (const total of [1, 7, 999, 12345, 100000]) {
      for (const weights of [[1], [1, 1], [3, 1, 1], [0.5, 0.25, 0.25], [7, 11, 13, 17]]) {
        const shares = allocate(total, weights);
        expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
        expect(shares.every((s) => Number.isInteger(s))).toBe(true);
      }
    }
    expect(() => allocate(100, [])).toThrow(RangeError);
    expect(() => allocate(100, [0, 0])).toThrow(RangeError);
    expect(() => allocate(100, [-1, 2])).toThrow(RangeError);
    expect(() => splitEqually(100, 0)).toThrow(RangeError);
    expect(() => allocate(10.5, [1])).toThrow(RangeError);
  });

  it('formats KM the app\'s way and other currencies with Intl', () => {
    expect(formatMoney(1250)).toBe('12.50 KM');
    expect(formatMoney(1250, 'BAM', 'bs')).toBe('12,50 KM');
    expect(formatMoney(-50, 'BAM')).toBe('−0.50 KM');
    expect(formatMoney(1250, 'EUR', 'en')).toMatch(/12\.50/);
    expect(() => formatMoney(1.5)).toThrow(RangeError);
  });
});

describe('order lines (2.3)', () => {
  it('gives the same identity to the same item, options and choices in any order', () => {
    const a = lineIdentity({ menu_item_id: 'latte', modifiers: [{ option_id: 'oat' }, { option_id: 'xl', quantity: 1 }] });
    const b = lineIdentity({ menu_item_id: 'latte', modifiers: [{ option_id: 'xl' }, { option_id: 'oat', quantity: 1 }] });
    expect(a).toBe(b);
    expect(lineIdentity({ menu_item_id: 'latte', modifiers: [{ option_id: 'cow' }] })).not.toBe(a);
    expect(lineIdentity({ menu_item_id: 'latte', modifiers: [{ option_id: 'oat', quantity: 2 }] }))
      .not.toBe(lineIdentity({ menu_item_id: 'latte', modifiers: [{ option_id: 'oat' }] }));
    expect(lineIdentity({ menu_item_id: 'combo', choices: [{ slot_id: 's2', item_id: 'b' }, { slot_id: 's1', item_id: 'a' }] }))
      .toBe(lineIdentity({ menu_item_id: 'combo', choices: [{ slot_id: 's1', item_id: 'a' }, { slot_id: 's2', item_id: 'b' }] }));
    expect(lineIdentity({ menu_item_id: 'x', notes: 'no onion' })).not.toBe(lineIdentity({ menu_item_id: 'x' }));
  });
});

describe('consent (2.7)', () => {
  const ev = (action: 'granted' | 'withdrawn', at: string, channel: ConsentEvent['channel'] = 'whatsapp'): ConsentEvent => ({
    guest_id: 'g', channel, purpose: 'marketing', action, text_id: 't1', method: 'box', source_screen: 'tab', occurred_at: at,
  });
  it('is the latest event for the channel and purpose, and nothing means no', () => {
    expect(currentConsent([], 'whatsapp', 'marketing')).toBe(false);
    expect(currentConsent([ev('granted', '2026-12-01T10:00:00Z')], 'whatsapp', 'marketing')).toBe(true);
    expect(currentConsent([ev('granted', '2026-12-01T10:00:00Z'), ev('withdrawn', '2026-12-02T10:00:00Z')], 'whatsapp', 'marketing')).toBe(false);
    expect(currentConsent([ev('withdrawn', '2026-12-02T10:00:00Z'), ev('granted', '2026-12-01T10:00:00Z')], 'whatsapp', 'marketing')).toBe(false);
    expect(currentConsent([ev('granted', '2026-12-01T10:00:00Z', 'viber')], 'whatsapp', 'marketing')).toBe(false);
    expect(currentConsent([ev('granted', '2026-12-01T10:00:00Z')], 'whatsapp', 'loyalty_service')).toBe(false);
  });
});

describe('fiscal (2.2, 3F, 5.3)', () => {
  it('allows only manual and the flag-locked Tring front-end in FBiH, and each adapter only in its jurisdiction', () => {
    expect(adapterAllowed('ba-fbih', 'manual')).toBe(true);
    expect(adapterAllowed('ba-fbih', 'hr-cis')).toBe(false);
    expect(adapterAllowed('ba-brcko', 'ba-fbih-tring')).toBe(false);
    expect(adapterAllowed('rs', 'rs-esir-service')).toBe(true);
    expect(adapterAllowed('ba-srp', 'rs-esir-service')).toBe(false);
    expect(adapterAllowed('ba-srp', 'ba-srp-ofs')).toBe(true);
    expect(adapterAllowed('hr', 'hr-cis')).toBe(true);
  });
});

describe('idempotency, events, audit, flags', () => {
  it('makes v4 keys, unique', () => {
    const keys = new Set(Array.from({ length: 200 }, () => newIdempotencyKey()));
    expect(keys.size).toBe(200);
    for (const k of keys) expect(k).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('recognises replays and conflicts', () => {
    expect(isReplay({ payment_id: 'p', replayed: true })).toBe(true);
    expect(isReplay({ payment_id: 'p' })).toBe(false);
    expect(isReplay(null)).toBe(false);
    expect(isIdempotencyConflict({ message: 'idempotency_conflict' })).toBe(true);
    expect(isIdempotencyConflict(null)).toBe(false);
  });

  it('names events and audit actions as <entity>.<verb>', () => {
    expect(isEventType('payment.recorded')).toBe(true);
    expect(isEventType('payment.surcharged')).toBe(false);
    for (const a of AUDIT_ACTIONS) expect(a).toMatch(AUDIT_ACTION_PATTERN);
  });

  it('locks card tips and every fiscal flag', () => {
    expect(isLockedFeature('card_tips')).toBe(true);
    expect(isLockedFeature('fiscal.hr')).toBe(true);
    expect(isLockedFeature('modifiers')).toBe(false);
  });
});
