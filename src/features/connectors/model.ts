/**
 * Pure helpers for Admin -> Connections: names, states and checks, so the
 * page stays thin and these are tested without a screen.
 */
import type { FiscalAdapterId, FiscalJurisdiction } from '@/contracts/fiscal';
import type { ConnectorsOverview, ConnectorSummary } from './api';

export const JURISDICTION_LABEL: Record<FiscalJurisdiction, string> = {
  'ba-fbih': 'Federation of BiH',
  'ba-srp': 'Republika Srpska',
  'ba-brcko': 'Brčko District',
  hr: 'Croatia',
  rs: 'Serbia',
  none: 'No fiscal rules set',
};

export const ADAPTER_LABEL: Record<FiscalAdapterId, string> = {
  manual: 'Manual: staff type the number from the certified device',
  'hr-cis': 'Croatia: Porezna uprava CIS (test service)',
  'rs-esir-service': 'Serbia: approved cloud ESIR (sandbox)',
  'ba-srp-ofs': 'Republika Srpska: OFS P5 at the venue (test)',
  'ba-fbih-tring': 'FBiH: Tring emulator rehearsal (locked)',
};

/** What the page says about fiscal receipts in each jurisdiction (never that tirumi issues FBiH receipts). */
export function fiscalExplainer(j: FiscalJurisdiction): string {
  switch (j) {
    case 'ba-fbih':
    case 'ba-brcko':
      return 'Receipts come from your certified fiscal device. Staff type its receipt number at payment, and tirumi keeps it with the payment. tirumi does not issue fiscal receipts here.';
    case 'hr':
      return 'Receipts can be fiscalised with your own certificate through the Porezna uprava service. In this version that runs against the test service only, switched on by tirumi.';
    case 'rs':
      return 'Receipts can be issued by an approved ESIR service that tirumi sends the items to. In this version that runs against a sandbox only, switched on by tirumi.';
    case 'ba-srp':
      return 'Receipts can be issued by an approved device at the venue (such as OFS P5), reached through the venue agent. In this version that runs against the test environment only, switched on by tirumi.';
    default:
      return 'No fiscal adapter applies. Payments are recorded without a fiscal receipt number.';
  }
}

/** What a blocked fiscal device needs, in a line staff can act on. */
export const BLOCKED_TITLE: Record<string, string> = {
  paper: 'The fiscal printer is out of paper or cannot print',
  z_required: 'The fiscal device needs its daily report (Z)',
  servicer: 'The fiscal device has a fault only the servicer can fix',
  link: 'The fiscal device cannot be reached',
  identity: 'This is not the fiscal device this connection was set up for',
};

export type Health = 'ok' | 'attention' | 'off';

export function connectorHealth(c: ConnectorSummary, now: Date): Health {
  if (!c.enabled) return 'off';
  if (c.deliveries.dead > 0 || c.fiscal_state?.blocked === true) return 'attention';
  if (c.kind === 'agent') {
    if (!c.last_seen_at) return 'attention';
    return now.getTime() - new Date(c.last_seen_at).getTime() > 5 * 60_000 ? 'attention' : 'ok';
  }
  if (c.kind === 'fiscal' && c.adapter !== 'manual' && c.flag_enabled === false) return 'attention';
  return 'ok';
}

export const KIND_LABEL: Record<ConnectorSummary['kind'], string> = {
  webhook: 'Till (webhook and API)',
  agent: 'Venue agent',
  fiscal: 'Fiscal',
};

/** Fiscal devices that take no more requests (paper-out, Z needed, a fault, a wrong device). */
export function blockedDevices(o: ConnectorsOverview | undefined | null): ConnectorSummary[] {
  return (o?.connectors ?? []).filter((c) => c.kind === 'fiscal' && c.enabled && c.fiscal_state?.blocked === true);
}

/** How many things need a person: dead letters, fiscal documents that are unknown or failed, and blocked fiscal devices. */
export function attentionCount(o: ConnectorsOverview | undefined | null): number {
  if (!o) return 0;
  return o.dead_letters.length + o.fiscal_attention.length + blockedDevices(o).length;
}

/**
 * The webhook address the database accepts: https only. A local http address works only in development, when the
 * database switch tirumi.allow_local_webhooks is on; the dispatcher refuses private and local targets anyway.
 */
export function webhookUrlProblem(url: string): string | null {
  const u = url.trim();
  if (!u) return 'Type the address the till gave you.';
  if (!/^https:\/\/[^/\s]+/.test(u)) return 'The address must start with https://';
  try {
    new URL(u);
  } catch {
    return 'That is not a web address.';
  }
  return null;
}

export function relativeTime(iso: string | null, now: Date): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
