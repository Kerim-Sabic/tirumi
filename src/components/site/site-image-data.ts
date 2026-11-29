import pack from '../../../restaurants/active/pack';
import photos from '../../../restaurants/active/site-photos';
import { classicOf } from '../../lib/site-copy';
import type { SitePhotoFile } from '../../../restaurants/types-site';

/**
 * The website's photographs, as built by scripts/site-images.mjs: each
 * venue's are its pack's (restaurants/<id>/site-photos.ts), served from its
 * 'classic' website's `photoBase` ("/site/<name>-<width>.webp"). Without a
 * venue, the pack's default venue's.
 */
export type SiteImageName = string;

export type SiteImageEntry = SitePhotoFile;

/** A venue's 'classic' photographs and where they are served. */
function photosOf(venueSlug?: string): { base: string; files: Record<string, SitePhotoFile> } {
  return { base: classicOf(venueSlug).photoBase, files: venuePhotos(venueSlug) };
}

/** A venue's photographs as built, by name; {} for a venue with none. */
export function venuePhotos(venueSlug: string = pack.defaultVenue): Record<string, SitePhotoFile> {
  return (photos as Record<string, Record<string, SitePhotoFile> | undefined>)[venueSlug] ?? {};
}

/** Whether the venue has this photograph at all. */
export function hasSiteImage(name: SiteImageName | undefined, venueSlug?: string): name is SiteImageName {
  return !!name && !!photosOf(venueSlug).files[name];
}

export function siteImage(name: SiteImageName, venueSlug?: string): SiteImageEntry {
  return photosOf(venueSlug).files[name];
}

/** `/site/hero-wide-960.webp 960w, …` */
export function siteSrcSet(name: SiteImageName, venueSlug?: string): string {
  const { base, files } = photosOf(venueSlug);
  return files[name].widths.map((w) => `${base}/${name}-${w}.webp ${w}w`).join(', ');
}

/** The smallest file at least `at` pixels wide (the largest when none is). */
export function siteSrc(name: SiteImageName, at?: number, venueSlug?: string): string {
  const { base, files } = photosOf(venueSlug);
  const { widths } = files[name];
  const w = at ? widths.find((x) => x >= at) ?? widths[widths.length - 1] : widths[widths.length - 1];
  return `${base}/${name}-${w}.webp`;
}
