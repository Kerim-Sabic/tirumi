/**
 * Export for the accountant: one Excel workbook (.xlsx) with a sheet for each table, or any table as a CSV, for the
 * period chosen above. In a restaurant in Bosnia and Herzegovina the default is Bosnian column names and the
 * decimal comma. The files are made here in the browser from what the database returned, and say they are not a
 * fiscal document.
 */
import * as React from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { CSV_MIME, downloadFile, logExport, useAccountant, XLSX_MIME } from './api';
import { buildDatasets, DATASET_CHOICES, exportDefaults, exportFileName, toCsv, toXlsx, type DatasetId, type DecimalMark, type ExportLang } from './export';
import { dayText, errorText, money, whole } from './model';
import { Chip, ErrorNote, Pill, Rows, Tile, Tiles } from './parts';

export default function ExportTab({ range }: { range: { from: string; to: string } }) {
  const report = useAccountant(range.from, range.to);
  const pack = report.data;
  const defaults = React.useMemo(() => exportDefaults(pack?.jurisdiction ?? 'ba-fbih'), [pack?.jurisdiction]);
  const [lang, setLang] = React.useState<ExportLang | null>(null);
  const [decimal, setDecimal] = React.useState<DecimalMark | null>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const opts = { lang: lang ?? defaults.lang, decimal: decimal ?? defaults.decimal };
  const sets = React.useMemo(() => (pack ? buildDatasets(pack, opts.lang) : []), [pack, opts.lang]);

  if (report.isError) return <ErrorNote>Could not prepare the export: {errorText(report.error)}</ErrorNote>;
  if (report.isLoading || !pack) return <Rows n={3} label="Preparing the export" />;
  const cur = pack.currency;
  const empty = pack.daily.length === 0 && pack.payments.length === 0;
  const rowsOf = (id: DatasetId) => sets.find((d) => d.id === id)?.rows.length ?? 0;
  const sumNet = pack.daily.reduce((n, d) => n + d.net_sales_minor, 0);

  const announce = (text: string) => setNote(text);
  const downloadWorkbook = () => {
    const name = exportFileName(pack, 'workbook', opts.lang, 'xlsx');
    downloadFile(name, toXlsx(pack, opts), XLSX_MIME);
    void logExport('workbook', pack.from, pack.to, 'xlsx').catch(() => undefined);
    announce(`Saved ${name}`);
  };
  const downloadCsv = (id: DatasetId) => {
    const set = sets.find((d) => d.id === id);
    if (!set) return;
    const name = exportFileName(pack, id, opts.lang, 'csv');
    downloadFile(name, toCsv(set, opts), CSV_MIME);
    void logExport(id, pack.from, pack.to, 'csv').catch(() => undefined);
    announce(`Saved ${name}`);
  };

  return (
    <div className="max-w-5xl space-y-6">
      <p data-testid="export-notice" className="max-w-3xl rounded-xl border border-border/80 bg-muted/40 px-4 py-3 text-[13px] font-sans leading-relaxed text-muted-foreground">
        <strong className="font-semibold text-foreground">Not a fiscal document.</strong> This is tirumi’s own record of the period for your control and your accountant. The fiscal daily report comes only from your fiscal device, and nothing here replaces a fiscal receipt.
      </p>

      {empty ? (
        <AdminCard><EmptyState icon={FileSpreadsheet} title="Nothing to export for this period." hint="Pick a period with sales above. The export holds the daily totals, payments, items sold, and voids, refunds and discounts." className="py-12" /></AdminCard>
      ) : (
        <>
          <Tiles label="What the export holds">
            <Tile testId="export-days" label="Trading days with sales" value={whole(pack.daily.length)} hint={`${pack.from} to ${pack.to}`} />
            <Tile testId="export-net" label="Net sales" value={money(sumNet, cur)} hint={`${pack.venue_name}`} />
            <Tile testId="export-payments" label="Payments" value={whole(pack.payments_total)} hint={pack.payments_truncated ? 'The first 20,000 are exported' : 'Sales and refunds the till recorded'} />
            <Tile testId="export-items" label="Dishes sold" value={whole(pack.items.length)} hint={`${whole(pack.exceptions.total_rows)} voids, refunds and discounts`} />
          </Tiles>

          <AdminCard aria-labelledby="export-format">
            <AdminCardHeader icon={FileSpreadsheet} titleId="export-format" title="Language and numbers" description={defaults.lang === 'bs' ? 'Bosnian column names and the decimal comma are the default for a restaurant in Bosnia and Herzegovina.' : 'English column names and the decimal point.'} />
            <div className="grid gap-5 border-t border-border/70 px-5 py-4 sm:grid-cols-2 sm:px-6">
              <div>
                <p className="mb-2 text-[13px] font-sans font-medium" id="export-lang-label">Column names</p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="export-lang-label">
                  <Chip on={opts.lang === 'bs'} onClick={() => setLang('bs')} data-testid="export-lang-bs">Bosanski</Chip>
                  <Chip on={opts.lang === 'en'} onClick={() => setLang('en')} data-testid="export-lang-en">English</Chip>
                </div>
              </div>
              <div>
                <p className="mb-2 text-[13px] font-sans font-medium" id="export-decimal-label">Numbers</p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="export-decimal-label">
                  <Chip on={opts.decimal === 'comma'} onClick={() => setDecimal('comma')} data-testid="export-decimal-comma">1.234,50 (comma)</Chip>
                  <Chip on={opts.decimal === 'point'} onClick={() => setDecimal('point')} data-testid="export-decimal-point">1,234.50 (point)</Chip>
                </div>
              </div>
            </div>
          </AdminCard>

          <AdminCard aria-labelledby="export-files">
            <AdminCardHeader icon={Download} titleId="export-files" title="Download" description="The workbook holds everything below, one sheet each. A CSV is one table, with a semicolon between columns when the decimal is a comma, so Excel opens it in a Bosnian setup." />
            <div className="border-t border-border/70 px-5 py-4 sm:px-6">
              <Button data-testid="export-xlsx" className="min-h-[44px] w-full gap-2 sm:w-auto" onClick={downloadWorkbook}>
                <FileSpreadsheet className="h-4 w-4" aria-hidden />Excel workbook (.xlsx)
              </Button>
              <p className="mt-2 text-xs font-sans text-muted-foreground">Info · {DATASET_CHOICES.map((d) => d.label).join(' · ')}</p>
            </div>
            <ul className="border-t border-border/70" data-testid="export-csv-list">
              {DATASET_CHOICES.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex items-center gap-2 text-sm font-sans font-semibold">{d.label}<Pill>{whole(rowsOf(d.id))} {rowsOf(d.id) === 1 ? 'row' : 'rows'}</Pill></p>
                    <p className="text-xs font-sans leading-snug text-muted-foreground">{d.hint}</p>
                  </div>
                  <Button variant="outline" className="min-h-[44px] gap-2" onClick={() => downloadCsv(d.id)} data-testid={`export-csv-${d.id}`} aria-label={`Download ${d.label} as CSV`}>
                    <Download className="h-4 w-4" aria-hidden />CSV
                  </Button>
                </li>
              ))}
            </ul>
            <p role="status" aria-live="polite" data-testid="export-status" className={note ? 'border-t border-border/70 px-5 py-2.5 text-xs font-sans text-muted-foreground sm:px-6' : 'sr-only'}>{note ?? ''}</p>
          </AdminCard>

          <AdminCard aria-labelledby="export-preview">
            <AdminCardHeader titleId="export-preview" title="Daily totals, as the accountant will see them" description="The first days of the period. Each row agrees with that day’s Z report on the till." />
            <div className="overflow-x-auto border-t border-border/70" tabIndex={0} role="region" aria-label="Daily totals preview">
              <table className="w-full text-sm font-sans" data-testid="export-preview-table">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {['Day', 'Orders', 'Net sales', 'VAT', 'Cash', 'Card', 'Refunds'].map((h, i) => <th key={h} scope="col" className={`px-4 py-2.5 ${i > 0 ? 'text-right' : ''} ${i >= 4 ? 'hidden sm:table-cell' : ''} first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6`}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {pack.daily.slice(0, 8).map((d) => (
                    <tr key={d.day} className="border-t border-border/70 tabular-nums">
                      <th scope="row" className="px-4 py-2.5 text-left font-medium first:pl-5 sm:first:pl-6">{dayText(d.day)}</th>
                      <td className="px-4 py-2.5 text-right">{d.orders}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{money(d.net_sales_minor, cur)}</td>
                      <td className="px-4 py-2.5 text-right">{money(d.vat_minor, cur)}</td>
                      <td className="hidden px-4 py-2.5 text-right sm:table-cell">{money(d.payments?.cash ?? 0, cur)}</td>
                      <td className="hidden px-4 py-2.5 text-right sm:table-cell">{money((d.payments?.pos_terminal ?? 0) + (d.payments?.card_online ?? 0), cur)}</td>
                      <td className="hidden px-4 py-2.5 text-right last:pr-5 sm:table-cell sm:last:pr-6">{money(d.refunds_minor, cur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pack.daily.length > 8 && <p className="border-t border-border/70 px-5 py-2.5 text-xs font-sans text-muted-foreground sm:px-6">And {pack.daily.length - 8} more days in the file.</p>}
          </AdminCard>
        </>
      )}
    </div>
  );
}
