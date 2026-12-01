/**
 * The waiter's order pad: take a table's round on a phone, in one hand, faster than on a
 * till handheld.
 *
 * - One tap adds a dish; the same tap again adds another. The twelve dishes sold most are the
 *   first thing on the screen (quick keys), the rest follows by category, and a search field
 *   finds anything by the start of a word, with or without č, ć, đ, š, ž.
 * - A dish with options that has to be answered opens workstream A's option picker; any other
 *   dish with options adds "as it comes" on a tap and opens the picker on a long press.
 * - Everything a thumb reaches for is at the bottom: what is on the round, undo, Send.
 * - Send is idempotent: one key per round, kept across retries, so a second press after a
 *   dropped connection sends nothing twice. The round survives a reload until it is sent.
 * - Through an internet drop (docs/offline.md) Send keeps the round on the phone with that key and
 *   sends it when the connection is back; a table opened offline (`new-<table id>`) is opened and
 *   sent in one go then.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ChevronUp, CloudOff, Loader2, Minus, Plus, RefreshCw, RotateCcw, Search, Send, SlidersHorizontal, Trash2, Undo2, Users, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { storageKey } from '@/lib/pack-storage';
import { useStaffDocument } from '@/components/staff/useStaffDocument';
import { anotherRound, placeStaffOrder, refusedItemIds, staffCartView, waiterCheck, WAITER_KEYS } from './api';
import ItemSheet from './ItemSheet';
import {
  addLine, addRound, cartToPad, changeQuantity, countByItem, lineDetail, money, padCount, padTotalMinor, quickKeyItems,
  searchItems, seatLabel, sections, sendErrorMessage, setNote, toOrderInput, undoLast, type AddOptions, type PadItem, type PadLine,
} from './model';
import { useOrderMenu } from './useOrderMenu';
import { CourseChip } from '@/features/courses/pad';
import { sendRound, setLineCourse, withCourses } from '@/features/courses/pad-model';
import { OfflineBand, isRetryable, queueAction, runOrQueue } from '@/features/offline';
import { pendingTableOf, roundFromCheck, type RoundDisplayLine } from './offline';
import type { FloorTable } from './api';

interface Draft {
  lines: PadLine[];
  /** The idempotency key of this round: made with its first line, kept until it is sent or changed after a failure. */
  key: string | null;
}

const draftKey = (checkId: string) => `${storageKey('waiter-pad')}:${checkId}`;
const newId = () => crypto.randomUUID();

function loadDraft(checkId: string): Draft {
  try {
    const raw = JSON.parse(sessionStorage.getItem(draftKey(checkId)) ?? 'null') as Draft | null;
    if (raw && Array.isArray(raw.lines)) return { lines: raw.lines, key: typeof raw.key === 'string' ? raw.key : null };
  } catch { /* a broken draft is no draft */ }
  return { lines: [], key: null };
}

const OrderPad = () => {
  const { checkId = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { items, quick, loading, error, reload } = useOrderMenu();
  /** A table opened on this phone while offline: no check yet (docs/offline.md). */
  const pendingTable = pendingTableOf(checkId);
  const check = useQuery({ queryKey: WAITER_KEYS.check(checkId), queryFn: () => waiterCheck(checkId), enabled: !!checkId && !pendingTable, staleTime: 5_000 });
  const guestCart = useQuery({ queryKey: WAITER_KEYS.cart(checkId), queryFn: () => staffCartView(checkId), enabled: !!checkId && !pendingTable, refetchInterval: 5_000 });
  const floorTable = pendingTable ? (qc.getQueryData<FloorTable[]>(WAITER_KEYS.floor) ?? []).find((t) => t.id === pendingTable) ?? null : null;
  const tableNumber = check.data?.table_number ?? floorTable?.table_number ?? null;
  useStaffDocument(tableNumber ? `Order · Table ${tableNumber}` : 'Order', 'floor');

  const [draft, setDraft] = useState<Draft>(() => loadDraft(checkId));
  /** Opened from the till ("Add items", "Open a table"): Send and Back go back there. */
  const opened = useLocation();
  const [returnTo] = useState(() => {
    const back = (opened.state as { back?: unknown } | null)?.back;
    return typeof back === 'string' && back.startsWith('/') ? back : null;
  });
  const { lines } = draft;
  useEffect(() => {
    try {
      if (lines.length === 0) sessionStorage.removeItem(draftKey(checkId));
      else sessionStorage.setItem(draftKey(checkId), JSON.stringify(draft));
    } catch { /* storage full or blocked: the round lives on this screen */ }
  }, [draft, lines.length, checkId]);

  /** Change the round. A change after a failed send makes it a new intent: a new key. */
  const failed = useRef(false);
  const change = useCallback((fn: (lines: PadLine[]) => PadLine[]) => {
    setDraft((d) => {
      const next = fn(d.lines);
      const key = failed.current || !d.key ? null : d.key;
      failed.current = false;
      return { lines: next, key };
    });
  }, []);

  const [query, setQuery] = useState('');
  const [seat, setSeat] = useState<string | null>(null);
  const [seats, setSeats] = useState(0);
  const [bySeat, setBySeat] = useState(false);
  const [configuring, setConfiguring] = useState<PadItem | null>(null);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<string[]>([]);
  const lastTouched = useRef<string | null>(null);

  const counts = useMemo(() => countByItem(lines), [lines]);
  const count = padCount(lines);
  const total = padTotalMinor(lines);
  const quickItems = useMemo(() => quickKeyItems(quick, items, 12), [quick, items]);
  const menuSections = useMemo(() => sections(items), [items]);
  const found = useMemo(() => searchItems(items, query), [items, query]);
  const searching = query.trim().length > 0;

  const add = useCallback((item: PadItem, opts: AddOptions = {}) => {
    change((ls) => {
      const next = addLine(ls, item, { guest_label: seat, ...opts }, newId);
      const touched = next.find((l, i) => l !== ls[i]) ?? next[next.length - 1];
      lastTouched.current = touched?.id ?? null;
      return next;
    });
    setRefused((r) => r.filter((id) => id !== item.id));
    if (navigator.vibrate) navigator.vibrate(8);
  }, [change, seat]);

  /** A tap: add it, or ask first when it cannot be added as it comes. */
  const tap = (item: PadItem) => {
    if (!item.orderable) return;
    if (item.must_choose) setConfiguring(item);
    else add(item);
  };

  const loadRound = async () => {
    try {
      // Offline: the last round as this phone last saw it (docs/offline.md).
      const round = await anotherRound(checkId).catch((err) => {
        if (!isRetryable(err) || !check.data) throw err;
        return roundFromCheck(check.data, items);
      });
      if (!round.from_order_id) { toast.info('Nothing ordered at this table yet'); return; }
      change((ls) => addRound(ls, round, seat, newId));
      const left = round.unavailable.map((u) => `${u.quantity}× ${u.name ?? 'a dish'}`);
      if (round.lines.length === 0) toast.warning(`Nothing from the last round can be ordered now: ${left.join(', ')}`, { duration: 8000 });
      else if (left.length > 0) toast.warning(`Added the last round. Left out, not available now: ${left.join(', ')}`, { duration: 8000 });
      else toast.success(round.drinks_only ? 'Added the last round of drinks' : 'Added the last order');
    } catch (err) {
      toast.error(sendErrorMessage(err).replace(/^Not sent: /, ''));
    }
  };

  const takeGuestCart = () => {
    const { lines: next, skipped } = cartToPad(lines, guestCart.data?.lines ?? []);
    change(() => next);
    if (skipped.length > 0) toast.warning(`Left out, not available now: ${skipped.map((s) => s.name ?? 'a dish').join(', ')}`);
  };

  const send = async () => {
    if (sending || lines.length === 0) return;
    const key = draft.key ?? newIdempotencyKey();
    if (!draft.key) setDraft((d) => ({ ...d, key }));
    setSending(true);
    // The waiter's course on a line goes with it, also through the offline queue (src/features/offline/senders.ts).
    const items = withCourses(lines, toOrderInput(lines));
    const lineTotalsMinor = lines.map((l) => l.unit_minor * l.quantity);
    const display: RoundDisplayLine[] = lines.map((l) => ({ name: l.name, quantity: l.quantity, total_minor: l.unit_minor * l.quantity }));
    const label = `Table ${tableNumber ?? '?'} · ${count} ${count === 1 ? 'item' : 'items'}`;
    try {
      const done = pendingTable
        ? {
          queued: true as const,
          intent: await queueAction({
            id: key, kind: 'order.open_and_place', label,
            args: { tableId: pendingTable, covers: null, openKey: `${key}-open`, items, guestLabel: null, expectedTotalMinor: total, lineTotalsMinor, display },
            scope: { tableId: pendingTable, tableNumber },
          }),
        }
        : await runOrQueue(
          {
            id: key, kind: 'order.place', label,
            args: { checkId, items, guestLabel: null, expectedTotalMinor: total, lineTotalsMinor, display },
            scope: { checkId, tableId: check.data?.table_id ?? null, tableNumber },
          },
          () => sendRound(checkId, lines, items, key, placeStaffOrder),
        );
      sessionStorage.removeItem(draftKey(checkId));
      setDraft({ lines: [], key: null });
      if (done.queued) {
        toast.info(`Table ${tableNumber ?? ''}: saved on this phone. The kitchen gets it when the connection is back.`.replace('  ', ' '), { duration: 6000 });
        navigate(returnTo ?? (pendingTable ? '/waiter' : `/waiter/table/${checkId}`), { replace: true });
        return;
      }
      const order = (done as { result: Awaited<ReturnType<typeof placeStaffOrder>> }).result;
      void qc.invalidateQueries({ queryKey: WAITER_KEYS.check(checkId) });
      void qc.invalidateQueries({ queryKey: WAITER_KEYS.cart(checkId) });
      void qc.invalidateQueries({ queryKey: ['till'] });
      toast.success(`Table ${tableNumber ?? ''}: order ${order.order_code} sent · ${money(order.total_minor)}`.replace('  ', ' '));
      navigate(returnTo ?? `/waiter/table/${checkId}`, { replace: true });
    } catch (err) {
      failed.current = true;
      const ids = refusedItemIds(err);
      setRefused(ids);
      if (ids.length > 0) { setTicketOpen(true); reload(); }
      toast.error(sendErrorMessage(err), { duration: 8000 });
    } finally {
      setSending(false);
    }
  };

  // "Another round" on the table's check lands here with the round asked for: load it once.
  const location = useLocation();
  const roundAsked = useRef((location.state as { round?: boolean } | null)?.round === true);
  useEffect(() => {
    if (!roundAsked.current) return;
    roundAsked.current = false;
    navigate(location.pathname, { replace: true, state: returnTo ? { back: returnTo } : null });
    void loadRound();
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const othersCart = (guestCart.data?.lines ?? []).filter((l) => !lines.some((p) => p.id === l.client_line_id));
  const hasOrders = (check.data?.orders ?? []).some((o) => o.status !== 'cancelled');

  return (
    <div className="min-h-screen bg-background pb-[calc(9.5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center gap-1 px-2 pt-2">
          <Button variant="ghost" className="h-11 w-11 shrink-0 px-0" aria-label={returnTo ? 'Back to the till' : 'Back to the table'} onClick={() => navigate(returnTo ?? (pendingTable ? '/waiter' : `/waiter/table/${checkId}`))}>
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </Button>
          <h1 className="min-w-0 flex-1 truncate font-serif text-[22px] font-bold leading-none tracking-tight">
            {tableNumber ? `Table ${tableNumber}` : 'Order'}
          </h1>
          <Button
            variant={bySeat ? 'default' : 'ghost'}
            className="h-11 shrink-0 gap-1.5 px-3 text-sm"
            aria-pressed={bySeat}
            onClick={() => { setBySeat((v) => !v); if (bySeat) setSeat(null); else if (seats === 0) setSeats(2); }}
          >
            <Users className="h-4 w-4" aria-hidden /> By guest
          </Button>
          {hasOrders && (
            <Button variant="ghost" className="h-11 shrink-0 gap-1.5 px-3 text-sm" onClick={() => { void loadRound(); }}>
              <RotateCcw className="h-4 w-4" aria-hidden /> Round
            </Button>
          )}
        </div>

        {bySeat && (
          <div className="mx-auto flex max-w-3xl gap-2 overflow-x-auto px-3 pt-2" role="radiogroup" aria-label="Who the next dishes are for">
            {[null, ...Array.from({ length: seats }, (_, i) => seatLabel(i + 1))].map((label) => (
              <button
                key={label ?? 'table'}
                type="button"
                role="radio"
                aria-checked={seat === label}
                onClick={() => setSeat(label)}
                className={`h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${seat === label ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground'}`}
              >
                {label ?? 'Whole table'}
              </button>
            ))}
            <button type="button" aria-label="One more guest" onClick={() => { setSeats((n) => Math.min(n + 1, 20)); setSeat(seatLabel(Math.min(seats + 1, 20))); }}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-dashed border-border text-muted-foreground">
              <Plus className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}

        <div className="mx-auto max-w-3xl px-3 pb-2 pt-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dishes"
              aria-label="Search dishes"
              className="h-11 w-full rounded-xl border border-border bg-card pl-9 pr-10 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
            />
            {searching && (
              <button type="button" aria-label="Clear the search" onClick={() => setQuery('')} className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-muted-foreground">
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
        </div>

        {!searching && menuSections.length > 1 && (
          <nav aria-label="Menu sections" className="mx-auto flex max-w-3xl gap-2 overflow-x-auto px-3 pb-2">
            {menuSections.map((s) => (
              <a key={s.id} href={`#pad-${s.id}`}
                onClick={(e) => { e.preventDefault(); document.getElementById(`pad-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
                className="flex h-11 shrink-0 items-center rounded-full bg-muted px-4 text-sm font-medium text-foreground">
                {s.name}
              </a>
            ))}
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-3xl px-3 pt-3">
        <OfflineBand device="phone" className="mb-3" />
        {error && (
          <div role="alert" className="mb-3 flex items-center gap-3 rounded-xl border-2 border-destructive/40 bg-destructive/5 px-3 py-2 text-sm font-semibold">
            <CloudOff className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
            <span className="min-w-0 flex-1">The menu could not be loaded.</span>
            <Button variant="outline" className="h-10 gap-1.5 bg-card" onClick={reload}><RefreshCw className="h-4 w-4" aria-hidden /> Retry</Button>
          </div>
        )}

        {othersCart.length > 0 && (
          <div className="mb-3 flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2.5 shadow-lux">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">The guests have {othersCart.reduce((n, l) => n + l.quantity, 0)} in their cart</p>
              <p className="truncate text-sm text-muted-foreground">{othersCart.map((l) => `${l.quantity}× ${l.name ?? 'dish'}`).join(', ')}</p>
            </div>
            <Button variant="outline" className="h-11 shrink-0 bg-card text-sm font-semibold" onClick={takeGuestCart}>Add to round</Button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-3 gap-2">{Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="h-[72px] rounded-xl" />)}</div>
        ) : searching ? (
          <section aria-label="Search results">
            {found.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border/60 bg-muted/30 px-4 py-8 text-center text-sm text-muted-foreground">
                No dish matches &ldquo;{query.trim()}&rdquo;.
              </p>
            ) : (
              <Grid items={found} counts={counts} onTap={tap} onOptions={setConfiguring} />
            )}
          </section>
        ) : (
          <>
            {quickItems.length > 0 && (
              <section aria-label="Quick keys" className="mb-5">
                <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Most ordered</h2>
                <Grid items={quickItems} counts={counts} onTap={tap} onOptions={setConfiguring} />
              </section>
            )}
            {menuSections.map((s) => (
              <section key={s.id} id={`pad-${s.id}`} aria-label={s.name} className="mb-5 scroll-mt-[12rem]">
                <h2 className="mb-2 font-serif text-lg font-semibold">{s.name}</h2>
                <Grid items={s.items} counts={counts} onTap={tap} onOptions={setConfiguring} />
              </section>
            ))}
          </>
        )}
      </main>

      {/* The thumb's zone: what is on the round, undo, send. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-xl">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={count === 0}
              onClick={() => setTicketOpen(true)}
              aria-label={count === 0 ? 'Nothing on this round yet' : `This round: ${count} for ${money(total)}. Open it.`}
              className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-xl bg-muted px-3 text-start disabled:opacity-70"
            >
              {count === 0 ? (
                <span className="truncate text-sm text-muted-foreground">Tap a dish to add it</span>
              ) : (
                <>
                  <span className="grid h-7 min-w-[1.75rem] place-items-center rounded-full bg-foreground px-1.5 text-sm font-bold tabular-nums text-background">{count}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{lines.map((l) => l.name).reverse().join(', ')}</span>
                  <span className="shrink-0 text-[15px] font-semibold tabular-nums">{money(total)}</span>
                  <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </>
              )}
            </button>
            <Button variant="outline" className="h-12 w-12 shrink-0 bg-card px-0" aria-label="Undo the last tap" disabled={count === 0}
              onClick={() => change((ls) => undoLast(ls, lastTouched.current))}>
              <Undo2 className="h-5 w-5" aria-hidden />
            </Button>
          </div>
          <Button className="mt-2 h-14 w-full rounded-2xl text-base font-semibold" disabled={count === 0 || sending} onClick={() => { void send(); }}>
            {sending ? <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden /> : <Send className="mr-2 h-5 w-5" aria-hidden />}
            {sending ? 'Sending…' : count === 0 ? 'Send to the kitchen' : `Send ${count} to the kitchen`}
          </Button>
        </div>
      </div>

      <ItemSheet item={configuring} onClose={() => setConfiguring(null)} onAdd={(item, opts) => { add(item, opts); setConfiguring(null); }} />

      <Sheet open={ticketOpen} onOpenChange={setTicketOpen}>
        <SheetContent side="bottom" className="mx-auto max-h-[88dvh] max-w-3xl overflow-y-auto rounded-t-3xl px-4">
          <SheetHeader className="mb-2 pe-10 text-start">
            <SheetTitle className="font-serif text-xl">This round{tableNumber ? ` · Table ${tableNumber}` : ''}</SheetTitle>
            <SheetDescription>{count} for {money(total)}. Not sent yet.</SheetDescription>
          </SheetHeader>
          <ul className="divide-y divide-border/70">
            {lines.map((l) => {
              const bad = refused.includes(l.menu_item_id);
              return (
                <li key={l.id} className="py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="flex shrink-0 items-center rounded-full border border-border bg-card" role="group" aria-label={`How many ${l.name}`}>
                      <button type="button" aria-label={l.quantity === 1 ? `Remove ${l.name}` : `One fewer ${l.name}`} onClick={() => change((ls) => changeQuantity(ls, l.id, -1))}
                        className="grid h-11 w-11 place-items-center rounded-full">
                        {l.quantity === 1 ? <Trash2 className="h-4 w-4 text-muted-foreground" aria-hidden /> : <Minus className="h-4 w-4" aria-hidden />}
                      </button>
                      <span className="min-w-[1.5rem] text-center text-base font-semibold tabular-nums">{l.quantity}</span>
                      <button type="button" aria-label={`One more ${l.name}`} onClick={() => change((ls) => changeQuantity(ls, l.id, 1))}
                        className="grid h-11 w-11 place-items-center rounded-full text-primary">
                        <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden />
                      </button>
                    </div>
                    <button type="button" className="flex min-h-[44px] min-w-0 flex-1 flex-col justify-center text-start" onClick={() => setNoteFor(noteFor === l.id ? null : l.id)} aria-label={`${l.name}: add a note`}>
                      <span className={`block text-[15px] font-medium leading-snug ${bad ? 'text-destructive' : ''}`}>{l.name}</span>
                      {lineDetail(l) && <span className="block text-[13px] leading-snug text-muted-foreground">{lineDetail(l)}</span>}
                      {(l.guest_label || l.from_cart) && (
                        <span className="mt-0.5 inline-block self-start rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                          {l.guest_label ?? 'Guest'}{l.from_cart ? ' · from their cart' : ''}
                        </span>
                      )}
                      {bad && <span className="block text-[13px] font-semibold text-destructive">Cannot be ordered right now: take it off</span>}
                    </button>
                    <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{money(l.unit_minor * l.quantity)}</span>
                  </div>
                  <CourseChip line={l} onChange={(c) => change((ls) => setLineCourse(ls, l.id, c))} />
                  {noteFor === l.id && (
                    <input
                      autoFocus
                      defaultValue={l.notes ?? ''}
                      maxLength={200}
                      placeholder="Note for the kitchen"
                      aria-label={`Note for ${l.name}`}
                      enterKeyHint="done"
                      onBlur={(e) => { change((ls) => setNote(ls, l.id, e.target.value)); setNoteFor(null); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                      className="mt-2 h-11 w-full rounded-xl border border-border bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <div className="sticky bottom-0 -mx-4 mt-3 flex gap-2 border-t border-border/60 bg-background/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
            <Button variant="outline" className="h-14 shrink-0 rounded-2xl bg-card px-4 text-sm text-muted-foreground" disabled={count === 0}
              onClick={() => { change(() => []); setTicketOpen(false); }}>
              Clear
            </Button>
            <Button className="h-14 min-w-0 flex-1 rounded-2xl text-base font-semibold" disabled={count === 0 || sending} onClick={() => { setTicketOpen(false); void send(); }}>
              <Send className="mr-2 h-5 w-5" aria-hidden /> Send {count} · {money(total)}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
};

/** Three dishes across a phone: big enough for a thumb, small enough that twelve fit above the fold. */
function Grid({ items, counts, onTap, onOptions }: {
  items: PadItem[];
  counts: Map<string, number>;
  onTap: (item: PadItem) => void;
  onOptions: (item: PadItem) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {items.map((item) => <Tile key={item.id} item={item} count={counts.get(item.id) ?? 0} onTap={onTap} onOptions={onOptions} />)}
    </div>
  );
}

function Tile({ item, count, onTap, onOptions }: { item: PadItem; count: number; onTap: (item: PadItem) => void; onOptions: (item: PadItem) => void }) {
  // A long press opens the options (and the note) of a dish a tap would add as it comes.
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);
  const press = () => {
    held.current = false;
    if (!item.orderable) return;
    timer.current = setTimeout(() => { held.current = true; onOptions(item); }, 450);
  };
  const release = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      disabled={!item.orderable}
      onPointerDown={press}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => { if (held.current) { held.current = false; return; } onTap(item); }}
      aria-label={`${item.name}, ${money(item.price_minor)}${count > 0 ? `, ${count} on this round` : ''}${item.orderable ? '' : ', not available'}`}
      data-pad-item={item.id}
      className={`relative flex min-h-[72px] select-none flex-col justify-between rounded-xl border px-2.5 py-2 text-start transition-colors active:scale-[0.98] ${
        !item.orderable ? 'border-border/60 bg-muted/40 text-muted-foreground'
          : count > 0 ? 'border-primary bg-primary/5' : 'border-border bg-card shadow-[0_1px_2px_hsl(150_10%_15%/0.04)]'}`}
    >
      <span className={`line-clamp-3 break-words text-[14px] font-semibold leading-tight ${count > 0 ? 'pe-3' : ''} ${item.orderable ? 'text-foreground' : 'line-through'}`}>{item.name}</span>
      <span className="mt-1 flex items-center justify-between gap-1 text-xs tabular-nums text-muted-foreground">
        {item.orderable ? money(item.price_minor) : 'Out for now'}
        {item.has_options && item.orderable && <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden />}
      </span>
      {count > 0 && (
        <span aria-hidden className="absolute -right-1 -top-1 grid h-6 min-w-[1.5rem] place-items-center rounded-full bg-primary px-1 text-xs font-bold tabular-nums text-primary-foreground shadow">
          {count}
        </span>
      )}
    </button>
  );
}

export default OrderPad;
