import type { MoreCopy } from '../types';

/**
 * Srpski tekst (latinica, ekavica) za stranice po vrsti lokala, poređenja i vodiče.
 * Srpski standard (meni, ekran, telefon, nedelja, kasa, štampač, dugme, kafa, sto, lokal, sajt).
 * Podaci o drugim proizvodima: njihove stranice, pročitane 29. 11. 2026., uz linkove.
 */
const READ = '2026-11-29';

export const sr: MoreCopy = {
  ui: {
    groups: { venues: 'Za vaš lokal', compare: 'Poređenja', guides: 'Vodiči' },
    navMainLabel: 'Glavni meni',
    aboutCard: { ti: 'ti, gost', mi: 'mi, lokal', builtIn: 'Napravljeno u', menuLanguages: 'Jezici menija', talkTo: 'Kontakt' },
    months: ['januara', 'februara', 'marta', 'aprila', 'maja', 'juna', 'jula', 'avgusta', 'septembra', 'oktobra', 'novembra', 'decembra'],
    dateFormat: '{d}. {month} {y}.',
    guide: {
      by: 'Autor:',
      published: 'Objavljeno',
      reviewed: 'Poslednja provera',
      summary: 'Ukratko',
      contents: 'Na ovoj stranici',
      sources: 'Izvori',
      read: 'pročitano {date}',
      notLegalAdvice: 'Ovo nije pravni savet. Vodič jednostavnim rečima objašnjava javne zakonske tekstove; svoj slučaj proverite s poreskim savetnikom ili advokatom.',
      pendingReview: 'Čeka pregled advokata pre nego što se prikaže na pretraživačima.',
      inLanguage: 'Na jeziku: {lang}',
    },
    compare: {
      criterion: 'Šta smo poredili',
      checked: 'Podaci o drugim proizvodima kako ih objavljuju na svojim sajtovima, pročitani {date}',
      sources: 'Izvori',
      all: 'Sva poređenja',
      open: 'Pročitajte poređenje',
    },
    venue: { services: 'Delovi koje ćete najviše koristiti' },
  },

  venues: {
    'venue-cafe': {
      meta: {
        title: 'QR poručivanje za kafiće i barove',
        description:
          'Kako kafić ili bar radi s tirumijem: gosti poručuju piće sa stola, šank vidi svaku turu, konobari vide ko ih zove. Podešavanje jednostavnim rečima.',
      },
      name: 'Kafići i barovi',
      cardLine: 'Ture pića, puna bašta, jedan šank.',
      eyebrow: 'Za kafiće i barove',
      h1: 'Kafić u kojem sledeća tura sama stigne do šanka',
      lede: 'U kafiću su porudžbine kratke i ponavljaju se: dve kafe, sok, još jedna tura. tirumi omogućava da ih sto pošalje sam, prikaže ih na ekranu za šank i javi konobaru koji sto traži račun.',
      shot: {
        screen: 'kitchen-03-bar',
        alt: 'Ekran za šank: otvorene porudžbine pića po stolu, s vremenom čekanja i stavkama za pripremu.',
        caption: 'Šank vidi samo pića.',
      },
      night: {
        h2: 'Petak uveče u bašti',
        intro: 'Menja se samo ko gde hoda. Gost i dalje ima konobara; konobar prestaje da nosi porudžbine tamo-amo.',
        steps: [
          { when: 'Gosti sedaju', title: 'Skeniraju kod na stolu', text: 'Meni se otvara u pregledaču telefona, bez aplikacije i bez naloga, na bosanskom, engleskom ili arapskom. Upišu ime, a sto se zna iz koda.' },
          { when: 'Prva tura', title: 'Porudžbina ide pravo na šank', text: 'Kafa, sok i pivo pojave se na ekranu za šank s brojem stola i vremenom čekanja. Hrana, ako je imate, ide na ekran kuhinje.' },
          { when: 'Šank završi', title: 'Konobar zna šta nosi', text: 'Kad šank obeleži da je porudžbina spremna, telefon konobara pokaže za koji je sto. Niko ne viče preko bašte.' },
          { when: 'Još jedna tura', title: 'Sto poruči ponovo s iste stranice', text: 'Ukupan iznos se stalno vidi. Gosti koji radije kažu konobaru i dalje mogu; konobar ništa ne unosi dvaput.' },
          { when: 'Polazak', title: 'Jedan dodir traži račun', text: 'Konobar vidi zahtev i iznos, donese račun i POS terminal ili uzme gotovinu, i obeleži kako je sto platio. Fiskalni račun i dalje izdaje vaša kasa, kao i danas.' },
        ],
      },
      setup: {
        h2: 'Šta treba kafiću',
        intro: 'Većina kafića počne s onim što već ima: telefonima, jednim tabletom i kasom koju danas koristi.',
        items: [
          { title: 'QR kod na svakom stolu', text: 'Štampa se iz administracije, po jedan za svaki sto, pa porudžbina stiže s pravim brojem stola. Može i jedan kod na ulazu; tada gost sam upiše broj stola.' },
          { title: 'Tablet na šanku', text: 'Bilo koji tablet s pregledačem pokreće ekran za šank. Mrežni štampač porudžbina je izbor ako šank voli papir.' },
          { title: 'Telefoni konobara', text: 'Ekran za konobare otvara se u pregledaču telefona i može se dodati na početni ekran. Svaki konobar ima svoju prijavu.' },
          { title: 'Vaša kasa ostaje', text: 'Svaki fiskalni račun i dalje izdaje vaša kasa. tirumi danas nije povezan s kasom, pa konobar otkuca ono što je sto poručio.' },
          { title: 'Meni i cene', text: 'Pića, cene i rasprodate stavke uređuju se u administraciji na jednom mestu i menjaju se na svim stolovima odjednom.' },
          { title: 'Delovi za baštu', text: 'Stolove podelite na salu i baštu i dodelite konobare po smeni, da pozivi stignu pravoj osobi.' },
        ],
        note: 'Cena tirumija dogovara se posle demonstracije; javni cenovnik još ne postoji.',
      },
      fits: {
        h2: 'Zašto odgovara kafiću',
        points: [
          { title: 'Kratke porudžbine, mnogo njih', text: 'Na ponovljenim turama konobari gube najviše vremena hodajući. Kad sto sam pošalje drugu turu, ti putevi otpadaju.' },
          { title: 'Bašta koja se ne vidi sa šanka', text: 'Ekran sale pokazuje svaki sto: slobodan, zauzet, zove, traži račun. Konobar radi po spisku, a ne po mahanju.' },
          { title: 'Turisti koji ne čitaju srpski', text: 'Isti meni na engleskom i arapskom pomaže gostima da poruče bez pitanja šta je koje piće.' },
        ],
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije kasa ni ESIR i ne izdaje fiskalne račune; to radi vaša kasa.',
        'Gosti danas ne plaćaju telefonom; plaćaju za stolom gotovinom ili na vašem POS terminalu.',
        'Opcije i dodaci uz piće (ovseno mleko, dupli espreso), porudžbine za poneti s vremenom preuzimanja i zalihe po normativu su novi: napravljeni su i vide se u demu, ali ih još nijedan lokal ne koristi svaki dan.',
        'Meni za goste je danas na bosanskom, engleskom i arapskom; srpski još nije dostupan. Ekrani za osoblje su na engleskom.',
      ],
      services: ['ordering', 'pickup', 'kitchen', 'waiter', 'digital-menu', 'languages', 'stock', 'analytics', 'onboarding'],
      faqTitle: 'Pitanja vlasnika kafića',
      faq: [
        { q: 'Da li gosti moraju da preuzmu aplikaciju da bi poručili u kafiću?', a: 'Ne. Gost skenira QR kod na stolu i meni se otvara u pregledaču telefona. Upiše samo svoje ime.' },
        { q: 'Može li kafić da koristi tirumi samo s telefonom i tabletom?', a: 'Da. Konobari koriste svoje telefone, a šank bilo koji tablet s pregledačem. Mrežni štampač porudžbina nije obavezan.' },
        { q: 'Da li tirumi zamenjuje kasu u kafiću?', a: 'Ne. tirumi prima porudžbine i pokazuje ih šanku i konobarima; svaki fiskalni račun i dalje izdaje vaša kasa.' },
        { q: 'Mogu li gosti i dalje da poruče kod konobara?', a: 'Da. Poručivanje s telefona je dodatni način, a porudžbine koje primi konobar stižu na iste ekrane.' },
      ],
      cta: { h2: 'Pogledajte sledeći petak svog kafića u demonstraciji', text: 'Online ili u Sarajevu pokazujemo meni za goste, ekran za šank i telefon konobara s rasporedom vaših stolova.' },
    },

    'venue-restaurant': {
      meta: {
        title: 'Poručivanje sa stola i kuhinjski ekran za restorane',
        description:
          'Kako restoran radi s tirumijem: jela i napomene stižu na pravi ekran, konobari vide šta je spremno, vlasnik vidi koja jela zarađuju. Podešavanje i granice.',
      },
      name: 'Restorani',
      cardLine: 'Kuhinja i šank, redosled jela, puna sala.',
      eyebrow: 'Za restorane',
      h1: 'Restoran u kojem kuhinja čuje svaki sto odjednom',
      lede: 'U restoranu je najteži tempo: hrana i piće s jednog stola idu na različita mesta, a konobar mora da zna kad su tanjiri spremni. tirumi deli svaku porudžbinu po mestu pripreme i drži sve na istoj stranici.',
      shot: {
        screen: 'kitchen-01-board',
        alt: 'Kuhinjski ekran: porudžbine po stolu sa stavkama, napomenama, alergenima i vremenom čekanja.',
        caption: 'Porudžbine za kuhinju s vremenom čekanja i napomenama.',
      },
      night: {
        h2: 'Puna subotnja večera',
        intro: 'Kuhinja radi sa svog ekrana, šank sa svog, a konobar nosi umesto da prenosi.',
        steps: [
          { when: '19:30', title: 'Sto za šestoro poručuje', text: 'Gosti poručuju s telefona ili kažu konobaru. Glavna jela idu u kuhinju, pića na šank, a kombinacija se deli na oba mesta.' },
          { when: '19:31', title: 'Kuhinja vidi jednu porudžbinu', text: 'Sa stolom, vremenom čekanja, napomenama poput „bez luka“ i alergenima jela. Zbirni pregled pokazuje koliko kojeg jela čeka.' },
          { when: '19:48', title: 'Tanjiri su spremni', text: 'Kuvarice i kuvari obeležavaju stavke kad ih završe; pogrešan dodir može kratko da se poništi. Telefon konobara kaže kojem stolu nosi.' },
          { when: '20:30', title: 'Dezert i kafa', text: 'Kad su glavna jela poslužena, meni može da predloži jedan dezert ili kafu za kraj. Gost predlog može da zatvori.' },
          { when: '21:15', title: 'Račun', text: 'Gost traži račun s telefona. Konobar obeleži gotovinu ili POS terminal; fiskalni račun izdaje vaša kasa, kao i danas.' },
          { when: 'Posle zatvaranja', title: 'Vlasnik čita veče', text: 'Promet po načinu plaćanja, šta je još otvoreno, koliko su porudžbine čekale i koja su jela gledana, a nisu poručena.' },
        ],
      },
      setup: {
        h2: 'Šta treba restoranu',
        intro: 'Ekran za svako mesto pripreme i telefoni koje osoblje već nosi.',
        items: [
          { title: 'Ekran u kuhinji', text: 'Tablet ili monitor s pregledačem. Svako mesto (kuhinja, šank, roštilj ako želite) vidi samo svoje stavke.' },
          { title: 'Mrežni štampači, ako želite papir', text: 'Mrežni štampači Epson i Star štampaju svaku novu porudžbinu na pravom mestu i napravljeni su da svaku odštampaju samo jednom. Kupuje ih lokal; cenu proverite kod prodavca.' },
          { title: 'Telefoni za konobare, monitor za salu', text: 'Konobari dobijaju obaveštenja sa stolova na telefon; monitor za salu pokazuje stanje svakog stola na prvi pogled.' },
          { title: 'Vaša kasa', text: 'Ostaje. tirumi danas nije povezan s kasom, pa osoblje kuca porudžbine kao i do sada.' },
          { title: 'Meni s alergenima i vremenom pripreme', text: 'Uz jelo se prikazuju alergeni, oznake ishrane, porcija i vreme pripreme koje lokal unese, na bosanskom, engleskom i arapskom; osoblje alergije i dalje proverava s gostom.' },
          { title: 'Nabavna cena jela', text: 'Upišite koliko vas jelo košta i analiza menija pokaže koja jela zarađuju, a koja se samo prodaju.' },
        ],
        note: 'Cena tirumija dogovara se posle demonstracije; javni cenovnik još ne postoji.',
      },
      fits: {
        h2: 'Zašto odgovara restoranu',
        points: [
          { title: 'Mesta koja ne razgovaraju', text: 'Kuhinja i šank vide samo svoj deo porudžbine, a kombinacija se podeli između njih.' },
          { title: 'Tempo koji se vidi', text: 'Vreme čekanja na svakoj porudžbini i zbirni pregled pokazuju gde kuhinja kasni pre nego što gosti pitaju.' },
          { title: 'Jela ocenjena brojkama', text: 'Analiza menija pokazuje jela koja se gledaju, a ne poručuju, parove za preporuku i rasprodate stavke, nedeljno, u valuti lokala.' },
        ],
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije kasa ni ESIR i ne izdaje fiskalne račune; to radi vaša kasa.',
        'Opcije i dodaci uz jelo (na primer stepen pečenja ili dodatni sir), zalihe i normativi, sigurnost štampanja i porudžbine za poneti su novi: napravljeni su i vide se u demu, ali ih još nijedan lokal ne koristi svaki dan.',
        'Nema dostave.',
        'Gosti danas ne plaćaju telefonom; online plaćanje karticom nije uključeno.',
      ],
      services: ['kitchen', 'print-safety', 'ordering', 'waiter', 'stock', 'pickup', 'analytics', 'reservations', 'languages'],
      faqTitle: 'Pitanja vlasnika restorana',
      faq: [
        { q: 'Mogu li kuhinja i šank da vide različite delove iste porudžbine?', a: 'Da. Svaka stavka pripada jednom mestu pripreme, pa kuhinja vidi hranu, a šank pića s istog stola.' },
        { q: 'Da li restoranu treba štampač da bi koristio tirumi?', a: 'Ne. Dovoljan je tablet ili monitor s pregledačem; mrežni štampači porudžbina su izbor za mesta koja vole papir.' },
        { q: 'Može li tirumi da šalje porudžbine u našu kasu?', a: 'Danas ne. Veza s kasom (POS) još ne postoji, pa osoblje kuca porudžbine na kasi kao i do sada.' },
        { q: 'Kako tirumi pomaže da odlučite šta ostaje na meniju?', a: 'Pokazuje, po nedelji, koja se jela gledaju, a ne poručuju, šta je rasprodato i, kad upišete nabavnu cenu, koja jela zarađuju.' },
      ],
      cta: { h2: 'Pogledajte kuhinjski ekran sa svojim menijem', text: 'Pošaljite nam meni pre demonstracije, online ili u Sarajevu, i pokazaćemo kako puno veče izgleda na kuhinjskom ekranu i telefonu konobara.' },
    },

    'venue-hotel': {
      meta: {
        title: 'QR meni i poručivanje za hotele i turistička mesta',
        description:
          'Za hotelske restorane, barove u lobiju i lokale s mnogo stranih gostiju: meni na engleskom i arapskom, porudžbine sa stola, rezervacije. Šta radi danas.',
      },
      name: 'Hoteli i turistička mesta',
      cardLine: 'Strani gosti, bar u lobiju, duga sezona.',
      eyebrow: 'Za hotele i turistička mesta',
      h1: 'Meni koji strani gosti razumeju, porudžbine koje osoblje lako prati',
      lede: 'Hotelski restorani, barovi u lobiju i lokali u Beogradu, Novom Sadu ili na planinama služe goste koji ne čitaju srpski, s osobljem koje se menja svake sezone. tirumi svakom stolu daje meni na engleskom ili arapskom, a novom osoblju jednostavne ekrane.',
      shot: {
        screen: 'floor-02-all-tables',
        alt: 'Ekran sale: svaki sto sa svojim stanjem, npr. slobodan, zauzet, hrana spremna, zove ili traži račun.',
        caption: 'Svi stolovi na prvi pogled, i za osoblje koje je novo ove sezone.',
      },
      night: {
        h2: 'Letnje veče s punom baštom',
        intro: 'Mnogo gostiju, mnogo jezika, osoblje koje je počelo ovog meseca.',
        steps: [
          { when: 'Gosti stižu', title: 'Meni na engleskom ili arapskom', text: 'Telefon pokaže meni na engleskom ili arapskom (zdesna nalevo), s alergenima i fotografijama gde ih dodate. Meni je dostupan i na bosanskom.' },
          { when: 'Poručivanje', title: 'Manje objašnjavanja za stolom', text: 'Gosti poručuju s telefona i dodaju napomenu. Kuhinja i šank vide porudžbinu na svojim ekranima.' },
          { when: 'Najveća gužva', title: 'Novo osoblje prati ekran', text: 'Monitor za salu i telefon konobara pokazuju koji sto traži šta. Konobar u prvoj nedelji radi po spisku.' },
          { when: 'Sutra', title: 'Sto za sutra uveče', text: 'Gost pošalje zahtev za rezervaciju; osoba ga potvrdi ili predloži drugo vreme, a gost odgovor vidi na svojoj privatnoj stranici.' },
          { when: 'Kraj sezone', title: 'Šta se prodavalo i kad', text: 'Izveštaji po delu dana i danu pokazuju koji su sati i jela nosili sezonu.' },
        ],
      },
      setup: {
        h2: 'Šta treba hotelskom lokalu ili turističkom mestu',
        intro: 'Isti delovi kao u restoranu, plus oni koji su važni posetiocima.',
        items: [
          { title: 'Meni na engleskom i arapskom', text: 'Mašinski prevod popuni druge jezike iz teksta koji napišete, a polje koje je čovek uredio ne prepisuje se.' },
          { title: 'Meni na TV ekranu', text: 'Uspravni ili položeni TV na ulazu ili u lobiju vrti meni s cenama i QR kodom.' },
          { title: 'Rezervacije s pravilima', text: 'Postavite najraniji i najkasniji termin, najveću grupu i rok najave; zahtevi čekaju da ih osoba odobri.' },
          { title: 'Sajt koji čitaju pretraživači i asistenti', text: 'Svako jelo i stranica za rezervaciju dobiju svoju stranicu na tri jezika, s podacima koje pretraživači razumeju.' },
          { title: 'Više lokala, jedna prijava', text: 'Restoran i bar mogu da rade jedan pored drugog; svaki tim vidi samo svoje, vlasnik vidi oba.' },
          { title: 'Vaša kasa', text: 'Ostaje. tirumi ne izdaje račune i danas nije povezan s kasom.' },
        ],
        note: 'Cena tirumija dogovara se posle demonstracije; javni cenovnik još ne postoji.',
      },
      fits: {
        h2: 'Zašto odgovara hotelima i turističkim mestima',
        points: [
          { title: 'Engleski i arapski na strani gosta', text: 'Gost čita meni na engleskom ili arapskom; osoblje ne mora da prevodi svako jelo za stolom.' },
          { title: 'Sezonsko osoblje', text: 'Ekrani koji pokazuju šta je sledeće pomažu osoblju koje je novo u lokalu.' },
          { title: 'Rezervacije koje čekaju osobu', text: 'Zahtev je zahtev dok ga neko ne odobri, pa lokal zadržava kontrolu nad punom baštom.' },
        ],
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Meni za goste je danas na bosanskom, engleskom i arapskom; srpski još nije dostupan, kao ni nemački, ruski ili turski.',
        'Nema veze s hotelskim sistemima: porudžbina ne može da se doda na račun sobe.',
        'Gosti danas ne plaćaju telefonom; plaćaju za stolom gotovinom ili na vašem POS terminalu.',
        'tirumi ne izdaje fiskalne račune; to radi vaša kasa.',
      ],
      services: ['languages', 'digital-menu', 'reservations', 'website', 'ordering', 'waiter'],
      faqTitle: 'Pitanja hotela i turističkih mesta',
      faq: [
        { q: 'Na kojim jezicima tirumi nudi meni za turiste?', a: 'Na bosanskom, engleskom i arapskom (zdesna nalevo). Drugi jezici još ne postoje.' },
        { q: 'Mogu li hotelski gosti porudžbinu da dodaju na račun sobe?', a: 'Ne. tirumi nije povezan s hotelskim sistemima, pa se porudžbine plaćaju za stolom gotovinom ili POS terminalom.' },
        { q: 'Može li hotel da vodi restoran i bar na jednom nalogu?', a: 'Da. Više lokala radi jedan pored drugog pod jednom prijavom vlasnika, a svaki tim vidi samo svoj lokal.' },
        { q: 'Da li hotelu treba poseban uređaj za meni na TV ekranu?', a: 'Ne. Dovoljan je TV s pregledačem; meni se vrti sam, s cenama i QR kodom.' },
      ],
      cta: { h2: 'Pokažite nam svoju sezonu', text: 'Online ili u Sarajevu pokazujemo meni na engleskom i arapskom, ekran sale i rezervacije s vašim stolovima.' },
    },
  },

  compareHub: {
    meta: {
      title: 'Poređenje aplikacija za QR meni i poručivanje',
      description:
        'tirumi uz QODY, doXmenu, Taplito i Remaris: šta koji proizvod radi, koje cene objavljuje i gde je koji jači. Podaci s njihovih sajtova, uz linkove i datum.',
    },
    name: 'Poređenje',
    eyebrow: 'Poređenja',
    h1: 'QR meniji, poručivanje sa stola i kase, jedno pored drugog',
    lede: 'Vlasnici često porede proizvode koji rade različit posao: meni na telefonu, poručivanje sa stola ili kasu koja izdaje fiskalni račun. Ova tabela pokazuje šta svaki proizvod kaže o sebi na svom sajtu i gde je jači od tirumija.',
    checked: READ,
    table: {
      caption: 'Šta koji proizvod kaže da radi (sa sopstvenog sajta)',
      cols: ['Proizvod', 'Šta je', 'Gost poručuje s telefona', 'Gost plaća telefonom', 'Ekran za kuhinju ili šank', 'Javna cena'],
      rows: [
        { name: 'tirumi', cells: ['QR poručivanje, ekrani za kuhinju i šank, aplikacija za konobare, analitika, rezervacije (Sarajevo)', 'Da', 'Ne (nije uključeno)', 'Da', 'Ne, posle demonstracije'] },
        { name: 'QODY', route: 'vs-qody', cells: ['Platforma za poručivanje i plaćanje (SnowIT, Sarajevo)', 'Da', 'Da, kartica i mobilni novčanici, prema sajtu', 'Da, u paketu Pro', 'Ne: provizija 0,3% do 0,7% prema Uslovima (početna stranica navodi od 0,5%), uz mesečnu pretplatu po dogovoru'] },
        { name: 'doXmenu', route: 'vs-doxmenu', cells: ['QR meni na 24 jezika, u 10 zemalja', 'Da, kad lokal uključi', 'Nije na pročitanim stranicama', 'Nije navedeno', 'Da: 12,99 do 14,99 EUR mesečno'] },
        { name: 'Taplito', route: 'vs-taplito', cells: ['QR poručivanje i plaćanje za Hrvatsku', 'Da', 'Da, prema sajtu', 'Nije navedeno', 'Da: 100 EUR + PDV mesečno'] },
        { name: 'Remaris (Monri)', route: 'vs-remaris', cells: ['Ugostiteljska kasa, ručni terminali, kuhinjski ekran', 'Preko partnerskih aplikacija', 'Preko partnerskih aplikacija, npr. Taplito (Hrvatska), prema njihovim stranicama', 'Da', 'Remaris X u Hrvatskoj 59 EUR + PDV mesečno'] },
      ],
    },
    method: {
      h2: 'Kako smo poredili',
      paras: [
        'Svaki podatak o drugom proizvodu dolazi s njegovog sopstvenog sajta, pročitanog 29. novembra 2026., i ima link ispod. Gde sajt nešto ne kaže, u tabeli piše „nije na pročitanim stranicama“, a ne nagađanje.',
        'Navodimo gde je koji proizvod jači od tirumija. Poređenje koje hvali samo autora ne pomaže vlasniku da odluči.',
        'Granice tirumija iste su kao na svakoj stranici ovog sajta: nije kasa ni ESIR, ne izdaje fiskalne račune, danas nije povezan s kasom i gosti još ne plaćaju telefonom.',
      ],
    },
    others: {
      h2: 'Drugi proizvodi za koje vlasnici pitaju',
      paras: [
        'U Srbiji fiskalni račun izdaje kasa s odobrenim ESIR-om, a neki prodavci kasa za ugostitelje nude i poručivanje sa stola uz svoju kasu. tirumi nije ESIR i radi pored kase koju imate.',
        'Kako tirumi radi uz kasu i šta kaže srpski zakon, piše na stranici [Kasa i fiskalizacija](/sr/kasa-i-fiskalizacija/).',
      ],
    },
    sources: [
      { title: 'QODY, početna stranica i Uslovi korišćenja', url: 'https://qody.ba/', publisher: 'SnowIT d.o.o.', read: READ },
      { title: 'doXmenu, cene', url: 'https://www.doxmenu.com/pricing', publisher: 'doXmenu', read: READ },
      { title: 'Taplito', url: 'https://taplito.com/', publisher: 'LoLa Smart j.d.o.o.', read: READ },
      { title: 'Remaris X', url: 'https://remarisx.com/', publisher: 'Monri Payments d.o.o.', read: READ },
      { title: 'Registar odobrenih elemenata elektronskog fiskalnog uređaja', url: 'https://www.purs.gov.rs/eFiskalizacija/registar-odobrenih-elemenata-efu.html', publisher: 'Poreska uprava Republike Srbije', read: READ },
    ],
    faqTitle: 'Pitanja o izboru',
    faq: [
      { q: 'Koja je razlika između QR menija i QR poručivanja?', a: 'QR meni samo prikazuje meni na telefonu gosta; QR poručivanje šalje i porudžbinu kuhinji, šanku i konobarima.' },
      { q: 'Da li je tirumi kasa (POS) ili ESIR?', a: 'Nije. tirumi prima porudžbine i vodi ekrane oko njih; vaša kasa i dalje izdaje svaki fiskalni račun.' },
      { q: 'Koji od ovih proizvoda omogućavaju gostu da plati telefonom?', a: 'Prema njihovim sajtovima, QODY i Taplito; tirumi nema uključeno online plaćanje.' },
    ],
  },

  compare: {
    'vs-qody': {
      meta: {
        title: 'tirumi ili QODY: poređenje dve aplikacije iz Sarajeva',
        description:
          'tirumi i QODY primaju porudžbine sa stola. Šta koja radi, kako naplaćuje i gde je QODY jači, uz linkove pročitane 29. novembra 2026.',
      },
      name: 'tirumi ili QODY',
      competitor: 'QODY',
      cardLine: 'Obe iz Sarajeva, obe primaju porudžbine sa stola; QODY nudi i plaćanje telefonom.',
      eyebrow: 'Poređenje',
      h1: 'tirumi i QODY, jedan pored drugog',
      lede: 'QODY i tirumi su napravljeni u Sarajevu i oba omogućavaju gostu da poruči sa stola bez aplikacije. Razlikuju se po plaćanju, po načinu naplate i po onome što dobija osoblje.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'Izaberite QODY ako vam je najvažnije da gost plati karticom ili mobilnim novčanikom na svom telefonu: njegov sajt kaže da to nudi ([qody.ba](https://qody.ba/)).',
          'Izaberite tirumi ako želite aplikaciju za konobare, ekran sale, odvojene ekrane za kuhinju i šank, rezervacije i sajt lokala u jednom sistemu.',
          'U Srbiji fiskalni račun izdaje odobreni ESIR lokala; tirumi ga ne izdaje.',
        ],
      },
      table: {
        caption: 'tirumi i QODY',
        rows: [
          { label: 'Ko ga pravi', us: 'Horalix d.o.o., Sarajevo', them: 'SnowIT d.o.o., Sarajevo ([Uslovi](https://qody.ba/uvjeti-koristenja/))' },
          { label: 'Poručivanje sa stola', us: 'Da, u pregledaču telefona', them: 'Da, u pregledaču telefona' },
          { label: 'Gost plaća telefonom', us: 'Ne, online plaćanje karticom nije uključeno', them: 'Da: Visa, Mastercard i mobilni novčanici, prema sajtu' },
          { label: 'Kuhinjski ekran', us: 'Da, s odvojenim ekranima za kuhinju i šank', them: 'Da, „Kuhinjski displej (KDS)“ u paketu Pro' },
          { label: 'Aplikacija za konobare i ekran sale', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Rezervacije', us: 'Da, s pravilima i privatnom stranicom za svaki zahtev', them: 'Nije na pročitanim stranicama' },
          { label: 'Jezici menija za goste', us: 'Bosanski, engleski, arapski', them: 'Bosanski, hrvatski, srpski, engleski (višejezični meni u paketu Pro)' },
          { label: 'Kako naplaćuje', us: 'Dogovor posle demonstracije; nema javnog cenovnika', them: 'Provizija 0,3% do 0,7% prema Uslovima (početna stranica navodi od 0,5%) i mesečna pretplata po dogovoru' },
        ],
      },
      theyWin: {
        h2: 'Gde je QODY jači',
        points: [
          'Gost može da plati na svom telefonu karticom ili mobilnim novčanikom, prema njegovom sajtu. tirumi to danas ne nudi.',
          'Meni za goste postoji i na srpskom, uz bosanski, hrvatski i engleski.',
          'Javni demo za gosta, administraciju i kuhinjski ekran.',
        ],
      },
      weDiffer: {
        h2: 'Po čemu se tirumi razlikuje',
        points: [
          'Aplikacija za konobare i ekran sale koji pokazuju koji sto zove, čeka ili traži račun.',
          'Odvojeni ekrani za kuhinju i šank, zbirni pregled i kratko poništavanje pogrešnog dodira.',
          'Rezervacije, meni na TV ekranu i sajt lokala u istom sistemu.',
          'Meni na arapskom, zdesna nalevo.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'Ako većina vaših gostiju želi da plati bez čekanja konobara, plaćanje telefonom u QODY-ju je presudno. Za svako plaćanje telefonom s računovođom proverite kako se izdaje fiskalni račun.',
          'Ako vam je usko grlo sala (konobari prenose porudžbine, kuhinja i šank se ne vide, bašta se ne vidi), tirumi pokriva više posla osoblja.',
        ],
      },
      sources: [
        { title: 'QODY, početna stranica', url: 'https://qody.ba/', publisher: 'SnowIT d.o.o.', read: READ },
        { title: 'QODY, Uslovi korišćenja (verzija 1.0)', url: 'https://qody.ba/uvjeti-koristenja/', publisher: 'SnowIT d.o.o.', date: '30. juna 2026.', read: READ },
      ],
      faqTitle: 'Pitanja o tirumiju i QODY-ju',
      faq: [
        { q: 'Da li tirumi i QODY rade bez aplikacije?', a: 'Da. U oba gost skenira QR kod stola i meni se otvara u pregledaču telefona.' },
        { q: 'Mogu li gosti s tirumijem da plate telefonom kao s QODY-jem?', a: 'Ne. tirumi ima isključeno online plaćanje karticom; gosti plaćaju za stolom gotovinom ili na POS terminalu lokala.' },
        { q: 'Da li tirumi izdaje fiskalne račune?', a: 'tirumi ne izdaje; to radi vaša kasa, s odobrenim ESIR-om.' },
      ],
    },

    'vs-doxmenu': {
      meta: {
        title: 'tirumi ili doXmenu: QR meni ili poručivanje sa stola?',
        description:
          'doXmenu je QR meni na 24 jezika od 12,99 EUR mesečno; tirumi dodaje ekrane za kuhinju, aplikaciju za konobare i rezervacije. Poređenje s njihovih sajtova.',
      },
      name: 'tirumi ili doXmenu',
      competitor: 'doXmenu',
      cardLine: 'Meni na 24 jezika s javnom cenom, ili sistem za kuhinju i salu.',
      eyebrow: 'Poređenje',
      h1: 'tirumi i doXmenu, jedan pored drugog',
      lede: 'doXmenu je QR meni koji se prodaje u mnogo zemalja, s javnom mesečnom cenom i mnogo jezika. tirumi je napravljen oko porudžbine posle menija: ekrani za kuhinju i šank, konobari i brojke za vlasnika.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'Izaberite doXmenu za meni na mnogo jezika po niskoj, javnoj ceni, s prvim mesecom besplatno ([cene](https://www.doxmenu.com/pricing)).',
          'Izaberite tirumi ako porudžbine treba da stignu na ekran kuhinje i šanka i na telefone konobara, uz rezervacije i analitiku za vlasnika.',
        ],
      },
      table: {
        caption: 'tirumi i doXmenu',
        rows: [
          { label: 'Šta je', us: 'Poručivanje, ekrani za kuhinju i šank, aplikacija za konobare, analitika, rezervacije, sajt', them: 'QR meni; poručivanje za stolom kad ga lokal uključi ([FAQ](https://www.doxmenu.com/hr/))' },
          { label: 'Jezici menija za goste', us: 'Bosanski, engleski, arapski', them: '24, uz automatski prevod' },
          { label: 'Poziv konobara, zahtev za račun', us: 'Da', them: 'Da, kad je uključeno služenje za stolom' },
          { label: 'Ekrani za kuhinju i šank', us: 'Da, po mestu pripreme', them: 'Nije naveden; porudžbine se vide na kontrolnoj tabli' },
          { label: 'Analitika za vlasnika', us: 'Pregled, izveštaji, analiza menija', them: 'Nije navedena kao funkcija' },
          { label: 'Rezervacije i sajt lokala', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Cena', us: 'Dogovor posle demonstracije', them: '14,99 EUR mesečno, 13,99 uz plaćanje na 6 meseci, 12,99 godišnje; prvi mesec besplatno' },
          { label: 'Promocije u meniju', us: 'Istaknuta jela i akcije', them: 'Baneri i iskačuće promocije („Banner ads & promotional pop-ups“)' },
          { label: 'Uvoz menija', us: 'Novo: iz Excela, CSV-a, izvoza artikala s kase, PDF-a ili teksta; iz fotografije kad se podesi AI ključ', them: 'AI uvoz iz fotografija ili PDF-a' },
        ],
      },
      theyWin: {
        h2: 'Gde je doXmenu jači',
        points: [
          '24 jezika menija, naspram naša tri.',
          'Javna cena od 12,99 EUR mesečno i prvi mesec besplatno, bez razgovora s prodajom.',
          'Uvoz menija iz fotografije ili PDF-a.',
          'Prisutan u deset zemalja, prema sopstvenom brojanju (2.000+ objekata od 2020., njegova tvrdnja).',
        ],
      },
      weDiffer: {
        h2: 'Po čemu se tirumi razlikuje',
        points: [
          'Ekrani za kuhinju i šank po mestu pripreme, s vremenom čekanja i zbirnim pregledom.',
          'Aplikacija za konobare i ekran sale; pozivi i zahtevi za račun stižu pravom konobaru.',
          'Analitika koja poredi nedelje i pokazuje jela koja se gledaju, a ne poručuju.',
          'Rezervacije i sajt lokala koji pretraživači razumeju.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'Ako vam treba čitljiv meni za turiste, a osoblje i dalje prima porudžbine kao danas, doXmenu, s javnom cenom i jednostavnim podešavanjem, lakši je izbor.',
          'Ako želite da porudžbina sama putuje od stola do kuhinje, šanka i konobara, tirumi je napravljen za to. Zakažite demonstraciju sa svojim menijem.',
        ],
      },
      sources: [
        { title: 'doXmenu, cene', url: 'https://www.doxmenu.com/pricing', publisher: 'doXmenu', read: READ },
        { title: 'doXmenu na hrvatskom (pitanja o poručivanju za stolom)', url: 'https://www.doxmenu.com/hr/', publisher: 'doXmenu', date: 'septembar 2026.', read: READ },
      ],
      faqTitle: 'Pitanja o tirumiju i doXmenu',
      faq: [
        { q: 'Da li je doXmenu jeftiniji od tirumija?', a: 'doXmenu objavljuje 12,99 do 14,99 EUR mesečno; tirumi još nema javnu cenu, pa poređenje može da se napravi tek uz ponudu.' },
        { q: 'Da li doXmenu ima kuhinjski ekran?', a: 'Njegove stranice pročitane 29. novembra 2026. ga ne navode; porudžbine se vide na kontrolnoj tabli.' },
        { q: 'Koji ima više jezika menija?', a: 'doXmenu, s 24 prema sopstvenom brojanju; tirumi ima bosanski, engleski i arapski.' },
      ],
    },

    'vs-taplito': {
      meta: {
        title: 'tirumi ili Taplito: poručivanje sa stola i plaćanje',
        description:
          'Taplito u Hrvatskoj prodaje poručivanje i plaćanje sa stola za 100 EUR + PDV mesečno i povezuje se s kasama; tirumi vodi kuhinju i salu. Podaci uz linkove.',
      },
      name: 'tirumi ili Taplito',
      competitor: 'Taplito',
      cardLine: 'Poručivanje i plaćanje uz vezu s kasom u Hrvatskoj, ili ekrani za kuhinju i salu.',
      eyebrow: 'Poređenje',
      h1: 'tirumi i Taplito, jedan pored drugog',
      lede: 'Taplito je hrvatski proizvod za poručivanje i plaćanje sa stola, povezan s kasom lokala. tirumi takođe prima porudžbine i oko njih dodaje ekrane za kuhinju, šank i konobare.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'Taplito radi u Hrvatskoj, s kasama Remaris, Teya i Palion, i nudi plaćanje s telefona gosta ([taplito.com](https://taplito.com/)). Na njegovom sajtu nije navedeno da radi u Srbiji.',
          'Izaberite tirumi ako želite ekrane za kuhinju i šank, aplikaciju za konobare, rezervacije i analitiku, i možete da prihvatite da osoblje kuca porudžbine na kasi.',
        ],
      },
      table: {
        caption: 'tirumi i Taplito',
        rows: [
          { label: 'Tržište', us: 'Bosna i Hercegovina; demonstracije za Srbiju online ili u Sarajevu', them: 'Hrvatska' },
          { label: 'Poručivanje sa stola', us: 'Da', them: 'Da' },
          { label: 'Gost plaća telefonom', us: 'Ne, nije uključeno', them: 'Da, prema sajtu' },
          { label: 'Veza s kasom', us: 'Danas nema', them: 'Remaris, Teya, Palion; ostale na upit' },
          { label: 'Ekrani za kuhinju i šank', us: 'Da', them: 'Nisu navedeni na pročitanim stranicama' },
          { label: 'Aplikacija za konobare i ekran sale', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Cena', us: 'Dogovor posle demonstracije', them: '100 EUR + PDV mesečno, prvi mesec besplatno' },
        ],
      },
      theyWin: {
        h2: 'Gde je Taplito jači',
        points: [
          'Plaćanje s telefona gosta, prema njegovom sajtu.',
          'Veza s kasom lokala (Remaris, Teya, Palion), pa porudžbine stižu u kasu.',
          'Javna cena, prvi mesec besplatno i meni koji vam slože oni.',
        ],
      },
      weDiffer: {
        h2: 'Po čemu se tirumi razlikuje',
        points: [
          'Ekrani za kuhinju i šank po mestu pripreme, s vremenom čekanja.',
          'Aplikacija za konobare i ekran za celu baštu.',
          'Rezervacije, meni na TV ekranu i sajt lokala.',
          'Meni na arapskom, zdesna nalevo.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'Za lokal u Hrvatskoj s kasom Remaris, Teya ili Palion, gde gost treba da plati s telefona, Taplito tu vezu danas ima, a tirumi nema.',
          'Ako vam je problem kuhinja i sala, a ne plaćanje, tirumi pokriva više posla osoblja. U Srbiji fiskalni račun i dalje izdaje vaša kasa s odobrenim ESIR-om.',
        ],
      },
      sources: [{ title: 'Taplito', url: 'https://taplito.com/', publisher: 'LoLa Smart j.d.o.o.', read: READ }],
      faqTitle: 'Pitanja o tirumiju i Taplitu',
      faq: [
        { q: 'Da li se tirumi povezuje s Remarisom kao Taplito?', a: 'Ne. tirumi danas nema vezu s kasom; Taplito kaže da se povezuje s kasama Remaris, Teya i Palion.' },
        { q: 'Koliko košta Taplito?', a: 'Njegov sajt navodi 100 EUR plus PDV mesečno, uz prvi mesec besplatno (pročitano 29. novembra 2026.).' },
        { q: 'Mogu li lokali u Srbiji da koriste tirumi?', a: 'Za lokale u Srbiji radimo demonstracije online ili u Sarajevu. Meni za goste još nije na srpskom, a fiskalni račun izdaje odobreni ESIR lokala.' },
      ],
    },

    'vs-remaris': {
      meta: {
        title: 'tirumi ili Remaris: aplikacija za poručivanje uz kasu',
        description:
          'Remaris je ugostiteljska kasa s fiskalnim računom; tirumi je QR poručivanje, ekrani i rezervacije bez kase. Gde koji odgovara, prema Monrijevim stranicama.',
      },
      name: 'tirumi ili Remaris',
      competitor: 'Remaris (Monri)',
      cardLine: 'Kasa s fiskalnim računom, ili poručivanje i ekrani oko kase.',
      eyebrow: 'Poređenje',
      h1: 'tirumi i Remaris: kasa i sve što se dešava oko nje',
      lede: 'Remaris je Monrijeva ugostiteljska kasa: beleži prodaju, izdaje fiskalne račune i vodi zalihe. tirumi nije kasa. Prima porudžbine sa stola i vodi ekrane za kuhinju, šank i konobare, pored kase koju koristite.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'Kasa koja izdaje fiskalni račun treba vam u svakom slučaju; u Srbiji to mora biti kasa s odobrenim ESIR-om.',
          'tirumi dodaje ono što kasa nema: poručivanje s telefona gosta, rezervacije, sajt i analizu menija. Danas njih dvoje nisu povezani, pa osoblje kuca porudžbine na kasi.',
        ],
      },
      table: {
        caption: 'tirumi i Remaris',
        rows: [
          { label: 'Šta je', us: 'Poručivanje, ekrani, analitika, rezervacije', them: 'Ugostiteljska kasa s back officeom ([Monri](https://monri.com/products/remaris))' },
          { label: 'Fiskalni računi', us: 'Ne', them: 'Da, to je kasa (Hrvatska i BiH, prema Monriju)' },
          { label: 'Zalihe, normativi, nabavka', us: 'Novo: normativi, prijem robe, popis, otpis i trošak namirnica, kao evidencija zaliha (nije knjigovodstvo)', them: 'Da (Remaris Master, prema dokumentaciji)' },
          { label: 'Gost poručuje s telefona', us: 'Da', them: 'Preko partnerskih aplikacija koje se povezuju na nju, npr. [dotyourspot](https://www.dotyourspot.com/en/integrations/remaris) i Taplito' },
          { label: 'Kuhinjski ekran i ručni terminali', us: 'Ekrani za kuhinju i šank; konobari koriste svoje telefone', them: 'Kuhinjski ekran; ručni terminali Orderman i Sunmi' },
          { label: 'Rezervacije i sajt lokala', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Cena', us: 'Dogovor posle demonstracije', them: 'Remaris X u Hrvatskoj: 59 EUR + PDV mesečno s opremom, početna cena za prvih 100 korisnika' },
        ],
      },
      theyWin: {
        h2: 'Gde je Remaris jači',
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
          'Gosti poručuju s telefona bez aplikacije; porudžbine stižu kuhinji, šanku i konobarima odjednom.',
          'Meni za goste na bosanskom, engleskom i arapskom.',
          'Rezervacije, meni na TV ekranu i sajt lokala.',
          'Analitika o tome šta su gosti gledali, ne samo šta je prodato.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'Ovo nije „ili-ili“. Lokalu treba kasa koja izdaje fiskalni račun; u Srbiji to je kasa s odobrenim ESIR-om, upisanim u registar Poreske uprave.',
          'Izaberite tirumi uz svoju kasu ako vam je problem poručivanje i sala. Dok veza s kasom ne postoji, osoblje kuca svaku porudžbinu na kasi; to kažemo na svakoj demonstraciji.',
        ],
      },
      sources: [
        { title: 'Remaris, stranica proizvoda', url: 'https://monri.com/products/remaris', publisher: 'Monri', read: READ },
        { title: 'Remaris X', url: 'https://remarisx.com/', publisher: 'Monri Payments d.o.o.', read: READ },
        { title: 'New Remaris system and AI-powered reports', url: 'https://monri.com/new-remaris-system-and-ai-powered-reports-2026/', publisher: 'Monri', date: '19. januara 2026.', read: READ },
        { title: 'Remaris, dokumentacija', url: 'https://docs.monri.com/', publisher: 'Monri', read: READ },
        { title: 'Registar odobrenih elemenata elektronskog fiskalnog uređaja', url: 'https://www.purs.gov.rs/eFiskalizacija/registar-odobrenih-elemenata-efu.html', publisher: 'Poreska uprava Republike Srbije', read: READ },
      ],
      faqTitle: 'Pitanja o tirumiju i Remarisu',
      faq: [
        { q: 'Može li tirumi da zameni Remaris?', a: 'Ne. Remaris je kasa koja izdaje fiskalne račune; tirumi nije kasa i radi pored nje.' },
        { q: 'Da li tirumi šalje porudžbine u Remaris?', a: 'Danas ne. Veza s kasom još ne postoji, pa osoblje kuca porudžbine na kasi.' },
        { q: 'Da li je Remaris odobren ESIR u Srbiji?', a: 'Na stranicama koje smo pročitali to ne piše; proverite naziv u registru odobrenih elemenata Poreske uprave.' },
      ],
    },
  },

  guidesHub: {
    meta: {
      title: 'Vodiči za vlasnike kafića i restorana u regionu',
      description:
        'Vodiči za ugostitelje jednostavnim rečima: fiskalizacija, koliko košta digitalni meni i poručivanje, kako izabrati aplikaciju. Svaki s autorom, datumom i izvorima.',
    },
    name: 'Vodiči',
    eyebrow: 'Vodiči',
    h1: 'Vodiči za ugostitelje, uz izvore',
    lede: 'Zakon, cene i izbori za kafiće i restorane, napisani iz javnih tekstova i sajtova samih proizvođača. Vodiči na srpskom još ne postoje; ispod su oni na bosanskom, hrvatskom i engleskom, koje srpski čitaoci lako prate.',
    otherTitle: 'Vodiči na drugim jezicima',
    legalNote:
      'Vodiči o zakonu jednostavnim rečima objašnjavaju javne tekstove i nisu pravni savet. Na pretraživačima se prikazuju tek kad ih pregleda advokat.',
  },
};
