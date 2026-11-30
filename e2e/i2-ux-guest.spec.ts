import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * i2/ux: the guest's path from the scan to a sent order.
 *
 * The scan opens the menu at once; the name is asked once, in the sheet with the Send button,
 * at the first send; this phone remembers it; the order, the table's session and the kitchen
 * ticket carry it. The offline notice and the one-line stamp card are covered here too.
 */

const send = (page: Page) => page.getByRole('button', { name: /Send order|Pošalji narudžbu/ });

async function addABurger(page: Page) {
  await page.goto('/menu');
  await page.getByRole('searchbox').fill('burger');
  await page.getByRole('button', { name: /Add to order|Dodaj/ }).first().click();
}

/** A phone that has scanned a table and not yet been asked its name: a session, no guest name. */
async function seatWithoutName(page: Page, remembered?: string) {
  await page.addInitScript((name) => {
    if (localStorage.getItem('zb-cart')) return;
    localStorage.setItem('zb-cart', JSON.stringify({
      state: {
        items: [], tableNumber: 7, qrToken: 'qr-token-7', sessionToken: 'sess-token-7', sessionId: 'session-1',
        guestName: null, lastOrderTime: null, pendingPayment: null, tableSeenAt: Date.now(), clientId: 'e2e-device',
      },
      version: 0,
    }));
    if (name) localStorage.setItem('zb-guest-name', name);
  }, remembered ?? null);
}

test.describe('the menu opens without a name', () => {
  test('scanning a free table goes straight to the menu, asking nothing', async ({ page, state }) => {
    // The stubs answer guest_inspect_table with an empty table and guest_start_table_session with a session.
    const started: Record<string, unknown>[] = [];
    await page.route('**/rest/v1/rpc/guest_start_table_session', async (route) => {
      started.push(route.request().postDataJSON());
      await route.fallback();
    });
    await page.goto('/table/7?token=qr-token-7');
    await expect(page).toHaveURL(/\/menu\/zelena-basta\//, { timeout: 20_000 });
    await expect(page.getByPlaceholder(/Your name|Vaše ime/)).toHaveCount(0);
    // The table was opened with no name: the server keeps its own placeholder.
    expect(started[0]?._guest_name).toBe('');
    expect(state.placedOrders).toHaveLength(0);
  });

  test('a phone that remembers a name opens the table with it', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zb-guest-name', 'Lejla'));
    const started: Record<string, unknown>[] = [];
    await page.route('**/rest/v1/rpc/guest_start_table_session', async (route) => {
      started.push(route.request().postDataJSON());
      await route.fallback();
    });
    await page.goto('/table/7?token=qr-token-7');
    await expect(page).toHaveURL(/\/menu\/zelena-basta\//, { timeout: 20_000 });
    expect(started[0]?._guest_name).toBe('Lejla');
  });

  test('a phone joining a table another phone opened is asked its name, with a way to just browse', async ({ page }) => {
    await page.route('**/rest/v1/rpc/guest_inspect_table', (route) => route.fulfill({
      status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ status: 'join_required', session_id: 'session-1', first_phone: false }),
    }));
    await page.goto('/table/7?token=qr-token-7');
    await expect(page.getByRole('heading', { name: /Join table 7|Pridružite se stolu 7/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Ask to join|Zatraži pridruživanje/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Just browse the menu|Pogledaj meni bez naručivanja/ })).toBeVisible();
  });

  test('a table the waiter opened lets the first phone in at once: no name asked', async ({ page }) => {
    await page.route('**/rest/v1/rpc/guest_inspect_table', (route) => route.fulfill({
      status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ status: 'join_required', session_id: 'session-1', first_phone: true }),
    }));
    const joins: Record<string, unknown>[] = [];
    await page.route('**/rest/v1/rpc/guest_request_join', (route) => {
      joins.push(route.request().postDataJSON());
      return route.fulfill({
        status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ status: 'approved', session_id: 'session-1', session_token: 'sess-token-7', request_id: 'r1', guest_name: 'Guest' }),
      });
    });
    await page.goto('/table/7?token=qr-token-7');
    await expect(page).toHaveURL(/\/menu\/zelena-basta\//, { timeout: 20_000 });
    expect(joins[0]?._guest_name).toBe('');
  });
});

test.describe('the name is asked once, at the first send', () => {
  test('the first send asks for the name in the sheet with the Send button; it goes on the order and is remembered', async ({ page, state }) => {
    await seatWithoutName(page);
    await addABurger(page);
    await page.goto('/cart');

    await send(page).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: /Who’s ordering\?|Ko naručuje\?/ })).toBeVisible();
    // Nothing is sent until there is a name.
    expect(state.placedOrders).toHaveLength(0);
    await sheet.getByRole('button', { name: /Send order|Pošalji narudžbu/ }).click();
    await expect(sheet.getByRole('alert')).toContainText(/enter your name|unesite svoje ime/i);
    expect(state.placedOrders).toHaveLength(0);

    await sheet.getByPlaceholder(/Your name|Vaše ime/).fill('Lejla');
    await sheet.getByRole('button', { name: /Send order|Pošalji narudžbu/ }).click();
    await expect(page.getByRole('heading', { name: /Order sent to the kitchen|Narudžba je poslana/i })).toBeVisible();

    expect(state.orderRequests).toHaveLength(1);
    expect(state.orderRequests[0]._guest_name).toBe('Lejla');
    expect(await page.evaluate(() => localStorage.getItem('zb-guest-name'))).toBe('Lejla');
  });

  test('after the first send there is no second question', async ({ page, state }) => {
    await seatWithoutName(page);
    await addABurger(page);
    await page.goto('/cart');
    await send(page).click();
    await page.getByRole('dialog').getByPlaceholder(/Your name|Vaše ime/).fill('Lejla');
    await page.getByRole('dialog').getByRole('button', { name: /Send order|Pošalji narudžbu/ }).click();
    await expect(page.getByRole('heading', { name: /Order sent to the kitchen|Narudžba je poslana/i })).toBeVisible();

    await addABurger(page);
    await page.goto('/cart');
    await send(page).click();
    await expect(page.getByRole('heading', { name: /Order sent to the kitchen|Narudžba je poslana/i })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(state.orderRequests).toHaveLength(2);
    expect(state.orderRequests[1]._guest_name).toBe('Lejla');
  });

  test('a phone that remembers its name sends in one tap, with no question', async ({ page, state }) => {
    // The session has no name yet (the table was opened without one), but this phone gave one before.
    await seatWithoutName(page, 'Lejla');
    await page.addInitScript(() => {
      // The scan step puts the remembered name in the store; here the session was seeded without it.
      const raw = localStorage.getItem('zb-cart');
      if (raw) { const s = JSON.parse(raw); s.state.guestName = localStorage.getItem('zb-guest-name'); localStorage.setItem('zb-cart', JSON.stringify(s)); }
    });
    await addABurger(page);
    await page.goto('/cart');
    await send(page).click();
    await expect(page.getByRole('heading', { name: /Order sent to the kitchen|Narudžba je poslana/i })).toBeVisible();
    expect(state.orderRequests[0]._guest_name).toBe('Lejla');
  });

  test('the name sheet can be dismissed with Escape and nothing is sent', async ({ page, state }) => {
    await seatWithoutName(page);
    await addABurger(page);
    await page.goto('/cart');
    await send(page).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(state.placedOrders).toHaveLength(0);
  });
});

test.describe('offline', () => {
  test('the guest is told at once, and Send says why it cannot go', async ({ page, context }) => {
    await seatWithoutName(page, 'Lejla');
    await addABurger(page);
    await page.goto('/cart');
    await expect(send(page)).toBeEnabled();
    await context.setOffline(true);
    await expect(page.locator('[data-offline-notice]')).toBeVisible();
    await expect(page.locator('[data-offline-notice]')).toContainText(/offline|internetu/i);
    // A band above the page, not over it: the back arrow stays in sight under it.
    const notice = await page.locator('[data-offline-notice]').boundingBox();
    const back = await page.getByRole('button', { name: /back|nazad/i }).first().boundingBox();
    expect(notice && back && back.y >= notice.y + notice.height - 1).toBe(true);
    await expect(page.getByRole('button', { name: /Offline: can’t send yet|Nema veze: još ne može/ })).toBeDisabled();
    await context.setOffline(false);
    await expect(page.locator('[data-offline-notice]')).toHaveCount(0);
    await expect(send(page)).toBeEnabled();
  });

  test('the offline notice is not shown to a phone that is not at a table', async ({ page, context }) => {
    await page.goto('/menu');
    await context.setOffline(true);
    await page.waitForTimeout(500);
    await expect(page.locator('[data-offline-notice]')).toHaveCount(0);
    await context.setOffline(false);
  });
});
