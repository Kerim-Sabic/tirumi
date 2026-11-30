/**
 * Admin → Setup → Get ready to open: the way from an empty restaurant to its first real order. Every step
 * shows where it stands from the restaurant's own data, says in plain words what is left, and is one tap
 * from the screen that does it. The test order runs through the real guest menu and is cancelled
 * cleanly afterwards (admin_onboarding_test_finish: no money or stock is touched; the day’s report counts one cancelled order).
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowRight, Check, ExternalLink, Loader2, PartyPopper } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AdminPageHeader } from '@/components/admin/AdminPage';
import { AdminCard } from '@/components/admin/AdminCard';
import { Skeleton } from '@/components/ui/skeleton';
import { qrOrigin } from '@/lib/venues';
import { cn } from '@/lib/utils';
import { FEATURE_ADMIN_ROUTES } from '@/features/routes';
import { errorText, useCreateTables, useOnboarding, useOnboardingMutations, type OnboardingState } from './api';
import { buildChecklist, testMenuUrl, type Step } from './checklist';

export const IMPORT_PATH = '/admin/menu?tab=onboarding.import';

function StatusDot({ step, index }: { step: Step; index: number }) {
  if (step.status === 'done') return <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-600 text-white" aria-label="Done"><Check className="h-4 w-4" aria-hidden /></span>;
  if (step.status === 'waiting') return <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent/15 text-accent" aria-label="Waiting"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /></span>;
  return (
    <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-full border text-[13px] font-sans font-semibold tabular-nums', step.status === 'optional' ? 'border-dashed border-border text-muted-foreground' : 'border-primary/60 text-primary')} aria-label={step.status === 'optional' ? 'Optional' : 'To do'}>
      {index + 1}
    </span>
  );
}

function CreateTables({ disabled }: { disabled?: boolean }) {
  const create = useCreateTables();
  const [count, setCount] = React.useState('8');
  const [area, setArea] = React.useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    create.mutate({ count: Number(count), area }, {
      onSuccess: (r) => toast.success(`${r.added} ${r.added === 1 ? 'table' : 'tables'} added (from table ${r.firstNumber})`),
      onError: (err) => toast.error(errorText(err)),
    });
  };
  return (
    <form onSubmit={submit} className="mt-3 grid gap-2 sm:grid-cols-[7rem_minmax(0,1fr)_auto] sm:items-end" aria-label="Create tables">
      <div>
        <label htmlFor="ob-count" className="mb-1 block text-[12px] font-sans font-semibold">How many tables</label>
        <Input id="ob-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 3))} className="h-11 rounded-lg text-base md:h-10 md:text-sm" />
      </div>
      <div>
        <label htmlFor="ob-area" className="mb-1 block text-[12px] font-sans font-semibold">In this area <span className="font-normal text-muted-foreground">(optional)</span></label>
        <Input id="ob-area" value={area} onChange={(e) => setArea(e.target.value)} placeholder="Inside, Terrace, Garden…" maxLength={40} className="h-11 rounded-lg text-base md:h-10 md:text-sm" />
      </div>
      <Button type="submit" disabled={disabled || create.isPending || !Number(count)} className="min-h-[44px] rounded-lg font-sans md:min-h-[40px]">
        {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Create {Number(count) || ''} {Number(count) === 1 ? 'table' : 'tables'}
      </Button>
    </form>
  );
}

function TestOrder({ data, step }: { data: OnboardingState; step: Step }) {
  const m = useOnboardingMutations();
  const table = data.state.test_table;
  const open = !!data.state.test_started_at && !data.state.test_cleared_at;
  const arrived = !!data.state.test_seen_at || !!(data.test_order && (data.test_order.has_ticket || data.test_order.released_to_kitchen_at) && data.test_order.status !== 'cancelled');
  const can = data.counts.items_available > 0 && data.counts.tables > 0;
  const url = table ? testMenuUrl(qrOrigin(data.venue.slug), table) : null;

  // Once the order has reached the kitchen the server remembers it, so the step stays green after the cleanup.
  const noted = React.useRef(false);
  React.useEffect(() => {
    if (open && arrived && !data.state.test_seen_at && !noted.current) { noted.current = true; m.noteSeen.mutate(); }
  }, [open, arrived, data.state.test_seen_at, m.noteSeen]);

  if (open && table && url) {
    return (
      <div className="mt-3 space-y-3" data-testid="test-order-open">
        <p className="text-[13px] font-sans leading-relaxed">
          Table {table.number} is the test table. Open its menu as a guest would and order one dish.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="min-h-[44px] gap-2 rounded-lg font-sans">
            <a href={url} target="_blank" rel="noreferrer" data-testid="test-order-link">Open the guest menu at table {table.number} <ExternalLink className="h-4 w-4" aria-hidden /></a>
          </Button>
          <Button variant="outline" disabled={m.finishTest.isPending} className="min-h-[44px] rounded-lg font-sans" data-testid="test-order-finish"
            onClick={() => m.finishTest.mutate(undefined, { onSuccess: (r) => toast.success(r.cancelled ? 'The test order was cancelled. No money or stock was touched.' : 'The test is over.'), onError: (e) => toast.error(errorText(e)) })}>
            {m.finishTest.isPending ? 'Cancelling…' : arrived ? 'Cancel the test order' : 'Stop the test'}
          </Button>
        </div>
        <p className={cn('rounded-lg px-3 py-2 text-[13px] font-sans leading-snug', arrived ? 'bg-emerald-600/10 text-foreground' : 'bg-muted text-muted-foreground')} role="status" aria-live="polite" data-testid="test-order-status">
          {arrived ? `Order ${data.test_order?.code ?? ''} reached the kitchen. Cancel it now: it is not counted as a sale.`.replace('  ', ' ') : 'Waiting for the order… this page checks every few seconds.'}
        </p>
      </div>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Button disabled={!can || m.startTest.isPending} className="min-h-[44px] rounded-lg font-sans" data-testid="test-order-start"
        onClick={() => m.startTest.mutate(undefined, { onError: (e) => toast.error(errorText(e)) })}>
        {m.startTest.isPending ? 'Starting…' : step.status === 'done' ? 'Run another test' : 'Start a test order'}
      </Button>
      {!can && <span className="text-[13px] font-sans text-muted-foreground">Add a dish and a table first.</span>}
    </div>
  );
}

function StepCard({ step, index, data }: { step: Step; index: number; data: OnboardingState }) {
  const m = useOnboardingMutations();
  const done = step.status === 'done';
  const hasTables = data.counts.tables > 0;
  const [adding, setAdding] = React.useState(false);

  return (
    <li data-testid={`step-${step.id}`} data-status={step.status}>
      <AdminCard className={cn('p-4 sm:p-5', done && 'bg-card/60')}>
        <div className="flex items-start gap-3.5">
          <StatusDot step={step} index={index} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="font-serif text-lg font-semibold leading-snug">{step.title}{!step.required && <span className="ms-2 align-middle text-[11px] font-sans font-medium uppercase tracking-wide text-muted-foreground">optional</span>}</h3>
            </div>
            <p className="mt-0.5 text-[13.5px] font-sans leading-snug text-foreground" data-testid={`step-${step.id}-summary`}>{step.summary}</p>
            {!done && <p className="mt-1 text-[13px] font-sans leading-relaxed text-muted-foreground">{step.hint}</p>}

            {step.id === 'menu' && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild className="min-h-[44px] gap-2 rounded-lg font-sans" variant={done ? 'outline' : 'default'}><Link to={IMPORT_PATH}>{done ? 'Import more' : 'Import your menu'} <ArrowRight className="h-4 w-4" aria-hidden /></Link></Button>
                <Button asChild variant="outline" className="min-h-[44px] rounded-lg font-sans"><Link to="/admin/menu">{done ? 'Edit dishes' : 'Add dishes by hand'}</Link></Button>
              </div>
            )}

            {step.id === 'tables' && (
              <>
                {(!hasTables || adding) && <CreateTables />}
                <div className="mt-3 flex flex-wrap gap-2">
                  {hasTables && !adding && <Button variant="outline" className="min-h-[44px] rounded-lg font-sans" onClick={() => setAdding(true)}>Add more tables</Button>}
                  <Button asChild variant="outline" className="min-h-[44px] rounded-lg font-sans"><Link to="/admin/tables">Manage tables</Link></Button>
                  <Button asChild variant="outline" className="min-h-[44px] rounded-lg font-sans"><Link to="/admin/sections">Floor areas</Link></Button>
                </div>
              </>
            )}

            {step.id === 'qr' && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild variant={done ? 'outline' : 'default'} className="min-h-[44px] rounded-lg font-sans"><Link to="/admin/qr-codes">Open the QR codes</Link></Button>
                {!done && hasTables && (
                  <Button variant="outline" disabled={m.mark.isPending} className="min-h-[44px] rounded-lg font-sans" data-testid="mark-qr" onClick={() => m.mark.mutate({ step: 'qr' }, { onError: (e) => toast.error(errorText(e)) })}>They are on the tables</Button>
                )}
              </div>
            )}

            {step.id === 'staff' && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild variant={done ? 'outline' : 'default'} className="min-h-[44px] rounded-lg font-sans"><Link to="/admin/waiters">{done ? 'Manage staff' : 'Add staff'}</Link></Button>
              </div>
            )}

            {step.id === 'screens' && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild variant="outline" className="min-h-[44px] gap-2 rounded-lg font-sans"><a href="/kitchen" target="_blank" rel="noreferrer">Open the kitchen screen <ExternalLink className="h-4 w-4" aria-hidden /></a></Button>
                <Button asChild variant="outline" className="min-h-[44px] rounded-lg font-sans"><Link to="/admin/printing">Printers</Link></Button>
                {!done && <Button variant="outline" disabled={m.mark.isPending} className="min-h-[44px] rounded-lg font-sans" data-testid="mark-screens" onClick={() => m.mark.mutate({ step: 'screens' }, { onError: (e) => toast.error(errorText(e)) })}>I opened a screen</Button>}
              </div>
            )}

            {step.id === 'details' && step.to && (
              <div className="mt-3"><Button asChild variant={done ? 'outline' : 'default'} className="min-h-[44px] rounded-lg font-sans"><Link to={step.to}>{done ? 'Change the hours' : step.cta}</Link></Button></div>
            )}
            {step.id === 'features' && step.to && (
              <div className="mt-3"><Button asChild variant="outline" className="min-h-[44px] rounded-lg font-sans"><Link to={step.to}>{step.cta}</Link></Button></div>
            )}

            {step.id === 'test' && <TestOrder data={data} step={step} />}

            {step.id === 'live' && <GoLive data={data} />}
          </div>
        </div>
      </AdminCard>
    </li>
  );
}

function GoLive({ data }: { data: OnboardingState }) {
  const m = useOnboardingMutations();
  const list = buildChecklist(data);
  const tested = list.steps.find((s) => s.id === 'test')?.status === 'done';
  if (data.venue.is_live) {
    return <div className="mt-3"><Button asChild variant="outline" className="min-h-[44px] rounded-lg font-sans"><Link to="/admin">Go to the dashboard</Link></Button></div>;
  }
  return (
    <div className="mt-3 space-y-2">
      {list.ready && !tested && <p className="text-[13px] font-sans leading-snug text-muted-foreground">You have not tried a test order. You can still go live, and test any time.</p>}
      <Button disabled={!list.ready || m.goLive.isPending} className="min-h-[48px] gap-2 rounded-xl px-6 font-sans text-base" data-testid="go-live"
        onClick={() => m.goLive.mutate(undefined, { onSuccess: () => toast.success('Your restaurant is live. Welcome!'), onError: (e) => toast.error(errorText(e)) })}>
        {m.goLive.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PartyPopper className="h-4 w-4" aria-hidden />} Go live
      </Button>
    </div>
  );
}

export default function SetupChecklist() {
  const probe = useOnboarding();
  const testOpen = !!probe.data?.state.test_started_at && !probe.data?.state.test_cleared_at;
  const query = useOnboarding({ poll: testOpen });
  const data = query.data;
  const list = React.useMemo(() => (data ? buildChecklist(data, { featuresRoute: FEATURE_ADMIN_ROUTES.some((r) => r.path === 'features') }) : null), [data]);

  return (
    <div className="max-w-3xl">
      <AdminPageHeader
        title="Get ready to open"
        description="Everything between an empty restaurant and your first real order. Each step turns green by itself as you do it. You can do them in any order."
      >
        {list && (
          <div className="mt-1" aria-label={`${list.done} of ${list.total} steps done`}>
            <div className="mb-1.5 flex items-center justify-between text-[13px] font-sans"><span className="font-semibold">{list.live ? 'You are live' : `${list.done} of ${list.total} done`}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={list.total} aria-valuenow={list.done}>
              <div className="h-full rounded-full bg-primary transition-all motion-reduce:transition-none" style={{ width: `${Math.round((list.done / Math.max(1, list.total)) * 100)}%` }} />
            </div>
          </div>
        )}
      </AdminPageHeader>

      {query.error ? (
        <AdminCard className="border-destructive/40 p-5 text-sm font-sans" role="alert">The checklist could not be loaded: {errorText(query.error)}</AdminCard>
      ) : !data || !list ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading the checklist">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}</div>
      ) : (
        <ol className="space-y-3">{list.steps.map((step, i) => <StepCard key={step.id} step={step} index={i} data={data} />)}</ol>
      )}
    </div>
  );
}
