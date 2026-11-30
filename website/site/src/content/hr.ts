import type { SiteCopy } from './types';
import { toolHr } from './tool-hr';

/**
 * Hrvatski tekst (ijekavica, latinica), napisan za vlasnike i menadžere kafića i restorana u
 * Hrvatskoj. Isti podaci i ograničenja kao en.ts i bs.ts, ali hrvatski pojmovi i hrvatski zakon.
 * Pravila (docs/plans/website.md, „Copy rules“):
 * - nikad ne tvrditi da tirumi izdaje fiskalne račune ni da je fiskalni uređaj ili ESIR;
 * - nema plaćanja karticom na mobitelu gosta (online plaćanje nije uključeno);
 * - nikad „prvi“, „jedini“ ni „first“/„only“; bez izmišljenih brojki, kupaca ili ocjena;
 * - jelovnik za goste je na bosanskom, engleskom i arapskom; hrvatske verzije nema, objekt treba cjenik na hrvatskom;
 * - blagajna objekta izdaje i fiskalizira račun certifikatom objekta; tirumi nije blagajna („Naplata i smjene“).
 * Zakon: Zakon o fiskalizaciji (NN 89/2025); provjereno 29. 11. 2026. na službenim stranicama
 * Narodnih novina i Porezne uprave (vidi odlomke o zakonu na stranici blagajne).
 */
export const hr: SiteCopy = {
  ui: {
    skip: 'Preskoči na sadržaj',
    nav: { services: 'Usluge', demo: 'Demo', about: 'O nama', contact: 'Kontakt', menu: 'Izbornik', close: 'Zatvori' },
    servicesMenuTitle: 'Sve što tirumi radi',
    bookDemo: 'Zakažite demo',
    tryDemo: 'Pogledajte demo',
    demoLabel: 'Demo restoran, izmišljeni podaci',
    breadcrumbHome: 'Početna',
    languageLabel: 'Jezik',
    otherLanguages: 'Bosanski',
    related: 'Još iz tirumija',
    readMore: 'Saznajte više',
    footer: {
      blurb: 'QR naručivanje, zasloni za kuhinju, obavijesti za konobare i pregled za vlasnika, za kafiće i restorane. Napravljeno u Sarajevu.',
      services: 'Usluge',
      company: 'Tvrtka',
      legal: 'Pravni podaci',
      tools: 'Besplatni alati',
      builtIn: 'Napravljeno u Sarajevu, Bosna i Hercegovina',
      placeholderDomain: '',
      generatedNote:
        'Zasloni proizvoda prikazuju Casa Demo, izmišljeni restoran s izmišljenim podacima. 3D scena sa stolom je generirana slika; njen QR kod se ne može skenirati.',
    },
    notFound: {
      title: 'Stranica nije pronađena',
      text: 'Ova stranica ne postoji ili je premještena. Na početnoj stranici je sve što tirumi radi.',
      home: 'Na početnu stranicu',
    },
  },

  home: {
    meta: {
      title: 'tirumi: QR jelovnik i naručivanje za kafiće i restorane',
      description:
        'Gosti skeniraju kod, naručuju, zovu konobara i traže račun. Kuhinja, šank i konobari dobiju svaki zahtjev na svoj zaslon. Napravljeno u Sarajevu za kafiće i restorane.',
    },
    hero: {
      chip: 'QR naručivanje za kafiće i restorane',
      h1: ['Svaki stol dobiva ', 'jelovnik', ' koji sluša.'],
      lede: 'Gost skenira kod, naruči, pozove konobara ili zatraži račun. Kuhinja, šank i konobari dobiju svaki zahtjev na svoj zaslon, a da ga nitko ne nosi.',
      primary: 'Zakažite demo',
      secondary: 'Pogledajte demo',
      legend: ['Narudžba', 'Poziv konobaru', 'Račun, molim'],
      imageAlt:
        'Stalak s QR kodom i natpisom „skeniraj i naruči“, uz mobitel s jelovnikom restorana, šalicu kave i račun.',
    },
    flow: {
      eyebrow: 'Jedna narudžba, od stola do pregleda',
      h2: 'Od mobitela gosta do vašeg pregleda, bez trčanja po objektu',
      intro: 'Svaku narudžbu dotaknu četiri osobe. tirumi svakoj od njih daje zaslon koji joj treba i ništa više.',
      steps: [
        {
          who: 'Gost',
          title: 'Skenira i naruči',
          text: 'Jelovnik se otvara u pregledniku na mobitelu. Nema aplikacije ni registracije; gost upiše samo ime. Narudžba ide s napomenom za kuhinju.',
          shot: {
            screen: 'guest-02-menu-home',
            alt: 'Jelovnik za goste na mobitelu: istaknuta jela, akcije, pretraga, broj stola i gumb za poziv konobara.',
            caption: 'Jelovnik za gosta za stolom 5',
          },
        },
        {
          who: 'Kuhinja i šank',
          title: 'Dobiju je na svoj zaslon',
          text: 'Narudžba stiže na pravi zaslon: stol, koliko čeka, alergeni i napomene. Šank vidi samo pića, kuhinja samo hranu.',
          shot: {
            screen: 'kitchen-01-board',
            alt: 'Zaslon u kuhinji s novim narudžbama, onima u pripremi i gotovima; na svakoj su stol, vrijeme čekanja i alergeni.',
            caption: 'Zaslon u kuhinji',
          },
        },
        {
          who: 'Konobar',
          title: 'Zna gdje je potreban',
          text: 'Hrana za iznijeti, stol koji zove, račun za donijeti: mobitel konobara pokazuje što je na redu i koliko koji stol duguje.',
          shot: {
            screen: 'waiter-01-attention',
            alt: 'Mobitel konobara: stol kojem je hrana spremna, stol koji zove konobara i stol koji traži račun.',
            caption: 'Mobitel konobara',
          },
        },
        {
          who: 'Vlasnik',
          title: 'Vidi cijeli dan',
          text: 'Današnji promet, otvoreni stolovi, pozivi i tri najkorisnije stvari koje sada možete učiniti, iz narudžbi poslanih kroz tirumi.',
          shot: {
            screen: 'admin-01-dashboard',
            alt: 'Pregled za vlasnika: današnji promet, broj narudžbi, prosječna narudžba, zauzeti stolovi i što učiniti sljedeće.',
            caption: 'Pregled za vlasnika',
          },
        },
      ],
    },
    services: {
      eyebrow: 'Sve što radi',
      h2: 'Šest dijelova jednog sustava',
      intro:
        'Sve navedeno u nastavku već postoji u proizvodu. Gdje s vaše strane treba nešto kupiti ili postaviti, to je naznačeno. Stavke označene kao novo izgrađene su i u demu, ali još nisu u svakodnevnoj upotrebi u nekom objektu.',
      legendLive: 'Radi odmah',
      legendSetup: 'Novo ili treba nešto s vaše strane',
      groups: [
        {
          title: 'Za goste',
          headline: 'Skeniraju, naruče, pozovu konobara, zatraže račun.',
          items: [
            { text: 'Jelovnik se otvara preko QR koda na stolu, bez aplikacije i registracije', route: 'digital-menu' },
            { text: 'Slika, alergeni, oznake za prehranu, vrijeme pripreme i porcija, onako kako ih upišete za svako jelo', route: 'digital-menu' },
            { text: 'Pretraga cijelog jelovnika; rasprodana jela ostaju vidljiva i označena', route: 'digital-menu' },
            { text: 'Jelovnik na bosanskom, engleskom i arapskom (zdesna nalijevo)', route: 'languages' },
            { text: 'Narudžba s mobitela, s napomenom za kuhinju', route: 'ordering' },
            { text: 'Narudžba za van: vrijeme preuzimanja danas ili nekog kasnijeg dana, plaćanje pri preuzimanju', route: 'pickup', note: 'novo' },
            { text: 'Opcije i dodaci uz jelo: mlijeko, veličina, „bez luka“', route: 'digital-menu', note: 'novo' },
            { text: 'Kartica s pečatima nakon narudžbe; gost može vidjeti ili izbrisati svoje podatke', route: 'loyalty', note: 'novo' },
            { text: 'Praćenje narudžbe: primljena, u pripremi, spremna, poslužena', route: 'ordering' },
            { text: 'Poziv konobaru, traženje računa, podjela računa', route: 'ordering' },
            { text: 'Rezervacija stola preko interneta, s odgovorom na posebnoj stranici', route: 'reservations' },
          ],
        },
        {
          title: 'Za kuhinju i šank',
          headline: 'Svaka narudžba na pravom zaslonu, a da je nitko ne nosi.',
          items: [
            { text: 'Zaslon za kuhinju uživo: stol, vrijeme čekanja, alergeni i napomene', route: 'kitchen' },
            { text: 'Kuhinja i šank vide samo svoje stavke', route: 'kitchen' },
            { text: 'Zbirni pregled: koliko kojeg jela čeka, priprema se i spremno je', route: 'kitchen' },
            { text: 'Jela se označavaju kao spremna; pogrešan dodir poništava se u roku koji sami odredite', route: 'kitchen' },
            { text: 'Povijest i ponovni ispis; jasno se vidi kad zaslon izgubi vezu', route: 'kitchen' },
            { text: 'Rasprodaja jela do kraja posluživanja ili brojanje porcija; otvoreni jelovnici gostiju mijenjaju se bez ponovnog učitavanja', route: 'daily-menu', note: 'novo' },
            { text: 'Narudžba koja se ne ispiše šalje se ponovno, prebacuje na rezervni pisač ili diže upozorenje', route: 'print-safety', note: 'novo' },
            { text: 'Ispis narudžbi na mrežnom pisaču Epson ili Star', route: 'kitchen', note: 'pisač se kupuje posebno' },
          ],
        },
        {
          title: 'Za konobare i salu',
          headline: 'Znate koji stol vas treba prije nego što vam mahne.',
          items: [
            { text: 'Mobitel konobara: hrana za iznijeti, stolovi koji zovu, računi za donijeti', route: 'waiter' },
            { text: 'Konobar bilježi kako je stol platio: gotovinom ili na terminalu', route: 'waiter' },
            { text: 'Narudžbe s mobitela konobara; jedno stanje i jedna zajednička košarica po stolu', route: 'waiter-ordering', note: 'novo' },
            { text: 'Naplata za stolom: cijeli ili podijeljeni iznos, gotovinom ili na terminalu', route: 'waiter-ordering', note: 'novo' },
            { text: 'Popis narudžbi za van na pultu: spremno, naplata, preuzeto', route: 'pickup', note: 'novo' },
            { text: 'Pregled sale: svi stolovi na jednom mjestu; konobar se potvrđuje imenom i PIN-om', route: 'waiter' },
            { text: 'Raspored po zonama za svaku smjenu, da obavijest stigne pravom konobaru', route: 'waiter' },
            { text: 'Obavijesti i na zaključanom mobitelu', route: 'waiter', note: 'podešava se za svaki objekt' },
          ],
        },
        {
          title: 'Za vlasnika',
          headline: 'Što se prodalo, što su gosti samo gledali i što promijeniti.',
          items: [
            { text: 'Pregled dana i objašnjenje zašto se promet promijenio u odnosu na prošli tjedan', route: 'analytics' },
            { text: 'Dnevni izvještaj i zatvaranje dana prema gotovini u ladici i terminalu', route: 'analytics' },
            { text: 'Jela koja gosti otvore, ali ne naruče', route: 'analytics' },
            { text: 'Koliko donose preporuke, u usporedbi sa stolovima kojima nisu prikazane', route: 'analytics' },
            { text: 'Uređivanje jelovnika na tri jezika; akcije i kombinacije', route: 'digital-menu' },
            { text: 'Vremena jelovnika i dnevni jelovnik s cijenom za taj dan, objavljen na vašoj web stranici', route: 'daily-menu', note: 'novo' },
            { text: 'Normativi, primke, inventure, otpisi i trošak namirnica; CSV datoteke za vašeg knjigovođu', route: 'stock', note: 'novo' },
            { text: 'Popis gostiju, kartica s pečatima, kodovi za popust i kampanje', route: 'loyalty', note: 'novo' },
            { text: 'Naplata i smjene: podjela računa, storno i popust uz razlog, smjene, presjek smjene (X) i dnevni zaključak (Z), nisu fiskalna izvješća', route: 'till-basics', note: 'novo' },
            { text: 'Rezultati konobara, računi za osoblje i dnevnik svih izmjena', route: 'analytics' },
            { text: 'Dva ili više objekata pod jednom prijavom vlasnika', route: 'analytics' },
          ],
        },
        {
          title: 'Uvođenje i oprema',
          headline: 'Mobiteli i tableti koje već imate, QR kodovi koje ispišete.',
          items: [
            { text: 'Uvoz jelovnika iz Excela, CSV-a, izvoza artikala iz vaše blagajne, PDF-a ili teksta', route: 'onboarding', note: 'novo' },
            { text: 'Popis koraka do otvaranja („Get ready to open“) i prekidač za svaku funkciju', route: 'onboarding', note: 'novo' },
            { text: 'QR kod za svaki stol ili jedan za ulaz; kod zamijenite jednim klikom', route: 'digital-menu' },
            { text: 'Stolovi po prostorima: unutra, terasa, vrt', route: 'waiter' },
            { text: 'TV jelovnik na ulazu, sa slikama, cijenama i QR kodom', route: 'digital-menu' },
            { text: 'Vaša web stranica s posebnom stranicom za svako jelo, na tri jezika', route: 'website' },
            { text: 'Strukturirani podaci koje čitaju tražilice i AI asistenti', route: 'website' },
            { text: 'Upute za konobare, kuhinju i menadžere', note: 'na bosanskom i engleskom' },
          ],
        },
        {
          title: 'Veze s drugim sustavima',
          headline: 'Radi uz vašu blagajnu i terminal, a ne umjesto njih.',
          items: [
            { text: 'Račun izdaje vaša blagajna; osoblje u tirumiju označi narudžbe za koje je račun izdan', route: 'till' },
            { text: 'Plaćanja na terminalu bilježe se po stolu, radi usklađivanja', route: 'till' },
            { text: 'Otvoreni API za blagajne i agent u objektu za blagajne na računalu', route: 'connections', note: 'novo' },
            { text: 'Veze s fiskalnim sustavima za Hrvatsku, Srbiju i Republiku Srpsku', route: 'connections', note: 'samo u testnom načinu' },
            { text: 'Veza s fiskalnim pisačima Tring, samo za Federaciju BiH (ne za Hrvatsku)', route: 'connections', note: 'izgrađeno, zaključano do pisanog mišljenja Porezne uprave FBiH' },
            { text: 'Ispis narudžbi na pisače Epson (Server Direct Print) i Star (CloudPRNT)', route: 'kitchen', note: 'pisač se kupuje posebno' },
            { text: '„Javi gostu“ preko WhatsAppa, Vibera ili SMS-a, s vašeg mobitela', route: 'reservations' },
            { text: 'Automatske WhatsApp poruke o rezervacijama', route: 'reservations', note: 'treba WhatsApp Business račun' },
          ],
        },
      ],
    },
    languages: {
      eyebrow: 'Jezici',
      h2: 'Jelovnik za goste je na bosanskom, engleskom i arapskom',
      text: 'Jezik bira mobitel gosta, a gost ga može i sam promijeniti. Arapski se čita zdesna nalijevo. Jelovnik napišete jednom; tirumi može automatski prevesti ostale jezike, a ono što je netko ručno ispravio automatski prijevod ne prepisuje. Jelovnik za goste danas je na bosanskom, engleskom i arapskom; hrvatska verzija zasad ne postoji, pa objekt i dalje treba cjenik na hrvatskom jeziku.',
      langs: [
        { code: 'BS', name: 'Bosanski', note: 'za goste iz regije' },
        { code: 'EN', name: 'English', note: 'za strane goste' },
        { code: 'AR', name: 'العربية', note: 'zdesna nalijevo' },
      ],
      more: 'Novi jezici dolaze tek kad budu prevedeni i provjereni.',
      link: 'Kako radi jelovnik na više jezika',
    },
    till: {
      eyebrow: 'Radi s onim što već imate',
      h2: 'Vaša blagajna ostaje. tirumi radi uz nju.',
      text: 'tirumi ne izdaje račune. Narudžbe idu u kuhinju, na šank i konobarima, a račun i dalje izdaje vaša blagajna, koja ga fiskalizira vašim digitalnim certifikatom, kao i do sada.',
      points: [
        'tirumi ne izdaje fiskalne račune.',
        'Osoblje izda račun na blagajni kad gost plati i to označi u tirumiju; dnevni izvještaj pokaže narudžbe uz koje račun još nije zabilježen, da ih isti dan provjerite.',
        'Otvoreni API za blagajne je nov i još nije povezan ni u jednom objektu, pa izvještaji obuhvaćaju samo narudžbe poslane kroz tirumi.',
      ],
      link: 'Kako tirumi radi uz vašu blagajnu',
    },
    fiscal: {
      eyebrow: 'Fiskalizacija, ukratko',
      h2: 'Fiskalizacija računa u Hrvatskoj, u četiri točke',
      intro: 'Vlasnici nas često pitaju o fiskalizaciji. Evo ukratko što danas kažu zakon i Porezna uprava.',
      facts: [
        {
          title: 'Račun se prijavljuje Poreznoj upravi, koja vraća JIR',
          text: 'Pri izdavanju računa naplatni uređaj šalje fiskalizacijsku poruku Poreznoj upravi, a ona vraća JIR. JIR, ZKI i QR kod ispisuju se na računu.',
        },
        {
          title: 'Od 1. siječnja 2026. vrijedi za sve načine plaćanja',
          text: 'Fiskalizacija računa u krajnjoj potrošnji proširena je na sve oblike plaćanja, uključujući uplatu na transakcijski račun. Način plaćanja ne mijenja obvezu.',
        },
        {
          title: 'Zakon o fiskalizaciji stupio je na snagu 1. rujna 2025.',
          text: 'Zakon (Narodne novine 89/2025) zamijenio je stari zakon o fiskalizaciji u prometu gotovinom. Dio odredbi počeo se primjenjivati tek 1. siječnja 2026.',
        },
        {
          title: 'tirumi ne izdaje račune',
          text: 'Račun izdaje vaša blagajna s fiskalnim uređajem i vašim digitalnim certifikatom. tirumi prima narudžbe i radi uz blagajnu; ne zamjenjuje je i ne šalje račune Poreznoj upravi.',
        },
      ],
      reviewed: 'Pregledano 29. 11. 2026. Odnosi se na Hrvatsku. Bosna i Hercegovina i Srbija imaju svoje propise.',
      disclaimer: 'Ovo je sažetak, a ne pravni savjet. Za svoj objekt pitajte knjigovođu ili poreznog savjetnika.',
      sourceLabel: 'Zakon o fiskalizaciji (NN 89/2025, Narodne novine)',
      sourceUrl: 'https://narodne-novine.nn.hr/clanci/sluzbeni/full/2025_06_89_1233.html',
    },
    faq: {
      h2: 'Što vlasnici najčešće pitaju',
      items: [
        {
          q: 'Moraju li gosti instalirati aplikaciju?',
          a: 'Ne. Skeniraju QR kod na stolu i jelovnik se otvori u pregledniku na mobitelu. tirumi ih pita samo za ime.',
        },
        {
          q: 'Izdaje li tirumi fiskalne račune?',
          a: 'Ne. Račun i dalje izdaje vaša blagajna, koja ga fiskalizira vašim digitalnim certifikatom. Osoblje u tirumiju označi da je za narudžbu izdan račun, a dnevni izvještaj pokaže narudžbe uz koje račun još nije zabilježen.',
        },
        {
          q: 'Povezuje li se s mojom blagajnom?',
          a: 'Još ni u jednom objektu. Otvoreni API za blagajne i agent u objektu novi su: izgrađeni su i isprobani u testnom načinu. Dok blagajna nije povezana, osoblje za narudžbe izdaje račune na blagajni kao i do sada, a izvještaji obuhvaćaju narudžbe poslane kroz tirumi.',
        },
        {
          q: 'Mogu li gosti platiti karticom preko mobitela?',
          a: 'Danas ne. Gost zatraži račun s mobitela i plati za stolom, gotovinom ili na vašem terminalu za kartice; konobar zabilježi način plaćanja.',
        },
        {
          q: 'Kakva mi oprema treba?',
          a: 'Mobiteli ili tableti s web preglednikom za kuhinju i konobare, te ispisani QR kodovi. Mrežni pisač narudžbi nije obavezan i kupuje se posebno.',
        },
        {
          q: 'Na kojim jezicima radi?',
          a: 'Jelovnik za goste je na bosanskom, engleskom i arapskom. Zasloni za osoblje i upravu su za sada na engleskom, a upute za osoblje na bosanskom i engleskom.',
        },
        {
          q: 'Što još ne radi?',
          a: 'Nema dostave ni plaćanja karticom na mobitelu gosta. Novo je, izgrađeno i u demu, ali još ne u svakodnevnoj upotrebi u nekom objektu: opcije uz jelo, narudžbe preko konobara, kartica s pečatima, dnevni jelovnik, naplata i smjene, narudžbe za van, zalihe i normativi, uvoz jelovnika, nadzor ispisa te fiskalne veze (samo u testnom načinu i isključene za svaki objekt). Poruke kampanja ne šalju se dok ne povežete WhatsApp ili e-mail i dok pravnik ne pregleda tekstove privola.',
        },
        {
          q: 'Zamjenjuje li tirumi blagajnu?',
          a: 'Ne. Ima naplatu i smjene (novo): stanje stola, podjelu, poništenje stavke i popust uz razlog, smjene i ladicu s novcem, a uz to i zalihe i normative (novo) za vašu vlastitu kontrolu. Račun i dalje izdaje i fiskalizira vaša blagajna, a dnevni zaključak u tirumiju je interno izvješće, ne fiskalno.',
        },
        {
          q: 'Koliko košta?',
          a: 'Cijene još nisu objavljene. Zakažite demo i poslat ćemo vam ponudu za vaš objekt.',
        },
      ],
    },
    cta: {
      h2: 'Zakažite demo',
      text: 'Pokazat ćemo vam cijeli sustav, na vašem i našem mobitelu, za otprilike 20 minuta, i odgovoriti na vaša pitanja o objektu.',
      primary: 'Zakažite demo',
      secondary: 'Što pokazuje demo',
    },
  },

  services: {
    'digital-menu': {
      meta: {
        title: 'QR jelovnik sa slikama i alergenima | tirumi',
        description:
          'QR jelovnik koji gosti otvaraju bez aplikacije: slike, alergeni, oznake za prehranu, vrijeme pripreme, pretraga, rasprodana jela, akcije i TV jelovnik.',
      },
      name: 'Digitalni jelovnik',
      cardLine: 'QR jelovnik sa slikama, alergenima i pretragom',
      eyebrow: 'Digitalni jelovnik',
      h1: 'QR jelovnik koji gostu odgovori prije nego što pozove konobara',
      lede: 'Gost skenira kod na stolu i jelovnik se otvori u pregledniku, s fotografijom, alergenima, oznakama za prehranu, vremenom pripreme i porcijom, onako kako ih upišete za svako jelo. Cijenu promijenite ili jelo označite kao rasprodano jednim dodirom.',
      shot: {
        screen: 'guest-04-category-mains',
        alt: 'Kategorija jelovnika na mobitelu: jela s cijenama, vremenom pripreme i ikonama za prehranu, uz cijenu dnevnog ručka.',
        caption: 'Kategorija: cijene, vrijeme pripreme, ikone za prehranu',
      },
      feature: {
        kind: 'gallery',
        h2: 'Na mobitelu i na ulazu',
        intro: 'Isti jelovnik, uređen na jednom mjestu, pojavi se svugdje gdje gosti pogledaju.',
        items: [
          {
            title: 'Svako jelo, objašnjeno',
            text: 'Velika slika, alergeni, porcija i vrijeme pripreme te polje za napomenu kuhinji.',
            shot: { screen: 'guest-05-dish-detail', alt: 'Stranica jela na mobitelu: rižoto s tartufima, cijena, vrijeme pripreme, alergeni i polje za napomenu.', caption: 'Stranica jela' },
          },
          {
            title: 'TV jelovnik na ulazu',
            text: 'Vaše kategorije se smjenjuju uz slike i cijene, a QR kod otvara cijeli jelovnik.',
            shot: { screen: 'tv-02-board', alt: 'TV jelovnik s kategorijom doručka: četiri jela s cijenama i QR kod.', caption: 'TV jelovnik' },
          },
          {
            title: 'Opcije i dodaci (novo)',
            text: 'Mlijeko, veličina i dodaci s doplatom. Obavezan izbor mora se napraviti prije nego što jelo ode u narudžbu, a narudžba u kuhinji pokazuje što je izabrano.',
            shot: { screen: 'guest-17-options', alt: 'Flat white na mobitelu: alergeni, obavezan izbor mlijeka sa zobenim mlijekom uz doplatu od 0,50 KM i gumb „Add to order“.', caption: 'Izbor mlijeka' },
          },
        ],
      },
      pointsTitle: 'Što jelovnik radi',
      points: [
        { title: 'Bez aplikacije i registracije', text: 'QR kod otvara jelovnik u svakom pregledniku. Gosta se pita samo za ime, ništa drugo.' },
        { title: 'Alergeni i oznake za prehranu', text: 'Uz jelo se prikazuju alergeni i oznake za prehranu koje je objekt upisao, uz vrijeme pripreme i porciju, kao podsjetnik; osoblje alergene i dalje provjerava s gostom.' },
        { title: 'Pretraga cijelog jelovnika', text: 'Gost koji traži „vodu“ ili „baklavu“ nađe je bez nagađanja kategorije. Rasprodana jela ostaju vidljiva i označena.' },
        { title: 'Istaknuta jela, akcije i kombinacije', text: 'Istaknite što želite prodati, postavite akcijsku cijenu na određeno vrijeme, označite novo i složite kombinacije uz doplatu.' },
        { title: 'QR kodovi pod vašom kontrolom', text: 'Jedan kod za svaki stol ili jedan za ulaz. Ako kod dospije u krive ruke, zamijenite ga jednim klikom.' },
        { title: 'TV jelovnik', text: 'TV na ulazu može smjenjivati vaše kategorije sa slikama, cijenama i QR kodom, uspravno ili vodoravno.' },
      ],
      second: {
        h2: 'Uređivač jelovnika',
        text: 'Cijene, slike, alergeni i kategorije na jednom mjestu, na sva tri jezika. Rasprodano označite jednim dodirom, a jelovnik za goste se odmah osvježi.',
        shot: {
          screen: 'admin-10-menu',
          alt: 'Uređivanje jelovnika: kategorije, jela, cijene, filtar za jela bez slike i prekidač za rasprodano.',
          caption: 'Uređivanje jelovnika',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Opcije i dodaci uz jelo (mlijeko, veličina, „bez luka“) su novo: izgrađeni su i u demu, ali još nisu u svakodnevnoj upotrebi u nekom objektu.',
        'Ako za cijeli objekt imate jedan QR kod, gost sam upisuje broj stola; kodovi za svaki stol to izbjegavaju.',
        'Na TV jelovniku cijene stoje bez oznake valute.',
        'Alergeni i oznake za prehranu pokazuju ono što upišete; jelovnik gostima s alergijom kaže da to jave konobaru.',
      ],
      faqTitle: 'Pitanja o digitalnom jelovniku',
      faq: [
        { q: 'Treba li gostu aplikacija ili registracija?', a: 'Ne. Jelovnik se otvori u pregledniku preko QR koda, a gosta pitamo samo za ime.' },
        { q: 'Mogu li prikazati alergene?', a: 'Da. Uz svako jelo mogu stajati alergeni, a vide se i na narudžbama u kuhinji.' },
        { q: 'Kako označim jelo kao rasprodano?', a: 'Jednim dodirom u uređivaču jelovnika. Jelo ostaje u jelovniku s oznakom da je rasprodano, pa se gost ne iznenadi. Novo: kuhinja može jelo rasprodati do kraja posluživanja ili brojati njegove porcije.' },
        { q: 'Mogu li gosti izabrati zobeno mlijeko ili izostaviti luk?', a: 'Da, uz opcije jela (novo): obavezni i neobavezni izbori, svaki s vlastitom doplatom, vidljivi na narudžbi u kuhinji.' },
        { q: 'Mogu li imati dnevni ručak ili happy hour?', a: 'Da. Postavite akcijsku cijenu s početkom i krajem; dok traje, jelovnik prikazuje staru i novu cijenu.' },
        { q: 'Treba li mi poseban pisač za QR kodove?', a: 'Ne, može bilo koji. tirumi napravi list za ispis s kodom za svaki stol ili jednim kodom za ulaz.' },
      ],
      related: ['languages', 'ordering', 'daily-menu'],
    },

    languages: {
      meta: {
        title: 'Jelovnik na bosanskom, engleskom i arapskom | tirumi',
        description:
          'Jedan jelovnik na bosanskom, engleskom i arapskom, zdesna nalijevo. Jezik bira mobitel gosta, automatski prijevod popunjava praznine, a vaše ispravke ostaju.',
      },
      name: 'Jelovnik na jezicima gostiju',
      cardLine: 'Bosanski, engleski i arapski, zdesna nalijevo',
      eyebrow: 'Jelovnik na jezicima gostiju',
      h1: 'Jedan jelovnik na bosanskom, engleskom i arapskom',
      lede: 'Gosti iz regije, turisti i gosti koji govore arapski čitaju isti jelovnik. Jezik bira mobitel, a gost ga može promijeniti; arapski se čita zdesna nalijevo.',
      shot: {
        screen: 'admin-10-menu',
        alt: 'Uređivanje jelovnika: kategorije s bosanskim nazivom uz engleski, i gumbi za automatski prijevod.',
        caption: 'Uređivanje jelovnika: svaka kategorija na engleskom i bosanskom',
      },
      feature: {
        kind: 'languages',
        h2: 'Tri jezika, jedan jelovnik',
        intro: 'Isti stol, ista jela, iste cijene (demo restoran, izmišljeni podaci). Mijenja se samo jezik, a na arapskom se cijeli jelovnik okrene zdesna nalijevo.',
        items: [
          { code: 'EN', label: 'English', shot: { screen: 'guest-02-menu-home', alt: 'Jelovnik za goste na engleskom, s istaknutim jelima i akcijama.', caption: 'Engleski' } },
          { code: 'BS', label: 'Bosanski', shot: { screen: 'guest-14-menu-bosnian', alt: 'Isti jelovnik za goste na bosanskom.', caption: 'Bosanski' } },
          { code: 'AR', label: 'العربية', shot: { screen: 'guest-15-menu-arabic', alt: 'Isti jelovnik za goste na arapskom, zdesna nalijevo.', caption: 'Arapski, zdesna nalijevo' } },
        ],
      },
      pointsTitle: 'Kako radi',
      points: [
        { title: 'Tri jezika za goste', text: 'Bosanski, engleski i arapski: nazivi jela, opisi, kategorije i gumbi.' },
        { title: 'Jezik bira mobitel', text: 'Jelovnik se otvori na jeziku mobitela gosta. Gost može promijeniti jezik kad god hoće.' },
        { title: 'Zdesna nalijevo', text: 'Na arapskom se cijeli jelovnik okrene, kako arapskim čitateljima odgovara.' },
        { title: 'Napišete jednom, ostalo se prevede', text: 'Jelovnik napišete na jednom jeziku, a tirumi automatski prevede ostale.' },
        { title: 'Vaše ispravke ostaju', text: 'Tekst koji je netko ručno ispravio ne prepisuje sljedeći automatski prijevod.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Za goste danas postoje tri jezika: bosanski, engleski i arapski. Novi dolaze tek kad budu prevedeni i provjereni.',
        'Hrvatska verzija jelovnika za goste zasad ne postoji, pa objekt i dalje treba cjenik na hrvatskom jeziku.',
        'Automatski prijevod treba netko pročitati prije nego što ga gosti vide; kvalitetu nismo provjerili za svaki jelovnik.',
        'Zasloni za osoblje i upravu su za sada na engleskom; upute za osoblje su na bosanskom i engleskom.',
      ],
      faqTitle: 'Pitanja o jezicima',
      faq: [
        { q: 'Koje jezike gost može izabrati?', a: 'Bosanski, engleski i arapski. Jelovnik se otvori na jeziku mobitela, a gost ga može promijeniti.' },
        { q: 'Moram li sam prevoditi jelovnik?', a: 'Ne. tirumi može prevesti s jezika na kojem pišete. Prijevod ipak pročitajte; vaše ispravke se čuvaju.' },
        { q: 'Mogu li hrvatski gosti dobiti hrvatski jelovnik?', a: 'Ne, zasad ne. Jelovnik za goste danas je na bosanskom, engleskom i arapskom; hrvatska verzija zasad ne postoji, pa objekt i dalje treba cjenik na hrvatskom jeziku. Novi jezici dolaze tek kad budu prevedeni i provjereni.' },
        { q: 'Jesu li i zasloni za osoblje prevedeni?', a: 'Još nisu. Zasloni za osoblje i upravu su na engleskom; upute za osoblje su na bosanskom i engleskom.' },
      ],
      related: ['digital-menu', 'website', 'ordering'],
    },

    ordering: {
      meta: {
        title: 'Naručivanje sa stola kroz QR kod | tirumi',
        description:
          'Gosti naručuju s mobitela, prate narudžbu, zovu konobara i traže račun. Plaća se za stolom, gotovinom ili na vašem terminalu za kartice.',
      },
      name: 'Naručivanje sa stola',
      cardLine: 'Naruče, prate, pozovu konobara, traže račun',
      eyebrow: 'Naručivanje sa stola',
      h1: 'Gosti naručuju kad su spremni, a ne kad konobar bude slobodan',
      lede: 'Gost složi narudžbu na mobitelu i pošalje je s napomenom za kuhinju. Može je pratiti, pozvati konobara, naručiti još jednu rundu i zatražiti račun, sve sa stola.',
      shot: {
        screen: 'guest-02-menu-home',
        alt: 'Jelovnik za goste na mobitelu: istaknuta jela, akcije, pretraga, broj stola i gumb za poziv konobara.',
        caption: 'Jelovnik za stol 5, s pozivom konobaru na vrhu',
      },
      feature: {
        kind: 'steps',
        h2: 'Sa stola, u četiri koraka',
        intro: 'Što gost učini i gdje to stigne (demo restoran, izmišljeni podaci).',
        steps: [
          {
            title: 'Skenira i upiše ime',
            text: 'QR kod na stolu otvara jelovnik. Bez aplikacije i bez registracije.',
            shot: { screen: 'guest-01-welcome', alt: 'Zaslon dobrodošlice na mobitelu koji traži samo ime gosta.', caption: 'Jedno pitanje' },
          },
          {
            title: 'Izabere i pošalje',
            text: 'Narudžba ide u kuhinju i na šank, s napomenom i jednim prijedlogom koji joj odgovara.',
            shot: { screen: 'guest-08-cart', alt: 'Narudžba prije slanja, s dva jela i jednim predloženim prilogom.', caption: 'Narudžba prije slanja' },
          },
          {
            title: 'Prati, pozove, traži račun',
            text: 'Primljena, u pripremi, spremna, poslužena. Konobar i račun su na jedan dodir.',
            shot: { screen: 'guest-11-order-tracking', alt: 'Stanje stola: tijek narudžbe, podjela i zahtjev za račun.', caption: 'Stanje stola' },
          },
          {
            title: 'Konobar zna',
            text: 'Spremni tanjuri, pozivi i zahtjevi za račun stižu konobaru na mobitel.',
            shot: { screen: 'waiter-01-attention', alt: 'Mobitel konobara sa stolovima koji traže pažnju.', caption: 'Mobitel konobara' },
          },
        ],
      },
      pointsTitle: 'Što gost može',
      points: [
        { title: 'Naruči s napomenom', text: 'Ukupan iznos stalno je na vidiku, slučajno uklonjeno jelo vrati se jednim dodirom, a kuhinja dobije napomenu.' },
        { title: 'Jedan prijedlog, bez nametanja', text: 'Uz narudžbu se predloži jedna stvar koja joj odgovara. Nikad nije unaprijed odabrana ni rasprodana, a odbijeni prijedlog se ne vraća.' },
        { title: 'Prati narudžbu', text: 'Kratki kod narudžbe koji gost može reći osoblju, a zatim: primljena, u pripremi, spremna, poslužena.' },
        { title: 'Pozove konobara, traži račun', text: 'Jednim dodirom. Vidi se na mobitelu konobara, na zaslonu sale i na zaslonu u kuhinji.' },
        { title: 'Podijeli račun', text: 'Gosti za istim stolom mogu podijeliti račun među sobom.' },
        { title: 'Plati za stolom', text: 'Gotovinom ili na vašem terminalu za kartice, koji donese konobar. Konobar zabilježi način plaćanja za obračun na kraju dana.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Plaćanje karticom na mobitelu gosta nije uključeno; gosti plaćaju za stolom, gotovinom ili na vašem terminalu.',
        'Vrijeme koje gost vidi je procjena; tirumi zasad ne računa stvarna vremena pripreme u kuhinji, pa to nije obećanje.',
        'Nema dostave. Narudžbe za van s vremenom preuzimanja novost su i imaju svoju stranicu.',
        'Novo, izgrađeno i u demu, ali još ne u svakodnevnoj upotrebi u nekom objektu: opcije uz jelo, zajednička košarica stola i „još jedna runda“.',
        'S mobitela koji tri sata miruje više se ne može naručiti za taj stol, pa stari link ne može poslati narudžbu za tuđi stol.',
      ],
      faqTitle: 'Pitanja o naručivanju',
      faq: [
        { q: 'Primaju li konobari i dalje narudžbe?', a: 'Da, kad god gost tako želi. Novo: konobari mogu primati narudžbe na svom mobitelu, na isto stanje stola kao i narudžbe gostiju.' },
        { q: 'Mogu li prijatelji za istim stolom naručivati zajedno?', a: 'Da (novo). Svatko dodaje jela na svom mobitelu u zajedničku košaricu stola, a ona u kuhinju ide jednom.' },
        { q: 'Može li gost platiti karticom preko mobitela?', a: 'Danas ne. Gost zatraži račun s mobitela i plati za stolom, gotovinom ili na vašem terminalu za kartice.' },
        { q: 'Što ako gost pogriješi u narudžbi?', a: 'Uklonjeno jelo može se vratiti u košaricu, a osoblje može otkazati narudžbu uz zabilježen razlog.' },
        { q: 'Mogu li zaustaviti narudžbe kad je kuhinja puna?', a: 'Da. Isključite naručivanje, a jelovnik ostaje vidljiv uz kratko objašnjenje. Sustavu možete javiti i da kuhinja kasni.' },
        { q: 'Mogu li gosti za istim stolom podijeliti račun?', a: 'Da, s mobitela, među sobom.' },
      ],
      related: ['waiter-ordering', 'kitchen', 'digital-menu'],
    },

    kitchen: {
      meta: {
        title: 'Zaslon za kuhinju i šank u restoranu | tirumi',
        description:
          'Narudžbe se pojave na zaslonu u kuhinji i na šanku, a da ih nitko ne nosi: stol, vrijeme čekanja, alergeni i napomene. Mrežni pisač narudžbi nije obavezan.',
      },
      name: 'Zaslon za kuhinju i šank',
      cardLine: 'Narudžbe na pravom zaslonu, s alergenima',
      eyebrow: 'Zaslon za kuhinju i šank',
      h1: 'Svaka narudžba na pravom zaslonu, a da je nitko ne nosi',
      lede: 'Nove, pripremane i gotove narudžbe sa stolom, vremenom čekanja, alergenima i napomenama. Kuhinja vidi hranu, šank piće, a kombinacija se sama podijeli između njih.',
      shot: {
        screen: 'kitchen-01-board',
        alt: 'Zaslon u kuhinji sa stupcima za nove narudžbe, one u pripremi i gotove; narudžbe koje kasne označene su crveno.',
        caption: 'Zaslon u kuhinji: nove, u pripremi, gotove',
      },
      feature: {
        kind: 'anatomy',
        h2: 'Što kuhar vidi na jednoj narudžbi',
        intro: 'Sve što treba za kuhanje i serviranje, a da nitko ne mora ići pitati.',
        shot: { screen: 'kitchen-01-ticket', alt: 'Jedna narudžba na zaslonu u kuhinji za stol 11: vrt, narudžba 011, crvena oznaka kašnjenja od 17 minuta, jela s upozorenjima o alergenima i gumbi „Ready“.', caption: 'Jedna narudžba na zaslonu u kuhinji' },
        notes: [
          { title: 'Stol, dio sale i broj narudžbe', text: 'Stol 11 u vrtu, narudžba #011 i konobar kojem pripada.' },
          { title: 'Vrijeme, crveno kad kasni', text: 'Koliko se narudžba već priprema. Kad kasni, pocrveni.' },
          { title: 'Alergeni uz svaku stavku', text: 'Uz jelo se prikazuju alergeni koje je objekt upisao, kao podsjetnik; osoblje ih i dalje provjerava s gostom.' },
          { title: 'Jedan dodir po jelu', text: 'Jela se označavaju kao spremna jedno po jedno ili cijela narudžba odjednom.' },
        ],
      },
      pointsTitle: 'Što kuhinja dobiva',
      points: [
        { title: 'Narudžbe uživo', text: 'Na svakoj su stol, koliko već čeka, alergeni i napomena gosta. Pozivi i zahtjevi za račun stoje na vrhu.' },
        { title: 'Kuhinja i šank odvojeno', text: 'Kuhinja i šank vide samo svoje stavke. Kombinacija burgera i pića sama se podijeli: burger u kuhinju, piće na šank.' },
        { title: 'Zbirni pregled', text: 'Koliko kojeg jela trenutno čeka, priprema se i spremno je (na zaslonu „All day“).' },
        { title: 'Označi i poništi', text: 'Kuhari označe jela kao spremna; pogrešan dodir može se poništiti u roku koji odredite (standardno 90 sekundi).' },
        { title: 'Povijest, ponovni ispis i nadzor ispisa', text: 'Što je danas posluženo, uz mogućnost ponovnog ispisa narudžbe. Novo: narudžba koja se ne ispiše šalje se ponovno, prebacuje na rezervni pisač ili ostaje kao upozorenje dok netko ne reagira.' },
        { title: 'Zna se kad zaslon izgubi vezu', text: 'Zaslon pokaže je li povezan („Live“, „Reconnecting“, „Offline“) i zvoni kad stigne nova narudžba.' },
      ],
      second: {
        h2: 'Šank vidi samo pića',
        text: 'Isti zaslon, filtriran po radnom mjestu. Sustavu možete javiti da kuhinja zaostaje, a narudžbe izvan radnog vremena čekaju da ih konobar potvrdi.',
        shot: {
          screen: 'kitchen-03-bar',
          alt: 'Zaslon na šanku sa samo pićima za svaki stol.',
          caption: 'Isti zaslon, kako ga vidi šank',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Zaslon radi na bilo kojem tabletu ili zaslonu s web preglednikom.',
        'Za ispis narudžbi treba mrežni pisač (Epson Server Direct Print ili Star CloudPRNT, 80 ili 58 mm), koji se kupuje posebno; odgovarajući modeli stajali su u našoj provjeri cijena u BiH (listopad 2026.) oko 255 do 360 EUR po komadu (PDV nije naveden); cijene u Hrvatskoj mogu biti drukčije.',
        'Bez mrežnog pisača može se ispisivati s tableta preko Bluetooth ili USB pisača, ali tablet mora biti uključen, s otvorenim zaslonom za kuhinju.',
        'Ugašen pisač ili pisač bez papira ne može ispisivati. Nadzor ispisa (novo) pokušava ponovno, prebacuje narudžbu na rezervni pisač ili diže upozorenje na svakom zaslonu osoblja; zaslon je i dalje glavni.',
        'Novo, u demu i još ne u svakodnevnoj upotrebi u nekom objektu: opcije jela ispod svake stavke, rasprodaja jela s kuhinjskog zaslona, nadzor ispisa i narudžbe za van, na kojima piše PICKUP (preuzimanje), vrijeme i ime gosta.',
      ],
      faqTitle: 'Pitanja o zaslonu za kuhinju',
      faq: [
        { q: 'Kakav zaslon mi treba?', a: 'Bilo koji tablet ili zaslon s web preglednikom. Ništa se ne instalira.' },
        { q: 'Treba li mi pisač?', a: 'Ne. Zaslon radi i sam. Ako želite narudžbe na papiru, dodajte mrežni pisač Epson ili Star.' },
        { q: 'Ima li šank svoj zaslon?', a: 'Ima. Svako mjesto vidi samo svoje stavke, a kombinacija se podijeli između kuhinje i šanka.' },
        { q: 'Što ako nestane interneta?', a: 'Zaslon pokaže da se ponovno povezuje ili da je bez veze, pa osoblje zna da treba provjeriti; pokušava se ponovno povezati svakih 15 sekundi.' },
        { q: 'Vide li se alergeni na narudžbi?', a: 'Da. Na narudžbi su napomena gosta i alergeni koje je objekt upisao za jelo, kao podsjetnik; osoblje alergene i dalje provjerava s gostom.' },
        { q: 'Može li kuhinja jelo označiti kao rasprodano?', a: 'Može (novo). S kuhinjskog zaslona: do kraja posluživanja, do kraja dana ili do sutra, ili brojanjem porcija. Otvoreni jelovnici gostiju to pokažu bez ponovnog učitavanja.' },
        { q: 'Što ako se narudžba ne ispiše?', a: 'Novo: šalje se ponovno ili prebacuje na rezervni pisač, ako ste ga postavili. Ako je ne ispiše nijedan pisač, zaslon u kuhinji, mobiteli konobara i administracija pokazuju upozorenje dok je netko ponovno ne ispiše ili ne označi kao riješenu.' },
      ],
      related: ['print-safety', 'waiter', 'daily-menu'],
    },

    waiter: {
      meta: {
        title: 'Aplikacija za konobare i zaslon sale | tirumi',
        description:
          'Mobitel konobara pokazuje hranu za iznijeti, stolove koji zovu i račune za donijeti. Zaslon sale prikazuje sve stolove odjednom. Zone po smjenama.',
      },
      name: 'Aplikacija za konobare i zaslon sale',
      cardLine: 'Što je na redu za konobara, svi stolovi odjednom',
      eyebrow: 'Aplikacija za konobare i zaslon sale',
      h1: 'Znate koji stol vas treba prije nego što vam mahne',
      lede: 'Mobitel svakog konobara pokazuje što je na redu: hranu za iznijeti, stol koji zove, račun za donijeti i koliko koji stol duguje. Zaslon sale pokazuje cijelu salu.',
      shot: {
        screen: 'waiter-01-attention',
        alt: 'Mobitel konobara s iznosima koje stolovi duguju, narudžbama u kuhinji i karticama stolova koji traže pažnju.',
        caption: 'Mobitel konobara: što je na redu',
      },
      feature: {
        kind: 'anatomy',
        h2: 'Cijela sala, u bojama',
        intro: 'Zaslon sale pokazuje stanje svakog stola, pa tko god je slobodan vidi što treba učiniti.',
        shot: { screen: 'floor-02-crop', alt: 'Kartice stolova na zaslonu sale: stol 1 traži račun, stol 4 zove konobara, za stol 3 je hrana spremna, tri stola su zauzeta i imaju narudžbe u kuhinji.', caption: 'Zaslon sale' },
        notes: [
          { title: 'Traži račun', text: 'Gost je zatražio račun s mobitela („Wants bill“).' },
          { title: 'Zove konobara', text: 'Gost je pozvao konobara; vidi se i prije koliko vremena („Calling“).' },
          { title: 'Hrana spremna', text: 'Tanjuri za ovaj stol čekaju izdavanje („Food up“).' },
          { title: 'Zauzet', text: 'Gosti sjede; vidi se što je još u kuhinji i tko ih poslužuje („Seated“).' },
        ],
      },
      pointsTitle: 'Što konobari dobivaju',
      points: [
        { title: 'Što je na redu', text: 'Spremni tanjuri, pozivi i zahtjevi za račun, od najstarijeg; uz gumb „I’m going“, da dva konobara ne krenu do istog stola.' },
        { title: 'Moji stolovi', text: 'Što je koji stol naručio i koliko duguje. Konobar upiše je li plaćeno gotovinom ili na terminalu.' },
        { title: 'Zaslon sale', text: 'Zaslon na izdavanju prikazuje sve stolove: slobodan, zauzet, hrana spremna, zove, traži račun. Konobar se potvrđuje imenom i PIN-om.' },
        { title: 'Zone po smjeni', text: 'Voditelj smjene za večeras raspoređuje konobare na terasu, unutra ili u vrt, da obavijest stigne pravoj osobi.' },
        { title: 'Brza prijava', text: 'Konobara možete napraviti u nekoliko koraka; kartica za prijavu jednom prikaže adresu, korisničko ime, lozinku i PIN.' },
        { title: 'Kao aplikacija', text: 'Zaslon za konobara može se dodati na početni zaslon mobitela.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Obavijesti na zaključanom mobitelu podešavaju se za svaki objekt, a svaki konobar ih mora dopustiti na svom mobitelu.',
        'Zone se postavljaju za svaku smjenu; ako nitko nije raspoređen, uz stol piše „No waiter yet“.',
        'Terminal za kartice nije povezan: konobar upiše način plaćanja, a dnevni izvještaj ga uskladi.',
        'Novo, izgrađeno i u demu, ali još ne u svakodnevnoj upotrebi u nekom objektu: narudžbe i naplata na mobitelu konobara.',
      ],
      faqTitle: 'Pitanja o aplikaciji za konobare',
      faq: [
        { q: 'Moraju li konobari nešto instalirati?', a: 'Ne. Zaslon za konobara radi u pregledniku na mobitelu i može se dodati na početni zaslon kao aplikacija.' },
        { q: 'Hoće li konobar dobiti obavijest kad je mobitel zaključan?', a: 'Može, ali to se mora podesiti za vaš objekt, a svaki konobar mora dopustiti obavijesti na svom mobitelu. To radimo zajedno s vama pri uvođenju.' },
        { q: 'Mogu li dva konobara dijeliti zonu?', a: 'Mogu. Voditelj smjene raspoređuje konobare po zonama za svaku smjenu.' },
        { q: 'Kako se konobari prijavljuju?', a: 'Korisničkim imenom i lozinkom s kartice koju napravi vlasnik; zaslon sale koristi ime i PIN svakog konobara.' },
        { q: 'Mogu li konobari primati narudžbe na mobitelu?', a: 'Mogu (novo). Naručuju sa stranice stola na svom mobitelu, a narudžba ide na isto stanje stola kao i narudžbe gostiju.' },
      ],
      related: ['waiter-ordering', 'kitchen', 'ordering'],
    },

    analytics: {
      meta: {
        title: 'Analitika restorana i dnevni izvještaj | tirumi',
        description:
          'Pregled za vlasnika, zašto se promet promijenio u odnosu na prošli tjedan, dnevni izvještaj, jela koja gosti gledaju ali ne naruče i rezultati konobara.',
      },
      name: 'Pregled i analitika za vlasnika',
      cardLine: 'Što se prodalo, što su samo gledali, što promijeniti',
      eyebrow: 'Pregled i analitika za vlasnika',
      h1: 'Što se prodalo, što su gosti samo gledali i što promijeniti',
      lede: 'Pregled pokazuje današnji promet, otvorene stolove i pozive te tri najkorisnije stvari koje sada možete učiniti. Analitika objašnjava zašto se promet promijenio u odnosu na prošli tjedan.',
      shot: {
        screen: 'admin-01-dashboard',
        alt: 'Pregled za vlasnika: današnji promet, broj narudžbi, prosječna narudžba, zauzeti stolovi, zahtjevi za račun i tri stvari za učiniti.',
        caption: 'Pregled za vlasnika',
      },
      feature: {
        kind: 'gallery',
        h2: 'Odgovori, a ne samo brojke',
        intro: 'Svaki zaslon kaže što se promijenilo i zašto, običnim rečenicama.',
        items: [
          {
            title: 'Zašto se promet promijenio',
            text: 'U odnosu na prošli tjedan, rastavljeno na broj stolova, potrošnju po stolu i broj gostiju.',
            shot: { screen: 'admin-02-why', alt: 'Naslov analitike u demo objektu (izmišljeni podaci): neto promet u odnosu na prošli tjedan, rastavljen na stolove, goste po stolu, stavke i potrošnju.', caption: 'Analitika' },
          },
          {
            title: 'Što se isplati učiniti',
            text: 'Konkretni zadaci, uz to koliko vrijede tjedno, u valuti objekta, i kako stoji jelovnik.',
            shot: { screen: 'admin-04-tiles', alt: 'Pločice analize jelovnika: što se isplati učiniti tjedno, što donose preporuke, struktura jelovnika i koliko jela ima točnu maržu.', caption: 'Analiza jelovnika' },
          },
        ],
      },
      pointsTitle: 'Što vlasnik vidi',
      points: [
        { title: 'Zašto se promet promijenio', text: 'U odnosu na prošli tjedan, po broju stolova, potrošnji po stolu i broju gostiju; po dobu dana, danu i kategoriji.' },
        { title: 'Dnevni izvještaj', text: 'Promet po načinu plaćanja, što je još neplaćeno, i zatvaranje dana prema gotovini u ladici i zbroju s terminala.' },
        { title: 'Gledano, ali nenaručeno', text: 'Jela koja gosti otvore, a ne naruče, tjedno, u valuti objekta, uz prijedlog: nova slika, bolji opis ili provjera cijene.' },
        { title: 'Koliko donose preporuke', text: 'Koliko je puta koja preporuka prikazana, prihvaćena i plaćena, u usporedbi sa stolovima kojima nije prikazana nijedna.' },
        { title: 'Rezultati konobara', text: 'Stolovi, promet, brzina i ocjene gostiju za svakog konobara. Osoblju recite što se o njima bilježi.' },
        { title: 'Dnevnik i računi', text: 'Tko je što otkazao, vratio, ponovno ispisao ili promijenio, i kada. Vlasnik jednom prijavom vidi više objekata.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Nijedna blagajna u objektu još nije povezana s tirumijem (API za blagajne je nov), pa se svi brojevi odnose na narudžbe poslane kroz tirumi, a ne na prodaju zabilježenu samo na blagajni.',
        'Marže i podjela jela prema uspješnosti procjene su dok za svako jelo ne unesete trošak namirnica.',
        'Prognoza pripreme postaje korisna tek nakon nekoliko tjedana prodaje.',
        '„Koliko je aplikacija zaradila“ je gornja granica dok ne uključite kontrolnu skupinu stolova; s manje od 100 narudžbi na svakoj strani piše da rezultat nije pouzdan.',
      ],
      faqTitle: 'Pitanja o analitici',
      faq: [
        { q: 'Uključuje li moje podatke s blagajne?', a: 'Još ne. Nijedna blagajna u objektu nije povezana, pa izvještaji obuhvaćaju narudžbe poslane kroz tirumi. Otvoreni API za blagajne je nov.' },
        { q: 'Mogu li vidjeti dva objekta zajedno?', a: 'Da. Jedna prijava vlasnika vidi sve objekte jedan uz drugi, a osoblje svakog objekta vidi samo svoj.' },
        { q: 'Mogu li zatvoriti dan u tirumiju?', a: 'Da. Dnevni izvještaj uspoređuje ono što je osoblje upisalo s gotovinom u ladici i zbrojem s terminala.' },
        { q: 'Tko smije mijenjati stvari i bilježi li se to?', a: 'Vlasnik postavlja menadžere, a svako otkazivanje, povrat, ponovni ispis i izmjena upisuju se u dnevnik izmjena koji osoblje i menadžeri ne mogu uređivati.' },
      ],
      related: ['waiter', 'till-basics', 'loyalty'],
    },

    reservations: {
      meta: {
        title: 'Rezervacija stolova online za restorane | tirumi',
        description:
          'Gosti traže stol preko interneta; vi potvrdite, odbijete ili predložite drugi termin. Gost odgovor vidi na svojoj stranici, a na WhatsAppu ako ga postavite.',
      },
      name: 'Rezervacije',
      cardLine: 'Zahtjevi za stol koje potvrđujete ili odbijate',
      eyebrow: 'Rezervacije',
      h1: 'Na zahtjeve za stol odgovorite jednim dodirom',
      lede: 'Gost izabere dan, sat i broj osoba te ostavi ime i broj telefona. Vi potvrdite, odbijete ili predložite drugi termin. Dok netko ne odgovori, to je samo zahtjev.',
      shot: {
        screen: 'guest-16-reserve',
        alt: 'Stranica za rezervaciju na mobitelu: izbor dana, sata i broja gostiju.',
        caption: 'Rezervacija stola: dan, sat, broj osoba',
      },
      feature: {
        kind: 'steps',
        h2: 'Zahtjev, odgovor, stol',
        intro: 'Ništa nije rezervirano dok netko iz vašeg objekta ne kaže da jest.',
        steps: [
          { title: 'Gost pita', text: 'Dan, sat i broj osoba, ime i broj telefona. Bez registracije.' },
          { title: 'Vi odgovorite', text: 'Potvrdite, odbijete ili predložite drugi termin iz pregleda rezervacija.' },
          { title: 'Gost vidi odgovor', text: 'Na svojoj stranici rezervacije čim odgovorite, a na WhatsAppu ako ste ga postavili.' },
          { title: 'Planovi se mijenjaju', text: 'Gost može dodati rezervaciju u kalendar i otkazati je do termina.' },
        ],
      },
      pointsTitle: 'Kako radi',
      points: [
        { title: 'Vaša pravila', text: 'Najraniji i najkasniji termin, najveća skupina i koliko unaprijed se mora rezervirati.' },
        { title: 'Vi odlučujete', text: 'Zahtjevi čekaju u pregledu rezervacija: potvrdite, odbijete ili predložite drugi termin.' },
        { title: 'Gostova stranica', text: 'Gost vaš odgovor vidi na privatnoj poveznici, može ga dodati u kalendar i otkazati do termina.' },
        { title: 'Javite gostu s mobitela', text: 'Jedan dodir otvara WhatsApp, Viber ili SMS na vašem mobitelu, bez posebnog postavljanja; poruka ide s vašeg broja, uz uobičajene troškove operatera.' },
        { title: 'Automatske WhatsApp poruke', text: '„Primljeno“, „potvrđeno“, „odbijeno“ i „otkazano“, na jeziku gosta, s vašeg WhatsApp Business broja, gostima koji su rezervirali s WhatsApp brojem.' },
      ],
      second: {
        h2: 'Pregled rezervacija',
        text: 'Zahtjevi koji čekaju odgovor i večerašnje rezervacije na jednom popisu.',
        shot: {
          screen: 'admin-12-reservations',
          alt: 'Pregled rezervacija sa zahtjevima koji čekaju odgovor, svaki s gumbima Confirm i Decline.',
          caption: 'Pregled rezervacija',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Automatske WhatsApp poruke trebaju Meta poslovni račun, vaš WhatsApp broj i karticu za Metine naknade po poruci.',
        'Gosti bez WhatsAppa ne dobiju automatsku poruku, ali odgovor vide na svojoj stranici rezervacije.',
        'Rezervacija je zahtjev dok na nju ne odgovorite; tirumi sam ništa ne potvrđuje.',
      ],
      faqTitle: 'Pitanja o rezervacijama',
      faq: [
        { q: 'Mora li se gost registrirati?', a: 'Ne. Dovoljni su ime i broj telefona.' },
        { q: 'Potvrđuje li tirumi rezervacije automatski?', a: 'Ne. Netko iz vašeg objekta potvrdi, odbije ili predloži drugi termin.' },
        { q: 'Kako gost saznaje odgovor?', a: 'Na svojoj stranici rezervacije, koja se sama osvježava, i na WhatsAppu ako ste ga postavili ili ako dodirnete „Javi gostu“.' },
        { q: 'Mogu li isključiti rezervacije?', a: 'Da, u bilo kojem trenutku, u postavkama usluge.' },
      ],
      related: ['website', 'analytics', 'digital-menu'],
    },

    website: {
      meta: {
        title: 'Web stranica za restoran sa stranicom za jela | tirumi',
        description:
          'Vaš jelovnik postaje brza web stranica na vašoj domeni: posebna stranica za svako jelo na tri jezika, s podacima koje čitaju tražilice i AI asistenti.',
      },
      name: 'Web stranica i pretraga',
      cardLine: 'Vaša stranica, s posebnom stranicom za svako jelo',
      eyebrow: 'Web stranica i pretraga',
      h1: 'Vaš jelovnik kao web stranica koju čitaju ljudi i tražilice',
      lede: 'tirumi objavi vašu početnu stranicu, jelovnik, svaku kategoriju, svako jelo i stranicu za rezervacije kao pravi HTML na vašoj domeni, na tri jezika.',
      shot: {
        screen: 'guest-05-dish-detail',
        alt: 'Stranica jela na mobitelu: veliko polje za sliku, opis, alergeni, porcija i cijena.',
        caption: 'Svako jelo ima svoju stranicu i adresu',
      },
      feature: {
        kind: 'pages',
        h2: 'Što se objavi iz vašeg jelovnika',
        intro: 'Svaka stranica je pravi HTML na vlastitoj adresi, na bosanskom, engleskom i arapskom.',
        items: [
          { title: 'Početna stranica', text: 'Tko ste, gdje ste i kako se rezervira.' },
          { title: 'Jelovnik', text: 'Svaka kategorija na svojoj stranici.' },
          { title: 'Svako jelo', text: 'Posebna stranica za svako jelo, sa slikom, alergenima i cijenom.' },
          { title: 'Rezervacije', text: 'Kad su rezervacije uključene.' },
          { title: 'Za tražilice', text: 'Mapa stranice, strukturirani podaci i datoteka llms.txt.' },
        ],
        note: 'Sve se priprema unaprijed, iz istog jelovnika iz kojeg gosti naručuju.',
      },
      pointsTitle: 'Što dobivate',
      points: [
        { title: 'Stranica za svako jelo', text: 'Svako jelo ima svoju adresu koju možete podijeliti, na bosanskom, engleskom i arapskom.' },
        { title: 'Vaša domena', text: 'Stranica se nalazi na domeni vašeg objekta, a ne na našoj.' },
        { title: 'Čitljivo strojevima', text: 'Strukturirani podaci o restoranu, jelovniku, čestim pitanjima i rezervacijama, uz mapu stranice.' },
        { title: 'Spremno za AI asistente', text: 'Običan HTML i datoteka llms.txt, pa i asistenti koji ne pokreću JavaScript mogu pročitati jelovnik.' },
        { title: 'Brzo na mobitelu', text: 'Stranice se pripremaju unaprijed, pa se brzo otvaraju i na mobilnoj mreži.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Trebate vlastitu domenu na kojoj će stranica biti.',
        'Kad uključite ili isključite rezervacije ili način rada „samo jelovnik“, objavljena stranica se promijeni tek kad se ponovno izgradi; to podešavamo za svaki objekt posebno.',
        'Nijedna stranica ne može obećati mjesto u Googleu. Novu domenu tražilice otkrivaju mjesecima.',
      ],
      faqTitle: 'Pitanja o web stranici',
      faq: [
        { q: 'Trebam li posebnu web stranicu?', a: 'Ne. tirumi je napravi iz vašeg jelovnika. Ako već imate stranicu, s nje poveznicom vodite na jelovnik.' },
        { q: 'Hoće li moj objekt biti na vrhu Googlea?', a: 'To nitko ne može obećati. tirumi tražilicama i AI asistentima daje čiste, čitljive stranice; mjesto u pretrazi traži vrijeme i ovisi o mnogo čemu.' },
        { q: 'Radi li s mojom domenom?', a: 'Radi. Stranica se nalazi na domeni vašeg objekta.' },
      ],
      related: ['digital-menu', 'languages', 'reservations'],
    },

    till: {
      meta: {
        title: 'Radi uz vašu blagajnu i fiskalizaciju | tirumi',
        description:
          'tirumi radi uz vašu blagajnu, koja račune fiskalizira vašim certifikatom, i sam ne izdaje fiskalne račune. Što bilježi, što kaže hrvatski zakon i što je u planu.',
      },
      name: 'Blagajna i fiskalizacija',
      cardLine: 'Uz vašu blagajnu, pošteno objašnjeno',
      eyebrow: 'Blagajna i fiskalizacija',
      h1: 'Vaša blagajna ostaje. tirumi radi uz nju.',
      lede: 'tirumi prima narudžbe i šalje ih u kuhinju, na šank i konobarima. Ne izdaje i ne fiskalizira račune: račun i dalje izdaje vaša blagajna, koja ga fiskalizira vašim digitalnim certifikatom. Nove funkcije za naplatu i smjene te za zalihe i normative bilježe plaćanja, zatvaraju dan i prate stanje zaliha, ali ne izdaju fiskalne račune.',
      shot: {
        screen: 'admin-11-cash',
        alt: 'Dvije narudžbe na popisu narudžbi. Na svakoj su stol, iznos, gotovina ili terminal i gumb „Mark rung up“ za osoblje.',
        caption: 'Narudžbe: osoblje upiše gotovinu ili terminal, pa pritisne „Mark rung up“ kad je za prodaju izdan račun na blagajni',
      },
      feature: {
        kind: 'flow',
        h2: 'Tko što radi u jednoj prodaji',
        intro: 'tirumi vodi narudžbu. Račun izdaje vaša blagajna i fiskalizira ga vašim digitalnim certifikatom.',
        laneTirumi: 'tirumi',
        laneYours: 'Vaša blagajna',
        steps: [
          { who: 'tirumi', title: 'Gost naruči', text: 'S mobitela, za stolom.' },
          { who: 'tirumi', title: 'Kuhinja, šank i konobar to vide', text: 'Na svojim zaslonima, a da je nitko ne nosi.' },
          { who: 'yours', title: 'Račun se izdaje', text: 'Osoblje izda račun na blagajni, koja ga fiskalizira vašim certifikatom.' },
          { who: 'tirumi', title: 'Označeno u tirumiju', text: 'Osoblje označi da je račun izdan; dnevni izvještaj pokaže narudžbe uz koje račun još nije zabilježen.' },
        ],
        planned: 'Novo, samo u testnom načinu: otvoreni API za blagajne i veze s fiskalnim sustavima. U Hrvatskoj račun uvijek izdaje vaša blagajna, koja ga fiskalizira vašim certifikatom.',
        shot: { screen: 'admin-03-flag', alt: 'Dnevni izvještaj s upozorenjem da uz neke narudžbe još nije zabilježen fiskalni račun: provjerite je li za svaku izdan račun na blagajni pri plaćanju, pa to zabilježite pod „Orders“.', caption: 'Dnevni izvještaj upozorava na narudžbe uz koje još nije zabilježen račun' },
      },
      pointsTitle: 'Što tirumi radi danas',
      points: [
        { title: 'Ne izdaje račune', text: 'tirumi ne izdaje fiskalne račune i nije fiskalni sustav; inspektoru ga predstavite kao sustav za narudžbe.' },
        { title: 'Bilježi da je račun izdan', text: 'Osoblje označi da je za narudžbu izdan račun na blagajni i može upisati broj tog računa.' },
        { title: 'Pokaže što fali', text: 'Dnevni izvještaj pokaže koliko narudžbi još nema zabilježen fiskalni račun, da ih isti dan provjerite.' },
        { title: 'Bilježi terminal', text: 'Konobar označi „terminal“ ili „gotovina“, pa se zbroj s terminala može uskladiti s narudžbama.' },
      ],
      sections: [
        {
          h2: 'Na čemu radimo',
          paras: [
            'Novo, a isprobano samo u testnom načinu: otvoreni API na koji se može povezati svaki proizvođač blagajni te veze koje prodaju predaju vlastitom fiskalnom sustavu objekta u Srbiji i Republici Srpskoj. Za Hrvatsku, gdje softver blagajne fiskalizira svaki račun certifikatom objekta, veza je izrađena za to, isprobana samo na testnom servisu Porezne uprave i isključena za svaki objekt: tirumi danas Poreznoj upravi ništa ne šalje.',
            'Samo za Federaciju BiH, ne za Hrvatsku: veza koja bi svako plaćanje slala fiskalnom pisaču Tring, koji zatim ispisuje račun, izrađena je prema Tringovim objavljenim dokumentima. Još nije radila ni na jednom Tringovom poslužitelju ni uređaju i ostaje zaključana za svaki objekt dok Porezna uprava FBiH ne da pisano mišljenje da softver smije na ovaj način upravljati certificiranim fiskalnim pisačem i dok ne budu poznati Tringovi uvjeti. Do tada račun u FBiH dolazi s certificiranog uređaja objekta, kao i danas. U Hrvatskoj račun izdaje i fiskalizira vaša blagajna.',
            'Kad to bude radilo u pravom objektu, napisat ćemo ovdje. Ne prije.',
          ],
        },
        {
          h2: 'Što kaže zakon (Hrvatska)',
          paras: [
            'Zakon o fiskalizaciji (Narodne novine 89/2025) stupio je na snagu 1. rujna 2025. i zamijenio je stari zakon o fiskalizaciji u prometu gotovinom. Od 1. siječnja 2026. fiskalizacija računa u krajnjoj potrošnji vrijedi za sve načine plaćanja, uključujući plaćanje na transakcijski račun.',
            'Račun u krajnjoj potrošnji izdaje naplatni uređaj obveznika: pri izdavanju računa šalje fiskalizacijsku poruku Poreznoj upravi, koja vraća JIR. Na računu su JIR, ZKI i QR kod. Fiskalizaciji podliježu obveznici poreza na dohodak od samostalne djelatnosti i obveznici poreza na dobit; svoj status provjerite s računovođom.',
            'Ova stranica opisuje samo hrvatska pravila. Ovo je sažetak, a ne pravni savjet; pregledano 29. 11. 2026.',
          ],
        },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije fiskalni uređaj i ne izdaje fiskalne račune.',
        'Nijedna blagajna (POS) još nije povezana u objektu: otvoreni API za blagajne i veze s fiskalnim sustavima novi su i isprobani samo u testnom načinu. Račune i dalje izdaje vaša blagajna, kao i do sada.',
        'Terminal za kartice nije povezan; plaćanja na njemu se upisuju ručno.',
        'Povrat novca u tirumiju je samo zabilješka; sam povrat ide preko terminala ili blagajne.',
      ],
      faqTitle: 'Pitanja o blagajni i fiskalizaciji',
      faq: [
        { q: 'Izdaje li tirumi fiskalne račune?', a: 'Ne. Izdaje ih vaša blagajna, koja ih fiskalizira vašim digitalnim certifikatom. tirumi samo čuva broj računa koji osoblje upiše.' },
        { q: 'Moram li mijenjati blagajnu?', a: 'Ne. tirumi radi uz blagajnu koju već imate.' },
        { q: 'Hoće li se narudžbe same pojaviti na blagajni?', a: 'Još ni u jednom objektu. Otvoreni API za blagajne je izgrađen (novo, isproban u testnom načinu); blagajna se pojavi tek kad je njezin proizvođač poveže. Do tada osoblje račune izdaje na blagajni kao i do sada.' },
        { q: 'Odnosi li se novi zakon o fiskalizaciji na tirumi?', a: 'Zakon se odnosi na obveznike fiskalizacije, a tirumi nije fiskalni sustav i ne izdaje račune. Za svoj objekt pitajte knjigovođu.' },
      ],
      related: ['till-basics', 'connections', 'stock'],
    },

    'waiter-ordering': {
      meta: {
        title: 'Narudžbe preko konobara i stanje stola | tirumi',
        description:
          'Konobari primaju narudžbe na mobitelu, na isti stol kao i gosti. Jedna zajednička košarica po stolu i još jedna runda jednim dodirom. Novo, u demu.',
      },
      name: 'Narudžbe preko konobara i stanje stola',
      cardLine: 'Narudžbe s mobitela konobara, jedno stanje po stolu',
      eyebrow: 'Novo · Narudžbe preko konobara',
      h1: 'Narudžbu prima mobitel konobara. Stol ima jedno stanje.',
      lede: 'Konobari primaju narudžbe na svom mobitelu, s istim jelovnikom, opcijama i narudžbama za kuhinju kao i gosti. Što god stol naruči, s bilo kojeg mobitela, ide na isto stanje stola. Novo: izgrađeno i u demu, još nije u svakodnevnoj upotrebi u nekom objektu.',
      shot: {
        screen: 'waiter-04-order-pad',
        alt: 'Blok za narudžbe konobara na mobitelu: brze tipke za najčešće naručivana jela, kategorije jelovnika, košarica gostiju koja čeka i runda spremna za slanje.',
        caption: 'Blok za narudžbe konobara, stol 13',
      },
      feature: {
        kind: 'steps',
        h2: 'Jedan stol, od prve runde do plaćanja',
        intro: 'Gosti i konobar dodaju na isti stol, a kuhinja svaku rundu dobije samo jednom (demo restoran, izmišljeni podaci).',
        steps: [
          {
            title: 'Konobar prima narudžbu',
            text: 'Brze tipke za jela koja objekt najviše prodaje, cijeli jelovnik i opcije uz svaku stavku. Jedan dodir šalje rundu.',
            shot: { screen: 'waiter-04-order-pad', alt: 'Blok za narudžbe s brzim tipkama i rundom spremnom za slanje.', caption: 'Blok za narudžbe' },
          },
          {
            title: 'Jedno stanje za stol',
            text: 'Sve runde na stanju stola, tko god ih je naručio. Zajednička košarica gostiju čeka na istom zaslonu dok je netko ne pošalje.',
            shot: { screen: 'waiter-03-table-check', alt: 'Stol 13 na mobitelu konobara: 84,50 KM za platiti, košarica gostiju s četiri jela i već naručene runde.', caption: 'Stanje stola 13' },
          },
          {
            title: 'Naplata za stolom',
            text: 'Cijeli iznos, po stavkama, po gostu, na jednake dijelove ili po iznosu, gotovinom ili na vašem terminalu za kartice.',
            shot: { screen: 'waiter-05-pay', alt: 'Naplata stola 13 na mobitelu konobara: sve, po stavkama, po gostu, na jednake dijelove ili iznos; gotovina, kartica ili drugo.', caption: 'Naplata' },
          },
        ],
      },
      pointsTitle: 'Što se mijenja u sali',
      points: [
        { title: 'Blok za narudžbe na mobitelu', text: 'Brze tipke za najčešće naručivana jela, pretraga i kategorije, opcije uz svaku stavku i napomena za kuhinju.' },
        { title: 'Jedno stanje po stolu', text: 'Narudžbe gostiju i konobara idu na isto stanje stola, pa stol plaća jednom.' },
        { title: 'Zajednička košarica stola', text: 'Prijatelji dodaju jela na svojim mobitelima u jednu košaricu, svaka stavka s njihovim imenom, a u kuhinju ide jednom.' },
        { title: 'Još jedna runda', text: 'Jedan dodir vraća pića iz zadnje runde u košaricu na provjeru i slanje. Što je rasprodano, imenuje se, a ne izostavlja tiho.' },
        { title: 'Naplata za stolom', text: 'Naplatite cijeli iznos ili ga podijelite po stavkama, po gostu, na jednake dijelove ili po iznosu, gotovinom ili na terminalu za kartice.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: izgrađeno, isprobano i u demu, ali još nije u svakodnevnoj upotrebi u nekom objektu.',
        'Plaćanje karticom na mobitelu gosta ostaje isključeno. Gosti plaćaju konobaru gotovinom ili na vašem terminalu za kartice; tirumi plaćanje zabilježi, ali terminal nije povezan.',
        'U Hrvatskoj gost pri plaćanju mora dobiti fiskalizirani račun s vaše blagajne; osoblje može upisati njegov broj.',
        'Jelo koje je rasprodano odbija se kad se runda pošalje, a konobar vidi koje je.',
      ],
      faqTitle: 'Pitanja o narudžbama preko konobara',
      faq: [
        { q: 'Mogu li gosti i dalje sami naručivati?', a: 'Mogu. Gosti i konobari dodaju na isti stol i sve ide na isto stanje stola.' },
        { q: 'Što je zajednička košarica?', a: 'Svi za stolom dodaju jela na svom mobitelu u jednu košaricu. Uz svaku stavku vidi se tko ju je dodao, a cijela košarica u kuhinju ide jednom, a šalje je gost ili konobar.' },
        { q: 'Može li konobar ponoviti zadnju rundu?', a: 'Može. „Još jedna runda“ vraća pića iz zadnje runde u košaricu na provjeru i slanje; rasprodano piće se imenuje.' },
        { q: 'Koristi li se već u nekom objektu?', a: 'Još ne. Izgrađeno je, isprobano i u demu. Napisat ćemo ovdje kad bude radilo u pravom objektu.' },
      ],
      related: ['waiter', 'ordering', 'till-basics'],
    },

    loyalty: {
      meta: {
        title: 'Kartica s pečatima, popis gostiju i poruke | tirumi',
        description:
          'Gost se kartici s pečatima pridruži nakon narudžbe, uz zasebnu privolu za ponude. Nagrade, kodovi za popust, kampanje i stranica s gostovim podacima.',
      },
      name: 'Program vjernosti i poruke gostima',
      cardLine: 'Kartica s pečatima, kodovi za popust, stranica s podacima gosta',
      eyebrow: 'Novo · Program vjernosti',
      h1: 'Kartica s pečatima kojoj se gost pridruži nakon narudžbe, nikad prije',
      lede: 'Kad je narudžba poslana, gost se može pridružiti vašoj kartici s pečatima brojem mobitela. Ponude su zaseban izbor za svaki kanal, a kućice su prazne. Vi vidite tko se vraća; gost može vidjeti, ispraviti ili izbrisati što čuvate. Novo: izgrađeno i u demu, još nije u svakodnevnoj upotrebi u nekom objektu.',
      shot: {
        screen: 'guest-18-stamps-join',
        alt: 'Nakon narudžbe, na mobitelu: skupljanje pečata brojem mobitela i dvije neoznačene kućice za ponude na WhatsAppu i e-mailom.',
        caption: 'Pridruživanje kartici nakon narudžbe',
      },
      feature: {
        kind: 'steps',
        h2: 'Pridruži se, potvrdi, skupljaj',
        intro: 'Naručivanje radi jednako, pridružio se gost ili ne (demo restoran, izmišljeni podaci).',
        steps: [
          {
            title: 'Pridruživanje nakon narudžbe',
            text: 'Broj mobitela i jedna prazna kućica za svaki kanal ponuda. Pridruživanje kartici nikoga ne upisuje u ponude.',
            shot: { screen: 'guest-18-stamps-join', alt: 'Ponuda kartice s pečatima ispod poslane narudžbe, s poljem za broj mobitela i neoznačenim kućicama.', caption: 'Pridruživanje' },
          },
          {
            title: 'Potvrda broja',
            text: 'Gost pošalje kratki kod na vaš WhatsApp Business broj, što dokazuje da je broj njegov. Tada počinju pečati.',
            shot: { screen: 'guest-19-stamps-joined', alt: 'Narudžba poslana i kod koji gost šalje na WhatsAppu da potvrdi broj.', caption: 'Potvrda' },
          },
          {
            title: 'Njegova stranica',
            text: 'Pečati, nagrade i kodovi, ono na što je pristao te gumbi za ispravak, preuzimanje i brisanje njegovih podataka.',
            shot: { screen: 'guest-20-guest-page', alt: 'Vlastita stranica gosta: kartica s pečatima, poruke na koje je pristao s prekidačima i njegovi podaci.', caption: 'Stranica gosta' },
          },
        ],
      },
      pointsTitle: 'Što radi',
      points: [
        { title: 'Kartica s pečatima', text: 'Pečati za plaćene posjete iznad najmanjeg iznosa koji odredite, nagrada koju izaberete (jelo ili popust u iznosu) i dnevno ograničenje po mobitelu.' },
        { title: 'Kodovi za popust', text: 'Popust u postotku ili iznosu, uz datume, ograničenje broja uporaba i najmanju narudžbu. Osoblje ih primijeni na stanje stola.' },
        { title: 'Kampanje za one koji su pristali', text: 'Poruke dobrodošlice, povratka i jednokratne poruke članovima koji su označili taj kanal, uz kontrolnu skupinu kojoj se ne šalje, da vidite učinak.' },
        { title: 'Jedan zahtjev za recenziju za sve', text: 'Svaki gost koji ocijeni posjet vidi istu poveznicu za recenziju, bez obzira na ocjenu. Niska ocjena vas upozori, da to možete provjeriti.' },
        { title: 'Gostova stranica s podacima', text: 'Gost vidi što čuvate, može to ispraviti, preuzeti, povući privolu ili sve izbrisati.' },
        { title: 'Prikriveno u administraciji', text: 'Brojevi telefona u popisima su djelomično skriveni, a svaki izvoz i brisanje upisuje se u dnevnik izmjena.' },
      ],
      second: {
        h2: 'Vaši gosti na jednom mjestu',
        text: 'Članovi, koliko se često vraćaju, iskorištene nagrade, upotrijebljeni kodovi, poslane poruke i zahtjevi za podacima koji čekaju odgovor.',
        shot: {
          screen: 'admin-23-guests',
          alt: 'Pregled gostiju: članovi, računi s članom, posjeti po članu, nagrade, upotrijebljeni kodovi, poruke, gosti u kontrolnoj skupini i zahtjevi za podacima.',
          caption: 'Pregled gostiju',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: izgrađeno i u demu, ali još nije u svakodnevnoj upotrebi u nekom objektu.',
        'Kampanje i ponude ne šalju ništa dok ne povežete WhatsApp Business broj ili e-mail pošiljatelja i dok pravnik ne pregleda tekstove privola, koji su danas nacrti.',
        'Gosti broj potvrđuju na WhatsAppu, pa kartica s pečatima traži povezan vaš WhatsApp Business broj.',
        'Vaš objekt odgovara za podatke svojih gostiju, a tirumi ih obrađuje za vas; ugovor o tome je nacrt dok ga pravnik ne pregleda.',
      ],
      faqTitle: 'Pitanja o programu vjernosti',
      faq: [
        { q: 'Moraju li se gosti pridružiti da bi naručili?', a: 'Ne. Naručivanje radi jednako u oba slučaja, a kartica se nudi tek nakon što je narudžba poslana.' },
        { q: 'Upisuje li pridruživanje gosta u ponude?', a: 'Ne. Svaki kanal ponuda je zasebna prazna kućica, a povući privolu jednako je lako kao je dati.' },
        { q: 'Mogu li danas poslati kampanju?', a: 'Još ne. Poruke se ne šalju dok ne povežete WhatsApp ili e-mail i dok pravnik ne pregleda tekstove privola.' },
        { q: 'Skrivate li loše recenzije?', a: 'Ne. Svaki gost koji ocijeni posjet vidi istu poveznicu za recenziju. Niska ocjena vas i privatno upozori, da to možete provjeriti.' },
      ],
      related: ['ordering', 'analytics', 'till-basics'],
    },

    'daily-menu': {
      meta: {
        title: 'Dnevni jelovnik, vremena jelovnika i rasprodaja | tirumi',
        description:
          'Doručak, ručak i večera po satu, dnevni jelovnik s vlastitim cijenama u jelovniku za goste i na web stranici te jela rasprodana ili brojana po porcijama.',
      },
      name: 'Dnevni jelovnik i rasprodaja',
      cardLine: 'Vremena jelovnika, dnevni jelovnik, brojanje porcija',
      eyebrow: 'Novo · Dnevni jelovnik i rasprodaja',
      h1: 'Pravi jelovnik u pravi sat, i ništa što ne možete poslužiti',
      lede: 'Postavite vrijeme doručka, ručka i večere, objavite današnji dnevni jelovnik s cijenom za taj dan te rasprodajte jelo iz kuhinje ili brojite njegove porcije. Otvoreni jelovnici gostiju prate promjene bez ponovnog učitavanja. Novo: izgrađeno i u demu, još nije u svakodnevnoj upotrebi u nekom objektu.',
      shot: {
        screen: 'admin-29-daily-menu',
        alt: 'Uređivač dnevnog jelovnika: današnji datum, objavljeno u 08:23 i naslov na engleskom i bosanskom.',
        caption: 'Uređivač dnevnog jelovnika',
      },
      feature: {
        kind: 'gallery',
        h2: 'Četiri načina na koja jelovnik prati dan',
        intro: 'Svaki mijenja što gosti mogu naručiti, na mobitelima i na vašoj web stranici.',
        items: [
          {
            title: 'Vremena jelovnika',
            text: 'Doručak, ručak i večera prodaju se u dane i sate koje postavite, po satu restorana.',
            shot: { screen: 'admin-28-times-panel', alt: 'Vremena jelovnika: doručak je sada uključen do 11:30, ručak od 11:30 do 16:00, večera od 16:00 do 23:00, svaki s prekidačem.', caption: 'Vremena jelovnika' },
          },
          {
            title: 'Rasprodano iz kuhinje',
            text: 'Jedan dodir zaustavlja narudžbe jela do kraja posluživanja, do kraja dana ili do sutra, ili dok ga ne vratite.',
            shot: { screen: 'kitchen-05-sold-out-panel', alt: 'Kuhinjski list rasprodanih jela: jela po kategorijama, svako s gumbom „86“, i jedno brojano jelo s 19 preostalih.', caption: 'Kuhinjski list rasprodanih jela' },
          },
          {
            title: 'Brojane porcije',
            text: 'Postavite koliko porcija imate. Svaka narudžba skida jednu, a na nuli se jelo samo rasprodaje.',
            shot: { screen: 'admin-30-stock-panel', alt: 'Popis zaliha: mezze doručak s 19 preostalih, burger kombinacija pri kraju s 3 preostala, čokoladna lava torta rasprodana, mojito od malina rasprodan dok ga ne vratite.', caption: 'Brojana i rasprodana jela' },
          },
          {
            title: 'Cijena za taj dan',
            text: 'Jelu s dnevnog jelovnika dajte vlastitu cijenu za danas. Gosti je vide i ta im se cijena naplaćuje taj dan; sljedeći dan vraća se cijena iz jelovnika.',
            shot: { screen: 'admin-29-day-price-panel', alt: 'Tri jela s dnevnog jelovnika, svako s današnjom cijenom uz cijenu iz jelovnika: juha 6,50 umjesto 8,50 KM, rižoto 13,50 umjesto 17,00 KM, crème brûlée 8,00 umjesto 10,50 KM.', caption: 'Cijene za danas' },
          },
        ],
      },
      pointsTitle: 'Što radi',
      points: [
        { title: 'Vremena jelovnika', text: 'Svako jelo može pripadati doručku, ručku ili večeri. Jelo bez vremena jelovnika prodaje se dok god radite.' },
        { title: 'Dnevni jelovnik', text: 'Izaberite današnja jela, svakom po želji dajte cijenu za taj dan i objavite ih: vide se na vrhu jelovnika za goste i na vašoj web stranici, cijeli dan.' },
        { title: 'Rasprodano do…', text: 'S kuhinjskog zaslona ili mobitela konobara: do kraja posluživanja, do kraja dana, do sutra ili dok ga ne vratite.' },
        { title: 'Brojanje porcija', text: 'Svaka narudžba skida porciju; na nuli se jelo rasprodaje. Brojač se može vraćati na početno stanje svaki dan ili svako posluživanje.' },
        { title: 'Porcije se vraćaju', text: 'Ako se narudžba otkaže prije nego što je kuhinja počne pripremati, njezine porcije vraćaju se u brojač.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: izgrađeno i u demu, ali još nije u svakodnevnoj upotrebi u nekom objektu.',
        'Cijena za taj dan vrijedi samo na dan za koji je dnevni jelovnik objavljen i ima prednost pred akcijskom cijenom; dodaci se naplaćuju povrh nje.',
        'Vremena jelovnika i brojanje porcija uključuju se za svaki objekt u administraciji, pod „Features“.',
        'Jelo rasprodano usred posluživanja pokaže se u otvorenim jelovnicima gostiju bez ponovnog učitavanja, ili pri sljedećoj provjeri ako je mobitel izgubio vezu. Narudžba poslana u tom trenutku se odbija, a gost vidi koje jelo.',
      ],
      faqTitle: 'Pitanja o dnevnom jelovniku',
      faq: [
        { q: 'Mogu li imati zaseban jelovnik za doručak i ručak?', a: 'Mogu. Postavite vremena jelovnika i jela koja svako prodaje; izvan svog vremena jelo se ne može naručiti.' },
        { q: 'Gdje se prikazuje dnevni jelovnik?', a: 'Na vrhu jelovnika za goste i na vašoj web stranici, čim ga objavite.' },
        { q: 'Može li dnevni jelovnik imati svoje cijene?', a: 'Može. Jelu dajte cijenu za danas: gosti je vide i ta im se cijena naplaćuje taj dan, a sljedeći dan vraća se cijena iz jelovnika.' },
        { q: 'Tko može jelo označiti kao rasprodano?', a: 'Kuhinja sa svog zaslona, konobari sa svog mobitela, a menadžeri u administraciji.' },
        { q: 'Što se dogodi kad brojanom jelu ponestane porcija?', a: 'Na nuli se samo rasprodaje. Narudžba kojoj bi trebalo više odbija se, a gost vidi koje jelo.' },
      ],
      related: ['digital-menu', 'kitchen', 'website'],
    },

    'till-basics': {
      meta: {
        title: 'Naplata i smjene: podjela, presjek (X) i zaključak (Z) | tirumi',
        description:
          'Stanje stola, podjela, storno i popust uz razlog, povrat, smjene i ladica s novcem, presjek smjene (X), dnevni zaključak (Z) i izvoz. Ništa od toga nije fiskalno.',
      },
      name: 'Naplata i smjene',
      cardLine: 'Podjela, smjene, presjek (X) i zaključak (Z)',
      eyebrow: 'Novo · Naplata i smjene (nefiskalno)',
      h1: 'Naplatite, zatvorite smjenu, prebrojite ladicu',
      lede: 'Svaki stol ima jedno stanje. Naplatite cijeli iznos ili dio, stornirajte ili dajte popust uz razlog, zatvorite smjenu prema novcu koji ste prebrojili i zatvorite dan numeriranim dnevnim zaključkom (Z), koji nije fiskalno izvješće. Uz zalihe i normative svaka prodaja sa zaliha skida i svoje sastojke. tirumi ne izdaje fiskalne račune: račun i dalje izdaje i fiskalizira blagajna vašeg objekta. Novo: izgrađeno i u demu, još nije u svakodnevnoj upotrebi u nekom objektu.',
      shot: {
        screen: 'till-01-check',
        alt: 'Naplata: otvoreni stolovi lijevo s iznosom koji svaki duguje, te stanje stola 1 sa svim stavkama i 29,00 KM za platiti.',
        caption: 'Naplata: otvoreni stolovi i stanje jednog stola',
      },
      feature: {
        kind: 'gallery',
        h2: 'Od prve naplate do brojanja ladice',
        intro: 'Svaki korak bilježi tko ga je napravio i zašto, a ništa se ne ispravlja neprimjetno.',
        items: [
          {
            title: 'Naplata stola',
            text: 'Cijeli iznos, po stavkama, po gostu, na jednake dijelove ili po iznosu. Gotovina uz izračun ostatka, terminal za kartice ili više plaćanja.',
            shot: { screen: 'till-02-pay-panel', alt: 'Naplata 29,00 KM za stol 1: sve, po stavkama, po gostu, na jednake dijelove ili iznos; gotovina, kartica ili drugo; primljeni iznos.', caption: 'Naplata stola' },
          },
          {
            title: 'Presjek smjene (X)',
            text: 'Prodaja, popusti, storna, PDV i novac koji ladica treba imati, bez zatvaranja ičega.',
            shot: { screen: 'till-04-x-panel', alt: 'Presjek smjene (X): 15 narudžbi za 546,00 KM, bez popusta i storna, PDV 17 % 79,33 KM, gotovina 63,00 KM, početno stanje 100,00 KM, 163,00 KM očekivano u ladici.', caption: 'Presjek smjene (X), nije fiskalno izvješće' },
          },
          {
            title: 'Zatvaranje smjene',
            text: 'Prebrojite ladicu. Razlika se zabilježi i ne može se naknadno ispraviti.',
            shot: { screen: 'till-05-shift-panel', alt: 'Zatvaranje smjene: očekivano 163,00 KM, prebrojeno 163,00 KM, ladica se slaže.', caption: 'Zatvaranje smjene' },
          },
        ],
      },
      pointsTitle: 'Što radi naplata',
      points: [
        { title: 'Jedno stanje po stolu', text: 'Narudžbe gostiju i konobara na jednom stanju stola, sa svakom stavkom i onim što je plaćeno.' },
        { title: 'Podjela na bilo koji način', text: 'Po stavkama, po gostu, na jednake dijelove ili po iznosu; svaki dio plaća se zasebno.' },
        { title: 'Storno, popust, povrat', text: 'Za svako treba razlog i odgovarajuće ovlaštenje, a upisuje se u dnevnik izmjena.' },
        { title: 'Smjene i ladica s novcem', text: 'Otvorite s početnim stanjem, bilježite unos i izdavanje novca i zatvorite prema novcu koji ste prebrojili.' },
        { title: 'Presjek smjene (X) i dnevni zaključak (Z)', text: 'Presjek tijekom smjene. Dnevni zaključak ima redni broj i zbrojeve po načinu plaćanja, stopi PDV-a i konobaru; nije fiskalno izvješće.' },
        { title: 'Izvoz za knjigovođu', text: 'Dnevni zbrojevi ili svaka stavka, kao CSV datoteka.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: izgrađeno i u demu, ali još nije u svakodnevnoj upotrebi u nekom objektu.',
        'tirumi ne izdaje fiskalne račune. U Hrvatskoj račun i dalje izdaje blagajna vašeg objekta i fiskalizira ga vašim certifikatom. Presjek smjene (X) i dnevni zaključak (Z) u tirumiju nisu fiskalna izvješća; fiskalna strana ostaje na blagajni vašeg objekta.',
        'Plaćanje karticom na mobitelu gosta ostaje isključeno; terminal za kartice se bilježi, nije povezan.',
        'Napojnice karticom nisu uključene. U Hrvatskoj se napojnica karticom prijavljuje Poreznoj upravi preko vaše blagajne; gotovinske napojnice mogu se zabilježiti.',
        'Još nema načina rada bez interneta: naplati treba internetska veza.',
        'U Federaciji BiH veza s fiskalnim pisačima Tring izgrađena je, ali zaključana dok Porezna uprava FBiH ne da pisano mišljenje; do tada osoblje ondje upisuje broj računa s certificiranog uređaja. To se ne odnosi na Hrvatsku, gdje račun izdaje i fiskalizira blagajna vašeg objekta.',
      ],
      faqTitle: 'Pitanja o naplati i smjenama',
      faq: [
        { q: 'Zamjenjuje li ovo moju blagajnu?', a: 'Ne. U Hrvatskoj račun i dalje izdaje i fiskalizira blagajna vašeg objekta, s vašim certifikatom. tirumi bilježi plaćanje i može čuvati broj računa koji osoblje upiše.' },
        { q: 'Je li dnevni zaključak (Z) fiskalno izvješće?', a: 'Ne. Presjek smjene (X) i dnevni zaključak (Z) nisu fiskalna izvješća, nego interni izvještaji iz tirumija. Fiskalna strana ostaje na blagajni vašeg objekta.' },
        { q: 'Može li konobar stornirati stavku?', a: 'Samo uz ovlaštenje koje mu date, i uvijek uz razlog koji ulazi u dnevnik izmjena.' },
        { q: 'Mogu li gosti za istim stolom platiti zasebno?', a: 'Mogu. Podijelite po stavkama, po gostu, na jednake dijelove ili po iznosu; svaki dio plaća se zasebno.' },
      ],
      related: ['till', 'stock', 'connections'],
    },

    connections: {
      meta: {
        title: 'Povezivanje blagajni i fiskalnih sustava | tirumi',
        description:
          'Otvoreni API za blagajne, agent u objektu za blagajne na računalu i fiskalne veze isprobane samo u testnom načinu. tirumi ne izdaje fiskalne račune.',
      },
      name: 'Povezivanje blagajni i fiskalnih sustava',
      cardLine: 'Otvoreni API za blagajne, fiskalne veze u testnom načinu',
      eyebrow: 'Novo · Povezivanje',
      h1: 'Otvorena vrata za vašu blagajnu i fiskalni sustav iza nje',
      lede: 'Proizvođač blagajne može se s tirumijem povezati jednom; tada narudžbe, plaćanja i zatvaranja dana mogu stizati na blagajnu, a blagajna može slati runde i brojeve računa natrag. Fiskalne veze izgrađene su i isprobane samo na testnim sustavima. Novo: ništa još nije povezano ni u jednom objektu.',
      shot: {
        screen: 'admin-31-connections',
        alt: 'Povezivanje: primjer blagajne u oblaku s adresom za webhook, gumbi za dodavanje blagajne ili agenta u objektu te postavka prema kojoj račun izdaje i fiskalizira blagajna objekta.',
        caption: 'Stranica Povezivanje u administraciji',
      },
      feature: {
        kind: 'flow',
        h2: 'Tko što radi kad je blagajna povezana',
        intro: 'tirumi prima narudžbu. Račun izdaje vaša blagajna i fiskalizira ga vašim digitalnim certifikatom.',
        laneTirumi: 'tirumi',
        laneYours: 'Vaša blagajna',
        steps: [
          { who: 'tirumi', title: 'Narudžba je poslana', text: 'Od gosta ili konobara, s mobitela.' },
          { who: 'tirumi', title: 'Stiže na vašu blagajnu', text: 'Kao potpisana poruka ili preko agenta u objektu na računalu.' },
          { who: 'yours', title: 'Prodaja se fiskalizira', text: 'Vaša blagajna izdaje račun i fiskalizira ga vašim certifikatom.' },
          { who: 'yours', title: 'Broj se vraća', text: 'Blagajna javi broj računa; tirumi ga čuva uz plaćanje.' },
        ],
        planned: 'Fiskalne veze za Hrvatsku, Srbiju i Republiku Srpsku isprobane su samo na testnim sustavima (u Hrvatskoj na testnom servisu Porezne uprave) i isključene su za svaki objekt; tirumi danas Poreznoj upravi ništa ne šalje. U Hrvatskoj račun uvijek izdaje i fiskalizira blagajna vašeg objekta, s vašim certifikatom.',
        shot: { screen: 'admin-31-fiscal-panel', alt: 'Primjer iz BiH, fiskalne postavke za objekt u Federaciji BiH: račune izdaje fiskalni uređaj objekta, osoblje uz plaćanje upisuje broj računa, a tirumi ne izdaje fiskalne račune.', caption: 'Primjer iz demo objekta u BiH; u Hrvatskoj račun izdaje i fiskalizira vaša blagajna.' },
      },
      pointsTitle: 'Što je izgrađeno',
      points: [
        { title: 'Otvoreni API za blagajne', text: 'Objavljen i dokumentiran: otvoriti račun, pročitati ga, poslati rundu u kuhinju, uskladiti stavke jelovnika i prijaviti broj računa.' },
        { title: 'Potpisane poruke', text: 'Narudžbe, plaćanja, storna i zatvaranja dana šalju se potpisana i ponavljaju se oko 14 sati ako blagajna ne odgovori.' },
        { title: 'Agent u objektu', text: 'Mali program na računalu u objektu, za blagajne i fiskalne uređaje koji su ondje, a ne u oblaku.' },
        { title: 'Sigurna ponavljanja', text: 'Svaki zapis nosi ključ, kako ponovljena poruka ne bi napravila drugu narudžbu ni drugo plaćanje.' },
        { title: 'Fiskalni adapteri u testnom načinu', text: 'Hrvatska (veza izrađena za fiskalizaciju certifikatom objekta, isprobana samo na testnom servisu Porezne uprave i isključena za svaki objekt; tirumi Poreznoj upravi ništa ne šalje), Srbija (sandbox odobrenog fiskalnog servisa u oblaku) i Republika Srpska (testno okruženje). Federacija BiH (ne odnosi se na Hrvatsku): izgrađena je veza preko koje bi fiskalni pisač Tring ispisivao račun za svako plaćanje; još nije radila na Tringovom uređaju i zaključana je dok Porezna uprava FBiH ne da pisano mišljenje. Sve su isključene za svaki objekt.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: izgrađeno i isprobano, ali nije povezano ni s jednom blagajnom ni fiskalnim sustavom u nekom objektu.',
        'Fiskalne veze su samo u testnom načinu i isključene su za svaki objekt. Veza s fiskalnim pisačima Tring za Federaciju BiH ostaje zaključana dok ne stignu pisano mišljenje Porezne uprave FBiH i Tringovi uvjeti.',
        'U Hrvatskoj račun izdaje blagajna vašeg objekta i fiskalizira ga vašim certifikatom; tirumi ne izdaje fiskalne račune.',
        'Proizvođač blagajne mora sam izgraditi svoju stranu veze; API je otvoren za svakoga.',
      ],
      faqTitle: 'Pitanja o povezivanju',
      faq: [
        { q: 'Koje se blagajne mogu povezati?', a: 'Svaka blagajna čiji proizvođač izgradi vezu prema otvorenom API-ju. Nijedna još nije povezana u nekom objektu.' },
        { q: 'Hoće li tirumi fiskalizirati moju prodaju?', a: 'Ne. tirumi ne izdaje i ne fiskalizira račune. U Hrvatskoj račun izdaje blagajna vašeg objekta i fiskalizira ga vašim certifikatom. U Federaciji BiH račun dolazi s certificiranog uređaja objekta; veza koja bi prodaju slala fiskalnom pisaču Tring izgrađena je i zaključana dok Porezna uprava FBiH ne da pisano mišljenje. Fiskalne veze za Hrvatsku, Srbiju i Republiku Srpsku isprobane su samo u testnom načinu i isključene su za svaki objekt; tirumi danas Poreznoj upravi ništa ne šalje.' },
        { q: 'Mora li moja blagajna biti u oblaku?', a: 'Ne. Blagajna na računalu u objektu može razgovarati s tirumijem preko agenta u objektu.' },
        { q: 'Kako su veze zaštićene?', a: 'Svaka blagajna dobije svoj token, poruke su potpisane, a pristupni ključevi čuvaju se odvojeno od postavki.' },
      ],
      related: ['till', 'till-basics', 'analytics'],
    },

    stock: {
      meta: {
        title: 'Zalihe, normativi i trošak namirnica u restoranu | tirumi',
        description:
          'Normativ za svako jelo, primka s otpremnice, inventura i otpis. Svaka prodaja mijenja zalihe, a trošak namirnica ulazi u brojke vašeg jelovnika.',
      },
      name: 'Zalihe i normativi',
      cardLine: 'Normativi, primke, inventure, trošak namirnica',
      eyebrow: 'Novo · Zalihe i normativi',
      h1: 'Znajte koliko vas košta svako jelo i što je nestalo',
      lede: 'Zapišite koliko čega troši jedna porcija svakog jela. Svaka prodaja tada to skida sa zaliha, primka ih nadopunjuje po cijeni koju ste platili, a inventura pokazuje razliku. To je evidencija zaliha za vašu vlastitu kontrolu; poslovne knjige vodi vaš knjigovođa. Novo: izgrađeno i u demu, još nije u svakodnevnoj upotrebi u nekom objektu.',
      shot: {
        screen: 'admin-32-inventory-stock',
        alt: 'Zaslon zaliha: koliko je sastojaka, koliko vrijede zalihe, koliko ih je pri kraju te svaki sastojak s mjestom, dobavljačem, cijenom po jedinici i stanjem.',
        caption: 'Zalihe: što drže kuhinja i šank',
      },
      feature: {
        kind: 'gallery',
        h2: 'Od otpremnice do troška namirnica',
        intro: 'Što jelo troši, što je stiglo, koliko vas košta i datoteke koje traži vaš knjigovođa.',
        items: [
          {
            title: 'Normativ za svako jelo',
            text: 'Što troši jedna porcija, u gramima, litrama ili komadima, uz otpad ako ga želite računati. Opcija poput zobenog mlijeka može dodati sastojak ili zamijeniti neki drugi. Trošak porcije prati vašu prosječnu nabavnu cijenu.',
            shot: { screen: 'admin-33-recipe-panel', alt: 'Normativ burgera: trošak jedne porcije u odnosu na cijenu bez PDV-a te prva namirnica, mljevena govedina, 150 g, s troškom po porciji.', caption: 'Normativ i trošak jedne porcije' },
          },
          {
            title: 'Primka s otpremnice',
            text: 'Upišite otpremnicu ili račun dobavljača redak po redak: količinu, cijenu bez PDV-a i stopu PDV-a. Knjiženje primke dodaje zalihe i mijenja prosječnu nabavnu cijenu. Proknjižena primka ispravlja se stornom, uz razlog.',
            shot: { screen: 'admin-34-goods-in-panel', alt: 'Proknjižena primka od dobavljača kave: kava u zrnu, šećer, cola i voda, svaka s količinom, jediničnom cijenom i PDV-om, te iznosi bez PDV-a, PDV i ukupno s PDV-om.', caption: 'Proknjižena primka' },
          },
          {
            title: 'Trošak namirnica, jelo po jelo',
            text: 'Trošak kao udio u prodaji bez PDV-a, po kategoriji i po jelu, s jelima kojima trošak odnosi najveći dio cijene na vrhu. Analiza jelovnika tada koristi trošak iz normativa umjesto procjene.',
            shot: { screen: 'admin-36-food-cost-panel', alt: 'Trošak namirnica u 28 dana: udio u prodaji za svaku kategoriju, od brunch ponude do hladnih pića.', caption: 'Trošak namirnica po kategoriji' },
          },
          {
            title: 'Datoteke za knjigovođu',
            text: 'Primke, stanje zaliha i otpisi kao CSV datoteke za proračunske tablice, s točkom-zarezom i decimalnim zarezom. Razlike koje je pokazala inventura preuzimaju se iz same inventure.',
            shot: { screen: 'admin-36-accountant-panel', alt: 'Za knjigovođu: primke, stanje zaliha i otpisi, svaki za preuzimanje kao CSV datoteka za odabrano razdoblje.', caption: 'CSV datoteke za knjigovođu' },
          },
        ],
      },
      pointsTitle: 'Što radi',
      points: [
        { title: 'Sastojci i mjesta', text: 'Ono što kupujete, svaki sastojak u jednoj jedinici mjere, na šanku, u kuhinji ili u skladištu, uz dobavljača od kojeg ga kupujete.' },
        { title: 'Zalihe prate prodaju', text: 'Svaka prodaja jela s normativom skida njegove sastojke sa zaliha. Stavka otkazana prije nego što ju je kuhinja počela pripremati vraća ih.' },
        { title: 'Inventure', text: 'Brojite jedno po jedno mjesto, redom kojim stoje police; sve se sprema dok brojite. Knjiženje pokazuje što je inventura pronašla u odnosu na evidenciju, a proknjižena inventura ostaje sačuvana kakva je bila.' },
        { title: 'Otpis uz razlog', text: 'Lom, pokvarena roba, piće ili obrok za osoblje: uz svaki otpis čuva se tko ga je napravio i zašto.' },
        { title: 'Vidi se što je pri kraju', text: 'Za svaki sastojak postavite minimalnu zalihu. Ono što je pri kraju označeno je, zbrojeno na kartici „Stock“ i na jedan dodir uz filtar „Low or below zero“.' },
        { title: 'Rasprodano kad nestane', text: 'Isključeno dok to ne uključite. Tada se jelo čiji normativ traži sastojak koji je na nuli označava kao rasprodano, a vraća se kad primka ili inventura pokažu zalihu.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: izgrađeno i u demu, ali još nije u svakodnevnoj upotrebi u nekom objektu.',
        'Evidencija zaliha za vašu vlastitu kontrolu. tirumi ne vodi vaše poslovne knjige i ništa ne prijavljuje Poreznoj upravi; to radi vaš knjigovođa.',
        'Zalihe mijenja samo prodaja kroz tirumi; prodaja upisana samo na drugoj blagajni ne mijenja ih.',
        'Prema zadanim postavkama jelo se i dalje prodaje kad sastojak dođe do nule, a zaliha može otići u minus do sljedeće inventure, kao što se na šanku i događa.',
        'Zasloni za zalihe zasad su na engleskom.',
      ],
      faqTitle: 'Pitanja o zalihama i normativima',
      faq: [
        { q: 'Je li ovo knjigovodstveni program?', a: 'Nije. To je evidencija zaliha za vašu vlastitu kontrolu. Poslovne knjige vodi vaš knjigovođa; tirumi mu daje CSV datoteke s primkama, stanjem zaliha i otpisima.' },
        { q: 'Moram li napisati normativ za svako jelo?', a: 'Ne. Počnite sa šankom ili s jelima koja su vam najvažnija. Jelo bez normativa ne mijenja zalihe, a njegov trošak namirnica i dalje možete upisati ručno.' },
        { q: 'Što se dogodi kad sastojak ponestane?', a: 'Prema zadanim postavkama jelo se i dalje prodaje, a zaliha ide u minus do sljedeće inventure. Ako to uključite, jelo kojem treba taj sastojak označava se kao rasprodano dok ga primka ili inventura ne vrate na zalihu.' },
        { q: 'Kako ispraviti primku?', a: 'Nacrt primke može se mijenjati ili izbrisati. Proknjižena primka stornira se uz razlog, čime se njezina roba skida sa zaliha; zatim je ispravnu ponovno proknjižite.' },
        { q: 'Jesu li nabavne cijene s PDV-om ili bez njega?', a: 'Bez PDV-a. Objekt koji nije u sustavu PDV-a može u trošak uključiti PDV koji plaća.' },
      ],
      related: ['analytics', 'daily-menu', 'till-basics'],
    },

    pickup: {
      meta: {
        title: 'Narudžbe za van s vremenom preuzimanja | tirumi',
        description:
          'Gosti naručuju za van s poveznice ili QR koda, biraju vrijeme i plaćaju kad preuzmu. Kuhinja vidi PICKUP (preuzimanje), vrijeme i ime gosta.',
      },
      name: 'Narudžbe za van i preuzimanje',
      cardLine: 'Naruče unaprijed, izaberu vrijeme, preuzmu',
      eyebrow: 'Novo · Narudžbe za van',
      h1: 'Narudžbe za van koje stižu s vremenom preuzimanja',
      lede: 'Gosti otvore vašu poveznicu za narudžbe za van ili skeniraju kod na ulazu, izaberu jela i vrijeme preuzimanja, danas ili nekog kasnijeg dana koji dopustite, a plate na pultu kad dođu po narudžbu. Kuhinja počne na vrijeme, a na pultu se vidi što je spremno. Novo: izgrađeno i u demu, još nije u svakodnevnoj upotrebi u nekom objektu.',
      shot: {
        screen: 'guest-25-pickup-checkout',
        alt: 'Završetak narudžbe za van na mobitelu: dva jela, izbor „što prije“ ili vremena preuzimanja iz mreže termina te iznos za platiti.',
        caption: 'Gost bira vrijeme',
      },
      feature: {
        kind: 'gallery',
        h2: 'Od mobitela gosta do pulta',
        intro: 'Gostu ne trebaju ni aplikacija ni korisnički račun; vaše osoblje radi na zaslonima koje već koristi.',
        items: [
          {
            title: 'Jelovnik za van',
            text: 'Otvara se s vaše web stranice, s QR koda na ulazu ili na pultu, ili iz jelovnika za goste. Kaže kad sljedeća narudžba može biti gotova, a uz jelo izvan njegova vremena jelovnika piše kad se poslužuje.',
            shot: { screen: 'guest-24-pickup-menu', alt: 'Jelovnik za van na mobitelu: gotovo za oko 15 minuta, jela sa slikama i cijenama, a jela za doručak označena kao dostupna sutra od 07:00.', caption: 'Jelovnik za van' },
          },
          {
            title: 'Gost prati narudžbu',
            text: 'Primljena, u pripremi, spremna za preuzimanje, preuzeta. Stranica se sama osvježava i pokazuje broj koji gost pokaže na pultu te iznos za platiti.',
            shot: { screen: 'guest-26-pickup-status', alt: 'Narudžba za van na mobitelu gosta: veliki broj narudžbe, napomena da priprema počinje na vrijeme za 19:30, četiri koraka i iznos koji se plaća pri preuzimanju.', caption: 'Stranica narudžbe za gosta' },
          },
          {
            title: 'Popis na pultu',
            text: 'Najprije gotove narudžbe, zatim ono što kuhinja priprema, pa one za kasnije. Označite narudžbu kao spremnu, naplatite, označite da je preuzeta, nazovite gosta ili zaustavite nove narudžbe na 15, 30 ili 60 minuta.',
            shot: { screen: 'waiter-07-pickup-counter', alt: 'Popis narudžbi za van na mobitelu za pult: jedna narudžba spremna za preuzimanje s gumbom „Take payment“ i jedna za kasnije, s vremenom kad stiže u kuhinju.', caption: 'Popis narudžbi za van na pultu' },
          },
          {
            title: 'Vremena i kapacitet koje sami postavite',
            text: 'Sati preuzimanja za svaki dan, trajanje termina, koliko narudžbi ili stavki termin prima, najranije preuzimanje, kad kuhinja počinje i koliko dana unaprijed gosti smiju naručiti.',
            shot: { screen: 'admin-37-capacity-panel', alt: 'Vremena i kapacitet: termini od 15 minuta, samo danas, 6 narudžbi po terminu, preuzimanje najranije za 15 minuta, kuhinja počinje 10 minuta ranije i traži se broj telefona.', caption: 'Vremena i kapacitet' },
          },
        ],
      },
      pointsTitle: 'Što radi',
      points: [
        { title: 'Narudžba unaprijed', text: 'Samo za danas ili do sedam dana unaprijed. Svaki dan ima svoje sate preuzimanja i svoj kapacitet.' },
        { title: 'Kuhinja počinje na vrijeme', text: 'Narudžba za kasnije stiže u kuhinju onoliko minuta prije svog vremena koliko odredite, a na njoj umjesto stola piše PICKUP (preuzimanje), vrijeme i ime gosta.' },
        { title: 'Pun termin ostaje pun', text: 'Termin prima onoliko narudžbi ili stavki koliko dopustite. Popunjeno vrijeme ne može se izabrati, a sustav to još jednom provjeri kad se narudžba pošalje.' },
        { title: 'Plaćanje pri preuzimanju', text: 'Gotovinom ili karticom na vašem terminalu na pultu, a bilježi se istim zaslonom za naplatu kao za stol. Gosti ne plaćaju mobitelom.' },
        { title: 'Pauza kad je gužva', text: 'Jedan dodir zaustavlja nove narudžbe za van na 15, 30 ili 60 minuta. Gosti i dalje mogu čitati jelovnik.' },
        { title: 'Isti jelovnik, ista rasprodana jela', text: 'Cijene, opcije, vremena jelovnika i rasprodana jela isti su kao za vaše stolove.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: izgrađeno i u demu, ali još nije u svakodnevnoj upotrebi u nekom objektu.',
        'Nema dostave: gosti sami preuzimaju narudžbu.',
        'Nema plaćanja mobitelom: gosti plaćaju na pultu, gotovinom ili karticom na vašem terminalu.',
        'Ime i broj telefona gosta koriste se samo za tu narudžbu i brišu se nakon 90 dana.',
        'Narudžbe za van uključuju se za svaki objekt u administraciji, pod „Features“. Stranica za narudžbe za van je, kao i jelovnik za goste, na bosanskom, engleskom i arapskom; hrvatske verzije zasad nema.',
      ],
      faqTitle: 'Pitanja o narudžbama za van',
      faq: [
        { q: 'Treba li gostima aplikacija?', a: 'Ne. Stranica za narudžbe za van otvara se u pregledniku mobitela, s poveznice ili QR koda. Gost upiše ime, i broj telefona ako ga tražite.' },
        { q: 'Mogu li gosti naručiti za sutra?', a: 'Mogu, ako to dopustite: od samo danas do sedam dana unaprijed, svaki dan sa svojim satima preuzimanja i kapacitetom.' },
        { q: 'Kako kuhinja zna kad početi?', a: 'Narudžba za kasnije stiže u kuhinju onoliko minuta prije vremena preuzimanja koliko odredite. Na njoj piše PICKUP (preuzimanje), vrijeme i ime gosta.' },
        { q: 'Mogu li gosti platiti online?', a: 'Ne. Plaćaju kad preuzmu narudžbu, gotovinom ili karticom na vašem terminalu, a osoblje to zabilježi.' },
        { q: 'Radi li tirumi i dostavu?', a: 'Ne. tirumi radi narudžbe za van i preuzimanje; gost sam dolazi po narudžbu.' },
      ],
      related: ['ordering', 'kitchen', 'till-basics'],
    },

    onboarding: {
      meta: {
        title: 'Uvoz jelovnika i priprema za otvaranje | tirumi',
        description:
          'Uvezite jelovnik iz Excela, CSV-a, izvoza iz blagajne, PDF-a ili teksta, provjerite svako jelo prije spremanja, a popis koraka vodi vas do prve narudžbe.',
      },
      name: 'Uvoz jelovnika i početak rada',
      cardLine: 'Od vašeg jelovnika do prve narudžbe',
      eyebrow: 'Novo · Uvoz jelovnika i početak rada',
      h1: 'Od vašeg jelovnika do prve narudžbe u jednom danu',
      lede: 'Dodajte ono što već imate: Excel, CSV, izvoz artikala iz blagajne, PDF ili običan tekst. Svako jelo provjerite prije nego što se išta spremi. Zatim vas jedan popis koraka vodi kroz stolove, QR kodove, osoblje, zaslon za kuhinju i probnu narudžbu do početka rada s gostima. Novo: izgrađeno i u demu, još nije u svakodnevnoj upotrebi u nekom objektu.',
      shot: {
        screen: 'admin-40-import-review',
        alt: 'Provjera uvezenog jelovnika: zalijepljeni tekst lijevo, a desno svako pronađeno jelo s cijenom, kuhinjom ili šankom, kategorijom i odjeljkom, za ispravak prije uvoza.',
        caption: 'Provjera uvezenog jelovnika',
      },
      feature: {
        kind: 'gallery',
        h2: 'Tri zaslona između vas i prve narudžbe',
        intro: 'Svaki pokazuje što je gotovo, a što je preostalo.',
        items: [
          {
            title: 'Provjerite svako jelo',
            text: 'Svako jelo stiže s cijenom, odjeljkom i mjestom pripreme, označeno kao sigurno ili za provjeru. Ispravite naziv ili cijenu, ili izostavite redak. Jela koja su već u jelovniku vide se, a ponovni uvoz iste datoteke ništa ne dodaje dvaput.',
            shot: { screen: 'admin-40-review-panel', alt: 'Uvezena jela s cijenom, kuhinjom ili šankom, kategorijom i odjeljkom; espresso koji je već u jelovniku po drugoj cijeni, s poveznicom za ažuriranje.', caption: 'Svako jelo prije spremanja' },
          },
          {
            title: 'Priprema za otvaranje',
            text: 'Radno vrijeme, jelovnik, stolovi i prostori, QR kodovi na stolovima, osoblje s PIN-ovima, zaslon za kuhinju ili pisač, probna narudžba i početak rada. Uz svaki korak piše dokle ste stigli, prema onome što ste već postavili.',
            shot: { screen: 'admin-38-get-ready-panel', alt: 'Popis koraka „Get ready to open“: radno vrijeme još treba postaviti, a jelovnik je gotov, s jelima i kategorijama.', caption: 'Popis koraka „Get ready to open“' },
          },
          {
            title: 'Uključite samo ono što koristite',
            text: 'Narudžbe za van, vremena jelovnika, brojanje porcija, popis gostiju, kartica s pečatima i drugo imaju svaki svoj prekidač i jednu rečenicu o tome što radi. Funkcija koja čeka neki pravni korak ostaje zaključana i kaže zašto.',
            shot: { screen: 'admin-42-features-panel', alt: 'Stranica „Features“: konobari primaju narudžbe, jedna košarica po stolu i narudžbe za van, svaka uključena, s rečenicom o tome što radi.', caption: 'Funkcije („Features“)' },
          },
        ],
      },
      pointsTitle: 'Što radi',
      points: [
        { title: 'Excel, CSV, izvoz iz blagajne, PDF ili tekst', text: 'Datoteka se čita u vašem pregledniku i ne šalje se na poslužitelj, a cijene napisane kao 8,50 € ili 8,50 EUR prepoznaju se.' },
        { title: 'Fotografija, kad se uključi', text: 'Može se pročitati i fotografija tiskanog jelovnika ili ploče s ponudom, kad onaj tko održava vaš tirumi postavi AI ključ. Fotografija se ne čuva, a njezini su retci označeni za provjeru.' },
        { title: 'Alergeni se predlažu, ne upisuju sami', text: 'Uvoz predlaže alergene iz naziva i opisa jela; svaki potvrdite sami.' },
        { title: 'Prijevodi nakon uvoza', text: 'Nakon uvoza zatražite strojni prijevod na ostale jezike za goste. Prijevodi su označeni kao strojni, da ih pregledate.' },
        { title: 'Probna narudžba', text: 'Naručite jedno jelo za slobodnim stolom, kao što bi to učinio gost, i pratite kako stiže u kuhinju. Poslije se otkazuje, ne dira novac ni zalihe, a u dnevnom izvještaju vidi se kao jedna otkazana narudžba.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: izgrađeno i u demu, ali još nije u svakodnevnoj upotrebi u nekom objektu.',
        '„U jednom danu“ pretpostavlja da vam je jelovnik u datoteci ili dokumentu i da znate svoje stolove; pisač narudžbi, ako ga želite, kupuje se posebno.',
        'Za čitanje fotografije treba AI ključ koji postavlja onaj tko održava vaš tirumi. Excel, CSV, PDF s tekstom i zalijepljeni tekst rade i bez njega.',
        'Skenirani PDF nema teksta koji bi se mogao pročitati, pa ide kroz čitač fotografija.',
        'Cijeli jelovnik može se zamijeniti samo dok gosti iz njega još nisu naručivali; nakon toga uvoz ga nadopunjuje.',
      ],
      faqTitle: 'Pitanja o početku rada',
      faq: [
        { q: 'Koje datoteke mogu uvesti?', a: 'Excel, CSV, izvoz artikala iz blagajne, PDF s tekstom ili tekst koji zalijepite. Za fotografiju ili skenirani PDF treba čitač fotografija, a za njega AI ključ.' },
        { q: 'Sprema li se išta prije nego što provjerim?', a: 'Ne. Ništa se ne sprema dok ne pregledate jela i ne pritisnete „Import“.' },
        { q: 'Hoće li sam upisati alergene?', a: 'Samo ih predlaže iz naziva i opisa jela. Svaki potvrdite sami, jer vi znate što ide u jelo.' },
        { q: 'Moram li koristiti svaku funkciju?', a: 'Ne. Većina funkcija ostaje isključena dok je ne uključite pod „Features“, a svaka prije toga kaže što radi.' },
      ],
      related: ['digital-menu', 'languages', 'kitchen'],
    },

    'print-safety': {
      meta: {
        title: 'Ispis za kuhinju uz rezervni pisač i upozorenja | tirumi',
        description:
          'tirumi prati svaku narudžbu za kuhinju i šank. Kad pisač zakaže, pokušava ponovno, prebacuje je na rezervni pisač i upozorava osoblje dok netko ne reagira.',
      },
      name: 'Nadzor ispisa',
      cardLine: 'Ponovni pokušaj, rezervni pisač, upozorenja',
      eyebrow: 'Novo · Nadzor ispisa',
      h1: 'Kad se narudžba ne ispiše, netko to sazna',
      lede: 'tirumi prati svaku narudžbu za kuhinju i šank dok pisač ne potvrdi ispis. Kad pisač zakaže, narudžba se šalje ponovno ili prebacuje na rezervni pisač. Kad je ne ispiše nijedan, zaslon u kuhinji, mobiteli konobara i administracija pokazuju upozorenje sa zvukom dok je netko ponovno ne ispiše ili ne označi kao riješenu. Novo: izgrađeno i provjereno, ali još nije isprobano na pravom pisaču u nekom objektu.',
      shot: {
        screen: 'admin-43-print-safety',
        alt: 'Nadzor ispisa dok je pisač na šanku izvan mreže: narudžba koja nije ispisana, s gumbima „Reprint“ i „Mark handled“, i svaki pisač sa svojim stanjem.',
        caption: 'Nadzor ispisa u administraciji',
      },
      feature: {
        kind: 'gallery',
        h2: 'Gdje to osoblje vidi',
        intro: 'Isto upozorenje na zaslonu u kuhinji, na mobitelima konobara i u administraciji, a stanje svakog pisača na jednom mjestu.',
        items: [
          {
            title: 'Na zaslonu u kuhinji',
            text: 'Upozorenje stoji iznad narudžbi, s gumbima za ponovni ispis i za oznaku da je riješeno, a zaglavlje kaže koji pisač nije na mreži. Kuhari mogu nastaviti kuhati prema zaslonu.',
            shot: { screen: 'kitchen-06-alert-panel', alt: 'Zaslon u kuhinji: narudžba koja nije ispisana, s gumbima „Reprint“ i „Mark handled“, i obavijest da je pisač na šanku izvan mreže, iznad stupaca za nove narudžbe, one u pripremi i gotove.', caption: 'Upozorenje na zaslonu u kuhinji' },
          },
          {
            title: 'Svi pisači na jedan pogled',
            text: 'Na mreži ili izvan nje, kad se zadnji put javio i zadnji put ispisivao, današnji neuspjeli ispisi i probna stranica. Na vrhu stoji ono za što treba netko od osoblja.',
            shot: { screen: 'admin-43-printers-panel', alt: 'Treba pažnju: narudžba koja nije ispisana. Pisači: pisač na šanku izvan mreže, pisač u kuhinji na mreži, svaki sa zadnjim ispisom i gumbom za probnu stranicu.', caption: 'Pisači i što treba pažnju' },
          },
          {
            title: 'Vaša pravila za svako mjesto pripreme',
            text: 'Rezervni pisač, vremenski prozor za skupni ispis, koliko čekati da pisač potvrdi ispis i koliko ponovnih pokušaja ide prije rezervnog pisača.',
            shot: { screen: 'admin-43-rules-panel', alt: 'Ako pisač zakaže, za kuhinju i šank: rezervni pisač, prozor za skupni ispis, čekanje na potvrdu pisača i broj ponovnih pokušaja prije rezervnog pisača.', caption: 'Ako pisač zakaže' },
          },
        ],
      },
      pointsTitle: 'Što radi',
      points: [
        { title: 'Svaka narudžba pod nadzorom', text: 'Čeka, poslana, ispisana ili neuspjela. Mrežni pisač sam potvrđuje svaki ispis, a narudžba koja nije potvrđena na vrijeme smatra se neuspjelom.' },
        { title: 'Rezervni pisač za svako mjesto', text: 'Kuhinja i šank mogu imati svaki svoj rezervni pisač. Narudžba koja se nije mogla ispisati prebacuje se na njega jednom.' },
        { title: 'Ponovni pokušaj kad pisač javi grešku', text: 'Nema papira ili je poklopac otvoren: narudžba se šalje ponovno nakon 15, pa nakon 45 sekundi, a zatim prebacuje na rezervni pisač.' },
        { title: 'Jedno upozorenje na svakom zaslonu osoblja', text: 'Poruka da narudžba za stol 5 nije ispisana, na jeziku uređaja, s gumbima za ponovni ispis i za oznaku da je riješeno, te zvukom koji se ponavlja dok je upozorenje otvoreno.' },
        { title: 'Narudžbe ispisane zajedno', text: 'Ako želite: narudžbe za isto mjesto pripreme koje stignu unutar prozora od najviše 60 sekundi ispisuju se kao jedan listić. Zaslon svaku narudžbu pokazuje odmah.' },
        { title: 'Stanje i povijest', text: 'Stanje svakog pisača, na pregledu za vlasnika broj narudžbi koje danas nisu ispisane, a u dnevniku izmjena svaki neuspjeh, prebacivanje i ponovni ispis.' },
      ],
      sections: [
        {
          h2: 'Što se dogodi kad pisač stane usred posluživanja',
          paras: [
            'Mrežni pisač javlja se svakih nekoliko sekundi. Kad se minutu ne javi, svaki zaslon osoblja pokazuje ga kao izvan mreže.',
            'Narudžba koju nije ni primio prebacuje se na rezervni pisač ako ste ga postavili, a inače diže upozorenje. Narudžba za koju je javio da je nije uspio ispisati, na primjer kad je nestalo papira, najprije se šalje ponovno.',
            'Narudžba koju je preuzeo, a nije potvrdio, možda je ispisana. tirumi je ne ispisuje ponovno sam od sebe: diže upozorenje, da netko pogleda prije ponovnog ispisa. Ponovno ispisana narudžba nosi oznaku REPRINT s izvornim vremenom.',
            'Upozorenje ostaje dok netko ponovno ne ispiše narudžbu ili je ne označi kao riješenu. Kad se pisač vrati, narudžbe koje je propustio, a koje se još pripremaju, ispisuju se jednom, a njihova se upozorenja zatvaraju sama.',
          ],
        },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: izgrađeno i provjereno na bazi podataka i na zaslonima, ali još nije isprobano na pravom pisaču Star ili Epson u nekom objektu.',
        'Ponovni pokušaji, rezervni pisač i skupni ispis rade s mrežnim pisačima (Epson Server Direct Print ili Star CloudPRNT), koji se kupuju posebno. Kad ispisuje tablet preko Bluetootha ili USB-a, narudžba koju nitko ne ispiše i dalje diže upozorenje.',
        'Pisač koji se vrati ispisuje samo propuštene narudžbe koje se još pripremaju, stare do 20 minuta; starije ostaju uz upozorenje.',
        'Upozorenje na zaključanom mobitelu podešava se za svaki objekt.',
        'Zasloni za osoblje su na engleskom; upozorenje o ispisu prati jezik uređaja: engleski, bosanski ili arapski.',
      ],
      faqTitle: 'Pitanja o ispisu',
      faq: [
        { q: 'Treba li mi drugi pisač?', a: 'Ne. Bez njega narudžba koja se ne može ispisati diže upozorenje. S njim se narudžba najprije prebacuje na njega.' },
        { q: 'Može li se narudžba ispisati dvaput?', a: 'Ne sama od sebe. Narudžba koja je možda već ispisana ne šalje se ponovno automatski: odlučuje osoba, a ponovno ispisana narudžba nosi oznaku REPRINT s izvornim vremenom.' },
        { q: 'S kojim pisačima radi?', a: 'S mrežnim pisačima narudžbi koji podržavaju Epson Server Direct Print ili Star CloudPRNT, 80 ili 58 mm, a kupuju se posebno. Još nije isprobano na pravom pisaču u nekom objektu.' },
        { q: 'Bilježi li se to?', a: 'Da. Neuspjeli ispisi, prebacivanja na rezervni pisač, ponovni ispisi i upozorenja označena kao riješena upisuju se u dnevnik izmjena.' },
      ],
      related: ['kitchen', 'waiter', 'onboarding'],
    },
  },

  demo: {
    meta: {
      title: 'Demo restoran: cijeli tijek posluživanja | tirumi',
      description:
        'Casa Demo je izmišljeni restoran koji pokreće cijeli sustav: mobitel gosta, zaslon u kuhinji, mobitel konobara i pregled za vlasnika. Zakažite demo.',
    },
    name: 'Demo',
    eyebrow: 'Demo',
    h1: 'Cijeli tijek posluživanja, od mobitela gosta do vašeg pregleda',
    lede: 'Casa Demo je izmišljeni restoran s izmišljenim podacima koji pokreće cijeli sustav. Narudžba poslana s mobitela gosta trenutak kasnije stoji na zaslonu u kuhinji.',
    pairs: [
      {
        caption: 'Mobitel gosta i zaslon u kuhinji',
        a: { screen: 'guest-11-order-tracking', alt: 'Mobitel gosta sa stanjem stola i tijekom narudžbe.', caption: 'Gost' },
        b: { screen: 'kitchen-01-board', alt: 'Zaslon u kuhinji s novim narudžbama, onima u pripremi i gotovim.', caption: 'Kuhinja' },
      },
      {
        caption: 'Mobitel konobara i pregled za vlasnika',
        a: { screen: 'waiter-01-attention', alt: 'Mobitel konobara sa stolovima koji traže pažnju.', caption: 'Konobar' },
        b: { screen: 'admin-01-dashboard', alt: 'Pregled za vlasnika: današnji promet, narudžbe, stolovi i što učiniti sljedeće.', caption: 'Vlasnik' },
      },
    ],
    tryTitle: 'Što demo pokazuje',
    tryList: [
      'Skenirate kod na stolu i naručite kao gost, s napomenom za kuhinju',
      'Narudžba stigne na zaslon u kuhinji i na šanku, gdje je označite kao spremnu',
      'Pozovete konobara i zatražite račun, i vidite to na mobitelu konobara',
      'Otvorite pregled za vlasnika, dnevni izvještaj i analizu jelovnika',
      'Prebacite jelovnik na bosanski ili arapski',
      'Naručite za van s vremenom preuzimanja i vidite narudžbu na popisu na pultu',
      'U kontrolama dema isključite pisač na šanku i pratite kako upozorenje stiže na svaki zaslon',
      'Otvorite zalihe i normative: trošak jela po normativu, primku, inventuru i trošak namirnica',
    ],
    howTitle: 'Kako ga vidjeti',
    howParas: [
      'Zakažite demo: pokazat ćemo vam cijeli sustav, na vašem i našem mobitelu, za otprilike 20 minuta, na video pozivu ili uživo u Sarajevu.',
      'Demo radi u pregledniku s izmišljenim podacima; ništa što u njemu napravite ne stiže u pravu kuhinju.',
    ],
    cta: 'Zakažite demo',
  },

  contact: {
    meta: {
      title: 'Zakažite demo za svoj kafić ili restoran | tirumi',
      description:
        'Recite nam nešto o svom objektu, a za otprilike 20 minuta pokazat ćemo vam cijeli sustav: naručivanje, zaslon u kuhinji, obavijesti konobarima i pregled.',
    },
    name: 'Zakažite demo',
    eyebrow: 'Kontakt',
    h1: 'Zakažite demo',
    lede: 'Recite nam ukratko o svom objektu. Javit ćemo se u roku od jednog radnog dana i pokazati vam cijeli sustav, na vašem i našem mobitelu, za otprilike 20 minuta: na video pozivu ili uživo u Sarajevu.',
    form: {
      name: 'Ime i prezime',
      venue: 'Naziv objekta',
      city: 'Grad',
      email: 'E-mail',
      phone: 'Telefon',
      phoneHint: 'Nije obavezno. Zovemo samo ako to tražite.',
      venueType: 'Vrsta objekta',
      venueTypes: [
        { value: 'cafe-bar', label: 'Kafić ili bar' },
        { value: 'restaurant', label: 'Restoran' },
        { value: 'hotel', label: 'Hotelski restoran ili bar' },
        { value: 'beach-bar', label: 'Bar na plaži ili terasi' },
        { value: 'other', label: 'Nešto drugo' },
      ],
      message: 'Što biste željeli vidjeti?',
      messageHint: 'Nije obavezno. Na primjer: broj stolova, koju blagajnu imate, koje jezike govore vaši gosti.',
      heard: 'Kako ste čuli za nas?',
      heardOptions: [
        { value: 'google', label: 'Google ili druga tražilica' },
        { value: 'ai-assistant', label: 'ChatGPT ili drugi AI asistent' },
        { value: 'social', label: 'Facebook ili Instagram' },
        { value: 'linkedin', label: 'LinkedIn' },
        { value: 'recommendation', label: 'Preporuka' },
        { value: 'saw-it', label: 'Vidjeli smo ga u nekom objektu' },
        { value: 'other', label: 'Drugo' },
      ],
      choose: 'Odaberite',
      consent: 'Ove podatke koristimo samo da vam odgovorimo i dogovorimo demo. Pogledajte obavijest o privatnosti.',
      submit: 'Pošaljite',
      required: 'obavezno',
    },
    direct: {
      title: 'Radije biste razgovarali izravno?',
      text: 'Pišite ili nazovite Kerima, koji je izradio tirumi.',
      emailLabel: 'E-mail',
      phoneLabel: 'Telefon',
    },
    next: {
      title: 'Što slijedi',
      steps: [
        'Javit ćemo se u roku od jednog radnog dana da dogovorimo termin.',
        'Na pozivu pokazujemo cijeli tijek posluživanja i odgovaramo na pitanja o vašem objektu, blagajni i gostima.',
        'Ako odgovara, zajedno planiramo uvođenje: jelovnik, stolove, QR kodove, zaslone.',
      ],
    },
  },

  about: {
    meta: {
      title: 'O tirumiju: napravljeno u Sarajevu za regiju',
      description:
        'tirumi pravi Horalix u Sarajevu za kafiće i restorane u Bosni i Hercegovini i regiji. Tko smo, kako radimo i odakle ime.',
    },
    name: 'O nama',
    h1: 'Napravljeno u Sarajevu, po mjeri načina na koji rade ugostiteljski objekti',
    lede: 'tirumi je QR naručivanje, zasloni za kuhinju, obavijesti za konobare i pregled za vlasnika u jednom sustavu, za kafiće i restorane u Bosni i Hercegovini i regiji.',
    sections: [
      {
        h2: 'Odakle ime',
        paras: [
          '„ti“ je gost, a „mi“ je objekt. tirumi je između: gost kaže što želi, a objekt to odmah čuje.',
        ],
      },
      {
        h2: 'Tko ga izrađuje',
        paras: [
          'tirumi u Sarajevu izrađuju Kerim i tim Horalixa. Naručivanje sa stola svakodnevno se koristi u jednom pilot-kafiću u Sarajevu.',
        ],
      },
      {
        h2: 'Kako radimo',
        paras: [
          'Navodimo samo ono što proizvod danas radi. Gdje treba nešto kupiti ili postaviti s vaše strane, to kažemo; ono što je tek u planu, nazivamo planom.',
          'Ne izmišljamo kupce, brojke ni recenzije. Zasloni proizvoda na ovoj stranici prikazuju Casa Demo, izmišljeni restoran s izmišljenim podacima.',
          'Kad pišemo o zakonima, čitamo službene tekstove i uz sve stavljamo datum. Naši sažeci nisu pravni savjet.',
        ],
      },
      {
        h2: 'Javite se',
        paras: ['tirumi je najlakše procijeniti kad ga vidite u radu. Zakažite demo i pokazat ćemo vam ga.'],
      },
    ],
  },

  privacy: {
    meta: {
      title: 'Privatnost podataka na web stranici tirumi',
      description:
        'Što web stranica tirumi prikuplja (obrasci, provjera web stranice), zašto i na kojoj osnovi, tko to obrađuje, kamo podaci putuju, koliko ih čuvamo i koja su vaša prava.',
    },
    name: 'Privatnost',
    h1: 'Obavijest o privatnosti',
    updated: 'Zadnja izmjena: 30. studenoga 2026.',
    lede: 'Ova obavijest se odnosi na ovu web stranicu. Proizvod tirumi koji se koristi u objektima ima svoju obavijest o privatnosti za goste.',
    sections: [
      {
        h2: 'Tko je odgovoran',
        paras: [
          'Za ovu web stranicu odgovoran je Horalix d.o.o. iz Sarajeva, naveden u impresumu. Kontakt: kerim@horalix.com.',
        ],
      },
      {
        h2: 'Što prikupljamo',
        paras: [
          'Obrazac „Zakažite demo“: ime, objekt, grad, e-mail, po želji broj telefona i poruku, vrstu objekta i kako ste čuli za nas.',
          'Besplatna provjera web stranice i obrazac „Možemo to popraviti“: vidi odjeljak „Provjera web stranice“ u nastavku.',
          'Stranica ne postavlja kolačiće i nema skripti za oglase ni praćenje. Web hosting zbog sigurnosti čuva uobičajene zapise poslužitelja (na primjer IP adresu i vrijeme zahtjeva).',
        ],
      },
      {
        h2: 'Provjera web stranice',
        paras: [
          'Adresu koju upišete u besplatnu provjeru web stranice dohvaća naš alat za provjeru, a šalje se i usluzi Google PageSpeed Insights. Rezultat (provjerena adresa i njezine ocjene, bez sadržaja stranice) ponovno koristimo 24 sata, a brišemo ga nakon 30 dana.',
          'Da ograničimo broj provjera, do 2 dana čuvamo kod napravljen od vaše IP adrese i dana: to je „posoljeni“ hash koji se ne može pretvoriti natrag u IP adresu.',
          'Ako preko obrasca „Možemo to popraviti“ zatražite da vam popravimo stranicu, primamo i vaše ime, telefon ili e-mail, adresu stranice i njezine ocjene.',
        ],
      },
      {
        h2: 'Zašto ih koristimo',
        paras: [
          'Da odgovorimo na vaš zahtjev i dogovorimo demo, kako ste i tražili, i da vam se javimo u vezi s vašom web stranicom ako to zatražite. Vaše podatke ne prodajemo niti ih koristimo za nepovezani marketing.',
        ],
      },
      {
        h2: 'Pravna osnova',
        paras: [
          'Obrasci („Zakažite demo“ i „Možemo to popraviti“): radnje na vaš zahtjev prije sklapanja ugovora i naš legitimni interes da odgovorimo na poslovne upite.',
          'Provjera web stranice: naš legitimni interes da pružamo alat i spriječimo zlouporabu.',
          'Zapisi poslužitelja: naš legitimni interes za sigurnost.',
        ],
      },
      {
        h2: 'Izvršitelji obrade i prijenosi',
        paras: [
          'Netlify, Inc. (SAD) hostira ovu stranicu, obrasce, provjeru web stranice i spremište njezinih podataka. Obrazac preko usluge za obrasce Netlifyja stiže na naš e-mail, a poruke iz obrazaca prima i naš pružatelj e-pošte. Google prima adresu koju provjeravate.',
          'Podaci se mogu prenositi izvan Bosne i Hercegovine, Europske unije i Srbije. [zaštitna mjera: potvrditi s odvjetnikom]',
        ],
      },
      {
        h2: 'Koliko dugo ih čuvamo',
        paras: [
          'Poruke iz obrazaca najviše 24 mjeseca od posljednjeg kontakta, osim ako postanete korisnik ili ranije zatražite brisanje.',
          'Rezultat provjere web stranice brišemo nakon 30 dana, a kod od IP adrese i dana nakon najviše 2 dana.',
        ],
      },
      {
        h2: 'Vaša prava',
        paras: [
          'Možete tražiti uvid u svoje podatke, ispravak ili brisanje, ograničenje obrade ili prenosivost podataka, usprotiviti se njihovoj uporabi te povući privolu ako ste je dali, pišući na kerim@horalix.com. U Bosni i Hercegovini možete se žaliti Agenciji za zaštitu ličnih podataka (AZLP), a u Hrvatskoj Agenciji za zaštitu osobnih podataka (AZOP).',
        ],
      },
    ],
  },

  imprint: {
    meta: {
      title: 'Impresum: podaci o tvrtki | tirumi',
      description:
        'Tko objavljuje web stranicu tirumi: Horalix d.o.o., Sarajevo, Bosna i Hercegovina, i kako nas kontaktirati e-mailom i telefonom.',
    },
    name: 'Impresum',
    h1: 'Impresum',
    lede: 'Ovu web stranicu objavljuje Horalix d.o.o., Sarajevo.',
    fields: [
      { label: 'Proizvod', value: 'tirumi' },
      { label: 'Tvrtka', value: 'Horalix d.o.o.' },
      { label: 'Mjesto', value: 'Sarajevo, Bosna i Hercegovina' },
      { label: 'Kontakt', value: 'Kerim, kerim@horalix.com, +387 62 340 020' },
    ],
    sections: [
      {
        h2: 'O sadržaju',
        paras: [
          'Zasloni proizvoda prikazuju Casa Demo, izmišljeni restoran s izmišljenim podacima. 3D scena sa stolom je generirana slika; njen QR kod se ne može skenirati.',
          'Sažeci propisa na ovoj stranici nisu pravni savjet.',
        ],
      },
    ],
  },

  thanks: {
    meta: {
      title: 'Hvala: zahtjev za demo je zaprimljen | tirumi',
      description: 'Vaš zahtjev za demo je zaprimljen. Javit ćemo se u roku od jednog radnog dana da dogovorimo termin za dvadesetak minuta prikaza tirumija.',
    },
    name: 'Hvala',
    h1: 'Hvala, vaš zahtjev je zaprimljen',
    text: 'Javit ćemo se u roku od jednog radnog dana da dogovorimo termin za demo. Ako je hitno, nazovite +387 62 340 020.',
    back: 'Natrag na početnu',
  },

  'website-check': toolHr,
};
