import { withCurrency } from '@/lib/pack-locale';

/** Minor units as the app shows money everywhere ("12.50 KM"). */
export const km = (minor: number | null | undefined): string => withCurrency(((minor ?? 0) / 100).toFixed(2));

/** "12.50" or "12,5" typed by a person → minor units, or null. */
export function parseAmount(text: string): number | null {
  const t = text.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
  const [whole, frac = ''] = t.split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
}

export const METHOD_LABEL: Record<string, string> = {
  cash: 'Cash', pos_terminal: 'Card terminal', bank_transfer: 'Bank transfer', voucher: 'Voucher', on_account: 'On account', card_online: 'Card online',
};

export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
