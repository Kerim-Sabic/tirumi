/**
 * The offline queue (docs/offline.md section 2): taps kept on the device and sent in tap order
 * when the connection is back, each exactly once.
 *
 *  - `enqueue` writes the intent, with the idempotency key made at the tap, to the store BEFORE
 *    anything is sent (write-ahead). It resolves once it is stored.
 *  - `flush` sends the owner's intents one at a time, in tap order. Before each request the intent
 *    is saved as `sending`, so a reload mid-request sends it again with the same key, and the
 *    server answers the first attempt's result.
 *  - A dropped connection stops the pass and schedules the next one (backoff); a refusal does
 *    not (the intent becomes a conflict for a person; the next intent goes on).
 *  - Only one flush runs per device at a time (the lock: Web Locks across tabs).
 *
 * The engine knows nothing about React or Supabase: senders, the store, the clock and the lock
 * are given to it, so the tests drive it with a fake server and a fake clock.
 */
import {
  backoffDelay, classifyError, conflictFor, isWaiting, MAX_SERVER_ERRORS, needsLook, ownIntents, STALE_AFTER_MS, summarize,
  type Intent, type IntentKind, type IntentScope, type QueueSummary,
} from './model';
import type { Table } from './store';

export interface SendOutcome {
  /** The server's answer. */
  result?: unknown;
  /** Something staff should read (price changed, someone else had the call): the intent stays until acknowledged. */
  notice?: string | null;
}

export interface SendContext {
  /** Save progress of a multi-step intent (the check a table was opened as), before the next step. */
  progress: (args: Record<string, unknown>) => Promise<void>;
}

export type Sender = (intent: Intent, ctx: SendContext) => Promise<SendOutcome>;

export interface EnqueueInput {
  /** The idempotency key made at the tap. */
  id: string;
  kind: IntentKind;
  args: Record<string, unknown>;
  label: string;
  scope?: IntentScope;
}

export interface QueueState extends QueueSummary {
  owner: string | null;
  /** The owner's intents in tap order (sent ones without a notice are gone). */
  items: Intent[];
  /** The last time the server answered this device (a read or a sent intent). */
  lastSyncAt: number | null;
  /** False when the browser says it is offline. */
  online: boolean;
  /** False after a request found no server (cafe Wi-Fi up, its internet down), until one gets an answer. */
  reachable: boolean;
  /** False when the queue lives in memory only (no IndexedDB): it does not survive a reload. */
  durable: boolean;
}

export interface QueueEvents {
  /** Intents the server took in the last pass (for "3 actions sent"). */
  sent?: (intents: Intent[]) => void;
}

export interface QueueOptions {
  store: Table<{ id: string } & Record<string, unknown>>;
  senders: Partial<Record<IntentKind, Sender>>;
  durable?: boolean;
  now?: () => number;
  random?: () => number;
  isOnline?: () => boolean;
  /** Runs `fn` while holding the device-wide replay lock. */
  lock?: <T>(fn: () => Promise<T>) => Promise<T>;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  events?: QueueEvents;
}

const LOCK_NAME = 'tirumi-offline-queue';

/** The Web Locks API where the browser has it: one tab sends at a time. */
export function webLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (!locks?.request) return fn();
  return locks.request(LOCK_NAME, () => fn()) as Promise<T>;
}

export class OfflineQueue {
  private readonly store: QueueOptions['store'];
  private readonly senders: QueueOptions['senders'];
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly isOnline: () => boolean;
  private readonly lock: <T>(fn: () => Promise<T>) => Promise<T>;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly events: QueueEvents;
  private durable: boolean;

  private intents = new Map<string, Intent>();
  private owner: string | null = null;
  private loaded: Promise<void> | null = null;
  private flushing: Promise<void> | null = null;
  private again = false;
  private timer: unknown = null;
  private listeners = new Set<(state: QueueState) => void>();
  private sentListeners = new Set<(intents: Intent[]) => void>();
  private lastSyncAt: number | null = null;
  private reachable = true;
  private state: QueueState;
  /** Moves on every wipe: a pass that started before a sign-out stops and writes nothing back. */
  private generation = 0;
  /** Intents this page took out: a store read that raced the delete does not bring them back. */
  private readonly removed = new Set<string>();

  constructor(opts: QueueOptions) {
    this.store = opts.store;
    this.senders = opts.senders;
    this.now = opts.now ?? Date.now;
    this.random = opts.random ?? Math.random;
    this.isOnline = opts.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
    this.lock = opts.lock ?? webLock;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.events = opts.events ?? {};
    this.durable = opts.durable ?? true;
    this.state = this.buildState();
  }

  // ------------------------------------------------------------- reading

  /** Read the stored intents (once; again after `reload`). */
  load(): Promise<void> {
    this.loaded ??= (async () => {
      const rows = (await this.store.all()) as unknown as Intent[];
      this.intents = new Map(rows.map((r) => [r.id, r]));
      this.emit();
    })();
    return this.loaded;
  }

  /** Forget what is in memory and read the store again (another tab changed it, or a test "reloads"). */
  reload(): Promise<void> {
    this.loaded = null;
    return this.load();
  }

  getState(): QueueState {
    return this.state;
  }

  /** Resolves when no pass is running (tests, and a screen that wants the outcome of its own tap). */
  async idle(): Promise<void> {
    while (this.flushing) await this.flushing;
  }

  subscribe(listener: (state: QueueState) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** Hear when intents reached the server (a screen refetches what it shows). Returns the unsubscribe. */
  onSent(listener: (intents: Intent[]) => void): () => void {
    this.sentListeners.add(listener);
    return () => { this.sentListeners.delete(listener); };
  }

  /** Who is signed in: only their intents are sent. Null: nobody (nothing is sent). */
  setOwner(owner: string | null): void {
    if (owner === this.owner) return;
    this.owner = owner;
    this.emit();
    if (owner) void this.flush();
  }

  getOwner(): string | null {
    return this.owner;
  }

  /** Whether the store survives a reload (IndexedDB) or not (memory). */
  setDurable(durable: boolean): void {
    if (durable === this.durable) return;
    this.durable = durable;
    this.emit();
  }

  /** The server answered something (a read succeeded): the time the band shows. */
  markSynced(at: number = this.now()): void {
    const was = this.reachable;
    this.reachable = true;
    if (this.lastSyncAt !== null && at <= this.lastSyncAt) { if (!was) this.emit(); return; }
    this.lastSyncAt = at;
    this.emit();
  }

  /**
   * A screen's read was answered. While the server is out of reach this proves nothing: the
   * service worker answers some reads from its cache. Then only a trusted answer (markSynced)
   * says the server is back.
   */
  noteAnswer(at: number = this.now()): void {
    if (!this.reachable) return;
    this.markSynced(at);
  }

  /** The time of the last sync as stored before a reload: says nothing about the server now. */
  restoreSyncTime(at: number): void {
    if (this.lastSyncAt !== null && at <= this.lastSyncAt) return;
    this.lastSyncAt = at;
    this.emit();
  }

  /** A request found no server: the band says so even when nothing is waiting. */
  markUnreachable(): void {
    if (!this.reachable) return;
    this.reachable = false;
    this.emit();
  }

  /** The connection changed (online/offline events). */
  connectionChanged(): void {
    this.emit();
    if (this.isOnline()) void this.flush({ force: true });
  }

  // ------------------------------------------------------------- writing

  /**
   * Keep one tap. Resolves once the intent is stored, then tries to send it straight away
   * (online, it goes at once; offline, it waits).
   */
  async enqueue(input: EnqueueInput): Promise<Intent> {
    await this.load();
    if (!this.owner) throw new Error('Nobody is signed in on this device');
    const existing = this.intents.get(input.id);
    if (existing) return existing;
    this.removed.delete(input.id);
    const seq = Math.max(this.now(), ...[...this.intents.values()].map((i) => i.seq + 1));
    const intent: Intent = {
      id: input.id, owner: this.owner, kind: input.kind, args: input.args, label: input.label, scope: input.scope ?? {},
      seq, createdAt: this.now(), status: 'queued', attempts: 0, nextAt: 0, serverErrors: 0,
      lastError: null, result: null, conflict: null, notice: null, doneAt: null,
    };
    await this.save(intent);
    void this.flush();
    return intent;
  }

  /** Send again with the same key (a failed or stale intent, or "Send now" while waiting). */
  async retry(id: string): Promise<void> {
    const intent = this.intents.get(id);
    if (!intent || intent.status === 'sending') return;
    await this.save({ ...intent, status: 'queued', nextAt: 0, serverErrors: 0, conflict: null, createdAt: intent.conflict?.code === 'stale' ? this.now() : intent.createdAt });
    void this.flush({ force: true });
  }

  /** Take an intent out: a conflict settled, a notice read, or a waiting tap taken back (an undo). */
  async dismiss(id: string): Promise<boolean> {
    const intent = this.intents.get(id);
    if (!intent) return false;
    if (intent.status === 'sending') return false;
    if (intent.status === 'conflict' || intent.status === 'failed') {
      // Kept in the device's log for support: what was refused and what was decided.
      console.info('[offline] discarded', { kind: intent.kind, label: intent.label, conflict: intent.conflict, key: intent.id });
    }
    this.removed.add(id);
    this.intents.delete(id);
    await this.store.delete(id);
    this.emit();
    return true;
  }

  /** Delete every intent on this device, of every owner (sign-out on a shared device). */
  async wipe(): Promise<void> {
    await this.load();
    this.generation += 1;
    for (const id of this.intents.keys()) this.removed.add(id);
    this.intents.clear();
    await this.store.clear();
    this.emit();
  }

  // ------------------------------------------------------------- sending

  /**
   * One pass over the owner's intents, in tap order. `force` ignores the backoff times (the
   * connection just came back, or a person asked).
   */
  flush(opts: { force?: boolean } = {}): Promise<void> {
    if (this.flushing) {
      this.again = true;
      if (opts.force) this.forceNext = true;
      return this.flushing;
    }
    this.flushing = (async () => {
      try {
        await this.load();
        await this.lock(() => this.pass(!!opts.force));
      } finally {
        this.flushing = null;
      }
      if (this.again) {
        this.again = false;
        const force = this.forceNext;
        this.forceNext = false;
        await this.flush({ force });
      }
    })();
    return this.flushing;
  }

  private forceNext = false;

  private async pass(force: boolean): Promise<void> {
    // The browser is sure there is no connection: nothing to try until it says otherwise.
    if (!this.owner || !this.isOnline()) return;
    const generation = this.generation;
    const alive = () => generation === this.generation;
    /** Nothing is written back after a sign-out started. */
    const persist = async (intent: Intent) => { if (alive()) await this.save(intent); };
    // Another tab may have sent or added intents while this one waited for the lock.
    const rows = (await this.store.all()) as unknown as Intent[];
    if (!alive()) return;
    this.intents = new Map(rows.filter((r) => !this.removed.has(r.id)).map((r) => [r.id, r]));
    const sent: Intent[] = [];
    for (const candidate of ownIntents([...this.intents.values()], this.owner)) {
      const intent = this.intents.get(candidate.id);
      if (!intent || !isWaiting(intent)) continue;
      if (!force && intent.nextAt > this.now()) {
        this.schedule(intent.nextAt - this.now());
        break;
      }
      if (this.now() - intent.createdAt > STALE_AFTER_MS) {
        const hours = Math.round((this.now() - intent.createdAt) / 3_600_000);
        await persist({ ...intent, status: 'conflict', conflict: { code: 'stale', message: `Saved ${hours} hours ago and never sent. Send it now?` } });
        continue;
      }
      const sender = this.senders[intent.kind];
      if (!sender) {
        await persist({ ...intent, status: 'failed', conflict: { code: 'failed', message: 'This version of the app cannot send it.' } });
        continue;
      }
      let current: Intent = { ...intent, status: 'sending', attempts: intent.attempts + 1 };
      await persist(current);
      try {
        const outcome = await sender(current, {
          progress: async (args) => {
            current = { ...current, args: { ...current.args, ...args } };
            await persist(current);
          },
        });
        // Signed out while it was on its way: the server has it, this device keeps nothing.
        if (!alive()) return;
        this.lastSyncAt = this.now();
        this.reachable = true;
        if (outcome.notice) {
          await persist({ ...current, status: 'done', result: outcome.result ?? null, notice: outcome.notice, doneAt: this.now(), lastError: null });
        } else {
          this.removed.add(current.id);
          this.intents.delete(current.id);
          await this.store.delete(current.id);
          this.emit();
        }
        sent.push({ ...current, result: outcome.result ?? null, notice: outcome.notice ?? null });
      } catch (error) {
        if (!alive()) return;
        const kind = classifyError(error);
        const message = error instanceof Error ? error.message : String(error);
        if (kind === 'refused') {
          this.lastSyncAt = this.now();
          await persist({ ...current, status: 'conflict', conflict: conflictFor(current, error), lastError: message });
          continue;
        }
        if (kind === 'server') {
          this.lastSyncAt = this.now();
          const serverErrors = current.serverErrors + 1;
          if (serverErrors >= MAX_SERVER_ERRORS) {
            await persist({ ...current, status: 'failed', serverErrors, lastError: message, conflict: { code: 'failed', message: `Could not be sent: ${message}` } });
            continue;
          }
          const wait = backoffDelay(serverErrors, this.random);
          await persist({ ...current, status: 'queued', serverErrors, lastError: message, nextAt: this.now() + wait });
          this.schedule(wait);
          break;
        }
        // network, busy, auth: the same key, later. Everything after it waits its turn.
        if (kind === 'network') this.reachable = false;
        const wait = backoffDelay(Math.min(current.attempts, 7), this.random);
        await persist({ ...current, status: 'queued', lastError: message, nextAt: this.now() + wait });
        this.schedule(wait);
        break;
      }
    }
    if (sent.length > 0) {
      this.emit();
      this.events.sent?.(sent);
      for (const listener of this.sentListeners) listener(sent);
    }
  }

  private schedule(ms: number): void {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = this.setTimer(() => {
      this.timer = null;
      void this.flush();
    }, Math.max(0, ms));
  }

  private async save(intent: Intent): Promise<void> {
    this.intents.set(intent.id, intent);
    await this.store.put(intent as unknown as { id: string } & Record<string, unknown>);
    this.emit();
  }

  private buildState(): QueueState {
    const items = ownIntents([...this.intents.values()], this.owner);
    return {
      owner: this.owner, items, ...summarize(items), lastSyncAt: this.lastSyncAt, online: this.isOnline(), reachable: this.reachable, durable: this.durable,
    };
  }

  private emit(): void {
    this.state = this.buildState();
    for (const listener of this.listeners) listener(this.state);
  }
}

export { needsLook };
