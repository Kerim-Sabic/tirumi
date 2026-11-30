/** Print safety: its admin page (Admin → Setup → Print safety). */
import { lazy, Suspense } from 'react';
import type { FeatureRoutes } from '../types';

const PrintSafetyPage = lazy(() => import('./PrintSafetyPage'));

const routes: FeatureRoutes = {
  admin: [{ path: 'print-safety', element: <Suspense fallback={null}><PrintSafetyPage /></Suspense> }],
  app: [],
};

export default routes;
