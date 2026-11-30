/**
 * The venue agent's WebSocket protocol (docs/connectors/pos-api.md, "Agent
 * WebSocket"; docs/connectors/pos-api.asyncapi.yaml).
 *
 * The agent (agent/, a small program on the venue's PC) dials OUT to
 * wss://<project>/functions/v1/connector-agent, so nothing at the venue is
 * reachable from the internet. Every frame is one JSON object with a `type`.
 *
 * Authentication: the first frame the agent sends is `hello` with its token
 * (shown once in Admin -> Connections). The hub closes the socket with 4401
 * when the token is wrong or the frame does not arrive within 10 seconds.
 * The token never travels in a URL.
 *
 * Fiscal rule: a fiscal job is sent with mode 'issue' at most once per
 * document. If the agent sees an 'issue' job for a document it already
 * started (its journal says so), it must not call issue() again: it answers
 * with status() instead. An outcome it cannot confirm is reported as
 * `unknown`, and only status() may resolve it.
 *
 * This file is imported by the hub (Deno) and by the agent (Node), so it holds
 * types and pure helpers only.
 */
import type { FiscalAdapterId, FiscalJurisdiction, FiscalReceiptRequest, FiscalResult } from '../_shared/fiscal/types.ts';

export const AGENT_PROTOCOL_VERSION = 1;
/** Close codes the hub uses. */
export const CLOSE_UNAUTHORIZED = 4401;
export const CLOSE_PROTOCOL = 4400;
export const HELLO_TIMEOUT_MS = 10_000;

/** The event envelope of phase1.md 2.8, as delivered to webhooks and agents alike. */
export interface EventEnvelope {
  event_id: string;
  type: string;
  version: number;
  venue_id: string;
  occurred_at: string;
  idempotency_key: string | null;
  aggregate: { type: string; id: string };
  payload: Record<string, unknown>;
}

export interface FiscalJob {
  document_id: string;
  connector_id: string;
  adapter: FiscalAdapterId;
  /** 'issue' at most once per document; 'status' to resolve an unknown outcome. */
  mode: 'issue' | 'status';
  jurisdiction: FiscalJurisdiction;
  config: Record<string, unknown>;
  flag_enabled: boolean;
  legal_opinion_ref: string | null;
  request: FiscalReceiptRequest;
}

// ---------------------------------------------------------------- agent -> hub

export interface HelloFrame { type: 'hello'; token: string; agent_version: string; protocol: number }
export interface AckFrame { type: 'ack'; delivery_ids: string[] }
export interface FiscalResultFrame { type: 'fiscal_result'; document_id: string; mode: 'issue' | 'status'; result: FiscalResult }
export interface HeartbeatFrame { type: 'heartbeat'; queue_depth: number }
export type AgentFrame = HelloFrame | AckFrame | FiscalResultFrame | HeartbeatFrame;

// ---------------------------------------------------------------- hub -> agent

export interface WelcomeFrame { type: 'welcome'; connector_id: string; venue_id: string; server_time: string; protocol: number }
export interface DeliveriesFrame { type: 'deliveries'; items: { delivery_id: string; envelope: EventEnvelope }[] }
export interface FiscalJobsFrame { type: 'fiscal_jobs'; jobs: FiscalJob[] }
export interface ErrorFrame { type: 'error'; code: string; message: string }
export type HubFrame = WelcomeFrame | DeliveriesFrame | FiscalJobsFrame | ErrorFrame;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Parse one frame from the agent; null when it is not a frame of this protocol. */
export function parseAgentFrame(raw: string): AgentFrame | null {
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!isObj(v) || typeof v.type !== 'string') return null;
  switch (v.type) {
    case 'hello':
      return typeof v.token === 'string' && v.token.length >= 32 && v.token.length <= 200
        ? { type: 'hello', token: v.token, agent_version: String(v.agent_version ?? ''), protocol: Number(v.protocol ?? 0) }
        : null;
    case 'ack':
      return Array.isArray(v.delivery_ids) && v.delivery_ids.every((x) => typeof x === 'string') && v.delivery_ids.length <= 500
        ? { type: 'ack', delivery_ids: v.delivery_ids as string[] }
        : null;
    case 'fiscal_result': {
      const r = v.result;
      if (typeof v.document_id !== 'string' || (v.mode !== 'issue' && v.mode !== 'status') || !isObj(r)) return null;
      if (r.status === 'issued' && typeof r.receipt_number === 'string' && r.receipt_number) {
        return { type: 'fiscal_result', document_id: v.document_id, mode: v.mode, result: r as FiscalResult };
      }
      if (r.status === 'failed' && typeof r.retryable === 'boolean' && typeof r.error === 'string') {
        return { type: 'fiscal_result', document_id: v.document_id, mode: v.mode, result: r as FiscalResult };
      }
      if (r.status === 'unknown' && typeof r.error === 'string') {
        return { type: 'fiscal_result', document_id: v.document_id, mode: v.mode, result: r as FiscalResult };
      }
      return null;
    }
    case 'heartbeat':
      return { type: 'heartbeat', queue_depth: Math.max(0, Number(v.queue_depth) || 0) };
    default:
      return null;
  }
}

/** Parse one frame from the hub; null when it is not a frame of this protocol. */
export function parseHubFrame(raw: string): HubFrame | null {
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!isObj(v) || typeof v.type !== 'string') return null;
  switch (v.type) {
    case 'welcome':
      return typeof v.connector_id === 'string' && typeof v.venue_id === 'string' ? (v as unknown as WelcomeFrame) : null;
    case 'deliveries':
      return Array.isArray(v.items) ? (v as unknown as DeliveriesFrame) : null;
    case 'fiscal_jobs':
      return Array.isArray(v.jobs) ? (v as unknown as FiscalJobsFrame) : null;
    case 'error':
      return { type: 'error', code: String(v.code ?? 'error'), message: String(v.message ?? '') };
    default:
      return null;
  }
}
