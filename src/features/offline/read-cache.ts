/**
 * The read cache (docs/offline.md section 4): a copy of what each staff screen needs to keep
 * working through a drop, per owner (venue and user), in IndexedDB.
 *
 * Two ways in:
 *  - React Query screens (order pad, table page, till, sold-out sheet): `persistQueries` writes
 *    every successful answer of the listed query keys, and `hydrateQueries` puts them back into
 *    the query cache when the screen opens with no answer of its own yet (a reload offline).
 *  - Screens that keep their data in state (waiter home, kitchen display): `put` / `get` a
 *    snapshot by name.
 *
 * Entries older than 12 hours are not used: a service is over by then.
 */
import { hashKey, type QueryClient, type QueryKey } from '@tanstack/react-query';
import type { Table } from './store';
import { classifyError } from './model';

export const READ_MAX_AGE_MS = 12 * 60 * 60_000;

interface Entry extends Record<string, unknown> {
  key: string;
  owner: string;
  name: string;
  queryKey: QueryKey | null;
  data: unknown;
  at: number;
}

/** Query keys whose answers are kept: the screens that must keep working offline. */
export const PERSISTED_QUERY_PREFIXES: readonly (readonly string[])[] = [
  ['waiter', 'menu'],
  ['waiter', 'quick-keys'],
  ['waiter', 'floor'],
  ['waiter', 'check'],
  ['till'],
  ['menu-time', 'guest'],
  ['menu-time', 'sold-out-board'],
  ['combos'],
];

export const isPersisted = (queryKey: QueryKey): boolean => PERSISTED_QUERY_PREFIXES.some(
  (prefix) => prefix.every((part, i) => queryKey[i] === part));

export class ReadCache {
  private owner: string | null = null;
  private readonly now: () => number;
  /** Resolves once the owner is known: answers that arrive earlier wait for it instead of being dropped. */
  private ready: Promise<void> = Promise.resolve();

  constructor(private readonly table: Table<{ key: string } & Record<string, unknown>>, now: () => number = Date.now) {
    this.now = now;
  }

  setReady(ready: Promise<void>): void {
    this.ready = ready.catch(() => undefined);
  }

  setOwner(owner: string | null): void {
    this.owner = owner;
  }

  getOwner(): string | null {
    return this.owner;
  }

  private id(name: string): string {
    return `${this.owner}|${name}`;
  }

  async put(name: string, data: unknown, queryKey: QueryKey | null = null): Promise<void> {
    if (data === undefined) return;
    const at = this.now();
    await this.ready;
    if (!this.owner) return;
    const entry: Entry = { key: this.id(name), owner: this.owner, name, queryKey, data, at };
    try {
      await this.table.put(entry);
    } catch {
      // Storage full or blocked: the screen works without its copy.
    }
  }

  async get<T>(name: string): Promise<{ data: T; at: number } | null> {
    if (!this.owner) return null;
    try {
      const row = (await this.table.get(this.id(name))) as Entry | undefined;
      if (!row || this.now() - row.at > READ_MAX_AGE_MS) return null;
      return { data: row.data as T, at: row.at };
    } catch {
      return null;
    }
  }

  /** Every query answer kept for this owner, fresh enough to use. */
  async queries(): Promise<{ queryKey: QueryKey; data: unknown; at: number }[]> {
    if (!this.owner) return [];
    try {
      const rows = (await this.table.all()) as Entry[];
      return rows
        .filter((r) => r.owner === this.owner && Array.isArray(r.queryKey) && this.now() - r.at <= READ_MAX_AGE_MS)
        .map((r) => ({ queryKey: r.queryKey as QueryKey, data: r.data, at: r.at }));
    } catch {
      return [];
    }
  }

  async wipe(): Promise<void> {
    try { await this.table.clear(); } catch { /* nothing to keep */ }
  }
}

/**
 * Keep every successful answer of a persisted query. Returns the unsubscribe.
 * `onAnswer` hears every successful query answer (the time of the last sync); `onNoServer` every
 * read that found no server.
 */
export function persistQueries(client: QueryClient, cache: ReadCache, onAnswer?: (at: number) => void, onNoServer?: () => void): () => void {
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated') return;
    if (event.action.type === 'error') {
      if (classifyError(event.action.error) === 'network') onNoServer?.();
      return;
    }
    if (event.action.type !== 'success') return;
    // setQueryData from a hydration or an optimistic patch is not an answer from the server.
    if ((event.action as { manual?: boolean }).manual) return;
    onAnswer?.(event.query.state.dataUpdatedAt || Date.now());
    if (!isPersisted(event.query.queryKey)) return;
    void cache.put(`q:${hashKey(event.query.queryKey)}`, event.query.state.data, event.query.queryKey);
  });
}

/**
 * Put kept answers back for queries that have none yet (a screen opened offline). A query that
 * already has an answer keeps it. Returns how many were put back.
 */
export async function hydrateQueries(client: QueryClient, cache: ReadCache): Promise<number> {
  let n = 0;
  for (const { queryKey, data, at } of await cache.queries()) {
    if (!isPersisted(queryKey)) continue;
    const state = client.getQueryState(queryKey);
    if (state?.data !== undefined && state.dataUpdatedAt >= at) continue;
    if (state?.data !== undefined) continue;
    client.setQueryData(queryKey, data, { updatedAt: at });
    n += 1;
  }
  return n;
}
