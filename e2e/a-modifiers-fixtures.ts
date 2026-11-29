import type { Page, Route } from '@playwright/test';

/**
 * Menu options (workstream A) for the e2e suite: the guest menu's option groups, and the
 * fixture pack's dishes that carry them. Shapes follow guest_get_modifiers
 * (20261203000100_a_modifiers.sql) as src/features/modifiers/model.ts parses them.
 */

export const LATTE = {
  id: 'item-latte', name: 'Caffè Latte', name_bs: 'Caffè latte', name_ar: 'كافيه لاتيه',
  description: 'Espresso with steamed milk.', description_bs: null, description_ar: null,
  price: 4.5, image_url: null, dietary_tags: [], merchandising_tags: [], allergens: ['dairy'],
  portion_note: null, prep_minutes: 3, is_available: true, subcategory_id: 'sub-burgers', sort_order: 2, category_name: 'Food',
};

export const BOWL = {
  id: 'item-bowl', name: 'Poke Bowl', name_bs: 'Poke bowl', name_ar: null,
  description: 'Rice, greens, a protein of your choice.', description_bs: null, description_ar: null,
  price: 12, image_url: null, dietary_tags: [], merchandising_tags: [], allergens: [],
  portion_note: null, prep_minutes: 8, is_available: true, subcategory_id: 'sub-burgers', sort_order: 3, category_name: 'Food',
};

const opt = (id: string, name: string, delta: number, extra: Record<string, unknown> = {}) => ({
  id, name, name_bs: null, name_ar: null, price_delta_minor: delta, is_default: false, max_quantity: 1, is_removal: false, ...extra,
});

/** Size (required, Regular by default), Extras (optional, up to two), Protein (required, no default). */
export const MODIFIER_MENU = {
  items: { 'item-latte': ['grp-size', 'grp-extras'], 'item-bowl': ['grp-protein'] },
  groups: [
    {
      id: 'grp-size', name: 'Size', name_bs: 'Veličina', name_ar: null, min_select: 1, max_select: 1, sort_order: 1,
      options: [opt('opt-regular', 'Regular', 0, { is_default: true }), opt('opt-large', 'Large', 100)],
    },
    {
      id: 'grp-extras', name: 'Extras', name_bs: null, name_ar: null, min_select: 0, max_select: 2, sort_order: 2,
      options: [opt('opt-shot', 'Extra shot', 100, { max_quantity: 2 }), opt('opt-syrup', 'Vanilla syrup', 50)],
    },
    {
      id: 'grp-protein', name: 'Protein', name_bs: null, name_ar: null, min_select: 1, max_select: 1, sort_order: 3,
      options: [opt('opt-tuna', 'Tuna', 0), opt('opt-tofu', 'Tofu', 0)],
    },
  ],
};

/**
 * Answers guest_get_modifiers from MODIFIER_MENU. Registered after the fixtures' own routes,
 * so it wins (Playwright tries the last registered route first).
 */
export async function installGuestModifierStubs(page: Page) {
  await page.route('**/rest/v1/rpc/guest_get_modifiers', (route: Route) =>
    route.fulfill({
      status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(MODIFIER_MENU),
    }));
}

/** The cart as the page keeps it in localStorage (the fixture's zb-cart key). */
export const cartLines = (page: Page) => page.evaluate(() => {
  const raw = localStorage.getItem('zb-cart');
  return raw ? (JSON.parse(raw).state.items as { id: string; name: string; quantity: number; modifiers?: unknown[] }[]) : [];
});

/** The order_items lines of the latest guest_place_order request. */
export const sentLines = (requests: Record<string, unknown>[]) =>
  (requests[requests.length - 1]?._items ?? []) as { menu_item_id: string; quantity: number; modifiers?: { option_id: string; quantity: number }[] }[];
