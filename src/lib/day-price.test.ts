/**
 * The daily menu's price for the day in the shared pricing path (integration i2): what
 * src/lib/promotions.ts and the cart work out must be what price_order_lines() charges
 * (supabase/migrations/20261217000100_daily_menu_price.sql): the price for the day over a sale,
 * options and combo surcharges on top, the menu price beside it for the strikethrough.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  DAY_PRICE_LABEL, __clearDayPrices, __clearPriceBook, comboRegularPrice, comboSaving, comboUnitPrice, dayPrice,
  rememberDayPrices, rememberPrices, salePrice, saleView, unitPrice, type ComboDef,
} from '@/lib/promotions';
import { useCartStore } from '@/lib/cart-store';

const NOON = Date.parse('2026-12-04T11:00:00Z');

/** Today's daily menu as guest_get_menu_time() lists it: stew 9.90, soup 5.00, cake without a price for the day. */
const ENTRIES = [
  { menu_item_id: 'stew', price_minor: 990, regular_price_minor: 1200, day_price_minor: 990 },
  { menu_item_id: 'soup', price_minor: 500, regular_price_minor: 700, day_price_minor: 500 },
  { menu_item_id: 'cake', price_minor: 900, regular_price_minor: 900 },
];

afterEach(() => {
  __clearDayPrices();
  __clearPriceBook();
  useCartStore.setState({ items: [], unavailableIds: [], checkoutKey: null });
});

describe('the day-price book', () => {
  it('keeps the dishes that have a price for the day, by id, in KM', () => {
    rememberDayPrices(ENTRIES);
    expect(dayPrice('stew')).toBe(9.9);
    expect(dayPrice({ id: 'soup' })).toBe(5);
    expect(dayPrice({ item_id: 'stew' })).toBe(9.9); // a combo's choice
    expect(dayPrice('cake')).toBeNull();
    expect(dayPrice('burger')).toBeNull();
    expect(dayPrice(null)).toBeNull();
  });

  it('is replaced by each answer: unpublished (null) or a new day clears it', () => {
    rememberDayPrices(ENTRIES);
    rememberDayPrices(null);
    expect(dayPrice('stew')).toBeNull();
    rememberDayPrices(ENTRIES);
    rememberDayPrices([{ menu_item_id: 'soup', day_price_minor: 450 }]);
    expect(dayPrice('stew')).toBeNull();
    expect(dayPrice('soup')).toBe(4.5);
  });

  it('takes a price for the day of 0.00, and ignores a missing or broken one', () => {
    rememberDayPrices([
      { menu_item_id: 'bread', day_price_minor: 0 },
      { menu_item_id: 'tea', day_price_minor: null },
      { menu_item_id: 'odd', day_price_minor: -5 },
    ]);
    expect(dayPrice('bread')).toBe(0);
    expect(dayPrice('tea')).toBeNull();
    expect(dayPrice('odd')).toBeNull();
  });
});

describe('what a dish costs', () => {
  it('the price for the day replaces the menu price, and wins over a running sale', () => {
    rememberDayPrices(ENTRIES);
    expect(unitPrice({ id: 'stew', price: 12 }, NOON)).toBe(9.9);
    const soup = { id: 'soup', price: 7, sale_kind: 'percent', sale_value: 20 };
    expect(salePrice(soup, NOON)).toBe(5.6); // the sale alone is untouched (the admin's promotions read it)
    expect(unitPrice(soup, NOON)).toBe(5);
    // No price for the day: the sale, then the menu price, as before.
    expect(unitPrice({ id: 'cake', price: 9, sale_kind: 'percent', sale_value: 10 }, NOON)).toBe(8.1);
    expect(unitPrice({ id: 'burger', price: 18.5 }, NOON)).toBe(18.5);
    expect(unitPrice({ price: 12 }, NOON)).toBe(12); // a row without its id
  });

  it('a card shows the price for the day with the menu price struck through, and says "Daily menu", not a sale', () => {
    rememberDayPrices(ENTRIES);
    expect(saleView({ id: 'stew', price: 12, sale_label: 'happy_hour', sale_kind: 'percent', sale_value: 50 }, NOON)).toEqual({
      price: 9.9, regular: 12, label: null, endsAt: null, percentOff: 18, day: true,
    });
    expect(saleView({ id: 'cake', price: 9 }, NOON)).toBeNull();
  });

  it('a price for the day above the menu price is still what is shown and charged (no strikethrough: regular is lower)', () => {
    rememberDayPrices([{ menu_item_id: 'stew', day_price_minor: 1400 }]);
    expect(unitPrice({ id: 'stew', price: 12 }, NOON)).toBe(14);
    expect(saleView({ id: 'stew', price: 12 }, NOON)).toMatchObject({ price: 14, regular: 12, day: true });
  });

  it('a combo on the daily menu: its price for the day plus the surcharges; the regular price plus the same', () => {
    rememberDayPrices([{ menu_item_id: 'combo', day_price_minor: 1300 }, { menu_item_id: 'cola', day_price_minor: 200 }]);
    const def: ComboDef = { combo_item_id: 'combo', slots: [
      { id: 'main', label: 'Main', options: [{ item_id: 'stew', name: 'Stew', price: 12, surcharge: 0 }, { item_id: 'burger', name: 'Burger', price: 18.5, surcharge: 2 }] },
      { id: 'drink', label: 'Drink', options: [{ item_id: 'cola', name: 'Cola', price: 3.5, surcharge: 0 }] },
    ] };
    const combo = { id: 'combo', price: 15 };
    expect(comboUnitPrice(combo, def, { main: 'burger', drink: 'cola' }, NOON)).toBe(15);
    expect(comboRegularPrice(combo, def, { main: 'burger', drink: 'cola' })).toBe(17);
    // "You save" counts the cola at its own price for the day (2.00), so it never claims more than is real:
    // 18.50 + 2.00 separately against 15.00.
    expect(comboSaving(combo, def, { main: 'burger', drink: 'cola' }, NOON)).toBe(5.5);
  });
});

describe('the cart at the price for the day', () => {
  it('adds a dish the menu has shown at its price for the day, whichever button added it, with options on top', () => {
    rememberPrices([{ id: 'stew', price: 12 }]);
    rememberDayPrices(ENTRIES);
    useCartStore.getState().addItem({ id: 'stew', name: 'Stew', price: 12 });
    useCartStore.getState().addItem({ id: 'stew', name: 'Stew', price: 13.5, modifiers: [
      { group_id: 'g', group_name: 'Extras', option_id: 'bread', name: 'Extra bread', quantity: 1, price_delta_minor: 150 },
    ] });
    expect(useCartStore.getState().items.map((l) => [l.price, l.regularPrice, l.saleLabel])).toEqual([
      [9.9, 12, DAY_PRICE_LABEL], [11.4, 13.5, DAY_PRICE_LABEL],
    ]);
  });

  it('adds a dish no menu read has shown (a suggestion, search) at its price for the day too', () => {
    rememberDayPrices(ENTRIES);
    useCartStore.getState().addItem({ id: 'stew', name: 'Stew', price: 12 });
    expect(useCartStore.getState().items[0]).toMatchObject({ price: 9.9, regularPrice: 12, saleLabel: DAY_PRICE_LABEL });
    // Not on the daily menu: as the button said.
    useCartStore.getState().addItem({ id: 'burger', name: 'Burger', price: 18.5 });
    expect(useCartStore.getState().items[1]).toMatchObject({ price: 18.5, regularPrice: undefined });
  });

  it('re-prices to the price for the day when it arrives, and back to the menu price when the day is over', () => {
    useCartStore.getState().addItem({ id: 'stew', name: 'Stew', price: 12 });
    const rows = [{ id: 'stew', name: 'Stew', price: 12 }];
    expect(useCartStore.getState().reprice(rows, null, NOON)).toBe(false);
    rememberDayPrices(ENTRIES);
    expect(useCartStore.getState().reprice(rows, null, NOON)).toBe(true);
    expect(useCartStore.getState().items[0]).toMatchObject({ price: 9.9, regularPrice: 12, saleLabel: DAY_PRICE_LABEL });
    expect(useCartStore.getState().checkoutKey).toBeNull();
    rememberDayPrices(null);
    expect(useCartStore.getState().reprice(rows, null, NOON)).toBe(true);
    expect(useCartStore.getState().items[0]).toMatchObject({ price: 12, regularPrice: undefined, saleLabel: undefined });
  });

  it('takes the server\'s "Prices changed" answer: the price for the day, labelled as the day\'s once it is known', () => {
    useCartStore.getState().addItem({ id: 'burger', name: 'Burger', price: 18.5 });
    useCartStore.getState().addItem({ id: 'stew', name: 'Stew', price: 12 });
    const sent = useCartStore.getState().items.map((i) => i.id);
    // The phone had not read today's daily menu yet: the server's price, the menu price struck through, a plain label.
    useCartStore.getState().applyServerPrices([{ line: 1, menu_item_id: 'stew', unit_price: 9.9, regular_unit_price: 12 }], sent);
    expect(useCartStore.getState().items.map((i) => [i.id, i.price, i.regularPrice, i.saleLabel])).toEqual([
      ['burger', 18.5, undefined, undefined], ['stew', 9.9, 12, ''],
    ]);
    // With today's daily menu read (the cart page reads it again after a refusal), the day's label.
    rememberDayPrices(ENTRIES);
    useCartStore.getState().applyServerPrices([{ line: 1, menu_item_id: 'stew', unit_price: 9.9, regular_unit_price: 12 }], sent);
    expect(useCartStore.getState().items[1]).toMatchObject({ price: 9.9, regularPrice: 12, saleLabel: DAY_PRICE_LABEL });
    // The day is over: the menu price, and the label goes with the strikethrough.
    rememberDayPrices(null);
    useCartStore.getState().applyServerPrices([{ line: 1, menu_item_id: 'stew', unit_price: 12, regular_unit_price: 12 }], sent);
    expect(useCartStore.getState().items[1]).toMatchObject({ price: 12, regularPrice: undefined, saleLabel: undefined });
    expect(useCartStore.getState().total()).toBe(30.5);
  });
});
