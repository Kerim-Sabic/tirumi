/**
 * Build the FiscalAdapter for one fiscal connector. The same guards as the
 * database (supabase/migrations/20261208000100_f_connectors.sql, guard_connector)
 * run again here, so a misconfigured row can never reach a fiscal device:
 * the adapter must belong to the venue's jurisdiction, its locked flag must be
 * on, and every adapter checks its own limits (test environments only;
 * ba-fbih-tring also a legal opinion and emulator mode).
 */
import { createTringAdapter } from './ba-fbih-tring.ts';
import { createOfsAdapter } from './ba-srp-ofs.ts';
import { cisSignerFromPkcs8, createCisAdapter } from './hr-cis.ts';
import { createManualAdapter } from './manual.ts';
import { createEsirServiceAdapter } from './rs-esir-service.ts';
import {
  type AdapterDeps, type AdapterSettings, type FiscalAdapter, type FiscalAdapterId, FiscalConfigError, type FiscalJurisdiction,
  type FiscalReceiptRequest,
} from './types.ts';

/** Same table as src/contracts/fiscal.ts ADAPTERS_FOR (contract-compat.test.ts compares them). */
export const ADAPTERS_FOR: Record<FiscalJurisdiction, readonly FiscalAdapterId[]> = {
  'ba-fbih': ['manual', 'ba-fbih-tring'],
  'ba-brcko': ['manual'],
  'ba-srp': ['manual', 'ba-srp-ofs'],
  hr: ['manual', 'hr-cis'],
  rs: ['manual', 'rs-esir-service'],
  none: ['manual'],
};

/** What Vault holds for a connector (JSON under its secret_ref). Never in config, never in the repository. */
export interface AdapterSecrets {
  api_key?: string;
  /** PKCS#8 RSA private key, DER, base64 (hr-cis). */
  private_key_pkcs8?: string;
  /** The certificate, DER, base64 (hr-cis). */
  certificate?: string;
}

export interface BuildOptions {
  secrets?: AdapterSecrets;
  /** The request a document was issued with (hr-cis re-delivers it on status()). */
  requestFor?: (idempotencyKey: string) => FiscalReceiptRequest | undefined;
}

const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function buildAdapter(settings: AdapterSettings, deps: AdapterDeps, opts: BuildOptions = {}): Promise<FiscalAdapter> {
  const allowed = ADAPTERS_FOR[settings.jurisdiction];
  if (!allowed || !allowed.includes(settings.adapter)) {
    throw new FiscalConfigError(`The ${settings.adapter} adapter does not apply to a restaurant in ${settings.jurisdiction}`);
  }
  if (settings.adapter !== 'manual' && !settings.flag_enabled) {
    throw new FiscalConfigError(`The ${settings.adapter} adapter is locked: its flag is off`);
  }
  const secrets = opts.secrets ?? {};
  switch (settings.adapter) {
    case 'manual':
      return createManualAdapter();
    case 'hr-cis': {
      if (!secrets.private_key_pkcs8 || !secrets.certificate) {
        throw new FiscalConfigError('hr-cis needs the restaurant\'s certificate and key in Vault (connector secret_ref)');
      }
      const signer = await cisSignerFromPkcs8(fromB64(secrets.private_key_pkcs8), secrets.certificate,
        String(settings.config.cert_issuer ?? ''), String(settings.config.cert_serial ?? ''));
      return createCisAdapter(settings, deps, { signer, requestFor: opts.requestFor });
    }
    case 'rs-esir-service':
      return createEsirServiceAdapter(settings, deps, { api_key: secrets.api_key });
    case 'ba-srp-ofs':
      return createOfsAdapter(settings, deps, { api_key: secrets.api_key });
    case 'ba-fbih-tring':
      return createTringAdapter(settings, deps);
    default:
      throw new FiscalConfigError(`Unknown fiscal adapter ${String(settings.adapter)}`);
  }
}
