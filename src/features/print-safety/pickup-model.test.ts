import { describe, expect, it } from 'vitest';
import { pickupClock, pickupRef } from './model';

describe('naming a take-away order in an alert', () => {
  it('reads the collection time on the restaurant clock (UTC+1 in December)', () => {
    expect(pickupClock('2026-12-04T11:30:00Z')).toBe('12:30');
    expect(pickupClock('2026-07-04T10:30:00Z')).toBe('12:30'); // UTC+2 in summer
    expect(pickupClock(null)).toBe('');
    expect(pickupClock('not a date')).toBe('');
  });

  it('is the order code, then the guest and the time: "047 (Amra, 12:30)", with ASAP before the time of an as-soon-as-possible order', () => {
    const base = { order_code: '047', pickup_name: 'Amra', pickup_at: '2026-12-04T11:30:00Z', pickup_asap: false };
    expect(pickupRef(base, 'ASAP')).toBe('047 (Amra, 12:30)');
    expect(pickupRef({ ...base, pickup_asap: true }, 'ASAP')).toBe('047 (Amra, ASAP 12:30)');
    expect(pickupRef({ ...base, pickup_name: null }, 'ASAP')).toBe('047 (12:30)');
    expect(pickupRef({ ...base, pickup_name: '  ' }, 'ASAP')).toBe('047 (12:30)');
    expect(pickupRef({ ...base, pickup_at: null }, 'ASAP')).toBe('047 (Amra)');
    expect(pickupRef({ ...base, order_code: null }, 'ASAP')).toBe('(Amra, 12:30)');
    expect(pickupRef({ order_code: '047', pickup_name: null, pickup_at: null, pickup_asap: false }, 'ASAP')).toBe('047');
    expect(pickupRef({ order_code: null, pickup_name: null, pickup_at: null, pickup_asap: false }, 'ASAP')).toBe('');
  });
});
