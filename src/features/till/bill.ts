/**
 * The printed bill (pre-bill) a waiter brings to the table.
 *
 * In the Federation of BiH and Brčko District tirumi is not a fiscal device:
 * the legal receipt comes from the venue's certified fiscal device. So every
 * bill printed there says, in large type, "Ovo nije fiskalni račun" ("this is
 * not a fiscal receipt") (docs/architecture/phase1.md 3E, 5.3).
 */
import type { FiscalJurisdiction } from '@/contracts/fiscal';

export interface BillLine { name: string; quantity: number; unit_minor: number; total_minor: number; detail?: string }
export interface BillInput {
  venueName: string;
  tableNumber: number | string;
  openedAt: string;
  lines: BillLine[];
  adjustments: { label: string; amount_minor: number }[];
  paidMinor: number;
  dueMinor: number;
  currencyLabel: string;
  jurisdiction: FiscalJurisdiction;
  printedAt: Date;
  waiter?: string | null;
}

export const NOT_FISCAL_BS = 'Ovo nije fiskalni račun';
export const NOT_FISCAL_EN = 'This is not a fiscal receipt';

/**
 * A pre-bill is never a fiscal receipt, in any jurisdiction (in Croatia, Serbia
 * and Republika Srpska the receipt comes from the fiscal adapter after payment).
 * Required by law in FBiH and Brčko; printed everywhere so nobody mistakes it.
 */
export const mustSayNotFiscal = (_j: FiscalJurisdiction): boolean => true;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const amt = (minor: number) => (minor / 100).toFixed(2);

/** A self-contained HTML page sized for an 80 mm receipt printer (or A6 paper). */
export function billHtml(b: BillInput): string {
  const rows = b.lines.map((l) => `
      <tr><td class="q">${l.quantity}×</td><td>${esc(l.name)}${l.detail ? `<div class="d">${esc(l.detail)}</div>` : ''}</td><td class="r">${amt(l.total_minor)}</td></tr>`).join('');
  const adj = b.adjustments.map((a) => `
      <tr><td></td><td>${esc(a.label)}</td><td class="r">−${amt(a.amount_minor)}</td></tr>`).join('');
  const notFiscal = mustSayNotFiscal(b.jurisdiction)
    ? `<p class="nf">${NOT_FISCAL_BS}</p><p class="nf2">${NOT_FISCAL_EN}</p>` : '';
  return `<!doctype html><html lang="bs"><head><meta charset="utf-8"><title>${esc(b.venueName)} · ${esc(String(b.tableNumber))}</title>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  body { font: 13px/1.35 system-ui, sans-serif; color: #000; width: 72mm; margin: 0 auto; }
  h1 { font-size: 16px; margin: 0 0 2px; text-align: center; }
  .m { text-align: center; font-size: 11px; margin: 0 0 8px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 2px 0; vertical-align: top; }
  .q { width: 2.2em; } .r { text-align: right; white-space: nowrap; } .d { font-size: 11px; color: #333; }
  .t td { border-top: 1px dashed #000; padding-top: 4px; font-weight: 700; font-size: 15px; }
  .nf { margin: 12px 0 0; text-align: center; font-weight: 800; font-size: 16px; border: 2px solid #000; padding: 4px; }
  .nf2 { margin: 2px 0 0; text-align: center; font-size: 11px; }
</style></head><body>
  <h1>${esc(b.venueName)}</h1>
  <p class="m">Sto ${esc(String(b.tableNumber))} · ${b.printedAt.toLocaleString('bs-BA', { dateStyle: 'short', timeStyle: 'short' })}${b.waiter ? ` · ${esc(b.waiter)}` : ''}</p>
  <table>${rows}${adj}
    ${b.paidMinor > 0 ? `<tr><td></td><td>Plaćeno</td><td class="r">−${amt(b.paidMinor)}</td></tr>` : ''}
    <tr class="t"><td></td><td>Za platiti</td><td class="r">${amt(b.dueMinor)} ${esc(b.currencyLabel)}</td></tr>
  </table>
  ${notFiscal}
</body></html>`;
}

/** Print through the browser, in a hidden frame (no pop-up blocker involved). */
export function printBill(b: BillInput): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) return;
  doc.open();
  doc.write(billHtml(b));
  doc.close();
  frame.contentWindow?.focus();
  frame.contentWindow?.print();
  setTimeout(() => frame.remove(), 60_000);
}
