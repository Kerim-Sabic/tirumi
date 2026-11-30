/**
 * Admin -> Connections: the calls (supabase/migrations/20261208000100_f_connectors.sql).
 * Every write takes an idempotency key kept for one intent, so a retry after a
 * dropped connection changes nothing twice.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { FiscalAdapterId, FiscalJurisdiction } from '@/contracts/fiscal';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { refreshFeatureReaders, setFeature } from '@/features/venue-features/api';

const call = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error(error.message);
  return data as T;
};

export type ConnectorKind = 'webhook' | 'agent' | 'fiscal';

export interface ConnectorSummary {
  id: string;
  kind: ConnectorKind;
  adapter: 'webhook' | 'agent' | FiscalAdapterId;
  name: string;
  enabled: boolean;
  config: Record<string, unknown>;
  agent_id: string | null;
  event_types: string[];
  has_secret: boolean;
  has_token: boolean;
  last_seen_at: string | null;
  created_at: string;
  /** For automatic fiscal adapters: whether tirumi has switched the locked flag on. */
  flag_enabled: boolean | null;
  /** For a fiscal device on a venue agent: whether it is blocked, and what the last status read found. */
  fiscal_state?: FiscalDeviceState | null;
  deliveries: { pending: number; delivered: number; dead: number; last_delivered_at: string | null };
}

/** Why the fiscal device takes no more requests (supabase/migrations/20261220000100_fiscal_adapter.sql, fiscal_device_state). */
export interface FiscalDeviceState {
  blocked?: boolean;
  category?: 'paper' | 'z_required' | 'servicer' | 'link' | 'identity';
  reason?: string;
  since?: string;
  last_ok_at?: string;
  last_info_at?: string;
  last_info?: { ibfm?: string; last_bf?: number; last_rf?: number; z_number?: number; daily_reports?: number; generation?: string } | null;
}

export interface FiscalCommandRow {
  id: string;
  kind: string;
  status: 'requested' | 'done' | 'failed' | 'unknown';
  error: string | null;
  category: string | null;
  requested_at: string;
  completed_at: string | null;
}

export interface DeadLetter {
  id: string;
  connector_id: string;
  event_type: string;
  attempts: number;
  last_error: string | null;
  last_http_status: number | null;
  created_at: string;
}

export interface FiscalAttention {
  id: string;
  payment_id: string | null;
  /** A receipt for a whole settled check (several payments). */
  check_id?: string | null;
  adapter: FiscalAdapterId;
  kind: 'receipt' | 'refund' | 'copy';
  status: 'unknown' | 'failed';
  error: string | null;
  requested_at: string;
  environment: 'test' | 'emulator' | 'production';
}

export interface ConnectorsOverview {
  jurisdiction: FiscalJurisdiction;
  pos_api_enabled: boolean;
  connectors: ConnectorSummary[];
  dead_letters: DeadLetter[];
  fiscal_attention: FiscalAttention[];
  fiscal_commands?: FiscalCommandRow[];
}

export interface SavedConnector {
  connector: ConnectorSummary;
  /** Shown once: the bearer token a till or agent uses. Null on a replay. */
  token: string | null;
  /** Shown once: the webhook signing secret (kept in Vault). Null on a replay or without Vault. */
  signing_secret: string | null;
  vault_available: boolean;
}

export const overviewKey = (venueId: string | null) => ['connectors', 'overview', venueId] as const;

export function useConnectorsOverview(venueId: string | null) {
  return useQuery({
    queryKey: overviewKey(venueId),
    queryFn: () => call<ConnectorsOverview>('admin_connectors_overview'),
    enabled: !!venueId,
    refetchInterval: 30_000,
  });
}

export function useConnectorActions(venueId: string | null) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: overviewKey(venueId) });
  return {
    async save(connector: Record<string, unknown>, key = newIdempotencyKey()): Promise<SavedConnector> {
      const r = await call<SavedConnector>('admin_save_connector', { _connector: connector, _idempotency_key: key });
      await refresh();
      return r;
    },
    async retryDelivery(deliveryId: string, key = newIdempotencyKey()) {
      await call('admin_retry_delivery', { _delivery_id: deliveryId, _idempotency_key: key });
      await refresh();
    },
    async resolveFiscal(documentId: string, outcome: 'issued' | 'not_issued', receiptNumber: string | null, reason: string,
      key = newIdempotencyKey()) {
      await call('admin_resolve_fiscal_document', {
        _document_id: documentId, _outcome: outcome, _receipt_number: receiptNumber, _reason: reason, _idempotency_key: key,
      });
      await refresh();
    },
    /** Ask the venue agent to read the fiscal device's status (it never prints); a pass clears a block. */
    async readDeviceStatus(key = newIdempotencyKey()) {
      await call('fiscal_command_request', { _command: { kind: 'device_info' }, _idempotency_key: key });
      await refresh();
    },
    /**
     * The open POS API is a product feature a manager may switch (fiscal flags are not), through the
     * same audited call as Setup → Features (admin_set_feature): one key per tap.
     */
    async setPosApi(enabled: boolean, key = newIdempotencyKey()) {
      if (!venueId) return;
      await setFeature('connector.pos_api', enabled, key);
      await refreshFeatureReaders(qc);
    },
  };
}
