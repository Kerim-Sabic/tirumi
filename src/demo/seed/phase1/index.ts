/**
 * The phase-1 workstreams' demo seeds, in merge order (docs/architecture/phase1.md 4.4).
 * Each file is its workstream's; this list is W0's and does not change.
 */
import type { SqlDb } from '../../backend/types';
import { seedModifiers } from './modifiers';
import { seedMenuTime } from './menu-time';
import { seedTill } from './till';
import { seedWaiter } from './waiter';
import { seedCrm } from './crm';
import { seedConnectors } from './connectors';
import { seedInventory } from './inventory';
import { seedPickup } from './pickup';
import { seedFloor } from './floor';
import { seedDelivery } from './delivery';
import { seedCourses } from './courses';
import { seedWaitlist } from './waitlist';

export async function seedPhase1(db: SqlDb, now: Date): Promise<void> {
  for (const seed of [seedModifiers, seedMenuTime, seedTill, seedWaiter, seedCrm, seedConnectors, seedInventory, seedPickup, seedFloor, seedDelivery, seedCourses, seedWaitlist]) {
    await seed(db, now);
  }
}
