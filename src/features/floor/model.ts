/**
 * The floor plan: the shapes it is made of and the geometry the editor and every read view share. No React, no client.
 *
 * A plan is one canvas per section (a grid of cells, 24 x 16 by default). A table stands at a cell (x, y) and is w x h cells
 * (a round or square one as wide as it is long; a long one is not); walls, a bar counter, doors and pillars are shapes
 * of the same kind that are not tables. A table with no place yet is put in a row of its own below the others until a
 * manager places it, so a restaurant that never opens the editor still has a floor.
 *
 * What the database accepts is held in supabase/migrations/20261227000100_floor_plan.sql; the rules here are the same,
 * a little stricter (a table does not stand on a wall).
 */

export type PlanShape = 'round' | 'square' | 'long';
export type ItemKind = 'wall' | 'bar' | 'door' | 'pillar';

export const DEFAULT_COLS = 24;
export const DEFAULT_ROWS = 16;
export const MIN_COLS = 8;
export const MAX_COLS = 60;
export const MIN_ROWS = 6;
export const MAX_ROWS = 40;
export const MAX_TABLE = 12;

/** A rectangle on the canvas, in cells. */
export interface Rect { x: number; y: number; w: number; h: number }

export interface PlanTable extends Rect {
  id: string;
  number: number;
  shape: PlanShape;
  seats: number | null;
  /** False for a table that has no place of its own yet: its rectangle is where the screens put it for now. */
  placed: boolean;
}

export interface PlanItem extends Rect {
  id: string;
  kind: ItemKind;
  label: string | null;
}

export interface PlanSection {
  /** null for tables that belong to no section. */
  id: string | null;
  name: string;
  color: string | null;
  cols: number;
  /** The rows the screens draw: the room's own, or more to hold tables that have no place yet. */
  rows: number;
  /** The rows of the room as saved: what the editor draws. */
  roomRows: number;
  tables: PlanTable[];
  items: PlanItem[];
}

/** A table as the database has it, before auto placement. */
export interface RawTable {
  id: string;
  table_number: number;
  section_id: string | null;
  seats: number | null;
  plan_x: number | null;
  plan_y: number | null;
  plan_w: number | null;
  plan_h: number | null;
  plan_shape: string | null;
}
export interface RawSection { id: string; name: string; color: string | null; sort_order?: number | null; plan_cols?: number | null; plan_rows?: number | null }
export interface RawItem { id: string; section_id: string; kind: string; x: number; y: number; w: number; h: number; label: string | null; sort_order?: number | null }

// ------------------------------------------------------------------------------------------------ sizes and shapes

export const SHAPE_LABEL: Record<PlanShape, string> = { round: 'Round', square: 'Square', long: 'Long' };
export const KIND_LABEL: Record<ItemKind, string> = { wall: 'Wall', bar: 'Bar counter', door: 'Door', pillar: 'Pillar' };

/** What a new table, or a new shape, starts as. */
export const DEFAULT_SIZE: Record<PlanShape, { w: number; h: number }> = {
  round: { w: 3, h: 3 }, square: { w: 3, h: 3 }, long: { w: 6, h: 2 },
};
export const DEFAULT_ITEM_SIZE: Record<ItemKind, { w: number; h: number }> = {
  wall: { w: 8, h: 1 }, bar: { w: 6, h: 2 }, door: { w: 3, h: 1 }, pillar: { w: 1, h: 1 },
};
export const DEFAULT_SEATS: Record<PlanShape, number> = { round: 4, square: 4, long: 8 };

const asShape = (v: string | null | undefined): PlanShape => (v === 'round' || v === 'long' ? v : 'square');
const asKind = (v: string): ItemKind => (v === 'bar' || v === 'door' || v === 'pillar' ? v : 'wall');

export const clamp = (n: number, lo: number, hi: number): number => Math.min(Math.max(n, lo), hi);

/** The shape a size makes: a long table is not square. */
export const shapeFits = (shape: PlanShape, w: number, h: number): boolean => (shape === 'long' ? w !== h : w === h);

// ------------------------------------------------------------------------------------------------ geometry

export const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const inRoom = (r: Rect, cols: number, rows: number): boolean => r.x >= 0 && r.y >= 0 && r.x + r.w <= cols && r.y + r.h <= rows;

/** Snaps a position given in canvas pixels to a cell. */
export const snap = (px: number, cell: number): number => Math.round(px / cell);

/** Moves a rectangle so it stands inside the room, keeping its size. */
export function keepInRoom<T extends Rect>(r: T, cols: number, rows: number): T {
  return { ...r, x: clamp(r.x, 0, Math.max(cols - r.w, 0)), y: clamp(r.y, 0, Math.max(rows - r.h, 0)) };
}

/** Turns a rectangle a quarter turn about its centre: width and length swap. It is moved back into the room if it would stick out. */
export function rotate<T extends Rect>(r: T, cols: number, rows: number): T {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const w = r.h;
  const h = r.w;
  return keepInRoom({ ...r, w, h, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2) }, cols, rows);
}

/** Changes the length or width by whole cells, within the limits of its kind; a table keeps the shape its size makes. */
export function resize<T extends Rect>(r: T, dw: number, dh: number, cols: number, rows: number, limit = MAX_TABLE): T {
  const w = clamp(r.w + dw, 1, Math.min(limit, cols));
  const h = clamp(r.h + dh, 1, Math.min(limit, rows));
  return keepInRoom({ ...r, w, h }, cols, rows);
}

/** Tables never stand on each other, and never on a wall, a bar counter or a pillar (a door is a gap in a wall: they may meet). */
export function blockedBy(table: Rect & { id?: string }, tables: readonly (Rect & { id: string })[], items: readonly (Rect & { kind: ItemKind })[]): string | null {
  const other = tables.find((t) => t.id !== table.id && overlaps(table, t));
  if (other) return 'tables';
  if (items.some((i) => i.kind !== 'door' && overlaps(table, i))) return 'a wall';
  return null;
}

/** The first free place, scanning rows left to right, where a rectangle of this size fits among the others. */
export function findFreeSpot(size: { w: number; h: number }, tables: readonly Rect[], items: readonly (Rect & { kind: ItemKind })[], cols: number, rows: number): { x: number; y: number } | null {
  const solid = items.filter((i) => i.kind !== 'door');
  for (let y = 0; y + size.h <= rows; y += 1) {
    for (let x = 0; x + size.w <= cols; x += 1) {
      const probe = { x, y, w: size.w, h: size.h };
      if (!tables.some((t) => overlaps(probe, t)) && !solid.some((i) => overlaps(probe, i))) return { x, y };
    }
  }
  return null;
}

// ------------------------------------------------------------------------------------------------ layout from the database

const TRAY_W = 3;
const TRAY_PITCH = 4;

/**
 * Tables with no place of their own go in rows of their own below everything else, three cells square with one between,
 * in number order. The room grows to hold them. Deterministic: the same tables are in the same places on every screen.
 */
export function autoPlace(unplaced: readonly { id: string; number: number; seats: number | null; shape: PlanShape }[], below: number, cols: number): PlanTable[] {
  const perRow = Math.max(Math.floor((cols + TRAY_PITCH - TRAY_W) / TRAY_PITCH), 1);
  return [...unplaced].sort((a, b) => a.number - b.number).map((t, i) => ({
    ...t,
    x: (i % perRow) * TRAY_PITCH,
    y: below + Math.floor(i / perRow) * TRAY_PITCH,
    w: TRAY_W,
    h: TRAY_W,
    shape: t.shape === 'long' ? 'square' : t.shape,
    placed: false,
  }));
}

/** Where the lowest thing stands: the first free row under the tables and shapes that have a place. */
export function bottomOf(rects: readonly Rect[]): number {
  return rects.reduce((m, r) => Math.max(m, r.y + r.h), 0);
}

/**
 * The plan of every section, from the database's rows. Sections come in their own order, then tables that belong to none
 * as "Other tables". A section with no table and no shape is left out (the editor keeps it: a room is drawn before it is furnished). `rows` is at least what the section says and
 * enough to hold the tables put in a row of their own.
 */
export function buildPlan(sections: readonly RawSection[], tables: readonly RawTable[], items: readonly RawItem[], keepEmpty = false): PlanSection[] {
  const ordered = [...sections].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name));
  const groups: { id: string | null; name: string; color: string | null; cols: number; rows: number }[] = ordered.map((s) => ({
    id: s.id, name: s.name, color: s.color ?? null, cols: s.plan_cols ?? DEFAULT_COLS, rows: s.plan_rows ?? DEFAULT_ROWS,
  }));
  if (tables.some((t) => !t.section_id || !sections.some((s) => s.id === t.section_id))) {
    groups.push({ id: null, name: 'Other tables', color: null, cols: DEFAULT_COLS, rows: DEFAULT_ROWS });
  }
  const known = new Set(sections.map((s) => s.id));
  return groups.map((g) => {
    const mine = tables.filter((t) => (g.id === null ? !t.section_id || !known.has(t.section_id) : t.section_id === g.id));
    const placed: PlanTable[] = mine.filter((t) => t.plan_x !== null && t.plan_y !== null && t.plan_w !== null && t.plan_h !== null).map((t) => ({
      id: t.id, number: t.table_number, seats: t.seats, shape: asShape(t.plan_shape),
      x: t.plan_x!, y: t.plan_y!, w: t.plan_w!, h: t.plan_h!, placed: true,
    }));
    const secItems: PlanItem[] = g.id === null ? [] : items.filter((i) => i.section_id === g.id)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((i) => ({ id: i.id, kind: asKind(i.kind), x: i.x, y: i.y, w: i.w, h: i.h, label: i.label }));
    const loose = autoPlace(
      mine.filter((t) => t.plan_x === null).map((t) => ({ id: t.id, number: t.table_number, seats: t.seats, shape: asShape(t.plan_shape) })),
      placed.length + secItems.length > 0 ? bottomOf([...placed, ...secItems]) + 1 : 0, g.cols);
    const all = [...placed, ...loose];
    return { ...g, roomRows: g.rows, rows: Math.max(g.rows, bottomOf(all)), tables: all.sort((a, b) => a.number - b.number), items: secItems };
  }).filter((s) => keepEmpty || s.tables.length > 0 || s.items.length > 0);
}

/** Whether any table has been placed by hand, or any shape drawn: the plan is worth showing first. */
export const hasDrawnPlan = (sections: readonly PlanSection[]): boolean => sections.some((s) => s.items.length > 0 || s.tables.some((t) => t.placed));

// ------------------------------------------------------------------------------------------------ the editor's working copy

/** What the editor changes: the room, its tables (placed or not) and its shapes. */
export interface Draft {
  cols: number;
  rows: number;
  tables: PlanTable[];
  items: PlanItem[];
}

export type Selection = { type: 'table'; id: string } | { type: 'item'; id: string } | null;

export const draftOf = (section: Pick<PlanSection, 'cols' | 'roomRows' | 'tables' | 'items'>): Draft => ({
  cols: section.cols, rows: section.roomRows, tables: section.tables.map((t) => ({ ...t })), items: section.items.map((i) => ({ ...i })),
});

/** The tables of a draft that stand on the canvas, and those still in the tray. */
export const placedOf = (d: Draft) => d.tables.filter((t) => t.placed);
export const trayOf = (d: Draft) => d.tables.filter((t) => !t.placed).sort((a, b) => a.number - b.number);

export const sameDraft = (a: Draft, b: Draft): boolean => JSON.stringify(a) === JSON.stringify(b);

export interface History { past: Draft[]; present: Draft; future: Draft[] }
export const startHistory = (d: Draft): History => ({ past: [], present: d, future: [] });
const LIMIT = 100;

/** A change is one step to undo. A change that changes nothing is not a step. */
export function commit(h: History, next: Draft): History {
  if (sameDraft(h.present, next)) return h;
  return { past: [...h.past, h.present].slice(-LIMIT), present: next, future: [] };
}
export const undo = (h: History): History => (h.past.length === 0 ? h : { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] });
export const redo = (h: History): History => (h.future.length === 0 ? h : { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) });

export type ChangeResult = { draft: Draft; refused: string | null };

/** Why a table could not go where it was put, in words for the manager, or null. */
const whyNot = (d: Draft, t: PlanTable): string | null => {
  if (!inRoom(t, d.cols, d.rows)) return 'That does not fit in the room.';
  const reason = blockedBy(t, placedOf(d).filter((o) => o.id !== t.id), d.items);
  if (reason === 'tables') return 'Tables cannot stand on each other.';
  if (reason) return 'A table cannot stand on a wall or the bar.';
  return null;
};

/** Moves a table or a shape to a cell. A table that would stand on another table or a wall stays where it was, and the answer says why. */
export function moveTo(d: Draft, sel: NonNullable<Selection>, x: number, y: number): ChangeResult {
  if (sel.type === 'table') {
    const t = d.tables.find((q) => q.id === sel.id);
    if (!t) return { draft: d, refused: null };
    const next = keepInRoom({ ...t, x, y, placed: true }, d.cols, d.rows);
    const why = whyNot(d, next);
    if (why) return { draft: d, refused: why };
    return { draft: { ...d, tables: d.tables.map((q) => (q.id === t.id ? next : q)) }, refused: null };
  }
  const i = d.items.find((q) => q.id === sel.id);
  if (!i) return { draft: d, refused: null };
  return { draft: { ...d, items: d.items.map((q) => (q.id === i.id ? keepInRoom({ ...i, x, y }, d.cols, d.rows) : q)) }, refused: null };
}

export const nudge = (d: Draft, sel: NonNullable<Selection>, dx: number, dy: number): ChangeResult => {
  const cur = sel.type === 'table' ? d.tables.find((t) => t.id === sel.id) : d.items.find((i) => i.id === sel.id);
  return cur ? moveTo(d, sel, cur.x + dx, cur.y + dy) : { draft: d, refused: null };
};

/** A quarter turn. A table that would then stand on another stays as it was. */
export function turn(d: Draft, sel: NonNullable<Selection>): ChangeResult {
  if (sel.type === 'table') {
    const t = d.tables.find((q) => q.id === sel.id);
    if (!t || !t.placed || t.w === t.h) return { draft: d, refused: null };
    const next = rotate(t, d.cols, d.rows);
    const why = whyNot(d, next);
    return why ? { draft: d, refused: why } : { draft: { ...d, tables: d.tables.map((q) => (q.id === t.id ? next : q)) }, refused: null };
  }
  const i = d.items.find((q) => q.id === sel.id);
  return i && i.w !== i.h ? { draft: { ...d, items: d.items.map((q) => (q.id === i.id ? rotate(i, d.cols, d.rows) : q)) }, refused: null } : { draft: d, refused: null };
}

/**
 * Makes a placed table or a shape bigger or smaller. `along` is the change in cells along its long side (a table turned
 * a quarter turn is longer in height, and "longer" still means along it); `across` the change in the thickness of a shape.
 * A round or square table stays as wide as it is long, so it grows by `along` both ways; a long one stays long.
 */
export function grow(d: Draft, sel: NonNullable<Selection>, along: number, across = 0): ChangeResult {
  if (sel.type === 'table') {
    const t = d.tables.find((q) => q.id === sel.id);
    if (!t || !t.placed) return { draft: d, refused: null };
    const horizontal = t.w >= t.h;
    let next = t.shape === 'long'
      ? (horizontal ? resize(t, along, 0, d.cols, d.rows) : resize(t, 0, along, d.cols, d.rows))
      : resize(t, along + across, along + across, d.cols, d.rows);
    if (!shapeFits(t.shape, next.w, next.h)) next = t;
    if (next.w === t.w && next.h === t.h) return { draft: d, refused: null };
    const why = whyNot(d, next);
    return why ? { draft: d, refused: why } : { draft: { ...d, tables: d.tables.map((q) => (q.id === t.id ? next : q)) }, refused: null };
  }
  const i = d.items.find((q) => q.id === sel.id);
  if (!i) return { draft: d, refused: null };
  const horizontal = i.w >= i.h;
  const next = horizontal ? resize(i, along, across, d.cols, d.rows, 60) : resize(i, across, along, d.cols, d.rows, 60);
  return { draft: { ...d, items: d.items.map((q) => (q.id === i.id ? next : q)) }, refused: null };
}

/** Changes the shape of a table, keeping its place where it still fits: its size becomes the usual one for the shape. */
export function setShape(d: Draft, id: string, shape: PlanShape): ChangeResult {
  const t = d.tables.find((q) => q.id === id);
  if (!t || t.shape === shape) return { draft: d, refused: null };
  const size = DEFAULT_SIZE[shape];
  const base = t.shape === 'long' && shape !== 'long' ? { ...t, shape, w: size.w, h: size.h } : t.shape !== 'long' && shape === 'long' ? { ...t, shape, w: size.w, h: size.h } : { ...t, shape };
  const next = t.placed ? keepInRoom(base, d.cols, d.rows) : base;
  const why = t.placed ? whyNot(d, next) : null;
  return why ? { draft: d, refused: why } : { draft: { ...d, tables: d.tables.map((q) => (q.id === id ? next : q)) }, refused: null };
}

export const setSeats = (d: Draft, id: string, seats: number | null): Draft => ({
  ...d, tables: d.tables.map((t) => (t.id === id ? { ...t, seats: seats === null ? null : clamp(Math.round(seats), 1, 40) } : t)),
});

/** Puts a table from the tray on the canvas at the first free place (or at a cell). */
export function place(d: Draft, id: string, at?: { x: number; y: number }): ChangeResult {
  const t = d.tables.find((q) => q.id === id);
  if (!t || t.placed) return { draft: d, refused: null };
  const size = t.shape === 'long' ? DEFAULT_SIZE.long : DEFAULT_SIZE[t.shape];
  const base: PlanTable = { ...t, w: size.w, h: size.h, seats: t.seats ?? DEFAULT_SEATS[t.shape] };
  const spot = at ? { x: at.x, y: at.y } : findFreeSpot(size, placedOf(d), d.items, d.cols, d.rows);
  if (!spot) return { draft: d, refused: 'There is no free place left in the room.' };
  const next = keepInRoom({ ...base, ...spot, placed: true }, d.cols, d.rows);
  const why = whyNot(d, next);
  return why ? { draft: d, refused: why } : { draft: { ...d, tables: d.tables.map((q) => (q.id === id ? next : q)) }, refused: null };
}

/** Takes a table off the canvas, back to the tray: it keeps its number, shape and seats. */
export const unplace = (d: Draft, id: string): Draft => ({ ...d, tables: d.tables.map((t) => (t.id === id ? { ...t, placed: false } : t)) });

let seq = 0;
/** A new shape, put at the first free place. Its id is made here; the database gives it its own when it is saved. */
export function addItem(d: Draft, kind: ItemKind): ChangeResult & { id: string | null } {
  const size = DEFAULT_ITEM_SIZE[kind];
  const w = Math.min(size.w, d.cols);
  const spot = findFreeSpot({ w, h: size.h }, kind === 'door' ? [] : placedOf(d), kind === 'door' ? [] : d.items, d.cols, d.rows);
  if (!spot) return { draft: d, refused: 'There is no free place left in the room.', id: null };
  seq += 1;
  const id = `new-${Date.now().toString(36)}-${seq}`;
  return { draft: { ...d, items: [...d.items, { id, kind, ...spot, w, h: size.h, label: kind === 'bar' ? 'Bar' : null }] }, refused: null, id };
}

export const removeItem = (d: Draft, id: string): Draft => ({ ...d, items: d.items.filter((i) => i.id !== id) });
export const labelItem = (d: Draft, id: string, label: string): Draft => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, label: label.slice(0, 40) || null } : i)) });

/** Changes the size of the room. Refused while a table or a shape would be outside it. */
export function resizeRoom(d: Draft, cols: number, rows: number): ChangeResult {
  const c = clamp(Math.round(cols), MIN_COLS, MAX_COLS);
  const r = clamp(Math.round(rows), MIN_ROWS, MAX_ROWS);
  const outside = [...placedOf(d), ...d.items].some((q) => q.x + q.w > c || q.y + q.h > r);
  if (outside) return { draft: d, refused: 'Move the tables and shapes in first: some are outside the smaller room.' };
  return { draft: { ...d, cols: c, rows: r }, refused: null };
}

// ------------------------------------------------------------------------------------------------ saving

/** The body of admin_save_floor_plan. A table in the tray is sent without a place, so it is un-placed on the server. */
export function planPayload(d: Draft) {
  return {
    cols: d.cols,
    rows: d.rows,
    tables: d.tables.map((t) => (t.placed
      ? { id: t.id, x: t.x, y: t.y, w: t.w, h: t.h, shape: t.shape, seats: t.seats }
      : { id: t.id, x: null, y: null, w: null, h: null, shape: t.shape, seats: t.seats })),
    items: d.items.map((i) => ({ kind: i.kind, x: i.x, y: i.y, w: i.w, h: i.h, label: i.label })),
  };
}
