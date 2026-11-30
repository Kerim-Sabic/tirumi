/** Workstream C — guest CRM: its routes. /admin/crm is the owner's Guests page; /guest/me is the guest's own page (see, correct, export, delete, withdraw). */
import type { FeatureRoutes } from '../types';
import { CrmAdminPage } from './admin';
import GuestPage from './guest/GuestPage';

const routes: FeatureRoutes = {
  admin: [{ path: 'crm', element: <CrmAdminPage /> }],
  app: [{ path: '/guest/me', element: <GuestPage /> }],
};

export default routes;
