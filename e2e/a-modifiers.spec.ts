import { test, expect, seedSession } from './fixtures';
import { test as staffTest, anOrder, expect as staffExpect } from './staff-fixtures';
import { BOWL, LATTE, cartLines, installGuestModifierStubs, sentLines } from './a-modifiers-fixtures';
import type { Page } from '@playwright/test';

/**
 * Menu options and extras (phase 1, workstream A), end to end.
 *
 * The guest picks a dish's options on its sheet, the cart shows them, the order carries them,
 * the kitchen reads them, and the owner builds the groups in Admin → Menu → Options. Every
 * Supabase call is intercepted, as in the other specs.
 */

const sheet = (page: Page) => page.getByRole('dialog');

/** The "+" on a list row (quick add). A dish with a required option opens its sheet instead. */
async function plusOn(page: Page, name: string) {
  await page.goto('/menu/food');
  await page.getByRole('button', { name: new RegExp(`Add ${name} to order`) }).first().click();
}

/** The dish's own sheet, from its name: the way to add a second choice of a dish already in the cart. */
async function openSheet(page: Page, name: string) {
  await page.goto('/menu/food');
  await page.getByRole('button', { name, exact: true }).first().click();
  await expect(sheet(page)).toBeVisible();
}

async function addWithOptions(page: Page, name: string, choose: (s: Page) => Promise<void>, fromName = false) {
  if (fromName) await openSheet(page, name); else await plusOn(page, name);
  await expect(sheet(page)).toBeVisible();
  await choose(page);
  await sheet(page).getByRole('button', { name: /^Add to order/ }).click();
  await expect(sheet(page)).toHaveCount(0);
}

test.describe('guest: options on the dish sheet and in the cart', () => {
  test.beforeEach(async ({ page, state }) => {
    await seedSession(page);
    state.menuItems = [...state.menuItems, LATTE, BOWL];
    await installGuestModifierStubs(page);
  });

  test('a dish with options: defaults shown, the price follows the choices, the cart lists them, the order carries them', async ({ page, state }) => {
    await plusOn(page, 'Caffè Latte');
    const s = sheet(page);
    await expect(s.getByRole('radio', { name: /Regular/ })).toHaveAttribute('aria-checked', 'true');
    await expect(s.getByRole('checkbox', { name: /Extra shot/ })).toHaveAttribute('aria-checked', 'false');

    await s.getByRole('radio', { name: /Large/ }).click();
    await s.getByRole('checkbox', { name: /Extra shot/ }).click();
    await s.getByRole('button', { name: 'More: Extra shot' }).click();
    // 4.50 + 1.00 (Large) + 2 × 1.00 (Extra shot)
    await expect(s.getByRole('button', { name: /Add to order · 7\.50 KM/ })).toBeVisible();
    await s.getByRole('button', { name: /^Add to order/ }).click();

    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: 'Caffè Latte' })).toBeVisible();
    await expect(page.getByText('Large', { exact: true })).toBeVisible();
    await expect(page.getByText('2 × Extra shot')).toBeVisible();
    await expect(page.getByText('+1.00 KM').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Send order · 7\.50 KM/ })).toBeVisible();

    await page.getByRole('button', { name: /Send order/ }).click();
    await expect(page.getByRole('heading', { name: /Order sent to the kitchen/i })).toBeVisible();
    expect(state.orderRequests).toHaveLength(1);
    expect(sentLines(state.orderRequests)).toEqual([
      expect.objectContaining({
        menu_item_id: 'item-latte', quantity: 1,
        modifiers: [{ option_id: 'opt-large', quantity: 1 }, { option_id: 'opt-shot', quantity: 2 }],
      }),
    ]);
  });

  test('the same options merge into one line; different options make a second line', async ({ page, state }) => {
    const large = async (p: Page) => {
      await sheet(p).getByRole('radio', { name: /Large/ }).click();
      await sheet(p).getByRole('checkbox', { name: /Extra shot/ }).click();
      await sheet(p).getByRole('button', { name: 'More: Extra shot' }).click();
    };
    await addWithOptions(page, 'Caffè Latte', large);
    await addWithOptions(page, 'Caffè Latte', large, true);
    let lines = await cartLines(page);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(2);

    // Regular, nothing extra: another line.
    await addWithOptions(page, 'Caffè Latte', async () => {}, true);
    lines = await cartLines(page);
    expect(lines).toHaveLength(2);

    await page.goto('/cart');
    await page.getByRole('button', { name: /Send order/ }).click();
    await expect(page.getByRole('heading', { name: /Order sent to the kitchen/i })).toBeVisible();
    const sent = sentLines(state.orderRequests);
    expect(sent).toHaveLength(2);
    expect(sent[0].quantity).toBe(2);
    expect(sent[0].modifiers).toEqual([{ option_id: 'opt-large', quantity: 1 }, { option_id: 'opt-shot', quantity: 2 }]);
    expect(sent[1].modifiers).toEqual([{ option_id: 'opt-regular', quantity: 1 }]);
  });

  test('a required group with no default blocks Add until the guest chooses', async ({ page, state }) => {
    await plusOn(page, 'Poke Bowl');
    const s = sheet(page);
    await expect(s.getByRole('radio', { name: /Tuna/ })).toHaveAttribute('aria-checked', 'false');

    await s.getByRole('button', { name: 'Choose: Protein' }).click();
    await expect(s.locator('[data-modifier-group][data-missing]')).toHaveCount(1);
    expect(await cartLines(page)).toHaveLength(0);

    await s.getByRole('radio', { name: /Tuna/ }).click();
    await s.getByRole('button', { name: /^Add to order/ }).click();
    await expect(s).toHaveCount(0);
    expect(await cartLines(page)).toHaveLength(1);

    await page.goto('/cart');
    await page.getByRole('button', { name: /Send order/ }).click();
    await expect(page.getByRole('heading', { name: /Order sent to the kitchen/i })).toBeVisible();
    expect(sentLines(state.orderRequests)[0].modifiers).toEqual([{ option_id: 'opt-tuna', quantity: 1 }]);
  });

  test('"+" opens the sheet for a dish with a required option, and adds a plain dish straight away with no options key', async ({ page, state }) => {
    await plusOn(page, 'Caffè Latte');
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);

    await plusOn(page, 'Garden Burger');
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(async () => (await cartLines(page)).length).toBe(1);

    await page.goto('/cart');
    await page.getByRole('button', { name: /Send order/ }).click();
    await expect(page.getByRole('heading', { name: /Order sent to the kitchen/i })).toBeVisible();
    const burger = sentLines(state.orderRequests).find((l) => l.menu_item_id === 'item-burger');
    expect(burger).toBeDefined();
    expect('modifiers' in (burger ?? {})).toBe(false);
  });

  test('a stale option the server refuses: the guest is told, the line is marked, nothing breaks', async ({ page, state }) => {
    await addWithOptions(page, 'Caffè Latte', async (p) => {
      await sheet(p).getByRole('radio', { name: /Large/ }).click();
    });
    // The menu lost "Large" after the guest chose it.
    await page.route('**/rest/v1/rpc/guest_place_order', (route) => route.fulfill({
      status: 400,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ code: 'P0002', message: 'Unavailable: Caffè Latte (Large)', details: '["item-latte"]', hint: null }),
    }));

    await page.goto('/cart');
    await page.getByRole('button', { name: /Send order/ }).click();

    await expect(page.getByText(/An option on a dish in your order is no longer offered/)).toBeVisible();
    await expect(page.getByText(/Its options have changed/)).toBeVisible();
    await expect(page.getByText(/Some items are no longer available/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your order' })).toBeVisible();
    expect(state.placedOrders).toHaveLength(0);
  });
});

// ---------------------------------------------------------------- kitchen

staffTest.describe('kitchen: a ticket shows the options the guest chose', () => {
  staffTest('options under the line; the removal emphasised; a plain default not shown', async ({ page, staff }) => {
    staff.orders = [anOrder({
      id: 'order-latte', order_code: '052', total: 7.5,
      order_items: [{
        id: 'oi-latte', order_id: 'order-latte', menu_item_id: 'item-latte', quantity: 1,
        unit_price: 7.5, notes: null, status: 'pending', station: 'kitchen',
        menu_items: { name: 'Caffè Latte', name_bs: 'Caffè latte', prep_minutes: 3 },
        modifiers: [
          { group_id: 'grp-size', group_name: 'Size', option_id: 'opt-regular', name: 'Regular', kitchen_label: null, quantity: 1, price_delta_minor: 0, is_default: true, is_removal: false },
          { group_id: 'grp-milk', group_name: 'Milk', option_id: 'opt-oat', name: 'Oat milk', kitchen_label: 'OAT', quantity: 1, price_delta_minor: 50, is_default: false, is_removal: false },
          { group_id: 'grp-leave', group_name: 'Leave out', option_id: 'opt-noonion', name: 'No onion', kitchen_label: null, quantity: 1, price_delta_minor: 0, is_default: false, is_removal: true },
        ],
      }],
    })];
    await page.goto('/kitchen');

    const options = page.getByTestId('line-options');
    await expect(options).toBeVisible();
    await expect(options).toContainText('OAT');
    const removal = page.getByTestId('line-removal');
    await expect(removal).toHaveCount(1);
    await expect(removal).toHaveText('No onion');
    await staffExpect(removal).toHaveClass(/font-bold/);
    await expect(page.getByText('Regular', { exact: true })).toHaveCount(0);
  });
});

// ---------------------------------------------------------------- admin

staffTest.describe('admin: option groups in Menu → Options and on a dish', () => {
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

  const TREE = [{
    id: 'cat-1', name: 'Food', name_bs: 'Hrana', sort_order: 0,
    subcategories: [{
      id: 'sub-1', category_id: 'cat-1', name: 'Mains', sort_order: 0,
      menu_items: [{ id: 'm1', subcategory_id: 'sub-1', name: 'Garden Burger', price: 18, is_available: true, sort_order: 0, image_url: null, dietary_tags: [], allergens: [] }],
    }],
  }];
  const GROUPS = [
    { id: 'grp-size', venue_id: 'venue-1', name: 'Size', name_bs: 'Veličina', name_ar: null, min_select: 1, max_select: 1, sort_order: 1, is_active: true },
    { id: 'grp-extras', venue_id: 'venue-1', name: 'Extras', name_bs: null, name_ar: null, min_select: 0, max_select: 2, sort_order: 2, is_active: true },
  ];
  const OPTIONS = [
    { id: 'opt-regular', group_id: 'grp-size', name: 'Regular', name_bs: null, name_ar: null, price_delta_minor: 0, is_default: true, max_quantity: 1, is_available: true, kitchen_label: null, is_removal: false, sort_order: 1 },
    { id: 'opt-large', group_id: 'grp-size', name: 'Large', name_bs: null, name_ar: null, price_delta_minor: 100, is_default: false, max_quantity: 1, is_available: true, kitchen_label: 'LARGE', is_removal: false, sort_order: 2 },
    { id: 'opt-shot', group_id: 'grp-extras', name: 'Extra shot', name_bs: null, name_ar: null, price_delta_minor: 100, is_default: false, max_quantity: 2, is_available: true, kitchen_label: null, is_removal: false, sort_order: 1 },
  ];

  async function stubAdmin(page: Page) {
    const calls: { fn: string; body: Record<string, unknown> }[] = [];
    await page.route('**/rest/v1/categories**', (route) => route.fulfill(json(TREE)));
    await page.route('**/rest/v1/modifier_groups**', (route) => route.fulfill(json(GROUPS)));
    await page.route('**/rest/v1/modifier_options**', (route) => route.fulfill(json(OPTIONS)));
    await page.route('**/rest/v1/menu_item_modifier_groups**', (route) => route.fulfill(json([])));
    await page.route('**/rest/v1/rpc/admin_save_modifier_group', (route) => {
      const body = route.request().postDataJSON() as { _group: Record<string, unknown> };
      calls.push({ fn: 'admin_save_modifier_group', body });
      return route.fulfill(json({ ...body._group, id: 'grp-oat' }));
    });
    await page.route('**/rest/v1/rpc/admin_set_item_modifier_groups', (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      calls.push({ fn: 'admin_set_item_modifier_groups', body });
      return route.fulfill(json(body._group_ids));
    });
    return calls;
  }

  staffTest('the Options tab lists the groups; a new group is saved with an idempotency key; a dish takes a group', async ({ page, staff }) => {
    staff.orders = [];
    const calls = await stubAdmin(page);

    await page.goto('/admin/menu');
    await page.getByRole('tab', { name: 'Options' }).click();
    await expect(page.getByRole('list', { name: 'Option groups' })).toBeVisible();
    const list = page.getByRole('list', { name: 'Option groups' });
    await expect(list.getByText('Size', { exact: true })).toBeVisible();
    await expect(list.getByText('Extras', { exact: true })).toBeVisible();

    // A new group with one option.
    await page.getByRole('button', { name: /New group/ }).first().click();
    await page.getByLabel('Group name in English').fill('Oat');
    await page.getByLabel('Name of option 1 in English').fill('Oat milk');
    await page.getByRole('button', { name: 'Add group' }).click();
    await expect.poll(() => calls.filter((c) => c.fn === 'admin_save_modifier_group').length).toBe(1);
    const save = calls.find((c) => c.fn === 'admin_save_modifier_group')!;
    expect(save.body._group).toMatchObject({ name: 'Oat', is_active: true, options: [expect.objectContaining({ name: 'Oat milk' })] });
    expect(String(save.body._idempotency_key)).toMatch(/^[0-9a-f-]{36}$/);

    // The dish's Options panel: add Size.
    await page.getByRole('tab', { name: 'Dishes' }).click();
    await page.getByRole('button', { name: /^Food/ }).click();
    await page.getByRole('button', { name: /^Mains/ }).click();
    const more = page.getByRole('button', { name: 'More actions for Garden Burger' });
    if (await more.isVisible()) {
      await more.click();
      await page.getByRole('menuitem', { name: 'Edit' }).click();
    } else {
      await page.getByRole('button', { name: 'Edit Garden Burger' }).click();
    }
    const panel = page.locator('#item-group-options');
    await expect(panel).toBeVisible();
    await panel.getByLabel('Add a group').selectOption({ value: 'grp-size' });
    await expect.poll(() => calls.filter((c) => c.fn === 'admin_set_item_modifier_groups').length).toBe(1);
    const set = calls.find((c) => c.fn === 'admin_set_item_modifier_groups')!;
    expect(set.body).toMatchObject({ _menu_item_id: 'm1', _group_ids: ['grp-size'] });
    expect(String(set.body._idempotency_key)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
