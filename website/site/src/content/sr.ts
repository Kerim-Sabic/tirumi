import type { SiteCopy } from './types';
import { toolSr } from './tool-sr';

/**
 * Srpski tekst, latinica, ekavica, napisan za vlasnike i menadžere kafića i restorana u Srbiji.
 * Isti podaci i ograničenja kao en.ts i bs.ts, ali srpski pojmovi i srpski zakon.
 * Pravila (docs/plans/website.md, „Copy rules“):
 * - nikad ne tvrditi da tirumi izdaje fiskalne račune ni da je fiskalni uređaj, ESIR ili PFR;
 * - nema plaćanja karticom na telefonu gosta (online plaćanje nije uključeno);
 * - nikad „prvi“, „jedini“ ni „first“/„only“; bez izmišljenih brojki, kupaca ili ocena;
 * - meni za goste je na bosanskom, engleskom i arapskom; srpskog menija nema (srpski još nije dostupan);
 * - račun izdaje odobreni ESIR lokala; tirumi nije kasa („Naplata i smene“).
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
        'Gosti skeniraju kod, poručuju, zovu konobara i traže račun. Kuhinja, šank i konobari dobiju svaki zahtev na svoj ekran. Napravljeno u Sarajevu za kafiće i restorane.',
    },
    hero: {
      chip: 'QR poručivanje za kafiće i restorane',
      h1: ['Svaki sto ima ', 'meni', ' koji sluša.'],
      lede: 'Gost skenira kod, poruči, pozove konobara ili zatraži račun. Kuhinja, šank i konobari dobiju svaki zahtev na svoj ekran, a da ga niko ne nosi.',
      primary: 'Zakažite demo',
      secondary: 'Pogledajte demo',
      legend: ['Porudžbina', 'Poziv konobaru', 'Račun, molim'],
      imageAlt:
        'Stalak s QR kodom i natpisom „skeniraj i poruči“, uz telefon s menijem restorana, šolju kafe i račun.',
    },
    flow: {
      eyebrow: 'Jedna porudžbina, od stola do pregleda',
      h2: 'Od telefona gosta do vašeg pregleda, bez trčanja po lokalu',
      intro: 'Svaku porudžbinu dodirne četiri osobe. tirumi svakoj od njih daje ekran koji joj treba i ništa više.',
      steps: [
        {
          who: 'Gost',
          title: 'Skenira i poruči',
          text: 'Meni se otvara u pregledaču na telefonu. Nema aplikacije ni naloga; gost upiše samo ime. Porudžbina ide s napomenom za kuhinju.',
          shot: {
            screen: 'guest-02-menu-home',
            alt: 'Meni za goste na telefonu: istaknuta jela, akcije, pretraga, broj stola i dugme za poziv konobara.',
            caption: 'Meni za gosta za stolom 5',
          },
        },
        {
          who: 'Kuhinja i šank',
          title: 'Dobiju je na svoj ekran',
          text: 'Porudžbina stiže na pravi ekran: sto, koliko čeka, alergeni i napomene. Šank vidi samo pića, kuhinja samo hranu.',
          shot: {
            screen: 'kitchen-01-board',
            alt: 'Ekran u kuhinji s novim porudžbinama, onima u pripremi i gotovim; na svakoj su sto, vreme čekanja i alergeni.',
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
          text: 'Današnji promet, otvoreni stolovi, pozivi i tri najkorisnije stvari koje sada možete da uradite, iz porudžbina poslatih kroz tirumi.',
          shot: {
            screen: 'admin-01-dashboard',
            alt: 'Pregled za vlasnika: današnji promet, broj porudžbina, prosečna porudžbina, zauzeti stolovi i šta da se uradi sledeće.',
            caption: 'Pregled za vlasnika',
          },
        },
      ],
    },
    services: {
      eyebrow: 'Sve što radi',
      h2: 'Šest delova jednog sistema',
      intro:
        'Sve navedeno u nastavku već postoji u proizvodu. Gde s vaše strane treba nešto kupiti ili podesiti, to je naznačeno. Stavke označene kao nove napravljene su i vide se u demu, ali ih još nijedan lokal ne koristi svaki dan.',
      legendLive: 'Radi odmah',
      legendSetup: 'Novo, ili treba nešto s vaše strane',
      groups: [
        {
          title: 'Za goste',
          headline: 'Skeniraju, poruče, pozovu konobara, zatraže račun.',
          items: [
            { text: 'Meni se otvara preko QR koda na stolu, bez aplikacije i naloga', route: 'digital-menu' },
            { text: 'Slika, alergeni, oznake za ishranu, vreme pripreme i porcija, onako kako ih upišete za svako jelo', route: 'digital-menu' },
            { text: 'Pretraga celog menija; rasprodata jela ostaju vidljiva i obeležena', route: 'digital-menu' },
            { text: 'Meni na bosanskom, engleskom i arapskom (zdesna nalevo)', route: 'languages' },
            { text: 'Poručivanje s telefona, s napomenom za kuhinju', route: 'ordering' },
            { text: 'Porudžbina za poneti: vreme preuzimanja danas ili nekog narednog dana, plaćanje pri preuzimanju', route: 'pickup', note: 'novo' },
            { text: 'Opcije i dodaci uz jelo: mleko, veličina, „bez luka“', route: 'digital-menu', note: 'novo' },
            { text: 'Kartica s pečatima posle poručivanja; gost vidi i briše svoje podatke', route: 'loyalty', note: 'novo' },
            { text: 'Praćenje porudžbine: primljena, u pripremi, spremna, poslužena', route: 'ordering' },
            { text: 'Poziv konobaru, traženje računa, podela računa', route: 'ordering' },
            { text: 'Rezervacija stola preko interneta, s odgovorom na posebnoj stranici', route: 'reservations' },
          ],
        },
        {
          title: 'Za kuhinju i šank',
          headline: 'Svaka porudžbina na pravom ekranu, a da je niko ne nosi.',
          items: [
            { text: 'Ekran za kuhinju uživo: sto, vreme čekanja, alergeni i napomene', route: 'kitchen' },
            { text: 'Kuhinja i šank vide samo svoje stavke', route: 'kitchen' },
            { text: 'Zbirni pregled: koliko kojeg jela čeka, priprema se i spremno je', route: 'kitchen' },
            { text: 'Jela se obeležavaju kao spremna; pogrešan dodir poništava se u roku koji sami odredite', route: 'kitchen' },
            { text: 'Istorija i ponovno štampanje; jasno se vidi kad ekran izgubi vezu', route: 'kitchen' },
            { text: 'Rasprodaja jela do kraja smene ili brojanje porcija; otvoreni meniji se menjaju bez osvežavanja stranice', route: 'daily-menu', note: 'novo' },
            { text: 'Bon koji se ne odštampa šalje se ponovo, prebacuje na rezervni štampač ili pokreće upozorenje', route: 'print-safety', note: 'novo' },
            { text: 'Štampanje porudžbina na mrežnom štampaču Epson ili Star', route: 'kitchen', note: 'štampač se kupuje posebno' },
          ],
        },
        {
          title: 'Za konobare i salu',
          headline: 'Znate koji sto vam treba pre nego što vam mahne.',
          items: [
            { text: 'Telefon konobara: hrana za iznošenje, stolovi koji zovu, računi za donošenje', route: 'waiter' },
            { text: 'Konobar beleži kako je sto platio: gotovinom ili na terminalu', route: 'waiter' },
            { text: 'Porudžbine s telefona konobara; jedan račun i jedna zajednička korpa po stolu', route: 'waiter-ordering', note: 'novo' },
            { text: 'Naplata za stolom: ceo račun ili podeljen, gotovinom ili na terminalu', route: 'waiter-ordering', note: 'novo' },
            { text: 'Spisak porudžbina za poneti na pultu: spremno, naplata, preuzeto', route: 'pickup', note: 'novo' },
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
            { text: 'Dnevni izveštaj i zatvaranje dana prema gotovini u fioci i terminalu', route: 'analytics' },
            { text: 'Jela koja gosti otvore, ali ne poruče', route: 'analytics' },
            { text: 'Koliko donose preporuke, u poređenju sa stolovima kojima nisu bile prikazane', route: 'analytics' },
            { text: 'Uređivanje menija na tri jezika; akcije i kombinacije', route: 'digital-menu' },
            { text: 'Vremena menija i dnevni meni s cenom za taj dan, objavljeni na vašem sajtu', route: 'daily-menu', note: 'novo' },
            { text: 'Normativi, prijem robe, popis, otpis i trošak namirnica; CSV datoteke za vašeg računovođu', route: 'stock', note: 'novo' },
            { text: 'Lista gostiju, kartica s pečatima, kodovi za popust i kampanje', route: 'loyalty', note: 'novo' },
            { text: 'Naplata i smene: podela računa, storno i popust uz razlog, smene, presek smene (X) i zaključak dana (Z), nisu fiskalni izveštaji', route: 'till-basics', note: 'novo' },
            { text: 'Rezultati konobara, nalozi za osoblje i evidencija svih izmena', route: 'analytics' },
            { text: 'Dva ili više lokala pod jednim nalogom vlasnika', route: 'analytics' },
          ],
        },
        {
          title: 'Uvođenje i oprema',
          headline: 'Telefoni i tableti koje već imate, QR kodovi koje odštampate.',
          items: [
            { text: 'Uvoz menija iz Excela, CSV-a, izvoza artikala s vaše kase, PDF-a ili teksta', route: 'onboarding', note: 'novo' },
            { text: 'Spisak koraka pre otvaranja i prekidač za svaku funkciju', route: 'onboarding', note: 'novo' },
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
            { text: 'Račun izdaje vaš odobreni ESIR; osoblje u tirumiju obeleži svaku porudžbinu kad je otkucana', route: 'till' },
            { text: 'Plaćanja na terminalu beleže se po stolu, radi usklađivanja', route: 'till' },
            { text: 'Otvoreni API za kase i agent u lokalu za kase na računaru', route: 'connections', note: 'novo' },
            { text: 'Veze s fiskalnim sistemima za Srbiju, Hrvatsku i Republiku Srpsku', route: 'connections', note: 'samo u test režimu' },
            { text: 'Veza sa Tring fiskalnim štampačima, samo za Federaciju BiH (ne za Srbiju)', route: 'connections', note: 'napravljeno, zaključano do pisanog mišljenja poreske uprave FBiH' },
            { text: 'Štampanje porudžbina na štampače Epson (Server Direct Print) i Star (CloudPRNT)', route: 'kitchen', note: 'štampač se kupuje posebno' },
            { text: '„Javi gostu“ preko WhatsApp-a, Vibera ili SMS-a, s vašeg telefona', route: 'reservations' },
            { text: 'Automatske WhatsApp poruke o rezervacijama', route: 'reservations', note: 'treba WhatsApp Business nalog' },
          ],
        },
      ],
    },
    languages: {
      eyebrow: 'Jezici',
      h2: 'Meni za goste je na bosanskom, engleskom i arapskom',
      text: 'Jezik bira telefon gosta, a gost ga može i sam promeniti. Arapski se čita zdesna nalevo. Meni napišete jednom; tirumi može automatski da prevede ostale jezike, a ono što je neko ručno ispravio automatski prevod ne prepisuje. Meni za goste je danas na bosanskom, engleskom i arapskom; srpski još nije dostupan.',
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
      h2: 'Vaša kasa i ESIR ostaju. tirumi radi uz njih.',
      text: 'tirumi ne izdaje račune. Porudžbine idu u kuhinju, na šank i konobarima, a račun i dalje izdaje vaš odobreni ESIR, kao i do sada.',
      points: [
        'tirumi ne izdaje fiskalne račune.',
        'Osoblje obeleži svaku porudžbinu kad je otkucana na ESIR-u, a dnevni izveštaj pokaže porudžbine uz koje broj računa još nije upisan, da ih isti dan proverite.',
        'Otvoreni API za kase je nov i još nije povezan ni u jednom lokalu, pa izveštaji obuhvataju samo porudžbine poslate kroz tirumi.',
      ],
      link: 'Kako tirumi radi uz vašu kasu i ESIR',
    },
    fiscal: {
      eyebrow: 'Fiskalizacija, ukratko',
      h2: 'Fiskalna kasa u Srbiji, u četiri tačke',
      intro: 'Vlasnici nas često pitaju o fiskalizaciji. Evo ukratko šta kaže zakon.',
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
          text: 'tirumi nije ESIR, nije PFR i ne izdaje fiskalne račune. Vaša kasa izdaje račun, a tirumi radi uz nju: prima porudžbine i šalje ih u kuhinju, na šank i konobarima.',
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
          a: 'Ne. Račun i dalje izdaje vaš odobreni ESIR. Osoblje u tirumiju obeleži da je porudžbina otkucana, a dnevni izveštaj pokaže porudžbine uz koje broj računa još nije upisan.',
        },
        {
          q: 'Da li se povezuje s mojom kasom?',
          a: 'Još ni u jednom lokalu. Otvoreni API za kase i agent u lokalu su novi: napravljeni su i probani u test režimu. Dok kasa nije povezana, osoblje porudžbine otkucava na kasi kao i do sada, a izveštaji obuhvataju porudžbine poslate kroz tirumi.',
        },
        {
          q: 'Mogu li gosti da plate karticom preko telefona?',
          a: 'Danas ne. Gost zatraži račun s telefona i plati za stolom, gotovinom ili na vašem terminalu za kartice; konobar beleži način plaćanja.',
        },
        {
          q: 'Kakva mi oprema treba?',
          a: 'Telefoni ili tableti s pregledačem za kuhinju i konobare, i odštampani QR kodovi. Mrežni štampač porudžbina nije obavezan i kupuje se posebno.',
        },
        {
          q: 'Na kojim jezicima radi?',
          a: 'Meni za goste je na bosanskom, engleskom i arapskom. Ekrani za osoblje i upravu su za sada na engleskom, a uputstva za osoblje na bosanskom i engleskom.',
        },
        {
          q: 'Šta još ne radi?',
          a: 'Nema dostave i nema plaćanja karticom na telefonu gosta. Opcije uz jelo, poručivanje preko konobara, kartica s pečatima, dnevni meni, naplata i smene, porudžbine za poneti, zalihe i normativi, uvoz menija i sigurnost štampanja su novi: napravljeni su i vide se u demu, ali ih još nijedan lokal ne koristi svaki dan. Fiskalne veze su samo u test režimu i isključene su za svaki lokal. Kampanje ne šalju ništa dok ne povežete WhatsApp ili e-poštu i dok advokat ne pregleda tekstove saglasnosti.',
        },
        {
          q: 'Da li tirumi zamenjuje fiskalnu kasu?',
          a: 'Ne. Ima naplatu i smene (novo): račun po stolu, podelu računa, storno i popust uz razlog, smene i fioku za novac, a uz to i zalihe i normative (novo), za vašu sopstvenu kontrolu. Svaka prodaja i dalje ide preko vašeg odobrenog ESIR-a, a zaključak dana u tirumiju je interni izveštaj, ne fiskalni.',
        },
        {
          q: 'Koliko košta?',
          a: 'Cene još nisu objavljene. Zakažite demo i poslaćemo vam ponudu za vaš lokal.',
        },
      ],
    },
    cta: {
      h2: 'Zakažite demo',
      text: 'Pokazaćemo vam ceo sistem, na vašem i našem telefonu, za otprilike 20 minuta, i odgovoriti na vaša pitanja o lokalu.',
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
      lede: 'Gost skenira kod na stolu i meni se otvori u pregledaču, s fotografijom, alergenima, oznakama za ishranu, vremenom pripreme i porcijom, onako kako ih upišete za svako jelo. Cenu promenite ili jelo obeležite kao rasprodato jednim dodirom.',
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
          {
            title: 'Opcije i dodaci (novo)',
            text: 'Mleko, veličina i dodaci, svaki sa svojim doplatom. Obavezan izbor mora da se napravi pre nego što jelo uđe u porudžbinu, a kuhinja na porudžbini vidi šta je izabrano.',
            shot: { screen: 'guest-17-options', alt: 'Flat white na telefonu: alergeni, obavezan izbor mleka s ovsenim mlekom uz doplatu od 0,50 KM i dugme „Add to order“.', caption: 'Izbor mleka' },
          },
        ],
      },
      pointsTitle: 'Šta meni radi',
      points: [
        { title: 'Bez aplikacije i naloga', text: 'QR kod otvara meni u bilo kom pregledaču. Gosta se pita samo za ime.' },
        { title: 'Alergeni i oznake za ishranu', text: 'Uz jelo se prikazuju alergeni i oznake za ishranu koje je lokal uneo, uz vreme pripreme i porciju, kao podsetnik; osoblje alergene i dalje proverava s gostom.' },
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
        'Opcije i dodaci uz jelo (mleko, veličina, „bez luka“) su novi: napravljeni su i vide se u demu, ali ih još nijedan lokal ne koristi svaki dan.',
        'Ako za ceo lokal imate jedan QR kod, gost sam upisuje broj stola; kodovi za svaki sto to izbegavaju.',
        'Na TV meniju cene stoje bez oznake valute.',
        'Alergeni i oznake za ishranu pokazuju ono što upišete; meni gostima s alergijom kaže da to jave konobaru.',
      ],
      faqTitle: 'Pitanja o digitalnom meniju',
      faq: [
        { q: 'Da li gostu treba aplikacija ili nalog?', a: 'Ne. Meni se otvori u pregledaču preko QR koda, a gosta pitamo samo za ime.' },
        { q: 'Mogu li da prikažem alergene?', a: 'Da. Uz svako jelo mogu stajati alergeni, a vide se i na porudžbinama u kuhinji.' },
        { q: 'Kako da obeležim jelo kao rasprodato?', a: 'Jednim dodirom u uređivanju menija. Jelo ostaje u meniju s oznakom da je rasprodato, pa gost ne bude iznenađen. Novo: kuhinja može da rasproda jelo do kraja smene ili da broji njegove porcije.' },
        { q: 'Mogu li gosti da izaberu ovseno mleko ili da izostave luk?', a: 'Mogu, uz opcije uz jelo (novo): obavezni i neobavezni izbori, svaki sa svojim doplatom, vidljivi na porudžbini u kuhinji.' },
        { q: 'Mogu li imati dnevni ručak ili happy hour?', a: 'Da. Postavite akcijsku cenu s početkom i krajem; dok traje, meni prikazuje staru i novu cenu.' },
        { q: 'Treba li mi poseban štampač za QR kodove?', a: 'Ne, može bilo koji. tirumi napravi list za štampu sa kodom za svaki sto ili jednim kodom za ulaz.' },
      ],
      related: ['languages', 'ordering', 'daily-menu'],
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
        intro: 'Isti sto, ista jela, iste cene (demo restoran, izmišljeni podaci). Menja se samo jezik, a na arapskom se ceo meni okrene zdesna nalevo.',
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
        { title: 'Vaše ispravke ostaju', text: 'Tekst koji je neko ručno ispravio ne prepisuje sledeći automatski prevod.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Za goste danas postoje tri jezika: bosanski, engleski i arapski. Novi dolaze tek kad budu prevedeni i provereni.',
        'Srpski meni za goste još nije dostupan; meni je danas na bosanskom, engleskom i arapskom.',
        'Automatski prevod treba neko da pročita pre nego što ga gosti vide; kvalitet nismo proverili za svaki meni.',
        'Ekrani za osoblje i upravu su za sada na engleskom; uputstva za osoblje su na bosanskom i engleskom.',
      ],
      faqTitle: 'Pitanja o jezicima',
      faq: [
        { q: 'Koje jezike gost može da izabere?', a: 'Bosanski, engleski i arapski. Meni se otvori na jeziku telefona, a gost ga može promeniti.' },
        { q: 'Moram li sam da prevodim meni?', a: 'Ne. tirumi može da prevede s jezika na kojem pišete. Prevod ipak pročitajte; vaše ispravke se čuvaju.' },
        { q: 'Mogu li srpski gosti da dobiju srpski meni?', a: 'Ne, zasad ne. Meni za goste je danas na bosanskom, engleskom i arapskom; srpski još nije dostupan. Novi jezici dolaze tek kad budu prevedeni i provereni.' },
        { q: 'Jesu li i ekrani za osoblje prevedeni?', a: 'Još nisu. Ekrani za osoblje i upravu su na engleskom; uputstva za osoblje su na bosanskom i engleskom.' },
      ],
      related: ['digital-menu', 'website', 'ordering'],
    },

    ordering: {
      meta: {
        title: 'Poručivanje sa stola preko QR koda | tirumi',
        description:
          'Gosti poručuju s telefona, prate porudžbinu, zovu konobara i traže račun. Plaća se za stolom, gotovinom ili na vašem terminalu za kartice.',
      },
      name: 'Poručivanje sa stola',
      cardLine: 'Poruče, prate, pozovu konobara, traže račun',
      eyebrow: 'Poručivanje sa stola',
      h1: 'Gosti poručuju kad su spremni, a ne kad konobar bude slobodan',
      lede: 'Gost složi porudžbinu na telefonu i pošalje je s napomenom za kuhinju. Može da je prati, pozove konobara, poruči još jednu turu i zatraži račun, sve sa stola.',
      shot: {
        screen: 'guest-02-menu-home',
        alt: 'Meni za goste na telefonu: istaknuta jela, akcije, pretraga, broj stola i dugme za poziv konobara.',
        caption: 'Meni za sto 5, s pozivom konobaru na vrhu',
      },
      feature: {
        kind: 'steps',
        h2: 'Sa stola, u četiri koraka',
        intro: 'Šta gost uradi i gde to stigne (demo restoran, izmišljeni podaci).',
        steps: [
          {
            title: 'Skenira i upiše ime',
            text: 'QR kod na stolu otvara meni. Bez aplikacije i bez naloga.',
            shot: { screen: 'guest-01-welcome', alt: 'Ekran dobrodošlice na telefonu koji traži samo ime gosta.', caption: 'Jedno pitanje' },
          },
          {
            title: 'Izabere i pošalje',
            text: 'Porudžbina ide u kuhinju i na šank, s napomenom i jednim predlogom koji joj odgovara.',
            shot: { screen: 'guest-08-cart', alt: 'Porudžbina pre slanja, s dva jela i jednim predloženim prilogom.', caption: 'Porudžbina pre slanja' },
          },
          {
            title: 'Prati, pozove, traži račun',
            text: 'Primljena, u pripremi, spremna, poslužena. Konobar i račun su na jedan dodir.',
            shot: { screen: 'guest-11-order-tracking', alt: 'Račun stola: tok porudžbine, podela računa i zahtev za račun.', caption: 'Račun stola' },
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
        { title: 'Jedan predlog, bez nametanja', text: 'Uz porudžbinu se predloži jedna stvar koja joj odgovara. Nikad nije unapred izabrana ni rasprodata, a odbijeni predlog se ne vraća.' },
        { title: 'Prati porudžbinu', text: 'Kratki kod porudžbine koji gost može reći osoblju, a zatim: primljena, u pripremi, spremna, poslužena.' },
        { title: 'Pozove konobara, traži račun', text: 'Jednim dodirom. Vidi se na telefonu konobara, na ekranu sale i na ekranu u kuhinji.' },
        { title: 'Podeli račun', text: 'Gosti za istim stolom mogu da podele račun među sobom.' },
        { title: 'Plati za stolom', text: 'Gotovinom ili na vašem terminalu za kartice, koji donese konobar. Konobar beleži način plaćanja, za obračun na kraju dana.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Plaćanje karticom na telefonu gosta nije uključeno; gosti plaćaju za stolom, gotovinom ili na vašem terminalu.',
        'Vreme koje gost vidi je procena; tirumi još ne računa stvarna vremena pripreme u kuhinji, pa to nije obećanje.',
        'Nema dostave. Porudžbine za poneti s vremenom preuzimanja su nove i imaju svoju stranicu.',
        'Opcije uz jelo, zajednička korpa stola i „još jedna tura“ su novi: napravljeni su i vide se u demu, ali ih još nijedan lokal ne koristi svaki dan.',
        'S telefona koji tri sata miruje više se ne može poručiti za taj sto, pa stari link ne može poslati porudžbinu za tuđi sto.',
      ],
      faqTitle: 'Pitanja o poručivanju',
      faq: [
        { q: 'Da li konobari i dalje primaju porudžbine?', a: 'Da, kad god gost tako želi. Novo: konobari mogu da primaju porudžbine na svom telefonu, na isti račun na koji idu i porudžbine gostiju.' },
        { q: 'Mogu li prijatelji za istim stolom da poručuju zajedno?', a: 'Mogu (novo). Svako dodaje jela sa svog telefona u zajedničku korpu stola, a u kuhinju ide jednom.' },
        { q: 'Može li gost da plati karticom preko telefona?', a: 'Danas ne. Gost zatraži račun s telefona i plati za stolom, gotovinom ili na vašem terminalu za kartice.' },
        { q: 'Šta ako gost pogreši u porudžbini?', a: 'Uklonjeno jelo može se vratiti u korpu, a osoblje može da otkaže porudžbinu uz zabeležen razlog.' },
        { q: 'Mogu li da zaustavim porudžbine kad je kuhinja puna?', a: 'Da. Isključite poručivanje i meni ostaje vidljiv, uz kratko objašnjenje. Sistemu možete javiti i da kuhinja kasni.' },
        { q: 'Mogu li gosti za istim stolom da podele račun?', a: 'Da, s telefona, među sobom.' },
      ],
      related: ['waiter-ordering', 'kitchen', 'digital-menu'],
    },

    kitchen: {
      meta: {
        title: 'Kuhinjski ekran i ekran za šank | tirumi',
        description:
          'Porudžbine se pojave na ekranu u kuhinji i na šanku, a da ih niko ne nosi: sto, vreme čekanja, alergeni i napomene. Mrežni štampač nije obavezan.',
      },
      name: 'Ekran za kuhinju i šank',
      cardLine: 'Porudžbine na pravom ekranu, s alergenima',
      eyebrow: 'Ekran za kuhinju i šank',
      h1: 'Svaka porudžbina na pravom ekranu, a da je niko ne nosi',
      lede: 'Nove porudžbine, one u pripremi i gotove, sa stolom, vremenom čekanja, alergenima i napomenama. Kuhinja vidi hranu, šank piće, a kombinacija se sama podeli između njih.',
      shot: {
        screen: 'kitchen-01-board',
        alt: 'Ekran u kuhinji s kolonama za nove porudžbine, one u pripremi i gotove; porudžbine koje kasne obeležene su crveno.',
        caption: 'Ekran u kuhinji: nove, u pripremi, gotove',
      },
      feature: {
        kind: 'anatomy',
        h2: 'Šta kuvar vidi na jednoj porudžbini',
        intro: 'Sve što treba za kuvanje i serviranje, a da niko ne mora da ide i pita.',
        shot: { screen: 'kitchen-01-ticket', alt: 'Jedna porudžbina na ekranu u kuhinji za sto 11: bašta, porudžbina 011, crvena oznaka kašnjenja od 17 minuta, jela s upozorenjima o alergenima i dugmad „Ready“.', caption: 'Jedna porudžbina na ekranu u kuhinji' },
        notes: [
          { title: 'Sto, deo sale i broj porudžbine', text: 'Sto 11 u bašti, porudžbina #011 i konobar kojem pripada.' },
          { title: 'Vreme, crveno kad kasni', text: 'Koliko se porudžbina već priprema. Kad kasni, pocrveni.' },
          { title: 'Alergeni uz svaku stavku', text: 'Uz stavku stoje alergeni koje je lokal uneo za to jelo, kao podsetnik; osoblje i dalje proverava s gostom.' },
          { title: 'Jedan dodir po jelu', text: 'Jela se obeležavaju kao spremna jedno po jedno, ili cela porudžbina odjednom.' },
        ],
      },
      pointsTitle: 'Šta kuhinja dobija',
      points: [
        { title: 'Porudžbine uživo', text: 'Na svakoj su sto, koliko već čeka, alergeni i napomena gosta. Pozivi i zahtevi za račun stoje na vrhu.' },
        { title: 'Kuhinja i šank odvojeno', text: 'Kuhinja i šank vide samo svoje stavke. Kombinacija burgera i pića sama se podeli: burger u kuhinju, piće na šank.' },
        { title: 'Zbirni pregled', text: 'Koliko kojeg jela trenutno čeka, priprema se i spremno je (na ekranu „All day“).' },
        { title: 'Obeleži i poništi', text: 'Kuvari obeleže jela kao spremna; pogrešan dodir može se poništiti u roku koji odredite (standardno 90 sekundi).' },
        { title: 'Istorija, ponovno štampanje i sigurnost štampanja', text: 'Šta je danas posluženo, uz mogućnost da se porudžbina ponovo odštampa. Novo: bon koji se ne odštampa šalje se ponovo, prebacuje na rezervni štampač ili se prikazuje kao upozorenje dok neko ne reaguje.' },
        { title: 'Zna se kad ekran izgubi vezu', text: 'Ekran pokaže da li je povezan („Live“, „Reconnecting“, „Offline“) i zvoni kad stigne nova porudžbina.' },
      ],
      second: {
        h2: 'Šank vidi samo pića',
        text: 'Isti ekran, filtriran po radnom mestu. Sistemu možete javiti da kuhinja kasni, a porudžbine van radnog vremena čekaju da ih konobar potvrdi.',
        shot: {
          screen: 'kitchen-03-bar',
          alt: 'Ekran na šanku sa samo pićima za svaki sto.',
          caption: 'Isti ekran, kako ga vidi šank',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Ekran radi na bilo kom tabletu ili ekranu s pregledačem.',
        'Za štampanje porudžbina treba mrežni štampač (Epson Server Direct Print ili Star CloudPRNT, 80 ili 58 mm), koji se kupuje posebno; cenu proverite kod prodavca.',
        'Bez mrežnog štampača može se štampati s tableta preko Bluetooth ili USB štampača, ali tablet mora biti uključen, s otvorenim ekranom za kuhinju.',
        'Ugašen štampač ili onaj bez papira ne može da štampa. Sigurnost štampanja (novo) šalje bon ponovo, prebacuje ga na rezervni štampač ili pokreće upozorenje na svakom ekranu osoblja; ekran ostaje glavni.',
        'Novo, vidi se u demu, ali još nije u svakodnevnoj upotrebi ni u jednom lokalu: opcije jela ispod svake stavke, rasprodaja jela s ekrana u kuhinji, sigurnost štampanja i bonovi za poneti, na kojima piše PICKUP, vreme i ime gosta.',
      ],
      faqTitle: 'Pitanja o ekranu za kuhinju',
      faq: [
        { q: 'Kakav ekran mi treba?', a: 'Bilo koji tablet ili ekran s pregledačem. Ništa se ne instalira.' },
        { q: 'Treba li mi štampač?', a: 'Ne. Ekran radi i sam. Ako želite porudžbine na papiru, dodajte mrežni štampač Epson ili Star.' },
        { q: 'Ima li šank svoj ekran?', a: 'Ima. Svako mesto vidi samo svoje stavke, a kombinacija se podeli između kuhinje i šanka.' },
        { q: 'Šta ako nestane interneta?', a: 'Ekran pokaže da se ponovo povezuje ili da je bez veze, pa osoblje zna da treba da proveri; pokušava da se ponovo poveže svakih 15 sekundi.' },
        { q: 'Vide li se alergeni na porudžbini?', a: 'Da. Na porudžbini su napomena gosta i alergeni koje je lokal uneo za jelo, kao podsetnik; osoblje alergene i dalje proverava s gostom.' },
        { q: 'Može li kuhinja da obeleži jelo kao rasprodato?', a: 'Može (novo). S ekrana u kuhinji, do kraja smene, do kraja dana ili do sutra, ili brojanjem porcija. Otvoreni meniji gostiju to pokažu bez osvežavanja stranice.' },
        { q: 'Šta ako se bon ne odštampa?', a: 'Novo: šalje se ponovo ili se prebacuje na rezervni štampač, ako ga imate. Ako ga ništa ne odštampa, ekran u kuhinji, telefoni konobara i administracija pokazuju upozorenje dok ga neko ne odštampa ponovo ili ne obeleži kao rešeno.' },
      ],
      related: ['print-safety', 'waiter', 'daily-menu'],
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
        alt: 'Telefon konobara s iznosima koje stolovi duguju, porudžbinama u kuhinji i karticama stolova koji traže pažnju.',
        caption: 'Telefon konobara: šta je na redu',
      },
      feature: {
        kind: 'anatomy',
        h2: 'Cela sala, u bojama',
        intro: 'Ekran sale pokazuje stanje svakog stola, pa ko god je slobodan vidi šta treba da uradi.',
        shot: { screen: 'floor-02-crop', alt: 'Kartice stolova na ekranu sale: sto 1 traži račun, sto 4 zove konobara, za sto 3 je hrana spremna, tri stola su zauzeta i imaju porudžbine u kuhinji.', caption: 'Ekran sale' },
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
        { title: 'Brza prijava', text: 'Nalog za konobara napravite u nekoliko koraka; kartica za prijavu jednom pokaže adresu, korisničko ime, lozinku i PIN.' },
        { title: 'Kao aplikacija', text: 'Ekran za konobara može se dodati na početni ekran telefona.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Obaveštenja na zaključanom telefonu podešavaju se za svaki lokal, a svaki konobar ih mora dozvoliti na svom telefonu.',
        'Rejoni se postavljaju za svaku smenu; ako niko nije raspoređen, uz sto piše „No waiter yet“.',
        'Terminal za kartice nije povezan: konobar upiše način plaćanja, a dnevni izveštaj ga usklađuje.',
        'Primanje porudžbina i naplata na telefonu konobara su novi: napravljeni su i vide se u demu, ali ih još nijedan lokal ne koristi svaki dan.',
      ],
      faqTitle: 'Pitanja o aplikaciji za konobare',
      faq: [
        { q: 'Moraju li konobari nešto da instaliraju?', a: 'Ne. Ekran za konobara radi u pregledaču na telefonu i može se dodati na početni ekran kao aplikacija.' },
        { q: 'Hoće li konobar dobiti obaveštenje kad je telefon zaključan?', a: 'Može, ali to se mora podesiti za vaš lokal, a svaki konobar mora da dozvoli obaveštenja na svom telefonu. To radimo zajedno s vama pri uvođenju.' },
        { q: 'Mogu li dva konobara da dele rejon?', a: 'Mogu. Menadžer raspoređuje konobare po rejonima za svaku smenu.' },
        { q: 'Kako se konobari prijavljuju?', a: 'Korisničkim imenom i lozinkom s kartice koju napravi vlasnik; na ekranu sale svaki konobar koristi svoje ime i PIN.' },
        { q: 'Mogu li konobari da primaju porudžbine na telefonu?', a: 'Mogu (novo). Poručuju sa stranice stola na svom telefonu, a porudžbina ide na isti račun kao i porudžbine gostiju.' },
      ],
      related: ['waiter-ordering', 'kitchen', 'ordering'],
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
        alt: 'Pregled za vlasnika: današnji promet, broj porudžbina, prosečna porudžbina, zauzeti stolovi, zahtevi za račun i tri stvari za uraditi.',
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
            shot: { screen: 'admin-02-why', alt: 'Naslov analitike u demo restoranu (izmišljeni podaci): neto promet u odnosu na prošlu nedelju, razložen na stolove, goste po stolu, stavke i potrošnju.', caption: 'Analitika' },
          },
          {
            title: 'Šta se isplati da se uradi',
            text: 'Konkretni zadaci, uz to koliko vrede nedeljno, u valuti lokala, i kako stoji meni.',
            shot: { screen: 'admin-04-tiles', alt: 'Pločice analize menija: šta se isplati uraditi nedeljno, koliko donose preporuke, struktura menija i koliko jela ima tačnu maržu.', caption: 'Analiza menija' },
          },
        ],
      },
      pointsTitle: 'Šta vlasnik vidi',
      points: [
        { title: 'Zašto se promet promenio', text: 'U odnosu na prošlu nedelju, po broju stolova, potrošnji po stolu i broju gostiju; po dobu dana, danu i kategoriji.' },
        { title: 'Dnevni izveštaj', text: 'Promet po načinu plaćanja, šta je još neplaćeno i zatvaranje dana prema gotovini u fioci i zbiru s terminala.' },
        { title: 'Gledano, a nenaručeno', text: 'Jela koja gosti otvore, a ne poruče, nedeljno, u valuti lokala, uz predlog: nova slika, bolji opis ili provera cene.' },
        { title: 'Koliko donose preporuke', text: 'Koliko je puta koja preporuka prikazana, prihvaćena i plaćena, u poređenju sa stolovima kojima nije prikazana nijedna.' },
        { title: 'Rezultati konobara', text: 'Stolovi, promet, brzina i ocene gostiju za svakog konobara. Osoblju recite šta se o njima beleži.' },
        { title: 'Evidencija i nalozi', text: 'Ko je šta otkazao, vratio, ponovo odštampao ili promenio, i kada. Vlasnik jednim nalogom vidi više lokala.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Ni u jednom lokalu još nije povezana nijedna kasa (otvoreni API za kase je nov), pa se svi brojevi odnose na porudžbine poslate kroz tirumi, a ne na prodaju otkucanu samo na kasi.',
        'Marže i podela jela po uspešnosti su procena dok za svako jelo ne unesete cenu namirnica.',
        'Prognoza pripreme postaje korisna tek posle nekoliko nedelja prodaje.',
        '„Koliko je aplikacija zaradila“ je gornja granica dok ne uključite kontrolnu grupu stolova; s manje od 100 porudžbina na svakoj strani piše da rezultat nije pouzdan.',
      ],
      faqTitle: 'Pitanja o analitici',
      faq: [
        { q: 'Da li su uključeni i podaci s kase?', a: 'Još ne. Nijedna kasa nije povezana ni u jednom lokalu, pa izveštaji obuhvataju porudžbine poslate kroz tirumi. Otvoreni API za kase je nov.' },
        { q: 'Mogu li da vidim dva lokala zajedno?', a: 'Možete. Jedan nalog vlasnika vidi sve lokale jedan pored drugog, a osoblje svakog lokala vidi samo svoj.' },
        { q: 'Mogu li da zatvorim dan u tirumiju?', a: 'Možete. Dnevni izveštaj uporedi ono što je osoblje upisalo s gotovinom u fioci i zbirom s terminala.' },
        { q: 'Ko sme da menja stvari i da li se to beleži?', a: 'Vlasnik postavlja menadžere, a svako otkazivanje, vraćanje novca, ponovno štampanje i izmena upisuju se u evidenciju izmena koju osoblje i menadžeri ne mogu da menjaju.' },
      ],
      related: ['waiter', 'till-basics', 'loyalty'],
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
      h1: 'Na zahteve za sto odgovorite jednim dodirom',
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
          { title: 'Gost vidi odgovor', text: 'Na svojoj stranici rezervacije čim odgovorite, a na WhatsApp-u ako ste ga podesili.' },
          { title: 'Planovi se menjaju', text: 'Gost može da doda rezervaciju u kalendar i da je otkaže do termina.' },
        ],
      },
      pointsTitle: 'Kako radi',
      points: [
        { title: 'Vaša pravila', text: 'Najraniji i najkasniji termin, najveća grupa i koliko unapred mora da se rezerviše.' },
        { title: 'Vi odlučujete', text: 'Zahtevi čekaju u pregledu rezervacija: potvrdite, odbijete ili predložite drugi termin.' },
        { title: 'Gostova stranica', text: 'Gost vaš odgovor vidi na privatnom linku, može ga dodati u kalendar i otkazati do termina.' },
        { title: 'Javite gostu s telefona', text: 'Jedan dodir otvara WhatsApp, Viber ili SMS na vašem telefonu, bez podešavanja; važi vaša uobičajena tarifa.' },
        { title: 'Automatske WhatsApp poruke', text: '„Primljeno“, „potvrđeno“, „odbijeno“ i „otkazano“, na jeziku gosta, s vašeg WhatsApp Business broja, gostima koji su rezervisali s WhatsApp brojem.' },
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
        'Za automatske WhatsApp poruke potrebni su Meta poslovni nalog, vaš WhatsApp broj i kartica za Metine naknade po poruci.',
        'Gosti bez WhatsApp-a ne dobiju automatsku poruku, ali odgovor vide na svojoj stranici rezervacije.',
        'Rezervacija je zahtev dok na njega ne odgovorite; tirumi sam ništa ne potvrđuje.',
      ],
      faqTitle: 'Pitanja o rezervacijama',
      faq: [
        { q: 'Treba li gostu nalog?', a: 'Ne. Dovoljni su ime i broj telefona.' },
        { q: 'Da li tirumi potvrđuje rezervacije sam?', a: 'Ne. Neko iz vašeg lokala potvrdi, odbije ili predloži drugi termin.' },
        { q: 'Kako gost saznaje odgovor?', a: 'Na svojoj stranici rezervacije, koja se sama osvežava, i na WhatsApp-u ako ste ga podesili ili ako dodirnete „Javi gostu“.' },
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
          'tirumi radi uz vaš odobreni ESIR i ne izdaje fiskalne račune. Šta beleži, šta kaže srpski zakon i šta je u planu.',
      },
      name: 'Kasa i ESIR',
      cardLine: 'Uz vašu kasu, pošteno objašnjeno',
      eyebrow: 'Kasa i ESIR',
      h1: 'Vaša kasa i ESIR ostaju. tirumi radi uz njih.',
      lede: 'tirumi prima porudžbine i šalje ih u kuhinju, na šank i konobarima. Ne izdaje fiskalne račune: račun i dalje izdaje vaš odobreni ESIR. Nova naplata i smene, kao i zalihe i normativi, beleže plaćanja, zatvaraju dan i prate vaše zalihe, ali ne izdaju fiskalne račune.',
      shot: {
        screen: 'admin-11-cash',
        alt: 'Dve porudžbine na spisku porudžbina. Na svakoj su sto, iznos, gotovina ili terminal i dugme „Mark rung up“ za osoblje.',
        caption: 'Porudžbine: osoblje upiše gotovinu ili terminal, pa pritisne „Mark rung up“ kad je prodaja otkucana na ESIR-u',
      },
      feature: {
        kind: 'flow',
        h2: 'Ko šta radi u jednoj prodaji',
        intro: 'tirumi vodi porudžbinu. Račun izdaje vaš odobreni ESIR.',
        laneTirumi: 'tirumi',
        laneYours: 'Vaša kasa i ESIR',
        steps: [
          { who: 'tirumi', title: 'Gost poruči', text: 'S telefona, za stolom.' },
          { who: 'tirumi', title: 'Kuhinja, šank i konobar to vide', text: 'Na svojim ekranima, a da je niko ne nosi.' },
          { who: 'yours', title: 'Prodaja se otkuca', text: 'Osoblje je otkuca na kasi; vaš ESIR izda fiskalni račun.' },
          { who: 'tirumi', title: 'Obeleženo kao otkucano', text: 'Osoblje obeleži porudžbinu; dnevni izveštaj pokaže porudžbine uz koje broj računa još nije upisan.' },
        ],
        planned: 'Novo, samo u test režimu: otvoreni API za kase i fiskalne veze. U Srbiji fiskalni račun uvek izdaje vaš ESIR, a ne tirumi.',
        shot: { screen: 'admin-03-flag', alt: 'Dnevni izveštaj s upozorenjem da za neke porudžbine još nije upisan broj fiskalnog računa: proverite je li svaka otkucana na ESIR-u kad je plaćena, pa to upišite pod „Orders“.', caption: 'Dnevni izveštaj upozorava na porudžbine uz koje broj računa još nije upisan' },
      },
      pointsTitle: 'Šta tirumi radi danas',
      points: [
        { title: 'Ne izdaje račune', text: 'tirumi ne izdaje fiskalne račune i nije fiskalni sistem; inspektoru ga predstavite kao sistem za porudžbine.' },
        { title: 'Beleži da je otkucano', text: 'Osoblje obeleži da je porudžbina otkucana na ESIR-u i može da upiše broj fiskalnog računa koji je izdao vaš ESIR.' },
        { title: 'Pokaže šta fali', text: 'Dnevni izveštaj pokaže koliko porudžbina još nema upisan broj fiskalnog računa, da ih isti dan proverite.' },
        { title: 'Beleži terminal', text: 'Konobar obeleži „terminal“ ili „gotovina“, pa se zbir s terminala može uskladiti s porudžbinama.' },
      ],
      sections: [
        {
          h2: 'Na čemu radimo',
          paras: [
            'Novo, a probano samo u test režimu: otvoreni API na koji može da se poveže svaki proizvođač kasa, i veze koje predaju prodaju fiskalnom sistemu samog lokala u Srbiji i Republici Srpskoj. Za Hrvatsku postoji veza probana samo na testnom servisu Porezne uprave i isključena za svaki lokal: tirumi danas Poreznoj upravi ništa ne šalje. U Srbiji je to odobrena cloud ESIR usluga, a veza je napravljena i probana samo u njenom test okruženju (sandbox) i isključena je za svaki lokal. Planiramo da se povežemo s ESIR rešenjem koje lokal već ima, a ne da budemo ESIR ili PFR.',
            'Samo za Federaciju BiH, ne za Srbiju: veza koja bi svako plaćanje slala Tring fiskalnom štampaču, koji onda štampa račun, napravljena je prema Tringovim objavljenim dokumentima. Još nije radila ni na jednom Tring serveru ni uređaju i ostaje zaključana za svaki lokal dok poreska uprava FBiH ne da pisano mišljenje da softver sme ovako da upravlja sertifikovanim fiskalnim štampačem i dok ne budu poznati Tringovi uslovi. Do tada račun u FBiH izdaje sertifikovani uređaj lokala, kao i danas. U Srbiji fiskalni račun izdaje vaš ESIR.',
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
        'Nijedna kasa (POS) još nije povezana ni u jednom lokalu: otvoreni API za kase i fiskalne veze su novi i probani samo u test režimu. Osoblje prodaju otkucava na kasi kao i do sada.',
        'Terminal za kartice nije povezan; plaćanja na njemu se upisuju ručno.',
        'Vraćanje novca u tirumiju je samo beleška; sam povraćaj novca ide preko terminala ili kase.',
      ],
      faqTitle: 'Pitanja o kasi i fiskalizaciji',
      faq: [
        { q: 'Da li tirumi izdaje fiskalne račune?', a: 'Ne. Izdaje ih vaš odobreni ESIR. tirumi samo čuva broj računa koji osoblje upiše.' },
        { q: 'Moram li da menjam kasu?', a: 'Ne. tirumi radi uz kasu i ESIR koje već imate.' },
        { q: 'Hoće li se porudžbine same pojaviti na kasi?', a: 'Još ni u jednom lokalu. Otvoreni API za kase je napravljen (novo, probano u test režimu); kasa se pojavi kad je njen proizvođač poveže. Do tada osoblje otkucava prodaju na kasi kao i do sada.' },
        { q: 'Da li se novi zakon o fiskalizaciji odnosi na tirumi?', a: 'Zakon se odnosi na obveznike fiskalizacije, a tirumi nije fiskalni sistem i ne izdaje račune. Za svoj lokal pitajte računovođu.' },
      ],
      related: ['till-basics', 'connections', 'stock'],
    },

    'waiter-ordering': {
      meta: {
        title: 'Poručivanje preko konobara, jedan račun po stolu | tirumi',
        description:
          'Konobari primaju porudžbine na telefonu, na isti račun kao i gosti. Jedna zajednička korpa po stolu i još jedna tura jednim dodirom. Novo, u demu.',
      },
      name: 'Poručivanje preko konobara i račun stola',
      cardLine: 'Porudžbine s telefona konobara, jedan račun po stolu',
      eyebrow: 'Novo · Poručivanje preko konobara',
      h1: 'Telefon konobara prima porudžbinu. Sto ima jedan račun.',
      lede: 'Konobari primaju porudžbine na svom telefonu, s istim menijem, opcijama i porudžbinama za kuhinju kao gosti. Šta god sto poruči, s bilo kog telefona, ide na jedan račun. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'waiter-04-order-pad',
        alt: 'Blok za porudžbine konobara na telefonu: brzi tasteri za najčešće poručena jela, kategorije menija, korpa gostiju koja čeka i tura koja se šalje.',
        caption: 'Blok za porudžbine konobara kod stola 13',
      },
      feature: {
        kind: 'steps',
        h2: 'Jedan sto, od početne ture do naplate',
        intro: 'Gosti i konobar dodaju na isti sto, a kuhinja svaku turu dobije jednom.',
        steps: [
          {
            title: 'Konobar prima porudžbinu',
            text: 'Brzi tasteri za jela koja lokal najviše prodaje, ceo meni i opcije uz svaku stavku. Jedan dodir šalje turu.',
            shot: { screen: 'waiter-04-order-pad', alt: 'Blok za porudžbine s brzim tasterima i turom koja se šalje.', caption: 'Blok za porudžbine' },
          },
          {
            title: 'Jedan račun za sto',
            text: 'Sve ture na jednom računu, bez obzira ko ih je poručio. Zajednička korpa gostiju čeka na istom ekranu dok je neko ne pošalje.',
            shot: { screen: 'waiter-03-table-check', alt: 'Sto 13 na telefonu konobara: 84,50 KM za naplatu, korpa gostiju s četiri jela i već poručene ture.', caption: 'Račun stola 13' },
          },
          {
            title: 'Naplata za stolom',
            text: 'Ceo račun, po stavci, po gostu, na jednake delove ili po iznosu, gotovinom ili na vašem terminalu za kartice.',
            shot: { screen: 'waiter-05-pay', alt: 'Naplata stola 13 na telefonu konobara: sve, po stavci, po gostu, na jednake delove ili po iznosu; gotovina, kartica ili drugo.', caption: 'Naplata' },
          },
        ],
      },
      pointsTitle: 'Šta se menja u sali',
      points: [
        { title: 'Blok za porudžbine na telefonu', text: 'Brzi tasteri za najčešće poručena jela, pretraga i kategorije, opcije uz svaku stavku i napomena za kuhinju.' },
        { title: 'Jedan račun po stolu', text: 'Porudžbine gostiju i konobara idu na isti račun, pa sto plaća jednom.' },
        { title: 'Zajednička korpa stola', text: 'Društvo dodaje jela sa svojih telefona u jednu korpu, svaka stavka s imenom onoga ko ju je dodao, a u kuhinju ide jednom.' },
        { title: 'Još jedna tura', text: 'Jedan dodir vraća pića iz poslednje ture u korpu, da se provere i pošalju. Ono što je rasprodato se imenuje, a ne izostavlja tiho.' },
        { title: 'Naplata za stolom', text: 'Naplatite ceo račun ili ga podelite po stavci, po gostu, na jednake delove ili po iznosu, gotovinom ili na terminalu za kartice.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno, probano i u demu, ali još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Plaćanje karticom na telefonu gosta ostaje isključeno. Gosti plaćaju konobaru gotovinom ili na vašem terminalu za kartice; tirumi to beleži, ali nije povezan s terminalom.',
        'Svaka prodaja i dalje ide preko vašeg ESIR-a; osoblje uz plaćanje može da upiše broj računa koji je on izdao.',
        'Rasprodato jelo se odbija kad se tura pošalje, a konobar vidi koje je u pitanju.',
      ],
      faqTitle: 'Pitanja o poručivanju preko konobara',
      faq: [
        { q: 'Mogu li gosti i dalje sami da poručuju?', a: 'Mogu. Gosti i konobari dodaju na isti sto, a sve ide na jedan račun.' },
        { q: 'Šta je zajednička korpa?', a: 'Svi za stolom dodaju jela sa svog telefona u jednu korpu. Uz svaku stavku piše ko ju je dodao, a cela korpa ide u kuhinju odjednom, kad je pošalje gost ili konobar.' },
        { q: 'Može li konobar da ponovi poslednju turu?', a: 'Može. „Još jedna tura“ vraća pića iz poslednje ture u korpu da se provere i pošalju; rasprodato piće se imenuje.' },
        { q: 'Koristi li se to već u nekom lokalu?', a: 'Još ne. Napravljeno je, probano i vidi se u demu. Napisaćemo ovde kad bude radilo u pravom lokalu.' },
      ],
      related: ['waiter', 'ordering', 'till-basics'],
    },

    loyalty: {
      meta: {
        title: 'Kartica s pečatima, lista gostiju i poruke | tirumi',
        description:
          'Gosti se pridružuju kartici s pečatima posle poručivanja, a ponude biraju posebno. Nagrade, kodovi za popust, kampanje i stranica gosta s njegovim podacima.',
      },
      name: 'Lojalnost gostiju i poruke',
      cardLine: 'Kartica s pečatima, kodovi za popust, stranica s podacima gosta',
      eyebrow: 'Novo · Lojalnost gostiju',
      h1: 'Kartica s pečatima kojoj se gost pridruži posle poručivanja, nikad pre',
      lede: 'Kad je porudžbina poslata, gost može da se pridruži vašoj kartici s pečatima brojem mobilnog. Ponude su poseban izbor za svaki kanal i nisu unapred označene. Vi vidite ko se vraća; gost može da vidi, ispravi ili obriše ono što čuvate. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'guest-18-stamps-join',
        alt: 'Posle poručivanja, na telefonu: skupljanje pečata brojem mobilnog i dva neoznačena polja za ponude na WhatsApp-u i e-poštom.',
        caption: 'Pridruživanje kartici posle porudžbine',
      },
      feature: {
        kind: 'steps',
        h2: 'Pridruži se, potvrdi, skupljaj',
        intro: 'Poručivanje radi isto, pridružio se gost ili ne.',
        steps: [
          {
            title: 'Pridruživanje posle porudžbine',
            text: 'Broj mobilnog i jedno neoznačeno polje za svaki kanal ponuda. Pridruživanje kartici nikoga ne prijavljuje za ponude.',
            shot: { screen: 'guest-18-stamps-join', alt: 'Ponuda kartice s pečatima ispod poslate porudžbine, s poljem za broj telefona i neoznačenim poljima.', caption: 'Pridruživanje' },
          },
          {
            title: 'Potvrda broja',
            text: 'Gost pošalje kratak kod na vaš WhatsApp Business broj, čime se potvrđuje da je broj njegov. Pečati počinju tek tada.',
            shot: { screen: 'guest-19-stamps-joined', alt: 'Porudžbina poslata, i kod koji gost šalje na WhatsApp-u da potvrdi broj.', caption: 'Potvrda' },
          },
          {
            title: 'Njegova stranica',
            text: 'Pečati, nagrade i kodovi, na šta je pristao, i dugmad da ispravi, preuzme ili obriše svoje podatke.',
            shot: { screen: 'guest-20-guest-page', alt: 'Stranica samog gosta: kartica s pečatima, poruke na koje je pristao s prekidačima i njegovi podaci.', caption: 'Stranica gosta' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Kartica s pečatima', text: 'Pečati za plaćene posete iznad minimuma koji vi postavite, nagrada koju vi izaberete (jelo ili popust u iznosu) i dnevno ograničenje po telefonu.' },
        { title: 'Kodovi za popust', text: 'Popust u procentu ili u iznosu, s datumima, ograničenjem broja upotreba i minimalnom porudžbinom. Osoblje ih primenjuje na račun stola.' },
        { title: 'Kampanje za one koji su pristali', text: 'Poruke dobrodošlice, povratka i jednokratne poruke članovima koji su označili taj kanal, uz kontrolnu grupu kojoj se ništa ne šalje, da vidite efekat.' },
        { title: 'Isti zahtev za ocenu za sve', text: 'Svaki gost koji oceni posetu vidi isti link za recenziju, bez obzira na ocenu. Niska ocena vas upozori, pa možete da se javite gostu.' },
        { title: 'Stranica gosta s njegovim podacima', text: 'Gost vidi šta čuvate, ispravlja to, preuzima, povlači saglasnost ili briše sve.' },
        { title: 'Maskirano u administraciji', text: 'Brojevi telefona su maskirani na spiskovima, a svaki izvoz i brisanje upisuju se u evidenciju izmena.' },
      ],
      second: {
        h2: 'Vaši gosti, na jednom mestu',
        text: 'Članovi, koliko često se vraćaju, iskorišćene nagrade, upotrebljeni kodovi, poslate poruke i zahtevi za podatke koji čekaju odgovor.',
        shot: {
          screen: 'admin-23-guests',
          alt: 'Pregled gostiju: članovi, računi s članom, posete po članu, nagrade, upotrebljeni kodovi, poruke, gosti u kontrolnoj grupi i zahtevi za podatke.',
          caption: 'Pregled gostiju',
        },
      },
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, ali još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Kampanje i ponude ne šalju ništa dok ne povežete WhatsApp Business broj ili slanje e-pošte i dok advokat ne pregleda tekstove saglasnosti, koji su danas nacrti.',
        'Gosti potvrđuju broj preko WhatsApp-a, pa kartica s pečatima traži da je vaš WhatsApp Business broj povezan.',
        'Vaš lokal odgovara za podatke svojih gostiju, a tirumi ih obrađuje za vas; ugovor o tome je nacrt dok ga advokat ne pregleda.',
      ],
      faqTitle: 'Pitanja o lojalnosti gostiju',
      faq: [
        { q: 'Moraju li gosti da se pridruže da bi poručili?', a: 'Ne. Poručivanje radi isto u oba slučaja, a kartica se nudi tek kad je porudžbina poslata.' },
        { q: 'Da li pridruživanje prijavljuje gosta za ponude?', a: 'Ne. Svaki kanal ponuda je zasebno neoznačeno polje, a povlačenje saglasnosti je lako koliko i davanje.' },
        { q: 'Mogu li danas da pošaljem kampanju?', a: 'Još ne. Poruke ne šalju ništa dok ne povežete WhatsApp ili e-poštu i dok advokat ne pregleda tekstove saglasnosti.' },
        { q: 'Skrivate li loše ocene?', a: 'Ne. Svaki gost koji oceni posetu vidi isti link za recenziju. Niska ocena vas i privatno upozori, pa možete da se javite gostu.' },
      ],
      related: ['ordering', 'analytics', 'till-basics'],
    },

    'daily-menu': {
      meta: {
        title: 'Dnevni meni, vremena menija i rasprodata jela | tirumi',
        description:
          'Doručak, ručak i večera po satu, dnevni meni sa svojim cenama u meniju za goste i na sajtu, i jela rasprodata ili uz brojanje porcija.',
      },
      name: 'Dnevni meni i rasprodaja',
      cardLine: 'Vremena menija, dnevni meni, brojanje porcija',
      eyebrow: 'Novo · Dnevni meni i rasprodaja',
      h1: 'Pravi meni u pravo vreme, i ništa što ne možete da poslužite',
      lede: 'Podesite vreme doručka, ručka i večere, objavite današnji dnevni meni s cenom za taj dan, i rasprodajte jelo iz kuhinje ili brojite njegove porcije. Otvoreni meniji gostiju prate promene bez osvežavanja stranice. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'admin-29-daily-menu',
        alt: 'Uređivanje dnevnog menija: današnji datum, objavljeno u 08:23 i naslov na engleskom i bosanskom.',
        caption: 'Uređivanje dnevnog menija',
      },
      feature: {
        kind: 'gallery',
        h2: 'Četiri načina na koja meni prati dan',
        intro: 'Svaki menja šta gosti mogu da poruče, na telefonima i na vašem sajtu.',
        items: [
          {
            title: 'Vremena menija',
            text: 'Doručak, ručak i večera prodaju se u danima i satima koje postavite, po satu lokala.',
            shot: { screen: 'admin-28-times-panel', alt: 'Vremena menija: doručak traje sada do 11:30, ručak od 11:30 do 16:00, večera od 16:00 do 23:00, svako s prekidačem.', caption: 'Vremena menija' },
          },
          {
            title: 'Rasprodato iz kuhinje',
            text: 'Jedan dodir zaustavlja poručivanje jela do kraja smene, do kraja dana ili do sutra, ili dok ga ne vratite.',
            shot: { screen: 'kitchen-05-sold-out-panel', alt: 'Spisak rasprodatih jela u kuhinji: jela po kategorijama, svako s dugmetom „86“, i jedno jelo s brojanim porcijama, ostalo ih je 19.', caption: 'Spisak rasprodatih jela u kuhinji' },
          },
          {
            title: 'Brojanje porcija',
            text: 'Postavite koliko porcija imate. Svaka porudžbina oduzme jednu, a na nuli se jelo samo rasproda.',
            shot: { screen: 'admin-30-stock-panel', alt: 'Spisak zaliha: mezze doručak s 19 preostalih, burger kombinacija pri kraju s 3, čokoladni lava kolač rasprodat, mojito od maline rasprodat dok se ne vrati.', caption: 'Jela s brojanjem i rasprodata jela' },
          },
          {
            title: 'Cena za taj dan',
            text: 'Jelu iz dnevnog menija dajte posebnu cenu za danas. Gosti je vide i plaćaju taj dan; sledećeg dana ponovo važi cena iz menija.',
            shot: { screen: 'admin-29-day-price-panel', alt: 'Tri jela iz dnevnog menija, svako s cenom za danas pored cene iz menija: supa 6,50 umesto 8,50 KM, rižoto 13,50 umesto 17,00 KM, krem brile 8,00 umesto 10,50 KM.', caption: 'Cene za danas' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Vremena menija', text: 'Svako jelo može da pripada doručku, ručku ili večeri. Jelo bez vremena menija prodaje se kad god radite.' },
        { title: 'Dnevni meni', text: 'Izaberite današnja jela, svakom po želji dajte cenu za taj dan i objavite ih: vide se na vrhu menija za goste i na vašem sajtu, ceo dan.' },
        { title: 'Rasprodato do…', text: 'S ekrana u kuhinji ili s telefona konobara: do kraja smene, dana, do sutra, ili dok ga ne vratite.' },
        { title: 'Brojanje porcija', text: 'Svaka porudžbina oduzme porciju; na nuli se jelo rasproda. Broj može da se vraća na početno stanje svakog dana ili svake smene.' },
        { title: 'Porcije se vraćaju', text: 'Ako se porudžbina otkaže pre nego što je kuhinja počne, njene porcije se vraćaju u broj.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, ali još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Cena za taj dan važi samo na dan za koji je dnevni meni objavljen i ima prednost nad akcijskom cenom; dodaci se doplaćuju.',
        'Vremena menija i brojanje porcija uključuju se za svaki lokal na stranici „Features“.',
        'Jelo rasprodato dok lokal radi pojavi se na otvorenim menijima gostiju bez osvežavanja stranice, ili pri sledećoj proveri ako je telefonu prekinuta veza uživo. Porudžbina poslata u tom trenutku se odbija, a gost vidi koje je jelo u pitanju.',
      ],
      faqTitle: 'Pitanja o dnevnom meniju',
      faq: [
        { q: 'Mogu li da imam poseban meni za doručak i za ručak?', a: 'Mogu. Postavite vremena menija i jela koja svaki prodaje; van svog vremena jelo se ne može poručiti.' },
        { q: 'Gde se dnevni meni pojavljuje?', a: 'Na vrhu menija za goste, i na vašem sajtu kad ga objavite.' },
        { q: 'Može li dnevni meni da ima svoje cene?', a: 'Može. Jelu dajte cenu za danas: gosti je vide i plaćaju taj dan, a sledećeg dana se vraća cena iz menija.' },
        { q: 'Ko može da obeleži jelo kao rasprodato?', a: 'Kuhinja sa svog ekrana, konobari sa svog telefona, a menadžeri u administraciji.' },
        { q: 'Šta se desi kad jelu s brojanjem ponestane porcija?', a: 'Na nuli se jelo samo rasproda. Porudžbina koja bi uzela više se odbija, a gost vidi koje je jelo u pitanju.' },
      ],
      related: ['digital-menu', 'kitchen', 'website'],
    },

    'till-basics': {
      meta: {
        title: 'Naplata i smene: podela, presek (X) i zaključak dana (Z) | tirumi',
        description:
          'Račun po stolu, podela računa, storno i popust uz razlog, povraćaj, smene i fioka za novac, presek smene (X), zaključak dana (Z) i izvoz. Ništa od toga nije fiskalno.',
      },
      name: 'Naplata i smene',
      cardLine: 'Podela računa, smene, presek (X) i zaključak dana (Z)',
      eyebrow: 'Novo · Naplata i smene (nefiskalno)',
      h1: 'Naplatite, zatvorite smenu, prebrojte fioku',
      lede: 'Svaki sto ima jedan račun. Naplatite ceo ili podeljen, stornirajte ili dajte popust uz razlog, zatvorite smenu prema gotovini koju ste prebrojali i zatvorite dan zaključkom (Z) s rednim brojem, koji nije fiskalni izveštaj. Uz zalihe i normative svaka prodaja skida i svoje namirnice sa zaliha. tirumi ne izdaje fiskalne račune: fiskalni račun i dalje izdaje vaš ESIR. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'till-01-check',
        alt: 'Naplata: otvoreni stolovi levo, sa iznosom koji svaki duguje, i račun stola 1 sa svakom stavkom i 29,00 KM za naplatu.',
        caption: 'Naplata: otvoreni stolovi i jedan račun',
      },
      feature: {
        kind: 'gallery',
        h2: 'Od naplate do brojanja fioke',
        intro: 'Svaki korak beleži ko ga je uradio i zašto, i ništa se ne ispravlja tiho.',
        items: [
          {
            title: 'Naplata računa',
            text: 'Ceo račun, po stavci, po gostu, na jednake delove ili po iznosu. Gotovina s izračunatim kusurom, terminal za kartice, ili više plaćanja.',
            shot: { screen: 'till-02-pay-panel', alt: 'Naplata 29,00 KM za sto 1: sve, po stavci, po gostu, na jednake delove ili po iznosu; gotovina, kartica ili drugo; primljeni iznos.', caption: 'Naplata računa' },
          },
          {
            title: 'Presek smene (X)',
            text: 'Prodaja, popusti, storna, PDV i gotovina koju fioka treba da sadrži, bez zatvaranja ičega.',
            shot: { screen: 'till-04-x-panel', alt: 'Presek smene (X): 15 porudžbina za 546,00 KM, bez popusta i storna, PDV 17% 79,33 KM, gotovina 63,00 KM, početni iznos u fioci 100,00 KM, očekuje se 163,00 KM u fioci.', caption: 'Presek smene (X), nije fiskalni izveštaj' },
          },
          {
            title: 'Zatvaranje smene',
            text: 'Prebrojte fioku. Razlika se zabeleži i ne može se naknadno ispraviti.',
            shot: { screen: 'till-05-shift-panel', alt: 'Zatvaranje smene: očekuje se 163,00 KM, prebrojano 163,00 KM, fioka je tačna.', caption: 'Zatvaranje smene' },
          },
        ],
      },
      pointsTitle: 'Šta radi naplata',
      points: [
        { title: 'Jedan račun po stolu', text: 'Porudžbine gostiju i konobara na jednom računu, sa svakom stavkom i onim što je plaćeno.' },
        { title: 'Podela na bilo koji način', text: 'Po stavci, po gostu, na jednake delove ili po iznosu; svaki deo se plaća zasebno.' },
        { title: 'Storno, popust, povraćaj', text: 'Za svaki treba razlog i odgovarajuća dozvola, i upisuje se u evidenciju izmena.' },
        { title: 'Smene i fioka za novac', text: 'Otvorite smenu s početnim iznosom, beležite unos i izdavanje gotovine, i zatvorite prema gotovini koju ste prebrojali.' },
        { title: 'Presek smene (X) i zaključak dana (Z)', text: 'Pregled tokom smene. Interni zaključak dana s rednim brojem i zbirovima po načinu plaćanja, stopi PDV-a i konobaru; nije fiskalni izveštaj.' },
        { title: 'Izvoz za računovođu', text: 'Dnevni zbirovi, ili svaka stavka, kao CSV datoteka.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, ali još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Nije fiskalni uređaj. U Srbiji svaka prodaja i dalje ide preko vašeg ESIR-a, osoblje uz plaćanje može da upiše broj računa koji je on izdao, a presek smene (X) i zaključak dana (Z) u tirumiju nisu fiskalni izveštaji.',
        'Plaćanje karticom na telefonu gosta ostaje isključeno; terminal za kartice se beleži, ali nije povezan.',
        'Bakšiš karticom se ne beleži; gotovinski bakšiš može da se evidentira. Poreski tretman bakšiša proverite s računovođom.',
        'Rad bez interneta još ne postoji: naplata traži internet vezu.',
        'Samo za Federaciju BiH, ne za Srbiju: veza sa Tring fiskalnim štampačima je napravljena, ali je zaključana dok poreska uprava FBiH ne da pisano mišljenje; do tada osoblje tamo upisuje broj računa sa sertifikovanog uređaja lokala.',
      ],
      faqTitle: 'Pitanja o naplati i smenama',
      faq: [
        { q: 'Da li ovo zamenjuje moju fiskalnu kasu?', a: 'Ne. Fiskalni račun i dalje izdaje vaš ESIR. tirumi beleži plaćanje i broj računa koji osoblje upiše.' },
        { q: 'Da li je zaključak dana (Z) fiskalni izveštaj?', a: 'Ne. Presek smene (X) i zaključak dana (Z) nisu fiskalni izveštaji, nego interni izveštaji iz tirumija. Fiskalni izveštaji i dalje dolaze iz vašeg ESIR-a.' },
        { q: 'Može li konobar da stornira stavku?', a: 'Samo s dozvolom koju mu date, i uvek uz razlog koji ide u evidenciju izmena.' },
        { q: 'Mogu li gosti za istim stolom da plate odvojeno?', a: 'Mogu. Podela po stavci, po gostu, na jednake delove ili po iznosu; svaki deo se plaća zasebno.' },
      ],
      related: ['till', 'stock', 'connections'],
    },

    connections: {
      meta: {
        title: 'Veze za kase i fiskalne sisteme | tirumi',
        description:
          'Otvoreni API za kase, agent u lokalu za kase na računaru i fiskalne veze probane samo u test režimu. tirumi ne izdaje fiskalne račune.',
      },
      name: 'Veze za kase i fiskalne sisteme',
      cardLine: 'Otvoreni API za kase, fiskalne veze u test režimu',
      eyebrow: 'Novo · Veze',
      h1: 'Otvorena vrata za vašu kasu i za fiskalni sistem iza nje',
      lede: 'Svaki proizvođač kasa može jednom da se poveže na tirumi; tada porudžbine, plaćanja i zatvaranja dana mogu da stižu na kasu, a kasa može da vrati ture i brojeve računa. Fiskalne veze su napravljene i probane samo na test sistemima. Novo: ništa još nije povezano ni u jednom lokalu.',
      shot: {
        screen: 'admin-31-connections',
        alt: 'Veze: primer cloud kase s adresom za webhook, dugmad za dodavanje kase ili agenta u lokalu, i podešavanje: fiskalni račun izdaje odobreni ESIR lokala.',
        caption: 'Stranica Veze u administraciji',
      },
      feature: {
        kind: 'flow',
        h2: 'Ko šta radi kad je kasa povezana',
        intro: 'tirumi prima porudžbinu. Račun izdaje vaš odobreni ESIR.',
        laneTirumi: 'tirumi',
        laneYours: 'Vaša kasa i ESIR',
        steps: [
          { who: 'tirumi', title: 'Porudžbina se poruči', text: 'Gost ili konobar, s telefona.' },
          { who: 'tirumi', title: 'Stiže na vašu kasu', text: 'Kao potpisana poruka, ili preko agenta u lokalu na računaru.' },
          { who: 'yours', title: 'Prodaja se fiskalizuje', text: 'Vaša kasa i vaš ESIR izdaju fiskalni račun.' },
          { who: 'yours', title: 'Broj se vraća', text: 'Kasa javlja broj računa; tirumi ga čuva uz plaćanje.' },
        ],
        planned: 'Fiskalne veze za Srbiju, Hrvatsku i Republiku Srpsku probane su samo na test sistemima i isključene su za svaki lokal. tirumi ne izdaje fiskalne račune ni u jednoj zemlji: u Srbiji račun izdaje vaš ESIR.',
        shot: { screen: 'admin-31-fiscal-panel', alt: 'Primer iz BiH, fiskalna podešavanja za lokal u Federaciji BiH: račune izdaje fiskalni uređaj lokala, osoblje pri plaćanju upisuje broj računa, a tirumi ne izdaje fiskalne račune.', caption: 'Fiskalna podešavanja (primer iz BiH)' },
      },
      pointsTitle: 'Šta je napravljeno',
      points: [
        { title: 'Otvoreni API za kase', text: 'Objavljen i dokumentovan: otvaranje računa, čitanje, slanje ture u kuhinju, povezivanje stavki menija i prijava broja računa.' },
        { title: 'Potpisane poruke', text: 'Porudžbine, plaćanja, storna i zatvaranja dana šalju se potpisana, i ponavljaju se oko 14 sati ako kasa ne odgovori.' },
        { title: 'Agent u lokalu', text: 'Mali program na računaru u lokalu, za kase i fiskalne uređaje koji su tamo, a ne u oblaku.' },
        { title: 'Bezbedna ponavljanja', text: 'Svaki upis nosi ključ, napravljen tako da se ponovljena poruka ne upiše kao nova porudžbina ili novo plaćanje.' },
        { title: 'Fiskalni adapteri u test režimu', text: 'Srbija (sandbox odobrene cloud ESIR usluge), Hrvatska (test okruženje Porezne uprave) i Republika Srpska (test okruženje). Federacija BiH: veza koja bi za svako plaćanje dala Tring fiskalnom štampaču da odštampa račun je napravljena, još nije radila na Tring uređaju i zaključana je dok poreska uprava FBiH ne da pisano mišljenje. Svi su isključeni za svaki lokal.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i probano, ali nije povezano ni s jednom kasom ni fiskalnim sistemom u nekom lokalu.',
        'Fiskalne veze su samo u test režimu i isključene su za svaki lokal. Veza sa Tringom za Federaciju BiH ostaje zaključana dok ne stignu pisano mišljenje poreske uprave FBiH i Tringovi uslovi.',
        'tirumi ne izdaje fiskalne račune: u Srbiji račun izdaje vaš ESIR, a osoblje može da upiše njegov broj.',
        'Proizvođač kase mora sam da napravi svoju stranu veze; API je otvoren za svakog od njih.',
      ],
      faqTitle: 'Pitanja o vezama',
      faq: [
        { q: 'Koje kase mogu da se povežu?', a: 'Svaka kasa čiji proizvođač napravi vezu prema otvorenom API-ju. Nijedna još nije povezana ni u jednom lokalu.' },
        { q: 'Hoće li tirumi fiskalizovati moju prodaju?', a: 'Ne. tirumi nije fiskalni uređaj, ESIR ni PFR; u Srbiji fiskalni račun izdaje vaš ESIR. Veze koje predaju prodaju fiskalnom sistemu samog lokala (za Srbiju i Republiku Srpsku) i veza za Hrvatsku probane su samo u test režimu i isključene su za svaki lokal; tirumi danas Poreznoj upravi ništa ne šalje. U Federaciji BiH veza koja bi prodaju slala Tring fiskalnom štampaču je napravljena i zaključana dok poreska uprava FBiH ne da pisano mišljenje; to se ne odnosi na Srbiju.' },
        { q: 'Mora li moja kasa da bude u oblaku?', a: 'Ne. Kasa na računaru u lokalu može da se poveže preko agenta u lokalu.' },
        { q: 'Kako su veze zaštićene?', a: 'Svaka kasa dobija svoj token, poruke su potpisane, a ključevi se čuvaju odvojeno od podešavanja.' },
      ],
      related: ['till', 'till-basics', 'analytics'],
    },

    stock: {
      meta: {
        title: 'Normativi, zalihe i trošak namirnica za lokale | tirumi',
        description:
          'Normativ za svako jelo, prijem robe s otpremnice, popis i otpis. Svaka prodaja skida zalihe, a trošak namirnica ulazi u brojke vašeg menija.',
      },
      name: 'Zalihe i normativi',
      cardLine: 'Normativi, prijem robe, popis, trošak namirnica',
      eyebrow: 'Novo · Zalihe i normativi',
      h1: 'Znajte koliko vas košta svako jelo i šta je nestalo',
      lede: 'Upišite šta troši jedna porcija svakog jela. Svaka prodaja to onda skida sa zaliha, prijem robe ih dopunjuje po ceni koju ste platili, a popis pokazuje razliku. To je evidencija zaliha za vašu sopstvenu kontrolu; knjige vodi vaš računovođa. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'admin-32-inventory-stock',
        alt: 'Ekran zaliha: koliko ima namirnica, koliko vrede zalihe, koliko ih je pri kraju, i svaka namirnica s mestom, dobavljačem, cenom po jedinici i stanjem.',
        caption: 'Zalihe: šta drže kuhinja i šank',
      },
      feature: {
        kind: 'gallery',
        h2: 'Od otpremnice do troška namirnica',
        intro: 'Šta jelo troši, šta je stiglo, koliko vas košta i datoteke koje traži vaš računovođa.',
        items: [
          {
            title: 'Normativ za svako jelo',
            text: 'Šta troši jedna porcija, u gramima, litrima ili komadima, uz kalo ako želite. Opcija kao što je ovseno mleko može da doda namirnicu ili da zameni neku. Cena porcije prati vašu prosečnu nabavnu cenu.',
            shot: { screen: 'admin-33-recipe-panel', alt: 'Normativ burgera: trošak jedne porcije u odnosu na cenu bez PDV-a i prva namirnica, mlevena junetina, 150 g, sa troškom po porciji.', caption: 'Normativ i cena jedne porcije' },
          },
          {
            title: 'Prijem robe s otpremnice',
            text: 'Prepišite otpremnicu ili fakturu dobavljača stavku po stavku: količinu, cenu bez PDV-a i stopu PDV-a. Kad prijem potvrdite, zalihe se povećaju, a prosečna cena se ažurira. Potvrđen prijem ispravlja se stornom, uz razlog.',
            shot: { screen: 'admin-34-goods-in-panel', alt: 'Potvrđen prijem robe od dobavljača kafe: kafa u zrnu, šećer, kola i voda, svaka stavka s količinom, jediničnom cenom i PDV-om, i zbirovi bez PDV-a, PDV i sa PDV-om.', caption: 'Potvrđen prijem robe' },
          },
          {
            title: 'Trošak namirnica, jelo po jelo',
            text: 'Trošak kao udeo u prodaji bez PDV-a, po kategoriji i po jelu, a na vrhu su jela kod kojih namirnice odnose najveći deo cene. Analiza menija tada koristi cenu iz normativa umesto procene.',
            shot: { screen: 'admin-36-food-cost-panel', alt: 'Trošak namirnica za 28 dana: udeo u prodaji za svaku kategoriju, od branča do hladnih pića.', caption: 'Trošak namirnica po kategoriji' },
          },
          {
            title: 'Datoteke za računovođu',
            text: 'Prijem robe, stanje zaliha i otpisi kao CSV datoteke za tabelu, s tačkom i zarezom između kolona i decimalnim zarezom. Razlike koje je popis pronašao preuzimaju se iz samog popisa.',
            shot: { screen: 'admin-36-accountant-panel', alt: 'Za računovođu: prijem robe, stanje zaliha i otpisi, svako za preuzimanje kao CSV datoteka za izabrani period.', caption: 'CSV datoteke za računovođu' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Namirnice i mesta', text: 'Ono što kupujete, svaka namirnica u jednoj jedinici mere, u šanku, kuhinji ili magacinu, s dobavljačem od kog je kupujete.' },
        { title: 'Zalihe prate prodaju', text: 'Svaka prodaja jela s normativom skida njegove namirnice sa zaliha. Stavka otkazana pre nego što ju je kuhinja počela vraća ih.' },
        { title: 'Popis', text: 'Popisujte jedno po jedno mesto, redom kojim stoje police; sve se čuva usput. Kad popis potvrdite, vidi se šta je pronađeno u odnosu na evidenciju, a potvrđen popis ostaje onakav kakav je bio.' },
        { title: 'Otpis uz razlog', text: 'Lom, kvar, piće ili obrok za osoblje: svaki otpis se čuva uz to ko ga je uradio i zašto.' },
        { title: 'Niske zalihe se vide', text: 'Za svaku namirnicu postavite donju granicu. Ono što je pri kraju je obeleženo, prebrojano na kartici „Stock“ i na jedan dodir uz filter „Low or below zero“.' },
        { title: 'Rasprodato kad ponestane', text: 'Isključeno dok ga ne uključite. Tada se jelo čiji normativ traži namirnicu koje je na nuli obeleži kao rasprodato, a vrati se kad prijem robe ili popis dopune zalihe.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, ali još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Evidencija zaliha za vašu sopstvenu kontrolu. tirumi ne vodi vaše knjige i ništa ne prijavljuje Poreskoj upravi; to radi vaš računovođa.',
        'Zalihe menja samo prodaja kroz tirumi; prodaja otkucana samo na drugoj kasi ih ne menja.',
        'Jelo se podrazumevano i dalje prodaje kad namirnica dođe do nule, a zalihe mogu da odu u minus do sledećeg popisa, kao što biva u pravom šanku.',
        'Ekrani za zalihe su za sada na engleskom.',
      ],
      faqTitle: 'Pitanja o zalihama i normativima',
      faq: [
        { q: 'Da li je ovo knjigovodstveni program?', a: 'Nije. To je evidencija zaliha za vašu sopstvenu kontrolu. Knjige vodi vaš računovođa; tirumi mu daje CSV datoteke s prijemom robe, stanjem zaliha i otpisima.' },
        { q: 'Moram li da napišem normativ za svako jelo?', a: 'Ne morate. Počnite od šanka ili od jela koja su vam najvažnija. Jelo bez normativa ne menja zalihe, a trošak namirnica za njega i dalje možete da upišete ručno.' },
        { q: 'Šta se desi kad ponestane neke namirnice?', a: 'Podrazumevano se jelo i dalje prodaje, a zalihe idu u minus do sledećeg popisa. Ako to uključite, jelo kojem ta namirnica treba obeleži se kao rasprodato dok roba ne stigne ili dok je popis ne pronađe.' },
        { q: 'Kako da ispravim prijem robe?', a: 'Nacrt može da se menja ili obriše. Potvrđen prijem se stornira uz razlog, čime se njegove količine skidaju sa zaliha; zatim ga ponovo unesete ispravno.' },
        { q: 'Jesu li nabavne cene sa PDV-om ili bez njega?', a: 'Bez PDV-a. Lokal koji nije u sistemu PDV-a može da podesi da trošak uključuje PDV koji plaća.' },
      ],
      related: ['analytics', 'daily-menu', 'till-basics'],
    },

    pickup: {
      meta: {
        title: 'Porudžbine za poneti s vremenom preuzimanja | tirumi',
        description:
          'Gosti poručuju za poneti preko linka ili QR koda, biraju vreme danas ili nekog narednog dana i plaćaju pri preuzimanju. Kuhinja vidi PICKUP, ime i vreme.',
      },
      name: 'Za poneti i preuzimanje',
      cardLine: 'Poruče unapred, izaberu vreme, preuzmu',
      eyebrow: 'Novo · Za poneti i preuzimanje',
      h1: 'Porudžbine za poneti koje stižu s vremenom preuzimanja',
      lede: 'Gosti otvore vaš link za poneti ili skeniraju kod na ulazu, izaberu jela i vreme preuzimanja, danas ili nekog kasnijeg dana koji dozvolite, i plate na pultu kad dođu po porudžbinu. Kuhinja počne na vreme, a pult vidi šta je spremno. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'guest-25-pickup-checkout',
        alt: 'Završetak porudžbine za poneti na telefonu: dva jela, izbor između „što pre“ i vremena preuzimanja iz mreže termina, i iznos za plaćanje.',
        caption: 'Gost bira vreme',
      },
      feature: {
        kind: 'gallery',
        h2: 'Od telefona gosta do pulta',
        intro: 'Gostu ne trebaju aplikacija ni nalog; vaše osoblje radi na ekranima koje već koristi.',
        items: [
          {
            title: 'Meni za poneti',
            text: 'Otvara se s vašeg sajta, preko QR koda na ulazu ili na pultu, ili iz menija za goste. Kaže kad sledeća porudžbina može da bude spremna, a uz jelo van njegovog vremena menija piše kad se služi.',
            shot: { screen: 'guest-24-pickup-menu', alt: 'Meni za poneti na telefonu: spremno za otprilike 15 minuta, jela sa slikama i cenama, i jela za doručak obeležena kao dostupna sutra od 07:00.', caption: 'Meni za poneti' },
          },
          {
            title: 'Gost prati porudžbinu',
            text: 'Primljena, u pripremi, spremna za preuzimanje, preuzeta. Stranica se sama osvežava i pokazuje broj koji gost pokaže na pultu i koliko treba da plati.',
            shot: { screen: 'guest-26-pickup-status', alt: 'Porudžbina za poneti na telefonu gosta: veliki broj porudžbine, poruka da se priprema počinje na vreme za 19:30, četiri koraka i iznos za plaćanje pri preuzimanju.', caption: 'Stranica porudžbine za gosta' },
          },
          {
            title: 'Spisak na pultu',
            text: 'Prvo spremne porudžbine, zatim ono što kuhinja pravi, pa kasnije. Obeležite porudžbinu kao spremnu, naplatite je, obeležite je kao preuzetu, pozovite gosta ili pauzirajte nove porudžbine na 15, 30 ili 60 minuta.',
            shot: { screen: 'waiter-07-pickup-counter', alt: 'Spisak porudžbina za poneti na telefonu na pultu: jedna porudžbina spremna za preuzimanje, s dugmetom „Take payment“, i jedna za kasnije, s vremenom kad je dobija kuhinja.', caption: 'Spisak porudžbina za poneti na pultu' },
          },
          {
            title: 'Vremena i kapacitet koje vi određujete',
            text: 'Vreme preuzimanja za svaki dan, dužina termina, koliko porudžbina ili stavki termin prima, najranije preuzimanje, kad kuhinja počinje i koliko dana unapred gosti mogu da poruče.',
            shot: { screen: 'admin-37-capacity-panel', alt: 'Vremena i kapacitet: termini od 15 minuta, samo danas, 6 porudžbina po terminu, najranije preuzimanje za 15 minuta, kuhinja počinje 10 minuta ranije, a traži se i broj telefona.', caption: 'Vremena i kapacitet' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Porudžbina unapred', text: 'Samo za danas ili do sedam dana unapred. Svaki dan ima svoje vreme preuzimanja i svoj kapacitet.' },
        { title: 'Kuhinja počinje na vreme', text: 'Porudžbina za kasnije stiže u kuhinju onoliko minuta pre svog vremena koliko ste podesili, a na bonu umesto stola piše PICKUP (preuzimanje), s vremenom i imenom gosta.' },
        { title: 'Pun termin ostaje pun', text: 'Termin prima onoliko porudžbina ili stavki koliko dozvolite. Pun termin ne može da se izabere, a server to ponovo proveri kad se porudžbina pošalje.' },
        { title: 'Plaćanje pri preuzimanju', text: 'Gotovinom ili karticom na vašem terminalu na pultu, zabeleženo istim ekranom za naplatu kao kod stola. Gosti ne plaćaju telefonom.' },
        { title: 'Pauza kad je gužva', text: 'Jedan dodir zaustavlja nove porudžbine za poneti na 15, 30 ili 60 minuta. Gosti i dalje mogu da čitaju meni.' },
        { title: 'Isti meni, ista rasprodata jela', text: 'Cene, opcije, vremena menija i rasprodata jela su isti kao za vaše stolove.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, ali još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        'Nema dostave: gosti sami preuzimaju porudžbinu.',
        'Nema plaćanja telefonom: gosti plaćaju na pultu, gotovinom ili karticom na vašem terminalu.',
        'Ime i broj telefona gosta koriste se samo za tu porudžbinu i brišu se posle 90 dana.',
        'Porudžbine za poneti uključuju se za svaki lokal na stranici „Features“. Stranica za poneti je na bosanskom, engleskom i arapskom, kao i meni za goste.',
      ],
      faqTitle: 'Pitanja o porudžbinama za poneti',
      faq: [
        { q: 'Da li gostima treba aplikacija?', a: 'Ne. Stranica za poneti otvara se u pregledaču telefona preko linka ili QR koda. Gost upiše ime, i broj telefona ako ga tražite.' },
        { q: 'Mogu li gosti da poruče za sutra?', a: 'Mogu, ako to dozvolite: od samo današnjeg dana do sedam dana unapred, svaki dan sa svojim vremenom preuzimanja i kapacitetom.' },
        { q: 'Kako kuhinja zna kad da počne?', a: 'Porudžbina za kasnije stiže u kuhinju onoliko minuta pre vremena preuzimanja koliko ste podesili. Na bonu piše PICKUP (preuzimanje), s vremenom i imenom gosta.' },
        { q: 'Mogu li gosti da plate preko interneta?', a: 'Ne. Plaćaju pri preuzimanju, gotovinom ili karticom na vašem terminalu, a osoblje to beleži.' },
        { q: 'Da li radi dostavu?', a: 'Ne. tirumi radi porudžbine za poneti i preuzimanje; gost sam dolazi po porudžbinu.' },
      ],
      related: ['ordering', 'kitchen', 'till-basics'],
    },

    onboarding: {
      meta: {
        title: 'Uvoz menija i priprema lokala za otvaranje | tirumi',
        description:
          'Uvezite meni iz Excela, CSV-a, izvoza artikala s kase, PDF-a ili teksta, proverite svako jelo pre čuvanja, pa jednim spiskom stignite do prve porudžbine.',
      },
      name: 'Uvoz menija i početak rada',
      cardLine: 'Od vašeg menija do prve porudžbine',
      eyebrow: 'Novo · Uvoz menija i početak rada',
      h1: 'Od vašeg menija do prve porudžbine za jedan dan',
      lede: 'Učitajte ono što već imate: Excel, CSV, izvoz artikala s vaše kase, PDF ili običan tekst. Svako jelo proverite pre nego što se išta sačuva. Zatim vas jedan spisak vodi kroz stolove, QR kodove, osoblje, ekran za kuhinju i probnu porudžbinu, sve do puštanja u rad. Novo: napravljeno i u demu, još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
      shot: {
        screen: 'admin-40-import-review',
        alt: 'Provera uvezenog menija: nalepljeni tekst levo, a desno svako pronađeno jelo s cenom, kuhinjom ili šankom, kategorijom i odeljkom, za ispravku pre uvoza.',
        caption: 'Provera uvezenog menija',
      },
      feature: {
        kind: 'gallery',
        h2: 'Tri ekrana između vas i prve porudžbine',
        intro: 'Svaki pokazuje šta je urađeno i šta je ostalo.',
        items: [
          {
            title: 'Proverite svako jelo',
            text: 'Svako jelo stiže s cenom, odeljkom i mestom pripreme, obeleženo kao sigurno ili za proveru. Ispravite naziv ili cenu, ili izostavite red. Jela koja su već u vašem meniju su prikazana, a ponovni uvoz iste datoteke ništa ne dodaje dvaput.',
            shot: { screen: 'admin-40-review-panel', alt: 'Uvezena jela s cenom, kuhinjom ili šankom, kategorijom i odeljkom; espreso koji je već u meniju po drugoj ceni, s linkom da se ažurira.', caption: 'Svako jelo, pre nego što se sačuva' },
          },
          {
            title: 'Spremni za otvaranje',
            text: 'Radno vreme, meni, stolovi i prostori, QR kodovi na stolovima, osoblje s PIN-ovima, ekran ili štampač za kuhinju, probna porudžbina i puštanje u rad. Svaki korak pokazuje dokle ste stigli, prema onome što ste već podesili.',
            shot: { screen: 'admin-38-get-ready-panel', alt: 'Spisak koraka „Get ready to open“: radno vreme još treba podesiti, a meni je gotov, sa jelima i kategorijama.', caption: 'Spisak koraka pre otvaranja' },
          },
          {
            title: 'Uključite samo ono što koristite',
            text: 'Za poneti, vremena menija, brojanje porcija, lista gostiju, kartica s pečatima i drugo imaju svaki svoj prekidač i jednu rečenicu o tome šta rade. Funkcija koja čeka neki pravni korak ostaje zaključana i kaže zašto.',
            shot: { screen: 'admin-42-features-panel', alt: 'Stranica Features: konobari primaju porudžbine, jedna korpa po stolu i porudžbine za poneti, svaka uključena, s rečenicom o tome šta radi.', caption: 'Funkcije (Features)' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Excel, CSV, izvoz s kase, PDF ili tekst', text: 'Datoteka se čita u vašem pregledaču i ne šalje se na server, a cene s decimalnim zarezom, kao 8,50, se razumeju.' },
        { title: 'Fotografija, kad se uključi', text: 'Može da se pročita i fotografija odštampanog menija ili table, kad onaj ko održava vaš tirumi podesi AI ključ. Fotografija se ne čuva, a njeni redovi su obeleženi za proveru.' },
        { title: 'Alergeni se predlažu, ne upisuju sami', text: 'Uvoz predlaže alergene na osnovu naziva i opisa jela; svaki potvrđujete vi.' },
        { title: 'Prevodi posle uvoza', text: 'Posle uvoza zatražite mašinski prevod na ostale jezike za goste. Prevodi su obeleženi kao mašinski, da ih pregledate.' },
        { title: 'Probna porudžbina', text: 'Poručite jedno jelo za slobodnim stolom, kao što bi gost, i gledajte kako stiže u kuhinju. Posle se otkazuje, ne dira novac ni zalihe i u dnevnom izveštaju se vidi kao jedna otkazana porudžbina.' },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i u demu, ali još nije u svakodnevnoj upotrebi ni u jednom lokalu.',
        '„Za jedan dan“ podrazumeva da vam je meni u datoteci ili dokumentu i da znate svoje stolove; štampač za bonove, ako ga želite, kupuje se posebno.',
        'Za čitanje fotografije treba AI ključ koji podešava onaj ko održava vaš tirumi. Excel, CSV, PDF s tekstom i nalepljeni tekst rade i bez njega.',
        'Skenirani PDF nema tekst koji može da se pročita, pa ide preko čitača fotografija.',
        'Ceo meni može da se zameni samo dok gosti iz njega još nisu poručivali; posle toga uvoz ga dopunjuje.',
      ],
      faqTitle: 'Pitanja o početku rada',
      faq: [
        { q: 'Koje datoteke mogu da uvezem?', a: 'Excel, CSV, izvoz artikala s vaše kase, PDF s tekstom ili tekst koji nalepite. Za fotografiju ili skenirani PDF treba čitač fotografija, a za njega AI ključ.' },
        { q: 'Da li se išta sačuva pre nego što proverim?', a: 'Ne. Ništa se ne čuva dok ne pregledate jela i ne pritisnete „Import“.' },
        { q: 'Hoće li sam da upiše alergene?', a: 'Samo ih predlaže na osnovu naziva i opisa jela. Svaki potvrđujete vi, jer vi znate šta ide u jelo.' },
        { q: 'Moram li da koristim svaku funkciju?', a: 'Ne. Većina funkcija je isključena dok je ne uključite na stranici „Features“, a svaka prvo kaže šta radi.' },
      ],
      related: ['digital-menu', 'languages', 'kitchen'],
    },

    'print-safety': {
      meta: {
        title: 'Štampanje porudžbina za kuhinju, s upozorenjima | tirumi',
        description:
          'tirumi prati svaki bon za kuhinju i šank. Kad štampač otkaže, šalje bon ponovo, prebacuje ga na rezervni štampač i upozorava osoblje dok neko ne reaguje.',
      },
      name: 'Sigurnost štampanja',
      cardLine: 'Ponovni pokušaj, rezervni štampač, upozorenja',
      eyebrow: 'Novo · Sigurnost štampanja',
      h1: 'Kad se bon ne odštampa, neko to sazna',
      lede: 'tirumi prati svaki bon za kuhinju i šank dok štampač ne potvrdi da ga je odštampao. Kad štampač otkaže, bon se šalje ponovo ili se prebacuje na rezervni štampač. Kad ga ništa ne odštampa, ekran u kuhinji, telefoni konobara i administracija pokazuju upozorenje sa zvukom dok ga neko ne odštampa ponovo ili ne obeleži kao rešeno. Novo: napravljeno i testirano, ali još nije probano na pravom štampaču ni u jednom lokalu.',
      shot: {
        screen: 'admin-43-print-safety',
        alt: 'Sigurnost štampanja dok je štampač na šanku van mreže: bon koji nije odštampan, s dugmadima „Reprint“ i „Mark handled“, i stanje svakog štampača.',
        caption: 'Sigurnost štampanja u administraciji',
      },
      feature: {
        kind: 'gallery',
        h2: 'Gde ga osoblje vidi',
        intro: 'Isto upozorenje na ekranu u kuhinji, na telefonima konobara i u administraciji, i stanje svakog štampača na jednom mestu.',
        items: [
          {
            title: 'Na ekranu u kuhinji',
            text: 'Upozorenje stoji iznad kolona, s dugmadima „ponovo odštampaj“ i „označi kao rešeno“, a zaglavlje kaže koji je štampač van mreže. Kuvari mogu da nastave da kuvaju prema ekranu.',
            shot: { screen: 'kitchen-06-alert-panel', alt: 'Ekran u kuhinji: bon koji nije odštampan, s dugmadima „Reprint“ i „Mark handled“, i obaveštenje da je štampač na šanku van mreže, iznad kolona za nove porudžbine, one u pripremi i gotove.', caption: 'Upozorenje na ekranu u kuhinji' },
          },
          {
            title: 'Svi štampači na jednom mestu',
            text: 'Na mreži ili van mreže, kad se poslednji put javio i kad je poslednji put štampao, današnji neuspesi i probna stranica. Ono što traži čoveka je na vrhu.',
            shot: { screen: 'admin-43-printers-panel', alt: 'Deo „Needs attention“: bon koji nije odštampan. Štampači: štampač na šanku van mreže, štampač u kuhinji na mreži, svaki s poslednjim štampanjem i dugmetom za probnu stranicu.', caption: 'Štampači i ono što traži pažnju' },
          },
          {
            title: 'Vaša pravila za svako mesto pripreme',
            text: 'Rezervni štampač, vreme za spajanje porudžbina, koliko se čeka da štampač potvrdi i koliko ponovnih pokušaja ide pre rezervnog štampača.',
            shot: { screen: 'admin-43-rules-panel', alt: 'Ako štampač otkaže, za kuhinju i za šank: rezervni štampač, vreme za spajanje porudžbina, čekanje da štampač potvrdi i broj ponovnih pokušaja pre rezervnog štampača.', caption: 'Ako štampač otkaže' },
          },
        ],
      },
      pointsTitle: 'Šta radi',
      points: [
        { title: 'Svaki bon se prati', text: 'Čeka, poslat, odštampan ili neuspeo. Mrežni štampač sam potvrđuje svaki posao, a bon koji nije potvrđen na vreme smatra se neuspelim.' },
        { title: 'Rezervni štampač za svako mesto', text: 'Kuhinja i šank mogu svako da odrede rezervni štampač. Bon koji nije mogao da se odštampa prebacuje se tamo jednom.' },
        { title: 'Ponovni pokušaj kad štampač javi grešku', text: 'Nema papira ili je poklopac otvoren: bon se šalje ponovo posle 15, pa posle 45 sekundi, a zatim se prebacuje na rezervni štampač.' },
        { title: 'Jedno upozorenje na svakom ekranu osoblja', text: 'Poruka da bon za sto 5 nije odštampan, na jeziku uređaja, s dugmadima „ponovo odštampaj“ i „označi kao rešeno“ i zvukom koji se ponavlja dok je upozorenje otvoreno.' },
        { title: 'Porudžbine štampane zajedno', text: 'Ako želite: porudžbine za jedno mesto pripreme koje stignu u okviru vremena koje podesite, do 60 sekundi, štampaju se kao jedan bon. Ekran svaku porudžbinu pokazuje odmah.' },
        { title: 'Stanje i istorija', text: 'Stanje svakog štampača, broj bonova koji danas nisu odštampani na pregledu za vlasnika, i svaki neuspeh, prebacivanje i ponovno štampanje u evidenciji izmena.' },
      ],
      sections: [
        {
          h2: 'Šta se dešava kad štampač otkaže usred smene',
          paras: [
            'Mrežni štampač se javlja na svakih nekoliko sekundi. Kad se minut ne javi, svaki ekran osoblja pokazuje da je van mreže.',
            'Bon koji štampač nije ni primio prebacuje se na rezervni štampač ako ste ga podesili, a inače pokreće upozorenje. Bon za koji je štampač javio grešku, na primer kad je nestalo papira, prvo se šalje ponovo.',
            'Bon koji je štampač primio, a nije potvrdio, možda je odštampan. tirumi ga ne štampa ponovo sam: pokreće upozorenje, da neko pogleda pre ponovnog štampanja. Ponovo odštampan bon nosi oznaku REPRINT, kako piše na samom bonu, i prvobitno vreme.',
            'Upozorenje ostaje dok neko ne odštampa bon ponovo ili ga ne obeleži kao rešen. Kad se štampač vrati, bonovi koje je propustio za porudžbine koje se još spremaju odštampaju se jednom, a njihova upozorenja se sama zatvore.',
          ],
        },
      ],
      limitsTitle: 'Dobro je znati',
      limits: [
        'Novo: napravljeno i testirano na bazi podataka i ekranima, ali još nije probano na pravom štampaču Star ili Epson ni u jednom lokalu.',
        'Ponovni pokušaji, rezervni štampač i spajanje porudžbina rade s mrežnim štampačima (Epson Server Direct Print ili Star CloudPRNT), koji se kupuju posebno. Kad tablet štampa preko Bluetootha ili USB-a, bon koji niko ne odštampa i dalje pokreće upozorenje.',
        'Štampač koji se vrati štampa samo propuštene bonove za porudžbine koje se još spremaju, stare do 20 minuta; starije ostaju uz upozorenje.',
        'Upozorenje na zaključanom telefonu podešava se za svaki lokal.',
        'Ekrani za osoblje su na engleskom; upozorenje o štampanju prati jezik uređaja: engleski, bosanski ili arapski.',
      ],
      faqTitle: 'Pitanja o štampanju',
      faq: [
        { q: 'Treba li mi drugi štampač?', a: 'Ne treba. Bez njega bon koji ne može da se odštampa pokreće upozorenje. S njim se bon prvo prebacuje tamo.' },
        { q: 'Može li bon da se odštampa dvaput?', a: 'Ne sam od sebe. Bon koji je možda već odštampan ne šalje se ponovo automatski: odlučuje čovek, a ponovo odštampan bon nosi oznaku REPRINT, kako piše na bonu, i prvobitno vreme.' },
        { q: 'S kojim štampačima radi?', a: 'S mrežnim štampačima za bonove koji podržavaju Epson Server Direct Print ili Star CloudPRNT, 80 ili 58 mm, koji se kupuju posebno. Još nije probano na pravom štampaču u lokalu.' },
        { q: 'Da li se to beleži?', a: 'Da. Neuspesi, prebacivanja na rezervni štampač, ponovna štampanja i upozorenja obeležena kao rešena upisuju se u evidenciju izmena.' },
      ],
      related: ['kitchen', 'waiter', 'onboarding'],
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
    lede: 'Casa Demo je izmišljeni restoran s izmišljenim podacima koji pokreće ceo sistem. Porudžbina poslata s telefona gosta trenutak kasnije stoji na ekranu u kuhinji.',
    pairs: [
      {
        caption: 'Telefon gosta i ekran u kuhinji',
        a: { screen: 'guest-11-order-tracking', alt: 'Telefon gosta s računom stola i tokom porudžbine.', caption: 'Gost' },
        b: { screen: 'kitchen-01-board', alt: 'Ekran u kuhinji s novim porudžbinama, onima u pripremi i gotovim.', caption: 'Kuhinja' },
      },
      {
        caption: 'Telefon konobara i pregled za vlasnika',
        a: { screen: 'waiter-01-attention', alt: 'Telefon konobara sa stolovima koji traže pažnju.', caption: 'Konobar' },
        b: { screen: 'admin-01-dashboard', alt: 'Pregled za vlasnika: današnji promet, porudžbine, stolovi i šta da se uradi sledeće.', caption: 'Vlasnik' },
      },
    ],
    tryTitle: 'Šta demo pokazuje',
    tryList: [
      'Skenirate kod na stolu i poručite kao gost, s napomenom za kuhinju',
      'Porudžbina stigne na ekran u kuhinji i na šanku, gde je obeležite kao spremnu',
      'Pozovete konobara i zatražite račun, i vidite to na telefonu konobara',
      'Otvorite pregled za vlasnika, dnevni izveštaj i analizu menija',
      'Prebacite meni na bosanski ili arapski',
      'Poručite za poneti s vremenom preuzimanja i vidite porudžbinu na spisku na pultu',
      'Isključite štampač na šanku iz kontrola dema i gledajte kako upozorenje stiže na svaki ekran',
      'Otvorite zalihe i normative: cenu normativa, prijem robe, popis i trošak namirnica',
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
        'Šta sajt tirumi prikuplja (obrasci, provera sajta), zašto i na kojoj osnovi, ko to obrađuje, kuda podaci putuju, koliko ih čuvamo i koja su vaša prava.',
    },
    name: 'Privatnost',
    h1: 'Obaveštenje o privatnosti',
    updated: 'Poslednja izmena: 30. novembra 2026.',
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
          'Obrazac „Zakažite demo“: ime, lokal, grad, e-mail, po želji broj telefona i poruku, vrstu lokala i kako ste čuli za nas.',
          'Besplatna provera sajta i obrazac „Možemo to da popravimo“: vidi odeljak „Provera sajta“ u nastavku.',
          'Sajt ne postavlja kolačiće i nema skripti za oglase ni praćenje. Web hosting zbog bezbednosti čuva uobičajene zapise servera (na primer IP adresu i vreme zahteva).',
        ],
      },
      {
        h2: 'Provera sajta',
        paras: [
          'Adresu koju upišete u besplatnu proveru sajta preuzima naš alat za proveru, a šalje se i usluzi Google PageSpeed Insights. Rezultat (proverena adresa i njene ocene, bez sadržaja stranice) ponovo koristimo 24 sata, a brišemo ga posle 30 dana.',
          'Da ograničimo broj provera, do 2 dana čuvamo kod napravljen od vaše IP adrese i dana: to je „posoljeni“ hash koji se ne može pretvoriti nazad u IP adresu.',
          'Ako preko obrasca „Možemo to da popravimo“ zatražite da vam popravimo sajt, primamo i vaše ime, telefon ili e-mail, adresu sajta i njene ocene.',
        ],
      },
      {
        h2: 'Zašto ih koristimo',
        paras: [
          'Da odgovorimo na vaš zahtev i dogovorimo demo, kako ste i tražili, i da vam se javimo u vezi s vašim sajtom ako to zatražite. Vaše podatke ne prodajemo niti ih koristimo za nepovezani marketing.',
        ],
      },
      {
        h2: 'Pravni osnov',
        paras: [
          'Obrasci („Zakažite demo“ i „Možemo to da popravimo“): radnje na vaš zahtev pre zaključenja ugovora i naš legitimni interes da odgovorimo na poslovne upite.',
          'Provera sajta: naš legitimni interes da pružamo alat i sprečimo zloupotrebu.',
          'Zapisi servera: naš legitimni interes za bezbednost.',
        ],
      },
      {
        h2: 'Obrađivači i prenosi',
        paras: [
          'Netlify, Inc. (SAD) hostuje ovaj sajt, obrasce, proveru sajta i skladište njenih podataka. Obrazac preko usluge za obrasce Netlifyja stiže na naš e-mail, a poruke iz obrazaca prima i naš provajder e-pošte. Google prima adresu koju proveravate.',
          'Podaci mogu da napuste Bosnu i Hercegovinu, Evropsku uniju i Srbiju. [zaštitna mera: potvrditi s advokatom]',
        ],
      },
      {
        h2: 'Koliko dugo ih čuvamo',
        paras: [
          'Poruke iz obrazaca najduže 24 meseca od poslednjeg kontakta, osim ako postanete korisnik ili ranije zatražite brisanje.',
          'Rezultat provere sajta brišemo posle 30 dana, a kod od IP adrese i dana posle najviše 2 dana.',
        ],
      },
      {
        h2: 'Vaša prava',
        paras: [
          'Možete tražiti uvid u svoje podatke, ispravku ili brisanje, ograničenje obrade ili prenosivost podataka, usprotiviti se njihovoj upotrebi i povući saglasnost ako ste je dali, pišući na kerim@horalix.com. U Bosni i Hercegovini možete se žaliti Agenciji za zaštitu ličnih podataka (AZLP), a u Srbiji Povereniku za informacije od javnog značaja i zaštitu podataka o ličnosti.',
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
