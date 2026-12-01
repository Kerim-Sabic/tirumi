/**
 * The export for the accountant: the answer of reports_accountant turned into tables, a CSV for one of them and an
 * .xlsx workbook of all of them. In a restaurant in Bosnia and Herzegovina the default is Bosnian headings and the
 * decimal comma, with ";" between fields (what Excel opens in a Bosnian locale); elsewhere English and a decimal point.
 *
 * Not a fiscal document, and every file says so (the .xlsx on its first sheet and its footer rows, a CSV in its
 * file name, so the CSV itself stays a clean table).
 */
import { buildXlsx, safeText, type XlsxCell, type XlsxKind, type XlsxSheet } from './xlsx';
import type { AccountantPack, ExceptionKind } from './model';

export type ExportLang = 'bs' | 'en';
export type DecimalMark = 'comma' | 'point';
export type DatasetId = 'daily' | 'vat' | 'payments' | 'items' | 'exceptions';

export interface ExportOptions { lang: ExportLang; decimal: DecimalMark }

/** The defaults for a restaurant's fiscal jurisdiction: Bosnian and a decimal comma in the Balkans, English and a point elsewhere. */
export function exportDefaults(jurisdiction: string): ExportOptions {
  const balkan = /^ba-|^hr$|^rs$/.test(jurisdiction);
  return { lang: jurisdiction.startsWith('ba-') ? 'bs' : 'en', decimal: balkan ? 'comma' : 'point' };
}

export interface Dataset {
  id: DatasetId;
  title: string;
  columns: { header: string; kind: XlsxKind }[];
  /** Money cells are whole units (minor / 100) as numbers; the writers format them. */
  rows: XlsxCell[][];
  totals?: XlsxCell[];
}

type L = Record<ExportLang, string>;
const T = {
  daily: { bs: 'Dnevni promet', en: 'Daily totals' },
  vat: { bs: 'PDV po stopama', en: 'VAT by rate' },
  payments: { bs: 'Plaćanja', en: 'Payments' },
  items: { bs: 'Artikli', en: 'Items sold' },
  exceptions: { bs: 'Storno, povrati i popusti', en: 'Voids, refunds and discounts' },
  info: { bs: 'Info', en: 'Info' },
} satisfies Record<string, L>;

const H = {
  date: { bs: 'Datum', en: 'Date' }, time: { bs: 'Vrijeme', en: 'Time' },
  orders: { bs: 'Broj narudžbi', en: 'Orders' }, gross: { bs: 'Bruto promet', en: 'Gross sales' }, discounts: { bs: 'Popusti', en: 'Discounts' },
  net: { bs: 'Neto promet', en: 'Net sales' }, vat: { bs: 'PDV', en: 'VAT' },
  cash: { bs: 'Gotovina', en: 'Cash' }, terminal: { bs: 'Kartica (terminal)', en: 'Card terminal' }, bank: { bs: 'Bankovni prijenos', en: 'Bank transfer' },
  voucher: { bs: 'Vaučer', en: 'Voucher' }, account: { bs: 'Na račun', en: 'On account' }, online: { bs: 'Kartica online', en: 'Card online' },
  refunds: { bs: 'Povrati', en: 'Refunds' }, tips: { bs: 'Napojnice', en: 'Tips' }, cashTips: { bs: 'Napojnice (gotovina)', en: 'Cash tips' },
  voidsAmount: { bs: 'Storno stavki (iznos)', en: 'Voided items (amount)' }, voidsCount: { bs: 'Storno stavki (broj)', en: 'Voided items (count)' },
  rate: { bs: 'Stopa PDV-a (%)', en: 'VAT rate (%)' }, base: { bs: 'Osnovica (bez PDV-a)', en: 'Base (without VAT)' },
  kind: { bs: 'Vrsta', en: 'Type' }, method: { bs: 'Način plaćanja', en: 'Payment method' }, amount: { bs: 'Iznos', en: 'Amount' },
  tip: { bs: 'Napojnica', en: 'Tip' }, place: { bs: 'Sto / kanal', en: 'Table / channel' }, orderNos: { bs: 'Narudžbe', en: 'Orders' },
  by: { bs: 'Radnik', en: 'Staff member' }, fiscal: { bs: 'Broj fiskalnog računa', en: 'Fiscal receipt number' }, note: { bs: 'Napomena / razlog', en: 'Note / reason' },
  item: { bs: 'Artikal', en: 'Item' }, category: { bs: 'Kategorija', en: 'Category' }, station: { bs: 'Stanica', en: 'Station' },
  qty: { bs: 'Količina', en: 'Quantity' }, menuPrice: { bs: 'Po cijeni menija', en: 'At menu price' }, priceRule: { bs: 'Cijena dana / akcija (umanjenje)', en: 'Price for the day / sale (reduction)' },
  options: { bs: 'Opcije (dodaci)', en: 'Options (extras)' }, reason: { bs: 'Razlog', en: 'Reason' }, approvedBy: { bs: 'Odobrio', en: 'Approved by' },
  voided: { bs: 'Poništeno', en: 'Cancelled' }, qtyShort: { bs: 'Kol.', en: 'Qty' },
} satisfies Record<string, L>;

const V = {
  sale: { bs: 'Prodaja', en: 'Sale' }, refund: { bs: 'Povrat', en: 'Refund' },
  table: { bs: 'Sto', en: 'Table' }, pickup: { bs: 'Preuzimanje', en: 'Pickup' }, delivery: { bs: 'Dostava', en: 'Delivery' },
  yes: { bs: 'Da', en: 'Yes' }, no: { bs: 'Ne', en: 'No' },
  kitchen: { bs: 'Kuhinja', en: 'Kitchen' }, bar: { bs: 'Šank', en: 'Bar' },
} satisfies Record<string, L>;

const METHODS: Record<string, L> = {
  cash: { bs: 'Gotovina', en: 'Cash' }, pos_terminal: { bs: 'Kartica (terminal)', en: 'Card terminal' }, card_online: { bs: 'Kartica online', en: 'Card online' },
  bank_transfer: { bs: 'Bankovni prijenos', en: 'Bank transfer' }, voucher: { bs: 'Vaučer', en: 'Voucher' }, on_account: { bs: 'Na račun', en: 'On account' },
};
const KINDS: Record<ExceptionKind, L> = {
  refund: { bs: 'Povrat', en: 'Refund' }, line_void: { bs: 'Storno stavke', en: 'Voided item' }, order_cancel: { bs: 'Storno narudžbe', en: 'Cancelled order' },
  payment_void: { bs: 'Storno plaćanja', en: 'Voided payment' }, discount: { bs: 'Popust', en: 'Discount' },
};
const ADJ: Record<string, L> = {
  discount_percent: { bs: 'Popust u postotku', en: 'Percent off' }, discount_amount: { bs: 'Popust u iznosu', en: 'Amount off' },
  comp: { bs: 'Na račun kuće', en: 'On the house' }, loyalty_reward: { bs: 'Nagrada lojalnosti', en: 'Loyalty reward' }, code: { bs: 'Kod', en: 'Code' },
};

const pick = (l: L, lang: ExportLang) => l[lang];
const unit = (minor: number | null | undefined): number | null => (minor === null || minor === undefined ? null : Math.round(minor) / 100);
/** The restaurant's wall-clock time of an instant, "HH:MM". */
const clock = (iso: string): string => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Sarajevo' }).format(new Date(iso));
const place = (channel: string | null, table: number | null, lang: ExportLang) =>
  channel === 'delivery' ? pick(V.delivery, lang) : channel === 'pickup' ? pick(V.pickup, lang) : table !== null && table !== undefined ? `${pick(V.table, lang)} ${table}` : '';

/** Every table of the export, in the language asked for. Pure: the same pack gives the same tables. */
export function buildDatasets(pack: AccountantPack, lang: ExportLang): Dataset[] {
  const h = (l: L) => pick(l, lang);
  const methodKeys = ['cash', 'pos_terminal', 'bank_transfer', 'voucher', 'on_account', 'card_online'] as const;
  const sum = (f: (d: AccountantPack['daily'][number]) => number) => pack.daily.reduce((n, d) => n + f(d), 0);

  const daily: Dataset = {
    id: 'daily', title: h(T.daily),
    columns: [
      { header: h(H.date), kind: 'text' }, { header: h(H.orders), kind: 'int' }, { header: h(H.gross), kind: 'money' }, { header: h(H.discounts), kind: 'money' },
      { header: h(H.net), kind: 'money' }, { header: h(H.vat), kind: 'money' },
      ...methodKeys.map((m) => ({ header: pick(METHODS[m], lang), kind: 'money' as const })),
      { header: h(H.refunds), kind: 'money' }, { header: h(H.tips), kind: 'money' }, { header: h(H.cashTips), kind: 'money' },
      { header: h(H.voidsAmount), kind: 'money' }, { header: h(H.voidsCount), kind: 'int' },
    ],
    rows: pack.daily.map((d) => [
      d.day, d.orders, unit(d.gross_minor), unit(d.discounts_minor), unit(d.net_sales_minor), unit(d.vat_minor),
      ...methodKeys.map((m) => unit(d.payments?.[m] ?? 0)),
      unit(d.refunds_minor), unit(d.tips_minor), unit(d.cash_tips_minor), unit(d.voids_minor), d.voids_count,
    ]),
    totals: pack.daily.length ? [
      lang === 'bs' ? 'Ukupno' : 'Total', sum((d) => d.orders), unit(sum((d) => d.gross_minor)), unit(sum((d) => d.discounts_minor)), unit(sum((d) => d.net_sales_minor)), unit(sum((d) => d.vat_minor)),
      ...methodKeys.map((m) => unit(sum((d) => d.payments?.[m] ?? 0))),
      unit(sum((d) => d.refunds_minor)), unit(sum((d) => d.tips_minor)), unit(sum((d) => d.cash_tips_minor)), unit(sum((d) => d.voids_minor)), sum((d) => d.voids_count),
    ] : undefined,
  };

  const vat: Dataset = {
    id: 'vat', title: h(T.vat),
    columns: [{ header: h(H.date), kind: 'text' }, { header: h(H.rate), kind: 'money' }, { header: h(H.gross), kind: 'money' }, { header: h(H.base), kind: 'money' }, { header: h(H.vat), kind: 'money' }],
    rows: pack.vat.map((v) => [v.day, v.rate_bp / 100, unit(v.gross_minor), unit(v.net_minor), unit(v.vat_minor)]),
  };

  const payments: Dataset = {
    id: 'payments', title: h(T.payments),
    columns: [
      { header: h(H.date), kind: 'text' }, { header: h(H.time), kind: 'text' }, { header: h(H.kind), kind: 'text' }, { header: h(H.method), kind: 'text' },
      { header: h(H.amount), kind: 'money' }, { header: h(H.tip), kind: 'money' }, { header: h(H.place), kind: 'text' }, { header: h(H.orderNos), kind: 'text' },
      { header: h(H.by), kind: 'text' }, { header: h(H.fiscal), kind: 'text' }, { header: h(H.note), kind: 'text' },
    ],
    rows: pack.payments.map((p) => [
      p.day, clock(p.at), p.kind === 'refund' ? h(V.refund) : h(V.sale), METHODS[p.method] ? pick(METHODS[p.method], lang) : p.method,
      unit(p.kind === 'refund' ? -p.amount_minor : p.amount_minor), unit(p.tip_minor), place(p.channel, p.table_number, lang), p.orders ?? '', p.by ?? '', p.fiscal_receipt_number ?? '', p.reason ?? '',
    ]),
  };

  const items: Dataset = {
    id: 'items', title: h(T.items),
    columns: [
      { header: h(H.item), kind: 'text' }, { header: h(H.category), kind: 'text' }, { header: h(H.station), kind: 'text' }, { header: h(H.qty), kind: 'int' },
      { header: h(H.menuPrice), kind: 'money' }, { header: h(H.priceRule), kind: 'money' }, { header: h(H.options), kind: 'money' }, { header: h(H.net), kind: 'money' },
    ],
    rows: pack.items.map((i) => [
      lang === 'bs' && i.name_bs ? i.name_bs : i.name, i.category, i.station === 'bar' ? h(V.bar) : i.station === 'kitchen' ? h(V.kitchen) : i.station, i.quantity,
      unit(i.gross_minor), unit(-i.price_rule_minor), unit(i.options_minor), unit(i.net_minor),
    ]),
    totals: pack.items.length ? [
      lang === 'bs' ? 'Ukupno' : 'Total', '', '', pack.items.reduce((n, i) => n + i.quantity, 0),
      unit(pack.items.reduce((n, i) => n + i.gross_minor, 0)), unit(-pack.items.reduce((n, i) => n + i.price_rule_minor, 0)),
      unit(pack.items.reduce((n, i) => n + i.options_minor, 0)), unit(pack.items.reduce((n, i) => n + i.net_minor, 0)),
    ] : undefined,
  };

  const exceptions: Dataset = {
    id: 'exceptions', title: h(T.exceptions),
    columns: [
      { header: h(H.date), kind: 'text' }, { header: h(H.time), kind: 'text' }, { header: h(H.kind), kind: 'text' }, { header: h(H.amount), kind: 'money' },
      { header: h(H.reason), kind: 'text' }, { header: h(H.by), kind: 'text' }, { header: h(H.approvedBy), kind: 'text' }, { header: h(H.place), kind: 'text' },
      { header: h(H.orderNos), kind: 'text' }, { header: h(H.item), kind: 'text' }, { header: h(H.voided), kind: 'text' },
    ],
    rows: [...pack.exceptions.rows].sort((a, b) => a.at.localeCompare(b.at)).map((r) => [
      r.day, clock(r.at), r.kind === 'discount' && r.adjustment && ADJ[r.adjustment] ? `${pick(KINDS.discount, lang)}: ${pick(ADJ[r.adjustment], lang)}` : pick(KINDS[r.kind], lang),
      unit(r.amount_minor), r.reason ?? '', r.by ?? '', r.approved_by ?? '', place(r.channel, r.table_number, lang), r.order_code ?? '', r.item ?? '', r.voided ? h(V.yes) : h(V.no),
    ]),
  };

  return [daily, vat, payments, items, exceptions];
}

// ------------------------------------------------------------------------------------------------ CSV

/** One field of a CSV: quoted when it holds the separator, a quote or a line break; a text that could run as a formula is kept a text. */
export function csvField(value: XlsxCell, kind: XlsxKind, opts: ExportOptions): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number' && kind !== 'text') {
    const text = kind === 'money' ? value.toFixed(2) : String(Math.round(value));
    return opts.decimal === 'comma' ? text.replace('.', ',') : text;
  }
  const text = safeText(String(value));
  const sep = opts.decimal === 'comma' ? ';' : ',';
  return /["\r\n]/.test(text) || text.includes(sep) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** One table as CSV text (no byte-order mark: the download adds it). Semicolons with a decimal comma, commas with a point. */
export function toCsv(dataset: Pick<Dataset, 'columns' | 'rows'>, opts: ExportOptions): string {
  const sep = opts.decimal === 'comma' ? ';' : ',';
  const head = dataset.columns.map((c) => csvField(c.header, 'text', opts)).join(sep);
  const body = dataset.rows.map((r) => dataset.columns.map((c, i) => csvField(r[i] ?? null, c.kind, opts)).join(sep));
  return [head, ...body].join('\r\n') + '\r\n';
}

// ------------------------------------------------------------------------------------------------ XLSX

const NOT_FISCAL: L = {
  bs: 'Ovo nije fiskalni dokument. Podaci iz tirumi za vlastitu kontrolu i knjigovođu; fiskalni dnevni izvještaj dolazi samo sa fiskalnog uređaja.',
  en: 'This is not a fiscal document. Totals from tirumi for the restaurant\'s own control and its accountant; the fiscal daily report comes only from the fiscal device.',
};

/** The first sheet of the workbook: what it is, for which period, and the caveats an accountant should read. */
export function infoSheet(pack: AccountantPack, lang: ExportLang): XlsxSheet {
  const rows: [string, string][] = lang === 'bs' ? [
    ['Izvoz za knjigovođu', pack.venue_name],
    ['Period', `${pack.from} – ${pack.to} (poslovni dani, 05:00 do 05:00)`],
    ['Valuta', pack.currency],
    ['Napravljeno', pack.generated_at.slice(0, 16).replace('T', ' ') + ' UTC'],
    ['Napomena', NOT_FISCAL.bs],
    ['Bruto promet', 'Stavke po cijenama na računu, prije popusta na račun, bez povrata.'],
    ['PDV', 'Računa se na bruto stavke, kao u Z izvještaju tirumi blagajne (prije popusta na račun).'],
    ['Načini plaćanja', 'Primljeni novac bez napojnice, umanjen za povrate. Plaćanja koja su poništena nisu uključena.'],
    ['Listovi', 'Dnevni promet · PDV po stopama · Plaćanja · Artikli · Storno, povrati i popusti'],
  ] : [
    ['Export for the accountant', pack.venue_name],
    ['Period', `${pack.from} to ${pack.to} (trading days, 05:00 to 05:00)`],
    ['Currency', pack.currency],
    ['Created', pack.generated_at.slice(0, 16).replace('T', ' ') + ' UTC'],
    ['Note', NOT_FISCAL.en],
    ['Gross sales', 'Items at the prices on the check, before check-level discounts, before refunds.'],
    ['VAT', 'Calculated on the gross items, as in tirumi\'s till Z report (before check-level discounts).'],
    ['Payment methods', 'Money received without the tip, less refunds. Voided payments are not included.'],
    ['Sheets', 'Daily totals · VAT by rate · Payments · Items sold · Voids, refunds and discounts'],
  ];
  return { name: pick(T.info, lang), columns: [{ header: lang === 'bs' ? 'Stavka' : 'Item', kind: 'text' }, { header: lang === 'bs' ? 'Vrijednost' : 'Value', kind: 'text' }], rows };
}

/** The whole export as a workbook: Info, then one sheet per table, each ending in the not-fiscal line. */
export function toXlsx(pack: AccountantPack, opts: ExportOptions, when = new Date()): Uint8Array {
  const sheets: XlsxSheet[] = [infoSheet(pack, opts.lang), ...buildDatasets(pack, opts.lang).map((d) => ({ name: d.title, columns: d.columns, rows: d.rows, totals: d.totals, footer: NOT_FISCAL[opts.lang] }))];
  return buildXlsx(sheets, when);
}

// ------------------------------------------------------------------------------------------------ files

/** A file name that names what is in it and says it is not a fiscal document. */
export function exportFileName(pack: Pick<AccountantPack, 'from' | 'to'>, what: DatasetId | 'workbook', lang: ExportLang, ext: 'csv' | 'xlsx'): string {
  const slug = { daily: 'dnevni-promet', vat: 'pdv', payments: 'placanja', items: 'artikli', exceptions: 'storno-povrati-popusti', workbook: 'knjigovodja' }[what];
  const en = { daily: 'daily-totals', vat: 'vat', payments: 'payments', items: 'items', exceptions: 'voids-refunds-discounts', workbook: 'accountant' }[what];
  const tail = lang === 'bs' ? 'nije-fiskalni' : 'not-fiscal';
  return `tirumi_${lang === 'bs' ? slug : en}_${pack.from}_${pack.to}_${tail}.${ext}`;
}

export const DATASET_CHOICES: { id: DatasetId; label: string; hint: string }[] = [
  { id: 'daily', label: 'Daily totals', hint: 'One row per trading day: sales, discounts, VAT, money by payment method, refunds, tips.' },
  { id: 'payments', label: 'Payments', hint: 'Every payment and refund the till recorded, with order numbers and who took it.' },
  { id: 'items', label: 'Items sold', hint: 'Sales by dish: quantity, menu price, price for the day, options, net.' },
  { id: 'exceptions', label: 'Voids, refunds, discounts', hint: 'Each one with who did it and the reason.' },
  { id: 'vat', label: 'VAT by rate', hint: 'The VAT of each day by rate.' },
];
