/**
 * GET /api/website-check/speed?url=<address> -> SpeedReport (PageSpeed Insights, mobile),
 * or ErrorBody: 400 invalid_url | blocked_address, 429 rate_limited | daily_cap
 * (+ Retry-After), 503 speed_unavailable (PSI error, quota, 45 s timeout, or the site
 * cannot be reached), 500 server_error. PSI_API_KEY is optional (low quota without it).
 * Synchronous: Netlify allows 60 s for synchronous functions; PSI gets 45 s of it.
 */
import { clientIp, dailyCapFromEnv, handleCheck, methodNotAllowed, toResponse } from '../../src/grader/service.ts';
import { runSpeedCheck } from '../../src/grader/psi.ts';
import { createStore } from '../../src/grader/store.ts';

interface Context { ip?: string }

export default async (req: Request, context: Context): Promise<Response> => {
  if (req.method !== 'GET') return methodNotAllowed();
  const url = new URL(req.url).searchParams.get('url');
  const result = await handleCheck('speed', url, clientIp(req, context?.ip), {
    store: createStore(),
    run: (u) => runSpeedCheck(u, { apiKey: process.env.PSI_API_KEY || undefined }),
    dailyCap: dailyCapFromEnv(process.env.GRADER_DAILY_CAP),
    salt: process.env.GRADER_SALT ?? '',
  });
  return toResponse(result);
};

export const config = { path: '/api/website-check/speed' };
