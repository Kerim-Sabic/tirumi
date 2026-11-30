/**
 * One dispatcher run (phase1.md 3F item 4), runtime-neutral so it is tested
 * without Deno or a network:
 *
 *   1. connector_dispatch_claim() leases due webhook deliveries and cloud
 *      fiscal jobs (and fans new domain_events out, marks lost fiscal
 *      answers 'unknown'); FOR UPDATE SKIP LOCKED keeps two runs apart.
 *   2. Each webhook gets one signed POST; the answer goes back through
 *      connector_delivery_result(), which backs off (30 s doubling, 6 h cap)
 *      and dead-letters after 12 attempts.
 *   3. Each fiscal job runs the adapter once: 'issue' at most once per
 *      document, 'status' to resolve an unknown one; the result goes back
 *      through fiscal_record_result(). A job never turns into a second issue
 *      here: whatever the adapter could not confirm is recorded as unknown.
 */
import { buildAdapter, type AdapterSecrets } from '../_shared/fiscal/registry.ts';
import {
  type AdapterDeps, type FiscalAdapterId, FiscalConfigError, type FiscalJurisdiction, type FiscalReceiptRequest, type FiscalResult,
} from '../_shared/fiscal/types.ts';
import { SIGNATURE_HEADER, signPayload } from './signature.ts';
import { TARGET_REFUSED, webhookTargetProblem } from './target.ts';

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

export interface ClaimedDelivery {
  delivery_id: string;
  connector_id: string;
  attempt: number;
  url: string;
  secret_ref: string | null;
  envelope: { event_id: string; type: string } & Record<string, unknown>;
}
export interface ClaimedFiscalJob {
  document_id: string;
  connector_id: string;
  adapter: FiscalAdapterId;
  mode: 'issue' | 'status';
  jurisdiction: FiscalJurisdiction;
  config: Record<string, unknown>;
  secret_ref: string | null;
  flag_enabled: boolean;
  legal_opinion_ref: string | null;
  request: FiscalReceiptRequest;
}
interface Claim { published: number; marked_unknown: number; dead: number; deliveries: ClaimedDelivery[]; fiscal_jobs: ClaimedFiscalJob[] }

export interface DispatchDeps {
  rpc: Rpc;
  fetch: typeof fetch;
  now: () => Date;
  /** A Vault secret by its id (connector_read_secret); null when absent. */
  readSecret: (ref: string) => Promise<string | null>;
  /** Per-call timeout for webhooks and fiscal calls (ms). */
  timeoutMs?: number;
  /**
   * Allow http:// and local or private webhook addresses. Development and tests only: index.ts sets it from
   * CONNECTOR_ALLOW_LOCAL=1. Production refuses such addresses (target.ts).
   */
  allowLocalTargets?: boolean;
  /** How many webhook POSTs run at once. */
  concurrency?: number;
  log?: (msg: string, extra?: Record<string, unknown>) => void;
}

export interface DispatchSummary {
  published: number;
  marked_unknown: number;
  delivered: number;
  failed: number;
  fiscal: Record<string, number>;
}

/** Seconds to wait after n failed attempts: the same curve as public.connector_backoff(). */
export const backoffSeconds = (attempts: number): number => Math.min(30 * 2 ** (Math.max(attempts, 1) - 1), 21600);
export const MAX_ATTEMPTS = 12;

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>): Promise<void> {
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  });
  await Promise.all(workers);
}

export async function deliverWebhook(deps: DispatchDeps, d: ClaimedDelivery):
  Promise<{ ok: boolean; status?: number; error?: string; refused?: boolean }> {
  // Refused before any secret is read or any request is made. A refusal is not retried (see runDispatch).
  const refusal = webhookTargetProblem(d.url, deps.allowLocalTargets === true);
  if (refusal) return { ok: false, error: refusal, refused: true };
  const secret = d.secret_ref ? await deps.readSecret(d.secret_ref) : null;
  if (!secret) return { ok: false, error: 'The webhook has no signing secret in Vault' };
  const body = JSON.stringify(d.envelope);
  const signature = await signPayload(secret, body, deps.now().getTime() / 1000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), deps.timeoutMs ?? 10_000);
  try {
    const res = await deps.fetch(d.url, {
      method: 'POST',
      signal: ctrl.signal,
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'tirumi-connectors/1',
        [SIGNATURE_HEADER]: signature,
        'X-Tirumi-Event-Id': d.envelope.event_id,
        'X-Tirumi-Event-Type': d.envelope.type,
        'X-Tirumi-Delivery-Id': d.delivery_id,
        'X-Tirumi-Attempt': String(d.attempt),
        'Idempotency-Key': d.envelope.event_id,
      },
      body,
    });
    await res.body?.cancel().catch(() => undefined);
    return res.status >= 200 && res.status < 300 ? { ok: true, status: res.status } : { ok: false, status: res.status, error: `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

export async function runFiscalJob(deps: DispatchDeps, job: ClaimedFiscalJob): Promise<FiscalResult> {
  let secrets: AdapterSecrets = {};
  if (job.secret_ref) {
    const raw = await deps.readSecret(job.secret_ref);
    if (raw) {
      try { secrets = JSON.parse(raw) as AdapterSecrets; } catch { secrets = { api_key: raw }; }
    }
  }
  const adapterDeps: AdapterDeps = { fetch: deps.fetch, now: deps.now, timeoutMs: deps.timeoutMs ?? 15_000 };
  let adapter;
  try {
    adapter = await buildAdapter({
      adapter: job.adapter, jurisdiction: job.jurisdiction, config: job.config ?? {},
      legal_opinion_ref: job.legal_opinion_ref, flag_enabled: job.flag_enabled,
    }, adapterDeps, { secrets, requestFor: (k) => (k === job.request.idempotency_key ? job.request : undefined) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // A configuration problem was found before anything was sent.
    if (job.mode === 'issue') return { status: 'failed', retryable: false, error: msg };
    return { status: 'unknown', error: msg };
  }
  try {
    return job.mode === 'issue' ? await adapter.issue(job.request) : await adapter.status(job.request.idempotency_key);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (e instanceof FiscalConfigError && job.mode === 'issue') return { status: 'failed', retryable: false, error: msg };
    // We cannot tell how far a call that threw got: unknown, never a blind retry.
    return { status: 'unknown', error: msg };
  }
}

export async function runDispatch(deps: DispatchDeps, opts: { limit?: number; leaseSeconds?: number } = {}): Promise<DispatchSummary> {
  const claim = (await deps.rpc('connector_dispatch_claim', { _limit: opts.limit ?? 50, _lease_seconds: opts.leaseSeconds ?? 120 })) as Claim;
  const summary: DispatchSummary = { published: claim.published ?? 0, marked_unknown: claim.marked_unknown ?? 0, delivered: 0, failed: 0, fiscal: {} };

  await pool(claim.deliveries ?? [], deps.concurrency ?? 8, async (d) => {
    const r = await deliverWebhook(deps, d);
    if (r.ok) summary.delivered++; else summary.failed++;
    if (r.refused) {
      // Not a delivery problem: the address itself is refused. It goes to dead letters at once, with the reason.
      await deps.rpc('connector_delivery_refuse', { _delivery_id: d.delivery_id, _error: r.error ?? TARGET_REFUSED });
      return;
    }
    await deps.rpc('connector_delivery_result', { _delivery_id: d.delivery_id, _ok: r.ok, _error: r.error ?? null, _http_status: r.status ?? null });
  });

  for (const job of claim.fiscal_jobs ?? []) {
    const result = await runFiscalJob(deps, job);
    summary.fiscal[result.status] = (summary.fiscal[result.status] ?? 0) + 1;
    try {
      await deps.rpc('fiscal_record_result', { _fiscal_document_id: job.document_id, _result: result, _mode: job.mode });
    } catch (e) {
      // The answer could not be stored: the lease runs out and the document becomes unknown, never re-issued.
      deps.log?.('fiscal result not recorded', { document_id: job.document_id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return summary;
}
