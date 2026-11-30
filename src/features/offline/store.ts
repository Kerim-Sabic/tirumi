/**
 * Where the offline queue and the read cache live on the device: IndexedDB database
 * `tirumi-offline` (docs/offline.md). Three stores, each a small key-value table:
 *
 *   intents  the queue: one row per tap waiting for the server (keyPath id)
 *   reads    the read cache: what each screen needs to keep working (keyPath key)
 *   meta     the offline pass and the time of the last sync (keyPath key)
 *
 * A browser without IndexedDB (an old private window) gets the same tables in memory: the
 * queue still works while the page is open, and `durable` says it does not survive a reload.
 */

export interface Table<T extends { [k: string]: unknown }> {
  get(key: string): Promise<T | undefined>;
  all(): Promise<T[]>;
  put(row: T): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

export interface OfflineDb {
  intents: Table<{ id: string } & Record<string, unknown>>;
  reads: Table<{ key: string } & Record<string, unknown>>;
  meta: Table<{ key: string } & Record<string, unknown>>;
  /** False when the tables are in memory only. */
  durable: boolean;
}

export const DB_NAME = 'tirumi-offline';
const DB_VERSION = 1;
const STORES = { intents: 'id', reads: 'key', meta: 'key' } as const;
type StoreName = keyof typeof STORES;

// ------------------------------------------------------------------ memory

export function memoryTable<T extends { [k: string]: unknown }>(keyPath: string): Table<T> {
  const rows = new Map<string, T>();
  const clone = (row: T): T => JSON.parse(JSON.stringify(row)) as T;
  return {
    get: async (key) => { const row = rows.get(key); return row ? clone(row) : undefined; },
    all: async () => [...rows.values()].map(clone),
    put: async (row) => { rows.set(String(row[keyPath]), clone(row)); },
    delete: async (key) => { rows.delete(key); },
    clear: async () => { rows.clear(); },
  };
}

export function memoryDb(): OfflineDb {
  return { intents: memoryTable('id'), reads: memoryTable('key'), meta: memoryTable('key'), durable: false };
}

// --------------------------------------------------------------- IndexedDB

const promised = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    // Another tab holds an older version open: it is asked to close (onversionchange below).
    request.onblocked = () => { /* waits for the other tab */ };
  });
}

function idbTable<T extends { [k: string]: unknown }>(db: () => Promise<IDBDatabase>, name: StoreName): Table<T> {
  /** One transaction per call; `durability: 'strict'` where the browser has it, so a write is on disk before it resolves. */
  const run = async <R>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<R>): Promise<R> => {
    const handle = await db();
    const tx = (handle.transaction as (n: string, m: IDBTransactionMode, o?: { durability: string }) => IDBTransaction)
      .call(handle, name, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
    const result = promised(fn(tx.objectStore(name)));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
    return result;
  };
  return {
    get: (key) => run('readonly', (s) => s.get(key) as IDBRequest<T | undefined>),
    all: () => run('readonly', (s) => s.getAll() as IDBRequest<T[]>),
    put: async (row) => { await run('readwrite', (s) => s.put(row)); },
    delete: async (key) => { await run('readwrite', (s) => s.delete(key)); },
    clear: async () => { await run('readwrite', (s) => s.clear()); },
  };
}

/** The database, or null when this browser has no usable IndexedDB. */
export async function openIdb(factory: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB): Promise<OfflineDb | null> {
  if (!factory) return null;
  let handle: Promise<IDBDatabase> | null = null;
  const db = () => {
    handle ??= openDatabase(factory).then((d) => {
      // A newer version of the app in another tab wants to upgrade: let it, reopen on next use.
      d.onversionchange = () => { d.close(); handle = null; };
      d.onclose = () => { handle = null; };
      return d;
    });
    return handle;
  };
  try {
    await db();
  } catch {
    return null;
  }
  return { intents: idbTable(db, 'intents'), reads: idbTable(db, 'reads'), meta: idbTable(db, 'meta'), durable: true };
}
