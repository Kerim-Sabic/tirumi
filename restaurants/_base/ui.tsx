/**
 * The screens a pack has when it brings none of its own (a pack's ui.tsx
 * replaces this file whole): every venue gets the website of its look
 * (restaurants/types.ts, VenueLook), 'classic' or 'ristorante', filled with
 * its pack's site part (restaurants/<id>/site.ts, or the defaults written
 * from its facts in restaurants/_base/site.ts).
 *
 * Neither website is part of the offline demo build (docs/demo-mode.md): the
 * literal is replaced when the app is built, so the demo leaves both out.
 */
import { lazy } from 'react';
import pack from '../active/pack';
import type { PackUi, SitePage, SitePageProps } from '../types-ui';

const notInDemo = () => Promise.reject(new Error('Not part of the demo'));

/** A venue's website: its look's template, told which venue it is. */
function siteFor(slug: string, look: 'classic' | 'ristorante' = 'classic'): SitePage {
  if (look === 'ristorante') {
    return lazy(() => (__TABLEFLOW_DEMO_BUILD__ ? notInDemo() : import('../../src/pages/ristorante/RistoranteHome')
      .then(({ default: Page }) => ({ default: (props: SitePageProps) => <Page venueSlug={slug} {...props} /> }))));
  }
  return lazy(() => (__TABLEFLOW_DEMO_BUILD__ ? notInDemo() : import('../../src/pages/site/SiteHome')
    .then(({ default: Page }) => ({ default: (props: SitePageProps) => <Page venueSlug={slug} {...props} /> }))));
}

export default {
  sitePages: Object.fromEntries(Object.values(pack.venues).map((venue) => [venue.slug, siteFor(venue.slug, venue.look)])),
} satisfies PackUi;
