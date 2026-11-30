/**
 * Every name the demo shows, in one place (demo mode only).
 *
 * The product is sold to restaurants as "tirumi", always lowercase ("ti" is
 * you, the guest; "mi" is we, the venue), the name its website carries
 * (website/site/src/brand.ts). Rename it here and the demo
 * hub, the page titles, the sign-in cards and the docs' screenshots all
 * follow. Code identifiers keep the working name, TableFlow.
 *
 * The restaurant is fictional, and it is a restaurant pack of its own:
 * restaurants/casademo/pack.ts holds its name, address, phone and icon, and
 * the demo is always built with that pack switched on (vite.config.ts). This
 * file reads those facts from there and adds what only the demo needs.
 *
 * It imports only that pack (plain data, no React), so anything may read it —
 * the app, the seed, the build.
 */
import casaDemo from '../../restaurants/casademo/pack';

const venue = casaDemo.venues[casaDemo.defaultVenue];

export const PRODUCT = {
  /** The product's name, always lowercase. Change it here only. */
  name: 'tirumi',
  tagline: 'QR ordering, kitchen display and floor service in one system',
  /** The demo hub's headline and the sentence under it. */
  headline: 'Every table, every ticket, every sale.',
  headlineAccent: 'One flow.',
  pitch: 'Guests order from their phone in their own language. The kitchen sees it the same second. The waiter knows what is ready. You see what sold, what earned and what to change.',
  /** Shown small under the demo hub's title. */
  byline: 'Live product demo',
} as const;

/** Who a restaurant owner talks to after seeing the demo: on the hub, the stage and the sign-in page. */
export const CONTACT = {
  name: 'Kerim',
  company: 'Horalix',
  email: 'kerim@horalix.com',
  phone: '+387 62 340 020',
  phoneHref: '+38762340020',
} as const;

export const RESTAURANT = {
  /** The address segment of its menu: /menu/casademo. */
  slug: venue.slug,
  /** Its row in the database's `venues` table (the first venue's fixed id). */
  dbId: venue.dbId,
  name: venue.name,
  tagline: venue.tagline,
  city: venue.city,
  country: venue.country,
  address: venue.address,
  phone: venue.phone,
  phoneHref: venue.phoneHref,
  currency: 'KM',
  /** The table the demo's guest sits at. */
  guestTable: 5,
  /** Every waiter's Floor PIN on the floor monitor. */
  floorPin: '1234',
} as const;

/** The browser toolbar colour on the restaurant's pages. */
export const RESTAURANT_THEME_COLOR = venue.brand.themeColor;

const svg = (markup: string) => `data:image/svg+xml,${encodeURIComponent(markup)}`;

/** The demo's icon (browser tab, home screen): a monogram, drawn here so no image file is needed. */
export const DEMO_ICON = svg(
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='15' fill='#33473B'/>"
  + "<path d='M42 21.5a14 14 0 1 0 0 21' fill='none' stroke='#F4ECDD' stroke-width='6' stroke-linecap='round'/>"
  + "<circle cx='45' cy='32' r='3.4' fill='#D98A5F'/></svg>",
);

/** Casa Demo as the app's venue list knows it (src/lib/venues.ts): the pack's venue, with the drawn monogram as its icon. */
export const DEMO_VENUE_FACTS = {
  ...venue,
  brand: { ...venue.brand, icon: DEMO_ICON, appleTouchIcon: DEMO_ICON, managerTouchIcon: DEMO_ICON, manifest: '', waiterManifest: '', managerManifest: '' },
};

/** The same monogram for dark backgrounds (the staff sign-in screens' mark). */
export const DEMO_MARK_ON_DARK = svg(
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='15' fill='#F4ECDD'/>"
  + "<path d='M42 21.5a14 14 0 1 0 0 21' fill='none' stroke='#33473B' stroke-width='6' stroke-linecap='round'/>"
  + "<circle cx='45' cy='32' r='3.4' fill='#D98A5F'/></svg>",
);

/** The second venue row the schema ships with stays in the database, switched off and unnamed. */
export const SPARE_VENUE = {
  dbId: 'a5000000-0000-4000-8000-000000000002',
  slug: 'casademo-spare',
  name: 'Casa Demo (second location)',
} as const;

/** The demo's own pages. Named here, not in src/App.tsx, whose route list the real sites' hosting rules are checked against. */
export const DEMO_PATHS = { hub: '/demo', stage: '/demo/stage' } as const;

export type DemoArea = 'admin' | 'kitchen' | 'waiter' | 'monitor';

export interface DemoAccount {
  id: string;
  email: string;
  password: string;
  label: string;
}

/**
 * Who is signed in on each staff area of the demo. Nobody types a password:
 * opening /admin, /kitchen, /waiter or /waiter/monitor signs this account in
 * (src/demo/session.ts). The ids are fixed so the seed can give them roles.
 */
export const ACCOUNTS: Record<DemoArea, DemoAccount> = {
  admin: { id: 'de300000-0000-4000-8000-000000000001', email: 'owner@casademo.example', password: 'demo-owner-pass', label: 'Owner' },
  kitchen: { id: 'de300000-0000-4000-8000-000000000002', email: 'casademo-kitchen@staff.casademo.example', password: 'demo-kitchen-pass', label: 'Kitchen' },
  waiter: { id: 'de300000-0000-4000-8000-000000000011', email: 'amra@staff.casademo.example', password: 'demo-waiter-pass', label: 'Amra (waiter)' },
  monitor: { id: 'de300000-0000-4000-8000-000000000003', email: 'casademo-floor@staff.casademo.example', password: 'demo-floor-pass', label: 'Floor screen' },
};

/** The staff area a page belongs to; null for guest pages, the TV board and the demo hub. */
export function areaForPath(pathname: string): DemoArea | null {
  if (/^\/admin(\/|$)/.test(pathname)) return 'admin';
  if (/^\/kitchen(\/|$)/.test(pathname)) return 'kitchen';
  if (/^\/waiter\/monitor(\/|$)/.test(pathname)) return 'monitor';
  if (/^\/waiter(\/|$)/.test(pathname)) return 'waiter';
  // The till on the bar's tablet is for any member of staff: the demo opens it as the waiter.
  if (/^\/till(\/|$)/.test(pathname)) return 'waiter';
  return null;
}

/** The fixed QR token of a seeded table, so demo links to a table never go stale. */
export const tableQrToken = (tableNumber: number) =>
  `demo${String(tableNumber).padStart(2, '0')}`.padEnd(64, 'c0ffee');

/** The venue-wide QR token (one code at the door, the guest types their table). */
export const VENUE_QR_TOKEN = 'demovenue'.padEnd(64, 'beef');

export const guestTablePath = (tableNumber: number = RESTAURANT.guestTable) =>
  `/table/${tableNumber}?token=${tableQrToken(tableNumber)}`;
