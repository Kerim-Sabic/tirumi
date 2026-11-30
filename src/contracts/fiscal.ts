/**
 * The fiscal adapter interface (docs/architecture/phase1.md 2.2, 3F).
 * Workstream F implements the adapters; W0 pins the shape.
 *
 * Legal line (5.3): no code path issues a fiscal receipt in the Federation of
 * BiH. There, only 'manual' (staff type the number from the venue's certified
 * device) and, behind a locked flag with a legal opinion on file, the Tring
 * front-end adapter exist.
 */
import type { CurrencyCode } from './money';
import type { PaymentMethod } from './payment';

/** 'rs' is Serbia (ISO 3166). Republika Srpska is 'ba-srp'. Never write "RS" for it. */
export type FiscalJurisdiction = 'ba-fbih' | 'ba-srp' | 'ba-brcko' | 'hr' | 'rs' | 'none';
export const FISCAL_JURISDICTIONS: readonly FiscalJurisdiction[] = ['ba-fbih', 'ba-srp', 'ba-brcko', 'hr', 'rs', 'none'];

export type FiscalAdapterId = 'manual' | 'hr-cis' | 'rs-esir-service' | 'ba-srp-ofs' | 'ba-fbih-tring';

/** The adapters each jurisdiction may use, and the venue_features flag that switches each on. */
export const ADAPTERS_FOR: Record<FiscalJurisdiction, readonly FiscalAdapterId[]> = {
  'ba-fbih': ['manual', 'ba-fbih-tring'],
  'ba-brcko': ['manual'],
  'ba-srp': ['manual', 'ba-srp-ofs'],
  hr: ['manual', 'hr-cis'],
  rs: ['manual', 'rs-esir-service'],
  none: ['manual'],
};
export const ADAPTER_FLAG: Record<Exclude<FiscalAdapterId, 'manual'>, string> = {
  'hr-cis': 'fiscal.hr',
  'rs-esir-service': 'fiscal.rs_esir',
  'ba-srp-ofs': 'fiscal.ba_srp_ofs',
  'ba-fbih-tring': 'fiscal.ba_fbih_tring',
};

export interface FiscalReceiptLine {
  name: string;
  quantity: number;
  unit_price_minor: number;
  /** Basis points: 1700 = 17 %. */
  tax_rate_bp: number;
  tax_label?: string;
  discount_minor: number;
  gtin?: string;
  /** The venue's stable article code for this dish and option/price variant (fiscal_articles): digits, never reused. */
  article_code?: string;
  /** Unit printed after the name; at most 2 characters on Tring. */
  unit?: string;
  /** The order line this receipt line stands for (check-level receipts). */
  order_item_id?: string;
}

export interface FiscalBuyer {
  /** 13 digits (JIB). */
  tax_id: string;
  /** 12 digits, optional. */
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
  currency: CurrencyCode;
  issued_at: string;
  cashier_label: string;
  lines: FiscalReceiptLine[];
  payments: { method: PaymentMethod; amount_minor: number }[];
  buyer_tax_id?: string;
  buyer?: FiscalBuyer;
  /** A check-level receipt (table_sessions.id) settled by several payments. */
  check_id?: string;
  payment_ids?: string[];
  note?: string;
}

/**
 * What a failed fiscal call needs from a person (and which of them stop
 * sales until a status check passes: BLOCKING_CATEGORIES).
 */
export type FiscalErrorCategory = 'paper' | 'z_required' | 'servicer' | 'link' | 'data' | 'login' | 'cash' | 'identity' | 'other';
export const BLOCKING_CATEGORIES: readonly FiscalErrorCategory[] = ['paper', 'z_required', 'servicer', 'link', 'identity'];

export type FiscalResult =
  | { status: 'issued'; receipt_number: string; verification_url?: string; qr?: string; payload: unknown }
  | { status: 'failed'; retryable: boolean; error: string; category?: FiscalErrorCategory }
  /** Must be resolved by status(), never by issuing again. */
  | { status: 'unknown'; error: string };

export type FiscalReportKind = 'x' | 'z' | 'periodic';
export type DeviceDocumentKind = 'receipt' | 'refund' | 'daily' | 'x' | 'periodic';
export interface DeviceArticle {
  code: string;
  name: string;
  unit?: string;
  /** Price including VAT, minor units. */
  price_minor: number;
  tax_group: string;
  plu?: number;
}
/** A device command that is not a receipt. Commands that change the device run at most once. */
export type DeviceCommand =
  | { kind: 'device_info' }
  | { kind: 'report'; report: FiscalReportKind; from?: string; to?: string }
  | { kind: 'cash'; direction: 'in' | 'out'; method: PaymentMethod; amount_minor: number }
  | { kind: 'duplicate'; document: DeviceDocumentKind; number?: string }
  | { kind: 'text'; text: string }
  | { kind: 'cancel' }
  | { kind: 'articles_read'; from: number; to: number; expected?: DeviceArticle[] }
  | { kind: 'articles_write'; items: DeviceArticle[] };
export type DeviceCommandKind = DeviceCommand['kind'];
export const DEVICE_COMMAND_KINDS: readonly DeviceCommandKind[] = [
  'device_info', 'report', 'cash', 'duplicate', 'text', 'cancel', 'articles_read', 'articles_write',
];
/** Commands that change nothing on the device and may be repeated. */
export const READ_ONLY_COMMANDS: readonly DeviceCommandKind[] = ['device_info', 'articles_read'];

export type DeviceCommandResult =
  | { status: 'ok'; data?: Record<string, unknown> }
  | { status: 'failed'; retryable: boolean; error: string; category?: FiscalErrorCategory }
  | { status: 'unknown'; error: string };

export interface IssueContext {
  /** Called with the device's counters before the receipt command is sent. */
  onBeforeSend?: (probe: Record<string, unknown>) => Promise<void> | void;
}
export interface StatusContext {
  request?: FiscalReceiptRequest;
  probe?: Record<string, unknown>;
}

export interface FiscalAdapter {
  id: FiscalAdapterId;
  jurisdictions: readonly FiscalJurisdiction[];
  runsIn: 'cloud' | 'agent';
  issue(req: FiscalReceiptRequest, ctx?: IssueContext): Promise<FiscalResult>;
  status(idempotencyKey: string, ctx?: StatusContext): Promise<FiscalResult>;
  health(): Promise<{ ok: boolean; detail?: string }>;
  /** Device commands (Tring only so far). */
  command?(cmd: DeviceCommand): Promise<DeviceCommandResult>;
}

export const adapterAllowed = (jurisdiction: FiscalJurisdiction, adapter: FiscalAdapterId): boolean =>
  ADAPTERS_FOR[jurisdiction].includes(adapter);
