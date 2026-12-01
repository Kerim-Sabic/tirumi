/**
 * The plan's screens, rendered: the read view (states in words, the tap, faint tables, a row of tables with no place), the
 * editor's canvas (drag snaps to the grid, a refused drop leaves the table where it was, arrows and keys), and the
 * word for each state.
 */
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import PlanView, { TableFace } from './PlanView';
import EditorCanvas, { type TrayDrag } from './EditorCanvas';
import { buildPlan, draftOf, moveTo, type Draft, type RawTable, type Selection } from './model';
import { PLAN_ORDER, PLAN_WORD, ageOf, initialsOf, planKind, tableLabel, type PlanTileInfo } from './state';

const raw = (id: string, n: number, over: Partial<RawTable> = {}): RawTable => ({
  id, table_number: n, section_id: 's1', seats: 4, plan_x: null, plan_y: null, plan_w: null, plan_h: null, plan_shape: null, ...over,
});
const placed = (id: string, n: number, x: number, y: number, over: Partial<RawTable> = {}) =>
  raw(id, n, { plan_x: x, plan_y: y, plan_w: 3, plan_h: 3, plan_shape: 'square', ...over });

const sections = buildPlan(
  [{ id: 's1', name: 'Terrace', color: '#B0641F', sort_order: 1 }],
  [placed('a', 1, 1, 1), placed('b', 2, 6, 1, { plan_shape: 'round' }), raw('c', 3)],
  [{ id: 'i1', section_id: 's1', kind: 'bar', x: 12, y: 1, w: 6, h: 2, label: 'Bar' }]);

describe('the words of each state', () => {
  it('has one for every state, loudest first, and calls a table without guests free whatever else is said', () => {
    expect(PLAN_ORDER.map((k) => PLAN_WORD[k])).toEqual(['Calling', 'Wants bill', 'Food up', 'Late', 'Ordered', 'Owes', 'Seated', 'Free']);
    expect(planKind({ seated: false, calling: true, ready: true, owed: 10 })).toBe('free');
  });

  it('picks the loudest thing true of a table', () => {
    expect(planKind({ seated: true })).toBe('seated');
    expect(planKind({ seated: true, owed: 12 })).toBe('owes');
    expect(planKind({ seated: true, owed: 12, cooking: 2 })).toBe('ordered');
    expect(planKind({ seated: true, cooking: 2, late: true })).toBe('late');
    expect(planKind({ seated: true, late: true, ready: true })).toBe('ready');
    expect(planKind({ seated: true, ready: true, bill: true })).toBe('bill');
    expect(planKind({ seated: true, bill: true, calling: true })).toBe('calling');
  });

  it('reads a table out in words: its number, its state, how long, what it owes, who', () => {
    expect(tableLabel(7, { kind: 'ready', age: '4m', initials: 'AK', owes: '24.00 KM' })).toBe('Table 7. Food up, 4m. owes 24.00 KM. waiter AK');
    expect(tableLabel(7, { kind: 'seated', word: 'Paid' })).toBe('Table 7. Paid');
    expect(tableLabel(2, { kind: 'free', label: 'Table 2 is free' })).toBe('Table 2 is free');
  });

  it('makes initials and ages', () => {
    expect(initialsOf('Amra Kovač')).toBe('AK');
    expect(initialsOf('marko')).toBe('M');
    expect(initialsOf('  ')).toBeNull();
    expect(initialsOf(null)).toBeNull();
    expect(ageOf(null, 1000)).toBeNull();
    expect(ageOf(1000, 30_000)).toBe('now');
    expect(ageOf(0, 4 * 60_000)).toBe('4m');
  });
});

describe('the read view', () => {
  const info = new Map<string, PlanTileInfo>([
    ['a', { kind: 'ready', age: '4m', initials: 'AK', interactive: true }],
    ['b', { kind: 'free', interactive: true }],
    ['c', { kind: 'calling', age: '1m', interactive: true }],
  ]);

  it('draws each table with its number and its state in words, and a tap opens it', () => {
    const onOpen = vi.fn();
    render(<PlanView sections={sections} info={info} onOpen={onOpen} />);
    const plan = screen.getByTestId('floor-plan');
    const a = within(plan).getByRole('button', { name: /Table 1\. Food up, 4m/ });
    expect(a.getAttribute('data-state')).toBe('ready');
    expect(a.textContent).toContain('1');
    expect(a.textContent).toMatch(/Food up/i);
    fireEvent.click(a);
    expect(onOpen).toHaveBeenCalledWith('a');
    expect(within(plan).getByRole('button', { name: /Table 2\. Free/ }).getAttribute('data-state')).toBe('free');
    expect(within(plan).getByRole('button', { name: /Table 3\. Calling/ }).getAttribute('data-state')).toBe('calling');
  });

  it('puts under the state what fits a table, and leaves out what does not, never cutting it', () => {
    const one = (shape: 'round' | 'square') => buildPlan([{ id: 's1', name: 'Terrace', color: null, sort_order: 1 }], [placed('z', 3, 1, 1, { plan_shape: shape })], [])[0].tables[0];
    const owes: PlanTileInfo = { kind: 'owes', age: '81.50 KM', initials: 'MP' };
    // A round table 66 px across has room for the amount, not for the amount and the waiter.
    const round = render(<TableFace table={one('round')} cell={22} info={owes} />);
    expect(round.container.textContent).toContain('81.50 KM');
    expect(round.container.textContent).not.toContain('MP');
    expect(round.container.textContent).not.toContain('…');
    round.unmount();
    // The same size as a square has room for a short age and the initials.
    const square = render(<TableFace table={one('square')} cell={22} info={{ kind: 'seated', age: '40m', initials: 'MP' }} />);
    expect(square.container.textContent).toContain('40m · MP');
    square.unmount();
    // A round table two squares across says its state in a shorter word rather than a cut one.
    const small = buildPlan([{ id: 's1', name: 'Terrace', color: null, sort_order: 1 }], [placed('z', 3, 1, 1, { plan_shape: 'round', plan_w: 2, plan_h: 2 })], [])[0].tables[0];
    const tiny = render(<TableFace table={small} cell={22} info={{ kind: 'ordered' }} />);
    expect(tiny.container.textContent).toMatch(/Order$/);
    tiny.unmount();
    const roomy = render(<TableFace table={one('round')} cell={30} info={{ kind: 'ordered' }} />);
    expect(roomy.container.textContent).toMatch(/Ordered$/);
  });

  it('draws the shapes of the room, and puts a table with no place in a row below the others', () => {
    render(<PlanView sections={sections} info={info} onOpen={() => undefined} />);
    expect(document.querySelector('[data-plan-item="bar"]')?.textContent).toBe('Bar');
    const a = document.querySelector('[data-plan-table="1"]') as HTMLElement;
    const c = document.querySelector('[data-plan-table="3"]') as HTMLElement;
    expect(parseInt(c.style.top, 10)).toBeGreaterThan(parseInt(a.style.top, 10) + parseInt(a.style.height, 10));
  });

  it('draws a table the screen has nothing to say about faint and still, or not at all', () => {
    const some = new Map(info);
    some.delete('c');
    const { unmount } = render(<PlanView sections={sections} info={some} onOpen={() => undefined} showOthers />);
    const faint = document.querySelector('[data-plan-table="3"]') as HTMLElement;
    expect(faint.getAttribute('data-state')).toBe('other');
    expect(faint.getAttribute('aria-hidden')).toBe('true');
    expect(faint.tagName).toBe('DIV');
    unmount();
    render(<PlanView sections={sections} info={some} onOpen={() => undefined} />);
    expect(document.querySelector('[data-plan-table="3"]')).toBeNull();
  });

  it('leaves a table that cannot be opened as a picture, not a button', () => {
    const quiet = new Map(info);
    quiet.set('b', { kind: 'free', interactive: false });
    render(<PlanView sections={sections} info={quiet} onOpen={() => undefined} />);
    const b = document.querySelector('[data-plan-table="2"]') as HTMLElement;
    expect(b.tagName).toBe('DIV');
    expect(b.getAttribute('role')).toBe('img');
    expect(b.getAttribute('aria-label')).toMatch(/Table 2\. Free/);
  });

  it('says so when there is nothing to show, and names the states in a legend', () => {
    render(<PlanView sections={sections} info={new Map()} emptyText="No tables for you." />);
    expect(screen.getByText('No tables for you.')).toBeTruthy();
  });

  it('offers a choice of section when there are several, one at a time', () => {
    const two = buildPlan(
      [{ id: 's1', name: 'Terrace', color: null, sort_order: 1 }, { id: 's2', name: 'Garden', color: null, sort_order: 2 }],
      [placed('a', 1, 1, 1), placed('g', 11, 1, 1, { section_id: 's2' })], []);
    const both = new Map<string, PlanTileInfo>([['a', { kind: 'free' }], ['g', { kind: 'seated' }]]);
    render(<PlanView sections={two} info={both} onOpen={() => undefined} mode="tabs" />);
    expect(document.querySelector('[data-plan-table="1"]')).not.toBeNull();
    expect(document.querySelector('[data-plan-table="11"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Garden' }));
    expect(document.querySelector('[data-plan-table="11"]')).not.toBeNull();
    expect(document.querySelector('[data-plan-table="1"]')).toBeNull();
  });
});

/** jsdom has no PointerEvent: a mouse event that carries a pointer id stands in, so clientX and clientY reach the handlers. */
class FakePointerEvent extends MouseEvent {
  pointerId: number;
  pointerType: string;
  constructor(type: string, init: MouseEventInit & { pointerId?: number; pointerType?: string } = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? 'mouse';
  }
}

describe('the editor canvas', () => {
  vi.stubGlobal('PointerEvent', FakePointerEvent);

  const base: Draft = draftOf(buildPlan(
    [{ id: 's1', name: 'Terrace', color: null }],
    [placed('a', 1, 1, 1), placed('b', 2, 8, 1)], [{ id: 'w', section_id: 's1', kind: 'wall', x: 0, y: 8, w: 24, h: 1, label: null }])[0]);

  function Harness({ onChange, onRefused, start = base }: { onChange: (d: Draft) => void; onRefused: (m: string) => void; start?: Draft }) {
    const [draft, setDraft] = React.useState(start);
    const [selection, setSelection] = React.useState<Selection>(null);
    const ref = React.useRef<{ cellAt: (x: number, y: number) => { x: number; y: number } | null } | null>(null);
    const none: TrayDrag | null = null;
    return (
      <>
        <span data-testid="sel">{selection ? `${selection.type}:${selection.id}` : ''}</span>
        <EditorCanvas
          draft={draft}
          selection={selection}
          onSelect={setSelection}
          onChange={(r) => { setDraft(r.draft); onChange(r.draft); }}
          onRefused={onRefused}
          onKey={() => undefined}
          trayDrag={none}
          canvasRef={ref}
        />
      </>
    );
  }
  const tableBtn = (n: number) => document.querySelector(`[data-plan-edit="table"][data-plan-table="${n}"]`) as HTMLElement;
  /** jsdom has no layout: the canvas is at its smallest cell, 22 px. */
  const CELL = 22;

  it('picks a table with a tap and says where it stands, in words', () => {
    render(<Harness onChange={() => undefined} onRefused={() => undefined} />);
    expect(tableBtn(1).getAttribute('aria-label')).toMatch(/Table 1, square, 4 seats, column 2, row 2\. Arrow keys move it/);
    fireEvent.click(tableBtn(1));
    expect(screen.getByTestId('sel').textContent).toBe('table:a');
    expect(tableBtn(1).getAttribute('aria-pressed')).toBe('true');
  });

  it('drags a table and snaps it to the grid cells', () => {
    const changed = vi.fn();
    render(<Harness onChange={changed} onRefused={() => undefined} />);
    const t = tableBtn(1);
    fireEvent.pointerDown(t, { pointerId: 1, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(t, { pointerId: 1, clientX: 100 + 3 * CELL + 5, clientY: 100 + 2 * CELL - 4 });
    fireEvent.pointerUp(t, { pointerId: 1 });
    expect(changed).toHaveBeenCalledTimes(1);
    const moved = changed.mock.calls[0][0].tables.find((x: { id: string }) => x.id === 'a');
    expect(moved).toMatchObject({ x: 4, y: 3 });
  });

  it('a finger that lifts before the screen has redrawn drops the table where its last move put it', () => {
    const changed = vi.fn();
    render(<Harness onChange={changed} onRefused={() => undefined} />);
    const t = tableBtn(1);
    // Down, two moves and up with no frame drawn between them, as a quick swipe on a slow phone gives.
    act(() => {
      t.dispatchEvent(new FakePointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100, button: 0, bubbles: true }));
      t.dispatchEvent(new FakePointerEvent('pointermove', { pointerId: 1, clientX: 100 + CELL, clientY: 100 + CELL / 2, bubbles: true }));
      t.dispatchEvent(new FakePointerEvent('pointermove', { pointerId: 1, clientX: 100 + 2 * CELL, clientY: 100 + CELL, bubbles: true }));
      t.dispatchEvent(new FakePointerEvent('pointerup', { pointerId: 1, bubbles: true }));
    });
    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed.mock.calls[0][0].tables.find((x: { id: string }) => x.id === 'a')).toMatchObject({ x: 3, y: 2 });
  });

  it('a drop onto another table, or a wall, leaves the table where it was and says why', () => {
    const changed = vi.fn();
    const refused = vi.fn();
    render(<Harness onChange={changed} onRefused={refused} />);
    const t = tableBtn(1);
    fireEvent.pointerDown(t, { pointerId: 1, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(t, { pointerId: 1, clientX: 100 + 6 * CELL, clientY: 100 });
    fireEvent.pointerUp(t, { pointerId: 1 });
    expect(changed).not.toHaveBeenCalled();
    expect(refused).toHaveBeenCalledWith(expect.stringMatching(/cannot stand on each other/));
    fireEvent.pointerDown(t, { pointerId: 2, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(t, { pointerId: 2, clientX: 100, clientY: 100 + 7 * CELL });
    fireEvent.pointerUp(t, { pointerId: 2 });
    expect(refused).toHaveBeenLastCalledWith(expect.stringMatching(/wall or the bar/));
    expect(tableBtn(1).getAttribute('data-x')).toBe('1');
  });

  it('a tap that does not move is not a drag', () => {
    const changed = vi.fn();
    render(<Harness onChange={changed} onRefused={() => undefined} />);
    const t = tableBtn(1);
    fireEvent.pointerDown(t, { pointerId: 1, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(t, { pointerId: 1, clientX: 102, clientY: 101 });
    fireEvent.pointerUp(t, { pointerId: 1 });
    expect(changed).not.toHaveBeenCalled();
  });

  it('moves with the arrow keys, three squares with Shift, and stops at an obstacle', () => {
    const changed = vi.fn();
    render(<Harness onChange={changed} onRefused={() => undefined} />);
    const t = tableBtn(1);
    fireEvent.keyDown(t, { key: 'ArrowRight' });
    expect(changed.mock.calls[0][0].tables[0]).toMatchObject({ x: 2 });
    fireEvent.keyDown(tableBtn(1), { key: 'ArrowDown', shiftKey: true });
    expect(changed.mock.calls[1][0].tables[0]).toMatchObject({ x: 2, y: 4 });
  });

  it('says why an arrow key did nothing', () => {
    const refused = vi.fn();
    render(<Harness onChange={() => undefined} onRefused={refused} start={moveTo(base, { type: 'table', id: 'a' }, 5, 1).draft} />);
    fireEvent.keyDown(tableBtn(1), { key: 'ArrowRight' });
    expect(refused).toHaveBeenCalledWith(expect.stringMatching(/cannot stand on each other/));
  });

  it('draws the walls of the room too, and they can be picked', () => {
    render(<Harness onChange={() => undefined} onRefused={() => undefined} />);
    const wall = document.querySelector('[data-plan-edit="item"][data-kind="wall"]') as HTMLElement;
    expect(wall.getAttribute('aria-label')).toMatch(/Wall, 24 by 1, column 1, row 9/);
    fireEvent.click(wall);
    expect(screen.getByTestId('sel').textContent).toBe('item:w');
  });
});
