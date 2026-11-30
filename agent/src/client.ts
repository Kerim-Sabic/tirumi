/**
 * The agent's WebSocket client (protocol: supabase/functions/connector-agent/protocol.ts).
 *
 *  - Dials hub_url and sends `hello { token, agent_version, protocol }` as the
 *    very first frame. The token travels in that frame only, never in the URL,
 *    and is never logged.
 *  - `welcome` marks the session ready: queued frames are flushed and the
 *    heartbeat (every 30 s, with queue_depth) starts.
 *  - `deliveries`: each one is written to the journal BEFORE it is acked.
 *  - `fiscal_jobs`: handed to the runner, one after the other. A job for a
 *    document that is already running is skipped here; the runner answers any
 *    repeat from the journal, never by issuing again.
 *  - `device_commands`: handed to the runner the same way; each answers with a
 *    command_result frame. A command that changes the device is never run twice.
 *  - Outbound frames (results, acks) live in the journal until the socket has
 *    taken them, so a drop loses nothing: they are flushed on reconnect.
 *  - On a drop or a refusal the client reconnects with exponential backoff and
 *    jitter. A 4401 (token refused) keeps retrying at the slowest pace, in
 *    case the token is replaced.
 *
 * The socket is injectable (SocketLike) so the client runs under tests with no
 * network. The default is Node's global WebSocket.
 */
import {
  AGENT_PROTOCOL_VERSION, type AgentFrame, type DeviceCommandJob, type EventEnvelope, type FiscalJob, type HelloFrame, parseHubFrame,
} from '../../supabase/functions/connector-agent/protocol.ts';
import type { Journal } from './journal.ts';
import type { Runner } from './runner.ts';

export interface SocketEvent { data?: unknown; code?: number; reason?: string }

/** The part of a WebSocket the client uses. */
export interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: 'open' | 'message' | 'close' | 'error', listener: (event: SocketEvent) => void): void;
}

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface AgentClientOptions {
  hubUrl: string;
  /** The agent token. Read from a file by main.ts; never logged. */
  token: string;
  agentVersion: string;
  journal: Journal;
  runner: Runner;
  /** Default 30 000 ms. */
  heartbeatMs?: number;
  /** Reconnect delay: base * 2^attempt up to max, with +-20 % jitter. Defaults 1 000 and 60 000 ms. */
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  /** Default: Node's global WebSocket. */
  connect?: (url: string) => SocketLike;
  timers?: Timers;
  random?: () => number;
  log?: (message: string) => void;
}

const OPEN = 1;
const MAX_ACKS_PER_FRAME = 500;

const defaultTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export class AgentClient {
  private readonly o: AgentClientOptions;
  private readonly timers: Timers;
  private readonly log: (message: string) => void;
  private ws: SocketLike | null = null;
  private ready = false;
  private stopped = true;
  private attempt = 0;
  private reconnectTimer: unknown = null;
  private heartbeatTimer: unknown = null;
  private inbound: Promise<void> = Promise.resolve();
  private flushing: Promise<void> = Promise.resolve();
  private readonly inflight = new Set<string>();

  constructor(options: AgentClientOptions) {
    this.o = options;
    this.timers = options.timers ?? defaultTimers;
    this.log = options.log ?? (() => undefined);
  }

  isReady(): boolean {
    return this.ready;
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.ready = false;
    if (this.reconnectTimer !== null) this.timers.clearTimeout(this.reconnectTimer);
    if (this.heartbeatTimer !== null) this.timers.clearTimeout(this.heartbeatTimer);
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    try {
      this.ws?.close(1000, 'agent stopping');
    } catch {
      // already closed
    }
  }

  /** Send everything the journal holds for the hub, oldest first, marking each as sent. */
  flush(): Promise<void> {
    this.flushing = this.flushing.then(() => this.doFlush()).catch((e) => this.log(`flush failed: ${errorText(e)}`));
    return this.flushing;
  }

  private async doFlush(): Promise<void> {
    const ws = this.ws;
    if (!this.ready || !ws || ws.readyState !== OPEN) return;
    for (const p of this.o.journal.pending()) {
      try {
        ws.send(JSON.stringify(p.frame));
      } catch (e) {
        this.log(`could not send a frame, it stays queued: ${errorText(e)}`);
        return;
      }
      await this.o.journal.markSent(p.id);
    }
  }

  // ---------------------------------------------------------- connection

  private connect(): void {
    if (this.stopped) return;
    this.reconnectTimer = null;
    let ws: SocketLike;
    try {
      ws = (this.o.connect ?? ((url) => new WebSocket(url) as unknown as SocketLike))(this.o.hubUrl);
    } catch (e) {
      this.log(`could not open the connection: ${errorText(e)}`);
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      const hello: HelloFrame = { type: 'hello', token: this.o.token, agent_version: this.o.agentVersion, protocol: AGENT_PROTOCOL_VERSION };
      ws.send(JSON.stringify(hello));
    });
    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws) return;
      const raw = typeof ev.data === 'string' ? ev.data : '';
      this.inbound = this.inbound.then(() => this.onFrame(raw)).catch((e) => this.log(`frame handling failed: ${errorText(e)}`));
    });
    ws.addEventListener('close', (ev) => this.drop(ws, ev.code));
    // Node's WebSocket reports a connection that never opened as an 'error' alone, with no 'close'
    // after it, so an error ends this connection too. drop() ignores whichever event comes second.
    ws.addEventListener('error', () => this.drop(ws, undefined));
  }

  /** This socket is finished (closed or failed): clean up and schedule the next attempt. */
  private drop(ws: SocketLike, code: number | undefined): void {
    if (this.ws !== ws) return;
    this.ws = null;
    this.ready = false;
    if (this.heartbeatTimer !== null) this.timers.clearTimeout(this.heartbeatTimer);
    this.heartbeatTimer = null;
    try {
      if (ws.readyState !== 3) ws.close();
    } catch {
      // already gone
    }
    if (code === 4401) this.log('the hub refused the agent token; will keep trying');
    else this.log(code === undefined ? 'connection failed' : `connection closed (${code})`);
    if (!this.stopped) this.scheduleReconnect(code === 4401);
  }

  private scheduleReconnect(slowest = false): void {
    if (this.stopped || this.reconnectTimer !== null) return;
    const base = this.o.backoffBaseMs ?? 1_000;
    const max = this.o.backoffMaxMs ?? 60_000;
    const raw = slowest ? max : Math.min(max, base * 2 ** this.attempt);
    const delay = Math.round(raw * (0.8 + 0.4 * (this.o.random ?? Math.random)()));
    this.attempt += 1;
    this.log(`reconnecting in ${delay} ms`);
    this.reconnectTimer = this.timers.setTimeout(() => this.connect(), delay);
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer !== null) this.timers.clearTimeout(this.heartbeatTimer);
    const tick = () => {
      const ws = this.ws;
      if (!this.ready || !ws || ws.readyState !== OPEN) return;
      const beat: AgentFrame = { type: 'heartbeat', queue_depth: this.o.journal.depth() };
      try {
        ws.send(JSON.stringify(beat));
      } catch (e) {
        this.log(`heartbeat not sent: ${errorText(e)}`);
      }
      this.heartbeatTimer = this.timers.setTimeout(tick, this.o.heartbeatMs ?? 30_000);
    };
    this.heartbeatTimer = this.timers.setTimeout(tick, this.o.heartbeatMs ?? 30_000);
  }

  // -------------------------------------------------------------- frames

  private async onFrame(raw: string): Promise<void> {
    const frame = parseHubFrame(raw);
    if (!frame) {
      this.log('a frame from the hub was not understood and was ignored');
      return;
    }
    switch (frame.type) {
      case 'welcome':
        this.attempt = 0;
        this.ready = true;
        this.log(`connected to the hub (connector ${frame.connector_id})`);
        this.startHeartbeat();
        await this.flush();
        return;
      case 'deliveries':
        await this.onDeliveries(frame.items);
        return;
      case 'fiscal_jobs':
        this.onJobs(frame.jobs);
        return;
      case 'device_commands':
        this.onCommands(frame.commands);
        return;
      case 'error':
        this.log(`hub error ${frame.code}: ${frame.message}`);
        return;
    }
  }

  /** Journal first, then acknowledge: the hub may drop a delivery only once it is on this disk. */
  private async onDeliveries(items: { delivery_id: string; envelope: EventEnvelope }[]): Promise<void> {
    const kept: string[] = [];
    for (const item of items) {
      if (!item || typeof item.delivery_id !== 'string') continue;
      try {
        await this.o.journal.recordDelivery(item.delivery_id, item.envelope);
        kept.push(item.delivery_id);
      } catch (e) {
        this.log(`delivery ${item.delivery_id} could not be journaled, so it is not acknowledged: ${errorText(e)}`);
      }
    }
    for (let i = 0; i < kept.length; i += MAX_ACKS_PER_FRAME) {
      await this.o.journal.enqueue({ type: 'ack', delivery_ids: kept.slice(i, i + MAX_ACKS_PER_FRAME) });
    }
    await this.flush();
  }

  private onCommands(commands: DeviceCommandJob[]): void {
    for (const job of commands) {
      if (!job || typeof job.command_id !== 'string' || !job.command || this.inflight.has(`c:${job.command_id}`)) continue;
      this.inflight.add(`c:${job.command_id}`);
      this.o.runner.runCommand(job)
        .then(() => this.flush())
        .catch((e) => this.log(`command ${job.command_id} failed to run: ${errorText(e)}`))
        .finally(() => this.inflight.delete(`c:${job.command_id}`));
    }
  }

  private onJobs(jobs: FiscalJob[]): void {
    for (const job of jobs) {
      if (!job || typeof job.document_id !== 'string' || this.inflight.has(job.document_id)) continue;
      this.inflight.add(job.document_id);
      this.o.runner.runJob(job)
        .then(() => this.flush())
        .catch((e) => this.log(`job ${job.document_id} failed to run: ${errorText(e)}`))
        .finally(() => this.inflight.delete(job.document_id));
    }
  }
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
