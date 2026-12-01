/**
 * @vitest-environment node
 *
 * The floor plan's geometry: snapping, turning, resizing, collisions, the automatic row for tables with no place, the
 * editor's undo, and what is sent to the database.
 */
import { describe, expect, it } from 'vitest';
import {
  addItem, autoPlace, blockedBy, buildPlan, commit, draftOf, findFreeSpot, grow, hasDrawnPlan, inRoom, keepInRoom, moveTo, nudge, overlaps, place,
  planPayload, redo, removeItem, resize, resizeRoom, rotate, setSeats, setShape, snap, startHistory, trayOf, turn, undo, unplace,
  type Draft, type PlanTable, type RawTable,
} from './model';

const table = (id: string, number: number, over: Partial<PlanTable> = {}): PlanTable => ({
  id, number, seats: 4, shape: 'square', x: 0, y: 0, w: 3, h: 3, placed: true, ...over,
});
const draft = (tables: PlanTable[], over: Partial<Draft> = {}): Draft => ({ cols: 24, rows: 16, tables, items: [], ...over });
const raw = (id: string, n: number, section: string | null, over: Partial<RawTable> = {}): RawTable => ({
  id, table_number: n, section_id: section, seats: null, plan_x: null, plan_y: null, plan_w: null, plan_h: null, plan_shape: null, ...over,
});

describe('snapping and the room', () => {
  it('snaps a pixel position to the nearest cell', () => {
    expect(snap(0, 24)).toBe(0);
    expect(snap(11, 24)).toBe(0);
    expect(snap(12, 24)).toBe(1);
    expect(snap(59, 24)).toBe(2);
    expect(snap(-30, 24)).toBe(-1);
  });

  it('keeps a rectangle inside the room, and says whether it is', () => {
    expect(keepInRoom({ x: 30, y: -4, w: 3, h: 3 }, 24, 16)).toEqual({ x: 21, y: 0, w: 3, h: 3 });
    expect(keepInRoom({ x: 5, y: 15, w: 3, h: 3 }, 24, 16)).toEqual({ x: 5, y: 13, w: 3, h: 3 });
    expect(inRoom({ x: 21, y: 13, w: 3, h: 3 }, 24, 16)).toBe(true);
    expect(inRoom({ x: 22, y: 13, w: 3, h: 3 }, 24, 16)).toBe(false);
  });

  it('knows overlap from touching', () => {
    expect(overlaps({ x: 0, y: 0, w: 3, h: 3 }, { x: 2, y: 2, w: 3, h: 3 })).toBe(true);
    expect(overlaps({ x: 0, y: 0, w: 3, h: 3 }, { x: 3, y: 0, w: 3, h: 3 })).toBe(false);
    expect(overlaps({ x: 0, y: 0, w: 3, h: 3 }, { x: 0, y: 3, w: 3, h: 3 })).toBe(false);
  });
});

describe('turning and resizing', () => {
  it('turns a long table a quarter turn about its centre, and back', () => {
    const t = { x: 4, y: 4, w: 6, h: 2 };
    const r = rotate(t, 24, 16);
    expect(r).toMatchObject({ w: 2, h: 6, x: 6, y: 2 });
    expect(rotate(r, 24, 16)).toEqual(t);
  });

  it('keeps a turned table inside the room', () => {
    expect(rotate({ x: 20, y: 0, w: 4, h: 1 }, 24, 16)).toMatchObject({ w: 1, h: 4 });
    const r = rotate({ x: 0, y: 14, w: 1, h: 2 }, 24, 16);
    expect(inRoom(r, 24, 16)).toBe(true);
  });

  it('resizes within the limits and the room', () => {
    expect(resize({ x: 0, y: 0, w: 6, h: 2 }, 3, 0, 24, 16)).toMatchObject({ w: 9, h: 2 });
    expect(resize({ x: 0, y: 0, w: 11, h: 2 }, 5, 0, 24, 16)).toMatchObject({ w: 12 });
    expect(resize({ x: 0, y: 0, w: 2, h: 2 }, -5, -5, 24, 16)).toMatchObject({ w: 1, h: 1 });
    expect(resize({ x: 20, y: 0, w: 3, h: 3 }, 5, 0, 24, 16)).toMatchObject({ w: 8, x: 16 });
  });
});

describe('where a table may stand', () => {
  it('refuses another table, and a wall, but not a door', () => {
    const tables = [{ id: 'a', x: 0, y: 0, w: 3, h: 3 }];
    expect(blockedBy({ id: 'b', x: 2, y: 2, w: 3, h: 3 }, tables, [])).toBe('tables');
    expect(blockedBy({ id: 'a', x: 1, y: 1, w: 3, h: 3 }, tables, [])).toBeNull(); // itself
    const items = [{ kind: 'wall' as const, x: 8, y: 0, w: 1, h: 10 }, { kind: 'door' as const, x: 3, y: 10, w: 3, h: 1 }];
    expect(blockedBy({ id: 'b', x: 7, y: 2, w: 3, h: 3 }, tables, items)).toBe('a wall');
    expect(blockedBy({ id: 'b', x: 3, y: 9, w: 3, h: 3 }, tables, items)).toBeNull();
  });

  it('finds the first free place, left to right and top to bottom', () => {
    const tables = [{ x: 0, y: 0, w: 3, h: 3 }, { x: 3, y: 0, w: 3, h: 3 }];
    expect(findFreeSpot({ w: 3, h: 3 }, tables, [], 24, 16)).toEqual({ x: 6, y: 0 });
    expect(findFreeSpot({ w: 3, h: 3 }, tables, [{ kind: 'wall', x: 6, y: 0, w: 2, h: 1 }], 24, 16)).toEqual({ x: 8, y: 0 });
    expect(findFreeSpot({ w: 25, h: 3 }, [], [], 24, 16)).toBeNull();
    const full = Array.from({ length: 8 }, (_, i) => ({ x: i * 3, y: 0, w: 3, h: 16 }));
    expect(findFreeSpot({ w: 3, h: 3 }, full, [], 24, 16)).toBeNull();
  });
});

describe('tables with no place of their own', () => {
  it('go in rows of their own in number order, one cell apart, below everything else', () => {
    const rows = autoPlace([
      { id: 'c', number: 3, seats: null, shape: 'square' }, { id: 'a', number: 1, seats: null, shape: 'round' }, { id: 'b', number: 2, seats: null, shape: 'long' },
    ], 5, 24);
    expect(rows.map((t) => [t.number, t.x, t.y, t.w, t.h, t.placed])).toEqual([[1, 0, 5, 3, 3, false], [2, 4, 5, 3, 3, false], [3, 8, 5, 3, 3, false]]);
    expect(rows[1].shape).toBe('square');
  });

  it('wrap to the next row when the room is narrow', () => {
    const rows = autoPlace(Array.from({ length: 5 }, (_, i) => ({ id: `t${i}`, number: i + 1, seats: null, shape: 'square' as const })), 0, 12);
    expect(rows.map((t) => [t.x, t.y])).toEqual([[0, 0], [4, 0], [8, 0], [0, 4], [4, 4]]);
  });

  it('are what a restaurant that never opened the editor sees: every table, in a row, in its section', () => {
    const plan = buildPlan(
      [{ id: 's1', name: 'Terrace', color: '#B0641F', sort_order: 1 }, { id: 's2', name: 'Inside', color: null, sort_order: 2 }],
      [raw('t1', 1, 's1'), raw('t2', 2, 's1'), raw('t3', 3, 's2'), raw('t4', 4, null)],
      []);
    expect(plan.map((s) => [s.name, s.tables.map((t) => t.number)])).toEqual([['Terrace', [1, 2]], ['Inside', [3]], ['Other tables', [4]]]);
    expect(plan.every((s) => s.tables.every((t) => !t.placed))).toBe(true);
    expect(hasDrawnPlan(plan)).toBe(false);
  });

  it('go below the tables and shapes that have a place, and the room grows to hold them', () => {
    const plan = buildPlan(
      [{ id: 's1', name: 'Terrace', color: null, sort_order: 1, plan_cols: 24, plan_rows: 8 }],
      [raw('t1', 1, 's1', { plan_x: 2, plan_y: 1, plan_w: 3, plan_h: 3, plan_shape: 'round', seats: 4 }), raw('t2', 2, 's1'), raw('t3', 3, 's1')],
      [{ id: 'i1', section_id: 's1', kind: 'bar', x: 0, y: 6, w: 6, h: 2, label: 'Bar' }]);
    const [s] = plan;
    expect(s.tables.find((t) => t.number === 1)).toMatchObject({ placed: true, shape: 'round', seats: 4, x: 2, y: 1 });
    expect(s.tables.find((t) => t.number === 2)).toMatchObject({ placed: false, x: 0, y: 9 });
    expect(s.rows).toBeGreaterThanOrEqual(12);
    // The screens draw the longer room; the editor's room is the one that was saved, so a loose table does not lengthen it.
    expect(s.roomRows).toBe(8);
    expect(draftOf(s).rows).toBe(8);
    expect(hasDrawnPlan(plan)).toBe(true);
  });

  it('leaves out a section with nothing in it, and takes tables of an unknown section as "Other tables"', () => {
    const plan = buildPlan([{ id: 's1', name: 'Empty', color: null }], [raw('t1', 1, 'gone')], []);
    expect(plan.map((s) => s.name)).toEqual(['Other tables']);
  });
});

describe('the editor changes', () => {
  const d0 = draft([table('a', 1, { x: 0, y: 0 }), table('b', 2, { x: 6, y: 0 })]);

  it('moves a table to a cell, and keeps it in the room', () => {
    expect(moveTo(d0, { type: 'table', id: 'a' }, 2, 5).draft.tables[0]).toMatchObject({ x: 2, y: 5 });
    expect(moveTo(d0, { type: 'table', id: 'a' }, 40, 40).draft.tables[0]).toMatchObject({ x: 21, y: 13 });
  });

  it('refuses a move onto another table or a wall, and says why, and changes nothing', () => {
    const r = moveTo(d0, { type: 'table', id: 'a' }, 5, 1);
    expect(r.draft).toBe(d0);
    expect(r.refused).toMatch(/cannot stand on each other/);
    const walled = { ...d0, items: [{ id: 'w', kind: 'wall' as const, x: 10, y: 0, w: 1, h: 8, label: null }] };
    expect(moveTo(walled, { type: 'table', id: 'a' }, 9, 1).refused).toMatch(/wall or the bar/);
  });

  it('nudges by a cell with the arrow keys, and stops at the edge', () => {
    expect(nudge(d0, { type: 'table', id: 'a' }, 1, 0).draft.tables[0]).toMatchObject({ x: 1, y: 0 });
    expect(nudge(d0, { type: 'table', id: 'a' }, -1, 0).draft.tables[0]).toMatchObject({ x: 0 });
    expect(nudge(d0, { type: 'table', id: 'a' }, 0, 1).draft.tables[0]).toMatchObject({ y: 1 });
  });

  it('turns a long table, and does nothing to a round one', () => {
    const d = draft([table('a', 1, { shape: 'long', w: 6, h: 2, x: 4, y: 4 })]);
    expect(turn(d, { type: 'table', id: 'a' }).draft.tables[0]).toMatchObject({ w: 2, h: 6 });
    expect(turn(d0, { type: 'table', id: 'a' }).draft).toBe(d0);
  });

  it('will not turn a table onto another', () => {
    const d = draft([table('a', 1, { shape: 'long', w: 6, h: 2, x: 0, y: 4 }), table('b', 2, { x: 2, y: 2 })]);
    expect(turn(d, { type: 'table', id: 'a' })).toMatchObject({ refused: expect.stringMatching(/cannot stand on each other/) });
  });

  it('makes a long table longer, and a round table bigger, and keeps each its shape', () => {
    const d = draft([table('a', 1, { shape: 'long', w: 6, h: 2 }), table('b', 2, { x: 0, y: 6 })]);
    expect(grow(d, { type: 'table', id: 'a' }, 2, 0).draft.tables[0]).toMatchObject({ w: 8, h: 2 });
    expect(grow(d, { type: 'table', id: 'a' }, -10, 0).draft.tables[0]).toMatchObject({ w: 1 });
    expect(grow(d, { type: 'table', id: 'a' }, -10, 0).draft.tables[0].shape).toBe('long');
    const bigger = grow(d, { type: 'table', id: 'b' }, 1, 0).draft.tables[1];
    expect(bigger).toMatchObject({ w: 4, h: 4 });
    expect(grow(d, { type: 'table', id: 'b' }, -1, 0).draft.tables[1]).toMatchObject({ w: 2, h: 2 });
  });

  it('makes a long table longer along its length, however it is turned', () => {
    const d = draft([table('a', 1, { shape: 'long', w: 2, h: 6, x: 4, y: 4 })]);
    expect(grow(d, { type: 'table', id: 'a' }, 2).draft.tables[0]).toMatchObject({ w: 2, h: 8 });
    expect(grow(d, { type: 'table', id: 'a' }, -1).draft.tables[0]).toMatchObject({ w: 2, h: 5 });
  });

  it('makes a shape longer along its length and thicker across it, whichever way it lies', () => {
    const wall = { id: 'w', kind: 'wall' as const, x: 2, y: 2, w: 8, h: 1, label: null };
    const horizontal = draft([], { items: [wall] });
    expect(grow(horizontal, { type: 'item', id: 'w' }, 2, 0).draft.items[0]).toMatchObject({ w: 10, h: 1 });
    expect(grow(horizontal, { type: 'item', id: 'w' }, 0, 1).draft.items[0]).toMatchObject({ w: 8, h: 2 });
    const vertical = draft([], { items: [{ ...wall, w: 1, h: 8 }] });
    expect(grow(vertical, { type: 'item', id: 'w' }, 2, 0).draft.items[0]).toMatchObject({ w: 1, h: 10 });
    expect(grow(vertical, { type: 'item', id: 'w' }, 0, 1).draft.items[0]).toMatchObject({ w: 2, h: 8 });
  });

  it('refuses growing onto a neighbour', () => {
    const d = draft([table('a', 1, { x: 0, y: 0 }), table('b', 2, { x: 3, y: 0 })]);
    expect(grow(d, { type: 'table', id: 'a' }, 1, 0).refused).toMatch(/cannot stand on each other/);
  });

  it('changes a shape to the usual size of that shape', () => {
    const r = setShape(d0, 'a', 'long').draft.tables[0];
    expect(r).toMatchObject({ shape: 'long', w: 6, h: 2 });
    expect(setShape(draft([r]), 'a', 'round').draft.tables[0]).toMatchObject({ shape: 'round', w: 3, h: 3 });
    expect(setShape(d0, 'a', 'round').draft.tables[0]).toMatchObject({ shape: 'round', w: 3, h: 3 });
  });

  it('refuses a shape that would not fit where the table stands', () => {
    const d = draft([table('a', 1, { x: 0, y: 0 }), table('b', 2, { x: 4, y: 0 })]);
    expect(setShape(d, 'a', 'long').refused).toMatch(/cannot stand on each other/);
  });

  it('sets seats between 1 and 40, or none', () => {
    expect(setSeats(d0, 'a', 6).tables[0].seats).toBe(6);
    expect(setSeats(d0, 'a', 99).tables[0].seats).toBe(40);
    expect(setSeats(d0, 'a', 0).tables[0].seats).toBe(1);
    expect(setSeats(d0, 'a', null).tables[0].seats).toBeNull();
  });

  it('puts a table from the tray on the first free place, takes it back, and keeps its seats', () => {
    const d = draft([table('a', 1), table('b', 2, { placed: false, seats: null })]);
    expect(trayOf(d).map((t) => t.number)).toEqual([2]);
    const placed = place(d, 'b').draft;
    expect(placed.tables[1]).toMatchObject({ placed: true, x: 3, y: 0, w: 3, h: 3, seats: 4 });
    const back = unplace(placed, 'b');
    expect(back.tables[1].placed).toBe(false);
    expect(back.tables[1].seats).toBe(4);
  });

  it('puts a table from the tray where it was dropped, or refuses', () => {
    const d = draft([table('a', 1), table('b', 2, { placed: false })]);
    expect(place(d, 'b', { x: 10, y: 5 }).draft.tables[1]).toMatchObject({ x: 10, y: 5 });
    expect(place(d, 'b', { x: 1, y: 1 })).toMatchObject({ refused: expect.stringMatching(/cannot stand on each other/) });
  });

  it('adds a shape at a free place, and removes it', () => {
    const r = addItem(d0, 'bar');
    expect(r.draft.items).toHaveLength(1);
    expect(r.draft.items[0]).toMatchObject({ kind: 'bar', w: 6, h: 2, label: 'Bar' });
    expect(overlaps(r.draft.items[0], d0.tables[0])).toBe(false);
    expect(removeItem(r.draft, r.id!).items).toEqual([]);
    expect(addItem(r.draft, 'wall').id).not.toBe(r.id);
  });

  it('changes the size of the room, but not under a table or a shape', () => {
    const d = draft([table('a', 1, { x: 18, y: 10 })]);
    expect(resizeRoom(d, 30, 20).draft).toMatchObject({ cols: 30, rows: 20 });
    expect(resizeRoom(d, 20, 12).refused).toMatch(/outside the smaller room/);
    expect(resizeRoom(d, 3, 3).refused).not.toBeNull();
    expect(resizeRoom(draft([]), 3, 99).draft).toMatchObject({ cols: 8, rows: 40 });
  });
});

describe('undo and redo', () => {
  const a = draft([table('a', 1)]);

  it('steps back and forward, and a new change drops what was undone', () => {
    let h = startHistory(a);
    h = commit(h, moveTo(h.present, { type: 'table', id: 'a' }, 5, 5).draft);
    h = commit(h, moveTo(h.present, { type: 'table', id: 'a' }, 9, 9).draft);
    expect(h.present.tables[0]).toMatchObject({ x: 9, y: 9 });
    h = undo(h);
    expect(h.present.tables[0]).toMatchObject({ x: 5, y: 5 });
    h = undo(h);
    expect(h.present).toEqual(a);
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present.tables[0]).toMatchObject({ x: 5, y: 5 });
    h = commit(h, moveTo(h.present, { type: 'table', id: 'a' }, 7, 7).draft);
    expect(h.future).toEqual([]);
    expect(redo(h)).toBe(h);
  });

  it('does not count a change that changed nothing', () => {
    const h = startHistory(a);
    expect(commit(h, { ...a, tables: a.tables.map((t) => ({ ...t })) })).toBe(h);
  });

  it('keeps at most 100 steps', () => {
    let h = startHistory(a);
    for (let i = 0; i < 130; i += 1) h = commit(h, moveTo(h.present, { type: 'table', id: 'a' }, i % 20, 0).draft);
    expect(h.past.length).toBeLessThanOrEqual(100);
  });
});

describe('what is saved', () => {
  it('sends a placed table with its place, a tray table without one, and the shapes', () => {
    const d: Draft = {
      cols: 24, rows: 16,
      tables: [table('a', 1, { shape: 'round', x: 2, y: 3, seats: 4 }), table('b', 2, { placed: false, seats: null })],
      items: [{ id: 'new-1', kind: 'bar', x: 0, y: 0, w: 6, h: 2, label: 'Bar' }],
    };
    expect(planPayload(d)).toEqual({
      cols: 24, rows: 16,
      tables: [{ id: 'a', x: 2, y: 3, w: 3, h: 3, shape: 'round', seats: 4 }, { id: 'b', x: null, y: null, w: null, h: null, shape: 'square', seats: null }],
      items: [{ kind: 'bar', x: 0, y: 0, w: 6, h: 2, label: 'Bar' }],
    });
  });
});
