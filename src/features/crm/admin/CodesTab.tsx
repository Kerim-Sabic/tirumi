/**
 * Guests → Codes (crm-research 6.2 S1): discount codes a guest or waiter types at the bill.
 * The list shows each code's uses and what it has taken off in total; the editor sets the
 * value, the dates, the limits and the minimum order. The server applies a code (E's
 * apply_adjustment) and checks every limit again.
 */
import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronRight, Loader2, Plus, Ticket } from 'lucide-react';
import { formatMoney } from '@/contracts/money';
import { AdminCard, EmptyState } from '@/components/admin/AdminCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { saveCode, useCodes, useCrmOverview, type DiscountCode } from '../api';
import {
  CODE_STATE_LABEL, checkCode, codeState, codeValueText, dateText, newCodeDraft, plural, toCodeDraft, type CodeDraft,
} from './model';
import { ErrorCard, FULL_DIALOG, FULL_DIALOG_FOOTER, FULL_DIALOG_HEADER, Field, INPUT, LawyerNote, Pill, RowsSkeleton, SwitchRow, type PillTone } from './ui';
import { useCurrency, useWrite } from './hooks';

const STATE_TONE: Record<ReturnType<typeof codeState>, PillTone> = { live: 'good', scheduled: 'primary', ended: 'muted', used_up: 'muted', off: 'bad' };

function windowText(c: DiscountCode): string {
  if (c.starts_at && c.ends_at) return `${dateText(c.starts_at)} to ${dateText(c.ends_at)}`;
  if (c.starts_at) return `from ${dateText(c.starts_at)}`;
  if (c.ends_at) return `until ${dateText(c.ends_at)}`;
  return 'no end date';
}

const PriceCutNote = () => (
  <LawyerNote>
    When a code is advertised as a price cut (“20% off”), the advert must also show the lowest price of the last 30 days before the cut
    (RS consumer law 101/2025 Art 14(6); the FBiH draft law Art 26). Our reading; a lawyer must confirm it.
  </LawyerNote>
);

const CodeEditor = ({ open, code, onClose }: { open: boolean; code: DiscountCode | null; onClose: () => void }) => {
  const currency = useCurrency();
  const unit = currency === 'BAM' ? 'KM' : currency;
  const [d, setD] = useState<CodeDraft>(newCodeDraft());
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const { run, busy } = useWrite();
  useEffect(() => { if (open) { setD(code ? toCodeDraft(code) : newCodeDraft()); setTried(false); setServerError(null); } }, [open, code]);
  const set = (patch: Partial<CodeDraft>) => { setServerError(null); setD((x) => ({ ...x, ...patch })); };
  const checked = checkCode(d);
  const of = (f: keyof CodeDraft) => (tried ? checked.problems.find((p) => p.field === f)?.message ?? null : null);

  const save = async () => {
    setTried(true);
    if (!checked.input) return;
    const input = checked.input;
    const done = await run({
      intent: `code:${JSON.stringify(input)}`,
      work: (key) => saveCode(input, key),
      success: d.id ? `${input.code} saved.` : `${input.code} added.`,
      failure: 'Not saved',
      onError: setServerError,
    });
    if (done) onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className={FULL_DIALOG}>
        <DialogHeader className={FULL_DIALOG_HEADER}>
          <DialogTitle className="font-serif text-xl">{d.id ? `Edit ${code?.code ?? 'code'}` : 'New code'}</DialogTitle>
          <DialogDescription className="text-xs font-sans text-muted-foreground">Guests type it on their phone at the bill, or tell the waiter.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="space-y-6 px-5 pb-10 pt-5">
            <div className="grid grid-cols-1 gap-5 min-[480px]:grid-cols-2">
              <Field id="crm-code-code" label="Code" problem={of('code')} help="Letters and digits; guests can type it in small letters too.">
                <Input id="crm-code-code" value={d.code} maxLength={24} autoCapitalize="characters" autoComplete="off" spellCheck={false}
                  onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/\s/g, '') })} className={cn(INPUT, 'font-mono uppercase tracking-wide')} placeholder="SUMMER10" />
              </Field>
              <fieldset className="min-w-0">
                <legend className="text-[13px] font-sans font-medium text-foreground">Takes off</legend>
                <div className="mt-1.5 flex gap-2">
                  <div role="radiogroup" aria-label="Kind" className="grid shrink-0 grid-cols-2 overflow-hidden rounded-md border border-input">
                    {([['percent', '%'], ['amount', unit]] as const).map(([k, label]) => (
                      <button key={k} type="button" role="radio" aria-checked={d.kind === k} aria-label={k === 'percent' ? 'A percentage' : 'An amount'}
                        onClick={() => set({ kind: k, value: '' })}
                        className={cn('h-[42px] min-w-[48px] px-2.5 text-sm font-sans font-semibold transition-colors md:h-[38px]', d.kind === k ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted')}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <Input id="crm-code-value" aria-label={d.kind === 'percent' ? 'Percentage off' : `Amount off (${unit})`} inputMode="decimal" value={d.value}
                    onChange={(e) => set({ value: e.target.value })} className={cn(INPUT, 'min-w-0 flex-1 tabular-nums')} placeholder={d.kind === 'percent' ? '10' : '5,00'} aria-invalid={!!of('value')} />
                </div>
                {of('value') && <p className="mt-1 text-xs font-sans text-destructive">{of('value')}</p>}
              </fieldset>
              <Field id="crm-code-starts" label="First day" optional>
                <Input id="crm-code-starts" type="date" value={d.starts} onChange={(e) => set({ starts: e.target.value })} className={INPUT} />
              </Field>
              <Field id="crm-code-ends" label="Last day" optional problem={of('ends')}>
                <Input id="crm-code-ends" type="date" value={d.ends} onChange={(e) => set({ ends: e.target.value })} className={INPUT} />
              </Field>
              <Field id="crm-code-max" label="Uses in total" optional problem={of('max_uses')} help="Empty: no limit.">
                <Input id="crm-code-max" inputMode="numeric" value={d.max_uses} onChange={(e) => set({ max_uses: e.target.value.replace(/\D/g, '').slice(0, 6) })} className={INPUT} placeholder="No limit" />
              </Field>
              <Field id="crm-code-per" label="Uses per guest" optional problem={of('per_guest_limit')} help="Counted for guests on the list. Empty: no limit.">
                <Input id="crm-code-per" inputMode="numeric" value={d.per_guest_limit} onChange={(e) => set({ per_guest_limit: e.target.value.replace(/\D/g, '').slice(0, 4) })} className={INPUT} placeholder="No limit" />
              </Field>
              <Field id="crm-code-min" label={`Minimum order (${unit})`} optional problem={of('min_order')}>
                <Input id="crm-code-min" inputMode="decimal" value={d.min_order} onChange={(e) => set({ min_order: e.target.value })} className={INPUT} placeholder="None" />
              </Field>
            </div>
            <Field id="crm-code-note" label="Note" optional help="Only staff see it, e.g. where the code was handed out.">
              <Textarea id="crm-code-note" value={d.note} maxLength={300} rows={2} onChange={(e) => set({ note: e.target.value })} className="text-base md:text-sm" />
            </Field>
            <div className="rounded-lg border border-border/70 px-3">
              <SwitchRow id="crm-code-active" title="Can be used" help="Off: the code is refused at the bill, and kept in the list." checked={d.is_active} onCheckedChange={(on) => set({ is_active: on })} />
            </div>
            <PriceCutNote />
          </div>
        </div>
        <DialogFooter className={FULL_DIALOG_FOOTER}>
          {(serverError || (tried && checked.problems.length > 0)) && (
            <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-[13px] font-sans text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">{serverError ? `Not saved: ${serverError}` : checked.problems[0].message}</span>
            </p>
          )}
          <div className="flex flex-row gap-2 sm:justify-end">
            <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" disabled={!!busy} onClick={onClose}>Cancel</Button>
            <Button className="min-h-[44px] flex-[2] gap-2 sm:min-w-[140px] sm:flex-none" disabled={!!busy} onClick={() => { void save(); }}>
              {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</> : d.id ? 'Save changes' : 'Add code'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const CodesTab = () => {
  const q = useCodes();
  const currency = useCurrency();
  const codesOn = useCrmOverview().data?.features.discount_codes;
  const [editing, setEditing] = useState<{ code: DiscountCode | null } | null>(null);
  const list = q.data ?? [];
  const live = list.filter((c) => codeState(c) === 'live').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 max-w-2xl flex-1 basis-64">
          <h2 className="font-serif text-xl font-semibold leading-snug text-foreground">Discount codes</h2>
          <p className="mt-0.5 text-[13px] font-sans leading-relaxed text-muted-foreground">
            A word guests type at the bill for a percentage or an amount off. Every use is on the check and in the daily report.
          </p>
        </div>
        <Button className="min-h-[44px] gap-1.5 md:min-h-[38px]" onClick={() => setEditing({ code: null })}>
          <Plus className="h-4 w-4" /> New code
        </Button>
      </div>

      {codesOn === false && (
        <p className="rounded-xl bg-muted/70 px-3.5 py-2.5 text-[13px] font-sans text-muted-foreground">Discount codes are switched off for this restaurant: you can prepare codes here, but none can be used.</p>
      )}

      {q.isLoading ? (
        <RowsSkeleton label="Loading codes" rows={3} />
      ) : q.error ? (
        <ErrorCard what="The codes" error={q.error} onRetry={() => { void q.refetch(); }} />
      ) : list.length === 0 ? (
        <AdminCard>
          <EmptyState icon={Ticket} title="No codes yet" hint="Make one for a flyer, an event or a regular you want to thank, e.g. WELCOME10 for 10% off." />
        </AdminCard>
      ) : (
        <AdminCard className="overflow-hidden">
          <p className="border-b border-border/70 px-4 py-2.5 text-[13px] font-sans text-muted-foreground sm:px-5">
            <span className="font-semibold text-foreground tabular-nums">{list.length}</span> {list.length === 1 ? 'code' : 'codes'} · {live} live
          </p>
          <ul className="divide-y divide-border/60" aria-label="Codes">
            {list.map((c) => {
              const state = codeState(c);
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => setEditing({ code: c })} aria-label={`Edit ${c.code}`}
                    className="flex w-full min-h-[64px] items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-muted/60 sm:px-5">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="break-all font-mono text-sm font-semibold tracking-wide text-foreground">{c.code}</span>
                        <span className="text-sm font-sans text-foreground">{codeValueText(c, currency)} off</span>
                        <Pill tone={STATE_TONE[state]}>{CODE_STATE_LABEL[state]}</Pill>
                      </span>
                      <span className="mt-0.5 block text-xs font-sans text-muted-foreground tabular-nums">
                        {plural(c.uses, 'use')}{c.max_uses != null ? ` of ${c.max_uses}` : ''} · {formatMoney(c.discount_minor, currency)} taken off · {windowText(c)}
                        {c.min_order_minor > 0 && ` · from ${formatMoney(c.min_order_minor, currency)}`}
                      </span>
                      {c.note && <span className="mt-0.5 block break-words text-xs font-sans text-muted-foreground">{c.note}</span>}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </AdminCard>
      )}

      <PriceCutNote />

      <CodeEditor open={!!editing} code={editing?.code ?? null} onClose={() => setEditing(null)} />
    </div>
  );
};

export default CodesTab;
