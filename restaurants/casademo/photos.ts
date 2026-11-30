/**
 * Casa Demo's dish photographs, built into files of its own
 * (public/menu/<dish id>/), by dish id: ./photos.json, stamped with versions
 * by scripts/image-versions.mjs (`--pack casademo`).
 *
 * All 46 are generated pictures made for this demo from each dish's name and
 * description (2026-11-30); none is a photograph of a real restaurant's food.
 * The dish ids in src/demo/seed/menu.ts are their folder names, and
 * src/demo/seed/restaurant.ts sets image_url only for dishes listed here.
 */
import type { PhotoManifest } from '../types-hosting';
import photos from './photos.json';

export default photos as PhotoManifest;
