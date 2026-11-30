/**
 * Admin → Inventory → Counts (popis): count one place in shelf order, on a phone if that is what is in your hand.
 * What you type is saved as you go; posting sets each counted ingredient's stock to what you counted and keeps
 * the shortage (manjak) or surplus (visak), valued at the average cost. A posted count is never edited.
 */
import * as React from 'react';
import { ClipboardCheck, Download, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AdminCard, EmptyState } from '@/components/admin/AdminCard';
import {
  cancelCount as cancelCountCall, downloadCsv, exportCsv, postCount as postCountCall, saveCountLines, startCount as startCountCall,
  useCount, useCounts, useInventoryWrite, useLocations,
} from './api';
import { countSummary, differenceWords, errorText, fold, type CountLine } from './model';
import { Busy, Chip, ErrorNote, Field, FooterButtons, FormDialog, INPUT, Pill, Rows, SELECT } from './parts';
import { useIntent } from './intent';
import { formatQuantity, money, parseNumber, unitFactor, unitsOfKind, UNIT_LABEL, withUnit, type Unit } from './units';
import { cn } from '@/lib/utils';

export default function CountsTab() {
  const counts = useCounts();
  const locations = useLocations();
  const [starting, setStarting] = React.useState(false);
  const [entering, setEntering] = React.useState<string | null>(null);
  const [viewing, setViewing] = React.useState<string | null>(null);
  const placeName = React.useMemo(() => new Map((locations.data ?? []).map((l) => [l.id, l.name])), [locations.data]);
  const list = counts.data ?? [];
  const open = list.filter((c) => c.status === 'open');
  const done = list.filter((c) => c.status !== 'open');
  const titleOf = (c: { name: string | null; location_id: string | null }) => c.name ?? (c.location_id ? `Count of ${placeName.get(c.location_id) ?? 'a place'}` : 'Count of everything');

  return (
    <div className="max-w-5xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm font-sans leading-relaxed text-muted-foreground">Count what is on the shelves, one place at a time. Posting corrects the stock and keeps what was short or over.</p>
        <Button className="min-h-[44px] gap-2" onClick={() => setStarting(true)}><Plus className="h-4 w-4" aria-hidden />Start a count</Button>
      </div>

      {counts.isError ? <ErrorNote>Could not load the counts: {errorText(counts.error)}</ErrorNote>
        : counts.isLoading ? <Rows label="Loading the counts" />
          : list.length === 0 ? (
            <AdminCard><EmptyState icon={ClipboardCheck} title="No counts yet." hint="Start with the bar: count what is on the shelf, and the books will tell you what is missing." className="py-10" /></AdminCard>
          ) : (
            <>
              {open.length > 0 && (
                <section className="mb-5" aria-label="Open counts">
                  <h2 className="mb-2 px-1 font-serif text-base font-semibold">Being counted</h2>
                  <AdminCard>
                    <ul data-testid="counts-open">
                      {open.map((c) => (
                        <li key={c.id} className="flex flex-wrap items-center gap-3 border-b border-border/70 px-4 py-3.5 last:border-b-0 sm:px-6" data-count-row={titleOf(c)}>
                          <div className="min-w-0 flex-1">
                            <p className="text-[15px] font-sans font-semibold">{titleOf(c)} <Pill tone="low" className="ms-1">Open</Pill></p>
                            <p className="text-xs font-sans text-muted-foreground">Started {new Date(c.started_at).toLocaleDateString([], { day: 'numeric', month: 'short' })}</p>
                          </div>
                          <Button className="min-h-[44px]" onClick={() => setEntering(c.id)} aria-label={`Continue counting: ${titleOf(c)}`}>Continue counting</Button>
                        </li>
                      ))}
                    </ul>
                  </AdminCard>
                </section>
              )}
              {done.length > 0 && (
                <section aria-label="Past counts">
                  <h2 className="mb-2 px-1 font-serif text-base font-semibold">Past counts</h2>
                  <AdminCard>
                    <ul data-testid="counts-done">
                      {done.map((c) => (
                        <li key={c.id} data-count-row={titleOf(c)}>
                          <button type="button" disabled={c.status !== 'posted'} onClick={() => setViewing(c.id)}
                            className="flex min-h-[64px] w-full items-center gap-3 border-b border-border/70 px-4 py-3 text-start transition-colors last:border-b-0 hover:bg-muted/40 disabled:cursor-default disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6"
                            aria-label={`Open ${titleOf(c)}, ${c.business_day}`}>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[15px] font-sans font-semibold">{titleOf(c)}</span>
                              <span className="mt-0.5 block text-xs font-sans text-muted-foreground">
                                {new Date(`${c.business_day}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}
                                {c.status === 'posted' ? ` · ${c.lines_counted ?? 0} counted` : ' · cancelled'}
                              </span>
                            </span>
                            {c.status === 'posted' && (
                              <span className="shrink-0 text-end text-xs font-sans tabular-nums">
                                <span className={cn('block font-semibold', (c.shortage_minor ?? 0) > 0 ? 'text-destructive-strong' : 'text-muted-foreground')}>Short {money(c.shortage_minor ?? 0)}</span>
                                <span className={cn('block', (c.surplus_minor ?? 0) > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')}>Over {money(c.surplus_minor ?? 0)}</span>
                              </span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </AdminCard>
                </section>
              )}
            </>
          )}

      <StartDialog open={starting} onClose={() => setStarting(false)} onStarted={(id) => { setStarting(false); setEntering(id); }} />
      <EntryDialog countId={entering} onClose={() => setEntering(null)} />
      <PostedDialog countId={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}

function StartDialog({ open, onClose, onStarted }: { open: boolean; onClose: () => void; onStarted: (id: string) => void }) {
  const locations = useLocations();
  const { run, pending } = useInventoryWrite();
  const intent = useIntent();
  const [place, setPlace] = React.useState('');
  const [name, setName] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) { setPlace(''); setName(''); setError(null); } }, [open]);

  const start = async () => {
    setError(null);
    const body = { place: place || null, name: name.trim() || null };
    try {
      const count = await run(() => startCountCall(body.place, body.name, intent.keyFor(body)));
      intent.done();
      onStarted(count.id);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title="Start a count"
      description="Pick the place you are about to count. Its ingredients come in shelf order."
      footer={(
        <FooterButtons error={error ? `Could not start: ${error}` : null}>
          <Button variant="outline" className="min-h-[44px]" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button className="min-h-[44px] gap-2 sm:min-w-[140px]" onClick={() => { void start(); }} disabled={pending}><Busy busy={pending}>{error ? 'Try again' : 'Start counting'}</Busy></Button>
        </FooterButtons>
      )}
    >
      <div className="space-y-5 px-5 pb-8 pt-5">
        <Field label="What are you counting" htmlFor="count-place" help="Counting one place at a time keeps it quick; there can be one open count of each place.">
          <select id="count-place" className={SELECT} value={place} onChange={(e) => setPlace(e.target.value)}>
            <option value="">Everything, in every place</option>
            {(locations.data ?? []).filter((l) => l.is_active).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </Field>
        <Field label="Name (optional)" htmlFor="count-name" help="For example: Bar, end of December.">
          <Input id="count-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={INPUT} />
        </Field>
      </div>
    </FormDialog>
  );
}

interface Typed { text: string; unit: Unit }

/** Entering the counted quantities, then the review and posting. The whole screen on a phone. */
function EntryDialog({ countId, onClose }: { countId: string | null; onClose: () => void }) {
  const count = useCount(countId);
  const { run, pending } = useInventoryWrite();
  const postIntent = useIntent();
  const cancelIntent = useIntent();
  const [typed, setTyped] = React.useState<Record<string, Typed>>({});
  const [dirty, setDirty] = React.useState<Set<string>>(new Set());
  const [saveState, setSaveState] = React.useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState('');
  const [todo, setTodo] = React.useState(false);
  const [step, setStep] = React.useState<'enter' | 'review'>('enter');
  const [uncounted, setUncounted] = React.useState<'skip' | 'zero'>('skip');
  const [error, setError] = React.useState<string | null>(null);
  const [cancelling, setCancelling] = React.useState(false);
  const seeded = React.useRef<string | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lines = React.useMemo(() => count.data?.lines ?? [], [count.data]);

  // What was already saved fills the boxes, once per count opened.
  React.useEffect(() => {
    if (!countId) { seeded.current = null; return; }
    if (!count.data || seeded.current === countId) return;
    seeded.current = countId;
    setTyped(Object.fromEntries(count.data.lines.filter((l) => l.counted !== null).map((l) => [l.ingredient_id, { text: formatQuantity(l.counted, 4), unit: l.unit }])));
    setDirty(new Set());
    setStep('enter'); setQuery(''); setTodo(false); setError(null); setSaveState('idle'); setSaveError(null); setUncounted('skip');
  }, [countId, count.data]);

  const saveNow = React.useCallback(async (ids: Set<string>, current: Record<string, Typed>) => {
    if (!countId || ids.size === 0) return true;
    const batch = [...ids].map((id) => {
      const t = current[id];
      const n = t && t.text.trim() ? parseNumber(t.text) : null;
      return { ingredient_id: id, counted: n, unit: t?.unit ?? 'g' };
    }).filter((l) => l.counted !== null || !current[l.ingredient_id]?.text.trim());
    setSaveState('saving');
    setSaveError(null);
    try {
      await saveCountLines(countId, batch, crypto.randomUUID());
      setDirty((d) => { const n = new Set(d); ids.forEach((id) => n.delete(id)); return n; });
      setSaveState('saved');
      return true;
    } catch (e) {
      setSaveState('failed');
      setSaveError(errorText(e));
      return false;
    }
  }, [countId]);

  // Saved a moment after the last keystroke, and at once when leaving a box.
  const typedRef = React.useRef(typed);
  typedRef.current = typed;
  const dirtyRef = React.useRef(dirty);
  dirtyRef.current = dirty;
  const schedule = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void saveNow(new Set(dirtyRef.current), typedRef.current); }, 900);
  };
  const flush = async () => { clearTimeout(timer.current); return saveNow(new Set(dirtyRef.current), typedRef.current); };
  React.useEffect(() => () => clearTimeout(timer.current), []);

  const edit = (id: string, patch: Partial<Typed>, unit: Unit) => {
    setTyped((t) => ({ ...t, [id]: { text: t[id]?.text ?? '', unit: t[id]?.unit ?? unit, ...patch } }));
    setDirty((d) => new Set(d).add(id));
    schedule();
  };

  // What the screen shows for each line: what is typed, against what the books say now.
  const view = lines.map((l) => {
    const t = typed[l.ingredient_id];
    const n = t && t.text.trim() ? parseNumber(t.text) : null;
    const countedInUnit = n === null || !t ? null : (n * unitFactor(t.unit)) / unitFactor(l.unit);
    const diff = countedInUnit === null ? null : countedInUnit - l.expected;
    return { line: l, typed: t, counted: countedInUnit, difference: diff, invalid: !!t?.text.trim() && n === null };
  });
  const words = fold(query).split(/\s+/).filter(Boolean);
  const shown = view.filter((v) => (!todo || v.counted === null) && words.every((w) => fold(v.line.name).includes(w)));
  const counted = view.filter((v) => v.counted !== null).length;
  const invalid = view.filter((v) => v.invalid).length;
  // The review reads what the server holds (after the last save), valued at the average cost it will post with.
  const summary = countSummary(lines);
  const serverCounted = lines.filter((l) => l.counted !== null);

  const goReview = async () => {
    setError(null);
    if (invalid) { setError('Some quantities are not numbers. Fix the ones marked, or clear them.'); return; }
    if (!(await flush())) { setError('Your numbers could not be saved. Check the connection and try again.'); return; }
    await count.refetch();
    setStep('review');
  };

  const post = async () => {
    if (!countId) return;
    setError(null);
    try {
      await run(() => postCountCall(countId, uncounted, postIntent.keyFor({ countId, uncounted })));
      postIntent.done();
      toast.success('The count is posted. Stock now matches what you counted.');
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const cancelIt = async () => {
    if (!countId) return;
    try {
      await run(() => cancelCountCall(countId, cancelIntent.keyFor({ countId })));
      cancelIntent.done();
      toast.success('The count is cancelled. Nothing changed.');
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const total = lines.length;
  const title = count.data ? (count.data.name ?? (count.data.location_name ? `Count of ${count.data.location_name}` : 'Count of everything')) : 'Count';

  return (
    <>
      <FormDialog
        open={!!countId}
        onOpenChange={(o) => { if (!o) { void flush(); onClose(); } }}
        title={title}
        description={step === 'enter' ? 'Type what you find on each shelf, in shelf order. It saves as you go.' : 'Check what the count found, then post it.'}
        wide
        footer={step === 'enter' ? (
          <>
            <p className="w-full text-xs font-sans text-muted-foreground" aria-live="polite" data-testid="count-progress">
              <span className="font-semibold text-foreground">{counted} of {total} counted</span>
              {' · '}{saveState === 'saving' ? 'Saving…' : saveState === 'failed' ? 'Not saved yet' : dirty.size > 0 ? 'Changes not saved yet' : saveState === 'saved' ? 'Saved' : 'Nothing typed yet'}
            </p>
            {(error ?? (saveState === 'failed' ? `Not saved: ${saveError}` : null)) && <ErrorNote className="w-full">{error ?? `Not saved: ${saveError}`}</ErrorNote>}
            {/* The main button full width on a phone, the two others side by side under it. */}
            <div className="flex w-full flex-wrap gap-2 sm:justify-end">
              <Button className="min-h-[44px] w-full sm:order-last sm:w-auto sm:min-w-[160px]" onClick={() => { void goReview(); }} disabled={pending || counted === 0}>Review and post</Button>
              <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" onClick={() => { void flush(); onClose(); }}>Save and close</Button>
              <Button variant="ghost" className="min-h-[44px] flex-1 text-muted-foreground sm:me-auto sm:flex-none" onClick={() => setCancelling(true)} disabled={pending}>Cancel the count</Button>
            </div>
          </>
        ) : (
          <FooterButtons error={error}>
            <Button variant="outline" className="min-h-[44px]" onClick={() => setStep('enter')} disabled={pending}>Back to counting</Button>
            <Button className="min-h-[44px] gap-2 sm:min-w-[160px]" onClick={() => { void post(); }} disabled={pending}><Busy busy={pending}>{error ? 'Try again' : 'Post the count'}</Busy></Button>
          </FooterButtons>
        )}
      >
        {count.isError ? <div className="p-5"><ErrorNote>Could not load the count: {errorText(count.error)}</ErrorNote></div> : count.isLoading ? <div className="p-5"><Rows label="Loading the count" /></div> : step === 'enter' ? (
          <div className="pb-6">
            <div className="sticky top-0 z-10 space-y-2 border-b border-border/60 bg-background px-5 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find an ingredient…" aria-label="Find an ingredient to count" className="h-12 ps-10 text-base" />
              </div>
              <div className="flex gap-1.5" role="group" aria-label="Which ingredients">
                <Chip on={!todo} onClick={() => setTodo(false)}>All {total}</Chip>
                <Chip on={todo} onClick={() => setTodo(true)}>Not counted yet</Chip>
              </div>
            </div>
            {shown.length === 0 ? <p className="px-5 py-10 text-center text-sm font-sans text-muted-foreground">{todo ? 'Everything is counted. Review and post.' : 'Nothing matches.'}</p> : (
              <ul data-testid="count-lines" className="divide-y divide-border/70">
                {shown.map((v) => <EntryRow key={v.line.ingredient_id} view={v} onEdit={(patch) => edit(v.line.ingredient_id, patch, v.line.unit)} onLeave={() => { void flush(); }} />)}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-5 px-5 pb-8 pt-5" data-testid="count-review">
            <div className="grid grid-cols-2 gap-3 text-sm font-sans">
              <div className="rounded-xl bg-destructive/[0.07] px-4 py-3"><p className="text-xs text-muted-foreground">Short (manjak)</p><p className="text-lg font-semibold tabular-nums text-destructive-strong">{money(summary.shortage)}</p></div>
              <div className="rounded-xl bg-emerald-600/10 px-4 py-3"><p className="text-xs text-muted-foreground">Over (višak)</p><p className="text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{money(summary.surplus)}</p></div>
            </div>
            <ul data-testid="count-review-lines" className="divide-y divide-border/70 rounded-xl border border-border/70">
              {serverCounted.map((l) => (
                <li key={l.ingredient_id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-sans font-semibold">{l.name}</p>
                    <p className="text-xs font-sans tabular-nums text-muted-foreground">Books {withUnit(l.expected, l.unit)} · counted {withUnit(l.counted, l.unit)}</p>
                  </div>
                  <div className="shrink-0 text-end tabular-nums">
                    <p className={cn('text-sm font-sans font-semibold', (l.difference ?? 0) < -0.00001 ? 'text-destructive-strong' : (l.difference ?? 0) > 0.00001 ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')}>{differenceWords(l.difference, l.unit)}</p>
                    {!!l.difference_minor && <p className="text-xs font-sans text-muted-foreground">{money(l.difference_minor)}</p>}
                  </div>
                </li>
              ))}
            </ul>
            {total - serverCounted.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="text-[13px] font-sans font-medium">{total - serverCounted.length} ingredient{total - serverCounted.length === 1 ? ' was' : 's were'} not counted</legend>
                {([['skip', 'Leave them as they are in the books'], ['zero', 'Count them as none (nothing left)']] as const).map(([v, label]) => (
                  <label key={v} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-border/70 px-4 py-2 text-sm font-sans">
                    <input type="radio" name="uncounted" value={v} checked={uncounted === v} onChange={() => setUncounted(v)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                    {label}
                  </label>
                ))}
              </fieldset>
            )}
            <p className="text-xs font-sans leading-relaxed text-muted-foreground">Posting sets the stock of each counted ingredient to what you counted. It is kept as a count with its differences and is never edited; to correct it, count again.</p>
          </div>
        )}
      </FormDialog>

      <AlertDialog open={cancelling} onOpenChange={setCancelling}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this count?</AlertDialogTitle>
            <AlertDialogDescription>What you typed is thrown away and the stock stays as the books say.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px]">Keep counting</AlertDialogCancel>
            <AlertDialogAction className="min-h-[44px] bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { void cancelIt(); }}>Cancel the count</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function EntryRow({ view, onEdit, onLeave }: {
  view: { line: CountLine; typed: Typed | undefined; counted: number | null; difference: number | null; invalid: boolean };
  onEdit: (patch: Partial<Typed>) => void;
  onLeave: () => void;
}) {
  const { line: l, typed, difference, invalid } = view;
  const unit = typed?.unit ?? l.unit;
  const id = `count-${l.ingredient_id}`;
  const units = unitsOfKind(l.unit);
  return (
    <li className="px-5 py-3" data-count-line={l.name}>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="min-w-0 flex-1">
          <span className="block text-[15px] font-sans font-semibold">{l.name}</span>
          <span className="block text-xs font-sans text-muted-foreground">{l.location_name ? `${l.location_name} · ` : ''}Books say {withUnit(l.expected, l.unit)}</span>
        </label>
        <div className="flex shrink-0 items-center gap-2">
          <Input
            id={id} inputMode="decimal" autoComplete="off" value={typed?.text ?? ''} placeholder="–" aria-invalid={invalid}
            onChange={(e) => onEdit({ text: e.target.value })} onBlur={onLeave}
            className={cn('h-12 w-24 text-end text-lg tabular-nums', invalid && 'border-destructive')}
          />
          {units.length > 1 ? (
            <select aria-label={`Unit of ${l.name}`} className="h-12 rounded-md border border-input bg-background px-2 text-base" value={unit} onChange={(e) => onEdit({ unit: e.target.value as Unit })}>
              {units.map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}
            </select>
          ) : <span className="w-10 text-sm font-sans text-muted-foreground">{UNIT_LABEL[unit]}</span>}
        </div>
      </div>
      {invalid ? <p role="alert" className="mt-1 text-xs font-sans font-medium text-destructive">Enter a number, like 4 or 4,5.</p>
        : difference !== null && <p className={cn('mt-1 text-xs font-sans font-medium', difference < -0.00001 ? 'text-destructive-strong' : difference > 0.00001 ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')}>{differenceWords(difference, l.unit)}</p>}
    </li>
  );
}

/** A posted count: its differences, and the CSV for the accountant. */
function PostedDialog({ countId, onClose }: { countId: string | null; onClose: () => void }) {
  const count = useCount(countId);
  const [error, setError] = React.useState<string | null>(null);
  const data = count.data;
  const counted = (data?.lines ?? []).filter((l) => l.counted !== null);
  const download = async () => {
    if (!countId) return;
    setError(null);
    try {
      downloadCsv(`tirumi-count-${data?.business_day ?? 'count'}.csv`, await exportCsv('count_differences', null, null, countId));
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <FormDialog
      open={!!countId}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={data ? (data.name ?? (data.location_name ? `Count of ${data.location_name}` : 'Count of everything')) : 'Count'}
      description={data ? `Posted ${data.business_day}. A posted count is never edited.` : undefined}
      wide
      footer={(
        <FooterButtons error={error}>
          <Button variant="outline" className="min-h-[44px] gap-1.5 sm:me-auto" onClick={() => { void download(); }}><Download className="h-4 w-4" aria-hidden />Download CSV</Button>
          <Button variant="outline" className="min-h-[44px]" onClick={onClose}>Close</Button>
        </FooterButtons>
      )}
    >
      <div className="space-y-4 px-5 pb-8 pt-5">
        {count.isError ? <ErrorNote>Could not load the count: {errorText(count.error)}</ErrorNote> : count.isLoading ? <Rows n={3} label="Loading the count" /> : (
          <>
            <div className="grid grid-cols-2 gap-3 text-sm font-sans">
              <div className="rounded-xl bg-destructive/[0.07] px-4 py-3"><p className="text-xs text-muted-foreground">Short (manjak)</p><p className="text-lg font-semibold tabular-nums text-destructive-strong">{money(data?.shortage_minor ?? 0)}</p></div>
              <div className="rounded-xl bg-emerald-600/10 px-4 py-3"><p className="text-xs text-muted-foreground">Over (višak)</p><p className="text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{money(data?.surplus_minor ?? 0)}</p></div>
            </div>
            <ul data-testid="posted-count-lines" className="divide-y divide-border/70 rounded-xl border border-border/70">
              {counted.map((l) => (
                <li key={l.ingredient_id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-sans font-semibold">{l.name}</p>
                    <p className="text-xs font-sans tabular-nums text-muted-foreground">Books {withUnit(l.expected, l.unit)} · counted {withUnit(l.counted, l.unit)}</p>
                  </div>
                  <div className="shrink-0 text-end tabular-nums">
                    <p className={cn('text-sm font-sans font-semibold', (l.difference ?? 0) < 0 ? 'text-destructive-strong' : (l.difference ?? 0) > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')}>{differenceWords(l.difference, l.unit)}</p>
                    {!!l.difference_minor && <p className="text-xs font-sans text-muted-foreground">{money(l.difference_minor)}</p>}
                  </div>
                </li>
              ))}
            </ul>
            {data && data.total_lines - counted.length > 0 && <p className="text-xs font-sans text-muted-foreground">{data.total_lines - counted.length} ingredient{data.total_lines - counted.length === 1 ? ' was' : 's were'} not counted and left as they were.</p>}
          </>
        )}
      </div>
    </FormDialog>
  );
}

