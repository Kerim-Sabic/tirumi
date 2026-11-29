import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page, Route } from '@playwright/test';

/**
 * The fixture pack's second restaurant, Stari Mlin (restaurants/fixture: one
 * owner, one database, two restaurants). Its menu is served the way PostgREST
 * would serve it to a page that names Stari Mlin in its x-venue header,
 * straight from the file its new database is set up with
 * (restaurants/fixture/menu/stari-mlin.json). That file carries no ids, so
 * the rows get stable made-up ones here.
 */
export const SECOND_VENUE = { slug: 'stari-mlin', name: 'Stari Mlin', id: 'a5000000-0000-4000-8000-000000000002' };

type Dish = Record<string, unknown> & { name: string; price: number };
type Menu = { categories: (Record<string, unknown> & { name: string; sections: (Record<string, unknown> & { name: string; items: Dish[] })[] })[] };

const HERE = dirname(fileURLToPath(import.meta.url));
const menu = JSON.parse(readFileSync(join(HERE, '..', 'restaurants', 'fixture', 'menu', 'stari-mlin.json'), 'utf8')) as Menu;

export const SECOND_CATEGORIES = menu.categories.map(({ sections: _s, ...c }, ci) => ({
  id: `sm-cat-${ci + 1}`, sort_order: ci + 1, name: c.name, name_bs: c.name_bs ?? null, name_ar: c.name_ar ?? null,
  image_url: null, venue_id: SECOND_VENUE.id,
}));
export const SECOND_SECTIONS = menu.categories.flatMap((c, ci) => c.sections.map(({ items: _i, ...s }, si) => ({
  id: `sm-sec-${ci + 1}-${si + 1}`, category_id: `sm-cat-${ci + 1}`, sort_order: si + 1,
  name: s.name, name_bs: s.name_bs ?? null, name_ar: s.name_ar ?? null,
})));
export const SECOND_ITEMS = menu.categories.flatMap((c, ci) => c.sections.flatMap((s, si) => s.items.map((it, i) => ({
  id: `sm-item-${ci + 1}-${si + 1}-${i + 1}`,
  subcategory_id: `sm-sec-${ci + 1}-${si + 1}`,
  name: it.name, name_bs: it.name_bs ?? null, name_ar: it.name_ar ?? null,
  description: it.description ?? null, description_bs: it.description_bs ?? null, description_ar: it.description_ar ?? null,
  price: it.price,
  is_available: true,
  station: it.station ?? 'kitchen',
  allergens: it.allergens ?? [],
  dietary_tags: it.dietary_tags ?? [],
  merchandising_tags: [],
  meal_role: it.meal_role ?? null,
  sort_order: i + 1,
  image_url: null,
  featured_rank: it.featured_rank ?? null,
  featured_note: it.featured_note ?? null,
  featured_note_bs: it.featured_note_bs ?? null,
  featured_note_ar: it.featured_note_ar ?? null,
  portion_note: it.portion_note ?? null, prep_minutes: it.prep_minutes ?? null, new_until: null,
  sale_kind: null, sale_value: null, sale_label: null, sale_starts_at: null, sale_ends_at: null,
  available_from: null, available_to: null,
}))));

/** The PostgREST filters the app uses: col=eq.x, col=in.(a,b), col=not.is.null, and the promotions `or`. */
function filter<T extends Record<string, unknown>>(rows: T[], url: URL): T[] {
  let out = rows;
  for (const [key, value] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset'].includes(key)) continue;
    if (key === 'or') { out = out.filter((r) => r.featured_rank != null); continue; }
    if (value.startsWith('eq.')) out = out.filter((r) => String(r[key]) === value.slice(3));
    else if (value.startsWith('in.(')) {
      const set = new Set(value.slice(4, -1).split(',').map((v) => v.replace(/^"|"$/g, '')));
      out = out.filter((r) => set.has(String(r[key])));
    } else if (value === 'not.is.null') out = out.filter((r) => r[key] != null);
    else if (value === 'is.null') out = out.filter((r) => r[key] == null);
  }
  return out;
}

const json = (route: Route, body: unknown) =>
  route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

/** Serves Stari Mlin's menu; `seen` collects the x-venue header of every database request. */
export async function installSecondVenueStubs(page: Page, seen: (string | undefined)[] = []) {
  const table = (rows: Record<string, unknown>[]) => (route: Route) => {
    seen.push(route.request().headers()['x-venue']);
    const url = new URL(route.request().url());
    const found = filter(rows, url);
    const one = (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object');
    return json(route, one ? (found[0] ?? null) : found);
  };
  await page.route('**/rest/v1/categories**', table(SECOND_CATEGORIES));
  await page.route('**/rest/v1/subcategories**', table(SECOND_SECTIONS));
  await page.route('**/rest/v1/menu_items**', table(SECOND_ITEMS));
}

/** A guest seated at Stari Mlin's table 7 (the pack's storagePrefix is "zb"). */
export async function seatAtSecondVenue(page: Page) {
  await page.addInitScript((slug) => {
    localStorage.setItem('zb.guest-venue', slug);
    if (localStorage.getItem('zb-cart')) return;
    localStorage.setItem('zb-cart', JSON.stringify({
      state: {
        items: [], tableNumber: 7, qrToken: 'qr-token-7', sessionToken: 'sess-token-7', sessionId: 'session-1',
        guestName: 'Marco', lastOrderTime: null, pendingPayment: null, tableSeenAt: Date.now(), clientId: 'e2e-device',
      },
      version: 0,
    }));
  }, SECOND_VENUE.slug);
}
