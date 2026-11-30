/**
 * The shape of all page copy. One file per language (en.ts, bs.ts, later hr.ts, sr.ts)
 * implements SiteCopy, so a missing string is a type error, not a blank on the page.
 */
import type { CompetitorRouteId, RouteId, ServiceId, VenueId } from '../routes';
import type { CategoryId, CheckId, ErrorCode, Status } from '../grader/contract';

/** Demo screens in src/assets/screens (Casa Demo, a fictional restaurant, sample data). */
export type ScreenId =
  | 'guest-01-welcome'
  | 'guest-02-menu-home'
  | 'guest-04-category-mains'
  | 'guest-05-dish-detail'
  | 'guest-06-combo'
  | 'guest-08-cart'
  | 'guest-11-order-tracking'
  | 'guest-14-menu-bosnian'
  | 'guest-15-menu-arabic'
  | 'guest-16-reserve'
  | 'waiter-01-attention'
  | 'kitchen-01-board'
  | 'kitchen-03-bar'
  | 'floor-02-all-tables'
  | 'admin-01-dashboard'
  | 'admin-04-menu-intelligence'
  | 'admin-10-menu'
  | 'admin-12-reservations'
  // crops of one panel (scripts/prepare-assets.py)
  | 'admin-11-cash'
  | 'admin-03-flag'
  | 'admin-02-why'
  | 'admin-01-kpis'
  | 'admin-04-tiles'
  | 'kitchen-01-ticket'
  | 'floor-02-crop'
  | 'tv-02-board'
  // phase-1 features (screens-tirumi-v3, 2026-11-30)
  | 'guest-17-options'
  | 'guest-18-stamps-join'
  | 'guest-19-stamps-joined'
  | 'guest-20-guest-page'
  | 'waiter-03-table-check'
  | 'waiter-04-order-pad'
  | 'waiter-05-pay'
  | 'till-01-check'
  | 'admin-23-guests'
  | 'admin-29-daily-menu'
  | 'admin-31-connections'
  // crops of one panel
  | 'till-02-pay-panel'
  | 'till-04-x-panel'
  | 'till-05-shift-panel'
  | 'admin-28-times-panel'
  | 'admin-30-stock-panel'
  | 'kitchen-05-sold-out-panel'
  | 'admin-31-fiscal-panel'
  // built after phase 1 (screens-tirumi-v4, 2026-12-01; website/site/scripts/feature-screens.mjs)
  | 'admin-32-inventory-stock'
  | 'admin-40-import-review'
  | 'admin-43-print-safety'
  | 'guest-24-pickup-menu'
  | 'guest-25-pickup-checkout'
  | 'guest-26-pickup-status'
  | 'waiter-07-pickup-counter'
  // crops of one panel
  | 'admin-29-day-price-panel'
  | 'admin-33-recipe-panel'
  | 'admin-34-goods-in-panel'
  | 'admin-36-food-cost-panel'
  | 'admin-36-accountant-panel'
  | 'admin-37-capacity-panel'
  | 'admin-38-get-ready-panel'
  | 'admin-40-review-panel'
  | 'admin-42-features-panel'
  | 'admin-43-printers-panel'
  | 'admin-43-rules-panel'
  | 'kitchen-06-alert-panel';

export interface Meta {
  /** <title>, 30-62 characters, unique. The brand is appended by the layout only if it fits. */
  title: string;
  /** meta description, 110-160 characters, unique. */
  description: string;
}

export interface Shot {
  screen: ScreenId;
  /** Describes what the screen shows, in the page language. */
  alt: string;
  /** Short caption under the screen. The "Demo restaurant, sample data" label is added automatically. */
  caption: string;
}

export interface Faq {
  q: string;
  /** One to three sentences. Plain text. */
  a: string;
}

export interface Point {
  title: string;
  text: string;
}

/** One element of its own per service page, between the intro and the points. */
export type Feature =
  /** a sequence of steps, each optionally with a screen (ordering, reservations) */
  | { kind: 'steps'; h2: string; intro: string; steps: { title: string; text: string; shot?: Shot }[] }
  /** the same menu in several languages, side by side */
  | { kind: 'languages'; h2: string; intro: string; items: { code: string; label: string; shot: Shot }[] }
  /** who does what in a sale: tirumi or the venue's own till and fiscal device */
  | {
      kind: 'flow';
      h2: string;
      intro: string;
      laneTirumi: string;
      laneYours: string;
      steps: { who: 'tirumi' | 'yours'; title: string; text: string }[];
      planned: string;
      shot: Shot;
    }
  /** one crop of a screen with numbered notes on what it shows (kitchen ticket, floor monitor) */
  | { kind: 'anatomy'; h2: string; intro: string; shot: Shot; notes: { title: string; text: string }[] }
  /** two to three crops, each with a short heading (analytics, digital menu) */
  | { kind: 'gallery'; h2: string; intro: string; items: { title: string; text: string; shot: Shot }[] }
  /** what gets published, as a stack of pages (website) */
  | { kind: 'pages'; h2: string; intro: string; items: { title: string; text: string }[]; note: string };

export interface ServicePage {
  meta: Meta;
  /** Short name used in breadcrumbs, navigation and cards. */
  name: string;
  /** One line used on the home page card for this service. */
  cardLine: string;
  eyebrow: string;
  h1: string;
  lede: string;
  shot: Shot;
  /** What it does: 4 to 6 points. */
  pointsTitle: string;
  points: Point[];
  feature: Feature;
  /** Optional second screen with a short heading and paragraph. */
  second?: { h2: string; text: string; shot: Shot };
  /** Optional extra sections of prose (used on the till page for the law). */
  sections?: { h2: string; paras: string[] }[];
  /** Honest limits: 2 to 5 short sentences. */
  limitsTitle: string;
  limits: string[];
  faqTitle: string;
  faq: Faq[];
  related: ServiceId[];
}

export interface ServiceGroup {
  title: string;
  headline: string;
  items: { text: string; route?: ServiceId; note?: string }[];
}

export interface HomePage {
  meta: Meta;
  hero: {
    chip: string;
    /** h1 in three parts: before, highlighted word(s), after. */
    h1: [string, string, string];
    lede: string;
    primary: string;
    secondary: string;
    legend: [string, string, string];
    imageAlt: string;
  };
  flow: {
    eyebrow: string;
    h2: string;
    intro: string;
    steps: { who: string; title: string; text: string; shot: Shot }[];
  };
  services: {
    eyebrow: string;
    h2: string;
    intro: string;
    /** Six groups: guests, kitchen and bar, waiters and floor, owner, setup and hardware, integrations. */
    groups: ServiceGroup[];
    legendLive: string;
    legendSetup: string;
  };
  languages: { eyebrow: string; h2: string; text: string; langs: { code: string; name: string; note: string }[]; more: string; link: string };
  till: { eyebrow: string; h2: string; text: string; points: string[]; link: string };
  fiscal: { eyebrow: string; h2: string; intro: string; facts: Point[]; reviewed: string; disclaimer: string; sourceLabel: string; /** link to the law for this market; the FBiH law when absent */ sourceUrl?: string };
  faq: { h2: string; items: Faq[] };
  cta: { h2: string; text: string; primary: string; secondary: string };
}

export interface DemoPage {
  meta: Meta;
  name: string;
  eyebrow: string;
  h1: string;
  lede: string;
  pairs: { caption: string; a: Shot; b: Shot }[];
  tryTitle: string;
  tryList: string[];
  howTitle: string;
  howParas: string[];
  cta: string;
}

export interface ContactPage {
  meta: Meta;
  name: string;
  eyebrow: string;
  h1: string;
  lede: string;
  form: {
    name: string;
    venue: string;
    city: string;
    email: string;
    phone: string;
    phoneHint: string;
    venueType: string;
    venueTypes: { value: string; label: string }[];
    message: string;
    messageHint: string;
    heard: string;
    heardOptions: { value: string; label: string }[];
    choose: string;
    consent: string;
    submit: string;
    required: string;
  };
  direct: { title: string; text: string; emailLabel: string; phoneLabel: string };
  next: { title: string; steps: string[] };
}

export interface ProsePage {
  meta: Meta;
  name: string;
  h1: string;
  lede?: string;
  updated?: string;
  sections: { h2: string; paras: string[] }[];
}

export interface ImprintPage {
  meta: Meta;
  name: string;
  h1: string;
  lede: string;
  fields: { label: string; value: string }[];
  sections: { h2: string; paras: string[] }[];
}


/**
 * The free website check (/tools/website-check/). The words for every check id live
 * here, per language; the server returns ids and values only (src/grader/contract.ts).
 * Placeholders in check sentences: {value} (a number with its unit) and {items} (a list).
 */
export interface CheckCopy {
  /** short name, e.g. "Page title" */
  name: string;
  /** one sentence: why it matters to a restaurant */
  why: string;
  /** what a pass means */
  pass: string;
  /** what we found and how to fix it, for "improve" */
  improve: string;
  /** what we found and how to fix it, for "fail" */
  fail: string;
  /** how to fix it, in two or three plain steps (shown for "improve" and "fail") */
  steps: string[];
}

export interface ToolPage {
  meta: Meta;
  name: string;
  eyebrow: string;
  h1: string;
  lede: string;
  /** three short facts under the form: free, no sign-up, what is checked */
  facts: string[];
  form: {
    label: string;
    placeholder: string;
    hint: string;
    submit: string;
    checking: string;
    /** shown when JavaScript is off */
    noJs: string;
    /** what happens to the address (no personal data) */
    privacy: string;
  };
  progress: { site: string; speed: string; speedSlow: string; done: string };
  results: {
    title: string;
    /** "{grade}" and "{score}" */
    summary: string;
    scoreOutOf: string;
    /** "{date}" */
    checkedAt: string;
    cached: string;
    /** speed not measured: score from the other categories */
    partial: string;
    speedPending: string;
    fieldData: string;
    labData: string;
    status: Record<Status, string>;
    whyLabel: string;
    again: string;
    share: string;
    copied: string;
    /** "{n} to fix" */
    toFix: string;
    /** browser locale data is patchy (Bosnian is missing in some), so dates, decimals and lists are written from copy */
    months: string[];
    /** "{d}", "{month}", "{y}", "{time}" */
    dateFormat: string;
    decimal: string;
    /** the word before the last item of a list: "and" */
    and: string;
    print: string;
    fixFirst: string;
    fixFirstIntro: string;
    nothingToFix: string;
    /** "+{n} points": one / few / many (Bosnian has three forms) */
    gain: { one: string; few: string; many: string };
    stepsLabel: string;
    allChecks: string;
    guestsLabel: string;
    /** gauge zones for the Core Web Vitals */
    gauge: { good: string; mid: string; poor: string };
    /** words for JSON-LD field names and menu kinds the server lists in `items` */
    fields: Record<'name' | 'address' | 'telephone' | 'openingHours' | 'hasMenu' | 'servesCuisine', string>;
    menuKinds: Record<'pdf' | 'image', string>;
  };
  errors: Record<ErrorCode, string>;
  categories: Record<CategoryId, {
    name: string;
    text: string;
    /** what the category's result means for guests, in plain words, per level */
    guests: Record<'good' | 'mid' | 'bad', string>;
  }>;
  checks: Record<CheckId, CheckCopy>;
  cta: { title: string; text: string; primary: string; secondary: string };
  /** the call to action under the results: we fix it; a short form sent with the result attached */
  fix: {
    title: string;
    button: string;
    name: string;
    contact: string;
    contactHint: string;
    send: string;
    sending: string;
    privacy: string;
    required: string;
  };
  method: {
    h2: string;
    intro: string;
    tableCaption: string;
    colCategory: string;
    colPoints: string;
    colWhat: string;
    scoringTitle: string;
    scoring: string[];
    gradesTitle: string;
    grades: { grade: string; range: string; text: string }[];
    limitsTitle: string;
    limits: string[];
    /** "Last reviewed {date}" */
    reviewed: string;
  };
  faqTitle: string;
  faq: Faq[];
  /** the box on the restaurant-website service page */
  promo: { title: string; text: string; link: string };
}

export interface Ui {
  skip: string;
  nav: { services: string; demo: string; about: string; contact: string; menu: string; close: string };
  servicesMenuTitle: string;
  bookDemo: string;
  tryDemo: string;
  demoLabel: string;
  breadcrumbHome: string;
  languageLabel: string;
  otherLanguages: string;
  related: string;
  readMore: string;
  footer: {
    blurb: string;
    services: string;
    company: string;
    legal: string;
    tools: string;
    builtIn: string;
    placeholderDomain: string;
    generatedNote: string;
  };
  notFound: { title: string; text: string; home: string };
}

export interface SiteCopy {
  ui: Ui;
  home: HomePage;
  services: Record<ServiceId, ServicePage>;
  demo: DemoPage;
  contact: ContactPage;
  about: ProsePage;
  privacy: ProsePage;
  imprint: ImprintPage;
  thanks: { meta: Meta; name: string; h1: string; text: string; back: string };
  'website-check': ToolPage;
}

export type { RouteId };

// ---------------------------------------------------------------------------------------
// New page groups (2026-11-29, branch web/content-v2): venue types, comparisons, guides.
// Their copy lives in src/content/more/<lang>.ts and src/content/guides/*.ts, outside SiteCopy,
// so a language can be built page group by page group.
// Inline links in any `Rich` string: [label](https://example.com) or [label](/bs/path/).
// ---------------------------------------------------------------------------------------

/** Plain text that may contain [label](url) links. */
export type Rich = string;

export interface Source {
  title: string;
  url: string;
  publisher?: string;
  /** the source's own date, if it shows one (free text or ISO) */
  date?: string;
  /** the day we read it (ISO yyyy-mm-dd) */
  read: string;
}

/** Strings the new templates need (and two that the existing templates hard-code; see README). */
export interface MoreUi {
  /** headings for the new page groups in footer and hubs */
  groups: { venues: string; compare: string; guides: string };
  /** aria-label of the main navigation (Header.astro hard-codes it today) */
  navMainLabel: string;
  /** the name card on the About page (Prose.astro hard-codes it today) */
  aboutCard: { ti: string; mi: string; builtIn: string; menuLanguages: string; talkTo: string };
  months: string[];
  /** "{d}", "{month}", "{m}", "{y}" */
  dateFormat: string;
  guide: {
    by: string;
    published: string;
    reviewed: string;
    summary: string;
    contents: string;
    sources: string;
    /** "read {date}" */
    read: string;
    notLegalAdvice: string;
    /** shown on legal guides that wait for a lawyer (noindex) */
    pendingReview: string;
    /** label for a guide written in another language, "{lang}" */
    inLanguage: string;
  };
  compare: {
    criterion: string;
    /** "{date}": when the competitor's pages were read */
    checked: string;
    sources: string;
    all: string;
    open: string;
  };
  venue: { services: string };
}

export interface VenuePage {
  meta: Meta;
  name: string;
  /** one line for cards in the footer and hubs */
  cardLine: string;
  eyebrow: string;
  h1: string;
  lede: string;
  /** a staff-side screen (no guest-menu screens: their dish photos are being replaced) */
  shot: Shot;
  night: { h2: string; intro: string; steps: { when: string; title: string; text: string }[] };
  setup: { h2: string; intro: string; items: Point[]; note: string };
  fits: { h2: string; points: Point[] };
  limitsTitle: string;
  limits: string[];
  services: ServiceId[];
  faqTitle: string;
  faq: Faq[];
  cta: { h2: string; text: string };
}

export interface CompareRow {
  label: string;
  us: Rich;
  them: Rich;
}

export interface ComparePage {
  meta: Meta;
  /** e.g. "tirumi vs QODY" */
  name: string;
  competitor: string;
  cardLine: string;
  eyebrow: string;
  h1: string;
  lede: string;
  /** ISO date the competitor's pages were read */
  checked: string;
  short: { h2: string; points: Rich[] };
  table: { caption: string; rows: CompareRow[] };
  theyWin: { h2: string; points: Rich[] };
  weDiffer: { h2: string; points: Rich[] };
  choose: { h2: string; paras: Rich[] };
  sources: Source[];
  faqTitle: string;
  faq: Faq[];
}

export interface CompareHub {
  meta: Meta;
  name: string;
  eyebrow: string;
  h1: string;
  lede: string;
  checked: string;
  table: { caption: string; cols: string[]; rows: { name: string; route?: CompetitorRouteId; cells: Rich[] }[] };
  method: { h2: string; paras: Rich[] };
  others: { h2: string; paras: Rich[] };
  sources: Source[];
  faqTitle: string;
  faq: Faq[];
}

export interface GuidesHub {
  meta: Meta;
  name: string;
  eyebrow: string;
  h1: string;
  lede: string;
  /** heading for guides in other languages */
  otherTitle: string;
  legalNote: string;
}

export type Block =
  | { p: Rich }
  | { list: Rich[] }
  | { steps: Rich[] }
  | { table: { caption: string; head: string[]; rows: Rich[][]; note?: Rich } }
  | { note: Rich };

export interface GuideSection {
  /** anchor id, ASCII */
  id: string;
  h2: string;
  body: Block[];
}

export interface GuidePage {
  meta: Meta;
  /** short name for breadcrumbs and cards */
  name: string;
  cardLine: string;
  eyebrow: string;
  h1: string;
  lede: string;
  /** legal = TechArticle, "not legal advice" box, noindex until a lawyer reviews it */
  kind: 'legal' | 'buyer';
  /** ISO dates */
  published: string;
  reviewed: string;
  summary: Rich[];
  sections: GuideSection[];
  faqTitle?: string;
  faq?: Faq[];
  sources: Source[];
}

export interface MoreCopy {
  ui: MoreUi;
  venues: Record<VenueId, VenuePage>;
  compareHub: CompareHub;
  compare: Record<CompetitorRouteId, ComparePage>;
  guidesHub: GuidesHub;
}
