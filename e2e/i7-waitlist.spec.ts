import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page, Route } from '@playwright/test';
import { test as guest, expect } from './fixtures';
import { installSupabaseStubs, defaultState } from './fixtures';
import { test as staff } from './staff-fixtures';

/**
 * The walk-in waitlist (supabase/migrations/20261230000100_waitlist.sql and 20261230000200):
 * a guest joins from the door QR with a first name and a party size (no phone number is asked for
 * or sent), follows their place on their own phone, sees it flip to "Your table is ready" when the
 * host calls them, and can leave; the host's list calls, seats with a table number, marks no-shows,
 * removes and moves parties, flags a called party that did not come, and adds a party; the admin
 * sets the limits and prints the door QR. Every Supabase call is intercepted: one small in-test
 * server answers the waitlist RPCs for every page, so a guest page and the host's page share a queue.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const VENUE_ID = 'a5000000-0000-4000-8000-000000000001';
const SHOTS = process.env.WAITLIST_SHOTS ?? '';
const SHOT_WIDTH = Number(process.env.WAITLIST_SHOTS_WIDTH ?? 0);

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const fail = (route: Route, message: string, code = '23514', details: string | null = null) => json(route, { code, message, details, hint: null }, 400);

interface Party {
  id: string; token: string; name: string; party_size: number; note: string | null; source: 'staff' | 'guest';
  status: 'waiting' | 'called' | 'seated' | 'left' | 'no_show'; joinedAgo: number; calledAgo: number | null;
  quoted_minutes: number | null; quote_source: 'auto' | 'staff'; table_number: number | null;
}
interface Settings { max_party_size: number; call_timeout_minutes: number; queue_cap: number; minutes_per_party: number; only_when_open: boolean; paused: boolean }

class Server {
  parties: Party[] = [];
  enabled = true;
  open = true;
  full = false;
  paused = false;
  settings: Settings = { max_party_size: 6, call_timeout_minutes: 10, queue_cap: 40, minutes_per_party: 10, only_when_open: true, paused: false };
  calls: { fn: string; body: Record<string, unknown> }[] = [];
  private n = 0;
  readonly started = Date.now();

  add(over: Partial<Party> & { name: string }): Party {
    this.n += 1;
    const p: Party = {
      id: `party-${this.n}`, token: over.token ?? `${String(this.n).padStart(2, '0')}${'ab'.repeat(31)}`, party_size: 2, note: null, source: 'staff', status: 'waiting',
      joinedAgo: 5, calledAgo: null, quoted_minutes: 20, quote_source: 'auto', table_number: null, ...over,
    };
    this.parties.push(p);
    return p;
  }
  waiting() { return this.parties.filter((p) => p.status === 'waiting'); }
  ahead(p: Party) { return this.waiting().findIndex((w) => w.id === p.id); }
  est(ahead: number) { return Math.max(5, Math.ceil(((ahead + 1) * 10) / 5) * 5); }

  guestView(p: Party) {
    const ahead = p.status === 'waiting' ? this.ahead(p) : null;
    return {
      venue_id: VENUE_ID, venue_name: 'Zelena Bašta', status: p.status, name: p.name, party_size: p.party_size,
      ahead, position: ahead == null ? null : ahead + 1, estimate_minutes: ahead == null ? null : (p.quote_source === 'staff' && p.quoted_minutes != null ? p.quoted_minutes : this.est(ahead)),
      call_timeout_minutes: this.settings.call_timeout_minutes, joined_at: new Date(Date.now() - p.joinedAgo * 60_000).toISOString(),
      called_at: p.calledAgo == null ? null : new Date(Date.now() - p.calledAgo * 60_000).toISOString(),
    };
  }
  row(p: Party) {
    const ahead = this.ahead(p);
    const calledMin = p.calledAgo;
    return {
      id: p.id, name: p.name, party_size: p.party_size, note: p.note, source: p.source, status: p.status === 'called' ? 'called' : 'waiting',
      joined_at: new Date(Date.now() - p.joinedAgo * 60_000).toISOString(), waited_minutes: p.joinedAgo,
      quoted_minutes: p.quoted_minutes, quote_source: p.quote_source,
      estimate_minutes: p.status === 'waiting' ? this.est(ahead) : null, position: p.status === 'waiting' ? ahead + 1 : null,
      called_at: p.calledAgo == null ? null : new Date(Date.now() - p.calledAgo * 60_000).toISOString(),
      called_minutes: calledMin, overdue: p.status === 'called' && (calledMin ?? 0) >= this.settings.call_timeout_minutes,
    };
  }
  board() {
    const called = this.parties.filter((p) => p.status === 'called');
    return {
      enabled: this.enabled, venue_id: VENUE_ID, now: new Date().toISOString(), open: this.open, settings: this.settings,
      pace: { basis: 'default', per_party_minutes: 10, avg_table_minutes: null, tables: 12, checks: 0 },
      parties: this.enabled ? [...called, ...this.waiting()].map((p) => this.row(p)) : [],
    };
  }
  admin() {
    return {
      enabled: this.enabled, venue_id: VENUE_ID, venue_slug: 'zelena-basta', venue_name: 'Zelena Bašta', settings: this.settings, open_now: this.open,
      service_open: '08:00:00', service_close: '23:00:00', pace: { basis: 'default', per_party_minutes: 10, avg_table_minutes: null, tables: 12, checks: 0 },
      waiting: this.waiting().length, called: this.parties.filter((p) => p.status === 'called').length,
    };
  }
  find(id: unknown) { return this.parties.find((p) => p.id === id); }
}

async function install(page: Page, s: Server) {
  const rpc = (fn: string, handler: (body: Record<string, unknown>, route: Route) => unknown) =>
    page.route(`**/rest/v1/rpc/${fn}`, async (route) => {
      const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
      s.calls.push({ fn, body });
      try {
        const out = handler(body, route);
        if (out !== undefined) await json(route, out);
      } catch (e) {
        await fail(route, (e as Error).message, (e as { code?: string }).code ?? '23514', (e as { details?: string }).details ?? null);
      }
    });
  const err = (message: string, code = '23514', details: string | null = null) => Object.assign(new Error(message), { code, details });

  await rpc('guest_get_waitlist', () => !s.enabled ? { enabled: false } : {
    enabled: true, venue_id: VENUE_ID, venue_name: 'Zelena Bašta', open: s.open, paused: s.settings.paused, full: s.full, max_party_size: s.settings.max_party_size,
    call_timeout_minutes: s.settings.call_timeout_minutes, waiting: s.waiting().length, estimate_minutes: s.est(s.waiting().length),
  });
  await rpc('guest_join_waitlist', (b) => {
    if (!s.enabled) throw err('Waitlist off', '0A000');
    if (!/^[0-9a-f]{48,128}$/.test(String(b._token))) throw err('Waitlist token invalid', '22023');
    const again = s.parties.find((p) => p.token === b._token);
    if (again) return { ...s.guestView(again), replayed: true };
    if (Number(b._party_size) > s.settings.max_party_size) throw err('Waitlist party size', '22023', String(s.settings.max_party_size));
    const p = s.add({ name: String(b._name), party_size: Number(b._party_size), source: 'guest', token: String(b._token), joinedAgo: 0, quoted_minutes: s.est(s.waiting().length) });
    return { ...s.guestView(p), replayed: false };
  });
  await rpc('guest_waitlist_status', (b) => {
    const p = s.parties.find((x) => x.token === b._token);
    if (!s.enabled) throw err('Waitlist off', '0A000');
    if (!p) throw err('Waitlist entry not found', 'P0002');
    return s.guestView(p);
  });
  await rpc('guest_leave_waitlist', (b) => {
    const p = s.parties.find((x) => x.token === b._token);
    if (!p) throw err('Waitlist entry not found', 'P0002');
    if (p.status === 'waiting' || p.status === 'called') p.status = 'left';
    return s.guestView(p);
  });
  await rpc('staff_waitlist_board', () => s.board());
  await rpc('staff_waitlist_add', (b) => {
    const p = s.add({ name: String(b._name), party_size: Number(b._party_size), note: (b._note as string | null) ?? null, joinedAgo: 0, quoted_minutes: (b._quote_minutes as number | null) ?? s.est(s.waiting().length), quote_source: b._quote_minutes == null ? 'auto' : 'staff' });
    return { id: p.id, status: 'waiting' };
  });
  const step = (fn: string, apply: (p: Party, b: Record<string, unknown>) => void, from: Party['status'][]) =>
    rpc(fn, (b) => {
      const p = s.find(b._id);
      if (!p) throw err('Waitlist entry not found', 'P0002');
      if (!from.includes(p.status)) throw err('This party is no longer in the queue');
      apply(p, b);
      return { id: p.id, status: p.status };
    });
  await step('staff_waitlist_call', (p) => { p.status = 'called'; p.calledAgo = 0; }, ['waiting', 'called']);
  await step('staff_waitlist_seat', (p, b) => { p.status = 'seated'; p.table_number = (b._table_number as number | null) ?? null; }, ['waiting', 'called']);
  await step('staff_waitlist_no_show', (p) => { p.status = 'no_show'; }, ['called']);
  await step('staff_waitlist_remove', (p) => { p.status = 'left'; }, ['waiting', 'called']);
  await step('staff_waitlist_quote', (p, b) => { p.quoted_minutes = (b._minutes as number | null) ?? s.est(s.ahead(p)); p.quote_source = b._minutes == null ? 'auto' : 'staff'; }, ['waiting']);
  await step('staff_waitlist_move', (p, b) => {
    const w = s.waiting();
    const i = w.findIndex((x) => x.id === p.id);
    const j = b._direction === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= w.length) return;
    const a = s.parties.indexOf(w[i]);
    const c = s.parties.indexOf(w[j]);
    [s.parties[a], s.parties[c]] = [s.parties[c], s.parties[a]];
  }, ['waiting']);
  await rpc('admin_get_waitlist', () => s.admin());
  await rpc('admin_save_waitlist', (b) => { s.settings = { ...s.settings, ...(b._settings as Partial<Settings>) }; return s.admin(); });
  await rpc('admin_get_features', () => ({ venue_id: VENUE_ID, jurisdiction: 'ba-fbih', features: [] }));
  await rpc('admin_set_feature', (b) => { s.enabled = b._enabled === true; return { feature: 'waitlist', enabled: s.enabled, changed: true }; });
  await page.route('**/rest/v1/tables**', (route) => json(route, [{ table_number: 1 }, { table_number: 2 }, { table_number: 7 }]));
}

async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

/** A picture for the report, only when WAITLIST_SHOTS names a folder. */
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  if (SHOT_WIDTH) await page.setViewportSize({ width: SHOT_WIDTH, height: SHOT_WIDTH < 600 ? 844 : 800 });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

// ------------------------------------------------------------- the guest

guest.describe('waitlist: the guest', () => {
  guest('joins with a first name and a party size, is asked for no phone number, and sees their place', async ({ page }) => {
    const server = new Server();
    server.add({ name: 'Selma', party_size: 2, joinedAgo: 14 });
    server.add({ name: 'Haris', party_size: 4, joinedAgo: 8 });
    await install(page, server);
    await page.goto('/waitlist');
    await expect(page.getByTestId('waitlist-join')).toBeVisible();
    await expect(page.getByTestId('waitlist-guide')).toContainText('Waiting now: 2');
    await expect(page.getByTestId('waitlist-privacy')).toContainText('delete them within 24 hours');
    await expect(page.locator('input[type="tel"]')).toHaveCount(0);
    await expect(page.getByTestId('waitlist-join').getByText(/phone number/i)).toHaveCount(1); // only "No phone number needed"
    await shot(page, 'guest-join');

    await page.getByTestId('waitlist-submit').click();
    await expect(page.getByText('Add your first name.')).toBeVisible();
    expect(server.calls.filter((c) => c.fn === 'guest_join_waitlist')).toHaveLength(0);

    await page.getByTestId('waitlist-name').fill('Ana');
    await page.getByTestId('waitlist-party-plus').click();
    await page.getByTestId('waitlist-submit').click();
    await expect(page.getByTestId('waitlist-status')).toBeVisible();
    await expect(page).toHaveURL(/\/waitlist\/[0-9a-f]{64}$/);

    await expect(page.getByTestId('waitlist-venue')).toHaveText('Zelena Bašta');
    await expect(page.getByTestId('waitlist-position')).toHaveText('3');
    await expect(page.getByTestId('waitlist-ahead')).toHaveText('2 parties ahead of you');
    await expect(page.getByTestId('waitlist-estimate')).toHaveText('About 30 min');
    await expect(page.getByTestId('waitlist-who')).toContainText('Ana · Party of 3');
    await shot(page, 'guest-waiting');

    // What was sent: a name, a size, a device id and a token; nothing else about the guest.
    const joined = server.calls.find((c) => c.fn === 'guest_join_waitlist')!.body;
    expect(Object.keys(joined).sort()).toEqual(['_device', '_name', '_party_size', '_token']);
    expect(String(joined._token)).toMatch(/^[0-9a-f]{64}$/);
    expect(joined._party_size).toBe(3);
    await noSidewaysScroll(page);
  });

  guest('sees "Your table is ready, please come to the host" the moment staff call, without reloading', async ({ page }) => {
    guest.setTimeout(90_000);
    const server = new Server();
    const me = server.add({ name: 'Ana', source: 'guest', joinedAgo: 6 });
    await install(page, server);
    await page.goto(`/waitlist/${me.token}`);
    await expect(page.getByTestId('waitlist-position')).toHaveText('1');
    await expect(page.getByTestId('waitlist-ahead')).toHaveText('You are next');
    // Another party is seated and the guest moves up, then staff call: the page follows by itself.
    server.add({ name: 'Bo', joinedAgo: 3 });
    me.status = 'called';
    me.calledAgo = 0;
    await expect(page.getByTestId('waitlist-ready')).toHaveText('Your table is ready', { timeout: 30_000 });
    await expect(page.getByText('Please come to the host.')).toBeVisible();
    await expect(page.getByTestId('waitlist-status')).toHaveAttribute('data-status', 'called');
    await shot(page, 'guest-ready');
    await noSidewaysScroll(page);
    me.status = 'seated';
    await expect(page.getByText('Enjoy your meal')).toBeVisible({ timeout: 30_000 });
  });

  guest('leaves the queue after being asked, and can join again', async ({ page }) => {
    const server = new Server();
    const me = server.add({ name: 'Ana', source: 'guest' });
    await install(page, server);
    await page.goto(`/waitlist/${me.token}`);
    await page.getByTestId('waitlist-leave').click();
    await expect(page.getByText('Leave the waitlist? You will lose your place.')).toBeVisible();
    expect(server.calls.filter((c) => c.fn === 'guest_leave_waitlist')).toHaveLength(0);
    await page.getByTestId('waitlist-leave-yes').click();
    await expect(page.getByTestId('waitlist-status')).toHaveAttribute('data-status', 'left');
    expect(me.status).toBe('left');
    await page.getByText('Join again').click();
    await expect(page.getByTestId('waitlist-join')).toBeVisible();
  });

  guest('says why it cannot take guests, and shows nothing of a place it cannot find', async ({ page }) => {
    const server = new Server();
    await install(page, server);
    server.enabled = false;
    await page.goto('/waitlist');
    await expect(page.getByTestId('waitlist-closed')).toContainText('does not have a waitlist');
    server.enabled = true;
    server.open = false;
    await page.goto('/waitlist');
    await expect(page.getByTestId('waitlist-closed')).toContainText('opens when the restaurant does');
    await page.goto(`/waitlist/${'cd'.repeat(32)}`);
    await expect(page.getByTestId('waitlist-gone')).toContainText('could not find your place');
  });

  guest('reads in Bosnian, and a name with markup in it is shown as text', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zb-lang', 'bs'));
    const server = new Server();
    const me = server.add({ name: '<img src=x onerror=alert(1)>', source: 'guest', status: 'called', calledAgo: 1 });
    await install(page, server);
    await page.goto(`/waitlist/${me.token}`);
    await expect(page.getByTestId('waitlist-ready')).toHaveText('Vaš sto je spreman');
    await expect(page.getByText('Molimo javite se domaćinu.')).toBeVisible();
    await expect(page.getByTestId('waitlist-who')).toContainText('<img src=x onerror=alert(1)>');
    await expect(page.locator('[data-testid="waitlist-status"] img')).toHaveCount(0);
    // The place this phone kept sends it back to the status page; a phone with no place sees the join page.
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('waitlist-token')).forEach((k) => localStorage.removeItem(k)));
    await page.goto('/waitlist');
    await expect(page.getByTestId('waitlist-privacy')).toContainText('24 sata');
  });
});

// ------------------------------------------------------------- the host

staff.describe('waitlist: the host', () => {
  staff('lists called first, then the waiting in order with time waited and the quote, and flags a called party that did not come', async ({ page }) => {
    const server = new Server();
    server.add({ name: 'Lejla', party_size: 3, joinedAgo: 25, status: 'called', calledAgo: 12 });
    server.add({ name: 'Selma', party_size: 2, joinedAgo: 14, source: 'guest' });
    server.add({ name: 'Haris', party_size: 4, joinedAgo: 8, note: 'Terrace if possible', quoted_minutes: 30, quote_source: 'staff' });
    await install(page, server);
    await page.goto('/waiter/waitlist');
    const cards = page.getByTestId('waitlist-party');
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(0)).toHaveAttribute('data-name', 'Lejla');
    await expect(cards.nth(0)).toHaveAttribute('data-overdue', 'true');
    await expect(cards.nth(0).getByTestId('waitlist-called-note')).toContainText('Called 12 min ago, past the 10 min call time');
    await expect(cards.nth(1)).toContainText('waited 14 min');
    await expect(cards.nth(1)).toContainText('own phone');
    await expect(cards.nth(2)).toContainText('Quoted about 30 min (set by staff)');
    await expect(cards.nth(2)).toContainText('Terrace if possible');
    await expect(page.getByTestId('waitlist-pace')).toContainText('Each party ahead adds 10 min');
    await shot(page, 'staff-panel');
    await noSidewaysScroll(page);
  });

  staff('calls, seats with a table number, marks a no-show, moves and removes, each with its own key', async ({ page }) => {
    const server = new Server();
    const a = server.add({ name: 'Ana', joinedAgo: 20 });
    const b = server.add({ name: 'Bo', joinedAgo: 15 });
    const c = server.add({ name: 'Cy', joinedAgo: 10 });
    await install(page, server);
    await page.goto('/waiter/waitlist');
    const card = (name: string) => page.locator(`[data-testid="waitlist-party"][data-name="${name}"]`);

    await card('Ana').getByTestId('waitlist-call').click();
    await expect(card('Ana')).toHaveAttribute('data-status', 'called');
    await card('Ana').getByTestId('waitlist-seat').click();
    await card('Ana').getByTestId('waitlist-table-7').click();
    await expect.poll(() => a.status).toBe('seated');
    expect(a.table_number).toBe(7);

    await card('Cy').getByTestId('waitlist-up').click();
    await expect.poll(() => server.waiting().map((p) => p.name).join()).toBe('Cy,Bo');

    await card('Bo').getByTestId('waitlist-call').click();
    await expect(card('Bo')).toHaveAttribute('data-status', 'called');
    await card('Bo').getByTestId('waitlist-no-show').click();
    await expect.poll(() => b.status).toBe('no_show');

    await card('Cy').getByTestId('waitlist-remove-open').click();
    await card('Cy').getByTestId('waitlist-remove-yes').click();
    await expect.poll(() => c.status).toBe('left');
    await expect(page.getByText('Nobody is waiting.')).toBeVisible();

    const writes = server.calls.filter((x) => x.fn.startsWith('staff_waitlist_') && x.fn !== 'staff_waitlist_board');
    expect(writes.map((w) => w.fn)).toEqual(['staff_waitlist_call', 'staff_waitlist_seat', 'staff_waitlist_move', 'staff_waitlist_call', 'staff_waitlist_no_show', 'staff_waitlist_remove']);
    const keys = writes.map((w) => String(w.body._idempotency_key));
    for (const k of keys) expect(k).toMatch(UUID);
    expect(new Set(keys).size).toBe(keys.length);
  });

  staff('adds a party with a name, a size, a note and a quote, and no phone number', async ({ page }) => {
    const server = new Server();
    await install(page, server);
    await page.goto('/waiter/waitlist');
    await page.getByTestId('waitlist-add-open').click();
    await page.getByTestId('waitlist-add-submit').click();
    expect(server.calls.filter((c) => c.fn === 'staff_waitlist_add')).toHaveLength(0);
    await page.getByTestId('waitlist-add-name').fill('Dino');
    await page.getByRole('button', { name: 'More people' }).click();
    await page.getByTestId('waitlist-add-note').fill('Window table');
    await page.getByRole('button', { name: '20 min' }).click();
    await page.getByTestId('waitlist-add-submit').click();
    await expect(page.locator('[data-testid="waitlist-party"][data-name="Dino"]')).toContainText('Window table');
    const sent = server.calls.find((c) => c.fn === 'staff_waitlist_add')!.body;
    expect(Object.keys(sent).sort()).toEqual(['_idempotency_key', '_name', '_note', '_party_size', '_quote_minutes']);
    expect(sent).toMatchObject({ _name: 'Dino', _party_size: 3, _note: 'Window table', _quote_minutes: 20 });
    expect(String(sent._idempotency_key)).toMatch(UUID);
  });

  staff('says so when the waitlist is off, and when a party was already gone', async ({ page }) => {
    const server = new Server();
    server.enabled = false;
    await install(page, server);
    await page.goto('/waiter/waitlist');
    await expect(page.getByTestId('waitlist-off')).toContainText('switched off');
    await expect(page.getByTestId('waitlist-add-open')).toHaveCount(0);

    server.enabled = true;
    const a = server.add({ name: 'Ana', source: 'guest' });
    await page.goto('/waiter/waitlist');
    await expect(page.locator('[data-name="Ana"]')).toBeVisible();
    a.status = 'left'; // the guest left on their phone a moment before the host's tap
    await page.locator('[data-name="Ana"]').getByTestId('waitlist-call').click();
    await expect(page.getByText('That party is no longer in the queue. The list was refreshed.')).toBeVisible();
    await expect(page.getByText('Nobody is waiting.')).toBeVisible();
  });
});

// ------------------------------------------------------------- the admin

staff.describe('waitlist: the admin', () => {
  staff('sets the limits, saves them in one call, and shows the door QR code to print', async ({ page, staff: state }) => {
    state.isAdmin = true;
    const server = new Server();
    await install(page, server);
    await page.goto('/admin/waitlist');
    await expect(page.getByTestId('waitlist-admin')).toBeVisible();
    await expect(page.getByTestId('waitlist-pace')).toContainText('the restaurant\'s default');
    await expect(page.getByTestId('waitlist-qr')).toBeVisible();
    await expect(page.getByTestId('waitlist-link')).toContainText('/waitlist');
    await expect(page.getByTestId('waitlist-sign')).toHaveCount(1);
    await expect(page.getByTestId('waitlist-save')).toBeDisabled();
    await shot(page, 'admin-settings');

    await page.getByTestId('waitlist-max-party').fill('10');
    await page.getByTestId('waitlist-call-timeout').fill('15');
    await page.getByTestId('waitlist-queue-cap').fill('25');
    await page.getByTestId('waitlist-save').click();
    await expect.poll(() => server.calls.find((c) => c.fn === 'admin_save_waitlist')?.body).toBeTruthy();
    const saved = server.calls.find((c) => c.fn === 'admin_save_waitlist')!.body;
    expect(saved._settings).toMatchObject({ max_party_size: 10, call_timeout_minutes: 15, queue_cap: 25, minutes_per_party: 10, only_when_open: true, paused: false });
    expect(String(saved._idempotency_key)).toMatch(UUID);
    await noSidewaysScroll(page);
  });

  staff('offers to switch the waitlist on when it is off', async ({ page, staff: state }) => {
    state.isAdmin = true;
    const server = new Server();
    server.enabled = false;
    await install(page, server);
    await page.goto('/admin/waitlist');
    await expect(page.getByTestId('waitlist-admin-off')).toContainText('The waitlist is off');
    await page.getByRole('button', { name: 'Switch on' }).click();
    await expect.poll(() => server.calls.find((c) => c.fn === 'admin_set_feature')?.body).toMatchObject({ _feature: 'waitlist', _enabled: true });
  });

  staff('the door sign prints on its own: the page behind it stays out of the print', async ({ page, staff: state }) => {
    state.isAdmin = true;
    await install(page, new Server());
    await page.goto('/admin/waitlist');
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByTestId('waitlist-sign')).toBeVisible();
    await expect(page.getByTestId('waitlist-sign')).toContainText('No table free?');
    await expect(page.getByTestId('waitlist-sign').getByLabel('Waitlist QR code on the door sign')).toBeVisible();
    await expect(page.getByTestId('waitlist-save')).toBeHidden();
  });
});

// ------------------------------------------------------------- guest and host together

staff.describe('waitlist: a guest and the host share one queue', () => {
  staff('guest joins, the host calls, the guest page flips to ready, the host seats', async ({ page, browser }, testInfo) => {
    staff.setTimeout(120_000);
    const server = new Server();
    server.add({ name: 'Selma', party_size: 2, joinedAgo: 14, source: 'guest' });
    await install(page, server);

    // The guest, on their own phone: another browser context, so nothing is shared but the server.
    const phone = await browser.newContext({ ...testInfo.project.use, baseURL: String(testInfo.project.use.baseURL), serviceWorkers: 'block' });
    const guestPage = await phone.newPage();
    try {
      await installSupabaseStubs(guestPage, defaultState());
      await install(guestPage, server);
      await guestPage.goto('/waitlist');
      await guestPage.getByTestId('waitlist-name').fill('Ana');
      await guestPage.getByTestId('waitlist-submit').click();
      await expect(guestPage.getByTestId('waitlist-ahead')).toHaveText('1 party ahead of you');

      await page.goto('/waiter/waitlist');
      const ana = page.locator('[data-testid="waitlist-party"][data-name="Ana"]');
      await expect(ana).toContainText('own phone');
      await expect(ana).toHaveAttribute('data-status', 'waiting');

      // The first party in line is seated: the guest's place moves up on its own.
      await page.locator('[data-name="Selma"]').getByTestId('waitlist-seat').click();
      await page.locator('[data-name="Selma"]').getByTestId('waitlist-table-2').click();
      await expect(guestPage.getByTestId('waitlist-ahead')).toHaveText('You are next', { timeout: 30_000 });

      await ana.getByTestId('waitlist-call').click();
      await expect(ana).toHaveAttribute('data-status', 'called');
      await expect(guestPage.getByTestId('waitlist-ready')).toHaveText('Your table is ready', { timeout: 30_000 });
      await expect(guestPage.getByText('Please come to the host.')).toBeVisible();

      await ana.getByTestId('waitlist-seat').click();
      await ana.getByTestId('waitlist-table-7').click();
      await expect(guestPage.getByText('Enjoy your meal')).toBeVisible({ timeout: 30_000 });
      expect(server.parties.find((p) => p.name === 'Ana')).toMatchObject({ status: 'seated', table_number: 7 });
    } finally {
      await phone.close();
    }
  });
});
