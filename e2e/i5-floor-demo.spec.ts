import { test, expect, type Page } from '@playwright/test';

/**
 * The floor plan on the offline demo (the real migrations and functions in PGlite, no stubs): Casa Demo opens with its
 * three rooms drawn; a manager moves a table and saves it through the real admin_save_floor_plan, and the plan is as
 * saved after a reload; the till shows the open tables as the room, and a tap on a table opens its check; the floor
 * monitor opens on the plan. Gated like demo-smoke.spec.ts:
 *
 *   npm run build:demo -- --outDir dist-demo
 *   npx vite preview --outDir dist-demo --port 4792 --strictPort
 *   E2E_DEMO_URL=http://localhost:4792 npx playwright test e2e/i5-floor-demo.spec.ts --project=desktop --project=mobile-chrome
 */
const DEMO_URL = process.env.E2E_DEMO_URL ?? '';
test.skip(!DEMO_URL, 'E2E_DEMO_URL is not set');
test.use({ baseURL: DEMO_URL || undefined });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('[data-demo-splash]')).toHaveCount(0, { timeout: 120_000 });
}

test('the demo\'s rooms are drawn; a table is moved and saved for real; the plan is as saved after a reload', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await open(page, '/admin/tables?view=plan');
  await expect(page.getByTestId('plan-tab')).toBeVisible();
  for (const name of ['Terrace', 'Dining room', 'Garden']) await expect(page.getByTestId(`plan-section-${name}`)).toBeVisible();
  // Terrace: five tables, all placed, a bar-less railing with its entrance.
  await expect(page.locator('[data-tray-table]')).toHaveCount(5);
  await expect(page.locator('[data-tray-table][data-placed="false"]')).toHaveCount(0);
  await expect(page.locator('[data-plan-item="door"]')).toContainText('Entrance');
  await page.waitForTimeout(300);

  const t1 = page.locator('[data-plan-edit="table"][data-plan-table="1"]');
  const x0 = Number(await t1.getAttribute('data-x'));
  await t1.focus();
  await page.keyboard.press('ArrowRight');
  await expect(t1).toHaveAttribute('data-x', String(x0 + 1));
  await page.getByTestId('plan-save').click();
  await expect(page.getByTestId('plan-save')).toBeDisabled({ timeout: 30_000 });
  await expect(page.getByTestId('plan-error')).toHaveCount(0);

  // The dining room has its bar.
  await page.getByTestId('plan-section-Dining room').click();
  await expect(page.locator('[data-plan-item="bar"]')).toContainText('Bar');

  // The database has it: a reload still shows the table where it was put.
  await page.waitForTimeout(5_000); // let the demo's first IndexedDB write finish (see demo-smoke.spec.ts)
  await open(page, '/admin/tables?view=plan');
  await expect(page.locator('[data-plan-edit="table"][data-plan-table="1"]')).toHaveAttribute('data-x', String(x0 + 1));
  expect(errors).toEqual([]);
});

test('the till shows the open tables as the room, and a tap on a table opens its check', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await open(page, '/admin/till');
  await expect(page.getByText('Shift open')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('till-view-plan').click();
  const plan = page.getByTestId('floor-plan');
  await expect(plan).toBeVisible();
  // Tables with guests are buttons, in words; a free table is a picture and cannot be tapped.
  const open1 = plan.locator('button[data-plan-table]').first();
  await expect(open1).toBeVisible({ timeout: 30_000 });
  await expect(open1).toHaveAttribute('aria-label', /^Table \d+\. (Owes|Paid|Seated|Wants bill)/);
  await expect(plan.locator('div[data-plan-table][data-state="free"]').first()).toHaveAttribute('role', 'img');
  const number = await open1.getAttribute('data-plan-table');
  await open1.click();
  await expect(page.getByText('To pay').or(page.getByText('Paid in full')).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('region', { name: 'Check' })).toContainText(`${number}`);
  expect(errors).toEqual([]);
});

test('the floor monitor opens on the plan, with the tables in their state in words', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await open(page, '/waiter/monitor');
  await expect(page.getByRole('button', { name: 'Plan', exact: true })).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 });
  const plan = page.getByTestId('floor-plan');
  await expect(plan).toBeVisible();
  const names = await plan.locator('button[data-plan-table]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
  expect(names.length).toBeGreaterThan(0);
  for (const n of names) expect(n).toMatch(/^Table \d+\. (Free|Seated|Ordered|Food up|Calling|Wants bill|Owes|Late)/);
  await expect(plan.locator('[data-plan-item]').first()).toBeAttached();
  // Tapping a table opens what the list opens.
  await plan.locator('button[data-plan-table]').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(errors).toEqual([]);
});
