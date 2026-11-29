/**
 * Storage for the report cache and the rate-limit counters: Netlify Blobs in
 * production, an in-memory map when Blobs is not available (local runner, tests).
 *
 * Privacy: keys are SHA-256 hashes. Visitor IPs are hashed with the UTC day (and
 * GRADER_SALT if set), so a key cannot be linked to an IP or across days. Stored
 * values are counters and reports about public websites; nothing about the visitor.
 */
import { createHash } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export interface KV {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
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
