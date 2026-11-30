/**
 * Refunds, voided items and payments, cancelled orders and discounts for the period, each with who did it, who
 * approved a discount, and the reason that was required.
 */
import * as React from 'react';
import { ShieldAlert, Users } from 'lucide-react';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { useExceptions } from './api';
import {
  clockOf, dayText, discountText, errorText, KIND_LABEL, KIND_ORDER, methodLabel, money, placeLabel, whole, type ExceptionKind, type ExceptionRow,
} from './model';
import { Chip, ChipRow, ErrorNote, NotFiscal, Pill, Rows, Tile, Tiles } from './parts';

const SHOWN = 40;

export default function ExceptionsTab({ range }: { range: { from: string; to: string } }) {
  const report = useExceptions(range.from, range.to);
  const [kind, setKind] = React.useState<ExceptionKind | 'all'>('all');
  const [all, setAll] = React.useState(false);
  const r = report.data;
  const cur = r?.currency ?? 'BAM';
  const rows = React.useMemo(() => (r?.rows ?? []).filter((x) => kind === 'all' || x.kind === kind), [r, kind]);
  const shown = all ? rows : rows.slice(0, SHOWN);

  if (report.isError) return <ErrorNote>Could not load the voids and discounts: {errorText(report.error)}</ErrorNote>;
  if (report.isLoading || !r) return <Rows n={4} label="Loading the voids and discounts" />;

  const by = (k: ExceptionKind) => r.by_kind.find((x) => x.kind === k);
  const missing = r.rows.filter((x) => !x.voided && !x.reason).length;

  return (
    <div className="max-w-5xl space-y-6">
      <Tiles label="Voids, refunds and discounts at a glance">
        {KIND_ORDER.map((k) => (
          <Tile key={k} testId={`exc-${k}`} label={KIND_LABEL[k]} value={whole(by(k)?.count ?? 0)} hint={by(k)?.amount_minor ? money(by(k)!.amount_minor, cur) : 'Nothing in this period'} />
        ))}
      </Tiles>

      {r.rows.length === 0 ? (
        <AdminCard><EmptyState icon={ShieldAlert} title="No refunds, voids or discounts in this period." hint="When staff refund, void or discount something, it is listed here with who did it and why." className="py-12" /></AdminCard>
      ) : (
        <>
          {r.by_person.length > 0 && (
            <AdminCard aria-labelledby="exc-people">
              <AdminCardHeader icon={Users} titleId="exc-people" title="By person" description="Who took these actions, most money first. A person with many is worth a conversation, not a conclusion." />
              <ul className="border-t border-border/70" data-testid="exc-people">
                {r.by_person.map((p) => (
                  <li key={p.by} className="flex items-baseline justify-between gap-3 border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-sans font-semibold">{p.by}</p>
                      <p className="text-xs font-sans leading-snug text-muted-foreground">
                        {KIND_ORDER.filter((k) => p.by_kind?.[k]).map((k) => `${KIND_LABEL[k]} ${money(p.by_kind[k] ?? 0, cur)}`).join(' · ') || 'No amounts'}
                      </p>
                    </div>
                    <p className="shrink-0 text-right text-sm font-sans font-semibold tabular-nums">{money(p.amount_minor, cur)}<span className="block text-xs font-medium text-muted-foreground">{p.count} {p.count === 1 ? 'action' : 'actions'}</span></p>
                  </li>
                ))}
              </ul>
            </AdminCard>
          )}

          <AdminCard aria-labelledby="exc-list">
            <AdminCardHeader
              icon={ShieldAlert}
              titleId="exc-list"
              title="Every one, newest first"
              description={missing > 0 ? `${missing} of them have no reason written down.` : 'Each has a reason.'}
              className="pb-3"
            />
            <ChipRow label="Show">
              <Chip on={kind === 'all'} onClick={() => { setKind('all'); setAll(false); }}>All</Chip>
              {KIND_ORDER.filter((k) => by(k) || r.rows.some((x) => x.kind === k)).map((k) => <Chip key={k} on={kind === k} onClick={() => { setKind(k); setAll(false); }}>{KIND_LABEL[k]}</Chip>)}
            </ChipRow>
            <ul className="border-t border-border/70" data-testid="exc-rows">
              {shown.map((x, i) => <Row key={`${x.at}-${x.kind}-${i}`} x={x} currency={cur} />)}
            </ul>
            {(rows.length > SHOWN || r.truncated) && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-5 py-3 sm:px-6">
                <p className="text-xs font-sans text-muted-foreground">{r.truncated ? `Showing the newest 1,000 of ${whole(r.total_rows)}. The totals above count all of them.` : ''}</p>
                {rows.length > SHOWN && (
                  <button type="button" onClick={() => setAll(!all)} className="min-h-[44px] text-sm font-sans font-medium text-primary-strong underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {all ? `Show the newest ${SHOWN}` : `Show all ${rows.length}`}
                  </button>
                )}
              </div>
            )}
          </AdminCard>
        </>
      )}
      <NotFiscal />
    </div>
  );
}

function Row({ x, currency }: { x: ExceptionRow; currency: string }) {
  const what = x.kind === 'discount' ? discountText(x, currency) : x.kind === 'line_void' ? `${x.quantity ?? 1} × ${x.item ?? 'item'}` : x.kind === 'refund' || x.kind === 'payment_void' ? (x.method ? methodLabel(x.method) : '') : '';
  return (
    <li data-exc-row={x.kind} className="border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-sans font-semibold">
            {KIND_LABEL[x.kind]}
            {what && <span className="font-medium text-muted-foreground">{what}</span>}
            {x.voided && <Pill tone="muted">Cancelled</Pill>}
          </p>
          <p className="mt-0.5 text-xs font-sans text-muted-foreground">
            {dayText(x.day)} {clockOf(x.at)} · {placeLabel(x)} · by {x.by ?? 'unknown'}{x.approved_by ? ` · approved by ${x.approved_by}` : ''}
          </p>
        </div>
        <p className={`shrink-0 text-sm font-sans font-semibold tabular-nums ${x.voided ? 'text-muted-foreground line-through' : ''}`}>{x.amount_minor ? money(x.amount_minor, currency) : '–'}</p>
      </div>
      <p className={`mt-1.5 text-[13px] font-sans leading-snug ${x.reason ? 'text-foreground' : 'text-muted-foreground'}`}>{x.reason ? `“${x.reason}”` : 'No reason written down'}</p>
    </li>
  );
}
