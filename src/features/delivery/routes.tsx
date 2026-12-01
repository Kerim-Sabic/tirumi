/**
 * Delivery orders (i6/delivery): its routes. Staff: /waiter/delivery (the counter list). Admin: /admin/delivery.
 * There is no guest screen: a delivery order comes from a platform or the phone, never from a guest's own phone.
 */
import { lazy, Suspense, type ReactNode } from 'react';
import StaffGate from '@/components/auth/StaffGate';
import { ClockProvider } from '@/lib/clock';
import type { FeatureRoutes } from '../types';

const DeliveryCounterPage = lazy(() => import('./DeliveryCounterPage'));
const DeliveryAdminPage = lazy(() => import('./DeliveryAdminPage'));

const page = (node: ReactNode) => <Suspense fallback={null}>{node}</Suspense>;

const routes: FeatureRoutes = {
  admin: [{ path: 'delivery', element: page(<DeliveryAdminPage />) }],
  app: [
    { path: '/waiter/delivery', element: <StaffGate redirectTo="/waiter/login"><ClockProvider>{page(<DeliveryCounterPage />)}</ClockProvider></StaffGate> },
  ],
};

export default routes;
