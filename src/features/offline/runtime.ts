/**
 * The device's offline runtime (docs/offline.md): one queue and one read cache per page,
 * owned by whoever is signed in, sent when the connection is back, wiped at sign-out.
 *
 * Started by the first staff screen that uses it (the band, `runOrQueue`): no App.tsx wiring.
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { shownVenueSlug } from '@/lib/current-venue';
import { classifyError, isWaiting, touches, type Intent } from './model';
import { OfflineQueue, type EnqueueInput, type QueueState, type Sender } from './queue';
import { hydrateQueries, persistQueries, ReadCache } from './read-cache';
import { SENDERS } from './senders';
import { memoryDb, openIdb, type OfflineDb, type Table } from './store';
import { sentText } from './strings';

export const PASS_MAX_AGE_MS = 12 * 60 * 60_000;

export interface OfflineRuntime {
  queue: OfflineQueue;
  reads: ReadCache;
  meta: Table<{ key: string } & Record<string, unknown>>;
  /** Resolves once the stored queue is read and the owner is known (or known to be nobody). */
  ready: Promise<void>;
  /** Sign-out: delete the queue, the read cache and the offline pass of this device. */
  wipe: () => Promise<void>;
  /** Stop listening to the browser (tests). */
  dispose: () => void;
}

/** A table whose rows live wherever `db` resolves to (IndexedDB, or memory without it). */
function deferred(db: Promise<OfflineDb>, pick: (db: OfflineDb) => Table<{ key: string } & Record<string, unknown>> | Table<{ id: string } & Record<string, unknown>>): Table<never> {
  const t = () => db.then(pick) as Promise<Table<Record<string, unknown> & { key: string }>>;
  return {
    get: async (key) => (await t()).get(key) as never,
    all: async () => (await t()).all() as never,
    put: async (row) => (await t()).put(row as never),
    delete: async (key) => (await t()).delete(key),
    clear: async () => (await t()).clear(),
  };
}

/**
 * Whose queue and copies these are: the restaurant and the user. The restaurant as the database
 * answers it (shownVenueSlug), so the key is the same before and after the staff screen has
 * remembered which restaurant it is at.
 */
export const ownerFor = (userId: string) => `${shownVenueSlug()}|${userId}`;

export interface RuntimeOptions {
  db?: Promise<OfflineDb>;
  senders?: Partial<Record<Intent['kind'], Sender>>;
  /** Wire supabase auth (who owns the queue, sign-out) and the browser's events (off in tests). */
  wire?: boolean;
  /** Wire only the browser's online/offline events (component tests). */
  wireEvents?: boolean;
}

export function createOfflineRuntime(opts: RuntimeOptions = {}): OfflineRuntime {
  const db = opts.db ?? openIdb().then((d) => d ?? memoryDb());
  const meta = deferred(db, (d) => d.meta) as unknown as OfflineRuntime['meta'];
  const reads = new ReadCache(deferred(db, (d) => d.reads) as unknown as Table<{ key: string } & Record<string, unknown>>);
  const queue = new OfflineQueue({
    store: deferred(db, (d) => d.intents) as unknown as Table<{ id: string } & Record<string, unknown>>,
    senders: opts.senders ?? SENDERS,
    events: {
      sent: (intents) => {
        if (!opts.wire) return;
        const left = queue.getState().waiting;
        if (left === 0) toast.success(sentText(intents.length));
      },
    },
  });
  void db.then((d) => queue.setDurable(d.durable));

  let lastSaved = 0;
  queue.subscribe((state) => {
    // The last sync survives a reload: the band says how old the screen is even after one.
    if (state.lastSyncAt && state.lastSyncAt - lastSaved > 10_000) {
      lastSaved = state.lastSyncAt;
      void meta.put({ key: 'sync', at: state.lastSyncAt }).catch(() => undefined);
    }
  });

  const setUser = (userId: string | null) => {
    const owner = userId ? ownerFor(userId) : null;
    reads.setOwner(owner);
    queue.setOwner(owner);
  };

  const wipe = async () => {
    setUser(null);
    await Promise.all([queue.wipe(), reads.wipe(), meta.clear().catch(() => undefined)]);
  };

  const ready = (async () => {
    await queue.load();
    const sync = (await meta.get('sync').catch(() => undefined)) as { at?: number } | undefined;
    if (sync?.at) queue.restoreSyncTime(sync.at);
    if (!opts.wire) return;
    const auth = (supabase as { auth?: typeof supabase.auth }).auth;
    const { data } = await (auth?.getSession?.() ?? Promise.resolve({ data: { session: null } }))
      .catch(() => ({ data: { session: null } })) as { data: { session: { user: { id: string } } | null } };
    let userId = data.session?.user.id ?? null;
    // Signed in before the drop, the sign-in could not be refreshed offline: the pass says who.
    if (!userId) userId = (await staffPassOf(meta))?.userId ?? null;
    setUser(userId);
  })();

  const auth = (supabase as { auth?: typeof supabase.auth }).auth;
  reads.setReady(ready);

  if (opts.wire && typeof window !== 'undefined') {
    auth?.onAuthStateChange?.((event, session) => {
      if (event === 'SIGNED_OUT') { void wipe(); return; }
      if (session?.user?.id) {
        setUser(session.user.id);
        // A refreshed sign-in after the drop: what waited for it goes now.
        if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') void queue.flush({ force: true });
      }
    });
  }
  const cleanups: (() => void)[] = [];
  if (opts.wire && typeof window !== 'undefined') {
    // The server out of reach: ask it now and then whether it is back (any answer will do), so the
    // band goes even when nothing is waiting and the screen's reads come from a cache.
    let probe: ReturnType<typeof setInterval> | null = null;
    const ask = async () => {
      if (navigator.onLine === false) return;
      const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
      if (!base) return;
      try {
        await fetch(`${base.replace(/\/$/, '')}/auth/v1/health`, {
          cache: 'no-store', headers: { apikey: (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? '' },
        });
        queue.markSynced();
      } catch { /* still out of reach */ }
    };
    const off = queue.subscribe((state) => {
      if (!state.reachable && !probe) probe = setInterval(() => { void ask(); }, 10_000);
      if (state.reachable && probe) { clearInterval(probe); probe = null; }
    });
    cleanups.push(() => { off(); if (probe) clearInterval(probe); });
  }
  if ((opts.wire || opts.wireEvents) && typeof window !== 'undefined') {
    const changed = () => queue.connectionChanged();
    const visible = () => { if (document.visibilityState === 'visible') void queue.flush({ force: true }); };
    window.addEventListener('online', changed);
    window.addEventListener('offline', changed);
    document.addEventListener('visibilitychange', visible);
    // Timers sleep in a background tab: look again now and then.
    const tick = setInterval(() => { if (queue.getState().waiting > 0) void queue.flush(); }, 30_000);
    cleanups.push(() => {
      window.removeEventListener('online', changed);
      window.removeEventListener('offline', changed);
      document.removeEventListener('visibilitychange', visible);
      clearInterval(tick);
    });
  }

  return { queue, reads, meta, ready, wipe, dispose: () => { for (const c of cleanups.splice(0)) c(); } };
}

let current: OfflineRuntime | null = null;

/** The page's runtime, started on first use. */
export function offlineRuntime(): OfflineRuntime {
  current ??= createOfflineRuntime({ wire: true });
  return current;
}

/** Tests put their own runtime in (memory tables, fake senders). */
export function setOfflineRuntime(rt: OfflineRuntime | null): void {
  current = rt;
}

// ------------------------------------------------------------- offline pass (StaffGate)

export interface StaffPass { userId: string; at: number; roles: string[] }

async function staffPassOf(meta: OfflineRuntime['meta']): Promise<StaffPass | null> {
  const row = (await meta.get('pass').catch(() => undefined)) as Partial<StaffPass> | undefined;
  if (!row?.userId || !row.at || Date.now() - row.at > PASS_MAX_AGE_MS) return null;
  return { userId: row.userId, at: row.at, roles: Array.isArray(row.roles) ? row.roles : [] };
}

/** The server said this account has these roles: remember it on this device for an outage. */
export async function rememberStaffPass(userId: string, roles: string[]): Promise<void> {
  await offlineRuntime().meta.put({ key: 'pass', userId, roles, at: Date.now() }).catch(() => undefined);
}

/** Who this device let in last, with which roles, if that was less than 12 hours ago. */
export function staffPass(): Promise<StaffPass | null> {
  return staffPassOf(offlineRuntime().meta);
}

// ------------------------------------------------------------- for the screens

/** True when the browser says there is a connection. */
const onlineNow = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/** The error is a dropped connection (or the like): the same key may be sent again later. */
export const isRetryable = (error: unknown) => {
  const kind = classifyError(error);
  return kind === 'network' || kind === 'busy' || kind === 'auth' || kind === 'server';
};

export type RunOrQueue<T> = { queued: false; result: T } | { queued: true; intent: Intent };

/**
 * Do it now if the device is online and nothing is waiting before it; otherwise, or when the
 * connection drops on the way, keep it in the queue with the SAME key (the request may have
 * reached the server: the replay then returns the first answer). A refusal is thrown as usual.
 * `onQueue` runs just before it is kept, so the screen can show what the kept tap will do (a ticket
 * changing column) in the same moment as its "waiting" mark.
 */
export async function runOrQueue<T>(input: EnqueueInput, direct: () => Promise<T>, opts: { onQueue?: () => void } = {}): Promise<RunOrQueue<T>> {
  const rt = offlineRuntime();
  await rt.ready;
  if (onlineNow() && rt.queue.getState().waiting === 0) {
    try {
      return { queued: false, result: await direct() };
    } catch (error) {
      if (!isRetryable(error)) throw error;
    }
  }
  opts.onQueue?.();
  const intent = await rt.queue.enqueue(input);
  return { queued: true, intent };
}

/** Keep it in the queue (it is sent at once when online). */
export async function queueAction(input: EnqueueInput): Promise<Intent> {
  const rt = offlineRuntime();
  await rt.ready;
  return rt.queue.enqueue(input);
}

export function useOfflineQueue(): QueueState {
  const rt = offlineRuntime();
  return useSyncExternalStore(
    (onChange) => rt.queue.subscribe(onChange),
    () => rt.queue.getState(),
    () => rt.queue.getState(),
  );
}

/** This device's waiting intents about a check, an order, a line, a dish or a call. */
export function useWaitingFor(what: Parameters<typeof touches>[1] | null): Intent[] {
  const { items } = useOfflineQueue();
  const key = what ? JSON.stringify(what) : '';
  return useMemo(() => (what ? items.filter((i) => isWaiting(i) && touches(i, what)) : []),
    // `what` is compared by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, key]);
}

const warmed = new Set<string>();

/**
 * Load the code of the screens this device moves to (the pad and the table page from the waiter's
 * home or the till) while the connection is there, so moving between them works during a drop
 * even where no service worker holds the app (docs/offline.md section 5).
 */
export function warmStaffScreens(device: 'phone' | 'tablet' | 'till'): void {
  if (typeof window === 'undefined' || navigator.onLine === false || device === 'tablet') return;
  const load: Record<string, () => Promise<unknown>> = {
    pad: () => import('@/features/waiter/OrderPad'),
    table: () => import('@/features/waiter/TableCheckPage'),
    ...(device === 'phone' ? { home: () => import('@/pages/WaiterDashboard') } : {}),
  };
  // Soon after the screen is up, not "some time": the drop may come in the next minute.
  const idle = (window as { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  const later = (fn: () => void) => (idle ? idle(fn, { timeout: 800 }) : setTimeout(fn, 300));
  later(() => {
    for (const [name, run] of Object.entries(load)) {
      if (warmed.has(name)) continue;
      warmed.add(name);
      void run().catch(() => { warmed.delete(name); });
    }
  });
}

const installed = new WeakSet<QueryClient>();

/**
 * Keep this screen's query answers for an outage, and put the kept ones back when the screen
 * opens without them. Once per query client; mounted by the band.
 */
export function useOfflineReads(): void {
  const client = useQueryClient();
  useEffect(() => {
    if (installed.has(client)) return;
    installed.add(client);
    const rt = offlineRuntime();
    let unsubscribe: (() => void) | null = null;
    // What the queue sent changed the server: every screen on show asks again.
    const offSent = rt.queue.onSent(() => { void client.invalidateQueries(); });
    // Recording starts now (answers wait for the owner); the kept ones come back once it is known.
    unsubscribe = persistQueries(client, rt.reads, (at) => rt.queue.noteAnswer(at), () => rt.queue.markUnreachable());
    void rt.ready.then(() => hydrateQueries(client, rt.reads));
    return () => {
      // The client lives as long as the app; a remount does not install twice.
      unsubscribe?.();
      offSent();
      installed.delete(client);
    };
  }, [client]);
}

/** Run `fn` whenever this device's queue has sent something (screens that keep their data in state). */
export function useOnSent(fn: () => void): void {
  useEffect(() => offlineRuntime().queue.onSent(() => fn()), [fn]);
}

/** Sign out on this device: the queue, the read cache and the pass go with the session. */
export async function signOutDevice(): Promise<void> {
  await offlineRuntime().wipe();
  await supabase.auth.signOut();
}
