/** Feature switches: its admin page (Admin → Setup → Features). */
import { lazy, Suspense } from 'react';
import type { FeatureRoutes } from '../types';

const FeaturesPage = lazy(() => import('./FeaturesPage'));

const routes: FeatureRoutes = {
  // The admin shows its own loading state around the page; nothing extra while the code arrives.
  admin: [{ path: 'features', element: <Suspense fallback={null}><FeaturesPage /></Suspense> }],
  app: [],
};

export default routes;
