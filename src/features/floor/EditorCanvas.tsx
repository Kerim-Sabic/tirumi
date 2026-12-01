/**
 * The editor's canvas: a section's room on a grid. A table or a shape is picked by a tap or a click, moved by dragging
 * it (it snaps to the grid cells and stays where it was when it would stand on another table or a wall) or by the arrow
 * keys (Shift: three squares), turned with R, taken off with Delete. A table waiting in the tray is dragged onto the
 * canvas the same way. Touch works: a table is dragged with a finger, and an empty part of the canvas still scrolls it.
 */
import * as React from 'react';
import { Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  blockedBy, clamp, KIND_LABEL, moveTo, placedOf, SHAPE_LABEL, type ChangeResult, type Draft, type PlanItem, type PlanTable, type Selection,
} from './model';
import { cellFor, gridStyle, ItemShape, useElementWidth } from './PlanView';

export const EDITOR_MIN_CELL = 22;
export const EDITOR_MAX_CELL = 40;

interface Drag {
  sel: NonNullable<Selection>;
  /** Where the pointer went down, and where the element was. */
  px: number; py: number; ox: number; oy: number;
  moved: boolean;
  x: number; y: number;
  ok: boolean;
}

export interface TrayDrag { id: string; clientX: number; clientY: number }

export const tableAria = (t: PlanTable): string =>
  `Table ${t.number}, ${SHAPE_LABEL[t.shape].toLowerCase()}${t.seats ? `, ${t.seats} seats` : ''}, column ${t.x + 1}, row ${t.y + 1}. Arrow keys move it one square, Shift and arrows three, R turns it, Delete takes it off the plan.`;
export const itemAria = (i: PlanItem): string =>
  `${KIND_LABEL[i.kind]}${i.label ? ` ${i.label}` : ''}, ${i.w} by ${i.h}, column ${i.x + 1}, row ${i.y + 1}. Arrow keys move it, R turns it, Delete removes it.`;

/** What a table looks like in the editor: its number and how many it seats. */
function EditorFace({ table, cell }: { table: PlanTable; cell: number }) {
  const s = Math.min(table.w, table.h) * cell;
  const wide = table.w >= table.h * 2 && s >= 36;
  return (
    <span className={cn('flex h-full w-full min-w-0 items-center justify-center gap-1.5 leading-none', wide ? 'flex-row' : 'flex-col')}>
      <span className="font-serif font-bold tabular-nums" style={{ fontSize: clamp(s * 0.38, 13, 28) }}>{table.number}</span>
      {table.seats && s >= 36 && (
        <span className="inline-flex items-center gap-0.5 font-sans font-semibold tabular-nums opacity-80" style={{ fontSize: clamp(s * 0.17, 9, 12) }}>
          <Users className="h-[1em] w-[1em]" aria-hidden />{table.seats}
        </span>
      )}
    </span>
  );
}

export default function EditorCanvas({
  draft, selection, onSelect, onChange, onRefused, onKey, trayDrag, canvasRef,
}: {
  draft: Draft;
  selection: Selection;
  onSelect: (s: Selection) => void;
  /** A change to the draft, as one step to undo. */
  onChange: (r: ChangeResult) => void;
  onRefused: (why: string) => void;
  /** A key pressed on a table or a shape that the canvas does not handle itself (turn, remove, size). */
  onKey: (e: React.KeyboardEvent, sel: NonNullable<Selection>) => void;
  trayDrag: TrayDrag | null;
  canvasRef: React.MutableRefObject<{ cellAt: (clientX: number, clientY: number) => { x: number; y: number } | null } | null>;
}) {
  const [wrap, width] = useElementWidth<HTMLDivElement>();
  const inner = React.useRef<HTMLDivElement>(null);
  const cell = cellFor(width, draft.cols, EDITOR_MIN_CELL, EDITOR_MAX_CELL);
  const [drag, setDrag] = React.useState<Drag | null>(null);
  const dragRef = React.useRef<Drag | null>(null);
  dragRef.current = drag;
  // The drag is kept in the ref at once as well as in state: a finger that lifts a frame after its last move must
  // drop the table where that move put it, not where the last drawn frame had it.
  const follow = (next: Drag | null) => { dragRef.current = next; setDrag(next); };

  // The cell under a point on the screen, for dropping a table from the tray.
  React.useImperativeHandle(canvasRef as React.Ref<unknown>, () => ({
    cellAt: (clientX: number, clientY: number) => {
      const el = inner.current;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
      return { x: (clientX - r.left) / cell, y: (clientY - r.top) / cell };
    },
  }), [cell]);

  const rectOf = (sel: NonNullable<Selection>): (PlanTable | PlanItem) | undefined =>
    (sel.type === 'table' ? draft.tables.find((t) => t.id === sel.id) : draft.items.find((i) => i.id === sel.id));

  const down = (e: React.PointerEvent, sel: NonNullable<Selection>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const r = rectOf(sel);
    if (!r) return;
    onSelect(sel);
    try { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); } catch { /* not an active pointer: the drag still follows the element's own events */ }
    follow({ sel, px: e.clientX, py: e.clientY, ox: r.x, oy: r.y, moved: false, x: r.x, y: r.y, ok: true });
  };
  const move = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.px;
    const dy = e.clientY - d.py;
    const moved = d.moved || Math.abs(dx) > 4 || Math.abs(dy) > 4;
    if (!moved) return;
    const r = rectOf(d.sel);
    if (!r) return;
    const x = clamp(d.ox + Math.round(dx / cell), 0, Math.max(draft.cols - r.w, 0));
    const y = clamp(d.oy + Math.round(dy / cell), 0, Math.max(draft.rows - r.h, 0));
    let ok = true;
    if (d.sel.type === 'table') ok = blockedBy({ ...(r as PlanTable), x, y }, placedOf(draft), draft.items) === null;
    follow({ ...d, moved: true, x, y, ok });
  };
  const up = () => {
    const d = dragRef.current;
    follow(null);
    if (!d || !d.moved) return;
    if (d.x === d.ox && d.y === d.oy) return;
    const result = moveTo(draft, d.sel, d.x, d.y);
    if (result.refused) onRefused(result.refused);
    else onChange(result);
  };

  const keydown = (e: React.KeyboardEvent, sel: NonNullable<Selection>) => {
    const step = e.shiftKey ? 3 : 1;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const a = arrows[e.key];
    if (a && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const r = rectOf(sel);
      if (!r) return;
      const result = moveTo(draft, sel, r.x + a[0], r.y + a[1]);
      if (result.refused) onRefused(result.refused); else onChange(result);
      return;
    }
    onKey(e, sel);
  };

  const at = (r: { id: string; x: number; y: number }, sel: NonNullable<Selection>) =>
    (drag && drag.sel.type === sel.type && drag.sel.id === r.id && drag.moved ? { x: drag.x, y: drag.y } : { x: r.x, y: r.y });
  const dragging = (sel: NonNullable<Selection>) => !!drag && drag.moved && drag.sel.type === sel.type && drag.sel.id === sel.id;

  // A table from the tray, on its way: where it would land, drawn as a faint outline.
  const ghost = React.useMemo(() => {
    if (!trayDrag || !inner.current) return null;
    const t = draft.tables.find((q) => q.id === trayDrag.id);
    if (!t) return null;
    const r = inner.current.getBoundingClientRect();
    if (trayDrag.clientX < r.left || trayDrag.clientX > r.right || trayDrag.clientY < r.top || trayDrag.clientY > r.bottom) return null;
    const w = t.shape === 'long' ? 6 : 3;
    const h = t.shape === 'long' ? 2 : 3;
    const x = clamp(Math.round((trayDrag.clientX - r.left) / cell - w / 2), 0, Math.max(draft.cols - w, 0));
    const y = clamp(Math.round((trayDrag.clientY - r.top) / cell - h / 2), 0, Math.max(draft.rows - h, 0));
    return { x, y, w, h, ok: blockedBy({ id: t.id, x, y, w, h }, placedOf(draft), draft.items) === null };
  }, [trayDrag, draft, cell]);

  return (
    <div
      ref={wrap}
      className="overflow-auto overscroll-contain rounded-2xl border border-border/80 bg-muted/30"
      style={{ touchAction: 'pan-x pan-y pinch-zoom', maxHeight: '70vh' }}
      data-testid="plan-canvas-wrap"
    >
      <div
        ref={inner}
        className="relative mx-auto"
        data-testid="plan-canvas"
        data-cell={cell}
        style={{ width: draft.cols * cell, height: draft.rows * cell, ...gridStyle(cell) }}
        onPointerDown={(e) => { if (e.target === e.currentTarget) onSelect(null); }}
      >
        {draft.items.map((i) => {
          const sel = { type: 'item', id: i.id } as const;
          const pos = at(i, sel);
          const on = selection?.type === 'item' && selection.id === i.id;
          return (
            <ItemShape
              key={i.id}
              item={{ ...i, ...pos }}
              cell={cell}
              className={cn('touch-none select-none', on && 'ring-2 ring-primary ring-offset-2 ring-offset-background', dragging(sel) && 'opacity-80')}
            >
              <button
                type="button"
                aria-label={itemAria(i)}
                aria-pressed={on}
                data-plan-edit="item"
                data-kind={i.kind}
                className="absolute inset-0 cursor-grab rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
                onPointerDown={(e) => down(e, sel)}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={() => follow(null)}
                onClick={() => onSelect(sel)}
                onKeyDown={(e) => keydown(e, sel)}
              />
            </ItemShape>
          );
        })}

        {placedOf(draft).map((t) => {
          const sel = { type: 'table', id: t.id } as const;
          const pos = at(t, sel);
          const on = selection?.type === 'table' && selection.id === t.id;
          const bad = dragging(sel) && !drag!.ok;
          return (
            <button
              key={t.id}
              type="button"
              aria-label={tableAria(t)}
              aria-pressed={on}
              data-plan-edit="table"
              data-plan-table={t.number}
              data-x={t.x}
              data-y={t.y}
              data-w={t.w}
              data-h={t.h}
              className={cn(
                'absolute touch-none select-none cursor-grab border-2 bg-card text-foreground shadow-sm active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                t.shape === 'round' ? 'rounded-full' : 'rounded-xl',
                on ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-background' : 'border-[hsl(36_12%_56%)]',
                dragging(sel) && !bad && 'z-10 opacity-90 shadow-lux',
                bad && 'z-10 border-destructive bg-destructive/10 ring-2 ring-destructive',
              )}
              style={{ left: pos.x * cell, top: pos.y * cell, width: t.w * cell, height: t.h * cell }}
              onPointerDown={(e) => down(e, sel)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => follow(null)}
              onClick={() => onSelect(sel)}
              onKeyDown={(e) => keydown(e, sel)}
            >
              <EditorFace table={t} cell={cell} />
            </button>
          );
        })}

        {ghost && (
          <div
            aria-hidden
            data-testid="plan-ghost"
            className={cn('pointer-events-none absolute rounded-xl border-2 border-dashed', ghost.ok ? 'border-primary bg-primary/10' : 'border-destructive bg-destructive/10')}
            style={{ left: ghost.x * cell, top: ghost.y * cell, width: ghost.w * cell, height: ghost.h * cell }}
          />
        )}
      </div>
    </div>
  );
}
