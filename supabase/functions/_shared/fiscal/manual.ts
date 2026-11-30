/**
 * 'manual': the default everywhere, and the only adapter in the Federation of
 * BiH without a legal opinion (phase1.md 2.11). tirumi issues nothing: staff
 * ring the sale into the venue's certified fiscal device and type its receipt
 * number (fiscal_record_manual, record_payment's fiscal number, the old
 * set_order_fiscalization, or a till's fiscal.confirmed call). The adapter
 * exists so every venue has one; asked to issue, it refuses.
 */
import { failed, type FiscalAdapter } from './types.ts';

export function createManualAdapter(): FiscalAdapter {
  const refuse = async () => failed('Manual fiscalisation: ring the sale into the certified fiscal device and type its receipt number', false);
  return {
    id: 'manual',
    jurisdictions: ['ba-fbih', 'ba-srp', 'ba-brcko', 'hr', 'rs', 'none'],
    runsIn: 'cloud',
    issue: refuse,
    status: refuse,
    health: async () => ({ ok: true, detail: 'Receipts come from the venue\'s certified device' }),
  };
}
