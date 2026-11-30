/**
 * Guests → Overview: how the guest list is doing in the last 30 days (crm-research 6.2 M9),
 * what waits for the manager (low ratings, data requests due), and which parts the
 * restaurant has switched off. Numbers are the server's; nothing here is estimated.
 */
import { BellRing, CheckCheck, HeartHandshake, MessageSquare, Repeat, ShieldCheck, Star, Stamp, Ticket, Users } from 'lucide-react';
import { formatMoney } from '@/contracts/money';
import { AdminCard, AdminCardContent, AdminCardHeader, EmptyState, KpiCard } from '@/components/admin/AdminCard';
import { AdminSection } from '@/components/admin/AdminPage';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { ConsentChannel } from '@/contracts/guest';
import { markAlertSeen, useAlerts, useCrmOverview, type CrmOverview } from '../api';
import { CHANNEL_LABEL, dateTimeText, oneDecimal, pct, plural } from './model';
import { ErrorCard, Pill, SandboxNote } from './ui';
import { useWrite } from './hooks';
import type { CrmTabId } from './model';

const whole = (n: number) => Math.round(n).toLocaleString('en-GB');

/** The parts of the CRM the restaurant has switched off, in words. */
function offNotes(f: CrmOverview['features']): string[] {
  const out: string[] = [];
  if (!f.crm) out.push('The guest list is switched off: guests are not offered to join after they order.');
  if (!f.loyalty) out.push('The stamp card is switched off: no stamps are given and no rewards can be confirmed.');
  if (!f.discount_codes) out.push('Discount codes are switched off: waiters and guests cannot use a code.');
  if (!f.whatsapp) out.push('WhatsApp is switched off: guests cannot confirm their number or tick offers on WhatsApp.');
  if (!f.email) out.push('E-mail is switched off: guests are not asked for an address and no e-mail is sent.');
  return out;
}

const OverviewSkeleton = () => (
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true" aria-label="Loading the overview">
    {Array.from({ length: 8 }, (_, i) => (
      <AdminCard key={i} className="space-y-3 p-4 sm:p-5">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-7 w-16" />
        <Skeleton className="h-3 w-28 max-w-full" />
      </AdminCard>
    ))}
  </div>
);

const ConsentBars = ({ o }: { o: CrmOverview }) => {
  // The server sends null rather than {} while nobody is on the list.
  const consent = o.consent ?? {};
  const channels = (['whatsapp', 'email', 'viber', 'sms'] as ConsentChannel[]).filter((c) => consent[c] !== undefined || (c === 'whatsapp' && o.features.whatsapp) || (c === 'email' && o.features.email));
  return (
    <AdminCard className="h-full">
      <AdminCardHeader icon={ShieldCheck} title="Agreed to offers" description="Members who ticked the box for offers on each channel. Joining never needs it." />
      <AdminCardContent>
        {channels.length === 0 ? (
          <p className="text-[13px] font-sans text-muted-foreground">No message channel is switched on, so guests are not asked.</p>
        ) : (
          <ul className="space-y-3.5">
            {channels.map((c) => {
              const n = consent[c] ?? 0;
              const share = o.members ? Math.min(1, n / o.members) : 0;
              return (
                <li key={c}>
                  <div className="flex items-baseline justify-between gap-3 text-sm font-sans">
                    <span className="font-medium text-foreground">{CHANNEL_LABEL[c]}</span>
                    <span className="tabular-nums text-muted-foreground"><span className="font-semibold text-foreground">{pct(n, o.members)}</span> · {plural(n, 'guest')}</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-primary" style={{ width: `${share * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </AdminCardContent>
    </AdminCard>
  );
};

const AlertsCard = () => {
  const alerts = useAlerts();
  const { run, busy } = useWrite();
  const unseen = (alerts.data ?? []).filter((a) => !a.seen_at);
  return (
    <AdminCard className="h-full">
      <AdminCardHeader icon={BellRing} tone={unseen.length ? 'destructive' : 'muted'} title="Low ratings" description="A guest rated a visit low. Every guest is shown the same review link whatever they rate; this is for you to follow up." />
      <AdminCardContent>
        {alerts.isLoading ? (
          <div className="space-y-2"><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /></div>
        ) : alerts.error ? (
          <p className="text-[13px] font-sans text-destructive">The ratings could not be loaded.</p>
        ) : unseen.length === 0 ? (
          <p className="flex items-center gap-2 text-[13px] font-sans text-muted-foreground"><CheckCheck className="h-4 w-4" aria-hidden /> Nothing new.</p>
        ) : (
          <ul className="divide-y divide-border/60 rounded-xl border border-border/70">
            {unseen.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-1.5 ps-3 pe-1.5">
                <span className="flex shrink-0 items-center gap-0.5 font-sans text-sm font-semibold tabular-nums text-destructive" aria-label={`${a.rating} out of 5`}>
                  {a.rating}<Star className="h-3.5 w-3.5 fill-current" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 text-[13px] font-sans text-muted-foreground">
                  {a.table_number != null ? `Table ${a.table_number} · ` : ''}{dateTimeText(a.created_at)}
                </span>
                <Button
                  variant="ghost"
                  className="min-h-[44px] shrink-0 px-3 md:min-h-[36px]"
                  disabled={busy === `seen:${a.id}`}
                  onClick={() => { void run({ intent: `seen:${a.id}`, work: () => markAlertSeen(a.id), failure: 'Could not mark it seen' }); }}
                >
                  Seen
                </Button>
              </li>
            ))}
          </ul>
        )}
      </AdminCardContent>
    </AdminCard>
  );
};

const OverviewTab = ({ onOpen }: { onOpen: (tab: CrmTabId) => void }) => {
  const q = useCrmOverview();
  if (q.isLoading) return <OverviewSkeleton />;
  if (q.error || !q.data) return <ErrorCard what="The overview" error={q.error} onRetry={() => { void q.refetch(); }} />;
  const o = q.data;
  const money = (m: number) => formatMoney(m, o.currency);
  const off = offNotes(o.features);
  const sends = o.sends_30;

  return (
    <div className="space-y-8">
      {off.length > 0 && (
        <AdminCard className="p-4 sm:p-5" aria-label="Switched off">
          <p className="text-sm font-sans font-medium text-foreground">Switched off for this restaurant</p>
          <ul className="mt-1.5 space-y-1 text-[13px] font-sans leading-relaxed text-muted-foreground">
            {off.map((line) => <li key={line} className="flex gap-2"><span aria-hidden>·</span><span>{line}</span></li>)}
          </ul>
        </AdminCard>
      )}

      {o.members === 0 ? (
        <AdminCard>
          <EmptyState
            icon={HeartHandshake}
            title="No guests on the list yet"
            hint="Guests are offered to join on their phone after they send an order. The figures here fill in from the first one."
          />
        </AdminCard>
      ) : (
        <AdminSection title="Last 30 days" description="Members are guests who joined with their phone number.">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard icon={Users} label="Members" value={o.members} format={whole} hint={`${whole(o.verified)} confirmed their number · +${whole(o.joined_last_30)} new`} />
            <KpiCard
              icon={HeartHandshake}
              label="Checks with a member"
              display={pct(o.member_checks_last_30, o.checks_last_30)}
              hint={o.checks_last_30 ? `${whole(o.member_checks_last_30)} of ${whole(o.checks_last_30)} checks` : 'No checks in 30 days'}
            />
            <KpiCard icon={Repeat} label="Visits per member" display={oneDecimal(o.visits_per_member_30)} hint="Members who came in, 30 days" />
            <KpiCard
              icon={Stamp}
              label="Rewards"
              display={<>{whole(o.rewards_redeemed)}<span className="ml-1 text-sm font-medium tracking-normal text-muted-foreground">of {whole(o.rewards_issued)}</span></>}
              hint={o.loyalty_active ? 'Redeemed of earned' : 'The stamp card is not running'}
            />
            <KpiCard icon={Ticket} label="Codes used" value={o.codes_redeemed} format={whole} hint="Discount codes on a check" />
            <KpiCard
              icon={MessageSquare}
              label="Messages"
              value={sends.sent}
              format={whole}
              hint={`${whole(sends.blocked)} blocked · ${whole(sends.holdout)} held out · ${money(sends.cost_minor)}`}
            />
            <KpiCard icon={ShieldCheck} label="Held out" value={o.holdout} format={whole} hint="Never messaged, to measure the effect" tone="muted" />
            <KpiCard
              icon={ShieldCheck}
              label="Data requests"
              value={o.open_data_requests}
              format={whole}
              tone={o.overdue_data_requests ? 'destructive' : 'muted'}
              hint={o.overdue_data_requests ? <span className="font-semibold text-destructive">{whole(o.overdue_data_requests)} overdue</span> : 'Open, answer within 30 days'}
            />
          </div>
        </AdminSection>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <ConsentBars o={o} />
        <AlertsCard />
      </div>

      <AdminCard className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-60">
            <p className="flex flex-wrap items-center gap-2 text-sm font-sans font-medium text-foreground">
              Data requests
              {o.overdue_data_requests > 0 && <Pill tone="bad">{whole(o.overdue_data_requests)} overdue</Pill>}
            </p>
            <p className={cn('mt-0.5 text-[13px] font-sans text-muted-foreground')}>
              {o.open_data_requests === 0
                ? 'None open. A guest asking to see, correct or delete their data must have an answer within 30 days.'
                : `${plural(o.open_data_requests, 'request')} open. Each must have an answer within 30 days.`}
            </p>
          </div>
          <Button variant="outline" className="min-h-[44px] md:min-h-[38px]" onClick={() => onOpen('privacy')}>Open Privacy</Button>
        </div>
      </AdminCard>

      <SandboxNote />
    </div>
  );
};

export default OverviewTab;
