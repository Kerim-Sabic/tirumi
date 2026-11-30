import type { SiteCopy } from './types';
import { toolBs } from './tool-bs';

/**
 * Bosnian copy (ijekavica, Latin script, Sarajevo usage), written for owners and managers of
 * cafés and restaurants in BiH. Same facts and limits as en.ts; rules in docs/plans/website.md:
 * - never say or imply tirumi issues fiscal receipts or is "potpuno fiskaliziran";
 * - no "pay on your phone" claims (online card payment is not live);
 * - never "prvi", "jedini", "najbolji"; no invented customers, numbers, quotes or ratings;
 * - tell the limits (docs/services.md, "Limits a customer must be told").
 * Terms: dashboard = pregled; floor monitor = ekran sale; the venue's fiscal till = kasa (tirumi is
 * never called "kasa": its payments feature is "naplata"); card terminal = terminal
 * za kartice; sold out = rasprodano. FBiH usage: "porezni" (Porezna uprava FBiH).
 * Staff screens are in English, so their labels are quoted as they appear (e.g. „Mark rung up“).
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
        'Gosti skeniraju kod, naručuju, zovu konobara i traže račun. Kuhinja, šank i konobari dobiju svaki zahtjev na svoj ekran. Napravljeno u Sarajevu za lokale u regiji.',
    },
    hero: {
      chip: 'QR naručivanje za kafiće i restorane',
      h1: ['Svaki sto dobija ', 'meni', ' koji sluša.'],
      lede: 'Gost skenira kod, naruči, pozove konobara ili zatraži račun. Kuhinja, šank i konobari dobiju svaki zahtjev na svoj ekran, a da ga niko ne mora nositi.',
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
        'Sve navedeno ispod već postoji u proizvodu. Gdje s vaše strane treba nešto kupiti ili podesiti, to je i naznačeno. Ono što je označeno kao novo napravljeno je i radi u demu, ali još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      legendLive: 'Radi odmah',
      legendSetup: 'Novo, ili treba nešto s vaše strane',
      groups: [
        {
          title: 'Za goste',
          headline: 'Skeniraju, naruče, pozovu konobara, zatraže račun.',
          items: [
            { text: 'Meni se otvara preko QR koda na stolu, bez aplikacije i naloga', route: 'digital-menu' },
            { text: 'Slika, alergeni, oznake za ishranu, vrijeme pripreme i porcija, onako kako ih upišete za svako jelo', route: 'digital-menu' },
            { text: 'Pretraga cijelog menija; rasprodana jela ostaju vidljiva, s oznakom', route: 'digital-menu' },
            { text: 'Meni na bosanskom, engleskom i arapskom (zdesna nalijevo)', route: 'languages' },
            { text: 'Narudžba s telefona, s napomenom za kuhinju', route: 'ordering' },
            { text: 'Narudžba za ponijeti: termin za danas ili neki naredni dan, plaća se pri preuzimanju', route: 'pickup', note: 'novo' },
            { text: 'Dodaci uz jelo: mlijeko, veličina, „bez luka“', route: 'digital-menu', note: 'novo' },
            { text: 'Kartica s pečatima nakon narudžbe; gost vidi i briše svoje podatke', route: 'loyalty', note: 'novo' },
            { text: 'Praćenje narudžbe: primljena, u pripremi, spremna, poslužena', route: 'ordering' },
            { text: 'Poziv konobaru, traženje računa, dijeljenje računa', route: 'ordering' },
            { text: 'Rezervacija stola preko interneta, s odgovorom na posebnoj stranici', route: 'reservations' },
          ],
        },
        {
          title: 'Za kuhinju i šank',
          headline: 'Svaka narudžba na pravom ekranu, a da je niko ne nosi.',
          items: [
            { text: 'Ekran u kuhinji uživo: sto, vrijeme čekanja, alergeni i napomene', route: 'kitchen' },
            { text: 'Kuhinja i šank vide samo svoje stavke', route: 'kitchen' },
            { text: 'Zbirni pregled: koliko kojeg jela čeka, kuha se i spremno je', route: 'kitchen' },
            { text: 'Jela se označavaju kao spremna; pogrešan dodir se poništava u roku koji sami odredite', route: 'kitchen' },
            { text: 'Historija i ponovno štampanje; jasno se vidi kad ekran izgubi vezu', route: 'kitchen' },
            { text: 'Jelo rasprodano do kraja smjene, ili brojanje porcija; otvoreni meniji se osvježe sami', route: 'daily-menu', note: 'novo' },
            { text: 'Tiket koji se ne odštampa šalje se ponovo, prelazi na rezervni štampač ili otvara upozorenje', route: 'print-safety', note: 'novo' },
            { text: 'Štampanje narudžbi na mrežnom štampaču Epson ili Star', route: 'kitchen', note: 'štampač se kupuje posebno' },
          ],
        },
        {
          title: 'Za konobare i salu',
          headline: 'Znate koji sto vas treba prije nego što vam mahne.',
          items: [
            { text: 'Telefon konobara: hrana za iznijeti, stolovi koji zovu, računi za donijeti', route: 'waiter' },
            { text: 'Konobar upiše kako je sto platio: gotovinom ili na terminalu', route: 'waiter' },
            { text: 'Narudžbe na telefonu konobara; jedan račun i jedna korpa po stolu', route: 'waiter-ordering', note: 'novo' },
            { text: 'Naplata za stolom: cijeli račun ili podijeljen, gotovina ili terminal', route: 'waiter-ordering', note: 'novo' },
            { text: 'Spisak narudžbi za ponijeti na šanku: spremno, naplata, preuzeto', route: 'pickup', note: 'novo' },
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
            { text: 'Dnevni izvještaj i zatvaranje dana prema ladici s gotovinom i terminalu', route: 'analytics' },
            { text: 'Jela koja gosti otvore, a ne naruče', route: 'analytics' },
            { text: 'Koliko donose preporuke, u poređenju sa stolovima koji ih nisu vidjeli', route: 'analytics' },
            { text: 'Uređivanje menija na tri jezika; akcije i kombinacije', route: 'digital-menu' },
            { text: 'Vremena menija i dnevni meni s cijenom za taj dan, objavljen i na web stranici', route: 'daily-menu', note: 'novo' },
            { text: 'Normativi, primke, popis, otpis i trošak namirnica; CSV fajlovi za računovođu', route: 'stock', note: 'novo' },
            { text: 'Spisak gostiju, kartica s pečatima, kodovi za popust i kampanje', route: 'loyalty', note: 'novo' },
            { text: 'Naplata: dijeljenje, storno i popust uz razlog, smjene, presjek smjene (X) i dnevni zaključak (Z), nisu fiskalni', route: 'till-basics', note: 'novo' },
            { text: 'Rezultati konobara, nalozi za osoblje i evidencija svih izmjena', route: 'analytics' },
            { text: 'Dva ili više lokala pod jednim nalogom vlasnika', route: 'analytics' },
          ],
        },
        {
          title: 'Uvođenje i oprema',
          headline: 'Telefoni i tableti koje već imate, QR kodovi koje odštampate.',
          items: [
            { text: 'Uvoz menija iz Excela, CSV-a, izvoza artikala s kase, PDF-a ili teksta', route: 'onboarding', note: 'novo' },
            { text: 'Spisak „Spremni za otvaranje“ i prekidač za svaku funkciju', route: 'onboarding', note: 'novo' },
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
            { text: 'Otvoren API za kase i program za kase na računaru u lokalu', route: 'connections', note: 'novo' },
            { text: 'Fiskalne veze za Hrvatsku, Srbiju i Republiku Srpsku', route: 'connections', note: 'samo u testnom načinu' },
            { text: 'Veza s Tring fiskalnim uređajima u Federaciji BiH', route: 'connections', note: 'napravljena, zaključana do pisanog mišljenja porezne uprave' },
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
      text: 'Jezik bira telefon gosta, a gost ga može i sam promijeniti. Arapski se čita zdesna nalijevo. Meni napišete jednom; tirumi može automatski prevesti ostale jezike, a ono što je neko ručno ispravio ne pregazi.',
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
      text: 'tirumi nije fiskalni uređaj. Narudžbe idu u kuhinju, na šank i konobarima, a prodaja se i dalje otkucava na vašem certificiranom fiskalnom uređaju, kao i do sada.',
      points: [
        'tirumi ne izdaje fiskalne račune.',
        'Osoblje svaku prodaju otkuca na fiskalnom uređaju kad gost plati i to označi u tirumiju; dnevni izvještaj pokaže narudžbe bez broja fiskalnog računa da ih isti dan provjerite.',
        'Otvoren API za kase je nov i još nije povezan ni u jednom lokalu, pa izvještaji obuhvataju narudžbe poslane kroz tirumi.',
      ],
      link: 'Kako tirumi radi uz kasu i fiskalni uređaj',
    },
    fiscal: {
      eyebrow: 'Fiskalizacija, ukratko',
      h2: 'Novi zakon o fiskalizaciji u Federaciji BiH, u četiri tačke',
      intro: 'Vlasnici nas često pitaju za novi zakon. Evo ukratko šta tekst zakona danas kaže.',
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
          a: 'Ne. Svaka prodaja i dalje ide preko vašeg certificiranog fiskalnog uređaja. Osoblje uz svaku narudžbu može upisati broj fiskalnog računa, a dnevni izvještaj pokaže narudžbe bez njega.',
        },
        {
          q: 'Povezuje li se s mojom kasom?',
          a: 'Još ni u jednom lokalu. Otvoren API za kase i program za računar u lokalu su novi: napravljeni i isprobani u testnom načinu. Dok kasa nije povezana, osoblje narudžbe otkuca na kasi kao i do sada, a izvještaji obuhvataju narudžbe poslane kroz tirumi.',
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
          a: 'Nema dostave ni plaćanja karticom na telefonu gosta. Dodaci uz jelo, naručivanje preko konobara, kartica s pečatima, dnevni meni, naplata i smjene, narudžbe za ponijeti, zalihe i normativi, uvoz menija, sigurnost štampe i fiskalne veze su novi: napravljeni i u demu, još nisu u svakodnevnoj upotrebi ni u jednom lokalu. Kampanje ne šalju ništa dok ne povežete WhatsApp ili e-mail i dok advokat ne pregleda tekstove pristanka.',
        },
        {
          q: 'Zamjenjuje li tirumi kasu?',
          a: 'Ne. Ima naplatu i smjene (novo): račun za svaki sto, dijeljenje računa, storno i popust uz razlog, smjene, ladicu s gotovinom te presjek smjene (X) i dnevni zaključak (Z), koji nisu fiskalni; te zalihe i normative (novo) za vašu kontrolu. Nije fiskalni uređaj: u BiH svaka prodaja i dalje ide preko vašeg certificiranog fiskalnog uređaja, a dnevni zaključak iz tirumija je interni izvještaj, ne fiskalni.',
        },
        {
          q: 'Koliko košta?',
          a: 'Cijene još nisu objavljene. Zakažite demo i poslat ćemo vam ponudu za vaš lokal.',
        },
      ],
    },
    cta: {
      h2: 'Zakažite demo',
      text: 'Pokazat ćemo vam cijeli sistem, na vašem i na našem telefonu, za otprilike 20 minuta, i odgovoriti na vaša pitanja o lokalu.',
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
          {
            title: 'Dodaci uz jelo (novo)',
            text: 'Mlijeko, veličina i dodaci, svaki sa svojom cijenom u meniju. Obavezan izbor mora se napraviti prije nego što jelo uđe u narudžbu, a na narudžbi za kuhinju piše šta je izabrano.',
            shot: { screen: 'guest-17-options', alt: 'Flat white na telefonu: alergeni, obavezan izbor mlijeka, zobeno mlijeko uz doplatu od 0.50 KM, i dugme za dodavanje u narudžbu.', caption: 'Izbor mlijeka' },
          },
        ],
      },
      pointsTitle: 'Šta meni radi',
      points: [
        { title: 'Bez aplikacije i naloga', text: 'QR kod otvara meni u bilo kojem pregledniku. Gosta pita samo za ime.' },
        { title: 'Alergeni i oznake za ishranu', text: 'Uz svako jelo stoje alergeni, oznake za ishranu, vrijeme pripreme i porcija, pa gosti manje zapitkuju.' },
        { title: 'Pretraga cijelog menija', text: 'Gost koji traži „vodu“ ili „baklavu“ nađe je bez pogađanja kategorije. Rasprodana jela ostaju vidljiva, s oznakom.' },
        { title: 'Istaknuta jela, akcije i kombinacije', text: 'Istaknite ono što želite prodati, odredite akcijsku cijenu na određeno vrijeme, označite novo i složite kombinacije, svaku sa svojom cijenom u meniju.' },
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
        'Dodaci uz jelo (mlijeko, veličina, „bez luka“) su novi: napravljeni i u demu, još nisu u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Ako za cijeli lokal imate jedan QR kod, gost sam upiše broj stola; kodovi za svaki sto to izbjegavaju.',
        'Na TV meniju cijene stoje bez oznake valute.',
        'Alergeni i oznake za ishranu pokazuju ono što upišete; meni traži od gostiju s alergijom da to kažu konobaru.',
      ],
      faqTitle: 'Pitanja o digitalnom meniju',
      faq: [
        { q: 'Treba li gostu aplikacija ili nalog?', a: 'Ne. Meni se otvori u pregledniku preko QR koda, a gosta pitamo samo za ime.' },
        { q: 'Mogu li prikazati alergene?', a: 'Da. Uz svako jelo mogu stajati alergeni, a vide se i na narudžbama u kuhinji.' },
        { q: 'Kako označim da je jelo rasprodano?', a: 'Jednim dodirom u uređivanju menija. Jelo ostaje u meniju s oznakom da je rasprodano, pa gost nije iznenađen. Novo: kuhinja može jelo označiti kao rasprodano do kraja smjene ili mu brojati porcije.' },
        { q: 'Može li gost izabrati zobeno mlijeko ili jelo bez luka?', a: 'Može, uz dodatke uz jelo (novo): obavezni i neobavezni izbori, svaki sa svojom cijenom u meniju, vidljivi na narudžbi za kuhinju.' },
        { q: 'Mogu li imati dnevni meni ili happy hour?', a: 'Da. Odredite akcijsku cijenu s početkom i krajem; dok traje, meni pokazuje staru i novu cijenu.' },
        { q: 'Treba li mi poseban štampač za QR kodove?', a: 'Ne, može bilo koji. tirumi napravi list za štampu, s kodom za svaki sto ili jednim kodom za ulaz.' },
      ],
      related: ['languages', 'ordering', 'daily-menu'],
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
        intro: 'Isti sto, ista jela, iste cijene (demo restoran, izmišljeni podaci). Mijenja se samo jezik, a na arapskom se cijeli meni okrene zdesna nalijevo.',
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
        { title: 'Vaše ispravke ostaju', text: 'Tekst koji je neko ručno ispravio sljedeći automatski prijevod ne pregazi.' },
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
        intro: 'Šta gost uradi i gdje to stigne (demo restoran, izmišljeni podaci).',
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
        'Nema dostave. Narudžbe za ponijeti s terminom preuzimanja su novo i imaju svoju stranicu.',
        'Dodaci uz jelo, zajednička korpa stola i „nova tura“ su novi: napravljeni i u demu, još nisu u svakodnevnoj upotrebi ni u jednom lokalu.',
        'S telefona koji tri sata miruje više se ne može naručiti za taj sto, pa stari link ne može poslati narudžbu za tuđi sto.',
      ],
      faqTitle: 'Pitanja o naručivanju',
      faq: [
        { q: 'Primaju li konobari i dalje narudžbe?', a: 'Da, kad god gost tako želi. Novo: konobar može primiti narudžbu na svom telefonu, na isti račun kao narudžbe gostiju.' },
        { q: 'Može li društvo za istim stolom naručiti zajedno?', a: 'Može (novo). Svako dodaje jela sa svog telefona u zajedničku korpu stola, a ona u kuhinju ide jednom.' },
        { q: 'Može li gost platiti karticom preko telefona?', a: 'Danas ne. Gost zatraži račun s telefona i plati za stolom, gotovinom ili na vašem terminalu za kartice.' },
        { q: 'Šta ako gost pogriješi u narudžbi?', a: 'Uklonjeno jelo se može vratiti u korpu, a osoblje može otkazati narudžbu uz zabilježen razlog.' },
        { q: 'Mogu li zaustaviti narudžbe kad je kuhinja pretrpana?', a: 'Da. Isključite naručivanje i meni ostaje vidljiv, uz kratko objašnjenje. Sistemu možete javiti i da kuhinja kasni.' },
        { q: 'Mogu li gosti za istim stolom podijeliti račun?', a: 'Da, s telefona, među sobom.' },
      ],
      related: ['waiter-ordering', 'kitchen', 'digital-menu'],
    },

    kitchen: {
      meta: {
        title: 'Ekran za kuhinju i šank u restoranu | tirumi',
        description:
          'Narudžbe se pojave na pravom ekranu u kuhinji ili na šanku, a da ih niko ne nosi: sto, vrijeme čekanja, alergeni i napomene. Mrežni štampač narudžbi nije obavezan.',
      },
      name: 'Ekran za kuhinju i šank',
      cardLine: 'Narudžbe na pravom ekranu, s alergenima',
      eyebrow: 'Ekran za kuhinju i šank',
      h1: 'Svaka narudžba na pravom ekranu, a da je niko ne nosi',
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
        shot: { screen: 'kitchen-01-ticket', alt: 'Jedna narudžba na ekranu u kuhinji za sto 11: bašta, narudžba 011, crvena oznaka kašnjenja od 17 minuta, jela s upozorenjima o alergenima i dugmad „Ready“.', caption: 'Jedna narudžba na ekranu u kuhinji' },
        notes: [
          { title: 'Sto, dio sale i broj narudžbe', text: 'Sto 11 u bašti, narudžba #011, i konobar kojem pripada.' },
          { title: 'Vrijeme, crveno kad kasni', text: 'Koliko se narudžba već sprema. Kad kasni, pocrveni.' },
          { title: 'Alergeni uz svaku stavku', text: 'Svako jelo pokazuje alergene koje ste za njega upisali, kao podsjetnik na izdavanju; osoblje i dalje provjerava s gostom.' },
          { title: 'Jedan dodir po jelu', text: 'Jela se označavaju kao spremna jedno po jedno, ili cijela narudžba odjednom.' },
        ],
      },
      pointsTitle: 'Šta kuhinja dobija',
      points: [
        { title: 'Narudžbe uživo', text: 'Na svakoj su sto, koliko već čeka, alergeni i napomena gosta. Pozivi i zahtjevi za račun stoje na vrhu.' },
        { title: 'Kuhinja i šank odvojeno', text: 'Kuhinja i šank vide samo svoje stavke. Kombinacija burgera i pića se sama podijeli: burger u kuhinju, piće na šank.' },
        { title: 'Zbirni pregled', text: 'Koliko kojeg jela trenutno čeka, kuha se i spremno je (na ekranu „All day“).' },
        { title: 'Označi i poništi', text: 'Kuhari označavaju jela kao spremna; pogrešan dodir se poništava u roku koji odredite (standardno 90 sekundi).' },
        { title: 'Historija, ponovno štampanje i sigurnost štampe', text: 'Šta je danas posluženo, uz mogućnost da se narudžba ponovo odštampa. Novo: tiket koji se ne odštampa šalje se ponovo, prelazi na rezervni štampač ili ostaje kao upozorenje dok neko ne reaguje.' },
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
        'Za štampane narudžbe treba mrežni štampač (Epson Server Direct Print ili Star CloudPRNT, 80 ili 58 mm), koji se kupuje posebno; odgovarajući modeli koštali su oko 500 do 700 KM po komadu (cijene u trgovinama, oktobar 2026; PDV nije naveden).',
        'Bez mrežnog štampača može se štampati s tableta preko Bluetooth ili USB štampača, ali tablet mora biti upaljen, s otvorenim ekranom za kuhinju.',
        'Štampač koji je ugašen ili bez papira ne može štampati. Sigurnost štampe (novo) pokuša ponovo, prebaci tiket na rezervni štampač ili otvori upozorenje na svim ekranima osoblja; ekran ostaje glavni.',
        'Novo, u demu i još ne u svakodnevnoj upotrebi u lokalu: dodaci uz jelo ispod svake stavke, označavanje rasprodanog jela s ekrana u kuhinji, sigurnost štampe i tiketi za ponijeti s oznakom PICKUP, vremenom i imenom.',
      ],
      faqTitle: 'Pitanja o ekranu za kuhinju',
      faq: [
        { q: 'Kakav ekran mi treba?', a: 'Bilo koji tablet ili ekran s web preglednikom. Ništa se ne instalira.' },
        { q: 'Treba li mi štampač?', a: 'Ne. Ekran radi i sam. Ako želite narudžbe na papiru, dodajte mrežni štampač Epson ili Star.' },
        { q: 'Ima li šank svoj ekran?', a: 'Ima. Svako mjesto vidi samo svoje stavke, a kombinacija se podijeli između kuhinje i šanka.' },
        { q: 'Šta ako nestane interneta?', a: 'Ekran pokaže da se ponovo povezuje ili da je bez veze, pa osoblje zna da treba provjeriti; ponovo se pokušava povezati svakih 15 sekundi.' },
        { q: 'Vide li se alergeni na narudžbi?', a: 'Da. Alergeni i napomena gosta su na svakoj narudžbi.' },
        { q: 'Može li kuhinja označiti da je jelo rasprodano?', a: 'Može (novo). S ekrana u kuhinji, do kraja smjene, dana ili do sutra, ili brojanjem porcija. Otvoreni meniji gostiju to pokažu bez osvježavanja.' },
        { q: 'Šta ako se tiket ne odštampa?', a: 'Novo: šalje se ponovo ili prelazi na rezervni štampač, ako ga imate. Ako ga ništa ne odštampa, ekran u kuhinji, telefoni konobara i uprava pokazuju upozorenje dok ga neko ponovo ne odštampa ili označi kao riješeno.' },
      ],
      related: ['print-safety', 'waiter', 'daily-menu'],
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
        { title: 'Brza prijava', text: 'Nalog za konobara napravite u nekoliko koraka; kartica za prijavu jednom pokaže adresu, korisničko ime, lozinku i PIN.' },
        { title: 'Kao aplikacija', text: 'Ekran za konobara se doda na početni ekran telefona.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Obavijesti na zaključanom telefonu se podešavaju za svaki lokal, a svaki konobar ih mora dozvoliti na svom telefonu.',
        'Rejoni se postavljaju za svaku smjenu; ako niko nije raspoređen, uz sto piše „No waiter yet“.',
        'Terminal za kartice nije povezan: konobar upiše način plaćanja, a dnevni izvještaj ga usklađuje.',
        'Primanje narudžbi i naplata na telefonu konobara su novi: napravljeni i u demu, još nisu u svakodnevnoj upotrebi ni u jednom lokalu.',
      ],
      faqTitle: 'Pitanja o aplikaciji za konobare',
      faq: [
        { q: 'Moraju li konobari išta instalirati?', a: 'Ne. Ekran za konobara radi u pregledniku na telefonu i može se dodati na početni ekran kao aplikacija.' },
        { q: 'Hoće li konobar dobiti obavijest kad je telefon zaključan?', a: 'Može, ali to se mora podesiti za vaš lokal, a svaki konobar mora dozvoliti obavijesti na svom telefonu. To radimo zajedno s vama pri uvođenju.' },
        { q: 'Mogu li dva konobara imati isti rejon?', a: 'Mogu. Menadžer raspoređuje konobare po rejonima za svaku smjenu.' },
        { q: 'Kako se konobari prijavljuju?', a: 'Korisničkim imenom i lozinkom s kartice koju napravi vlasnik; na ekranu sale svaki konobar koristi svoje ime i PIN.' },
        { q: 'Mogu li konobari primati narudžbe na telefonu?', a: 'Mogu (novo). Naručuju sa stranice stola na svom telefonu, a narudžba ide na isti račun kao narudžbe gostiju.' },
      ],
      related: ['waiter-ordering', 'kitchen', 'ordering'],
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
            shot: { screen: 'admin-02-why', alt: 'Naslov analitike u demo restoranu (izmišljeni podaci): neto promet u odnosu na prošlu sedmicu, rastavljen na stolove, goste po stolu, stavke i potrošnju.', caption: 'Analitika' },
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
        { title: 'Dnevni izvještaj', text: 'Promet po načinu plaćanja, šta je još neplaćeno i zatvaranje dana prema gotovini u ladici i terminalu.' },
        { title: 'Gledano, a nenaručeno', text: 'Jela koja gosti otvore, a ne naruče, u KM sedmično, uz prijedlog: nova slika, bolji opis ili provjera cijene.' },
        { title: 'Koliko donose preporuke', text: 'Koliko puta je koja preporuka prikazana, prihvaćena i plaćena, u poređenju sa stolovima koji je nisu vidjeli.' },
        { title: 'Rezultati konobara', text: 'Stolovi, promet, brzina i ocjene gostiju za svakog konobara. Osoblju recite šta se o njima bilježi.' },
        { title: 'Evidencija i nalozi', text: 'Ko je šta otkazao, vratio, ponovo odštampao ili promijenio, i kada. Vlasnik jednim nalogom vidi više lokala.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Nijedna kasa još nije povezana s tirumijem u nekom lokalu (API za kase je nov), pa se svi brojevi odnose na narudžbe poslane kroz tirumi, a ne na prodaju otkucanu samo na kasi.',
        'Marže i podjela jela po uspješnosti su procjena dok za svako jelo ne unesete cijenu namirnica.',
        'Prognoza pripreme postaje korisna tek nakon nekoliko sedmica prodaje.',
        '„Koliko je aplikacija zaradila“ je gornja granica dok ne uključite kontrolnu grupu stolova; s manje od 100 narudžbi na svakoj strani piše da rezultat nije pouzdan.',
      ],
      faqTitle: 'Pitanja o analitici',
      faq: [
        { q: 'Je li uključena i prodaja s kase?', a: 'Još nije. Nijedna kasa nije povezana u nekom lokalu, pa izvještaji obuhvataju narudžbe poslane kroz tirumi. Otvoren API za kase je nov.' },
        { q: 'Mogu li vidjeti dva lokala zajedno?', a: 'Možete. Vlasnik jednim nalogom vidi sve lokale jedan pored drugog, a osoblje svakog lokala vidi samo svoj.' },
        { q: 'Mogu li zatvoriti dan u tirumiju?', a: 'Možete. Dnevni izvještaj uporedi ono što je osoblje upisalo s gotovinom u ladici i zbirom s terminala.' },
        { q: 'Ko smije mijenjati stvari, i bilježi li se to?', a: 'Vlasnik postavlja menadžere, a svako otkazivanje, povrat, ponovno štampanje i izmjena upisuju se u evidenciju koju osoblje i menadžeri ne mogu mijenjati.' },
      ],
      related: ['waiter', 'till-basics', 'loyalty'],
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
      h1: 'Na zahtjev za sto odgovorite jednim dodirom',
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
          { title: 'Gost vidi odgovor', text: 'Na svojoj stranici rezervacije čim odgovorite, i na WhatsAppu ako ste ga podesili.' },
          { title: 'Planovi se mijenjaju', text: 'Gost rezervaciju može dodati u kalendar i otkazati do dogovorenog vremena.' },
        ],
      },
      pointsTitle: 'Kako radi',
      points: [
        { title: 'Vaša pravila', text: 'Prvi i zadnji termin, najveća grupa i koliko unaprijed se mora rezervisati.' },
        { title: 'Vi odlučujete', text: 'Zahtjevi čekaju u pregledu rezervacija: potvrdite, odbijete ili predložite drugi termin.' },
        { title: 'Gostova stranica', text: 'Gost vaš odgovor vidi na svojoj stranici rezervacije, može ga dodati u kalendar i otkazati do termina.' },
        { title: 'Javite gostu s telefona', text: 'Jedan dodir otvara WhatsApp, Viber ili SMS na vašem telefonu, bez podešavanja; važi vaša uobičajena tarifa.' },
        { title: 'Automatske WhatsApp poruke', text: '„Primljeno“, „potvrđeno“, „odbijeno“ i „otkazano“, na jeziku gosta, s vašeg WhatsApp Business broja, gostima koji su rezervisali s WhatsApp brojem.' },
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
        'Gosti bez WhatsAppa ne dobiju automatsku poruku, ali odgovor vide na svojoj stranici rezervacije.',
        'Rezervacija je zahtjev dok na nju ne odgovorite; tirumi sam ništa ne potvrđuje.',
      ],
      faqTitle: 'Pitanja o rezervacijama',
      faq: [
        { q: 'Treba li gostu nalog?', a: 'Ne. Dovoljni su ime i broj telefona.' },
        { q: 'Potvrđuje li tirumi rezervacije sam?', a: 'Ne. Neko iz vašeg lokala potvrdi, odbije ili predloži drugi termin.' },
        { q: 'Kako gost sazna odgovor?', a: 'Na svojoj stranici rezervacije, koja se sama osvježi, i na WhatsAppu ako ste ga podesili ili ako dodirnete „Javi gostu“.' },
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
      lede: 'tirumi prima narudžbe i šalje ih u kuhinju, na šank i konobarima. Nije fiskalni uređaj: svaka prodaja i dalje ide preko vašeg certificiranog fiskalnog uređaja, kako zakon traži. Njegovi novi dijelovi za naplatu i smjene te zalihe i normative bilježe plaćanja, zatvaraju dan i prate zalihe, ali ne izdaju fiskalne račune.',
      shot: {
        screen: 'admin-11-cash',
        alt: 'Dvije narudžbe na spisku narudžbi. Na svakoj su sto, iznos, gotovina ili terminal i dugme „Mark rung up“, kojim osoblje označi da je prodaja otkucana na fiskalnom uređaju.',
        caption: 'Narudžbe: osoblje upiše gotovinu ili terminal, pa pritisne „Mark rung up“ kad fiskalni uređaj izda račun',
      },
      feature: {
        kind: 'flow',
        h2: 'Ko šta radi u jednoj prodaji',
        intro: 'tirumi vodi narudžbu. Prodaju vodi vaša kasa i fiskalni uređaj, kako zakon traži.',
        laneTirumi: 'tirumi',
        laneYours: 'Vaša kasa i fiskalni uređaj',
        steps: [
          { who: 'tirumi', title: 'Gost naruči', text: 'S telefona, za stolom.' },
          { who: 'tirumi', title: 'Kuhinja, šank i konobar je vide', text: 'Na svojim ekranima, a da je niko ne nosi.' },
          { who: 'yours', title: 'Prodaja se otkuca', text: 'Osoblje je otkuca na kasi; fiskalni uređaj odštampa račun.' },
          { who: 'tirumi', title: 'Označeno kao otkucano', text: 'Osoblje označi narudžbu i može upisati broj računa; dnevni izvještaj pokaže narudžbe bez upisanog fiskalnog računa.' },
        ],
        planned: 'Novo, samo u testnom načinu: otvoren API za kase i fiskalne veze. U Federaciji BiH račun uvijek izdaje vaš certificirani uređaj.',
        shot: { screen: 'admin-03-flag', alt: 'Dnevni izvještaj s upozorenjem da za neke narudžbe još nije upisan broj fiskalnog računa.', caption: 'Dnevni izvještaj pokaže narudžbe bez upisanog fiskalnog računa' },
      },
      pointsTitle: 'Šta tirumi radi danas',
      points: [
        { title: 'Ne izdaje račune', text: 'tirumi ne izdaje fiskalne račune i nije fiskalni sistem; inspektoru ga predstavite kao sistem za narudžbe.' },
        { title: 'Bilježi da je otkucano', text: 'Osoblje svaku narudžbu označi kao otkucanu na fiskalnom uređaju i može upisati broj fiskalnog računa.' },
        { title: 'Pokaže šta treba provjeriti', text: 'Dnevni izvještaj pokaže za koliko narudžbi još nije upisan fiskalni račun, da ih isti dan provjerite.' },
        { title: 'Bilježi terminal', text: 'Konobar označi „terminal“ ili „gotovina“, pa se zbir s terminala može uskladiti s narudžbama.' },
      ],
      sections: [
        {
          h2: 'Na čemu radimo',
          paras: [
            'Novo i isprobano samo u testnom načinu: otvoren API na koji se može povezati svaki proizvođač kase, i fiskalne veze, koje su isključene za svaki lokal. U Srbiji i Republici Srpskoj veza prodaju predaje odobrenom fiskalnom sistemu lokala. Za Hrvatsku, gdje softver blagajne fiskalizira svaki račun certifikatom lokala, veza je napravljena za to, isprobana samo na testnom servisu Porezne uprave i isključena za svaki lokal: tirumi danas Poreznoj upravi ništa ne šalje. Po novom zakonu u FBiH planiramo se povezati s odobrenim fiskalnim sistemom, a ne postati jedan od njih.',
            'Za Federaciju BiH napravljena je, prema Tringovim objavljenim dokumentima, veza koja bi svako plaćanje slala Tring fiskalnom uređaju, a on bi odštampao račun. Još nije radila ni na jednom Tring serveru ni uređaju i ostaje zaključana za svaki lokal dok Porezna uprava ne da pisano mišljenje da softver na ovaj način smije upravljati certificiranim fiskalnim uređajem i dok ne budu poznati Tringovi uslovi. Do tada račun izdaje vaš certificirani uređaj, otkucan kao i danas.',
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
        'Nijedna kasa (POS) još nije povezana u nekom lokalu: otvoren API za kase i fiskalne veze su novi i isprobani samo u testnom načinu. Osoblje prodaju otkuca na kasi kao i do sada.',
        'Terminal za kartice nije povezan; plaćanja na njemu se upisuju ručno.',
        'Povrat novca u tirumiju je samo zabilješka; sam povrat ide preko terminala ili kase.',
      ],
      faqTitle: 'Pitanja o kasi i fiskalizaciji',
      faq: [
        { q: 'Izdaje li tirumi fiskalne račune?', a: 'Ne. Izdaje ih vaš certificirani fiskalni uređaj. tirumi samo čuva broj računa koji osoblje upiše.' },
        { q: 'Moram li mijenjati kasu?', a: 'Ne. tirumi radi uz kasu i fiskalni uređaj koje već imate.' },
        { q: 'Hoće li se narudžbe same pojaviti na kasi?', a: 'Još ni u jednom lokalu. Otvoren API za kase je napravljen (novo, isproban u testnom načinu); kasa se pojavi kad je njen proizvođač poveže. Do tada osoblje prodaju otkuca na kasi kao i do sada.' },
        { q: 'Odnosi li se novi fiskalni zakon na tirumi?', a: 'Novi zakon u FBiH uređuje softver koji izdaje račune, a tirumi račune ne izdaje. Zakon može tražiti i da vaš lokal prijavi sisteme koji razmjenjuju podatke s njegovim fiskalnim softverom; detalje tek trebaju urediti podzakonski akti. Za svoj lokal pitajte knjigovođu.' },
      ],
      related: ['till-basics', 'connections', 'stock'],
    },

    'waiter-ordering': {
      meta: {
        title: 'Naručivanje preko konobara, jedan račun po stolu | tirumi',
        description:
          'Konobar prima narudžbe na svom telefonu, na isti račun kao narudžbe gostiju. Jedna zajednička korpa za sto i nova tura jednim dodirom. Novo, u demu.',
      },
      name: 'Naručivanje preko konobara i račun stola',
      cardLine: 'Narudžbe s telefona konobara, jedan račun po stolu',
      eyebrow: 'Novo · Naručivanje preko konobara',
      h1: 'Konobar prima narudžbu na telefonu. Sto ima jedan račun.',
      lede: 'Konobari primaju narudžbe na svom telefonu, s istim menijem, istim dodacima i istim narudžbama za kuhinju kao gosti. Sve što sto naruči, s bilo kojeg telefona, ide na jedan račun. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'waiter-04-order-pad',
        alt: 'Blok za narudžbe na telefonu konobara: brza dugmad za najčešće naručivana jela, kategorije menija, korpa gostiju koja čeka i tura spremna za slanje.',
        caption: 'Blok za narudžbe konobara za sto 13',
      },
      feature: {
        kind: 'steps',
        h2: 'Jedan sto, od prve ture do plaćanja',
        intro: 'Gosti i konobar dodaju na isti sto, a kuhinja svaku turu dobije jednom (demo restoran, izmišljeni podaci).',
        steps: [
          {
            title: 'Konobar primi narudžbu',
            text: 'Brza dugmad za jela koja lokal najviše prodaje, cijeli meni i dodaci za svaku stavku. Jednim dodirom tura ide u kuhinju.',
            shot: { screen: 'waiter-04-order-pad', alt: 'Blok za narudžbe s brzom dugmadi i turom spremnom za slanje.', caption: 'Blok za narudžbe' },
          },
          {
            title: 'Jedan račun za sto',
            text: 'Sve ture na jednom računu, ko god ih je naručio. Zajednička korpa gostiju čeka na istom ekranu dok je neko ne pošalje.',
            shot: { screen: 'waiter-03-table-check', alt: 'Sto 13 na telefonu konobara: 84.50 KM za platiti, korpa gostiju s četiri jela i ture koje su već naručene.', caption: 'Račun stola 13' },
          },
          {
            title: 'Plaćanje za stolom',
            text: 'Cijeli račun, po stavkama, po gostu, na jednake dijelove ili iznos, gotovinom ili na vašem terminalu za kartice.',
            shot: { screen: 'waiter-05-pay', alt: 'Naplata za sto 13 na telefonu konobara: sve, po stavkama, po gostu, na jednake dijelove ili iznos; gotovina, kartica ili drugo.', caption: 'Naplata' },
          },
        ],
      },
      pointsTitle: 'Šta se mijenja u sali',
      points: [
        { title: 'Blok za narudžbe na telefonu', text: 'Brza dugmad za najčešće naručivana jela, pretraga i kategorije, dodaci za svaku stavku i napomena za kuhinju.' },
        { title: 'Jedan račun po stolu', text: 'Narudžbe gostiju i narudžbe konobara idu na isti račun, pa sto plaća jednom.' },
        { title: 'Zajednička korpa stola', text: 'Društvo dodaje jela sa svojih telefona u jednu korpu, svaka stavka s imenom, i ona u kuhinju stiže jednom.' },
        { title: 'Nova tura', text: 'Jednim dodirom pića iz zadnje ture vraćaju se u korpu, da se provjere i pošalju. Ono što je rasprodano piše se imenom, ne nestaje tiho.' },
        { title: 'Plaćanje za stolom', text: 'Naplatite cijeli račun ili ga podijelite po stavkama, po gostu, na jednake dijelove ili po iznosu, gotovinom ili na terminalu.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno, testirano i u demu, ali još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Plaćanje karticom na telefonu gosta ostaje isključeno. Gosti plaćaju konobaru gotovinom ili na vašem terminalu za kartice, koji tirumi bilježi, ali nije s njim povezan.',
        'U BiH svaka prodaja i dalje ide preko vašeg certificiranog fiskalnog uređaja; osoblje uz plaćanje upiše broj fiskalnog računa.',
        'Jelo koje je rasprodano odbija se kad se tura šalje, a konobar vidi koje.',
      ],
      faqTitle: 'Pitanja o naručivanju preko konobara',
      faq: [
        { q: 'Mogu li gosti i dalje naručivati sami?', a: 'Mogu. Gosti i konobari dodaju na isti sto, a sve ide na jedan račun.' },
        { q: 'Šta je zajednička korpa?', a: 'Svako za stolom dodaje jela sa svog telefona u jednu korpu. Uz svaku stavku piše ko ju je dodao, a cijela korpa ide u kuhinju jednom, bilo da je pošalje gost ili konobar.' },
        { q: 'Može li konobar ponoviti zadnju turu?', a: 'Može. „Nova tura“ vraća pića iz zadnje ture u korpu, da se provjere i pošalju; rasprodano piće se navede imenom.' },
        { q: 'Koristi li se to već u nekom lokalu?', a: 'Još ne. Napravljeno je, testirano i u demu. Kad bude radilo u pravom lokalu, napisat ćemo to ovdje.' },
      ],
      related: ['waiter', 'ordering', 'till-basics'],
    },

    loyalty: {
      meta: {
        title: 'Kartica s pečatima, gosti i poruke za kafiće | tirumi',
        description:
          'Gost se učlani u karticu s pečatima nakon narudžbe, a ponude prihvata posebno. Nagrade, kodovi za popust, kampanje i stranica na kojoj gost vidi svoje podatke.',
      },
      name: 'Lojalnost gostiju i poruke',
      cardLine: 'Kartica s pečatima, kodovi za popust, gostova stranica',
      eyebrow: 'Novo · Lojalnost gostiju',
      h1: 'Kartica s pečatima u koju se gost učlani nakon narudžbe, nikad prije',
      lede: 'Kad pošalje narudžbu, gost se brojem mobitela može učlaniti u vašu karticu s pečatima. Ponude su poseban izbor za svaki kanal, bez unaprijed stavljene kvačice. Vi vidite ko se vraća, a gost može vidjeti, ispraviti ili obrisati ono što čuvate. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'guest-18-stamps-join',
        alt: 'Nakon narudžbe, na telefonu: skupljanje pečata uz broj mobitela i dvije prazne kućice za ponude preko WhatsAppa i e-maila.',
        caption: 'Učlanjenje u karticu s pečatima nakon narudžbe',
      },
      feature: {
        kind: 'steps',
        h2: 'Učlani se, potvrdi, skupljaj',
        intro: 'Naručivanje radi isto, učlanio se gost ili ne (demo restoran, izmišljeni podaci).',
        steps: [
          {
            title: 'Učlanjenje nakon narudžbe',
            text: 'Broj mobitela i po jedna prazna kućica za svaki kanal ponuda. Učlanjenjem u karticu niko ne pristaje na ponude.',
            shot: { screen: 'guest-18-stamps-join', alt: 'Ponuda kartice s pečatima ispod poslane narudžbe, s poljem za broj telefona i praznim kućicama.', caption: 'Učlanjenje' },
          },
          {
            title: 'Potvrda broja',
            text: 'Gost pošalje kratki kod na vaš WhatsApp Business broj i tako potvrdi da je broj njegov. Tada počinju pečati.',
            shot: { screen: 'guest-19-stamps-joined', alt: 'Narudžba poslana i kod koji gost šalje na WhatsApp da potvrdi broj.', caption: 'Potvrda' },
          },
          {
            title: 'Gostova stranica',
            text: 'Pečati, nagrade i kodovi, ono na šta je pristao, i dugmad da ispravi, preuzme ili obriše svoje podatke.',
            shot: { screen: 'guest-20-guest-page', alt: 'Gostova stranica: kartica s pečatima, poruke na koje je pristao s prekidačima i njegovi podaci.', caption: 'Gostova stranica' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Kartica s pečatima', text: 'Pečati za plaćene posjete iznad minimuma koji odredite, nagrada po vašem izboru (jelo ili iznos popusta) i dnevno ograničenje po telefonu.' },
        { title: 'Kodovi za popust', text: 'Postotak ili iznos popusta, s datumima, ograničenjem korištenja i najmanjom narudžbom. Osoblje ih primijeni na račun stola.' },
        { title: 'Kampanje samo za one koji su pristali', text: 'Poruke dobrodošlice, za povratak i jednokratne, članovima koji su označili taj kanal, uz grupu izdvojenu za poređenje, da vidite učinak.' },
        { title: 'Ista molba za recenziju za sve', text: 'Svaki gost koji ocijeni posjetu vidi isti link za recenziju, kakva god bila ocjena. Niska ocjena vas obavijesti, da to možete provjeriti.' },
        { title: 'Gostova stranica s podacima', text: 'Gost vidi šta čuvate, ispravi to, preuzme, povuče pristanak ili obriše sve.' },
        { title: 'Skriveno u upravi', text: 'Brojevi telefona su na spiskovima djelimično skriveni, a svaki izvoz i brisanje upisuju se u evidenciju izmjena.' },
      ],
      second: {
        h2: 'Vaši gosti na jednom mjestu',
        text: 'Članovi, koliko se često vraćaju, iskorištene nagrade, korišteni kodovi, poslane poruke i zahtjevi za podatke koji čekaju odgovor.',
        shot: {
          screen: 'admin-23-guests',
          alt: 'Pregled gostiju: članovi, računi s članom, posjete po članu, nagrade, korišteni kodovi, poruke, izdvojeni gosti i zahtjevi za podatke.',
          caption: 'Pregled gostiju',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Kampanje i ponude ne šalju ništa dok ne povežete WhatsApp Business broj ili pošiljaoca e-maila i dok advokat ne pregleda tekstove pristanka, koji su danas nacrti.',
        'Gosti broj potvrđuju preko WhatsAppa, pa kartica s pečatima traži povezan WhatsApp Business broj vašeg lokala.',
        'Za podatke gostiju odgovoran je vaš lokal, a tirumi ih obrađuje za vas; ugovor o tome je nacrt dok ga advokat ne pregleda.',
      ],
      faqTitle: 'Pitanja o lojalnosti gostiju',
      faq: [
        { q: 'Mora li se gost učlaniti da bi naručio?', a: 'Ne. Naručivanje radi isto, a kartica se nudi tek kad je narudžba poslana.' },
        { q: 'Pristaje li gost učlanjenjem na ponude?', a: 'Ne. Svaki kanal ponuda je posebna prazna kućica, a pristanak se povlači jednako lako kao što se daje.' },
        { q: 'Mogu li danas poslati kampanju?', a: 'Još ne. Poruke ne idu nikome dok ne povežete WhatsApp ili e-mail i dok advokat ne pregleda tekstove pristanka.' },
        { q: 'Skrivate li loše recenzije?', a: 'Ne. Svaki gost koji ocijeni posjetu vidi isti link za recenziju. Niska ocjena vas uz to obavijesti, da to možete provjeriti.' },
      ],
      related: ['ordering', 'analytics', 'till-basics'],
    },

    'daily-menu': {
      meta: {
        title: 'Dnevni meni, vremena menija i rasprodana jela | tirumi',
        description:
          'Doručak, ručak i večera po satu, dnevni meni s cijenama za taj dan na meniju i web stranici, i jela koja se rasprodaju ili broje po porcijama.',
      },
      name: 'Dnevni meni i rasprodano',
      cardLine: 'Vremena menija, dnevni meni, brojanje porcija',
      eyebrow: 'Novo · Dnevni meni i rasprodano',
      h1: 'Pravi meni u pravo vrijeme, i ništa što ne možete poslužiti',
      lede: 'Odredite vrijeme za doručak, ručak i večeru, objavite današnji dnevni meni s cijenom za taj dan, a jelo iz kuhinje označite kao rasprodano ili mu brojite porcije. Otvoreni meniji gostiju to prate bez osvježavanja. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'admin-29-daily-menu',
        alt: 'Uređivanje dnevnog menija: današnji datum, objavljeno u 08:23, i naslov na engleskom i bosanskom.',
        caption: 'Uređivanje dnevnog menija',
      },
      feature: {
        kind: 'gallery',
        h2: 'Četiri načina na koja meni prati dan',
        intro: 'Svaki mijenja šta gosti mogu naručiti, na telefonu i na vašoj web stranici.',
        items: [
          {
            title: 'Vremena menija',
            text: 'Doručak, ručak i večera prodaju se danima i u satima koje odredite, po satu restorana.',
            shot: { screen: 'admin-28-times-panel', alt: 'Vremena menija: doručak traje do 11:30, ručak od 11:30 do 16:00, večera od 16:00 do 23:00, svaki s prekidačem.', caption: 'Vremena menija' },
          },
          {
            title: 'Rasprodano iz kuhinje',
            text: 'Jednim dodirom jelo se više ne može naručiti do kraja smjene, do kraja dana ili do sutra, ili dok ga ne vratite.',
            shot: { screen: 'kitchen-05-sold-out-panel', alt: 'Kuhinjski spisak za rasprodano: jela po kategorijama, svako s dugmetom 86, i jedno jelo koje se broji, s još 19 porcija.', caption: 'Kuhinjski spisak za rasprodano' },
          },
          {
            title: 'Brojanje porcija',
            text: 'Upišite koliko porcija imate. Svaka narudžba skine jednu, a na nuli je jelo samo od sebe rasprodano.',
            shot: { screen: 'admin-30-stock-panel', alt: 'Spisak zaliha: meze doručak s još 19 porcija, burger kombinacija pri kraju s još 3, čokoladni kolač rasprodan, malinov mojito rasprodan dok se ne vrati.', caption: 'Jela koja se broje i rasprodana jela' },
          },
          {
            title: 'Cijena za taj dan',
            text: 'Jelu iz dnevnog menija dajte posebnu cijenu za danas. Gosti je vide i plate taj dan; sutradan važi opet cijena iz menija.',
            shot: { screen: 'admin-29-day-price-panel', alt: 'Tri jela iz dnevnog menija, svako s cijenom za danas pored cijene iz menija: supa 6,50 umjesto 8,50 KM, rižoto 13,50 umjesto 17,00 KM, krem brile 8,00 umjesto 10,50 KM.', caption: 'Cijene za danas' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Vremena menija', text: 'Svako jelo može pripadati doručku, ručku ili večeri. Jelo bez vremena menija prodaje se dok god radite.' },
        { title: 'Dnevni meni', text: 'Izaberite današnja jela, ako želite dajte svakom cijenu za taj dan, i objavite ih: cijeli dan stoje na vrhu menija za goste i na vašoj web stranici.' },
        { title: 'Rasprodano do…', text: 'S ekrana u kuhinji ili s telefona konobara: do kraja smjene, dana, do sutra ili dok ga ne vratite.' },
        { title: 'Brojanje porcija', text: 'Svaka narudžba skine porciju; na nuli je jelo rasprodano. Broj se može vraćati svaki dan ili svaku smjenu.' },
        { title: 'Porcije se vraćaju', text: 'Ako se narudžba otkaže prije nego što je kuhinja počne, njene porcije se vrate u broj.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Cijena za taj dan važi samo za dan za koji je dnevni meni objavljen i ima prednost pred akcijskom cijenom; dodaci se naplaćuju povrh nje.',
        'Vremena menija i brojanje porcija uključuju se za svaki lokal pod Funkcijama.',
        'Jelo rasprodano usred smjene pojavi se kao rasprodano na otvorenim menijima gostiju bez osvježavanja, ili pri sljedećoj provjeri ako je telefon izgubio vezu uživo. Narudžba poslana baš tada se odbije, a gost vidi koje jelo.',
      ],
      faqTitle: 'Pitanja o dnevnom meniju',
      faq: [
        { q: 'Mogu li imati poseban meni za doručak i za ručak?', a: 'Možete. Odredite vremena menija i jela za svako; izvan svog vremena jelo se ne može naručiti.' },
        { q: 'Gdje se vidi dnevni meni?', a: 'Na vrhu menija za goste i na vašoj web stranici, čim ga objavite.' },
        { q: 'Može li dnevni meni imati svoje cijene?', a: 'Može. Jelu dajte cijenu za danas: gosti je vide i plate taj dan, a sutradan važi opet cijena iz menija.' },
        { q: 'Ko može označiti da je jelo rasprodano?', a: 'Kuhinja sa svog ekrana, konobari sa svog telefona i menadžeri u upravi.' },
        { q: 'Šta se desi kad nestane jela koje se broji?', a: 'Na nuli je samo od sebe rasprodano. Narudžba koja bi uzela više se odbije, a gost vidi koje jelo.' },
      ],
      related: ['digital-menu', 'kitchen', 'website'],
    },

    'till-basics': {
      meta: {
        title: 'Naplata i smjene: dijeljenje računa i presjek smjene | tirumi',
        description:
          'Račun za svaki sto, dijeljenje računa, storno i popust uz razlog, povrati, smjene i ladica s gotovinom, presjek smjene (X) i dnevni zaključak (Z), nisu fiskalni, i izvoz.',
      },
      name: 'Naplata i smjene',
      cardLine: 'Dijeljenje računa, smjene, presjek smjene i dnevni zaključak',
      eyebrow: 'Novo · Naplata i smjene (nefiskalno)',
      h1: 'Naplatite, zatvorite smjenu, prebrojte ladicu',
      lede: 'Svaki sto ima jedan račun. Naplatite ga cijelog ili podijeljenog, stornirajte ili dajte popust uz razlog, zatvorite smjenu prema prebrojanoj gotovini i zatvorite dan numerisanim dnevnim zaključkom, koji nije fiskalni. Uz zalihe i normative svaka prodaja skida i namirnice sa zaliha. tirumi nije fiskalni uređaj: fiskalni račun i dalje izdaje vaš certificirani uređaj. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'till-01-check',
        alt: 'Ekran za naplatu: otvoreni stolovi lijevo s iznosom koji svaki duguje, i račun stola 1 sa svim stavkama i 29.00 KM za platiti.',
        caption: 'Naplata: otvoreni stolovi i jedan račun',
      },
      feature: {
        kind: 'gallery',
        h2: 'Od prve naplate do brojanja ladice',
        intro: 'Svaki korak bilježi ko ga je napravio i zašto, i ništa se ne ispravlja potiho.',
        items: [
          {
            title: 'Naplata računa',
            text: 'Cijeli račun, po stavkama, po gostu, na jednake dijelove ili iznos. Gotovina s izračunatim kusurom, terminal za kartice ili više uplata.',
            shot: { screen: 'till-02-pay-panel', alt: 'Naplata 29.00 KM za sto 1: sve, po stavkama, po gostu, na jednake dijelove ili iznos; gotovina, kartica ili drugo; primljeni iznos.', caption: 'Naplata računa' },
          },
          {
            title: 'Presjek smjene (X) tokom smjene',
            text: 'Promet, popusti, storna, PDV i gotovina koja bi trebala biti u ladici, bez zatvaranja bilo čega.',
            shot: { screen: 'till-04-x-panel', alt: 'Presjek smjene (X), nije fiskalni: 15 narudžbi za 546.00 KM, bez popusta i storna, PDV 17% 79.33 KM, gotovina 63.00 KM, početni iznos 100.00 KM, u ladici se očekuje 163.00 KM.', caption: 'Presjek smjene (X)' },
          },
          {
            title: 'Zatvaranje smjene',
            text: 'Prebrojite ladicu. Razlika se prijavi, nikad se ne ispravlja.',
            shot: { screen: 'till-05-shift-panel', alt: 'Zatvaranje smjene: očekivano 163.00 KM, prebrojano 163.00 KM, ladica je tačna.', caption: 'Zatvaranje smjene' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Jedan račun po stolu', text: 'Narudžbe gostiju i narudžbe konobara na jednom računu, sa svim stavkama i onim što je plaćeno.' },
        { title: 'Dijeljenje na sve načine', text: 'Po stavkama, po gostu, na jednake dijelove ili po iznosu; svaki dio se plaća zasebno.' },
        { title: 'Storno, popust, povrat', text: 'Svaki traži razlog i odgovarajuće ovlaštenje i upisuje se u evidenciju izmjena.' },
        { title: 'Smjene i ladica s gotovinom', text: 'Otvorite smjenu s početnim iznosom, bilježite uplate i isplate gotovine i zatvorite je prema prebrojanoj gotovini.' },
        { title: 'Presjek smjene (X) i dnevni zaključak (Z), nisu fiskalni', text: 'Presjek tokom smjene; dnevni zaključak numeriše svaki dan redom i sabira po načinu plaćanja, stopi PDV-a i konobaru. Nije fiskalni izvještaj.' },
        { title: 'Izvoz za knjigovođu', text: 'Dnevni zbirovi ili svaka stavka, kao CSV datoteka.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Nije fiskalni uređaj. U Federaciji BiH svaka prodaja i dalje ide preko vašeg certificiranog fiskalnog uređaja, osoblje uz plaćanje upiše broj njegovog računa, a dnevni zaključak (Z) iz tirumija je interni izvještaj, ne fiskalni.',
        'Plaćanje karticom na telefonu gosta ostaje isključeno; terminal za kartice se bilježi, nije povezan.',
        'Napojnica na karticu u BiH se ne može upisati dok Porezna uprava ne da mišljenje; napojnica u gotovini može.',
        'Rada bez interneta još nema: naplata u tirumiju treba internetsku vezu.',
        'U Federaciji BiH veza s Tring fiskalnim uređajima je napravljena, ali zaključana dok Porezna uprava ne da pisano mišljenje; do tada osoblje upisuje broj računa s vašeg certificiranog uređaja.',
      ],
      faqTitle: 'Pitanja o naplati i smjenama',
      faq: [
        { q: 'Zamjenjuje li ovo moju fiskalnu kasu?', a: 'Ne. U BiH fiskalni račun i dalje izdaje vaš certificirani uređaj. tirumi bilježi plaćanje i broj računa.' },
        { q: 'Je li dnevni zaključak (Z) fiskalni izvještaj?', a: 'Nije. To je interni dnevni zaključak iz tirumija, koji numeriše svaki dan redom. Fiskalni dnevni izvještaj i dalje daje vaš fiskalni uređaj.' },
        { q: 'Može li konobar stornirati stavku?', a: 'Samo ako mu date to ovlaštenje, i uvijek uz razlog koji se upisuje u evidenciju izmjena.' },
        { q: 'Mogu li gosti za istim stolom platiti odvojeno?', a: 'Mogu. Račun se dijeli po stavkama, po gostu, na jednake dijelove ili po iznosu; svaki dio se plaća zasebno.' },
      ],
      related: ['till', 'stock', 'connections'],
    },

    connections: {
      meta: {
        title: 'Povezivanje kasa i fiskalnih sistema | tirumi',
        description:
          'Otvoren API za kase, program za kase na računaru u lokalu i fiskalne veze isprobane samo u testnom načinu. tirumi ne izdaje fiskalne račune ni u jednoj zemlji.',
      },
      name: 'Povezivanje kasa i fiskalnih sistema',
      cardLine: 'Otvoren API za kase, fiskalne veze u testnom načinu',
      eyebrow: 'Novo · Povezivanje',
      h1: 'Otvorena vrata za vašu kasu i fiskalni sistem iza nje',
      lede: 'Svaki proizvođač kase može se jednom povezati s tirumijem; tada narudžbe, plaćanja i zatvaranja dana mogu stizati na kasu, a kasa može vratiti ture i brojeve računa. Fiskalne veze su napravljene i isprobane samo na testnim sistemima. Novo: još ništa nije povezano ni u jednom lokalu.',
      shot: {
        screen: 'admin-31-connections',
        alt: 'Povezivanje: primjer kase u oblaku s adresom za webhook, dugmad za dodavanje kase ili programa u lokalu, i fiskalni računi podešeni na certificirani fiskalni uređaj.',
        caption: 'Stranica za povezivanje u upravi',
      },
      feature: {
        kind: 'flow',
        h2: 'Ko šta radi kad je kasa povezana',
        intro: 'tirumi vodi narudžbu. Prodaju vodi vaša kasa i certificirani fiskalni uređaj.',
        laneTirumi: 'tirumi',
        laneYours: 'Vaša kasa i fiskalni uređaj',
        steps: [
          { who: 'tirumi', title: 'Narudžba je poslana', text: 'Od gosta ili konobara, s telefona.' },
          { who: 'tirumi', title: 'Stiže na vašu kasu', text: 'Kao potpisana poruka, ili preko programa na računaru u lokalu.' },
          { who: 'yours', title: 'Prodaja se fiskalizira', text: 'Vaša kasa i certificirani uređaj izdaju račun.' },
          { who: 'yours', title: 'Broj se vraća', text: 'Kasa javi broj računa; tirumi ga čuva uz plaćanje.' },
        ],
        planned: 'Fiskalne veze za Hrvatsku, Srbiju i Republiku Srpsku isprobane su samo na testnim sistemima i isključene su za svaki lokal. tirumi ne izdaje fiskalne račune ni u jednoj zemlji.',
        shot: { screen: 'admin-31-fiscal-panel', alt: 'Fiskalni računi, Federacija BiH: račune izdaje vaš certificirani fiskalni uređaj, osoblje pri plaćanju upiše broj računa, a tirumi tamo ne izdaje fiskalne račune.', caption: 'Fiskalne postavke za lokal u Federaciji BiH' },
      },
      pointsTitle: 'Šta je napravljeno',
      points: [
        { title: 'Otvoren API za kase', text: 'Objavljen i opisan: otvaranje računa, čitanje, slanje ture u kuhinju, povezivanje stavki menija, javljanje broja računa.' },
        { title: 'Potpisane poruke', text: 'Narudžbe, plaćanja, storna i zatvaranja dana šalju se potpisani i ponovo se šalju do oko 14 sati ako se kasa ne javi.' },
        { title: 'Program u lokalu', text: 'Mali program na računaru u lokalu, za kase i fiskalne uređaje koji su tu, a ne u oblaku.' },
        { title: 'Sigurno ponavljanje', text: 'Svaki upis nosi ključ, napravljen tako da ponovljena poruka ne napravi drugu narudžbu ni drugi račun.' },
        { title: 'Fiskalne veze u testnom načinu', text: 'Srbija (testno okruženje odobrenog fiskalnog servisa u oblaku) i Republika Srpska (testno okruženje) prodaju predaju odobrenom fiskalnom sistemu lokala. Hrvatska: gdje softver blagajne fiskalizira svaki račun certifikatom lokala, veza je napravljena za to i isprobana samo na testnom servisu Porezne uprave; tirumi danas Poreznoj upravi ništa ne šalje. Federacija BiH: veza preko koje bi Tring fiskalni uređaj štampao račun za svako plaćanje je napravljena, još nije radila na Tring uređaju i zaključana je dok Porezna uprava ne da pisano mišljenje. Sve su isključene za svaki lokal.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i testirano, ali nije povezano ni s jednom kasom ni fiskalnim sistemom u nekom lokalu.',
        'Fiskalne veze rade samo u testnom načinu i isključene su za svaki lokal. Veza s Tringom za Federaciju BiH ostaje zaključana dok ne stignu pisano mišljenje Porezne uprave i Tringovi uslovi.',
        'tirumi ne izdaje fiskalne račune ni u jednoj zemlji. U Federaciji BiH račun izdaje vaš certificirani uređaj, a osoblje upiše njegov broj.',
        'Proizvođač kase mora napraviti svoj dio veze; API je otvoren za svakog od njih.',
      ],
      faqTitle: 'Pitanja o povezivanju',
      faq: [
        { q: 'Koje kase se mogu povezati?', a: 'Svaka kasa čiji proizvođač napravi vezu prema otvorenom API-ju. Još nijedna nije povezana u nekom lokalu.' },
        { q: 'Hoće li tirumi fiskalizirati moju prodaju?', a: 'Ne. tirumi nije fiskalni uređaj. U Federaciji BiH račun uvijek izdaje vaš certificirani uređaj; veza koja bi prodaju slala Tring fiskalnom uređaju je napravljena i zaključana dok Porezna uprava ne da pisano mišljenje. U Srbiji i Republici Srpskoj veza prodaju predaje odobrenom fiskalnom sistemu lokala; isprobana je samo u testnom načinu i isključena je. Za Hrvatsku, gdje softver blagajne fiskalizira svaki račun certifikatom lokala, veza je napravljena za to, isprobana samo na testnom servisu Porezne uprave i isključena za svaki lokal: tirumi danas Poreznoj upravi ništa ne šalje.' },
        { q: 'Mora li moja kasa biti u oblaku?', a: 'Ne mora. Kasa na računaru u lokalu može s tirumijem razgovarati preko programa u lokalu.' },
        { q: 'Kako su veze zaštićene?', a: 'Svaka kasa dobija svoj token, poruke su potpisane, a tajni ključevi se čuvaju u posebnom spremištu, ne u postavkama.' },
      ],
      related: ['till', 'till-basics', 'analytics'],
    },

    stock: {
      meta: {
        title: 'Zalihe, normativi i trošak namirnica za restorane | tirumi',
        description:
          'Normativ za svako jelo, primka sa otpremnice, popis i otpis. Svaka prodaja skida zalihe, a trošak namirnica ulazi u vaše brojke o meniju.',
      },
      name: 'Zalihe i normativi',
      cardLine: 'Normativi, primke, popis, trošak namirnica',
      eyebrow: 'Novo · Zalihe i normativi',
      h1: 'Znajte koliko vas košta svako jelo i šta je nestalo',
      lede: 'Upišite šta troši jedna porcija svakog jela. Svaka prodaja to onda skine sa zaliha, primka vrati robu po cijeni koju ste platili, a popis pokaže razliku. Ovo je evidencija zaliha za vašu kontrolu; knjige vodi vaš računovođa. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'admin-32-inventory-stock',
        alt: 'Ekran zaliha: koliko ima namirnica, koliko vrijede zalihe, koliko ih je pri kraju, i svaka namirnica s mjestom, dobavljačem, cijenom po jedinici i stanjem.',
        caption: 'Zalihe: šta imaju kuhinja i šank',
      },
      feature: {
        kind: 'gallery',
        h2: 'Od otpremnice do troška namirnica',
        intro: 'Šta jelo troši, šta je stiglo, koliko vas košta i fajlovi koje traži vaš računovođa.',
        items: [
          {
            title: 'Normativ za svako jelo',
            text: 'Šta troši jedna porcija, u gramima, litrima ili komadima, s otpadom ako želite. Dodatak poput zobenog mlijeka može dodati namirnicu ili zamijeniti neku iz jela. Trošak porcije prati vašu prosječnu nabavnu cijenu.',
            shot: { screen: 'admin-33-recipe-panel', alt: 'Normativ burgera: trošak jedne porcije u odnosu na cijenu bez PDV-a, i prva namirnica, mljevena junetina, 150 g, s troškom po porciji.', caption: 'Normativ i trošak jedne porcije' },
          },
          {
            title: 'Primka sa otpremnice',
            text: 'Upišite otpremnicu ili fakturu dobavljača stavku po stavku: količinu, cijenu bez PDV-a i stopu PDV-a. Kad je proknjižite, zalihe se povećaju i prosječna nabavna cijena se ažurira. Proknjižena primka se ispravlja stornom, uz razlog.',
            shot: { screen: 'admin-34-goods-in-panel', alt: 'Proknjižena primka od dobavljača kafe: kafa u zrnu, šećer, kola i voda, svaka stavka s količinom, cijenom po jedinici i PDV-om, i iznosi bez PDV-a, PDV i ukupno.', caption: 'Proknjižena primka' },
          },
          {
            title: 'Trošak namirnica po jelu',
            text: 'Trošak kao udio u prodaji bez PDV-a, po kategoriji i po jelu; prva su jela koja vas koštaju najveći dio cijene. Analiza menija tada koristi trošak iz normativa umjesto procjene.',
            shot: { screen: 'admin-36-food-cost-panel', alt: 'Trošak namirnica za 28 dana: udio u prodaji za svaku kategoriju, od doručka do hladnih pića.', caption: 'Trošak namirnica po kategoriji' },
          },
          {
            title: 'Fajlovi za računovođu',
            text: 'Primke, stanje zaliha i otpisi kao CSV fajlovi za tabelu, s tačkom-zarezom i decimalnim zarezom. Razlike koje je popis našao preuzimaju se iz samog popisa.',
            shot: { screen: 'admin-36-accountant-panel', alt: 'Za računovođu: primke, stanje zaliha i otpisi, svaki za preuzimanje kao CSV fajl za izabrani period.', caption: 'CSV fajlovi za računovođu' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Namirnice i mjesta', text: 'Ono što kupujete, svaka namirnica u jednoj jedinici, na šanku, u kuhinji ili u magacinu, s dobavljačem od kojeg je kupujete.' },
        { title: 'Zalihe prate prodaju', text: 'Svaka prodaja jela s normativom skine njegove namirnice sa zaliha. Stavka otkazana prije nego što ju je kuhinja počela vrati ih.' },
        { title: 'Popis', text: 'Popisujete jedno mjesto po jedno, redom kako stoje police; sve se snima dok upisujete. Kad proknjižite popis, vidite razliku u odnosu na evidenciju, a proknjiženi popis ostaje kakav je bio.' },
        { title: 'Otpis uz razlog', text: 'Lom, kvar, piće ili obrok za osoblje: svaki otpis se čuva s tim ko ga je napravio i zašto.' },
        { title: 'Upozorenje kad je pri kraju', text: 'Za svaku namirnicu odredite donju granicu. Ono što je pri kraju je označeno, prebrojano na kartici Zalihe i na jedan dodir uz filter „pri kraju ili ispod nule“.' },
        { title: 'Rasprodano kad nestane', text: 'Isključeno dok ga ne uključite. Tada se jelo čiji normativ traži namirnicu kojoj je stanje nula označi kao rasprodano i vrati se kad primka ili popis donesu robu.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Evidencija zaliha za vašu kontrolu. tirumi ne vodi vaše knjige i ništa ne prijavljuje poreznoj upravi; to radi vaš računovođa.',
        'Zalihe pomjera samo prodaja kroz tirumi; prodaja otkucana samo na drugoj kasi ih ne pomjera.',
        'Jelo se, dok to ne promijenite, prodaje i kad neka namirnica dođe do nule, a stanje može otići ispod nule do sljedećeg popisa, kao na pravom šanku.',
        'Ekrani za zalihe su zasad na engleskom.',
      ],
      faqTitle: 'Pitanja o zalihama i normativima',
      faq: [
        { q: 'Je li ovo knjigovodstveni program?', a: 'Nije. Ovo je evidencija zaliha za vašu kontrolu. Knjige vodi vaš računovođa; tirumi mu daje CSV fajlove s primkama, stanjem zaliha i otpisima.' },
        { q: 'Moram li napisati normativ za svako jelo?', a: 'Ne morate. Počnite sa šankom ili s jelima koja su najvažnija. Jelo bez normativa ne pomjera zalihe, a njegov trošak i dalje možete upisati ručno.' },
        { q: 'Šta se desi kad nestane neke namirnice?', a: 'Jelo se, ako ništa ne promijenite, i dalje prodaje, a stanje ide ispod nule do sljedećeg popisa. Ako to uključite, jelo kojem treba ta namirnica bude rasprodano dok roba ne stigne ili je ne popišete.' },
        { q: 'Kako da ispravim primku?', a: 'Nacrt možete mijenjati ili obrisati. Proknjižena primka se stornira uz razlog, čime se njena roba skine sa zaliha; onda je proknjižite ponovo, ispravnu.' },
        { q: 'Jesu li nabavne cijene s PDV-om ili bez?', a: 'Bez PDV-a. Lokal koji nije u sistemu PDV-a može podesiti da trošak uključuje PDV koji plaća.' },
      ],
      related: ['analytics', 'daily-menu', 'till-basics'],
    },

    pickup: {
      meta: {
        title: 'Narudžbe za ponijeti, s terminom preuzimanja | tirumi',
        description:
          'Gosti naruče za ponijeti preko linka ili QR koda, izaberu termin za danas ili neki naredni dan i plate kad preuzmu. Kuhinja vidi PICKUP, ime i vrijeme.',
      },
      name: 'Za ponijeti i preuzimanje',
      cardLine: 'Naruči unaprijed, izaberi termin, preuzmi',
      eyebrow: 'Novo · Za ponijeti i preuzimanje',
      h1: 'Narudžbe za ponijeti koje stižu s vremenom preuzimanja',
      lede: 'Gosti otvore vaš link za narudžbe za ponijeti ili skeniraju kod na ulazu, izaberu jela i termin preuzimanja, danas ili neki naredni dan koji dozvolite, a plate na šanku kad preuzmu. Kuhinja počne na vrijeme, a šank vidi šta je spremno. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'guest-25-pickup-checkout',
        alt: 'Narudžba za ponijeti na telefonu: dva jela, „što prije“ ili termin preuzimanja iz mreže termina, i iznos za plaćanje.',
        caption: 'Gost bira termin',
      },
      feature: {
        kind: 'gallery',
        h2: 'Od telefona gosta do šanka',
        intro: 'Gostu ne trebaju aplikacija ni nalog; vaše osoblje radi na ekranima koje već koristi.',
        items: [
          {
            title: 'Meni za ponijeti',
            text: 'Otvara se s vaše web stranice, preko QR koda na ulazu ili na šanku, ili iz menija za goste. Piše kad sljedeća narudžba može biti gotova, a jelo izvan svog vremena menija pokazuje kad se služi.',
            shot: { screen: 'guest-24-pickup-menu', alt: 'Meni za ponijeti na telefonu: gotovo za oko 15 minuta, jela sa slikama i cijenama, a jela za doručak označena kao dostupna sutra od 07:00.', caption: 'Meni za ponijeti' },
          },
          {
            title: 'Gost prati narudžbu',
            text: 'Primljeno, priprema se, spremno za preuzimanje, preuzeto. Stranica se sama osvježava i pokazuje broj koji gost pokaže na šanku i koliko treba platiti.',
            shot: { screen: 'guest-26-pickup-status', alt: 'Narudžba za ponijeti na telefonu gosta: veliki broj narudžbe, „počinjemo na vrijeme za 19:30“, četiri koraka i iznos za plaćanje pri preuzimanju.', caption: 'Stranica narudžbe za gosta' },
          },
          {
            title: 'Spisak na šanku',
            text: 'Prvo spremne narudžbe, zatim ono što kuhinja priprema, pa kasnije. Označite narudžbu kao spremnu, naplatite, označite da je preuzeta, nazovite gosta ili pauzirajte nove narudžbe na 15, 30 ili 60 minuta.',
            shot: { screen: 'waiter-07-pickup-counter', alt: 'Spisak narudžbi za ponijeti na telefonu: jedna spremna za preuzimanje s dugmetom za naplatu, i jedna za kasnije s vremenom kad je kuhinja dobije.', caption: 'Spisak narudžbi za ponijeti na šanku' },
          },
          {
            title: 'Termini i kapacitet koje odredite vi',
            text: 'Sati preuzimanja za svaki dan, dužina termina, koliko narudžbi ili stavki termin prima, najranije preuzimanje, kad kuhinja počinje i koliko dana unaprijed gosti mogu naručiti.',
            shot: { screen: 'admin-37-capacity-panel', alt: 'Termini i kapacitet: termini od 15 minuta, samo danas, 6 narudžbi po terminu, najranije za 15 minuta, kuhinja počinje 10 minuta prije, i traži se broj telefona.', caption: 'Termini i kapacitet' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Narudžba unaprijed', text: 'Samo za danas ili do sedam dana unaprijed. Svaki dan ima svoje sate preuzimanja i svoj kapacitet.' },
        { title: 'Kuhinja počinje na vrijeme', text: 'Narudžba za kasnije stigne u kuhinju onoliko minuta prije termina koliko odredite, a na tiketu umjesto stola piše PICKUP (preuzimanje), s vremenom i imenom gosta.' },
        { title: 'Pun termin ostaje pun', text: 'Termin prima onoliko narudžbi ili stavki koliko dozvolite. Pun termin se ne može izabrati, a server to ponovo provjeri kad se narudžba pošalje.' },
        { title: 'Plaća se pri preuzimanju', text: 'Gotovinom ili karticom na vašem terminalu na šanku, uz isti ekran za naplatu kao za sto. Gosti ne plaćaju telefonom.' },
        { title: 'Pauza kad je gužva', text: 'Jedan dodir zaustavi nove narudžbe za ponijeti na 15, 30 ili 60 minuta. Gosti i dalje mogu čitati meni.' },
        { title: 'Isti meni, isto rasprodano', text: 'Cijene, dodaci, vremena menija i rasprodana jela isti su kao za stolovima.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Nema dostave: gosti sami preuzimaju narudžbu.',
        'Nema plaćanja telefonom: gosti plaćaju na šanku, gotovinom ili karticom na vašem terminalu.',
        'Ime i broj telefona gosta koriste se samo za tu narudžbu i brišu se nakon 90 dana.',
        'Narudžbe za ponijeti uključuju se za svaki lokal pod Funkcijama. Stranica za narudžbe za ponijeti je na bosanskom, engleskom i arapskom, kao i meni za goste.',
      ],
      faqTitle: 'Pitanja o narudžbama za ponijeti',
      faq: [
        { q: 'Treba li gostima aplikacija?', a: 'Ne treba. Stranica za narudžbe za ponijeti otvara se u pregledniku telefona preko linka ili QR koda. Gost ostavi ime, i broj telefona ako ga tražite.' },
        { q: 'Mogu li gosti naručiti za sutra?', a: 'Mogu, ako to dozvolite: od samo danas do sedam dana unaprijed, svaki dan sa svojim satima preuzimanja i kapacitetom.' },
        { q: 'Kako kuhinja zna kad da počne?', a: 'Narudžba za kasnije stigne u kuhinju onoliko minuta prije termina preuzimanja koliko odredite. Na tiketu piše PICKUP, s vremenom i imenom gosta.' },
        { q: 'Mogu li gosti platiti preko interneta?', a: 'Ne mogu. Plaćaju kad preuzmu, gotovinom ili karticom na vašem terminalu, a osoblje to upiše.' },
        { q: 'Ima li dostave?', a: 'Nema. tirumi radi narudžbe za ponijeti i preuzimanje; gost sam preuzme narudžbu.' },
      ],
      related: ['ordering', 'kitchen', 'till-basics'],
    },

    onboarding: {
      meta: {
        title: 'Uvoz menija i priprema za otvaranje | tirumi',
        description:
          'Uvezite meni iz Excela, CSV-a, izvoza artikala s vaše kase, PDF-a ili teksta, provjerite svako jelo prije snimanja i pratite jedan spisak do prve narudžbe.',
      },
      name: 'Uvoz menija i početak rada',
      cardLine: 'Od vašeg menija do prve narudžbe',
      eyebrow: 'Novo · Uvoz menija i početak rada',
      h1: 'Od vašeg menija do prve narudžbe za jedan dan',
      lede: 'Učitajte ono što već imate: Excel, CSV, izvoz artikala s vaše kase, PDF ili običan tekst. Svako jelo provjerite prije nego što se išta snimi. Onda vas jedan spisak vodi kroz stolove, QR kodove, osoblje, ekran u kuhinji i probnu narudžbu do otvaranja. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'admin-40-import-review',
        alt: 'Provjera uvezenog menija: zalijepljeni tekst lijevo, a desno svako pronađeno jelo s cijenom, kuhinjom ili šankom, kategorijom i odjeljkom, da se ispravi prije uvoza.',
        caption: 'Provjera uvezenog menija',
      },
      feature: {
        kind: 'gallery',
        h2: 'Tri ekrana između vas i prve narudžbe',
        intro: 'Svaki pokazuje šta je urađeno, a šta je ostalo.',
        items: [
          {
            title: 'Provjerite svako jelo',
            text: 'Svako jelo stigne s cijenom, odjeljkom i mjestom pripreme, označeno kao sigurno ili za provjeru. Ispravite naziv ili cijenu, ili izostavite red. Jela koja već imate u meniju su označena, a ponovni uvoz istog fajla ništa ne dodaje dvaput.',
            shot: { screen: 'admin-40-review-panel', alt: 'Uvezena jela s cijenom, kuhinjom ili šankom, kategorijom i odjeljkom; espresso koji je već u meniju po drugoj cijeni, s linkom za promjenu cijene.', caption: 'Svako jelo, prije snimanja' },
          },
          {
            title: 'Spremni za otvaranje',
            text: 'Radno vrijeme, meni, stolovi i prostori, QR kodovi na stolovima, osoblje s PIN-om, ekran ili štampač u kuhinji, probna narudžba i otvaranje. Svaki korak pokazuje dokle ste stigli, prema onome što ste već podesili.',
            shot: { screen: 'admin-38-get-ready-panel', alt: 'Spisak „Spremni za otvaranje“: radno vrijeme još nije postavljeno, a meni je gotov, s jelima i kategorijama.', caption: 'Spisak za otvaranje' },
          },
          {
            title: 'Uključite samo ono što koristite',
            text: 'Narudžbe za ponijeti, vremena menija, brojanje porcija, spisak gostiju, kartica s pečatima i drugo imaju svoj prekidač i jednu rečenicu o tome šta rade. Funkcija koja čeka pravni korak ostaje zaključana i piše zašto.',
            shot: { screen: 'admin-42-features-panel', alt: 'Stranica Funkcije: konobari primaju narudžbe, jedna korpa po stolu i narudžbe za ponijeti, svaka uključena, s rečenicom o tome šta radi.', caption: 'Funkcije' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Excel, CSV, izvoz s kase, PDF ili tekst', text: 'Fajl se čita u vašem pregledniku, ne šalje se na server, a cijene napisane kao 8,50 KM se razumiju.' },
        { title: 'Slika, kad se uključi', text: 'Može se pročitati i slika štampanog menija ili table, kad onaj ko vodi vaš tirumi postavi AI ključ. Slika se ne čuva, a njeni redovi su označeni za provjeru.' },
        { title: 'Alergeni se predlažu, ne upisuju', text: 'Uvoz predlaže alergene iz naziva i opisa jela; svaki potvrđujete vi.' },
        { title: 'Prijevodi poslije', text: 'Nakon uvoza zatražite mašinski prijevod na druge jezike menija. Označen je kao mašinski prijevod, da ga pregledate.' },
        { title: 'Probna narudžba', text: 'Naručite jedno jelo za slobodnim stolom, kao gost, i gledajte kako stiže u kuhinju. Poslije se otkaže, ne dira novac ni zalihe, a u dnevnom izvještaju vidi se kao jedna otkazana narudžba.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        '„Za jedan dan“ podrazumijeva da je vaš meni u fajlu ili dokumentu i da znate svoje stolove; štampač narudžbi, ako ga želite, kupuje se posebno.',
        'Za čitanje slike treba AI ključ koji postavi onaj ko vodi vaš tirumi. Excel, CSV, PDF s tekstom i zalijepljen tekst rade i bez njega.',
        'Skenirani PDF nema teksta za čitanje, pa ide preko čitača slika.',
        'Cijeli meni može se zamijeniti samo dok gosti iz njega još nisu naručivali; poslije toga uvoz dodaje u postojeći meni.',
      ],
      faqTitle: 'Pitanja o početku rada',
      faq: [
        { q: 'Koje fajlove mogu uvesti?', a: 'Excel, CSV, izvoz artikala s vaše kase, PDF s tekstom ili tekst koji zalijepite. Za sliku ili skenirani PDF treba čitač slika, a za njega AI ključ.' },
        { q: 'Snima li se išta prije nego što provjerim?', a: 'Ne. Ništa se ne snima dok ne pregledate jela i ne pritisnete Uvezi.' },
        { q: 'Hoće li sam upisati alergene?', a: 'Samo ih predlaže iz naziva i opisa jela. Svaki potvrđujete vi, jer vi znate šta ide u jelo.' },
        { q: 'Moram li koristiti sve funkcije?', a: 'Ne morate. Većina funkcija ostaje isključena dok je ne uključite pod Funkcijama, a svaka prvo kaže šta radi.' },
      ],
      related: ['digital-menu', 'languages', 'kitchen'],
    },

    'print-safety': {
      meta: {
        title: 'Štampanje tiketa za kuhinju uz upozorenja | tirumi',
        description:
          'tirumi prati svaki tiket za kuhinju i šank. Kad štampač zakaže, pokuša ponovo, prebaci tiket na rezervni štampač i upozori osoblje dok neko ne reaguje.',
      },
      name: 'Sigurnost štampe',
      cardLine: 'Ponovni pokušaj, rezervni štampač, upozorenje',
      eyebrow: 'Novo · Sigurnost štampe',
      h1: 'Kad se tiket ne odštampa, neko to zna',
      lede: 'tirumi prati svaki tiket za kuhinju i šank dok štampač ne potvrdi da ga je odštampao. Kad štampač zakaže, tiket se šalje ponovo ili prebacuje na rezervni štampač. Kad ga ništa ne odštampa, ekran u kuhinji, telefoni konobara i uprava pokazuju upozorenje sa zvukom dok ga neko ponovo ne odštampa ili označi kao riješeno. Novo: napravljeno i testirano, još nije isprobano na pravom štampaču u lokalu.',
      shot: {
        screen: 'admin-43-print-safety',
        alt: 'Sigurnost štampe dok je štampač na šanku van mreže: tiket koji nije odštampan, s dugmadima za ponovnu štampu i „riješeno“, i svaki štampač sa svojim stanjem.',
        caption: 'Sigurnost štampe u upravi',
      },
      feature: {
        kind: 'gallery',
        h2: 'Gdje osoblje to vidi',
        intro: 'Isto upozorenje na ekranu u kuhinji, na telefonima konobara i u upravi, i stanje svakog štampača na jednom mjestu.',
        items: [
          {
            title: 'Na ekranu u kuhinji',
            text: 'Upozorenje stoji iznad narudžbi, s dugmadima „Ponovo štampaj“ i „Označi kao riješeno“, a u zaglavlju piše koji štampač nije na mreži. Kuhari mogu dalje pripremati sa ekrana.',
            shot: { screen: 'kitchen-06-alert-panel', alt: 'Ekran u kuhinji: tiket koji nije odštampan, s dugmadima za ponovnu štampu i „riješeno“, i obavijest da štampač na šanku nije na mreži, iznad kolona nove, u pripremi i spremne.', caption: 'Upozorenje na ekranu u kuhinji' },
          },
          {
            title: 'Svi štampači na jednom mjestu',
            text: 'Na mreži ili ne, kad se zadnji put javio i štampao, greške danas i probna stranica. Ono što traži čovjeka je na vrhu.',
            shot: { screen: 'admin-43-printers-panel', alt: 'Traži pažnju: tiket koji nije odštampan. Štampači: onaj na šanku van mreže, onaj u kuhinji na mreži, svaki sa zadnjim štampanjem i dugmetom za probnu stranicu.', caption: 'Štampači i ono što traži pažnju' },
          },
          {
            title: 'Vaša pravila za svako mjesto',
            text: 'Rezervni štampač, prozor za zajedničko štampanje, koliko čekati da štampač potvrdi i koliko ponovnih pokušaja prije rezervnog.',
            shot: { screen: 'admin-43-rules-panel', alt: 'Ako štampač zakaže, za kuhinju i šank: rezervni štampač, prozor za zajedničko štampanje, čekanje na potvrdu štampača i broj pokušaja prije rezervnog.', caption: 'Ako štampač zakaže' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Svaki tiket se prati', text: 'Čeka, poslan, odštampan ili nije uspio. Mrežni štampač sam potvrdi svaki posao, a tiket koji nije potvrđen na vrijeme računa se kao neuspio.' },
        { title: 'Rezervni štampač za svako mjesto', text: 'Kuhinja i šank mogu imati svaki svoj rezervni štampač. Tiket koji nije mogao biti odštampan prelazi na njega jednom.' },
        { title: 'Ponovni pokušaj kad štampač javi grešku', text: 'Nestalo papira ili otvoren poklopac: tiket se šalje ponovo nakon 15, pa nakon 45 sekundi, a onda prelazi na rezervni.' },
        { title: 'Jedno upozorenje na svakom ekranu osoblja', text: '„Tiket za sto 5 nije odštampan“, na jeziku uređaja, s dugmadima za ponovnu štampu i „riješeno“, i zvukom koji se ponavlja dok je upozorenje otvoreno.' },
        { title: 'Narudžbe štampane zajedno', text: 'Ako želite: narudžbe za jedno mjesto koje stignu u prozoru do 60 sekundi štampaju se kao jedan tiket. Ekran svaku narudžbu pokaže odmah.' },
        { title: 'Stanje i historija', text: 'Stanje svakog štampača, broj tiketa koji danas nisu odštampani na početnoj stranici uprave, a svaka greška, premještanje i ponovna štampa u evidenciji izmjena.' },
      ],
      sections: [
        {
          h2: 'Šta se dešava kad štampač otkaže usred smjene',
          paras: [
            'Mrežni štampač se javlja svakih nekoliko sekundi. Kad ćuti minut, svi ekrani osoblja pokažu da nije na mreži.',
            'Tiket koji nikad nije primio prelazi na rezervni štampač, ako ste ga odredili, a inače otvara upozorenje. Tiket za koji je štampač javio grešku, na primjer kad je nestalo papira, prvo se šalje ponovo.',
            'Tiket koji je štampač preuzeo, a nikad nije potvrdio, možda je odštampan. tirumi ga ne štampa ponovo sam: otvara upozorenje, da neko pogleda prije ponovne štampe. Ponovljeni tiket nosi oznaku REPRINT s prvobitnim vremenom.',
            'Upozorenje ostaje dok neko ponovo ne odštampa tiket ili ga označi kao riješen. Kad se štampač vrati, tiketi koje je propustio za narudžbe koje se još pripremaju odštampaju se jednom, a njihova upozorenja se sama zatvore.',
          ],
        },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i testirano na bazi i ekranima, ali još nije isprobano na pravom štampaču Star ili Epson u lokalu.',
        'Ponovni pokušaji, rezervni štampač i zajedničko štampanje rade s mrežnim štampačima (Epson Server Direct Print ili Star CloudPRNT), koji se kupuju posebno. S tabletom koji štampa preko Bluetootha ili USB-a, tiket koji niko ne odštampa ipak otvara upozorenje.',
        'Štampač koji se vrati odštampa samo propuštene tikete za narudžbe koje se još pripremaju, stare do 20 minuta; starije ostaju u upozorenju.',
        'Upozorenje na zaključanom telefonu podešava se za svaki lokal.',
        'Ekrani za osoblje su na engleskom; upozorenje o štampi prati jezik uređaja: engleski, bosanski ili arapski.',
      ],
      faqTitle: 'Pitanja o štampanju',
      faq: [
        { q: 'Treba li mi drugi štampač?', a: 'Ne treba. Bez njega tiket koji se ne može odštampati otvara upozorenje. S njim tiket prvo prelazi na rezervni štampač.' },
        { q: 'Može li se tiket odštampati dvaput?', a: 'Ne sam od sebe. Tiket koji je možda već odštampan ne šalje se ponovo automatski: odlučuje čovjek, a ponovljeni tiket nosi oznaku REPRINT s prvobitnim vremenom.' },
        { q: 'S kojim štampačima radi?', a: 'S mrežnim štampačima za narudžbe koji podržavaju Epson Server Direct Print ili Star CloudPRNT, 80 ili 58 mm, koji se kupuju posebno. Još nije isproban na pravom štampaču u lokalu.' },
        { q: 'Ostaje li zapis?', a: 'Ostaje. Greške, prelazak na rezervni štampač, ponovna štampa i upozorenja označena kao riješena upisuju se u evidenciju izmjena.' },
      ],
      related: ['kitchen', 'waiter', 'onboarding'],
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
      'Naručite za ponijeti s terminom preuzimanja i pogledajte narudžbu na spisku na šanku',
      'Iz kontrola dema isključite štampač na šanku i gledajte kako upozorenje stiže na svaki ekran',
      'Otvorite zalihe i normative: trošak normativa, primku, popis i trošak namirnica',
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
        'Šta web stranica tirumi prikuplja preko formi i besplatne provjere web stranice, zašto i na kojoj osnovi, ko to obrađuje, koliko dugo čuvamo podatke i koja su vaša prava.',
    },
    name: 'Privatnost',
    h1: 'Obavijest o privatnosti',
    updated: 'Posljednja izmjena 30. novembra 2026.',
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
          'Ono što upišete u formu „Zakažite demo“: ime, lokal, grad, e-mail, po želji broj telefona i poruku, vrstu lokala i kako ste čuli za nas.',
          'Ako koristite besplatnu provjeru web stranice: adresu koju provjeravate i zapis napravljen od vaše IP adrese (vidi „Provjera web stranice“ ispod). Ako pošaljete i formu „Mi to možemo popraviti“: vaše ime i telefon ili e-mail.',
          'Stranica ne postavlja kolačiće i nema skripti za oglase ni praćenje. Web hosting zbog sigurnosti čuva uobičajene zapise servera (na primjer IP adresu i vrijeme zahtjeva).',
        ],
      },
      {
        h2: 'Provjera web stranice',
        paras: [
          'Adresu koju provjeravate preuzima naš alat za provjeru i šalje je servisu Google PageSpeed Insights.',
          'Rezultat (provjerena adresa i njene ocjene, bez sadržaja stranice) koristimo ponovo 24 sata, a brišemo ga nakon 30 dana.',
          'Da ograničimo broj provjera, čuvamo zapis napravljen od vaše IP adrese i dana: hash sa solju koji ne možemo vratiti u adresu. Čuvamo ga najduže 2 dana.',
          'Ako zatražite da vam popravimo stranicu preko forme „Mi to možemo popraviti“, dobijamo i vaše ime, telefon ili e-mail, provjerenu adresu i njene ocjene. Čuvamo ih kao zahtjeve za demo.',
        ],
      },
      {
        h2: 'Zašto ih koristimo',
        paras: [
          'Da odgovorimo na vaš zahtjev, dogovorimo demo ili vam se javimo u vezi s vašom web stranicom, kako ste i tražili, te da radi provjera web stranice koju koristite. Vaše podatke ne prodajemo niti ih koristimo u druge marketinške svrhe.',
        ],
      },
      {
        h2: 'Pravni osnov',
        paras: [
          'Forme „Zakažite demo“ i „Mi to možemo popraviti“: koraci koje ste tražili prije mogućeg ugovora i naš legitimni interes da odgovaramo na poslovne upite.',
          'Provjera web stranice: naš legitimni interes da pružimo alat koji koristite i spriječimo zloupotrebu.',
          'Zapisi servera: naš legitimni interes za sigurnost.',
        ],
      },
      {
        h2: 'Obrađivači i prijenos podataka',
        paras: [
          'Netlify, Inc. (SAD) hostuje ovu stranicu, njene forme, provjeru web stranice i njeno pohranjivanje. Poruke iz formi prosljeđuju se na naš e-mail, pa ih prima i naš pružalac e-maila. Podaci iz formi čuvaju se kod Netlifyja i u našem sandučetu.',
          'Google prima adresu koju provjeravate, za PageSpeed Insights.',
          'Podaci koje obrađuju Netlify i Google mogu napustiti Bosnu i Hercegovinu i EU; [zaštitu treba potvrditi advokat].',
        ],
      },
      {
        h2: 'Koliko dugo ih čuvamo',
        paras: [
          'Podaci iz formi: najduže 24 mjeseca od posljednjeg kontakta, osim ako postanete korisnik ili ranije zatražite brisanje.',
          'Provjera web stranice: rezultat se briše nakon 30 dana, a zapis napravljen od vaše IP adrese nakon najviše 2 dana.',
        ],
      },
      {
        h2: 'Vaša prava',
        paras: [
          'Možete tražiti uvid u svoje podatke, ispravku ili brisanje, ograničenje njihove upotrebe ili da ih dobijete u datoteci koja se može koristiti, i možete se usprotiviti njihovoj upotrebi. Ako ste dali pristanak, možete ga povući u bilo kojem trenutku. Pišite na kerim@horalix.com. U Bosni i Hercegovini možete se žaliti i Agenciji za zaštitu ličnih podataka (AZLP).',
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
