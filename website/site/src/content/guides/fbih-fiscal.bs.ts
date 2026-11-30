import type { GuidePage } from '../types';

/**
 * Pravni vodič (noindex dok ga ne pregleda advokat). Izvori: službeni tekstovi zakona i obavijesti FMF-a,
 * pročitani 29. 11. 2026.; interna provjera činjenica tima od istog dana. Nema tvrdnji o imenovanim firmama
 * osim javnih, navedenih podataka (registar FMF-a).
 */
const READ = '2026-11-29';

export const guide: GuidePage = {
  meta: {
    title: 'Fiskalizacija u FBiH za ugostitelje: Zakon 9/26',
    description:
      'Šta Zakon o fiskalizaciji transakcija (Sl. novine FBiH 9/26) znači za kafić i restoran: rokovi, ESET, stari fiskalni uređaji, kartice i narudžbenice.',
  },
  name: 'Fiskalizacija u FBiH',
  cardLine: 'Rokovi novog zakona, šta je ESET, koliko dugo važe stari fiskalni uređaji i šta to znači za kafić i restoran.',
  eyebrow: 'Vodič · zakon',
  h1: 'Fiskalizacija u FBiH za ugostitelje: šta Zakon o fiskalizaciji transakcija (9/26) znači za kafić i restoran',
  lede: 'Federacija BiH prelazi s fiskalnih uređaja na softversku fiskalizaciju. Zakon je donesen, ali se još ne primjenjuje. Ovaj vodič objašnjava šta važi danas, šta se mijenja, kada i šta je još otvoreno, s članom zakona uz svaku tvrdnju.',
  kind: 'legal',
  published: '2026-11-29',
  reviewed: '2026-11-29',
  summary: [
    'Danas i dalje važi Zakon o fiskalnim sistemima (Sl. novine FBiH 81/09): svaka prodaja, i ona karticom, ide kroz certificirani fiskalni uređaj, a gost dobija štampani fiskalni račun.',
    'Novi Zakon o fiskalizaciji transakcija (Sl. novine FBiH 9/26) stupio je na snagu 12. februara 2026., a primjenjuje se kad budu doneseni podzakonski akti, najkasnije u augustu 2027.',
    'Ugostitelji prelaze na novi sistem prema posebnom pravilniku, u roku od dvije godine od početka primjene, dakle između augusta 2027. i otprilike augusta 2029.',
    'Postojeći fiskalni uređaji mogu se koristiti tri godine od početka primjene, a uređaji koji ispunjavaju Pravilnik iz 2020. najduže četiri godine, otprilike do 2031.',
    'Od 12. februara 2026. ne certificiraju se novi fiskalni sistemi po starom zakonu (čl. 89. st. 4).',
    'Po novom zakonu račun izdaje ESET, softver ili cloud rješenje koje odobrava Federalno ministarstvo finansija; prodavati ga smije samo firma sa statusom RPZ (čl. 32 i 33).',
  ],
  sections: [
    {
      id: 'danas',
      h2: 'Šta važi danas: Zakon o fiskalnim sistemima (81/09)',
      body: [
        { p: 'Dok novi zakon ne počne da se primjenjuje, važi stari ([ZFT, čl. 89. st. 1](https://advokat-prnjavorac.com/zakoni/Zakon-o-fiskalizaciji-transakcija-u-FBiH.pdf)). Za kafić i restoran to znači:' },
        {
          list: [
            'Svaki promet ide kroz fiskalni uređaj „nezavisno od načina plaćanja (gotovina, ček, kartica, virman i slično)“ ([ZFS, čl. 4. st. 1](https://fuzip.gov.ba/wp-content/uploads/2022/09/Zakon_o_fiskalnim_sistemima_sl_novine_fbih_broj_81_2009-9.pdf)).',
            'Gostu se izdaje fiskalni račun odštampan na fiskalnom uređaju, „bez obzira da li to klijent zahtijeva“ (ZFS, čl. 33. st. 1). Elektronski račun umjesto štampanog stari zakon ne poznaje.',
            'Kad uređaj ne radi, izdaje se ručni račun (čl. 35); dnevni izvještaji vode se u knjizi (čl. 44).',
            'Uređaj servisira samo ovlašteni serviser, a tehnički pregled radi se najmanje jednom godišnje (čl. 46).',
            'Fiskalne sisteme na tržište stavljaju samo registrovani proizvođači i zastupnici (čl. 13). Federalno ministarstvo finansija 17. novembra 2026. navodi sedam takvih firmi: Config d.o.o. Mostar, Tring d.o.o. Gračanica, VIVAX d.o.o. Vitez, SK Trading d.o.o. Sarajevo, Mikroelektronika A.D. Banja Luka, Digit RS COM d.o.o. Banja Luka i ERP Consulting d.o.o. Sarajevo ([obavijest FMF-a](https://fmf.gov.ba/Content/Open/102927)).',
          ],
        },
        { note: 'Ako danas kupujete kasu ili fiskalni uređaj, kupujete jedan od već certificiranih modela: novi sistemi po starom zakonu se od 12. februara 2026. ne certificiraju (ZFT, čl. 89. st. 4).' },
      ],
    },
    {
      id: 'rokovi',
      h2: 'Novi zakon: kada počinje',
      body: [
        {
          table: {
            caption: 'Rokovi Zakona o fiskalizaciji transakcija u FBiH',
            head: ['Šta', 'Kada', 'Osnov'],
            rows: [
              ['Objava', '4. februara 2026., Službene novine FBiH 9/26', '[Službene novine 9/26](https://ifc.ba/wp-content/uploads/2026/02/Sl-Novine-FBiH-09-26-04.02.2026.pdf)'],
              ['Stupanje na snagu', '12. februara 2026. (osmi dan od objave)', 'čl. 90. st. 1'],
              ['Rok za podzakonske akte', '180 dana, oko 11. augusta 2026.; krajem septembra 2026. još nisu bili doneseni', 'čl. 88; [Klix, 30. 9. 2026.](https://www.klix.ba/biznis/finansije/sta-koci-primjenu-nove-fiskalizacije-u-fbih-nesuglasice-koalicionih-partnera-i-hdz-ovo-usporavanje/260930063)'],
              ['Početak primjene', 'kad budu podzakonski akti i kapaciteti, a najkasnije 18 mjeseci od mjeseca stupanja na snagu: august 2027.', 'čl. 90. st. 2'],
              ['Prelazak ugostitelja', 'prema pravilniku o dinamici fiskalizacije, u roku od dvije godine od početka primjene', 'čl. 86. st. 1. tač. a i st. 3'],
              ['Stari fiskalni uređaji', 'tri godine od početka primjene; uređaji po Pravilniku 50/20, 92/20, 28/21 najduže četiri godine (otprilike do 2031.)', 'čl. 87'],
              ['Novi sistemi po starom zakonu', 'zabranjeno certificiranje od 12. februara 2026.', 'čl. 89. st. 4'],
            ],
            note: 'Datum „august 2027.“ dolazi iz računanja po mjesecima; neki ga čitaju kao 12. august, drugi kao 31. august 2027.',
          },
        },
      ],
    },
    {
      id: 'eset',
      h2: 'Šta je ESET i ko ga smije prodavati',
      body: [
        { p: 'ESET je „softverska aplikacija ili cloud rješenje“ koje omogućava unos elemenata računa, sastavljanje računa, sigurnosni broj računa, potpisivanje i komunikaciju s Poreznom upravom (ZFT, čl. 28. st. 1). U ugostiteljstvu može i sastavljati i izdavati narudžbenice (čl. 28. st. 2), a može raditi na računaru, telefonu, tabletu ili kasi (čl. 28. st. 4).' },
        {
          list: [
            'ESET na tržište stavlja samo firma sa statusom registrovanog proizvođača ili zastupnika, RPZ (čl. 32. st. 1).',
            'Za status RPZ traži se, među ostalim, sjedište u Federaciji najmanje pet godina, dva zaposlena inženjera, certifikati ISO 9001, 37001 i 27001, bankarska garancija od 1.000.000 KM i najmanje deset ugovora o servisiranju (čl. 33).',
            'Svaki ESET odobrava Ministarstvo nakon tehničke provjere (čl. 35).',
            'Korištenje softvera za izdavanje računa koji nije odobren je prekršaj (čl. 77), a lokal kojem se nađe neodobren sistem za izdavanje računa može biti zatvoren 90 dana (čl. 79).',
          ],
        },
        { p: 'Za vlasnika lokala to znači: kad dođe vaš rok, račun će izdavati odobreni ESET. Pitajte onoga ko vam danas prodaje kasu kako i kada planira odobrenje ESET-a.' },
      ],
    },
    {
      id: 'narudzbenice',
      h2: 'Narudžbenice u ugostiteljstvu',
      body: [
        { p: 'Ugostitelj može izdavati narudžbenice (ZFT, čl. 5. st. 3). Ako ih izdaje, svaka se fiskalizira „najkasnije u trenutku kada gosti iskažu svoje potrebe“ (čl. 10. st. 4) i odmah šalje Poreznoj upravi (čl. 63).' },
        { p: 'U praksi: ako lokal koristi narudžbenice, svaka narudžba, i ona koju gost pošalje s telefona, treba stići do ESET-a u trenutku narudžbe, a ne tek na kraju kod računa. Detalje će urediti podzakonski akt (čl. 63. st. 3), koji još nije donesen.' },
      ],
    },
    {
      id: 'kartice',
      h2: 'Kartice, elektronski račun i napojnice',
      body: [
        {
          list: [
            'Plaćanje karticom smatra se gotovinskim plaćanjem (ZFT, čl. 11. st. 1), pa se za njega izdaje fiskalni račun (čl. 20. st. 1).',
            'Račun se prvo šalje Poreznoj upravi i izdaje tek kad stigne verifikacijski broj (čl. 61).',
            'Ako se transakcija „ugovara i plaća putem mobilne aplikacije, internet prodavnice ili slično“, račun ne mora biti štampan i može se dostaviti elektronski (čl. 20. st. 3). Da li se to odnosi i na narudžbu za stolom s telefona, još nije jasno: zakon internet prodavnicu opisuje kao prodaju „bez fizičkog kontakta“ (čl. 20. st. 4).',
            'Napojnica: Ministarstvo finansija je u decembru 2025. reklo da napojnica „još uvijek nije adekvatno prepoznat[a]“ u poreznim propisima ([Klix, 2. 12. 2025.](https://www.klix.ba/biznis/finansije/da-li-ce-u-bosni-i-hercegovini-biti-omoguceno-davanje-napojnice-platnim-karticama/251202038)); usvojeni zakon riječ „napojnica“ ne spominje.',
            'Naknada gostu za plaćanje karticom: novi Zakon o platnim uslugama FBiH zabranjuje primaocu plaćanja da naplati naknadu za korištenje platnog instrumenta (čl. 64. st. 5), od početka njegove primjene, otprilike februara 2027. ([Sl. novine 59/26](https://feb.ba/wp-content/uploads/2026/08/Zakon-o-platnim-uslugama-1.pdf)).',
          ],
        },
      ],
    },
    {
      id: 'drugi-sistemi',
      h2: 'Aplikacije koje rade s ESET-om (čl. 54)',
      body: [
        { p: 'Lokal mora prijaviti „informacione sisteme“ koji komuniciraju s ESET-om najkasnije 48 sati prije početka korištenja ESET-a (ZFT, čl. 54. st. 1). Koje vrste sistema se prijavljuju, odrediće ministar (čl. 54. st. 5). Članom 29. tač. c) iz pojma ESET isključeni su drugi sistemi koje odredi podzakonski akt.' },
        { p: 'Tumačenja se razlikuju: jedno čitanje kaže da se prijavljuje svaki sistem koji šalje podatke ESET-u (npr. aplikacija za naručivanje), drugo da se prijavljuju samo vrste koje propiše ministar. Dok pravilnik ne izađe, odgovor nije siguran.' },
      ],
    },
    {
      id: 'sta-uraditi',
      h2: 'Šta to znači za vaš kafić ili restoran',
      body: [
        {
          steps: [
            'Ne mijenjajte ispravan fiskalni uređaj zbog novog zakona: važi i tokom prijelaznog perioda (čl. 87).',
            'Ako kupujete novu kasu ili uređaj, kupite certificirani model kod ovlaštenog distributera i pitajte prodavača za plan prelaska na ESET.',
            'Provjerite ugovor sa serviserom i datum zadnjeg tehničkog pregleda.',
            'Ako planirate naručivanje s telefona, pitajte kako će narudžbe stizati do ESET-a kad počne vaš rok (narudžbenice, čl. 10. st. 4 i čl. 63).',
            'Pratite stranice [Federalnog ministarstva finansija](https://fmf.gov.ba/Content/Read/fiskalni-sistemi) i [Porezne uprave FBiH](https://pufbih.ba) za podzakonske akte.',
          ],
        },
        { note: 'tirumi ne izdaje fiskalne račune i nije fiskalni uređaj ni ESET. Prima narudžbe i vodi ekrane za kuhinju, šank i konobare; račun izdaje vaša kasa s fiskalnim uređajem.' },
      ],
    },
    {
      id: 'otvoreno',
      h2: 'Šta još nije poznato',
      body: [
        {
          list: [
            'Tekst podzakonskih akata: tehnička specifikacija ESET-a, pravilnik o dinamici prelaska, narudžbenice (čl. 63. st. 3) i vrste sistema iz čl. 29 i 54.',
            'Tačan datum kada vaš lokal prelazi na novi sistem.',
            'Da li se narudžba i plaćanje s telefona za stolom smatraju „mobilnom aplikacijom“ iz čl. 20. st. 3.',
            'Kako će se evidentirati napojnice plaćene karticom.',
          ],
        },
        { p: 'Republika Srpska ima svoj zakon (Sl. glasnik RS 15/22) i softversku fiskalizaciju s odobrenim ESIR-om i PFR-om ([Poreska uprava RS](https://poreskaupravars.org/e-fiskalizacija/)); Brčko distrikt ima svoj zakon. Ovaj vodič se odnosi samo na Federaciju BiH.' },
      ],
    },
  ],
  faqTitle: 'Pitanja ugostitelja',
  faq: [
    { q: 'Kada nova fiskalizacija počinje za kafiće i restorane u FBiH?', a: 'Zakon se primjenjuje najkasnije od augusta 2027., a ugostitelji prelaze prema pravilniku o dinamici u roku od dvije godine od tada, dakle najkasnije oko augusta 2029.' },
    { q: 'Moram li zbog novog zakona odmah mijenjati fiskalni uređaj?', a: 'Ne. Postojeći uređaji mogu se koristiti tri godine od početka primjene, a oni koji ispunjavaju Pravilnik iz 2020. najduže četiri godine (ZFT, čl. 87).' },
    { q: 'Smatra li se plaćanje karticom gotovinom po novom zakonu?', a: 'Da. Član 11. stav 1. kaže da se plaćanje platnom karticom smatra gotovinskim plaćanjem, pa se za njega izdaje fiskalni račun.' },
    { q: 'Može li aplikacija za naručivanje izdavati fiskalne račune?', a: 'Samo ako je odobreni ESET firme sa statusom RPZ; aplikacija koja nije odobrena ne smije izdavati račune (čl. 32, 33, 77 i 79).' },
    { q: 'Šta je ESET?', a: 'ESET je softver ili cloud rješenje koje sastavlja, potpisuje i šalje fiskalni račun Poreznoj upravi FBiH; odobrava ga Federalno ministarstvo finansija.' },
  ],
  sources: [
    { title: 'Zakon o fiskalizaciji transakcija u FBiH, Službene novine FBiH 9/26 (sken)', url: 'https://ifc.ba/wp-content/uploads/2026/02/Sl-Novine-FBiH-09-26-04.02.2026.pdf', date: '4. 2. 2026.', read: READ },
    { title: 'Zakon o fiskalizaciji transakcija u FBiH (objava Porezne uprave)', url: 'https://pufbih.ba/v1/public/upload/zakoni/05022026Zakon%20o%20fiskalizaciji%20transakcija.pdf', publisher: 'Porezna uprava FBiH', read: READ },
    { title: 'Zakon o fiskalizaciji transakcija u FBiH (prečišćeni prepis)', url: 'https://advokat-prnjavorac.com/zakoni/Zakon-o-fiskalizaciji-transakcija-u-FBiH.pdf', publisher: 'advokat-prnjavorac.com', read: READ },
    { title: 'Zakon o fiskalnim sistemima, Službene novine FBiH 81/09', url: 'https://fuzip.gov.ba/wp-content/uploads/2022/09/Zakon_o_fiskalnim_sistemima_sl_novine_fbih_broj_81_2009-9.pdf', read: READ },
    { title: 'Pravilnik o fiskalnim sistemima (Sl. novine FBiH 50/20, 92/20, 28/21)', url: 'https://zppks.ba/wp-content/uploads/2025/12/Pravilnik-o-fiskalnim-sistemima.pdf', read: READ },
    { title: 'Obavijest o registrovanim proizvođačima i zastupnicima fiskalnih sistema u FBiH', url: 'https://fmf.gov.ba/Content/Open/102927', publisher: 'Federalno ministarstvo finansija', date: '17. 11. 2026.', read: READ },
    { title: 'Fiskalni sistemi (propisi i obavijesti)', url: 'https://fmf.gov.ba/Content/Read/fiskalni-sistemi', publisher: 'Federalno ministarstvo finansija', read: READ },
    { title: 'Šta koči primjenu nove fiskalizacije u FBiH', url: 'https://www.klix.ba/biznis/finansije/sta-koci-primjenu-nove-fiskalizacije-u-fbih-nesuglasice-koalicionih-partnera-i-hdz-ovo-usporavanje/260930063', publisher: 'Klix.ba', date: '30. 9. 2026.', read: READ },
    { title: 'Da li će u BiH biti omogućeno davanje napojnice platnim karticama', url: 'https://www.klix.ba/biznis/finansije/da-li-ce-u-bosni-i-hercegovini-biti-omoguceno-davanje-napojnice-platnim-karticama/251202038', publisher: 'Klix.ba', date: '2. 12. 2025.', read: READ },
    { title: 'Zakon o platnim uslugama FBiH, Službene novine FBiH 59/26', url: 'https://feb.ba/wp-content/uploads/2026/08/Zakon-o-platnim-uslugama-1.pdf', date: '5. 8. 2026.', read: READ },
    { title: 'E-fiskalizacija u Republici Srpskoj', url: 'https://poreskaupravars.org/e-fiskalizacija/', publisher: 'Poreska uprava Republike Srpske', read: READ },
  ],
};
