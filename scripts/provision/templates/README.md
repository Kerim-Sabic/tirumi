# A restaurant's menu, as a file

Two ways to give a menu; both end as `restaurants/<pack>/menu/<venue>.json`.

## The spreadsheet (for whoever knows the menu)

Open `menu.template.csv` in Excel, Numbers or Google Sheets, replace the
example rows with the real menu and save it as CSV. One row is one dish.

| Column | What to write | Must be filled |
| --- | --- | --- |
| `category` | The course: what the menu's top tabs show ("Food", "Drinks"). Leave empty to mean "the same as the row above". | on the first dish |
| `section` | The group under it ("Soups", "Mains"). Empty: the same as the row above. | on the first dish of a course |
| `name` | The dish, in English. No two dishes share a name. | yes |
| `price` | In KM, a number: `12.50` or `12,50`. | yes |
| `category_bs`, `category_ar`, `section_bs`, `section_ar`, `name_bs`, `name_ar` | The same in Bosnian and Arabic. Empty: Admin → Menu → Translate fills them in later. | no |
| `description`, `description_bs`, `description_ar` | A sentence under the name. | no |
| `cost` | What the dish costs to make, in KM. Empty: the owner adds it later; reports say the cost is estimated until then. | no |
| `station` | `kitchen` or `bar`: where it is made, and where its ticket prints. Empty: kitchen. | no |
| `meal_role` | `starter`, `main`, `side`, `dessert`, `hot_drink` or `cold_drink`. Suggestions use it ("a dessert after the mains"). | no |
| `allergens` | Any of `gluten`, `dairy`, `eggs`, `fish`, `shellfish`, `nuts`, `peanuts`, `soy`, `sesame`, `celery`, `mustard`, `sulphites`, with commas between. Printed on the kitchen ticket. | no |
| `dietary_tags` | Any of `vegetarian`, `vegan`, `spicy`, `gluten_free`, `dairy_free`, `contains_nuts`. Guests filter the menu by these. | no |
| `image` | The photo's address: a path on the site (`/menu/soup.webp`) or a full `https://` address. | no |
| `prep_minutes` | Whole minutes the kitchen needs. | no |
| `portion_note` | `300 g`, `0.33 l`. | no |

Then:

```
node scripts/provision/cli.mjs menu-import the-menu.csv --out restaurants/<pack>/menu/<venue>.json
```

It reads commas, semicolons or tabs between cells, and stops with a sentence
for every row that is not right ("Row 7 (Ćevapi): the price is missing.").

## The JSON file (for a developer)

`menu.template.json` is the same menu in the pack's own format
(`MenuFile` in `restaurants/types-data.ts`). It can also carry what the
spreadsheet cannot: a dish's own `id` (when a photo folder is named after
it), `available: false`, and up to three featured dishes
(`featured_rank` 1 to 3 with a `featured_note`).

```
node scripts/provision/cli.mjs menu-check restaurants/<pack>/menu/<venue>.json
```

The pack's `setup.ts` imports the file and names it as the venue's `menu`.
