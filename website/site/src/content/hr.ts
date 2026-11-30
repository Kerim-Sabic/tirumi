import type { SiteCopy } from './types';
import { toolHr } from './tool-hr';

/**
 * Hrvatski tekst (ijekavica, latinica), napisan za vlasnike i menadžere kafića i restorana u
 * Hrvatskoj. Isti podaci i ograničenja kao en.ts i bs.ts, ali hrvatski pojmovi i hrvatski zakon.
 * Pravila (docs/plans/website.md, „Copy rules“):
 * - nikad ne tvrditi da tirumi izdaje fiskalne račune ni da je fiskalni uređaj ili ESIR;
 * - nema plaćanja karticom na mobitelu gosta (online plaćanje nije uključeno);
 * - nikad „prvi“, „jedini“ ni „first“/„only“; bez izmišljenih brojki, kupaca ili ocjena;
 * - jelovnik za goste je na bosanskom, engleskom i arapskom; hrvatski gosti čitaju bosanski.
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
        'Gosti skeniraju kod, naručuju, zovu konobara i traže račun. Kuhinja, šank i konobari vide svaki zahtjev odmah. Napravljeno u Sarajevu za kafiće i restorane.',
    },
    hero: {
      chip: 'QR naručivanje za kafiće i restorane',
      h1: ['Svaki stol dobija ', 'jelovnik', ' koji sluša.'],
      lede: 'Gost skenira kod, naruči, pozove konobara ili zatraži račun. Kuhinja, šank i konobari dobiju svaki zahtjev čim je poslan.',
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
          text: 'Jelovnik se otvara u pregledniku na mobitelu. Nema aplikacije ni naloga; gost upiše samo ime. Narudžba ide s napomenom za kuhinju.',
          shot: {
            screen: 'guest-02-menu-home',
            alt: 'Jelovnik za goste na mobitelu: istaknuta jela, akcije, pretraga, broj stola i gumb za poziv konobara.',
            caption: 'Jelovnik za gosta za stolom 5',
          },
        },
        {
          who: 'Kuhinja i šank',
          title: 'Vide je odmah',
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
        'Sve navedeno u nastavku već postoji u proizvodu. Gdje s vaše strane treba nešto kupiti ili postaviti, to je naznačeno.',
      legendLive: 'Radi odmah',
      legendSetup: 'Treba nešto s vaše strane',
      groups: [
        {
          title: 'Za goste',
          headline: 'Skeniraju, naruče, pozovu konobara, zatraže račun.',
          items: [
            { text: 'Jelovnik se otvara preko QR koda na stolu, bez aplikacije i naloga', route: 'digital-menu' },
            { text: 'Slika, alergeni, oznake za prehranu, vrijeme pripreme i porcija za svako jelo', route: 'digital-menu' },
            { text: 'Pretraga cijelog jelovnika; rasprodana jela ostaju vidljiva i označena', route: 'digital-menu' },
            { text: 'Jelovnik na bosanskom, engleskom i arapskom (zdesna nalijevo)', route: 'languages' },
            { text: 'Narudžba s mobitela, s napomenom za kuhinju', route: 'ordering' },
            { text: 'Praćenje narudžbe: primljena, u pripremi, spremna, poslužena', route: 'ordering' },
            { text: 'Poziv konobaru, traženje računa, podjela računa', route: 'ordering' },
            { text: 'Rezervacija stola preko interneta, s odgovorom na posebnoj stranici', route: 'reservations' },
          ],
        },
        {
          title: 'Za kuhinju i šank',
          headline: 'Svaka narudžba na pravom zaslonu čim je poslana.',
          items: [
            { text: 'Zaslon za kuhinju uživo: stol, vrijeme čekanja, alergeni i napomene', route: 'kitchen' },
            { text: 'Kuhinja i šank vide samo svoje stavke', route: 'kitchen' },
            { text: 'Zbirni pregled: koliko kojeg jela čeka, priprema se i spremno je', route: 'kitchen' },
            { text: 'Jela se označavaju kao spremna; pogrešan dodir poništava se u roku koji sami odredite', route: 'kitchen' },
            { text: 'Povijest i ponovni ispis; jasno se vidi kad zaslon izgubi vezu', route: 'kitchen' },
            { text: 'Ispis narudžbi na mrežnom pisaču Epson ili Star', route: 'kitchen', note: 'pisač se kupuje posebno' },
          ],
        },
        {
          title: 'Za konobare i salu',
          headline: 'Znate koji stol vas treba prije nego što vam mahne.',
          items: [
            { text: 'Mobitel konobara: hrana za iznijeti, stolovi koji zovu, računi za donijeti', route: 'waiter' },
            { text: 'Konobar bilježi kako je stol platio: gotovinom ili na terminalu', route: 'waiter' },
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
            { text: 'Dnevni izvještaj i zatvaranje dana, usklađeno s blagajnom i terminalom', route: 'analytics' },
            { text: 'Jela koja gosti otvore, ali ne naruče', route: 'analytics' },
            { text: 'Koliko donose preporuke, u usporedbi sa stolovima kojima nisu prikazane', route: 'analytics' },
            { text: 'Uređivanje jelovnika na tri jezika; akcije i kombinacije', route: 'digital-menu' },
            { text: 'Rezultati konobara, računi za osoblje i dnevnik svih izmjena', route: 'analytics' },
            { text: 'Dva ili više objekata pod jednom prijavom vlasnika', route: 'analytics' },
          ],
        },
        {
          title: 'Uvođenje i oprema',
          headline: 'Mobiteli i tableti koje već imate, QR kodovi koje ispišete.',
          items: [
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
            { text: 'Fiskalni uređaj ostaje vaš; osoblje označi svaku narudžbu kad je otkucana', route: 'till' },
            { text: 'Plaćanja na terminalu bilježe se po stolu, radi usklađivanja', route: 'till' },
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
      text: 'Jezik bira mobitel gosta, a gost ga može i sam promijeniti. Arapski se čita zdesna nalijevo. Jelovnik napišete jednom; tirumi može automatski prevesti ostale jezike, a ono što je netko ručno ispravio automatski prijevod nikad ne prepiše. Hrvatski i srpski gosti čitaju bosanski jelovnik, jer su ti jezici vrlo bliski; posebnog hrvatskog ili srpskog jelovnika zasad nema.',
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
      h2: 'Blagajna i fiskalni uređaj ostaju. tirumi radi uz njih.',
      text: 'tirumi nije blagajna ni fiskalni uređaj. Narudžbe idu u kuhinju, na šank i konobarima, a prodaja se i dalje otkucava na vašem certificiranom fiskalnom uređaju, kao i do sada.',
      points: [
        'tirumi ne izdaje fiskalne račune.',
        'Osoblje označi svaku narudžbu kad je otkucana na fiskalnom uređaju, a dnevni izvještaj pokaže one koje još nisu.',
        'Izravne veze s blagajnom (POS) još nema, pa izvještaji obuhvaćaju samo narudžbe poslane kroz tirumi.',
      ],
      link: 'Kako tirumi radi uz blagajnu i fiskalni uređaj',
    },
    fiscal: {
      eyebrow: 'Fiskalizacija, ukratko',
      h2: 'Fiskalizacija računa u Hrvatskoj, u četiri točke',
      intro: 'Vlasnici nas najčešće pitaju o fiskalizaciji. Evo ukratko što danas kažu zakon i Porezna uprava.',
      facts: [
        {
          title: 'Svaki račun dobije JIR od Porezne uprave',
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
          a: 'Ne. Svaka prodaja i dalje ide preko vašeg certificiranog fiskalnog uređaja. Osoblje u tirumiju označi da je narudžba otkucana, a dnevni izvještaj pokaže one koje još nisu.',
        },
        {
          q: 'Povezuje li se s mojom blagajnom?',
          a: 'Još ne. Narudžbe stižu u kuhinju, na šank i konobarima, a osoblje ih otkuca na blagajni kao i do sada. Zato izvještaji obuhvaćaju narudžbe poslane kroz tirumi, a ne prodaju koja je otkucana samo na blagajni.',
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
          a: 'Nema narudžbi za dostavu ni za ponijeti, nema bodova vjernosti ni kodova za popust, a uz jelo se još ne mogu birati dodaci (kombinacije i akcijske cijene postoje). Vrijeme koje gost vidi je procjena, a ne obećanje.',
        },
        {
          q: 'Koliko košta?',
          a: 'Cijene još nisu objavljene. Zakažite demo i poslat ćemo vam ponudu za vaš objekt.',
        },
      ],
    },
    cta: {
      h2: 'Zakažite demo',
      text: 'Pokazat ćemo vam cijeli sustav, na vašem i našem mobitelu, za otprilike 20 minuta, i odgovoriti na svako pitanje o vašem objektu.',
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
      lede: 'Gost skenira kod na stolu i jelovnik se otvori u pregledniku, s fotografijom, alergenima, oznakama za prehranu, vremenom pripreme i porcijom uz svako jelo. Cijenu promijenite ili jelo označite kao rasprodano jednim dodirom.',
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
        ],
      },
      pointsTitle: 'Što jelovnik radi',
      points: [
        { title: 'Bez aplikacije i naloga', text: 'QR kod otvara jelovnik u svakom pregledniku. Gosta se pita samo za ime, ništa drugo.' },
        { title: 'Alergeni i oznake za prehranu', text: 'Uz svako jelo stoje alergeni, oznake za prehranu, vrijeme pripreme i porcija, pa gosti manje pitaju.' },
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
        'Uz jelo se još ne mogu birati dodaci (nema „dodaj sir“); kombinacije i akcijske cijene postoje.',
        'Ako za cijeli objekt imate jedan QR kod, gost sam upisuje broj stola; kodovi za svaki stol to izbjegavaju.',
        'Na TV jelovniku cijene stoje bez oznake valute.',
      ],
      faqTitle: 'Pitanja o digitalnom jelovniku',
      faq: [
        { q: 'Treba li gostu aplikacija ili nalog?', a: 'Ne. Jelovnik se otvori u pregledniku preko QR koda, a gosta pitamo samo za ime.' },
        { q: 'Mogu li prikazati alergene?', a: 'Da. Uz svako jelo mogu stajati alergeni, a vide se i na narudžbama u kuhinji.' },
        { q: 'Kako označim jelo kao rasprodano?', a: 'Jednim dodirom u uređivaču jelovnika. Jelo ostaje u jelovniku s oznakom da je rasprodano, pa se gost ne iznenadi.' },
        { q: 'Mogu li imati dnevni ručak ili happy hour?', a: 'Da. Postavite akcijsku cijenu s početkom i krajem; dok traje, jelovnik prikazuje staru i novu cijenu.' },
        { q: 'Treba li mi poseban pisač za QR kodove?', a: 'Ne, može bilo koji. tirumi napravi list za ispis s kodom za svaki stol ili jednim kodom za ulaz.' },
      ],
      related: ['languages', 'ordering', 'website'],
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
        intro: 'Isti stol, ista jela, iste cijene. Mijenja se samo jezik, a na arapskom se cijeli jelovnik okrene zdesna nalijevo.',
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
        { title: 'Vaše ispravke ostaju', text: 'Tekst koji je netko ručno ispravio nikad ne prepiše sljedeći automatski prijevod.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Za goste danas postoje tri jezika: bosanski, engleski i arapski. Novi dolaze tek kad budu prevedeni i provjereni.',
        'Nema hrvatskog ni srpskog jelovnika; hrvatski i srpski gosti čitaju bosanski jelovnik.',
        'Automatski prijevod treba netko pročitati prije nego što ga gosti vide; kvalitetu nismo provjerili za svaki jelovnik.',
        'Zasloni za osoblje i upravu su za sada na engleskom; upute za osoblje su na bosanskom i engleskom.',
      ],
      faqTitle: 'Pitanja o jezicima',
      faq: [
        { q: 'Koje jezike gost može izabrati?', a: 'Bosanski, engleski i arapski. Jelovnik se otvori na jeziku mobitela, a gost ga može promijeniti.' },
        { q: 'Moram li sam prevoditi jelovnik?', a: 'Ne. tirumi može prevesti s jezika na kojem pišete. Prijevod ipak pročitajte; vaše ispravke se čuvaju.' },
        { q: 'Mogu li hrvatski gosti dobiti hrvatski jelovnik?', a: 'Ne, zasad ne. Hrvatski gosti čitaju bosanski jelovnik, a novi jezici dolaze tek kad budu prevedeni i provjereni.' },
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
        intro: 'Što gost učini i gdje to stigne.',
        steps: [
          {
            title: 'Skenira i upiše ime',
            text: 'QR kod na stolu otvara jelovnik. Bez aplikacije i bez naloga.',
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
            shot: { screen: 'guest-11-order-tracking', alt: 'Račun stola: tijek narudžbe, podjela računa i zahtjev za račun.', caption: 'Račun stola' },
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
        'Nema narudžbi za dostavu ni za ponijeti: tirumi je za goste za vašim stolovima.',
        'S mobitela koji tri sata miruje više se ne može naručiti za taj stol, pa stari link ne može poslati narudžbu za tuđi stol.',
      ],
      faqTitle: 'Pitanja o naručivanju',
      faq: [
        { q: 'Primaju li konobari i dalje narudžbe?', a: 'Da, kad god gost tako želi. tirumi je drugi način naručivanja, a ne zamjena za konobara.' },
        { q: 'Može li gost platiti karticom preko mobitela?', a: 'Danas ne. Gost zatraži račun s mobitela i plati za stolom, gotovinom ili na vašem terminalu za kartice.' },
        { q: 'Što ako gost pogriješi u narudžbi?', a: 'Uklonjeno jelo može se vratiti u košaricu, a osoblje može otkazati narudžbu uz zabilježen razlog.' },
        { q: 'Mogu li zaustaviti narudžbe kad je kuhinja puna?', a: 'Da. Isključite naručivanje, a jelovnik ostaje vidljiv uz kratko objašnjenje. Sustavu možete javiti i da kuhinja kasni.' },
        { q: 'Mogu li gosti za istim stolom podijeliti račun?', a: 'Da, s mobitela, među sobom.' },
      ],
      related: ['kitchen', 'waiter', 'digital-menu'],
    },

    kitchen: {
      meta: {
        title: 'Zaslon za kuhinju i šank u restoranu | tirumi',
        description:
          'Narudžbe se pojave na zaslonu u kuhinji i na šanku čim su poslane: stol, vrijeme čekanja, alergeni i napomene. Mrežni pisač narudžbi nije obavezan.',
      },
      name: 'Zaslon za kuhinju i šank',
      cardLine: 'Narudžbe na pravom zaslonu, s alergenima',
      eyebrow: 'Zaslon za kuhinju i šank',
      h1: 'Svaka narudžba na pravom zaslonu čim je poslana',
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
        shot: { screen: 'kitchen-01-ticket', alt: 'Jedna narudžba na zaslonu u kuhinji za stol 11: vrt, narudžba 052, crvena oznaka kašnjenja od 17 minuta, jela s upozorenjima o alergenima i gumbi „Ready“.', caption: 'Jedna narudžba na zaslonu u kuhinji' },
        notes: [
          { title: 'Stol, dio sale i broj narudžbe', text: 'Stol 11 u vrtu, narudžba #052 i konobar kojem pripada.' },
          { title: 'Vrijeme, crveno kad kasni', text: 'Koliko se narudžba već priprema. Kad kasni, pocrveni.' },
          { title: 'Alergeni uz svaku stavku', text: 'Svako jelo nosi svoje alergene, pa nitko ne mora pamtiti.' },
          { title: 'Jedan dodir po jelu', text: 'Jela se označavaju kao spremna jedno po jedno ili cijela narudžba odjednom.' },
        ],
      },
      pointsTitle: 'Što kuhinja dobiva',
      points: [
        { title: 'Narudžbe uživo', text: 'Na svakoj su stol, koliko već čeka, alergeni i napomena gosta. Pozivi i zahtjevi za račun stoje na vrhu.' },
        { title: 'Kuhinja i šank odvojeno', text: 'Kuhinja i šank vide samo svoje stavke. Kombinacija burgera i pića sama se podijeli: burger u kuhinju, piće na šank.' },
        { title: 'Zbirni pregled', text: 'Koliko kojeg jela trenutno čeka, priprema se i spremno je (na zaslonu „All day“).' },
        { title: 'Označi i poništi', text: 'Kuhari označe jela kao spremna; pogrešan dodir može se poništiti u roku koji odredite (standardno 90 sekundi).' },
        { title: 'Povijest i ponovni ispis', text: 'Što je danas posluženo, uz mogućnost ponovnog ispisa narudžbe.' },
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
        'Za ispis narudžbi treba mrežni pisač (Epson Server Direct Print ili Star CloudPRNT, 80 ili 58 mm), koji se kupuje posebno; odgovarajući modeli su u listopadu 2026. koštali oko 255 do 360 EUR (500 do 700 KM).',
        'Bez mrežnog pisača može se ispisivati s tableta preko Bluetooth ili USB pisača, ali tablet mora biti uključen, s otvorenim zaslonom za kuhinju.',
        'Svaka narudžba se prije ispisa zaključa, pa se nikad ne ispiše dvaput; ali ugašen pisač ili pisač bez papira ipak neće ništa ispisati, pa je zaslon i dalje glavni.',
      ],
      faqTitle: 'Pitanja o zaslonu za kuhinju',
      faq: [
        { q: 'Kakav zaslon mi treba?', a: 'Bilo koji tablet ili zaslon s web preglednikom. Ništa se ne instalira.' },
        { q: 'Treba li mi pisač?', a: 'Ne. Zaslon radi i sam. Ako želite narudžbe na papiru, dodajte mrežni pisač Epson ili Star.' },
        { q: 'Ima li šank svoj zaslon?', a: 'Ima. Svako mjesto vidi samo svoje stavke, a kombinacija se podijeli između kuhinje i šanka.' },
        { q: 'Što ako nestane interneta?', a: 'Zaslon pokaže da se ponovno povezuje ili da je bez veze, pa osoblje zna da treba provjeriti; pokušava se ponovno povezati svakih 15 sekundi.' },
        { q: 'Vide li se alergeni na narudžbi?', a: 'Da. Alergeni i napomena gosta nalaze se na svakoj narudžbi.' },
      ],
      related: ['waiter', 'ordering', 'till'],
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
        { title: 'Brza prijava', text: 'Konobara možete napraviti za manje od minute; kartica za prijavu jednom prikaže adresu, korisničko ime, lozinku i PIN.' },
        { title: 'Kao aplikacija', text: 'Zaslon za konobara može se dodati na početni zaslon mobitela.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Obavijesti na zaključanom mobitelu podešavaju se za svaki objekt, a svaki konobar ih mora dopustiti na svom mobitelu.',
        'Zone se postavljaju za svaku smjenu; ako nitko nije raspoređen, uz stol piše „No waiter yet“.',
        'Terminal za kartice nije povezan: konobar upiše način plaćanja, a dnevni izvještaj ga uskladi.',
      ],
      faqTitle: 'Pitanja o aplikaciji za konobare',
      faq: [
        { q: 'Moraju li konobari nešto instalirati?', a: 'Ne. Zaslon za konobara radi u pregledniku na mobitelu i može se dodati na početni zaslon kao aplikacija.' },
        { q: 'Hoće li konobar dobiti obavijest kad je mobitel zaključan?', a: 'Može, ali to se mora podesiti za vaš objekt, a svaki konobar mora dopustiti obavijesti na svom mobitelu. To radimo zajedno s vama pri uvođenju.' },
        { q: 'Mogu li dva konobara dijeliti zonu?', a: 'Mogu. Voditelj smjene raspoređuje konobare po zonama za svaku smjenu.' },
        { q: 'Kako se konobari prijavljuju?', a: 'Korisničkim imenom i lozinkom s kartice koju napravi vlasnik; zaslon sale koristi ime i PIN svakog konobara.' },
      ],
      related: ['kitchen', 'ordering', 'analytics'],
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
            shot: { screen: 'admin-02-why', alt: 'Naslov analitike: neto promet 18 % veći nego prošli tjedan, zbog 12 % više stolova i 5 % veće potrošnje po stolu.', caption: 'Analitika' },
          },
          {
            title: 'Što se isplati učiniti',
            text: 'Konkretni zadaci, uz to koliko vrijede u eurima tjedno, i kako stoji jelovnik.',
            shot: { screen: 'admin-04-tiles', alt: 'Pločice analize jelovnika: što se isplati učiniti tjedno, što donose preporuke, struktura jelovnika i koliko jela ima točnu maržu.', caption: 'Analiza jelovnika' },
          },
        ],
      },
      pointsTitle: 'Što vlasnik vidi',
      points: [
        { title: 'Zašto se promet promijenio', text: 'U odnosu na prošli tjedan, po broju stolova, potrošnji po stolu i broju gostiju; po dobu dana, danu i kategoriji.' },
        { title: 'Dnevni izvještaj', text: 'Promet po načinu plaćanja, što je još neplaćeno, i zatvaranje dana prema stanju u blagajni i na terminalu.' },
        { title: 'Gledano, ali nenaručeno', text: 'Jela koja gosti otvore, a ne naruče, u eurima tjedno, uz prijedlog: nova slika, bolji opis ili provjera cijene.' },
        { title: 'Koliko donose preporuke', text: 'Koliko je puta koja preporuka prikazana, prihvaćena i plaćena, u usporedbi sa stolovima kojima nije prikazana nijedna.' },
        { title: 'Rezultati konobara', text: 'Stolovi, promet, brzina i ocjene gostiju za svakog konobara.' },
        { title: 'Dnevnik i računi', text: 'Tko je što otkazao, vratio, ponovno ispisao ili promijenio, i kada. Vlasnik jednom prijavom vidi više objekata.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije povezan s blagajnom, pa se svi brojevi odnose na narudžbe poslane kroz tirumi, a ne na prodaju otkucanu samo na blagajni.',
        'Marže i podjela jela prema uspješnosti procjene su dok za svako jelo ne unesete trošak namirnica.',
        'Prognoza pripreme postaje korisna tek nakon nekoliko tjedana prodaje.',
        '„Koliko je aplikacija zaradila“ je gornja granica dok ne uključite kontrolnu skupinu stolova; s manje od 100 narudžbi na svakoj strani piše da rezultat nije pouzdan.',
      ],
      faqTitle: 'Pitanja o analitici',
      faq: [
        { q: 'Uključuje li moje podatke s blagajne?', a: 'Ne. tirumi zasad nije povezan s blagajnama, pa njegovi izvještaji obuhvaćaju narudžbe poslane kroz tirumi.' },
        { q: 'Mogu li vidjeti dva objekta zajedno?', a: 'Da. Jedna prijava vlasnika vidi sve objekte jedan uz drugi, a osoblje svakog objekta vidi samo svoj.' },
        { q: 'Mogu li zatvoriti dan u tirumiju?', a: 'Da. Dnevni izvještaj uspoređuje ono što je osoblje upisalo sa stanjem u blagajni i na terminalu.' },
        { q: 'Tko smije mijenjati stvari i bilježi li se to?', a: 'Vlasnik postavlja menadžere, a svako otkazivanje, povrat, ponovni ispis i izmjena upisuju se u dnevnik koji se ne može mijenjati.' },
      ],
      related: ['waiter', 'till', 'digital-menu'],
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
      h1: 'Zahtjeve za stol odgovorite za nekoliko sekundi',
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
          { title: 'Gost pita', text: 'Dan, sat i broj osoba, ime i broj telefona. Bez naloga.' },
          { title: 'Vi odgovorite', text: 'Potvrdite, odbijete ili predložite drugi termin iz pregleda rezervacija.' },
          { title: 'Gost vidi odgovor', text: 'Na svojoj stranici rezervacije unutar nekoliko sekundi, a na WhatsAppu ako ste ga postavili.' },
          { title: 'Planovi se mijenjaju', text: 'Gost može dodati rezervaciju u kalendar i otkazati je do termina.' },
        ],
      },
      pointsTitle: 'Kako radi',
      points: [
        { title: 'Vaša pravila', text: 'Najraniji i najkasniji termin, najveća skupina i koliko unaprijed se mora rezervirati.' },
        { title: 'Vi odlučujete', text: 'Zahtjevi čekaju u pregledu rezervacija: potvrdite, odbijete ili predložite drugi termin.' },
        { title: 'Gostova stranica', text: 'Gost vaš odgovor vidi na privatnoj poveznici, može ga dodati u kalendar i otkazati do termina.' },
        { title: 'Javite gostu s mobitela', text: 'Jedan dodir otvara WhatsApp, Viber ili SMS na vašem mobitelu; besplatno i bez postavljanja.' },
        { title: 'Automatske WhatsApp poruke', text: '„Primljeno“, „potvrđeno“, „odbijeno“ i „otkazano“, na jeziku gosta, s vašeg WhatsApp Business broja.' },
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
        'Gosti bez WhatsAppa ne dobiju automatsku poruku, ali odgovor uvijek vide na svojoj stranici rezervacije.',
        'Rezervacija je zahtjev dok na nju ne odgovorite; tirumi sam ništa ne potvrđuje.',
      ],
      faqTitle: 'Pitanja o rezervacijama',
      faq: [
        { q: 'Treba li gostu nalog?', a: 'Ne. Dovoljni su ime i broj telefona.' },
        { q: 'Potvrđuje li tirumi rezervacije automatski?', a: 'Ne. Netko iz vašeg objekta potvrdi, odbije ili predloži drugi termin.' },
        { q: 'Kako gost saznaje odgovor?', a: 'Na svojoj stranici rezervacije, koja se osvježi unutar nekoliko sekundi, i na WhatsAppu ako ste ga postavili ili ako dodirnete „Javi gostu“.' },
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
        title: 'Radi uz vašu blagajnu i fiskalni uređaj | tirumi',
        description:
          'tirumi radi uz vašu blagajnu i certificirani fiskalni uređaj i ne izdaje fiskalne račune. Što bilježi, što kaže hrvatski zakon i što je u planu.',
      },
      name: 'Blagajna i fiskalni uređaj',
      cardLine: 'Uz vašu blagajnu, pošteno objašnjeno',
      eyebrow: 'Blagajna i fiskalni uređaj',
      h1: 'Blagajna i fiskalni uređaj ostaju. tirumi radi uz njih.',
      lede: 'tirumi prima narudžbe i šalje ih u kuhinju, na šank i konobarima. Nije blagajna ni fiskalni uređaj: svaka prodaja i dalje ide preko vašeg certificiranog fiskalnog uređaja, kako zakon traži.',
      shot: {
        screen: 'admin-11-cash',
        alt: 'Dvije narudžbe na popisu narudžbi. Na svakoj su stol, iznos, gotovina ili terminal i gumb „Mark fiscalized“ za osoblje.',
        caption: 'Narudžbe: osoblje upiše gotovinu ili terminal, pa pritisne „Mark fiscalized“ kad je prodaja otkucana',
      },
      feature: {
        kind: 'flow',
        h2: 'Tko što radi u jednoj prodaji',
        intro: 'tirumi vodi narudžbu. Prodaju vodi vaša blagajna i fiskalni uređaj, kako zakon traži.',
        laneTirumi: 'tirumi',
        laneYours: 'Vaša blagajna i fiskalni uređaj',
        steps: [
          { who: 'tirumi', title: 'Gost naruči', text: 'S mobitela, za stolom.' },
          { who: 'tirumi', title: 'Kuhinja, šank i konobar to vide', text: 'Na svojim zaslonima, čim je poslana.' },
          { who: 'yours', title: 'Prodaja se otkuca', text: 'Osoblje je otkuca na blagajni; fiskalni uređaj ispiše račun.' },
          { who: 'tirumi', title: 'Označeno kao otkucano', text: 'Osoblje označi narudžbu; dnevni izvještaj pokaže što još fali.' },
        ],
        planned: 'U planu, još nije napravljeno: automatsko slanje plaćenih narudžbi na vaš fiskalni uređaj.',
        shot: { screen: 'admin-03-flag', alt: 'Dnevni izvještaj s upozorenjem: 12 narudžbi još nije označeno kao fiskalizirano; otkucajte ih na blagajni, pa ih označite pod „Orders“.', caption: 'Dnevni izvještaj upozorava na narudžbe koje još nisu označene' },
      },
      pointsTitle: 'Što tirumi radi danas',
      points: [
        { title: 'Ne izdaje račune', text: 'tirumi ne izdaje fiskalne račune i ne smije se pokazivati inspektoru kao fiskalni sustav.' },
        { title: 'Bilježi da je otkucano', text: 'Osoblje svaku narudžbu označi kao fiskaliziranu i može upisati broj računa s fiskalnog uređaja.' },
        { title: 'Pokaže što fali', text: 'Dnevni izvještaj pokaže koliko narudžbi još nije označeno kao otkucano na fiskalnom uređaju.' },
        { title: 'Bilježi terminal', text: 'Konobar označi „terminal“ ili „gotovina“, pa se zbroj s terminala može uskladiti s narudžbama.' },
      ],
      sections: [
        {
          h2: 'Na čemu radimo',
          paras: [
            'U planu, još nije napravljeno: slanje plaćenih narudžbi izravno na postojeći certificirani fiskalni uređaj i upisivanje broja računa natrag u tirumi, počevši od uređaja čiji proizvođači objavljuju upute za povezivanje. Planiramo se povezati s fiskalnim uređajem koji već imate, a ne postati fiskalni uređaj.',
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
        'Izravne veze s blagajnom (POS) danas nema; osoblje prodaju otkucava na blagajni kao i do sada.',
        'Terminal za kartice nije povezan; plaćanja na njemu se upisuju ručno.',
        'Povrat novca u tirumiju je samo zabilješka; sam povrat ide preko terminala ili blagajne.',
      ],
      faqTitle: 'Pitanja o blagajni i fiskalizaciji',
      faq: [
        { q: 'Izdaje li tirumi fiskalne račune?', a: 'Ne. Izdaje ih vaš certificirani fiskalni uređaj. tirumi samo čuva broj računa koji osoblje upiše.' },
        { q: 'Moram li mijenjati blagajnu?', a: 'Ne. tirumi radi uz blagajnu i fiskalni uređaj koje već imate.' },
        { q: 'Hoće li se narudžbe same pojaviti na blagajni?', a: 'Danas ne. Izravna veza s fiskalnim uređajima je u planu; do tada osoblje otkucava prodaju na blagajni kao i do sada.' },
        { q: 'Odnosi li se novi zakon o fiskalizaciji na tirumi?', a: 'Zakon se odnosi na obveznike fiskalizacije, a tirumi nije fiskalni sustav i ne izdaje račune. Za svoj objekt pitajte knjigovođu.' },
      ],
      related: ['analytics', 'waiter', 'kitchen'],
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
        a: { screen: 'guest-11-order-tracking', alt: 'Mobitel gosta s računom stola i tijekom narudžbe.', caption: 'Gost' },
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
        'Što web stranica tirumi prikuplja (samo ono što pošaljete u obrascu za demo), zašto, tko to obrađuje, koliko dugo čuvamo podatke i koja su vaša prava.',
    },
    name: 'Privatnost',
    h1: 'Obavijest o privatnosti',
    updated: 'Zadnja izmjena: 29. studenoga 2026.',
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
          'Samo ono što upišete u obrazac „Zakažite demo“: ime, objekt, grad, e-mail, po želji broj telefona i poruku, vrstu objekta i kako ste čuli za nas.',
          'Stranica ne postavlja kolačiće i nema skripti za oglase ni praćenje. Web hosting zbog sigurnosti čuva uobičajene zapise poslužitelja (na primjer IP adresu i vrijeme zahtjeva).',
        ],
      },
      {
        h2: 'Zašto ih koristimo',
        paras: [
          'Da odgovorimo na vaš zahtjev i dogovorimo demo, kako ste i tražili. Vaše podatke ne prodajemo niti ih koristimo za nepovezani marketing.',
        ],
      },
      {
        h2: 'Tko ih obrađuje',
        paras: [
          'Obrazac obrađuje usluga za obrasce našeg web hostinga (Netlify), koja ih prosljeđuje na naš e-mail. Vaši podaci se čuvaju tamo i u našem poštanskom sandučiću.',
        ],
      },
      {
        h2: 'Koliko dugo ih čuvamo',
        paras: ['Najviše 24 mjeseca od posljednjeg kontakta, osim ako postanete korisnik ili ranije zatražite brisanje.'],
      },
      {
        h2: 'Vaša prava',
        paras: [
          'Možete tražiti uvid u svoje podatke, ispravak ili brisanje, ili se usprotiviti njihovoj uporabi, pišući na kerim@horalix.com. U Bosni i Hercegovini možete se žaliti Agenciji za zaštitu ličnih podataka (AZLP), a u Hrvatskoj Agenciji za zaštitu osobnih podataka (AZOP).',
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
