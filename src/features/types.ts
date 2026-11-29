/**
 * What a phase-1 feature folder exports (docs/architecture/phase1.md 2.12).
 * App.tsx and the admin navigation read these through src/features/index.ts,
 * wired once by W0: after W0 no workstream edits App.tsx or admin-nav.ts.
 */
import type { ReactNode } from 'react';

export interface FeatureRoute {
  /** Under /admin: relative ("crm/guests"). Elsewhere: absolute ("/till"). */
  path: string;
  element: ReactNode;
}

export interface FeatureRoutes {
  /** Pages inside the admin layout, at /admin/<path>. */
  admin: FeatureRoute[];
  /** Screens of their own (the till, the waiter's order entry), at an absolute path. */
  app: FeatureRoute[];
}
