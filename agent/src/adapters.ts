/**
 * Builds the fiscal adapter a job asks for. The job carries the connector's
 * non-secret settings; the secrets (the OFS API key, the Tring operator
 * password) are the agent's own, read from files at startup.
 *
 * Every adapter refuses configurations the phase-1 legal line does not allow
 * (production endpoints, a locked flag, a non-local address) by throwing
 * FiscalConfigError; the runner turns that into a refusal.
 */
import { createOfsAdapter } from '../../supabase/functions/_shared/fiscal/ba-srp-ofs.ts';
import { createTringAdapter } from '../../supabase/functions/_shared/fiscal/ba-fbih-tring.ts';
import { type AdapterDeps, type AdapterSettings, type FiscalAdapter, FiscalConfigError } from '../../supabase/functions/_shared/fiscal/types.ts';
import type { AdapterJob, FiscalJob } from '../../supabase/functions/connector-agent/protocol.ts';

/** Secrets held by the agent, never by the hub or the repo. */
export interface AgentSecrets {
  ofs_api_key?: string;
  tring_operator_password?: string;
}

export function settingsOf(job: AdapterJob): AdapterSettings {
  return {
    adapter: job.adapter,
    jurisdiction: job.jurisdiction,
    config: job.config ?? {},
    legal_opinion_ref: job.legal_opinion_ref,
    flag_enabled: job.flag_enabled,
  };
}

/** The adapter for a job, or a FiscalConfigError saying why this agent will not run it. */
export function buildAdapter(job: AdapterJob | FiscalJob, deps: AdapterDeps, secrets: AgentSecrets): FiscalAdapter {
  const settings = settingsOf(job);
  switch (job.adapter) {
    case 'ba-srp-ofs':
      return createOfsAdapter(settings, deps, { api_key: secrets.ofs_api_key });
    case 'ba-fbih-tring':
      return createTringAdapter(settings, deps, { operator_password: secrets.tring_operator_password });
    case 'hr-cis':
      throw new FiscalConfigError('hr-cis on the agent arrives in phase 2');
    default:
      throw new FiscalConfigError(`The adapter "${job.adapter}" does not run on the agent`);
  }
}
