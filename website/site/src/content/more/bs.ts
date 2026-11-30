import type { MoreCopy } from '../types';

/**
 * Bosanski tekst za stranice po vrsti lokala, poređenja i vodiče.
 * Standardni bosanski (sedmica, hiljada, historija, kafa, sto, uslovi, porezni, fiskalni uređaj, računar).
 * Podaci o drugim proizvodima: njihove stranice, pročitane 29. 11. 2026., uz linkove na svakoj stranici.
 */
const READ = '2026-11-29';

export const bs: MoreCopy = {
  ui: {
    groups: { venues: 'Za vaš lokal', compare: 'Poređenja', guides: 'Vodiči' },
    navMainLabel: 'Glavni meni',
    aboutCard: { ti: 'ti, gost', mi: 'mi, lokal', builtIn: 'Napravljeno u', menuLanguages: 'Jezici menija', talkTo: 'Kontakt' },
    months: ['januara', 'februara', 'marta', 'aprila', 'maja', 'juna', 'jula', 'augusta', 'septembra', 'oktobra', 'novembra', 'decembra'],
    dateFormat: '{d}. {month} {y}.',
    guide: {
      by: 'Autor:',
      published: 'Objavljeno',
      reviewed: 'Zadnja provjera',
      summary: 'Ukratko',
      contents: 'Na ovoj stranici',
      sources: 'Izvori',
      read: 'pročitano {date}',
      notLegalAdvice: 'Ovo nije pravni savjet. Vodič objašnjava javne zakonske tekstove jednostavnim riječima; svoj slučaj provjerite s poreznim savjetnikom ili advokatom.',
      pendingReview: 'Čeka pregled advokata prije nego što se prikaže na pretraživačima.',
      inLanguage: 'Na jeziku: {lang}',
    },
    compare: {
      criterion: 'Šta smo poredili',
      checked: 'Podaci o drugim proizvodima kako ih objavljuju na svojim stranicama, pročitani {date}',
      sources: 'Izvori',
      all: 'Sva poređenja',
      open: 'Pročitajte poređenje',
    },
    venue: { services: 'Dijelovi koje ćete najviše koristiti' },
  },

  venues: {
    'venue-cafe': {
      meta: {
        title: 'QR naručivanje za kafiće i barove',
        description:
          'Kako kafić ili bar radi s tirumijem: gosti naručuju piće sa stola, šank vidi svaku turu, konobari vide ko ih zove. Postavljanje jednostavnim riječima.',
      },
      name: 'Kafići i barovi',
      cardLine: 'Ture pića, puna bašta, jedan šank.',
      eyebrow: 'Za kafiće i barove',
      h1: 'Kafić u kojem sljedeća tura sama stigne do šanka',
      lede: 'U kafiću su narudžbe kratke i ponavljaju se: dvije kafe, sok, još jedna tura. tirumi omogućava da ih sto pošalje sam, prikaže ih na ekranu za šank i javi konobaru koji sto traži račun.',
      shot: {
        screen: 'kitchen-03-bar',
        alt: 'Ekran za šank: otvorene narudžbe pića po stolu, s vremenom čekanja i stavkama za pripremu.',
        caption: 'Šank vidi samo pića.',
      },
      night: {
        h2: 'Petak navečer u bašti',
        intro: 'Mijenja se samo ko gdje hoda. Gost i dalje ima konobara; konobar prestaje nositi narudžbe tamo-amo.',
        steps: [
          { when: 'Gosti sjedaju', title: 'Skeniraju kod na stolu', text: 'Meni se otvara u pregledniku telefona, bez aplikacije i bez računa, na bosanskom, engleskom ili arapskom. Upišu ime, a sto se zna iz koda.' },
          { when: 'Prva tura', title: 'Narudžba ide pravo na šank', text: 'Kafa, sok i pivo pojave se na ekranu za šank s brojem stola i vremenom čekanja. Hrana, ako je imate, ide na ekran kuhinje.' },
          { when: 'Šank završi', title: 'Konobar zna šta nosi', text: 'Kad šank označi da je narudžba spremna, telefon konobara pokaže za koji je sto. Niko ne viče preko sale.' },
          { when: 'Još jedna tura', title: 'Sto naruči ponovo s iste stranice', text: 'Ukupan iznos stalno se vidi. Gosti koji radije kažu konobaru i dalje mogu; konobar ništa ne unosi dvaput.' },
          { when: 'Polazak', title: 'Jedan dodir traži račun', text: 'Konobar vidi zahtjev i iznos, donese račun i POS terminal ili uzme gotovinu, i označi kako je sto platio. Fiskalni račun i dalje izdaje vaš fiskalni uređaj, kao i danas.' },
        ],
      },
      setup: {
        h2: 'Šta treba kafiću',
        intro: 'Većina kafića počne s onim što već ima: telefonima, jednim tabletom i kasom koju danas koristi.',
        items: [
          { title: 'QR kod na svakom stolu', text: 'Štampa se iz administracije, po jedan za svaki sto, pa narudžba stiže s pravim brojem stola. Može i jedan kod na ulazu; tada gost sam upiše broj stola.' },
          { title: 'Tablet na šanku', text: 'Bilo koji tablet s preglednikom pokreće ekran za šank. Mrežni štampač narudžbi je izbor ako šank voli papir.' },
          { title: 'Telefoni konobara', text: 'Ekran za konobare otvara se u pregledniku telefona i može se dodati na početni ekran. Svaki konobar ima svoju prijavu.' },
          { title: 'Vaša kasa ostaje', text: 'Svaka prodaja i dalje ide kroz vašu kasu i fiskalni uređaj. tirumi danas nije povezan s kasom, pa konobar otkuca ono što je sto naručio.' },
          { title: 'Meni i cijene', text: 'Pića, cijene i rasprodane stavke uređuju se u administraciji na jednom mjestu i mijenjaju se na svim stolovima odjednom.' },
          { title: 'Dijelovi za baštu', text: 'Stolove podijelite na salu i baštu i dodijelite konobare po smjeni, da pozivi stignu pravoj osobi.' },
        ],
        note: 'Cijena tiruma dogovara se nakon demonstracije; javni cjenovnik još ne postoji.',
      },
      fits: {
        h2: 'Zašto odgovara kafiću',
        points: [
          { title: 'Kratke narudžbe, mnogo njih', text: 'Na ponovljenim turama konobari gube najviše vremena hodajući. Kad sto sam pošalje drugu turu, ti putevi otpadaju.' },
          { title: 'Bašta koja se ne vidi sa šanka', text: 'Ekran za salu pokazuje svaki sto: slobodan, zauzet, zove, traži račun. Konobar radi po listi, a ne po mahanju.' },
          { title: 'Turisti koji ne čitaju bosanski', text: 'Isti meni na engleskom i arapskom pomaže gostima da naruče bez pitanja šta je koje piće.' },
        ],
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije kasa i ne izdaje fiskalne račune; to radi vaš certificirani fiskalni uređaj.',
        'Gosti danas ne plaćaju telefonom; plaćaju za stolom gotovinom ili na vašem POS terminalu.',
        'Dodaci uz piće (zobeno mlijeko, dupli espresso), narudžbe za ponijeti s terminom preuzimanja i zalihe po normativu su novo: napravljeni i u demu, još nisu u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Meni za goste je na bosanskom, engleskom i arapskom. Ekrani za osoblje su na engleskom.',
      ],
      services: ['ordering', 'pickup', 'kitchen', 'waiter', 'digital-menu', 'languages', 'stock', 'analytics', 'onboarding'],
      faqTitle: 'Pitanja vlasnika kafića',
      faq: [
        { q: 'Moraju li gosti skinuti aplikaciju da bi naručili u kafiću?', a: 'Ne. Gost skenira QR kod na stolu i meni se otvara u pregledniku telefona. Upiše samo svoje ime.' },
        { q: 'Može li kafić koristiti tirumi samo s telefonom i tabletom?', a: 'Da. Konobari koriste svoje telefone, a šank bilo koji tablet s preglednikom. Mrežni štampač narudžbi nije obavezan.' },
        { q: 'Zamjenjuje li tirumi kasu u kafiću?', a: 'Ne. tirumi prima narudžbe i pokazuje ih šanku i konobarima; svaka prodaja i dalje ide kroz vašu kasu i certificirani fiskalni uređaj.' },
        { q: 'Mogu li gosti i dalje naručiti kod konobara?', a: 'Da. Naručivanje s telefona je dodatni način, ne jedini, i narudžbe koje primi konobar stižu na iste ekrane.' },
      ],
      cta: { h2: 'Pogledajte sljedeći petak vašeg kafića u demonstraciji', text: 'Pokazujemo meni za goste, ekran za šank i telefon konobara s rasporedom vaših stolova.' },
    },

    'venue-restaurant': {
      meta: {
        title: 'Naručivanje sa stola i kuhinjski ekran za restorane',
        description:
          'Kako restoran radi s tirumijem: jela i napomene stižu na pravi ekran, konobari vide šta je spremno, vlasnik vidi koja jela zarađuju. Postavljanje i granice.',
      },
      name: 'Restorani',
      cardLine: 'Kuhinja i šank, sljedovi jela, puna sala.',
      eyebrow: 'Za restorane',
      h1: 'Restoran u kojem kuhinja čuje svaki sto odjednom',
      lede: 'U restoranu je najteže tempo: hrana i piće s jednog stola idu na različita mjesta, a konobar mora znati kad su tanjiri spremni. tirumi dijeli svaku narudžbu po mjestu pripreme i drži sve na istoj stranici.',
      shot: {
        screen: 'kitchen-01-board',
        alt: 'Kuhinjski ekran: narudžbe po stolu sa stavkama, napomenama, alergenima i vremenom čekanja.',
        caption: 'Narudžbe za kuhinju s vremenom čekanja i napomenama.',
      },
      night: {
        h2: 'Puna subotnja večera',
        intro: 'Kuhinja radi s ekrana, šank sa svog, a konobar nosi umjesto da prenosi.',
        steps: [
          { when: '19:30', title: 'Sto od šest osoba naručuje', text: 'Gosti naručuju s telefona ili kažu konobaru. Glavna jela idu u kuhinju, pića na šank, a meni-kombinacija se dijeli na oba mjesta.' },
          { when: '19:31', title: 'Kuhinja vidi jednu narudžbu', text: 'Sa stolom, vremenom čekanja, napomenama poput „bez luka“ i alergenima jela. Pregled „ukupno danas“ pokazuje koliko kojeg jela čeka.' },
          { when: '19:48', title: 'Tanjiri su spremni', text: 'Kuharice i kuhari označavaju stavke kad ih završe; pogrešan dodir može se kratko poništiti. Telefon konobara kaže kojem stolu nosi.' },
          { when: '20:30', title: 'Desert i kafa', text: 'Kad su glavna jela poslužena, meni može predložiti jedan desert ili kafu za kraj. Gost prijedlog može zatvoriti.' },
          { when: '21:15', title: 'Račun', text: 'Gost traži račun s telefona. Konobar označi gotovinu ili POS terminal; fiskalni račun izdaje vaša kasa, kao i danas.' },
          { when: 'Nakon zatvaranja', title: 'Vlasnik čita večer', text: 'Promet po načinu plaćanja, šta je još otvoreno, koliko su narudžbe čekale i koja su jela gledana, a nisu naručena.' },
        ],
      },
      setup: {
        h2: 'Šta treba restoranu',
        intro: 'Ekran za svako mjesto pripreme i telefoni koje osoblje već nosi.',
        items: [
          { title: 'Ekran u kuhinji', text: 'Tablet ili monitor s preglednikom. Svako mjesto (kuhinja, šank, roštilj ako želite) vidi samo svoje stavke.' },
          { title: 'Mrežni štampači, ako želite papir', text: 'Epson i Star mrežni štampači štampaju svaku novu narudžbu na pravom mjestu i napravljeni su da svaku odštampaju samo jednom. Kupuje ih lokal; koštali su oko 500 do 700 KM po komadu (cijene u trgovinama, oktobar 2026; PDV nije naveden).' },
          { title: 'Telefoni za konobare, monitor za salu', text: 'Konobari dobijaju obavijesti sa stolova na telefon; monitor za salu pokazuje stanje svakog stola na prvi pogled.' },
          { title: 'Vaša kasa i fiskalni uređaj', text: 'Ostaju. tirumi danas nije povezan s kasom, pa osoblje kuca narudžbe kao i do sada.' },
          { title: 'Meni s alergenima i vremenom pripreme', text: 'Svako jelo pokazuje alergene, oznake prehrane, porciju i vrijeme pripreme koje upišete, na bosanskom, engleskom i arapskom. Osoblje i dalje provjerava alergije s gostom.' },
          { title: 'Nabavna cijena jela', text: 'Upišite koliko vas jelo košta i analiza menija pokaže koja jela zarađuju, a koja se samo prodaju.' },
        ],
        note: 'Cijena tiruma dogovara se nakon demonstracije; javni cjenovnik još ne postoji.',
      },
      fits: {
        h2: 'Zašto odgovara restoranu',
        points: [
          { title: 'Mjesta koja ne razgovaraju', text: 'Kuhinja i šank vide samo svoj dio narudžbe, a meni-kombinacija se podijeli za njih.' },
          { title: 'Tempo koji se vidi', text: 'Vrijeme čekanja na svakoj narudžbi i pregled „ukupno danas“ pokazuju gdje kuhinja kasni prije nego što gosti pitaju.' },
          { title: 'Jela ocijenjena brojevima', text: 'Analiza menija pokazuje jela koja se gledaju, a ne naručuju, parove za preporuku i rasprodane stavke, u KM po sedmici.' },
        ],
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije kasa i ne izdaje fiskalne račune; to radi vaš certificirani fiskalni uređaj.',
        'Dodaci uz jelo (npr. stepen pečenja ili dodatni sir), zalihe i normativi, sigurnost štampe i narudžbe za ponijeti su novo: napravljeni i u demu, još nisu u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Nema dostave.',
        'Gosti danas ne plaćaju telefonom; online plaćanje karticom nije uključeno.',
      ],
      services: ['kitchen', 'print-safety', 'ordering', 'waiter', 'stock', 'pickup', 'analytics', 'reservations', 'languages'],
      faqTitle: 'Pitanja vlasnika restorana',
      faq: [
        { q: 'Mogu li kuhinja i šank vidjeti različite dijelove iste narudžbe?', a: 'Da. Svaka stavka pripada jednom mjestu pripreme, pa kuhinja vidi hranu, a šank pića s istog stola.' },
        { q: 'Treba li restoranu štampač da bi koristio tirumi?', a: 'Ne. Dovoljan je tablet ili monitor s preglednikom; mrežni štampači narudžbi su izbor za mjesta koja vole papir.' },
        { q: 'Može li tirumi slati narudžbe u našu kasu?', a: 'Danas ne. Veza s kasom (POS) još ne postoji, pa osoblje kuca narudžbe na kasi kao i do sada.' },
        { q: 'Kako tirumi pomaže odlučiti šta ostaje na meniju?', a: 'Pokazuje, po sedmici, koja se jela gledaju, a ne naručuju, šta je rasprodano i, kad upišete nabavnu cijenu, koja jela zarađuju.' },
      ],
      cta: { h2: 'Pogledajte kuhinjski ekran s vašim menijem', text: 'Donesite meni na demonstraciju i pokazaćemo kako puna večer izgleda na kuhinjskom ekranu i telefonu konobara.' },
    },

    'venue-hotel': {
      meta: {
        title: 'QR meni i naručivanje za hotele i turistička mjesta',
        description:
          'Za hotelske restorane, barove u lobiju i lokale s mnogo stranih gostiju: meni na engleskom i arapskom, narudžbe sa stola, rezervacije. Šta radi danas.',
      },
      name: 'Hoteli i turistička mjesta',
      cardLine: 'Strani gosti, bar u lobiju, duga sezona.',
      eyebrow: 'Za hotele i turistička mjesta',
      h1: 'Meni koji strani gosti razumiju, narudžbe koje osoblje lako prati',
      lede: 'Hotelski restorani, barovi u lobiju i lokali u Sarajevu, Mostaru ili Neumu služe goste koji ne čitaju naš jezik, s osobljem koje se mijenja svake sezone. tirumi svakom stolu daje meni na jeziku gosta, a novom osoblju ekrane koji se brzo nauče.',
      shot: {
        screen: 'floor-02-all-tables',
        alt: 'Ekran za salu: svaki sto sa svojim stanjem, npr. slobodan, zauzet, hrana spremna, zove ili traži račun.',
        caption: 'Svi stolovi na prvi pogled, i za osoblje koje je novo ove sezone.',
      },
      night: {
        h2: 'Ljetna večer s punom baštom',
        intro: 'Mnogo gostiju, mnogo jezika, osoblje koje je počelo ovog mjeseca.',
        steps: [
          { when: 'Gosti stižu', title: 'Meni na njihovom jeziku', text: 'Telefon pokaže meni na engleskom ili arapskom (zdesna nalijevo), s alergenima i fotografijama gdje ih dodate. Domaći gosti ga čitaju na bosanskom.' },
          { when: 'Naručivanje', title: 'Manje pitanja o jeziku za stolom', text: 'Gosti naručuju s telefona i dodaju napomenu. Nazivi jela stižu u kuhinju i na šank na jeziku osoblja; napomena gosta stiže onako kako je napisana.' },
          { when: 'Najveća gužva', title: 'Novo osoblje prati ekran', text: 'Monitor za salu i telefon konobara pokazuju koji sto traži šta. Konobar u prvoj sedmici radi po listi.' },
          { when: 'Sutra', title: 'Sto za sutra navečer', text: 'Gost pošalje zahtjev za rezervaciju; osoba ga potvrdi ili predloži drugo vrijeme, a gost odgovor vidi na svojoj privatnoj stranici.' },
          { when: 'Kraj sezone', title: 'Šta se prodavalo i kad', text: 'Izvještaji po dijelu dana i danu pokazuju koji su sati i jela nosili sezonu.' },
        ],
      },
      setup: {
        h2: 'Šta treba hotelskom lokalu ili turističkom mjestu',
        intro: 'Isti dijelovi kao u restoranu, plus oni koji su važni posjetiocima.',
        items: [
          { title: 'Meni na engleskom i arapskom', text: 'Mašinski prevod popuni druge jezike iz teksta koji napišete, a polje koje je čovjek uredio ne prepisuje se.' },
          { title: 'Meni na TV ekranu', text: 'Uspravni ili položeni TV na ulazu ili u lobiju vrti meni s cijenama i QR kodom.' },
          { title: 'Rezervacije s pravilima', text: 'Postavite prvi i zadnji termin, najveću grupu i rok najave; zahtjevi čekaju da ih osoba odobri.' },
          { title: 'Web stranica koju čitaju pretraživači i asistenti', text: 'Svako jelo i stranica za rezervaciju dobiju svoju stranicu na tri jezika, s podacima koje pretraživači razumiju.' },
          { title: 'Više lokala, jedna prijava', text: 'Restoran i bar mogu raditi jedan pored drugog; svaki tim vidi samo svoje, vlasnik vidi oba.' },
          { title: 'Vaša kasa i fiskalni uređaj', text: 'Ostaju. tirumi ne izdaje račune i danas nije povezan s kasom.' },
        ],
        note: 'Cijena tiruma dogovara se nakon demonstracije; javni cjenovnik još ne postoji.',
      },
      fits: {
        h2: 'Zašto odgovara hotelima i turističkim mjestima',
        points: [
          { title: 'Jezik na strani gosta', text: 'Gost čita meni na engleskom ili arapskom; osoblje ne mora prevoditi svako jelo za stolom.' },
          { title: 'Sezonsko osoblje', text: 'Ekrani koji pokazuju šta je sljedeće pomažu osoblju koje je novo u lokalu.' },
          { title: 'Rezervacije koje čekaju osobu', text: 'Zahtjev je zahtjev dok ga neko ne odobri, pa lokal zadržava kontrolu nad punom baštom.' },
        ],
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Meni za goste je na bosanskom, engleskom i arapskom; njemački, turski ili italijanski meni još ne postoje.',
        'Nema veze s hotelskim sistemima: narudžba se ne može dodati na račun sobe.',
        'Gosti danas ne plaćaju telefonom; plaćaju za stolom gotovinom ili na vašem POS terminalu.',
        'tirumi ne izdaje fiskalne račune; to radi vaša kasa.',
      ],
      services: ['languages', 'digital-menu', 'reservations', 'website', 'ordering', 'waiter'],
      faqTitle: 'Pitanja hotela i turističkih mjesta',
      faq: [
        { q: 'Na kojim jezicima tirumi nudi meni za turiste?', a: 'Na bosanskom, engleskom i arapskom (zdesna nalijevo). Drugi jezici još ne postoje.' },
        { q: 'Mogu li hotelski gosti narudžbu dodati na račun sobe?', a: 'Ne. tirumi nije povezan s hotelskim sistemima, pa se narudžbe plaćaju za stolom gotovinom ili POS terminalom.' },
        { q: 'Može li hotel voditi restoran i bar na jednom nalogu?', a: 'Da. Više lokala radi jedan pored drugog pod jednom prijavom vlasnika, a svaki tim vidi samo svoj lokal.' },
        { q: 'Treba li hotelu poseban uređaj za meni na TV ekranu?', a: 'Ne. Dovoljan je TV s preglednikom; meni se vrti sam, s cijenama i QR kodom.' },
      ],
      cta: { h2: 'Pokažite nam svoju sezonu', text: 'Pokazujemo meni na engleskom i arapskom, ekran za salu i rezervacije s vašim stolovima.' },
    },
  },

  compareHub: {
    meta: {
      title: 'Poređenje aplikacija za QR meni i naručivanje u BiH',
      description:
        'tirumi uz QODY, doXmenu, Taplito, Remaris i domaće aplikacije: šta koja radi, koje cijene objavljuje i gdje je koja jača. Podaci uz linkove i datum.',
    },
    name: 'Poređenje',
    eyebrow: 'Poređenja',
    h1: 'QR meniji, naručivanje sa stola i kase, jedno uz drugo',
    lede: 'Vlasnici često porede proizvode koji rade različit posao: meni na telefonu, naručivanje sa stola ili kasu koja izdaje fiskalni račun. Ova tabela pokazuje šta svaki proizvod kaže o sebi na svojoj stranici i gdje je jači od tiruma.',
    checked: READ,
    table: {
      caption: 'Šta koji proizvod kaže da radi (sa vlastite stranice)',
      cols: ['Proizvod', 'Šta je', 'Gost naručuje s telefona', 'Gost plaća telefonom', 'Ekran za kuhinju ili šank', 'Javna cijena'],
      rows: [
        { name: 'tirumi', cells: ['QR naručivanje, ekrani za kuhinju i šank, aplikacija za konobare, analitika, rezervacije (Sarajevo)', 'Da', 'Ne (nije uključeno)', 'Da', 'Ne, nakon demonstracije'] },
        { name: 'QODY', route: 'vs-qody', cells: ['Platforma za naručivanje i plaćanje (SnowIT, Sarajevo)', 'Da', 'Da, kartica i mobilni novčanici, prema stranici', 'Da, u Pro paketu', 'Ne: provizija od 0,3% do 0,7% prema Uslovima (početna stranica kaže od 0,5%), uz mjesečnu pretplatu po dogovoru'] },
        { name: 'doXmenu', route: 'vs-doxmenu', cells: ['QR meni na 24 jezika, u 10 zemalja', 'Da, kad lokal uključi', 'Nije na pročitanim stranicama', 'Nije navedeno', 'Da: 12,99 do 14,99 EUR mjesečno'] },
        { name: 'Taplito', route: 'vs-taplito', cells: ['QR naručivanje i plaćanje za Hrvatsku', 'Da', 'Da, prema stranici', 'Nije navedeno', 'Da: 100 EUR + PDV mjesečno'] },
        { name: 'Remaris (Monri)', route: 'vs-remaris', cells: ['Ugostiteljska kasa s fiskalnim računom, ručni terminali, kuhinjski ekran', 'Kroz partnerske aplikacije', 'Kroz partnerske aplikacije, npr. Taplito (Hrvatska), prema njihovim stranicama', 'Da', 'Remaris X u Hrvatskoj 59 EUR + PDV mjesečno; u BiH na upit'] },
        { name: 'XPay', cells: ['Naručivanje sa stola, ekrani za kuhinju i šank, telefon konobara ([xpay.ba](https://xpay.ba/))', 'Da', 'Ne još u BiH: „uključujemo čim ga banke u BiH omoguće“', 'Da', 'Da: od 49 KM mjesečno ([cijene](https://xpay.ba/cijene))'] },
        { name: 'ByteFlow', cells: ['Naručivanje sa stola, kuhinjski ekran, telefon konobara ([byteflow.ba](https://byteflow.ba/))', 'Da', 'Ne: konobar donosi terminal', 'Da', 'Da: od 29 KM mjesečno + 100 KM postavljanje'] },
        { name: 'QR Meni (qr-menu.ba)', cells: ['Samo meni ([qr-menu.ba](https://qr-menu.ba/))', 'Ne', 'Ne', 'Ne', 'Da: od 290 KM godišnje + 190 KM postavljanje, s PDV-om'] },
      ],
    },
    method: {
      h2: 'Kako smo poredili',
      paras: [
        'Svaki podatak o drugom proizvodu dolazi s njegove vlastite stranice, pročitane 29. novembra 2026., i ima link ispod. Gdje stranica nešto ne kaže, u tabeli piše „nije na pročitanim stranicama“, a ne nagađanje.',
        'Navodimo gdje je koji proizvod jači od tiruma. Poređenje koje hvali samo autora ne vrijedi čitati i ne pomaže vlasniku da odluči.',
        'Granice tiruma iste su kao na svakoj stranici ovog sajta: nije kasa, ne izdaje fiskalne račune, danas nije povezan s kasom i gosti još ne plaćaju telefonom.',
      ],
    },
    others: {
      h2: 'Drugi proizvodi za koje vlasnici pitaju',
      paras: [
        'Opširnije, s cijenama, u vodičima [Koliko košta digitalni meni i naručivanje u BiH 2026](/bs/vodici/koliko-kosta-digitalni-meni-i-narucivanje-bih-2026/) i [Aplikacije za naručivanje u BiH 2026: poređenje po osam kriterija](/bs/vodici/najbolje-aplikacije-za-narucivanje-bih-2026/).',
        'Velike kase poput RSS-a i SKY POS-a rade drugi posao: tirumi radi pored kase, ne umjesto nje. Kako, piše na stranici [Kasa i fiskalizacija](/bs/kasa-i-fiskalizacija/).',
      ],
    },
    sources: [
      { title: 'QODY, početna stranica i Uslovi korištenja', url: 'https://qody.ba/', publisher: 'SnowIT d.o.o.', read: READ },
      { title: 'doXmenu, cijene', url: 'https://www.doxmenu.com/pricing', publisher: 'doXmenu', read: READ },
      { title: 'Taplito', url: 'https://taplito.com/', publisher: 'LoLa Smart j.d.o.o.', read: READ },
      { title: 'Remaris X', url: 'https://remarisx.com/', publisher: 'Monri Payments d.o.o.', read: READ },
      { title: 'Remaris u BiH', url: 'https://monri.ba/proizvodi/remaris/', publisher: 'Monri', read: READ },
      { title: 'XPay, cijene', url: 'https://xpay.ba/cijene', publisher: 'NoLimitDevelopments FZ-LLC', read: READ },
      { title: 'ByteFlow', url: 'https://byteflow.ba/', publisher: 'ByteFlow', read: READ },
      { title: 'QR Meni', url: 'https://qr-menu.ba/', publisher: 'HA DEV', read: READ },
    ],
    faqTitle: 'Pitanja o izboru',
    faq: [
      { q: 'Koja je razlika između QR menija i QR naručivanja?', a: 'QR meni samo prikazuje meni na telefonu gosta; QR naručivanje šalje i narudžbu kuhinji, šanku i konobarima.' },
      { q: 'Je li tirumi kasa (POS)?', a: 'Nije. tirumi prima narudžbe i vodi ekrane oko njih; kasa i njen fiskalni uređaj i dalje bilježe i štampaju svaku prodaju.' },
      { q: 'Koji od ovih proizvoda omogućavaju gostu da plati telefonom?', a: 'Prema njihovim stranicama, QODY i Taplito; tirumi nema uključeno online plaćanje.' },
    ],
  },

  compare: {
    'vs-qody': {
      meta: {
        title: 'tirumi ili QODY: poređenje aplikacija iz Sarajeva',
        description:
          'tirumi i QODY primaju narudžbe sa stola u BiH. Šta koja radi, kako naplaćuje i gdje je QODY jači, uz linkove pročitane 29. novembra 2026.',
      },
      name: 'tirumi ili QODY',
      competitor: 'QODY',
      cardLine: 'Obje iz Sarajeva, obje primaju narudžbe sa stola; QODY nudi i plaćanje telefonom.',
      eyebrow: 'Poređenje',
      h1: 'tirumi i QODY, jedno uz drugo',
      lede: 'QODY i tirumi su napravljeni u Sarajevu i oba omogućavaju gostu da naruči sa stola bez aplikacije. Razlikuju se po plaćanju, po načinu naplate i po onome što dobija osoblje.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'Izaberite QODY ako vam je najvažnije da gost plati karticom ili mobilnim novčanikom na svom telefonu: njegova stranica kaže da to nudi ([qody.ba](https://qody.ba/)).',
          'Izaberite tirumi ako želite aplikaciju za konobare, ekran za salu, odvojene ekrane za kuhinju i šank, rezervacije i web stranicu lokala u jednom sistemu.',
          'S tirumijem vaša kasa ostaje i izdaje fiskalni račun. Za svako plaćanje telefonom pitajte dobavljača kako se izdaje fiskalni račun.',
        ],
      },
      table: {
        caption: 'tirumi i QODY',
        rows: [
          { label: 'Ko ga pravi', us: 'Horalix d.o.o., Sarajevo', them: 'SnowIT d.o.o., Sarajevo ([Uslovi](https://qody.ba/uvjeti-koristenja/))' },
          { label: 'Naručivanje sa stola', us: 'Da, u pregledniku telefona', them: 'Da, u pregledniku telefona' },
          { label: 'Gost plaća telefonom', us: 'Ne, online plaćanje karticom nije uključeno', them: 'Da: Visa, Mastercard i mobilni novčanici, prema stranici' },
          { label: 'Kuhinjski ekran', us: 'Da, s odvojenim ekranima za kuhinju i šank', them: 'Da, „Kuhinjski displej (KDS)“ u Pro paketu' },
          { label: 'Aplikacija za konobare i ekran za salu', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Poziv konobara, zahtjev za račun', us: 'Da', them: 'Poziv konobara nije na pročitanim stranicama' },
          { label: 'Rezervacije', us: 'Da, s pravilima i privatnom stranicom za svaki zahtjev', them: 'Nije na pročitanim stranicama' },
          { label: 'Jezici menija za goste', us: 'Bosanski, engleski, arapski', them: 'Bosanski, hrvatski, srpski, engleski (višejezični meni u Pro paketu)' },
          { label: 'Kako naplaćuje', us: 'Dogovor nakon demonstracije; nema javnog cjenovnika', them: 'Provizija od 0,3% do 0,7% prema Uslovima (početna stranica kaže od 0,5%), uz mjesečnu pretplatu po dogovoru' },
          { label: 'Isprobavanje', us: 'Ekrani demo restorana na ovom sajtu; demo uživo na zahtjev', them: 'Javni demo za gosta, administraciju i kuhinju' },
        ],
      },
      theyWin: {
        h2: 'Gdje je QODY jači',
        points: [
          'Gost može platiti na svom telefonu karticom ili mobilnim novčanikom, prema njegovoj stranici. tirumi to danas ne nudi.',
          'Meni za goste postoji i na hrvatskom i srpskom, uz bosanski i engleski.',
          'Javni demo za gosta, administraciju i kuhinjski ekran.',
        ],
      },
      weDiffer: {
        h2: 'Po čemu se tirumi razlikuje',
        points: [
          'Aplikacija za konobare i ekran za salu koji pokazuju koji sto zove, čeka ili traži račun.',
          'Odvojeni ekrani za kuhinju i šank, pregled „ukupno danas“ i kratko poništavanje pogrešnog dodira.',
          'Rezervacije, meni na TV ekranu i web stranica lokala u istom sistemu.',
          'Meni na arapskom, zdesna nalijevo.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'Ako većina vaših gostiju želi platiti bez čekanja konobara, a vaša banka ili Monri omogućavaju online plaćanje, plaćanje telefonom u QODY-ju je presudno. Za svako plaćanje telefonom pitajte dobavljača kako se izdaje fiskalni račun.',
          'Ako vam je usko grlo sala (konobari prenose narudžbe, kuhinja i šank se ne vide, bašta se ne vidi), tirumi pokriva više posla osoblja. S tirumijem fiskalni račun ostaje kod vaše kase.',
        ],
      },
      sources: [
        { title: 'QODY, početna stranica', url: 'https://qody.ba/', publisher: 'SnowIT d.o.o.', read: READ },
        { title: 'QODY, Uslovi korištenja (verzija 1.0)', url: 'https://qody.ba/uvjeti-koristenja/', publisher: 'SnowIT d.o.o.', date: '30. juna 2026.', read: READ },
      ],
      faqTitle: 'Pitanja o tirumiju i QODY-ju',
      faq: [
        { q: 'Rade li tirumi i QODY bez aplikacije?', a: 'Da. U oba gost skenira QR kod stola i meni se otvara u pregledniku telefona.' },
        { q: 'Mogu li gosti s tirumijem platiti telefonom kao s QODY-jem?', a: 'Ne. tirumi ima isključeno online plaćanje karticom; gosti plaćaju za stolom gotovinom ili na POS terminalu lokala.' },
        { q: 'Izdaje li tirumi fiskalne račune?', a: 'Ne; izdaju ih vaša kasa i fiskalni uređaj. Za svako plaćanje telefonom pitajte dobavljača kako se izdaje fiskalni račun.' },
      ],
    },

    'vs-doxmenu': {
      meta: {
        title: 'tirumi ili doXmenu: QR meni ili naručivanje sa stola?',
        description:
          'doXmenu je QR meni na 24 jezika od 12,99 EUR mjesečno; tirumi dodaje ekrane za kuhinju, aplikaciju za konobare i rezervacije. Poređenje s njihovih stranica.',
      },
      name: 'tirumi ili doXmenu',
      competitor: 'doXmenu',
      cardLine: 'Meni na 24 jezika s javnom cijenom, ili sistem za kuhinju i salu.',
      eyebrow: 'Poređenje',
      h1: 'tirumi i doXmenu, jedno uz drugo',
      lede: 'doXmenu je QR meni koji se prodaje u mnogo zemalja, s javnom mjesečnom cijenom i mnogo jezika. tirumi je napravljen oko narudžbe nakon menija: ekrani za kuhinju i šank, konobari i brojke za vlasnika.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'Izaberite doXmenu za meni na mnogo jezika po niskoj, javnoj cijeni, s prvim mjesecom besplatno ([cijene](https://www.doxmenu.com/pricing)).',
          'Izaberite tirumi ako narudžbe trebaju stići na ekran kuhinje i šanka i na telefone konobara, uz rezervacije i analitiku za vlasnika.',
        ],
      },
      table: {
        caption: 'tirumi i doXmenu',
        rows: [
          { label: 'Šta je', us: 'Naručivanje, ekrani za kuhinju i šank, aplikacija za konobare, analitika, rezervacije, web stranica', them: 'QR meni; naručivanje za stolom kad ga lokal uključi ([hr FAQ](https://www.doxmenu.com/hr/))' },
          { label: 'Jezici menija za goste', us: 'Bosanski, engleski, arapski', them: '24, uz automatski prevod' },
          { label: 'Poziv konobara, zahtjev za račun', us: 'Da', them: 'Da, kad je uključeno posluživanje za stolom' },
          { label: 'Ekrani za kuhinju i šank', us: 'Da, po mjestu pripreme', them: 'Nije naveden; narudžbe se vide na kontrolnoj ploči' },
          { label: 'Analitika za vlasnika', us: 'Pregled, izvještaji, analiza menija', them: 'Nije navedena kao funkcija' },
          { label: 'Rezervacije i web stranica lokala', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Cijena', us: 'Dogovor nakon demonstracije', them: '14,99 EUR mjesečno, 13,99 uz plaćanje na 6 mjeseci, 12,99 godišnje; prvi mjesec besplatno' },
          { label: 'Promocije u meniju', us: 'Istaknuta jela i akcije', them: 'Baneri i pop-up prozori („Banner ads & promotional pop-ups“)' },
          { label: 'Unos menija', us: 'Novo: uvoz iz Excela, CSV-a, izvoza artikala s kase, PDF-a ili teksta; iz fotografije kad se postavi AI ključ', them: 'Uvoz pomoću AI iz fotografije ili PDF-a' },
        ],
      },
      theyWin: {
        h2: 'Gdje je doXmenu jači',
        points: [
          '24 jezika menija, naspram naša tri.',
          'Javna cijena od 12,99 EUR mjesečno i prvi mjesec besplatno, bez razgovora s prodajom.',
          'Uvoz menija iz fotografije ili PDF-a.',
          'Prisutan u deset zemalja, prema vlastitom brojanju (2.000+ objekata od 2020., njegova tvrdnja).',
        ],
      },
      weDiffer: {
        h2: 'Po čemu se tirumi razlikuje',
        points: [
          'Ekrani za kuhinju i šank po mjestu pripreme, s vremenom čekanja i pregledom „ukupno danas“.',
          'Aplikacija za konobare i ekran za salu; pozivi i zahtjevi za račun stižu pravom konobaru.',
          'Analitika koja poredi sedmice i pokazuje jela koja se gledaju, a ne naručuju.',
          'Rezervacije i web stranica lokala koju pretraživači razumiju.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'Ako vam treba čitljiv meni za turiste, a osoblje i dalje prima narudžbe kao danas, doXmenu, s javnom cijenom i jednostavnim postavljanjem, je lakši izbor.',
          'Ako želite da narudžba sama putuje od stola do kuhinje, šanka i konobara, tirumi je napravljen za to. Zakažite demonstraciju sa svojim menijem.',
        ],
      },
      sources: [
        { title: 'doXmenu, cijene', url: 'https://www.doxmenu.com/pricing', publisher: 'doXmenu', read: READ },
        { title: 'doXmenu za Bosnu i Hercegovinu', url: 'https://www.doxmenu.com/qr-menu/bosnia-herzegovina/', publisher: 'doXmenu', read: READ },
        { title: 'doXmenu na hrvatskom (pitanja o naručivanju za stolom)', url: 'https://www.doxmenu.com/hr/', publisher: 'doXmenu', date: 'septembar 2026.', read: READ },
      ],
      faqTitle: 'Pitanja o tirumiju i doXmenu',
      faq: [
        { q: 'Je li doXmenu jeftiniji od tiruma?', a: 'doXmenu objavljuje 12,99 do 14,99 EUR mjesečno; tirumi još nema javnu cijenu, pa se poređenje može napraviti tek uz ponudu.' },
        { q: 'Ima li doXmenu kuhinjski ekran?', a: 'Njegove stranice pročitane 29. novembra 2026. ga ne navode; narudžbe se vide na kontrolnoj ploči.' },
        { q: 'Koji ima više jezika menija?', a: 'doXmenu, s 24 prema vlastitom brojanju; tirumi ima bosanski, engleski i arapski.' },
      ],
    },

    'vs-taplito': {
      meta: {
        title: 'tirumi ili Taplito: naručivanje sa stola u Hrvatskoj',
        description:
          'Taplito u Hrvatskoj prodaje naručivanje i plaćanje sa stola za 100 EUR + PDV mjesečno i spaja se s kasama; tirumi vodi kuhinju i salu. Podaci uz linkove.',
      },
      name: 'tirumi ili Taplito',
      competitor: 'Taplito',
      cardLine: 'Naručivanje i plaćanje uz vezu s kasom u Hrvatskoj, ili ekrani za kuhinju i salu.',
      eyebrow: 'Poređenje',
      h1: 'tirumi i Taplito, jedno uz drugo',
      lede: 'Taplito je hrvatski proizvod za naručivanje i plaćanje sa stola, povezan s kasom lokala. tirumi takođe prima narudžbe i dodaje ekrane za kuhinju, šank i konobare oko njih.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'U Hrvatskoj izaberite Taplito ako gost treba platiti s telefona, a narudžba stići u vašu kasu Remaris, Teya ili Palion ([taplito.com](https://taplito.com/)).',
          'Izaberite tirumi ako želite ekrane za kuhinju i šank, aplikaciju za konobare, rezervacije i analitiku, i možete prihvatiti da osoblje kuca narudžbe na kasi.',
        ],
      },
      table: {
        caption: 'tirumi i Taplito',
        rows: [
          { label: 'Tržište', us: 'Bosna i Hercegovina; demonstracije za Hrvatsku i Srbiju online', them: 'Hrvatska' },
          { label: 'Naručivanje sa stola', us: 'Da', them: 'Da' },
          { label: 'Gost plaća telefonom', us: 'Ne, nije uključeno', them: 'Da, prema stranici' },
          { label: 'Veza s kasom', us: 'Danas nema', them: 'Remaris, Teya, Palion; ostale na upit' },
          { label: 'Ekrani za kuhinju i šank', us: 'Da', them: 'Nisu navedeni na pročitanim stranicama' },
          { label: 'Aplikacija za konobare i ekran za salu', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Cijena', us: 'Dogovor nakon demonstracije', them: '100 EUR + PDV mjesečno, prvi mjesec besplatno' },
          { label: 'Postavljanje menija', us: 'U administraciji, uz pomoć', them: '„Pošaljite nam meni i složit ćemo vam digitalnu verziju“' },
        ],
      },
      theyWin: {
        h2: 'Gdje je Taplito jači',
        points: [
          'Plaćanje s telefona gosta, prema njegovoj stranici.',
          'Veza s kasom lokala (Remaris, Teya, Palion), pa narudžbe stižu u kasu.',
          'Javna cijena, prvi mjesec besplatno i meni koji vam slože oni.',
          'Hrvatski jezik i hrvatska firma.',
        ],
      },
      weDiffer: {
        h2: 'Po čemu se tirumi razlikuje',
        points: [
          'Ekrani za kuhinju i šank po mjestu pripreme, s vremenom čekanja.',
          'Aplikacija za konobare i ekran za cijelu baštu.',
          'Rezervacije, meni na TV ekranu i web stranica lokala.',
          'Meni na arapskom, zdesna nalijevo.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'U Hrvatskoj, ako vam je kasa Remaris, Teya ili Palion i gost treba platiti za stolom s telefona, Taplito tu vezu danas ima, a tirumi nema.',
          'Ako vam je problem kuhinja i sala, a ne plaćanje, tirumi pokriva više posla osoblja. U Hrvatskoj vaša kasa i dalje fiskalizira svaki račun vašim digitalnim certifikatom.',
        ],
      },
      sources: [{ title: 'Taplito', url: 'https://taplito.com/', publisher: 'LoLa Smart j.d.o.o.', read: READ }],
      faqTitle: 'Pitanja o tirumiju i Taplitu',
      faq: [
        { q: 'Spaja li se tirumi s Remarisom kao Taplito?', a: 'Ne. tirumi danas nema vezu s kasom; Taplito kaže da se spaja s kasama Remaris, Teya i Palion.' },
        { q: 'Koliko košta Taplito?', a: 'Njegova stranica navodi 100 EUR plus PDV mjesečno, uz prvi mjesec besplatno (pročitano 29. novembra 2026.).' },
        { q: 'Je li tirumi dostupan u Hrvatskoj?', a: 'Demonstracije za lokale iz Hrvatske dajemo online ili u Sarajevu. Meni za goste još nema hrvatski, a račune u Hrvatskoj fiskalizira kasa lokala.' },
      ],
    },

    'vs-remaris': {
      meta: {
        title: 'tirumi ili Remaris: aplikacija za naručivanje uz kasu',
        description:
          'Remaris je ugostiteljska kasa s fiskalnim računom; tirumi je QR naručivanje, ekrani i rezervacije bez kase. Gdje koji odgovara, prema Monrijevim stranicama.',
      },
      name: 'tirumi ili Remaris',
      competitor: 'Remaris (Monri)',
      cardLine: 'Certificirana kasa s fiskalnim računom, ili naručivanje i ekrani oko kase.',
      eyebrow: 'Poređenje',
      h1: 'tirumi i Remaris: kasa i sve što se dešava oko nje',
      lede: 'Remaris je Monrijeva ugostiteljska kasa: bilježi prodaju, izdaje fiskalne račune i vodi zalihe. tirumi nije kasa. Prima narudžbe sa stola i vodi ekrane za kuhinju, šank i konobare, pored kase koju koristite.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'Kasa poput Remarisa (ili one koju imate) treba vam u svakom slučaju: ona bilježi prodaju, a fiskalni uređaj izdaje račun.',
          'tirumi dodaje ono što kasa nema: naručivanje s telefona gosta, rezervacije, web stranicu i analizu menija. Danas njih dvoje nisu povezani, pa osoblje kuca narudžbe na kasi.',
        ],
      },
      table: {
        caption: 'tirumi i Remaris',
        rows: [
          { label: 'Šta je', us: 'Naručivanje, ekrani, analitika, rezervacije', them: 'Ugostiteljska kasa („fiskalna blagajna“) s back officeom ([Monri](https://monri.com/products/remaris))' },
          { label: 'Fiskalni računi', us: 'Ne', them: 'Da, to je kasa' },
          { label: 'Zalihe, normativi, nabavka', us: 'Novo: normativi, primke, popis, otpis i trošak namirnica, kao evidencija zaliha (ne knjigovodstvo)', them: 'Da (Remaris Master, prema dokumentaciji)' },
          { label: 'Gost naručuje s telefona', us: 'Da', them: 'Kroz partnerske aplikacije koje se spajaju na nju, npr. [dotyourspot](https://www.dotyourspot.com/en/integrations/remaris) i Taplito' },
          { label: 'Kuhinjski ekran i ručni terminali', us: 'Ekrani za kuhinju i šank; konobari koriste svoje telefone', them: 'Kuhinjski ekran; ručni terminali Orderman i Sunmi' },
          { label: 'Rezervacije i web stranica lokala', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Prihvat kartica', us: 'Bilježi kako je sto platio', them: 'Od iste firme (Monri)' },
          { label: 'Cijena', us: 'Dogovor nakon demonstracije', them: 'Remaris X u Hrvatskoj: 59 EUR + PDV mjesečno s opremom, početna cijena za prvih 100 korisnika; u BiH „personalizirana ponuda“' },
        ],
      },
      theyWin: {
        h2: 'Gdje je Remaris jači',
        points: [
          'To je kasa: izdaje fiskalne račune, a tirumi ne.',
          'Zalihe, normativi, nabavka i ulazni računi u back officeu.',
          'Prihvat kartica i kasa od jedne firme, uz ručne terminale i kuhinjski ekran.',
          'Veličina: Monri kaže da je prešao 10.000 aktivnih kasa u svim svojim proizvodima (njegova tvrdnja, januar 2026.).',
        ],
      },
      weDiffer: {
        h2: 'Po čemu se tirumi razlikuje',
        points: [
          'Gosti naručuju s telefona bez aplikacije; narudžbe stižu kuhinji, šanku i konobarima odjednom.',
          'Meni za goste na bosanskom, engleskom i arapskom.',
          'Rezervacije, meni na TV ekranu i web stranica lokala.',
          'Analitika o tome šta su gosti gledali, ne samo šta je prodano.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'Ovo nije „ili-ili“. Lokalu treba certificirana kasa za račun; Remaris je jedna, a za svoju kasu pitajte njenog proizvođača.',
          'Izaberite tirumi uz svoju kasu ako vam je problem naručivanje i sala. Dok veza s kasom ne postoji, osoblje kuca svaku narudžbu na kasi; to kažemo na svakoj demonstraciji.',
        ],
      },
      sources: [
        { title: 'Remaris, stranica proizvoda', url: 'https://monri.com/products/remaris', publisher: 'Monri', read: READ },
        { title: 'Remaris X', url: 'https://remarisx.com/', publisher: 'Monri Payments d.o.o.', read: READ },
        { title: 'Remaris u BiH', url: 'https://monri.ba/proizvodi/remaris/', publisher: 'Monri', read: READ },
        { title: 'New Remaris system and AI-powered reports', url: 'https://monri.com/new-remaris-system-and-ai-powered-reports-2026/', publisher: 'Monri', date: '19. januara 2026.', read: READ },
        { title: 'Remaris, dokumentacija', url: 'https://docs.monri.com/', publisher: 'Monri', read: READ },
        { title: 'dotyourspot i Remaris', url: 'https://www.dotyourspot.com/en/integrations/remaris', publisher: 'dotyourspot', read: READ },
      ],
      faqTitle: 'Pitanja o tirumiju i Remarisu',
      faq: [
        { q: 'Može li tirumi zamijeniti Remaris?', a: 'Ne. Remaris je kasa koja izdaje fiskalne račune; tirumi nije kasa i radi pored nje.' },
        { q: 'Šalje li tirumi narudžbe u Remaris?', a: 'Danas ne. Veza s kasom još ne postoji, pa osoblje kuca narudžbe na kasi.' },
        { q: 'Koliko košta Remaris?', a: 'Remaris X u Hrvatskoj je naveden po 59 EUR plus PDV mjesečno s opremom; u Bosni i Hercegovini Monri daje cijenu na upit.' },
      ],
    },
  },

  guidesHub: {
    meta: {
      title: 'Vodiči za vlasnike kafića i restorana',
      description:
        'Vodiči za ugostitelje u BiH jednostavnim riječima: fiskalizacija, koliko košta digitalni meni i naručivanje, kako izabrati aplikaciju. S izvorima i datumom.',
    },
    name: 'Vodiči',
    eyebrow: 'Vodiči',
    h1: 'Vodiči za vlasnike, uz izvore',
    lede: 'Zakon, cijene i izbori za kafiće i restorane, napisani iz javnih tekstova i stranica samih proizvođača. Svaki vodič ima autora, datume i svaki izvor.',
    otherTitle: 'Vodiči na drugim jezicima',
    legalNote:
      'Vodiči o zakonu objašnjavaju javne tekstove jednostavnim riječima i nisu pravni savjet. Na pretraživačima se prikazuju tek kad ih pregleda advokat.',
  },
};
