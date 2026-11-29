import { test, expect } from './staff-fixtures';
import type { Locator, Page, Route } from '@playwright/test';

/**
 * Whose admin is this? The owner, Zelena Bašta's admin, Stari Mlin's admin.
 *
 * The owner (an admin of no one restaurant) opens on both restaurants at
 * once, switches between them, and runs the team. A restaurant's admin sees
 * their restaurant's name and nothing of the other's: no switch, no
 * Overview, no Team, and those addresses send them to their dashboard.
 * Every admin page in the navigation is opened as each of them, with its
 * main dialog or action, and must not throw.
 *
 * The navigation is five areas (Home, Service, Menu, Reports, Setup); the
 * pages of an area are tabs at the top of the content. On a laptop the areas
 * are the sidebar; on a phone the bottom bar, with Setup behind More
 * (src/components/admin/nav/admin-nav.ts).
 */

const ZELENA_BASTA = { slug: 'zelena-basta', name: 'Zelena Bašta', id: 'a5000000-0000-4000-8000-000000000001' };
const STARI_MLIN = { slug: 'stari-mlin', name: 'Stari Mlin', id: 'a5000000-0000-4000-8000-000000000002' };
type Venue = typeof ZELENA_BASTA;

const OWNER_ROLES = [{ user_id: 'staff-user-1', role: 'admin', venue_id: null }];
const adminOf = (v: Venue) => [{ user_id: 'staff-user-1', role: 'admin', venue_id: v.id }];
/** One person who runs both restaurants (20261106120000_admin_of_both_restaurants.sql). */
const ADMIN_OF_BOTH = [...adminOf(ZELENA_BASTA), ...adminOf(STARI_MLIN)];

/** A test value for the Team form; it exists only in this file and the stub. */
const INITIAL_PASSWORD = 'e2e-initial-pass-1';
/** A test value for Change password, likewise. */
const CHANGED_PASSWORD = 'a-new-e2e-pass-2';

const json = (route: Route, body: unknown, status = 200) => route.fulfill({
  status,
  contentType: 'application/json',
  headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' },
  body: JSON.stringify(body),
});

const today = new Date().toISOString().slice(0, 10);
const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);

/** One restaurant's row of owner_overview(), shaped as 20261031110000_owner_overview.sql returns it. */
const overviewRow = (v: Venue, over: Record<string, unknown> = {}) => ({
  venue_id: v.id, slug: v.slug, name: v.name, is_live: true, day: today,
  sales: { gross: 0, net: 0, orders: 0, average_order: 0, paid: 0, open: 0, cancelled: 0, stuck_payments: 0 },
  last_week: { day: weekAgo, gross: 0, orders: 0, gross_by_now: 0, orders_by_now: 0 },
  seated: { tables_now: 0, covers_now: null, sittings_today: 0, covers_today: 0 },
  kitchen: { new: 0, accepted: 0, preparing: 0, ready: 0, held: 0, oldest_wait_minutes: null },
  floor: { calls: 0, oldest_call_minutes: null, bills: 0, oldest_bill_minutes: null },
  rating: { average: null, count: 0 },
  top_dish: null,
  printers: { total: 1, enabled: 1, online: 1, down: [], waiting: 0 },
  stale_orders: 0,
  ...over,
});

/** Two different evenings: a guest waiting at Zelena Bašta, a printer down at Stari Mlin. */
const OVERVIEW = [
  overviewRow(ZELENA_BASTA, {
    sales: { gross: 412.5, net: 400, orders: 23, average_order: 17.93, paid: 18, open: 4, cancelled: 1, stuck_payments: 0 },
    last_week: { day: weekAgo, gross: 520, orders: 30, gross_by_now: 375, orders_by_now: 21 },
    seated: { tables_now: 9, covers_now: 21, sittings_today: 31, covers_today: 60 },
    kitchen: { new: 2, accepted: 1, preparing: 3, ready: 1, held: 0, oldest_wait_minutes: 14 },
    floor: { calls: 1, oldest_call_minutes: 4, bills: 2, oldest_bill_minutes: 3 },
    rating: { average: 4.6, count: 5 },
    top_dish: { item_id: 'item-burger', name: 'Garden Burger', units: 14, revenue: 252 },
  }),
  overviewRow(STARI_MLIN, {
    sales: { gross: 188, net: 180, orders: 9, average_order: 20.89, paid: 6, open: 3, cancelled: 0, stuck_payments: 0 },
    last_week: { day: weekAgo, gross: 300, orders: 12, gross_by_now: 210, orders_by_now: 10 },
    seated: { tables_now: 4, covers_now: null, sittings_today: 8, covers_today: 0 },
    kitchen: { new: 0, accepted: 0, preparing: 2, ready: 0, held: 0, oldest_wait_minutes: 26 },
    rating: { average: 4.0, count: 2 },
    top_dish: { item_id: 'item-pizza', name: 'Pizza Margherita', units: 6, revenue: 84 },
    printers: { total: 1, enabled: 1, online: 0, down: ['Cucina'], waiting: 3 },
  }),
];

interface TeamStub {
  accounts: Record<string, unknown>[];
  calls: Record<string, unknown>[];
}

/** What the owner-only parts answer, and a record of who asked. */
async function stubOwnerParts(page: Page) {
  const overviewCalls: number[] = [];
  await page.route('**/rest/v1/rpc/owner_overview', (route) => {
    overviewCalls.push(Date.now());
    return json(route, OVERVIEW);
  });
  // Admin → Performance reads this on load; the default stub's null is not a report.
  await page.route('**/rest/v1/rpc/staff_performance', (route) => json(route, {
    from: weekAgo, to: today, today, waiters: [], unassigned: { orders: 0, net_sales: 0 }, low_ratings: [],
  }));

  const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60_000).toISOString();
  const team: TeamStub = {
    calls: [],
    accounts: [
      { user_id: 'staff-user-1', email: 'kitchen@zelenabasta.test', username: null, display_name: null, kind: 'owner', venue: null, you: true, last_sign_in_at: daysAgo(0) },
      { user_id: 'u-partner', email: 'partner@zelenabasta.test', username: null, display_name: null, kind: 'owner', venue: null, you: false, last_sign_in_at: daysAgo(30) },
      { user_id: 'u-ana', email: 'ana@zelenabasta.test', username: null, display_name: null, kind: 'admin', venue: 'zelena-basta', you: false, last_sign_in_at: daysAgo(2) },
      { user_id: 'u-amar', email: null, username: 'amar', display_name: 'Amar', kind: 'waiter', venue: 'zelena-basta', you: false, last_sign_in_at: null },
      { user_id: 'u-kitchen', email: 'kitchen-screen@zelenabasta.test', username: null, display_name: null, kind: 'kitchen', venue: 'zelena-basta', you: false, last_sign_in_at: daysAgo(1) },
      { user_id: 'u-giulia', email: null, username: 'giulia', display_name: 'Giulia', kind: 'waiter', venue: 'stari-mlin', you: false, last_sign_in_at: daysAgo(3) },
      // A revoked admin: the sign-in stayed, with no role.
      { user_id: 'u-old', email: 'old-admin@zelenabasta.test', username: null, display_name: null, kind: 'none', venue: null, you: false, last_sign_in_at: daysAgo(90) },
    ],
  };
  const known = new Set(['ana@zelenabasta.test', 'kitchen@zelenabasta.test', 'kitchen-screen@zelenabasta.test', 'existing@starimlin.test']);
  await page.route('**/functions/v1/manage-admins', (route) => {
    if (route.request().method() === 'OPTIONS') return json(route, {}, 204);
    const body = route.request().postDataJSON() ?? {};
    team.calls.push(body);
    if (body.action === 'list') {
      return json(route, { venues: [ZELENA_BASTA, STARI_MLIN].map(({ slug, name }) => ({ slug, name })), accounts: team.accounts });
    }
    if (body.action === 'appoint') {
      const email = String(body.email);
      if (!known.has(email) && !body.password) {
        return json(route, { error: `No account uses ${email} yet. Type an initial password (10+ characters) to create it`, code: 'needs_password' }, 400);
      }
      // One restaurant (`venue`), or both (`venues`): a row under each they do not run yet.
      for (const venue of body.venues ?? [body.venue]) {
        if (team.accounts.some((a) => a.email === email && a.kind === 'admin' && a.venue === venue)) continue;
        team.accounts.push({ user_id: `u-${email}`, email, username: null, display_name: null, kind: 'admin', venue, you: false });
      }
      return json(route, { ok: true, created: !known.has(email) });
    }
    if (body.action === 'revoke') {
      team.accounts = team.accounts.filter((a) => !(a.user_id === body.user_id && a.kind === 'admin' && a.venue === body.venue));
      return json(route, { ok: true });
    }
    if (body.action === 'reset_password') {
      if (String(body.password ?? '').length < 10) return json(route, { error: 'The new password needs at least 10 characters', code: 'weak_password' }, 400);
      return json(route, { ok: true, reset: true });
    }
    if (body.action === 'remove') {
      if (body.user_id === 'staff-user-1') return json(route, { error: 'You cannot remove your own account' }, 403);
      team.accounts = team.accounts.filter((a) => a.user_id !== body.user_id);
      return json(route, { ok: true, removed: true });
    }
    return json(route, { error: 'Unknown action' }, 400);
  });
  return { overviewCalls, team };
}

/**
 * Uncaught errors: a page that opens must raise none. A request the browser
 * cut short because the test moved on to the next page is not the page
 * failing (WebKit words it as an access-control failure).
 */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    if (/due to access control checks|^Load failed$|^Failed to fetch$/.test(e.message)) return;
    errors.push(e.message);
  });
  return errors;
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 1024;

/**
 * All of it inside the screen's width, once any opening animation settles;
 * a dialog also as far from the left edge as from the right.
 */
async function onScreen(page: Page, target: Locator, what: string, { centred = false } = {}) {
  const width = page.viewportSize()!.width;
  const box = async () => {
    const b = await target.boundingBox();
    return b ? { left: Math.round(b.x), right: Math.round(width - b.x - b.width) } : null;
  };
  // 'fits', or the last margins seen, so a failure says by how much.
  await expect.poll(async () => {
    const b = await box();
    const fits = !!b && b.left >= 0 && b.right >= 0 && (!centred || Math.abs(b.left - b.right) <= 2);
    return fits ? 'fits' : `margins ${JSON.stringify(b)}`;
  }, { message: what }).toBe('fits');
}

/** "More", on a phone: Setup's pages, the other screens, the restaurant switch and the account. A laptop has them in the sidebar. */
async function openMore(page: Page) {
  if (!isPhone(page)) return;
  await quickTabs(page).getByRole('button', { name: 'More' }).click();
  await expect(moreSheet(page)).toBeVisible();
}

/**
 * A toast sits over a phone's top bar for a few seconds, and stays while the
 * pointer rests on it; move away and let it go before the next tap.
 */
async function toastSeen(page: Page, text: string) {
  await expect(page.getByText(text)).toBeVisible();
  await page.mouse.move(0, (page.viewportSize()?.height ?? 800) - 1);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 15_000 });
}

/**
 * Escape until it has gone. A dialog only listens for Escape a frame after it
 * opens, and a test presses sooner than a person can.
 */
async function escape(page: Page, gone: Locator) {
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(gone).toHaveCount(0, { timeout: 1_000 });
  }).toPass();
}

/** The areas: the sidebar on a laptop, the bottom bar on a phone. */
const adminMenu = (page: Page) => page.getByRole('navigation', { name: 'Admin menu' });
const quickTabs = (page: Page) => page.getByRole('navigation', { name: 'Admin quick navigation' });
const moreSheet = (page: Page) => page.getByRole('dialog', { name: 'More' });
/** The pages of the area that is open, across the top of the content. */
const areaTabs = (page: Page) => page.getByTestId('admin-area-tabs');
const restaurantSwitch = (page: Page) => page.getByRole('group', { name: 'Restaurant', exact: true });
/** The restaurant's name in the admin's frame: the sidebar on a laptop, the top bar on a phone. */
const venueShown = (page: Page) => page.getByTestId(isPhone(page) ? 'admin-top-venue' : 'admin-venue');

type Area = 'Home' | 'Service' | 'Menu' | 'Reports' | 'Setup';

/** Opens a page the way a manager does: its area, then its tab. */
async function go(page: Page, label: string) {
  const target = [...PAGES, ...OWNER_PAGES].find((p) => p.label === label);
  if (!target?.area) throw new Error(`"${label}" is not a page of the admin navigation`);
  const tab = (within: Locator) => within.getByRole('link', { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\d+ waiting| |$)`) }).first();
  if (isPhone(page) && target.area === 'Setup') {
    await openMore(page);
    await tab(moreSheet(page)).click();
    await expect(moreSheet(page)).toHaveCount(0);
    return;
  }
  const area = (isPhone(page) ? quickTabs(page) : adminMenu(page)).getByRole('link', { name: new RegExp(`^${target.area}`) });
  await area.click();
  await expect(area).toHaveAttribute('aria-current', 'location');
  // An area with one page for this account (Home, for a restaurant's own admin) has no tabs: the area is the page.
  if (await areaTabs(page).count()) await tab(areaTabs(page)).click();
}

interface AdminPage {
  label: string;
  /** Its area in the navigation; none for the two other screens, which are not admin pages. */
  area?: Area;
  path: string;
  heading: string | RegExp;
  /** The page's main dialog or action, done and undone without writing anything. */
  act?: (page: Page) => Promise<void>;
}

/** Every page in the admin navigation, in its order. */
const PAGES: AdminPage[] = [
  {
    label: 'Dashboard', area: 'Home', path: '/admin', heading: 'Dashboard',
    act: async (page) => {
      await page.getByRole('button', { name: 'Dismiss setup guide' }).click();
      await expect(page.getByText('Get your restaurant ready')).toHaveCount(0);
    },
  },
  {
    label: 'Tonight’s waiters', area: 'Service', path: '/admin/tonight', heading: 'Tonight’s waiters',
    act: async (page) => {
      await page.getByRole('button', { name: /Terrace/ }).first().click();
      await expect(page.getByRole('dialog', { name: 'Terrace' })).toBeVisible();
      await escape(page, page.getByRole('dialog'));
    },
  },
  {
    label: 'Orders', area: 'Service', path: '/admin/orders', heading: 'Orders',
    act: async (page) => {
      await page.getByRole('button', { name: 'Cancel order 047' }).click();
      await expect(page.getByRole('dialog', { name: /Cancel order #047/ })).toBeVisible();
      await page.getByRole('button', { name: 'Keep order' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    },
  },
  {
    label: 'Tables', area: 'Setup', path: '/admin/tables', heading: 'Tables',
    act: async (page) => {
      await page.getByRole('button', { name: 'Generate tables' }).click();
      await toastSeen(page, 'Enter a number between 1 and 100');
    },
  },
  { label: 'Floor monitor', path: '/waiter/monitor', heading: '' },
  { label: 'Kitchen display', path: '/kitchen', heading: '' },
  {
    label: 'Dishes', area: 'Menu', path: '/admin/menu', heading: 'Dishes',
    act: async (page) => {
      // Behind the page's "More": the tools used a few times a year.
      await page.getByRole('button', { name: 'Menu tools' }).click();
      await page.getByRole('menuitem', { name: /Re-translate everything/ }).click();
      await expect(page.getByRole('alertdialog', { name: 'Re-translate the whole menu?' })).toBeVisible();
      await page.getByRole('button', { name: 'Keep my translations' }).click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
    },
  },
  {
    label: 'Promotions', area: 'Menu', path: '/admin/promotions', heading: 'Promotions',
    act: async (page) => { await page.getByLabel('Find a dish').fill('pizza'); },
  },
  {
    label: 'Floor sections', area: 'Setup', path: '/admin/sections', heading: 'Floor sections',
    act: async (page) => {
      await page.getByRole('button', { name: 'Delete section Terrace' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('button', { name: 'Cancel' }).click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
    },
  },
  {
    label: 'Waiters', area: 'Setup', path: '/admin/waiters', heading: 'Waiters',
    act: async (page) => {
      // Nothing typed: said next to each field, nothing sent.
      await page.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(page.getByText('Type their name, as the team calls them.')).toBeVisible();
      await expect(page.getByText('Type one of at least 10 characters, or Generate.')).toBeVisible();
      await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
    },
  },
  {
    label: 'QR codes', area: 'Setup', path: '/admin/qr-codes', heading: 'QR codes',
    act: async (page) => {
      await page.getByRole('button', { name: 'A4 Sheet' }).click();
      await expect(page.getByText('No tables created yet.')).toBeVisible();
    },
  },
  {
    label: 'Printing', area: 'Setup', path: '/admin/printing', heading: 'Printing',
    act: async (page) => {
      const bar = page.getByRole('group', { name: 'Preview station' }).getByRole('button', { name: 'Bar' });
      await bar.click();
      await expect(bar).toHaveAttribute('aria-pressed', 'true');
    },
  },
  {
    label: 'Ordering & service', area: 'Setup', path: '/admin/service', heading: 'Ordering & service',
    act: async (page) => {
      await page.getByRole('switch', { name: 'Accept orders from guests' }).click();
      await expect(page.getByRole('alertdialog', { name: 'Stop accepting orders?' })).toBeVisible();
      await page.getByRole('button', { name: 'Keep taking orders' }).click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
    },
  },
  { label: 'What the app earned', area: 'Reports', path: '/admin/impact', heading: 'What the app earned' },
  { label: 'Daily report', area: 'Reports', path: '/admin/reports', heading: 'Daily report' },
  {
    label: 'Performance', area: 'Reports', path: '/admin/performance', heading: 'Performance',
    act: async (page) => { await expect(page.getByLabel('From', { exact: true })).toHaveValue(weekAgo); },
  },
  { label: 'Menu intelligence', area: 'Menu', path: '/admin/menu-intelligence', heading: 'Menu intelligence' },
  { label: 'Analytics', area: 'Reports', path: '/admin/analytics', heading: /^Analytics/ },
  {
    label: 'Audit log', area: 'Reports', path: '/admin/audit', heading: 'Audit log',
    act: async (page) => {
      const money = page.getByRole('button', { name: 'Money' });
      await money.click();
      await expect(money).toHaveAttribute('aria-pressed', 'true');
    },
  },
];

/** The owner's own pages; `go` finds them here. */
const OWNER_PAGES: AdminPage[] = [
  { label: 'Both restaurants', area: 'Home', path: '/admin/overview', heading: 'Both restaurants' },
  { label: 'Team', area: 'Setup', path: '/admin/team', heading: 'Team' },
];

/** The link to one of the two other screens: in the sidebar on a laptop, in More on a phone. */
async function launcher(page: Page, label: string) {
  await openMore(page);
  return (isPhone(page) ? moreSheet(page) : page.locator('aside')).getByRole('link', { name: new RegExp(`^${label}`) });
}

/** The two staff screens in the admin's navigation, which have no admin chrome of their own. */
async function staffScreen(page: Page, p: AdminPage, venue: Venue) {
  if (p.path === '/waiter/monitor') {
    await expect(page.getByRole('heading', { level: 1, name: `${venue.name} · Floor` })).toBeVisible();
    await page.getByRole('button', { name: /All Tables/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'All tables' })).toBeVisible();
  } else {
    await expect(page.getByRole('heading', { level: 1, name: /Kitchen & Bar/ })).toContainText(venue.name);
  }
}

/**
 * Open every page in the navigation, as this account looking at this
 * restaurant: its heading, its main dialog or action, the restaurant's name
 * on the page, and nothing thrown.
 */
async function walkEveryPage(page: Page, venue: Venue, other: Venue, { owner }: { owner: boolean }) {
  for (const p of PAGES) {
    if (p.path === '/waiter/monitor' || p.path === '/kitchen') {
      // Not an admin page: in a browser it opens in a tab of its own, so the admin stays where it was.
      const link = await launcher(page, p.label);
      await expect(link).toHaveAttribute('href', p.path);
      await expect(link).toHaveAttribute('target', '_blank');
      // The same screen, opened here: this account, this restaurant.
      await page.goto(p.path);
      await staffScreen(page, p, venue);
      await page.goto('/admin/orders');
      continue;
    }
    await go(page, p.label);
    await expect(page).toHaveURL(new RegExp(`${p.path}$`));
    await expect(page.getByRole('heading', { level: 1, name: p.heading, exact: typeof p.heading === 'string' })).toBeVisible();
    // The restaurant's name, wherever the admin names it.
    await expect(page).toHaveTitle(`${p.label} · ${venue.name} admin`);
    await expect(venueShown(page)).toHaveText(venue.name);
    // The page's own tab is the lit one, wherever its area has tabs.
    if (await areaTabs(page).count()) await expect(areaTabs(page).locator('[aria-current="page"]')).toContainText(p.label);
    if (!owner) await expect(page.locator('aside')).not.toContainText(other.name);
    await p.act?.(page);
  }
}

test.describe('the owner', () => {
  test.beforeEach(({ staff }) => { staff.roles = OWNER_ROLES; });

  test('opens on both restaurants, each with what needs attention', async ({ page }) => {
    const errors = watchErrors(page);
    const { overviewCalls } = await stubOwnerParts(page);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/overview$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Both restaurants' })).toBeVisible();
    await expect(page).toHaveTitle('Both restaurants · Zelena Bašta & Stari Mlin');

    const zelenaBasta = page.getByRole('region', { name: 'Zelena Bašta', exact: true });
    const stariMlin = page.getByRole('region', { name: 'Stari Mlin', exact: true });
    await expect(zelenaBasta).toBeVisible();
    await expect(stariMlin).toBeVisible();
    await expect(zelenaBasta.getByText('412.50 KM')).toBeVisible();
    await expect(zelenaBasta.getByText(/\+10% vs 375\.00 KM by this time last \w+day/)).toBeVisible();
    await expect(zelenaBasta.getByText('18 paid · 4 open · 1 cancelled')).toBeVisible();
    await expect(zelenaBasta.getByText('Garden Burger')).toBeVisible();
    await expect(zelenaBasta.getByText('1 guest call waiting · 4 min')).toBeVisible();
    await expect(stariMlin.getByText('188.00 KM')).toBeVisible();
    await expect(stariMlin.getByText('Pizza Margherita')).toBeVisible();
    await expect(stariMlin.getByText('Printer down: Cucina')).toBeVisible();
    await expect(stariMlin.getByText('An order has waited 26 min')).toBeVisible();
    // Nothing of one restaurant in the other's card.
    await expect(zelenaBasta).not.toContainText('Pizza Margherita');
    await expect(zelenaBasta).not.toContainText('Cucina');
    await expect(stariMlin).not.toContainText('Garden Burger');
    await expect(stariMlin).not.toContainText('guest call');

    // Side by side on a laptop, one above the other on a phone.
    // (Once the cards have finished arriving: they rise into place one after the other.)
    await expect.poll(async () => {
      const [a, b] = [await zelenaBasta.boundingBox(), await stariMlin.boundingBox()];
      return isPhone(page) ? b!.y > a!.y + a!.height - 1 : Math.abs(b!.y - a!.y) < 2;
    }).toBe(true);

    // In the navigation for the owner: Home has a second page, Both restaurants, and Setup has Team.
    await expect(areaTabs(page).getByRole('link', { name: 'Both restaurants', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(areaTabs(page).getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
    await go(page, 'Team');
    await expect(page).toHaveURL(/\/admin\/team$/);

    expect(overviewCalls.length).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('keeps itself up to date, every 30 seconds', async ({ page }) => {
    const { overviewCalls } = await stubOwnerParts(page);
    await page.clock.install();
    await page.goto('/admin/overview');
    await expect(page.getByRole('region', { name: 'Zelena Bašta', exact: true })).toBeVisible();
    const first = overviewCalls.length;
    await page.clock.fastForward('00:31');
    await expect.poll(() => overviewCalls.length).toBeGreaterThan(first);
  });

  test('"Open Stari Mlin admin" goes to its dashboard, and the switch goes both ways', async ({ page }) => {
    const errors = watchErrors(page);
    await stubOwnerParts(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Open Stari Mlin admin' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page).toHaveTitle('Dashboard · Stari Mlin admin');
    await expect(venueShown(page)).toHaveText('Stari Mlin');
    expect(await page.evaluate(() => localStorage.getItem('zb.staff-venue'))).toBe('stari-mlin');

    // The setup guide is put away for Stari Mlin only.
    await page.getByRole('button', { name: 'Dismiss setup guide' }).click();
    await expect(page.getByText('Get your restaurant ready')).toHaveCount(0);

    await openMore(page);
    await expect(restaurantSwitch(page).getByRole('button', { name: 'Stari Mlin' })).toHaveAttribute('aria-pressed', 'true');
    await restaurantSwitch(page).getByRole('button', { name: 'Zelena Bašta' }).click();
    await expect(page).toHaveTitle('Dashboard · Zelena Bašta admin');
    await expect(venueShown(page)).toHaveText('Zelena Bašta');
    await expect(page.getByText('Get your restaurant ready')).toBeVisible();

    await openMore(page);
    await restaurantSwitch(page).getByRole('button', { name: 'Stari Mlin' }).click();
    await expect(page).toHaveTitle('Dashboard · Stari Mlin admin');
    await expect(page.getByText('Get your restaurant ready')).toHaveCount(0);

    // Back to both, and from there into Zelena Bašta.
    await go(page, 'Both restaurants');
    await expect(page.getByRole('heading', { level: 1, name: 'Both restaurants' })).toBeVisible();
    await page.getByRole('button', { name: 'Open Zelena Bašta admin' }).click();
    await expect(page).toHaveTitle('Dashboard · Zelena Bašta admin');
    expect(errors).toEqual([]);
  });

  test('with nothing picked, looks at this site\'s own restaurant', async ({ page }) => {
    await stubOwnerParts(page);
    await page.goto('/admin/orders');
    await expect(page).toHaveTitle(`Orders · ${process.env.E2E_HOME_VENUE === 'stari-mlin' ? 'Stari Mlin' : 'Zelena Bašta'} admin`);
  });

  for (const [venue, other] of [[ZELENA_BASTA, STARI_MLIN], [STARI_MLIN, ZELENA_BASTA]] as const) {
    test(`every admin page opens under ${venue.name}, with its name`, async ({ page }) => {
      test.setTimeout(150_000);
      const errors = watchErrors(page);
      await stubOwnerParts(page);
      await page.goto('/admin');
      await page.getByRole('button', { name: `Open ${venue.name} admin` }).click();
      await expect(page).toHaveTitle(`Dashboard · ${venue.name} admin`);
      await walkEveryPage(page, venue, other, { owner: true });
      expect(errors).toEqual([]);
    });
  }

  test('runs the team: appoints a new admin, an existing one, and revokes one', async ({ page }) => {
    const errors = watchErrors(page);
    const { team } = await stubOwnerParts(page);
    await page.goto('/admin');
    await go(page, 'Team');
    await expect(page.getByRole('heading', { level: 1, name: 'Team' })).toBeVisible();

    const zelenaBasta = page.getByRole('region', { name: 'Zelena Bašta team' });
    const stariMlin = page.getByRole('region', { name: 'Stari Mlin team' });
    await expect(zelenaBasta.getByText('ana@zelenabasta.test')).toBeVisible();
    await expect(zelenaBasta.getByText('Amar', { exact: true })).toBeVisible();
    await expect(zelenaBasta.getByText('kitchen-screen@zelenabasta.test')).toBeVisible();
    await expect(stariMlin.getByText('Giulia', { exact: true })).toBeVisible();
    await expect(stariMlin.getByText('No admin of its own yet: you run it.')).toBeVisible();
    await expect(stariMlin).not.toContainText('ana@zelenabasta.test');

    // A new account needs the initial password the owner types.
    await page.getByLabel('Their email').fill('marco@starimlin.test');
    await page.getByRole('group', { name: 'Restaurant they will run' }).getByRole('button', { name: 'Stari Mlin' }).click();
    await page.getByRole('button', { name: 'Appoint Stari Mlin admin' }).click();
    await expect(page.getByText(/No account uses marco@starimlin\.test yet/)).toBeVisible();
    await expect(page.locator('#team-password')).toBeFocused();

    await page.locator('#team-password').fill(INITIAL_PASSWORD);
    await page.getByRole('button', { name: 'Appoint Stari Mlin admin' }).click();
    // The login card: Stari Mlin's own admin sign-in, their email, the password once.
    const card = page.getByRole('dialog', { name: 'marco@starimlin.test now runs Stari Mlin' });
    await expect(card).toBeVisible();
    await expect(card.getByRole('link', { name: /starimlin.example\/admin\/login/ })).toHaveAttribute('href', 'https://starimlin.example/admin/login');
    await expect(card.getByTestId('login-card-password')).toHaveText(INITIAL_PASSWORD);
    await expect(card.getByText(/ask them to change the password after signing in/i)).toBeVisible();
    await card.getByRole('button', { name: 'Done' }).click();
    await expect(card).toHaveCount(0);
    await expect(stariMlin.getByText('marco@starimlin.test')).toBeVisible();
    await expect(page.locator('#team-password')).toHaveValue('');
    expect(team.calls.filter((c) => c.action === 'appoint').at(-1)).toMatchObject({ email: 'marco@starimlin.test', venue: 'stari-mlin', password: INITIAL_PASSWORD });
    // The password went to the function, and nowhere on this device; once the card is closed it is not on the page either.
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).not.toContain(INITIAL_PASSWORD);
    expect(await page.content()).not.toContain(INITIAL_PASSWORD);

    // An account that exists only gets the role; no password is sent, and the card shows none.
    await page.getByLabel('Their email').fill('existing@starimlin.test');
    await page.getByRole('button', { name: 'Appoint Stari Mlin admin' }).click();
    const existing = page.getByRole('dialog', { name: 'existing@starimlin.test now runs Stari Mlin' });
    await expect(existing.getByText('Their own, unchanged')).toBeVisible();
    await existing.getByRole('button', { name: 'Done' }).click();
    expect(team.calls.filter((c) => c.action === 'appoint').at(-1)).not.toHaveProperty('password');

    // Zelena Bašta's admin stops running Zelena Bašta, and keeps the account: Remove → that role only.
    await zelenaBasta.getByRole('button', { name: 'Remove ana@zelenabasta.test' }).click();
    const removing = page.getByRole('alertdialog', { name: 'Remove ana@zelenabasta.test?' });
    await expect(removing.getByText('Zelena Bašta admin.')).toBeVisible();
    await removing.getByRole('button', { name: 'Only stop running Zelena Bašta' }).click();
    await expect(removing).toHaveCount(0);
    await expect(zelenaBasta.getByText('ana@zelenabasta.test')).toHaveCount(0);
    expect(team.calls.find((c) => c.action === 'revoke')).toEqual({ action: 'revoke', user_id: 'u-ana', venue: 'zelena-basta' });
    expect(team.calls.some((c) => c.action === 'remove')).toBe(false);

    // The owner is listed, and cannot remove themselves.
    const owner = page.getByRole('list').filter({ hasText: '(you)' });
    await expect(owner).toContainText('kitchen@zelenabasta.test');
    await expect(owner.getByRole('button', { name: 'Remove kitchen@zelenabasta.test' })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('appoints one person to run both restaurants', async ({ page }) => {
    const errors = watchErrors(page);
    const { team } = await stubOwnerParts(page);
    await page.goto('/admin');
    await go(page, 'Team');

    // ana already runs Zelena Bašta; she runs Stari Mlin too from now on.
    await page.getByLabel('Their email').fill('ana@zelenabasta.test');
    await page.getByRole('group', { name: 'Restaurant they will run' }).getByRole('button', { name: 'Both' }).click();
    await expect(page.getByText(/or starimlin.example\/admin\/login/)).toBeVisible();
    await page.getByRole('button', { name: 'Appoint Zelena Bašta & Stari Mlin admin' }).click();
    const card = page.getByRole('dialog', { name: 'ana@zelenabasta.test now runs Zelena Bašta & Stari Mlin' });
    await expect(card.getByText('Their own, unchanged')).toBeVisible();
    await card.getByRole('button', { name: 'Done' }).click();
    expect(team.calls.filter((c) => c.action === 'appoint').at(-1)).toEqual({ action: 'appoint', email: 'ana@zelenabasta.test', venues: ['zelena-basta', 'stari-mlin'] });
    await expect(page.getByRole('region', { name: 'Stari Mlin team' }).getByText('ana@zelenabasta.test')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Zelena Bašta team' }).getByText('ana@zelenabasta.test')).toBeVisible();

    // A new person for both: one account, its initial password, both restaurants.
    await page.getByLabel('Their email').fill('lejla@both.test');
    await page.locator('#team-password').fill(INITIAL_PASSWORD);
    await page.getByRole('button', { name: 'Appoint Zelena Bašta & Stari Mlin admin' }).click();
    const created = page.getByRole('dialog', { name: 'lejla@both.test now runs Zelena Bašta & Stari Mlin' });
    await expect(created.getByTestId('login-card-password')).toHaveText(INITIAL_PASSWORD);
    await created.getByRole('button', { name: 'Done' }).click();
    expect(team.calls.filter((c) => c.action === 'appoint').at(-1)).toEqual({
      action: 'appoint', email: 'lejla@both.test', venues: ['zelena-basta', 'stari-mlin'], password: INITIAL_PASSWORD,
    });
    expect(errors).toEqual([]);
  });

  test('a Team function not yet redeployed: Both says so, and appoints no one', async ({ page }) => {
    await stubOwnerParts(page);
    // Today's manage-admins reads only `venue`.
    await page.route('**/functions/v1/manage-admins', async (route) => {
      const body = route.request().postDataJSON() ?? {};
      if (body.action === 'appoint' && !body.venue) return json(route, { error: 'Choose the restaurant' }, 400);
      return route.fallback();
    });
    await page.goto('/admin');
    await go(page, 'Team');
    await page.getByLabel('Their email').fill('ana@zelenabasta.test');
    await page.getByRole('group', { name: 'Restaurant they will run' }).getByRole('button', { name: 'Both' }).click();
    await page.getByRole('button', { name: 'Appoint Zelena Bašta & Stari Mlin admin' }).click();
    await expect(page.getByText('The server cannot appoint both restaurants yet: the manage-admins function needs redeploying.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Stari Mlin team' }).getByText('ana@zelenabasta.test')).toHaveCount(0);
  });

  test('removes any account but their own: a waiter, an admin, another owner, a sign-in with no role', async ({ page }) => {
    const errors = watchErrors(page);
    const { team } = await stubOwnerParts(page);
    // One person with two roles: a waiter at Zelena Bašta who runs Stari Mlin.
    team.accounts.push(
      { user_id: 'u-dino', email: null, username: 'dino', display_name: 'Dino', kind: 'waiter', venue: 'zelena-basta', you: false, last_sign_in_at: null },
      { user_id: 'u-dino', email: 'dino@starimlin.test', username: null, display_name: null, kind: 'admin', venue: 'stari-mlin', you: false, last_sign_in_at: null },
    );
    await page.goto('/admin/team');
    const zelenaBasta = page.getByRole('region', { name: 'Zelena Bašta team' });
    const stariMlin = page.getByRole('region', { name: 'Stari Mlin team' });
    const noRole = page.getByRole('region', { name: 'Sign-ins with no role' });

    // Each row says who they sign in as and when they last did.
    await expect(zelenaBasta.getByText('@amar · never signed in')).toBeVisible();
    await expect(zelenaBasta.getByText('signed in 2 days ago')).toBeVisible();
    await expect(noRole.getByText('old-admin@zelenabasta.test')).toBeVisible();
    await expect(page.getByText(/Passwords can't be shown/)).toBeVisible();

    // A waiter: the dialog names everything the account does; no "only stop running".
    await zelenaBasta.getByRole('button', { name: 'Remove Amar' }).click();
    let dialog = page.getByRole('alertdialog', { name: 'Remove Amar?' });
    await expect(dialog.getByText('Zelena Bašta waiter.')).toBeVisible();
    await expect(dialog.getByText(/Orders, bills and history stay/)).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Only stop running/ })).toHaveCount(0);
    // Keep them: nothing happens.
    await dialog.getByRole('button', { name: 'Keep them' }).click();
    await expect(dialog).toHaveCount(0);
    expect(team.calls.some((c) => c.action === 'remove')).toBe(false);
    await zelenaBasta.getByRole('button', { name: 'Remove Amar' }).click();
    await dialog.getByRole('button', { name: 'Remove account' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(zelenaBasta.getByText('Amar', { exact: true })).toHaveCount(0);
    expect(team.calls.filter((c) => c.action === 'remove').at(-1)).toEqual({ action: 'remove', user_id: 'u-amar' });

    // Two roles, one account: Remove takes both, from either row.
    await zelenaBasta.getByRole('button', { name: 'Remove Dino' }).click();
    dialog = page.getByRole('alertdialog', { name: 'Remove Dino?' });
    await expect(dialog.getByText('Zelena Bašta waiter · Stari Mlin admin.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Remove account' }).click();
    await expect(zelenaBasta.getByText('Dino', { exact: true })).toHaveCount(0);
    await expect(stariMlin.getByText('dino@starimlin.test')).toHaveCount(0);

    // An admin, all the way.
    await zelenaBasta.getByRole('button', { name: 'Remove ana@zelenabasta.test' }).click();
    dialog = page.getByRole('alertdialog', { name: 'Remove ana@zelenabasta.test?' });
    await expect(dialog.getByRole('button', { name: 'Only stop running Zelena Bašta' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Remove account' }).click();
    await expect(zelenaBasta.getByText('ana@zelenabasta.test')).toHaveCount(0);
    expect(team.calls.filter((c) => c.action === 'remove').at(-1)).toEqual({ action: 'remove', user_id: 'u-ana' });

    // Another owner.
    const owners = page.getByRole('list').filter({ hasText: '(you)' });
    await owners.getByRole('button', { name: 'Remove partner@zelenabasta.test' }).click();
    dialog = page.getByRole('alertdialog', { name: 'Remove partner@zelenabasta.test?' });
    await expect(dialog.getByText('Owner of every restaurant.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Remove account' }).click();
    await expect(owners.getByText('partner@zelenabasta.test')).toHaveCount(0);

    // A sign-in with no role; the list goes once it is empty.
    await noRole.getByRole('button', { name: 'Remove old-admin@zelenabasta.test' }).click();
    dialog = page.getByRole('alertdialog', { name: 'Remove old-admin@zelenabasta.test?' });
    await expect(dialog.getByText(/No role: it signs in and opens nothing/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Remove account' }).click();
    await expect(noRole).toHaveCount(0);

    // Never their own.
    await expect(owners).toContainText('kitchen@zelenabasta.test');
    await expect(page.getByRole('button', { name: 'Remove kitchen@zelenabasta.test' })).toHaveCount(0);
    expect(team.calls.filter((c) => c.action === 'remove').map((c) => c.user_id)).toEqual(['u-amar', 'u-dino', 'u-ana', 'u-partner', 'u-old']);
    expect(errors).toEqual([]);
  });

  test('a function not yet redeployed: Remove says so, and nothing is gone', async ({ page }) => {
    const { team } = await stubOwnerParts(page);
    await page.route('**/functions/v1/manage-admins', async (route) => {
      const body = route.request().postDataJSON() ?? {};
      if (body.action !== 'remove') return route.fallback();
      return json(route, { error: 'Unknown action' }, 400);
    });
    await page.goto('/admin/team');
    const zelenaBasta = page.getByRole('region', { name: 'Zelena Bašta team' });
    await zelenaBasta.getByRole('button', { name: 'Remove Amar' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Remove Amar?' });
    await dialog.getByRole('button', { name: 'Remove account' }).click();
    await expect(page.getByText('The server cannot do this yet: the manage-admins function needs redeploying.')).toBeVisible();
    // The dialog stays, to try again later or keep them.
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep them' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(zelenaBasta.getByText('Amar', { exact: true })).toBeVisible();
    expect(team.accounts.some((a) => a.user_id === 'u-amar')).toBe(true);
  });

  test('copies every sign-in, with the address each opens, and no password', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text: string) => { (window as unknown as { __copied: string }).__copied = text; } },
      });
    });
    await stubOwnerParts(page);
    await page.goto('/admin/team');
    await expect(page.getByRole('region', { name: 'Zelena Bašta team' }).getByText('ana@zelenabasta.test')).toBeVisible();
    await page.getByRole('button', { name: 'Copy all sign-ins' }).click();
    // Seven accounts: two owners, an admin, two waiters, a kitchen screen, one with no role.
    await expect(page.getByText('Copied 7 sign-ins, without passwords')).toBeVisible();
    const copied = await page.evaluate(() => (window as unknown as { __copied?: string }).__copied ?? '');
    expect(copied).toContain('Zelena Bašta — https://zelenabasta.example');
    expect(copied).toContain('Admin: ana@zelenabasta.test · https://zelenabasta.example/admin/login');
    expect(copied).toContain('Waiter: Amar, username amar · https://zelenabasta.example/waiter/login?u=amar');
    expect(copied).toContain('Waiter: Giulia, username giulia · https://starimlin.example/waiter/login?u=giulia');
    expect(copied).toContain('Owner: kitchen@zelenabasta.test (you)');
    expect(copied).toContain('No role — signs in, opens nothing\nold-admin@zelenabasta.test');
    expect(copied).not.toMatch(/Password:/);
    expect(copied).not.toContain(INITIAL_PASSWORD);
  });

  test('on a phone, Team fits the screen: every row\'s Password and Remove, and every dialog', async ({ page }) => {
    const { team } = await stubOwnerParts(page);
    // Long names and addresses: the rows that pushed Remove off a phone.
    team.accounts.push(
      { user_id: 'u-lejla', email: null, username: 'lejla.hadzihafizbegovic', display_name: 'Lejla Hadžihafizbegović', kind: 'waiter', venue: 'stari-mlin', you: false, last_sign_in_at: null },
      { user_id: 'u-manager', email: 'restaurant.manager.starimlin@example.com', username: null, display_name: null, kind: 'admin', venue: 'stari-mlin', you: false, last_sign_in_at: null },
    );
    await page.goto('/admin/team');
    const stariMlin = page.getByRole('region', { name: 'Stari Mlin team' });
    await expect(stariMlin.getByText('Lejla Hadžihafizbegović')).toBeVisible();

    // The project's own phone (390 or 412 wide), then a small Android at 360,
    // loaded at that width as a phone would.
    const widths = isPhone(page) ? [page.viewportSize()!.width, 360] : [page.viewportSize()!.width];
    for (const width of widths) {
      if (page.viewportSize()!.width !== width) {
        await page.setViewportSize({ width, height: page.viewportSize()!.height });
        await page.reload();
        await expect(stariMlin.getByText('Lejla Hadžihafizbegović')).toBeVisible();
      }
      // Nothing scrolls sideways, and no card is wider than the screen. A
      // phone zooms out to show a page that overflows, which widens
      // innerWidth itself: so it must also still be the phone's width.
      const [scrollWidth, innerWidth] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      expect(scrollWidth, `page at ${width}px`).toBeLessThanOrEqual(innerWidth);
      expect(innerWidth, `page at ${width}px`).toBe(width);
      for (const region of ['Zelena Bašta team', 'Stari Mlin team', 'Sign-ins with no role']) {
        const box = (await page.getByRole('region', { name: region }).boundingBox())!;
        expect(box.x + box.width, `${region} at ${width}px`).toBeLessThanOrEqual(width);
      }

      const rows = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: /^Remove / }) });
      const count = await rows.count();
      expect(count).toBeGreaterThanOrEqual(8);
      for (let i = 0; i < count; i++) {
        const row = rows.nth(i);
        const remove = row.getByRole('button', { name: /^Remove / });
        const password = row.getByRole('button', { name: /^New password for / });
        const name = await remove.getAttribute('aria-label');
        await remove.scrollIntoViewIfNeeded();
        const r = (await remove.boundingBox())!;
        expect(r.x, `${name} at ${width}px`).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width, `${name} at ${width}px`).toBeLessThanOrEqual(width);
        expect(r.height, `${name} at ${width}px`).toBeGreaterThanOrEqual(40);
        // A tap lands on Remove itself, not on the button beside it.
        await remove.click({ trial: true, timeout: 3_000 });
        if (await password.count()) {
          const p = (await password.boundingBox())!;
          expect(p.x, `${name}: Password at ${width}px`).toBeGreaterThanOrEqual(0);
          expect(p.x + p.width, `${name}: Password at ${width}px`).toBeLessThanOrEqual(r.x);
          await password.click({ trial: true, timeout: 3_000 });
        }
      }

      // Every dialog Team opens: centred, all of it on screen, its X too.
      const lejla = 'Lejla Hadžihafizbegović';
      await stariMlin.getByRole('button', { name: `Remove ${lejla}` }).click();
      const removing = page.getByRole('alertdialog', { name: `Remove ${lejla}?` });
      await onScreen(page, removing, `Remove dialog at ${width}px`, { centred: true });
      await onScreen(page, removing.getByRole('button', { name: 'Remove account' }), `its Remove account at ${width}px`);
      await removing.getByRole('button', { name: 'Keep them' }).click();
      await expect(removing).toHaveCount(0);

      await stariMlin.getByRole('button', { name: `New password for ${lejla}` }).click();
      const resetForm = page.getByRole('dialog', { name: `New password for ${lejla}` });
      await onScreen(page, resetForm, `New password dialog at ${width}px`, { centred: true });
      await onScreen(page, resetForm.getByRole('button', { name: 'Close' }), `its X at ${width}px`);
      await onScreen(page, resetForm.getByRole('button', { name: 'Set new password' }), `its Set new password at ${width}px`);
      await resetForm.locator('#team-reset-password').fill('e2e-phone-pass-1');
      await resetForm.getByRole('button', { name: 'Set new password' }).click();
      // The login card, with Lejla's long waiter link.
      const resetCard = page.getByRole('dialog', { name: `New password for ${lejla}` }).filter({ has: page.getByTestId('login-card-password') });
      await onScreen(page, resetCard, `the new password's login card at ${width}px`, { centred: true });
      await onScreen(page, resetCard.getByRole('button', { name: 'Close' }), `its X at ${width}px`);
      await onScreen(page, resetCard.getByRole('button', { name: 'Done' }), `its Done at ${width}px`);
      await resetCard.getByRole('button', { name: 'Done' }).click();
      await expect(resetCard).toHaveCount(0);

      // The login card for a newly appointed admin.
      const email = `marco.${width}@starimlin.test`;
      await page.getByLabel('Their email').fill(email);
      await page.getByRole('group', { name: 'Restaurant they will run' }).getByRole('button', { name: 'Stari Mlin' }).click();
      await page.locator('#team-password').fill(INITIAL_PASSWORD);
      await page.getByRole('button', { name: 'Appoint Stari Mlin admin' }).click();
      const appointed = page.getByRole('dialog', { name: `${email} now runs Stari Mlin` });
      await onScreen(page, appointed, `the appointed admin's login card at ${width}px`, { centred: true });
      await onScreen(page, appointed.getByRole('button', { name: 'Close' }), `its X at ${width}px`);
      await onScreen(page, appointed.getByRole('button', { name: 'Done' }), `its Done at ${width}px`);
      await appointed.getByRole('button', { name: 'Done' }).click();
      await expect(appointed).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `page after the dialogs at ${width}px`).toBeLessThanOrEqual(width);
    }
  });

  test('changes their password from the admin menu', async ({ page }) => {
    const errors = watchErrors(page);
    await stubOwnerParts(page);
    const passwordWrites: unknown[] = [];
    await page.route('**/auth/v1/user**', async (route) => {
      if (route.request().method() === 'PUT') passwordWrites.push(route.request().postDataJSON());
      return route.fallback();
    });
    await page.goto('/admin/orders');
    await openMore(page);
    await page.getByRole('button', { name: 'Change password' }).click();
    const dialog = page.getByRole('dialog', { name: 'Change password' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Current password').fill(INITIAL_PASSWORD);
    await dialog.getByLabel('New password', { exact: true }).fill('short');
    await expect(dialog.getByText('At least 10 characters.', { exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Change password' })).toBeDisabled();
    await dialog.getByLabel('New password', { exact: true }).fill(CHANGED_PASSWORD);
    await dialog.getByLabel('New password again').fill(CHANGED_PASSWORD);
    await dialog.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Password changed.', { exact: false })).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(passwordWrites).toEqual([expect.objectContaining({ password: CHANGED_PASSWORD })]);
    expect(errors).toEqual([]);
  });
});

for (const [venue, other] of [[STARI_MLIN, ZELENA_BASTA], [ZELENA_BASTA, STARI_MLIN]] as const) {
  test.describe(`${venue.name}'s own admin`, () => {
    test.beforeEach(({ staff }) => { staff.roles = adminOf(venue); });

    test(`sees only ${venue.name}: no switch, no Overview, no Team`, async ({ page }) => {
      const errors = watchErrors(page);
      const { overviewCalls, team } = await stubOwnerParts(page);
      await page.goto('/admin');
      await expect(page).toHaveURL(/\/admin$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
      await expect(page).toHaveTitle(`Dashboard · ${venue.name} admin`);
      await expect(venueShown(page)).toHaveText(venue.name);
      await expect(page.locator('aside')).not.toContainText(other.name);
      // Home is one page for them, so it has no tabs; Setup has no Team; and there is no switch.
      await expect(areaTabs(page)).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Both restaurants' })).toHaveCount(0);
      await go(page, 'Tables');
      await openMore(page);
      await expect(page.getByRole('link', { name: /^Tables/ }).first()).toBeVisible();
      await expect(page.getByRole('link', { name: /^Team/ })).toHaveCount(0);
      await expect(restaurantSwitch(page)).toHaveCount(0);
      // Nor does the search offer them.
      await escape(page, moreSheet(page));
      await page.keyboard.press('Control+k');
      const search = page.getByRole('dialog', { name: 'Search the admin' });
      await search.getByRole('combobox').fill('team');
      await expect(search.getByRole('option', { name: /^Team/ })).toHaveCount(0);
      await search.getByRole('combobox').fill('both restaurants');
      await expect(search.getByRole('option', { name: /Both restaurants/ })).toHaveCount(0);
      await escape(page, search);
      await page.goto('/admin');
      // (Let it finish arriving: WebKit refuses a new address while the last one is still loading.)
      await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();

      // The owner's addresses send them to their own dashboard.
      for (const path of ['/admin/overview', '/admin/team']) {
        await page.goto(path);
        await expect(page).toHaveURL(/\/admin$/);
        await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
        await expect(page).toHaveTitle(`Dashboard · ${venue.name} admin`);
      }
      // ...without ever asking for both restaurants or the team.
      expect(overviewCalls).toEqual([]);
      expect(team.calls).toEqual([]);

      // A choice the owner left on this device does not follow them.
      await page.evaluate((slug) => localStorage.setItem('zb.staff-venue', slug), other.slug);
      await page.reload();
      await expect(page).toHaveTitle(`Dashboard · ${venue.name} admin`);
      expect(await page.evaluate(() => localStorage.getItem('zb.staff-venue'))).not.toBe(other.slug);

      // They can change their own password.
      await openMore(page);
      await page.getByRole('button', { name: 'Change password' }).click();
      await expect(page.getByRole('dialog', { name: 'Change password' })).toBeVisible();
      await page.keyboard.press('Escape');
      expect(errors).toEqual([]);
    });

    test(`every admin page opens, named ${venue.name}`, async ({ page }) => {
      test.setTimeout(150_000);
      const errors = watchErrors(page);
      await stubOwnerParts(page);
      await page.goto('/admin');
      await expect(page).toHaveTitle(`Dashboard · ${venue.name} admin`);
      await walkEveryPage(page, venue, other, { owner: false });
      expect(errors).toEqual([]);
    });
  });
}

test.describe('an admin of both restaurants', () => {
  test.beforeEach(({ staff }) => { staff.roles = ADMIN_OF_BOTH; });

  test('switches between the two, as the owner does, and still has no Overview or Team', async ({ page }) => {
    const errors = watchErrors(page);
    const { overviewCalls, team } = await stubOwnerParts(page);
    await page.goto('/admin');
    const home = process.env.E2E_HOME_VENUE === 'stari-mlin' ? STARI_MLIN : ZELENA_BASTA;
    const away = home === STARI_MLIN ? ZELENA_BASTA : STARI_MLIN;
    // Until they pick, the site's own restaurant.
    await expect(page).toHaveTitle(`Dashboard · ${home.name} admin`);

    await openMore(page);
    await expect(restaurantSwitch(page).getByRole('button', { name: home.name })).toHaveAttribute('aria-pressed', 'true');
    await restaurantSwitch(page).getByRole('button', { name: away.name }).click();
    await expect(page).toHaveTitle(`Dashboard · ${away.name} admin`);
    await expect(venueShown(page)).toHaveText(away.name);
    expect(await page.evaluate(() => localStorage.getItem('zb.staff-venue'))).toBe(away.slug);

    // The choice stays on this device, and the database is asked for that restaurant.
    const asked: (string | undefined)[] = [];
    page.on('request', (r) => { if (r.url().includes('/rest/v1/orders')) asked.push(r.headers()['x-venue']); });
    await page.reload();
    await expect(page).toHaveTitle(`Dashboard · ${away.name} admin`);
    await go(page, 'Orders');
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    expect(new Set(asked)).toEqual(new Set([away.slug]));

    // Waiters: added to the restaurant shown, with a way to the other.
    await go(page, 'Waiters');
    await expect(page.getByRole('button', { name: `Add to ${home.name} instead` })).toBeVisible();

    // Still a restaurant's admin: no Overview, no Team.
    await openMore(page);
    await expect(page.getByRole('link', { name: /^Team/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Both restaurants' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.goto('/admin/team');
    await expect(page).toHaveURL(/\/admin$/);
    expect(overviewCalls).toEqual([]);
    expect(team.calls).toEqual([]);
    expect(errors).toEqual([]);
  });
});

/*
 * Making every account a demo or a service needs, and the card that says how
 * each signs in (src/lib/staff-accounts.ts). create-waiter is a stub that
 * answers as the function does — and, for a password with no digit, as the
 * live project's Supabase Auth could, in Auth's raw words with no code, the
 * way today's deployed function passes them on.
 */
interface WaiterStub {
  rows: Record<string, unknown>[];
  calls: Record<string, unknown>[];
}

/** A test value: the Floor PIN the stub makes. */
const STUB_PIN = String(4800 + 21);

async function stubWaiters(page: Page): Promise<WaiterStub> {
  const stub: WaiterStub = {
    calls: [],
    rows: [{ id: 'w-amar', display_name: 'Amar', username: 'amar', is_active: true, has_pin: true, user_id: 'u-amar', venue_id: ZELENA_BASTA.id }],
  };
  await page.route('**/rest/v1/waiters**', (route) => json(route, stub.rows));
  await page.route('**/functions/v1/create-waiter', (route) => {
    if (route.request().method() === 'OPTIONS') return json(route, {}, 204);
    const body = route.request().postDataJSON() ?? {};
    stub.calls.push(body);
    const secret = String(body.password ?? '');
    if (secret.length < 10) return json(route, { error: 'The password needs at least 10 characters.', code: 'weak_password' }, 400);
    if (!/\d/.test(secret)) {
      return json(route, { error: 'Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz, ABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789.' }, 400);
    }
    if (body.action === 'reset_password') return json(route, { ok: true, reset: true, username: 'amar' });
    if (stub.rows.some((w) => w.username === body.username)) {
      return json(route, { error: 'That username is taken (both restaurants share usernames). Pick another one.', code: 'username_taken' }, 400);
    }
    const row = { id: `w-${body.username}`, display_name: body.display_name, username: body.username, is_active: true, has_pin: true, user_id: `u-${body.username}`, venue_id: null };
    stub.rows.push(row);
    return json(route, { ok: true, waiter: row, pin: STUB_PIN });
  });
  return stub;
}

/**
 * Phone-size pictures for the person reviewing the forms, when asked for:
 * E2E_SHOTS=<folder>. Only from the Pixel project, so there is one of each.
 */
async function shot(page: Page, name: string) {
  const dir = process.env.E2E_SHOTS;
  if (!dir || test.info().project.name !== 'mobile-chrome') return;
  // A dialog's fade-in, finished rather than caught halfway.
  await page.screenshot({ path: `${dir}/${name}.png`, animations: 'disabled' });
}

test.describe('making accounts', () => {
  // A generated password is shown, so it is read off the page rather than made up here.
  const generated = (page: Page) => page.locator('#waiter-password').inputValue();

  test('the owner adds a Stari Mlin waiter: 10 characters, Auth’s own words, and a login card', async ({ page, staff }) => {
    staff.roles = OWNER_ROLES;
    const errors = watchErrors(page);
    await stubOwnerParts(page);
    const waiters = await stubWaiters(page);
    await page.addInitScript(() => localStorage.setItem('zb.staff-venue', 'stari-mlin'));
    await page.goto('/admin/waiters');
    await expect(page.getByRole('heading', { level: 1, name: 'Waiters' })).toBeVisible();

    // Which restaurant, before anything is typed, and the way to the other.
    const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Create', exact: true }) });
    await expect(page.getByText(/^For Stari Mlin\. They sign in at starimlin.example\/waiter\/login\./)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to Zelena Bašta instead' })).toBeVisible();

    await page.getByLabel('Name', { exact: true }).fill('Giulia Rossi');
    await expect(page.getByLabel('Username')).toHaveValue('giulia');

    // Seven characters: Auth would refuse them, so the form does, and sends nothing.
    await page.locator('#waiter-password').fill('Seven77');
    await expect(page.getByText('7 of at least 10 characters.')).toBeVisible();
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.getByText('Too short: at least 10 characters (7 now).')).toBeVisible();
    await expect(page.locator('#waiter-password')).toBeFocused();
    expect(waiters.calls).toEqual([]);

    // Long enough, but refused by Auth itself: its own words, next to the field.
    await page.locator('#waiter-password').fill('only-letters-here');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Supabase Auth refused the password: Password should contain at least one character of each' })).toBeVisible();
    expect(waiters.calls).toHaveLength(1);

    // Generate: shown, so it can be read; then the card.
    await page.getByRole('button', { name: 'Generate' }).click();
    await expect(page.locator('#waiter-password')).toHaveAttribute('type', 'text');
    const secret = await generated(page);
    expect(secret).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    await expect(form).toBeVisible();
    // From the card's heading down, under the phone's top bar.
    await page.getByText('Add Waiter', { exact: true }).evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 72));
    await shot(page, 'waiters-form');
    await page.getByRole('button', { name: 'Create', exact: true }).click();

    const card = page.getByRole('dialog', { name: 'Giulia Rossi can sign in' });
    await expect(card).toBeVisible();
    await expect(card.getByRole('link')).toHaveAttribute('href', 'https://starimlin.example/waiter/login?u=giulia');
    await expect(card.getByTestId('login-card-password')).toHaveText(secret);
    await expect(card.getByText(STUB_PIN)).toBeVisible();
    await shot(page, 'waiters-login-card');
    expect(waiters.calls.at(-1)).toMatchObject({ username: 'giulia', display_name: 'Giulia Rossi', venue: 'stari-mlin', password: secret });

    // A tap beside it does not lose it; Done does, and the password is gone.
    await page.mouse.click(5, 5);
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Done' }).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator('#waiter-password')).toHaveValue('');
    expect(await page.content()).not.toContain(secret);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).not.toContain(secret);
    await expect(page.getByText('@giulia')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a restaurant’s admin adds the kitchen tablet; its link goes to the kitchen screen', async ({ page, staff }) => {
    staff.roles = adminOf(ZELENA_BASTA);
    await stubOwnerParts(page);
    const waiters = await stubWaiters(page);
    await page.goto('/admin/waiters');
    await expect(page.getByText(/^For Zelena Bašta\. They sign in at zelenabasta.example\/waiter\/login\./)).toBeVisible();
    // Their own restaurant only: no way to the other.
    await expect(page.getByRole('button', { name: /instead/ })).toHaveCount(0);

    await page.getByRole('group', { name: 'Who it is for' }).getByRole('button', { name: 'Kitchen tablet' }).click();
    await expect(page.getByLabel('Username')).toHaveValue('zelena-basta-kitchen');
    await expect(page.getByLabel(/Floor PIN/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Generate' }).click();
    await page.getByRole('button', { name: 'Create', exact: true }).click();

    const card = page.getByRole('dialog', { name: 'Zelena Bašta kitchen tablet ready' });
    await expect(card.getByRole('link')).toHaveAttribute('href', 'https://zelenabasta.example/waiter/login?u=zelena-basta-kitchen&to=kitchen');
    await expect(card.getByText(/goes straight to the kitchen screen/)).toBeVisible();
    await expect(card.getByText('Floor PIN')).toHaveCount(0);
    await shot(page, 'kitchen-login-card');
    expect(waiters.calls.at(-1)).toMatchObject({ username: 'zelena-basta-kitchen', display_name: 'Kitchen' });
    expect(waiters.calls.at(-1)).not.toHaveProperty('pin');
  });

  test('a taken username is said next to it; a forgotten password is replaced and shown once', async ({ page, staff }) => {
    staff.roles = adminOf(ZELENA_BASTA);
    await stubOwnerParts(page);
    const waiters = await stubWaiters(page);
    await page.goto('/admin/waiters');

    await page.getByLabel('Name', { exact: true }).fill('Amar');
    await page.getByRole('button', { name: 'Generate' }).click();
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.getByText('That username is taken (both restaurants share usernames). Pick another one.')).toBeVisible();
    await expect(page.getByLabel('Username')).toBeFocused();

    // Amar forgot his password.
    await page.getByRole('button', { name: 'New password for Amar' }).click();
    const dialog = page.getByRole('dialog', { name: 'New password for Amar' });
    await dialog.getByRole('button', { name: 'Set new password' }).click();
    await expect(dialog.getByText('At least 10 characters (0 now).')).toBeVisible();
    await dialog.getByRole('button', { name: 'Generate' }).click();
    const secret = await dialog.locator('#reset-password').inputValue();
    await dialog.getByRole('button', { name: 'Set new password' }).click();
    const card = page.getByRole('dialog', { name: 'New password for Amar' }).filter({ has: page.getByTestId('login-card-password') });
    await expect(card.getByTestId('login-card-password')).toHaveText(secret);
    await expect(card.getByRole('link')).toHaveAttribute('href', 'https://zelenabasta.example/waiter/login?u=amar');
    expect(waiters.calls.at(-1)).toEqual({ action: 'reset_password', waiter_id: 'w-amar', password: secret });
  });

  test('the owner’s Team form: Generate, and the card at phone size', async ({ page, staff }) => {
    staff.roles = OWNER_ROLES;
    await stubOwnerParts(page);
    await page.goto('/admin/team');
    await page.getByLabel('Their email').fill('lejla@zelenabasta.test');
    await page.getByRole('group', { name: 'Restaurant they will run' }).getByRole('button', { name: 'Zelena Bašta' }).click();
    await expect(page.getByText(/They sign in at zelenabasta.example\/admin\/login/)).toBeVisible();
    await page.getByRole('button', { name: 'Generate' }).click();
    await expect(page.locator('#team-password')).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Appoint Zelena Bašta admin' }).scrollIntoViewIfNeeded();
    await shot(page, 'team-form');
    await page.getByRole('button', { name: 'Appoint Zelena Bašta admin' }).click();
    const card = page.getByRole('dialog', { name: 'lejla@zelenabasta.test now runs Zelena Bašta' });
    await expect(card.getByRole('link')).toHaveAttribute('href', 'https://zelenabasta.example/admin/login');
    await shot(page, 'team-login-card');
  });

  test('the owner gives anyone on the team a new password from Team, and changes their own there', async ({ page, staff }) => {
    staff.roles = OWNER_ROLES;
    const { team } = await stubOwnerParts(page);
    await page.goto('/admin/team');
    const zelenaBasta = page.getByRole('region', { name: 'Zelena Bašta team' });
    await zelenaBasta.scrollIntoViewIfNeeded();
    await shot(page, 'team-password-buttons');

    // A restaurant admin who forgot theirs.
    await zelenaBasta.getByRole('button', { name: 'New password for ana@zelenabasta.test' }).click();
    const dialog = page.getByRole('dialog', { name: 'New password for ana@zelenabasta.test' });
    await expect(dialog.getByText(/Zelena Bašta · admin/)).toBeVisible();
    await dialog.locator('#team-reset-password').fill('short');
    await dialog.getByRole('button', { name: 'Set new password' }).click();
    await expect(dialog.getByText('At least 10 characters (5 now).')).toBeVisible();
    await dialog.getByRole('button', { name: 'Generate' }).click();
    const secret = await dialog.locator('#team-reset-password').inputValue();
    await dialog.getByRole('button', { name: 'Set new password' }).click();
    const card = page.getByRole('dialog', { name: 'New password for ana@zelenabasta.test' }).filter({ has: page.getByTestId('login-card-password') });
    await expect(card.getByTestId('login-card-password')).toHaveText(secret);
    await expect(card.getByRole('link')).toHaveAttribute('href', 'https://zelenabasta.example/admin/login');
    expect(team.calls.at(-1)).toEqual({ action: 'reset_password', user_id: 'u-ana', password: secret });
    await card.getByRole('button', { name: 'Done' }).click();

    // A waiter, at the other restaurant: their own site, their username.
    const stariMlin = page.getByRole('region', { name: 'Stari Mlin team' });
    await stariMlin.getByRole('button', { name: 'New password for Giulia' }).click();
    await page.locator('#team-reset-password').fill('e2e-waiter-pass-7');
    await page.getByRole('button', { name: 'Set new password' }).click();
    const waiterCard = page.getByRole('dialog', { name: 'New password for Giulia' }).filter({ has: page.getByTestId('login-card-password') });
    await expect(waiterCard.getByRole('link')).toHaveAttribute('href', 'https://starimlin.example/waiter/login?u=giulia');
    expect(team.calls.at(-1)).toEqual({ action: 'reset_password', user_id: 'u-giulia', password: 'e2e-waiter-pass-7' });
    await waiterCard.getByRole('button', { name: 'Done' }).click();

    // A kitchen account made by hand has no username to sign in with: no button.
    await expect(zelenaBasta.getByRole('button', { name: 'New password for kitchen-screen@zelenabasta.test' })).toHaveCount(0);

    // The owner's own row (not the menu's) changes theirs, asking for the current one.
    await page.locator('main').getByRole('button', { name: 'Change password', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Change password' }).getByLabel('Current password')).toBeVisible();
  });

  test('the Team form says Auth’s refusal of an initial password next to it', async ({ page, staff }) => {
    staff.roles = OWNER_ROLES;
    await stubOwnerParts(page);
    await page.route('**/functions/v1/manage-admins', async (route) => {
      const body = route.request().postDataJSON() ?? {};
      if (body.action !== 'appoint') return route.fallback();
      return json(route, { error: 'Password should contain at least one character of each: 0123456789.' }, 400);
    });
    await page.goto('/admin/team');
    await page.getByLabel('Their email').fill('new@starimlin.test');
    await page.locator('#team-password').fill('no-digits-in-here');
    await page.getByRole('button', { name: /^Appoint .* admin$/ }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Supabase Auth refused the password: Password should contain' })).toBeVisible();
    await expect(page.locator('#team-password')).toBeFocused();
  });
});

test.describe('signing in from the card', () => {
  /** The test value typed at the sign-in; the stubs accept it and refuse anything else. */
  const RIGHT = 'e2e-right-pass-9';

  async function stubSignIn(page: Page, waiterRows: Record<string, unknown>[]) {
    const tried: string[] = [];
    // The function says 401 to everything, as for a wrong password, a
    // kitchen tablet's account or one switched off; the direct sign-in decides.
    await page.route('**/functions/v1/waiter-login', (route) => json(route, { error: 'Invalid username or password' }, 401));
    await page.route('**/auth/v1/token**', (route) => {
      const body = route.request().postDataJSON() ?? {};
      tried.push(String(body.email ?? ''));
      if (body.password !== RIGHT) return json(route, { error: 'invalid_grant', error_description: 'Invalid login credentials' }, 400);
      return route.fallback();
    });
    await page.route('**/rest/v1/waiters**', (route) => json(route, waiterRows));
    return tried;
  }

  test('the kitchen tablet’s link: username filled in, a wrong password said as one, then the kitchen screen', async ({ page }) => {
    const tried = await stubSignIn(page, [{ id: 'w-kitchen', is_active: true }]);
    await page.goto('/waiter/login?u=Zelena-Basta-Kitchen&to=kitchen');
    await expect(page.getByRole('heading', { level: 1, name: 'Kitchen Sign In' })).toBeVisible();
    await expect(page.getByLabel('Username')).toHaveValue('zelena-basta-kitchen');
    await expect(page.getByLabel('Password', { exact: true })).toBeFocused();
    await shot(page, 'kitchen-sign-in');

    // A mistyped password is a wrong password, not "the service is down".
    await page.getByLabel('Password', { exact: true }).fill('mistyped-pass');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Wrong username or password')).toBeVisible();
    await expect(page.getByText(/Could not reach the login service/)).toHaveCount(0);

    await page.getByLabel('Password', { exact: true }).fill(RIGHT);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/kitchen$/);
    expect(tried.at(-1)).toBe('zelena-basta-kitchen@waiter.zb.local');
  });

  test('an account with no waiter row (a kitchen screen made by hand) lands on the kitchen, not signed out', async ({ page }) => {
    await stubSignIn(page, []);
    await page.goto('/waiter/login?u=kitchen');
    await page.getByLabel('Password', { exact: true }).fill(RIGHT);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/kitchen$/);
  });

  test('a waiter’s link goes to the waiter phone, and only known places are followed', async ({ page }) => {
    await stubSignIn(page, [{ id: 'w-giulia', is_active: true }]);
    await page.goto('/waiter/login?u=giulia&to=https%3A%2F%2Fevil.test');
    await expect(page.getByRole('heading', { level: 1, name: 'Waiter Sign In' })).toBeVisible();
    await page.getByLabel('Password', { exact: true }).fill(RIGHT);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/waiter$/);
  });
});

/*
 * Stari Mlin's own site (starimlin.example, src/lib/home-venue.ts). Runs
 * against that build only, as e2e/second-venue-own-site.spec.ts does:
 *
 *   RESTAURANT=fixture VITE_HOME_VENUE=stari-mlin npx vite build --mode e2e --outDir dist-e2e-stari-mlin
 *   npx vite preview --outDir dist-e2e-stari-mlin --port 4184
 *   E2E_HOME_VENUE=stari-mlin E2E_BASE_URL=http://localhost:4184 npx playwright test e2e/admin-roles.spec.ts
 */
test.describe('on Stari Mlin\'s own site', () => {
  test.skip(process.env.E2E_HOME_VENUE !== 'stari-mlin', 'Stari Mlin’s own build only');

  test('the admin sign-in is Stari Mlin\'s, with nothing of Zelena Bašta\'s', async ({ page, staff }) => {
    staff.signedIn = false;
    await page.goto('/admin/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Stari Mlin Admin' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Stari Mlin' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Zelena Bašta' })).toHaveCount(0);
    await expect(page.getByText('Zelena Bašta')).toHaveCount(0);
    await expect(page).toHaveTitle('Stari Mlin admin sign in');
  });

  test('Zelena Bašta\'s admin signing in here still sees Zelena Bašta', async ({ page, staff }) => {
    staff.roles = adminOf(ZELENA_BASTA);
    await stubOwnerParts(page);
    await page.goto('/admin');
    await expect(page).toHaveTitle('Dashboard · Zelena Bašta admin');
    await expect(page.locator('aside')).not.toContainText('Stari Mlin');
  });
});

