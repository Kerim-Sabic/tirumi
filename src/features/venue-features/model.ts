/**
 * Feature switches: the shapes admin_get_features() and admin_set_feature()
 * return (supabase/migrations/20261217000200_feature_switches.sql), and the
 * words the Features page says about each feature. Pure: no React, no client.
 *
 * Every sentence says what switching the feature on really does today, for
 * guests and for staff, and nothing the code does not do.
 */

/** What must be set up before switching a feature on does anything (the server decides; this says it). */
export type FeatureNeed =
  | 'menu_time' | 'stock_count' | 'stamp_card' | 'guest_list' | 'code' | 'whatsapp_number' | 'live_sender' | 'connection';

/** One row of admin_get_features(). */
export interface FeatureState {
  feature: string;
  /** As the code reads it: waiter_ordering and shared_cart are on without a row. */
  enabled: boolean;
  default_on: boolean;
  /** The integrator's: no switch, whatever the client sends. */
  locked: boolean;
  locked_reason: 'legal_opinion' | 'platform' | 'consent_review' | null;
  locked_note: string | null;
  needs: FeatureNeed[];
  /** Switching it off now would change something people rely on. */
  in_use: boolean;
  /** The counts behind in_use: menu_times, dishes, counted, at_zero, held_off, orders_30_days, sent_30_days, open_now, ... */
  usage: Record<string, number>;
  updated_at: string | null;
}

export interface FeatureList {
  venue_id: string;
  jurisdiction: string;
  features: FeatureState[];
}

/** What admin_set_feature() answers: the row, whether it changed, and `replayed` on a replay. */
export interface SetFeatureResult extends FeatureState {
  changed: boolean;
  replayed?: boolean;
}

export type FeatureGroup = 'ordering' | 'menu' | 'payments' | 'guests' | 'connections';

export const GROUPS: { id: FeatureGroup; title: string; description: string }[] = [
  { id: 'ordering', title: 'Ordering', description: 'How orders reach the kitchen besides the QR menu.' },
  { id: 'menu', title: 'Menu', description: 'When dishes can be ordered, and when they run out.' },
  { id: 'payments', title: 'Payments', description: 'The till, tips and fiscal receipts.' },
  { id: 'guests', title: 'Guests', description: 'Your guest list, offers, the stamp card and codes.' },
  { id: 'connections', title: 'Connections', description: 'Other systems that work with tirumi.' },
];

interface Copy {
  name: string;
  group: FeatureGroup;
  /** One sentence: what switching it on does for guests and staff. */
  does: string;
}

export const FEATURE_COPY: Record<string, Copy> = {
  waiter_ordering: {
    name: 'Waiters take orders',
    group: 'ordering',
    does: 'Waiters open a table and send its order from their phone, for guests who would rather order from a person.',
  },
  shared_cart: {
    name: 'One cart per table',
    group: 'ordering',
    does: 'Everyone at a table adds to one cart and sends it together. Off, each phone orders on its own.',
  },
  pickup: {
    name: 'Take-away and pickup',
    group: 'ordering',
    does: 'Guests order from a take-away link or QR code, pick a time to collect, and pay at the counter when they collect it. The kitchen sees PICKUP with their name and time. Set the hours under Service → Take-away.',
  },
  delivery: {
    name: 'Delivery orders',
    group: 'ordering',
    does: 'Gets the kitchen screen, tickets, counter list and reports ready for orders from Wolt, Glovo, Korpa and the phone, with the channel on the card and the ticket. No platform is connected yet, so no order arrives by itself: leave this off unless you are testing. The platform collects the guest’s payment and pays you later; nothing is paid in tirumi and no receipt is issued for these orders.',
  },
  courses: {
    name: 'Courses: hold and fire',
    group: 'ordering',
    does: 'Each dish belongs to a course. The kitchen gets the first course at once and sees later ones as waiting until a waiter taps Fire, or by your timing setting. Set the courses under Menu → Courses.',
  },
  waitlist: {
    name: 'Walk-in waitlist',
    group: 'ordering',
    does: 'Guests who walk in when the room is full join a queue from a QR code at the door with a first name and a party size, and follow their place on their own phone. Staff see the queue in the waiter app. No phone number is asked for; entries are deleted within 24 hours. Set it up under Service → Waitlist.',
  },
  dayparts: {
    name: 'Menu times',
    group: 'menu',
    does: 'A dish in a menu time, such as breakfast, can be ordered only while it runs. Outside it, guests see when it is served.',
  },
  stock_86: {
    name: 'Stock counts',
    group: 'menu',
    does: 'A counted dish sells out by itself when its count reaches 0, and guests see “Only 2 left” when it runs low.',
  },
  till: {
    name: 'Shifts for payments',
    group: 'payments',
    does: 'Staff open a shift, counting the cash drawer, before the till takes a payment, and close it at the end of the day.',
  },
  card_tips: {
    name: 'Card tips',
    group: 'payments',
    does: 'A tip added to a card payment is recorded as a tip, apart from the bill.',
  },
  'fiscal.ba_fbih_tring': {
    name: 'Fiscal printer link (Tring)',
    group: 'payments',
    does: 'The till would send each payment to your certified fiscal printer, which issues the receipt.',
  },
  'fiscal.ba_srp_ofs': {
    name: 'Fiscal device link (OFS)',
    group: 'payments',
    does: 'The till would send each payment to your fiscal device, which issues the receipt.',
  },
  'fiscal.hr': {
    name: 'Fiscal receipts (CIS)',
    group: 'payments',
    does: 'The till would register each payment with the tax administration’s fiscal service.',
  },
  'fiscal.rs_esir': {
    name: 'Fiscal receipts (ESIR)',
    group: 'payments',
    does: 'The till would send each payment to your electronic fiscal device, which issues the receipt.',
  },
  crm: {
    name: 'Guest list',
    group: 'guests',
    does: 'Once their order is sent, guests are offered to join your guest list with their phone number. You see your members under Guests.',
  },
  'crm.whatsapp': {
    name: 'Offers on WhatsApp',
    group: 'guests',
    does: 'Members can confirm their number on WhatsApp and tick a box to get your offers there.',
  },
  'crm.email': {
    name: 'Offers by e-mail',
    group: 'guests',
    does: 'Members can give an e-mail address and tick a box to get your offers by e-mail.',
  },
  loyalty: {
    name: 'Stamp card',
    group: 'guests',
    does: 'Members earn a stamp for each paid visit, and a full card gives them the reward you chose.',
  },
  discount_codes: {
    name: 'Discount codes',
    group: 'guests',
    does: 'Waiters and guests can take the codes you create off a bill.',
  },
  'connector.pos_api': {
    name: 'Till and PC connections',
    group: 'connections',
    does: 'Your till or the restaurant’s PC can send orders in and hear every order and payment, through Setup → Connections.',
  },
};

/** The page's name for a feature; the raw name for one this build does not know. */
export const featureName = (feature: string): string => FEATURE_COPY[feature]?.name ?? feature;
export const featureGroup = (feature: string): FeatureGroup => FEATURE_COPY[feature]?.group ?? 'connections';

/** One thing to set up first: a sentence, and the page where it is done (none for what is on this page or nobody's to do). */
export interface NeedNote { need: FeatureNeed; text: string; link: { label: string; path: string } | null }

const NEEDS: Record<FeatureNeed, Omit<NeedNote, 'need'>> = {
  menu_time: { text: 'Add a menu time first:', link: { label: 'Menu → Menu times', path: '/admin/menu-times' } },
  stock_count: { text: 'Count at least one dish first:', link: { label: 'Menu → Stock', path: '/admin/stock' } },
  stamp_card: { text: 'Set up the stamp card first:', link: { label: 'Guests → Loyalty', path: '/admin/crm?tab=loyalty' } },
  guest_list: { text: 'Needs the guest list switched on.', link: null },
  code: { text: 'Create a code first:', link: { label: 'Guests → Codes', path: '/admin/crm?tab=codes' } },
  whatsapp_number: { text: 'Add your WhatsApp Business number first:', link: { label: 'Guests → Privacy', path: '/admin/crm?tab=privacy' } },
  live_sender: { text: 'Test only for now: no message really goes out until a sender is approved.', link: null },
  connection: { text: 'Add a connection first:', link: { label: 'Setup → Connections', path: '/admin/connections' } },
};

/** The "first" notes of a feature, in the server's order. Needs this build does not know are left out. */
export const needNotes = (state: Pick<FeatureState, 'needs'>): NeedNote[] =>
  (state.needs ?? []).flatMap((need) => (NEEDS[need] ? [{ need, ...NEEDS[need] }] : []));

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * What the page asks before switching a feature off that is in use; null when
 * it is not in use (or is being switched on), so the switch acts at once.
 */
export function offConfirmation(state: FeatureState): { title: string; body: string; action: string } | null {
  if (!state.enabled || !state.in_use || state.locked) return null;
  const u = state.usage ?? {};
  const name = featureName(state.feature);
  const title = `Switch off ${name.toLowerCase()}?`;
  const action = 'Switch off';
  switch (state.feature) {
    case 'waiter_ordering':
      return { title, action, body: `Waiters sent ${plural(u.orders_30_days ?? 0, 'order', 'orders')} from their phones in the last 30 days. Once this is off they can no longer open a table or send an order; guests still order from the QR menu.` };
    case 'shared_cart':
      return { title, action, body: `${u.open_now ? `${plural(u.open_now, 'table has', 'tables have')} dishes in a shared cart right now. ` : ''}Once this is off, each phone at a table orders on its own.` };
    case 'dayparts':
      return { title, action, body: `${plural(u.dishes ?? 0, 'dish', 'dishes')} in your menu times can then be ordered whenever you are open. Your menu times are kept for when you switch this back on.` };
    case 'stock_86':
      return { title, action, body: `${plural(u.counted ?? 0, 'counted dish stops selling out by its count', 'counted dishes stop selling out by their count')}, and guests no longer see how many are left. Counts are kept.${u.held_off ? ` ${u.held_off === 1 ? 'A dish already sold out at 0 stays' : `${u.held_off} dishes already sold out at 0 stay`} sold out until you bring ${u.held_off === 1 ? 'it' : 'them'} back.` : ''}` };
    case 'till':
      return { title, action, body: `Payments will no longer need an open shift.${u.open_shifts ? ` ${plural(u.open_shifts, 'shift is', 'shifts are')} open now and stay open until someone closes them.` : ''}` };
    case 'crm':
      return { title, action, body: `${plural(u.members ?? 0, 'member stays', 'members stay')} on your list, but no new guest is offered to join and no automatic message goes out.` };
    case 'crm.whatsapp':
      return { title, action, body: `${plural(u.consents ?? 0, 'member said', 'members said')} yes to offers on WhatsApp. Nothing more is sent to them there; their answer is kept.` };
    case 'crm.email':
      return { title, action, body: `${plural(u.consents ?? 0, 'member said', 'members said')} yes to offers by e-mail. Nothing more is sent to them there; their answer is kept.` };
    case 'loyalty':
      return { title, action, body: `No stamps are given and no reward can be used while it is off.${u.open_rewards ? ` ${plural(u.open_rewards, 'reward', 'rewards')} not used yet stay saved.` : ''}` };
    case 'discount_codes':
      return { title, action, body: `${plural(u.active_codes ?? 0, 'active code stops', 'active codes stop')} working until you switch this back on.` };
    case 'delivery':
      return { title, action, body: `${plural(u.open_now ?? 0, 'delivery order is', 'delivery orders are')} open now${u.attention ? `, ${u.attention} of them waiting for someone` : ''}. New ones are refused; the open orders stay on the counter list until they are handed over or cancelled.` };
    case 'pickup':
      return { title, action, body: `${plural(u.open_now ?? 0, 'take-away order is', 'take-away orders are')} open now${u.later_days ? `, ${u.later_days} of them for a later day` : ''}. Guests can no longer place new ones; the open orders stay on the counter list until they are collected or cancelled, and guests keep their order page.` };
    case 'connector.pos_api':
      return { title, action, body: `${plural(u.connections ?? 0, 'connection stops', 'connections stop')} hearing orders and payments, and what they send is refused.` };
    default:
      return { title, action, body: 'People are using this now. Switch it off anyway?' };
  }
}

/** A database error as a sentence for the page. */
export function errorText(error: unknown): string {
  const e = error as { message?: string } | null;
  const message = e?.message ?? String(error ?? 'Something went wrong');
  if (message.includes('idempotency_conflict')) return 'That tap was already used for something else. Tap the switch again.';
  if (message.includes('idempotency_in_progress')) return 'The first try is still on its way. Wait a moment and try again.';
  if (/Failed to fetch|NetworkError|network|timeout/i.test(message)) return 'No connection. Check the internet and try again.';
  return message;
}

/** The features, grouped as the page shows them, groups in their order and without the empty ones. */
export function groupFeatures(features: readonly FeatureState[]): { group: (typeof GROUPS)[number]; features: FeatureState[] }[] {
  return GROUPS
    .map((group) => ({ group, features: features.filter((f) => featureGroup(f.feature) === group.id) }))
    .filter((g) => g.features.length > 0);
}
