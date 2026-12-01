/**
 * @vitest-environment node
 *
 * The Croatian and Serbian fiscal adapters refuse a payment method that has no code (review t144, section 4.4).
 * Before, a sale on account (or any method not known yet) went to CIS as 'O' and to SUF as 'Other': a legal code
 * chosen by default. Now it is refused with a clear, non-retryable error before anything is signed or sent; the
 * methods that have a code are coded exactly as before. Tring already refused (its own test is in i2-tring-adapter).
 */
import { describe, expect, it } from 'vitest';
import { cisSignerFromPkcs8, createCisAdapter, paymentMark, unmappedPaymentMethod } from '../../../supabase/functions/_shared/fiscal/hr-cis.ts';
import { sufPaymentType, toSufInvoice } from '../../../supabase/functions/_shared/fiscal/suf-invoice.ts';
import { tringPayment } from '../../../supabase/functions/_shared/fiscal/ba-fbih-tring.ts';
import type { AdapterSettings, FiscalReceiptRequest, PaymentMethod } from '../../../supabase/functions/_shared/fiscal/types.ts';

const enc = new TextEncoder();
const request = (method: string, over: Partial<FiscalReceiptRequest> = {}): FiscalReceiptRequest & { sequence_no: number } => ({
  idempotency_key: 'fiscal:pay-1:receipt', venue_id: 'v', payment_id: 'pay-1', kind: 'receipt', currency: 'EUR',
  issued_at: '2026-12-04T19:02:11.000Z', cashier_label: 'Amra',
  lines: [{ name: 'House Burger', quantity: 1, unit_price_minor: 1850, tax_rate_bp: 2500, discount_minor: 0 }],
  payments: [{ method: method as PaymentMethod, amount_minor: 1850 }],
  sequence_no: 17,
  ...over,
});
const hrSettings = (): AdapterSettings => ({
  adapter: 'hr-cis', jurisdiction: 'hr', flag_enabled: true, legal_opinion_ref: null,
  config: { environment: 'test', oib: '12345678903', premises: 'POSL1', device: '1' },
});

async function adapter(calls: string[]) {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const signer = await cisSignerFromPkcs8(pkcs8, Buffer.from(enc.encode('test certificate placeholder')).toString('base64'), 'CN=Test CA', '1');
  const fetchSpy = (async (url: string) => { calls.push(String(url)); return new Response('{}'); }) as unknown as typeof fetch;
  return createCisAdapter(hrSettings(), { fetch: fetchSpy, now: () => new Date('2026-12-04T19:02:12Z'), timeoutMs: 1000 }, { signer, newMessageId: () => 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6' });
}

describe('Croatia (hr-cis)', () => {
  it('refuses a sale on account, a voucher and a method it does not know, without signing or sending anything', async () => {
    for (const method of ['on_account', 'voucher', 'platform']) {
      const calls: string[] = [];
      const r = await (await adapter(calls)).issue(request(method));
      expect(r).toMatchObject({ status: 'failed', retryable: false, category: 'data' });
      expect((r as { error: string }).error).toContain(`"${method}"`);
      expect(calls).toHaveLength(0);
    }
  });

  it('refuses a receipt that holds an unmapped method next to a mapped one', async () => {
    const calls: string[] = [];
    const req = request('cash', { payments: [{ method: 'cash', amount_minor: 1000 }, { method: 'on_account', amount_minor: 850 }] });
    expect(unmappedPaymentMethod(req)).toBe('on_account');
    expect(await (await adapter(calls)).issue(req)).toMatchObject({ status: 'failed', retryable: false });
    expect(calls).toHaveLength(0);
  });

  it('codes cash, card and transfer exactly as before', () => {
    expect(paymentMark(request('cash'))).toBe('G');
    expect(paymentMark(request('pos_terminal'))).toBe('K');
    expect(paymentMark(request('card_online'))).toBe('K');
    expect(paymentMark(request('bank_transfer'))).toBe('T');
    expect(unmappedPaymentMethod(request('bank_transfer'))).toBeNull();
    // Mapped methods that differ on one receipt keep the old 'O' (tirumi issues a receipt per payment).
    expect(paymentMark(request('cash', { payments: [{ method: 'cash', amount_minor: 1000 }, { method: 'bank_transfer', amount_minor: 850 }] }))).toBe('O');
  });
});

describe('Serbia (SUF)', () => {
  const opts = { labels: new Map([[2500, 'A']]), defaultGtin: '00000000' };

  it('refuses a sale on account and a method it does not know, with the method named, before an invoice exists', () => {
    for (const method of ['on_account', 'platform']) {
      const r = toSufInvoice(request(method), opts);
      expect(r.ok).toBe(false);
      expect(r.ok === false && r.error).toContain(`"${method}"`);
    }
    expect(sufPaymentType('on_account')).toBeNull();
  });

  it('maps cash, card, transfer and voucher exactly as before', () => {
    expect(sufPaymentType('cash')).toBe('Cash');
    expect(sufPaymentType('pos_terminal')).toBe('Card');
    expect(sufPaymentType('card_online')).toBe('Card');
    expect(sufPaymentType('bank_transfer')).toBe('WireTransfer');
    expect(sufPaymentType('voucher')).toBe('Voucher');
    const r = toSufInvoice(request('bank_transfer'), opts);
    expect(r).toMatchObject({ ok: true, invoice: { payment: [{ paymentType: 'WireTransfer', amount: 18.5 }] } });
  });
});

describe('Federation of Bosnia and Herzegovina (Tring)', () => {
  it('already has no payment type for a sale on account', () => {
    expect(tringPayment('on_account')).toBeNull();
    expect(tringPayment('cash')).toBe('Gotovina');
  });
});
