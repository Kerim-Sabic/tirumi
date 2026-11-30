import { readFileSync } from 'node:fs';
import type { Download, Page } from '@playwright/test';
import { test, expect } from './staff-fixtures';
import { installReportStubs, reportsServer, type ReportsServer } from './i3-reports-fixtures';
import { businessDayISO } from '../src/lib/reporting';
import { addDays } from '../src/features/reports/model';

/**
 * Detailed reports (supabase/migrations/20261225000100_reports.sql), end to end: a manager opens Admin → Reports →
 * Detailed reports and reads when the restaurant is busy, what sold, what was voided or discounted and by whom, tips,
 * tables and take-away, and downloads the export for the accountant. Every Supabase call is intercepted, as in the
 * other specs; the stand-in in ./i3-reports-fixtures.ts serves what each report function answers and records the calls.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PATH = '/admin/detailed-reports';

const noSideways = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const bytesOf = async (download: Download) => readFileSync((await download.path())!);

test.describe('admin: detailed reports', () => {
  let server: ReportsServer;
  const calls = (fn: string) => server.calls.filter((c) => c.fn === fn);

  test.beforeEach(async ({ page, staff }) => {
    staff.orders = [];
    server = reportsServer();
    await installReportStubs(page, server);
  });

  test('busy hours: the grid, the busiest hour, orders or revenue, and how many weeks', async ({ page }) => {
    await page.goto(PATH);
    await expect(page.getByRole('heading', { level: 1, name: 'Detailed reports' })).toBeVisible();
    const grid = page.getByTestId('heat-grid');
    await expect(grid).toBeVisible();
    await expect(page.getByTestId('heat-peak')).toContainText('Sat 20:00');
    await expect(page.getByTestId('heat-peak')).toContainText('10 orders on an average Saturday');
    // Saturday 20:00 took 40 orders over 4 Saturdays: 10 on an average one, the darkest square (Friday 20:00, 9, is as dark).
    const hot = grid.locator('td[aria-label^="Saturday 20:00"]');
    await expect(hot).toHaveText('10');
    await expect(hot).toHaveAttribute('data-level', '4');
    await expect(hot).toHaveAttribute('aria-label', /Saturday 20:00: 40 orders, 1710\.00 KM in 4 weeks/);
    await expect(grid.locator('td[aria-label^="Monday 12:00"]')).toHaveAttribute('data-level', '1'); // 2 on an average Monday: a fifth of the busiest
    await expect(grid.locator('td[data-level="0"]').first()).toHaveText(''); // a quiet hour is an empty square
    // The quiet ends are left out and the night follows the evening: 12:00 ... 23:00, then 00:00 and 01:00.
    const hours = await grid.locator('tbody th').allTextContents();
    expect(hours[0]).toBe('12:00');
    expect(hours.at(-1)).toBe('01:00');
    expect(hours).not.toContain('08:00');
    expect(hours.indexOf('01:00')).toBeGreaterThan(hours.indexOf('21:00'));
    await expect(page.getByTestId('period-bar')).toHaveCount(0);

    await page.getByRole('button', { name: 'Revenue' }).click();
    await expect(hot).toHaveText('428');
    await expect(page.getByRole('heading', { name: 'Net sales by hour (BAM)' })).toBeVisible();

    await page.getByRole('button', { name: '8 weeks' }).click();
    await expect.poll(() => calls('reports_heat').map((c) => c.body._weeks)).toEqual([4, 8]);
    await noSideways(page);
  });

  test('sales: dishes biggest first with the day price shown, grouped by category or station, and how the prices add up', async ({ page }) => {
    await page.goto(`${PATH}?tab=sales`);
    const today = businessDayISO();
    await expect.poll(() => calls('reports_sales')[0]?.body).toEqual({ _from: addDays(today, -6), _to: today });
    const rows = page.getByTestId('sales-rows').locator('li');
    await expect(rows.first()).toContainText('Garden Burger');
    await expect(rows.first()).toContainText('42 sold');
    await expect(rows.first()).toContainText('Day price × 14');
    await expect(rows.first()).toContainText('options +31.50 KM');
    await expect(rows.nth(1)).toContainText('Cappuccino');
    await expect(page.getByTestId('sales-net')).toContainText('1406.70 KM');

    const build = page.getByTestId('sales-price-build');
    await expect(build).toContainText('Dishes at their menu price');
    await expect(build).toContainText('1474.00 KM');
    await expect(build).toContainText('−60.00 KM'); // the price for the day and the sale
    await expect(build).toContainText('+37.70 KM'); // the options
    await expect(build).toContainText('−45.00 KM'); // discounts on checks
    await expect(page.getByTestId('sales-options')).toContainText('Oat milk');
    await expect(page.getByTestId('sales-options')).toContainText('38 × 19.00 KM');
    await expect(page.getByTestId('sales-options')).toContainText('9 × free');

    await page.getByRole('button', { name: 'Categories' }).click();
    await expect(rows.first()).toContainText('Mains');
    await page.getByRole('button', { name: 'Stations' }).click();
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Kitchen');

    await page.getByRole('button', { name: 'Last 30 days' }).click();
    await expect.poll(() => calls('reports_sales').at(-1)?.body).toEqual({ _from: addDays(today, -29), _to: today });
    await noSideways(page);
  });

  test('voids and discounts: each with who, who approved, and the reason (or that there is none)', async ({ page }) => {
    await page.goto(`${PATH}?tab=exceptions`);
    await expect(page.getByTestId('exc-refund')).toContainText('18.00 KM');
    await expect(page.getByTestId('exc-discount')).toContainText('15.00 KM');
    const list = page.getByTestId('exc-rows');
    const rows = list.locator('li');
    await expect(rows).toHaveCount(5);
    await expect(rows.first()).toContainText('Refund');
    await expect(rows.first()).toContainText('Table 7');
    await expect(rows.first()).toContainText('by Amra');
    await expect(rows.first()).toContainText('“Burger came cold”');
    await expect(list).toContainText('approved by Selma (owner)');
    await expect(list).toContainText('10% off');
    await expect(list.locator('[data-exc-row="line_void"]')).toContainText('2 × Cappuccino');
    await expect(list.locator('[data-exc-row="line_void"]')).toContainText('Pickup #051');
    await expect(list.locator('[data-exc-row="order_cancel"]')).toContainText('No reason written down');
    // A discount that was cancelled is listed, struck through, and says so.
    await expect(list.locator('[data-exc-row="discount"]').last()).toContainText('Cancelled');

    const people = page.getByTestId('exc-people');
    await expect(people.locator('li').first()).toContainText('Emir');
    await expect(people.locator('li').first()).toContainText('30.00 KM');
    await expect(people.locator('li').first()).toContainText('Voided item 6.00 KM');

    await page.getByRole('button', { name: 'Refund', exact: true }).click();
    await expect(rows).toHaveCount(1);
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(rows).toHaveCount(5);
    await noSideways(page);
  });

  test('tips: cash only in Bosnia and Herzegovina, by waiter and by day', async ({ page }) => {
    await page.goto(`${PATH}?tab=tips`);
    await expect(page.getByTestId('tips-rule')).toContainText('Card tips are not taken in Bosnia and Herzegovina');
    await expect(page.getByTestId('tips-total')).toContainText('62.00 KM');
    await expect(page.getByTestId('tips-total')).toContainText('on 14 of 61 payments');
    await expect(page.getByTestId('tips-cash')).toContainText('62.00 KM');
    await expect(page.getByTestId('tips-avg')).toContainText('6.4%');
    await expect(page.getByTestId('tips-waiters').locator('li').first()).toContainText('Amra');
    await expect(page.getByTestId('tips-waiters').locator('li').first()).toContainText('40.00 KM');
    await expect(page.getByTestId('tips-days').locator('li')).toHaveCount(4);
    await expect(page.getByTestId('not-fiscal')).toContainText('Not a fiscal document');
    await noSideways(page);
  });

  test('tips: a restaurant outside Bosnia and Herzegovina is not told card tips are refused', async ({ page }) => {
    server.jurisdiction = 'hr';
    await page.goto(`${PATH}?tab=tips`);
    await expect(page.getByTestId('tips-rule')).not.toContainText('Bosnia');
  });

  test('tables: sitting length, spend per check and per guest, by table and weekday', async ({ page }) => {
    await page.goto(`${PATH}?tab=tables`);
    await expect(page.getByTestId('tables-turn')).toContainText('1 h 14 min');
    await expect(page.getByTestId('tables-turn')).toContainText('Half stay under 1 h 08 min');
    await expect(page.getByTestId('tables-check')).toContainText('31.50 KM');
    await expect(page.getByTestId('tables-guest')).toContainText('12.10 KM');
    await expect(page.getByTestId('tables-guest')).toContainText('118 guests on 40 checks');
    await expect(page.getByTestId('tables-open')).toContainText('5');
    await expect(page.getByTestId('tables-buckets').locator('li')).toHaveCount(5);
    await expect(page.getByTestId('tables-by-table').locator('li').nth(1)).toContainText('Table 7');
    await expect(page.getByTestId('tables-by-table').locator('li').nth(1)).toContainText('14.90 KM a guest');
    await expect(page.getByTestId('tables-by-weekday')).toContainText('Saturday');
    await noSideways(page);
  });

  test('take-away against table: orders, net sales, shares, and how take-away orders came in', async ({ page }) => {
    await page.goto(`${PATH}?tab=channels`);
    await expect(page.getByTestId('channel-table')).toContainText('1638.00 KM');
    await expect(page.getByTestId('channel-table')).toContainText('84 orders · 88.4% of sales');
    await expect(page.getByTestId('channel-pickup')).toContainText('215.00 KM');
    await expect(page.getByTestId('channel-pickup')).toContainText('22 orders · 11.6% of sales');
    await expect(page.getByTestId('channel-avg-pickup')).toContainText('9.77 KM');
    await expect(page.getByTestId('channel-bar')).toHaveAttribute('aria-label', 'Table 88.4%, take-away 11.6%');
    const facts = page.getByTestId('channel-pickup-facts');
    await expect(facts).toContainText('As soon as possible');
    await expect(facts).toContainText('15');
    await expect(facts).toContainText('Cancelled before collection');
    await expect(facts).toContainText('2 · 26.00 KM');
    await expect(page.getByTestId('channel-days').locator('li')).toHaveCount(3);
    await noSideways(page);
  });

  test('the accountant\'s export: Bosnian names and the decimal comma by default; an .xlsx and CSV files that are not fiscal documents', async ({ page }) => {
    await page.goto(`${PATH}?tab=export`);
    await expect(page.getByTestId('export-notice')).toContainText('Not a fiscal document');
    await expect(page.getByTestId('export-lang-bs')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('export-decimal-comma')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('export-days')).toContainText('2');
    await expect(page.getByTestId('export-net')).toContainText('1218.00 KM');
    await expect(page.getByTestId('export-preview-table')).toContainText('464.00 KM');

    // The workbook.
    const [book] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-xlsx').click()]);
    const today = businessDayISO();
    expect(book.suggestedFilename()).toBe(`tirumi_knjigovodja_${addDays(today, -6)}_${today}_nije-fiskalni.xlsx`);
    const xlsx = await bytesOf(book);
    expect(xlsx.subarray(0, 2).toString()).toBe('PK');
    expect(xlsx.byteLength).toBeGreaterThan(2_000);
    for (const sheet of ['Dnevni promet', 'PDV po stopama', 'Plaćanja', 'Artikli', 'Storno, povrati i popusti']) expect(xlsx.includes(Buffer.from(sheet, 'utf8'))).toBe(true);
    expect(xlsx.includes(Buffer.from('Ovo nije fiskalni dokument', 'utf8'))).toBe(true);
    await expect(page.getByTestId('export-status')).toContainText('Saved tirumi_knjigovodja_');
    await expect.poll(() => calls('reports_log_export').length).toBe(1);
    expect(calls('reports_log_export')[0].body).toMatchObject({ _kind: 'workbook', _format: 'xlsx', _from: addDays(today, -6), _to: today });
    expect(String(calls('reports_log_export')[0].body._idempotency_key)).toMatch(UUID);

    // A CSV: a byte-order mark so Excel reads č ć š ž đ, semicolons, decimal commas, whole units.
    const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-csv-daily').click()]);
    expect(csv.suggestedFilename()).toBe(`tirumi_dnevni-promet_${addDays(today, -6)}_${today}_nije-fiskalni.csv`);
    const text = (await bytesOf(csv)).toString('utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).split('\r\n');
    expect(lines[0].startsWith('Datum;Broj narudžbi;Bruto promet;Popusti;Neto promet;PDV;Gotovina;Kartica (terminal)')).toBe(true);
    expect(lines[1].startsWith('2026-12-04;25;464,00;0,00;464,00;67,42;300,00;164,00;')).toBe(true);
    expect(lines).toHaveLength(1 + 2 + 1); // header, two days, and the empty text after the last line break

    // A text that could run as a formula stays a text.
    const [pay] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-csv-payments').click()]);
    const pays = (await bytesOf(pay)).toString('utf8');
    expect(pays).toContain("'=SUM(A1)");
    expect(pays).toContain('-18,00'); // a refund is negative
    expect(pays).toContain('Preuzimanje');
    expect(pays).toContain('Sto 7');

    // English headings and a decimal point.
    await page.getByTestId('export-lang-en').click();
    await page.getByTestId('export-decimal-point').click();
    const [en] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-csv-daily').click()]);
    expect(en.suggestedFilename()).toBe(`tirumi_daily-totals_${addDays(today, -6)}_${today}_not-fiscal.csv`);
    const enText = (await bytesOf(en)).toString('utf8').slice(1).split('\r\n');
    expect(enText[0].startsWith('Date,Orders,Gross sales,Discounts,Net sales,VAT,Cash,Card terminal')).toBe(true);
    expect(enText[1].startsWith('2026-12-04,25,464.00,0.00,464.00,67.42,300.00,164.00,')).toBe(true);
    await noSideways(page);
  });

  test('the export defaults to English and a point outside the Balkans', async ({ page }) => {
    server.jurisdiction = 'none';
    await page.goto(`${PATH}?tab=export`);
    await expect(page.getByTestId('export-lang-en')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('export-decimal-point')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a period of your own: a wrong one is said and nothing is asked; a right one is asked for exactly', async ({ page }) => {
    await page.goto(`${PATH}?tab=sales`);
    await expect.poll(() => calls('reports_sales').length).toBe(1);
    await page.getByRole('button', { name: 'Pick dates' }).click();
    const before = calls('reports_sales').length;
    await page.getByLabel('From', { exact: true }).fill('2026-12-10');
    await page.getByLabel('To', { exact: true }).fill('2026-12-01');
    await expect(page.getByRole('alert').filter({ hasText: 'The end must not be before the start.' })).toBeVisible();
    await expect(page.getByTestId('sales-net')).toHaveCount(0);
    expect(calls('reports_sales')).toHaveLength(before);

    await page.getByLabel('From', { exact: true }).fill('2026-12-01');
    await page.getByLabel('To', { exact: true }).fill('2026-12-10');
    await expect.poll(() => calls('reports_sales').at(-1)?.body).toEqual({ _from: '2026-12-01', _to: '2026-12-10' });
    await expect(page.getByTestId('period-text')).toContainText('Trading days 2026-12-01 to 2026-12-10');
    await expect(page.getByTestId('sales-net')).toBeVisible();
  });

  test('someone who is not a manager is told so, in words', async ({ page }) => {
    server.refuse = 'Only a manager of this restaurant can read these reports';
    await page.goto(`${PATH}?tab=sales`);
    await expect(page.getByRole('alert').filter({ hasText: 'Only a manager of this restaurant can read these reports.' })).toBeVisible();
  });

  test('every tab fits the screen, says it is not a fiscal document, and the tab in the address is the tab open', async ({ page }) => {
    for (const [id, name] of [['heat', 'Busy hours'], ['sales', 'Sales'], ['exceptions', 'Voids & discounts'], ['tips', 'Tips'], ['tables', 'Tables'], ['channels', 'Take-away vs table'], ['export', 'Accountant']] as const) {
      await page.goto(id === 'heat' ? PATH : `${PATH}?tab=${id}`);
      await expect(tab(page, name)).toHaveAttribute('data-state', 'active');
      await expect(page.getByText(/Not a fiscal document/).first()).toBeVisible();
      await noSideways(page);
    }
    await page.goto(`${PATH}?tab=nonsense`);
    await expect(tab(page, 'Busy hours')).toHaveAttribute('data-state', 'active');
  });
});

// ------------------------------------------------------------- screenshots
// REPORTS_SHOTS=<folder> npx playwright test e2e/i3-reports --project=desktop -g "shots"
// writes the review pictures at 390x844 and 1440x900. Skipped otherwise.

const SHOTS = process.env.REPORTS_SHOTS;
const SIZES = [{ w: 390, h: 844 }, { w: 1440, h: 900 }] as const;

test.describe('shots: detailed reports', () => {
  test.skip(!SHOTS, 'only when REPORTS_SHOTS names a folder');
  for (const size of SIZES) {
    test(`shots ${size.w}`, async ({ page, staff }) => {
      staff.orders = [];
      await installReportStubs(page, reportsServer());
      await page.setViewportSize({ width: size.w, height: size.h });
      for (const id of ['heat', 'sales', 'exceptions', 'tips', 'tables', 'channels', 'export']) {
        await page.goto(id === 'heat' ? PATH : `${PATH}?tab=${id}`);
        await expect(page.getByRole('heading', { level: 1, name: 'Detailed reports' })).toBeVisible();
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${SHOTS}/reports-${id}-${size.w}.png`, fullPage: true });
      }
    });
  }
});
