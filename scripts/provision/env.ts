/**
 * What the server functions are told about a pack, as the settings they read
 * (Supabase calls them "secrets"; none of these is one). The pack is the
 * source: its sites become the addresses allowed to call the functions from a
 * browser, its venues' words become what the menu translator is told.
 *
 * The real secrets (payment keys, push keys, the translator's key) are never
 * in a pack and never written by a script: docs/new-restaurant-database.md
 * lists them, and a person sets them.
 *
 * Pure: pack data in, names and values out.
 */
import type { RestaurantPack } from '../../restaurants/types';
import type { PackSetup } from '../../restaurants/types-data';

/** A venue's slug as it appears in a setting's name: "zelena-basta" -> "ZELENA_BASTA" (the functions use the same rule). */
export const slugKey = (slug: string) => slug.toUpperCase().replace(/[^A-Z0-9]/g, '_');

export function functionSettings(pack: RestaurantPack, setup: PackSetup): Record<string, string> {
  const out: Record<string, string> = {};
  const origins = [...Object.values(pack.sites).map((site) => site.url), ...(setup.functions?.extraOrigins ?? [])];
  out.ALLOWED_ORIGINS = [...new Set(origins)].join(',');
  if (setup.functions?.staffEmailDomain) out.STAFF_EMAIL_DOMAIN = setup.functions.staffEmailDomain;
  for (const [slug, venue] of Object.entries(pack.venues)) {
    const translation = setup.venues?.[slug]?.translation;
    out[`TRANSLATE_ABOUT_${slugKey(slug)}`] = translation?.about?.trim() || `${venue.name}, a restaurant in ${venue.city}`;
    if (translation?.keepNames?.length) out[`TRANSLATE_NAMES_${slugKey(slug)}`] = translation.keepNames.join(', ');
  }
  return out;
}

/** The same as a file `supabase secrets set --env-file` reads: NAME="value" lines. */
export function functionSettingsFile(pack: RestaurantPack, setup: PackSetup): string {
  const lines = Object.entries(functionSettings(pack, setup))
    .map(([name, value]) => `${name}="${value.replace(/[\\"]/g, (ch) => `\\${ch}`)}"`);
  return `# What the server functions are told about "${pack.id}". Made by scripts/provision from the pack; no secret is in here.\n${lines.join('\n')}\n`;
}
