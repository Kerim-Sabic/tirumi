/**
 * The room as it is, for every screen that only reads the plan: each section's canvas with its walls and bar, and a
 * table where it stands, in the state's look, with its number, its state in words, how long, and the waiter's
 * initials. Tapping a table calls `onOpen`, the same action the screen's list does for that table.
 *
 * Tables the screen has nothing to say about are drawn faint (`showOthers`) or left out. A table that has no place of
 * its own yet is in a row below the others (src/features/floor/model.ts), so it is still there to tap.
 */
import * as React from 'react';
import { Grid3x3 } from 'lucide-react';
import { toneGlow } from '@/components/staff/status-tone';
import { cn } from '@/lib/utils';
import type { ItemKind, PlanItem, PlanSection, PlanTable } from './model';
import { PLAN_LEGEND, PLAN_LOOK, PLAN_SHORT, PLAN_TINY, PLAN_WORD, isLoud, tableLabel, type PlanKind, type PlanTileInfo } from './state';

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/** The width of an element, kept up to date. */
export function useElementWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = React.useRef<T>(null);
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setWidth(el.clientWidth);
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** The size of one cell in pixels for a room this wide: as large as fits, never below `min` (then the room scrolls), never above `max`. */
export const cellFor = (width: number, cols: number, min: number, max: number): number => clamp(width > 0 ? Math.floor(width / cols) : min, min, max);

const ITEM_LOOK: Record<ItemKind, string> = {
  wall: 'rounded-[3px] bg-foreground/70',
  bar: 'rounded-lg border-2 border-foreground/35 bg-foreground/[0.08] text-foreground/80',
  door: 'rounded-[3px] border-2 border-dashed border-foreground/45 bg-background text-foreground/60',
  pillar: 'rounded-full bg-foreground/55',
};

/** A wall, a bar counter, a door or a pillar. */
export const ItemShape = ({ item, cell, className, style, children }: { item: PlanItem; cell: number; className?: string; style?: React.CSSProperties; children?: React.ReactNode }) => {
  const label = item.kind === 'wall' ? '' : item.label ?? (item.kind === 'door' ? 'Door' : '');
  // A tall, narrow shape (a gate one square wide) reads its name downwards rather than cut to a letter.
  const downwards = label !== '' && item.h > item.w && item.w * cell < label.length * 7.5 + 8;
  return (
    <div
      aria-hidden={children ? undefined : true}
      data-plan-item={item.kind}
      className={cn('absolute flex items-center justify-center overflow-hidden text-[11px] font-sans font-semibold uppercase tracking-wide', ITEM_LOOK[item.kind], className)}
      style={{ left: item.x * cell, top: item.y * cell, width: item.w * cell, height: item.h * cell, ...style }}
    >
      {item.kind === 'wall' ? null : <span className={cn('truncate', downwards ? 'py-1' : 'px-1')} style={downwards ? { writingMode: 'vertical-rl' } : undefined}>{label}</span>}
      {children}
    </div>
  );
};

/** What is drawn on a table. Smaller tables show less: the number always, the state in words down to a 3-cell table at 20 px. */
export function TableFace({ table, cell, info, dim }: { table: PlanTable; cell: number; info: PlanTileInfo | null; dim?: boolean }) {
  const s = Math.min(table.w, table.h) * cell;
  const wide = table.w >= table.h * 2 && s >= 36;
  const numPx = clamp(s * 0.36, 13, 28);
  const wordPx = clamp(s * 0.17, 9, 12);
  const metaPx = clamp(s * 0.15, 9, 11);
  const kind: PlanKind = info?.kind ?? 'free';
  // Words are fitted to the room a table has, never cut: a round table has less than its width, a long one has what the
  // number leaves. The state is said in the longest of its three forms that fits; the line under it (how long or how
  // much, and who) is whichever of its parts fit, or left out.
  const across = wide ? table.w * cell - numPx * 1.4 - 12 : table.w * cell - 8;
  const wordRoom = table.shape === 'round' ? s * 0.82 : across;
  const room = table.shape === 'round' ? s * 0.74 : across;
  // The longest form of the word that fits at a size of 9 px or more, set no larger than the room allows (capitals at their widest).
  const sizeFor = (w: string) => Math.min(wordPx, wordRoom / (w.length * 0.74));
  const word = [info?.word ?? PLAN_WORD[kind], PLAN_SHORT[kind], PLAN_TINY[kind]].find((w) => sizeFor(w) >= 9) ?? PLAN_TINY[kind];
  const wordSize = Math.max(sizeFor(word), 7);
  const fits = (text: string) => text.length * metaPx * 0.6 <= room;
  const meta = [[info?.age, info?.initials], [info?.age], [info?.initials]]
    .map((parts) => parts.filter(Boolean).join(' · '))
    .find((text) => text !== '' && fits(text)) ?? '';
  const showWord = !dim && !!info && s >= 40;
  const showMeta = !dim && !!meta && s >= 56;
  return (
    <span className={cn('flex h-full w-full min-w-0 items-center justify-center gap-1.5 px-0.5 leading-none', wide ? 'flex-row' : 'flex-col')}>
      <span className={cn('font-serif font-bold tabular-nums', dim && 'opacity-50')} style={{ fontSize: numPx }}>{table.number}</span>
      {(showWord || showMeta) && (
        <span className={cn('flex min-w-0 flex-col items-center gap-0.5 overflow-hidden', wide ? 'items-start' : 'w-full')}>
          {showWord && <span className="max-w-full truncate text-center font-sans font-bold uppercase tracking-[0.03em]" style={{ fontSize: wordSize }}>{word}</span>}
          {showMeta && <span className="max-w-full truncate text-center font-sans font-semibold tabular-nums opacity-90" style={{ fontSize: metaPx }}>{meta}</span>}
        </span>
      )}
    </span>
  );
}

const shapeClass = (t: PlanTable) => (t.shape === 'round' ? 'rounded-full' : 'rounded-xl');

function TableTile({ table, cell, info, dim, onOpen }: { table: PlanTable; cell: number; info: PlanTileInfo | null; dim: boolean; onOpen?: (id: string) => void }) {
  const kind: PlanKind = info?.kind ?? 'free';
  const interactive = !dim && !!info && info.interactive !== false && !!onOpen;
  const style: React.CSSProperties = { left: table.x * cell, top: table.y * cell, width: table.w * cell, height: table.h * cell, ...(kind === 'calling' ? toneGlow('calling') : {}) };
  const common = cn(
    'absolute border-2 transition-[background-color,border-color,color] duration-300',
    shapeClass(table),
    dim ? 'border-dashed border-[hsl(36_8%_70%)] bg-transparent text-foreground/45' : PLAN_LOOK[kind],
    kind === 'calling' && !dim && 'breathe motion-reduce:animate-none shadow-lux',
    isLoud(kind) && !dim && 'shadow-lux',
  );
  if (!interactive) {
    return (
      <div
        style={style}
        className={common}
        data-plan-table={table.number}
        data-state={dim ? 'other' : kind}
        role={dim ? undefined : 'img'}
        aria-hidden={dim ? true : undefined}
        aria-label={dim ? undefined : tableLabel(table.number, info ?? { kind: 'free' })}
      >
        <TableFace table={table} cell={cell} info={info} dim={dim} />
      </div>
    );
  }
  return (
    <button
      type="button"
      style={style}
      className={cn(common, 'active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background')}
      data-plan-table={table.number}
      data-state={kind}
      aria-label={tableLabel(table.number, info!)}
      onClick={() => onOpen!(table.id)}
    >
      <TableFace table={table} cell={cell} info={info} />
    </button>
  );
}

/** The faint grid behind a room, so a table reads as standing somewhere. */
export const gridStyle = (cell: number): React.CSSProperties => ({
  backgroundImage: 'radial-gradient(circle, hsl(var(--foreground) / 0.13) 1px, transparent 1.2px)',
  backgroundSize: `${cell}px ${cell}px`,
  backgroundPosition: `${cell / 2}px ${cell / 2}px`,
});

function Room({ section, info, onOpen, showOthers, minCell, maxCell, interactive }: {
  section: PlanSection; info: ReadonlyMap<string, PlanTileInfo>; onOpen?: (id: string) => void; showOthers: boolean; minCell: number; maxCell: number; interactive: boolean;
}) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const cell = cellFor(width, section.cols, minCell, maxCell);
  const tables = section.tables.filter((t) => showOthers || info.has(t.id));
  // Only as long as the tables and shapes need: a room that is mostly empty below its last table is not shown in full.
  const rows = Math.max(Math.min(section.rows, Math.max(...tables.map((t) => t.y + t.h), ...section.items.map((i) => i.y + i.h), 0) + 1), 4);
  return (
    <div ref={ref} className="overflow-x-auto overscroll-x-contain rounded-2xl border border-border/80 bg-muted/30" style={{ touchAction: 'pan-x pan-y pinch-zoom' }} data-plan-room={section.name}>
      <div className="relative mx-auto" style={{ width: section.cols * cell, height: rows * cell, ...gridStyle(cell) }}>
        {section.items.map((i) => <ItemShape key={i.id} item={i} cell={cell} />)}
        {tables.map((t) => <TableTile key={t.id} table={t} cell={cell} info={info.get(t.id) ?? null} dim={!info.has(t.id)} onOpen={interactive ? onOpen : undefined} />)}
      </div>
    </div>
  );
}

/** What each look means: its swatch and its word. */
export function PlanLegend({ kinds = PLAN_LEGEND, className }: { kinds?: readonly PlanKind[]; className?: string }) {
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-3 gap-y-1.5 font-sans text-xs text-muted-foreground', className)} aria-label="What the tables mean">
      {kinds.map((k) => (
        <li key={k} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn('inline-block h-3.5 w-3.5 rounded-[5px] border-2', PLAN_LOOK[k])} />
          {PLAN_WORD[k]}
        </li>
      ))}
    </ul>
  );
}

export interface PlanViewProps {
  sections: PlanSection[];
  /** What to say about each table, by table id. */
  info: ReadonlyMap<string, PlanTileInfo>;
  onOpen?: (tableId: string) => void;
  /** Draw the tables the screen has nothing to say about, faint and still. */
  showOthers?: boolean;
  /** Every section one under the other (a wall screen), or one at a time with a choice (a till, a phone). */
  mode?: 'stack' | 'tabs';
  minCell?: number;
  maxCell?: number;
  legend?: boolean;
  /** Which states the legend names, when the screen only shows some. */
  legendKinds?: readonly PlanKind[];
  emptyText?: string;
  /** A heading above the plan, where it shares the page. */
  title?: string;
  className?: string;
}

export default function PlanView({
  sections, info, onOpen, showOthers = false, mode = 'stack', minCell = 22, maxCell = 44, legend = true, legendKinds, emptyText = 'No tables to show.', title, className,
}: PlanViewProps) {
  const shown = React.useMemo(() => sections.filter((s) => showOthers || s.tables.some((t) => info.has(t.id))), [sections, showOthers, info]);
  const [picked, setPicked] = React.useState<string | null>(null);
  const current = shown.find((s) => (s.id ?? 'none') === picked) ?? shown[0];

  if (shown.length === 0) {
    return (
      <div className="mx-auto my-8 flex max-w-md flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-muted/30 px-6 py-10 text-center font-sans text-muted-foreground">
        <Grid3x3 className="h-6 w-6 opacity-60" aria-hidden />
        {emptyText}
      </div>
    );
  }
  const takenOf = (s: PlanSection) => s.tables.filter((t) => info.has(t.id) && info.get(t.id)!.kind !== 'free').length;
  const countOf = (s: PlanSection) => s.tables.filter((t) => info.has(t.id)).length;
  const head = (s: PlanSection) => (
    <h3 className="flex items-center gap-2 font-sans text-[13px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color ?? undefined }} aria-hidden />
      {s.name}
      <span className="font-medium normal-case tracking-normal">· {takenOf(s)} of {countOf(s)} taken</span>
    </h3>
  );
  const room = (s: PlanSection) => (
    <Room section={s} info={info} onOpen={onOpen} showOthers={showOthers} minCell={minCell} maxCell={maxCell} interactive={!!onOpen} />
  );
  return (
    <section aria-label={title ?? 'Floor plan'} data-testid="floor-plan" className={className}>
      {title && <h2 className="mb-2 font-serif text-xl font-semibold">{title}</h2>}
      {mode === 'tabs' && shown.length > 1 && (
        <div role="group" aria-label="Section" className="mb-2 flex flex-wrap gap-1.5">
          {shown.map((s) => {
            const on = s === current;
            return (
              <button
                key={s.id ?? 'none'}
                type="button"
                aria-pressed={on}
                onClick={() => setPicked(s.id ?? 'none')}
                className={cn('inline-flex min-h-[44px] items-center gap-2 rounded-full border px-3.5 text-[13px] font-sans font-semibold', on ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-muted-foreground')}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: s.color ?? undefined }} aria-hidden />
                {s.name}
              </button>
            );
          })}
        </div>
      )}
      {mode === 'tabs' ? (
        <div className="space-y-2">{current && <>{shown.length === 1 && head(current)}{room(current)}</>}</div>
      ) : (
        <div className="space-y-5">{shown.map((s) => <div key={s.id ?? 'none'} className="space-y-2">{head(s)}{room(s)}</div>)}</div>
      )}
      {legend && <PlanLegend className="mt-3" kinds={legendKinds} />}
    </section>
  );
}
