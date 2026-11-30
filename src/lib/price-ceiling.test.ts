import { describe, expect, it } from 'vitest';
import { priceCeilingFor, priceCeilingText } from './price-ceiling';

describe('the price ceiling follows the currency', () => {
  it('is 1,000 in KM and euros, and 100,000 in Serbian dinars, where a main course is 1,200 to 3,000', () => {
    expect(priceCeilingFor('BAM')).toBe(1_000);
    expect(priceCeilingFor('eur')).toBe(1_000);
    expect(priceCeilingFor('RSD')).toBe(100_000);
    expect(priceCeilingFor('RSD')).toBeGreaterThan(3_000);
  });
  it('falls back to 1,000 for a currency it does not know, or none', () => {
    expect(priceCeilingFor('USD')).toBe(1_000);
    expect(priceCeilingFor(null)).toBe(1_000);
  });
  it('reads with a thousands separator', () => {
    expect(priceCeilingText(1_000)).toBe('1,000');
    expect(priceCeilingText(100_000)).toBe('100,000');
  });
});
