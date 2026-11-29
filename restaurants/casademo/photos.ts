/**
 * Casa Demo's dish photographs, built into files of its own
 * (public/menu/<dish id>/), by dish id: ./photos.json, stamped with versions
 * by scripts/image-versions.mjs (`--pack casademo`).
 *
 * None for now: the dish photos the demo used to borrow were another
 * restaurant's and are not part of this repository. New, made-up photos go in
 * public/menu/<dish id>/ (built with scripts/image-versions.mjs --pack casademo)
 * and are listed here; until then the demo's dishes show no photo
 * (src/demo/seed/restaurant.ts sets image_url only for dishes listed here).
 */
import type { PhotoManifest } from '../types-hosting';
import photos from './photos.json';

export default photos as PhotoManifest;
