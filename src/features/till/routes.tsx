/** Workstream E — till core: its routes. /till for the bar's tablet (any staff), /admin/till in the admin. */
import StaffGate from '@/components/auth/StaffGate';
import { ClockProvider } from '@/lib/clock';
import type { FeatureRoutes } from '../types';
import { TillAdminPage, TillStandalone } from './TillPage';

const routes: FeatureRoutes = {
  admin: [{ path: 'till', element: <TillAdminPage /> }],
  app: [{ path: '/till', element: <StaffGate redirectTo="/waiter/login"><ClockProvider><TillStandalone /></ClockProvider></StaffGate> }],
};

export default routes;
