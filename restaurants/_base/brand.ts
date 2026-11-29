/**
 * The marks a pack has when it brings no brand.ts of its own: none. Every
 * venue is then drawn from its name, set in its heading font
 * (src/components/BrandMark.tsx), with no promise, no category pictures but
 * its dishes' own photographs, and "Find us" opening a map search for its
 * address. A pack's brand.ts replaces this file whole (restaurants/types-look.ts
 * says what each venue may set).
 */
import { defineBrand } from '../types-look';

export default defineBrand({});
