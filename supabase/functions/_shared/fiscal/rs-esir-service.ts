/**
 * Serbia ('rs'): an approved cloud ESIR, called by API. tirumi sends items
 * and payments; the ESIR and its V-PFR compose, sign and number the receipt
 * (till-legal-routes.md section 6). Candidates named in the research:
 * eFiskalizacija.cloud (ESIR IB 1522) and FiskalAPI (ESIR IB 1609); neither's
 * API was read in full, so this adapter speaks the TaxCore/SUF invoice shape
 * (suf-invoice.ts) that those services pass through, with the paths and the
 * auth header taken from the connector config. Confirm both against the
 * chosen service's sandbox before the first call.
 *
 * Config: base_url (the service's sandbox), invoice_path (default
 * /api/v3/invoices), lookup_path (optional, with {requestId}), auth_header
 * (default Authorization, sent as "Bearer <key>"), tax_labels ({"2000":"Ђ"}),
 * default_gtin. The API key is a secret: from Vault (connector secret_ref).
 */
import { fromSufResponse, sufRefused, sufRequestId, toSufInvoice } from './suf-invoice.ts';
import {
  type AdapterDeps, type AdapterSettings, failed, type FiscalAdapter, FiscalConfigError, fiscalHttp, type FiscalResult, unknown,
} from './types.ts';

/** Hosts that are plainly production; refused in this version whatever the config says. */
const PRODUCTION_HINT = /(^|\.)(api|app|www)\.(efiskalizacija\.cloud|fiskalapi\.rs)$|suf\.purs\.gov\.rs$/i;

export function createEsirServiceAdapter(settings: AdapterSettings, deps: AdapterDeps, secrets: { api_key?: string } = {}): FiscalAdapter {
  if (settings.jurisdiction !== 'rs') throw new FiscalConfigError('rs-esir-service is for restaurants in Serbia (rs)');
  if (!settings.flag_enabled) throw new FiscalConfigError('rs-esir-service is locked: the fiscal.rs_esir flag is off');
  if (settings.config.environment !== 'test') throw new FiscalConfigError('rs-esir-service runs against a sandbox only in this version');
  const base = String(settings.config.base_url ?? '');
  let host: string;
  try {
    const u = new URL(base);
    if (u.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(u.hostname)) throw new Error('https');
    host = u.hostname;
  } catch {
    throw new FiscalConfigError('rs-esir-service needs the sandbox address in config.base_url (https)');
  }
  if (PRODUCTION_HINT.test(host)) throw new FiscalConfigError('That looks like a production ESIR address; this version uses sandboxes only');
  if (!secrets.api_key) throw new FiscalConfigError('rs-esir-service needs its API key in Vault (connector secret_ref)');

  const invoicePath = String(settings.config.invoice_path ?? '/api/v3/invoices');
  const lookupPath = settings.config.lookup_path ? String(settings.config.lookup_path) : null;
  const authHeader = String(settings.config.auth_header ?? 'Authorization');
  const labels = new Map<number, string>(Object.entries((settings.config.tax_labels ?? {}) as Record<string, string>)
    .map(([bp, label]) => [Number(bp), String(label)]));
  const headers = (requestId: string) => ({
    'Content-Type': 'application/json; charset=UTF-8',
    Accept: 'application/json',
    RequestId: requestId,
    [authHeader]: authHeader.toLowerCase() === 'authorization' ? `Bearer ${secrets.api_key}` : String(secrets.api_key),
  });
  const url = (path: string) => base.replace(/\/+$/, '') + path;

  return {
    id: 'rs-esir-service',
    jurisdictions: ['rs'],
    runsIn: 'cloud',
    async issue(req): Promise<FiscalResult> {
      const mapped = toSufInvoice(req, {
        labels, defaultGtin: settings.config.default_gtin ? String(settings.config.default_gtin) : undefined,
        refundOfIssuedAt: req.refund_of_issued_at,
      });
      if ('error' in mapped) return failed(mapped.error, false);
      const requestId = await sufRequestId(req.idempotency_key);
      const res = await fiscalHttp(deps, url(invoicePath), { method: 'POST', headers: headers(requestId), body: JSON.stringify(mapped.invoice) });
      if (res.kind === 'not_sent') return failed(res.error, true);
      if (res.kind === 'unknown') return unknown(res.error);
      if (res.status >= 200 && res.status < 300) {
        let body: unknown = null;
        try { body = JSON.parse(res.text); } catch { /* handled below */ }
        return fromSufResponse(body) ?? unknown('The ESIR answered without an invoice number');
      }
      if (res.status >= 400 && res.status < 500) return sufRefused(res.status, res.text);
      return unknown(`The ESIR answered ${res.status}`);
    },
    async status(key): Promise<FiscalResult> {
      if (!lookupPath) return unknown('This ESIR service has no lookup configured: check the receipt in its portal and resolve it by hand');
      const requestId = await sufRequestId(key);
      const res = await fiscalHttp(deps, url(lookupPath.replace('{requestId}', requestId)), { method: 'GET', headers: headers(requestId) });
      if (res.kind !== 'response') return unknown(res.error);
      if (res.status === 200 && res.text.trim()) {
        try {
          const found = fromSufResponse(JSON.parse(res.text));
          if (found) return found;
        } catch { /* not JSON */ }
      }
      // An empty or missing lookup does not prove nothing was issued.
      return unknown(`Not found by the ESIR lookup (${res.status}); check the receipt in its portal`);
    },
    async health() {
      return { ok: true, detail: 'Configured for a sandbox; reachability is seen on the first call' };
    },
  };
}
