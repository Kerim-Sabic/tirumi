// @vitest-environment node
/**
 * The readers: an RSS-style till export (Bosnian headers, decimal commas) as CSV and as .xlsx, a messy
 * CSV, a Bosnian text menu with "8,50 KM", and a PDF with a text layer in the shapes real exporters make.
 * Files are built in memory (fixtures.ts); nothing here touches the network.
 */
import { describe, expect, it } from 'vitest';
import { csvBytes, makePdf, makeXlsx } from './fixtures';
import { classify, readBytes, type ReadOutcome } from './read';
import { parseCsv, detectDelimiter, decodeText } from './csv';
import { parseText, splitPrice } from './text';
import { readEntry, listZip } from './zip';
import { makeZip } from './fixtures';

const RSS_CSV = [
  'Šifra;Naziv artikla;JM;PDV;MPC;Grupa',
  '1001;Espresso;kom;PDV17;2,00;Kafe',
  '1002;Cappuccino;kom;PDV17;2,50;Kafe',
  '1003;Coca Cola 0,25l;kom;PDV17;3,00;Sokovi',
  '2001;Pizza Margherita;kom;PDV17;8,50;Pizze',
  '2002;Ćevapi 10 kom;por;PDV17;9,50;Roštilj',
  '2003;Pileći file;por;PDV17;11;Roštilj',
].join('\r\n');

const summary = (o: ReadOutcome) => (o.menu?.rows ?? []).map((r) => [r.category, r.section, r.name, r.price_minor, r.station] as const);

describe('an RSS-style till export', () => {
  const expected = [
    ['Piće', 'Kafe', 'Espresso', 200, 'bar'],
    ['Piće', 'Kafe', 'Cappuccino', 250, 'bar'],
    ['Piće', 'Sokovi', 'Coca Cola 0,25l', 300, 'bar'],
    ['Hrana', 'Pizze', 'Pizza Margherita', 850, 'kitchen'],
    ['Hrana', 'Roštilj', 'Ćevapi 10 kom', 950, 'kitchen'],
    ['Hrana', 'Roštilj', 'Pileći file', 1100, 'kitchen'],
  ];

  it('reads a semicolon CSV with decimal commas and Bosnian headers', async () => {
    const out = await readBytes('artikli.csv', 'text/csv', csvBytes(RSS_CSV));
    expect(out.problem).toBeUndefined();
    expect(summary(out)).toEqual(expected);
    expect(out.menu?.language).toBe('bs');
  });

  it('reads the same file saved in Windows-1250, with a byte order mark, or as a tab-separated .txt', async () => {
    expect(summary(await readBytes('artikli.csv', 'text/csv', csvBytes(RSS_CSV, 'windows-1250')))).toEqual(expected);
    expect(summary(await readBytes('artikli.csv', 'text/csv', csvBytes(RSS_CSV, 'utf-8-bom')))).toEqual(expected);
    expect(summary(await readBytes('artikli.txt', 'text/plain', csvBytes(RSS_CSV.replace(/;/g, '\t'))))).toEqual(expected);
  });

  it('reads the same list as an .xlsx, with prices as numbers and as text', async () => {
    const book = makeXlsx([{
      name: 'Artikli',
      rows: [
        ['Šifra', 'Naziv artikla', 'JM', 'PDV', 'MPC', 'Grupa'],
        [1001, 'Espresso', 'kom', 'PDV17', 2, 'Kafe'],
        [1002, 'Cappuccino', 'kom', 'PDV17', 2.5, 'Kafe'],
        [1003, 'Coca Cola 0,25l', 'kom', 'PDV17', '3,00', 'Sokovi'],
        [2001, 'Pizza Margherita', 'kom', 'PDV17', 8.5, 'Pizze'],
        [2002, { inline: 'Ćevapi 10 kom' }, 'por', 'PDV17', '9,50 KM', 'Roštilj'],
        [2003, 'Pileći file', 'por', 'PDV17', 11, 'Roštilj'],
      ],
    }]);
    const out = await readBytes('artikli.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', book);
    expect(out.problem).toBeUndefined();
    expect(summary(out)).toEqual(expected);
    expect(out.menu?.currency).toBe('KM');
  });

  it('does not import the till’s codes or VAT groups, and says so', async () => {
    const out = await readBytes('artikli.csv', 'text/csv', csvBytes(RSS_CSV));
    expect(out.menu?.notes.join(' ')).toMatch(/VAT/);
    expect(out.menu?.notes.join(' ')).toMatch(/Codes/);
  });

  it('leaves out an item marked not active, and says so', async () => {
    const csv = 'Naziv;Cijena;Grupa;Aktivan\nEspresso;2,00;Kafe;da\nStari sok;3,00;Sokovi;ne';
    const out = await readBytes('a.csv', 'text/csv', csvBytes(csv));
    const rows = out.menu!.rows;
    expect(rows.map((r) => [r.name, r.include])).toEqual([['Espresso', true], ['Stari sok', false]]);
    expect(out.menu!.notes.join(' ')).toMatch(/not active/);
  });
});

describe('a messy CSV', () => {
  const csv = [
    'Cjenovnik - Caffe Luna',
    '',
    'Artikal,Cijena (KM),Kategorija,Opis',
    'Kafa s mlijekom,"2,50",Topli napici,',
    '"Palačinke, sa nutellom","6,50",Deserti,"dvije palačinke, šlag"',
    'Svježe cijeđeni sok,3.5 KM,Sokovi,',
    'Roštilj tanjir,"1.250,00",Glavna jela,',
    ',,,',
    'Bez cijene,,Glavna jela,',
    'Čaj,po dogovoru,Topli napici,',
  ].join('\n');

  it('finds the header below a title, handles quotes, commas and thousands, and flags what it cannot read', async () => {
    const out = await readBytes('cjenovnik.csv', 'text/csv', csvBytes(csv));
    expect(out.problem).toBeUndefined();
    const rows = out.menu!.rows;
    expect(rows.map((r) => [r.name, r.price_minor])).toEqual([
      ['Kafa s mlijekom', 250], ['Palačinke, sa nutellom', 650], ['Svježe cijeđeni sok', 350], ['Roštilj tanjir', 125000], ['Bez cijene', null], ['Čaj', null],
    ]);
    expect(rows[1].description).toBe('dvije palačinke, šlag');
    expect(rows[1].section).toBe('Deserti');
    // A price that is missing or not a number is kept, with a low confidence and a reason, not dropped or guessed.
    expect(rows[4]).toMatchObject({ price_minor: null, include: true });
    expect(rows[4].confidence).toBeLessThan(0.5);
    expect(rows[4].note).toMatch(/No price/);
    expect(rows[5].price_text).toBe('po dogovoru');
    expect(rows[5].note).toMatch(/could not be read/);
  });

  it('detects the delimiter and handles escaped quotes', () => {
    expect(detectDelimiter('a;b;c\n1;2,5;3')).toBe(';');
    expect(detectDelimiter('a,b,c\n1,2,3')).toBe(',');
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    expect(parseCsv('a,"he said ""hi""",c\n1,2,3')).toEqual([['a', 'he said "hi"', 'c'], ['1', '2', '3']]);
    expect(decodeText(csvBytes('č', 'windows-1250')).text).toBe('č');
  });

  it('suggests allergens from the name but never marks one as the file’s own word', async () => {
    const out = await readBytes('a.csv', 'text/csv', csvBytes('Naziv;Cijena\nPizza sa sirom;8,50\nSalata;4,00'));
    const pizza = out.menu!.rows[0];
    expect(pizza.allergens).toEqual([]);
    expect(pizza.suggested_allergens).toEqual(expect.arrayContaining(['gluten', 'dairy']));
  });

  it('keeps an allergen column’s words as the file’s own', async () => {
    const out = await readBytes('a.csv', 'text/csv', csvBytes('Naziv;Cijena;Alergeni\nPalačinke;5,00;gluten, mlijeko, jaja'));
    expect(out.menu!.rows[0].allergens).toEqual(expect.arrayContaining(['gluten', 'dairy', 'eggs']));
  });
});

describe('a spreadsheet with several sheets', () => {
  it('uses a sheet’s name as its section, skips hidden and empty sheets', async () => {
    const book = makeXlsx([
      { name: 'Piće', rows: [['Naziv', 'Cijena'], ['Espresso', 2], ['Voda 0,33', 1.5]] },
      { name: 'Hrana', rows: [['Naziv', 'Cijena'], ['Burek sa sirom', 4]] },
      { name: 'Skriveno', rows: [['Naziv', 'Cijena'], ['Tajna', 1]], hidden: true },
      { name: 'Bilješke', rows: [['Zovi dobavljača'], ['u petak']] },
    ]);
    const out = await readBytes('m.xlsx', '', book);
    expect(out.menu!.rows.map((r) => [r.category, r.section, r.name, r.price_minor])).toEqual([
      ['Piće', 'Piće', 'Espresso', 200], ['Piće', 'Piće', 'Voda 0,33', 150], ['Hrana', 'Hrana', 'Burek sa sirom', 400],
    ]);
    expect(out.menu!.notes.join(' ')).toMatch(/hidden sheet/);
    expect(out.menu!.notes.join(' ')).toMatch(/Bilješke/);
  });

  it('treats a row with only a name as the heading of what follows', async () => {
    const book = makeXlsx([{ name: 'List1', rows: [['Naziv', 'Cijena'], ['PIZZE', null], ['Margherita', 8.5], ['Capricciosa', 10], ['KAFE', null], ['Espresso', 2]] }]);
    const out = await readBytes('m.xlsx', '', book);
    expect(summary(out)).toEqual([
      ['Food', 'PIZZE', 'Margherita', 850, 'kitchen'], ['Food', 'PIZZE', 'Capricciosa', 1000, 'kitchen'], ['Drinks', 'KAFE', 'Espresso', 200, 'bar'],
    ]);
  });

  it('finds the name and price columns when there is no header', async () => {
    const out = await readBytes('a.csv', 'text/csv', csvBytes('Espresso;2,00\nCappuccino;2,50\nSok od narandže;3,00\nVoda;1,50'));
    expect(out.menu!.rows.map((r) => [r.name, r.price_minor])).toEqual([['Espresso', 200], ['Cappuccino', 250], ['Sok od narandže', 300], ['Voda', 150]]);
  });
});

describe('a Bosnian text menu', () => {
  const text = [
    'JELOVNIK',
    '',
    'PREDJELA',
    'Pršut i sir ........ 12,00 KM',
    'domaći pršut, livanjski sir, masline',
    'Čorba dana  3,50 KM',
    '',
    'PIZZE',
    'Margherita (paradajz, mocarela)   8,50 KM',
    'Capricciosa - 10,00 KM',
    'paradajz, šunka, pečurke, mocarela',
    'Pizza 32 cm   12,-',
    '',
    'Radno vrijeme: 08-23h',
    'Tel. 033 123 456',
    '',
    'PIĆE',
    'Espresso 2,00 KM',
    'Coca-Cola 0,25l 3,00 KM',
    'Sarajevsko pivo 0,5l',
    '3,50',
    'Pivo 3,50 KM  Sok 2,50 KM',
  ].join('\n');

  it('reads headings, dot leaders, "8,50 KM", descriptions on the next line, ",-" and a price on its own line', () => {
    const menu = parseText(text)!;
    expect(menu.rows.map((r) => [r.category, r.section, r.name, r.price_minor])).toEqual([
      ['Hrana', 'Predjela', 'Pršut i sir', 1200],
      ['Hrana', 'Predjela', 'Čorba dana', 350],
      ['Hrana', 'Pizze', 'Margherita (paradajz, mocarela)', 850],
      ['Hrana', 'Pizze', 'Capricciosa', 1000],
      ['Hrana', 'Pizze', 'Pizza 32 cm', 1200],
      ['Piće', 'Piće', 'Espresso', 200],
      ['Piće', 'Piće', 'Coca-Cola 0,25l', 300],
      ['Piće', 'Piće', 'Sarajevsko pivo 0,5l', 350],
      ['Piće', 'Piće', 'Pivo', 350],
      ['Piće', 'Piće', 'Sok', 250],
    ]);
    expect(menu.rows[0].description).toBe('domaći pršut, livanjski sir, masline');
    expect(menu.rows[3].description).toBe('paradajz, šunka, pečurke, mocarela');
    expect(menu.currency).toBe('KM');
    expect(menu.language).toBe('bs');
    // Opening hours and a phone number are not dishes, and the owner is told they were left out.
    expect(menu.rows.some((r) => /Tel|Radno/.test(r.name))).toBe(false);
    expect(menu.notes.join(' ')).toMatch(/left out/);
  });

  it('is not fooled by a number in a name', () => {
    expect(splitPrice('Pizza 32')).toBeNull();
    expect(splitPrice('Pizza 32 cm  12,00 KM')).toMatchObject({ name: 'Pizza 32 cm', price: '12,00 KM' });
    expect(splitPrice('Ćevapi (10 kom) 9,50 KM')).toMatchObject({ name: 'Ćevapi (10 kom)', price: '9,50 KM' });
    expect(parseText('Ćevapi (10 kom) 9,50 KM Pljeskavica 7,00 KM')!.rows.map((r) => [r.name, r.price_minor])).toEqual([['Ćevapi (10 kom)', 950], ['Pljeskavica', 700]]);
  });

  it('puts dishes with no heading at all under Food or Drinks and says so', () => {
    const menu = parseText('Cappuccino 2,50\nBurek sa sirom 4,00')!;
    expect(menu.rows.map((r) => [r.category, r.name])).toEqual([['Piće', 'Cappuccino'], ['Hrana', 'Burek sa sirom']]);
    expect(menu.notes.join(' ')).toMatch(/No section headings/);
  });

  it('finds nothing in text with no prices', () => {
    expect(parseText('Dobrodošli u naš restoran\nRadimo svaki dan')).toBeNull();
  });
});

describe('a PDF with a text layer', () => {
  const lines = ['Kafić Zelena Bašta', 'PREDJELA', 'Pršut i sir 12,00 KM', 'domaći pršut, livanjski sir', 'Čorba dana 3,50 KM', 'PIĆE', 'Espresso 2,00 KM', 'Coca-Cola 0,25l 3,00 KM'];
  const expected = [['Hrana', 'Predjela', 'Pršut i sir', 1200], ['Hrana', 'Predjela', 'Čorba dana', 350], ['Piće', 'Piće', 'Espresso', 200], ['Piće', 'Piće', 'Coca-Cola 0,25l', 300]];
  const shapes: [string, Parameters<typeof makePdf>[0]][] = [
    ['plain font, plain streams', { pages: [lines.map((l) => l.replace(/[ČčĆćŠšŽžĐđ]/g, (c) => ({ Č: 'C', č: 'c', Ć: 'C', ć: 'c', Š: 'S', š: 's', Ž: 'Z', ž: 'z', Đ: 'D', đ: 'd' } as Record<string, string>)[c]))] }],
    ['composite font with a ToUnicode map', { pages: [lines], composite: true }],
    ['compressed streams', { pages: [lines], composite: true, flate: true }],
    ['objects in an object stream', { pages: [lines], composite: true, flate: true, objstm: true }],
    ['a page flipped the way browsers write it', { pages: [lines], composite: true, flate: true, flipped: true }],
  ];

  it.each(shapes)('reads %s', async (_name, spec) => {
    const out = await readBytes('jelovnik.pdf', 'application/pdf', makePdf(spec));
    expect(out.problem).toBeUndefined();
    const got = out.menu!.rows.map((r) => [r.category, r.section, r.name, r.price_minor] as const);
    if (spec.composite) expect(got).toEqual(expected);
    else expect(got.map((g) => g[3])).toEqual([1200, 350, 200, 300]);
    expect(out.menu!.rows[0].source?.page).toBe(1);
  });

  it('reads two pages, and a word and its price far apart on the line stay one dish', async () => {
    const out = await readBytes('m.pdf', 'application/pdf', makePdf({
      composite: true, flate: true,
      pages: [
        [[[50, 'Pizza Margherita'], [450, '8,50 KM']], [[50, 'Pizza Capricciosa'], [450, '10,00 KM']]],
        [[[50, 'Espresso'], [450, '2,00 KM']]],
      ],
    }));
    expect(out.menu!.rows.map((r) => [r.name, r.price_minor, r.source?.page])).toEqual([['Pizza Margherita', 850, 1], ['Pizza Capricciosa', 1000, 1], ['Espresso', 200, 2]]);
  });

  it('says a scanned PDF has no text, and points to the photo reader', async () => {
    const out = await readBytes('scan.pdf', 'application/pdf', makePdf({ pages: [[]] }));
    expect(out.menu).toBeNull();
    expect(out.problem?.code).toBe('scan');
    expect(out.problem?.message).toMatch(/Read a photo/);
  });

  it('refuses a password-protected PDF in words', async () => {
    const bytes = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< >>\nendobj\ntrailer\n<< /Encrypt 5 0 R /Root 1 0 R >>\n%%EOF');
    const out = await readBytes('x.pdf', 'application/pdf', bytes);
    expect(out.problem?.code).toBe('encrypted');
  });
});

describe('what a file is', () => {
  it('classifies by name and type', () => {
    expect(classify({ name: 'a.XLSX' })).toBe('xlsx');
    expect(classify({ name: 'a.xls' })).toBe('xls');
    expect(classify({ name: 'a.csv' })).toBe('csv');
    expect(classify({ name: 'a.pdf' })).toBe('pdf');
    expect(classify({ name: 'IMG_1.HEIC' })).toBe('photo');
    expect(classify({ name: 'x', type: 'image/png' })).toBe('photo');
    expect(classify({ name: 'menu.docx' })).toBe('unsupported');
  });

  it('tells the owner to save an old .xls as .xlsx, but reads an .xls that is really an HTML table', async () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
    const old = await readBytes('a.xls', 'application/vnd.ms-excel', ole);
    expect(old.problem?.code).toBe('xls');
    expect(old.problem?.message).toMatch(/xlsx/);
    const html = '<table><tr><th>Naziv</th><th>Cijena</th></tr><tr><td>Espresso</td><td>2,00</td></tr><tr><td>Sok</td><td>3,00</td></tr></table>';
    const out = await readBytes('a.xls', 'application/vnd.ms-excel', new TextEncoder().encode(html));
    expect(out.menu!.rows.map((r) => [r.name, r.price_minor])).toEqual([['Espresso', 200], ['Sok', 300]]);
  });

  it('refuses a file that is too large or is not a workbook, without throwing', async () => {
    expect((await readBytes('a.csv', 'text/csv', new Uint8Array(13 * 1024 * 1024))).problem?.code).toBe('too_large');
    expect((await readBytes('a.xlsx', '', new TextEncoder().encode('not a zip'))).problem?.code).toBe('broken');
    expect((await readBytes('a.docx', '', new Uint8Array(4))).problem?.code).toBe('unsupported');
  });

  it('refuses to unpack more than it was told to (a zip bomb)', async () => {
    const zip = makeZip({ 'big.txt': 'a'.repeat(200_000) });
    const [entry] = listZip(zip);
    await expect(readEntry(zip, entry, 1000)).rejects.toThrow(/too large/);
  });
});
