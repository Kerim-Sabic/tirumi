import { describe, expect, it } from 'vitest';
import {
  alarms, canHandOver, canRetry, channelWord, clock, groupByChannel, isAlarm, isTakeawayTable, kitchenLine, money, openCount, readyCount, unmappedLines,
  type DeliveryOrder,
} from './model';
import { DELIVERY_STRINGS, channelText, dt } from './strings';

const order = (over: Partial<DeliveryOrder> = {}): DeliveryOrder => ({
  id: 'e-1', channel: 'wolt', external_order_id: 'w-1', display_code: '4F2A', state: 'ordered_in_kitchen', attention_reason: null, attention_detail: null,
  attention_since: null, acknowledged_at: null, order_type: 'instant', pickup_eta: null, fire_at: null, order_id: 'o-1', check_id: 'c-1', order_code: '052',
  order_status: 'pending', own_delivery: false, guest_name: 'Frank L', guest_phone: null, delivery_address: null, currency: 'BAM', items_minor: 3700,
  merchant_discount_minor: 0, owed_minor: 3700, platform_discount_minor: 0, fee_minor: 0, tip_minor: 0, lines: [], platform_status: null,
  received_at: '2026-12-04T11:00:00Z', ready_at: null, handed_over_at: null, created_at: '2026-12-04T11:00:00Z', ...over,
});

describe('the channel word', () => {
  it('is WOLT, GLOVO, KORPA, ZAPP or PHONE, and DELIVERY for anything else', () => {
    expect(['wolt', 'glovo', 'korpa', 'zapp', 'phone', 'other'].map(channelWord)).toEqual(['WOLT', 'GLOVO', 'KORPA', 'ZAPP', 'PHONE', 'DELIVERY']);
    expect(channelWord('bolt')).toBe('DELIVERY');
    expect(channelWord(null)).toBe('DELIVERY');
  });

  it('is translated only where it is not a brand: PHONE and DELIVERY, in Bosnian and Arabic', () => {
    for (const brand of ['wolt', 'glovo', 'korpa', 'zapp']) {
      for (const lang of ['en', 'bs', 'ar'] as const) expect(channelText(lang, brand)).toBe(brand.toUpperCase());
    }
    expect(channelText('en', 'phone')).toBe('PHONE');
    expect(channelText('bs', 'phone')).toBe('TELEFON');
    expect(channelText('ar', 'phone')).toBe('هاتف');
    expect(channelText('bs', 'other')).toBe('DOSTAVA');
  });
});

describe('the kitchen line', () => {
  it('reads WOLT #4F2A 12:40 Frank L, leaving out what is not there', () => {
    expect(kitchenLine({ channel: 'wolt', code: '4F2A', name: 'Frank L', time: '12:40' })).toBe('WOLT #4F2A 12:40 Frank L');
    expect(kitchenLine({ channel: 'phone', code: null, name: null, time: '' })).toBe('PHONE');
  });

  it('asks about the take-away table only', () => {
    expect(isTakeawayTable(0)).toBe(true);
    expect(isTakeawayTable(-1)).toBe(true);
    expect(isTakeawayTable(7)).toBe(false);
    expect(isTakeawayTable(null)).toBe(false);
  });
});

describe('the counter list', () => {
  it('groups by channel in a fixed order, alarms first, then the earliest pick-up time; closed rows after', () => {
    const rows = [
      order({ id: 'a', channel: 'glovo', pickup_eta: '2026-12-04T12:30:00Z' }),
      order({ id: 'b', channel: 'glovo', pickup_eta: '2026-12-04T12:10:00Z' }),
      order({ id: 'c', channel: 'glovo', pickup_eta: '2026-12-04T12:50:00Z', state: 'needs_attention', attention_reason: 'unavailable' }),
      order({ id: 'd', channel: 'glovo', state: 'handed_over' }),
      order({ id: 'e', channel: 'wolt' }),
      order({ id: 'f', channel: 'phone', state: 'cancelled_by_platform' }),
    ];
    const g = groupByChannel(rows);
    expect(g.map((x) => x.channel)).toEqual(['wolt', 'glovo', 'phone']);
    expect(g[1].open.map((o) => o.id)).toEqual(['c', 'b', 'a']);
    expect(g[1].closed.map((o) => o.id)).toEqual(['d']);
    expect(g[2].open).toEqual([]);
    expect(openCount(rows)).toBe(5 - 1);
    expect(readyCount([order({ state: 'ready' }), order()])).toBe(1);
  });

  it('an alarm is a reason nobody has acknowledged, oldest first', () => {
    const open = order({ attention_reason: 'unavailable', attention_since: '2026-12-04T12:05:00Z' });
    const older = order({ id: 'e-2', attention_reason: 'cancelled_by_platform', attention_since: '2026-12-04T12:00:00Z' });
    const done = order({ id: 'e-3', attention_reason: 'unavailable', acknowledged_at: '2026-12-04T12:06:00Z' });
    expect(isAlarm(open)).toBe(true);
    expect(isAlarm(done)).toBe(false);
    expect(isAlarm(order())).toBe(false);
    expect(alarms([open, done, older, order()]).map((o) => o.id)).toEqual(['e-2', 'e-1']);
  });

  it('hands over only what the kitchen has marked ready, and retries only a row with no kitchen order', () => {
    expect(canHandOver(order({ order_status: 'pending' }))).toBe(false);
    expect(canHandOver(order({ order_status: 'ready', state: 'ready' }))).toBe(true);
    expect(canHandOver(order({ order_status: 'served' }))).toBe(true);
    expect(canHandOver(order({ order_status: 'ready', state: 'handed_over' }))).toBe(false);
    expect(canHandOver(order({ order_status: 'ready', state: 'cancelled_by_platform' }))).toBe(false);
    expect(canRetry(order({ order_id: null, state: 'needs_mapping' }))).toBe(true);
    expect(canRetry(order({ order_id: null, state: 'needs_attention' }))).toBe(true);
    expect(canRetry(order())).toBe(false);
  });

  it('finds the lines that are not on the menu', () => {
    const lines = [
      { name: 'Burger', quantity: 1, unit_price_minor: 1850, notes: null, mapped: true, external_id: null },
      { name: 'Margherita', quantity: 2, unit_price_minor: 1200, notes: null, mapped: false, external_id: 'sku-9' },
    ];
    expect(unmappedLines({ lines }).map((l) => l.name)).toEqual(['Margherita']);
  });
});

describe('money and time', () => {
  it('shows minor units with the currency, KM for BAM', () => {
    expect(money(3750)).toBe('37.50 KM');
    expect(money(199, 'EUR')).toBe('1.99 EUR');
  });

  it('shows the restaurant\'s clock', () => {
    expect(clock('2026-12-04T11:40:00Z')).toBe('12:40');
    expect(clock(null)).toBe('');
    expect(clock('not a time')).toBe('');
  });
});

describe('the words', () => {
  it('every sentence has an English, a Bosnian and an Arabic version, with the same {placeholders}', () => {
    for (const [key, entry] of Object.entries(DELIVERY_STRINGS)) {
      const holders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      for (const lang of ['en', 'bs', 'ar'] as const) {
        expect(entry[lang].trim().length, `${key}.${lang}`).toBeGreaterThan(0);
        expect(holders(entry[lang]), `${key}.${lang}`).toEqual(holders(entry.en));
      }
    }
  });

  it('has no status that says a delivery order is paid, collected or receipted', () => {
    expect(Object.keys(DELIVERY_STRINGS).filter((k) => /paid|collected|receipt|fiscal/.test(k))).toEqual([]);
    for (const [key, entry] of Object.entries(DELIVERY_STRINGS)) {
      expect(entry.en, key).not.toMatch(/^(Paid|Collected)\b/);
    }
    expect(dt('en', 'owed_note')).toBe('Not collected: nothing is paid here.');
    expect(dt('en', 'rep_owed')).toBe('Owed by platforms (not collected)');
  });

  it('fills the placeholders', () => {
    expect(dt('en', 'alarm_title', { channel: 'WOLT', code: '#4F2A' })).toBe('WOLT order #4F2A needs you');
    expect(dt('bs', 'open_n', { n: 3 })).toBe('3 otvoreno');
  });
});
