/**
 * The names of what the app keeps in the browser start with the pack's
 * storagePrefix (restaurants/types.ts): "<prefix>-cart", "<prefix>.guest-venue".
 * For a restaurant that is open they never change, or phones at its tables
 * would forget their cart, their table and their language.
 */
import pack from '../../restaurants/active/pack';

/** "<prefix>-<name>": the cart, the language, the menu's view. */
export const storageKey = (name: string) => `${pack.storagePrefix}-${name}`;

/** "<prefix>.<name>": what a visit remembers about its restaurant and its table. */
export const storageDotKey = (name: string) => `${pack.storagePrefix}.${name}`;
