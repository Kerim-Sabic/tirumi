import type { ErrorCode } from './contract.ts';

/** A failure the page can explain: carries one of the contract's error codes. */
export class GraderError extends Error {
  code: ErrorCode;
  /** the site's HTTP status for http_error */
  status?: number;
  constructor(code: ErrorCode, status?: number) {
    super(code);
    this.name = 'GraderError';
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}

/** HTTP status the API answers with for each error code. */
export const HTTP_STATUS: Record<ErrorCode, number> = {
  invalid_url: 400,
  blocked_address: 400,
  unreachable: 422,
  timeout: 422,
  too_large: 422,
  not_html: 422,
  http_error: 422,
  too_many_redirects: 422,
  rate_limited: 429,
  daily_cap: 429,
  speed_unavailable: 503,
  server_error: 500,
};
