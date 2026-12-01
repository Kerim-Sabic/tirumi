/** Every feature's routes, in workstream order (App.tsx renders them). */
import type { FeatureRoute } from './types';
import modifiers from './modifiers/routes';
import waiter from './waiter/routes';
import crm from './crm/routes';
import menuTime from './menu-time/routes';
import till from './till/routes';
import inventory from './inventory/routes';
import connectors from './connectors/routes';
import venueFeatures from './venue-features/routes';
import onboarding from './onboarding/routes';
import pickup from './pickup/routes';
import delivery from './delivery/routes';
import printSafety from './print-safety/routes';
import reports from './reports/routes';
import courses from './courses/routes';
import waitlist from './waitlist/routes';

const all = [modifiers, waiter, crm, menuTime, till, inventory, connectors, venueFeatures, onboarding, pickup, delivery, printSafety, reports, courses, waitlist];

export const FEATURE_ADMIN_ROUTES: readonly FeatureRoute[] = all.flatMap((r) => r.admin);
export const FEATURE_APP_ROUTES: readonly FeatureRoute[] = all.flatMap((r) => r.app);
