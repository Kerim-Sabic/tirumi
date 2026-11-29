import { DEMO_BUILD, HOME_VENUE } from '@/lib/home-venue';
import { VENUES } from '@/lib/venues';
import { adminEmailExample, markImage, type BrandImage } from '@/lib/brand';
import { DEMO_MARK_ON_DARK } from '@/demo/brand';

/*
 * The staff sign-in pages wear the restaurant whose site this is
 * (src/lib/home-venue.ts): on a second restaurant's own site, that one's.
 * Anyone signs in at either; what they then see is decided by their account.
 */
export const HOME = VENUES[HOME_VENUE];

export interface StaffBrand {
  /** The mark, light, on the coloured panel; null sets the restaurant's initials in a ring instead. */
  mark: BrandImage | null;
  /** The panel's colour: the band colour of the restaurant's theme (--hero-sage). */
  background: string;
  /** The example in the email field: admin@ the restaurant's own domain. */
  adminEmail: string;
}

export const STAFF_BRAND: StaffBrand = DEMO_BUILD
  // The offline demo's fictional restaurant (docs/demo-mode.md): a drawn mark and an address that is nobody's.
  ? { mark: { src: DEMO_MARK_ON_DARK, width: 480, height: 480 }, background: 'hsl(150, 16%, 24%)', adminEmail: 'owner@casademo.example' }
  : { mark: markImage(HOME, 'emblem', 'dark') ?? null, background: 'hsl(var(--hero-sage))', adminEmail: adminEmailExample(HOME.slug) };
