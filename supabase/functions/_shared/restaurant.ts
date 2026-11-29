/**
 * What makes the functions one restaurant's: a name, a number, an address
 * that comes from an Edge Function secret or the database, never from the code.
 *
 * A restaurant (a "venue") has a slug (public.venues.slug). Its own secrets
 * are named after it: a fixed prefix, then the slug in capitals with every
 * character that is not A-Z or 0-9 turned into "_" ("zelena-basta" becomes
 * ZELENA_BASTA, "cafe2" becomes CAFE2). One rule, here, so every function
 * and the docs that name a secret agree on it.
 *
 * Nothing here names a restaurant. Every secret has a default that does not.
 */

/** The slug as it is written in a secret's name: "zelena-basta" -> "ZELENA_BASTA". */
export const slugKey = (slug: string): string => slug.toUpperCase().replace(/[^A-Z0-9]/g, "_");

/** A restaurant's own secret's name: ("WHATSAPP_PHONE_ID", "cafe2") -> "WHATSAPP_PHONE_ID_CAFE2". */
export const venueSecretName = (prefix: string, slug: string): string => `${prefix}_${slugKey(slug)}`;

type Read = (name: string) => string | undefined;
const fromEnv: Read = (name) => Deno.env.get(name);

/** A secret as text, trimmed; "" when it is not set. */
export const secretText = (name: string, read: Read = fromEnv): string => (read(name) ?? "").trim();

/** A restaurant's own secret, trimmed; "" when it is not set. */
export const venueSecret = (prefix: string, slug: string, read: Read = fromEnv): string =>
  secretText(venueSecretName(prefix, slug), read);

/**
 * Staff sign-in addresses. A waiter or kitchen tablet signs in with a username,
 * and Supabase Auth wants an email: the username at a made-up domain that
 * never receives mail, "waiter.<something>.local".
 */
export const DEFAULT_STAFF_EMAIL_DOMAIN = "waiter.staff.local";

const STAFF_DOMAIN = /^waiter\.[^@\s]+\.local$/;
const STAFF_ADDRESS = /^([^@\s]+)@waiter\.[^@\s]+\.local$/;

/**
 * The domain a NEW waiter's address gets: secret STAFF_EMAIL_DOMAIN (a leading
 * "@" is fine), else "waiter.staff.local". Set it to the old domain on a
 * project whose accounts were made under that one, so new ones match.
 * It has to look like waiter.<something>.local, or no function would
 * recognise the address as a waiter's.
 */
export function staffEmailDomain(read: Read = fromEnv): string {
  const configured = secretText("STAFF_EMAIL_DOMAIN", read).replace(/^@/, "").toLowerCase();
  if (!configured) return DEFAULT_STAFF_EMAIL_DOMAIN;
  if (!STAFF_DOMAIN.test(configured)) {
    throw new Error(`STAFF_EMAIL_DOMAIN must look like waiter.<name>.local (for example ${DEFAULT_STAFF_EMAIL_DOMAIN}), not "${configured}"`);
  }
  return configured;
}

/** The sign-in address of a new waiter or kitchen tablet. */
export const staffEmail = (username: string, read: Read = fromEnv): string => `${username}@${staffEmailDomain(read)}`;

/**
 * The username, when the address is a waiter's sign-in: any domain of the form
 * waiter.<something>.local, whatever STAFF_EMAIL_DOMAIN says now, so accounts
 * made under an earlier domain are still recognised. Null for any other address.
 */
export function waiterUsername(address: string | null | undefined): string | null {
  return STAFF_ADDRESS.exec((address ?? "").trim().toLowerCase())?.[1] ?? null;
}

export const isWaiterAddress = (address: string | null | undefined): boolean => waiterUsername(address) !== null;
