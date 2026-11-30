/**
 * The fiscal adapter interface, as the server functions and the venue agent
 * use it (docs/architecture/phase1.md 3F, item 5).
 *
 * The pinned contract is src/contracts/fiscal.ts. This file repeats its shapes
 * because Deno (the edge runtime) cannot import the app's extension-less
 * modules; src/features/connectors/contract-compat.test.ts makes tsc prove the
 * two stay assignable to each other in both directions.
 *
 * Everything in supabase/functions/_shared/fiscal/ is runtime-neutral: fetch,
 * WebCrypto and TextEncoder only (no Deno.*, no node:*), so the same adapters
 * run in an edge function, in the venue agent (agent/) and under vitest.
 *
 * Legal line (phase1.md 5.3): no code path issues a fiscal receipt in the
 * Federation of BiH. Phase 1 talks to test environments, sandboxes and
 * emulators only; a production endpoint is refused in code, not only by
 * configuration.
 */

/** 'rs' is Serbia (ISO 3166). Republika Srpska is 'ba-srp'. */
export type FiscalJurisdiction = 'ba-fbih' | 'ba-srp' | 'ba-brcko' | 'hr' | 'rs' | 'none';
export type FiscalAdapterId = 'manual' | 'hr-cis' | 'rs-esir-service' | 'ba-srp-ofs' | 'ba-fbih-tring';
export type PaymentMethod = 'cash' | 'pos_terminal' | 'card_online' | 'bank_transfer' | 'voucher' | 'on_account';

export const FISCAL_ADAPTER_IDS: readonly FiscalAdapterId[] = ['manual', 'hr-cis', 'rs-esir-service', 'ba-srp-ofs', 'ba-fbih-tring'];

/** Where each adapter runs. hr-cis may also run on the agent (certificate kept at the venue). */
export const ADAPTER_RUNS_IN: Record<FiscalAdapterId, 'cloud' | 'agent'> = {
  manual: 'cloud',
  'hr-cis': 'cloud',
  'rs-esir-service': 'cloud',
  'ba-srp-ofs': 'agent',
  'ba-fbih-tring': 'agent',
};

export interface FiscalReceiptLine {
  name: string;
  quantity: number;
  /** Unit price including VAT, in minor units. */
  unit_price_minor: number;
  /** Basis points: 1700 = 17 %. */
  tax_rate_bp: number;
  tax_label?: string;
  /** Discount on the whole line, in minor units. */
  discount_minor: number;
  gtin?: string;
}

export interface FiscalReceiptRequest {
  idempotency_key: string;
  venue_id: string;
  payment_id: string;
  kind: 'receipt' | 'refund';
  refund_of_receipt?: string;
  /** When the original receipt was issued (refunds; SUF devices need it as referentDocumentDT). */
  refund_of_issued_at?: string;
  currency: string;
  issued_at: string;
  cashier_label: string;
  lines: FiscalReceiptLine[];
  payments: { method: PaymentMethod; amount_minor: number }[];
  buyer_tax_id?: string;
}

export type FiscalResult =
  | { status: 'issued'; receipt_number: string; verification_url?: string; qr?: string; payload: unknown }
  | { status: 'failed'; retryable: boolean; error: string }
  /** Must be resolved by status(), never by issuing again. */
  | { status: 'unknown'; error: string };

export interface FiscalAdapter {
  id: FiscalAdapterId;
  jurisdictions: readonly FiscalJurisdiction[];
  runsIn: 'cloud' | 'agent';
  issue(req: FiscalReceiptRequest): Promise<FiscalResult>;
  status(idempotency_key: string): Promise<FiscalResult>;
  health(): Promise<{ ok: boolean; detail?: string }>;
}

/** What an adapter is built from: one fiscal connector row plus its venue. */
export interface AdapterSettings {
  adapter: FiscalAdapterId;
  jurisdiction: FiscalJurisdiction;
  /** connectors.config: never a secret (the database refuses secret-looking keys). */
  config: Record<string, unknown>;
  /** venue_features.config.legal_opinion_ref of the adapter's flag, when one is on file. */
  legal_opinion_ref?: string | null;
  /** Whether the venue_features flag of this adapter is on. 'manual' needs none. */
  flag_enabled: boolean;
}

/** Side effects an adapter may use, injected so tests can replace them. */
export interface AdapterDeps {
  fetch: typeof fetch;
  now: () => Date;
  /** Request timeout in milliseconds for one fiscal call (default 15 s). */
  timeoutMs?: number;
}

/** A configuration the adapter refuses to run with (wrong jurisdiction, locked flag, production endpoint). */
export class FiscalConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FiscalConfigError';
  }
}

export const issued = (receipt_number: string, payload: unknown, extra: { verification_url?: string; qr?: string } = {}): FiscalResult =>
  ({ status: 'issued', receipt_number, payload, ...extra });
export const failed = (error: string, retryable: boolean): FiscalResult => ({ status: 'failed', retryable, error });
export const unknown = (error: string): FiscalResult => ({ status: 'unknown', error });

/**
 * Run one fiscal HTTP call and sort what happened into the three outcomes.
 *  - The request never left (DNS, refused connection): failed, retryable.
 *  - It may have reached the device or service and we have no answer
 *    (timeout, reset after sending, 5xx, unreadable body): unknown.
 * A caller never turns an unknown into a second issue(); it asks status().
 */
export async function fiscalHttp(
  deps: AdapterDeps,
  url: string,
  init: RequestInit,
): Promise<{ kind: 'response'; status: number; text: string } | { kind: 'not_sent'; error: string } | { kind: 'unknown'; error: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), deps.timeoutMs ?? 15_000);
  let res: Response;
  try {
    res = await deps.fetch(url, { ...init, signal: ctrl.signal });
  } catch (e) {
    clearTimeout(timer);
    const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    // A refused connection or a name that does not resolve: nothing was sent.
    if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|Connection refused|dns error|failed to lookup/i.test(msg)) {
      return { kind: 'not_sent', error: msg };
    }
    return { kind: 'unknown', error: msg };
  }
  try {
    const text = await res.text();
    return { kind: 'response', status: res.status, text };
  } catch (e) {
    return { kind: 'unknown', error: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

/** Hosts a phase-1 adapter may talk to: the venue's own machine (agent-side devices) and named test hosts. */
export function isLocalUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(u.hostname);
  } catch {
    return false;
  }
}

/** Amount in minor units as a decimal string with 2 places ("1245.56"); integer arithmetic only. */
export function decimal2(minor: number): string {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(Math.round(minor));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Line total after discount, in minor units. */
export const lineTotalMinor = (l: FiscalReceiptLine): number =>
  Math.round(l.unit_price_minor * l.quantity) - (l.discount_minor || 0);
