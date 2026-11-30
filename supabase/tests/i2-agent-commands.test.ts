/** @vitest-environment node */
/**
 * The venue agent and the hub with the new job modes (task t122, G18): device commands travel as
 * `device_commands` / `command_result` next to the old `fiscal_jobs` / `fiscal_result`, which keep working
 * (supabase/tests/f-agent.test.ts is unchanged for them). A command that changes the device runs at most once.
 * The device counters recorded before a receipt are written to the journal first, so a receipt whose outcome
 * is unknown after a restart is settled by counting, not by guessing.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAdapter } from '../../agent/src/adapters';
import { AgentClient, type SocketEvent, type SocketLike, type Timers } from '../../agent/src/client';
import { Journal } from '../../agent/src/journal';
import { createRunner } from '../../agent/src/runner';
import { createTringAdapter } from '../functions/_shared/fiscal/ba-fbih-tring';
import {
  type AdapterDeps, type AdapterSettings, type DeviceCommand, type DeviceCommandResult, type FiscalAdapter, FiscalConfigError,
  type FiscalReceiptRequest, type FiscalResult,
} from '../functions/_shared/fiscal/types';
import { createHubSession, REPUSH_AFTER_MS } from '../functions/connector-agent/hub';
import {
  AGENT_PROTOCOL_VERSION, type DeviceCommandJob, type FiscalJob, parseAgentFrame, parseHubFrame,
} from '../functions/connector-agent/protocol';

const TOKEN = `t${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '')}`;
const VENUE = '5b0c1d2e-0000-4000-8000-0000000000aa';
const DOC = '5b0c1d2e-0000-4000-8000-000000000001';
const CMD = '5b0c1d2e-0000-4000-8000-0000000000c1';

const commandJob = (over: Partial<DeviceCommandJob> = {}): DeviceCommandJob => ({
  command_id: CMD, connector_id: '5b0c1d2e-0000-4000-8000-0000000000cc', adapter: 'ba-fbih-tring', jurisdiction: 'ba-fbih',
  config: { emulator: true }, flag_enabled: true, legal_opinion_ref: 'PU-OPINION-2026-0001', command: { kind: 'report', report: 'z' }, ...over,
});

function fiscalJob(over: Partial<FiscalJob> = {}): FiscalJob {
  return {
    document_id: DOC, connector_id: '5b0c1d2e-0000-4000-8000-0000000000cc', adapter: 'ba-fbih-tring', mode: 'issue', jurisdiction: 'ba-fbih',
    config: { emulator: true, vat_payer: true, generation: '3.5', identity: { ibfm: 'ZZ000001' } }, flag_enabled: true, legal_opinion_ref: 'PU-OPINION-2026-0001',
    request: {
      idempotency_key: 'payment-0001:receipt', venue_id: VENUE, payment_id: '5b0c1d2e-0000-4000-8000-0000000000bb', kind: 'receipt', currency: 'BAM',
      issued_at: '2026-12-01T10:00:00Z', cashier_label: 'Konobar 1',
      lines: [{ name: 'Kafa', quantity: 2, unit_price_minor: 250, tax_rate_bp: 1700, discount_minor: 0, article_code: '1000001' }],
      payments: [{ method: 'cash', amount_minor: 500 }],
    } as FiscalReceiptRequest,
    ...over,
  };
}

/** An adapter that counts what it is asked; `command` is optional on purpose. */
function fake(over: { command?: (c: DeviceCommand) => Promise<DeviceCommandResult>; noCommand?: boolean; issue?: (r: FiscalReceiptRequest, ctx?: unknown) => Promise<FiscalResult> } = {}) {
  const calls = { command: 0, kinds: [] as string[], issue: 0, status: 0, statusCtx: [] as unknown[] };
  const adapter: FiscalAdapter = {
    id: 'ba-fbih-tring', jurisdictions: ['ba-fbih'], runsIn: 'agent',
    issue: async (r, ctx) => { calls.issue += 1; return over.issue ? over.issue(r, ctx) : { status: 'issued', receipt_number: 'R-1', payload: {} }; },
    status: async (_k, ctx) => { calls.status += 1; calls.statusCtx.push(ctx); return { status: 'unknown', error: 'not found' }; },
    health: async () => ({ ok: true }),
    ...(over.noCommand ? {} : { command: async (c: DeviceCommand) => { calls.command += 1; calls.kinds.push(c.kind); return over.command ? over.command(c) : { status: 'ok', data: { kind: c.kind } }; } }),
  };
  return { adapter, calls };
}

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'tirumi-agent-i2-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

// ------------------------------------------------------------------- protocol

describe('protocol: the new frames, and the old ones unchanged', () => {
  it('parses device_commands from the hub and command_result from the agent; refuses malformed ones', () => {
    expect(parseHubFrame(JSON.stringify({ type: 'device_commands', commands: [commandJob()] }))).toMatchObject({ type: 'device_commands' });
    expect(parseHubFrame(JSON.stringify({ type: 'device_commands', commands: 'x' }))).toBeNull();
    const ok = { type: 'command_result', command_id: CMD, result: { status: 'ok', data: { a: 1 } } };
    expect(parseAgentFrame(JSON.stringify(ok))).toEqual(ok);
    expect(parseAgentFrame(JSON.stringify({ ...ok, result: { status: 'ok' } }))).toMatchObject({ type: 'command_result' });
    expect(parseAgentFrame(JSON.stringify({ ...ok, result: { status: 'failed', retryable: false, error: 'x', category: 'paper' } }))).toMatchObject({ type: 'command_result' });
    expect(parseAgentFrame(JSON.stringify({ ...ok, result: { status: 'unknown', error: 'x' } }))).toMatchObject({ type: 'command_result' });
    for (const bad of [{ ...ok, command_id: 5 }, { ...ok, result: { status: 'failed' } }, { ...ok, result: { status: 'ok', data: 'x' } }, { ...ok, result: { status: 'maybe' } }, { type: 'command_result' }]) {
      expect(parseAgentFrame(JSON.stringify(bad)), JSON.stringify(bad)).toBeNull();
    }
    // The receipt frames of phase 1 are what they were.
    expect(parseAgentFrame(JSON.stringify({ type: 'fiscal_result', document_id: DOC, mode: 'status', result: { status: 'issued', receipt_number: '5', payload: {} } }))).toMatchObject({ type: 'fiscal_result' });
    expect(parseHubFrame(JSON.stringify({ type: 'fiscal_jobs', jobs: [fiscalJob()] }))).toMatchObject({ type: 'fiscal_jobs' });
    expect(parseAgentFrame(JSON.stringify({ type: 'fiscal_result', document_id: DOC, mode: 'issue', result: { status: 'issued' } }))).toBeNull();
  });
});

// -------------------------------------------------------------------- journal

describe('journal: probes and commands survive a restart', () => {
  it('writes the probe and cmd_started to disk, and the result doubles as the queued frame', async () => {
    const j = await Journal.open(dir);
    await j.recordProbe(DOC, { generation: '3.5', kind: 'receipt', lastBF: 2040, expectedMinor: 500 });
    await j.recordCommandStarted(commandJob());
    const disk = await readFile(join(dir, 'fiscal.jsonl'), 'utf8');
    expect(disk).toContain('"t":"probe"');
    expect(disk).toContain('"t":"cmd_started"');
    expect(j.unresolvedCommands().map((c) => c.command_id)).toEqual([CMD]);
    expect(j.depth()).toBe(1);

    const again = await Journal.open(dir);
    expect(again.state(DOC)?.probe).toMatchObject({ lastBF: 2040 });
    expect(again.commandState(CMD)).toMatchObject({ started: true });
    expect(again.unresolvedCommands()).toHaveLength(1);

    const frame = await again.recordCommandResult(CMD, { status: 'ok', data: { report: 'z' } });
    expect(frame).toEqual({ type: 'command_result', command_id: CMD, result: { status: 'ok', data: { report: 'z' } } });
    expect(again.unresolvedCommands()).toHaveLength(0);
    expect(again.pending().map((p) => p.frame)).toEqual([frame]);
    const third = await Journal.open(dir);
    expect(third.pending().map((p) => p.frame)).toEqual([frame]); // still waiting for the socket
    await third.markSent(third.pending()[0].id);
    expect((await Journal.open(dir)).pending()).toHaveLength(0);
  });
});

// --------------------------------------------------------------------- runner

describe('runner: device commands run once', () => {
  it('runs the adapter once and reports the answer; the same job again is answered from the journal', async () => {
    const f = fake();
    const journal = await Journal.open(dir);
    const runner = createRunner({ journal, adapterFor: () => f.adapter });
    const frame = await runner.runCommand(commandJob());
    expect(frame).toEqual({ type: 'command_result', command_id: CMD, result: { status: 'ok', data: { kind: 'report' } } });
    expect(await runner.runCommand(commandJob())).toMatchObject({ result: { status: 'ok' } });
    expect(f.calls.command).toBe(1);
    expect(journal.pending()).toHaveLength(2); // the result, and its replay, both waiting for the socket
  });

  it('writes cmd_started to disk BEFORE the adapter is called', async () => {
    let seen = '';
    const f = fake({ command: async () => { seen = await readFile(join(dir, 'fiscal.jsonl'), 'utf8'); return { status: 'ok' }; } });
    await createRunner({ journal: await Journal.open(dir), adapterFor: () => f.adapter }).runCommand(commandJob());
    expect(seen).toContain('"t":"cmd_started"');
    expect(seen).not.toContain('"t":"cmd_result"');
  });

  it('a command that started and never answered is reported unknown after a restart, and is NEVER run again, not even if the hub sends it again', async () => {
    const first = fake({ command: () => new Promise<DeviceCommandResult>(() => undefined) });
    const journalA = await Journal.open(dir);
    void createRunner({ journal: journalA, adapterFor: () => first.adapter }).runCommand(commandJob());
    await vi.waitFor(() => expect(first.calls.command).toBe(1));

    const journalB = await Journal.open(dir);
    const second = fake();
    const runnerB = createRunner({ journal: journalB, adapterFor: () => second.adapter });
    const recovered = await runnerB.recoverCommands();
    expect(recovered).toHaveLength(1);
    expect(recovered[0].result).toMatchObject({ status: 'unknown' });
    expect((recovered[0].result as { error: string }).error).toContain('not run again');
    expect(await runnerB.runCommand(commandJob())).toMatchObject({ result: { status: 'unknown' } });
    expect(second.calls.command).toBe(0);
    expect(first.calls.command + second.calls.command).toBe(1);
  });

  it('a read (device_info) that never answered may be asked again; recovery leaves it to the hub', async () => {
    const first = fake({ command: () => new Promise<DeviceCommandResult>(() => undefined) });
    const info = commandJob({ command: { kind: 'device_info' } });
    void createRunner({ journal: await Journal.open(dir), adapterFor: () => first.adapter }).runCommand(info);
    await vi.waitFor(() => expect(first.calls.command).toBe(1));
    const journalB = await Journal.open(dir);
    const second = fake();
    const runnerB = createRunner({ journal: journalB, adapterFor: () => second.adapter });
    expect(await runnerB.recoverCommands()).toEqual([]);
    expect(await runnerB.runCommand(info)).toMatchObject({ result: { status: 'ok' } });
    expect(second.calls.command).toBe(1);
  });

  it('an adapter without commands, or a refused configuration, answers failed and leaves no command state', async () => {
    const journal = await Journal.open(dir);
    const none = fake({ noCommand: true });
    expect(await createRunner({ journal, adapterFor: () => none.adapter }).runCommand(commandJob())).toMatchObject({ result: { status: 'failed', retryable: false } });
    expect((await createRunner({ journal, adapterFor: () => { throw new FiscalConfigError('locked'); } }).runCommand(commandJob())).result).toMatchObject({ status: 'failed', error: expect.stringContaining('Refused by the agent') });
    expect(journal.commandState(CMD)).toBeUndefined();
    expect(journal.pending()).toHaveLength(2);
    // Once the configuration is corrected the same command can run.
    const f = fake();
    await createRunner({ journal, adapterFor: () => f.adapter }).runCommand(commandJob());
    expect(f.calls.command).toBe(1);
  });

  it('the agent builds the Tring adapter for a command under the same guards as for a receipt', () => {
    const deps: AdapterDeps = { fetch: (async () => new Response('')) as typeof fetch, now: () => new Date() };
    expect(buildAdapter(commandJob(), deps, {}).id).toBe('ba-fbih-tring');
    for (const bad of [{ legal_opinion_ref: null }, { flag_enabled: false }, { config: { emulator: false } }, { jurisdiction: 'hr' as const }]) {
      expect(() => buildAdapter(commandJob(bad), deps, {}), JSON.stringify(bad)).toThrow(FiscalConfigError);
    }
  });
});

// ---------------------------------------- the real Tring adapter, counters and a restart

const fixture = (p: string) => readFileSync(fileURLToPath(new URL(`./fixtures/tring/${p}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const withValue = (doc: string, name: string, value: string | number): string =>
  doc.replace(new RegExp(`(<Naziv>${name}</Naziv>\\s*<Vrijednost[^>]*>)[^<]*(</Vrijednost>)`), `$1${value}$2`);
const INIT_OK = '<?xml version="1.0" encoding="utf-8"?><KasaOdgovor><Odgovori><Odgovor><Naziv /><Vrijednost>200</Vrijednost></Odgovor></Odgovori><VrstaOdgovora>OK</VrstaOdgovora></KasaOdgovor>';

/** A 3.5 device with a last_BF counter. `printOnReceipt` is whether the receipt command moves it (and `then` what it answers). */
function device35(state: { lastBF: number }, onReceipt: (call: { n: number }) => Promise<Response>) {
  const calls: string[] = [];
  let receipts = 0;
  const fetch = (async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname.slice(1);
    calls.push(path);
    if (path === 'inicijalizacija') return new Response(INIT_OK);
    if (path === 'ostaleinformacije') {
      let x = withValue(fixture('answers/oi.xml'), 'last_BF', state.lastBF);
      x = withValue(x, 'lastBF', state.lastBF);
      return new Response(x);
    }
    if (path === 'stampatifiskalniracun') { receipts += 1; return onReceipt({ n: receipts }); }
    return new Response(fixture('answers/stampatipresjekstanja.xml'));
  }) as typeof fetch;
  return { fetch, calls };
}

describe('the Tring adapter in the runner: counters first, then a restart settles the receipt by counting', () => {
  const settings = (job: FiscalJob): AdapterSettings => ({ adapter: job.adapter, jurisdiction: job.jurisdiction, config: job.config, legal_opinion_ref: job.legal_opinion_ref, flag_enabled: job.flag_enabled });

  it('the probe is on disk before the receipt command is sent; after a crash the status job settles the receipt from it, and the receipt is sent exactly once', async () => {
    const state = { lastBF: 2040 };
    // Run 1: the device prints the receipt, and the process dies before it hears the answer.
    const dev1 = device35(state, async () => { state.lastBF += 1; return new Promise<Response>(() => undefined); });
    const journalA = await Journal.open(dir);
    let diskAtSend = '';
    const deps1: AdapterDeps = {
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        if (new URL(String(input)).pathname.endsWith('stampatifiskalniracun')) diskAtSend = await readFile(join(dir, 'fiscal.jsonl'), 'utf8');
        return dev1.fetch(input, init);
      }) as typeof fetch,
      now: () => new Date(), timeoutMs: 60_000,
    };
    const runnerA = createRunner({ journal: journalA, adapterFor: (j) => createTringAdapter(settings(j as FiscalJob), deps1) });
    void runnerA.runJob(fiscalJob());
    await vi.waitFor(() => expect(dev1.calls).toContain('stampatifiskalniracun'));
    expect(diskAtSend).toContain('"t":"started"');
    expect(diskAtSend).toContain('"t":"probe"'); // the counters (last_BF 2040) were journaled before the command went out
    expect(diskAtSend).not.toContain('"t":"result"');

    // Run 2: a new process on the same directory. The device now shows last_BF 2041.
    const journalB = await Journal.open(dir);
    expect(journalB.state(DOC)?.probe).toMatchObject({ lastBF: 2040, kind: 'receipt', generation: '3.5' });
    const dev2 = device35(state, async () => { throw new Error('the receipt must not be sent again'); });
    const deps2: AdapterDeps = { fetch: dev2.fetch, now: () => new Date(), timeoutMs: 2_000 };
    const runnerB = createRunner({ journal: journalB, adapterFor: (j) => createTringAdapter(settings(j as FiscalJob), deps2) });
    const frames = await runnerB.recoverUnresolved();
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ type: 'fiscal_result', mode: 'status', result: { status: 'issued', receipt_number: '2041' } });
    expect(dev2.calls).not.toContain('stampatifiskalniracun');
    expect(journalB.unresolved()).toHaveLength(0);
  });

  it('a device command through the runner and the real adapter: a status read reports the device and nothing is journaled as unresolved', async () => {
    const state = { lastBF: 2040 };
    const dev = device35(state, async () => new Response(''));
    const journal = await Journal.open(dir);
    const deps: AdapterDeps = { fetch: dev.fetch, now: () => new Date(), timeoutMs: 2_000 };
    const runner = createRunner({ journal, adapterFor: (j) => createTringAdapter({ adapter: j.adapter, jurisdiction: j.jurisdiction, config: { emulator: true, vat_payer: true, generation: '3.5', identity: { ibfm: 'ZZ000001' } }, legal_opinion_ref: j.legal_opinion_ref, flag_enabled: j.flag_enabled }, deps) });
    const frame = await runner.runCommand(commandJob({ command: { kind: 'device_info' } }));
    expect(frame.result).toMatchObject({ status: 'ok', data: { identity_ok: true, last_bf: 2040, ibfm: 'ZZ000001' } });
    expect(journal.unresolvedCommands()).toHaveLength(0);
    expect(dev.calls).toEqual(['inicijalizacija', 'ostaleinformacije']);
  });
});

// ---------------------------------------------------------------------- client

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: string[] = [];
  private listeners: Record<string, ((e: SocketEvent) => void)[]> = {};
  addEventListener(type: string, l: (e: SocketEvent) => void) { (this.listeners[type] ??= []).push(l); }
  send(data: string) { this.sent.push(data); }
  close(code?: number) { this.readyState = 3; this.emit('close', { code }); }
  emit(type: string, e: SocketEvent = {}) { for (const l of this.listeners[type] ?? []) l(e); }
  open() { this.readyState = 1; this.emit('open'); }
  receive(frame: object) { this.emit('message', { data: JSON.stringify(frame) }); }
  frames() { return this.sent.map((s) => JSON.parse(s) as Record<string, unknown>); }
}

describe('agent client: device_commands in, command_result out', () => {
  const timers: Timers = { setTimeout: () => 1, clearTimeout: () => undefined };
  const welcome = { type: 'welcome', connector_id: 'c1', venue_id: VENUE, server_time: '2026-12-01T10:00:00Z', protocol: AGENT_PROTOCOL_VERSION };

  it('runs each command and sends its result; a command sent again after it finished is answered from the journal, the device not asked', async () => {
    const f = fake();
    const journal = await Journal.open(dir);
    const runner = createRunner({ journal, adapterFor: () => f.adapter });
    const sockets: FakeSocket[] = [];
    const client = new AgentClient({
      hubUrl: 'wss://hub.example.test/functions/v1/connector-agent', token: TOKEN, agentVersion: '9.9.9', journal, runner, timers, random: () => 0.5,
      connect: () => { const s = new FakeSocket(); sockets.push(s); return s; },
    });
    client.start();
    sockets[0].open();
    sockets[0].receive(welcome);
    sockets[0].receive({ type: 'device_commands', commands: [commandJob(), commandJob({ command_id: 'c2', command: { kind: 'device_info' } })] });
    await vi.waitFor(() => expect(sockets[0].frames().filter((x) => x.type === 'command_result')).toHaveLength(2));
    expect(sockets[0].frames().filter((x) => x.type === 'command_result').map((x) => x.command_id)).toEqual([CMD, 'c2']);
    await vi.waitFor(() => expect(journal.pending()).toHaveLength(0));
    await new Promise((resolve) => setTimeout(resolve, 20));
    sockets[0].receive({ type: 'device_commands', commands: [commandJob()] });
    await vi.waitFor(() => expect(sockets[0].frames().filter((x) => x.type === 'command_result')).toHaveLength(3));
    expect(f.calls.command).toBe(2);
    client.stop();
  });

  it('ignores a malformed command and still handles receipts in the same session', async () => {
    const f = fake();
    const journal = await Journal.open(dir);
    const runner = createRunner({ journal, adapterFor: () => f.adapter });
    const sockets: FakeSocket[] = [];
    const client = new AgentClient({
      hubUrl: 'wss://hub.example.test/functions/v1/connector-agent', token: TOKEN, agentVersion: '9.9.9', journal, runner, timers, random: () => 0.5,
      connect: () => { const s = new FakeSocket(); sockets.push(s); return s; },
    });
    client.start();
    sockets[0].open();
    sockets[0].receive(welcome);
    sockets[0].receive({ type: 'device_commands', commands: [{ nope: true }, null] });
    sockets[0].receive({ type: 'fiscal_jobs', jobs: [fiscalJob()] });
    await vi.waitFor(() => expect(sockets[0].frames().some((x) => x.type === 'fiscal_result')).toBe(true));
    expect(f.calls.command).toBe(0);
    client.stop();
  });
});

// ------------------------------------------------------------------------- hub

describe('hub session: device commands', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const helloFrame = JSON.stringify({ type: 'hello', token: TOKEN, agent_version: '0.1.0', protocol: AGENT_PROTOCOL_VERSION });

  function hub(rpcImpl: (name: string, args: Record<string, unknown>) => unknown) {
    const sent: unknown[] = [];
    const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];
    let clock = Date.parse('2026-12-01T10:00:00Z');
    const session = createHubSession({
      rpc: async (name, args) => { rpcCalls.push({ name, args }); return rpcImpl(name, args); },
      now: () => new Date(clock), send: (f) => { sent.push(f); }, close: () => undefined, pollMs: 1_000,
    });
    return { session, sent, rpcCalls, advance: (ms: number) => { clock += ms; } };
  }
  const rpcOf = (pull: () => unknown) => (name: string) => {
    if (name === 'connector_agent_hello') return { connector_id: 'c1', venue_id: VENUE };
    if (name === 'connector_agent_pull') return pull();
    return { ok: true };
  };

  it('pushes the device commands the pull returns, once, and again only after REPUSH_AFTER_MS; old frames are unaffected', async () => {
    const h = hub(rpcOf(() => ({ deliveries: [], fiscal_jobs: [fiscalJob()], device_commands: [commandJob()] })));
    h.session.start();
    await h.session.onMessage(helloFrame);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(h.sent.filter((f) => (f as { type: string }).type === 'device_commands')).toHaveLength(1);
    expect(h.sent.filter((f) => (f as { type: string }).type === 'fiscal_jobs')).toHaveLength(1);
    h.advance(REPUSH_AFTER_MS);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.sent.filter((f) => (f as { type: string }).type === 'device_commands')).toHaveLength(2);
  });

  it('a pull without device_commands (the hub of phase 1) still works', async () => {
    const h = hub(rpcOf(() => ({ deliveries: [], fiscal_jobs: [fiscalJob()] })));
    h.session.start();
    await h.session.onMessage(helloFrame);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.sent.map((f) => (f as { type: string }).type)).toEqual(['welcome', 'fiscal_jobs']);
  });

  it('a command_result from the agent goes to connector_agent_command_result with the token, the id and the result', async () => {
    const h = hub(rpcOf(() => ({ deliveries: [], fiscal_jobs: [] })));
    h.session.start();
    await h.session.onMessage(helloFrame);
    await h.session.onMessage(JSON.stringify({ type: 'command_result', command_id: CMD, result: { status: 'ok', data: { report: 'z' } } }));
    expect(h.rpcCalls.find((c) => c.name === 'connector_agent_command_result')).toEqual({
      name: 'connector_agent_command_result', args: { _token: TOKEN, _command_id: CMD, _result: { status: 'ok', data: { report: 'z' } } },
    });
  });

  it('a failing recording tells the agent the job will be pushed again, without closing the socket', async () => {
    const h = hub((name) => { if (name === 'connector_agent_command_result') throw new Error('db hiccup'); return rpcOf(() => ({ deliveries: [], fiscal_jobs: [] }))(name); });
    h.session.start();
    await h.session.onMessage(helloFrame);
    await h.session.onMessage(JSON.stringify({ type: 'command_result', command_id: CMD, result: { status: 'unknown', error: 'x' } }));
    expect(h.sent.some((f) => (f as { type: string; code?: string }).type === 'error' && (f as { code?: string }).code === 'result_failed')).toBe(true);
    expect(h.session.state()).toBe('ready');
  });
});
