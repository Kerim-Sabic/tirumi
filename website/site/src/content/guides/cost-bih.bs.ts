import type { GuidePage } from '../types';

/**
 * Vodič za kupce (indeksira se). Sve cijene su javne cijene sa stranica proizvođača i prodavača,
 * pročitane 29. 11. 2026. Ništa nije procijenjeno; računi u primjerima su samo zbir objavljenih cijena.
 */
const READ = '2026-11-29';

export const guide: GuidePage = {
  meta: {
    title: 'Koliko košta digitalni meni i naručivanje u BiH 2026',
    description:
      'Javne cijene QR menija, naručivanja sa stola, kase i fiskalnog uređaja u BiH, pročitane 29. 11. 2026.: od besplatnih paketa do 199 KM mjesečno.',
  },
  name: 'Koliko košta digitalni meni',
  cardLine: 'Tabela javnih cijena: QR meni, naručivanje sa stola, kasa, fiskalni uređaj i prihvat kartica, s datumom i linkom.',
  eyebrow: 'Vodič · cijene',
  h1: 'Koliko košta digitalni meni i naručivanje u BiH 2026',
  lede: 'Cijene u ovom vodiču su one koje proizvođači i prodavači sami objavljuju na svojim stranicama, pročitane 29. novembra 2026. Gdje cijena nije objavljena, tako i piše. Uz svaku je link, pa je možete provjeriti.',
  kind: 'buyer',
  published: '2026-11-29',
  reviewed: '2026-11-29',
  summary: [
    'Samo digitalni meni (bez naručivanja): od besplatnih paketa; plaćeni paketi iz tabele: 249 do 990 KM godišnje.',
    'Naručivanje sa stola s ekranom za kuhinju: objavljene cijene od 29 do 199 KM mjesečno, neke uz jednokratno postavljanje od 100 do 150 KM.',
    'Neki naplaćuju proviziju po narudžbi umjesto ili uz pretplatu (npr. QODY: 0,3% do 0,7% prema Uslovima).',
    'Kasa i fiskalni uređaj su poseban trošak: uređaj od 643,50 KM, fiskalizacija od 58,50 KM, godišnji tehnički pregled od 75 KM, softver kase od 15 KM + PDV mjesečno.',
    'Provjerite uvijek: je li PDV uključen, ima li naknade za postavljanje, koliko jezika ulazi u paket i kakav je ugovor.',
  ],
  sections: [
    {
      id: 'meni',
      h2: 'Samo digitalni meni (QR meni)',
      body: [
        { p: 'Gost skenira kod i čita meni na telefonu; naručuje i dalje kod konobara.' },
        {
          table: {
            caption: 'QR meni: javne cijene (pročitano 29. 11. 2026.)',
            head: ['Proizvod', 'Cijena', 'Šta uključuje', 'Napomena'],
            rows: [
              ['[QR Meni](https://qr-menu.ba/)', 'Start 290 KM godišnje + 190 KM postavljanje; Standard 590 + 290 KM; Premium 990 + 490 KM', '1, 4 ili 10 jezika menija; analitika', '„PDV uključen“; od druge godine samo licenca; bez ugovorne obaveze'],
              ['[qrcode.ba](https://qrcode.ba/)', 'Osnovni 24,90 KM mjesečno ili 249 KM godišnje; Standard 34,90 / 349 KM; Standard+ 44,90 / 449 KM', 'Online cjenovnik, QR kodovi, do 2 odnosno 5 jezika', 'PDV nije naveden; stranica prikazuje i cijene od 29,90 do 49,90 KM; provjerite koja važi'],
              ['[doXmenu](https://www.doxmenu.com/pricing)', '14,99 EUR mjesečno; 13,99 EUR uz plaćanje na 6 mjeseci; 12,99 EUR uz godišnje plaćanje (155,88 EUR)', '24 jezika, poziv konobara, uvoz menija iz fotografije ili PDF-a', 'Prvi mjesec besplatno; „PDV se može dodati“ zavisno od zemlje; oko 25,41 KM mjesečno po njihovom kursu'],
              ['[MenuForma](https://menuforma.com/)', 'Free 0 USD; Regular 9,99 USD mjesečno; Pro 49,99 USD mjesečno', 'Besplatni paket: 1 lokal, 1 jezik; plaćeni: više jezika, naručivanje, online plaćanje preko Stripea', 'Cijene u dolarima; PDV nije naveden'],
              ['[meni.ba](https://meni.ba/)', 'Besplatni paket (1 lokal, 5 menija, 10 stavki); plaćeni paketi bez objavljene cijene', 'QR meni bez aplikacije', 'Besplatno „bez kreditne kartice“'],
            ],
          },
        },
      ],
    },
    {
      id: 'narucivanje',
      h2: 'Naručivanje sa stola (meni + narudžba do kuhinje i šanka)',
      body: [
        { p: 'Gost naručuje s telefona, narudžba stiže na ekran kuhinje ili šanka i konobaru. Ovdje se cijene najviše razlikuju, i po visini i po načinu naplate.' },
        {
          table: {
            caption: 'Naručivanje sa stola: javne cijene (pročitano 29. 11. 2026.)',
            head: ['Proizvod', 'Cijena', 'Šta uključuje', 'Napomena'],
            rows: [
              ['[ByteFlow](https://byteflow.ba/)', 'Lite 29 KM mjesečno + 100 KM postavljanje; Standard 69 + 120 KM; Pro 119 + 150 KM', 'Naručivanje sa stola, poziv konobara, kuhinjski ekran; telefon konobara od Standard paketa', '30 dana besplatno; „bez provizije na narudžbe“; PDV nije naveden'],
              ['[XPay](https://xpay.ba/cijene)', 'Start 49 KM mjesečno; Business 99 KM; Premium 199 KM; svaki dodatni lokal +49 KM', 'Naručivanje, ekrani za kuhinju i šank, telefon konobara; zalihe od Business paketa', 'Probni nalog 48 sati; unos menija po želji 1,50 KM po stavci (najmanje 49 KM); porezi „kada je to primjenjivo“'],
              ['[QODY](https://qody.ba/)', 'Provizija od 0,3% do 0,7% po narudžbi prema Uslovima (početna stranica kaže od 0,5%) i mjesečna pretplata po dogovoru', 'Naručivanje i plaćanje telefonom; kuhinjski ekran u Pro paketu', 'Provizija iz Uslova korištenja ([Uslovi](https://qody.ba/uvjeti-koristenja/))'],
              ['[Hermes QR](https://hermesqr.com/)', '„Sada je besplatno“; cijena nakon testne faze', 'Naručivanje sa stola, obavijest osoblju, zahtjev za plaćanje', 'Najava: dva mjeseca besplatno i niža cijena prve godine; bez ugovora'],
              ['[Order Buddy](https://orderbuddy.app/)', 'Nije objavljena', 'Aplikacija za konobare, ekrani za šank i kuhinju (naručuje konobar, ne gost)', 'Besplatna prezentacija'],
              ['tirumi', 'Nije objavljena; dogovor nakon demonstracije', 'Naručivanje sa stola, ekrani za kuhinju i šank, aplikacija za konobare, analitika, rezervacije, web stranica', 'Online plaćanje nije uključeno; nije kasa'],
            ],
          },
        },
      ],
    },
    {
      id: 'kasa',
      h2: 'Kasa, fiskalni uređaj i prihvat kartica',
      body: [
        { p: 'Ni jedan od proizvoda iznad ne zamjenjuje kasu s fiskalnim uređajem: svaka prodaja u FBiH i danas ide kroz certificirani fiskalni uređaj. Ovo su odvojeni troškovi.' },
        {
          table: {
            caption: 'Kasa i fiskalizacija u FBiH: javne cijene (pročitano 29. 11. 2026.)',
            head: ['Stavka', 'Cijena', 'Izvor'],
            rows: [
              ['Fiskalna kasa Tring ONE C', '643,50 KM s PDV-om (preporučena cijena od 1. 2. 2026.)', '[kase.ba](https://kase.ba/Proizvodi)'],
              ['Fiskalni štampač Tring FP1 C (za rad uz računar)', '713,70 KM; s 3G/4G modemom 795,60 KM (PDV nije naveden)', '[kase.ba](https://kase.ba/Proizvodi)'],
              ['Inicijalna fiskalizacija uređaja', '58,50 KM s PDV-om (Electronic World) do 100 KM bez PDV-a (BTS); 80 KM s PDV-om (ITfiscal)', '[fiskalna.ba](https://fiskalna.ba/usluge), [bts.co.ba](https://bts.co.ba/cjenovnik-usluga/), [fiskaliziraj.me](https://fiskaliziraj.me/cijene-servisa)'],
              ['Godišnji tehnički pregled (obavezan)', '75 KM bez PDV-a u servisu (BTS); 81,90 KM u servisu i 117 KM na terenu s PDV-om (Electronic World)', '[bts.co.ba](https://bts.co.ba/cjenovnik-usluga/), [fiskalna.ba](https://fiskalna.ba/usluge)'],
              ['Softver kase', 'ITfiscal POS.sys Touch od 15 KM + PDV mjesečno; MS Team POS CAFFE 50 KM + PDV mjesečno; Konty 50, 60 ili 100 KM mjesečno bez PDV-a', '[fiskaliziraj.me](https://fiskaliziraj.me/uredjaji), [msteam.ba](https://msteam.ba/prodavnica/softver-za-ugostiteljstvo-pos-caffe/), [konty.com](https://konty.com/ba/pricing)'],
              ['Remaris (Monri) u BiH', 'Na upit („personalizirana ponuda“)', '[monri.ba](https://monri.ba/proizvodi/remaris/)'],
              ['Online prihvat kartica (Monri)', 'Paketi Launch 59 KM, Boost 69 KM, Advance 119 KM (PDV nije naveden); iznad 11.800, 13.800 odnosno 23.800 KM mjesečnog prometa 0,50% po transakciji; provizija banke posebno', '[monri.ba](https://monri.ba/proizvodi/online-placanja/)'],
            ],
            note: 'Cijene uređaja i usluga mijenjaju se; Tring je cijene mijenjao 1. 2. 2025. i 1. 2. 2026. ([kase.ba, vijesti](https://kase.ba/Vijesti)).',
          },
        },
      ],
    },
    {
      id: 'racunanje',
      h2: 'Kako izračunati šta vas stvarno košta',
      body: [
        {
          steps: [
            'Saberite prvu godinu: postavljanje plus 12 mjesečnih ili jedna godišnja pretplata. Primjer iz objavljenih cijena: QR Meni Start prve godine 290 + 190 = 480 KM, a ByteFlow Lite 100 + 12 × 29 = 448 KM (PDV prema uslovima prodavača).',
            'Provjerite je li PDV uključen. Kod nekih piše „PDV uključen“, kod drugih nije navedeno ili se dodaje.',
            'Kod provizije izračunajte na svom prometu. Primjer s 0,5%, sredinom raspona od 0,3% do 0,7% iz Uslova QODY-ja: na 10.000 KM narudžbi mjesečno je to 50 KM, na 30.000 KM je 150 KM.',
            'Pogledajte koliko jezika ulazi u paket: kod nekih je samo jedan ili dva u osnovnom paketu.',
            'Pitajte šta se dešava s podacima i menijem ako otkažete, i postoji li minimalno trajanje ugovora.',
            'Dodajte opremu ako je trebate: tablet za kuhinju ili šank, po želji mrežni štampač narudžbi.',
          ],
        },
      ],
    },
    {
      id: 'sta-dobijate',
      h2: 'Šta dobijate za taj novac',
      body: [
        { p: 'Isti iznos može kupiti vrlo različite stvari. Prije poređenja cijena, odlučite šta vam treba:' },
        {
          list: [
            'Samo meni na telefonu (za turiste, za alergene): najjeftinije, i postoje besplatni paketi.',
            'Narudžba koja sama stiže do kuhinje i šanka: skuplje, ali štedi hodanje konobara.',
            'Plaćanje s telefona gosta: nude ga samo neki, a račun i dalje izdaje vaš fiskalni uređaj (više u vodiču [Može li gost platiti mobitelom](/bs/vodici/moze-li-gost-platiti-mobitelom-u-fbih/)).',
            'Kasa s fiskalnim uređajem: obavezna je u svakom slučaju i nijedna od aplikacija za meni je ne zamjenjuje.',
          ],
        },
        { p: 'Kako izabrati između aplikacija, po kriterijima, piše u vodiču [Aplikacije za naručivanje u BiH 2026: poređenje po osam kriterija](/bs/vodici/najbolje-aplikacije-za-narucivanje-bih-2026/).' },
      ],
    },
  ],
  faqTitle: 'Kratki odgovori o cijenama',
  faq: [
    { q: 'Koliko košta QR meni za kafić u BiH?', a: 'Prema javnim cjenovnicima od 29. novembra 2026., od besplatnih paketa; plaćeni paketi iz tabele koštaju 249 do 990 KM godišnje, ponekad uz naknadu za postavljanje.' },
    { q: 'Koliko košta naručivanje sa stola u BiH?', a: 'Objavljene cijene su od 29 do 199 KM mjesečno, neke uz postavljanje od 100 do 150 KM, a QODY naplaćuje proviziju od 0,3% do 0,7% po narudžbi prema svojim Uslovima.' },
    { q: 'Postoji li besplatan digitalni meni?', a: 'Da. Na dan 29. novembra 2026. besplatne pakete imaju MenuForma i meni.ba, a Hermes QR je besplatan tokom testne faze.' },
    { q: 'Koliko košta fiskalni uređaj u FBiH?', a: 'Tringova preporučena cijena za fiskalnu kasu ONE C je 643,50 KM s PDV-om, a za fiskalni štampač FP1 C 713,70 KM (PDV nije naveden), uz fiskalizaciju i godišnji tehnički pregled.' },
    { q: 'Koliko košta tirumi?', a: 'tirumi još nema javni cjenovnik; cijena se dogovara nakon demonstracije.' },
  ],
  sources: [
    { title: 'QR Meni', url: 'https://qr-menu.ba/', publisher: 'HA DEV', read: READ },
    { title: 'qrcode.ba', url: 'https://qrcode.ba/', publisher: 'TehnoKlik', read: READ },
    { title: 'doXmenu, cijene', url: 'https://www.doxmenu.com/pricing', publisher: 'doXmenu', read: READ },
    { title: 'MenuForma', url: 'https://menuforma.com/', publisher: 'Startime Technology Co., Limited', date: 'ažurirano 24. 10. 2026.', read: READ },
    { title: 'meni.ba', url: 'https://meni.ba/', read: READ },
    { title: 'ByteFlow', url: 'https://byteflow.ba/', publisher: 'ByteFlow', read: READ },
    { title: 'XPay, cijene', url: 'https://xpay.ba/cijene', publisher: 'NoLimitDevelopments FZ-LLC', read: READ },
    { title: 'QODY i Uslovi korištenja', url: 'https://qody.ba/uvjeti-koristenja/', publisher: 'SnowIT d.o.o.', date: '30. 6. 2026.', read: READ },
    { title: 'Hermes QR', url: 'https://hermesqr.com/', read: READ },
    { title: 'Order Buddy', url: 'https://orderbuddy.app/', publisher: '2kLABS', read: READ },
    { title: 'Tring, proizvodi i cijene', url: 'https://kase.ba/Proizvodi', publisher: 'Tring d.o.o.', read: READ },
    { title: 'Nove cijene uređaja, 2026. godina', url: 'https://kase.ba/Vijesti/Prikaz/10126-Nove-cijene-uredjaja-2026-godina', publisher: 'Tring d.o.o.', date: '26. 1. 2026.', read: READ },
    { title: 'Usluge i cijene servisa', url: 'https://fiskalna.ba/usluge', publisher: 'Electronic World d.o.o.', read: READ },
    { title: 'Cjenovnik usluga', url: 'https://bts.co.ba/cjenovnik-usluga/', publisher: 'BTS', date: 'važi od 1. 10. 2024.', read: READ },
    { title: 'Cijene servisa i uređaji', url: 'https://fiskaliziraj.me/cijene-servisa', publisher: 'ITfiscal', date: '12. 10. 2026.', read: READ },
    { title: 'POS CAFFE', url: 'https://msteam.ba/prodavnica/softver-za-ugostiteljstvo-pos-caffe/', publisher: 'MS Team d.o.o.', read: READ },
    { title: 'Konty, cijene za BiH', url: 'https://konty.com/ba/pricing', publisher: 'Konty', read: READ },
    { title: 'Remaris u BiH', url: 'https://monri.ba/proizvodi/remaris/', publisher: 'Monri', read: READ },
    { title: 'Online plaćanja', url: 'https://monri.ba/proizvodi/online-placanja/', publisher: 'Monri', read: READ },
  ],
};
