/** Inventory: its admin page (Admin → Menu → Inventory, /admin/inventory). */
import { lazy, Suspense } from 'react';
import type { FeatureRoutes } from '../types';

const InventoryPage = lazy(() => import('./InventoryPage'));

const routes: FeatureRoutes = {
  // The admin shows its own loading state around the page; nothing extra while the code arrives.
  admin: [{ path: 'inventory', element: <Suspense fallback={null}><InventoryPage /></Suspense> }],
  app: [],
};

export default routes;
