/**
 * The agent's local durable record: append-only JSONL files in one directory.
 *
 *   fiscal.jsonl  started / result / frame / sent records (everything fiscal and everything outbound)
 *   inbox.jsonl   deliveries received from the hub, written BEFORE they are acknowledged
 *
 * The rule this file exists for (docs/architecture/phase1.md 3F item 7):
 * a fiscal issue() is preceded by a `started` record and followed by a
 * `result` record. After a crash or a restart, a document that has `started`
 * but no `result` is an outcome nobody knows: it is turned into a status()
 * job, NEVER a second issue(). `started` keeps the whole job (its config holds
 * no secrets) so the agent can ask the device on its own, without the hub.
 *
 * Outbound frames wait here until the socket has taken them: a `result`
 * record doubles as the queued fiscal_result frame (one write, so there is no
 * gap between "recorded" and "will be reported"), and other frames (acks) are
 * `frame` records. A `sent` record clears either.
 *
 * Two more things live here for the Tring adapter:
 *  - `probe`: the device's counters, written BEFORE the receipt command is
 *    sent, so a receipt whose outcome is unknown can be settled by counting
 *    what the device did (status()), after a restart too;
 *  - device commands (reports, cash, ...): `cmd_started` before the adapter is
 *    called, `cmd_result` after (which doubles as the queued command_result
 *    frame). A command that changes the device is NEVER run twice: one that
 *    started without a result is reported `unknown` at the next start.
 *
 * Every append is flushed to disk (fsync) before the call returns. A torn last
 * line, from a power cut in the middle of a write, is skipped on reading.
 *
 * Phase 1 never prunes: a fiscal record must outlive any chance that the hub
 * sends the same document again. Pruning with a retention longer than the
 * device's own journal is phase 2.
 */
import { mkdir, open, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  AgentFrame, CommandResultFrame, DeviceCommandJob, EventEnvelope, FiscalJob, FiscalResultFrame,
} from '../../supabase/functions/connector-agent/protocol.ts';
import type { DeviceCommandResult, FiscalResult } from '../../supabase/functions/_shared/fiscal/types.ts';

type FiscalRecord =
  | { t: 'started'; at: string; document_id: string; job: FiscalJob }
  | { t: 'probe'; at: string; document_id: string; probe: Record<string, unknown> }
  | { t: 'cmd_started'; at: string; command_id: string; job: DeviceCommandJob }
  | { t: 'cmd_result'; at: string; seq: number; command_id: string; result: DeviceCommandResult }
  | { t: 'result'; at: string; seq: number; document_id: string; mode: 'issue' | 'status'; result: FiscalResult }
  | { t: 'frame'; at: string; seq: number; frame: AgentFrame }
  | { t: 'sent'; at: string; seq: number };

interface InboxRecord { t: 'delivery'; at: string; delivery_id: string; envelope: EventEnvelope }

export interface DocumentState {
  /** The job as it was started (mode 'issue'), when this journal saw it start. */
  job?: FiscalJob;
  started: boolean;
  /** The latest result recorded for the document (an 'unknown' stays open for status()). */
  result?: FiscalResult;
  /** The device counters recorded before the receipt command was sent, when the adapter took them. */
  probe?: Record<string, unknown>;
}

export interface CommandState {
  started: boolean;
  job?: DeviceCommandJob;
  result?: DeviceCommandResult;
}

export interface PendingFrame {
  /** Pass to markSent() once the socket has taken the frame. */
  id: string;
  frame: AgentFrame;
}

const FISCAL_FILE = 'fiscal.jsonl';
const INBOX_FILE = 'inbox.jsonl';

function readRecords<T>(text: string, isRecord: (v: unknown) => v is T): { records: T[]; skipped: number } {
  const records: T[] = [];
  let skipped = 0;
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    try {
      const v: unknown = JSON.parse(line);
      if (isRecord(v)) records.push(v);
      else skipped += 1;
    } catch {
      skipped += 1; // a torn line
    }
  }
  return { records, skipped };
}

const isFiscalRecord = (v: unknown): v is FiscalRecord => {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  switch (r.t) {
    case 'started': return typeof r.document_id === 'string' && typeof r.job === 'object' && r.job !== null;
    case 'probe': return typeof r.document_id === 'string' && typeof r.probe === 'object' && r.probe !== null;
    case 'cmd_started': return typeof r.command_id === 'string' && typeof r.job === 'object' && r.job !== null;
    case 'cmd_result': return typeof r.command_id === 'string' && typeof r.seq === 'number' && typeof r.result === 'object' && r.result !== null;
    case 'result': return typeof r.document_id === 'string' && typeof r.seq === 'number' && typeof r.result === 'object' && r.result !== null && (r.mode === 'issue' || r.mode === 'status');
    case 'frame': return typeof r.seq === 'number' && typeof r.frame === 'object' && r.frame !== null;
    case 'sent': return typeof r.seq === 'number';
    default: return false;
  }
};

const isInboxRecord = (v: unknown): v is InboxRecord =>
  typeof v === 'object' && v !== null && (v as Record<string, unknown>).t === 'delivery' && typeof (v as Record<string, unknown>).delivery_id === 'string';

async function readText(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw e;
  }
}

export class Journal {
  private readonly fiscalPath: string;
  private readonly inboxPath: string;
  private readonly now: () => Date;
  private seq = 1;
  private readonly docs = new Map<string, DocumentState>();
  private readonly commands = new Map<string, CommandState>();
  /** Outbound frames not yet sent, in the order they were queued. Key: seq. */
  private readonly pendingBySeq = new Map<number, AgentFrame>();
  private readonly deliveryIds = new Set<string>();
  /** Appends run one after the other so two lines never interleave. */
  private tail: Promise<unknown> = Promise.resolve();
  /** Lines skipped while reading (torn or unknown records). */
  skippedLines = 0;

  private constructor(dir: string, now: () => Date) {
    this.fiscalPath = join(dir, FISCAL_FILE);
    this.inboxPath = join(dir, INBOX_FILE);
    this.now = now;
  }

  /** Open (and create) the journal in `dir`, replaying what an earlier run left. */
  static async open(dir: string, opts: { now?: () => Date } = {}): Promise<Journal> {
    await mkdir(dir, { recursive: true });
    const j = new Journal(dir, opts.now ?? (() => new Date()));
    await j.load();
    return j;
  }

  private async load(): Promise<void> {
    const fiscalText = await readText(this.fiscalPath);
    const fiscal = readRecords(fiscalText, isFiscalRecord);
    this.skippedLines += fiscal.skipped;
    for (const r of fiscal.records) {
      switch (r.t) {
        case 'started':
          this.docState(r.document_id).started = true;
          this.docState(r.document_id).job = r.job;
          break;
        case 'probe':
          this.docState(r.document_id).probe = r.probe;
          break;
        case 'cmd_started':
          this.cmdState(r.command_id).started = true;
          this.cmdState(r.command_id).job = r.job;
          break;
        case 'cmd_result':
          this.cmdState(r.command_id).result = r.result;
          this.pendingBySeq.set(r.seq, { type: 'command_result', command_id: r.command_id, result: r.result });
          this.seq = Math.max(this.seq, r.seq + 1);
          break;
        case 'result':
          this.docState(r.document_id).result = r.result;
          this.pendingBySeq.set(r.seq, { type: 'fiscal_result', document_id: r.document_id, mode: r.mode, result: r.result });
          this.seq = Math.max(this.seq, r.seq + 1);
          break;
        case 'frame':
          this.pendingBySeq.set(r.seq, r.frame);
          this.seq = Math.max(this.seq, r.seq + 1);
          break;
        case 'sent':
          this.pendingBySeq.delete(r.seq);
          this.seq = Math.max(this.seq, r.seq + 1);
          break;
      }
    }
    // A torn last line must not swallow the next record: end it with a newline first.
    if (fiscalText !== '' && !fiscalText.endsWith('\n')) await this.append(this.fiscalPath, '\n');

    const inboxText = await readText(this.inboxPath);
    const inbox = readRecords(inboxText, isInboxRecord);
    this.skippedLines += inbox.skipped;
    for (const r of inbox.records) this.deliveryIds.add(r.delivery_id);
    if (inboxText !== '' && !inboxText.endsWith('\n')) await this.append(this.inboxPath, '\n');
  }

  private docState(document_id: string): DocumentState {
    let s = this.docs.get(document_id);
    if (!s) {
      s = { started: false };
      this.docs.set(document_id, s);
    }
    return s;
  }

  private cmdState(command_id: string): CommandState {
    let s = this.commands.get(command_id);
    if (!s) {
      s = { started: false };
      this.commands.set(command_id, s);
    }
    return s;
  }

  /** Append lines and flush them to disk before returning. */
  private append(path: string, text: string): Promise<void> {
    const run = this.tail.then(async () => {
      const fh = await open(path, 'a');
      try {
        await fh.appendFile(text, 'utf8');
        await fh.sync();
      } finally {
        await fh.close();
      }
    });
    this.tail = run.catch(() => undefined);
    return run;
  }

  // ------------------------------------------------------------- fiscal

  /** What the journal knows of a document, or undefined when it has never seen it. */
  state(document_id: string): DocumentState | undefined {
    const s = this.docs.get(document_id);
    return s ? { ...s } : undefined;
  }

  /** Record that issue() is about to be called. Resolves only once the record is on disk. */
  async recordStarted(job: FiscalJob): Promise<void> {
    const rec: FiscalRecord = { t: 'started', at: this.now().toISOString(), document_id: job.document_id, job };
    await this.append(this.fiscalPath, JSON.stringify(rec) + '\n');
    const s = this.docState(job.document_id);
    s.started = true;
    s.job = job;
  }

  /** Record the device counters taken before the receipt command is sent. Resolves once they are on disk. */
  async recordProbe(document_id: string, probe: Record<string, unknown>): Promise<void> {
    const rec: FiscalRecord = { t: 'probe', at: this.now().toISOString(), document_id, probe };
    await this.append(this.fiscalPath, JSON.stringify(rec) + '\n');
    this.docState(document_id).probe = probe;
  }

  /**
   * Record the outcome of an issue() or status() call. The record is also the
   * queued fiscal_result frame, which is returned.
   */
  async recordResult(document_id: string, mode: 'issue' | 'status', result: FiscalResult): Promise<FiscalResultFrame> {
    const seq = this.seq++;
    const rec: FiscalRecord = { t: 'result', at: this.now().toISOString(), seq, document_id, mode, result };
    await this.append(this.fiscalPath, JSON.stringify(rec) + '\n');
    this.docState(document_id).result = result;
    const frame: FiscalResultFrame = { type: 'fiscal_result', document_id, mode, result };
    this.pendingBySeq.set(seq, frame);
    return frame;
  }

  // ------------------------------------------------------- device commands

  commandState(command_id: string): CommandState | undefined {
    const s = this.commands.get(command_id);
    return s ? { ...s } : undefined;
  }

  /** Record that a device command is about to run. Resolves only once the record is on disk. */
  async recordCommandStarted(job: DeviceCommandJob): Promise<void> {
    const rec: FiscalRecord = { t: 'cmd_started', at: this.now().toISOString(), command_id: job.command_id, job };
    await this.append(this.fiscalPath, JSON.stringify(rec) + '\n');
    const s = this.cmdState(job.command_id);
    s.started = true;
    s.job = job;
  }

  /** Record a command's outcome; the record is also the queued command_result frame, which is returned. */
  async recordCommandResult(command_id: string, result: DeviceCommandResult): Promise<CommandResultFrame> {
    const seq = this.seq++;
    const rec: FiscalRecord = { t: 'cmd_result', at: this.now().toISOString(), seq, command_id, result };
    await this.append(this.fiscalPath, JSON.stringify(rec) + '\n');
    this.cmdState(command_id).result = result;
    const frame: CommandResultFrame = { type: 'command_result', command_id, result };
    this.pendingBySeq.set(seq, frame);
    return frame;
  }

  /** Commands that started and never got a result: the agent stopped while one ran. Reported `unknown`, never run again. */
  unresolvedCommands(): DeviceCommandJob[] {
    const out: DeviceCommandJob[] = [];
    for (const s of this.commands.values()) if (s.started && s.result === undefined && s.job) out.push(s.job);
    return out;
  }

  /** Documents that started but never got a result, as status jobs. Never as issue jobs. */
  unresolved(): FiscalJob[] {
    const out: FiscalJob[] = [];
    for (const s of this.docs.values()) {
      if (s.started && s.result === undefined && s.job) out.push({ ...s.job, mode: 'status' });
    }
    return out;
  }

  // ------------------------------------------------------------ outbound

  /** Queue a frame until the socket has taken it. */
  async enqueue(frame: AgentFrame): Promise<string> {
    const seq = this.seq++;
    const rec: FiscalRecord = { t: 'frame', at: this.now().toISOString(), seq, frame };
    await this.append(this.fiscalPath, JSON.stringify(rec) + '\n');
    this.pendingBySeq.set(seq, frame);
    return `s${seq}`;
  }

  /** Frames waiting to be sent, oldest first. */
  pending(): PendingFrame[] {
    return [...this.pendingBySeq.entries()].sort((a, b) => a[0] - b[0]).map(([seq, frame]) => ({ id: `s${seq}`, frame }));
  }

  /** The socket has taken this frame. */
  async markSent(id: string): Promise<void> {
    const seq = Number(id.slice(1));
    if (!this.pendingBySeq.has(seq)) return;
    const rec: FiscalRecord = { t: 'sent', at: this.now().toISOString(), seq };
    await this.append(this.fiscalPath, JSON.stringify(rec) + '\n');
    this.pendingBySeq.delete(seq);
  }

  /** What the heartbeat reports: frames waiting plus documents whose outcome is not known. */
  depth(): number {
    return this.pendingBySeq.size + this.unresolved().length + this.unresolvedCommands().length;
  }

  // ------------------------------------------------------------- inbound

  /**
   * Keep a delivery from the hub. Returns false when it was already kept (the
   * hub sends at least once), true when it is new. Acknowledge only after this
   * has returned.
   */
  async recordDelivery(delivery_id: string, envelope: EventEnvelope): Promise<boolean> {
    if (this.deliveryIds.has(delivery_id)) return false;
    const rec: InboxRecord = { t: 'delivery', at: this.now().toISOString(), delivery_id, envelope };
    await this.append(this.inboxPath, JSON.stringify(rec) + '\n');
    this.deliveryIds.add(delivery_id);
    return true;
  }
}
