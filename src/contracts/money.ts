/**
 * Money in minor units (docs/architecture/phase1.md 2.1).
 *
 * Every new amount is an integer number of minor units: 12.50 KM = 1250.
 * Old columns in KM (numeric(10,2)) are converted only at their boundary,
 * with toMinor / fromMinor. Never add floats.
 */
declare const minorBrand: unique symbol;
/** An integer amount in minor units (cents, feninga, para). */
export type Minor = number & { readonly [minorBrand]: true };

/** ISO 4217 code; the venue's currency (restaurant_settings.currency). */
export type CurrencyCode = string;

const assertInteger = (n: number, what: string): void => {
  if (!Number.isSafeInteger(n)) throw new RangeError(`${what} must be a safe integer of minor units, got ${n}`);
};

/** Wrap a value already in minor units (from the database), checking it is an integer. */
export function minor(n: number): Minor {
  assertInteger(n, 'minor');
  return n as Minor;
}

/** Half away from zero, like PostgreSQL's numeric round() and public.to_minor(). */
function roundHalfAwayFromZero(x: number): number {
  return x < 0 ? -Math.round(-x) : Math.round(x);
}

/**
 * A major-unit amount (12.5, "12.50", the old numeric columns) to minor units.
 * Parses strings exactly, so 0.1 + 0.2 style errors cannot creep in.
 */
export function toMinor(amount: number | string): Minor {
  if (typeof amount === 'string') {
    const s = amount.trim();
    const m = /^([+-])?(\d+)(?:[.,](\d+))?$/.exec(s);
    if (!m) throw new RangeError(`not an amount: ${JSON.stringify(amount)}`);
    const [, sign, whole, frac = ''] = m;
    const cents = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
    const roundUp = frac.length > 2 && Number(frac[2]) >= 5 ? 1 : 0;
    const value = cents + roundUp;
    return minor(sign === '-' ? -value : value);
  }
  if (!Number.isFinite(amount)) throw new RangeError(`not an amount: ${amount}`);
  // Through the shortest decimal string, so 1.005 is treated as written, not as 1.00499999…
  const s = String(amount);
  return toMinor(/e/i.test(s) ? amount.toFixed(12) : s);
}

/** Minor units to a major-unit number with two decimals (for an old KM column or RPC argument). */
export function fromMinor(m: Minor | number): number {
  assertInteger(m, 'fromMinor');
  return m / 100;
}

export const addMinor = (...parts: (Minor | number)[]): Minor => {
  let sum = 0;
  for (const p of parts) {
    assertInteger(p, 'addMinor');
    sum += p;
  }
  return minor(sum);
};

/** unit × quantity, rounded once on the line total (2.1); quantity may be fractional (a shared dish). */
export function lineTotal(unit: Minor | number, quantity: number): Minor {
  assertInteger(unit, 'lineTotal');
  return minor(roundHalfAwayFromZero(unit * quantity));
}

/** A percentage in basis points (1700 = 17 %) of an amount, rounded half away from zero. */
export function percentOf(amount: Minor | number, basisPoints: number): Minor {
  assertInteger(amount, 'percentOf');
  assertInteger(basisPoints, 'basisPoints');
  return minor(roundHalfAwayFromZero((amount * basisPoints) / 10_000));
}

/**
 * Split `total` into shares proportional to `weights` (largest-remainder
 * method): the shares always sum to exactly `total`, and leftover minor units
 * go to the largest remainders, ties to the earliest share (2.1).
 * allocate(1000, [1, 1, 1]) → [334, 333, 333].
 */
export function allocate(total: Minor | number, weights: number[]): Minor[] {
  assertInteger(total, 'allocate');
  if (!weights.length) throw new RangeError('allocate needs at least one weight');
  if (weights.some((w) => !(w >= 0) || !Number.isFinite(w))) throw new RangeError('weights must be finite and ≥ 0');
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) throw new RangeError('weights must not all be zero');
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const exact = weights.map((w) => (abs * w) / sum);
  const shares = exact.map((x) => Math.floor(x));
  let left = abs - shares.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, rem: x - Math.floor(x) }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) shares[order[k].i] += 1;
  return shares.map((s) => minor(s * sign));
}

/** Equal split into `parts` shares (allocate with equal weights). */
export const splitEqually = (total: Minor | number, parts: number): Minor[] => {
  if (!Number.isInteger(parts) || parts < 1) throw new RangeError('parts must be a positive integer');
  return allocate(total, Array.from({ length: parts }, () => 1));
};

const LOCALE_FOR: Record<string, string> = { bs: 'bs-BA', en: 'en-GB', ar: 'ar' };

/**
 * Format for people. BAM shows as "12,50 KM" in Bosnian and "12.50 KM"
 * elsewhere (the app's existing style); other currencies use Intl.
 */
export function formatMoney(m: Minor | number, currency: CurrencyCode = 'BAM', lang: 'bs' | 'en' | 'ar' = 'en'): string {
  assertInteger(m, 'formatMoney');
  const value = m / 100;
  if (currency === 'BAM') {
    const n = Math.abs(value).toFixed(2);
    const text = lang === 'bs' ? n.replace('.', ',') : n;
    return `${value < 0 ? '−' : ''}${text} KM`;
  }
  return new Intl.NumberFormat(LOCALE_FOR[lang] ?? 'en-GB', { style: 'currency', currency, minimumFractionDigits: 2 }).format(value);
}
