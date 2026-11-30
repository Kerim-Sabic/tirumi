/**
 * One guest, everything held about them (crm-research 6.2 M1-M3, M10): visits, the stamp
 * ledger, rewards, the consent history with the wording version and how it was given, the
 * messages with why any was blocked, and data requests. What the manager can do: export
 * (only with crm.export), log a data request, erase, and add or remove stamps by hand
 * with a reason (admin only; the server refuses otherwise and its words are shown).
 *
 * Staff never grant consent for a guest: there is no control for it here, by design.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Download, FileText, Loader2, Minus, Plus, Stamp, Trash2, X } from 'lucide-react';
import { formatMoney } from '@/contracts/money';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  eraseGuest, exportGuest, logDataRequest, manualStamp, useGuestDetail, type DataRequest, type GuestDetail,
} from '../api';
import {
  CHANNEL_LABEL, LANGUAGE_LABEL, PURPOSE_LABEL, REQUEST_TYPE_LABEL, blockReasonText, dateText, dateTimeText, plural, requestDueText, requestState,
} from './model';
import { ConsentChips, ErrorCard, Field, LawyerNote, Pill, SELECT } from './ui';
import { useCurrency, useWrite } from './hooks';

const Section = ({ title, count, children, empty }: { title: string; count?: number; children: ReactNode; empty?: string }) => (
  <section className="space-y-2">
    <h3 className="flex items-baseline gap-2 font-serif text-base font-semibold text-foreground">
      {title}
      {count !== undefined && <span className="font-sans text-xs font-normal text-muted-foreground tabular-nums">{count}</span>}
    </h3>
    {count === 0 && empty ? <p className="text-[13px] font-sans text-muted-foreground">{empty}</p> : children}
  </section>
);

const Rows = ({ children }: { children: ReactNode }) => (
  <ul className="divide-y divide-border/60 rounded-xl border border-border/70 text-[13px] font-sans">{children}</ul>
);

const Row = ({ left, right, sub }: { left: ReactNode; right?: ReactNode; sub?: ReactNode }) => (
  <li className="px-3 py-2.5">
    <div className="flex items-start justify-between gap-3">
      <span className="min-w-0 break-words text-foreground">{left}</span>
      {right !== undefined && <span className="shrink-0 text-end tabular-nums text-muted-foreground">{right}</span>}
    </div>
    {sub && <div className="mt-0.5 break-words text-xs text-muted-foreground">{sub}</div>}
  </li>
);

const STAMP_KIND: Record<string, string> = { earned: 'Earned', manual: 'By hand', reversed: 'Reversed (refund)', redeemed: 'Reward redeemed', head_start: 'Head start' };
const STAMP_STATUS: Record<string, string> = {
  earned: 'Stamp earned', below_minimum: 'Below the minimum order: no stamp', capped: 'Daily stamp limit reached', reversed: 'Stamp reversed (refund)',
  none: 'No stamp', no_programme: 'No stamp card running', not_member: 'Not a member yet',
};
const SEND_STATUS: Record<string, string> = { queued: 'Waiting', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Failed', blocked: 'Blocked', holdout: 'Held out', sandbox: 'Sandbox' };

function downloadJson(name: string, data: unknown) {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---- Dialogs ----------------------------------------------------------- */

const RequestDialog = ({ open, onOpenChange, guestId }: { open: boolean; onOpenChange: (o: boolean) => void; guestId: string }) => {
  const [type, setType] = useState<DataRequest['type']>('access');
  const [note, setNote] = useState('');
  const { run, busy } = useWrite();
  useEffect(() => { if (open) { setType('access'); setNote(''); } }, [open]);
  const save = async () => {
    const done = await run({
      intent: `request:${guestId}:${type}:${note.trim()}`,
      work: (key) => logDataRequest(guestId, type, note.trim() || null, key),
      success: 'Request logged. It is due in 30 days.',
      failure: 'Could not log the request',
    });
    if (done) onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="max-w-md">
        <DialogHeader className="text-start">
          <DialogTitle className="font-serif">Log a data request</DialogTitle>
          <DialogDescription>When a guest asks in person, by phone or by e-mail. The answer is due within 30 days.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field id="crm-req-type" label="What they asked for">
            <select id="crm-req-type" className={SELECT} value={type} onChange={(e) => setType(e.target.value as DataRequest['type'])}>
              {(Object.keys(REQUEST_TYPE_LABEL) as DataRequest['type'][]).map((t) => <option key={t} value={t}>{REQUEST_TYPE_LABEL[t]}</option>)}
            </select>
          </Field>
          <Field id="crm-req-note" label="Note" optional help="How they asked and anything to remember. No health or other sensitive details.">
            <Textarea id="crm-req-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} rows={3} />
          </Field>
        </div>
        <DialogFooter className="flex-row gap-2 sm:justify-end">
          <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" onClick={() => onOpenChange(false)} disabled={!!busy}>Cancel</Button>
          <Button className="min-h-[44px] flex-[2] sm:flex-none" onClick={() => { void save(); }} disabled={!!busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Log request'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const StampDialog = ({ open, onOpenChange, guestId, current }: { open: boolean; onOpenChange: (o: boolean) => void; guestId: string; current: number }) => {
  const [n, setN] = useState(1);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const { run, busy } = useWrite();
  useEffect(() => { if (open) { setN(1); setReason(''); setProblem(null); } }, [open]);
  const after = Math.max(0, current + n);
  const save = async () => {
    if (!reason.trim()) { setProblem('Say why, e.g. “paid in cash before the app”. It is shown in the staff report.'); return; }
    const done = await run({
      intent: `stamp:${guestId}:${n}:${reason.trim()}`,
      work: (key) => manualStamp(guestId, n, reason.trim(), key),
      success: (r) => `Stamps changed. The card now has ${plural(r.stamps, 'stamp')}.`,
      failure: 'Stamps not changed',
      onError: setProblem,
    });
    if (done) onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="max-w-md">
        <DialogHeader className="text-start">
          <DialogTitle className="font-serif">Add or remove stamps</DialogTitle>
          <DialogDescription>Only an admin can, 1 to 10 at a time. Every change by hand is in the staff report with your name and the reason.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <p className="text-[13px] font-sans font-medium text-foreground" id="crm-stamp-n-label">Stamps</p>
            <div className="mt-1.5 flex items-center gap-2" role="group" aria-labelledby="crm-stamp-n-label">
              <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label="One fewer" disabled={n <= (current > 0 ? -Math.min(current, 10) : 1)} onClick={() => setN((v) => (v - 1 === 0 ? -1 : v - 1))}>
                <Minus className="h-4 w-4" />
              </Button>
              <span className="min-w-[4.5rem] text-center font-sans text-lg font-semibold tabular-nums" aria-live="polite">{n > 0 ? `+${n}` : `−${Math.abs(n)}`}</span>
              <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label="One more" disabled={n >= 10} onClick={() => setN((v) => (v + 1 === 0 ? 1 : v + 1))}>
                <Plus className="h-4 w-4" />
              </Button>
            </div>
            <p className="mt-1.5 text-xs font-sans text-muted-foreground tabular-nums">{plural(current, 'stamp')} now → {plural(after, 'stamp')}</p>
          </div>
          <Field id="crm-stamp-reason" label="Reason" problem={problem}>
            <Input id="crm-stamp-reason" value={reason} maxLength={200} onChange={(e) => { setReason(e.target.value); setProblem(null); }} className="h-11 md:h-10" placeholder="e.g. Paid in cash, stamp missed" />
          </Field>
        </div>
        <DialogFooter className="flex-row gap-2 sm:justify-end">
          <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" onClick={() => onOpenChange(false)} disabled={!!busy}>Cancel</Button>
          <Button className="min-h-[44px] flex-[2] sm:flex-none" onClick={() => { void save(); }} disabled={!!busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : n > 0 ? `Add ${plural(n, 'stamp')}` : `Remove ${plural(-n, 'stamp')}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const EraseDialog = ({ open, onOpenChange, guestId, name, onErased }: { open: boolean; onOpenChange: (o: boolean) => void; guestId: string; name: string; onErased: () => void }) => {
  const [reason, setReason] = useState('');
  const { run, busy } = useWrite();
  useEffect(() => { if (open) setReason(''); }, [open]);
  const erase = async () => {
    const done = await run({
      intent: `erase:${guestId}`,
      work: (key) => eraseGuest(guestId, reason.trim(), key),
      success: `${name} is erased.`,
      failure: 'Not erased',
    });
    if (done) { onOpenChange(false); onErased(); }
  };
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader className="text-start">
          <AlertDialogTitle className="font-serif">Erase {name}?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>Their name, number, e-mail, birthday and device are deleted, and their visits are no longer linked to them. This cannot be undone.</p>
              <p>Kept, as the law asks: the minimum proof of each consent they gave or withdrew, and a scrambled (hashed) copy of their number so they are never messaged again.</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field id="crm-erase-reason" label="Reason" help="E.g. “Guest asked by e-mail on 3 December”. Kept in the audit log.">
          <Input id="crm-erase-reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} className="h-11 md:h-10" />
        </Field>
        <AlertDialogFooter className="flex-row gap-2 sm:justify-end">
          <AlertDialogCancel className="mt-0 min-h-[44px] flex-1 sm:flex-none" disabled={!!busy}>Cancel</AlertDialogCancel>
          <Button variant="destructive" className="min-h-[44px] flex-[2] sm:flex-none" disabled={!reason.trim() || !!busy} onClick={() => { void erase(); }}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Erase for good'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

/* ---- The sheet --------------------------------------------------------- */

const DetailBody = ({ d, onErased }: { d: GuestDetail; onErased: () => void }) => {
  const currency = useCurrency();
  const g = d.guest;
  const name = g.first_name?.trim() || 'Guest';
  const anon = g.status === 'anonymised';
  const [dialog, setDialog] = useState<'request' | 'stamps' | 'erase' | null>(null);
  const { run, busy } = useWrite();

  const doExport = () => run({
    intent: `export:${g.guest_id}`,
    work: async (key) => {
      const data = await exportGuest(g.guest_id, key);
      downloadJson(`guest-${g.guest_id.slice(0, 8)}.json`, data);
      return data;
    },
    success: 'Exported. The file is in your downloads; the export is in the audit log.',
    failure: 'Could not export',
  });

  return (
    <>
      <div className="space-y-1.5 border-b border-border px-5 pb-4 pe-16 pt-[calc(1rem+env(safe-area-inset-top))] sm:pt-5">
        <SheetTitle className="font-serif text-xl">{anon ? 'Erased guest' : name}</SheetTitle>
        <SheetDescription asChild>
          <div className="space-y-1.5 text-[13px] font-sans text-muted-foreground">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {(g.phone ?? g.phone_masked) && <span className="font-mono tabular-nums text-foreground">{g.phone ?? g.phone_masked}</span>}
              {(g.email ?? g.email_masked) && <span className="break-all">{g.email ?? g.email_masked}</span>}
            </p>
            <p>
              {LANGUAGE_LABEL[g.language]} · joined {dateText(g.created_at)}{g.first_seen_source ? ` (${g.first_seen_source.replace(/_/g, ' ')})` : ''}
              {g.birthday_md && <> · birthday {g.birthday_md.split('-').reverse().join('.')}</>}
            </p>
            <p className="flex flex-wrap gap-1">
              {g.verified ? <Pill tone="good">Number confirmed</Pill> : !anon && <Pill tone="warn">Not confirmed</Pill>}
              {g.holdout && <Pill>Holdout</Pill>}
              {!anon && <ConsentChips consents={g.consents} />}
            </p>
          </div>
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="space-y-7 px-5 pb-10 pt-4">
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              ['Visits', String(g.visits)],
              ['Spent', formatMoney(g.total_minor, currency)],
              ['Stamps', g.verified ? String(g.stamps) : '—'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-muted/60 px-2 py-2.5">
                <dt className="text-[11px] font-sans font-semibold uppercase tracking-wide text-muted-foreground">{k}</dt>
                <dd className="mt-0.5 font-sans text-base font-semibold tabular-nums text-foreground">{v}</dd>
              </div>
            ))}
          </dl>

          {!anon && (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {d.can_export && (
                <Button variant="outline" className="min-h-[44px] gap-1.5 md:min-h-[38px]" disabled={busy === `export:${g.guest_id}`} onClick={() => { void doExport(); }}>
                  {busy === `export:${g.guest_id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Export
                </Button>
              )}
              <Button variant="outline" className="min-h-[44px] gap-1.5 md:min-h-[38px]" onClick={() => setDialog('request')}>
                <FileText className="h-4 w-4" /> Log a request
              </Button>
              <Button variant="outline" className="min-h-[44px] gap-1.5 md:min-h-[38px]" onClick={() => setDialog('stamps')}>
                <Stamp className="h-4 w-4" /> Stamps
              </Button>
              <Button variant="outline" className="min-h-[44px] gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive md:min-h-[38px]" onClick={() => setDialog('erase')}>
                <Trash2 className="h-4 w-4" /> Erase
              </Button>
            </div>
          )}

          <Section title="Visits" count={d.visits.length} empty="No paid visit yet.">
            <Rows>
              {d.visits.map((v) => (
                <Row key={v.check_id} left={dateTimeText(v.at)} right={formatMoney(v.total_minor, currency)} sub={STAMP_STATUS[v.stamp_status] ?? v.stamp_status.replace(/_/g, ' ')} />
              ))}
            </Rows>
          </Section>

          <Section title="Stamp card" count={d.stamps.length} empty="No stamp yet.">
            <Rows>
              {d.stamps.map((s, i) => (
                <Row
                  key={`${s.at}-${i}`}
                  left={<>{STAMP_KIND[s.kind] ?? s.kind}{s.by && <span className="text-muted-foreground"> · {s.by}</span>}</>}
                  right={<span className={cn('font-semibold', s.stamps < 0 ? 'text-destructive' : 'text-foreground')}>{s.stamps > 0 ? `+${s.stamps}` : `−${Math.abs(s.stamps)}`}</span>}
                  sub={<>{dateTimeText(s.at)}{s.reason && <> · “{s.reason}”</>}</>}
                />
              ))}
            </Rows>
          </Section>

          <Section title="Rewards" count={d.rewards.length} empty="No reward earned yet.">
            <Rows>
              {d.rewards.map((r) => (
                <Row
                  key={r.id}
                  left={`Earned ${dateText(r.issued_at)}`}
                  right={r.redeemed_at ? <Pill tone="good">Redeemed</Pill> : new Date(r.expires_at).getTime() < Date.now() ? <Pill>Expired</Pill> : <Pill tone="primary">Open</Pill>}
                  sub={r.redeemed_at ? `Redeemed ${dateTimeText(r.redeemed_at)}` : `Valid until ${dateText(r.expires_at)}`}
                />
              ))}
            </Rows>
          </Section>

          <Section title="Consent history" count={d.consent_history.length} empty="The guest never ticked a box for offers.">
            <p className="text-xs font-sans text-muted-foreground">Kept as given: nobody can change it. Only the guest can give consent, on their own phone.</p>
            <Rows>
              {d.consent_history.map((c, i) => (
                <Row
                  key={`${c.occurred_at}-${i}`}
                  left={<><span className={cn('font-medium', c.action === 'granted' ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive')}>{c.action === 'granted' ? 'Agreed' : 'Withdrew'}</span> · {CHANNEL_LABEL[c.channel]} · {PURPOSE_LABEL[c.purpose]}</>}
                  right={`v${c.text_version}`}
                  sub={`${dateTimeText(c.occurred_at)} · ${c.method.replace(/_/g, ' ')}${c.source_screen ? ` on ${c.source_screen.replace(/_/g, ' ')}` : ''}`}
                />
              ))}
            </Rows>
          </Section>

          <Section title="Messages" count={d.sends.length} empty="No message to this guest yet.">
            <Rows>
              {d.sends.map((s) => (
                <Row
                  key={s.id}
                  left={<>{CHANNEL_LABEL[s.channel]} · {s.template.replace(/_/g, ' ')}</>}
                  right={<Pill tone={s.status === 'blocked' || s.status === 'failed' ? 'bad' : s.status === 'delivered' || s.status === 'read' ? 'good' : 'muted'}>{SEND_STATUS[s.status] ?? s.status}</Pill>}
                  sub={<>{dateTimeText(s.sent_at ?? s.created_at)}{s.blocked_reason && <> · {blockReasonText(s.blocked_reason)}</>}</>}
                />
              ))}
            </Rows>
          </Section>

          <Section title="Data requests" count={d.data_requests.length} empty="None.">
            <Rows>
              {d.data_requests.map((r) => (
                <Row
                  key={r.id}
                  left={REQUEST_TYPE_LABEL[r.type]}
                  right={<span className={cn(requestState(r) === 'overdue' && 'font-semibold text-destructive')}>{requestDueText(r)}</span>}
                  sub={<>Received {dateText(r.received_at)}{r.note && <> · {r.note}</>}</>}
                />
              ))}
            </Rows>
          </Section>

          <LawyerNote>
            What is kept after erasure (minimum consent proof and the hashed number) and for how long is our reading of BiH ZZLP 12/25 Art 9 and 113(9); a lawyer must confirm it.
          </LawyerNote>
        </div>
      </div>

      <RequestDialog open={dialog === 'request'} onOpenChange={(o) => setDialog(o ? 'request' : null)} guestId={g.guest_id} />
      <StampDialog open={dialog === 'stamps'} onOpenChange={(o) => setDialog(o ? 'stamps' : null)} guestId={g.guest_id} current={g.stamps} />
      <EraseDialog open={dialog === 'erase'} onOpenChange={(o) => setDialog(o ? 'erase' : null)} guestId={g.guest_id} name={name} onErased={onErased} />
    </>
  );
};

const GuestDetailSheet = ({ guestId, onClose }: { guestId: string | null; onClose: () => void }) => {
  const q = useGuestDetail(guestId);
  return (
    <Sheet open={!!guestId} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl [&>button.absolute]:hidden">
        {/* The sheet's own close is 16 px; this one is a thumb's size. */}
        <div className="absolute end-2 top-[calc(0.5rem+env(safe-area-inset-top))] z-10 sm:top-3">
          <SheetClose asChild>
            <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Close">
              <X className="h-5 w-5" />
            </Button>
          </SheetClose>
        </div>
        {q.isLoading || !guestId ? (
          <div className="space-y-4 p-5 pt-6" aria-busy="true">
            <SheetTitle className="sr-only">Loading the guest</SheetTitle>
            <SheetDescription className="sr-only">Their visits, stamps and consent history.</SheetDescription>
            <Skeleton className="h-6 w-40" /><Skeleton className="h-4 w-56" /><Skeleton className="h-16 w-full" /><Skeleton className="h-32 w-full" />
          </div>
        ) : q.error || !q.data ? (
          <div className="p-5 pt-16">
            <SheetTitle className="sr-only">Guest</SheetTitle>
            <SheetDescription className="sr-only">This guest could not be loaded.</SheetDescription>
            <ErrorCard what="This guest" error={q.error} onRetry={() => { void q.refetch(); }} />
          </div>
        ) : (
          <DetailBody d={q.data} onErased={onClose} />
        )}
      </SheetContent>
    </Sheet>
  );
};

export default GuestDetailSheet;
