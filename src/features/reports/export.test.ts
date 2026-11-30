/**
 * @vitest-environment node
 *
 * The export for the accountant: Bosnian headings and the decimal comma by default for a ba-* restaurant, a CSV a
 * spreadsheet reads back to the same numbers, and an .xlsx that is a valid ZIP of well-formed sheets with real
 * number cells and the not-fiscal line.
 */
import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  buildDatasets, csvField, exportDefaults, exportFileName, toCsv, toXlsx, type ExportOptions,
} from './export';
import { buildXlsx, colName, crc32, safeText, sheetName } from './xlsx';
import type { AccountantPack } from './model';

const pack = (over: Partial<AccountantPack> = {}): AccountantPack => ({
  notice: 'Not a fiscal document.', venue_name: 'Zelena Bašta', currency: 'BAM', jurisdiction: 'ba-fbih', from: '2026-12-01', to: '2026-12-02', generated_at: '2026-12-03T08:00:00Z',
  daily: [
    { day: '2026-12-01', orders: 12, checks: 9, gross_minor: 123450, discounts_minor: 2500, net_sales_minor: 120950, vat_minor: 17574, payments: { cash: 80000, pos_terminal: 40950 }, refunds_minor: 1000, tips_minor: 500, cash_tips_minor: 500, voids_minor: 700, voids_count: 1 },
    { day: '2026-12-02', orders: 3, checks: 3, gross_minor: 9990, discounts_minor: 0, net_sales_minor: 9990, vat_minor: 1451, payments: { cash: 9990 }, refunds_minor: 0, tips_minor: 0, cash_tips_minor: 0, voids_minor: 0, voids_count: 0 },
  ],
  vat: [{ day: '2026-12-01', rate_bp: 1700, gross_minor: 123450, net_minor: 105513, vat_minor: 17937 }],
  payments: [
    { at: '2026-12-01T11:15:00Z', day: '2026-12-01', kind: 'sale', method: 'cash', amount_minor: 2550, tip_minor: 150, channel: 'table', table_number: 7, orders: '047', by: 'Amra', fiscal_receipt_number: null, reason: null },
    { at: '2026-12-01T12:00:00Z', day: '2026-12-01', kind: 'refund', method: 'cash', amount_minor: 800, tip_minor: 0, channel: 'pickup', table_number: 0, orders: '051', by: 'Emir', fiscal_receipt_number: null, reason: '=HYPERLINK("x")' },
  ],
  payments_total: 2, payments_truncated: false,
  items: [
    { menu_item_id: 'a', name: 'Cappuccino', name_bs: 'Kapučino', category: 'Kafa; topla', station: 'bar', quantity: 10, gross_minor: 3000, price_rule_minor: 200, options_minor: 150, net_minor: 2950, day_price_qty: 0, deleted: false },
  ],
  sales_totals: { quantity: 10, orders: 6, gross_minor: 3000, price_rule_minor: 200, options_minor: 150, net_minor: 2950, discounts_minor: 0, net_after_discounts_minor: 2950, voided_quantity: 0 },
  exceptions: {
    from: '2026-12-01', to: '2026-12-02', currency: 'BAM', total_rows: 2, truncated: false, by_kind: [], by_person: [],
    rows: [
      { at: '2026-12-01T13:00:00Z', day: '2026-12-01', kind: 'discount', amount_minor: 250, quantity: null, reason: 'Birthday "VIP"', by: 'Amra', approved_by: 'Owner', channel: 'table', table_number: 7, order_code: '047', item: null, method: null, adjustment: 'discount_percent', value: 1000, voided: false },
      { at: '2026-12-01T12:30:00Z', day: '2026-12-01', kind: 'line_void', amount_minor: 700, quantity: 1, reason: 'Wrong dish', by: 'Emir', approved_by: null, channel: 'table', table_number: 4, order_code: '049', item: 'Burger', method: null, adjustment: null, value: null, voided: false },
    ],
  },
  ...over,
});

const BS: ExportOptions = { lang: 'bs', decimal: 'comma' };
const EN: ExportOptions = { lang: 'en', decimal: 'point' };

describe('defaults by jurisdiction', () => {
  it('is Bosnian with a decimal comma in Bosnia and Herzegovina, a comma in the region, English elsewhere', () => {
    expect(exportDefaults('ba-fbih')).toEqual({ lang: 'bs', decimal: 'comma' });
    expect(exportDefaults('ba-srp')).toEqual({ lang: 'bs', decimal: 'comma' });
    expect(exportDefaults('ba-brcko')).toEqual({ lang: 'bs', decimal: 'comma' });
    expect(exportDefaults('hr')).toEqual({ lang: 'en', decimal: 'comma' });
    expect(exportDefaults('rs')).toEqual({ lang: 'en', decimal: 'comma' });
    expect(exportDefaults('none')).toEqual({ lang: 'en', decimal: 'point' });
  });
});

describe('the tables', () => {
  it('has Bosnian column names by default, and the same numbers in English', () => {
    const bs = buildDatasets(pack(), 'bs');
    const en = buildDatasets(pack(), 'en');
    expect(bs.map((d) => d.id)).toEqual(['daily', 'vat', 'payments', 'items', 'exceptions']);
    expect(bs[0].columns.map((c) => c.header).slice(0, 6)).toEqual(['Datum', 'Broj narudžbi', 'Bruto promet', 'Popusti', 'Neto promet', 'PDV']);
    expect(en[0].columns.map((c) => c.header).slice(0, 6)).toEqual(['Date', 'Orders', 'Gross sales', 'Discounts', 'Net sales', 'VAT']);
    expect(bs[0].rows).toEqual(en[0].rows);
  });

  it('writes money as whole units (minor / 100), with the total row', () => {
    const [daily] = buildDatasets(pack(), 'bs');
    expect(daily.rows[0].slice(0, 6)).toEqual(['2026-12-01', 12, 1234.5, 25, 1209.5, 175.74]);
    expect(daily.totals?.[0]).toBe('Ukupno');
    expect(daily.totals?.[4]).toBeCloseTo(1309.4, 5);
    expect(daily.columns).toHaveLength(daily.rows[0].length);
  });

  it('lists payments with a refund as a negative, the table or Preuzimanje, and who took it', () => {
    const payments = buildDatasets(pack(), 'bs')[2];
    const [sale, refund] = payments.rows;
    expect(sale).toEqual(['2026-12-01', '12:15', 'Prodaja', 'Gotovina', 25.5, 1.5, 'Sto 7', '047', 'Amra', '', '']);
    expect(refund.slice(2, 8)).toEqual(['Povrat', 'Gotovina', -8, 0, 'Preuzimanje', '051']);
  });

  it('shows items at the menu price, the reduction as a negative, options, and net, with the dish in Bosnian when it has a name', () => {
    const [row] = buildDatasets(pack(), 'bs')[3].rows;
    expect(row).toEqual(['Kapučino', 'Kafa; topla', 'Šank', 10, 30, -2, 1.5, 29.5]);
    expect(buildDatasets(pack(), 'en')[3].rows[0][0]).toBe('Cappuccino');
  });

  it('lists exceptions oldest first with reason, who and who approved', () => {
    const rows = buildDatasets(pack(), 'bs')[4].rows;
    expect(rows.map((r) => r[2])).toEqual(['Storno stavke', 'Popust: Popust u postotku']);
    expect(rows[1].slice(3, 8)).toEqual([2.5, 'Birthday "VIP"', 'Amra', 'Owner', 'Sto 7']);
  });

  it('is empty, not broken, for a period without sales', () => {
    const empty = pack({ daily: [], vat: [], payments: [], items: [], exceptions: { ...pack().exceptions, rows: [], total_rows: 0 } });
    for (const d of buildDatasets(empty, 'bs')) { expect(d.rows).toEqual([]); expect(d.totals).toBeUndefined(); }
  });
});

describe('CSV', () => {
  it('uses a semicolon and a decimal comma for Bosnia, a comma and a point elsewhere', () => {
    const [daily] = buildDatasets(pack(), 'bs');
    const bs = toCsv(daily, BS).split('\r\n');
    expect(bs[0].startsWith('Datum;Broj narudžbi;Bruto promet')).toBe(true);
    expect(bs[1].startsWith('2026-12-01;12;1234,50;25,00;1209,50;175,74;')).toBe(true);
    const en = toCsv(buildDatasets(pack(), 'en')[0], EN).split('\r\n');
    expect(en[1].startsWith('2026-12-01,12,1234.50,25.00,1209.50,175.74,')).toBe(true);
    expect(bs.at(-1)).toBe('');
  });

  it('reads back to the same numbers', () => {
    const [daily] = buildDatasets(pack(), 'bs');
    const lines = toCsv(daily, BS).trim().split('\r\n');
    const cells = lines[1].split(';');
    expect(Number(cells[2].replace(',', '.'))).toBe(1234.5);
    expect(lines).toHaveLength(1 + daily.rows.length);
    expect(cells).toHaveLength(daily.columns.length);
  });

  it('quotes a field with the separator, a quote or a line break, and keeps a formula a text', () => {
    expect(csvField('Kafa; topla', 'text', BS)).toBe('"Kafa; topla"');
    expect(csvField('Kafa, topla', 'text', BS)).toBe('Kafa, topla');
    expect(csvField('Kafa, topla', 'text', EN)).toBe('"Kafa, topla"');
    expect(csvField('say "hi"', 'text', BS)).toBe('"say ""hi"""');
    expect(csvField('a\nb', 'text', BS)).toBe('"a\nb"');
    expect(csvField('=HYPERLINK("x")', 'text', BS)).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvField('+387 61 000 000', 'text', BS)).toBe("'+387 61 000 000");
    expect(csvField(null, 'money', BS)).toBe('');
    expect(csvField(0, 'money', BS)).toBe('0,00');
    expect(csvField(-8, 'money', BS)).toBe('-8,00');
  });
});

describe('file names', () => {
  it('names what is inside and says it is not a fiscal document', () => {
    expect(exportFileName({ from: '2026-12-01', to: '2026-12-31' }, 'workbook', 'bs', 'xlsx')).toBe('tirumi_knjigovodja_2026-12-01_2026-12-31_nije-fiskalni.xlsx');
    expect(exportFileName({ from: '2026-12-01', to: '2026-12-31' }, 'daily', 'en', 'csv')).toBe('tirumi_daily-totals_2026-12-01_2026-12-31_not-fiscal.csv');
  });
});

// ------------------------------------------------------------------------------------------------ the .xlsx

/** Reads a ZIP written "stored": the entries by name, each checked against its CRC. */
function unzip(bytes: Uint8Array): Record<string, string> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && dv.getUint32(end, true) !== 0x06054b50) end -= 1;
  expect(end).toBeGreaterThanOrEqual(0);
  const count = dv.getUint16(end + 10, true);
  let at = dv.getUint32(end + 16, true);
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i += 1) {
    expect(dv.getUint32(at, true)).toBe(0x02014b50);
    const method = dv.getUint16(at + 10, true);
    const crc = dv.getUint32(at + 16, true);
    const size = dv.getUint32(at + 24, true);
    const nameLen = dv.getUint16(at + 28, true);
    const local = dv.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    expect(dv.getUint32(local, true)).toBe(0x04034b50);
    const dataAt = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    let data = bytes.subarray(dataAt, dataAt + size);
    if (method === 8) data = new Uint8Array(inflateRawSync(data));
    expect(crc32(data)).toBe(crc);
    out[name] = new TextDecoder().decode(data);
    at += 46 + nameLen;
  }
  return out;
}

/** A well-formedness check good enough for what the writer produces: tags nest and close, attributes are quoted. */
function assertWellFormed(xml: string) {
  const stack: string[] = [];
  const body = xml.replace(/<\?xml[^>]*\?>/, '');
  for (const m of body.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>/g)) {
    if (m[4]) continue;
    if (m[1]) expect(stack.pop()).toBe(m[2]); else stack.push(m[2]);
  }
  expect(stack).toEqual([]);
  expect(body.replace(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>/g, '').replace(/&(amp|lt|gt|quot|apos);/g, '')).not.toMatch(/[<>&]/);
}

describe('the .xlsx workbook', () => {
  const files = unzip(toXlsx(pack(), BS, new Date('2026-12-03T09:00:00Z')));

  it('is a ZIP with the parts a spreadsheet needs, and every XML part is well formed', () => {
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml',
      'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/sheet3.xml', 'xl/worksheets/sheet4.xml', 'xl/worksheets/sheet5.xml', 'xl/worksheets/sheet6.xml',
    ]);
    for (const xml of Object.values(files)) assertWellFormed(xml);
  });

  it('names the sheets in Bosnian: Info first, then one for each table', () => {
    const names = [...files['xl/workbook.xml'].matchAll(/<sheet name="([^"]*)"/g)].map((m) => m[1]);
    expect(names).toEqual(['Info', 'Dnevni promet', 'PDV po stopama', 'Plaćanja', 'Artikli', 'Storno, povrati i popusti']);
  });

  it('writes money as numbers a sum works on, not as text with a comma', () => {
    const daily = files['xl/worksheets/sheet2.xml'];
    expect(daily).toContain('<c r="C2" s="2"><v>1234.5</v></c>');
    expect(daily).toContain('<c r="B2" s="3"><v>12</v></c>');
    expect(daily).not.toMatch(/<v>[^<]*,[^<]*<\/v>/);
    expect(daily).toContain('<pane ySplit="1"'); // the header stays in view
  });

  it('carries the not-fiscal line on its first sheet and under every table, and keeps a formula a text', () => {
    expect(files['xl/worksheets/sheet1.xml']).toContain('Ovo nije fiskalni dokument');
    for (let i = 2; i <= 6; i += 1) expect(files[`xl/worksheets/sheet${i}.xml`]).toContain('Ovo nije fiskalni dokument');
    expect(files['xl/worksheets/sheet4.xml']).toContain('>\'=HYPERLINK(');
    const en = unzip(toXlsx(pack(), EN, new Date('2026-12-03T09:00:00Z')));
    expect(en['xl/worksheets/sheet1.xml']).toContain('This is not a fiscal document');
  });

  it('escapes what XML cannot hold and keeps č, ć, š, ž, đ', () => {
    const file = unzip(buildXlsx([{ name: 'A/B:C', columns: [{ header: 'Naziv', kind: 'text' }], rows: [['Čaj & <ćevapi> "đuveč" \u0001'], ['Žuta šljiva']] }]));
    assertWellFormed(file['xl/worksheets/sheet1.xml']);
    expect(file['xl/worksheets/sheet1.xml']).toContain('Čaj &amp; &lt;ćevapi&gt; &quot;đuveč&quot; ');
    expect(file['xl/worksheets/sheet1.xml']).toContain('Žuta šljiva');
    expect(file['xl/workbook.xml']).toContain('name="A B C"');
  });
});

describe('xlsx helpers', () => {
  it('names columns like a spreadsheet', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(colName)).toEqual(['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA']);
  });

  it('keeps sheet names within Excel\'s rules and unique', () => {
    expect(sheetName('Storno, povrati i popusti i još mnogo drugih stvari')).toHaveLength(31);
    expect(sheetName('a/b*c?')).toBe('a b c');
    expect(sheetName('', [])).toBe('Sheet');
    expect(sheetName('Info', ['info'])).toBe('Info 2');
  });

  it('has the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('keeps text that could run as a formula a text', () => {
    for (const s of ['=1+1', '+1', '-1', '@SUM(A1)']) expect(safeText(s)).toBe(`'${s}`);
    expect(safeText('Burger')).toBe('Burger');
  });
});
