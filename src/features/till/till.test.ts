import { describe, expect, it } from 'vitest';
import { allocationsFor, change, equalShares, guests, nextEqualShare, quickTenders, remainingQty, selectGuest, NO_NAME, type TillLine } from './split';
import { billHtml, NOT_FISCAL_BS, NOT_FISCAL_EN } from './bill';
import { parseAmount } from './format';

const line = (o: Partial<TillLine> & { id: string }): TillLine => ({
  order_id: 'o1', name: o.id, quantity: 1, voided_quantity: 0, paid_quantity: 0, unit_price_minor: 1000, guest_label: null, ...o,
});

describe('equal split', () => {
  it('takes the next largest-remainder share, so the shares always add up', () => {
    expect(equalShares(2200, 3)).toEqual([734, 733, 733]);
    let due = 2200;
    const paid: number[] = [];
    for (let people = 3; people >= 1; people--) {
      const share = nextEqualShare(due, people);
      paid.push(share);
      due -= share;
    }
    expect(paid).toEqual([734, 733, 733]);
    expect(due).toBe(0);
    expect(nextEqualShare(0, 3)).toBe(0);
    expect(nextEqualShare(999, 0)).toBe(999);
  });
});

describe('by item and by guest', () => {
  const lines = [
    line({ id: 'burger', quantity: 2, unit_price_minor: 1850, guest_label: 'Amra' }),
    line({ id: 'cola', quantity: 3, unit_price_minor: 350, voided_quantity: 1, guest_label: 'Haris' }),
    line({ id: 'fries', quantity: 1, unit_price_minor: 600, paid_quantity: 1 }),
  ];

  it('counts what is left on a line, net of voids and payments', () => {
    expect(lines.map(remainingQty)).toEqual([2, 2, 0]);
    expect(remainingQty(line({ id: 'x', quantity: 1, paid_quantity: 1 / 3 }))).toBe(0);
  });

  it('builds the allocations and the amount, never more than is left', () => {
    expect(allocationsFor(lines, { burger: 1, cola: 5, fries: 1 })).toEqual({
      allocations: [{ order_item_id: 'burger', quantity: 1 }, { order_item_id: 'cola', quantity: 2 }],
      amount: 1850 + 700,
    });
    expect(allocationsFor(lines, {})).toEqual({ allocations: [], amount: 0 });
  });

  it('groups lines by guest with what each owes, unnamed lines last', () => {
    const g = guests([...lines, line({ id: 'water', unit_price_minor: 200 })]);
    expect(g.map((x) => [x.label, x.owes])).toEqual([['Amra', 3700], ['Haris', 700], [NO_NAME, 200]]);
    expect(selectGuest(g[1].lines)).toEqual({ cola: 2 });
  });
});

describe('cash', () => {
  it('gives change and offers the notes a guest is likely to hand over', () => {
    expect(change(5000, 2200)).toBe(2800);
    expect(change(2000, 2200)).toBe(-200);
    expect(quickTenders(2200)).toEqual([2200, 2500, 3000, 4000, 5000]);
    expect(quickTenders(1000)).toEqual([1000, 2000, 5000, 10000, 20000]);
    expect(quickTenders(0)).toEqual([]);
  });

  it('reads amounts typed with a comma or a point', () => {
    expect(parseAmount('12,5')).toBe(1250);
    expect(parseAmount(' 100 ')).toBe(10000);
    expect(parseAmount('3.456')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
});

describe('the printed bill', () => {
  const bill = (jurisdiction: 'ba-fbih' | 'hr') => billHtml({
    venueName: 'Zelena <Bašta>', tableNumber: 7, openedAt: '2026-12-04T18:00:00Z', currencyLabel: 'KM',
    lines: [{ name: 'House Burger', quantity: 2, unit_minor: 1850, total_minor: 3700, detail: 'no onion' }],
    adjustments: [{ label: 'Regular guest', amount_minor: 370 }], paidMinor: 1000, dueMinor: 2330,
    jurisdiction, printedAt: new Date('2026-12-04T19:30:00Z'),
  });

  it('says "Ovo nije fiskalni račun" in FBiH, and everywhere else too', () => {
    expect(bill('ba-fbih')).toContain(NOT_FISCAL_BS);
    expect(bill('ba-fbih')).toContain(NOT_FISCAL_EN);
    expect(bill('hr')).toContain(NOT_FISCAL_BS);
  });

  it('shows lines, discounts, what was paid and what is due, and escapes names', () => {
    const html = bill('ba-fbih');
    expect(html).toContain('House Burger');
    expect(html).toContain('no onion');
    expect(html).toContain('−3.70');
    expect(html).toContain('−10.00');
    expect(html).toContain('23.30 KM');
    expect(html).toContain('Zelena &lt;Bašta&gt;');
    expect(html).not.toContain('<Bašta>');
  });
});
