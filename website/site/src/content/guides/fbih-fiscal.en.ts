import type { GuidePage } from '../types';

/** Legal guide (noindex until a lawyer has reviewed it). Sources read 2026-11-29. */
const READ = '2026-11-29';

export const guide: GuidePage = {
  meta: {
    title: 'FBiH fiscalization for cafés and restaurants (Law 9/26)',
    description:
      'What the FBiH Law on Fiscalization of Transactions (9/26) means for cafés and restaurants: dates, ESET, old fiscal devices, cards and order documents.',
  },
  name: 'FBiH fiscalization',
  cardLine: 'The new law’s dates, what an ESET is, how long old fiscal devices stay legal and what it means for a café or restaurant.',
  eyebrow: 'Guide · law',
  h1: 'Fiscalization in the Federation of BiH: what the new law (9/26) means for cafés and restaurants',
  lede: 'The Federation of Bosnia and Herzegovina is moving from fiscal devices to software fiscalization. The law is adopted but not yet applied. This guide explains what applies today, what changes, when, and what is still open, with the article behind each statement.',
  kind: 'legal',
  published: '2026-11-29',
  reviewed: '2026-11-29',
  summary: [
    'Today the Law on Fiscal Systems (Official Gazette of FBiH 81/09) still applies: every sale, card payments included, goes through a certified fiscal device and the guest gets a printed fiscal receipt.',
    'The new Law on Fiscalization of Transactions (Official Gazette of FBiH 9/26) entered into force on 12 February 2026 and applies once its bylaws exist, at the latest in August 2027.',
    'Hospitality businesses move to the new system on a schedule set by bylaw, within two years of application: between August 2027 and about August 2029.',
    'Existing fiscal devices may be used for three years after application starts, and devices that meet the 2020 rulebook for up to four years, roughly until 2031.',
    'Since 12 February 2026 no new fiscal systems are certified under the old law (Art 89(4)).',
    'Under the new law receipts are issued by an ESET, software or a cloud service approved by the Federal Ministry of Finance; only a company with RPZ status may sell one (Art 32 and 33).',
  ],
  sections: [
    {
      id: 'today',
      h2: 'What applies today: the Law on Fiscal Systems (81/09)',
      body: [
        { p: 'Until the new law starts to apply, the old one does ([new law, Art 89(1)](https://advokat-prnjavorac.com/zakoni/Zakon-o-fiskalizaciji-transakcija-u-FBiH.pdf)). For a café or restaurant that means:' },
        {
          list: [
            'Every sale goes through the fiscal device “whatever the payment method (cash, cheque, card, transfer and similar)” ([Law 81/09, Art 4(1)](https://fuzip.gov.ba/wp-content/uploads/2022/09/Zakon_o_fiskalnim_sistemima_sl_novine_fbih_broj_81_2009-9.pdf)).',
            'The guest gets a fiscal receipt printed on the fiscal device “whether or not the client asks for it” (Art 33(1)). The old law has no electronic-only receipt.',
            'When the device does not work, a handwritten receipt is issued (Art 35); daily reports are kept in a book (Art 44).',
            'Only an authorised servicer services the device, and a technical inspection is due at least once a year (Art 46).',
            'Only registered makers and representatives place fiscal systems on the market (Art 13). On 17 November 2026 the Federal Ministry of Finance listed seven: Config d.o.o. Mostar, Tring d.o.o. Gračanica, VIVAX d.o.o. Vitez, SK Trading d.o.o. Sarajevo, Mikroelektronika A.D. Banja Luka, Digit RS COM d.o.o. Banja Luka and ERP Consulting d.o.o. Sarajevo ([FMF notice](https://fmf.gov.ba/Content/Open/102927)).',
          ],
        },
        { note: 'If you buy a till or fiscal device today, you are buying an already certified model: new systems under the old law have not been certified since 12 February 2026 (new law, Art 89(4)).' },
      ],
    },
    {
      id: 'dates',
      h2: 'The new law: when it starts',
      body: [
        {
          table: {
            caption: 'Dates of the Law on Fiscalization of Transactions in FBiH',
            head: ['What', 'When', 'Basis'],
            rows: [
              ['Published', '4 February 2026, Official Gazette of FBiH 9/26', '[Gazette 9/26](https://ifc.ba/wp-content/uploads/2026/02/Sl-Novine-FBiH-09-26-04.02.2026.pdf)'],
              ['In force', '12 February 2026 (eighth day after publication)', 'Art 90(1)'],
              ['Deadline for bylaws', '180 days, about 11 August 2026; still not adopted at the end of September 2026', 'Art 88; [Klix, 30 Sep 2026](https://www.klix.ba/biznis/finansije/sta-koci-primjenu-nove-fiskalizacije-u-fbih-nesuglasice-koalicionih-partnera-i-hdz-ovo-usporavanje/260930063)'],
              ['Application starts', 'once bylaws and capacity exist, at the latest 18 months from the month of entry into force: August 2027', 'Art 90(2)'],
              ['Hospitality moves over', 'by a schedule bylaw, within two years of application', 'Art 86(1)(a) and (3)'],
              ['Old fiscal devices', 'three years from application; devices meeting rulebook 50/20, 92/20, 28/21 up to four years (roughly until 2031)', 'Art 87'],
              ['New systems under the old law', 'certification banned since 12 February 2026', 'Art 89(4)'],
            ],
            note: '“August 2027” comes from counting in months; some read it as 12 August, others as 31 August 2027.',
          },
        },
      ],
    },
    {
      id: 'eset',
      h2: 'What an ESET is and who may sell one',
      body: [
        { p: 'An ESET is “a software application or cloud solution” that enters the receipt’s details, composes the receipt, creates its security number, signs it and talks to the Tax Administration (Art 28(1)). In hospitality it may also compose and issue order documents (Art 28(2)), and it may run on a computer, phone, tablet or till (Art 28(4)).' },
        {
          list: [
            'Only a company with registered maker or representative status (RPZ) may place an ESET on the market (Art 32(1)).',
            'RPZ status needs, among other things, a seat in the Federation for at least five years, two graduate engineers, ISO 9001, 37001 and 27001, a bank guarantee of 1,000,000 KM and at least ten service contracts (Art 33).',
            'Each ESET is approved by the Ministry after a technical check (Art 35).',
            'Using receipt-issuing software that is not approved is an offence (Art 77), and a business found with an unapproved receipt-issuing system can be closed for 90 days (Art 79).',
          ],
        },
        { p: 'For an owner this means: when your date comes, an approved ESET will issue your receipts. Ask whoever sells you your till today how and when they plan to get an ESET approved.' },
      ],
    },
    {
      id: 'orders',
      h2: 'Order documents in hospitality',
      body: [
        { p: 'A hospitality business may issue order documents, “narudžbenice” (Art 5(3)). If it does, each one is fiscalized “at the latest when the guests state their needs” (Art 10(4)) and sent to the Tax Administration at once (Art 63).' },
        { p: 'In practice: if a venue uses order documents, every order, including one a guest sends from a phone, has to reach the ESET when it is placed, not only at the bill. A bylaw will set the details (Art 63(3)); it has not been adopted.' },
      ],
    },
    {
      id: 'cards',
      h2: 'Cards, electronic receipts and tips',
      body: [
        {
          list: [
            'A card payment counts as a cash payment (Art 11(1)), so it needs a fiscal receipt (Art 20(1)).',
            'The receipt goes to the Tax Administration first and is issued only once the verification number comes back (Art 61).',
            'If a transaction “is agreed and paid through a mobile application, an online shop or similar”, the receipt need not be printed and may be sent electronically (Art 20(3)). Whether that covers ordering at the table from a phone is not clear: the law describes an online shop as selling “without physical contact” (Art 20(4)).',
            'Tips: in December 2025 the Ministry of Finance said tips are not yet “adequately recognised” in tax law ([Klix, 2 Dec 2025](https://www.klix.ba/biznis/finansije/da-li-ce-u-bosni-i-hercegovini-biti-omoguceno-davanje-napojnice-platnim-karticama/251202038)); the adopted law does not mention them.',
            'Charging guests for paying by card: the new FBiH Law on Payment Services bans the payee from charging a fee for using a payment instrument (Art 64(5)), from when it applies, about February 2027 ([Gazette 59/26](https://feb.ba/wp-content/uploads/2026/08/Zakon-o-platnim-uslugama-1.pdf)).',
          ],
        },
      ],
    },
    {
      id: 'other-systems',
      h2: 'Apps that work with an ESET (Art 54)',
      body: [
        { p: 'A business must register the “information systems” that communicate with its ESET at least 48 hours before it starts using the ESET (Art 54(1)). Which kinds of systems must be registered will be set by the Minister (Art 54(5)). Art 29(c) excludes from the ESET definition other systems that a bylaw names.' },
        { p: 'Readings differ: one says any system that sends data to the ESET (an ordering app, for example) must be registered; another says only the kinds the Minister lists. Until the bylaw exists, the answer is not certain.' },
      ],
    },
    {
      id: 'what-to-do',
      h2: 'What it means for your café or restaurant',
      body: [
        {
          steps: [
            'Do not replace a working fiscal device because of the new law: it stays legal through the transition (Art 87).',
            'If you buy a new till or device, buy a certified model from an authorised distributor and ask the seller about their plan for an ESET.',
            'Check your servicing contract and the date of the last technical inspection.',
            'If you plan ordering from the phone, ask how orders will reach the ESET when your date comes (order documents, Art 10(4) and 63).',
            'Watch the [Federal Ministry of Finance](https://fmf.gov.ba/Content/Read/fiskalni-sistemi) and the [FBiH Tax Administration](https://pufbih.ba) for the bylaws.',
          ],
        },
        { note: 'tirumi does not issue fiscal receipts and is not a fiscal device or an ESET. It takes orders and runs the kitchen, bar and waiter screens; your till and fiscal device issue the receipt.' },
      ],
    },
    {
      id: 'open',
      h2: 'What is still unknown',
      body: [
        {
          list: [
            'The bylaws: the ESET technical specification, the schedule for moving over, order documents (Art 63(3)) and the kinds of systems in Art 29 and 54.',
            'The exact date your venue moves to the new system.',
            'Whether ordering and paying from a phone at the table counts as a “mobile application” under Art 20(3).',
            'How tips paid by card will be recorded.',
          ],
        },
        { p: 'Republika Srpska has its own law (Official Gazette of RS 15/22) with software fiscalization through an approved ESIR and PFR ([RS Tax Administration](https://poreskaupravars.org/e-fiskalizacija/)); Brčko District has its own law. This guide covers only the Federation of BiH.' },
      ],
    },
  ],
  faqTitle: 'Questions from owners',
  faq: [
    { q: 'When does the new fiscalization start for cafés and restaurants in FBiH?', a: 'The law applies from August 2027 at the latest, and hospitality moves over on a schedule within two years of that, so at the latest around August 2029.' },
    { q: 'Do I have to replace my fiscal device because of the new law?', a: 'No. Existing devices may be used for three years after application starts, and those that meet the 2020 rulebook for up to four years (Art 87).' },
    { q: 'Does a card payment count as cash under the new law?', a: 'Yes. Article 11(1) says a payment by card counts as a cash payment, so it needs a fiscal receipt.' },
    { q: 'Can an ordering app issue fiscal receipts in FBiH?', a: 'Only if it is an approved ESET from a company with RPZ status; an app that is not approved must not issue receipts (Art 32, 33, 77 and 79).' },
    { q: 'What is an ESET?', a: 'An ESET is software or a cloud service that composes, signs and sends the fiscal receipt to the FBiH Tax Administration; the Federal Ministry of Finance approves it.' },
  ],
  sources: [
    { title: 'Law on Fiscalization of Transactions in FBiH, Official Gazette of FBiH 9/26 (scan)', url: 'https://ifc.ba/wp-content/uploads/2026/02/Sl-Novine-FBiH-09-26-04.02.2026.pdf', date: '4 Feb 2026', read: READ },
    { title: 'Law on Fiscalization of Transactions in FBiH (Tax Administration copy)', url: 'https://pufbih.ba/v1/public/upload/zakoni/05022026Zakon%20o%20fiskalizaciji%20transakcija.pdf', publisher: 'FBiH Tax Administration', read: READ },
    { title: 'Law on Fiscalization of Transactions in FBiH (clean transcription)', url: 'https://advokat-prnjavorac.com/zakoni/Zakon-o-fiskalizaciji-transakcija-u-FBiH.pdf', publisher: 'advokat-prnjavorac.com', read: READ },
    { title: 'Law on Fiscal Systems, Official Gazette of FBiH 81/09', url: 'https://fuzip.gov.ba/wp-content/uploads/2022/09/Zakon_o_fiskalnim_sistemima_sl_novine_fbih_broj_81_2009-9.pdf', read: READ },
    { title: 'Rulebook on Fiscal Systems (Official Gazette of FBiH 50/20, 92/20, 28/21)', url: 'https://zppks.ba/wp-content/uploads/2025/12/Pravilnik-o-fiskalnim-sistemima.pdf', read: READ },
    { title: 'Notice of registered makers and representatives of fiscal systems in FBiH', url: 'https://fmf.gov.ba/Content/Open/102927', publisher: 'Federal Ministry of Finance', date: '17 Nov 2026', read: READ },
    { title: 'Fiscal systems (rules and notices)', url: 'https://fmf.gov.ba/Content/Read/fiskalni-sistemi', publisher: 'Federal Ministry of Finance', read: READ },
    { title: 'What is holding up the new fiscalization in FBiH', url: 'https://www.klix.ba/biznis/finansije/sta-koci-primjenu-nove-fiskalizacije-u-fbih-nesuglasice-koalicionih-partnera-i-hdz-ovo-usporavanje/260930063', publisher: 'Klix.ba', date: '30 Sep 2026', read: READ },
    { title: 'Will tips by payment card be possible in BiH', url: 'https://www.klix.ba/biznis/finansije/da-li-ce-u-bosni-i-hercegovini-biti-omoguceno-davanje-napojnice-platnim-karticama/251202038', publisher: 'Klix.ba', date: '2 Dec 2025', read: READ },
    { title: 'Law on Payment Services of FBiH, Official Gazette of FBiH 59/26', url: 'https://feb.ba/wp-content/uploads/2026/08/Zakon-o-platnim-uslugama-1.pdf', date: '5 Aug 2026', read: READ },
    { title: 'E-fiscalization in Republika Srpska', url: 'https://poreskaupravars.org/e-fiskalizacija/', publisher: 'Tax Administration of Republika Srpska', read: READ },
  ],
};
