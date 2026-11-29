/**
 * Everything brand-specific lives here, so a rename or a new domain is one edit.
 * The domain tirumi.app is a PLACEHOLDER: it has not been bought (2026-11-29).
 */
export const brand = {
  /** Always lowercase. "ti" = you, the guest; "mi" = we, the venue. */
  name: 'tirumi',
  site: 'https://tirumi.app',
  domainBought: false,
  tagline: {
    en: 'QR ordering for cafés and restaurants',
    bs: 'QR naručivanje za kafiće i restorane',
  },
  meaning: {
    en: '“ti” is you, the guest; “mi” is we, the venue.',
    bs: '„ti“ si ti, gost; „mi“ smo mi, lokal.',
  },
  /** The company that publishes the site (imprint, JSON-LD legalName). Street address, ID number (JIB) and VAT number are not known yet: they are not shown (README, "Kerim to confirm"). */
  company: { legalName: 'Horalix d.o.o.' },
  builtIn: { en: 'Sarajevo, Bosnia and Herzegovina', bs: 'Sarajevo, Bosna i Hercegovina' },
  contact: {
    person: 'Kerim',
    email: 'kerim@horalix.com',
    phone: '+387 62 340 020',
    phoneHref: 'tel:+38762340020',
  },
  /** Netlify Forms form name for "book a demo" (same in every language). */
  formName: 'book-demo',
  /** Netlify Forms form name for the website check's "we can fix it" request (carries the result in hidden fields). */
  checkFormName: 'website-check-fix',
  /** Social and company profiles. Empty until they exist; used for Organization.sameAs. */
  sameAs: [] as string[],
  colors: {
    oat: '#EDE2D6',
    oatLight: '#F5EEE6',
    cream: '#FFF7EE',
    ink: '#1F2A3B',
    slate: '#4A5466',
    tomato: '#F2643D', // decorative objects only (fails text contrast)
    tomatoDeep: '#C23E1C', // buttons and highlighted words (white text 5.25:1)
    butter: '#FFD36E',
    mint: '#BFE3CF',
    mintInk: '#1F4A3A',
  },
} as const;
