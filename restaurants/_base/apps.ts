/**
 * The Android staff apps a pack starts with: none. Without them a pack has
 * no download pages and no rules for them, and every screen behaves as in a
 * browser (src/lib/waiter-app.ts). A pack that has apps lists them in its
 * own apps.ts (restaurants/types-hosting.ts and android/README.md say how).
 */
import type { PackApps } from '../types-hosting';

export default { staffApps: [] } satisfies PackApps;
