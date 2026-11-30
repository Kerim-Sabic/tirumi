/** Workstream D — dayparts, daily menu, stock-based 86ing: its admin pages (Admin → Menu). */
import { lazy, Suspense, type ReactNode } from 'react';
import type { FeatureRoutes } from '../types';

const DaypartsPage = lazy(() => import('./DaypartsPage'));
const DailyMenuPage = lazy(() => import('./DailyMenuPage'));
const StockPage = lazy(() => import('./StockPage'));

/** The admin shows its own loading state around the page; nothing extra while the code arrives. */
const page = (node: ReactNode) => <Suspense fallback={null}>{node}</Suspense>;

const routes: FeatureRoutes = {
  admin: [
    { path: 'menu-times', element: page(<DaypartsPage />) },
    { path: 'daily-menu', element: page(<DailyMenuPage />) },
    { path: 'stock', element: page(<StockPage />) },
  ],
  app: [],
};

export default routes;
