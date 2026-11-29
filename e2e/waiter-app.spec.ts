import { test, expect } from './staff-fixtures';
import type { Page } from '@playwright/test';
import apps from '../restaurants/active/apps';
import { HAS_APP_PAGES } from '../src/lib/waiter-app';

/**
 * The Android waiter app (android/README.md) is the waiter screen and nothing
 * else: a waiter signs in, works the shift and signs out. The kitchen app is
 * the kitchen screen and nothing else. Chrome tells the page which app opened
 * it (the referrer "android-app://<package>/"), and inside an app the screens
 * drop what leads away from its one screen. In a browser nothing changes.
 *
 * The apps are a pack's (restaurants/<id>/apps.ts). A pack with none, as the
 * fixture pack, has no app to be opened by: the tests inside an app are
 * skipped and only the browser's are run. The pages a tablet gets the apps
 * from are a pack's own hosting files, not the app's, and are not tested here.
 */
const WAITER_APP = apps.staffApps.find((app) => app.kind === 'waiter')?.packageName;
const KITCHEN_APP = apps.staffApps.find((app) => app.kind === 'kitchen')?.packageName;

/**
 * What Chrome gives the first page the app opens (read on an Android 16 emulator, with the app
 * installed). A test browser will not send a referrer of that kind itself, so the page is told.
 */
const openedBy = (page: Page, packageName: string | undefined) => page.addInitScript((id) => {
  Object.defineProperty(document, 'referrer', { get: () => `android-app://${id}/` });
}, packageName ?? '');
const openedByTheApp = (page: Page) => openedBy(page, WAITER_APP);
const openedByTheKitchenApp = (page: Page) => openedBy(page, KITCHEN_APP);

async function asMarko(page: Page) {
  await page.route('**/rest/v1/waiters**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(route.request().url().includes('user_id=eq')
      ? { id: 'waiter-1', user_id: 'staff-user-1', display_name: 'Marko', is_active: true }
      : [{ id: 'waiter-1', user_id: 'staff-user-1', display_name: 'Marko', is_active: true }]),
  }));
}

test.describe('inside the Android app', () => {
  test.skip(!WAITER_APP, 'the pack has no Android waiter app (restaurants/<id>/apps.ts)');

  test('the waiter screen has no way to the floor monitor, and keeps sound and Sign out', async ({ page }) => {
    await asMarko(page);
    await openedByTheApp(page);
    await page.goto('/waiter');
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Floor monitor' })).toHaveCount(0);
    // Kept for the rest of the visit, whose later pages have an ordinary referrer.
    expect(await page.evaluate(() => sessionStorage.getItem('waiter-app'))).toBe('1');
  });

  test('the sign-in is for waiters: no manager link, no link to get the app it is already in', async ({ page, context }) => {
    await context.clearCookies();
    await page.addInitScript(() => { try { localStorage.clear(); } catch { /* fresh anyway */ } });
    await openedByTheApp(page);
    await page.goto('/waiter/login');
    await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Admin login' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Get the waiter app' })).toHaveCount(0);
  });
});

test.describe('inside the Android kitchen app', () => {
  test.skip(!KITCHEN_APP, 'the pack has no Android kitchen app (restaurants/<id>/apps.ts)');

  test("every sign-in is the kitchen's: no manager link, no link to an app", async ({ page, context }) => {
    await context.clearCookies();
    await page.addInitScript(() => { try { localStorage.clear(); } catch { /* fresh anyway */ } });
    await openedByTheKitchenApp(page);
    // Even the waiters' address: the app is the kitchen screen only.
    await page.goto('/waiter/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Kitchen Sign In' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Admin login' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Get the kitchen app' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Get the waiter app' })).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem('kitchen-app'))).toBe('1');
    expect(await page.evaluate(() => sessionStorage.getItem('waiter-app'))).toBeNull();
  });
});

test.describe('in a browser', () => {
  // A pack that ships staff apps (HAS_APP_PAGES: src/lib/waiter-app.ts) offers them here.
  test('the waiter screen and its sign-in are as they were, with a way to the app', async ({ page }) => {
    test.skip(!HAS_APP_PAGES, 'the pack ships no staff apps (restaurants/<id>/apps.ts)');
    await asMarko(page);
    await page.goto('/waiter');
    await expect(page.getByRole('link', { name: 'Floor monitor' })).toBeVisible();

    await page.goto('/waiter/login');
    await expect(page.getByRole('button', { name: 'Admin login' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get the waiter app' })).toHaveAttribute('href', '/waiter-app/');
  });

  test("the kitchen's sign-in offers the kitchen app", async ({ page, context }) => {
    test.skip(!HAS_APP_PAGES, 'the pack ships no staff apps (restaurants/<id>/apps.ts)');
    await context.clearCookies();
    await page.addInitScript(() => { try { localStorage.clear(); } catch { /* fresh anyway */ } });
    await page.goto('/waiter/login?to=kitchen');
    await expect(page.getByRole('heading', { level: 1, name: 'Kitchen Sign In' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Admin login' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get the kitchen app' })).toHaveAttribute('href', '/kitchen-app/');
    await expect(page.getByRole('link', { name: 'Get the waiter app' })).toHaveCount(0);
  });

  // A pack without staff apps (the fixture pack) has no app pages, so its sign-ins link to none.
  test('a pack without staff apps offers no app on its sign-ins', async ({ page, context }) => {
    test.skip(HAS_APP_PAGES, 'the pack ships staff apps: the links are tested above');
    await page.goto('/waiter/login');
    await expect(page.getByRole('button', { name: 'Admin login' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Get the (waiter|kitchen) app/ })).toHaveCount(0);

    await context.clearCookies();
    await page.addInitScript(() => { try { localStorage.clear(); } catch { /* fresh anyway */ } });
    await page.goto('/waiter/login?to=kitchen');
    await expect(page.getByRole('heading', { level: 1, name: 'Kitchen Sign In' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Get the (waiter|kitchen) app/ })).toHaveCount(0);
  });
});
