/**
 * Admin → Menu → Import menu. The owner uploads what they have (a file, a photo, text), looks at every dish
 * the app found, fixes what is wrong, and imports. Nothing is saved before that last press, allergens are only
 * ever suggested, and the same file imported twice changes nothing the second time.
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { AlertTriangle, ArrowRight, Check, ChevronDown, Loader2, RotateCcw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { AdminCard } from '@/components/admin/AdminCard';
import { cn } from '@/lib/utils';
import type { SlotProps } from '@/components/slots';
import { aiStatus, readPhotos, type AiStatus } from './import/ai';
import { classify, mergeMenus, readFile, type ReadOutcome } from './import/read';
import { parseText } from './import/text';
import type { Allergen, DietaryTag, ImportRow, ParsedMenu } from './import/model';
import {
  EMPTY_MENU, acceptSuggestions, alignToMenu, dropRows, editRow, moveTo, relanguage, reviewFlags, setStation, summarize, toPayload, toggleAllergen, toggleDiet,
  type ImportPayload,
} from './import/review';
import { errorText, translateMenu, useExistingMenu, useImportMenu, useOnboarding, type ImportResult } from './api';
import ImportStart from './ImportStart';
import { ReviewRow } from './ReviewRow';
import SourcePreview, { type Preview } from './SourcePreview';

type Phase = 'start' | 'reading' | 'review' | 'done';
type Filter = 'all' | 'fix' | 'menu' | 'left';

interface Loaded { menu: ParsedMenu; source: ImportPayload['source']; sourceName: string; preview: Preview }

const CURRENCY_SIGN: Record<string, string> = { BAM: 'KM', EUR: '€', RSD: 'RSD', HRK: 'kn' };
const PAGE = 60;

const seg = (on: boolean) => cn('inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-[13px] font-sans font-medium transition-colors motion-reduce:transition-none md:min-h-[36px]', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground');

export default function ImportMenu(_props: SlotProps['admin.menu.tabs']) {
  const [phase, setPhase] = React.useState<Phase>('start');
  const [problem, setProblem] = React.useState<{ message: string; scannedPdf?: File } | null>(null);
  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const [rows, setRows] = React.useState<ImportRow[]>([]);
  const [language, setLanguage] = React.useState<'bs' | 'en'>('bs');
  const [mode, setMode] = React.useState<'add' | 'replace'>('add');
  const [filter, setFilter] = React.useState<Filter>('all');
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = React.useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = React.useState(PAGE);
  const [translate, setTranslate] = React.useState(false);
  const [confirmReplace, setConfirmReplace] = React.useState(false);
  const [moving, setMoving] = React.useState(false);
  const [moveCat, setMoveCat] = React.useState('');
  const [moveSec, setMoveSec] = React.useState('');
  const [result, setResult] = React.useState<(ImportResult & { translated?: string }) | null>(null);
  const [aligned, setAligned] = React.useState(false);

  const ai = useQuery({ queryKey: ['onboarding', 'ai-status'], queryFn: () => aiStatus(), staleTime: 60_000 });
  const aiState: AiStatus | null = ai.data ?? null;
  const onboarding = useOnboarding();
  const menu = useExistingMenu();
  const importer = useImportMenu();
  const attempt = React.useRef<{ sig: string; key: string } | null>(null);
  const top = React.useRef<HTMLDivElement>(null);

  const existing = menu.data ?? EMPTY_MENU;
  const hasMenu = existing.dishes.length > 0;
  const hasOrders = (onboarding.data?.counts.orders ?? 0) > 0;
  const currency = CURRENCY_SIGN[onboarding.data?.venue.currency ?? 'BAM'] ?? onboarding.data?.venue.currency ?? 'KM';

  React.useEffect(() => { window.scrollTo({ top: 0 }); }, [phase]);
  React.useEffect(() => () => { if (loaded?.preview?.kind === 'images') loaded.preview.urls.forEach((u) => URL.revokeObjectURL(u)); if (loaded?.preview?.kind === 'pdf') URL.revokeObjectURL(loaded.preview.url); }, [loaded]);

  // Join the import to what the menu already has: a "Piće" goes under the menu's own "Drinks".
  React.useEffect(() => {
    if (phase === 'review' && !aligned && !menu.isLoading) {
      setRows((r) => alignToMenu(r, existing));
      setAligned(true);
    }
  }, [phase, aligned, menu.isLoading, existing]);

  const flags = React.useMemo(() => reviewFlags(rows, existing), [rows, existing]);
  const summary = React.useMemo(() => summarize(rows, flags), [rows, flags]);

  // --------------------------------------------------------------------------------- reading

  const start = (l: Loaded) => {
    setLoaded(l);
    setRows(l.menu.rows);
    setLanguage(l.menu.language);
    setMode('add');
    setFilter('all');
    setSelected(new Set());
    setOpen(new Set());
    setShown(PAGE);
    setAligned(false);
    setResult(null);
    attempt.current = null;
    setPhase('review');
  };

  const finish = (menus: ParsedMenu[], files: File[], previews: string[][], photoPreview: Preview, notes: string[]) => {
    const kinds = [...new Set(menus.map((m) => m.kind))];
    const merged = menus.length === 1 ? menus[0] : mergeMenus(kinds[0], menus, notes);
    if (!merged) return false;
    if (notes.length && menus.length === 1) merged.notes = [...merged.notes, ...notes];
    const name = files.length ? (files.length === 1 ? files[0].name : `${files[0].name} and ${files.length - 1} more`) : 'Pasted text';
    const preview: Preview = photoPreview ?? (previews[0]?.length ? { kind: 'text', title: files[0]?.name ?? 'Pasted text', lines: previews[0] } : null);
    start({ menu: merged, source: kinds[0] === 'csv' || kinds[0] === 'xlsx' || kinds[0] === 'pdf' || kinds[0] === 'photo' ? kinds[0] : 'text', sourceName: name, preview });
    return true;
  };

  const photoPreview = (files: File[]): Preview => {
    const images = files.filter((f) => classify(f) === 'photo');
    if (images.length && images.length === files.length) return { kind: 'images', urls: images.map((f) => URL.createObjectURL(f)), names: images.map((f) => f.name) };
    const pdf = files.find((f) => classify(f) === 'pdf');
    return pdf && files.length === 1 ? { kind: 'pdf', url: URL.createObjectURL(pdf), name: pdf.name } : null;
  };

  const readAll = async (files: File[], asPhotos: File[] = []) => {
    setPhase('reading');
    setProblem(null);
    const menus: ParsedMenu[] = [];
    const previews: string[][] = [];
    const messages: string[] = [];
    const toPhotos: File[] = [...asPhotos];
    let scanned: File | undefined;
    for (const file of files) {
      if (classify(file) === 'photo') { toPhotos.push(file); continue; }
      const out: ReadOutcome = await readFile(file);
      if (out.menu) { menus.push(out.menu); previews.push(out.preview ?? []); continue; }
      if (out.problem?.code === 'scan' && classify(file) === 'pdf') { toPhotos.push(file); scanned = scanned ?? file; continue; }
      messages.push(`${file.name}: ${out.problem?.message ?? 'could not be read.'}`);
    }
    if (toPhotos.length) {
      const status = aiState ?? (await aiStatus());
      if (!status.configured) messages.push((status as { message: string }).message);
      else {
        const read = await readPhotos(toPhotos);
        if ('problem' in read) messages.push(read.problem.message);
        else menus.push(read.menu);
      }
    }
    if (!menus.length || !finish(menus, files.length ? files : toPhotos, previews, photoPreview(files.length ? files : toPhotos), [])) {
      setProblem({ message: messages.join(' ') || 'No dishes could be found. Check that the file has names and prices.', scannedPdf: scanned });
      setPhase('start');
      return;
    }
    if (messages.length) toast.message(messages.join(' '));
  };

  const readText = (text: string) => {
    const menu = parseText(text, { kind: 'text' });
    if (!menu) { setProblem({ message: 'No dishes with a price were found in this text. Put a dish and its price on each line, for example “Margherita 8,50 KM”.' }); return; }
    setProblem(null);
    start({ menu, source: 'text', sourceName: 'Pasted text', preview: { kind: 'text', title: 'Pasted text', lines: text.split(/\r\n|\n|\r/).slice(0, 40) } });
  };

  // ----------------------------------------------------------------------------- editing

  const change = React.useCallback((id: string, patch: Partial<ImportRow>) => setRows((r) => editRow(r, id, patch)), []);
  const select = React.useCallback((id: string, on: boolean) => setSelected((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; }), []);
  const expand = React.useCallback((id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  const tickAllergen = React.useCallback((id: string, a: Allergen) => setRows((r) => r.map((x) => (x.id === id ? toggleAllergen(x, a) : x))), []);
  const tickDiet = React.useCallback((id: string, d: DietaryTag) => setRows((r) => r.map((x) => (x.id === id ? toggleDiet(x, d) : x))), []);
  const tickSuggested = React.useCallback((id: string) => setRows((r) => acceptSuggestions(r, new Set([id]))), []);

  const visible = React.useMemo(() => rows.filter((r) => {
    const f = flags.get(r.id) ?? [];
    if (filter === 'left') return !r.include;
    if (filter === 'fix') return r.include && f.some((x) => x.level === 'error' || x.level === 'warn');
    if (filter === 'menu') return r.include && f.some((x) => x.code.startsWith('dup_'));
    return true;
  }), [rows, flags, filter]);
  const page = visible.slice(0, shown);
  const allShownSelected = page.length > 0 && page.every((r) => selected.has(r.id));

  const categoryChoices = React.useMemo(() => [...new Set([...rows.map((r) => r.category), ...existing.categories.map((c) => c.name)].filter(Boolean))], [rows, existing]);

  const applyMove = () => {
    if (!moveCat.trim()) return;
    setRows((r) => moveTo(r, selected, moveCat, moveSec || undefined));
    setMoving(false); setMoveCat(''); setMoveSec('');
    toast.success(`${selected.size} moved to ${moveCat.trim()}`);
  };

  // ----------------------------------------------------------------------------- committing

  const built = React.useMemo(() => toPayload(rows, flags, { language, source: loaded?.source ?? 'manual', sourceName: loaded?.sourceName }), [rows, flags, language, loaded]);
  const sendable = built.payload.rows.length;
  const canImport = sendable > 0 && summary.errors === 0 && !importer.isPending;

  const runImport = () => {
    const sig = JSON.stringify([built.payload, mode]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: crypto.randomUUID() };
    importer.mutate({ payload: built.payload, mode, key: attempt.current.key }, {
      onSuccess: async (res) => {
        let translated: string | undefined;
        if (translate) {
          try { const t = await translateMenu(); translated = t.message ?? 'The other languages were filled in.'; } catch { translated = 'The other languages could not be filled in: translation is not set up for this restaurant. Dishes were imported.'; }
        }
        setResult({ ...res, translated });
        setPhase('done');
      },
      onError: (e) => toast.error(errorText(e)),
    });
  };
  const onImportClick = () => { if (mode === 'replace' && hasMenu) setConfirmReplace(true); else runImport(); };

  // --------------------------------------------------------------------------------- views

  if (phase === 'start' || phase === 'reading') {
    return (
      <div ref={top} className="max-w-5xl">
        <header className="mb-5">
          <h2 className="font-serif text-2xl font-semibold">Import your menu</h2>
          <p className="mt-1 max-w-2xl text-sm font-sans leading-relaxed text-muted-foreground">
            Give us what you already have and check the result in a few minutes, instead of typing every dish. You see everything before it is saved.
          </p>
        </header>
        {phase === 'reading' ? (
          <AdminCard className="flex items-center gap-3 p-6" role="status" aria-live="polite">
            <Loader2 className="h-5 w-5 animate-spin text-primary motion-reduce:animate-none" aria-hidden />
            <p className="text-sm font-sans">Reading your menu… a photo can take up to half a minute.</p>
          </AdminCard>
        ) : (
          <ImportStart busy={false} ai={aiState} problem={problem} onFiles={(f) => void readAll(f)} onPhotos={(f) => void readAll([], f)} onText={readText} onReadAsPhoto={(f) => void readAll([], [f])} />
        )}
      </div>
    );
  }

  if (phase === 'done' && result) {
    return (
      <div ref={top} className="max-w-3xl">
        <AdminCard className="p-6 sm:p-8" role="status" data-testid="import-done">
          <span className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-emerald-600/10 text-emerald-700 dark:text-emerald-400" aria-hidden><Check className="h-6 w-6" /></span>
          <h2 className="font-serif text-2xl font-semibold">
            {result.items_created + result.items_updated === 0 ? 'Nothing new to add' : `${result.items_created} ${result.items_created === 1 ? 'dish' : 'dishes'} added to your menu`}
          </h2>
          <ul className="mt-3 space-y-1 text-sm font-sans text-muted-foreground">
            {result.categories_created + result.sections_created > 0 && <li>{result.categories_created} new {result.categories_created === 1 ? 'category' : 'categories'} and {result.sections_created} new {result.sections_created === 1 ? 'section' : 'sections'}.</li>}
            {result.items_updated > 0 && <li>{result.items_updated} {result.items_updated === 1 ? 'price' : 'prices'} updated.</li>}
            {result.items_skipped > 0 && <li>{result.items_skipped} already on your menu, left as they were.</li>}
            {result.replaced.items > 0 && <li>{result.replaced.items} earlier {result.replaced.items === 1 ? 'dish' : 'dishes'} moved to Recently deleted.</li>}
            {result.replayed && <li>This import had already been done: nothing was added twice.</li>}
            {result.translated && <li>{result.translated}</li>}
          </ul>
          <p className="mt-4 rounded-lg bg-muted px-3 py-2 text-[13px] font-sans leading-snug">
            Allergens were saved only where you ticked them. Photos for the dishes can be added in Dishes.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild className="min-h-[44px] gap-2 rounded-lg font-sans"><Link to="/admin/menu">See the menu <ArrowRight className="h-4 w-4" aria-hidden /></Link></Button>
            {onboarding.data && !onboarding.data.venue.is_live && (
              <Button asChild variant="outline" className="min-h-[44px] gap-2 rounded-lg font-sans"><Link to="/admin/get-ready">Back to Get ready to open</Link></Button>
            )}
            <Button variant="ghost" className="min-h-[44px] gap-2 rounded-lg font-sans" onClick={() => { setPhase('start'); setLoaded(null); setRows([]); }}><RotateCcw className="h-4 w-4" aria-hidden /> Import another</Button>
          </div>
        </AdminCard>
      </div>
    );
  }

  const filters: { key: Filter; label: string; n: number }[] = [
    { key: 'all', label: 'All', n: rows.length },
    { key: 'fix', label: 'To check', n: rows.filter((r) => r.include && (flags.get(r.id) ?? []).some((f) => f.level !== 'info')).length },
    { key: 'menu', label: 'Already on menu', n: rows.filter((r) => r.include && (flags.get(r.id) ?? []).some((f) => f.code.startsWith('dup_'))).length },
    { key: 'left', label: 'Left out', n: rows.filter((r) => !r.include).length },
  ];

  return (
    <div ref={top} data-testid="import-review">
      <datalist id="onb-categories">{categoryChoices.map((c) => <option key={c} value={c} />)}</datalist>

      <header className="mb-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-serif text-2xl font-semibold">Check your menu</h2>
            <p className="mt-1 text-sm font-sans text-muted-foreground" data-testid="import-summary">
              {summary.included} {summary.included === 1 ? 'dish' : 'dishes'} in {summary.categories} {summary.categories === 1 ? 'category' : 'categories'} and {summary.sections} {summary.sections === 1 ? 'section' : 'sections'}, from {loaded?.sourceName}.
            </p>
          </div>
          <Button variant="ghost" className="-ms-3 min-h-[44px] gap-2 rounded-lg font-sans" onClick={() => { setPhase('start'); setLoaded(null); setRows([]); }}><RotateCcw className="h-4 w-4" aria-hidden /> Start over</Button>
        </div>
        {loaded?.menu.notes.length ? (
          <details className="group mt-3 rounded-xl bg-muted text-[13px] font-sans leading-snug" data-testid="import-notes" open={loaded.menu.notes.length === 1}>
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 px-4 font-medium [&::-webkit-details-marker]:hidden">
              {loaded.menu.notes.length === 1 ? 'A note about the file' : `${loaded.menu.notes.length} notes about the file`}
              <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
            </summary>
            <ul className="space-y-1 px-4 pb-3">
              {loaded.menu.notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          </details>
        ) : null}
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <aside className="order-2 lg:order-1">
          <div className="lg:sticky lg:top-4">
            <SourcePreview preview={loaded?.preview ?? null} />
          </div>
        </aside>

        <section className="order-1 min-w-0 lg:order-2" aria-label="The dishes found">
          <AdminCard className="mb-4 space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <div>
                <p className="mb-1.5 text-[11px] font-sans font-semibold uppercase tracking-wide text-muted-foreground">Show</p>
                <div role="group" aria-label="Filter the dishes" className="flex flex-wrap gap-1.5">
                  {filters.map((f) => (
                    <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setShown(PAGE); }} className={seg(filter === f.key)}>
                      {f.label} <span className="tabular-nums opacity-80">{f.n}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-sans font-semibold uppercase tracking-wide text-muted-foreground">The menu is in</p>
                <div role="group" aria-label="Language of the menu" className="flex flex-wrap gap-1.5">
                  {([['bs', 'Bosnian'], ['en', 'English']] as const).map(([k, label]) => (
                    <button key={k} type="button" aria-pressed={language === k} onClick={() => { setLanguage(k); setRows((r) => relanguage(r, k)); }} className={seg(language === k)}>{label}</button>
                  ))}
                </div>
              </div>
            </div>

            {hasMenu && (
              <fieldset className="space-y-2">
                <legend className="mb-1 text-[11px] font-sans font-semibold uppercase tracking-wide text-muted-foreground">Your menu already has {existing.dishes.length} {existing.dishes.length === 1 ? 'dish' : 'dishes'}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className={cn('flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border p-3', mode === 'add' ? 'border-primary bg-primary/5' : 'border-border')}>
                    <input type="radio" name="import-mode" checked={mode === 'add'} onChange={() => setMode('add')} className="mt-1 h-4 w-4 accent-[hsl(var(--primary))]" />
                    <span className="text-[13px] font-sans leading-snug"><strong className="block font-semibold">Add to my menu</strong>Dishes with the same name are not added twice.</span>
                  </label>
                  <label className={cn('flex min-h-[44px] items-start gap-3 rounded-xl border p-3', hasOrders ? 'cursor-not-allowed opacity-60' : 'cursor-pointer', mode === 'replace' ? 'border-destructive bg-destructive/5' : 'border-border')}>
                    <input type="radio" name="import-mode" checked={mode === 'replace'} disabled={hasOrders} onChange={() => setMode('replace')} className="mt-1 h-4 w-4 accent-[hsl(var(--primary))]" />
                    <span className="text-[13px] font-sans leading-snug"><strong className="block font-semibold">Replace my menu</strong>{hasOrders ? 'Not possible: guests have already ordered from this menu. Add to it instead.' : 'The current menu goes to Recently deleted. Only before the first order.'}</span>
                  </label>
                </div>
              </fieldset>
            )}

            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-[13px] font-sans leading-snug">
              <Checkbox checked={translate} onCheckedChange={(v) => setTranslate(v === true)} className="mt-0.5" />
              <span><strong className="font-semibold">Translate into the other languages afterwards</strong><span className="block text-muted-foreground">Machine translation, marked as such in Dishes. Look it over before guests rely on it.</span></span>
            </label>
          </AdminCard>

          <div className="mb-2 flex items-center justify-between gap-3">
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-[13px] font-sans font-medium">
              <Checkbox checked={allShownSelected} onCheckedChange={(v) => setSelected((s) => { const n = new Set(s); page.forEach((r) => (v === true ? n.add(r.id) : n.delete(r.id))); return n; })} aria-label="Select all the dishes shown" />
              Select all shown ({page.length})
            </label>
            <p className="text-[12.5px] font-sans text-muted-foreground">Prices in {currency}</p>
          </div>

          {visible.length === 0 ? (
            <AdminCard className="p-8 text-center text-sm font-sans text-muted-foreground">Nothing here. Choose another filter.</AdminCard>
          ) : (
            <ul className="space-y-3" aria-label="Dishes">
              {page.map((row, i) => (
                <ReviewRow
                  key={row.id} row={row} index={i} flags={flags.get(row.id) ?? []} selected={selected.has(row.id)} expanded={open.has(row.id)}
                  currencyLabel={currency} categoryListId="onb-categories"
                  onSelect={select} onChange={change} onExpand={expand} onToggleAllergen={tickAllergen} onToggleDiet={tickDiet} onTickSuggested={tickSuggested}
                />
              ))}
            </ul>
          )}
          {visible.length > shown && (
            <div className="mt-4 text-center"><Button variant="outline" className="min-h-[44px] rounded-lg font-sans" onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, visible.length - shown)} more of {visible.length - shown}</Button></div>
          )}

          {/* One bar at the bottom: what is selected, and the import. */}
          <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-20 mt-6 space-y-2 lg:bottom-4">
            {selected.size > 0 && (
              <div role="region" aria-label="Actions for the selected dishes" className="rounded-2xl border border-border bg-card p-2.5 shadow-lux" data-testid="bulk-bar">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 text-[13px] font-sans font-semibold" aria-live="polite">{selected.size} selected</span>
                  <Button size="sm" variant="outline" className="min-h-[44px] rounded-lg font-sans md:min-h-[36px]" onClick={() => setRows((r) => setStation(r, selected, 'kitchen'))}>Kitchen</Button>
                  <Button size="sm" variant="outline" className="min-h-[44px] rounded-lg font-sans md:min-h-[36px]" onClick={() => setRows((r) => setStation(r, selected, 'bar'))}>Bar</Button>
                  <Button size="sm" variant="outline" className="min-h-[44px] rounded-lg font-sans md:min-h-[36px]" aria-expanded={moving} onClick={() => setMoving((v) => !v)}>Move to…</Button>
                  <Button size="sm" variant="outline" className="min-h-[44px] rounded-lg font-sans md:min-h-[36px]" onClick={() => { setRows((r) => dropRows(r, selected)); setSelected(new Set()); }}>Leave out</Button>
                  <Button size="sm" variant="ghost" className="min-h-[44px] rounded-lg font-sans md:min-h-[36px]" onClick={() => setSelected(new Set())}>Clear</Button>
                </div>
                {moving && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <Input list="onb-categories" value={moveCat} onChange={(e) => setMoveCat(e.target.value)} placeholder="Category" aria-label="Move to category" className="h-11 rounded-lg text-base md:h-10 md:text-sm" />
                    <Input value={moveSec} onChange={(e) => setMoveSec(e.target.value)} placeholder="Section (optional)" aria-label="Move to section" className="h-11 rounded-lg text-base md:h-10 md:text-sm" />
                    <Button className="min-h-[44px] rounded-lg font-sans md:min-h-[40px]" disabled={!moveCat.trim()} onClick={applyMove}>Move</Button>
                  </div>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3 shadow-lux">
              <p className="min-w-0 flex-1 basis-48 text-[13px] font-sans leading-snug" data-testid="import-status">
                {summary.errors > 0 ? (
                  <span className="flex items-start gap-2 font-medium text-destructive-strong"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {summary.errors} {summary.errors === 1 ? 'dish needs' : 'dishes need'} fixing (marked in red) or leaving out.</span>
                ) : sendable === 0 ? (
                  <span className="text-muted-foreground">No dish is ticked to import.</span>
                ) : (
                  <span className="text-muted-foreground">{sendable} {sendable === 1 ? 'dish' : 'dishes'} will be {mode === 'replace' ? 'the new menu' : 'added'}{summary.warnings ? `, ${summary.warnings} to look at` : ''}.</span>
                )}
              </p>
              <Button disabled={!canImport} onClick={onImportClick} data-testid="import-commit" className="min-h-[48px] w-full gap-2 rounded-xl px-6 font-sans text-base sm:w-auto">
                {importer.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
                {importer.isPending ? 'Importing…' : mode === 'replace' ? `Replace the menu with ${sendable}` : `Import ${sendable} ${sendable === 1 ? 'dish' : 'dishes'}`}
              </Button>
            </div>
          </div>
        </section>
      </div>

      <AlertDialog open={confirmReplace} onOpenChange={setConfirmReplace}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace your whole menu?</AlertDialogTitle>
            <AlertDialogDescription>
              Your {existing.dishes.length} current {existing.dishes.length === 1 ? 'dish' : 'dishes'} and their categories go to Recently deleted, and these {sendable} become the menu. Nobody has ordered yet, so nothing in the orders is touched. You can bring the old dishes back from Recently deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px]">Keep my menu</AlertDialogCancel>
            <AlertDialogAction className="min-h-[44px] bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={runImport}>Replace the menu</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
