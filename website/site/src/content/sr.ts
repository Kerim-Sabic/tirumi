import type { SiteCopy } from './types';
import { toolSr } from './tool-sr';

/**
 * Srpski tekst, latinica, ekavica, napisan za vlasnike i menadžere kafića i restorana u Srbiji.
 * Isti podaci i ograničenja kao en.ts i bs.ts, ali srpski pojmovi i srpski zakon.
 * Pravila (docs/plans/website.md, „Copy rules“):
 * - nikad ne tvrditi da tirumi izdaje fiskalne račune ni da je fiskalni uređaj, ESIR ili PFR;
 * - nema plaćanja karticom na telefonu gosta (online plaćanje nije uključeno);
 * - nikad „prvi“, „jedini“ ni „first“/„only“; bez izmišljenih brojki, kupaca ili ocena;
 * - meni za goste je na bosanskom, engleskom i arapskom; srpski gosti čitaju bosanski meni.
 * Zakon: Zakon o fiskalizaciji („Službeni glasnik RS“, 153/2020, s izmenama 96/2021, 138/2022,
 * 80/2026), proveren 29. 11. 2026. na sajtu Poreske uprave (eFiskalizacija). Datum početka primene
 * nije potvrđen, pa se ne navodi.
 */
export const sr: SiteCopy = {
  ui: {
    skip: 'Preskoči na sadržaj',
    nav: { services: 'Usluge', demo: 'Demo', about: 'O nama', contact: 'Kontakt', menu: 'Meni', close: 'Zatvori' },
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
      blurb: 'QR poručivanje, ekrani za kuhinju, obaveštenja za konobare i pregled za vlasnika, za kafiće i restorane. Napravljeno u Sarajevu.',
      services: 'Usluge',
      company: 'Kompanija',
      legal: 'Pravne informacije',
      tools: 'Besplatni alati',
      builtIn: 'Napravljeno u Sarajevu, Bosna i Hercegovina',
      placeholderDomain: '',
      generatedNote:
        'Ekrani proizvoda prikazuju Casa Demo, izmišljeni restoran s izmišljenim podacima. 3D scena sa stolom je generisana slika; njen QR kod se ne može skenirati.',
    },
    notFound: {
      title: 'Stranica nije pronađena',
      text: 'Ova stranica ne postoji ili je premeštena. Na početnoj stranici je sve što tirumi radi.',
      home: 'Na početnu stranicu',
    },
  },

  home: {
    meta: {
      title: 'tirumi: QR meni i poručivanje za kafiće i restorane',
      description:
        'Gosti skeniraju kod, poručuju, zovu konobara i traže račun. Kuhinja, šank i konobari vide svaki zahtev odmah. Napravljeno u Sarajevu za kafiće i restorane.',
    },
    hero: {
      chip: 'QR poručivanje za kafiće i restorane',
      h1: ['Svaki sto ima ', 'meni', ' koji sluša.'],
      lede: 'Gost skenira kod, poruči, pozove konobara ili zatraži račun. Kuhinja, šank i konobari dobiju svaki zahtev čim je poslat.',
      primary: 'Zakažite demo',
      secondary: 'Pogledajte demo',
      legend: ['Narudžbina', 'Poziv konobaru', 'Račun, molim'],
      imageAlt:
        'Stalak s QR kodom i natpisom „skeniraj i poruči“, uz telefon s menijem restorana, šolju kafe i račun.',
    },
    flow: {
      eyebrow: 'Jedna narudžbina, od stola do pregleda',
      h2: 'Od telefona gosta do vašeg pregleda, bez trčanja po lokalu',
      intro: 'Svaku narudžbinu dodirne četiri osobe. tirumi svakoj od njih daje ekran koji joj treba i ništa više.',
      steps: [
        {
          who: 'Gost',
          title: 'Skenira i poruči',
          text: 'Meni se otvara u pregledaču na telefonu. Nema aplikacije ni naloga; gost upiše samo ime. Narudžbina ide s napomenom za kuhinju.',
          shot: {
            screen: 'guest-02-menu-home',
            alt: 'Meni za goste na telefonu: istaknuta jela, akcije, pretraga, broj stola i dugme za poziv konobara.',
            caption: 'Meni za gosta za stolom 5',
          },
        },
        {
          who: 'Kuhinja i šank',
          title: 'Vide je odmah',
          text: 'Narudžbina stiže na pravi ekran: sto, koliko čeka, alergeni i napomene. Šank vidi samo pića, kuhinja samo hranu.',
          shot: {
            screen: 'kitchen-01-board',
            alt: 'Ekran u kuhinji s novim narudžbinama, onima u pripremi i gotovim; na svakoj su sto, vreme čekanja i alergeni.',
            caption: 'Ekran u kuhinji',
          },
        },
        {
          who: 'Konobar',
          title: 'Zna gde je potreban',
          text: 'Hrana za iznošenje, sto koji zove, račun za donošenje: telefon konobara pokazuje šta je na redu i koliko koji sto duguje.',
          shot: {
            screen: 'waiter-01-attention',
            alt: 'Telefon konobara: sto kojem je hrana spremna, sto koji zove konobara i sto koji traži račun.',
            caption: 'Telefon konobara',
          },
        },
        {
          who: 'Vlasnik',
          title: 'Vidi ceo dan',
          text: 'Današnji promet, otvoreni stolovi, pozivi i tri najkorisnije stvari koje sada možete da uradite, iz narudžbina poslatih kroz tirumi.',
          shot: {
            screen: 'admin-01-dashboard',
            alt: 'Pregled za vlasnika: današnji promet, broj narudžbina, prosečna narudžbina, zauzeti stolovi i šta da se uradi sledeće.',
            caption: 'Pregled za vlasnika',
          },
        },
      ],
    },
    services: {
      eyebrow: 'Sve što radi',
      h2: 'Šest delova jednog sistema',
      intro:
        'Sve navedeno u nastavku već postoji u proizvodu. Gde s vaše strane treba nešto kupiti ili podesiti, to je naznačeno.',
      legendLive: 'Radi odmah',
      legendSetup: 'Treba nešto s vaše strane',
      groups: [
        {
          title: 'Za goste',
          headline: 'Skeniraju, poruče, pozovu konobara, zatraže račun.',
          items: [
            { text: 'Meni se otvara preko QR koda na stolu, bez aplikacije i naloga', route: 'digital-menu' },
            { text: 'Slika, alergeni, oznake za ishranu, vreme pripreme i porcija za svako jelo', route: 'digital-menu' },
            { text: 'Pretraga celog menija; rasprodata jela ostaju vidljiva i obeležena', route: 'digital-menu' },
            { text: 'Meni na bosanskom, engleskom i arapskom (zdesna nalevo)', route: 'languages' },
            { text: 'Poručivanje s telefona, s napomenom za kuhinju', route: 'ordering' },
            { text: 'Praćenje narudžbine: primljena, u pripremi, spremna, poslužena', route: 'ordering' },
            { text: 'Poziv konobaru, traženje računa, podela računa', route: 'ordering' },
            { text: 'Rezervacija stola preko interneta, s odgovorom na posebnoj stranici', route: 'reservations' },
          ],
        },
        {
          title: 'Za kuhinju i šank',
          headline: 'Svaka narudžbina na pravom ekranu čim je poslata.',
          items: [
            { text: 'Ekran za kuhinju uživo: sto, vreme čekanja, alergeni i napomene', route: 'kitchen' },
            { text: 'Kuhinja i šank vide samo svoje stavke', route: 'kitchen' },
            { text: 'Zbirni pregled: koliko kojeg jela čeka, priprema se i spremno je', route: 'kitchen' },
            { text: 'Jela se obeležavaju kao spremna; pogrešan dodir poništava se u roku koji sami odredite', route: 'kitchen' },
            { text: 'Istorija i ponovno štampanje; jasno se vidi kad ekran izgubi vezu', route: 'kitchen' },
            { text: 'Štampanje narudžbina na mrežnom štampaču Epson ili Star', route: 'kitchen', note: 'štampač se kupuje posebno' },
          ],
        },
        {
          title: 'Za konobare i salu',
          headline: 'Znate koji sto vam treba pre nego što vam mahne.',
          items: [
            { text: 'Telefon konobara: hrana za iznošenje, stolovi koji zovu, računi za donošenje', route: 'waiter' },
            { text: 'Konobar beleži kako je sto platio: gotovinom ili na terminalu', route: 'waiter' },
            { text: 'Pregled sale: svi stolovi na jednom mestu; konobar se potvrđuje imenom i PIN-om', route: 'waiter' },
            { text: 'Raspored po rejonima za svaku smenu, da obaveštenje stigne pravom konobaru', route: 'waiter' },
            { text: 'Obaveštenja i na zaključanom telefonu', route: 'waiter', note: 'podešava se za svaki lokal' },
          ],
        },
        {
          title: 'Za vlasnika',
          headline: 'Šta se prodalo, šta su gosti samo gledali i šta promeniti.',
          items: [
            { text: 'Pregled dana i objašnjenje zašto se promet promenio u odnosu na prošlu nedelju', route: 'analytics' },
            { text: 'Dnevni izveštaj i zatvaranje dana, usklađeno s kasom i terminalom', route: 'analytics' },
            { text: 'Jela koja gosti otvore, ali ne poruče', route: 'analytics' },
            { text: 'Koliko donose preporuke, u poređenju sa stolovima kojima nisu bile prikazane', route: 'analytics' },
            { text: 'Uređivanje menija na tri jezika; akcije i kombinacije', route: 'digital-menu' },
            { text: 'Rezultati konobara, nalozi za osoblje i evidencija svih izmena', route: 'analytics' },
            { text: 'Dva ili više lokala pod jednim nalogom vlasnika', route: 'analytics' },
          ],
        },
        {
          title: 'Uvođenje i oprema',
          headline: 'Telefoni i tableti koje već imate, QR kodovi koje odštampate.',
          items: [
            { text: 'QR kod za svaki sto ili jedan za ulaz; kod zamenite jednim klikom', route: 'digital-menu' },
            { text: 'Stolovi po prostorima: unutra, terasa, bašta', route: 'waiter' },
            { text: 'TV meni na ulazu, sa slikama, cenama i QR kodom', route: 'digital-menu' },
            { text: 'Vaš sajt s posebnom stranicom za svako jelo, na tri jezika', route: 'website' },
            { text: 'Strukturirani podaci koje čitaju pretraživači i AI asistenti', route: 'website' },
            { text: 'Uputstva za konobare, kuhinju i menadžere', note: 'na bosanskom i engleskom' },
          ],
        },
        {
          title: 'Veze s drugim sistemima',
          headline: 'Radi uz vašu kasu i terminal, a ne umesto njih.',
          items: [
            { text: 'Fiskalni uređaj ostaje vaš; osoblje obeleži svaku narudžbinu kad je otkucana', route: 'till' },
            { text: 'Plaćanja na terminalu beleže se po stolu, radi usklađivanja', route: 'till' },
            { text: 'Štampanje narudžbina na štampače Epson (Server Direct Print) i Star (CloudPRNT)', route: 'kitchen', note: 'štampač se kupuje posebno' },
            { text: '„Javi gostu“ preko WhatsApp-a, Vibera ili SMS-a, s vašeg telefona', route: 'reservations' },
            { text: 'Automatske WhatsApp poruke o rezervacijama', route: 'reservations', note: 'treba WhatsApp Business nalog' },
          ],
        },
      ],
    },
    languages: {
      eyebrow: 'Jezici',
      h2: 'Meni za goste je na bosanskom, engleskom i arapskom',
      text: 'Jezik bira telefon gosta, a gost ga može i sam promeniti. Arapski se čita zdesna nalevo. Meni napišete jednom; tirumi može automatski da prevede ostale jezike, a ono što je neko ručno ispravio automatski prevod nikad ne prepiše. Srpski i hrvatski gosti čitaju bosanski meni, jer su ti jezici veoma bliski; posebnog srpskog ili hrvatskog menija zasad nema.',
      langs: [
        { code: 'BS', name: 'Bosanski', note: 'za goste iz regiona' },
        { code: 'EN', name: 'English', note: 'za strane goste' },
        { code: 'AR', name: 'العربية', note: 'zdesna nalevo' },
      ],
      more: 'Novi jezici dolaze tek kad budu prevedeni i provereni.',
      link: 'Kako radi meni na više jezika',
    },
    till: {
      eyebrow: 'Radi s onim što već imate',
      h2: 'Kasa i fiskalni uređaj ostaju. tirumi radi uz njih.',
      text: 'tirumi nije kasa ni fiskalni uređaj. Narudžbine idu u kuhinju, na šank i konobarima, a prodaja se i dalje otkucava na vašoj fiskalnoj kasi, kao i do sada.',
      points: [
        'tirumi ne izdaje fiskalne račune.',
        'Osoblje obeleži svaku narudžbinu kad je otkucana na fiskalnoj kasi, a dnevni izveštaj pokaže one koje još nisu.',
        'Direktne veze s kasom (POS) još nema, pa izveštaji obuhvataju samo narudžbine poslate kroz tirumi.',
      ],
      link: 'Kako tirumi radi uz kasu i fiskalni uređaj',
    },
    fiscal: {
      eyebrow: 'Fiskalizacija, ukratko',
      h2: 'Fiskalna kasa u Srbiji, u četiri tačke',
      intro: 'Vlasnici nas najčešće pitaju o fiskalizaciji. Evo ukratko šta danas kaže zakon i Poreska uprava.',
      facts: [
        {
          title: 'Račun izdaje odobren ESIR',
          text: 'Aplikacija kojom se izdaje račun (ESIR) mora biti odobrena i upisana u registar odobrenih elemenata Poreske uprave. tirumi nije ESIR i ne izdaje račune.',
        },
        {
          title: 'Uz ESIR idu PFR i bezbednosni element',
          text: 'Račun prolazi kroz procesor fiskalnih računa (PFR), lokalni ili virtuelni. Bezbednosni element izdaje Poreska uprava obvezniku fiskalizacije.',
        },
        {
          title: 'Zakon o fiskalizaciji je menjan 2026.',
          text: 'Zakon o fiskalizaciji („Službeni glasnik RS“, 153/2020) menjan je 2021, 2022. i 2026. godine. Pregled ne navodi datume primene, pa ih proverite kod računovođe.',
        },
        {
          title: 'tirumi ne izdaje račune',
          text: 'tirumi nije ESIR, nije PFR i ne izdaje fiskalne račune. Vaša kasa izdaje račun, a tirumi radi uz nju: prima narudžbine i šalje ih u kuhinju, na šank i konobarima.',
        },
      ],
      reviewed: 'Pregledano 29. 11. 2026. Odnosi se na Srbiju. Bosna i Hercegovina i Hrvatska imaju svoje propise.',
      disclaimer: 'Ovo je sažetak, a ne pravni savet. Za svoj lokal pitajte računovođu ili poreskog savetnika.',
      sourceLabel: 'Zakon o fiskalizaciji (Poreska uprava, eFiskalizacija)',
      sourceUrl: 'https://www.purs.gov.rs/eFiskalizacija/zakoni/7775/zakon-o-fiskalizaciji.html',
    },
    faq: {
      h2: 'Šta vlasnici najčešće pitaju',
      items: [
        {
          q: 'Da li gosti moraju da instaliraju aplikaciju?',
          a: 'Ne. Skeniraju QR kod na stolu i meni se otvori u pregledaču na telefonu. tirumi ih pita samo za ime.',
        },
        {
          q: 'Da li tirumi izdaje fiskalne račune?',
          a: 'Ne. Svaka prodaja i dalje ide preko vaše odobrene fiskalne kase. Osoblje u tirumiju obeleži da je narudžbina otkucana, a dnevni izveštaj pokaže one koje još nisu.',
        },
        {
          q: 'Da li se povezuje s mojom kasom?',
          a: 'Još ne. Narudžbine stižu u kuhinju, na šank i konobarima, a osoblje ih otkuca na kasi kao i do sada. Zato izveštaji obuhvataju narudžbine poslate kroz tirumi, a ne prodaju koja je otkucana samo na kasi.',
        },
        {
          q: 'Mogu li gosti da plate karticom preko telefona?',
          a: 'Danas ne. Gost zatraži račun s telefona i plati za stolom, gotovinom ili na vašem terminalu za kartice; konobar beleži način plaćanja.',
        },
        {
          q: 'Kakva mi oprema treba?',
          a: 'Telefoni ili tableti s pregledačem za kuhinju i konobare, i odštampani QR kodovi. Mrežni štampač narudžbina nije obavezan i kupuje se posebno.',
        },
        {
          q: 'Na kojim jezicima radi?',
          a: 'Meni za goste je na bosanskom, engleskom i arapskom. Ekrani za osoblje i upravu su za sada na engleskom, a uputstva za osoblje na bosanskom i engleskom.',
        },
        {
          q: 'Šta još ne radi?',
          a: 'Nema narudžbina za dostavu ni za poneti, nema bodova lojalnosti ni kodova za popust, a uz jelo se još ne mogu birati dodaci (kombinacije i akcijske cene postoje). Vreme koje gost vidi je procena, a ne obećanje.',
        },
        {
          q: 'Koliko košta?',
          a: 'Cene još nisu objavljene. Zakažite demo i poslaćemo vam ponudu za vaš lokal.',
        },
      ],
    },
    cta: {
      h2: 'Zakažite demo',
      text: 'Pokazaćemo vam ceo sistem, na vašem i našem telefonu, za otprilike 20 minuta, i odgovoriti na svako pitanje o vašem lokalu.',
      primary: 'Zakažite demo',
      secondary: 'Šta pokazuje demo',
    },
  },

  services: {
    'digital-menu': {
      meta: {
        title: 'QR meni sa fotografijama i alergenima | tirumi',
        description:
          'QR meni koji gosti otvaraju bez aplikacije: fotografije, alergeni, oznake za ishranu, vreme pripreme, pretraga, rasprodata jela, akcije i TV meni.',
      },
      name: 'Digitalni meni',
      cardLine: 'QR meni s fotografijama, alergenima i pretragom',
      eyebrow: 'Digitalni meni',
      h1: 'QR meni koji gostu odgovori pre nego što pozove konobara',
      lede: 'Gost skenira kod na stolu i meni se otvori u pregledaču, s fotografijom, alergenima, oznakama za ishranu, vremenom pripreme i porcijom uz svako jelo. Cenu promenite ili jelo obeležite kao rasprodato jednim dodirom.',
      shot: {
        screen: 'guest-04-category-mains',
        alt: 'Kategorija menija na telefonu: jela s cenama, vremenom pripreme i ikonama za ishranu, uz cenu dnevnog ručka.',
        caption: 'Kategorija: cene, vreme pripreme, ikone za ishranu',
      },
      feature: {
        kind: 'gallery',
        h2: 'Na telefonu i na ulazu',
        intro: 'Isti meni, uređen na jednom mestu, pojavi se gde god gosti pogledaju.',
        items: [
          {
            title: 'Svako jelo, objašnjeno',
            text: 'Velika slika, alergeni, porcija i vreme pripreme, i polje za napomenu kuhinji.',
            shot: { screen: 'guest-05-dish-detail', alt: 'Stranica jela na telefonu: rižoto s tartufima, cena, vreme pripreme, alergeni i polje za napomenu.', caption: 'Stranica jela' },
          },
          {
            title: 'TV meni na ulazu',
            text: 'Vaše kategorije se smenjuju uz slike i cene, a QR kod otvara ceo meni.',
            shot: { screen: 'tv-02-board', alt: 'TV meni s kategorijom doručka: četiri jela s cenama i QR kod.', caption: 'TV meni' },
          },
        ],
      },
      pointsTitle: 'Šta meni radi',
      points: [
        { title: 'Bez aplikacije i naloga', text: 'QR kod otvara meni u bilo kom pregledaču. Gosta se pita samo za ime.' },
        { title: 'Alergeni i oznake za ishranu', text: 'Uz svako jelo stoje alergeni, oznake za ishranu, vreme pripreme i porcija, pa gosti manje pitaju.' },
        { title: 'Pretraga celog menija', text: 'Gost koji traži „vodu“ ili „baklavu“ nađe je bez pogađanja kategorije. Rasprodata jela ostaju vidljiva i obeležena.' },
        { title: 'Istaknuta jela, akcije i kombinacije', text: 'Istaknite ono što želite da prodate, postavite akcijsku cenu na određeno vreme, obeležite novo i složite kombinacije s doplatom.' },
        { title: 'QR kodovi pod vašom kontrolom', text: 'Jedan kod za svaki sto ili jedan za ulaz. Ako kod dospe u pogrešne ruke, zamenite ga jednim klikom.' },
        { title: 'TV meni', text: 'TV na ulazu može da smenjuje vaše kategorije sa slikama, cenama i QR kodom, uspravno ili položeno.' },
      ],
      second: {
        h2: 'Uređivanje menija',
        text: 'Cene, slike, alergeni i kategorije na jednom mestu, na sva tri jezika. Jelo obeležite kao rasprodato jednim dodirom, a meni za goste se odmah osveži.',
        shot: {
          screen: 'admin-10-menu',
          alt: 'Uređivanje menija: kategorije, rasprodata jela i dugmad za automatski prevod.',
          caption: 'Uređivanje menija',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Uz jelo se još ne mogu birati dodaci (nema „dodaj sir“); kombinacije i akcijske cene postoje.',
        'Ako za ceo lokal imate jedan QR kod, gost sam upisuje broj stola; kodovi za svaki sto to izbegavaju.',
        'Na TV meniju cene stoje bez oznake valute.',
      ],
      faqTitle: 'Pitanja o digitalnom meniju',
      faq: [
        { q: 'Da li gostu treba aplikacija ili nalog?', a: 'Ne. Meni se otvori u pregledaču preko QR koda, a gosta pitamo samo za ime.' },
        { q: 'Mogu li da prikažem alergene?', a: 'Da. Uz svako jelo mogu stajati alergeni, a vide se i na narudžbinama u kuhinji.' },
        { q: 'Kako da obeležim jelo kao rasprodato?', a: 'Jednim dodirom u uređivanju menija. Jelo ostaje u meniju s oznakom da je rasprodato, pa gost ne bude iznenađen.' },
        { q: 'Mogu li imati dnevni ručak ili happy hour?', a: 'Da. Postavite akcijsku cenu s početkom i krajem; dok traje, meni prikazuje staru i novu cenu.' },
        { q: 'Treba li mi poseban štampač za QR kodove?', a: 'Ne, može bilo koji. tirumi napravi list za štampu sa kodom za svaki sto ili jednim kodom za ulaz.' },
      ],
      related: ['languages', 'ordering', 'website'],
    },

    languages: {
      meta: {
        title: 'Jedan meni na tri jezika za goste | tirumi',
        description:
          'Jedan meni na bosanskom, engleskom i arapskom, zdesna nalevo. Jezik bira telefon gosta, automatski prevod popunjava praznine, a vaše ispravke ostaju.',
      },
      name: 'Meni na jezicima gostiju',
      cardLine: 'Bosanski, engleski i arapski, zdesna nalevo',
      eyebrow: 'Meni na jezicima gostiju',
      h1: 'Jedan meni na bosanskom, engleskom i arapskom',
      lede: 'Gosti iz regiona, turisti i gosti koji govore arapski čitaju isti meni. Jezik bira telefon, a gost ga može promeniti; arapski se čita zdesna nalevo.',
      shot: {
        screen: 'admin-10-menu',
        alt: 'Uređivanje menija: kategorije s bosanskim nazivom uz engleski, i dugmad za automatski prevod.',
        caption: 'Uređivanje menija: svaka kategorija na engleskom i bosanskom',
      },
      feature: {
        kind: 'languages',
        h2: 'Tri jezika, jedan meni',
        intro: 'Isti sto, ista jela, iste cene. Menja se samo jezik, a na arapskom se ceo meni okrene zdesna nalevo.',
        items: [
          { code: 'EN', label: 'English', shot: { screen: 'guest-02-menu-home', alt: 'Meni za goste na engleskom, s istaknutim jelima i akcijama.', caption: 'Engleski' } },
          { code: 'BS', label: 'Bosanski', shot: { screen: 'guest-14-menu-bosnian', alt: 'Isti meni za goste na bosanskom.', caption: 'Bosanski' } },
          { code: 'AR', label: 'العربية', shot: { screen: 'guest-15-menu-arabic', alt: 'Isti meni za goste na arapskom, zdesna nalevo.', caption: 'Arapski, zdesna nalevo' } },
        ],
      },
      pointsTitle: 'Kako radi',
      points: [
        { title: 'Tri jezika za goste', text: 'Bosanski, engleski i arapski: nazivi jela, opisi, kategorije i dugmad.' },
        { title: 'Jezik bira telefon', text: 'Meni se otvori na jeziku telefona gosta. Gost može da promeni jezik kad god želi.' },
        { title: 'Zdesna nalevo', text: 'Na arapskom se ceo meni okrene, kako arapskim čitaocima odgovara.' },
        { title: 'Napišete jednom, ostalo se prevede', text: 'Meni napišete na jednom jeziku, a tirumi automatski prevede ostale.' },
        { title: 'Vaše ispravke ostaju', text: 'Tekst koji je neko ručno ispravio nikad ne prepiše sledeći automatski prevod.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Za goste danas postoje tri jezika: bosanski, engleski i arapski. Novi dolaze tek kad budu prevedeni i provereni.',
        'Nema srpskog ni hrvatskog menija; srpski i hrvatski gosti čitaju bosanski meni.',
        'Automatski prevod treba neko da pročita pre nego što ga gosti vide; kvalitet nismo proverili za svaki meni.',
        'Ekrani za osoblje i upravu su za sada na engleskom; uputstva za osoblje su na bosanskom i engleskom.',
      ],
      faqTitle: 'Pitanja o jezicima',
      faq: [
        { q: 'Koje jezike gost može da izabere?', a: 'Bosanski, engleski i arapski. Meni se otvori na jeziku telefona, a gost ga može promeniti.' },
        { q: 'Moram li sam da prevodim meni?', a: 'Ne. tirumi može da prevede s jezika na kojem pišete. Prevod ipak pročitajte; vaše ispravke se čuvaju.' },
        { q: 'Mogu li srpski gosti da dobiju srpski meni?', a: 'Ne, zasad ne. Srpski gosti čitaju bosanski meni, a novi jezici dolaze tek kad budu prevedeni i provereni.' },
        { q: 'Jesu li i ekrani za osoblje prevedeni?', a: 'Još nisu. Ekrani za osoblje i upravu su na engleskom; uputstva za osoblje su na bosanskom i engleskom.' },
      ],
      related: ['digital-menu', 'website', 'ordering'],
    },

    ordering: {
      meta: {
        title: 'Poručivanje sa stola preko QR koda | tirumi',
        description:
          'Gosti poručuju s telefona, prate narudžbinu, zovu konobara i traže račun. Plaća se za stolom, gotovinom ili na vašem terminalu za kartice.',
      },
      name: 'Poručivanje sa stola',
      cardLine: 'Poruče, prate, pozovu konobara, traže račun',
      eyebrow: 'Poručivanje sa stola',
      h1: 'Gosti poručuju kad su spremni, a ne kad konobar bude slobodan',
      lede: 'Gost složi narudžbinu na telefonu i pošalje je s napomenom za kuhinju. Može da je prati, pozove konobara, poruči još jednu turu i zatraži račun, sve sa stola.',
      shot: {
        screen: 'guest-02-menu-home',
        alt: 'Meni za goste na telefonu: istaknuta jela, akcije, pretraga, broj stola i dugme za poziv konobara.',
        caption: 'Meni za sto 5, s pozivom konobaru na vrhu',
      },
      feature: {
        kind: 'steps',
        h2: 'Sa stola, u četiri koraka',
        intro: 'Šta gost uradi i gde to stigne.',
        steps: [
          {
            title: 'Skenira i upiše ime',
            text: 'QR kod na stolu otvara meni. Bez aplikacije i bez naloga.',
            shot: { screen: 'guest-01-welcome', alt: 'Ekran dobrodošlice na telefonu koji traži samo ime gosta.', caption: 'Jedno pitanje' },
          },
          {
            title: 'Izabere i pošalje',
            text: 'Narudžbina ide u kuhinju i na šank, s napomenom i jednim predlogom koji joj odgovara.',
            shot: { screen: 'guest-08-cart', alt: 'Narudžbina pre slanja, s dva jela i jednim predloženim prilogom.', caption: 'Narudžbina pre slanja' },
          },
          {
            title: 'Prati, pozove, traži račun',
            text: 'Primljena, u pripremi, spremna, poslužena. Konobar i račun su na jedan dodir.',
            shot: { screen: 'guest-11-order-tracking', alt: 'Račun stola: tok narudžbine, podela računa i zahtev za račun.', caption: 'Račun stola' },
          },
          {
            title: 'Konobar zna',
            text: 'Spremni tanjiri, pozivi i zahtevi za račun stižu konobaru na telefon.',
            shot: { screen: 'waiter-01-attention', alt: 'Telefon konobara sa stolovima koji traže pažnju.', caption: 'Telefon konobara' },
          },
        ],
      },
      pointsTitle: 'Šta gost može',
      points: [
        { title: 'Poruči s napomenom', text: 'Ukupan iznos je stalno na vidiku, slučajno uklonjeno jelo vrati se jednim dodirom, a kuhinja dobije napomenu.' },
        { title: 'Jedan predlog, bez nametanja', text: 'Uz narudžbinu se predloži jedna stvar koja joj odgovara. Nikad nije unapred izabrana ni rasprodata, a odbijeni predlog se ne vraća.' },
        { title: 'Prati narudžbinu', text: 'Kratki kod narudžbine koji gost može reći osoblju, a zatim: primljena, u pripremi, spremna, poslužena.' },
        { title: 'Pozove konobara, traži račun', text: 'Jednim dodirom. Vidi se na telefonu konobara, na ekranu sale i na ekranu u kuhinji.' },
        { title: 'Podeli račun', text: 'Gosti za istim stolom mogu da podele račun među sobom.' },
        { title: 'Plati za stolom', text: 'Gotovinom ili na vašem terminalu za kartice, koji donese konobar. Konobar beleži način plaćanja, za obračun na kraju dana.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Plaćanje karticom na telefonu gosta nije uključeno; gosti plaćaju za stolom, gotovinom ili na vašem terminalu.',
        'Vreme koje gost vidi je procena; tirumi još ne računa stvarna vremena pripreme u kuhinji, pa to nije obećanje.',
        'Nema narudžbina za dostavu ni za poneti: tirumi je za goste za vašim stolovima.',
        'S telefona koji tri sata miruje više se ne može poručiti za taj sto, pa stari link ne može poslati narudžbinu za tuđi sto.',
      ],
      faqTitle: 'Pitanja o poručivanju',
      faq: [
        { q: 'Da li konobari i dalje primaju narudžbine?', a: 'Da, kad god gost tako želi. tirumi je drugi način poručivanja, a ne zamena za konobara.' },
        { q: 'Može li gost da plati karticom preko telefona?', a: 'Danas ne. Gost zatraži račun s telefona i plati za stolom, gotovinom ili na vašem terminalu za kartice.' },
        { q: 'Šta ako gost pogreši u narudžbini?', a: 'Uklonjeno jelo može se vratiti u korpu, a osoblje može da otkaže narudžbinu uz zabeležen razlog.' },
        { q: 'Mogu li da zaustavim narudžbine kad je kuhinja puna?', a: 'Da. Isključite poručivanje i meni ostaje vidljiv, uz kratko objašnjenje. Sistemu možete javiti i da kuhinja kasni.' },
        { q: 'Mogu li gosti za istim stolom da podele račun?', a: 'Da, s telefona, među sobom.' },
      ],
      related: ['kitchen', 'waiter', 'digital-menu'],
    },

    kitchen: {
      meta: {
        title: 'Kuhinjski ekran i ekran za šank | tirumi',
        description:
          'Narudžbine se pojave na ekranu u kuhinji i na šanku čim su poslate: sto, vreme čekanja, alergeni i napomene. Mrežni štampač nije obavezan.',
      },
      name: 'Ekran za kuhinju i šank',
      cardLine: 'Narudžbine na pravom ekranu, s alergenima',
      eyebrow: 'Ekran za kuhinju i šank',
      h1: 'Svaka narudžbina na pravom ekranu čim je poslata',
      lede: 'Nove narudžbine, one u pripremi i gotove, sa stolom, vremenom čekanja, alergenima i napomenama. Kuhinja vidi hranu, šank piće, a kombinacija se sama podeli između njih.',
      shot: {
        screen: 'kitchen-01-board',
        alt: 'Ekran u kuhinji s kolonama za nove narudžbine, one u pripremi i gotove; narudžbine koje kasne obeležene su crveno.',
        caption: 'Ekran u kuhinji: nove, u pripremi, gotove',
      },
      feature: {
        kind: 'anatomy',
        h2: 'Šta kuvar vidi na jednoj narudžbini',
        intro: 'Sve što treba za kuvanje i serviranje, a da niko ne mora da ide i pita.',
        shot: { screen: 'kitchen-01-ticket', alt: 'Jedna narudžbina na ekranu u kuhinji za sto 11: bašta, narudžbina 052, crvena oznaka kašnjenja od 17 minuta, jela s upozorenjima o alergenima i dugmad „Ready“.', caption: 'Jedna narudžbina na ekranu u kuhinji' },
        notes: [
          { title: 'Sto, deo sale i broj narudžbine', text: 'Sto 11 u bašti, narudžbina #052 i konobar kojem pripada.' },
          { title: 'Vreme, crveno kad kasni', text: 'Koliko se narudžbina već priprema. Kad kasni, pocrveni.' },
          { title: 'Alergeni uz svaku stavku', text: 'Svako jelo nosi svoje alergene, pa niko ne mora da pamti.' },
          { title: 'Jedan dodir po jelu', text: 'Jela se obeležavaju kao spremna jedno po jedno, ili cela narudžbina odjednom.' },
        ],
      },
      pointsTitle: 'Šta kuhinja dobija',
      points: [
        { title: 'Narudžbine uživo', text: 'Na svakoj su sto, koliko već čeka, alergeni i napomena gosta. Pozivi i zahtevi za račun stoje na vrhu.' },
        { title: 'Kuhinja i šank odvojeno', text: 'Kuhinja i šank vide samo svoje stavke. Kombinacija burgera i pića sama se podeli: burger u kuhinju, piće na šank.' },
        { title: 'Zbirni pregled', text: 'Koliko kojeg jela trenutno čeka, priprema se i spremno je (na ekranu „All day“).' },
        { title: 'Obeleži i poništi', text: 'Kuvari obeleže jela kao spremna; pogrešan dodir može se poništiti u roku koji odredite (standardno 90 sekundi).' },
        { title: 'Istorija i ponovno štampanje', text: 'Šta je danas posluženo, uz mogućnost da se narudžbina ponovo odštampa.' },
        { title: 'Zna se kad ekran izgubi vezu', text: 'Ekran pokaže da li je povezan („Live“, „Reconnecting“, „Offline“) i zvoni kad stigne nova narudžbina.' },
      ],
      second: {
        h2: 'Šank vidi samo pića',
        text: 'Isti ekran, filtriran po radnom mestu. Sistemu možete javiti da kuhinja kasni, a narudžbine van radnog vremena čekaju da ih konobar potvrdi.',
        shot: {
          screen: 'kitchen-03-bar',
          alt: 'Ekran na šanku sa samo pićima za svaki sto.',
          caption: 'Isti ekran, kako ga vidi šank',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Ekran radi na bilo kom tabletu ili ekranu s pregledačem.',
        'Za štampanje narudžbina treba mrežni štampač (Epson Server Direct Print ili Star CloudPRNT, 80 ili 58 mm), koji se kupuje posebno; cenu proverite kod prodavca.',
        'Bez mrežnog štampača može se štampati s tableta preko Bluetooth ili USB štampača, ali tablet mora biti uključen, s otvorenim ekranom za kuhinju.',
        'Svaka narudžbina se pre štampanja zaključa, pa se nikad ne odštampa dvaput; ali ugašen štampač ili onaj bez papira ipak neće ništa odštampati, pa je ekran i dalje glavni.',
      ],
      faqTitle: 'Pitanja o ekranu za kuhinju',
      faq: [
        { q: 'Kakav ekran mi treba?', a: 'Bilo koji tablet ili ekran s pregledačem. Ništa se ne instalira.' },
        { q: 'Treba li mi štampač?', a: 'Ne. Ekran radi i sam. Ako želite narudžbine na papiru, dodajte mrežni štampač Epson ili Star.' },
        { q: 'Ima li šank svoj ekran?', a: 'Ima. Svako mesto vidi samo svoje stavke, a kombinacija se podeli između kuhinje i šanka.' },
        { q: 'Šta ako nestane interneta?', a: 'Ekran pokaže da se ponovo povezuje ili da je bez veze, pa osoblje zna da treba da proveri; pokušava da se ponovo poveže svakih 15 sekundi.' },
        { q: 'Vide li se alergeni na narudžbini?', a: 'Da. Alergeni i napomena gosta nalaze se na svakoj narudžbini.' },
      ],
      related: ['waiter', 'ordering', 'till'],
    },

    waiter: {
      meta: {
        title: 'Aplikacija za konobare i pregled sale | tirumi',
        description:
          'Telefon konobara pokazuje hranu za iznošenje, stolove koji zovu i račune za donošenje. Ekran sale prikazuje sve stolove odjednom. Rejoni po smeni.',
      },
      name: 'Aplikacija za konobare i ekran sale',
      cardLine: 'Šta je konobaru na redu, svi stolovi odjednom',
      eyebrow: 'Aplikacija za konobare i ekran sale',
      h1: 'Znate koji sto vas treba pre nego što vam mahne',
      lede: 'Telefon svakog konobara pokazuje šta je na redu: hranu za iznošenje, sto koji zove, račun za donošenje i koliko koji sto duguje. Ekran sale pokazuje celu salu.',
      shot: {
        screen: 'waiter-01-attention',
        alt: 'Telefon konobara s iznosima koje stolovi duguju, narudžbinama u kuhinji i karticama stolova koji traže pažnju.',
        caption: 'Telefon konobara: šta je na redu',
      },
      feature: {
        kind: 'anatomy',
        h2: 'Cela sala, u bojama',
        intro: 'Ekran sale pokazuje stanje svakog stola, pa ko god je slobodan vidi šta treba da uradi.',
        shot: { screen: 'floor-02-crop', alt: 'Kartice stolova na ekranu sale: sto 1 traži račun, sto 4 zove konobara, za sto 3 je hrana spremna, tri stola su zauzeta i imaju narudžbine u kuhinji.', caption: 'Ekran sale' },
        notes: [
          { title: 'Traži račun', text: 'Gost je zatražio račun s telefona („Wants bill“).' },
          { title: 'Zove konobara', text: 'Gost je pozvao konobara; vidi se i pre koliko vremena („Calling“).' },
          { title: 'Hrana spremna', text: 'Tanjiri za ovaj sto čekaju izdavanje („Food up“).' },
          { title: 'Zauzet', text: 'Gosti sede; vidi se šta je još u kuhinji i ko ih poslužuje („Seated“).' },
        ],
      },
      pointsTitle: 'Šta konobari dobijaju',
      points: [
        { title: 'Šta je na redu', text: 'Spremni tanjiri, pozivi i zahtevi za račun, od najstarijeg; uz dugme „I’m going“, da dva konobara ne krenu do istog stola.' },
        { title: 'Moji stolovi', text: 'Šta je koji sto poručio i koliko duguje. Konobar upiše je li plaćeno gotovinom ili na terminalu.' },
        { title: 'Ekran sale', text: 'Ekran na izdavanju pokazuje sve stolove: slobodan, zauzet, hrana spremna, zove, traži račun. Konobar se potvrđuje imenom i PIN-om.' },
        { title: 'Rejoni po smeni', text: 'Menadžer za večeras raspoređuje konobare na terasu, unutra ili u baštu, da obaveštenje stigne pravoj osobi.' },
        { title: 'Brza prijava', text: 'Nalog za konobara napravite za manje od minuta; kartica za prijavu jednom pokaže adresu, korisničko ime, lozinku i PIN.' },
        { title: 'Kao aplikacija', text: 'Ekran za konobara može se dodati na početni ekran telefona.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Obaveštenja na zaključanom telefonu podešavaju se za svaki lokal, a svaki konobar ih mora dozvoliti na svom telefonu.',
        'Rejoni se postavljaju za svaku smenu; ako niko nije raspoređen, uz sto piše „No waiter yet“.',
        'Terminal za kartice nije povezan: konobar upiše način plaćanja, a dnevni izveštaj ga usklađuje.',
      ],
      faqTitle: 'Pitanja o aplikaciji za konobare',
      faq: [
        { q: 'Moraju li konobari nešto da instaliraju?', a: 'Ne. Ekran za konobara radi u pregledaču na telefonu i može se dodati na početni ekran kao aplikacija.' },
        { q: 'Hoće li konobar dobiti obaveštenje kad je telefon zaključan?', a: 'Može, ali to se mora podesiti za vaš lokal, a svaki konobar mora da dozvoli obaveštenja na svom telefonu. To radimo zajedno s vama pri uvođenju.' },
        { q: 'Mogu li dva konobara da dele rejon?', a: 'Mogu. Menadžer raspoređuje konobare po rejonima za svaku smenu.' },
        { q: 'Kako se konobari prijavljuju?', a: 'Korisničkim imenom i lozinkom s kartice koju napravi vlasnik; na ekranu sale svaki konobar koristi svoje ime i PIN.' },
      ],
      related: ['kitchen', 'ordering', 'analytics'],
    },

    analytics: {
      meta: {
        title: 'Analitika restorana i dnevni izveštaj | tirumi',
        description:
          'Pregled za vlasnika, zašto se promet promenio u odnosu na prošlu nedelju, dnevni izveštaj, jela koja gosti gledaju a ne poruče i rezultati konobara.',
      },
      name: 'Pregled i analitika za vlasnika',
      cardLine: 'Šta se prodalo, šta su samo gledali, šta promeniti',
      eyebrow: 'Pregled i analitika za vlasnika',
      h1: 'Šta se prodalo, šta su gosti samo gledali i šta promeniti',
      lede: 'Pregled pokazuje današnji promet, otvorene stolove i pozive, i tri najkorisnije stvari koje sada možete da uradite. Analitika objašnjava zašto se promet promenio u odnosu na prošlu nedelju.',
      shot: {
        screen: 'admin-01-dashboard',
        alt: 'Pregled za vlasnika: današnji promet, broj narudžbina, prosečna narudžbina, zauzeti stolovi, zahtevi za račun i tri stvari za uraditi.',
        caption: 'Pregled za vlasnika',
      },
      feature: {
        kind: 'gallery',
        h2: 'Odgovori, a ne samo brojevi',
        intro: 'Svaki ekran kaže šta se promenilo i zašto, običnim rečenicama.',
        items: [
          {
            title: 'Zašto se promet promenio',
            text: 'U odnosu na prošlu nedelju, razloženo na broj stolova, potrošnju po stolu i broj gostiju.',
            shot: { screen: 'admin-02-why', alt: 'Naslov analitike: neto promet 18% veći nego prošle nedelje, zbog 12% više stolova i 5% veće potrošnje po stolu.', caption: 'Analitika' },
          },
          {
            title: 'Šta se isplati da se uradi',
            text: 'Konkretni zadaci, uz to koliko vrede u dinarima nedeljno, i kako stoji meni.',
            shot: { screen: 'admin-04-tiles', alt: 'Pločice analize menija: šta se isplati uraditi nedeljno, koliko donose preporuke, struktura menija i koliko jela ima tačnu maržu.', caption: 'Analiza menija' },
          },
        ],
      },
      pointsTitle: 'Šta vlasnik vidi',
      points: [
        { title: 'Zašto se promet promenio', text: 'U odnosu na prošlu nedelju, po broju stolova, potrošnji po stolu i broju gostiju; po dobu dana, danu i kategoriji.' },
        { title: 'Dnevni izveštaj', text: 'Promet po načinu plaćanja, šta je još neplaćeno i zatvaranje dana prema stanju u kasi i na terminalu.' },
        { title: 'Gledano, a nenaručeno', text: 'Jela koja gosti otvore, a ne poruče, u dinarima nedeljno, uz predlog: nova slika, bolji opis ili provera cene.' },
        { title: 'Koliko donose preporuke', text: 'Koliko je puta koja preporuka prikazana, prihvaćena i plaćena, u poređenju sa stolovima kojima nije prikazana nijedna.' },
        { title: 'Rezultati konobara', text: 'Stolovi, promet, brzina i ocene gostiju za svakog konobara.' },
        { title: 'Evidencija i nalozi', text: 'Ko je šta otkazao, vratio, ponovo odštampao ili promenio, i kada. Vlasnik jednim nalogom vidi više lokala.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije povezan s kasom, pa se svi brojevi odnose na narudžbine poslate kroz tirumi, a ne na prodaju otkucanu samo na kasi.',
        'Marže i podela jela po uspešnosti su procena dok za svako jelo ne unesete cenu namirnica.',
        'Prognoza pripreme postaje korisna tek posle nekoliko nedelja prodaje.',
        '„Koliko je aplikacija zaradila“ je gornja granica dok ne uključite kontrolnu grupu stolova; s manje od 100 narudžbina na svakoj strani piše da rezultat nije pouzdan.',
      ],
      faqTitle: 'Pitanja o analitici',
      faq: [
        { q: 'Da li su uključeni i podaci s kase?', a: 'Nisu. tirumi još nije povezan s kasama, pa izveštaji obuhvataju narudžbine poslate kroz tirumi.' },
        { q: 'Mogu li da vidim dva lokala zajedno?', a: 'Možete. Jedan nalog vlasnika vidi sve lokale jedan pored drugog, a osoblje svakog lokala vidi samo svoj.' },
        { q: 'Mogu li da zatvorim dan u tirumiju?', a: 'Možete. Dnevni izveštaj uporedi ono što je osoblje upisalo sa stanjem u kasi i na terminalu.' },
        { q: 'Ko sme da menja stvari i da li se to beleži?', a: 'Vlasnik postavlja menadžere, a svako otkazivanje, vraćanje novca, ponovno štampanje i izmena upisuju se u evidenciju koja se ne može menjati.' },
      ],
      related: ['waiter', 'till', 'digital-menu'],
    },

    reservations: {
      meta: {
        title: 'Rezervacije stolova preko interneta | tirumi',
        description:
          'Gosti traže sto preko interneta; vi potvrdite, odbijete ili predložite drugi termin. Gost odgovor vidi na svojoj stranici, a na WhatsApp-u ako ga podesite.',
      },
      name: 'Rezervacije',
      cardLine: 'Zahtevi za sto koje potvrđujete ili odbijate',
      eyebrow: 'Rezervacije',
      h1: 'Na zahteve za sto odgovorite za nekoliko sekundi',
      lede: 'Gost izabere dan, sat i broj osoba i ostavi ime i broj telefona. Vi potvrdite, odbijete ili predložite drugi termin. Dok neko ne odgovori, to je samo zahtev.',
      shot: {
        screen: 'guest-16-reserve',
        alt: 'Stranica za rezervaciju na telefonu: izbor dana, sata i broja gostiju.',
        caption: 'Rezervacija stola: dan, sat, broj osoba',
      },
      feature: {
        kind: 'steps',
        h2: 'Zahtev, odgovor, sto',
        intro: 'Ništa nije rezervisano dok neko iz vašeg lokala ne kaže da jeste.',
        steps: [
          { title: 'Gost pita', text: 'Dan, sat i broj osoba, ime i broj telefona. Bez naloga.' },
          { title: 'Vi odgovorite', text: 'Potvrdite, odbijete ili predložite drugi termin iz pregleda rezervacija.' },
          { title: 'Gost vidi odgovor', text: 'Na svojoj stranici rezervacije za nekoliko sekundi, a na WhatsApp-u ako ste ga podesili.' },
          { title: 'Planovi se menjaju', text: 'Gost može da doda rezervaciju u kalendar i da je otkaže do termina.' },
        ],
      },
      pointsTitle: 'Kako radi',
      points: [
        { title: 'Vaša pravila', text: 'Najraniji i najkasniji termin, najveća grupa i koliko unapred mora da se rezerviše.' },
        { title: 'Vi odlučujete', text: 'Zahtevi čekaju u pregledu rezervacija: potvrdite, odbijete ili predložite drugi termin.' },
        { title: 'Gostova stranica', text: 'Gost vaš odgovor vidi na privatnom linku, može ga dodati u kalendar i otkazati do termina.' },
        { title: 'Javite gostu s telefona', text: 'Jedan dodir otvara WhatsApp, Viber ili SMS na vašem telefonu; besplatno i bez podešavanja.' },
        { title: 'Automatske WhatsApp poruke', text: '„Primljeno“, „potvrđeno“, „odbijeno“ i „otkazano“, na jeziku gosta, s vašeg WhatsApp Business broja.' },
      ],
      second: {
        h2: 'Pregled rezervacija',
        text: 'Zahtevi koji čekaju odgovor i večerašnje rezervacije, na jednom spisku.',
        shot: {
          screen: 'admin-12-reservations',
          alt: 'Pregled rezervacija sa zahtevima koji čekaju odgovor, svaki s dugmadima Confirm i Decline.',
          caption: 'Pregled rezervacija',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Automatske WhatsApp poruke trebaju Meta poslovni nalog, vaš WhatsApp broj i karticu za Metine naknade po poruci.',
        'Gosti bez WhatsApp-a ne dobiju automatsku poruku, ali odgovor uvek vide na svojoj stranici rezervacije.',
        'Rezervacija je zahtev dok na njega ne odgovorite; tirumi sam ništa ne potvrđuje.',
      ],
      faqTitle: 'Pitanja o rezervacijama',
      faq: [
        { q: 'Treba li gostu nalog?', a: 'Ne. Dovoljni su ime i broj telefona.' },
        { q: 'Da li tirumi potvrđuje rezervacije sam?', a: 'Ne. Neko iz vašeg lokala potvrdi, odbije ili predloži drugi termin.' },
        { q: 'Kako gost saznaje odgovor?', a: 'Na svojoj stranici rezervacije, koja se osveži za nekoliko sekundi, i na WhatsApp-u ako ste ga podesili ili ako dodirnete „Javi gostu“.' },
        { q: 'Mogu li da isključim rezervacije?', a: 'Možete, u bilo kom trenutku, u podešavanjima usluge.' },
      ],
      related: ['website', 'analytics', 'digital-menu'],
    },

    website: {
      meta: {
        title: 'Sajt za restoran sa stranicom za svako jelo | tirumi',
        description:
          'Vaš meni postaje brz sajt na vašem domenu: posebna stranica za svako jelo na tri jezika, s podacima koje čitaju pretraživači i AI asistenti.',
      },
      name: 'Sajt i pretraga',
      cardLine: 'Vaš sajt, s posebnom stranicom za svako jelo',
      eyebrow: 'Sajt i pretraga',
      h1: 'Vaš meni kao sajt koji čitaju ljudi i pretraživači',
      lede: 'tirumi objavi vašu početnu stranicu, meni, svaku kategoriju, svako jelo i stranicu za rezervacije kao pravi HTML na vašem domenu, na tri jezika.',
      shot: {
        screen: 'guest-05-dish-detail',
        alt: 'Stranica jela na telefonu: veliko polje za sliku, opis, alergeni, porcija i cena.',
        caption: 'Svako jelo ima svoju stranicu i adresu',
      },
      feature: {
        kind: 'pages',
        h2: 'Šta se objavi iz vašeg menija',
        intro: 'Svaka stranica je pravi HTML na svojoj adresi, na bosanskom, engleskom i arapskom.',
        items: [
          { title: 'Početna stranica', text: 'Ko ste, gde ste i kako se rezerviše.' },
          { title: 'Meni', text: 'Svaka kategorija na svojoj stranici.' },
          { title: 'Svako jelo', text: 'Posebna stranica za svako jelo, sa slikom, alergenima i cenom.' },
          { title: 'Rezervacije', text: 'Kad su rezervacije uključene.' },
          { title: 'Za pretraživače', text: 'Mapa sajta, strukturirani podaci i datoteka llms.txt.' },
        ],
        note: 'Sve se pripremi unapred, iz istog menija iz kojeg gosti poručuju.',
      },
      pointsTitle: 'Šta dobijate',
      points: [
        { title: 'Stranica za svako jelo', text: 'Svako jelo ima svoju adresu koju možete podeliti, na bosanskom, engleskom i arapskom.' },
        { title: 'Vaš domen', text: 'Stranica je na domenu vašeg lokala, a ne na našem.' },
        { title: 'Čitljivo mašinama', text: 'Strukturirani podaci o restoranu, meniju, čestim pitanjima i rezervacijama, uz mapu sajta.' },
        { title: 'Spremno za AI asistente', text: 'Običan HTML i datoteka llms.txt, pa i asistenti koji ne pokreću JavaScript mogu da pročitaju meni.' },
        { title: 'Brzo na telefonu', text: 'Stranice se pripremaju unapred, pa se brzo otvaraju i na mobilnom internetu.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Treba vam sopstveni domen na kojem će sajt biti.',
        'Kad uključite ili isključite rezervacije ili režim „samo meni“, objavljeni sajt se promeni tek kad se ponovo izgradi; to podešavamo za svaki lokal posebno.',
        'Nijedan sajt ne može da obeća mesto na Google-u. Novi domen pretraživači otkrivaju mesecima.',
      ],
      faqTitle: 'Pitanja o sajtu',
      faq: [
        { q: 'Treba li mi poseban sajt?', a: 'Ne. tirumi ga napravi iz vašeg menija. Ako već imate sajt, s njega postavite link na meni.' },
        { q: 'Hoće li moj lokal biti na vrhu Google-a?', a: 'To niko ne može da obeća. tirumi pretraživačima i AI asistentima daje čiste, čitljive stranice; mesto u pretrazi traži vreme i zavisi od mnogo čega.' },
        { q: 'Radi li s mojim domenom?', a: 'Radi. Sajt je na domenu vašeg lokala.' },
      ],
      related: ['digital-menu', 'languages', 'reservations'],
    },

    till: {
      meta: {
        title: 'Radi uz vašu kasu, bez izdavanja računa | tirumi',
        description:
          'tirumi radi uz vašu fiskalnu kasu i ne izdaje fiskalne račune. Šta beleži, šta kaže srpski zakon i šta je u planu.',
      },
      name: 'Kasa i fiskalni uređaj',
      cardLine: 'Uz vašu kasu, pošteno objašnjeno',
      eyebrow: 'Kasa i fiskalni uređaj',
      h1: 'Kasa i fiskalni uređaj ostaju. tirumi radi uz njih.',
      lede: 'tirumi prima narudžbine i šalje ih u kuhinju, na šank i konobarima. Nije kasa ni fiskalni uređaj: svaka prodaja i dalje ide preko vaše fiskalne kase, kako zakon traži.',
      shot: {
        screen: 'admin-11-cash',
        alt: 'Dve narudžbine na spisku narudžbina. Na svakoj su sto, iznos, gotovina ili terminal i dugme „Mark fiscalized“ za osoblje.',
        caption: 'Narudžbine: osoblje upiše gotovinu ili terminal, pa pritisne „Mark fiscalized“ kad je prodaja otkucana',
      },
      feature: {
        kind: 'flow',
        h2: 'Ko šta radi u jednoj prodaji',
        intro: 'tirumi vodi narudžbinu. Prodaju vodi vaša kasa i fiskalni uređaj, kako zakon traži.',
        laneTirumi: 'tirumi',
        laneYours: 'Vaša kasa i fiskalni uređaj',
        steps: [
          { who: 'tirumi', title: 'Gost poruči', text: 'S telefona, za stolom.' },
          { who: 'tirumi', title: 'Kuhinja, šank i konobar to vide', text: 'Na svojim ekranima, čim je poslata.' },
          { who: 'yours', title: 'Prodaja se otkuca', text: 'Osoblje je otkuca na kasi; fiskalni uređaj odštampa račun.' },
          { who: 'tirumi', title: 'Obeleženo kao otkucano', text: 'Osoblje obeleži narudžbinu; dnevni izveštaj pokaže šta još fali.' },
        ],
        planned: 'U planu, još nije napravljeno: automatsko slanje plaćenih narudžbina na vaš fiskalni uređaj.',
        shot: { screen: 'admin-03-flag', alt: 'Dnevni izveštaj s upozorenjem: 12 narudžbina još nije obeleženo kao fiskalizovano; otkucajte ih na kasi, pa ih obeležite pod „Orders“.', caption: 'Dnevni izveštaj upozorava na narudžbine koje još nisu obeležene' },
      },
      pointsTitle: 'Šta tirumi radi danas',
      points: [
        { title: 'Ne izdaje račune', text: 'tirumi ne izdaje fiskalne račune i ne sme da se pokazuje inspektoru kao fiskalni sistem.' },
        { title: 'Beleži da je otkucano', text: 'Osoblje svaku narudžbinu obeleži kao fiskalizovanu i može da upiše broj računa s fiskalnog uređaja.' },
        { title: 'Pokaže šta fali', text: 'Dnevni izveštaj pokaže koliko narudžbina još nije obeleženo kao otkucano na fiskalnom uređaju.' },
        { title: 'Beleži terminal', text: 'Konobar obeleži „terminal“ ili „gotovina“, pa se zbir s terminala može uskladiti s narudžbinama.' },
      ],
      sections: [
        {
          h2: 'Na čemu radimo',
          paras: [
            'U planu, još nije napravljeno: slanje plaćenih narudžbina direktno na postojeću fiskalnu kasu i upisivanje broja računa nazad u tirumi, počevši od uređaja čiji proizvođači objavljuju uputstva za povezivanje. Planiramo da se povežemo s kasom koju već imate, a ne da budemo ESIR ili PFR.',
            'Kad to bude radilo u pravom lokalu, napisaćemo ovde. Ne pre.',
          ],
        },
        {
          h2: 'Šta kaže zakon (Srbija)',
          paras: [
            'Fiskalizacija u Srbiji uređena je Zakonom o fiskalizaciji („Službeni glasnik RS“, 153/2020, s izmenama 96/2021, 138/2022 i 80/2026). Račun se izdaje preko ESIR-a, elektronskog sistema za izdavanje fiskalnih računa, koji mora biti odobren i upisan u registar Poreske uprave.',
            'Uz ESIR idu procesor fiskalnih računa (PFR), lokalni ili virtuelni, i bezbednosni element koji Poreska uprava izdaje obvezniku fiskalizacije. tirumi nije ESIR ni PFR i ne izdaje račune.',
            'Ovo je sažetak, a ne pravni savet; pregledano 29. 11. 2026. Pregled se ne bavi Bosnom i Hercegovinom ni Hrvatskom.',
          ],
        },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'tirumi nije fiskalni uređaj i ne izdaje fiskalne račune.',
        'Direktne veze s kasom (POS) danas nema; osoblje prodaju otkucava na kasi kao i do sada.',
        'Terminal za kartice nije povezan; plaćanja na njemu se upisuju ručno.',
        'Vraćanje novca u tirumiju je samo beleška; sam povraćaj novca ide preko terminala ili kase.',
      ],
      faqTitle: 'Pitanja o kasi i fiskalizaciji',
      faq: [
        { q: 'Da li tirumi izdaje fiskalne račune?', a: 'Ne. Izdaje ih vaša fiskalna kasa. tirumi samo čuva broj računa koji osoblje upiše.' },
        { q: 'Moram li da menjam kasu?', a: 'Ne. tirumi radi uz kasu i fiskalni uređaj koje već imate.' },
        { q: 'Hoće li se narudžbine same pojaviti na kasi?', a: 'Danas ne. Direktna veza s fiskalnim uređajima je u planu; do tada osoblje otkucava prodaju na kasi kao i do sada.' },
        { q: 'Da li se novi zakon o fiskalizaciji odnosi na tirumi?', a: 'Zakon se odnosi na obveznike fiskalizacije, a tirumi nije fiskalni sistem i ne izdaje račune. Za svoj lokal pitajte računovođu.' },
      ],
      related: ['analytics', 'waiter', 'kitchen'],
    },
  },

  demo: {
    meta: {
      title: 'Demo restoran: ceo tok posluživanja | tirumi',
      description:
        'Casa Demo je izmišljeni restoran koji pokreće ceo sistem: telefon gosta, ekran u kuhinji, telefon konobara i pregled za vlasnika. Zakažite demo.',
    },
    name: 'Demo',
    eyebrow: 'Demo',
    h1: 'Ceo tok posluživanja, od telefona gosta do vašeg pregleda',
    lede: 'Casa Demo je izmišljeni restoran s izmišljenim podacima koji pokreće ceo sistem. Narudžbina poslata s telefona gosta trenutak kasnije stoji na ekranu u kuhinji.',
    pairs: [
      {
        caption: 'Telefon gosta i ekran u kuhinji',
        a: { screen: 'guest-11-order-tracking', alt: 'Telefon gosta s računom stola i tokom narudžbine.', caption: 'Gost' },
        b: { screen: 'kitchen-01-board', alt: 'Ekran u kuhinji s novim narudžbinama, onima u pripremi i gotovim.', caption: 'Kuhinja' },
      },
      {
        caption: 'Telefon konobara i pregled za vlasnika',
        a: { screen: 'waiter-01-attention', alt: 'Telefon konobara sa stolovima koji traže pažnju.', caption: 'Konobar' },
        b: { screen: 'admin-01-dashboard', alt: 'Pregled za vlasnika: današnji promet, narudžbine, stolovi i šta da se uradi sledeće.', caption: 'Vlasnik' },
      },
    ],
    tryTitle: 'Šta demo pokazuje',
    tryList: [
      'Skenirate kod na stolu i poručite kao gost, s napomenom za kuhinju',
      'Narudžbina stigne na ekran u kuhinji i na šanku, gde je obeležite kao spremnu',
      'Pozovete konobara i zatražite račun, i vidite to na telefonu konobara',
      'Otvorite pregled za vlasnika, dnevni izveštaj i analizu menija',
      'Prebacite meni na bosanski ili arapski',
    ],
    howTitle: 'Kako ga videti',
    howParas: [
      'Zakažite demo: pokazaćemo vam ceo sistem, na vašem i našem telefonu, za otprilike 20 minuta, na video pozivu ili uživo u Sarajevu.',
      'Demo radi u pregledaču s izmišljenim podacima; ništa što u njemu uradite ne stiže u pravu kuhinju.',
    ],
    cta: 'Zakažite demo',
  },

  contact: {
    meta: {
      title: 'Zakažite demo za kafić ili restoran | tirumi',
      description:
        'Recite nam nešto o svom lokalu, a za otprilike 20 minuta pokazaćemo vam ceo sistem: poručivanje, ekran u kuhinji, obaveštenja konobarima i pregled.',
    },
    name: 'Zakažite demo',
    eyebrow: 'Kontakt',
    h1: 'Zakažite demo',
    lede: 'Recite nam ukratko o svom lokalu. Javićemo se u roku od jednog radnog dana i pokazati vam ceo sistem, na vašem i našem telefonu, za otprilike 20 minuta: na video pozivu ili uživo u Sarajevu.',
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
      message: 'Šta biste želeli da vidite?',
      messageHint: 'Nije obavezno. Na primer: broj stolova, koju kasu imate, koje jezike govore vaši gosti.',
      heard: 'Kako ste čuli za nas?',
      heardOptions: [
        { value: 'google', label: 'Google ili drugi pretraživač' },
        { value: 'ai-assistant', label: 'ChatGPT ili drugi AI asistent' },
        { value: 'social', label: 'Facebook ili Instagram' },
        { value: 'linkedin', label: 'LinkedIn' },
        { value: 'recommendation', label: 'Preporuka' },
        { value: 'saw-it', label: 'Videli smo ga u nekom lokalu' },
        { value: 'other', label: 'Drugo' },
      ],
      choose: 'Izaberite',
      consent: 'Ove podatke koristimo samo da vam odgovorimo i dogovorimo demo. Pogledajte obaveštenje o privatnosti.',
      submit: 'Pošaljite',
      required: 'obavezno',
    },
    direct: {
      title: 'Radije biste razgovarali direktno?',
      text: 'Pišite ili zovite Kerima, koji je napravio tirumi.',
      emailLabel: 'E-mail',
      phoneLabel: 'Telefon',
    },
    next: {
      title: 'Šta sledi',
      steps: [
        'Javićemo se u roku od jednog radnog dana da dogovorimo termin.',
        'Na pozivu pokazujemo ceo tok posluživanja i odgovaramo na pitanja o vašem lokalu, kasi i gostima.',
        'Ako vam odgovara, zajedno planiramo uvođenje: meni, stolove, QR kodove, ekrane.',
      ],
    },
  },

  about: {
    meta: {
      title: 'O tirumiju: napravljeno u Sarajevu za region',
      description:
        'tirumi pravi Horalix u Sarajevu za kafiće i restorane u Bosni i Hercegovini i regionu. Ko smo, kako radimo i odakle ime.',
    },
    name: 'O nama',
    h1: 'Napravljeno u Sarajevu, po meri načina na koji rade ugostiteljski objekti',
    lede: 'tirumi je QR poručivanje, ekrani za kuhinju, obaveštenja za konobare i pregled za vlasnika u jednom sistemu, za kafiće i restorane u Bosni i Hercegovini i regionu.',
    sections: [
      {
        h2: 'Odakle ime',
        paras: [
          '„ti“ je gost, a „mi“ je lokal. tirumi je između: gost kaže šta želi, a lokal to odmah čuje.',
        ],
      },
      {
        h2: 'Ko ga pravi',
        paras: [
          'tirumi u Sarajevu prave Kerim i tim Horalixa. Poručivanje sa stola svakodnevno se koristi u jednom pilot-kafiću u Sarajevu.',
        ],
      },
      {
        h2: 'Kako radimo',
        paras: [
          'Navodimo samo ono što proizvod danas radi. Gde treba nešto kupiti ili podesiti s vaše strane, to kažemo; ono što je tek u planu, nazivamo planom.',
          'Ne izmišljamo kupce, brojke ni recenzije. Ekrani proizvoda na ovom sajtu prikazuju Casa Demo, izmišljeni restoran s izmišljenim podacima.',
          'Kad pišemo o zakonima, čitamo službene tekstove i uz sve stavljamo datum. Naši sažeci nisu pravni savet.',
        ],
      },
      {
        h2: 'Javite se',
        paras: ['tirumi je najlakše proceniti kad ga vidite u radu. Zakažite demo i pokazaćemo vam ga.'],
      },
    ],
  },

  privacy: {
    meta: {
      title: 'Privatnost podataka na sajtu tirumi',
      description:
        'Šta sajt tirumi prikuplja (samo ono što pošaljete u obrascu za demo), zašto, ko to obrađuje, koliko dugo čuvamo podatke i koja su vaša prava.',
    },
    name: 'Privatnost',
    h1: 'Obaveštenje o privatnosti',
    updated: 'Poslednja izmena: 29. novembra 2026.',
    lede: 'Ovo obaveštenje se odnosi na ovaj sajt. Proizvod tirumi koji se koristi u lokalima ima svoje obaveštenje o privatnosti za goste.',
    sections: [
      {
        h2: 'Ko je odgovoran',
        paras: [
          'Za ovaj sajt odgovoran je Horalix d.o.o. iz Sarajeva, naveden u impresumu. Kontakt: kerim@horalix.com.',
        ],
      },
      {
        h2: 'Šta prikupljamo',
        paras: [
          'Samo ono što upišete u obrazac „Zakažite demo“: ime, lokal, grad, e-mail, po želji broj telefona i poruku, vrstu lokala i kako ste čuli za nas.',
          'Sajt ne postavlja kolačiće i nema skripti za oglase ni praćenje. Web hosting zbog bezbednosti čuva uobičajene zapise servera (na primer IP adresu i vreme zahteva).',
        ],
      },
      {
        h2: 'Zašto ih koristimo',
        paras: [
          'Da odgovorimo na vaš zahtev i dogovorimo demo, kako ste i tražili. Vaše podatke ne prodajemo niti ih koristimo za nepovezani marketing.',
        ],
      },
      {
        h2: 'Ko ih obrađuje',
        paras: [
          'Obrazac obrađuje usluga za obrasce našeg web hostinga (Netlify), koja ga prosleđuje na naš e-mail. Vaši podaci se čuvaju tamo i u našem poštanskom sandučetu.',
        ],
      },
      {
        h2: 'Koliko dugo ih čuvamo',
        paras: ['Najduže 24 meseca od poslednjeg kontakta, osim ako postanete korisnik ili ranije zatražite brisanje.'],
      },
      {
        h2: 'Vaša prava',
        paras: [
          'Možete tražiti uvid u svoje podatke, ispravku ili brisanje, ili se usprotiviti njihovoj upotrebi, pišući na kerim@horalix.com. U Bosni i Hercegovini možete se žaliti Agenciji za zaštitu ličnih podataka (AZLP), a u Srbiji Povereniku za informacije od javnog značaja i zaštitu podataka o ličnosti.',
        ],
      },
    ],
  },

  imprint: {
    meta: {
      title: 'Impresum: podaci o kompaniji | tirumi',
      description:
        'Ko objavljuje sajt tirumi: Horalix d.o.o., Sarajevo, Bosna i Hercegovina, i kako nas kontaktirati e-mailom i telefonom.',
    },
    name: 'Impresum',
    h1: 'Impresum',
    lede: 'Ovaj sajt objavljuje Horalix d.o.o., Sarajevo.',
    fields: [
      { label: 'Proizvod', value: 'tirumi' },
      { label: 'Kompanija', value: 'Horalix d.o.o.' },
      { label: 'Mesto', value: 'Sarajevo, Bosna i Hercegovina' },
      { label: 'Kontakt', value: 'Kerim, kerim@horalix.com, +387 62 340 020' },
    ],
    sections: [
      {
        h2: 'O sadržaju',
        paras: [
          'Ekrani proizvoda prikazuju Casa Demo, izmišljeni restoran s izmišljenim podacima. 3D scena sa stolom je generisana slika; njen QR kod se ne može skenirati.',
          'Sažeci propisa na ovom sajtu nisu pravni savet.',
        ],
      },
    ],
  },

  thanks: {
    meta: {
      title: 'Hvala: zahtev za demo je stigao | tirumi',
      description: 'Vaš zahtev za demo je stigao. Javićemo se u roku od jednog radnog dana da dogovorimo termin za dvadesetak minuta prikaza tirumija.',
    },
    name: 'Hvala',
    h1: 'Hvala, vaš zahtev je stigao',
    text: 'Javićemo se u roku od jednog radnog dana da dogovorimo termin za demo. Ako je hitno, zovite +387 62 340 020.',
    back: 'Nazad na početnu',
  },

  'website-check': toolSr,
};
