/**
 * Workstream B — waiter ordering, shared check, shared cart, another round: its routes.
 * /waiter/table/:checkId is a table's check on the waiter's phone, …/order its order pad.
 * Both load on first use: a guest's phone never downloads them.
 */
import { lazy, Suspense } from 'react';
import StaffGate from '@/components/auth/StaffGate';
import { ClockProvider } from '@/lib/clock';
import type { FeatureRoutes } from '../types';

const OrderPad = lazy(() => import('./OrderPad'));
const TableCheckPage = lazy(() => import('./TableCheckPage'));

const staff = (page: JSX.Element) => (
  <StaffGate redirectTo="/waiter/login"><ClockProvider><Suspense fallback={null}>{page}</Suspense></ClockProvider></StaffGate>
);

const routes: FeatureRoutes = {
  admin: [],
  app: [
    { path: '/waiter/table/:checkId', element: staff(<TableCheckPage />) },
    { path: '/waiter/table/:checkId/order', element: staff(<OrderPad />) },
  ],
};

export default routes;
