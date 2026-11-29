/**
 * The parts of a pack that are screens rather than facts (restaurants/<id>/ui.tsx).
 *
 * Kept apart from restaurants/types.ts, which the build's scripts read where
 * there is no React: nothing a script imports may import this.
 */
import type { ComponentType, LazyExoticComponent } from 'react';

export interface SitePageProps {
  /** The language the page's address names (/bs, /ar); none on the English address. */
  locale?: 'en' | 'bs' | 'ar';
}

/** A venue's website: lazy, so a guest who scans a table code never downloads it. */
export type SitePage = LazyExoticComponent<ComponentType<SitePageProps>>;

export interface PackUi {
  /**
   * Each venue's website, by slug: the page at "/" on its own site, and at
   * /<slug>/ on the pack's main site until its own is up. A venue without
   * one has no website, and "/" opens its menu.
   */
  sitePages: Record<string, SitePage>;
}
