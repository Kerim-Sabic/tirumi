import type { SiteCopy } from './types';
import { toolBs } from './tool-bs';

/**
 * Bosnian copy (ijekavica, Latin script, Sarajevo usage), written for owners and managers of
 * cafés and restaurants in BiH. Same facts and limits as en.ts; rules in docs/plans/website.md:
 * - never say or imply tirumi issues fiscal receipts or is "potpuno fiskaliziran";
 * - no "pay on your phone" claims (online card payment is not live);
 * - never "prvi", "jedini", "najbolji"; no invented customers, numbers, quotes or ratings;
 * - tell the limits (docs/services.md, "Limits a customer must be told").
 * Terms: dashboard = pregled; floor monitor = ekran sale; till = kasa; card terminal = terminal
 * za kartice; sold out = rasprodano. FBiH usage: "porezni" (Porezna uprava FBiH).
 * Staff screens are in English, so their labels are quoted as they appear (e.g. „Mark fiscalized“).
 * Rewritten 2026-11-29 after the review; Kerim reads it before launch.
 */
export const bs: SiteCopy = {
  ui: {
    skip: 'Preskoči na sadržaj',
    nav: { services: 'Usluge', demo: 'Demo', about: 'O nama', contact: 'Kontakt', menu: 'Meni', close: 'Zatvori' },
    servicesMenuTitle: 'Sve što tirumi radi',
    bookDemo: 'Zakažite demo',
    tryDemo: 'Pogledajte demo',
    demoLabel: 'Demo restoran, izmišljeni podaci',
    breadcrumbHome: 'Početna',
    languageLabel: 'Jezik',
    otherLanguages: 'English',
    related: 'Još iz tirumija',
    readMore: 'Saznajte više',
    footer: {
      blurb: 'QR naručivanje, ekrani za kuhinju, obavijesti za konobare i pregled za vlasnika, za kafiće i restorane. Napravljeno u Sarajevu.',
      services: 'Usluge',
      company: 'Firma',
      legal: 'Pravne informacije',
      tools: 'Besplatni alati',
      builtIn: 'Napravljeno u Sarajevu, Bosna i Hercegovina',
      placeholderDomain: '',
      generatedNote:
        'Ekrani proizvoda prikazuju Casa Demo, izmišljeni restoran s izmišljenim podacima. 3D scena sa stolom je generisana slika; njen QR kod se ne može skenirati.',
    },
    notFound: {
      title: 'Stranica nije pronađena',
      text: 'Ova stranica ne postoji ili je premještena. Na početnoj stranici je sve što tirumi radi.',
      home: 'Na početnu stranicu',
    },
  },

  home: {
    meta: {
      title: 'tirumi: QR meni i naručivanje za kafiće i restorane',
      description:
        'Gosti skeniraju kod, naručuju, zovu konobara i traže račun. Kuhinja, šank i konobari vide svaki zahtjev odmah. Napravljeno u Sarajevu za lokale u regiji.',
    },
    hero: {
      chip: 'QR naručivanje za kafiće i restorane',
      h1: ['Svaki sto dobija ', 'meni', ' koji sluša.'],
      lede: 'Gost skenira kod, naruči, pozove konobara ili zatraži račun. Kuhinja, šank i konobari dobiju svaki zahtjev čim je poslan.',
      primary: 'Zakažite demo',
      secondary: 'Pogledajte demo',
      legend: ['Narudžba', 'Poziv konobaru', 'Račun, molim'],
      imageAlt:
        'Stalak s QR kodom i natpisom „skeniraj i naruči“, pored telefona s menijem restorana, šolje kafe i računa.',
    },
    flow: {
      eyebrow: 'Jedna narudžba, od stola do pregleda',
      h2: 'Od telefona gosta do vašeg pregleda, a da niko ne mora trčati',
      intro: 'Svaka narudžba prođe kroz ruke četiri osobe. tirumi svakoj od njih daje ekran koji joj treba i ništa više.',
      steps: [
        {
          who: 'Gost',
          title: 'Skenira i naruči',
          text: 'Meni se otvara u pregledniku na telefonu. Nema aplikacije ni naloga; gost upiše samo ime. Narudžba ide s napomenom za kuhinju.',
          shot: {
            screen: 'guest-02-menu-home',
            alt: 'Meni za goste na telefonu: istaknuta jela, akcije, pretraga, broj stola i dugme za poziv konobara.',
            caption: 'Meni za goste za stolom 5',
          },
        },
        {
          who: 'Kuhinja i šank',
          title: 'Vide je odmah',
          text: 'Narudžba stiže na pravi ekran: sto, koliko čeka, alergeni i napomene. Šank vidi samo pića, kuhinja samo hranu.',
          shot: {
            screen: 'kitchen-01-board',
            alt: 'Ekran u kuhinji s novim narudžbama, onima u pripremi i gotovim; na svakoj su sto, vrijeme čekanja i alergeni.',
            caption: 'Ekran u kuhinji',
          },
        },
        {
          who: 'Konobar',
          title: 'Zna gdje ga trebaju',
          text: 'Hrana za iznijeti, sto koji zove, račun za donijeti: telefon konobara pokazuje šta je na redu i koliko koji sto duguje.',
          shot: {
            screen: 'waiter-01-attention',
            alt: 'Telefon konobara: sto kojem je hrana spremna, sto koji zove konobara i sto koji traži račun.',
            caption: 'Telefon konobara',
          },
        },
        {
          who: 'Vlasnik',
          title: 'Vidi cijeli dan',
          text: 'Današnji promet, otvoreni stolovi, pozivi i tri najkorisnije stvari koje sad možete uraditi, iz narudžbi poslanih kroz tirumi.',
          shot: {
            screen: 'admin-01-dashboard',
            alt: 'Pregled za vlasnika: današnji promet, broj narudžbi, prosječna narudžba, zauzeti stolovi i šta uraditi sljedeće.',
            caption: 'Pregled za vlasnika',
          },
        },
      ],
    },
    services: {
      eyebrow: 'Sve što radi',
      h2: 'Šest dijelova jednog sistema',
      intro:
        'Sve navedeno ispod već postoji u proizvodu. Gdje s vaše strane treba nešto kupiti ili podesiti, to je i naznačeno.',
      legendLive: 'Radi odmah',
      legendSetup: 'Treba nešto s vaše strane',
      groups: [
        {
          title: 'Za goste',
          headline: 'Skeniraju, naruče, pozovu konobara, zatraže račun.',
          items: [
            { text: 'Meni se otvara preko QR koda na stolu, bez aplikacije i naloga', route: 'digital-menu' },
            { text: 'Slika, alergeni, oznake za ishranu, vrijeme pripreme i porcija za svako jelo', route: 'digital-menu' },
            { text: 'Pretraga cijelog menija; rasprodana jela ostaju vidljiva, s oznakom', route: 'digital-menu' },
            { text: 'Meni na bosanskom, engleskom i arapskom (zdesna nalijevo)', route: 'languages' },
            { text: 'Narudžba s telefona, s napomenom za kuhinju', route: 'ordering' },
            { text: 'Praćenje narudžbe: primljena, u pripremi, spremna, poslužena', route: 'ordering' },
            { text: 'Poziv konobaru, traženje računa, dijeljenje računa', route: 'ordering' },
            { text: 'Rezervacija stola preko interneta, s odgovorom na posebnoj stranici', route: 'reservations' },
          ],
        },
        {
          title: 'Za kuhinju i šank',
          headline: 'Svaka narudžba na pravom ekranu čim je poslana.',
          items: [
            { text: 'Ekran u kuhinji uživo: sto, vrijeme čekanja, alergeni i napomene', route: 'kitchen' },
            { text: 'Kuhinja i šank vide samo svoje stavke', route: 'kitchen' },
            { text: 'Zbirni pregled: koliko kojeg jela čeka, kuha se i spremno je', route: 'kitchen' },
            { text: 'Jela se označavaju kao spremna; pogrešan dodir se poništava u roku koji sami odredite', route: 'kitchen' },
            { text: 'Historija i ponovno štampanje; jasno se vidi kad ekran izgubi vezu', route: 'kitchen' },
            { text: 'Štampanje narudžbi na mrežnom štampaču Epson ili Star', route: 'kitchen', note: 'štampač se kupuje posebno' },
          ],
        },
        {
          title: 'Za konobare i salu',
          headline: 'Znate koji sto vas treba prije nego što vam mahne.',
          items: [
            { text: 'Telefon konobara: hrana za iznijeti, stolovi koji zovu, računi za donijeti', route: 'waiter' },
            { text: 'Konobar upiše kako je sto platio: gotovinom ili na terminalu', route: 'waiter' },
            { text: 'Ekran sale: svi stolovi na jednom mjestu; konobar potvrđuje imenom i PIN-om', route: 'waiter' },
            { text: 'Raspored po rejonima za svaku smjenu, da obavijest stigne pravom konobaru', route: 'waiter' },
            { text: 'Obavijesti i na zaključanom telefonu', route: 'waiter', note: 'podešava se za svaki lokal' },
          ],
        },
        {
          title: 'Za vlasnika',
          headline: 'Šta se prodalo, šta su gosti samo gledali i šta promijeniti.',
          items: [
            { text: 'Pregled dana i objašnjenje zašto se promet promijenio u odnosu na prošlu sedmicu', route: 'analytics' },
            { text: 'Dnevni izvještaj i zatvaranje dana, usklađeno s kasom i terminalom', route: 'analytics' },
            { text: 'Jela koja gosti otvore, a ne naruče', route: 'analytics' },
            { text: 'Koliko donose preporuke, u poređenju sa stolovima koji ih nisu vidjeli', route: 'analytics' },
            { text: 'Uređivanje menija na tri jezika; akcije i kombinacije', route: 'digital-menu' },
            { text: 'Rezultati konobara, nalozi za osoblje i evidencija svih izmjena', route: 'analytics' },
            { text: 'Dva ili više lokala pod jednim nalogom vlasnika', route: 'analytics' },
          ],
        },
        {
          title: 'Uvođenje i oprema',
          headline: 'Telefoni i tableti koje već imate, QR kodovi koje odštampate.',
          items: [
            { text: 'QR kod za svaki sto ili jedan za ulaz; kod se mijenja jednim klikom', route: 'digital-menu' },
            { text: 'Stolovi po prostorima: sala, terasa, bašta', route: 'waiter' },
            { text: 'TV meni na ulazu, sa slikama, cijenama i QR kodom', route: 'digital-menu' },
            { text: 'Vaša web stranica, s posebnom stranicom za svako jelo, na tri jezika', route: 'website' },
            { text: 'Strukturirani podaci koje čitaju pretraživači i AI asistenti', route: 'website' },
            { text: 'Uputstva za konobare, kuhinju i menadžere', note: 'na bosanskom i engleskom' },
          ],
        },
        {
          title: 'Veze s drugim sistemima',
          headline: 'Radi uz vašu kasu i terminal, ne umjesto njih.',
          items: [
            { text: 'Fiskalni uređaj ostaje vaš; osoblje označi svaku narudžbu kad je otkucana', route: 'till' },
            { text: 'Plaćanja na terminalu bilježe se po stolu, radi usklađivanja', route: 'till' },
            { text: 'Štampači narudžbi Epson (Server Direct Print) i Star (CloudPRNT)', route: 'kitchen', note: 'štampač se kupuje posebno' },
            { text: '„Javi gostu“ preko WhatsAppa, Vibera ili SMS-a, s vašeg telefona', route: 'reservations' },
            { text: 'Automatske WhatsApp poruke o rezervacijama', route: 'reservations', note: 'treba WhatsApp Business nalog' },
          ],
        },
      ],
    },
    languages: {
      eyebrow: 'Jezici',
      h2: 'Domaći gosti, turisti i gosti koji govore arapski čitaju isti meni',
      text: 'Jezik bira telefon gosta, a gost ga može i sam promijeniti. Arapski se čita zdesna nalijevo. Meni napišete jednom; tirumi može automatski prevesti ostale jezike, a ono što je neko ručno ispravio nikad ne pregazi.',
      langs: [
        { code: 'BS', name: 'Bosanski', note: 'za domaće goste' },
        { code: 'EN', name: 'English', note: 'za strane goste' },
        { code: 'AR', name: 'العربية', note: 'zdesna nalijevo' },
      ],
      more: 'Novi jezici dolaze tek kad budu prevedeni i provjereni.',
      link: 'Kako radi meni na više jezika',
    },
    till: {
      eyebrow: 'Radi s onim što već imate',
      h2: 'Kasa i fiskalni uređaj ostaju. tirumi radi uz njih.',
      text: 'tirumi nije kasa ni fiskalni uređaj. Narudžbe idu u kuhinju, na šank i konobarima, a prodaja se i dalje otkucava na vašem certificiranom fiskalnom uređaju, kao i do sada.',
      points: [
        'tirumi ne izdaje fiskalne račune.',
        'Osoblje za svaku narudžbu označi da je otkucana na fiskalnom uređaju, a dnevni izvještaj pokaže koje još nisu.',
        'Direktne veze s kasom (POS) još nema, pa izvještaji obuhvataju samo narudžbe poslane kroz tirumi.',
      ],
      link: 'Kako tirumi radi uz kasu i fiskalni uređaj',
    },
    fiscal: {
      eyebrow: 'Fiskalizacija, ukratko',
      h2: 'Novi zakon o fiskalizaciji u Federaciji BiH, u četiri tačke',
      intro: 'Vlasnici nas najčešće pitaju za novi zakon. Evo ukratko šta tekst zakona danas kaže.',
      facts: [
        {
          title: 'Na kasi se danas ništa ne mijenja',
          text: 'Dok se novi zakon ne počne primjenjivati, važi zakon iz 2009. godine: svaka prodaja, i ona plaćena karticom, ide preko certificiranog fiskalnog uređaja, a gost dobija odštampan fiskalni račun.',
        },
        {
          title: 'Novi zakon se primjenjuje najkasnije od augusta 2027.',
          text: 'Zakon o fiskalizaciji transakcija u FBiH (Službene novine FBiH 9/26) objavljen je 4. februara 2026. Prema pisanju medija, podzakonski akti u septembru 2026. još nisu bili doneseni; firme će prelaziti po rasporedu koji tek treba utvrditi.',
        },
        {
          title: 'Postojeći fiskalni uređaji imaju prijelazni period',
          text: 'Uređaji koji se već koriste mogu ostati tri godine od početka primjene zakona, a sistemi koji ispunjavaju sadašnja pravila i do četiri godine.',
        },
        {
          title: 'Račune smije izdavati samo odobren softver',
          text: 'Po novom zakonu, softver koji izdaje račune mora imati odobrenog dobavljača. tirumi ne izdaje račune; napravljen je da radi uz sistem koji ih izdaje.',
        },
      ],
      reviewed: 'Provjereno 29. novembra 2026. Odnosi se samo na Federaciju BiH; Republika Srpska i Brčko distrikt imaju svoje propise.',
      disclaimer: 'Ovo je sažetak, a ne pravni savjet. Za svoj lokal pitajte knjigovođu ili poreznog savjetnika.',
      sourceLabel: 'Tekst zakona (Porezna uprava FBiH, PDF)',
    },
    faq: {
      h2: 'Šta vlasnici najčešće pitaju',
      items: [
        {
          q: 'Moraju li gosti instalirati aplikaciju?',
          a: 'Ne. Skeniraju QR kod na stolu i meni se otvori u pregledniku na telefonu. tirumi ih pita samo za ime.',
        },
        {
          q: 'Izdaje li tirumi fiskalne račune?',
          a: 'Ne. Svaka prodaja i dalje ide preko vašeg certificiranog fiskalnog uređaja. Osoblje u tirumiju označi da je narudžba otkucana, a dnevni izvještaj pokaže koje još nisu.',
        },
        {
          q: 'Povezuje li se s mojom kasom?',
          a: 'Još ne. Narudžbe stižu u kuhinju, na šank i konobarima, a osoblje ih otkuca na kasi kao i do sada. Zato izvještaji obuhvataju narudžbe poslane kroz tirumi, a ne prodaju koja je otkucana samo na kasi.',
        },
        {
          q: 'Mogu li gosti platiti karticom preko telefona?',
          a: 'Danas ne. Gost zatraži račun s telefona i plati za stolom, gotovinom ili na vašem terminalu za kartice; konobar zabilježi kako je plaćeno.',
        },
        {
          q: 'Koja oprema mi treba?',
          a: 'Telefoni ili tableti s web preglednikom za kuhinju i konobare, i odštampani QR kodovi. Mrežni štampač narudžbi nije obavezan i kupuje se posebno.',
        },
        {
          q: 'Na kojim jezicima radi?',
          a: 'Meni za goste je na bosanskom, engleskom i arapskom. Ekrani za osoblje i upravu su za sada na engleskom, a uputstva za osoblje na bosanskom i engleskom.',
        },
        {
          q: 'Šta još ne radi?',
          a: 'Nema narudžbi za dostavu ni za ponijeti, nema bodova vjernosti ni kodova za popust, a uz jelo se još ne mogu birati dodaci (kombinacije i akcijske cijene postoje). Vrijeme koje gost vidi je procjena, a ne obećanje.',
        },
        {
          q: 'Koliko košta?',
          a: 'Cijene još nisu objavljene. Zakažite demo i poslat ćemo vam ponudu za vaš lokal.',
        },
      ],
    },
    cta: {
      h2: 'Zakažite demo',
      text: 'Pokazat ćemo vam cijeli sistem, na vašem i na našem telefonu, za otprilike 20 minuta, i odgovoriti na svako pitanje o vašem lokalu.',
      primary: 'Zakažite demo',
      secondary: 'Šta demo pokazuje',
    },
  },

  services: {
    'digital-menu': {
      meta: {
        title: 'QR meni sa slikama i alergenima | tirumi',
        description:
          'QR meni koji gosti otvaraju bez aplikacije: slike, alergeni, oznake za ishranu, vrijeme pripreme, pretraga, rasprodana jela, akcije i TV meni na ulazu.',
      },
      name: 'Digitalni meni',
      cardLine: 'QR meni sa slikama, alergenima i pretragom',
      eyebrow: 'Digitalni meni',
      h1: 'QR meni koji gostu odgovori prije nego što pozove konobara',
      lede: 'Gost skenira kod na stolu i meni se otvori u pregledniku: uz svako jelo slika, alergeni, oznake za ishranu, vrijeme pripreme i porcija. Cijenu promijenite ili jelo označite kao rasprodano jednim dodirom.',
      shot: {
        screen: 'guest-04-category-mains',
        alt: 'Kategorija menija na telefonu: jela s cijenama, vremenom pripreme i ikonama za ishranu, uz cijenu dnevnog menija.',
        caption: 'Kategorija: cijene, vrijeme pripreme, ikone za ishranu',
      },
      feature: {
        kind: 'gallery',
        h2: 'Na telefonu i na ulazu',
        intro: 'Isti meni, uređen na jednom mjestu, gost vidi gdje god pogleda.',
        items: [
          {
            title: 'Svako jelo, objašnjeno',
            text: 'Velika slika, alergeni, porcija i vrijeme pripreme, i polje za napomenu kuhinji.',
            shot: { screen: 'guest-05-dish-detail', alt: 'Stranica jela na telefonu: rižoto s tartufima, cijena, vrijeme pripreme, alergeni i polje za napomenu.', caption: 'Stranica jela' },
          },
          {
            title: 'TV meni na ulazu',
            text: 'Kategorije se smjenjuju sa slikama i cijenama, uz QR kod za cijeli meni.',
            shot: { screen: 'tv-02-board', alt: 'TV meni s kategorijom doručka: četiri jela s cijenama i QR kod.', caption: 'TV meni' },
          },
        ],
      },
      pointsTitle: 'Šta meni radi',
      points: [
        { title: 'Bez aplikacije i naloga', text: 'QR kod otvara meni u bilo kojem pregledniku. Gosta pita samo za ime.' },
        { title: 'Alergeni i oznake za ishranu', text: 'Uz svako jelo stoje alergeni, oznake za ishranu, vrijeme pripreme i porcija, pa gosti manje zapitkuju.' },
        { title: 'Pretraga cijelog menija', text: 'Gost koji traži „vodu“ ili „baklavu“ nađe je bez pogađanja kategorije. Rasprodana jela ostaju vidljiva, s oznakom.' },
        { title: 'Istaknuta jela, akcije i kombinacije', text: 'Istaknite ono što želite prodati, odredite akcijsku cijenu na određeno vrijeme, označite novo i složite kombinacije s doplatom.' },
        { title: 'QR kodovi pod vašom kontrolom', text: 'Jedan kod za svaki sto ili jedan za ulaz. Ako kod dospije u pogrešne ruke, zamijenite ga jednim klikom.' },
        { title: 'TV meni', text: 'Televizor na ulazu smjenjuje kategorije sa slikama, cijenama i QR kodom, uspravno ili položeno.' },
      ],
      second: {
        h2: 'Uređivanje menija',
        text: 'Cijene, slike, alergeni i kategorije na jednom mjestu, na sva tri jezika. Jelo označite kao rasprodano jednim dodirom i meni za goste se odmah osvježi.',
        shot: {
          screen: 'admin-10-menu',
          alt: 'Uređivanje menija: kategorije, rasprodana jela i dugmad za automatski prijevod.',
          caption: 'Uređivanje menija',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Uz jelo se još ne mogu birati dodaci (nema „dodaj sir“); kombinacije i akcijske cijene postoje.',
        'Ako za cijeli lokal imate jedan QR kod, gost sam upiše broj stola; kodovi za svaki sto to izbjegavaju.',
        'Na TV meniju cijene stoje bez oznake valute.',
      ],
      faqTitle: 'Pitanja o digitalnom meniju',
      faq: [
        { q: 'Treba li gostu aplikacija ili nalog?', a: 'Ne. Meni se otvori u pregledniku preko QR koda, a gosta pitamo samo za ime.' },
        { q: 'Mogu li prikazati alergene?', a: 'Da. Uz svako jelo mogu stajati alergeni, a vide se i na narudžbama u kuhinji.' },
        { q: 'Kako označim da je jelo rasprodano?', a: 'Jednim dodirom u uređivanju menija. Jelo ostaje u meniju s oznakom da je rasprodano, pa gost nije iznenađen.' },
        { q: 'Mogu li imati dnevni meni ili happy hour?', a: 'Da. Odredite akcijsku cijenu s početkom i krajem; dok traje, meni pokazuje staru i novu cijenu.' },
        { q: 'Treba li mi poseban štampač za QR kodove?', a: 'Ne, može bilo koji. tirumi napravi list za štampu, s kodom za svaki sto ili jednim kodom za ulaz.' },
      ],
      related: ['languages', 'ordering', 'website'],
    },

    languages: {
      meta: {
        title: 'Meni na bosanskom, engleskom i arapskom | tirumi',
        description:
          'Jedan meni na bosanskom, engleskom i arapskom, zdesna nalijevo. Jezik bira telefon gosta; automatski prijevod popuni praznine, a vaše ispravke ostaju.',
      },
      name: 'Meni na jezicima gostiju',
      cardLine: 'Bosanski, engleski i arapski, zdesna nalijevo',
      eyebrow: 'Meni na jezicima gostiju',
      h1: 'Jedan meni na bosanskom, engleskom i arapskom',
      lede: 'Domaći gosti, turisti i gosti koji govore arapski čitaju isti meni, svako na svom jeziku. Jezik bira telefon ili ga gost promijeni sam, a arapski se čita zdesna nalijevo.',
      shot: {
        screen: 'admin-10-menu',
        alt: 'Uređivanje menija: kategorije s bosanskim nazivom pored engleskog i dugmad za automatski prijevod.',
        caption: 'Uređivanje menija: svaka kategorija na engleskom i bosanskom',
      },
      feature: {
        kind: 'languages',
        h2: 'Tri jezika, jedan meni',
        intro: 'Isti sto, ista jela, iste cijene. Mijenja se samo jezik, a na arapskom se cijeli meni okrene zdesna nalijevo.',
        items: [
          { code: 'EN', label: 'English', shot: { screen: 'guest-02-menu-home', alt: 'Meni za goste na engleskom, s istaknutim jelima i akcijama.', caption: 'Engleski' } },
          { code: 'BS', label: 'Bosanski', shot: { screen: 'guest-14-menu-bosnian', alt: 'Isti meni za goste na bosanskom.', caption: 'Bosanski' } },
          { code: 'AR', label: 'العربية', shot: { screen: 'guest-15-menu-arabic', alt: 'Isti meni za goste na arapskom, zdesna nalijevo.', caption: 'Arapski, zdesna nalijevo' } },
        ],
      },
      pointsTitle: 'Kako radi',
      points: [
        { title: 'Tri jezika za goste', text: 'Bosanski, engleski i arapski: nazivi jela, opisi, kategorije i dugmad.' },
        { title: 'Jezik bira telefon', text: 'Meni se otvori na jeziku na kojem je gostov telefon. Gost ga može promijeniti kad hoće.' },
        { title: 'Zdesna nalijevo', text: 'Na arapskom se cijeli meni okrene, kako je arapskim čitaocima prirodno.' },
        { title: 'Napišete jednom, ostalo se prevede', text: 'Meni napišete na jednom jeziku, a tirumi automatski prevede ostale.' },
        { title: 'Vaše ispravke ostaju', text: 'Tekst koji je neko ručno ispravio sljedeći automatski prijevod nikad ne pregazi.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Za goste danas postoje tri jezika: bosanski, engleski i arapski. Novi dolaze tek kad budu prevedeni i provjereni.',
        'Automatski prijevod treba neko pročitati prije nego što ga gosti vide; kvalitet nismo provjerili za svaki meni.',
        'Ekrani za osoblje i upravu su za sada na engleskom; uputstva za osoblje su na bosanskom i engleskom.',
      ],
      faqTitle: 'Pitanja o jezicima',
      faq: [
        { q: 'Koje jezike gost može izabrati?', a: 'Bosanski, engleski i arapski. Meni se otvori na jeziku telefona, a gost ga može promijeniti.' },
        { q: 'Moram li sam prevoditi meni?', a: 'Ne. tirumi prevodi s jezika na kojem pišete. Prijevod ipak pročitajte; vaše ispravke se čuvaju.' },
        { q: 'Mogu li dodati njemački ili turski?', a: 'Još ne. Novi jezik dodajemo tek kad bude preveden i provjeren.' },
        { q: 'Jesu li i ekrani za osoblje prevedeni?', a: 'Još nisu. Ekrani za osoblje i upravu su na engleskom; uputstva za osoblje su na bosanskom i engleskom.' },
      ],
      related: ['digital-menu', 'website', 'ordering'],
    },

    ordering: {
      meta: {
        title: 'Naručivanje sa stola preko QR koda | tirumi',
        description:
          'Gosti naručuju s telefona, prate narudžbu, zovu konobara i traže račun. Plaća se za stolom, gotovinom ili na vašem terminalu za kartice.',
      },
      name: 'Naručivanje sa stola',
      cardLine: 'Naruče, prate, pozovu konobara, zatraže račun',
      eyebrow: 'Naručivanje sa stola',
      h1: 'Gosti naručuju kad su spremni, ne kad konobar stigne',
      lede: 'Gost složi narudžbu na telefonu i pošalje je s napomenom za kuhinju. Može je pratiti, pozvati konobara, naručiti još jednu turu i zatražiti račun, sve sa stola.',
      shot: {
        screen: 'guest-02-menu-home',
        alt: 'Meni za goste na telefonu: istaknuta jela, akcije, pretraga, broj stola i dugme za poziv konobara.',
        caption: 'Meni za stolom 5, s pozivom konobaru na vrhu',
      },
      feature: {
        kind: 'steps',
        h2: 'Sa stola, u četiri koraka',
        intro: 'Šta gost uradi i gdje to stigne.',
        steps: [
          {
            title: 'Skenira i upiše ime',
            text: 'QR kod na stolu otvori meni. Bez aplikacije i bez naloga.',
            shot: { screen: 'guest-01-welcome', alt: 'Ekran dobrodošlice na telefonu koji traži samo ime gosta.', caption: 'Jedino pitanje' },
          },
          {
            title: 'Izabere i pošalje',
            text: 'Narudžba ide u kuhinju i na šank, s napomenom i jednim prijedlogom koji joj pristaje.',
            shot: { screen: 'guest-08-cart', alt: 'Narudžba prije slanja, s dva jela i jednim predloženim prilogom.', caption: 'Narudžba prije slanja' },
          },
          {
            title: 'Prati, pozove, zatraži račun',
            text: 'Primljena, u pripremi, spremna, poslužena. Konobar i račun su na jedan dodir.',
            shot: { screen: 'guest-11-order-tracking', alt: 'Račun stola: tok narudžbe, dijeljenje računa i traženje računa.', caption: 'Račun stola' },
          },
          {
            title: 'Konobar zna',
            text: 'Spremni tanjiri, pozivi i zahtjevi za račun stižu konobaru na telefon.',
            shot: { screen: 'waiter-01-attention', alt: 'Telefon konobara sa stolovima koji traže pažnju.', caption: 'Telefon konobara' },
          },
        ],
      },
      pointsTitle: 'Šta gost može',
      points: [
        { title: 'Naruči s napomenom', text: 'Ukupan iznos je stalno na vidiku, slučajno uklonjeno jelo se vrati jednim dodirom, a kuhinja dobije napomenu.' },
        { title: 'Jedan prijedlog, bez nametanja', text: 'Uz narudžbu se predloži jedna stvar koja joj pristaje. Nikad nije unaprijed izabrana ni rasprodana, a odbijeni prijedlog se ne vraća.' },
        { title: 'Prati narudžbu', text: 'Kratak broj narudžbe koji gost može reći osoblju, a zatim: primljena, u pripremi, spremna, poslužena.' },
        { title: 'Pozove konobara, zatraži račun', text: 'Jednim dodirom. Vidi se na telefonu konobara, na ekranu sale i na ekranu u kuhinji.' },
        { title: 'Podijeli račun', text: 'Gosti za istim stolom mogu podijeliti račun među sobom.' },
        { title: 'Plati za stolom', text: 'Gotovinom ili na vašem terminalu za kartice, koji donese konobar. Konobar zabilježi način plaćanja, za obračun na kraju dana.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Plaćanje karticom na telefonu gosta nije uključeno; gosti plaćaju za stolom, gotovinom ili na vašem terminalu.',
        'Vrijeme koje gost vidi je procjena; tirumi još ne računa stvarno vrijeme pripreme u kuhinji, pa to nije obećanje.',
        'Nema narudžbi za dostavu ni za ponijeti: tirumi je za goste za vašim stolovima.',
        'S telefona koji tri sata miruje više se ne može naručiti za taj sto, pa stari link ne može poslati narudžbu za tuđi sto.',
      ],
      faqTitle: 'Pitanja o naručivanju',
      faq: [
        { q: 'Primaju li konobari i dalje narudžbe?', a: 'Da, kad god gost tako želi. tirumi je drugi način naručivanja, ne zamjena za konobara.' },
        { q: 'Može li gost platiti karticom preko telefona?', a: 'Danas ne. Gost zatraži račun s telefona i plati za stolom, gotovinom ili na vašem terminalu za kartice.' },
        { q: 'Šta ako gost pogriješi u narudžbi?', a: 'Uklonjeno jelo se može vratiti u korpu, a osoblje može otkazati narudžbu uz zabilježen razlog.' },
        { q: 'Mogu li zaustaviti narudžbe kad je kuhinja pretrpana?', a: 'Da. Isključite naručivanje i meni ostaje vidljiv, uz kratko objašnjenje. Sistemu možete javiti i da kuhinja kasni.' },
        { q: 'Mogu li gosti za istim stolom podijeliti račun?', a: 'Da, s telefona, među sobom.' },
      ],
      related: ['kitchen', 'waiter', 'digital-menu'],
    },

    kitchen: {
      meta: {
        title: 'Ekran za kuhinju i šank u restoranu | tirumi',
        description:
          'Narudžbe se pojave na ekranu u kuhinji i na šanku čim su poslane: sto, vrijeme čekanja, alergeni i napomene. Mrežni štampač narudžbi nije obavezan.',
      },
      name: 'Ekran za kuhinju i šank',
      cardLine: 'Narudžbe na pravom ekranu, s alergenima',
      eyebrow: 'Ekran za kuhinju i šank',
      h1: 'Svaka narudžba na pravom ekranu čim je poslana',
      lede: 'Nove narudžbe, one u pripremi i gotove, sa stolom, vremenom čekanja, alergenima i napomenama. Kuhinja vidi hranu, šank pića, a kombinacija se sama podijeli između njih.',
      shot: {
        screen: 'kitchen-01-board',
        alt: 'Ekran u kuhinji s kolonama za nove narudžbe, one u pripremi i gotove; narudžbe koje kasne označene su crveno.',
        caption: 'Ekran u kuhinji: nove, u pripremi, gotove',
      },
      feature: {
        kind: 'anatomy',
        h2: 'Šta kuhar vidi na jednoj narudžbi',
        intro: 'Sve što treba za kuhanje i serviranje, a da niko ne mora ići i pitati.',
        shot: { screen: 'kitchen-01-ticket', alt: 'Jedna narudžba na ekranu u kuhinji za sto 11: bašta, narudžba 052, crvena oznaka kašnjenja od 17 minuta, jela s upozorenjima o alergenima i dugmad „Ready“.', caption: 'Jedna narudžba na ekranu u kuhinji' },
        notes: [
          { title: 'Sto, dio sale i broj narudžbe', text: 'Sto 11 u bašti, narudžba #052, i konobar kojem pripada.' },
          { title: 'Vrijeme, crveno kad kasni', text: 'Koliko se narudžba već sprema. Kad kasni, pocrveni.' },
          { title: 'Alergeni uz svaku stavku', text: 'Svako jelo nosi svoje alergene, pa niko ne mora pamtiti.' },
          { title: 'Jedan dodir po jelu', text: 'Jela se označavaju kao spremna jedno po jedno, ili cijela narudžba odjednom.' },
        ],
      },
      pointsTitle: 'Šta kuhinja dobija',
      points: [
        { title: 'Narudžbe uživo', text: 'Na svakoj su sto, koliko već čeka, alergeni i napomena gosta. Pozivi i zahtjevi za račun stoje na vrhu.' },
        { title: 'Kuhinja i šank odvojeno', text: 'Kuhinja i šank vide samo svoje stavke. Kombinacija burgera i pića se sama podijeli: burger u kuhinju, piće na šank.' },
        { title: 'Zbirni pregled', text: 'Koliko kojeg jela trenutno čeka, kuha se i spremno je (na ekranu „All day“).' },
        { title: 'Označi i poništi', text: 'Kuhari označavaju jela kao spremna; pogrešan dodir se poništava u roku koji odredite (standardno 90 sekundi).' },
        { title: 'Historija i ponovno štampanje', text: 'Šta je danas posluženo, uz mogućnost da se narudžba ponovo odštampa.' },
        { title: 'Zna se kad ekran izgubi vezu', text: 'Ekran pokazuje je li povezan („Live“, „Reconnecting“, „Offline“) i zvoni kad stigne nova narudžba.' },
      ],
      second: {
        h2: 'Šank vidi samo pića',
        text: 'Isti ekran, filtriran po radnom mjestu. Možete javiti sistemu da kuhinja kasni, a narudžbe izvan radnog vremena čekaju da ih konobar potvrdi.',
        shot: {
          screen: 'kitchen-03-bar',
          alt: 'Ekran na šanku sa samo pićima za svaki sto.',
          caption: 'Isti ekran, kako ga vidi šank',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Ekran radi na bilo kojem tabletu ili ekranu s web preglednikom.',
        'Za štampane narudžbe treba mrežni štampač (Epson Server Direct Print ili Star CloudPRNT, 80 ili 58 mm), koji se kupuje posebno; odgovarajući modeli su u oktobru 2026. koštali otprilike 500 do 700 KM.',
        'Bez mrežnog štampača može se štampati s tableta preko Bluetooth ili USB štampača, ali tablet mora biti upaljen, s otvorenim ekranom za kuhinju.',
        'Svaka narudžba se prije štampanja zaključa, pa se nikad ne odštampa dvaput; ali ugašen štampač ili onaj bez papira ipak neće ništa odštampati, pa je ekran i dalje glavni.',
      ],
      faqTitle: 'Pitanja o ekranu za kuhinju',
      faq: [
        { q: 'Kakav ekran mi treba?', a: 'Bilo koji tablet ili ekran s web preglednikom. Ništa se ne instalira.' },
        { q: 'Treba li mi štampač?', a: 'Ne. Ekran radi i sam. Ako želite narudžbe na papiru, dodajte mrežni štampač Epson ili Star.' },
        { q: 'Ima li šank svoj ekran?', a: 'Ima. Svako mjesto vidi samo svoje stavke, a kombinacija se podijeli između kuhinje i šanka.' },
        { q: 'Šta ako nestane interneta?', a: 'Ekran pokaže da se ponovo povezuje ili da je bez veze, pa osoblje zna da treba provjeriti; ponovo se pokušava povezati svakih 15 sekundi.' },
        { q: 'Vide li se alergeni na narudžbi?', a: 'Da. Alergeni i napomena gosta su na svakoj narudžbi.' },
      ],
      related: ['waiter', 'ordering', 'till'],
    },

    waiter: {
      meta: {
        title: 'Aplikacija za konobare i ekran sale | tirumi',
        description:
          'Telefon konobara pokazuje hranu za iznijeti, stolove koji zovu i račune za donijeti. Ekran sale pokazuje sve stolove odjednom. Raspored po smjenama.',
      },
      name: 'Aplikacija za konobare i ekran sale',
      cardLine: 'Šta je kojem konobaru na redu, svi stolovi odjednom',
      eyebrow: 'Aplikacija za konobare i ekran sale',
      h1: 'Znate koji sto vas treba prije nego što vam mahne',
      lede: 'Telefon svakog konobara pokazuje šta je na redu: hranu za iznijeti, sto koji zove, račun za donijeti i koliko koji sto duguje. Ekran sale pokazuje cijelu salu.',
      shot: {
        screen: 'waiter-01-attention',
        alt: 'Telefon konobara s iznosima koje stolovi duguju, narudžbama u kuhinji i karticama stolova koji traže pažnju.',
        caption: 'Telefon konobara: šta je na redu',
      },
      feature: {
        kind: 'anatomy',
        h2: 'Cijela sala, u bojama',
        intro: 'Ekran sale pokazuje stanje svakog stola, pa ko god je slobodan vidi šta treba uraditi.',
        shot: { screen: 'floor-02-crop', alt: 'Kartice stolova na ekranu sale: sto 1 traži račun, sto 4 zove konobara, za sto 3 je hrana spremna, tri stola su zauzeta i imaju narudžbe u kuhinji.', caption: 'Ekran sale' },
        notes: [
          { title: 'Traži račun', text: 'Gost je zatražio račun s telefona („Wants bill“).' },
          { title: 'Zove konobara', text: 'Gost je pozvao konobara; vidi se i prije koliko vremena („Calling“).' },
          { title: 'Hrana spremna', text: 'Tanjiri za ovaj sto čekaju na izdavanju („Food up“).' },
          { title: 'Zauzet', text: 'Gosti sjede; vidi se šta je još u kuhinji i ko ih uslužuje („Seated“).' },
        ],
      },
      pointsTitle: 'Šta konobari dobijaju',
      points: [
        { title: 'Šta je na redu', text: 'Spremni tanjiri, pozivi i zahtjevi za račun, od najstarijeg; uz dugme „I’m going“, da dva konobara ne krenu do istog stola.' },
        { title: 'Moji stolovi', text: 'Šta je koji sto naručio i koliko duguje. Konobar upiše je li plaćeno gotovinom ili na terminalu.' },
        { title: 'Ekran sale', text: 'Ekran na izdavanju pokazuje sve stolove: slobodan, zauzet, hrana spremna, zove, traži račun. Konobar potvrđuje imenom i PIN-om.' },
        { title: 'Rejoni po smjeni', text: 'Menadžer za večeras rasporedi konobare na terasu, unutra ili u baštu, pa obavijest stigne pravoj osobi.' },
        { title: 'Brza prijava', text: 'Nalog za konobara napravite za manje od minute; kartica za prijavu jednom pokaže adresu, korisničko ime, lozinku i PIN.' },
        { title: 'Kao aplikacija', text: 'Ekran za konobara se doda na početni ekran telefona.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Obavijesti na zaključanom telefonu se podešavaju za svaki lokal, a svaki konobar ih mora dozvoliti na svom telefonu.',
        'Rejoni se postavljaju za svaku smjenu; ako niko nije raspoređen, uz sto piše „No waiter yet“.',
        'Terminal za kartice nije povezan: konobar upiše način plaćanja, a dnevni izvještaj ga usklađuje.',
      ],
      faqTitle: 'Pitanja o aplikaciji za konobare',
      faq: [
        { q: 'Moraju li konobari išta instalirati?', a: 'Ne. Ekran za konobara radi u pregledniku na telefonu i može se dodati na početni ekran kao aplikacija.' },
        { q: 'Hoće li konobar dobiti obavijest kad je telefon zaključan?', a: 'Može, ali to se mora podesiti za vaš lokal, a svaki konobar mora dozvoliti obavijesti na svom telefonu. To radimo zajedno s vama pri uvođenju.' },
        { q: 'Mogu li dva konobara imati isti rejon?', a: 'Mogu. Menadžer raspoređuje konobare po rejonima za svaku smjenu.' },
        { q: 'Kako se konobari prijavljuju?', a: 'Korisničkim imenom i lozinkom s kartice koju napravi vlasnik; na ekranu sale svaki konobar koristi svoje ime i PIN.' },
      ],
      related: ['kitchen', 'ordering', 'analytics'],
    },

    analytics: {
      meta: {
        title: 'Analitika i dnevni izvještaj za ugostitelje | tirumi',
        description:
          'Pregled za vlasnika, zašto se promet promijenio u odnosu na prošlu sedmicu, dnevni izvještaj, jela koja gosti gledaju a ne naruče, rezultati konobara.',
      },
      name: 'Pregled i analitika za vlasnika',
      cardLine: 'Šta se prodalo, šta se samo gledalo, šta promijeniti',
      eyebrow: 'Pregled i analitika za vlasnika',
      h1: 'Šta se prodalo, šta su gosti samo gledali i šta promijeniti',
      lede: 'Pregled pokazuje današnji promet, otvorene stolove i pozive, i tri najkorisnije stvari koje sad možete uraditi. Analitika objašnjava zašto se promet promijenio u odnosu na prošlu sedmicu.',
      shot: {
        screen: 'admin-01-dashboard',
        alt: 'Pregled za vlasnika: današnji promet, broj narudžbi, prosječna narudžba, zauzeti stolovi, zahtjevi za račun i tri stvari koje treba uraditi.',
        caption: 'Pregled za vlasnika',
      },
      feature: {
        kind: 'gallery',
        h2: 'Odgovori, a ne samo brojevi',
        intro: 'Svaki ekran kaže šta se promijenilo i zašto, običnim rečenicama.',
        items: [
          {
            title: 'Zašto se promet promijenio',
            text: 'U odnosu na prošlu sedmicu, rastavljeno na broj stolova, potrošnju po stolu i broj gostiju.',
            shot: { screen: 'admin-02-why', alt: 'Naslov analitike: neto promet 18% veći nego prošle sedmice, zbog 12% više stolova i 5% veće potrošnje po stolu.', caption: 'Analitika' },
          },
          {
            title: 'Šta se isplati uraditi',
            text: 'Konkretni zadaci, uz to koliko vrijede u KM sedmično, i kako stoji meni.',
            shot: { screen: 'admin-04-tiles', alt: 'Pločice analize menija: šta se isplati uraditi sedmično, koliko donose preporuke, struktura menija i koliko jela ima tačnu maržu.', caption: 'Analiza menija' },
          },
        ],
      },
      pointsTitle: 'Šta vlasnik vidi',
      points: [
        { title: 'Zašto se promet promijenio', text: 'U odnosu na prošlu sedmicu, po broju stolova, potrošnji po stolu i broju gostiju; po dobu dana, danu i kategoriji.' },
        { title: 'Dnevni izvještaj', text: 'Promet po načinu plaćanja, šta je još neplaćeno i zatvaranje dana prema stanju u kasi i na terminalu.' },
        { title: 'Gledano, a nenaručeno', text: 'Jela koja gosti otvore, a ne naruče, u KM sedmično, uz prijedlog: nova slika, bolji opis ili provjera cijene.' },
        { title: 'Koliko donose preporuke', text: 'Koliko puta je koja preporuka prikazana, prihvaćena i plaćena, u poređenju sa stolovima koji je nisu vidjeli.' },
        { title: 'Rezultati konobara', text: 'Stolovi, promet, brzina i ocjene gostiju za svakog konobara.' },
        { title: 'Evidencija i nalozi', text: 'Ko je šta otkazao, vratio, ponovo odštampao ili promijenio, i kada. Vlasnik jednim nalogom vidi više lokala.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije povezan s kasom, pa se svi brojevi odnose na narudžbe poslane kroz tirumi, a ne na prodaju otkucanu samo na kasi.',
        'Marže i podjela jela po uspješnosti su procjena dok za svako jelo ne unesete cijenu namirnica.',
        'Prognoza pripreme postaje korisna tek nakon nekoliko sedmica prodaje.',
        '„Koliko je aplikacija zaradila“ je gornja granica dok ne uključite kontrolnu grupu stolova; s manje od 100 narudžbi na svakoj strani piše da rezultat nije pouzdan.',
      ],
      faqTitle: 'Pitanja o analitici',
      faq: [
        { q: 'Je li uključena i prodaja s kase?', a: 'Nije. tirumi još nije povezan s kasama, pa izvještaji obuhvataju narudžbe poslane kroz tirumi.' },
        { q: 'Mogu li vidjeti dva lokala zajedno?', a: 'Možete. Vlasnik jednim nalogom vidi sve lokale jedan pored drugog, a osoblje svakog lokala vidi samo svoj.' },
        { q: 'Mogu li zatvoriti dan u tirumiju?', a: 'Možete. Dnevni izvještaj uporedi ono što je osoblje upisalo sa stanjem u kasi i na terminalu.' },
        { q: 'Ko smije mijenjati stvari, i bilježi li se to?', a: 'Vlasnik postavlja menadžere, a svako otkazivanje, povrat, ponovno štampanje i izmjena upisuju se u evidenciju koja se ne može mijenjati.' },
      ],
      related: ['waiter', 'till', 'digital-menu'],
    },

    reservations: {
      meta: {
        title: 'Online rezervacije stolova za restorane | tirumi',
        description:
          'Gosti traže sto preko interneta; vi potvrdite, odbijete ili predložite drugi termin. Gost odgovor vidi na svojoj stranici, i na WhatsAppu ako ga podesite.',
      },
      name: 'Rezervacije',
      cardLine: 'Zahtjevi za sto koje vi potvrdite ili odbijete',
      eyebrow: 'Rezervacije',
      h1: 'Na zahtjev za sto odgovorite za nekoliko sekundi',
      lede: 'Gost izabere dan, sat i broj osoba i ostavi ime i broj telefona. Vi potvrdite, odbijete ili predložite drugi termin. Dok neko ne odgovori, to je samo zahtjev.',
      shot: {
        screen: 'guest-16-reserve',
        alt: 'Stranica za rezervaciju na telefonu: izbor dana, sata i broja gostiju.',
        caption: 'Rezervacija stola: dan, sat, broj osoba',
      },
      feature: {
        kind: 'steps',
        h2: 'Zahtjev, odgovor, sto',
        intro: 'Ništa nije rezervisano dok neko iz vašeg lokala ne kaže da.',
        steps: [
          { title: 'Gost pita', text: 'Dan, sat i broj osoba, ime i broj telefona. Bez naloga.' },
          { title: 'Vi odgovorite', text: 'Potvrdite, odbijete ili predložite drugi termin, iz pregleda rezervacija.' },
          { title: 'Gost vidi odgovor', text: 'Za nekoliko sekundi, na svojoj stranici rezervacije, i na WhatsAppu ako ste ga podesili.' },
          { title: 'Planovi se mijenjaju', text: 'Gost rezervaciju može dodati u kalendar i otkazati do dogovorenog vremena.' },
        ],
      },
      pointsTitle: 'Kako radi',
      points: [
        { title: 'Vaša pravila', text: 'Prvi i zadnji termin, najveća grupa i koliko unaprijed se mora rezervisati.' },
        { title: 'Vi odlučujete', text: 'Zahtjevi čekaju u pregledu rezervacija: potvrdite, odbijete ili predložite drugi termin.' },
        { title: 'Gostova stranica', text: 'Gost vaš odgovor vidi na svojoj stranici rezervacije, može ga dodati u kalendar i otkazati do termina.' },
        { title: 'Javite gostu s telefona', text: 'Jedan dodir otvara WhatsApp, Viber ili SMS na vašem telefonu; besplatno i bez podešavanja.' },
        { title: 'Automatske WhatsApp poruke', text: '„Primljeno“, „potvrđeno“, „odbijeno“ i „otkazano“, na jeziku gosta, s vašeg WhatsApp Business broja.' },
      ],
      second: {
        h2: 'Pregled rezervacija',
        text: 'Zahtjevi koji čekaju odgovor i večerašnje rezervacije, na jednom spisku.',
        shot: {
          screen: 'admin-12-reservations',
          alt: 'Pregled rezervacija sa zahtjevima koji čekaju odgovor, svaki s dugmadi Confirm i Decline.',
          caption: 'Pregled rezervacija',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Za automatske WhatsApp poruke treba Meta poslovni nalog, vaš WhatsApp broj i kartica za Metine naknade po poruci.',
        'Gosti bez WhatsAppa ne dobiju automatsku poruku, ali odgovor uvijek vide na svojoj stranici rezervacije.',
        'Rezervacija je zahtjev dok na nju ne odgovorite; tirumi sam ništa ne potvrđuje.',
      ],
      faqTitle: 'Pitanja o rezervacijama',
      faq: [
        { q: 'Treba li gostu nalog?', a: 'Ne. Dovoljni su ime i broj telefona.' },
        { q: 'Potvrđuje li tirumi rezervacije sam?', a: 'Ne. Neko iz vašeg lokala potvrdi, odbije ili predloži drugi termin.' },
        { q: 'Kako gost sazna odgovor?', a: 'Na svojoj stranici rezervacije, koja se osvježi za nekoliko sekundi, i na WhatsAppu ako ste ga podesili ili ako dodirnete „Javi gostu“.' },
        { q: 'Mogu li isključiti rezervacije?', a: 'Možete, kad god hoćete, u postavkama usluge.' },
      ],
      related: ['website', 'analytics', 'digital-menu'],
    },

    website: {
      meta: {
        title: 'Web stranica restorana sa stranicom za svako jelo | tirumi',
        description:
          'Vaš meni postaje brza web stranica na vašoj domeni: posebna stranica za svako jelo na tri jezika, s podacima koje čitaju pretraživači i AI asistenti.',
      },
      name: 'Web stranica i pretraga',
      cardLine: 'Vaša stranica, s posebnom stranicom za svako jelo',
      eyebrow: 'Web stranica i pretraga',
      h1: 'Vaš meni kao web stranica koju čitaju i ljudi i pretraživači',
      lede: 'tirumi objavi vašu početnu stranicu, meni, svaku kategoriju, svako jelo i stranicu za rezervacije kao pravi HTML na vašoj domeni, na tri jezika.',
      shot: {
        screen: 'guest-05-dish-detail',
        alt: 'Stranica jela na telefonu: veliko polje za sliku, opis, alergeni, porcija i cijena.',
        caption: 'Svako jelo ima svoju stranicu i adresu',
      },
      feature: {
        kind: 'pages',
        h2: 'Šta se objavi iz vašeg menija',
        intro: 'Svaka stranica je pravi HTML na svojoj adresi, na bosanskom, engleskom i arapskom.',
        items: [
          { title: 'Početna stranica', text: 'Ko ste, gdje ste i kako se rezerviše.' },
          { title: 'Meni', text: 'Svaka kategorija na svojoj stranici.' },
          { title: 'Svako jelo', text: 'Posebna stranica za svako jelo, sa slikom, alergenima i cijenom.' },
          { title: 'Rezervacije', text: 'Kad su rezervacije uključene.' },
          { title: 'Za pretraživače', text: 'Mapa stranice, strukturirani podaci i datoteka llms.txt.' },
        ],
        note: 'Sve se napravi unaprijed, iz istog menija iz kojeg gosti naručuju.',
      },
      pointsTitle: 'Šta dobijate',
      points: [
        { title: 'Stranica za svako jelo', text: 'Svako jelo ima svoju adresu koju možete podijeliti, na bosanskom, engleskom i arapskom.' },
        { title: 'Vaša domena', text: 'Stranica je na domeni vašeg lokala, ne na našoj.' },
        { title: 'Čitljivo mašinama', text: 'Strukturirani podaci o restoranu, meniju, čestim pitanjima i rezervacijama, uz mapu stranice.' },
        { title: 'Spremno za AI asistente', text: 'Običan HTML i datoteka llms.txt, pa i asistenti koji ne pokreću JavaScript mogu pročitati meni.' },
        { title: 'Brzo na telefonu', text: 'Stranice su napravljene unaprijed, pa se brzo otvaraju i na mobilnoj mreži.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Treba vam vlastita domena na kojoj će stranica biti.',
        'Kad uključite ili isključite rezervacije ili način rada „samo meni“, objavljena stranica se promijeni tek kad se ponovo izgradi; to podešavamo za svaki lokal posebno.',
        'Nijedna stranica ne može obećati mjesto na Googleu. Novu domenu pretraživači otkrivaju mjesecima.',
      ],
      faqTitle: 'Pitanja o web stranici',
      faq: [
        { q: 'Treba li mi posebna web stranica?', a: 'Ne. tirumi je napravi iz vašeg menija. Ako već imate stranicu, s nje stavite link na meni.' },
        { q: 'Hoću li biti prvi na Googleu?', a: 'To niko ne može obećati. tirumi pretraživačima i AI asistentima daje čiste, čitljive stranice; mjesto u pretrazi traži vrijeme i zavisi od mnogo čega.' },
        { q: 'Radi li s mojom domenom?', a: 'Radi. Stranica je na domeni vašeg lokala.' },
      ],
      related: ['digital-menu', 'languages', 'reservations'],
    },

    till: {
      meta: {
        title: 'Radi uz vašu kasu i fiskalni uređaj | tirumi',
        description:
          'tirumi radi uz vašu kasu i certificirani fiskalni uređaj i ne izdaje fiskalne račune. Šta bilježi, šta kaže zakon i šta je u planu.',
      },
      name: 'Kasa i fiskalni uređaj',
      cardLine: 'Uz vašu kasu, pošteno objašnjeno',
      eyebrow: 'Kasa i fiskalni uređaj',
      h1: 'Kasa i fiskalni uređaj ostaju. tirumi radi uz njih.',
      lede: 'tirumi prima narudžbe i šalje ih u kuhinju, na šank i konobarima. Nije kasa ni fiskalni uređaj: svaka prodaja i dalje ide preko vašeg certificiranog fiskalnog uređaja, kako zakon traži.',
      shot: {
        screen: 'admin-11-cash',
        alt: 'Dvije narudžbe na spisku narudžbi. Na svakoj su sto, iznos, gotovina ili terminal i dugme „Mark fiscalized“ za osoblje.',
        caption: 'Narudžbe: osoblje upiše gotovinu ili terminal, pa pritisne „Mark fiscalized“ kad je prodaja otkucana',
      },
      feature: {
        kind: 'flow',
        h2: 'Ko šta radi u jednoj prodaji',
        intro: 'tirumi vodi narudžbu. Prodaju vodi vaša kasa i fiskalni uređaj, kako zakon traži.',
        laneTirumi: 'tirumi',
        laneYours: 'Vaša kasa i fiskalni uređaj',
        steps: [
          { who: 'tirumi', title: 'Gost naruči', text: 'S telefona, za stolom.' },
          { who: 'tirumi', title: 'Kuhinja, šank i konobar je vide', text: 'Na svojim ekranima, čim je poslana.' },
          { who: 'yours', title: 'Prodaja se otkuca', text: 'Osoblje je otkuca na kasi; fiskalni uređaj odštampa račun.' },
          { who: 'tirumi', title: 'Označeno kao otkucano', text: 'Osoblje označi narudžbu; dnevni izvještaj pokaže šta još fali.' },
        ],
        planned: 'U planu, još nije napravljeno: automatsko slanje plaćenih narudžbi na vaš fiskalni uređaj.',
        shot: { screen: 'admin-03-flag', alt: 'Dnevni izvještaj s upozorenjem: 12 narudžbi još nije označeno kao fiskalizirano; otkucajte ih na kasi, pa ih označite pod „Orders“.', caption: 'Dnevni izvještaj upozori na narudžbe koje još nisu označene' },
      },
      pointsTitle: 'Šta tirumi radi danas',
      points: [
        { title: 'Ne izdaje račune', text: 'tirumi ne izdaje fiskalne račune i ne smije se inspektoru pokazivati kao fiskalni sistem.' },
        { title: 'Bilježi da je otkucano', text: 'Osoblje svaku narudžbu označi kao fiskaliziranu i može upisati broj računa s fiskalnog uređaja.' },
        { title: 'Pokaže šta fali', text: 'Dnevni izvještaj pokaže koliko narudžbi još nije označeno kao otkucano na fiskalnom uređaju.' },
        { title: 'Bilježi terminal', text: 'Konobar označi „terminal“ ili „gotovina“, pa se zbir s terminala može uskladiti s narudžbama.' },
      ],
      sections: [
        {
          h2: 'Na čemu radimo',
          paras: [
            'U planu, još nije napravljeno: slanje plaćenih narudžbi direktno na postojeći certificirani fiskalni uređaj i vraćanje broja računa u tirumi, počevši od uređaja čiji proizvođači objavljuju uputstva za povezivanje. Po novom zakonu u FBiH planiramo se povezati s odobrenim fiskalnim sistemom, a ne postati jedan od njih.',
            'Kad to bude radilo u pravom lokalu, napisat ćemo ovdje. Ne prije.',
          ],
        },
        {
          h2: 'Šta kaže zakon (Federacija BiH)',
          paras: [
            'Danas važi Zakon o fiskalnim sistemima (Službene novine FBiH 81/09): svaka prodaja, bez obzira na način plaćanja, ide preko certificiranog fiskalnog uređaja, a gost dobija odštampan fiskalni račun i kad ga ne traži.',
            'Novi Zakon o fiskalizaciji transakcija u FBiH (Službene novine FBiH 9/26, objavljen 4. februara 2026.) mora se početi primjenjivati najkasnije od augusta 2027. Prema pisanju medija, podzakonski akti u septembru 2026. još nisu bili doneseni. Po tom zakonu softver koji izdaje račune mora imati odobrenog i registrovanog dobavljača. Zakon može tražiti i da lokal prijavi druge sisteme koji razmjenjuju podatke s njegovim fiskalnim softverom; detalje tek trebaju urediti podzakonski akti.',
            'Republika Srpska i Brčko distrikt imaju svoje propise, koje ova stranica ne obrađuje. Ovo je sažetak, a ne pravni savjet; provjereno 29. novembra 2026.',
          ],
        },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije fiskalni uređaj i ne izdaje fiskalne račune.',
        'Danas nema veze s kasom (POS); osoblje prodaju otkuca na kasi kao i do sada.',
        'Terminal za kartice nije povezan; plaćanja na njemu se upisuju ručno.',
        'Povrat novca u tirumiju je samo zabilješka; sam povrat ide preko terminala ili kase.',
      ],
      faqTitle: 'Pitanja o kasi i fiskalizaciji',
      faq: [
        { q: 'Izdaje li tirumi fiskalne račune?', a: 'Ne. Izdaje ih vaš certificirani fiskalni uređaj. tirumi samo čuva broj računa koji osoblje upiše.' },
        { q: 'Moram li mijenjati kasu?', a: 'Ne. tirumi radi uz kasu i fiskalni uređaj koje već imate.' },
        { q: 'Hoće li se narudžbe same pojaviti na kasi?', a: 'Danas ne. Direktna veza s fiskalnim uređajima je u planu; do tada osoblje prodaju otkuca na kasi kao i do sada.' },
        { q: 'Odnosi li se novi fiskalni zakon na tirumi?', a: 'Novi zakon u FBiH uređuje softver koji izdaje račune, a tirumi račune ne izdaje. Zakon može tražiti i da vaš lokal prijavi sisteme koji razmjenjuju podatke s njegovim fiskalnim softverom; detalje tek trebaju urediti podzakonski akti. Za svoj lokal pitajte knjigovođu.' },
      ],
      related: ['analytics', 'waiter', 'kitchen'],
    },
  },

  demo: {
    meta: {
      title: 'Kako tirumi radi: demo restoran | tirumi',
      description:
        'Casa Demo je izmišljeni restoran u kojem radi cijeli sistem: telefon gosta, ekran u kuhinji, telefon konobara i pregled za vlasnika. Zakažite demo.',
    },
    name: 'Demo',
    eyebrow: 'Demo',
    h1: 'Cijeli sistem, od telefona gosta do vašeg pregleda',
    lede: 'Casa Demo je izmišljeni restoran s izmišljenim podacima, u kojem radi cijeli sistem. Narudžba poslana s telefona gosta trenutak kasnije stoji na ekranu u kuhinji.',
    pairs: [
      {
        caption: 'Telefon gosta i ekran u kuhinji',
        a: { screen: 'guest-11-order-tracking', alt: 'Telefon gosta s računom stola i tokom narudžbe.', caption: 'Gost' },
        b: { screen: 'kitchen-01-board', alt: 'Ekran u kuhinji s novim narudžbama, onima u pripremi i gotovim.', caption: 'Kuhinja' },
      },
      {
        caption: 'Telefon konobara i pregled za vlasnika',
        a: { screen: 'waiter-01-attention', alt: 'Telefon konobara sa stolovima koji traže pažnju.', caption: 'Konobar' },
        b: { screen: 'admin-01-dashboard', alt: 'Pregled za vlasnika: današnji promet, narudžbe, stolovi i šta uraditi sljedeće.', caption: 'Vlasnik' },
      },
    ],
    tryTitle: 'Šta demo pokazuje',
    tryList: [
      'Skenirate kod na stolu i naručite kao gost, s napomenom za kuhinju',
      'Narudžba stigne na ekran u kuhinji i na šanku, gdje je označite kao spremnu',
      'Pozovete konobara i zatražite račun, i to vidite na telefonu konobara',
      'Otvorite pregled za vlasnika, dnevni izvještaj i analizu menija',
      'Prebacite meni na bosanski ili arapski',
    ],
    howTitle: 'Kako ga vidjeti',
    howParas: [
      'Zakažite demo: pokazat ćemo vam cijeli sistem, na vašem i na našem telefonu, za otprilike 20 minuta, na video pozivu ili uživo u Sarajevu.',
      'Demo radi u pregledniku s izmišljenim podacima; ništa što u njemu uradite ne stiže u pravu kuhinju.',
    ],
    cta: 'Zakažite demo',
  },

  contact: {
    meta: {
      title: 'Zakažite demo tirumija za svoj kafić ili restoran',
      description:
        'Recite nam nešto o svom lokalu i za otprilike 20 minuta pokazat ćemo vam cijeli sistem: naručivanje, ekran u kuhinji, obavijesti konobarima i pregled.',
    },
    name: 'Zakažite demo',
    eyebrow: 'Kontakt',
    h1: 'Zakažite demo',
    lede: 'Recite nam ukratko o svom lokalu. Javit ćemo se u roku od jednog radnog dana i pokazati vam cijeli sistem, na vašem i na našem telefonu, za otprilike 20 minuta: na video pozivu ili uživo u Sarajevu.',
    form: {
      name: 'Ime i prezime',
      venue: 'Naziv lokala',
      city: 'Grad',
      email: 'E-mail',
      phone: 'Telefon',
      phoneHint: 'Nije obavezno. Zovemo samo ako to tražite.',
      venueType: 'Vrsta lokala',
      venueTypes: [
        { value: 'cafe-bar', label: 'Kafić ili bar' },
        { value: 'restaurant', label: 'Restoran' },
        { value: 'hotel', label: 'Hotelski restoran ili bar' },
        { value: 'beach-bar', label: 'Bar na plaži ili terasi' },
        { value: 'other', label: 'Nešto drugo' },
      ],
      message: 'Šta biste željeli vidjeti?',
      messageHint: 'Nije obavezno. Na primjer: broj stolova, koju kasu imate, na kojim jezicima govore vaši gosti.',
      heard: 'Kako ste čuli za nas?',
      heardOptions: [
        { value: 'google', label: 'Google ili drugi pretraživač' },
        { value: 'ai-assistant', label: 'ChatGPT ili drugi AI asistent' },
        { value: 'social', label: 'Facebook ili Instagram' },
        { value: 'linkedin', label: 'LinkedIn' },
        { value: 'recommendation', label: 'Preporuka' },
        { value: 'saw-it', label: 'Vidio/vidjela sam u nekom lokalu' },
        { value: 'other', label: 'Drugo' },
      ],
      choose: 'Izaberite',
      consent: 'Ove podatke koristimo samo da vam odgovorimo i dogovorimo demo. Pogledajte obavijest o privatnosti.',
      submit: 'Pošaljite',
      required: 'obavezno',
    },
    direct: {
      title: 'Radije biste razgovarali direktno?',
      text: 'Pišite Kerimu iz tima tirumi ili ga nazovite.',
      emailLabel: 'E-mail',
      phoneLabel: 'Telefon',
    },
    next: {
      title: 'Šta slijedi',
      steps: [
        'Javimo se u roku od jednog radnog dana da dogovorimo termin.',
        'Pokažemo cijeli sistem i odgovorimo na pitanja o vašem lokalu, kasi i gostima.',
        'Ako vam odgovara, zajedno planiramo uvođenje: meni, stolovi, QR kodovi, ekrani.',
      ],
    },
  },

  about: {
    meta: {
      title: 'O tirumiju: napravljeno u Sarajevu za lokale u regiji',
      description:
        'tirumi pravi Horalix u Sarajevu, za kafiće i restorane u Bosni i Hercegovini i regiji. Ko smo, kako radimo i odakle ime.',
    },
    name: 'O nama',
    h1: 'Napravljeno u Sarajevu, po mjeri naših lokala',
    lede: 'tirumi je QR naručivanje, ekrani za kuhinju, obavijesti za konobare i pregled za vlasnika u jednom sistemu, napravljen za kafiće i restorane u Bosni i Hercegovini i regiji.',
    sections: [
      {
        h2: 'Odakle ime',
        paras: [
          '„ti“ si ti, gost. „mi“ smo mi, lokal. tirumi je između: gost kaže šta želi, a lokal to odmah čuje.',
        ],
      },
      {
        h2: 'Ko ga pravi',
        paras: [
          'tirumi u Sarajevu prave Kerim i tim Horalixa. Naručivanje sa stola svakodnevno se koristi u jednom pilot-kafiću u Sarajevu.',
        ],
      },
      {
        h2: 'Kako radimo',
        paras: [
          'Navodimo samo ono što proizvod danas radi. Gdje treba nešto kupiti ili podesiti s vaše strane, to kažemo; ono što je tek u planu, zovemo planom.',
          'Ne izmišljamo kupce, brojke ni recenzije. Ekrani proizvoda na ovoj stranici prikazuju Casa Demo, izmišljeni restoran s izmišljenim podacima.',
          'Kad pišemo o zakonima, čitamo službene tekstove i uz sve stavljamo datum. Naši sažeci nisu pravni savjet.',
        ],
      },
      {
        h2: 'Javite se',
        paras: ['tirumi je najlakše ocijeniti kad ga vidite u radu. Zakažite demo i pokazat ćemo vam ga.'],
      },
    ],
  },

  privacy: {
    meta: {
      title: 'Obavijest o privatnosti za web stranicu tirumi',
      description:
        'Šta web stranica tirumi prikuplja (samo ono što pošaljete u formi za demo), zašto, ko to obrađuje, koliko dugo čuvamo podatke i koja su vaša prava.',
    },
    name: 'Privatnost',
    h1: 'Obavijest o privatnosti',
    updated: 'Zadnja izmjena: 29. novembra 2026.',
    lede: 'Ova obavijest se odnosi na ovu web stranicu. Proizvod tirumi koji se koristi u lokalima ima svoju obavijest o privatnosti za goste.',
    sections: [
      {
        h2: 'Ko je odgovoran',
        paras: [
          'Za ovu web stranicu odgovoran je Horalix d.o.o. iz Sarajeva, naveden u impresumu. Kontakt: kerim@horalix.com.',
        ],
      },
      {
        h2: 'Šta prikupljamo',
        paras: [
          'Samo ono što upišete u formu „Zakažite demo“: ime, lokal, grad, e-mail, po želji broj telefona i poruku, vrstu lokala i kako ste čuli za nas.',
          'Stranica ne postavlja kolačiće i nema skripti za oglase ni praćenje. Web hosting zbog sigurnosti čuva uobičajene zapise servera (na primjer IP adresu i vrijeme zahtjeva).',
        ],
      },
      {
        h2: 'Zašto ih koristimo',
        paras: [
          'Da odgovorimo na vaš zahtjev i dogovorimo demo, kako ste i tražili. Vaše podatke ne prodajemo niti ih koristimo u druge marketinške svrhe.',
        ],
      },
      {
        h2: 'Ko ih obrađuje',
        paras: [
          'Formu obrađuje usluga za forme našeg web hostinga (Netlify), koja je prosljeđuje na naš e-mail. Vaši podaci se čuvaju tamo i u našem sandučetu.',
        ],
      },
      {
        h2: 'Koliko dugo ih čuvamo',
        paras: ['Najduže 24 mjeseca od posljednjeg kontakta, osim ako postanete korisnik ili ranije zatražite brisanje.'],
      },
      {
        h2: 'Vaša prava',
        paras: [
          'Možete tražiti uvid u svoje podatke, ispravku ili brisanje, ili se usprotiviti njihovoj upotrebi, pišući na kerim@horalix.com. U Bosni i Hercegovini možete se žaliti i Agenciji za zaštitu ličnih podataka (AZLP).',
        ],
      },
    ],
  },

  imprint: {
    meta: {
      title: 'Impresum: podaci o firmi | tirumi',
      description:
        'Ko objavljuje web stranicu tirumi: Horalix d.o.o., Sarajevo, Bosna i Hercegovina, i kako nas možete kontaktirati e-mailom i telefonom.',
    },
    name: 'Impresum',
    h1: 'Impresum',
    lede: 'Ovu web stranicu objavljuje Horalix d.o.o., Sarajevo.',
    fields: [
      { label: 'Proizvod', value: 'tirumi' },
      { label: 'Firma', value: 'Horalix d.o.o.' },
      { label: 'Mjesto', value: 'Sarajevo, Bosna i Hercegovina' },
      { label: 'Kontakt', value: 'Kerim, kerim@horalix.com, +387 62 340 020' },
    ],
    sections: [
      {
        h2: 'O sadržaju',
        paras: [
          'Ekrani proizvoda prikazuju Casa Demo, izmišljeni restoran s izmišljenim podacima. 3D scena sa stolom je generisana slika; njen QR kod se ne može skenirati.',
          'Sažeci propisa na ovoj stranici nisu pravni savjet.',
        ],
      },
    ],
  },

  thanks: {
    meta: {
      title: 'Hvala: vaš zahtjev za demo je stigao | tirumi',
      description: 'Vaš zahtjev za demo je stigao. Javit ćemo se u roku od jednog radnog dana da dogovorimo termin za dvadesetak minuta prikaza.',
    },
    name: 'Hvala',
    h1: 'Hvala, vaš zahtjev je stigao',
    text: 'Javit ćemo se u roku od jednog radnog dana da dogovorimo termin za demo. Ako je hitno, nazovite +387 62 340 020.',
    back: 'Nazad na početnu',
  },

  'website-check': toolBs,
};
