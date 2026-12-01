/**
 * /waiter/waitlist: the host's list of walk-in parties. Called parties first (a party that has
 * not come within the venue's call time is flagged, never removed on its own), then the waiting
 * ones in order, each with the time it has waited and the wait it was quoted. Actions: Call
 * (table ready), Seat (with the table number staff pick), No-show, Remove, move up or down, and
 * a quote for that party. Add a party: a name, a size, a note. Every write takes its own key.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, BellRing, Check, Clock3, Info, Loader2, Minus, Plus, StickyNote, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { cn } from '@/lib/utils';
import {
  useAddParty, useCallParty, useMoveParty, useNoShowParty, useQuoteParty, useRemoveParty, useSeatParty, useTableNumbers, useWaitlistBoard,
} from './api';
import { cleanName, paceExplanation, QUOTE_CHOICES, staffErrorText, waitedText, type WaitlistBoard, type WaitlistParty } from './model';

export default function WaitlistPanelPage() {
  const board = useWaitlistBoard();
  const data = board.data;
  const called = (data?.parties ?? []).filter((p) => p.status === 'called');
  const waiting = (data?.parties ?? []).filter((p) => p.status === 'waiting');
  const [adding, setAdding] = useState(false);

  return (
    <div className="min-h-screen bg-background pb-24" data-testid="waitlist-panel">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <Link to="/waiter" aria-label="Back to tables" className="-ms-2 flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted">
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-[22px] font-semibold leading-tight text-foreground">Waitlist</h1>
            {data?.enabled && (
              <p className="font-sans text-xs text-muted-foreground" data-testid="waitlist-counts">
                {waiting.length} waiting{called.length > 0 ? ` · ${called.length} called` : ''}
              </p>
            )}
          </div>
          {board.isFetching && !board.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />}
          {data?.enabled && (
            <Button onClick={() => setAdding((a) => !a)} className="h-11 gap-1.5" data-testid="waitlist-add-open" aria-expanded={adding}>
              <UserPlus className="h-4 w-4" aria-hidden /> Add party
            </Button>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4">
        {board.error && <p className="mt-4 text-sm text-destructive" role="alert">{staffErrorText(board.error)}</p>}
        {board.isLoading && <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-muted-foreground" aria-hidden />}

        {data && !data.enabled && (
          <p className="mt-4 rounded-2xl border border-border bg-muted/40 px-4 py-3 font-sans text-sm text-muted-foreground" data-testid="waitlist-off">
            The waitlist is switched off. A manager switches it on in Admin → Setup → Features.
          </p>
        )}

        {data?.enabled && (
          <>
            {data.settings?.paused && (
              <p className="mt-4 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 font-sans text-sm font-medium text-foreground">
                New guests cannot join on their phones right now (paused in Admin → Waitlist). You can still add parties here.
              </p>
            )}
            {data.open === false && (
              <p className="mt-4 rounded-2xl border border-border bg-muted/40 px-4 py-3 font-sans text-sm text-muted-foreground">
                The restaurant is outside its opening hours: guests cannot join on their phones. You can still add parties here.
              </p>
            )}
            {adding && <AddForm onDone={() => setAdding(false)} />}

            <section className="mt-5" aria-labelledby="wl-called" data-testid="waitlist-called">
              {called.length > 0 && (
                <>
                  <h2 id="wl-called" className="mb-2 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                    Called <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-foreground">{called.length}</span>
                  </h2>
                  <ul className="grid gap-3 md:grid-cols-2">{called.map((p) => <PartyCard key={p.id} p={p} board={data} />)}</ul>
                </>
              )}
            </section>

            <section className="mt-6" aria-labelledby="wl-waiting" data-testid="waitlist-waiting">
              <h2 id="wl-waiting" className="mb-2 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                Waiting <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-foreground">{waiting.length}</span>
              </h2>
              {waiting.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border px-4 py-4 font-sans text-sm text-muted-foreground">Nobody is waiting.</p>
              ) : (
                <ul className="grid gap-3 md:grid-cols-2">
                  {waiting.map((p, i) => <PartyCard key={p.id} p={p} board={data} first={i === 0} last={i === waiting.length - 1} />)}
                </ul>
              )}
            </section>

            <p className="mt-6 flex items-start gap-2 rounded-2xl border border-border/70 bg-card px-4 py-3 font-sans text-xs leading-relaxed text-muted-foreground" data-testid="waitlist-pace">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{paceExplanation(data.pace)} Guests see &ldquo;about N min&rdquo;, rounded up to 5, never a promise. Names and notes are deleted within 24 hours.</span>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

// --------------------------------------------------------------- add

function AddForm({ onDone }: { onDone: () => void }) {
  const add = useAddParty();
  const [name, setName] = useState('');
  const [party, setParty] = useState(2);
  const [note, setNote] = useState('');
  const [quote, setQuote] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  // One key per press of Add, kept if it has to be pressed again after a failure.
  const [key] = useState(() => newIdempotencyKey());
  const ok = cleanName(name).length > 0;

  const submit = async () => {
    setTouched(true);
    if (!ok) return;
    try {
      await add.mutateAsync({ name: cleanName(name), party, note: note.trim() || null, quote, key });
      toast.success(`${cleanName(name)} added`);
      onDone();
    } catch (e) { toast.error(staffErrorText(e)); }
  };

  return (
    <form className="mt-4 rounded-2xl border border-border bg-card p-4" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate data-testid="waitlist-add-form">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="block">
          <span className="font-sans text-sm font-medium text-foreground">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoFocus data-testid="waitlist-add-name" aria-invalid={touched && !ok}
            placeholder="First name or nickname"
            className={cn('mt-1.5 block h-12 w-full rounded-xl border bg-background px-4 font-sans text-[16px] outline-none focus:ring-2 focus:ring-primary/40', touched && !ok ? 'border-destructive' : 'border-border')} />
        </label>
        <div>
          <span className="font-sans text-sm font-medium text-foreground">Party size</span>
          <div className="mt-1.5 flex items-center rounded-xl border border-border bg-background">
            <button type="button" aria-label="Fewer people" onClick={() => setParty((p) => Math.max(1, p - 1))} className="flex h-12 w-12 items-center justify-center rounded-xl hover:bg-muted"><Minus className="h-4 w-4" aria-hidden /></button>
            <span className="w-10 text-center font-sans text-lg font-semibold tabular-nums" data-testid="waitlist-add-party" aria-live="polite">{party}</span>
            <button type="button" aria-label="More people" onClick={() => setParty((p) => Math.min(50, p + 1))} className="flex h-12 w-12 items-center justify-center rounded-xl hover:bg-muted"><Plus className="h-4 w-4" aria-hidden /></button>
          </div>
        </div>
      </div>
      <label className="mt-3 block">
        <span className="font-sans text-sm font-medium text-foreground">Note <span className="font-normal text-muted-foreground">(optional)</span></span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="High chair, wants the terrace…" data-testid="waitlist-add-note"
          className="mt-1.5 block h-12 w-full rounded-xl border border-border bg-background px-4 font-sans text-[16px] outline-none focus:ring-2 focus:ring-primary/40" />
      </label>
      <fieldset className="mt-3">
        <legend className="font-sans text-sm font-medium text-foreground">Quote <span className="font-normal text-muted-foreground">(optional: otherwise the estimate)</span></legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {QUOTE_CHOICES.map((m) => (
            <button key={m} type="button" aria-pressed={quote === m} onClick={() => setQuote(quote === m ? null : m)}
              className={cn('min-h-[44px] rounded-full border px-4 font-sans text-sm font-medium tabular-nums', quote === m ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:border-primary/50')}>
              {m} min
            </button>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 flex gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={onDone}>Cancel</Button>
        <Button type="submit" className="h-11 flex-1 gap-1.5" disabled={add.isPending} data-testid="waitlist-add-submit">
          {add.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <UserPlus className="h-4 w-4" aria-hidden />} Add to the waitlist
        </Button>
      </div>
    </form>
  );
}

// --------------------------------------------------------------- one party

type Panel = null | 'seat' | 'quote' | 'remove';

function PartyCard({ p, board, first = false, last = false }: { p: WaitlistParty; board: WaitlistBoard; first?: boolean; last?: boolean }) {
  const call = useCallParty();
  const seat = useSeatParty();
  const noShow = useNoShowParty();
  const remove = useRemoveParty();
  const move = useMoveParty();
  const quote = useQuoteParty();
  const tables = useTableNumbers();
  const [panel, setPanel] = useState<Panel>(null);
  const isCalled = p.status === 'called';
  const timeout = board.settings?.call_timeout_minutes ?? 10;

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast.success(ok); setPanel(null); } catch (e) { toast.error(staffErrorText(e)); }
  };
  const busy = call.isPending || seat.isPending || noShow.isPending || remove.isPending || move.isPending || quote.isPending;

  return (
    <li
      className={cn('rounded-2xl border bg-card p-4', p.overdue ? 'border-destructive/60 ring-1 ring-destructive/30' : isCalled ? 'border-primary ring-1 ring-primary/40' : 'border-border')}
      data-testid="waitlist-party" data-status={p.status} data-overdue={p.overdue ? 'true' : 'false'} data-name={p.name}
    >
      <div className="flex items-start gap-3">
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-sans text-lg font-bold tabular-nums',
          isCalled ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground')} aria-label={isCalled ? 'Called' : `Place ${p.position}`}>
          {isCalled ? <BellRing className="h-5 w-5" aria-hidden /> : p.position}
        </span>
        <div className="min-w-0 flex-1">
          {/* Plain text: React escapes whatever a guest typed. */}
          <p className="truncate font-sans text-[17px] font-semibold text-foreground" data-testid="waitlist-party-name">{p.name}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-sans text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" aria-hidden /> {p.party_size}</span>
            <span className="inline-flex items-center gap-1 tabular-nums" data-testid="waitlist-waited"><Clock3 className="h-3.5 w-3.5" aria-hidden /> waited {waitedText(p.waited_minutes)}</span>
            {p.source === 'guest' && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">own phone</span>}
          </p>
          {!isCalled && (
            <p className="mt-0.5 font-sans text-sm text-muted-foreground tabular-nums" data-testid="waitlist-quote">
              {p.quoted_minutes != null && <>Quoted about {p.quoted_minutes} min{p.quote_source === 'staff' ? ' (set by staff)' : ''}</>}
              {p.estimate_minutes != null && <> · now {p.estimate_minutes === 0 ? 'soon' : `about ${p.estimate_minutes} min`}</>}
            </p>
          )}
          {p.note && <p className="mt-1 flex items-start gap-1.5 font-sans text-sm text-foreground"><StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden /> <span className="min-w-0 break-words">{p.note}</span></p>}
        </div>
      </div>

      {isCalled && (
        <p className={cn('mt-3 flex items-start gap-2 rounded-xl px-3 py-2 font-sans text-sm', p.overdue ? 'bg-destructive/10 font-medium text-foreground' : 'bg-primary/5 text-foreground')} data-testid="waitlist-called-note">
          {p.overdue && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />}
          <span>{p.overdue
            ? `Called ${p.called_minutes} min ago, past the ${timeout} min call time. Still here? Seat them, call again, or mark a no-show.`
            : `Called ${p.called_minutes} min ago. Held for ${timeout} min.`}</span>
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {!isCalled && (
          <Button className="h-11 flex-1 gap-1.5" onClick={() => void act(() => call.mutateAsync({ id: p.id }), `${p.name} called`)} disabled={busy} data-testid="waitlist-call">
            <BellRing className="h-4 w-4" aria-hidden /> Call
          </Button>
        )}
        {isCalled && (
          <Button variant="outline" className="h-11 gap-1.5" onClick={() => void act(() => call.mutateAsync({ id: p.id }), `${p.name} called again`)} disabled={busy} data-testid="waitlist-call-again">
            <BellRing className="h-4 w-4" aria-hidden /> Call again
          </Button>
        )}
        <Button variant={isCalled ? 'default' : 'outline'} className={cn('h-11 gap-1.5', isCalled && 'flex-1')} onClick={() => setPanel(panel === 'seat' ? null : 'seat')} disabled={busy} aria-expanded={panel === 'seat'} data-testid="waitlist-seat">
          <Check className="h-4 w-4" aria-hidden /> Seat
        </Button>
        {isCalled && (
          <Button variant="outline" className={cn('h-11 gap-1.5', p.overdue && 'border-destructive/50 text-destructive')} onClick={() => void act(() => noShow.mutateAsync({ id: p.id }), `${p.name} marked no-show`)} disabled={busy} data-testid="waitlist-no-show">
            <UserMinus className="h-4 w-4" aria-hidden /> No-show
          </Button>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {!isCalled && (
          <>
            <Button variant="ghost" className="h-11 w-11 p-0" aria-label={`Move ${p.name} up`} disabled={busy || first} onClick={() => void act(() => move.mutateAsync({ id: p.id, direction: 'up' }), 'Moved up')} data-testid="waitlist-up"><ArrowUp className="h-4 w-4" aria-hidden /></Button>
            <Button variant="ghost" className="h-11 w-11 p-0" aria-label={`Move ${p.name} down`} disabled={busy || last} onClick={() => void act(() => move.mutateAsync({ id: p.id, direction: 'down' }), 'Moved down')} data-testid="waitlist-down"><ArrowDown className="h-4 w-4" aria-hidden /></Button>
            <Button variant="ghost" className="h-11 px-3 font-sans text-sm" onClick={() => setPanel(panel === 'quote' ? null : 'quote')} aria-expanded={panel === 'quote'} data-testid="waitlist-quote-open">Change quote</Button>
          </>
        )}
        <Button variant="ghost" className="ms-auto h-11 gap-1.5 px-3 text-destructive hover:text-destructive" onClick={() => setPanel(panel === 'remove' ? null : 'remove')} aria-expanded={panel === 'remove'} data-testid="waitlist-remove-open">
          <X className="h-4 w-4" aria-hidden /> Remove
        </Button>
      </div>

      {panel === 'seat' && (
        <div className="mt-2 rounded-xl border border-border bg-background p-3" data-testid="waitlist-seat-panel">
          <p className="font-sans text-sm font-medium text-foreground">Which table?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(tables.data ?? []).map((t) => (
              <button key={t} type="button" disabled={busy} onClick={() => void act(() => seat.mutateAsync({ id: p.id, table: t }), `${p.name} seated at table ${t}`)}
                className="min-h-[44px] min-w-[44px] rounded-xl border border-border bg-card px-3 font-sans text-base font-semibold tabular-nums hover:border-primary" data-testid={`waitlist-table-${t}`}>{t}</button>
            ))}
            <button type="button" disabled={busy} onClick={() => void act(() => seat.mutateAsync({ id: p.id, table: null }), `${p.name} seated`)}
              className="min-h-[44px] rounded-xl border border-dashed border-border px-3 font-sans text-sm font-medium text-muted-foreground hover:border-primary" data-testid="waitlist-table-none">No table number</button>
          </div>
        </div>
      )}
      {panel === 'quote' && (
        <div className="mt-2 rounded-xl border border-border bg-background p-3" data-testid="waitlist-quote-panel">
          <p className="font-sans text-sm font-medium text-foreground">Tell this party about&hellip; (counts down)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {QUOTE_CHOICES.map((m) => (
              <button key={m} type="button" disabled={busy} onClick={() => void act(() => quote.mutateAsync({ id: p.id, minutes: m }), `Quoted ${p.name} ${m} min`)}
                className="min-h-[44px] rounded-full border border-border bg-card px-4 font-sans text-sm font-medium tabular-nums hover:border-primary">{m} min</button>
            ))}
            <button type="button" disabled={busy} onClick={() => void act(() => quote.mutateAsync({ id: p.id, minutes: null }), 'Back to the estimate')}
              className="min-h-[44px] rounded-full border border-dashed border-border px-4 font-sans text-sm font-medium text-muted-foreground hover:border-primary">Use the estimate</button>
          </div>
        </div>
      )}
      {panel === 'remove' && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3" role="alertdialog" aria-label={`Remove ${p.name}`}>
          <p className="min-w-[160px] flex-1 font-sans text-sm text-foreground">Remove {p.name} from the waitlist?</p>
          <Button variant="outline" className="h-11" onClick={() => setPanel(null)}>Keep</Button>
          <Button className="h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={busy} onClick={() => void act(() => remove.mutateAsync({ id: p.id }), `${p.name} removed`)} data-testid="waitlist-remove-yes">Remove</Button>
        </div>
      )}
    </li>
  );
}
