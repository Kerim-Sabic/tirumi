/**
 * The invoice shape of the TaxCore / SUF family of fiscal systems: Serbia's
 * ESIR + V-PFR/L-PFR, and Republika Srpska's, which uses the same model (an
 * approved ESIR and PFR; OFS P5 is one such device). Shared by the
 * `rs-esir-service` and `ba-srp-ofs` adapters.
 *
 * Field names follow the OFS P5 API documentation (https://api.ofs.ba/,
 * "last updated 18.10.2025", read 2026-11-30): invoiceType, transactionType,
 * payment[{paymentType, amount}], cashier, buyerId, referentDocumentNumber,
 * referentDocumentDT, items[{name, gtin, quantity, unitPrice, labels,
 * totalAmount, discountAmount}]; the answer carries invoiceNumber,
 * verificationUrl, verificationQRCode, totalAmount and sdcDateTime.
 *
 * We send items and payments only; the approved ESIR composes, signs and
 * renders the receipt (till-legal-routes.md section 3 and 6).
 */
import { decimal2, failed, type FiscalReceiptLine, type FiscalReceiptRequest, type FiscalResult, issued, lineTotalMinor, type PaymentMethod } from './types.ts';

export type SufPaymentType = 'Cash' | 'Card' | 'Check' | 'WireTransfer' | 'Voucher' | 'MobileMoney' | 'Other';

export interface SufInvoiceItem {
  name: string;
  gtin: string;
  quantity: number;
  unitPrice: number;
  labels: string[];
  totalAmount: number;
  discountAmount?: number;
}

export interface SufInvoiceRequest {
  invoiceType: 'Normal';
  transactionType: 'Sale' | 'Refund';
  payment: { paymentType: SufPaymentType; amount: number }[];
  cashier: string;
  buyerId?: string;
  referentDocumentNumber?: string;
  referentDocumentDT?: string;
  items: SufInvoiceItem[];
}

/** The SUF payment type of a method, or null when it has none (a sale on account, a method not known yet): the receipt is refused, never coded 'Other'. */
export function sufPaymentType(m: PaymentMethod): SufPaymentType | null {
  switch (m) {
    case 'cash': return 'Cash';
    case 'pos_terminal':
    case 'card_online': return 'Card';
    case 'bank_transfer': return 'WireTransfer';
    case 'voucher': return 'Voucher';
    default: return null;
  }
}

/** Money as the API wants it (a JSON number with 2 decimals), from integer minor units. */
const money = (minor: number): number => Number(decimal2(minor));

/**
 * The RequestId header: "maximum length is 32 alphanumeric characters" (OFS).
 * Derived from our idempotency key, so the same document always asks with the
 * same id and status() can look it up.
 */
export async function sufRequestId(idempotencyKey: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(idempotencyKey));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/**
 * The tax labels a device accepts, from its status answer (OFS: GET /api/status,
 * `currentTaxRates.taxCategories[].taxRates[] {rate, label}`), as rate in basis
 * points -> label. Labels are defined by the tax administration and differ per
 * device configuration; never hard-code them.
 */
export function labelsFromStatus(status: unknown): Map<number, string> {
  const out = new Map<number, string>();
  const cats = (status as { currentTaxRates?: { taxCategories?: unknown[] } })?.currentTaxRates?.taxCategories;
  if (!Array.isArray(cats)) return out;
  for (const c of cats) {
    const rates = (c as { taxRates?: unknown[] })?.taxRates;
    if (!Array.isArray(rates)) continue;
    for (const r of rates) {
      const rate = Number((r as { rate?: unknown }).rate);
      const label = (r as { label?: unknown }).label;
      if (Number.isFinite(rate) && typeof label === 'string' && label && !out.has(Math.round(rate * 100))) {
        out.set(Math.round(rate * 100), label);
      }
    }
  }
  return out;
}

export interface SufMapOptions {
  /** Rate (basis points) -> label, from the device or the connector config. */
  labels: Map<number, string>;
  /** GTIN to send for lines without one (the API requires 8 to 14 characters). From connector config. */
  defaultGtin?: string;
  /** For refunds: when the original receipt was issued (referentDocumentDT). */
  refundOfIssuedAt?: string;
}

const GTIN = /^[0-9]{8,14}$/;

/** Our request as a SUF invoice, or the reason it cannot be sent (a failure that no retry would fix). */
export function toSufInvoice(req: FiscalReceiptRequest, opts: SufMapOptions):
  { ok: true; invoice: SufInvoiceRequest } | { ok: false; error: string } {
  if (req.lines.length === 0) return { ok: false, error: 'The receipt has no lines' };
  const items: SufInvoiceItem[] = [];
  for (const l of req.lines) {
    const label = l.tax_label || opts.labels.get(l.tax_rate_bp);
    if (!label) return { ok: false, error: `No tax label for ${l.tax_rate_bp / 100} % on this device (line "${l.name}")` };
    const gtin = l.gtin || opts.defaultGtin;
    if (!gtin || !GTIN.test(gtin)) return { ok: false, error: `Line "${l.name}" has no GTIN (8 to 14 digits) and the connector sets no default_gtin` };
    items.push(sufItem(l, label, gtin));
  }
  const itemsTotal = req.lines.reduce((s, l) => s + lineTotalMinor(l), 0);
  const paid = req.payments.reduce((s, p) => s + p.amount_minor, 0);
  if (itemsTotal !== paid) {
    return { ok: false, error: `Lines come to ${decimal2(itemsTotal)} but payments to ${decimal2(paid)}` };
  }
  const payment: SufInvoiceRequest['payment'] = [];
  for (const p of req.payments) {
    const paymentType = sufPaymentType(p.method);
    if (!paymentType) return { ok: false, error: `SUF has no payment type set for "${p.method}" (cash, card, transfer and voucher only): the invoice was not sent` };
    payment.push({ paymentType, amount: money(p.amount_minor) });
  }
  const invoice: SufInvoiceRequest = {
    invoiceType: 'Normal',
    transactionType: req.kind === 'refund' ? 'Refund' : 'Sale',
    payment,
    cashier: (req.cashier_label || 'tirumi').slice(0, 50),
    items,
  };
  if (req.buyer_tax_id) invoice.buyerId = req.buyer_tax_id.slice(0, 20);
  if (req.kind === 'refund') {
    if (!req.refund_of_receipt || !opts.refundOfIssuedAt) {
      return { ok: false, error: 'A refund needs the original receipt number and time' };
    }
    invoice.referentDocumentNumber = req.refund_of_receipt;
    invoice.referentDocumentDT = opts.refundOfIssuedAt;
  }
  return { ok: true, invoice };
}

function sufItem(l: FiscalReceiptLine, label: string, gtin: string): SufInvoiceItem {
  const item: SufInvoiceItem = {
    name: l.name.slice(0, 2048),
    gtin,
    quantity: Math.round(l.quantity * 1000) / 1000,
    unitPrice: money(l.unit_price_minor),
    labels: [label],
    totalAmount: money(lineTotalMinor(l)),
  };
  if (l.discount_minor) item.discountAmount = money(l.discount_minor);
  return item;
}

/** A 200 answer with an invoice number is an issued receipt; anything else is not. */
export function fromSufResponse(body: unknown): FiscalResult | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== 'object') return null;
  const inv = (typeof b.invoiceNumber === 'string' ? b : (b.invoiceResponse as Record<string, unknown> | undefined)) ?? null;
  if (!inv || typeof inv.invoiceNumber !== 'string' || !inv.invoiceNumber) return null;
  return issued(inv.invoiceNumber, {
    invoiceNumber: inv.invoiceNumber,
    invoiceCounter: inv.invoiceCounter ?? null,
    totalAmount: inv.totalAmount ?? null,
    sdcDateTime: inv.sdcDateTime ?? null,
    requestedBy: inv.requestedBy ?? null,
    signedBy: inv.signedBy ?? null,
  }, {
    verification_url: typeof inv.verificationUrl === 'string' ? inv.verificationUrl : undefined,
    qr: typeof inv.verificationQRCode === 'string' ? inv.verificationQRCode : undefined,
  });
}

/** A 4xx answer: the request was read and refused, so nothing was issued. Not retryable as is. */
export const sufRefused = (status: number, text: string): FiscalResult =>
  failed(`Refused (${status}): ${text.slice(0, 300)}`, status === 429);
