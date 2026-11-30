/**
 * `ba-srp-ofs`: Republika Srpska, through the OFS P5 local API. Runs in the
 * venue agent, because the device answers on the venue's own machine
 * (http://127.0.0.1:3566) and nothing at the venue is reachable from outside.
 *
 * Facts (https://api.ofs.ba/, "last updated 18.10.2025", read 2026-11-30):
 *  - `Authorization: Bearer <apiKey>` on every call; the API key is a SECRET.
 *    It comes from the `secrets` argument (the agent reads it from a file next
 *    to its config), never from connector config and never from the repo.
 *  - Issue:  POST /api/invoices  body { invoiceRequest, print }  header RequestId
 *  - Lookup: GET  /api/invoices/request/<RequestId>  (the device remembers its
 *            last 100 requests only)
 *  - Status: GET  /api/status (tax labels, `gsc` status codes)
 *  - Alive:  GET  /api/attention
 *
 * Outcome rules (types.ts fiscalHttp):
 *  - 200 with an invoice number: issued.
 *  - 4xx: the device read the request and refused it, so nothing was issued.
 *    Failed, not retryable as it stands (429 is).
 *  - 5xx, a timeout, a reset after sending, an unreadable body: unknown. Only
 *    status() may resolve it, never a second issue().
 *  - The request never left (refused connection): failed, retryable.
 *
 * status() never answers "failed". An empty lookup or a 404 cannot prove that
 * nothing was issued: the device only keeps the last 100 requests, and an
 * invoice may have been signed and printed while the answer was lost. It stays
 * `unknown` and tells staff to read the device journal.
 *
 * Phase 1 talks to OFS's test (sandbox) environment only: config.environment
 * must be "test", and the base URL must be the venue's own machine.
 */
import { fromSufResponse, labelsFromStatus, sufRefused, sufRequestId, toSufInvoice } from './suf-invoice.ts';
import {
  type AdapterDeps, type AdapterSettings, type FiscalAdapter, type FiscalResult,
  failed, FiscalConfigError, fiscalHttp, isLocalUrl, unknown as unknownResult,
} from './types.ts';

/** The secrets this adapter needs. The agent reads them from files; they never travel in config. */
export interface OfsSecrets { api_key?: string }

export const OFS_DEFAULT_BASE_URL = 'http://127.0.0.1:3566';

/** What status() says when the device has no invoice for a request. Shown to staff. */
export const OFS_LOOKUP_EMPTY =
  'The device returned no invoice for this request. It only remembers its last 100 requests, so this does not prove that nothing was issued: staff must check the device journal before the receipt is issued again.';

const GTIN = /^[0-9]{8,14}$/;

function parseJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}

/** config.tax_labels: { "1700": "A", ... } (rate in basis points -> the device's label), or null when absent. */
function configuredLabels(v: unknown): Map<number, string> | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) throw new FiscalConfigError('ba-srp-ofs: config.tax_labels must be an object of rate (basis points) to label');
  const out = new Map<number, string>();
  for (const [k, label] of Object.entries(v as Record<string, unknown>)) {
    const bp = Number(k);
    if (!Number.isInteger(bp) || bp < 0 || typeof label !== 'string' || !label) {
      throw new FiscalConfigError(`ba-srp-ofs: config.tax_labels entry "${k}" must be a rate in basis points with a non-empty label`);
    }
    out.set(bp, label);
  }
  return out.size ? out : null;
}

export function createOfsAdapter(settings: AdapterSettings, deps: AdapterDeps, secrets: OfsSecrets = {}): FiscalAdapter {
  if (settings.jurisdiction !== 'ba-srp') {
    throw new FiscalConfigError(`ba-srp-ofs serves Republika Srpska (ba-srp) only, not "${settings.jurisdiction}"`);
  }
  const cfg = settings.config ?? {};
  if (cfg.environment !== 'test') {
    throw new FiscalConfigError('ba-srp-ofs: phase 1 talks to the OFS test environment only (config.environment must be "test")');
  }
  const base = (typeof cfg.base_url === 'string' && cfg.base_url ? cfg.base_url : OFS_DEFAULT_BASE_URL).replace(/\/+$/, '');
  if (!isLocalUrl(base)) {
    throw new FiscalConfigError(`ba-srp-ofs only talks to the device on the venue's own machine; "${base}" is not a local address`);
  }
  const apiKey = secrets.api_key;
  if (typeof apiKey !== 'string' || apiKey.trim() === '') {
    throw new FiscalConfigError('ba-srp-ofs: the OFS API key is missing (the agent reads it from its secret file)');
  }
  const defaultGtin = typeof cfg.default_gtin === 'string' && cfg.default_gtin ? cfg.default_gtin : undefined;
  if (defaultGtin !== undefined && !GTIN.test(defaultGtin)) {
    throw new FiscalConfigError('ba-srp-ofs: config.default_gtin must be 8 to 14 digits');
  }
  const print = cfg.print !== false;
  const fixedLabels = configuredLabels(cfg.tax_labels);

  const readHeaders = { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' };
  const get = (path: string) => fiscalHttp(deps, `${base}${path}`, { method: 'GET', headers: readHeaders });

  /** The device's tax labels (rate in basis points -> label): from config, else read from GET /api/status. */
  async function readLabels(): Promise<{ ok: true; labels: Map<number, string> } | { ok: false; result: FiscalResult }> {
    if (fixedLabels) return { ok: true, labels: fixedLabels };
    const r = await get('/api/status');
    // Nothing has been sent for the invoice yet, so every failure here is safe to retry.
    if (r.kind !== 'response') return { ok: false, result: failed(`OFS status could not be read before issuing; nothing was sent: ${r.error}`, true) };
    if (r.status === 401 || r.status === 403) return { ok: false, result: failed(`OFS refused the API key (${r.status})`, false) };
    if (r.status !== 200) return { ok: false, result: failed(`OFS status answered ${r.status}; nothing was sent`, true) };
    return { ok: true, labels: labelsFromStatus(parseJson(r.text)) };
  }

  return {
    id: 'ba-srp-ofs',
    jurisdictions: ['ba-srp'],
    runsIn: 'agent',

    async issue(req): Promise<FiscalResult> {
      const labels = await readLabels();
      if ('result' in labels) return labels.result;
      const mapped = toSufInvoice(req, { labels: labels.labels, defaultGtin, refundOfIssuedAt: req.refund_of_issued_at });
      if ('error' in mapped) return failed(mapped.error, false);

      const requestId = await sufRequestId(req.idempotency_key);
      const r = await fiscalHttp(deps, `${base}/api/invoices`, {
        method: 'POST',
        headers: { ...readHeaders, 'Content-Type': 'application/json; charset=UTF-8', RequestId: requestId },
        body: JSON.stringify({ invoiceRequest: mapped.invoice, print }),
      });

      if (r.kind === 'not_sent') return failed(`OFS device not reached; nothing was sent: ${r.error}`, true);
      if (r.kind === 'unknown') return unknownResult(`No answer from the OFS device after sending (${r.error}); resolve with status(), never by issuing again`);
      if (r.status >= 200 && r.status < 300) {
        const issued = fromSufResponse(parseJson(r.text));
        return issued ?? unknownResult(`OFS answered ${r.status} without an invoice number; resolve with status(), never by issuing again`);
      }
      if (r.status >= 400 && r.status < 500) return sufRefused(r.status, r.text);
      return unknownResult(`OFS answered ${r.status}: ${r.text.slice(0, 200)}; resolve with status(), never by issuing again`);
    },

    async status(idempotencyKey): Promise<FiscalResult> {
      const requestId = await sufRequestId(idempotencyKey);
      const r = await get(`/api/invoices/request/${requestId}`);
      if (r.kind !== 'response') return unknownResult(`The OFS device could not be asked (${r.error}); try again when it answers`);
      if (r.status === 200) {
        if (r.text.trim() === '') return unknownResult(OFS_LOOKUP_EMPTY);
        return fromSufResponse(parseJson(r.text)) ?? unknownResult(OFS_LOOKUP_EMPTY);
      }
      if (r.status === 404) return unknownResult(OFS_LOOKUP_EMPTY);
      return unknownResult(`OFS answered ${r.status} to the lookup: ${r.text.slice(0, 200)}`);
    },

    async health() {
      const a = await get('/api/attention');
      if (a.kind !== 'response') return { ok: false, detail: `OFS device not reachable: ${a.error}` };
      if (a.status !== 200) return { ok: false, detail: `OFS attention answered ${a.status}` };
      const s = await get('/api/status');
      if (s.kind !== 'response' || s.status !== 200) {
        return { ok: false, detail: s.kind === 'response' ? `OFS status answered ${s.status}` : `OFS status not readable: ${s.error}` };
      }
      const gsc = (parseJson(s.text) as { gsc?: unknown } | undefined)?.gsc;
      const codes = (Array.isArray(gsc) ? gsc : typeof gsc === 'string' ? [gsc] : []).map(String);
      if (codes.some((c) => c.includes('1300'))) return { ok: false, detail: 'security element missing' };
      if (codes.some((c) => c.includes('1500'))) return { ok: false, detail: 'PIN required' };
      return { ok: true, detail: 'OFS test environment' };
    },
  };
}
