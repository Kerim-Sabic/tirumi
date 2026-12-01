/** Courses, hold and fire (i7/courses): its route. Admin: /admin/courses. */
import { lazy, Suspense } from 'react';
import type { FeatureRoutes } from '../types';

const AdminCoursesPage = lazy(() => import('./AdminCoursesPage'));

const routes: FeatureRoutes = {
  admin: [{ path: 'courses', element: <Suspense fallback={null}><AdminCoursesPage /></Suspense> }],
  app: [],
};

export default routes;
