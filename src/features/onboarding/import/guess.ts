/**
 * What can be guessed about a dish from its names, in Bosnian/Croatian/Serbian and English.
 *
 * The station and the course are guessed so the owner has less to type, and said so in the review.
 * Allergens and diet tags are only ever SUGGESTED here: the owner ticks them in the review, and only
 * then do they become part of the menu (review.ts toPayload). A wrong allergen on a menu is a
 * safety fault, so nothing here is saved as fact. Pure.
 */
import { normName, type Allergen, type DietaryTag, type MealRole, type Station } from './model';

const has = (text: string, words: readonly string[]) => words.some((w) => text.includes(w));

/** Words that make a section or a dish a drink (accent-folded, lower case). */
const DRINK = [
  'pic', 'napit', 'napic', 'drink', 'beverage', 'kafa', 'kafe', 'kava', 'coffee', 'espresso', 'espreso', 'kapucin', 'cappuccino', 'macchiato', 'makijato',
  'latte', 'caj', 'tea', 'sok', 'sokovi', 'juice', 'voda', 'vode', 'water', 'pivo', 'piva', 'beer', 'vino', 'vina', 'wine', 'rakij', 'whisk', 'viski', 'vodka',
  'gin ', 'rum', 'liker', 'koktel', 'cocktail', 'limunad', 'lemonade', 'smoothie', 'shake', 'cola', 'fanta', 'sprite', 'schweppes', 'energ', 'mineral',
  'gazir', 'negazir', 'sank', 'aperitiv', 'digestiv', 'prosecco', 'sampanj', 'champagne', 'cider', 'jelen', 'nikšić', 'niksic', 'sarajevsko', 'heineken',
  'ledeni', 'iced', 'cedevita', 'cockta', 'tonic', 'topla cokolada', 'hot chocolate', 'kakao', 'mlijeko sa', 'frappe', 'cortado', 'americano',
];

/** Alcoholic words: such a drink may have no meal role (the database refuses "alcohol" on a dish). */
const ALCOHOL = ['pivo', 'piva', 'beer', 'vino', 'vina', 'wine', 'rakij', 'whisk', 'viski', 'vodka', 'gin ', 'rum', 'liker', 'koktel', 'cocktail', 'prosecco', 'sampanj', 'champagne', 'cider', 'jelen', 'nikšić', 'niksic', 'sarajevsko', 'heineken', 'aperitiv', 'digestiv', 'alkohol'];

const HOT_DRINK = ['kafa', 'kafe', 'kava', 'coffee', 'espresso', 'espreso', 'kapucin', 'cappuccino', 'macchiato', 'makijato', 'latte', 'caj', 'tea', 'topla cokolada', 'hot chocolate', 'kakao', 'americano', 'cortado'];
const FOOD_ROLES: [MealRole, string[]][] = [
  ['dessert', ['desert', 'dessert', 'slatk', 'sladoled', 'torta', 'kolac', 'palacink', 'baklava', 'tufahij', 'sweet']],
  ['starter', ['predjel', 'starter', 'appetizer', 'supa', 'corba', 'soup', 'salat', 'salad']],
  ['side', ['prilog', 'side']],
  ['main', ['glavn', 'main', 'jela po', 'rostilj', 'grill', 'tjestenin', 'pasta', 'pizza', 'burger', 'riba', 'fish', 'steak', 'bifteck', 'cevap', 'jela sa', 'jela s ']],
];

/** Whether a section (or a dish's own name, as a second chance) is something drunk. */
export function looksLikeDrink(...texts: string[]): boolean {
  return texts.some((t) => has(normName(t), DRINK));
}

/** The station a dish is made at, from its section and name: drinks at the bar, the rest in the kitchen. */
export function guessStation(section: string, name = ''): Station {
  // A drink section decides; a dish's own name only when the section says nothing.
  if (section.trim() && looksLikeDrink(section)) return 'bar';
  if (section.trim() && !looksLikeDrink(section)) return 'kitchen';
  return looksLikeDrink(name) ? 'bar' : 'kitchen';
}

/** A dish's kind, when its section makes it plain; null otherwise (suggestions skip a dish with none). Never "alcohol". */
export function guessMealRole(section: string, name = ''): MealRole | null {
  const s = normName(`${section} ${name}`);
  if (has(s, ALCOHOL)) return null;
  if (has(s, HOT_DRINK)) return 'hot_drink';
  if (has(normName(section), DRINK)) return 'cold_drink';
  for (const [role, words] of FOOD_ROLES) if (has(normName(section), words)) return role;
  return null;
}

/** The course a section belongs to: "Drinks" or "Food" (the owner can move rows). */
export function guessCategory(section: string): 'Drinks' | 'Food' {
  return looksLikeDrink(section) ? 'Drinks' : 'Food';
}

/** A section that is itself a whole course ("Hrana", "Piće", "Food"): it should be the course, not a section inside one. */
const COURSE_WORDS: Record<string, 'Food' | 'Drinks'> = {
  hrana: 'Food', food: 'Food', jela: 'Food', jelovnik: 'Food', meni: 'Food', menu: 'Food', kuhinja: 'Food',
  pice: 'Drinks', pica: 'Drinks', drinks: 'Drinks', drink: 'Drinks', napici: 'Drinks', napitci: 'Drinks', 'sank': 'Drinks', bar: 'Drinks', beverages: 'Drinks',
};
export const courseWord = (section: string): 'Food' | 'Drinks' | null => COURSE_WORDS[normName(section)] ?? null;

/** Allergens a dish MAY contain, by what its name and description say. Suggestions only: unconfirmed until ticked. */
const ALLERGEN_WORDS: [Allergen, string[]][] = [
  ['gluten', ['brasn', 'tijest', 'psenic', 'hljeb', 'hleb', 'kruh', 'pizza', 'tjestenin', 'pasta', 'spaget', 'burger', 'lepinj', 'somun', 'pita', 'burek', 'krofn', 'tortilj', 'panir', 'pohan', 'bread', 'flour', 'toast', 'tost', 'sendvic', 'sandwich', 'wrap', 'palacink', 'krekeri', 'musli', 'zob', 'ljesnik']],
  ['dairy', ['sir', 'mlijek', 'mlijeko', 'mleko', 'vrhnj', 'pavlak', 'mozzarel', 'parmez', 'jogurt', 'kajmak', 'maslac', 'sladoled', 'kefir', 'cheese', 'milk', 'cream', 'butter', 'cappuccino', 'kapucin', 'latte', 'lazanj', 'carbonara', 'karbonara', 'ricotta', 'feta', 'gorgonzola', 'tiramisu', 'cokolad']],
  ['eggs', ['jaj', 'omlet', 'egg', 'majonez', 'mayo', 'carbonara', 'karbonara', 'benedict', 'tiramisu', 'palacink']],
  ['fish', ['riba', 'ribl', 'tun', 'losos', 'pastrm', 'oslic', 'skus', 'sardin', 'inchun', 'fish', 'salmon', 'trout', 'tuna', 'brancin', 'orada', 'smud', 'som ']],
  ['shellfish', ['skamp', 'kozic', 'jastog', 'skoljk', 'shrimp', 'prawn', 'crab', 'lobster', 'mussel', 'lignj', 'hobotnic', 'calamari', 'plod']],
  ['nuts', ['orah', 'orasa', 'badem', 'ljesnjak', 'pistaci', 'indijski', 'nut ', 'walnut', 'almond', 'hazelnut', 'nutella', 'pesto', 'baklav']],
  ['peanuts', ['kikiriki', 'peanut']],
  ['soy', ['soja', 'soy', 'tofu', 'edamame']],
  ['sesame', ['susam', 'sesame', 'tahini', 'humus', 'hummus']],
  ['celery', ['celer', 'celery']],
  ['mustard', ['senf', 'mustard', 'slacic']],
  ['sulphites', ['vino', 'wine', 'sulfit', 'sulphit', 'suho voce', 'suvo voce']],
];

export function suggestAllergens(name: string, description = ''): Allergen[] {
  const text = ` ${normName(`${name} ${description}`)} `;
  return ALLERGEN_WORDS.filter(([, words]) => words.some((w) => text.includes(w.endsWith(' ') ? ` ${w}` : w))).map(([a]) => a);
}

/** Diet tags a dish may deserve, only when its own words say so. Suggestions only. */
export function suggestDiet(name: string, description = '', allergens: readonly Allergen[] = []): DietaryTag[] {
  const text = normName(`${name} ${description}`);
  const out: DietaryTag[] = [];
  if (/\bvegan/.test(text)) out.push('vegan');
  else if (/\b(vegetarij|vegetarian|\bveg\b|posno)/.test(text)) out.push('vegetarian');
  if (/\b(ljut|ljuto|spicy|pikant|chili|chilli|ljuti)/.test(text)) out.push('spicy');
  if (/(bez glutena|gluten free|gluten-free|glutenfree)/.test(text)) out.push('gluten_free');
  if (/(bez laktoze|bez mlijeka|dairy free|dairy-free|lactose free)/.test(text)) out.push('dairy_free');
  if (allergens.includes('nuts') || allergens.includes('peanuts')) out.push('contains_nuts');
  return out;
}

/** Whether a text is Bosnian/Croatian/Serbian or English, by its letters and words. */
export function guessLanguage(samples: readonly string[]): 'bs' | 'en' {
  const text = samples.join(' ').toLowerCase();
  if (/[čćšžđ]/.test(text)) return 'bs';
  const bs = (text.match(/\b(sa|uz|od|za|sir|kafa|pivo|sok|voda|cijena|kom|pileć|piletin|govedin|svinjetin|jaja|krompir|salata|čorba|corba|riba|ćevap|cevap|burek|mlijeko|hljeb|doručak|dorucak|rucak|večera|vecera|pica|piće|pice)\b/g) ?? []).length;
  const en = (text.match(/\b(with|and|the|chicken|beef|pork|salad|soup|fries|cheese|bread|coffee|tea|juice|water|beer|wine|eggs|sauce|grilled|fried|fresh)\b/g) ?? []).length;
  return bs > en ? 'bs' : 'en';
}
