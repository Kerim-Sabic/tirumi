/** Detailed reports (i3/reports): its admin page (Admin → Reports → Detailed reports, /admin/detailed-reports). */
import { lazy, Suspense } from 'react';
import type { FeatureRoutes } from '../types';

const ReportsPage = lazy(() => import('./ReportsPage'));

const routes: FeatureRoutes = {
  // The admin shows its own loading state around the page; nothing extra while the code arrives.
  admin: [{ path: 'detailed-reports', element: <Suspense fallback={null}><ReportsPage /></Suspense> }],
  app: [],
};

export default routes;
