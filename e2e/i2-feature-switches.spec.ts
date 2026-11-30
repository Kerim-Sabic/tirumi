import type { Page, Route } from '@playwright/test';
import { test, expect } from './staff-fixtures';
import { guestMenuTime, installStaffMenuTimeStubs, newBoard } from './d-menu-time-bar-fixtures';

/**
 * Feature switches (supabase/migrations/20261217000200_feature_switches.sql):
 * Admin → Setup → Features lists what a restaurant can switch, in plain words;
 * a switch sends one admin_set_feature call with one key per tap, the same key
 * on "Try again"; switching off something in use asks first; locked features
 * have no switch. The notices on Menu times and Stock switch their feature on
 * where the owner is. Every Supabase call is intercepted, as in the other specs.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const VENUE_ID = 'a5000000-0000-4000-8000-000000000001';

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

interface Feature {
  feature: string; enabled: boolean; default_on: boolean; locked: boolean; locked_reason: string | null; locked_note: string | null;
  needs: string[]; in_use: boolean; usage: Record<string, number>; updated_at: string | null;
}

const f = (feature: string, over: Partial<Feature> = {}): Feature => ({
  feature, enabled: false, default_on: false, locked: false, locked_reason: null, locked_note: null,
  needs: [], in_use: false, usage: {}, updated_at: null, ...over,
});

/** What admin_get_features answers for a small restaurant in the Federation of BiH. */
const features = (): Feature[] => [
  f('waiter_ordering', { enabled: true, default_on: true, in_use: true, usage: { orders_30_days: 12 } }),
  f('shared_cart', { enabled: true, default_on: true, usage: { sent_30_days: 0, open_now: 0 } }),
  f('dayparts', { usage: { menu_times: 2, dishes: 5 } }),
  f('stock_86', { enabled: true, in_use: true, usage: { counted: 3, at_zero: 1, held_off: 1 } }),
  f('till', { usage: { open_shifts: 0, shifts_30_days: 0 } }),
  f('crm', { usage: { members: 0 } }),
  f('crm.whatsapp', { needs: ['guest_list', 'whatsapp_number', 'live_sender'], usage: { consents: 0 } }),
  f('crm.email', { needs: ['guest_list', 'live_sender'], usage: { consents: 0 } }),
  f('loyalty', { needs: ['guest_list', 'stamp_card'] }),
  f('discount_codes', { needs: ['code'] }),
  f('connector.pos_api', { needs: ['connection'] }),
  f('card_tips', {
    locked: true, locked_reason: 'legal_opinion',
    locked_note: 'Card tips in Bosnia and Herzegovina wait for a written opinion from the tax administration. tirumi switches them on once one is on file.',
  }),
  f('fiscal.ba_fbih_tring', {
    locked: true, locked_reason: 'legal_opinion',
    locked_note: 'Your certified fiscal device issues the receipts; staff type its number into the till. The device link stays off until a tax administration opinion is on file.',
  }),
];

interface Server { features: Feature[]; calls: Record<string, unknown>[]; failNext: string | null }

/** admin_get_features and admin_set_feature from `server`; registered after the staff fixtures' catch-all, so they win. */
async function installFeatureStubs(page: Page, server: Server) {
  await page.route('**/rest/v1/rpc/admin_get_features', (route) => json(route, { venue_id: VENUE_ID, jurisdiction: 'ba-fbih', features: server.features }));
  await page.route('**/rest/v1/rpc/admin_set_feature', (route) => {
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    server.calls.push(body);
    if (server.failNext) {
      const message = server.failNext;
      server.failNext = null;
      return json(route, { code: '42501', message, details: null, hint: null }, 403);
    }
    const row = server.features.find((x) => x.feature === body._feature)!;
    const changed = row.enabled !== body._enabled;
    row.enabled = body._enabled as boolean;
    row.in_use = false;
    return json(route, { ...row, changed });
  });
}

const rowOf = (page: Page, name: string) => page.locator('li[data-feature]').filter({ has: page.getByRole('heading', { name, exact: true }) });

async function expectNothingWider(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

test.describe('Admin → Setup → Features', () => {
  let server: Server;
  test.beforeEach(async ({ page }) => {
    server = { features: features(), calls: [], failNext: null };
    await installFeatureStubs(page, server);
  });

  test('lists the features in plain words, switches menu times on, and asks before switching off stock in use', async ({ page }) => {
    await page.goto('/admin/features');
    await expect(page.getByRole('heading', { name: 'Features', level: 1 })).toBeVisible();
    for (const title of ['Ordering', 'Menu', 'Payments', 'Guests', 'Connections']) {
      await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();
    }
    await expect(rowOf(page, 'Stock counts')).toContainText('sells out by itself when its count reaches 0');
    await expect(rowOf(page, 'Offers on WhatsApp')).toContainText('Test only for now');
    await expect(rowOf(page, 'Offers on WhatsApp').getByRole('link', { name: 'Guests → Privacy' })).toHaveAttribute('href', '/admin/crm?tab=privacy');

    // Locked: the reason, no switch.
    const tips = rowOf(page, 'Card tips');
    await expect(tips).toContainText('Locked');
    await expect(tips).toContainText('written opinion from the tax administration');
    await expect(tips.getByRole('switch')).toHaveCount(0);
    await expect(rowOf(page, 'Fiscal printer link (Tring)').getByRole('switch')).toHaveCount(0);

    // Every switch has a 44 px target, and nothing is wider than the screen.
    const targets = page.locator('li[data-feature] label:has([role="switch"])');
    await expect(targets).toHaveCount(11);
    for (const box of await targets.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()))) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
    await expectNothingWider(page);

    // On at once, with a fresh key.
    await page.getByRole('switch', { name: 'Menu times' }).click();
    await expect.poll(() => server.calls.length).toBe(1);
    expect(server.calls[0]).toEqual({ _feature: 'dayparts', _enabled: true, _idempotency_key: expect.stringMatching(UUID) });
    await expect(page.getByRole('switch', { name: 'Menu times' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText('Switched on: Menu times.')).toBeVisible();

    // Off, in use: asked first; "Keep it on" sends nothing.
    await page.getByRole('switch', { name: 'Stock counts' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Switch off stock counts?');
    await expect(dialog).toContainText('3 counted dishes stop selling out by their count');
    await expectNothingWider(page);
    await dialog.getByRole('button', { name: 'Keep it on' }).click();
    await expect(dialog).toBeHidden();
    expect(server.calls).toHaveLength(1);
    await expect(page.getByRole('switch', { name: 'Stock counts' })).toHaveAttribute('aria-checked', 'true');

    await page.getByRole('switch', { name: 'Stock counts' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Switch off' }).click();
    await expect.poll(() => server.calls.length).toBe(2);
    expect(server.calls[1]).toMatchObject({ _feature: 'stock_86', _enabled: false });
    expect(server.calls[1]._idempotency_key).not.toBe(server.calls[0]._idempotency_key);
    await expect(page.getByRole('switch', { name: 'Stock counts' })).toHaveAttribute('aria-checked', 'false');
  });

  test('a refusal is said under its row; Try again sends the same key', async ({ page }) => {
    server.failNext = 'Only a manager of this restaurant can switch its features';
    await page.goto('/admin/features');
    await page.getByRole('switch', { name: 'Guest list' }).click();
    const alert = rowOf(page, 'Guest list').getByRole('alert');
    await expect(alert).toContainText('Could not switch it on: Only a manager of this restaurant can switch its features');
    await expect(page.getByRole('switch', { name: 'Guest list' })).toHaveAttribute('aria-checked', 'false');
    await expectNothingWider(page);

    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => server.calls.length).toBe(2);
    expect(server.calls[1]._idempotency_key).toBe(server.calls[0]._idempotency_key);
    await expect(rowOf(page, 'Guest list').getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('switch', { name: 'Guest list' })).toHaveAttribute('aria-checked', 'true');
  });

  test('is one of the Setup pages, a tap from Ordering & service', async ({ page }) => {
    await page.goto('/admin/service');
    const tab = page.getByTestId('admin-area-tabs').getByRole('link', { name: 'Features' });
    await expect(tab).toHaveAttribute('href', '/admin/features');
    await tab.click();
    await expect(page).toHaveURL(/\/admin\/features$/);
    await expect(page.getByRole('heading', { name: 'Features', level: 1 })).toBeVisible();
    await expect(page.getByTestId('admin-area-tabs').getByRole('link', { name: 'Features' })).toHaveAttribute('aria-current', 'page');
  });
});

test.describe('the menu-time notices switch their feature on', () => {
  for (const [path, feature, notice] of [
    ['/admin/stock', 'stock_86', 'Counting is switched off for this restaurant'],
    ['/admin/menu-times', 'dayparts', 'Menu times are switched off for this restaurant'],
  ] as const) {
    test(`${path}: Switch on, and the notice goes`, async ({ page }) => {
      const server: Server = { features: features().map((x) => (x.feature === feature ? { ...x, enabled: false } : x)), calls: [], failNext: null };
      await installStaffMenuTimeStubs(page, newBoard());
      await installFeatureStubs(page, server);
      const on = () => server.features.find((x) => x.feature === feature)!.enabled;
      // D's state follows the switch, as guest_get_menu_time does.
      await page.route('**/rest/v1/rpc/guest_get_menu_time', (route) => json(route, {
        ...guestMenuTime(), stock_enabled: feature === 'stock_86' ? on() : true, dayparts_enabled: feature === 'dayparts' ? on() : true,
      }));

      await page.goto(path);
      const card = page.getByText(notice).locator('..');
      await expect(card).toBeVisible();
      await expectNothingWider(page);
      const button = card.getByRole('button', { name: 'Switch on' });
      const box = await button.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);

      await button.click();
      await expect.poll(() => server.calls.length).toBe(1);
      expect(server.calls[0]).toEqual({ _feature: feature, _enabled: true, _idempotency_key: expect.stringMatching(UUID) });
      await expect(page.getByText(notice)).toHaveCount(0);
    });
  }

  test('a failed Switch on says why, and Try again sends the same key', async ({ page }) => {
    const server: Server = { features: features().map((x) => (x.feature === 'stock_86' ? { ...x, enabled: false } : x)), calls: [], failNext: 'No connection' };
    await installStaffMenuTimeStubs(page, newBoard());
    await installFeatureStubs(page, server);
    const on = () => server.features.find((x) => x.feature === 'stock_86')!.enabled;
    await page.route('**/rest/v1/rpc/guest_get_menu_time', (route) => json(route, { ...guestMenuTime(), stock_enabled: on() }));

    await page.goto('/admin/stock');
    await page.getByRole('button', { name: 'Switch on' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Could not switch it on' })).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => server.calls.length).toBe(2);
    expect(server.calls[1]._idempotency_key).toBe(server.calls[0]._idempotency_key);
    await expect(page.getByText('Counting is switched off for this restaurant')).toHaveCount(0);
  });
});
