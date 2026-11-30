/** Fast onboarding: its admin page. Admin → Setup → Get ready to open, at /admin/get-ready. The menu import is a tab of Admin → Menu (slots.tsx). */
import { lazy, Suspense } from 'react';
import type { FeatureRoutes } from '../types';

const SetupChecklist = lazy(() => import('./SetupChecklist'));

const routes: FeatureRoutes = {
  admin: [{ path: 'get-ready', element: <Suspense fallback={null}><SetupChecklist /></Suspense> }],
  app: [],
};

export default routes;
