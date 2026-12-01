import type { Page, Route } from '@playwright/test';

/**
 * The floor plan (supabase/migrations/20261227000100_floor_plan.sql) for the e2e suite: a small restaurant with two
 * sections, seven tables (six placed, one waiting in the tray), a bar and a door, and guests at five of them; and a
 * stand-in for the database that serves it to every staff screen and keeps what admin_save_floor_plan saves, so a
 * reload shows the plan as it was saved. The real rules are tested against Postgres (supabase/tests/i5-floor.test.ts).
 */

export interface PlanTable {
  id: string; table_number: number; section_id: string | null; seats: number | null;
  plan_x: number | null; plan_y: number | null; plan_w: number | null; plan_h: number | null; plan_shape: string | null;
}
export interface PlanSectionRow { id: string; name: string; color: string; sort_order: number; plan_cols: number; plan_rows: number }
export interface PlanItemRow { id: string; section_id: string; kind: string; x: number; y: number; w: number; h: number; label: string | null; sort_order: number }
export interface SessionRow { id: string; table_id: string; is_active: boolean; opened_at: string; guest_name: string | null; assigned_waiter_id: string | null; covers: number | null }

export interface FloorWorld {
  sections: PlanSectionRow[];
  tables: PlanTable[];
  items: PlanItemRow[];
  sessions: SessionRow[];
  /** Every save the screens made, in order. */
  saves: Record<string, unknown>[];
  /** An error message to answer the next saves with. */
  refuse: string | null;
}

export const iso = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

const tbl = (n: number, section: string | null, over: Partial<PlanTable> = {}): PlanTable => ({
  id: `t${n}`, table_number: n, section_id: section, seats: null, plan_x: null, plan_y: null, plan_w: null, plan_h: null, plan_shape: null, ...over,
});
const at = (x: number, y: number, w: number, h: number, shape: string, seats: number) => ({ plan_x: x, plan_y: y, plan_w: w, plan_h: h, plan_shape: shape, seats });

export const floorWorld = (over: Partial<FloorWorld> = {}): FloorWorld => ({
  sections: [
    { id: 'sec-1', name: 'Terrace', color: '#B0641F', sort_order: 1, plan_cols: 24, plan_rows: 14 },
    { id: 'sec-2', name: 'Inside', color: '#5E7F5A', sort_order: 2, plan_cols: 24, plan_rows: 16 },
  ],
  tables: [
    tbl(1, 'sec-1', at(2, 2, 3, 3, 'round', 4)),
    tbl(2, 'sec-1', at(7, 2, 3, 3, 'square', 4)),
    tbl(3, 'sec-1', at(12, 2, 6, 2, 'long', 6)),
    tbl(4, 'sec-1'),
    tbl(5, 'sec-2', at(3, 3, 3, 3, 'square', 4)),
    tbl(6, 'sec-2', at(8, 3, 3, 3, 'round', 4)),
    tbl(7, 'sec-2', at(13, 3, 2, 6, 'long', 6)),
  ],
  items: [
    { id: 'i-bar', section_id: 'sec-2', kind: 'bar', x: 17, y: 1, w: 6, h: 2, label: 'Bar', sort_order: 0 },
    { id: 'i-door', section_id: 'sec-2', kind: 'door', x: 9, y: 15, w: 4, h: 1, label: 'Door', sort_order: 1 },
    { id: 'i-wall', section_id: 'sec-1', kind: 'wall', x: 0, y: 13, w: 24, h: 1, label: null, sort_order: 0 },
  ],
  sessions: [
    { id: 'session-1', table_id: 't1', is_active: true, opened_at: iso(40), guest_name: 'Amina', assigned_waiter_id: 'waiter-1', covers: 4 },
    { id: 'session-2', table_id: 't2', is_active: true, opened_at: iso(25), guest_name: null, assigned_waiter_id: 'waiter-1', covers: 2 },
    { id: 'session-3', table_id: 't3', is_active: true, opened_at: iso(70), guest_name: 'Haris', assigned_waiter_id: 'waiter-1', covers: 6 },
    { id: 'session-5', table_id: 't5', is_active: true, opened_at: iso(35), guest_name: 'Lejla', assigned_waiter_id: 'waiter-1', covers: 3 },
    { id: 'session-6', table_id: 't6', is_active: true, opened_at: iso(8), guest_name: null, assigned_waiter_id: 'waiter-1', covers: null },
  ],
  saves: [],
  refuse: null,
  ...over,
});

const json = (route: Route, body: unknown, status = 200) => route.fulfill({
  status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body),
});

const sectionOf = (w: FloorWorld, id: string | null) => w.sections.find((s) => s.id === id) ?? null;

/** The database's answer to a save: what admin_save_floor_plan checks, in the few rules a screen can trip over. */
function applySave(w: FloorWorld, body: Record<string, unknown>): string | null {
  const plan = body._plan as { cols: number; rows: number; tables: { id: string; x: number | null; y: number | null; w: number | null; h: number | null; shape: string | null; seats: number | null }[]; items: Omit<PlanItemRow, 'id' | 'section_id' | 'sort_order'>[] };
  const sectionId = body._section_id as string;
  const next = w.tables.map((t) => ({ ...t }));
  for (const t of plan.tables) {
    const row = next.find((r) => r.id === t.id);
    if (!row || row.section_id !== sectionId) return 'A table in the plan is not in this restaurant';
    Object.assign(row, { plan_x: t.x, plan_y: t.y, plan_w: t.w, plan_h: t.h, plan_shape: t.shape, seats: t.seats });
  }
  const placed = next.filter((t) => t.section_id === sectionId && t.plan_x !== null);
  for (const a of placed) {
    for (const b of placed) {
      if (a.id < b.id && a.plan_x! < b.plan_x! + b.plan_w! && b.plan_x! < a.plan_x! + a.plan_w! && a.plan_y! < b.plan_y! + b.plan_h! && b.plan_y! < a.plan_y! + a.plan_h!) {
        return `Tables ${a.table_number} and ${b.table_number} overlap`;
      }
    }
  }
  w.tables = next;
  w.items = [...w.items.filter((i) => i.section_id !== sectionId), ...plan.items.map((i, n) => ({ id: `saved-${sectionId}-${n}`, section_id: sectionId, sort_order: n, ...i }))];
  const s = sectionOf(w, sectionId);
  if (s) { s.plan_cols = plan.cols; s.plan_rows = plan.rows; }
  return null;
}

/** Serves the plan to every staff screen. Registered after the staff stubs, so it answers first. */
export async function installFloorStubs(page: Page, world: FloorWorld, orders?: () => Record<string, unknown>[]) {
  // The floor monitor asks for every order that is not cancelled ("status=not.in.(...)"), which the staff stub cannot answer.
  if (orders) {
    await page.route('**/rest/v1/orders**', (route) => {
      const status = new URL(route.request().url()).searchParams.get('status') ?? '';
      return status.startsWith('not.in') ? json(route, orders().filter((o) => o.status !== 'cancelled')) : route.fallback();
    });
  }
  await page.route('**/rest/v1/sections**', (route) => json(route, world.sections));
  await page.route('**/rest/v1/floor_plan_items**', (route) => json(route, world.items));
  await page.route('**/rest/v1/tables**', (route) => json(route, world.tables.map((t) => ({
    ...t, sections: sectionOf(world, t.section_id) ? { id: t.section_id, name: sectionOf(world, t.section_id)!.name, color: sectionOf(world, t.section_id)!.color } : null,
    table_sessions: world.sessions.filter((s) => s.table_id === t.id).map((s) => ({ id: s.id, is_active: s.is_active, opened_at: s.opened_at, guest_name: s.guest_name })),
  }))));
  await page.route('**/rest/v1/table_sessions**', (route) => {
    const url = route.request().url();
    const withTable = (s: SessionRow) => {
      const t = world.tables.find((x) => x.id === s.table_id)!;
      return { ...s, tables: { table_number: t.table_number, section_id: t.section_id } };
    };
    if (url.includes('assigned_waiter_id=is.null')) return json(route, []);
    return json(route, world.sessions.map(withTable));
  });
  await page.route('**/rest/v1/waiters**', (route) => {
    const me = { id: 'waiter-1', user_id: 'staff-user-1', display_name: 'Marko Petrović', username: 'marko', is_active: true, has_pin: true };
    return json(route, route.request().url().includes('user_id=eq') ? me : [me]);
  });
  await page.route('**/rest/v1/section_assignments**', (route) => json(route, [
    { id: 'as-1', section_id: 'sec-1', waiter_id: 'waiter-1', shift_date: new Date().toISOString().slice(0, 10) },
  ]));
  await page.route('**/rest/v1/rpc/verify_waiter_pin**', (route) => json(route, true));
  await page.route('**/rest/v1/rpc/admin_save_floor_plan', (route) => {
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    world.saves.push(body);
    if (world.refuse) return json(route, { code: '22023', message: world.refuse, details: null, hint: null }, 400);
    const why = applySave(world, body);
    return why ? json(route, { code: '22023', message: why, details: null, hint: null }, 400) : json(route, { section_id: body._section_id });
  });
}
