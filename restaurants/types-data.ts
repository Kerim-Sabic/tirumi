/**
 * The white-label contract for a pack's database: what a brand-new database
 * is given to become this restaurant, ready for its first order.
 *
 * A pack says who it is in pack.ts (restaurants/types.ts). Its setup.ts says
 * how it starts: how each venue takes orders, what its tickets say, its floor
 * and its menu. scripts/provision turns the two into SQL
 * (docs/new-restaurant-database.md), and the offline demo reads the same.
 *
 * It is the starting point, not the truth afterwards: once the restaurant is
 * open, its settings, floor and menu are edited in the admin, and running the
 * setup again adds what is missing and changes nothing that is there.
 *
 * Pure data and types: no React, no browser, no import from src/.
 */

/** Where a dish is made: its ticket prints at that station. */
export const STATIONS = ['kitchen', 'bar'] as const;

/**
 * What kind of thing a dish is, for coursing and suggestions. The schema has
 * a seventh, "alcohol", and refuses it on a dish (menu_items_no_alcohol).
 */
export const MEAL_ROLES = ['starter', 'main', 'side', 'dessert', 'hot_drink', 'cold_drink'] as const;

/** The allergens the app knows: shown to the guest and printed on the kitchen ticket. */
export const ALLERGENS = [
  'gluten', 'dairy', 'eggs', 'fish', 'shellfish', 'nuts', 'peanuts', 'soy', 'sesame', 'celery', 'mustard', 'sulphites',
] as const;

/** What a guest can filter the menu by. */
export const DIETARY_TAGS = ['vegetarian', 'vegan', 'spicy', 'gluten_free', 'dairy_free', 'contains_nuts'] as const;

/**
 * A dish as a person writes it in a menu file. Text fields are plain strings
 * (the file is what someone typed); scripts/provision/menu.ts checks them and
 * says in a sentence what is wrong.
 */
export interface MenuItemEntry {
  /** English: the language every other one falls back to. */
  name: string;
  name_bs?: string | null;
  name_ar?: string | null;
  description?: string | null;
  description_bs?: string | null;
  description_ar?: string | null;
  /** What the guest pays, in KM. */
  price: number;
  /** What it costs to make, in KM. Left out: the owner fills it in later (Admin → Menu). */
  cost?: number | null;
  /** One of STATIONS; "kitchen" when left out. */
  station?: string | null;
  /** One of MEAL_ROLES. Left out: suggestions that need it skip the dish. */
  meal_role?: string | null;
  /** From ALLERGENS. */
  allergens?: string[] | null;
  /** From DIETARY_TAGS. */
  dietary_tags?: string[] | null;
  /** Its photo: a path on the site ("/menu/<id>/1152.webp") or a full address. Left out: no photo. */
  image?: string | null;
  /** Minutes the kitchen needs, 0 to 240. */
  prep_minutes?: number | null;
  /** "300 g", "0.33 l". */
  portion_note?: string | null;
  /** false: on the menu, shown as sold out. */
  available?: boolean | null;
  /** Up to three dishes a venue puts first: 1, 2 or 3, each used once. */
  featured_rank?: number | null;
  featured_note?: string | null;
  featured_note_bs?: string | null;
  featured_note_ar?: string | null;
  /** Its row's id, when something else must name it (a photo folder). Left out: made from the pack, the venue and the names. */
  id?: string;
}

/** A group of dishes under a course: "Pasta" under "Mains". */
export interface MenuSectionEntry {
  name: string;
  name_bs?: string | null;
  name_ar?: string | null;
  id?: string;
  items: MenuItemEntry[];
}

/** A course: what the menu's top row of tabs shows. */
export interface MenuCategoryEntry {
  name: string;
  name_bs?: string | null;
  name_ar?: string | null;
  id?: string;
  sections: MenuSectionEntry[];
}

/**
 * A group of options on dishes ("Milk", "Size", "Extras"): phase 1, workstream A
 * (docs/architecture/phase1.md 3A; scripts/provision/modifiers.mjs reads it).
 */
export interface ModifierGroupEntry {
  /** Referenced by dishes' `modifier_groups`. */
  id: string;
  name: string;
  name_bs?: string | null;
  name_ar?: string | null;
  /** 0 = optional. */
  min_select?: number;
  max_select?: number;
  options: {
    id?: string;
    name: string;
    name_bs?: string | null;
    name_ar?: string | null;
    /** In KM; negative for "without". */
    price_delta?: number;
    is_default?: boolean;
    max_quantity?: number;
    kitchen_label?: string | null;
    /** Something taken away ("No onion"): the kitchen ticket emphasises it. */
    is_removal?: boolean;
  }[];
  /** The dishes the group is offered on: their names as the menu writes them, or their ids (MenuItemEntry.id). */
  items?: string[];
}

/** A time of day the menu changes ("Breakfast" 07:00-11:30): phase 1, workstream D (3D). */
export interface DaypartEntry {
  id: string;
  name: string;
  name_bs?: string | null;
  name_ar?: string | null;
  /** 1 = Monday … 7 = Sunday; left out: every day. */
  days?: number[];
  /** "07:00". */
  starts: string;
  /** "11:30"; earlier than starts = past midnight. */
  ends: string;
  /** Dish ids on this daypart only. */
  items?: string[];
}

/** One venue's menu, in the order the guest sees it. */
export interface MenuFile {
  /** Where it came from and when, for whoever reads the file next. */
  source?: string;
  categories: MenuCategoryEntry[];
  /** Phase 1, workstream A. Left out: no options. */
  modifierGroups?: ModifierGroupEntry[];
  /** Phase 1, workstream D. Left out: the whole menu all day. */
  dayparts?: DaypartEntry[];
}

/** A part of the room and the tables in it. */
export interface FloorSection {
  name: string;
  /** Its colour on the floor plan, like "#5E7F5A"; the app's own when left out. */
  color?: string;
  /** Table numbers, each used once in the venue. */
  tables: number[];
}

export interface ReservationSetup {
  /** The first and the last time a table can be asked for, "HH:MM". */
  open: string;
  close: string;
  /** Largest party taken online (1 to 50); 10 when left out. */
  maxParty?: number;
  /** How far ahead a table can be asked for, in days (1 to 365); 30 when left out. */
  daysAhead?: number;
  /** The shortest notice, in minutes; 60 when left out. */
  leadMinutes?: number;
  /** The number a guest is told to call for anything else; the venue's phone when left out. */
  phone?: string | null;
  /** A line shown under the form ("Tables are held for 15 minutes."). */
  note?: string | null;
}

/** How one venue starts. Every field has a default, so `{}` is a venue with nothing but its name. */
export interface VenueSetup {
  /**
   * 'ordering': guests order and call the waiter from the table.
   * 'menu-only': the menu and nothing else, for a restaurant not ready to take orders through the app.
   * 'ordering' when left out.
   */
  mode?: 'ordering' | 'menu-only';
  /** The top and the bottom line of a kitchen ticket and a bill. The header is the venue's name when left out. */
  printHeader?: string;
  printFooter?: string;
  /** Guests may pay the waiter at the table; true when left out. */
  payAtTable?: boolean;
  /** When orders are taken, "HH:MM" to "HH:MM"; null or left out: whenever the doors are open. */
  orderingHours?: { open: string; close: string } | null;
  /** Online table requests; null or left out: off. */
  reservations?: ReservationSetup | null;
  /** The room. Left out: the owner draws it in Admin → Tables. */
  floor?: FloorSection[];
  /** The menu. Left out: the owner enters it in Admin → Menu. */
  menu?: MenuFile | null;
  /**
   * What the menu translator is told (Admin → Menu → Translate): what kind
   * of place it is, and the names on its menu that stay names in every
   * language. Left out: its name and city, and a general list.
   */
  translation?: { about?: string; keepNames?: string[] };
}

/** The pack's second part, restaurants/<id>/setup.ts: how its database starts. */
export interface PackSetup {
  /** By venue slug. A venue of the pack that is not named here starts with the defaults. */
  venues: Record<string, VenueSetup>;
  /** What the server functions are told (docs/new-restaurant-database.md, "Secrets"). */
  functions?: {
    /**
     * The domain of the made-up addresses waiters sign in with
     * ("<username>@<domain>"). Never change it for a restaurant that is open.
     * Left out: the functions' own default.
     */
    staffEmailDomain?: string;
    /** Addresses besides the pack's sites that may call the functions from a browser (an old domain, a preview). */
    extraOrigins?: string[];
  };
}

/** Marks a setup for the type checker; the checking with sentences is scripts/provision/check.ts. */
export function defineSetup(setup: PackSetup): PackSetup {
  return setup;
}
