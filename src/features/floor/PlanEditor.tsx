/**
 * Admin → Setup → Tables → Floor plan: draw each section's room. Tables already exist (Admin → Tables makes them and their QR
 * codes); here a manager says where each one stands: drag it onto the grid, pick its shape and seats, turn it a quarter
 * turn, make a long one longer, and add the walls, the bar counter and the doors. Snap to grid, undo and redo, the arrow
 * keys, and on a phone the buttons under the canvas do what dragging does. Tables with no place yet keep working: the
 * screens put them in a row of their own until they are placed.
 *
 * Saved through admin_save_floor_plan (a manager, an idempotency key, an audit row). Several sections can hold unsaved
 * changes at once; each is saved on its own.
 */
import * as React from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Circle, DoorOpen, Minus, Plus, Redo2, RotateCw, Save, Trash2, Undo2, Users, Wine,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AdminCard, AdminCardHeader } from '@/components/admin/AdminCard';
import { cn } from '@/lib/utils';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { FLOOR_KEYS, saveFloorPlan, useFloorPlan } from './api';
import EditorCanvas, { type TrayDrag } from './EditorCanvas';
import {
  addItem, commit, draftOf, grow, KIND_LABEL, labelItem, MAX_COLS, MAX_ROWS, MIN_COLS, MIN_ROWS, nudge, place, planPayload, redo, removeItem,
  resizeRoom, sameDraft, setSeats, setShape, SHAPE_LABEL, startHistory, trayOf, turn, undo, unplace,
  type ChangeResult, type Draft, type History, type ItemKind, type PlanSection, type PlanShape, type Selection,
} from './model';
import { useQueryClient } from '@tanstack/react-query';

const TAP = 'min-h-[44px] min-w-[44px]';

const errorText = (e: unknown) => {
  const m = e instanceof Error ? e.message : 'The plan was not saved';
  return /Only a manager/.test(m) ? 'Only a manager of this restaurant can change the floor plan.' : m;
};

/** A small round button for a step: a nudge, a size, a number of seats. */
const Step = ({ label, onClick, children, disabled, testId }: { label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean; testId?: string }) => (
  <button
    type="button"
    aria-label={label}
    data-testid={testId}
    disabled={disabled}
    onClick={onClick}
    className={cn(TAP, 'inline-flex items-center justify-center rounded-xl border border-border bg-card text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40')}
  >
    {children}
  </button>
);

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <p className="mb-1.5 text-[13px] font-sans font-medium text-foreground">{label}</p>
    {children}
  </div>
);

const ADD: { kind: ItemKind; icon: React.ReactNode }[] = [
  { kind: 'wall', icon: <Minus className="h-4 w-4" aria-hidden /> },
  { kind: 'bar', icon: <Wine className="h-4 w-4" aria-hidden /> },
  { kind: 'door', icon: <DoorOpen className="h-4 w-4" aria-hidden /> },
  { kind: 'pillar', icon: <Circle className="h-4 w-4" aria-hidden /> },
];

function SectionEditor({ section, history, setHistory, onSaved }: {
  section: PlanSection;
  history: History;
  setHistory: (h: History) => void;
  onSaved: () => Promise<void>;
}) {
  const draft = history.present;
  const source = React.useMemo(() => draftOf(section), [section]);
  const dirty = !sameDraft(draft, source);
  const [selection, setSelection] = React.useState<Selection>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [trayDrag, setTrayDrag] = React.useState<TrayDrag | null>(null);
  const canvasRef = React.useRef<{ cellAt: (x: number, y: number) => { x: number; y: number } | null } | null>(null);
  const key = React.useRef<{ json: string; key: string } | null>(null);

  const apply = (r: ChangeResult) => {
    if (r.refused) { setNote(r.refused); return; }
    setNote(null);
    setHistory(commit(history, r.draft));
  };
  const change = (d: Draft) => { setNote(null); setHistory(commit(history, d)); };
  const tray = trayOf(draft);
  const sel = selection;
  const selTable = sel?.type === 'table' ? draft.tables.find((t) => t.id === sel.id) ?? null : null;
  const selItem = sel?.type === 'item' ? draft.items.find((i) => i.id === sel.id) ?? null : null;

  // The tray: a table is dragged from it onto the canvas, or placed with a tap.
  const startTray = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const target = e.currentTarget as HTMLElement;
    try { target.setPointerCapture?.(e.pointerId); } catch { /* not an active pointer */ }
    let moved = false;
    const startX = e.clientX;
    const startY = e.clientY;
    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) > 6) moved = true;
      if (moved) setTrayDrag({ id, clientX: ev.clientX, clientY: ev.clientY });
    };
    const onUp = (ev: PointerEvent) => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onCancel);
      setTrayDrag(null);
      if (!moved) return;
      const c = canvasRef.current?.cellAt(ev.clientX, ev.clientY);
      if (!c) return;
      const t = draft.tables.find((q) => q.id === id);
      const w = t?.shape === 'long' ? 6 : 3;
      const h = t?.shape === 'long' ? 2 : 3;
      const r = place(draft, id, { x: Math.round(c.x - w / 2), y: Math.round(c.y - h / 2) });
      apply(r);
      if (!r.refused) setSelection({ type: 'table', id });
    };
    const onCancel = () => { setTrayDrag(null); target.removeEventListener('pointermove', onMove); target.removeEventListener('pointerup', onUp); target.removeEventListener('pointercancel', onCancel); };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onCancel);
  };

  const placeFromTray = (id: string) => {
    const r = place(draft, id);
    apply(r);
    if (!r.refused) setSelection({ type: 'table', id });
  };

  const onKey = (e: React.KeyboardEvent, s: NonNullable<Selection>) => {
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === 'r' || e.key === 'R') { e.preventDefault(); apply(turn(draft, s)); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (s.type === 'table') change(unplace(draft, s.id)); else change(removeItem(draft, s.id));
      setSelection(null);
      return;
    }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); apply(grow(draft, s, 1, 0)); return; }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); apply(grow(draft, s, -1, 0)); }
  };

  // Undo and redo from the keyboard, wherever the focus is inside the editor.
  const rootKey = (e: React.KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); setHistory(undo(history)); setNote(null); }
    else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); setHistory(redo(history)); setNote(null); }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    const json = JSON.stringify(planPayload(draft));
    // One key for one intent: a retry of the same plan repeats it, a changed plan gets its own.
    if (!key.current || key.current.json !== json) key.current = { json, key: newIdempotencyKey() };
    try {
      await saveFloorPlan(section.id!, draft, key.current.key);
      key.current = null;
      await onSaved();
      toast.success(`${section.name} plan saved`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const discard = () => { setHistory(startHistory(source)); setSelection(null); setNote(null); setError(null); };

  const tableSteps = selTable && selTable.placed && (
    <>
      <Field label="Move">
        <div className="grid w-[148px] grid-cols-3 gap-1.5" data-testid="plan-dpad">
          <span />
          <Step label="Move up" testId="plan-up" onClick={() => apply(nudge(draft, sel!, 0, -1))}><ArrowUp className="h-4 w-4" aria-hidden /></Step>
          <span />
          <Step label="Move left" testId="plan-left" onClick={() => apply(nudge(draft, sel!, -1, 0))}><ArrowLeft className="h-4 w-4" aria-hidden /></Step>
          <span className="grid place-items-center text-[11px] font-sans tabular-nums text-muted-foreground">{selTable.x + 1},{selTable.y + 1}</span>
          <Step label="Move right" testId="plan-right" onClick={() => apply(nudge(draft, sel!, 1, 0))}><ArrowRight className="h-4 w-4" aria-hidden /></Step>
          <span />
          <Step label="Move down" testId="plan-down" onClick={() => apply(nudge(draft, sel!, 0, 1))}><ArrowDown className="h-4 w-4" aria-hidden /></Step>
          <span />
        </div>
      </Field>
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" variant="outline" className={cn(TAP, 'gap-1.5')} onClick={() => apply(turn(draft, sel!))} disabled={selTable.w === selTable.h} data-testid="plan-turn">
          <RotateCw className="h-4 w-4" aria-hidden /> Turn
        </Button>
        <Step label={selTable.shape === 'long' ? 'Make it longer' : 'Make it bigger'} testId="plan-longer" onClick={() => apply(grow(draft, sel!, 1, 0))}><Plus className="h-4 w-4" aria-hidden /></Step>
        <Step label={selTable.shape === 'long' ? 'Make it shorter' : 'Make it smaller'} testId="plan-shorter" onClick={() => apply(grow(draft, sel!, -1, 0))}><Minus className="h-4 w-4" aria-hidden /></Step>
        <span className="self-center text-xs font-sans tabular-nums text-muted-foreground">{selTable.w} × {selTable.h}</span>
      </div>
    </>
  );

  const panel = (
    <div className="space-y-4" data-testid="plan-panel" aria-live="polite">
      {selTable ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-lg font-semibold">Table {selTable.number}</h3>
            {selTable.placed
              ? <Button type="button" variant="ghost" className={cn(TAP, 'gap-1.5 text-muted-foreground')} onClick={() => { change(unplace(draft, selTable.id)); setSelection(null); }} data-testid="plan-unplace"><Trash2 className="h-4 w-4" aria-hidden /> Take off plan</Button>
              : <Button type="button" className={cn(TAP, 'gap-1.5')} onClick={() => placeFromTray(selTable.id)} data-testid="plan-place">Place on plan</Button>}
          </div>
          <Field label="Shape">
            <div role="group" aria-label="Shape" className="inline-flex rounded-full border border-border bg-card p-1">
              {(['round', 'square', 'long'] as PlanShape[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={selTable.shape === s}
                  data-testid={`plan-shape-${s}`}
                  onClick={() => apply(setShape(draft, selTable.id, s))}
                  className={cn('min-h-[40px] rounded-full px-3.5 text-sm font-sans font-semibold', selTable.shape === s ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
                >
                  {SHAPE_LABEL[s]}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Seats">
            <div className="flex items-center gap-2">
              <Step label="Fewer seats" testId="plan-seats-down" onClick={() => change(setSeats(draft, selTable.id, Math.max((selTable.seats ?? 2) - 1, 1)))}><Minus className="h-4 w-4" aria-hidden /></Step>
              <span className="inline-flex min-w-[3.5rem] items-center justify-center gap-1.5 font-sans text-base font-semibold tabular-nums" data-testid="plan-seats"><Users className="h-4 w-4 text-muted-foreground" aria-hidden />{selTable.seats ?? '–'}</span>
              <Step label="More seats" testId="plan-seats-up" onClick={() => change(setSeats(draft, selTable.id, Math.min((selTable.seats ?? 0) + 1, 40)))}><Plus className="h-4 w-4" aria-hidden /></Step>
            </div>
          </Field>
          {tableSteps}
        </>
      ) : selItem ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-lg font-semibold">{KIND_LABEL[selItem.kind]}</h3>
            <Button type="button" variant="ghost" className={cn(TAP, 'gap-1.5 text-muted-foreground')} onClick={() => { change(removeItem(draft, selItem.id)); setSelection(null); }} data-testid="plan-remove"><Trash2 className="h-4 w-4" aria-hidden /> Remove</Button>
          </div>
          {selItem.kind !== 'wall' && (
            <Field label="Name on it">
              <Input value={selItem.label ?? ''} maxLength={40} onChange={(e) => change(labelItem(draft, selItem.id, e.target.value))} className="h-11 text-base md:h-10 md:text-sm" aria-label="Name on it" />
            </Field>
          )}
          <Field label="Move">
            <div className="grid w-[148px] grid-cols-3 gap-1.5">
              <span />
              <Step label="Move up" onClick={() => apply(nudge(draft, sel!, 0, -1))}><ArrowUp className="h-4 w-4" aria-hidden /></Step>
              <span />
              <Step label="Move left" onClick={() => apply(nudge(draft, sel!, -1, 0))}><ArrowLeft className="h-4 w-4" aria-hidden /></Step>
              <span className="grid place-items-center text-[11px] font-sans tabular-nums text-muted-foreground">{selItem.x + 1},{selItem.y + 1}</span>
              <Step label="Move right" onClick={() => apply(nudge(draft, sel!, 1, 0))}><ArrowRight className="h-4 w-4" aria-hidden /></Step>
              <span />
              <Step label="Move down" onClick={() => apply(nudge(draft, sel!, 0, 1))}><ArrowDown className="h-4 w-4" aria-hidden /></Step>
              <span />
            </div>
          </Field>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" variant="outline" className={cn(TAP, 'gap-1.5')} onClick={() => apply(turn(draft, sel!))} disabled={selItem.w === selItem.h}><RotateCw className="h-4 w-4" aria-hidden /> Turn</Button>
            <Step label="Make it longer" onClick={() => apply(grow(draft, sel!, 1, 0))}><Plus className="h-4 w-4" aria-hidden /></Step>
            <Step label="Make it shorter" onClick={() => apply(grow(draft, sel!, -1, 0))}><Minus className="h-4 w-4" aria-hidden /></Step>
            <Step label="Make it thicker" onClick={() => apply(grow(draft, sel!, 0, 1))}><Plus className="h-4 w-4 rotate-90" aria-hidden /></Step>
            <Step label="Make it thinner" onClick={() => apply(grow(draft, sel!, 0, -1))}><Minus className="h-4 w-4 rotate-90" aria-hidden /></Step>
            <span className="text-xs font-sans tabular-nums text-muted-foreground">{selItem.w} × {selItem.h}</span>
          </div>
        </>
      ) : (
        <p className="text-sm font-sans leading-relaxed text-muted-foreground">
          Tap a table or a shape to change it. Drag it to move it; it snaps to the squares. On a keyboard, arrows move it, R turns it and Delete takes it off.
        </p>
      )}
    </div>
  );

  return (
    <div onKeyDown={rootKey} className="space-y-4" data-testid="plan-editor">
      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Floor plan tools">
        <Button type="button" variant="outline" className={cn(TAP, 'gap-1.5 px-3 sm:px-4')} disabled={history.past.length === 0} onClick={() => { setHistory(undo(history)); setNote(null); }} data-testid="plan-undo" aria-label="Undo"><Undo2 className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Undo</span></Button>
        <Button type="button" variant="outline" className={cn(TAP, 'gap-1.5 px-3 sm:px-4')} disabled={history.future.length === 0} onClick={() => { setHistory(redo(history)); setNote(null); }} data-testid="plan-redo" aria-label="Redo"><Redo2 className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Redo</span></Button>
        <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden />
        {ADD.map((a) => (
          <Button key={a.kind} type="button" variant="outline" className={cn(TAP, 'gap-1.5 px-3 sm:px-4')} data-testid={`plan-add-${a.kind}`} aria-label={`Add a ${KIND_LABEL[a.kind].toLowerCase()}`} onClick={() => { const r = addItem(draft, a.kind); apply(r); if (r.id) setSelection({ type: 'item', id: r.id }); }}>
            {a.icon}
            <span className="sm:hidden">{a.kind === 'bar' ? 'Bar' : KIND_LABEL[a.kind]}</span>
            <span className="hidden sm:inline">{KIND_LABEL[a.kind]}</span>
          </Button>
        ))}
        <span className="ms-auto flex items-center gap-2">
          <Button type="button" variant="ghost" className={cn(TAP)} disabled={!dirty || saving} onClick={discard} data-testid="plan-discard">Discard</Button>
          <Button type="button" className={cn(TAP, 'gap-1.5')} disabled={!dirty || saving} onClick={() => { void save(); }} data-testid="plan-save"><Save className="h-4 w-4" aria-hidden /> {saving ? 'Saving…' : 'Save plan'}</Button>
        </span>
      </div>

      {error && <p role="alert" data-testid="plan-error" className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-sm font-sans text-destructive">{error}</p>}
      <p role="status" data-testid="plan-note" className={cn('min-h-[1.25rem] text-sm font-sans font-medium', note ? 'text-destructive-strong' : 'text-muted-foreground')}>
        {note ?? (dirty ? 'You have changes that are not saved yet.' : '')}
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-3">
          <EditorCanvas
            draft={draft}
            selection={selection}
            onSelect={setSelection}
            onChange={apply}
            onRefused={(why) => setNote(why)}
            onKey={onKey}
            trayDrag={trayDrag}
            canvasRef={canvasRef}
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-sans text-muted-foreground">
            <span className="inline-flex items-center gap-2">
              Room
              <Step label="Make the room narrower" onClick={() => apply(resizeRoom(draft, draft.cols - 1, draft.rows))} disabled={draft.cols <= MIN_COLS}><Minus className="h-4 w-4" aria-hidden /></Step>
              <span className="tabular-nums" data-testid="plan-cols">{draft.cols} wide</span>
              <Step label="Make the room wider" onClick={() => apply(resizeRoom(draft, draft.cols + 1, draft.rows))} disabled={draft.cols >= MAX_COLS}><Plus className="h-4 w-4" aria-hidden /></Step>
            </span>
            <span className="inline-flex items-center gap-2">
              <Step label="Make the room shorter" onClick={() => apply(resizeRoom(draft, draft.cols, draft.rows - 1))} disabled={draft.rows <= MIN_ROWS}><Minus className="h-4 w-4" aria-hidden /></Step>
              <span className="tabular-nums" data-testid="plan-rows">{draft.rows} long</span>
              <Step label="Make the room longer" onClick={() => apply(resizeRoom(draft, draft.cols, draft.rows + 1))} disabled={draft.rows >= MAX_ROWS}><Plus className="h-4 w-4" aria-hidden /></Step>
            </span>
          </div>
        </div>

        <div className="space-y-4">
          <AdminCard>
            <div className="p-4 sm:p-5">{panel}</div>
          </AdminCard>
          <AdminCard aria-labelledby="plan-tray-title">
            <AdminCardHeader
              titleId="plan-tray-title"
              title="Tables in this section"
              description={tray.length > 0 ? `${tray.length} not placed yet: drag one onto the room, or tap Place. Until then it sits in a row of its own on the other screens.` : 'Every table has its place.'}
            />
            <ul className="border-t border-border/70" data-testid="plan-tray">
              {draft.tables.length === 0 && <li className="px-5 py-4 text-sm font-sans text-muted-foreground">No table is in this section. Put tables in it on the list.</li>}
              {draft.tables.map((t) => {
                const on = sel?.type === 'table' && sel.id === t.id;
                return (
                  <li key={t.id} className={cn('flex items-center gap-2 border-b border-border/70 px-3 py-1.5 last:border-b-0', on && 'bg-primary/5')} data-tray-table={t.number} data-placed={t.placed}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSelection({ type: 'table', id: t.id })}
                      onPointerDown={t.placed ? undefined : (e) => startTray(e, t.id)}
                      className={cn('flex min-h-[44px] flex-1 touch-none items-center gap-3 rounded-lg px-2 text-start font-sans focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', !t.placed && 'cursor-grab')}
                      aria-label={`Table ${t.number}, ${t.placed ? 'on the plan' : 'not placed yet'}`}
                    >
                      <span className="font-serif text-lg font-bold tabular-nums">{t.number}</span>
                      <span className="text-xs text-muted-foreground">{t.placed ? `${SHAPE_LABEL[t.shape]}${t.seats ? `, ${t.seats} seats` : ''}` : 'Not placed'}</span>
                    </button>
                    {!t.placed && <Button type="button" variant="outline" className={cn(TAP, 'shrink-0')} onClick={() => placeFromTray(t.id)} data-testid={`plan-place-${t.number}`}>Place</Button>}
                  </li>
                );
              })}
            </ul>
          </AdminCard>
        </div>
      </div>
    </div>
  );
}

/** The editor for the restaurant's sections, one at a time. */
export default function PlanEditor() {
  const { allSections, loaded, isError, refetch } = useFloorPlan();
  const qc = useQueryClient();
  const real = React.useMemo(() => allSections.filter((s) => s.id !== null), [allSections]);
  const homeless = allSections.find((s) => s.id === null);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [histories, setHistories] = React.useState<Record<string, History>>({});
  const current = real.find((s) => s.id === openId) ?? real[0] ?? null;

  const sourceDraft = React.useCallback((s: PlanSection) => draftOf(s), []);
  const dirtyIds = React.useMemo(() => new Set(real.filter((s) => histories[s.id!] && !sameDraft(histories[s.id!].present, draftOf(s))).map((s) => s.id!)), [real, histories]);

  // Leaving the page with changes that are not saved.
  React.useEffect(() => {
    if (dirtyIds.size === 0) return undefined;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirtyIds]);

  if (isError) return <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-sm font-sans text-destructive">Could not load the floor plan. This is a loading problem, not an empty restaurant: check the connection and try again.</p>;
  if (!loaded) return <div className="h-64 animate-pulse rounded-2xl bg-muted/60" aria-busy="true" aria-label="Loading the floor plan" />;
  if (real.length === 0) {
    return (
      <AdminCard>
        <p className="px-5 py-8 text-center text-sm font-sans text-muted-foreground">
          Make a section first (Admin → Setup → Floor sections: terrace, inside, garden), put tables in it, and then draw its room here.
        </p>
      </AdminCard>
    );
  }
  if (!current) return null;
  const history = histories[current.id!] ?? startHistory(sourceDraft(current));

  return (
    <div className="space-y-4" data-testid="plan-tab">
      <p className="max-w-3xl text-sm font-sans leading-relaxed text-muted-foreground">
        <span className="sm:hidden">Drag the tables to where they stand. Numbers and QR codes do not change.</span>
        <span className="hidden sm:inline">Draw each section as it is: drag the tables to where they stand, say how many they seat, and add the walls, the bar and the doors. Table numbers and QR codes do not change. Until a table has a place it sits in a row of its own on the other screens.</span>
      </p>
      {homeless && homeless.tables.length > 0 && (
        <p data-testid="plan-homeless" className="max-w-3xl rounded-xl border border-border/80 bg-muted/40 px-4 py-3 text-sm font-sans text-muted-foreground">
          {homeless.tables.length} {homeless.tables.length === 1 ? 'table is' : 'tables are'} not in a section yet ({homeless.tables.map((t) => t.number).join(', ')}). Put {homeless.tables.length === 1 ? 'it' : 'them'} in a section on the list, then place {homeless.tables.length === 1 ? 'it' : 'them'} here.
        </p>
      )}
      <div role="group" aria-label="Section" className="flex flex-wrap gap-1.5">
        {real.map((s) => {
          const on = s.id === current.id;
          return (
            <button
              key={s.id!}
              type="button"
              aria-pressed={on}
              data-testid={`plan-section-${s.name}`}
              onClick={() => setOpenId(s.id)}
              className={cn('inline-flex min-h-[44px] items-center gap-2 rounded-full border px-3.5 text-[13px] font-sans font-semibold transition-colors', on ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-muted-foreground hover:text-foreground')}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: s.color ?? undefined }} aria-hidden />
              {s.name}
              {dirtyIds.has(s.id!) && <span className="h-2 w-2 rounded-full bg-primary" aria-label="has unsaved changes" />}
            </button>
          );
        })}
      </div>
      <SectionEditor
        key={current.id!}
        section={current}
        history={history}
        setHistory={(h) => setHistories((m) => ({ ...m, [current.id!]: h }))}
        onSaved={async () => {
          await qc.invalidateQueries({ queryKey: FLOOR_KEYS.plan });
          await refetch();
          setHistories((m) => { const next = { ...m }; delete next[current.id!]; return next; });
        }}
      />
    </div>
  );
}
