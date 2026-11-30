import { test, expect } from './staff-fixtures';
import { inventoryState, installInventoryStubs, type InventoryState } from './i2-inventory-fixtures';
import type { Page } from '@playwright/test';

/**
 * Inventory (phase 2, workstream I2), end to end: the owner adds an ingredient, writes a recipe, posts a goods-in
 * and counts a shelf, on a phone or at a desk. Every Supabase call is intercepted, as in the other specs; the
 * stand-in in ./i2-inventory-fixtures.ts holds what the "server" has saved so the screens can be seen to follow it.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test.describe('admin: inventory', () => {
  let inv: InventoryState;

  test.beforeEach(async ({ page, staff }) => {
    staff.orders = [];
    inv = inventoryState();
    await installInventoryStubs(page, inv);
  });

  const writes = (fn: string) => inv.calls.filter((c) => c.fn === fn);
  const noSideways = async (page: Page) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  test('adds an ingredient: what is wrong is said, then it is saved once with an idempotency key and listed', async ({ page }) => {
    await page.goto('/admin/inventory?tab=ingredients');
    const list = page.getByTestId('ingredient-list');
    await expect(list).toContainText('Coffee beans');
    await expect(list).toContainText('28.00 KM per kg');
    await noSideways(page);

    await page.getByRole('button', { name: 'Add ingredient' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add ingredient' });
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText(/name/i).first()).toBeVisible();
    expect(writes('admin_save_ingredient')).toHaveLength(0);

    await dialog.getByLabel('Name', { exact: true }).fill('Oat milk');
    await dialog.getByLabel('Counted in').selectOption('l');
    await dialog.getByLabel(/Average cost per l/).fill('3,40');
    await dialog.getByLabel('Kept in').selectOption({ label: 'Bar' });
    await dialog.getByLabel(/Low at/).fill('6');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(dialog).toHaveCount(0);
    await expect.poll(() => writes('admin_save_ingredient').length).toBe(1);
    const save = writes('admin_save_ingredient')[0].body;
    expect(save._ingredient).toMatchObject({ name: 'Oat milk', unit: 'l', cost_minor: 340, location_id: 'loc-bar', low_threshold: 6, is_active: true });
    expect(String(save._idempotency_key)).toMatch(UUID);
    await expect(list).toContainText('Oat milk');
    await expect(list).toContainText('3.40 KM per l');
  });

  test('writes a recipe: the cost of a portion follows the lines as they are typed, and it is saved in the unit typed', async ({ page }) => {
    await page.goto('/admin/inventory?tab=recipes');
    await page.getByRole('button', { name: 'Add the recipe of Cappuccino' }).click();
    const dialog = page.getByRole('dialog', { name: 'Recipe: Cappuccino' });
    await expect(dialog.getByTestId('recipe-cost')).toContainText('–');

    await dialog.getByRole('button', { name: 'Add ingredient' }).click();
    await dialog.getByLabel('Ingredient 1').selectOption({ label: 'Coffee beans' });
    await dialog.getByLabel('Quantity 1').fill('18');
    // 18 g of coffee at 28.00 KM a kilogram.
    await expect(dialog.getByTestId('recipe-cost')).toContainText('0.50 KM');

    await dialog.getByRole('button', { name: 'Add ingredient' }).click();
    await dialog.getByLabel('Ingredient 2').selectOption({ label: 'Cow milk' });
    await dialog.getByLabel('Quantity 2').fill('150');
    // plus 150 ml of milk at 1.90 KM a litre: 0.50 + 0.285 = 0.79 KM.
    await expect(dialog.getByTestId('recipe-cost')).toContainText('0.79 KM');

    await dialog.getByRole('button', { name: 'Save recipe' }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => writes('admin_save_recipe').length).toBe(1);
    const save = writes('admin_save_recipe')[0].body as { _recipe: { menu_item_id: string; portions: number; lines: Record<string, unknown>[] }; _idempotency_key: string };
    expect(save._recipe.menu_item_id).toBe('dish-cappuccino');
    expect(save._recipe.portions).toBe(1);
    expect(save._recipe.lines).toEqual([
      expect.objectContaining({ ingredient_id: 'ing-beans', quantity: 18, unit: 'g' }),
      expect.objectContaining({ ingredient_id: 'ing-milk', quantity: 150, unit: 'ml' }),
    ]);
    expect(save._idempotency_key).toMatch(UUID);
    // The dish now has a recipe and says so.
    await expect(page.getByRole('button', { name: 'Edit the recipe of Cappuccino' })).toBeVisible();
    await noSideways(page);
  });

  test('posts a goods-in: saved as a draft, posted after a confirmation, stock and the average cost follow, and it cannot be edited', async ({ page }) => {
    await page.goto('/admin/inventory?tab=goods-in');
    await expect(page.getByText('No goods in yet.')).toBeVisible();
    await page.getByRole('button', { name: 'New goods-in' }).click();
    const dialog = page.getByRole('dialog', { name: 'New goods-in' });

    // Nothing is sent while the document is not right.
    await dialog.getByRole('button', { name: 'Post goods-in' }).click();
    await expect(dialog.getByRole('alert').first()).toBeVisible();
    expect(writes('admin_save_goods_receipt')).toHaveLength(0);

    await dialog.getByLabel('Supplier').selectOption({ label: 'Kafa Plus' });
    await dialog.getByLabel('Document number').fill('KP-2501');
    await dialog.getByLabel('Ingredient 1').selectOption({ label: 'Coffee beans' });
    await dialog.getByLabel('Quantity 1').fill('5');
    await dialog.getByLabel('Price per unit 1').fill('34');
    const totals = dialog.getByTestId('goods-totals');
    // 5 kg at 34.00 KM, VAT 17 %.
    await expect(totals).toContainText('170.00 KM');
    await expect(totals).toContainText('28.90 KM');
    await expect(totals).toContainText('198.90 KM');

    await dialog.getByRole('button', { name: 'Post goods-in' }).click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm).toContainText('Post KP-2501?');
    expect(writes('admin_post_goods_receipt')).toHaveLength(0);
    await confirm.getByRole('button', { name: 'Post it' }).click();

    await expect(dialog).toHaveCount(0);
    await expect.poll(() => writes('admin_post_goods_receipt').length).toBe(1);
    expect(inv.calls.map((c) => c.fn)).toEqual(['admin_save_goods_receipt', 'admin_post_goods_receipt']);
    const saved = writes('admin_save_goods_receipt')[0].body as { _receipt: Record<string, unknown>; _idempotency_key: string };
    expect(saved._receipt).toMatchObject({
      supplier_id: 'sup-kp', document_number: 'KP-2501',
      lines: [{ ingredient_id: 'ing-beans', quantity: 5, unit: 'kg', unit_cost_minor: 3400, vat_rate_bp: 1700 }],
    });
    expect(saved._idempotency_key).toMatch(UUID);
    expect(String(writes('admin_post_goods_receipt')[0].body._idempotency_key)).toMatch(UUID);

    const row = page.getByTestId('goods-posted').getByRole('button', { name: /^Open KP-2501/ });
    await expect(row).toContainText('Posted');
    await expect(row).toContainText('198.90 KM');
    await row.click();
    const posted = page.getByRole('dialog', { name: 'KP-2501' });
    await expect(posted.getByTestId('receipt-lines')).toContainText('5 kg at 34.00 KM per kg');
    await expect(posted.getByRole('button', { name: /save|edit/i })).toHaveCount(0);
    await expect(posted.getByRole('button', { name: /Reverse…/ })).toBeVisible();
    await page.keyboard.press('Escape');

    // The stock list: 12.5 + 5 kg, at the weighted average of 28.00 and 34.00 KM.
    await page.goto('/admin/inventory');
    const beans = page.locator('[data-stock-row="Coffee beans"]');
    await expect(beans).toContainText('17.5 kg');
    await expect(beans).toContainText('29.71 KM per kg');
  });

  test('counts one place: books next to each box, the difference as it is typed, saved as you go, reviewed, then posted', async ({ page }) => {
    await page.goto('/admin/inventory?tab=counts');
    await page.getByRole('button', { name: 'Start a count' }).click();
    const start = page.getByRole('dialog', { name: 'Start a count' });
    await start.getByLabel('What are you counting').selectOption({ label: 'Bar' });
    await start.getByRole('button', { name: 'Start counting' }).click();
    await expect.poll(() => writes('admin_start_stock_count').length).toBe(1);
    expect(writes('admin_start_stock_count')[0].body).toMatchObject({ _location_id: 'loc-bar' });
    expect(String(writes('admin_start_stock_count')[0].body._idempotency_key)).toMatch(UUID);

    const dialog = page.getByRole('dialog', { name: 'Count of Bar' });
    const lines = dialog.getByTestId('count-lines');
    // Only the bar's shelf, in shelf order, with what the books say.
    await expect(lines.locator('[data-count-line]')).toHaveCount(2);
    await expect(lines.locator('[data-count-line]').first()).toContainText('Coffee beans');
    await expect(lines.locator('[data-count-line="Coffee beans"]')).toContainText('Books say 12.5 kg');
    await expect(dialog.getByRole('button', { name: 'Review and post' })).toBeDisabled();

    const beans = lines.locator('[data-count-line="Coffee beans"] input');
    await beans.fill('11,8');
    await expect(lines.locator('[data-count-line="Coffee beans"]')).toContainText('Short 0.7 kg');
    await expect(dialog.getByTestId('count-progress')).toContainText('1 of 2 counted');
    await beans.blur();
    await expect.poll(() => writes('admin_save_count_lines').length).toBeGreaterThanOrEqual(1);
    expect(writes('admin_save_count_lines').at(-1)?.body).toMatchObject({ _lines: [{ ingredient_id: 'ing-beans', counted: 11.8, unit: 'kg' }] });
    await expect(dialog.getByTestId('count-progress')).toContainText('Saved');
    await noSideways(page);

    await dialog.getByRole('button', { name: 'Review and post' }).click();
    const review = dialog.getByTestId('count-review');
    await expect(review).toContainText('Short (manjak)');
    await expect(review).toContainText('19.60 KM');
    await expect(review).toContainText('1 ingredient was not counted');
    expect(writes('admin_post_stock_count')).toHaveLength(0);

    await dialog.getByRole('button', { name: 'Post the count' }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => writes('admin_post_stock_count').length).toBe(1);
    expect(writes('admin_post_stock_count')[0].body).toMatchObject({ _uncounted: 'skip' });
    expect(String(writes('admin_post_stock_count')[0].body._idempotency_key)).toMatch(UUID);
    await expect(page.getByTestId('counts-done')).toContainText('Count of Bar');
    await expect(page.getByTestId('counts-done')).toContainText('19.60 KM');

    // The stock now matches what was counted.
    await page.goto('/admin/inventory');
    await expect(page.locator('[data-stock-row="Coffee beans"]')).toContainText('11.8 kg');
  });

  test('every tab fits the screen, and the main buttons are big enough for a thumb', async ({ page }) => {
    for (const [tab, button] of [
      ['stock', 'Write off'], ['ingredients', 'Add ingredient'], ['recipes', null], ['goods-in', 'New goods-in'], ['counts', 'Start a count'], ['reports', null],
    ] as const) {
      await page.goto(tab === 'stock' ? '/admin/inventory' : `/admin/inventory?tab=${tab}`);
      await expect(page.getByRole('heading', { name: 'Inventory' }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await noSideways(page);
      if (button) {
        const box = await page.getByRole('button', { name: button }).first().boundingBox();
        expect(box?.height ?? 0, `${button} on ${tab}`).toBeGreaterThanOrEqual(43.5);
      }
    }
  });

  test('says what the stock is for: records for your own control, the accountant keeps the books', async ({ page }) => {
    await page.goto('/admin/inventory');
    await expect(page.getByText(/Stock records for your own control; your accountant keeps the books\./).first()).toBeVisible();
    await expect(page.getByText(/accounting system/i)).toHaveCount(0);
  });
});
