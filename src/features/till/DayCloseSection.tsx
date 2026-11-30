/**
 * Admin → Daily report, added through the 'admin.reports.tabs' slot: close
 * the day with a numbered Z report ("Dnevni izvještaj (tirumi)", not a fiscal
 * report), read past Z reports, and export for the accountant.
 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AdminCard, AdminCardContent, AdminCardHeader } from '@/components/admin/AdminCard';
import { newIdempotencyKey } from '@/contracts/idempotency';
import type { SlotProps } from '@/components/slots';
import { accountingExport, closeDay, reason, zReports } from './api';
import { km } from './format';
import TotalsView from './TotalsView';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function download(name: string, text: string) {
  // A byte-order mark so Excel opens the č, ć, š, ž, đ correctly.
  const blob = new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export default function DayCloseSection({ venueId }: SlotProps['admin.reports.tabs']) {
  const qc = useQueryClient();
  const z = useQuery({ queryKey: ['till', 'z', venueId], queryFn: () => zReports(14), enabled: !!venueId });
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const today = new Date();
  const [from, setFrom] = useState(iso(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(iso(today));

  const close = async () => {
    setBusy(true);
    try {
      const r = await closeDay(null, newIdempotencyKey());
      toast.success(`Day closed · Z ${r.z_number} · net ${km(r.totals.net_sales_minor)}`);
      void qc.invalidateQueries({ queryKey: ['till'] });
    } catch (e) {
      toast.error(reason(e));
    } finally {
      setBusy(false);
    }
  };
  const exportCsv = async (format: 'csv_daily' | 'csv_lines') => {
    try {
      download(`tirumi-${format === 'csv_daily' ? 'days' : 'lines'}-${from}-${to}.csv`, await accountingExport(from, to, format));
    } catch (e) {
      toast.error(reason(e));
    }
  };

  return (
    <AdminCard>
      <AdminCardHeader icon={CalendarCheck} title="Close the day (Z)"
        description="Numbered daily totals from tirumi, by payment method, VAT rate and waiter. Not a fiscal document: the fiscal daily report (dnevni izvještaj) comes only from your fiscal device." />
      <AdminCardContent className="space-y-5">
        <Button className="h-12 rounded-xl" disabled={busy} onClick={close}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Close today'}
        </Button>

        {(z.data ?? []).length > 0 && (
          <ul className="divide-y divide-border/70 rounded-2xl border border-border/70">
            {(z.data ?? []).map((r) => (
              <li key={r.id}>
                <button type="button" className="flex w-full min-h-[48px] items-center justify-between gap-3 px-4 py-2 text-start hover:bg-muted"
                  onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id}>
                  <span><b>Z {r.z_number}</b> · {r.business_day}</span>
                  <span className="tabular-nums">{km(r.totals.net_sales_minor)}</span>
                </button>
                {open === r.id && <div className="px-4 pb-4"><TotalsView totals={r.totals} /></div>}
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-2">
          <p className="text-sm font-medium">For the accountant (CSV, semicolons, decimal comma)</p>
          {/* On a phone two even rows (the dates, then the two files); one row from tablet width up. */}
          <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-11 min-w-0 px-2 sm:w-auto sm:px-3" aria-label="From" />
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-11 min-w-0 px-2 sm:w-auto sm:px-3" aria-label="To" />
            <Button variant="outline" className="h-11 rounded-xl px-2 sm:px-4" onClick={() => exportCsv('csv_daily')}><Download className="mr-1.5 h-4 w-4" />Days (Z)</Button>
            <Button variant="outline" className="h-11 rounded-xl px-2 sm:px-4" onClick={() => exportCsv('csv_lines')}><Download className="mr-1.5 h-4 w-4" />Every line</Button>
          </div>
        </div>
      </AdminCardContent>
    </AdminCard>
  );
}
