/**
 * The walk-in waitlist: its routes. Guests: /waitlist (join from the door QR) and
 * /waitlist/:token (their place, live). Staff: /waiter/waitlist (the host's list, a staff path
 * already because it sits under /waiter). Admin: /admin/waitlist.
 */
import { lazy, Suspense, type ReactNode } from 'react';
import StaffGate from '@/components/auth/StaffGate';
import { ClockProvider } from '@/lib/clock';
import type { FeatureRoutes } from '../types';

const WaitlistJoinPage = lazy(() => import('./WaitlistJoinPage'));
const WaitlistStatusPage = lazy(() => import('./WaitlistStatusPage'));
const WaitlistPanelPage = lazy(() => import('./WaitlistPanelPage'));
const WaitlistAdminPage = lazy(() => import('./WaitlistAdminPage'));

const page = (node: ReactNode) => <Suspense fallback={null}>{node}</Suspense>;

const routes: FeatureRoutes = {
  admin: [{ path: 'waitlist', element: page(<WaitlistAdminPage />) }],
  app: [
    { path: '/waitlist', element: page(<WaitlistJoinPage />) },
    { path: '/waitlist/:token', element: page(<WaitlistStatusPage />) },
    { path: '/waiter/waitlist', element: <StaffGate redirectTo="/waiter/login"><ClockProvider>{page(<WaitlistPanelPage />)}</ClockProvider></StaffGate> },
  ],
};

export default routes;
