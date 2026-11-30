/** Workstream C — guest CRM: its routes. /guest/me is the guest's own page (see, correct, export, delete, withdraw). */
import type { FeatureRoutes } from '../types';
import GuestPage from './guest/GuestPage';

const routes: FeatureRoutes = {
  admin: [],
  app: [{ path: '/guest/me', element: <GuestPage /> }],
};

export default routes;
