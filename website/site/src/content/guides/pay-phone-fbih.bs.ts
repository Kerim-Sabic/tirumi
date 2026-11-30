import type { GuidePage } from '../types';

/** Pravni vodič (noindex dok ga ne pregleda advokat). Izvori pročitani 29. 11. 2026. */
const READ = '2026-11-29';

export const guide: GuidePage = {
  meta: {
    title: 'Može li gost platiti mobitelom u kafiću u FBiH?',
    description:
      'Gost u FBiH može platiti karticom na svom telefonu, ali danas i dalje dobija štampani fiskalni račun. Šta kažu zakoni o fiskalizaciji i platnim uslugama.',
  },
  name: 'Plaćanje mobitelom u FBiH',
  cardLine: 'Plaćanje karticom na telefonu gosta, štampani fiskalni račun, naknade za kartice i napojnice: šta danas važi u FBiH.',
  eyebrow: 'Vodič · zakon',
  h1: 'Može li gost platiti mobitelom u kafiću u FBiH?',
  lede: 'Kratko: može, ako lokal ima online prihvat kartica, ali po zakonu koji danas važi lokal mu i dalje mora dati štampani fiskalni račun sa svog fiskalnog uređaja. Ispod je objašnjenje, korak po korak, s članom zakona uz svaku tvrdnju.',
  kind: 'legal',
  published: '2026-11-29',
  reviewed: '2026-11-29',
  summary: [
    'Plaćanje: da. Lokal je primalac plaćanja i ima ugovor s bankom ili procesorom kartica; novac ide od banke direktno lokalu.',
    'Račun danas: štampani fiskalni račun s fiskalnog uređaja lokala, i kad gost plati telefonom (ZFS, čl. 4 i 33).',
    'Po novom zakonu, kad počne da se primjenjuje na lokal: plaćanje karticom smatra se gotovinskim, a račun za plaćanje „putem mobilne aplikacije“ ne mora biti štampan (ZFT, čl. 11 i 20. st. 3); da li to važi i za narudžbu za stolom, još nije jasno.',
    'Naknada gostu za plaćanje karticom zabranjena je od početka primjene Zakona o platnim uslugama, otprilike februara 2027. (čl. 64. st. 5).',
    'Napojnice karticom još nisu uređene propisima.',
  ],
  sections: [
    {
      id: 'placanje',
      h2: 'Plaćanje: ko prima novac',
      body: [
        { p: 'Kad gost plati karticom na svom telefonu, primalac plaćanja je lokal. Lokal ima ugovor o prihvatu kartica s bankom (direktno ili preko procesora kao što je Monri), a banka uplaćuje novac na račun lokala. Monri na svojoj stranici kaže: „Banka … vrši uplatu na vaš račun … Monri Payments ne vrši plaćanja“ ([monri.ba](https://monri.ba/proizvodi/online-placanja/)).' },
        { p: 'Aplikacija koja gosta samo preusmjeri na stranicu za plaćanje banke ili procesora i nikad ne drži novac ne treba dozvolu za platne usluge: novi Zakon o platnim uslugama FBiH isključuje „pružaoce tehničkih usluga … koji ni u jednom trenutku ne posjeduju novčana sredstva“ (čl. 7. tač. j, [Sl. novine 59/26](https://feb.ba/wp-content/uploads/2026/08/Zakon-o-platnim-uslugama-1.pdf)). To je naše čitanje teksta, ne službeno mišljenje.' },
        { p: 'Za prihvat kartica preko interneta (e-commerce) lokal treba poseban ugovor; ugovor za fizički POS terminal ga ne pokriva. Banke koje u BiH nude prihvat i na terminalu i online navodi [Mastercard](https://www.mastercard.com/ba/bs/biznis/industrijski-segment/small-medium-business/banke-prihvatioci.html).' },
      ],
    },
    {
      id: 'racun-danas',
      h2: 'Račun danas: štampan, s fiskalnog uređaja',
      body: [
        { p: 'Dok se ne primjenjuje novi zakon, važi Zakon o fiskalnim sistemima (81/09):' },
        {
          list: [
            'Svaki promet ide kroz fiskalni uređaj, „nezavisno od načina plaćanja (gotovina, ček, kartica, virman i slično)“ ([ZFS, čl. 4. st. 1](https://fuzip.gov.ba/wp-content/uploads/2022/09/Zakon_o_fiskalnim_sistemima_sl_novine_fbih_broj_81_2009-9.pdf)).',
            'Lokal mora izdati fiskalni račun odštampan na fiskalnom uređaju, „bez obzira da li to klijent zahtijeva“ (čl. 33. st. 1).',
            'Stari zakon ne poznaje račun samo u elektronskom obliku.',
          ],
        },
        { p: 'U praksi: gost plati na telefonu, lokal prometa otkuca kroz kasu i fiskalni uređaj, a konobar donese štampani račun. Zakon ne kaže tačan trenutak; razumno je da račun bude izdat odmah po plaćanju, dok je gost još u lokalu.' },
      ],
    },
    {
      id: 'novi-zakon',
      h2: 'Po novom zakonu, kad počne da se primjenjuje',
      body: [
        {
          list: [
            'Plaćanje karticom smatra se gotovinskim plaćanjem ([ZFT, čl. 11. st. 1](https://advokat-prnjavorac.com/zakoni/Zakon-o-fiskalizaciji-transakcija-u-FBiH.pdf)), pa se izdaje fiskalni račun (čl. 20. st. 1).',
            'Račun se prvo šalje Poreznoj upravi i izdaje tek kad stigne verifikacijski broj (čl. 61).',
            'Ako se transakcija „ugovara i plaća putem mobilne aplikacije, internet prodavnice ili slično“, račun ne mora biti štampan, može se poslati elektronski (čl. 20. st. 3), a na zahtjev se daje na papiru ili digitalno (čl. 21. st. 1).',
            'Otvoreno pitanje: zakon internet prodavnicu opisuje kao prodaju „bez fizičkog kontakta“ (čl. 20. st. 4). Da li se narudžba i plaćanje za stolom s telefona tretiraju isto, odrediće podzakonski akti ili mišljenje Porezne uprave.',
          ],
        },
        { p: 'Novi zakon se primjenjuje najkasnije od augusta 2027., a ugostitelji prelaze prema posebnom pravilniku u roku od dvije godine od tada (čl. 86 i 90). Više u vodiču [Fiskalizacija u FBiH za ugostitelje](/bs/vodici/fiskalizacija-u-fbih-za-ugostitelje/).' },
      ],
    },
    {
      id: 'naknada',
      h2: 'Smije li lokal gostu naplatiti plaćanje karticom?',
      body: [
        { p: 'Ne, od početka primjene Zakona o platnim uslugama: „Primalac plaćanja ne smije od platioca naplaćivati naknadu za korištenje određenog platnog instrumenta“ (čl. 64. st. 5). Zakon je objavljen 5. augusta 2026. i primjenjuje se šest mjeseci nakon stupanja na snagu (čl. 139), dakle otprilike od 13. februara 2027.' },
        { p: 'Već danas Zakon o ugostiteljskoj djelatnosti traži da lokal „vidno istakne cijene usluga“ i pridržava se istaknutih cijena ([ZUD, čl. 11. st. 5](https://fmoit.gov.ba/wp-content/uploads/dokumenti/Zakon-o-ugostiteljskoj-djelatnosti-bosanski-jezik-Sl.novine-br.32-09.pdf)). Svaka naknada gostu morala bi biti u cjenovniku.' },
      ],
    },
    {
      id: 'napojnica',
      h2: 'Napojnica karticom',
      body: [
        { p: 'Propisi je još ne uređuju. Federalno ministarstvo finansija je u decembru 2025. reklo da napojnica „još uvijek nije adekvatno prepoznat[a]“ u poreznim propisima i da zakon o fiskalizaciji ne uređuje njeno oporezivanje ([Klix, 2. 12. 2025.](https://www.klix.ba/biznis/finansije/da-li-ce-u-bosni-i-hercegovini-biti-omoguceno-davanje-napojnice-platnim-karticama/251202038)). Po starom zakonu svaka uplata karticom koju lokal primi je promet koji ide kroz fiskalni uređaj (ZFS, čl. 4). Dok ne bude pisanog mišljenja Porezne uprave, najsigurnije je napojnicu primati u gotovini.' },
      ],
    },
    {
      id: 'ips',
      h2: 'Instant plaćanja i QR kod',
      body: [
        { p: 'Centralna banka BiH pokrenula je sistem instant plaćanja IPS BiH 20. jula 2026.; plaćanje QR kodom je planirano, ali datum nije objavljen ([CBBH](https://cbbh.ba/Content/Read/1291?lang=en)). Kad bude dostupno, i takvo plaćanje je promet za koji se izdaje fiskalni račun.' },
      ],
    },
    {
      id: 'tirumi',
      h2: 'Kako je to u tirumiju',
      body: [
        { p: 'U tirumiju gosti danas ne plaćaju telefonom: online plaćanje karticom nije uključeno i traži poseban ugovor s Monrijem. Gost traži račun s telefona, a plaća za stolom gotovinom ili na POS terminalu lokala; fiskalni račun izdaje kasa lokala. tirumi ne izdaje fiskalne račune.' },
      ],
    },
  ],
  faqTitle: 'Kratki odgovori',
  faq: [
    { q: 'Može li gost u FBiH platiti karticom na svom telefonu?', a: 'Može, ako lokal ima ugovor za online prihvat kartica s bankom ili procesorom; novac ide od banke direktno lokalu.' },
    { q: 'Mora li gost koji plati telefonom dobiti štampani fiskalni račun?', a: 'Po zakonu koji danas važi, da: svaki promet ide kroz fiskalni uređaj i račun se štampa i kad ga gost ne traži (ZFS, čl. 4 i 33).' },
    { q: 'Smije li kafić naplatiti naknadu za plaćanje karticom?', a: 'Ne od početka primjene Zakona o platnim uslugama FBiH, otprilike februara 2027. (čl. 64. st. 5); i danas svaka naknada mora biti u istaknutom cjenovniku.' },
    { q: 'Može li se napojnica platiti karticom u FBiH?', a: 'Propisi napojnicu još ne uređuju, pa je dok ne bude mišljenja Porezne uprave najsigurnije primati je u gotovini.' },
  ],
  sources: [
    { title: 'Zakon o fiskalnim sistemima, Službene novine FBiH 81/09', url: 'https://fuzip.gov.ba/wp-content/uploads/2022/09/Zakon_o_fiskalnim_sistemima_sl_novine_fbih_broj_81_2009-9.pdf', read: READ },
    { title: 'Zakon o fiskalizaciji transakcija u FBiH (prečišćeni prepis)', url: 'https://advokat-prnjavorac.com/zakoni/Zakon-o-fiskalizaciji-transakcija-u-FBiH.pdf', publisher: 'advokat-prnjavorac.com', read: READ },
    { title: 'Zakon o platnim uslugama FBiH, Službene novine FBiH 59/26', url: 'https://feb.ba/wp-content/uploads/2026/08/Zakon-o-platnim-uslugama-1.pdf', date: '5. 8. 2026.', read: READ },
    { title: 'Zakon o ugostiteljskoj djelatnosti FBiH, Službene novine FBiH 32/09', url: 'https://fmoit.gov.ba/wp-content/uploads/dokumenti/Zakon-o-ugostiteljskoj-djelatnosti-bosanski-jezik-Sl.novine-br.32-09.pdf', read: READ },
    { title: 'Online plaćanja', url: 'https://monri.ba/proizvodi/online-placanja/', publisher: 'Monri', read: READ },
    { title: 'Banke prihvatioci', url: 'https://www.mastercard.com/ba/bs/biznis/industrijski-segment/small-medium-business/banke-prihvatioci.html', publisher: 'Mastercard', read: READ },
    { title: 'Da li će u BiH biti omogućeno davanje napojnice platnim karticama', url: 'https://www.klix.ba/biznis/finansije/da-li-ce-u-bosni-i-hercegovini-biti-omoguceno-davanje-napojnice-platnim-karticama/251202038', publisher: 'Klix.ba', date: '2. 12. 2025.', read: READ },
    { title: 'Pokretanje sistema instant plaćanja', url: 'https://cbbh.ba/Content/Read/1291?lang=en', publisher: 'Centralna banka BiH', date: '20. 7. 2026.', read: READ },
  ],
};
