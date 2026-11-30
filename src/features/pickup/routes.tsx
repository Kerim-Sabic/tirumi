/**
 * Take-away and pickup (i3/pickup): its routes. Guests: /pickup (menu),
 * /pickup/checkout, /pickup/order/:token (status). Staff: /waiter/pickup (the
 * counter list). Admin: /admin/pickup.
 */
import { lazy, Suspense, type ReactNode } from 'react';
import StaffGate from '@/components/auth/StaffGate';
import { ClockProvider } from '@/lib/clock';
import type { FeatureRoutes } from '../types';

const PickupMenuPage = lazy(() => import('./PickupMenuPage'));
const PickupCheckoutPage = lazy(() => import('./PickupCheckoutPage'));
const PickupStatusPage = lazy(() => import('./PickupStatusPage'));
const PickupCounterPage = lazy(() => import('./PickupCounterPage'));
const PickupAdminPage = lazy(() => import('./PickupAdminPage'));

const page = (node: ReactNode) => <Suspense fallback={null}>{node}</Suspense>;

const routes: FeatureRoutes = {
  admin: [{ path: 'pickup', element: page(<PickupAdminPage />) }],
  app: [
    { path: '/pickup', element: page(<PickupMenuPage />) },
    { path: '/pickup/checkout', element: page(<PickupCheckoutPage />) },
    { path: '/pickup/order/:token', element: page(<PickupStatusPage />) },
    { path: '/waiter/pickup', element: <StaffGate redirectTo="/waiter/login"><ClockProvider>{page(<PickupCounterPage />)}</ClockProvider></StaffGate> },
  ],
};

export default routes;
