import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { CheckId, CheckResult } from '../../src/grader/contract.ts';
import { runSiteChecks, type SiteInput } from '../../src/grader/checks.ts';

export const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');

export function check(input: Partial<SiteInput> & { html: string }): Record<CheckId, CheckResult> {
  const results = runSiteChecks({
    url: 'https://www.trattoria-lucca.test/',
    robotsTxt: null,
    sitemapFound: false,
    llmsTxtFound: false,
    ...input,
  });
  return Object.fromEntries(results.map((r) => [r.id, r])) as Record<CheckId, CheckResult>;
}

/** a minimal page around some head and body HTML */
export const page = (head: string, body = '') => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
