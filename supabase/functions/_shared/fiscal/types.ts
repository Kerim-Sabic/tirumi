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
  /**
   * The venue's stable article code for this dish and option/price variant
   * (supabase fiscal_articles): digits, one per variant, never reused. A device
   * that keeps its own article base (Tring) is given this as the item code.
   */
  article_code?: string;
  /** Unit of measure printed after the name ("kg", "l"); at most 2 characters on Tring. */
  unit?: string;
  /** The order line this receipt line stands for (check-level receipts: used to find what is already fiscalised). */
  order_item_id?: string;
}

/** A company buyer printed on the receipt (Tring: the ID number plus name and address rows). */
export interface FiscalBuyer {
  /** 13 digits (JIB). */
  tax_id: string;
  /** 12 digits (PDV number), optional. */
  vat_id?: string;
  name?: string;
  address?: string;
  postal_code?: string;
  city?: string;
}

export interface FiscalReceiptRequest {
  idempotency_key: string;
  venue_id: string;
  /** The payment this receipt is for; for a check-level receipt, the first of payment_ids. */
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
  /** Full buyer; wins over buyer_tax_id when both are present. */
  buyer?: FiscalBuyer;
  /** A check-level receipt (table_sessions.id) settled by several payments (payment_ids). */
  check_id?: string;
  payment_ids?: string[];
  /** Free text under the receipt ("Napomena"), e.g. a thank-you line. */
  note?: string;
}

/**
 * What a failed fiscal call needs from a person, so the venue can be told why
 * and sales can be stopped when the device cannot take them:
 *  paper       the printer is out of paper (or a similar printer fault)
 *  z_required  the device wants its daily report (Z) before more sales
 *  servicer    a fiscal-memory, journal or seal problem: only the servicer can fix it
 *  link        the device or its terminal cannot be reached
 *  data        the request was wrong (article, tax group, amount): a code or setup fault
 *  login       the operator was not logged in (retried once by the adapter)
 *  cash        not enough cash/payment-type balance in the device for a refund
 *  identity    the device is not the one this connection was set up for
 *  other       anything else
 */
export type FiscalErrorCategory = 'paper' | 'z_required' | 'servicer' | 'link' | 'data' | 'login' | 'cash' | 'identity' | 'other';
/** Categories after which tirumi stops asking the device for receipts until a check passes. */
export const BLOCKING_CATEGORIES: readonly FiscalErrorCategory[] = ['paper', 'z_required', 'servicer', 'link', 'identity'];

export type FiscalResult =
  | { status: 'issued'; receipt_number: string; verification_url?: string; qr?: string; payload: unknown }
  | { status: 'failed'; retryable: boolean; error: string; category?: FiscalErrorCategory }
  /** Must be resolved by status(), never by issuing again. */
  | { status: 'unknown'; error: string };

/** A device command that is not a receipt: reports, cash, duplicates, text, a status read, article sync. */
export type FiscalReportKind = 'x' | 'z' | 'periodic';
export type DeviceDocumentKind = 'receipt' | 'refund' | 'daily' | 'x' | 'periodic';
export interface DeviceArticle {
  /** The stable article code (FiscalReceiptLine.article_code). */
  code: string;
  name: string;
  unit?: string;
  /** Price including VAT, minor units. */
  price_minor: number;
  /** Tax group letter (A, E, K ...). */
  tax_group: string;
  /** The device's PLU when known; 0 or absent lets the device choose. */
  plu?: number;
}
export type DeviceCommand =
  /** Non-printing status read: identity, counters, cash by payment type, tax rates. Safe to repeat. */
  | { kind: 'device_info' }
  /** X (no reset), Z (closes the day) or a periodic report (from/to as ISO dates). Prints and records on the device. */
  | { kind: 'report'; report: FiscalReportKind; from?: string; to?: string }
  /** Cash in/out on the device by payment type (a refund in cash needs cash in the device). */
  | { kind: 'cash'; direction: 'in' | 'out'; method: PaymentMethod; amount_minor: number }
  /** Print a copy of a fiscal document: by number, or the last one. */
  | { kind: 'duplicate'; document: DeviceDocumentKind; number?: string }
  /** Non-fiscal text (the device frames it with its own start/end lines). */
  | { kind: 'text'; text: string }
  /** Abort a receipt stuck open on the device. */
  | { kind: 'cancel' }
  /** Read articles by PLU range from the device, optionally comparing them with what tirumi expects. Safe to repeat. */
  | { kind: 'articles_read'; from: number; to: number; expected?: DeviceArticle[] }
  /** Write or change articles on the device (allowed period only). */
  | { kind: 'articles_write'; items: DeviceArticle[] };
export type DeviceCommandKind = DeviceCommand['kind'];
/** Commands that change nothing on the device and may be repeated (all others run at most once). */
export const READ_ONLY_COMMANDS: readonly DeviceCommandKind[] = ['device_info', 'articles_read'];

export type DeviceCommandResult =
  | { status: 'ok'; data?: Record<string, unknown> }
  | { status: 'failed'; retryable: boolean; error: string; category?: FiscalErrorCategory }
  /** The command may or may not have run; never repeated by itself. */
  | { status: 'unknown'; error: string };

/** Passed by the agent so an unknown receipt can be settled later by counting what the device did. */
export interface IssueContext {
  /** Called with the device's counters BEFORE the receipt command is sent; the agent writes them to its journal. */
  onBeforeSend?: (probe: Record<string, unknown>) => Promise<void> | void;
}
export interface StatusContext {
  /** The receipt request being checked (its kind and idempotency key). */
  request?: FiscalReceiptRequest;
  /** The counters recorded before the receipt command was sent (from the agent's journal). */
  probe?: Record<string, unknown>;
}

export interface FiscalAdapter {
  id: FiscalAdapterId;
  jurisdictions: readonly FiscalJurisdiction[];
  runsIn: 'cloud' | 'agent';
  issue(req: FiscalReceiptRequest, ctx?: IssueContext): Promise<FiscalResult>;
  status(idempotency_key: string, ctx?: StatusContext): Promise<FiscalResult>;
  health(): Promise<{ ok: boolean; detail?: string }>;
  /** Device commands (Tring only so far). */
  command?(cmd: DeviceCommand): Promise<DeviceCommandResult>;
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
export const failed = (error: string, retryable: boolean, category?: FiscalErrorCategory): FiscalResult =>
  category ? { status: 'failed', retryable, error, category } : { status: 'failed', retryable, error };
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
