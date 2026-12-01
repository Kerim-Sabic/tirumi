/** Every feature's admin navigation entries, in workstream order. Pure data: no React. */
import type { NavPage } from '@/components/admin/nav/admin-nav';
import modifiers from './modifiers/nav';
import waiter from './waiter/nav';
import crm from './crm/nav';
import menuTime from './menu-time/nav';
import till from './till/nav';
import inventory from './inventory/nav';
import connectors from './connectors/nav';
import venueFeatures from './venue-features/nav';
import onboarding from './onboarding/nav';
import pickup from './pickup/nav';
import delivery from './delivery/nav';
import printSafety from './print-safety/nav';
import reports from './reports/nav';
import courses from './courses/nav';
import waitlist from './waitlist/nav';

export const FEATURE_NAV_PAGES: readonly NavPage[] = [...modifiers, ...waiter, ...crm, ...menuTime, ...till, ...inventory, ...connectors, ...venueFeatures, ...onboarding, ...pickup, ...delivery, ...printSafety, ...reports, ...courses, ...waitlist];
