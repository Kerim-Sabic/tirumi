/** Workstream F — open POS API, fiscal adapters, venue agent: its routes. Admin -> Connections at /admin/connections. */
import type { FeatureRoutes } from '../types';
import ConnectionsPage from './ConnectionsPage';

const routes: FeatureRoutes = { admin: [{ path: 'connections', element: <ConnectionsPage /> }], app: [] };

export default routes;
