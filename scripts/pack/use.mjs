/**
 * Switches a restaurant pack on.
 *
 *   npm run use            say which pack is on, and write restaurants/active/ for it
 *   npm run use <id>       switch this checkout to restaurants/<id>/ and remember it (.restaurant)
 *   npm run use -- --list  list the packs
 *
 * A hosting build does not run this by hand: it sets RESTAURANT=<id>, and
 * every build, dev server and test run writes restaurants/active/ for it
 * first (scripts/pack/active.mjs).
 */
import { activePackChoice, ensureActivePack, packIds, usePack } from './active.mjs';

const args = process.argv.slice(2);
const quiet = args.includes('--quiet');
const id = args.find((arg) => !arg.startsWith('-'));

try {
  if (args.includes('--list')) {
    const on = activePackChoice().id;
    for (const pack of packIds()) console.log(`${pack === on ? '*' : ' '} ${pack}`);
  } else {
    if (id) {
      usePack(id);
      if (process.env.RESTAURANT && process.env.RESTAURANT.trim() !== id) {
        console.warn(`Note: RESTAURANT=${process.env.RESTAURANT} is set in this shell and wins over the choice just saved.`);
      }
    }
    ensureActivePack({ quiet });
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
