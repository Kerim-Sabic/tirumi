/**
 * Demo seed for phase-1 workstream F, connectors (docs/architecture/phase1.md 3F).
 *
 * Casa Demo shows Admin -> Connections with a till connection set up but
 * switched off (the demo has no dispatcher: it ignores the outbox) and the
 * manual fiscal record, which is how a venue in the Federation of BiH works.
 * No token or secret exists for the demo connection, and no fiscal flag is
 * switched on: automatic fiscal adapters stay locked everywhere.
 *
 * Called on the first seed and on every keepAlive: fixed ids, ON CONFLICT DO NOTHING.
 */
import type { SqlDb } from '../../backend/types';
import { RESTAURANT } from '../../brand';

const VENUE = RESTAURANT.dbId;
const TILL = 'a5f00000-0000-4000-8000-000000000001';
const MANUAL = 'a5f00000-0000-4000-8000-000000000002';

export async function seedConnectors(db: SqlDb, _now: Date): Promise<void> {
  await db.query(
    `INSERT INTO public.connectors(id, venue_id, kind, adapter, name, config, enabled)
     VALUES ($1::text::uuid, $3::text::uuid, 'webhook', 'webhook', 'Example cloud till (demo)',
             '{"url": "https://till.example/tirumi/events"}'::jsonb, false),
            ($2::text::uuid, $3::text::uuid, 'fiscal', 'manual', 'Certified fiscal device', '{}'::jsonb, true)
     ON CONFLICT (id) DO NOTHING`,
    [TILL, MANUAL, VENUE],
  );
}
