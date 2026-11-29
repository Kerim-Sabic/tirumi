/** The figures of an X or Z report, the way a manager reads them at the end of a night. */
import type { Totals } from './api';
import { km, METHOD_LABEL } from './format';

const Row = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className={`flex justify-between gap-4 py-1 ${strong ? 'font-semibold' : ''}`}>
    <span>{label}</span><span className="tabular-nums">{value}</span>
  </div>
);

export default function TotalsView({ totals, showCash }: { totals: Totals; showCash?: boolean }) {
  const methods = Object.entries(totals.payments ?? {}).filter(([, v]) => v);
  return (
    <div className="space-y-4 text-sm">
      <section>
        <Row label={`Sales (${totals.sales.orders} orders, ${totals.sales.checks} tables)`} value={km(totals.sales.gross_minor)} />
        <Row label={`Discounts (${totals.discounts.count})`} value={totals.discounts.amount_minor ? `−${km(totals.discounts.amount_minor)}` : km(0)} />
        <Row label="Net sales" value={km(totals.net_sales_minor)} strong />
        <Row label={`Voided (${totals.voids.count})`} value={km(totals.voids.amount_minor)} />
      </section>
      {totals.vat.length > 0 && (
        <section className="border-t border-border/70 pt-2">
          {totals.vat.map((v) => <Row key={v.rate_bp} label={`VAT ${v.rate_bp / 100}% on ${km(v.gross_minor)}`} value={km(v.vat_minor)} />)}
        </section>
      )}
      <section className="border-t border-border/70 pt-2">
        {methods.length ? methods.map(([m, v]) => <Row key={m} label={METHOD_LABEL[m] ?? m} value={km(v ?? 0)} />) : <p className="text-muted-foreground">No payments.</p>}
        {totals.refunds_minor > 0 && <Row label="Refunds" value={`−${km(totals.refunds_minor)}`} />}
        {totals.tips_minor > 0 && <Row label="Tips" value={km(totals.tips_minor)} />}
      </section>
      {showCash && (
        <section className="border-t border-border/70 pt-2">
          <Row label="Float" value={km(totals.cash.opening_float_minor)} />
          {totals.cash.movements.pay_in > 0 && <Row label="Put in" value={km(totals.cash.movements.pay_in)} />}
          {totals.cash.movements.pay_out > 0 && <Row label="Paid out" value={`−${km(totals.cash.movements.pay_out)}`} />}
          {totals.cash.movements.drop > 0 && <Row label="To the safe" value={`−${km(totals.cash.movements.drop)}`} />}
          <Row label="Cash expected in the drawer" value={km(totals.cash.expected_minor)} strong />
        </section>
      )}
      {totals.waiters.length > 0 && (
        <section className="border-t border-border/70 pt-2">
          {totals.waiters.map((w) => <Row key={w.waiter} label={`${w.waiter} (${w.count})`} value={km(w.payments_minor)} />)}
        </section>
      )}
    </div>
  );
}
