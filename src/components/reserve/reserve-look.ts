import { siteImage, siteSrc, siteSrcSet, type SiteImageName } from '@/components/site/site-image-data';
import roomImages from '@/components/ristorante/room-images.json';
import { brandFor } from '@/lib/brand';
import { markImage } from '@/lib/brand';
import { VENUES } from '@/lib/venues';
import type { ReservePhotoRef } from '../../../restaurants/types-look';

/**
 * What the booking pages (/reserve/, /reservation/<id>) look like for each
 * restaurant: its photographs and its wordmark, from its pack
 * (restaurants/<id>/brand.ts, `reserve` and `marks`). The colours, the serif
 * and the corners come from the restaurant's theme, as on its menu. A
 * restaurant without photographs gets a soft wash of its own colours; one
 * without a wordmark, its name set in its serif.
 */

export interface ReservePhoto {
  src: string;
  srcSet: string;
  width: number;
  height: number;
  /** A few bytes of the photograph, shown while it loads. */
  blur: string;
  /** Where the eye should stay when the frame crops it (CSS object-position). */
  focus: string;
}

export interface ReserveLook {
  /** Landscape: the band across the top of a phone. Null: the theme's colours instead. */
  wide: ReservePhoto | null;
  /** The arch beside the form on a wide screen. */
  tall: ReservePhoto | null;
  /** The restaurant's name as it writes it; null draws the name in its serif. */
  wordmark: { src: string; width: number; height: number; className: string } | null;
}

type Room = keyof typeof roomImages;

/** A photograph the pack names: one of the website's, or with `dir` one of the set listed in room-images.json. */
function photo(ref: ReservePhotoRef): ReservePhoto | null {
  if (ref.dir) {
    const r = roomImages[ref.image as Room];
    if (!r) return null;
    return {
      src: `${ref.dir}/${ref.image}-960.webp`,
      srcSet: r.widths.map((w) => `${ref.dir}/${ref.image}-${w}.webp ${w}w`).join(', '),
      width: r.width, height: r.height, blur: r.blur, focus: ref.focus,
    };
  }
  try {
    const name = ref.image as SiteImageName;
    const { width, height, blur } = siteImage(name);
    return { src: siteSrc(name, 960), srcSet: siteSrcSet(name), width, height, blur, focus: ref.focus };
  } catch {
    return null;
  }
}

const cache = new Map<string, ReserveLook>();

export function reserveLook(venueSlug: string): ReserveLook {
  const hit = cache.get(venueSlug);
  if (hit) return hit;
  const brand = brandFor(venueSlug);
  const venue = VENUES[venueSlug];
  const mark = venue ? markImage(venue, 'wordmark', 'light') : undefined;
  const look: ReserveLook = {
    wide: brand.reserve ? photo(brand.reserve.wide) : null,
    tall: brand.reserve ? photo(brand.reserve.tall) : null,
    wordmark: mark ? { ...mark, className: 'h-[13px] w-auto' } : null,
  };
  cache.set(venueSlug, look);
  return look;
}
