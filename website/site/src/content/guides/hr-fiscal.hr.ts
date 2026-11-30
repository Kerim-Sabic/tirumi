import type { GuidePage } from '../types';

/**
 * Pravni vodič za Hrvatsku (noindex dok ga ne pregleda odvjetnik). Izvori: Porezna uprava i Narodne novine,
 * pročitani 29. 11. 2026. (bilješka o tržištu u Helixu, odjeljak Hrvatska).
 */
const READ = '2026-11-29';

export const guide: GuidePage = {
  meta: {
    title: 'Fiskalizacija računa u Hrvatskoj 2026. za ugostitelje',
    description:
      'Što ugostitelj u Hrvatskoj mora znati o fiskalizaciji 2026.: svi načini plaćanja, JIR i ZKI, digitalni certifikat, kraj SHA-1 2027. i napojnice karticom.',
  },
  name: 'Fiskalizacija u Hrvatskoj 2026.',
  cardLine: 'Svi načini plaćanja od 1. 1. 2026., JIR i ZKI, digitalni certifikat, promjene 1. 1. 2027. i napojnice karticom.',
  eyebrow: 'Vodič · zakon',
  h1: 'Fiskalizacija računa u Hrvatskoj 2026.: što ugostitelji trebaju znati',
  lede: 'Hrvatska ima novi Zakon o fiskalizaciji od 1. rujna 2025., a od 1. siječnja 2026., prema Poreznoj upravi, fiskaliziraju se računi krajnjim kupcima za sve načine plaćanja. Ovaj vodič sažima što to znači za kafić i restoran, uz izvore koje navodimo uz tvrdnje.',
  kind: 'legal',
  published: '2026-11-29',
  reviewed: '2026-11-29',
  summary: [
    'Zakon o fiskalizaciji (NN 89/2025) na snazi je od 1. rujna 2025. i uređuje dva sustava: fiskalizaciju računa krajnjim kupcima (B2C) i eRačune između poduzetnika (Fiskalizacija 2.0, B2B).',
    'Od 1. siječnja 2026. fiskaliziraju se svi računi krajnjim kupcima, uključujući plaćanje transakcijskim računom, a ne samo gotovina i kartice.',
    'Prema stranici Porezne uprave, u trenutku izdavanja računa blagajna šalje Poreznoj upravi fiskalizacijsku poruku potpisanu digitalnim certifikatom obveznika, a Porezna uprava vraća JIR; na računu su JIR, ZKI i QR kod.',
    'Prema obavijesti Porezne uprave od 6. 7. 2026., od 1. siječnja 2027. u produkciji prestaju SHA-1 potpis i TLS 1.1: provjerite s dobavljačem blagajne je li vaš program spreman.',
    'Prema stranici Porezne uprave o napojnici, napojnica karticom prijavljuje se uz fiskalizirani račun, a ne kao stavka računa; neoporeziva je do 3.600 EUR godišnje po osobi.',
  ],
  sections: [
    {
      id: 'zakon',
      h2: 'Novi Zakon o fiskalizaciji',
      body: [
        { p: 'Zakon o fiskalizaciji objavljen je u [Narodnim novinama 89/2025](https://narodne-novine.nn.hr/clanci/sluzbeni/full/2025_06_89_1233.html) i na snazi je od 1. rujna 2025. Uređuje dvije stvari:' },
        {
          list: [
            'fiskalizaciju računa u krajnjoj potrošnji (B2C): račune koje ugostitelj izdaje gostima;',
            'Fiskalizaciju 2.0 (B2B): razmjenu eRačuna između poduzetnika preko informacijskih posrednika.',
          ],
        },
        { p: 'Za kafić i restoran glavno je prvo: svaki račun gostu.' },
      ],
    },
    {
      id: 'svi-nacini',
      h2: 'Od 1. siječnja 2026.: svi načini plaćanja',
      body: [
        { p: 'Porezna uprava navodi da se od 1. siječnja 2026. fiskaliziraju računi za sve načine plaćanja u krajnjoj potrošnji, uključujući plaćanje transakcijskim računom, ne samo gotovinu i kartice ([Porezna uprava, ažurirano 7. 10. 2026.](https://porezna-uprava.gov.hr/hr/fiskalizacija-racuna-u-krajnjoj-potrosnji-b2c-poslovanje-azurirano-5-1-2026/8033)).' },
        { p: 'Za ugostitelja to znači: i kad gost plati virmanom ili bilo kojim drugim načinom, račun mora proći fiskalizaciju.' },
      ],
    },
    {
      id: 'jir-zki',
      h2: 'Kako radi fiskalizacija računa: ZKI, JIR i QR kod',
      body: [
        {
          steps: [
            'Blagajna sastavlja račun i zaštitni kod izdavatelja (ZKI), a fiskalizacijsku poruku potpisuje digitalnim certifikatom obveznika.',
            'U trenutku izdavanja računa blagajna šalje fiskalizacijsku poruku Poreznoj upravi.',
            'Porezna uprava vraća jedinstveni identifikator računa (JIR).',
            'Na računu se ispisuju JIR, ZKI i QR kod kojim gost može provjeriti račun.',
          ],
        },
        { p: 'Porezna uprava navodi da obveznik za fiskalizaciju koristi svoj digitalni certifikat, uz obavezan OIB obveznika, i da nije nužno koristiti isključivo FINA certifikat ([Porezna uprava](https://porezna-uprava.gov.hr/hr/fiskalizacija-racuna-u-krajnjoj-potrosnji-b2c-poslovanje-azurirano-5-1-2026/8033)).' },
      ],
    },
    {
      id: '2027',
      h2: 'Što se mijenja 1. siječnja 2027.',
      body: [
        { p: 'Porezna uprava je objavila da u produkcijskom okruženju fiskalizacije u krajnjoj potrošnji od 1. siječnja 2027. prestaje podrška za SHA-1 potpis i TLS 1.1 ([obavijest, 6. 7. 2026.](https://porezna-uprava.gov.hr/hr/obavijest-obveznicima-fiskalizacije-u-krajnjoj-potrosnji-tehnicka-unapredjenja-u-sustavu-fiskalizacije-u-krajnjoj-potrosnji/8769)).' },
        { note: 'Pitajte dobavljača blagajne, pisanim putem, je li vaš program prešao na novu tehničku specifikaciju prije 1. siječnja 2027. Ako nije, blagajna od tog dana možda neće moći fiskalizirati račune.' },
      ],
    },
    {
      id: 'napojnica',
      h2: 'Napojnica karticom',
      body: [
        { p: 'Prema stranici Porezne uprave o napojnici, napojnica ne smije biti stavka računa. Podatak o napojnici dostavlja se Poreznoj upravi uz fiskalizirani račun, posebnom porukom za napojnice, a neoporeziva je do 3.600 EUR godišnje po osobi, od svih poslodavaca zajedno ([Porezna uprava, napojnica](https://porezna-uprava.gov.hr/hr/napojnica/4781)).' },
        { p: 'Za ugostitelja to znači da blagajna mora znati prijaviti napojnicu uz račun. Ako gosti ostavljaju napojnicu karticom, pitajte dobavljača blagajne kako to radi vaš program. Granica od 3.600 EUR odnosi se na oporezivanje dohotka, a ne na fiskalizaciju; provjerite je s poreznim savjetnikom.' },
      ],
    },
    {
      id: 'aplikacije',
      h2: 'Aplikacije za naručivanje i fiskalizacija',
      body: [
        { p: 'Naše tumačenje: aplikacija za QR jelovnik ili naručivanje sa stola ne mijenja pravilo: svaki račun gostu mora biti fiskaliziran. Ako aplikacija sama izdaje račun, mora ga i fiskalizirati vašim certifikatom; ako ne izdaje, narudžba mora završiti u vašoj blagajni, koja izdaje fiskalizirani račun.' },
        { note: 'tirumi ne izdaje i ne fiskalizira račune ni u Hrvatskoj ni drugdje. Prima narudžbe i vodi zaslone za kuhinju, šank i konobare; račun izdaje vaša blagajna. tirumi danas Poreznoj upravi ništa ne šalje. Veza tirumija s blagajnom danas ne postoji, pa osoblje unosi narudžbu u blagajnu.' },
      ],
    },
    {
      id: 'kazne',
      h2: 'Odgovornost i kazne',
      body: [
        { p: 'Prema našem čitanju zakona, za ispravnost računa odgovaraju i obveznik i proizvođač programa; brojeve članaka ovdje ne navodimo, pa ih provjerite u zakonu ili s poreznim savjetnikom. Prema NN 89/2025, novčane kazne za pravnu osobu dosežu 66.360 EUR ([NN 89/2025](https://narodne-novine.nn.hr/clanci/sluzbeni/full/2025_06_89_1233.html)). Točan iznos ovisi o prekršaju.' },
      ],
    },
  ],
  faqTitle: 'Kratki odgovori',
  faq: [
    { q: 'Moraju li ugostitelji u Hrvatskoj od 2026. fiskalizirati i plaćanja virmanom?', a: 'Da. Od 1. siječnja 2026. fiskaliziraju se računi za sve načine plaćanja u krajnjoj potrošnji, uključujući plaćanje transakcijskim računom.' },
    { q: 'Što su JIR i ZKI na računu?', a: 'ZKI je zaštitni kod izdavatelja koji izračuna blagajna, a JIR je jedinstveni identifikator računa koji vrati Porezna uprava kad primi fiskalizacijsku poruku.' },
    { q: 'Što se mijenja u fiskalizaciji 1. siječnja 2027.?', a: 'U produkciji prestaju SHA-1 potpis i TLS 1.1, pa programi za blagajnu moraju prijeći na novu tehničku specifikaciju.' },
    { q: 'Smije li gost u Hrvatskoj ostaviti napojnicu karticom?', a: 'Da, prema stranici Porezne uprave o napojnici. Napojnica se prijavljuje uz fiskalizirani račun, a ne kao stavka računa, i neoporeziva je do 3.600 EUR godišnje po osobi.' },
  ],
  sources: [
    { title: 'Zakon o fiskalizaciji, Narodne novine 89/2025', url: 'https://narodne-novine.nn.hr/clanci/sluzbeni/full/2025_06_89_1233.html', publisher: 'Narodne novine', read: READ },
    { title: 'Fiskalizacija računa u krajnjoj potrošnji (B2C poslovanje)', url: 'https://porezna-uprava.gov.hr/hr/fiskalizacija-racuna-u-krajnjoj-potrosnji-b2c-poslovanje-azurirano-5-1-2026/8033', publisher: 'Porezna uprava', date: 'ažurirano 7. 10. 2026.', read: READ },
    { title: 'Obavijest obveznicima fiskalizacije u krajnjoj potrošnji: tehnička unapređenja', url: 'https://porezna-uprava.gov.hr/hr/obavijest-obveznicima-fiskalizacije-u-krajnjoj-potrosnji-tehnicka-unapredjenja-u-sustavu-fiskalizacije-u-krajnjoj-potrosnji/8769', publisher: 'Porezna uprava', date: '6. 7. 2026.', read: READ },
    { title: 'Napojnica', url: 'https://porezna-uprava.gov.hr/hr/napojnica/4781', publisher: 'Porezna uprava', read: READ },
  ],
};
