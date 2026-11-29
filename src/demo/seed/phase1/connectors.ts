/**
 * Demo seed for phase-1 workstream "connectors" (docs/architecture/phase1.md 2.12).
 * Owned by that workstream: add Casa Demo's rows for the feature here.
 * Called by seedPhase1() (triggers on: wrap rows in asRestore() from ../util
 * if they must skip them) on the first seed and on every keepAlive, so it must
 * be idempotent (insert … ON CONFLICT DO NOTHING). Never switch a locked flag
 * (fiscal.*, card_tips) on here.
 */
import type { SqlDb } from '../../backend/types';

export async function seedConnectors(_db: SqlDb, _now: Date): Promise<void> {
  // Nothing yet.
}
