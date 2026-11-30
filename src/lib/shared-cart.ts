/**
 * The table's shared cart, on a guest's phone (phase 1, workstream B).
 *
 * Every phone keeps its own cart as before (src/lib/cart-store.ts: its lines, their identity
 * and the cart page are untouched). This wraps it: each of the phone's lines is mirrored into
 * the table's cart on the server (session_cart_lines, one row per line with a client_line_id),
 * and what everybody else has added comes back, so every phone at the table sees one cart and
 * any of them can send it all as one order (guest_cart_place).
 *
 * The phone's own lines stay in its own cart, so two ways of sending exist side by side:
 * the cart page sends this phone's lines (guest_place_order, as before) and "Send for the
 * whole table" sends everyone's. The server keeps the two from sending a line twice. For
 * that it must recognise this phone's orders: every checkout key this file hands the cart
 * starts with the phone's tag (13 characters, "xxxxxxxx-xxxx").
 *
 * Guests are anonymous and have no realtime access to the tables (as with orders), so the
 * phone asks every few seconds while it is on screen, and right after each change it makes.
 *
 * The rules are pure functions (planPush, reconcile), tested in shared-cart.test.ts; the
 * engine below only runs them in order, one network call at a time.
 */
import { create } from 'zustand';
import { useCartStore, type CartItem } from '@/lib/cart-store';
import { storageKey } from '@/lib/pack-storage';
import { addRecentItems } from '@/lib/recent-items';
import { orderModifiersField } from '@/features/modifiers/model';
import {
  guestCartGet, guestCartPlace, guestCartRemove, guestCartUpsert,
  type CartPlaceResult, type GuestCartView, type Phone,
} from '@/features/waiter/api';
import type { OrderLineInput } from '@/contracts/order';

// ------------------------------------------------------------------- pure

/** What the phone knows about one of its lines on the server. */
export interface Known {
  /** The line's client_line_id. */
  clid: string;
  /** What was last written for it; null until the first write has been answered. */
  sig: string | null;
}
/** By the cart line's id (cart-store's line identity). */
export type KnownMap = Record<string, Known>;

const HEX = '0123456789abcdef';
const hex = (n: number, random: () => number) => Array.from({ length: n }, () => HEX[Math.floor(random() * 16)]).join('');

/** A phone's tag: the first 13 characters of every checkout key it makes. */
export const makeTag = (random: () => number = Math.random): string => `${hex(8, random)}-${hex(4, random)}`;
export const isTag = (tag: unknown): tag is string => typeof tag === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}$/.test(tag);

/** A UUID (version 4 in shape) that starts with the phone's tag. */
export function taggedKey(tag: string, random: () => number = Math.random): string {
  const variant = HEX[8 + Math.floor(random() * 4)];
  return `${tag}-4${hex(3, random)}-${variant}${hex(3, random)}-${hex(12, random)}`;
}

/** A random UUID v4 (client_line_id). */
export function newLineId(random: () => number = Math.random): string {
  const c = globalThis.crypto;
  if (random === Math.random && c && typeof c.randomUUID === 'function') return c.randomUUID();
  return taggedKey(`${hex(8, random)}-${hex(4, random)}`, random);
}

/** One of the phone's cart lines as the table's cart stores it (OrderLineInput, contract 2.3). */
export function toCartLine(item: CartItem, clid: string, guestName: string | null): OrderLineInput {
  return {
    menu_item_id: item.menuItemId ?? item.id,
    quantity: item.quantity,
    ...(item.notes ? { notes: item.notes } : {}),
    ...(item.combo ? { choices: item.combo.components.map((c) => ({ slot_id: c.slot_id, item_id: c.item_id })) } : {}),
    // Only a line built from the dish sheet has the key: no key means "as it comes".
    ...orderModifiersField(item.modifiers),
    ...(item.fromSuggestion
      ? { from_suggestion: { source_item_id: item.fromSuggestion.sourceItemId, placement: item.fromSuggestion.placement, decision_id: item.fromSuggestion.decisionId ?? null } }
      : {}),
    client_line_id: clid,
    ...(guestName ? { guest_label: guestName.slice(0, 40) } : {}),
  } as OrderLineInput;
}

/** What a write would say, as one string: when it changes, the line is written again. */
export const lineSignature = (item: CartItem, guestName: string | null): string => {
  const { client_line_id: _id, ...rest } = toCartLine(item, '', guestName);
  return JSON.stringify(rest);
};

export interface PushPlan {
  known: KnownMap;
  /** Lines to write: new ones and ones that changed. */
  upserts: { id: string; line: OrderLineInput; sig: string }[];
  /** client_line_ids of lines the guest took out of their cart. */
  removes: string[];
}

/** What the phone has to tell the server: its cart against what the server was last told. */
export function planPush(items: readonly CartItem[], known: KnownMap, guestName: string | null, newId: () => string = newLineId): PushPlan {
  const next: KnownMap = {};
  const upserts: PushPlan['upserts'] = [];
  for (const item of items) {
    const k = known[item.id] ?? { clid: newId(), sig: null };
    next[item.id] = k;
    const sig = lineSignature(item, guestName);
    if (k.sig !== sig) upserts.push({ id: item.id, line: toCartLine(item, k.clid, guestName), sig });
  }
  const here = new Set(items.map((i) => i.id));
  // A line that never reached the server has nothing to take back.
  const removes = Object.entries(known).filter(([id, k]) => !here.has(id) && k.sig !== null).map(([, k]) => k.clid);
  return { known: next, upserts, removes };
}

export interface Reconciled {
  known: KnownMap;
  /** Cart lines (by id) to drop from this phone: they are no longer in the table's cart. */
  drop: string[];
  /** Why they went: sent with an order, or taken off by somebody at the table. */
  reason: 'sent' | 'removed' | null;
  /** The order to acknowledge, when the phone had a hold. */
  ack: string | null;
}

/**
 * The server's answer against this phone's cart. A line the server had (its write was
 * answered) and no longer has was sent with an order or removed by somebody: it leaves this
 * phone's cart too. A line the server has not been told about yet is left alone.
 * `refused`: lines whose write the server did not take because they are already on an order.
 */
export function reconcile(items: readonly CartItem[], known: KnownMap, view: Pick<GuestCartView, 'lines' | 'hold'>, refused: readonly string[] = []): Reconciled {
  const onServer = new Set(view.lines.map((l) => l.client_line_id));
  const next: KnownMap = {};
  const drop: string[] = [];
  for (const item of items) {
    const k = known[item.id];
    if (!k) continue;
    const gone = (k.sig !== null && !onServer.has(k.clid)) || refused.includes(item.id);
    if (gone) drop.push(item.id);
    else next[item.id] = k;
  }
  return {
    known: next,
    drop,
    reason: drop.length === 0 ? null : (view.hold || refused.length > 0 ? 'sent' : 'removed'),
    ack: view.hold?.order_id ?? null,
  };
}

// ------------------------------------------------------------ what it shows

export interface SharedCartNotice {
  /** 'yours_sent': somebody sent this phone's lines. 'own_sent': its own order went through. 'removed': taken off by somebody. */
  kind: 'yours_sent' | 'own_sent' | 'removed';
  /** Who sent it, the order's code, or the dishes that went. */
  by: string | null;
  code: string | null;
  dishes: string[];
  at: number;
}

interface SharedCartState {
  /** The table's cart as the server last gave it; null before the first answer. */
  cart: GuestCartView | null;
  /** The last sync failed (offline): what is shown may be out of date. */
  stale: boolean;
  /** Something happened to this phone's lines that the guest should be told once. */
  notice: SharedCartNotice | null;
  clearNotice: () => void;
}

export const useSharedCart = create<SharedCartState>((set) => ({
  cart: null,
  stale: false,
  notice: null,
  clearNotice: () => set({ notice: null }),
}));

/** Lines other people added, and how many portions that is. */
export function othersIn(cart: Pick<GuestCartView, 'lines'> | null): { lines: number; count: number } {
  const others = (cart?.lines ?? []).filter((l) => !l.mine);
  return { lines: others.length, count: others.reduce((sum, l) => sum + l.quantity, 0) };
}

// ------------------------------------------------------------- the engine

interface Saved {
  tag: string;
  sessionId: string | null;
  known: KnownMap;
}

const SAVE_KEY = storageKey('table-cart');

function load(): Saved {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(SAVE_KEY) ?? 'null') as Partial<Saved> | null;
    if (raw && isTag(raw.tag)) {
      return { tag: raw.tag, sessionId: typeof raw.sessionId === 'string' ? raw.sessionId : null, known: raw.known && typeof raw.known === 'object' ? raw.known : {} };
    }
  } catch { /* a blocked or broken storage: start fresh */ }
  return { tag: makeTag(), sessionId: null, known: {} };
}

let saved: Saved | null = null;
const state = (): Saved => (saved ??= load());
function save() {
  try { globalThis.localStorage?.setItem(SAVE_KEY, JSON.stringify(state())); } catch { /* private mode: lives for this visit */ }
}

/** This phone at its table, or null when it is not at one. */
export function currentPhone(): Phone | null {
  const { sessionId, sessionToken, clientId } = useCartStore.getState();
  if (!sessionId || !sessionToken) return null;
  return { sessionId, sessionToken, clientId, clientTag: state().tag };
}

/**
 * The cart's checkout key always starts with the phone's tag. cart-store retires the key on
 * every change of the cart ("a different cart is a different order"); a fresh tagged one takes
 * its place at once, so the cart page's beginCheckout() finds it.
 */
function seedCheckoutKey() {
  const s = useCartStore.getState();
  // Only where there is none: a key that is already there may belong to a checkout in flight.
  if (s.sessionId && s.items.length > 0 && !s.checkoutKey) {
    useCartStore.setState({ checkoutKey: taggedKey(state().tag) });
  }
}

let running: Promise<void> | null = null;
let again = false;

async function runOnce(): Promise<void> {
  const phone = currentPhone();
  const st = state();
  if (!phone) {
    if (st.sessionId || Object.keys(st.known).length > 0) { st.sessionId = null; st.known = {}; save(); }
    useSharedCart.setState({ cart: null, stale: false });
    return;
  }
  // A new table: nothing of the old one is known here.
  if (st.sessionId !== phone.sessionId) { st.sessionId = phone.sessionId; st.known = {}; save(); }

  const known = useSharedCart.getState().cart?.enabled === false ? null : st.known;
  let view: GuestCartView | null = null;
  const refused: string[] = [];
  let held = false;
  const cart = useCartStore.getState();

  if (known) {
    const plan = planPush(cart.items, known, cart.guestName);
    st.known = plan.known;
    for (const clid of plan.removes) view = await guestCartRemove(phone, clid);
    for (const u of plan.upserts) {
      view = await guestCartUpsert(phone, u.line);
      // 'sent': that very line is on an order. 'hold': not taken until this phone has dropped
      // the lines that were sent (below); it stays unwritten and goes out on the next run.
      if (view.refused === 'sent') refused.push(u.id);
      else if (view.refused === 'hold') held = true;
      else st.known[u.id] = { clid: st.known[u.id].clid, sig: u.sig };
    }
    save();
  }
  view ??= await guestCartGet(phone);

  // Still the same table as when this run started?
  if (useCartStore.getState().sessionId !== phone.sessionId) return;

  const now = useCartStore.getState().items;
  const result = reconcile(now, st.known, view, refused);
  // Only the dropped lines are forgotten. A line the guest removed while this run was on the
  // wire stays known, so the next run takes it off the server.
  st.known = { ...st.known };
  for (const id of result.drop) delete st.known[id];
  save();

  if (result.drop.length > 0) {
    const gone = now.filter((i) => result.drop.includes(i.id));
    useCartStore.setState((s) => ({ items: s.items.filter((i) => !result.drop.includes(i.id)), checkoutKey: null }));
    useSharedCart.setState({
      notice: {
        kind: result.reason !== 'sent' ? 'removed' : view.hold?.kind === 'own' ? 'own_sent' : 'yours_sent',
        by: view.hold?.by ?? view.last_order?.by ?? null,
        code: view.hold?.order_code ?? (result.reason === 'sent' ? view.last_order?.order_code ?? null : null),
        dishes: gone.map((i) => i.name),
        at: Date.now(),
      },
    });
    if (result.reason === 'sent') useCartStore.getState().setLastOrderTime();
  }
  if (result.ack) view = await guestCartGet(phone, result.ack);
  useSharedCart.setState({ cart: view, stale: false });
  // The hold is lifted: what was held back is written on one more run.
  if (held) again = true;
}

/** Bring this phone and the table's cart in line. Calls made while one is running are folded into one more run. */
export function syncSharedCart(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do {
        again = false;
        await runOnce();
      } while (again);
    } catch {
      // Offline, or the table has closed: the cart page still works on its own.
      useSharedCart.setState({ stale: true });
    } finally {
      running = null;
    }
  })();
  return running;
}

export type SendResult =
  | { status: 'placed'; order: CartPlaceResult }
  | { status: 'empty'; order: CartPlaceResult }
  | { status: 'failed'; error: unknown };

let sendKey: string | null = null;

/**
 * Send the table's whole cart as one order. The key is kept until an answer arrives, so a
 * second press after a dropped connection sends nothing twice.
 */
export async function sendTableCart(): Promise<SendResult> {
  const phone = currentPhone();
  if (!phone) return { status: 'failed', error: new Error('Not at a table') };
  try {
    // What this phone has not told the server yet goes first, so it is part of the order.
    await syncSharedCart();
    sendKey ??= taggedKey(phone.clientTag);
    const order = await guestCartPlace(phone, sendKey, useCartStore.getState().guestName);
    sendKey = null;
    if (order.status === 'placed') {
      // Everything this phone had told the server went with it: out of its own cart too.
      const st = state();
      const sentIds = Object.entries(st.known).filter(([, k]) => k.sig !== null).map(([id]) => id);
      st.known = Object.fromEntries(Object.entries(st.known).filter(([, k]) => k.sig === null));
      save();
      // What "order again" offers next time (as the cart page does; a combo or a dish with options needs its sheet).
      addRecentItems(useCartStore.getState().items
        .filter((i) => sentIds.includes(i.id) && !i.combo && !i.modifiers?.length)
        .map((i) => ({ id: i.menuItemId ?? i.id, name: i.name, price: i.price, image_url: i.image_url })));
      useCartStore.setState((s) => ({ items: s.items.filter((i) => !sentIds.includes(i.id)), checkoutKey: null, unavailableIds: [] }));
      useCartStore.getState().setLastOrderTime();
    }
    useSharedCart.setState({ cart: { ...(useSharedCart.getState().cart ?? { enabled: true, hold: null }), ...order.cart, enabled: true, hold: null } as GuestCartView });
    void syncSharedCart();
    return { status: order.status, order };
  } catch (error) {
    return { status: 'failed', error };
  }
}

/** Take a line off the table's cart (anyone at the table may). The phone that added it drops it at its next sync. */
export async function removeTableLine(clientLineId: string): Promise<void> {
  const phone = currentPhone();
  if (!phone) return;
  const st = state();
  const mine = Object.entries(st.known).find(([, k]) => k.clid === clientLineId);
  if (mine) {
    // One of this phone's own: out of its own cart, and the sync takes it off the server.
    useCartStore.getState().removeItem(mine[0], 'table-cart');
    await syncSharedCart();
    return;
  }
  const view = await guestCartRemove(phone, clientLineId);
  useSharedCart.setState({ cart: view });
}

let started = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Start mirroring (once per page): after every change to the cart or the table, and every
 * `pollMs` while the page is on screen. Returns a function that stops the polling.
 */
export function startSharedCart(pollMs = 3000): () => void {
  seedCheckoutKey();
  if (!started) {
    started = true;
    useCartStore.subscribe((s, prev) => {
      seedCheckoutKey();
      if (s.items !== prev.items || s.sessionId !== prev.sessionId || s.guestName !== prev.guestName) {
        clearTimeout(timer);
        timer = setTimeout(() => { void syncSharedCart(); }, 200);
      }
    });
  }
  const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
  const tick = () => { if (visible() && currentPhone()) void syncSharedCart(); };
  tick();
  const interval = setInterval(tick, pollMs);
  const onVisible = () => { if (visible()) tick(); };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(interval);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Tests only: forget everything this module remembers (`keepStorage`: only what a reload would forget). */
export function __resetSharedCart(keepStorage = false) {
  saved = null;
  running = null;
  again = false;
  sendKey = null;
  clearTimeout(timer);
  if (!keepStorage) {
    try { globalThis.localStorage?.removeItem(SAVE_KEY); } catch { /* nothing to forget */ }
  }
  useSharedCart.setState({ cart: null, stale: false, notice: null });
}
