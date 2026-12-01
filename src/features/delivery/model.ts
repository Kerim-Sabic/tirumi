/**
 * Delivery orders (round 6, i6/delivery, phase A): the shapes the counter list, the kitchen label and the alarm read,
 * and the pure helpers around them. The data is public.external_orders through staff_delivery_board()
 * (supabase/migrations/20261228000100_delivery_intake.sql).
 *
 * Phase A takes no money and issues no receipt: "owed" is what a platform owes the restaurant for the products, not
 * money collected, and no screen says "paid".
 */

export const CHANNELS = ['wolt', 'glovo', 'korpa', 'zapp', 'phone', 'other'] as const;
export type Channel = (typeof CHANNELS)[number];

/** The word on the kitchen card, the ticket and the counter list. Brand names are not translated; PHONE and DELIVERY are (strings.ts). */
export const CHANNEL_WORD: Record<Channel, string> = {
  wolt: 'WOLT', glovo: 'GLOVO', korpa: 'KORPA', zapp: 'ZAPP', phone: 'PHONE', other: 'DELIVERY',
};

/** A platform collects the guest's payment and owes the restaurant for the products. The phone (and any other channel) does not. */
export const PLATFORM_CHANNELS: readonly Channel[] = ['wolt', 'glovo', 'korpa', 'zapp'];
export const isPlatform = (channel: string | null | undefined): boolean => (PLATFORM_CHANNELS as readonly string[]).includes(channel ?? '');

export const isChannel = (value: unknown): value is Channel => typeof value === 'string' && (CHANNELS as readonly string[]).includes(value);

/** WOLT / GLOVO / KORPA / ZAPP / PHONE; DELIVERY for a channel this version does not know. */
export const channelWord = (channel: string | null | undefined): string => (isChannel(channel) ? CHANNEL_WORD[channel] : 'DELIVERY');

export type DeliveryState =
  | 'received' | 'scheduled' | 'ordered_in_kitchen' | 'ready' | 'handed_over'
  | 'cancelled_by_platform' | 'cancelled' | 'needs_attention' | 'needs_mapping';

export type AttentionReason =
  | 'unavailable' | 'menu_only' | 'unmapped_lines' | 'kitchen_failed' | 'invalid_lines'
  | 'changed_by_platform' | 'cancelled_by_platform' | 'cancelled_after_handover';

export interface DeliveryLine {
  name: string;
  quantity: number;
  unit_price_minor: number;
  notes: string | null;
  mapped: boolean;
  external_id: string | null;
}

export interface DeliveryOrder {
  id: string;
  channel: Channel;
  external_order_id: string;
  display_code: string | null;
  state: DeliveryState;
  attention_reason: AttentionReason | null;
  attention_detail: { unmapped?: { name: string; quantity: number; external_id: string | null }[]; unavailable?: { name: string }[]; error?: string; note?: string; platform_status?: string } | null;
  attention_since: string | null;
  acknowledged_at: string | null;
  order_type: 'instant' | 'preorder';
  pickup_eta: string | null;
  fire_at: string | null;
  order_id: string | null;
  check_id: string | null;
  order_code: string | null;
  order_status: string | null;
  own_delivery: boolean;
  guest_name: string | null;
  guest_phone: string | null;
  delivery_address: string | null;
  currency: string;
  items_minor: number;
  merchant_discount_minor: number;
  owed_minor: number;
  platform_discount_minor: number;
  fee_minor: number;
  tip_minor: number;
  lines: DeliveryLine[];
  platform_status: string | null;
  received_at: string;
  ready_at: string | null;
  handed_over_at: string | null;
  created_at: string;
}

export interface DeliveryBoard {
  enabled: boolean;
  venue_id: string;
  now: string;
  /** Rows with an alarm nobody has acknowledged. */
  attention: number;
  orders: DeliveryOrder[];
}

/** What the kitchen card and the ticket print for a delivery order. `time` is "12:40" on the restaurant's clock, '' when none. */
export interface KitchenDelivery {
  channel: Channel;
  code: string | null;
  name: string | null;
  time: string;
}

export const CLOSED_STATES: readonly DeliveryState[] = ['handed_over', 'cancelled_by_platform', 'cancelled'];
export const isClosed = (o: Pick<DeliveryOrder, 'state'>): boolean => CLOSED_STATES.includes(o.state);

/** An alarm nobody has answered: a reason is set and it is not acknowledged. */
export const isAlarm = (o: Pick<DeliveryOrder, 'attention_reason' | 'acknowledged_at'>): boolean =>
  o.attention_reason !== null && o.acknowledged_at === null;

/** Rows that need a person, oldest alarm first. */
export function alarms(orders: readonly DeliveryOrder[]): DeliveryOrder[] {
  return orders.filter(isAlarm).sort((a, b) => Date.parse(a.attention_since ?? a.created_at) - Date.parse(b.attention_since ?? b.created_at));
}

export interface ChannelGroup { channel: Channel; open: DeliveryOrder[]; closed: DeliveryOrder[] }

/** The counter list: one group per channel that has rows, open rows first (alarms, then the earliest pickup time), closed ones after. */
export function groupByChannel(orders: readonly DeliveryOrder[]): ChannelGroup[] {
  const when = (o: DeliveryOrder) => Date.parse(o.pickup_eta ?? o.created_at);
  return CHANNELS
    .map((channel) => {
      const rows = orders.filter((o) => o.channel === channel);
      const open = rows.filter((o) => !isClosed(o)).sort((a, b) => Number(isAlarm(b)) - Number(isAlarm(a)) || when(a) - when(b));
      const closed = rows.filter(isClosed).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      return { channel, open, closed };
    })
    .filter((g) => g.open.length + g.closed.length > 0);
}

export const openCount = (orders: readonly DeliveryOrder[]): number => orders.filter((o) => !isClosed(o)).length;
export const readyCount = (orders: readonly DeliveryOrder[]): number => orders.filter((o) => o.state === 'ready').length;

/** "12:40" on the restaurant's clock. */
const TZ = 'Europe/Sarajevo';
export function clock(iso: string | null | undefined, zone = TZ): string {
  if (!iso) return '';
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone }).format(t);
}

/** Minor units as "37.50" with the currency. */
export function money(minor: number, currency = 'BAM'): string {
  const unit = currency === 'BAM' ? 'KM' : currency;
  return `${(minor / 100).toFixed(2)} ${unit}`;
}

/** Only the lines the kitchen cannot find in the menu. */
export const unmappedLines = (o: Pick<DeliveryOrder, 'lines'>): DeliveryLine[] => o.lines.filter((l) => !l.mapped);

/** A handover needs the kitchen's ready first. */
export const canHandOver = (o: Pick<DeliveryOrder, 'state' | 'order_status'>): boolean =>
  o.state !== 'handed_over' && o.state !== 'cancelled_by_platform' && o.state !== 'cancelled' && (o.order_status === 'ready' || o.order_status === 'served');

/** A row with no kitchen order yet that a person can send on (after mapping a dish, or after a failure). */
export const canRetry = (o: Pick<DeliveryOrder, 'state' | 'order_id'>): boolean =>
  o.order_id === null && (o.state === 'needs_mapping' || o.state === 'needs_attention' || o.state === 'received' || o.state === 'scheduled');

export const COUNTER_PATH = '/waiter/delivery';

/** The take-away table is number 0 (or below): the kitchen asks the database about those orders only. */
export const isTakeawayTable = (tableNumber: number | null | undefined): boolean => tableNumber != null && tableNumber <= 0;

/** What a card and a ticket print: "WOLT 4F2A  12:40  Frank L". */
export function kitchenLine(d: KitchenDelivery): string {
  return [channelWord(d.channel), d.code ? `#${d.code}` : null, d.time || null, d.name].filter(Boolean).join(' ');
}
