import type { MoreCopy } from '../types';

/**
 * Hrvatski tekst za stranice po vrsti objekta, usporedbe i vodiče.
 * Hrvatski standard (jelovnik, zaslon, mobitel, tjedan, blagajna, pisač, gumb, kava, stol, objekt).
 * Novac u EUR. Podaci o drugim proizvodima: njihove stranice, pročitane 29. 11. 2026., uz poveznice.
 */
const READ = '2026-11-29';

export const hr: MoreCopy = {
  ui: {
    groups: { venues: 'Za vaš objekt', compare: 'Usporedbe', guides: 'Vodiči' },
    navMainLabel: 'Glavni izbornik',
    aboutCard: { ti: 'ti, gost', mi: 'mi, objekt', builtIn: 'Napravljeno u', menuLanguages: 'Jezici jelovnika', talkTo: 'Kontakt' },
    months: ['siječnja', 'veljače', 'ožujka', 'travnja', 'svibnja', 'lipnja', 'srpnja', 'kolovoza', 'rujna', 'listopada', 'studenoga', 'prosinca'],
    dateFormat: '{d}. {month} {y}.',
    guide: {
      by: 'Autor:',
      published: 'Objavljeno',
      reviewed: 'Zadnja provjera',
      summary: 'Ukratko',
      contents: 'Na ovoj stranici',
      sources: 'Izvori',
      read: 'pročitano {date}',
      notLegalAdvice: 'Ovo nije pravni savjet. Vodič jednostavnim riječima objašnjava javne zakonske tekstove; svoj slučaj provjerite s poreznim savjetnikom ili odvjetnikom.',
      pendingReview: 'Čeka pregled odvjetnika prije nego što se prikaže na tražilicama.',
      inLanguage: 'Na jeziku: {lang}',
    },
    compare: {
      criterion: 'Što smo usporedili',
      checked: 'Podaci o drugim proizvodima kako ih objavljuju na svojim stranicama, pročitani {date}',
      sources: 'Izvori',
      all: 'Sve usporedbe',
      open: 'Pročitajte usporedbu',
    },
    venue: { services: 'Dijelovi koje ćete najviše koristiti' },
  },

  venues: {
    'venue-cafe': {
      meta: {
        title: 'Naručivanje s QR kodom za kafiće i barove',
        description:
          'Kako kafić ili bar radi s tirumijem: gosti naručuju piće sa stola, šank vidi svaku rundu, konobari vide tko ih zove. Postavljanje jednostavnim riječima.',
      },
      name: 'Kafići i barovi',
      cardLine: 'Runde pića, puna terasa, jedan šank.',
      eyebrow: 'Za kafiće i barove',
      h1: 'Kafić u kojem sljedeća runda sama stigne do šanka',
      lede: 'U kafiću su narudžbe kratke i ponavljaju se: dvije kave, sok, još jedna runda. tirumi omogućuje da ih stol pošalje sam, prikaže ih na zaslonu za šank i javi konobaru koji stol traži račun.',
      shot: {
        screen: 'kitchen-03-bar',
        alt: 'Zaslon za šank: otvorene narudžbe pića po stolu, s vremenom čekanja i stavkama za pripremu.',
        caption: 'Šank vidi samo pića.',
      },
      night: {
        h2: 'Petak navečer na terasi',
        intro: 'Mijenja se samo tko gdje hoda. Gost i dalje ima konobara; konobar prestaje nositi narudžbe amo-tamo.',
        steps: [
          { when: 'Gosti sjedaju', title: 'Skeniraju kod na stolu', text: 'Jelovnik se otvara u pregledniku mobitela, bez aplikacije i bez računa, na bosanskom, engleskom ili arapskom. Upišu ime, a stol se zna iz koda.' },
          { when: 'Prva runda', title: 'Narudžba ide ravno na šank', text: 'Kava, sok i pivo pojave se na zaslonu za šank s brojem stola i vremenom čekanja. Hrana, ako je imate, ide na zaslon kuhinje.' },
          { when: 'Šank završi', title: 'Konobar zna što nosi', text: 'Kad šank označi da je narudžba spremna, mobitel konobara pokaže za koji je stol. Nitko ne viče preko terase.' },
          { when: 'Još jedna runda', title: 'Stol naruči ponovno s iste stranice', text: 'Ukupan iznos stalno je vidljiv. Gosti koji radije kažu konobaru i dalje mogu; konobar ništa ne unosi dvaput.' },
          { when: 'Odlazak', title: 'Jedan dodir traži račun', text: 'Konobar vidi zahtjev i iznos, donese račun i terminal za kartice ili uzme gotovinu, i označi kako je stol platio. Fiskalizirani račun i dalje izdaje vaša blagajna, kao i danas.' },
        ],
      },
      setup: {
        h2: 'Što treba kafiću',
        intro: 'Većina kafića počne s onim što već ima: mobitelima, jednim tabletom i blagajnom koju danas koristi.',
        items: [
          { title: 'QR kod na svakom stolu', text: 'Ispisuje se iz administracije, po jedan za svaki stol, pa narudžba stiže s pravim brojem stola. Može i jedan kod na ulazu; tada gost sam upiše broj stola.' },
          { title: 'Tablet na šanku', text: 'Bilo koji tablet s preglednikom pokreće zaslon za šank. Mrežni pisač narudžbi je izbor ako šank voli papir.' },
          { title: 'Mobiteli konobara', text: 'Zaslon za konobare otvara se u pregledniku mobitela i može se dodati na početni zaslon. Svaki konobar ima svoju prijavu.' },
          { title: 'Vaša blagajna ostaje', text: 'Svaki račun i dalje izdaje i fiskalizira vaša blagajna. tirumi danas nije povezan s blagajnom, pa konobar unese ono što je stol naručio.' },
          { title: 'Jelovnik i cijene', text: 'Pića, cijene i rasprodane stavke uređuju se u administraciji na jednom mjestu i mijenjaju se na svim stolovima odjednom.' },
          { title: 'Dijelovi za terasu', text: 'Stolove podijelite na unutra i terasu i dodijelite konobare po smjeni, da pozivi stignu pravoj osobi.' },
        ],
        note: 'Cijena tirumija dogovara se nakon demonstracije; javni cjenik još ne postoji.',
      },
      fits: {
        h2: 'Zašto odgovara kafiću',
        points: [
          { title: 'Kratke narudžbe, mnogo njih', text: 'Na ponovljenim rundama konobari gube najviše vremena hodajući. Kad stol sam pošalje drugu rundu, ti putevi otpadaju.' },
          { title: 'Terasa koja se ne vidi sa šanka', text: 'Zaslon sale pokazuje svaki stol: slobodan, zauzet, zove, traži račun. Konobar radi po popisu, a ne po mahanju.' },
          { title: 'Turisti koji ne čitaju hrvatski', text: 'Isti jelovnik na engleskom i arapskom pomaže gostima da naruče bez pitanja što je koje piće.' },
        ],
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije blagajna i ne izdaje ni ne fiskalizira račune; to radi vaša blagajna.',
        'Gosti danas ne plaćaju mobitelom; plaćaju za stolom gotovinom ili na vašem terminalu za kartice.',
        'Opcije i dodaci uz piće (zobeno mlijeko, dupli espresso), narudžbe za van s vremenom preuzimanja i zalihe po normativu novi su: izgrađeni i u demu, ali još nisu u svakodnevnoj upotrebi u nekom objektu.',
        'Jelovnik za goste danas je na bosanskom, engleskom i arapskom; hrvatska verzija zasad ne postoji, pa objekt i dalje treba cjenik na hrvatskom jeziku. Zasloni za osoblje su na engleskom.',
      ],
      services: ['ordering', 'pickup', 'kitchen', 'waiter', 'digital-menu', 'languages', 'stock', 'analytics', 'onboarding'],
      faqTitle: 'Pitanja vlasnika kafića',
      faq: [
        { q: 'Moraju li gosti preuzeti aplikaciju da bi naručili u kafiću?', a: 'Ne. Gost skenira QR kod na stolu i jelovnik se otvara u pregledniku mobitela. Upiše samo svoje ime.' },
        { q: 'Može li kafić koristiti tirumi samo s mobitelom i tabletom?', a: 'Da. Konobari koriste svoje mobitele, a šank bilo koji tablet s preglednikom. Mrežni pisač narudžbi nije obavezan.' },
        { q: 'Zamjenjuje li tirumi blagajnu u kafiću?', a: 'Ne. tirumi prima narudžbe i pokazuje ih šanku i konobarima; svaki račun i dalje izdaje i fiskalizira vaša blagajna.' },
        { q: 'Mogu li gosti i dalje naručiti kod konobara?', a: 'Da. Naručivanje s mobitela je dodatni način, a narudžbe koje primi konobar stižu na iste zaslone.' },
      ],
      cta: { h2: 'Pogledajte sljedeći petak svog kafića u demonstraciji', text: 'Online ili u Sarajevu pokazujemo jelovnik za goste, zaslon za šank i mobitel konobara s rasporedom vaših stolova.' },
    },

    'venue-restaurant': {
      meta: {
        title: 'Naručivanje sa stola i zaslon za kuhinju u restoranu',
        description:
          'Kako restoran radi s tirumijem: jela i napomene stižu na pravi zaslon, konobari vide što je spremno, vlasnik vidi koja jela zarađuju. Postavljanje i granice.',
      },
      name: 'Restorani',
      cardLine: 'Kuhinja i šank, slijed jela, puna sala.',
      eyebrow: 'Za restorane',
      h1: 'Restoran u kojem kuhinja čuje svaki stol odjednom',
      lede: 'U restoranu je najteži ritam: hrana i piće s jednog stola idu na različita mjesta, a konobar mora znati kad su tanjuri spremni. tirumi dijeli svaku narudžbu po mjestu pripreme i drži sve na istoj stranici.',
      shot: {
        screen: 'kitchen-01-board',
        alt: 'Zaslon u kuhinji: narudžbe po stolu sa stavkama, napomenama, alergenima i vremenom čekanja.',
        caption: 'Narudžbe za kuhinju s vremenom čekanja i napomenama.',
      },
      night: {
        h2: 'Puna subotnja večera',
        intro: 'Kuhinja radi sa svog zaslona, šank sa svog, a konobar nosi umjesto da prenosi.',
        steps: [
          { when: '19:30', title: 'Stol za šestero naručuje', text: 'Gosti naručuju s mobitela ili kažu konobaru. Glavna jela idu u kuhinju, pića na šank, a kombinacija se dijeli na oba mjesta.' },
          { when: '19:31', title: 'Kuhinja vidi jednu narudžbu', text: 'Sa stolom, vremenom čekanja, napomenama poput „bez luka“ i alergenima jela. Zbirni pregled pokazuje koliko kojeg jela čeka.' },
          { when: '19:48', title: 'Tanjuri su spremni', text: 'Kuharice i kuhari označavaju stavke kad ih završe; pogrešan dodir može se kratko poništiti. Mobitel konobara kaže kojem stolu nosi.' },
          { when: '20:30', title: 'Desert i kava', text: 'Kad su glavna jela poslužena, jelovnik može predložiti jedan desert ili kavu za kraj. Gost prijedlog može zatvoriti.' },
          { when: '21:15', title: 'Račun', text: 'Gost traži račun s mobitela. Konobar označi gotovinu ili terminal; fiskalizirani račun izdaje vaša blagajna, kao i danas.' },
          { when: 'Nakon zatvaranja', title: 'Vlasnik čita večer', text: 'Promet po načinu plaćanja, što je još otvoreno, koliko su narudžbe čekale i koja su jela gledana, a nisu naručena.' },
        ],
      },
      setup: {
        h2: 'Što treba restoranu',
        intro: 'Zaslon za svako mjesto pripreme i mobiteli koje osoblje već nosi.',
        items: [
          { title: 'Zaslon u kuhinji', text: 'Tablet ili monitor s preglednikom. Svako mjesto (kuhinja, šank, roštilj ako želite) vidi samo svoje stavke.' },
          { title: 'Mrežni pisači, ako želite papir', text: 'Mrežni pisači Epson i Star ispisuju svaku novu narudžbu na pravom mjestu i napravljeni su da svaku ispišu samo jednom. Kupuje ih objekt; u našoj provjeri cijena u BiH (listopad 2026.) stajali su oko 255 do 360 EUR po komadu (PDV nije naveden); cijene u Hrvatskoj mogu biti drukčije.' },
          { title: 'Mobiteli za konobare, monitor za salu', text: 'Konobari dobivaju obavijesti sa stolova na mobitel; monitor za salu pokazuje stanje svakog stola na prvi pogled.' },
          { title: 'Vaša blagajna', text: 'Ostaje. tirumi danas nije povezan s blagajnom, pa osoblje unosi narudžbe kao i do sada.' },
          { title: 'Jelovnik s alergenima i vremenom pripreme', text: 'Uz jelo se prikazuju alergeni, oznake prehrane, porcija i vrijeme pripreme koje objekt upiše, na bosanskom, engleskom i arapskom; osoblje alergije i dalje provjerava s gostom.' },
          { title: 'Nabavna cijena jela', text: 'Upišite koliko vas jelo košta i analiza jelovnika pokaže koja jela zarađuju, a koja se samo prodaju.' },
        ],
        note: 'Cijena tirumija dogovara se nakon demonstracije; javni cjenik još ne postoji.',
      },
      fits: {
        h2: 'Zašto odgovara restoranu',
        points: [
          { title: 'Mjesta koja ne razgovaraju', text: 'Kuhinja i šank vide samo svoj dio narudžbe, a kombinacija se podijeli između njih.' },
          { title: 'Ritam koji se vidi', text: 'Vrijeme čekanja na svakoj narudžbi i zbirni pregled pokazuju gdje kuhinja kasni prije nego što gosti pitaju.' },
          { title: 'Jela ocijenjena brojkama', text: 'Analiza jelovnika pokazuje jela koja se gledaju, a ne naručuju, parove za preporuku i rasprodane stavke, tjedno, u valuti objekta.' },
        ],
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije blagajna i ne izdaje ni ne fiskalizira račune; to radi vaša blagajna.',
        'Opcije i dodaci uz jelo (npr. stupanj pečenja ili dodatni sir), zalihe i normativi, nadzor ispisa i narudžbe za van novi su: izgrađeni i u demu, ali još nisu u svakodnevnoj upotrebi u nekom objektu.',
        'Nema dostave.',
        'Gosti danas ne plaćaju mobitelom; online plaćanje karticom nije uključeno.',
      ],
      services: ['kitchen', 'print-safety', 'ordering', 'waiter', 'stock', 'pickup', 'analytics', 'reservations', 'languages'],
      faqTitle: 'Pitanja vlasnika restorana',
      faq: [
        { q: 'Mogu li kuhinja i šank vidjeti različite dijelove iste narudžbe?', a: 'Da. Svaka stavka pripada jednom mjestu pripreme, pa kuhinja vidi hranu, a šank pića s istog stola.' },
        { q: 'Treba li restoranu pisač da bi koristio tirumi?', a: 'Ne. Dovoljan je tablet ili monitor s preglednikom; mrežni pisači narudžbi su izbor za mjesta koja vole papir.' },
        { q: 'Može li tirumi slati narudžbe u našu blagajnu?', a: 'Danas ne. Veza s blagajnom (POS) još ne postoji, pa osoblje unosi narudžbe u blagajnu kao i do sada.' },
        { q: 'Kako tirumi pomaže odlučiti što ostaje na jelovniku?', a: 'Pokazuje, po tjednu, koja se jela gledaju, a ne naručuju, što je rasprodano i, kad upišete nabavnu cijenu, koja jela zarađuju.' },
      ],
      cta: { h2: 'Pogledajte zaslon za kuhinju sa svojim jelovnikom', text: 'Pošaljite nam jelovnik prije demonstracije, online ili u Sarajevu, i pokazat ćemo kako puna večer izgleda na zaslonu kuhinje i mobitelu konobara.' },
    },

    'venue-hotel': {
      meta: {
        title: 'QR jelovnik i naručivanje za hotele i obalu',
        description:
          'Za hotelske restorane, barove u predvorju i objekte na obali: jelovnik na engleskom i arapskom, narudžbe sa stola, rezervacije. Što radi danas, a što ne.',
      },
      name: 'Hoteli i obala',
      cardLine: 'Strani gosti, bar u predvorju, duga sezona.',
      eyebrow: 'Za hotele i obalu',
      h1: 'Jelovnik koji strani gosti razumiju, narudžbe koje sezonsko osoblje lako prati',
      lede: 'Hotelski restorani, barovi u predvorju i objekti na obali služe goste koji ne čitaju hrvatski, s osobljem koje se mijenja svake sezone. tirumi svakom stolu daje jelovnik na engleskom ili arapskom, a novom osoblju jednostavne zaslone.',
      shot: {
        screen: 'floor-02-all-tables',
        alt: 'Zaslon sale: svaki stol sa svojim stanjem, npr. slobodan, zauzet, hrana spremna, zove ili traži račun.',
        caption: 'Svi stolovi na prvi pogled, i za osoblje koje je novo ove sezone.',
      },
      night: {
        h2: 'Ljetna večer s punom terasom',
        intro: 'Mnogo gostiju, mnogo jezika, osoblje koje je počelo ovog mjeseca.',
        steps: [
          { when: 'Gosti stižu', title: 'Jelovnik na engleskom ili arapskom', text: 'Mobitel pokaže jelovnik na engleskom ili arapskom (zdesna nalijevo), s alergenima i fotografijama gdje ih dodate. Jelovnik je dostupan i na bosanskom.' },
          { when: 'Naručivanje', title: 'Manje objašnjavanja za stolom', text: 'Gosti naručuju s mobitela i dodaju napomenu. Kuhinja i šank vide narudžbu na svojim zaslonima.' },
          { when: 'Najveća gužva', title: 'Novo osoblje prati zaslon', text: 'Monitor za salu i mobitel konobara pokazuju koji stol traži što. Konobar u prvom tjednu radi po popisu.' },
          { when: 'Sutra', title: 'Stol za sutra navečer', text: 'Gost pošalje zahtjev za rezervaciju; osoba ga potvrdi ili predloži drugo vrijeme, a gost odgovor vidi na svojoj privatnoj stranici.' },
          { when: 'Kraj sezone', title: 'Što se prodavalo i kad', text: 'Izvještaji po dijelu dana i danu pokazuju koji su sati i jela nosili sezonu.' },
        ],
      },
      setup: {
        h2: 'Što treba hotelu ili objektu na obali',
        intro: 'Isti dijelovi kao u restoranu, plus oni koji su važni posjetiteljima.',
        items: [
          { title: 'Jelovnik na engleskom i arapskom', text: 'Strojni prijevod popuni druge jezike iz teksta koji napišete, a polje koje je čovjek uredio ne prepisuje se.' },
          { title: 'Jelovnik na TV zaslonu', text: 'Uspravni ili položeni TV na ulazu ili u predvorju vrti jelovnik s cijenama i QR kodom.' },
          { title: 'Rezervacije s pravilima', text: 'Postavite najraniji i najkasniji termin, najveću skupinu i rok najave; zahtjevi čekaju da ih osoba odobri.' },
          { title: 'Web stranica koju čitaju tražilice i asistenti', text: 'Svako jelo i stranica za rezervaciju dobiju svoju stranicu na tri jezika, s podacima koje tražilice razumiju.' },
          { title: 'Više objekata, jedna prijava', text: 'Restoran i bar mogu raditi jedan uz drugi; svaki tim vidi samo svoje, vlasnik vidi oba.' },
          { title: 'Vaša blagajna', text: 'Ostaje. tirumi ne izdaje račune i danas nije povezan s blagajnom.' },
        ],
        note: 'Cijena tirumija dogovara se nakon demonstracije; javni cjenik još ne postoji.',
      },
      fits: {
        h2: 'Zašto odgovara hotelima i obali',
        points: [
          { title: 'Engleski i arapski na strani gosta', text: 'Gost čita jelovnik na engleskom ili arapskom; osoblje ne mora prevoditi svako jelo za stolom.' },
          { title: 'Sezonsko osoblje', text: 'Zasloni koji pokazuju što je sljedeće olakšavaju prve dane osoblju koje je novo u objektu.' },
          { title: 'Rezervacije koje čekaju osobu', text: 'Zahtjev je zahtjev dok ga netko ne odobri, pa objekt zadržava kontrolu nad punom terasom.' },
        ],
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Jelovnik za goste je na bosanskom, engleskom i arapskom; njemački, talijanski, poljski ili hrvatski jelovnik još ne postoje, pa objekt i dalje treba cjenik na hrvatskom jeziku.',
        'Nema veze s hotelskim sustavima: narudžba se ne može dodati na račun sobe.',
        'Gosti danas ne plaćaju mobitelom; plaćaju za stolom gotovinom ili na vašem terminalu za kartice.',
        'tirumi ne izdaje ni ne fiskalizira račune; to radi vaša blagajna.',
      ],
      services: ['languages', 'digital-menu', 'reservations', 'website', 'ordering', 'waiter'],
      faqTitle: 'Pitanja hotela i objekata na obali',
      faq: [
        { q: 'Na kojim jezicima tirumi nudi jelovnik za turiste?', a: 'Na bosanskom, engleskom i arapskom (zdesna nalijevo). Njemački i drugi jezici još ne postoje.' },
        { q: 'Mogu li hotelski gosti narudžbu dodati na račun sobe?', a: 'Ne. tirumi nije povezan s hotelskim sustavima, pa se narudžbe plaćaju za stolom gotovinom ili karticom na terminalu.' },
        { q: 'Može li hotel voditi restoran i bar na jednoj prijavi?', a: 'Da. Više objekata radi jedan uz drugi pod jednom prijavom vlasnika, a svaki tim vidi samo svoj objekt.' },
        { q: 'Treba li hotelu poseban uređaj za jelovnik na TV-u?', a: 'Ne. Dovoljan je TV s preglednikom; jelovnik se vrti sam, s cijenama i QR kodom.' },
      ],
      cta: { h2: 'Pokažite nam svoju sezonu', text: 'Online ili u Sarajevu pokazujemo jelovnik na engleskom i arapskom, zaslon sale i rezervacije s vašim stolovima.' },
    },
  },

  compareHub: {
    meta: {
      title: 'Usporedba aplikacija za QR jelovnik i naručivanje',
      description:
        'tirumi uz Taplito, QODY, doXmenu i Remaris: što koji proizvod radi, koje cijene objavljuje i gdje je koji jači. Podaci s njihovih stranica, s poveznicama i datumom.',
    },
    name: 'Usporedba',
    eyebrow: 'Usporedbe',
    h1: 'QR jelovnici, naručivanje sa stola i blagajne, jedno uz drugo',
    lede: 'Vlasnici često uspoređuju proizvode koji rade različit posao: jelovnik na mobitelu, naručivanje sa stola ili blagajnu koja fiskalizira račun. Ova tablica pokazuje što svaki proizvod kaže o sebi na svojoj stranici i gdje je jači od tirumija.',
    checked: READ,
    table: {
      caption: 'Što koji proizvod kaže da radi (s vlastite stranice)',
      cols: ['Proizvod', 'Što je', 'Gost naručuje s mobitela', 'Gost plaća mobitelom', 'Zaslon za kuhinju ili šank', 'Javna cijena'],
      rows: [
        { name: 'tirumi', cells: ['QR naručivanje, zasloni za kuhinju i šank, aplikacija za konobare, analitika, rezervacije (Sarajevo)', 'Da', 'Ne (nije uključeno)', 'Da', 'Ne, nakon demonstracije'] },
        { name: 'Taplito', route: 'vs-taplito', cells: ['QR naručivanje i plaćanje za Hrvatsku', 'Da', 'Da, prema stranici', 'Nije navedeno', 'Da: 100 EUR + PDV mjesečno'] },
        { name: 'Remaris (Monri)', route: 'vs-remaris', cells: ['Ugostiteljska fiskalna blagajna, ručni terminali, zaslon za kuhinju', 'Preko partnerskih aplikacija', 'Preko partnerskih aplikacija, npr. Taplito (Hrvatska), prema njihovim stranicama', 'Da', 'Remaris X: 59 EUR + PDV mjesečno'] },
        { name: 'doXmenu', route: 'vs-doxmenu', cells: ['QR jelovnik na 24 jezika, u 10 zemalja', 'Da, kad objekt uključi', 'Nije na pročitanim stranicama', 'Nije navedeno', 'Da: 12,99 do 14,99 EUR mjesečno'] },
        { name: 'QODY', route: 'vs-qody', cells: ['Platforma za naručivanje i plaćanje (SnowIT, Sarajevo)', 'Da', 'Da, kartica i mobilni novčanici, prema stranici', 'Da, u paketu Pro', 'Ne: provizija 0,3 % do 0,7 % prema Uvjetima (početna stranica navodi od 0,5 %), uz mjesečnu pretplatu po dogovoru'] },
      ],
    },
    method: {
      h2: 'Kako smo uspoređivali',
      paras: [
        'Svaki podatak o drugom proizvodu dolazi s njegove vlastite stranice, pročitane 29. studenoga 2026., i ima poveznicu ispod. Gdje stranica nešto ne kaže, u tablici piše „nije na pročitanim stranicama“, a ne nagađanje.',
        'Navodimo gdje je koji proizvod jači od tirumija. Usporedba koja hvali samo autora ne pomaže vlasniku da odluči.',
        'Granice tirumija iste su kao na svakoj stranici ovog weba: nije blagajna, ne izdaje ni ne fiskalizira račune, danas nije povezan s blagajnom i gosti još ne plaćaju mobitelom.',
      ],
    },
    others: {
      h2: 'Drugi proizvodi za koje vlasnici pitaju',
      paras: [
        'Neke aplikacije za naručivanje spajaju se na blagajnu (npr. dotyourspot i Taplito na Remaris, prema njihovim stranicama), jer račun u Hrvatskoj mora fiskalizirati blagajna objekta. tirumi tu vezu danas nema.',
        'Kako tirumi radi uz blagajnu i što kaže hrvatski zakon, piše na stranici [Blagajna i fiskalizacija](/hr/blagajna-i-fiskalizacija/).',
      ],
    },
    sources: [
      { title: 'Taplito', url: 'https://taplito.com/', publisher: 'LoLa Smart j.d.o.o.', read: READ },
      { title: 'Remaris X', url: 'https://remarisx.com/', publisher: 'Monri Payments d.o.o.', read: READ },
      { title: 'doXmenu, cijene', url: 'https://www.doxmenu.com/pricing', publisher: 'doXmenu', read: READ },
      { title: 'QODY, početna stranica i Uvjeti korištenja', url: 'https://qody.ba/', publisher: 'SnowIT d.o.o.', read: READ },
      { title: 'dotyourspot i Remaris', url: 'https://www.dotyourspot.com/en/integrations/remaris', publisher: 'dotyourspot', read: READ },
    ],
    faqTitle: 'Pitanja o izboru',
    faq: [
      { q: 'Koja je razlika između QR jelovnika i QR naručivanja?', a: 'QR jelovnik samo prikazuje jelovnik na mobitelu gosta; QR naručivanje šalje i narudžbu kuhinji, šanku i konobarima.' },
      { q: 'Je li tirumi blagajna (POS)?', a: 'Nije. tirumi prima narudžbe i vodi zaslone oko njih; vaša blagajna i dalje izdaje i fiskalizira svaki račun.' },
      { q: 'Koji od ovih proizvoda omogućuju gostu da plati mobitelom?', a: 'Prema njihovim stranicama, Taplito i QODY; tirumi nema uključeno online plaćanje.' },
    ],
  },

  compare: {
    'vs-qody': {
      meta: {
        title: 'tirumi ili QODY: dvije aplikacije iz Sarajeva',
        description:
          'tirumi i QODY primaju narudžbe sa stola. Što koja radi, kako naplaćuje i gdje je QODY jači, uz poveznice pročitane 29. studenoga 2026.',
      },
      name: 'tirumi ili QODY',
      competitor: 'QODY',
      cardLine: 'Obje iz Sarajeva, obje primaju narudžbe sa stola; QODY nudi i plaćanje mobitelom.',
      eyebrow: 'Usporedba',
      h1: 'tirumi i QODY, jedan uz drugoga',
      lede: 'QODY i tirumi napravljeni su u Sarajevu i oba omogućuju gostu da naruči sa stola bez aplikacije. Razlikuju se po plaćanju, po načinu naplate i po onome što dobiva osoblje.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'Izaberite QODY ako vam je najvažnije da gost plati karticom ili mobilnim novčanikom na svom mobitelu: njegova stranica kaže da to nudi ([qody.ba](https://qody.ba/)).',
          'Izaberite tirumi ako želite aplikaciju za konobare, zaslon sale, odvojene zaslone za kuhinju i šank, rezervacije i web stranicu objekta u jednom sustavu.',
          'U Hrvatskoj račun mora fiskalizirati blagajna objekta.',
        ],
      },
      table: {
        caption: 'tirumi i QODY',
        rows: [
          { label: 'Tko ga izrađuje', us: 'Horalix d.o.o., Sarajevo', them: 'SnowIT d.o.o., Sarajevo ([Uvjeti](https://qody.ba/uvjeti-koristenja/))' },
          { label: 'Naručivanje sa stola', us: 'Da, u pregledniku mobitela', them: 'Da, u pregledniku mobitela' },
          { label: 'Gost plaća mobitelom', us: 'Ne, online plaćanje karticom nije uključeno', them: 'Da: Visa, Mastercard i mobilni novčanici, prema stranici' },
          { label: 'Zaslon za kuhinju', us: 'Da, s odvojenim zaslonima za kuhinju i šank', them: 'Da, „Kuhinjski displej (KDS)“ u paketu Pro' },
          { label: 'Aplikacija za konobare i zaslon sale', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Rezervacije', us: 'Da, s pravilima i privatnom stranicom za svaki zahtjev', them: 'Nije na pročitanim stranicama' },
          { label: 'Jezici jelovnika za goste', us: 'Bosanski, engleski, arapski', them: 'Bosanski, hrvatski, srpski, engleski (višejezični jelovnik u paketu Pro)' },
          { label: 'Kako naplaćuje', us: 'Dogovor nakon demonstracije; nema javnog cjenika', them: 'Provizija 0,3 % do 0,7 % prema Uvjetima (početna stranica navodi od 0,5 %) i mjesečna pretplata po dogovoru' },
        ],
      },
      theyWin: {
        h2: 'Gdje je QODY jači',
        points: [
          'Gost može platiti na svom mobitelu karticom ili mobilnim novčanikom, prema njegovoj stranici. tirumi to danas ne nudi.',
          'Jelovnik za goste postoji i na hrvatskom, uz bosanski, srpski i engleski.',
          'Javni demo za gosta, administraciju i zaslon za kuhinju.',
        ],
      },
      weDiffer: {
        h2: 'Po čemu se tirumi razlikuje',
        points: [
          'Aplikacija za konobare i zaslon sale koji pokazuju koji stol zove, čeka ili traži račun.',
          'Odvojeni zasloni za kuhinju i šank, zbirni pregled i kratko poništavanje pogrešnog dodira.',
          'Rezervacije, jelovnik na TV-u i web stranica objekta u istom sustavu.',
          'Jelovnik na arapskom, zdesna nalijevo.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'Ako većina vaših gostiju želi platiti bez čekanja konobara, plaćanje mobitelom u QODY-ju je presudno. Za svako plaćanje mobitelom pitajte dobavljača kako se izdaje fiskalni račun.',
          'Ako vam je usko grlo sala (konobari prenose narudžbe, kuhinja i šank se ne vide, terasa se ne vidi), tirumi pokriva više posla osoblja.',
        ],
      },
      sources: [
        { title: 'QODY, početna stranica', url: 'https://qody.ba/', publisher: 'SnowIT d.o.o.', read: READ },
        { title: 'QODY, Uvjeti korištenja (verzija 1.0)', url: 'https://qody.ba/uvjeti-koristenja/', publisher: 'SnowIT d.o.o.', date: '30. lipnja 2026.', read: READ },
      ],
      faqTitle: 'Pitanja o tirumiju i QODY-ju',
      faq: [
        { q: 'Rade li tirumi i QODY bez aplikacije?', a: 'Da. U oba gost skenira QR kod stola i jelovnik se otvara u pregledniku mobitela.' },
        { q: 'Mogu li gosti s tirumijem platiti mobitelom kao s QODY-jem?', a: 'Ne. tirumi ima isključeno online plaćanje karticom; gosti plaćaju za stolom gotovinom ili na terminalu objekta.' },
        { q: 'Izdaje li tirumi fiskalizirane račune?', a: 'Ne; to radi vaša blagajna. Za svako plaćanje mobitelom pitajte dobavljača kako se izdaje fiskalni račun.' },
      ],
    },

    'vs-doxmenu': {
      meta: {
        title: 'tirumi ili doXmenu: QR jelovnik ili naručivanje?',
        description:
          'doXmenu je QR jelovnik na 24 jezika od 12,99 EUR mjesečno; tirumi dodaje zaslone za kuhinju, aplikaciju za konobare i rezervacije. Usporedba s njihovih stranica.',
      },
      name: 'tirumi ili doXmenu',
      competitor: 'doXmenu',
      cardLine: 'Jelovnik na 24 jezika s javnom cijenom, ili sustav za kuhinju i salu.',
      eyebrow: 'Usporedba',
      h1: 'tirumi i doXmenu, jedan uz drugoga',
      lede: 'doXmenu je QR jelovnik koji se prodaje u mnogo zemalja, uključujući Hrvatsku, s javnom mjesečnom cijenom i mnogo jezika. tirumi je napravljen oko narudžbe nakon jelovnika: zasloni za kuhinju i šank, konobari i brojke za vlasnika.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'Izaberite doXmenu za jelovnik na mnogo jezika, uključujući njemački, po niskoj, javnoj cijeni, s prvim mjesecom besplatno ([cijene](https://www.doxmenu.com/pricing)).',
          'Izaberite tirumi ako narudžbe trebaju stići na zaslon kuhinje i šanka i na mobitele konobara, uz rezervacije i analitiku za vlasnika.',
        ],
      },
      table: {
        caption: 'tirumi i doXmenu',
        rows: [
          { label: 'Što je', us: 'Naručivanje, zasloni za kuhinju i šank, aplikacija za konobare, analitika, rezervacije, web stranica', them: 'QR jelovnik; naručivanje za stolom kad ga objekt uključi ([FAQ na hrvatskom](https://www.doxmenu.com/hr/))' },
          { label: 'Jezici jelovnika za goste', us: 'Bosanski, engleski, arapski', them: '24, uz automatski prijevod' },
          { label: 'Poziv konobara, zahtjev za račun', us: 'Da', them: 'Da, kad je uključeno posluživanje za stolom' },
          { label: 'Zasloni za kuhinju i šank', us: 'Da, po mjestu pripreme', them: 'Nije naveden; narudžbe se vide na upravljačkoj ploči' },
          { label: 'Analitika za vlasnika', us: 'Pregled, izvještaji, analiza jelovnika', them: 'Nije navedena kao funkcija' },
          { label: 'Rezervacije i web stranica objekta', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Cijena', us: 'Dogovor nakon demonstracije', them: '14,99 EUR mjesečno, 13,99 uz plaćanje na 6 mjeseci, 12,99 godišnje; prvi mjesec besplatno' },
          { label: 'Promocije u jelovniku', us: 'Istaknuta jela i akcije', them: 'Banneri i skočni prozori („Banner ads & promotional pop-ups“)' },
          { label: 'Uvoz jelovnika', us: 'Novo: iz Excela, CSV-a, izvoza artikala iz blagajne, PDF-a ili teksta; iz fotografije kad se postavi AI ključ', them: 'AI uvoz iz fotografija ili PDF-a' },
        ],
      },
      theyWin: {
        h2: 'Gdje je doXmenu jači',
        points: [
          '24 jezika jelovnika, naspram naša tri; važno na obali s mnogo gostiju iz Njemačke, Austrije i Poljske.',
          'Javna cijena od 12,99 EUR mjesečno i prvi mjesec besplatno, bez razgovora s prodajom.',
          'Uvoz jelovnika iz fotografije ili PDF-a.',
          'Prisutan u deset zemalja, prema vlastitom brojanju (2.000+ objekata od 2020., njegova tvrdnja).',
        ],
      },
      weDiffer: {
        h2: 'Po čemu se tirumi razlikuje',
        points: [
          'Zasloni za kuhinju i šank po mjestu pripreme, s vremenom čekanja i zbirnim pregledom.',
          'Aplikacija za konobare i zaslon sale; pozivi i zahtjevi za račun stižu pravom konobaru.',
          'Analitika koja uspoređuje tjedne i pokazuje jela koja se gledaju, a ne naručuju.',
          'Rezervacije i web stranica objekta koju tražilice razumiju.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'Ako vam treba čitljiv jelovnik za turiste, a osoblje i dalje prima narudžbe kao danas, doXmenu je jednostavniji izbor s javnom cijenom.',
          'Ako želite da narudžba sama putuje od stola do kuhinje, šanka i konobara, tirumi je napravljen za to. Zakažite demonstraciju sa svojim jelovnikom.',
        ],
      },
      sources: [
        { title: 'doXmenu, cijene', url: 'https://www.doxmenu.com/pricing', publisher: 'doXmenu', read: READ },
        { title: 'doXmenu na hrvatskom (pitanja o naručivanju za stolom)', url: 'https://www.doxmenu.com/hr/', publisher: 'doXmenu', date: 'rujan 2026.', read: READ },
      ],
      faqTitle: 'Pitanja o tirumiju i doXmenuu',
      faq: [
        { q: 'Je li doXmenu jeftiniji od tirumija?', a: 'doXmenu objavljuje 12,99 do 14,99 EUR mjesečno; tirumi još nema javnu cijenu, pa se usporedba može napraviti tek uz ponudu.' },
        { q: 'Ima li doXmenu zaslon za kuhinju?', a: 'Njegove stranice pročitane 29. studenoga 2026. ga ne navode; narudžbe se vide na upravljačkoj ploči.' },
        { q: 'Koji ima više jezika jelovnika?', a: 'doXmenu, s 24 prema vlastitom brojanju; tirumi ima bosanski, engleski i arapski.' },
      ],
    },

    'vs-taplito': {
      meta: {
        title: 'tirumi ili Taplito: usporedba za hrvatske objekte',
        description:
          'Taplito prodaje naručivanje i plaćanje sa stola za 100 EUR + PDV mjesečno i spaja se s blagajnama; tirumi vodi kuhinju i salu. Podaci s poveznicama.',
      },
      name: 'tirumi ili Taplito',
      competitor: 'Taplito',
      cardLine: 'Naručivanje i plaćanje uz vezu s blagajnom, ili zasloni za kuhinju i salu.',
      eyebrow: 'Usporedba',
      h1: 'tirumi i Taplito, jedan uz drugoga',
      lede: 'Taplito je hrvatski proizvod za naručivanje i plaćanje sa stola, povezan s blagajnom objekta. tirumi također prima narudžbe, a oko njih dodaje zaslone za kuhinju, šank i konobare.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'Izaberite Taplito ako gost treba platiti s mobitela, a narudžba stići u vašu blagajnu Remaris, Teya ili Palion ([taplito.com](https://taplito.com/)).',
          'Izaberite tirumi ako želite zaslone za kuhinju i šank, aplikaciju za konobare, rezervacije i analitiku, i možete prihvatiti da osoblje unosi narudžbe u blagajnu.',
        ],
      },
      table: {
        caption: 'tirumi i Taplito',
        rows: [
          { label: 'Tko i gdje', us: 'Horalix d.o.o., Sarajevo; demonstracije za Hrvatsku online ili u Sarajevu', them: 'LoLa Smart j.d.o.o., Hrvatska' },
          { label: 'Naručivanje sa stola', us: 'Da', them: 'Da' },
          { label: 'Gost plaća mobitelom', us: 'Ne, nije uključeno', them: 'Da, prema stranici' },
          { label: 'Veza s blagajnom', us: 'Danas nema', them: 'Remaris, Teya, Palion; ostale na upit' },
          { label: 'Zasloni za kuhinju i šank', us: 'Da', them: 'Nisu navedeni na pročitanim stranicama' },
          { label: 'Aplikacija za konobare i zaslon sale', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Cijena', us: 'Dogovor nakon demonstracije', them: '100 EUR + PDV mjesečno, prvi mjesec besplatno' },
          { label: 'Postavljanje jelovnika', us: 'U administraciji, uz pomoć', them: '„Pošaljite nam meni i složit ćemo vam digitalnu verziju“' },
        ],
      },
      theyWin: {
        h2: 'Gdje je Taplito jači',
        points: [
          'Plaćanje s mobitela gosta, prema njegovoj stranici.',
          'Veza s blagajnom objekta (Remaris, Teya, Palion), pa narudžbe stižu u blagajnu koja fiskalizira račun.',
          'Javna cijena, prvi mjesec besplatno i jelovnik koji vam slože oni.',
          'Hrvatski jezik i hrvatska tvrtka.',
        ],
      },
      weDiffer: {
        h2: 'Po čemu se tirumi razlikuje',
        points: [
          'Zasloni za kuhinju i šank po mjestu pripreme, s vremenom čekanja.',
          'Aplikacija za konobare i zaslon za cijelu terasu.',
          'Rezervacije, jelovnik na TV-u i web stranica objekta.',
          'Jelovnik na arapskom, zdesna nalijevo.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'Ako vam je blagajna Remaris, Teya ili Palion i gost treba platiti za stolom s mobitela, Taplito tu vezu danas ima, a tirumi nema.',
          'Ako vam je problem kuhinja i sala, a ne plaćanje, tirumi pokriva više posla osoblja. Vaša blagajna i dalje fiskalizira svaki račun vašim digitalnim certifikatom.',
        ],
      },
      sources: [{ title: 'Taplito', url: 'https://taplito.com/', publisher: 'LoLa Smart j.d.o.o.', read: READ }],
      faqTitle: 'Pitanja o tirumiju i Taplitu',
      faq: [
        { q: 'Spaja li se tirumi s Remarisom kao Taplito?', a: 'Ne. tirumi danas nema vezu s blagajnom; Taplito kaže da se spaja s blagajnama Remaris, Teya i Palion.' },
        { q: 'Koliko košta Taplito?', a: 'Njegova stranica navodi 100 EUR plus PDV mjesečno, uz prvi mjesec besplatno (pročitano 29. studenoga 2026.).' },
        { q: 'Mogu li objekti u Hrvatskoj koristiti tirumi?', a: 'Mogu, uz ograničenja: jelovnik za goste nema hrvatsku verziju, zasloni za osoblje su na engleskom, a račun izdaje i fiskalizira blagajna objekta. Demonstracije za objekte iz Hrvatske radimo online ili u Sarajevu.' },
      ],
    },

    'vs-remaris': {
      meta: {
        title: 'tirumi ili Remaris: aplikacija za naručivanje uz blagajnu',
        description:
          'Remaris je ugostiteljska fiskalna blagajna; tirumi je QR naručivanje, zasloni i rezervacije bez blagajne. Gdje koji odgovara, prema Monrijevim stranicama.',
      },
      name: 'tirumi ili Remaris',
      competitor: 'Remaris (Monri)',
      cardLine: 'Fiskalna blagajna, ili naručivanje i zasloni oko blagajne.',
      eyebrow: 'Usporedba',
      h1: 'tirumi i Remaris: blagajna i sve što se događa oko nje',
      lede: 'Remaris je Monrijeva ugostiteljska blagajna: bilježi prodaju, fiskalizira račune i vodi zalihe. tirumi nije blagajna. Prima narudžbe sa stola i vodi zaslone za kuhinju, šank i konobare, uz blagajnu koju koristite.',
      checked: READ,
      short: {
        h2: 'Kratak odgovor',
        points: [
          'Blagajna poput Remarisa (ili one koju imate) treba vam u svakom slučaju: ona izdaje i fiskalizira račun.',
          'tirumi dodaje ono što blagajna nema: naručivanje s mobitela gosta, rezervacije, web stranicu i analizu jelovnika. Danas njih dvoje nisu povezani, pa osoblje unosi narudžbe u blagajnu.',
        ],
      },
      table: {
        caption: 'tirumi i Remaris',
        rows: [
          { label: 'Što je', us: 'Naručivanje, zasloni, analitika, rezervacije', them: 'Ugostiteljska fiskalna blagajna s back officeom ([Monri](https://monri.com/products/remaris))' },
          { label: 'Fiskalizirani računi', us: 'Ne', them: 'Da, to je blagajna' },
          { label: 'Zalihe, normativi, nabava', us: 'Novo: normativi, primke, inventure, otpisi i trošak namirnica, kao evidencija zaliha (nije knjigovodstvo)', them: 'Da (Remaris Master, prema dokumentaciji)' },
          { label: 'Gost naručuje s mobitela', us: 'Da', them: 'Preko partnerskih aplikacija koje se spajaju na nju, npr. [dotyourspot](https://www.dotyourspot.com/en/integrations/remaris) i Taplito' },
          { label: 'Zaslon za kuhinju i ručni terminali', us: 'Zasloni za kuhinju i šank; konobari koriste svoje mobitele', them: 'Zaslon za kuhinju; ručni terminali Orderman i Sunmi' },
          { label: 'Rezervacije i web stranica objekta', us: 'Da', them: 'Nije na pročitanim stranicama' },
          { label: 'Cijena', us: 'Dogovor nakon demonstracije', them: 'Remaris X: 59 EUR + PDV mjesečno s opremom, početna cijena za prvih 100 korisnika ([remarisx.com](https://remarisx.com/))' },
        ],
      },
      theyWin: {
        h2: 'Gdje je Remaris jači',
        points: [
          'To je blagajna: izdaje i fiskalizira račune, a tirumi ne.',
          'Zalihe, normativi, nabava i ulazni računi u back officeu.',
          'Prihvat kartica i blagajna od jedne tvrtke, uz ručne terminale i zaslon za kuhinju.',
          'Veličina: Monri kaže da je prešao 10.000 aktivnih blagajni u svim svojim proizvodima (njegova tvrdnja, siječanj 2026.).',
        ],
      },
      weDiffer: {
        h2: 'Po čemu se tirumi razlikuje',
        points: [
          'Gosti naručuju s mobitela bez aplikacije; narudžbe stižu kuhinji, šanku i konobarima odjednom.',
          'Jelovnik za goste na bosanskom, engleskom i arapskom.',
          'Rezervacije, jelovnik na TV-u i web stranica objekta.',
          'Analitika o tome što su gosti gledali, ne samo što je prodano.',
        ],
      },
      choose: {
        h2: 'Kako izabrati',
        paras: [
          'Ovo nije „ili-ili“. Objektu treba blagajna koja fiskalizira račune; Remaris je jedna, a za svoju blagajnu pitajte njezina proizvođača.',
          'Izaberite tirumi uz svoju blagajnu ako vam je problem naručivanje i sala. Dok veza s blagajnom ne postoji, osoblje unosi svaku narudžbu u blagajnu; to kažemo na svakoj demonstraciji.',
        ],
      },
      sources: [
        { title: 'Remaris, stranica proizvoda', url: 'https://monri.com/products/remaris', publisher: 'Monri', read: READ },
        { title: 'Remaris X', url: 'https://remarisx.com/', publisher: 'Monri Payments d.o.o.', read: READ },
        { title: 'New Remaris system and AI-powered reports', url: 'https://monri.com/new-remaris-system-and-ai-powered-reports-2026/', publisher: 'Monri', date: '19. siječnja 2026.', read: READ },
        { title: 'Remaris, dokumentacija', url: 'https://docs.monri.com/', publisher: 'Monri', read: READ },
        { title: 'dotyourspot i Remaris', url: 'https://www.dotyourspot.com/en/integrations/remaris', publisher: 'dotyourspot', read: READ },
      ],
      faqTitle: 'Pitanja o tirumiju i Remarisu',
      faq: [
        { q: 'Može li tirumi zamijeniti Remaris?', a: 'Ne. Remaris je blagajna koja fiskalizira račune; tirumi nije blagajna i radi uz nju.' },
        { q: 'Šalje li tirumi narudžbe u Remaris?', a: 'Danas ne. Veza s blagajnom još ne postoji, pa osoblje unosi narudžbe u blagajnu.' },
        { q: 'Koliko košta Remaris X?', a: 'Remaris X navodi 59 EUR plus PDV mjesečno s opremom, kao početnu cijenu za prvih 100 korisnika (pročitano 29. studenoga 2026.).' },
      ],
    },
  },

  guidesHub: {
    meta: {
      title: 'Vodiči za vlasnike kafića i restorana u Hrvatskoj',
      description:
        'Vodiči za ugostitelje jednostavnim riječima: fiskalizacija računa u Hrvatskoj 2026., uz vodiče za Bosnu i Hercegovinu. Svaki s autorom, datumom i izvorima.',
    },
    name: 'Vodiči',
    eyebrow: 'Vodiči',
    h1: 'Vodiči za ugostitelje, uz izvore',
    lede: 'Zakon, cijene i izbori za kafiće i restorane, napisani iz javnih tekstova i stranica samih proizvođača. Svaki vodič ima autora, datume i svaki izvor.',
    otherTitle: 'Vodiči na drugim jezicima',
    legalNote:
      'Vodiči o zakonu jednostavnim riječima objašnjavaju javne tekstove i nisu pravni savjet. Na tražilicama se prikazuju tek kad ih pregleda odvjetnik.',
  },
};
