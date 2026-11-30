/**
 * The cloud end of the agent WebSocket, as a pure session machine.
 *
 * index.ts owns the socket (Deno.upgradeWebSocket) and the Postgres client;
 * this file owns the conversation, so it runs under vitest without either:
 *
 *   createHubSession({ rpc, now, send, close, pollMs })
 *
 * Flow (protocol.ts):
 *  1. The socket opens. The agent has HELLO_TIMEOUT_MS to send `hello`; if it
 *     does not, or its token is refused, the socket closes with 4401.
 *  2. rpc('connector_agent_hello') proves the token and names the connector
 *     and venue. The hub answers `welcome`.
 *  3. The hub polls rpc('connector_agent_pull') every pollMs and pushes what
 *     comes back as `deliveries` and `fiscal_jobs` frames. Delivery is at
 *     least once: an item that is still pending (not acked, no result) is
 *     pushed again after REPUSH_AFTER_MS, and the agent answers duplicates
 *     from its journal.
 *  4. `ack` and `fiscal_result` frames go to their RPCs. `heartbeat` is
 *     accepted and needs no reply.
 *  5. A frame that is not part of the protocol gets an `error` frame; the
 *     third one closes the socket with 4400.
 *
 * The token lives in this session's memory only, never in a URL or a log.
 *
 * Postgres functions (written by workstream F's SQL; names and arguments are
 * the contract):
 *   connector_agent_hello(_token text)                                  -> {connector_id, venue_id}
 *   connector_agent_pull(_token text, _limit int)                       -> {deliveries:[{delivery_id, envelope}], fiscal_jobs: FiscalJob[], device_commands?: DeviceCommandJob[]}
 *   connector_agent_ack(_token text, _delivery_ids uuid[])              -> jsonb
 *   connector_agent_fiscal_result(_token text, _document_id uuid, _result jsonb, _mode text) -> jsonb
 *   connector_agent_command_result(_token text, _command_id uuid, _result jsonb)   -> jsonb
 *
 * connector_agent_pull also returns `device_commands` (DeviceCommandJob[]):
 * device commands that are not receipts (reports, cash, status read ...).
 */
import {
  AGENT_PROTOCOL_VERSION, CLOSE_PROTOCOL, CLOSE_UNAUTHORIZED, type AgentFrame, type DeliveriesFrame, type DeviceCommandJob,
  type FiscalJob, HELLO_TIMEOUT_MS, type HubFrame, parseAgentFrame,
} from './protocol.ts';

export const DEFAULT_POLL_MS = 3_000;
/** Items asked for per pull. */
export const PULL_LIMIT = 50;
/** A pending item is pushed again after this long (the agent may have lost the frame or its answer). */
export const REPUSH_AFTER_MS = 60_000;
/** Malformed frames tolerated before the socket is closed with 4400. */
export const MAX_MALFORMED = 3;
/** Larger frames are refused as malformed. */
export const MAX_FRAME_CHARS = 1_000_000;

/** Throw this from rpc() when the database says the token is no longer valid; the session then closes with 4401. */
export class HubAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HubAuthError';
  }
}

export interface HubSessionDeps {
  /** Call a Postgres function. Rejects when the function raises. */
  rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  now: () => Date;
  /** Send one frame to the agent (index.ts serialises it). */
  send: (frame: HubFrame) => void;
  /** Close the socket. */
  close: (code: number, reason?: string) => void;
  /** Poll interval, default DEFAULT_POLL_MS. */
  pollMs?: number;
}

export interface HubSession {
  /** Call when the socket opens: starts the hello timer. */
  start(): void;
  /** Call with each text frame from the agent. Frames are handled one after the other. */
  onMessage(raw: string): Promise<void>;
  /** Call when the socket closes or fails: stops the timers. */
  onClose(): void;
  state(): 'awaiting_hello' | 'ready' | 'closed';
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Whether an rpc failure means "your token is no longer good", as opposed to a database hiccup. */
function isAuthFailure(e: unknown): boolean {
  if (e instanceof HubAuthError) return true;
  const code = isObj(e) ? String(e.code ?? '') : '';
  const message = e instanceof Error ? e.message : isObj(e) ? String(e.message ?? '') : '';
  return code === '28000' || code === '28P01' || code === '42501' || /invalid[_ ]token|bad[_ ]token|unauthori[sz]ed|revoked/i.test(message);
}

export function createHubSession(deps: HubSessionDeps): HubSession {
  const pollMs = deps.pollMs ?? DEFAULT_POLL_MS;
  let state: 'awaiting_hello' | 'ready' | 'closed' = 'awaiting_hello';
  let token = '';
  let malformed = 0;
  let helloTimer: ReturnType<typeof setTimeout> | undefined;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let pullFailing = false;
  /** When each pending item was last pushed (key: d:<delivery_id>, j:<document_id>:<mode>, c:<command_id>). */
  const pushed = new Map<string, number>();
  /** Frames are handled strictly in order, so a hello finishes before the frames after it. */
  let chain: Promise<void> = Promise.resolve();

  function shutdown(): void {
    state = 'closed';
    if (helloTimer) clearTimeout(helloTimer);
    if (pollTimer) clearTimeout(pollTimer);
    helloTimer = undefined;
    pollTimer = undefined;
  }

  function closeWith(code: number, reason: string): void {
    if (state === 'closed') return;
    shutdown();
    deps.close(code, reason);
  }

  function sendError(code: string, message: string): void {
    if (state !== 'closed') deps.send({ type: 'error', code, message });
  }

  function noteMalformed(message: string): void {
    malformed += 1;
    sendError('bad_frame', message);
    if (malformed >= MAX_MALFORMED) closeWith(CLOSE_PROTOCOL, 'too many malformed frames');
  }

  async function handleHello(frame: Extract<AgentFrame, { type: 'hello' }>): Promise<void> {
    if (frame.protocol !== AGENT_PROTOCOL_VERSION) {
      sendError('unsupported_protocol', `this hub speaks protocol ${AGENT_PROTOCOL_VERSION}`);
      closeWith(CLOSE_PROTOCOL, 'unsupported protocol');
      return;
    }
    let who: { connector_id: string; venue_id: string };
    try {
      const out = await deps.rpc('connector_agent_hello', { _token: frame.token });
      if (!isObj(out) || typeof out.connector_id !== 'string' || typeof out.venue_id !== 'string') throw new Error('hello returned no connector');
      who = { connector_id: out.connector_id, venue_id: out.venue_id };
    } catch {
      // Say nothing about why: a wrong token and a revoked one look the same from outside.
      closeWith(CLOSE_UNAUTHORIZED, 'unauthorized');
      return;
    }
    if (state === 'closed') return; // closed while the database was answering (timeout, agent gone)
    token = frame.token;
    state = 'ready';
    if (helloTimer) clearTimeout(helloTimer);
    helloTimer = undefined;
    deps.send({
      type: 'welcome', connector_id: who.connector_id, venue_id: who.venue_id,
      server_time: deps.now().toISOString(), protocol: AGENT_PROTOCOL_VERSION,
    });
    void poll();
  }

  async function poll(): Promise<void> {
    if (state !== 'ready') return;
    try {
      const out = await deps.rpc('connector_agent_pull', { _token: token, _limit: PULL_LIMIT });
      pullFailing = false;
      if (state !== 'ready') return;
      const deliveries: DeliveriesFrame['items'] = isObj(out) && Array.isArray(out.deliveries) ? (out.deliveries as DeliveriesFrame['items']) : [];
      const jobs: FiscalJob[] = isObj(out) && Array.isArray(out.fiscal_jobs) ? (out.fiscal_jobs as FiscalJob[]) : [];
      const commands: DeviceCommandJob[] = isObj(out) && Array.isArray(out.device_commands) ? (out.device_commands as DeviceCommandJob[]) : [];
      const nowMs = deps.now().getTime();
      const seen = new Set<string>();
      const due = (key: string): boolean => {
        seen.add(key);
        const last = pushed.get(key);
        if (last !== undefined && nowMs - last < REPUSH_AFTER_MS) return false;
        pushed.set(key, nowMs);
        return true;
      };
      const freshDeliveries = deliveries.filter((d) => due(`d:${d.delivery_id}`));
      const freshJobs = jobs.filter((j) => due(`j:${j.document_id}:${j.mode}`));
      const freshCommands = commands.filter((c) => due(`c:${c.command_id}`));
      // What is no longer pending (acked, resolved) needs no memory.
      for (const key of [...pushed.keys()]) if (!seen.has(key)) pushed.delete(key);
      if (freshDeliveries.length > 0) deps.send({ type: 'deliveries', items: freshDeliveries });
      if (freshJobs.length > 0) deps.send({ type: 'fiscal_jobs', jobs: freshJobs });
      if (freshCommands.length > 0) deps.send({ type: 'device_commands', commands: freshCommands });
    } catch (e) {
      if (isAuthFailure(e)) {
        closeWith(CLOSE_UNAUTHORIZED, 'unauthorized');
        return;
      }
      // A database hiccup: tell the agent once per streak, keep polling.
      if (!pullFailing) sendError('pull_failed', 'temporarily unable to read the queue');
      pullFailing = true;
    }
    if (state === 'ready') pollTimer = setTimeout(() => { void poll(); }, pollMs);
  }

  async function handleReady(frame: AgentFrame): Promise<void> {
    switch (frame.type) {
      case 'hello':
        noteMalformed('hello was already received');
        return;
      case 'heartbeat':
        return;
      case 'ack':
        try {
          await deps.rpc('connector_agent_ack', { _token: token, _delivery_ids: frame.delivery_ids });
        } catch (e) {
          if (isAuthFailure(e)) closeWith(CLOSE_UNAUTHORIZED, 'unauthorized');
          else sendError('ack_failed', 'the acknowledgement was not recorded; it will be pushed again');
        }
        return;
      case 'fiscal_result':
        try {
          await deps.rpc('connector_agent_fiscal_result', {
            _token: token, _document_id: frame.document_id, _result: frame.result, _mode: frame.mode,
          });
        } catch (e) {
          if (isAuthFailure(e)) closeWith(CLOSE_UNAUTHORIZED, 'unauthorized');
          else sendError('result_failed', `the result for ${frame.document_id} was not recorded; the job will be pushed again`);
        }
        return;
      case 'command_result':
        try {
          await deps.rpc('connector_agent_command_result', { _token: token, _command_id: frame.command_id, _result: frame.result });
        } catch (e) {
          if (isAuthFailure(e)) closeWith(CLOSE_UNAUTHORIZED, 'unauthorized');
          else sendError('result_failed', `the result for command ${frame.command_id} was not recorded; it will be pushed again`);
        }
        return;
    }
  }

  async function handle(raw: string): Promise<void> {
    if (state === 'closed') return;
    const frame = raw.length > MAX_FRAME_CHARS ? null : parseAgentFrame(raw);
    if (state === 'awaiting_hello') {
      // Nobody is let a second try before they are authenticated.
      if (frame?.type !== 'hello') {
        closeWith(CLOSE_UNAUTHORIZED, 'hello required');
        return;
      }
      await handleHello(frame);
      return;
    }
    if (!frame) {
      noteMalformed('not a frame of this protocol');
      return;
    }
    await handleReady(frame);
  }

  return {
    start() {
      if (state !== 'awaiting_hello' || helloTimer) return;
      helloTimer = setTimeout(() => closeWith(CLOSE_UNAUTHORIZED, 'hello timeout'), HELLO_TIMEOUT_MS);
    },
    onMessage(raw: string): Promise<void> {
      chain = chain.then(() => handle(raw)).catch(() => undefined);
      return chain;
    },
    onClose() {
      shutdown();
    },
    state: () => state,
  };
}
