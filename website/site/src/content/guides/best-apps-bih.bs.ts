import type { GuidePage } from '../types';

/**
 * Vodič za kupce (indeksira se). Kriteriji su navedeni; tirumi je uključen i ocijenjen istim kriterijima;
 * za svakog konkurenta piše gdje je jak. Podaci: stranice proizvođača, pročitane 29. 11. 2026.
 */
const READ = '2026-11-29';

export const guide: GuidePage = {
  meta: {
    title: 'Aplikacije za naručivanje u BiH 2026: poređenje po osam kriterija',
    description:
      'Aplikacije za QR meni i naručivanje u kafiću i restoranu u BiH, poređene po osam kriterija: šta koja radi, cijena, gdje je koja jača. Podaci od 29. 11. 2026.',
  },
  name: 'Aplikacije za naručivanje',
  cardLine: 'Osam kriterija, deset proizvoda, i za svaki gdje je jak. Uključujući tirumi.',
  eyebrow: 'Vodič · izbor',
  h1: 'Aplikacije za naručivanje u BiH 2026: poređenje po osam kriterija',
  lede: 'Koja aplikacija vam odgovara zavisi od toga šta vam treba: čitljiv meni za turiste, narudžba koja sama stiže u kuhinju, plaćanje s telefona ili kasa. Ovaj vodič navodi kriterije, a za svaki proizvod piše šta radi i gdje je jači od drugih, prema njegovoj vlastitoj stranici. tirumi pravimo mi, i zato je ocijenjen istim kriterijima kao i ostali.',
  kind: 'buyer',
  published: '2026-11-29',
  reviewed: '2026-11-29',
  summary: [
    'Za plaćanje s telefona gosta: QODY (kartica i mobilni novčanici, prema stranici).',
    'Najniža cijena naručivanja sa stola objavljena 29. 11. 2026.: ByteFlow Lite, 29 KM mjesečno uz 100 KM postavljanja (PDV nije naveden).',
    'Za najviše jezika menija: doXmenu (24) i MenuForma (70+ uz automatski prevod).',
    'Za besplatan početak: MenuForma Free, meni.ba i Hermes QR (besplatan tokom testne faze).',
    'Za konobare koji kucaju narudžbe na telefonu, uz fiskalnu kasu: Order Buddy.',
    'Za ekrane za kuhinju, šank i konobare uz rezervacije i web stranicu lokala: tirumi (bez online plaćanja i bez veze s kasom danas).',
  ],
  sections: [
    {
      id: 'kriteriji',
      h2: 'Kriteriji',
      body: [
        {
          steps: [
            'Naručivanje sa stola: može li gost poslati narudžbu, ili samo čita meni?',
            'Ekran za kuhinju i šank: stiže li narudžba sama na pravo mjesto?',
            'Konobari: imaju li svoj ekran ili aplikaciju, vide li ko ih zove?',
            'Plaćanje: može li gost platiti s telefona, ili konobar donosi terminal?',
            'Jezici menija za goste.',
            'Javna cijena: može li se cijena vidjeti bez razgovora s prodajom?',
            'Firma i podrška u BiH.',
            'Kasa i fiskalni račun: šta proizvod kaže o vezi s kasom. U FBiH svaka prodaja i dalje ide kroz certificirani fiskalni uređaj.',
          ],
        },
        { note: 'Svi podaci o drugim proizvodima su s njihovih stranica, pročitani 29. novembra 2026., i mogu se promijeniti. Gdje stranica nešto ne navodi, tako i piše; to ne znači da proizvod to nema.' },
      ],
    },
    {
      id: 'tabela',
      h2: 'Pregled u jednoj tabeli',
      body: [
        {
          table: {
            caption: 'Aplikacije za naručivanje i QR meni u BiH (pročitano 29. 11. 2026.)',
            head: ['Proizvod', 'Gost naručuje', 'Kuhinja / šank', 'Konobari', 'Gost plaća telefonom', 'Jezici', 'Javna cijena'],
            rows: [
              ['[QODY](https://qody.ba/)', 'Da', 'Kuhinjski ekran (Pro)', 'Nije navedeno', 'Da', '4 (bs, hr, sr, en)', 'Ne: provizija 0,3% do 0,7% (Uslovi) + pretplata'],
              ['[XPay](https://xpay.ba/)', 'Da', 'Da', 'Da, telefon konobara', 'Ne još u BiH', '2 do svih, po paketu', 'Od 49 KM mjesečno'],
              ['[ByteFlow](https://byteflow.ba/)', 'Da', 'Da', 'Od Standard paketa', 'Ne, terminal', 'bs, en', 'Od 29 KM + 100 KM postavljanje'],
              ['[Hermes QR](https://hermesqr.com/)', 'Da', 'Narudžbe na uređaju osoblja', 'Nije navedeno', 'Ne, zahtjev za plaćanje', 'Nije navedeno', 'Besplatno u testnoj fazi'],
              ['[doXmenu](https://www.doxmenu.com/qr-menu/bosnia-herzegovina/)', 'Kad lokal uključi', 'Nije navedeno', 'Poziv konobara', 'Nije na pročitanim stranicama', '24', '12,99 do 14,99 EUR mjesečno'],
              ['[MenuForma](https://menuforma.com/)', 'Da', 'Obavijesti o narudžbi', 'Timski nalozi', 'Stripe, u 43 zemlje', '70+ (automatski prevod)', '0 do 49,99 USD mjesečno'],
              ['[meni.ba](https://meni.ba/)', '„Sistem naručivanja“', 'Obavijesti e-mailom i sl.', 'Nije navedeno', 'PayPal, Stripe', 'Nije navedeno', 'Besplatan paket; ostali nisu objavljeni'],
              ['[Order Buddy](https://orderbuddy.app/)', 'Ne, naručuje konobar', 'Da', 'Da, aplikacija', 'Ne', 'Nije navedeno', 'Nije objavljena'],
              ['[QR Meni](https://qr-menu.ba/)', 'Ne, samo meni', 'Ne', 'Ne', 'Ne', '1 do 10', 'Od 290 KM godišnje + 190 KM'],
              ['tirumi', 'Da', 'Da, po mjestu pripreme', 'Da, aplikacija i ekran za salu', 'Ne, nije uključeno', 'bs, en, ar', 'Ne, nakon demonstracije'],
            ],
          },
        },
      ],
    },
    {
      id: 'proizvodi',
      h2: 'Proizvod po proizvod: gdje je koji jak',
      body: [
        { p: '[QODY](https://qody.ba/) (SnowIT d.o.o., Sarajevo). Platforma za naručivanje i plaćanje: gost naruči i plati karticom ili mobilnim novčanikom, ili plati konobaru. Jak je u plaćanju s telefona i u meniju na četiri jezika, uključujući hrvatski i srpski. Cijena nije javna: provizija od 0,3% do 0,7% prema Uslovima (početna stranica kaže od 0,5%), uz mjesečnu pretplatu po dogovoru.' },
        { p: '[XPay](https://xpay.ba/) (NoLimitDevelopments FZ-LLC; stranica navodi da „uskoro otvara u Sarajevu“). Naručivanje, ekrani za kuhinju i šank, telefon konobara, zalihe i normativi u Business paketu. Jak je u širini paketa i javnim cijenama od 49 KM mjesečno. Plaćanje telefonom u BiH stranica najavljuje „čim ga banke u Bosni i Hercegovini omoguće“.' },
        { p: '[ByteFlow](https://byteflow.ba/). Naručivanje sa stola, poziv konobara i kuhinjski ekran od 29 KM mjesečno, 30 dana besplatno i „bez provizije na narudžbe“. Najniža cijena naručivanja sa stola objavljena 29. 11. 2026. (PDV nije naveden).' },
        { p: '[Hermes QR](https://hermesqr.com/). Naručivanje sa stola s opcijama i dodacima uz jelo, obavijest osoblju i zahtjev za plaćanje. Jak je u tome što je trenutno besplatan i što ima dodatke uz jelo; cijena će biti objavljena nakon testne faze.' },
        { p: '[doXmenu](https://www.doxmenu.com/qr-menu/bosnia-herzegovina/). QR meni na 24 jezika, u deset zemalja, uz poziv konobara i uvoz menija iz fotografije. Jak je u jezicima, javnoj cijeni (12,99 EUR mjesečno godišnje) i prvom mjesecu besplatno.' },
        { p: '[MenuForma](https://menuforma.com/). Meni i naručivanje, 70+ jezika automatskim prevodom, plaćanje preko Stripea u 43 zemlje. Jaka je u besplatnom paketu bez vremenskog ograničenja.' },
        { p: '[meni.ba](https://meni.ba/). QR meni s besplatnim paketom i obavijestima o narudžbama e-mailom i drugim kanalima. Jak je u besplatnom početku.' },
        { p: '[Order Buddy](https://orderbuddy.app/) (2kLABS, Sarajevo). Aplikacija za konobare, ekrani za šank i kuhinju i, prema stranici, fiskalna kasa InstaPOS za FBiH. Jak je ako želite da konobari kucaju narudžbe na telefonu, a ne gosti.' },
        { p: '[QR Meni](https://qr-menu.ba/). Samo meni, do deset jezika, s jasnim godišnjim cijenama s PDV-om. Jak je ako vam treba samo meni i ništa više.' },
        { p: 'tirumi (Horalix d.o.o., Sarajevo). Naručivanje sa stola, ekrani za kuhinju i šank po mjestu pripreme, aplikacija za konobare i ekran za salu, analitika za vlasnika, rezervacije i web stranica lokala; meni na bosanskom, engleskom i arapskom. Slabije strane: gosti danas ne plaćaju telefonom, nema veze s kasom, nema javne cijene i nema opcija i dodataka uz jelo.' },
        { note: 'Kasa poput Remarisa ([Monri](https://monri.ba/proizvodi/remaris/)) nije u ovoj listi jer radi drugi posao: izdaje fiskalni račun. Aplikacije iz ove liste rade uz kasu, ne umjesto nje.' },
      ],
    },
    {
      id: 'izbor',
      h2: 'Kako izabrati za svoj lokal',
      body: [
        {
          list: [
            'Kafić s turistima kojem treba samo čitljiv meni: QR meni (doXmenu, QR Meni, besplatni paketi).',
            'Kafić u kojem konobari gube vrijeme na turama pića: naručivanje sa stola s ekranom za šank (ByteFlow, XPay, tirumi).',
            'Lokal u kojem gosti žele platiti bez čekanja: proizvod s plaćanjem telefonom (QODY); za svako plaćanje telefonom pitajte kako se izdaje fiskalni račun.',
            'Restoran s kuhinjom i šankom i punom salom: ekrani po mjestu pripreme i aplikacija za konobare (XPay, tirumi).',
            'Lokal kojem trebaju i rezervacije i web stranica: na primjer tirumi (ostali proizvodi iz liste to na pročitanim stranicama ne navode).',
          ],
        },
        { p: 'Cijene svih ovih proizvoda, s kasom i fiskalnim uređajem, su u vodiču [Koliko košta digitalni meni i naručivanje u BiH 2026](/bs/vodici/koliko-kosta-digitalni-meni-i-narucivanje-bih-2026/). Detaljna poređenja tiruma s pojedinim proizvodima su na stranici [Poređenje](/bs/poredjenje/).' },
      ],
    },
  ],
  faqTitle: 'Kratki odgovori',
  faq: [
    { q: 'Koja aplikacija za naručivanje u BiH omogućava plaćanje telefonom?', a: 'Prema stranicama pročitanim 29. novembra 2026., QODY nudi plaćanje karticom i mobilnim novčanicima; XPay ga najavljuje kad banke u BiH omoguće.' },
    { q: 'Koja je najniža objavljena cijena naručivanja sa stola u BiH?', a: 'Među proizvodima iz ove liste, najniža cijena objavljena 29. novembra 2026. je ByteFlow Lite, 29 KM mjesečno uz 100 KM postavljanja (PDV nije naveden); Hermes QR je besplatan tokom testne faze.' },
    { q: 'Mora li kafić uz aplikaciju za naručivanje imati i fiskalnu kasu?', a: 'Da. U FBiH svaka prodaja i dalje ide kroz certificirani fiskalni uređaj, a aplikacije za meni i naručivanje rade uz kasu.' },
    { q: 'Koja aplikacija ima najviše jezika menija?', a: 'doXmenu navodi 24 jezika, a MenuForma 70+ uz automatski prevod.' },
  ],
  sources: [
    { title: 'QODY', url: 'https://qody.ba/', publisher: 'SnowIT d.o.o.', read: READ },
    { title: 'XPay i cijene', url: 'https://xpay.ba/cijene', publisher: 'NoLimitDevelopments FZ-LLC', read: READ },
    { title: 'ByteFlow', url: 'https://byteflow.ba/', publisher: 'ByteFlow', read: READ },
    { title: 'Hermes QR', url: 'https://hermesqr.com/', read: READ },
    { title: 'doXmenu za BiH', url: 'https://www.doxmenu.com/qr-menu/bosnia-herzegovina/', publisher: 'doXmenu', read: READ },
    { title: 'doXmenu, cijene', url: 'https://www.doxmenu.com/pricing', publisher: 'doXmenu', read: READ },
    { title: 'MenuForma', url: 'https://menuforma.com/', publisher: 'Startime Technology Co., Limited', date: 'ažurirano 24. 10. 2026.', read: READ },
    { title: 'meni.ba', url: 'https://meni.ba/', read: READ },
    { title: 'Order Buddy', url: 'https://orderbuddy.app/', publisher: '2kLABS', read: READ },
    { title: 'QR Meni', url: 'https://qr-menu.ba/', publisher: 'HA DEV', read: READ },
    { title: 'Remaris u BiH', url: 'https://monri.ba/proizvodi/remaris/', publisher: 'Monri', read: READ },
  ],
};
