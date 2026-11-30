/**
 * tirumi venue agent: entry point. Wires the config, the journal, the runner
 * and the WebSocket client.
 *
 *   node --experimental-strip-types agent/src/main.ts [path/to/agent.config.json]
 *
 * The config file (default ./agent.config.json, or TIRUMI_AGENT_CONFIG) names
 * the hub, the files that hold the secrets and the journal directory. The
 * secrets themselves (the agent token, the OFS API key, the Tring operator
 * password) are read from those files; they are never in the config, in the
 * repo, in a URL or in a log line. See agent/README.md.
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { isLocalUrl } from '../../supabase/functions/_shared/fiscal/types.ts';
import { type AgentSecrets, buildAdapter } from './adapters.ts';
import { AgentClient } from './client.ts';
import { Journal } from './journal.ts';
import { createRunner } from './runner.ts';

const AGENT_VERSION = '0.1.0';

interface AgentConfig {
  hub_url: string;
  token_file: string;
  journal_dir: string;
  ofs_api_key_file?: string;
  tring_operator_password_file?: string;
  fiscal_timeout_ms?: number;
}

const log = (message: string): void => console.log(`${new Date().toISOString()} ${message}`);

/** The config, with its paths resolved against the config file's own directory. */
function parseConfig(raw: unknown, baseDir: string): AgentConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('the config must be a JSON object');
  const c = raw as Record<string, unknown>;
  const text = (key: string, required: boolean): string | undefined => {
    const v = c[key];
    if (v === undefined || v === null || v === '') {
      if (required) throw new Error(`config: "${key}" is required`);
      return undefined;
    }
    if (typeof v !== 'string') throw new Error(`config: "${key}" must be a string`);
    return v;
  };
  const hubUrl = text('hub_url', true) as string;
  let url: URL;
  try {
    url = new URL(hubUrl);
  } catch {
    throw new Error('config: "hub_url" is not a URL');
  }
  // A plain ws:// connection would send the token unencrypted: only the developer's own machine may do that.
  if (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && isLocalUrl(hubUrl))) {
    throw new Error('config: "hub_url" must be a wss:// address (ws:// only for localhost)');
  }
  const path = (key: string, required: boolean): string | undefined => {
    const v = text(key, required);
    return v === undefined ? undefined : resolve(baseDir, v);
  };
  const timeout = c.fiscal_timeout_ms;
  if (timeout !== undefined && !(typeof timeout === 'number' && Number.isInteger(timeout) && timeout >= 1_000)) {
    throw new Error('config: "fiscal_timeout_ms" must be a whole number of at least 1000');
  }
  return {
    hub_url: hubUrl,
    token_file: path('token_file', true) as string,
    journal_dir: path('journal_dir', true) as string,
    ofs_api_key_file: path('ofs_api_key_file', false),
    tring_operator_password_file: path('tring_operator_password_file', false),
    fiscal_timeout_ms: timeout as number | undefined,
  };
}

async function readSecret(path: string, what: string): Promise<string> {
  let text: string;
  try {
    text = (await readFile(path, 'utf8')).trim();
  } catch {
    throw new Error(`cannot read the ${what} file ${path}`);
  }
  if (text === '') throw new Error(`the ${what} file ${path} is empty`);
  return text;
}

async function main(): Promise<void> {
  const configPath = resolve(process.argv[2] ?? process.env.TIRUMI_AGENT_CONFIG ?? 'agent.config.json');
  let rawConfig: unknown;
  try {
    rawConfig = JSON.parse(await readFile(configPath, 'utf8'));
  } catch (e) {
    throw new Error(`cannot read the config ${configPath}: ${e instanceof Error ? e.message : String(e)}`);
  }
  const config = parseConfig(rawConfig, dirname(configPath));

  const token = await readSecret(config.token_file, 'agent token');
  const secrets: AgentSecrets = {};
  if (config.ofs_api_key_file) secrets.ofs_api_key = await readSecret(config.ofs_api_key_file, 'OFS API key');
  if (config.tring_operator_password_file) secrets.tring_operator_password = await readSecret(config.tring_operator_password_file, 'Tring operator password');

  const journal = await Journal.open(config.journal_dir);
  if (journal.skippedLines > 0) log(`journal: ${journal.skippedLines} unreadable line(s) skipped`);

  const deps = { fetch: globalThis.fetch, now: () => new Date(), timeoutMs: config.fiscal_timeout_ms };
  const runner = createRunner({ journal, adapterFor: (job) => buildAdapter(job, deps, secrets), log });

  // A fiscal call that started before the last stop and never finished is asked about, never repeated.
  const recovered = await runner.recoverUnresolved();
  if (recovered.length > 0) log(`recovery: ${recovered.length} unfinished fiscal document(s) checked with status()`);

  // A device command that started and never finished is reported unknown, never run again.
  const recoveredCommands = await runner.recoverCommands();
  if (recoveredCommands.length > 0) log(`recovery: ${recoveredCommands.length} unfinished device command(s) reported unknown`);

  const client = new AgentClient({ hubUrl: config.hub_url, token, agentVersion: AGENT_VERSION, journal, runner, log });
  client.start();
  log(`agent ${AGENT_VERSION} started, journal ${config.journal_dir}`);

  const shutdown = (): void => {
    client.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error(`agent could not start: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
