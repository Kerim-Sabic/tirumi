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
}

export interface FiscalReceiptRequest {
  idempotency_key: string;
  venue_id: string;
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
  status(idempotencyKey: string): Promise<FiscalResult>;
  health(): Promise<{ ok: boolean; detail?: string }>;
}

export const adapterAllowed = (jurisdiction: FiscalJurisdiction, adapter: FiscalAdapterId): boolean =>
  ADAPTERS_FOR[jurisdiction].includes(adapter);
