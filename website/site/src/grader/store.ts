/**
 * Storage for the report cache and the rate-limit counters: Netlify Blobs in
 * production, an in-memory map when Blobs is not available (local runner, tests).
 *
 * Privacy: keys are SHA-256 hashes. Visitor IPs are hashed with the UTC day and
 * a random salt kept for that day only (plus GRADER_SALT if set), so a key cannot
 * be turned back into an IP or linked across days. Stored values are counters and
 * reports about public websites (the checked address and its grades, no page
 * content); nothing about the visitor. service.ts deletes counters and salts after
 * 2 days and reports after 30 (the website's privacy notice says so).
 */
import { createHash, randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export interface KV {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  /** Every key that starts with `prefix`. */
  list(prefix: string): Promise<string[]>;
  delete(key: string): Promise<void>;
}

export class MemoryKV implements KV {
  private map = new Map<string, string>();
  async get<T>(key: string): Promise<T | null> {
    const v = this.map.get(key);
    return v === undefined ? null : (JSON.parse(v) as T);
  }
  async set(key: string, value: unknown): Promise<void> {
    this.map.set(key, JSON.stringify(value));
  }
  async list(prefix: string): Promise<string[]> {
    return [...this.map.keys()].filter((k) => k.startsWith(prefix));
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
}

class BlobsKV implements KV {
  private store: ReturnType<typeof getStore>;
  constructor(store: ReturnType<typeof getStore>) {
    this.store = store;
  }
  async get<T>(key: string): Promise<T | null> {
    return ((await this.store.get(key, { type: 'json' })) as T | null) ?? null;
  }
  async set(key: string, value: unknown): Promise<void> {
    await this.store.setJSON(key, value);
  }
  async list(prefix: string): Promise<string[]> {
    const { blobs } = await this.store.list({ prefix });
    return blobs.map((b) => b.key);
  }
  async delete(key: string): Promise<void> {
    await this.store.delete(key);
  }
}

let fallback: MemoryKV | null = null;

/** Netlify Blobs store "website-check" (strong consistency for the counters), else memory. */
export function createStore(): KV {
  try {
    return new BlobsKV(getStore({ name: 'website-check', consistency: 'strong' }));
  } catch {
    fallback ??= new MemoryKV();
    return fallback;
  }
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export const utcDay = (now: Date) => now.toISOString().slice(0, 10);

/** The visitor key: salted with the UTC day so it changes every day and never stores the IP. */
export function ipKey(ip: string, now: Date, salt = ''): string {
  return sha256(`${salt}|${utcDay(now)}|${ip}`);
}

/** A random salt for one UTC day, made on first use (an IPv4 hash without one can be reversed by trying every address). */
export async function daySalt(store: KV, now: Date): Promise<string> {
  const key = `salt/${utcDay(now)}`;
  const have = await store.get<{ s: string }>(key).catch(() => null);
  if (have?.s) return have.s;
  const s = randomBytes(32).toString('hex');
  await store.set(key, { s }).catch(() => undefined);
  return s;
}
