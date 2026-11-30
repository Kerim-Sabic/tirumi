import { describe, expect, it } from 'vitest';
import { minorToText, parseMoney } from './money';

describe('parseMoney', () => {
  it.each([
    ['8,50', 850], ['8.50', 850], ['8,5', 850], ['8', 800], ['8,50 KM', 850], ['8.50 KM', 850], ['KM 8,5', 850], ['8 BAM', 800],
    ['1.234,50', 123450], ['1,234.50', 123450], ['1 234,50', 123450], ['8,-', 800], ['8.-', 800], ['8,--', 800], ['€ 4,20', 420], ['4,20 EUR', 420],
    ['0,50', 50], ['12,00', 1200], ['8,5000', 850], ['8.5000', 850],
  ])('reads %s as %i minor units', (text, minor) => {
    expect(parseMoney(text)).toMatchObject({ ok: true, minor });
  });

  it('reads a spreadsheet number without float noise', () => {
    expect(parseMoney(7.5).minor).toBe(750);
    expect(parseMoney(18.55).minor).toBe(1855);
    expect(parseMoney(4.914).minor).toBe(491);
  });

  it('names the currency it found', () => {
    expect(parseMoney('4,20 EUR').currency).toBe('EUR');
    expect(parseMoney('3,50 KM').currency).toBe('KM');
  });

  it('says what it cannot read instead of guessing', () => {
    expect(parseMoney('')).toMatchObject({ ok: false, reason: 'empty' });
    expect(parseMoney(null)).toMatchObject({ ok: false, reason: 'empty' });
    expect(parseMoney('po dogovoru')).toMatchObject({ ok: false, reason: 'not_a_price' });
    expect(parseMoney('-3,00')).toMatchObject({ ok: false, reason: 'negative' });
    // 8.500 is 8.50 with a stray zero or eight thousand five hundred: only the owner knows.
    expect(parseMoney('8.500')).toMatchObject({ ok: false, reason: 'unclear' });
    expect(parseMoney('8,500')).toMatchObject({ ok: false, reason: 'unclear' });
    expect(parseMoney('8,555')).toMatchObject({ ok: false, reason: 'unclear' });
  });

  it('writes minor units back as text', () => {
    expect(minorToText(850)).toBe('8.50');
    expect(minorToText(5)).toBe('0.05');
    expect(minorToText(null)).toBe('');
  });
});
