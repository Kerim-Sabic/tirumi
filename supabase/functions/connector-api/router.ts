/**
 * The open POS API over HTTP (docs/connectors/pos-api.openapi.yaml). A till
 * calls https://<project>/functions/v1/connector-api/v1/... with
 * `Authorization: Bearer <connector token>`; every write carries
 * `Idempotency-Key` (a UUID per intent, kept across retries). Each route is
 * one database function that checks the token itself.
 *
 *   POST /v1/checks                        check.open        connector_open_check
 *   GET  /v1/checks/{check_id|table:N}     check.get         connector_get_check
 *   POST /v1/orders                        order.post        connector_post_order
 *   POST /v1/menu/sync                     menu.sync         connector_menu_sync
 *   POST /v1/payments/{payment_id}/fiscal  fiscal.confirmed  connector_fiscal_confirmed
 *
 * Runtime-neutral (Request/Response only), so it is tested without Deno.
 */
export interface RpcError { code?: string; message: string; details?: string | null }
export type ApiRpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: RpcError | null }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
const problem = (status: number, code: string, message: string) => json(status, { error: { code, message } });

const IDEM = /^[A-Za-z0-9._:-]{8,128}$/;

/** Postgres error -> HTTP status and a stable code for the till. */
/** The dish ids a sold-out refusal names: DETAIL is a JSON array of menu item ids. */
export function unavailableIds(details: string | null | undefined): string[] {
  try {
    const v = JSON.parse(details ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && UUID.test(x)) : [];
  } catch {
    return [];
  }
}

export function mapError(e: RpcError): Response {
  const m = e.message ?? '';
  // A dish is sold out (the menu's own stock or availability check). Not retryable as it is: the till removes
  // the named dishes from the round and sends a new round under a new Idempotency-Key. Nothing was saved.
  if (m.startsWith('Unavailable:')) {
    return json(409, { error: { code: 'unavailable', message: m, item_ids: unavailableIds(e.details), retryable: false } });
  }
  if (m.includes('idempotency_conflict')) return problem(409, 'idempotency_conflict', 'This Idempotency-Key was used for a different request');
  if (m.includes('idempotency_in_progress')) return problem(409, 'in_progress', 'The first request with this key has not finished; retry shortly');
  switch (e.code) {
    case '28000': return problem(401, 'unauthorized', 'Invalid connector token');
    case '0A000': return problem(403, 'disabled', m);
    case '42501': return problem(403, 'forbidden', m);
    case 'P0002': return problem(404, 'not_found', m);
    case '22023':
    case '23514':
    case '22P02': return problem(422, 'invalid', m);
    case '23505': return problem(409, 'conflict', m);
    default: return problem(500, 'server_error', 'Something went wrong on our side; retry with the same Idempotency-Key');
  }
}

export async function handleApi(req: Request, rpc: ApiRpc): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*\/connector-api/, '').replace(/\/+$/, '') || '/';
  const auth = req.headers.get('authorization') ?? '';
  const token = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  if (!token) return problem(401, 'unauthorized', 'Send Authorization: Bearer <connector token>');

  const call = async (fn: string, args: Record<string, unknown>, status = 200) => {
    const { data, error } = await rpc(fn, { _connector_token: token, ...args });
    return error ? mapError(error) : json(data && (data as { replayed?: boolean }).replayed ? 200 : status, data);
  };

  if (req.method === 'GET') {
    const m = /^\/v1\/checks\/([^/]+)$/.exec(path);
    if (m) return call('connector_get_check', { _check_ref: decodeURIComponent(m[1]) });
    return problem(404, 'not_found', 'No such route');
  }
  if (req.method !== 'POST') return problem(405, 'method_not_allowed', 'Use GET or POST');

  const key = req.headers.get('idempotency-key') ?? '';
  if (!IDEM.test(key)) return problem(400, 'idempotency_key_required', 'Every write needs an Idempotency-Key header (8 to 128 characters, a UUID is best)');
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(await req.text());
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('object');
    body = parsed as Record<string, unknown>;
  } catch {
    return problem(400, 'bad_json', 'The body must be a JSON object');
  }

  if (path === '/v1/checks') {
    const table = Number(body.table_number);
    if (!Number.isInteger(table) || table < 1) return problem(422, 'invalid', 'table_number is a positive integer');
    return call('connector_open_check', { _table_number: table, _covers: body.covers ?? null, _idempotency_key: key });
  }
  if (path === '/v1/orders') {
    if (typeof body.check_ref !== 'string' || !Array.isArray(body.items)) return problem(422, 'invalid', 'Send check_ref and items[]');
    return call('connector_post_order', { _check_ref: body.check_ref, _items: body.items, _idempotency_key: key }, 201);
  }
  if (path === '/v1/menu/sync') {
    if (!Array.isArray(body.items)) return problem(422, 'invalid', 'Send items[]');
    return call('connector_menu_sync', { _items: body.items, _idempotency_key: key });
  }
  const fiscal = /^\/v1\/payments\/([^/]+)\/fiscal$/.exec(path);
  if (fiscal) {
    if (!UUID.test(fiscal[1])) return problem(422, 'invalid', 'payment_id is a UUID');
    if (typeof body.receipt_number !== 'string') return problem(422, 'invalid', 'Send receipt_number');
    return call('connector_fiscal_confirmed', { _payment_id: fiscal[1], _receipt_number: body.receipt_number, _idempotency_key: key });
  }
  return problem(404, 'not_found', 'No such route');
}
