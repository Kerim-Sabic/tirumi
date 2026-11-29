/**
 * GET /api/website-check?url=<address> -> SiteReport, or ErrorBody with
 * 400 invalid_url | blocked_address, 422 unreachable | timeout | too_large | not_html |
 * http_error (+ status) | too_many_redirects, 429 rate_limited | daily_cap (+ Retry-After),
 * 500 server_error. Logic lives in src/grader/ (service.ts, site-check.ts).
 * The private-address switch of the core functions is never set here: the guard is always on.
 */
import { clientIp, dailyCapFromEnv, handleCheck, methodNotAllowed, toResponse } from '../../src/grader/service.ts';
import { runSiteCheck } from '../../src/grader/site-check.ts';
import { createStore } from '../../src/grader/store.ts';

interface Context { ip?: string }

export default async (req: Request, context: Context): Promise<Response> => {
  if (req.method !== 'GET') return methodNotAllowed();
  const url = new URL(req.url).searchParams.get('url');
  const result = await handleCheck('site', url, clientIp(req, context?.ip), {
    store: createStore(),
    run: (u) => runSiteCheck(u),
    dailyCap: dailyCapFromEnv(process.env.GRADER_DAILY_CAP),
    salt: process.env.GRADER_SALT ?? '',
  });
  return toResponse(result);
};

export const config = { path: '/api/website-check' };
