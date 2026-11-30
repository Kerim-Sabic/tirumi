/**
 * Runs one fiscal job: decides between issue() and status() using the
 * journal, records the outcome, and hands back the frame to report.
 *
 * The rules (protocol.ts, phase1.md 3F item 7):
 *  - issue() is called at most once per document, ever. The journal records
 *    `started` (on disk) before the call and `result` after it.
 *  - A job in mode 'issue' for a document the journal has already started
 *    becomes status(). So does any outcome that is `unknown`.
 *  - A document whose journal already holds a final result (issued, or failed)
 *    is answered from the journal: the device is not asked again. Tring has no
 *    lookup at all, and OFS forgets after 100 requests, so the journal is the
 *    only record that survives.
 *  - If issue() throws, the outcome is unknown, not failed: the call may have
 *    reached the device.
 *  - An adapter that refuses its configuration (FiscalConfigError) never
 *    started anything. For an issue job that is a failed result (not
 *    retryable); it leaves no document state, so a corrected configuration can
 *    run the same document later. For a status job it is `unknown`, never
 *    `failed` (a refused lookup proves nothing about what the device did), and
 *    the document stays unresolved. Either way the frame is queued in the
 *    journal like any other, so the client sends it.
 *
 *  - Before the receipt command is sent, the adapter hands the device's
 *    counters back (IssueContext.onBeforeSend); they are written to the
 *    journal. status() later settles an unknown outcome by comparing them
 *    with the device's counters now: what the device did, not a guess.
 *
 * Device commands (reports, cash, a status read, ...) follow the same rule as
 * issue(): `cmd_started` on disk before the adapter is called, `cmd_result`
 * after. A command that changes the device runs at most once; one that started
 * without a result is reported `unknown` (the agent stopped while it ran) and
 * is not run again. device_info and articles_read change nothing and may run
 * again.
 *
 * Jobs run one after another: one fiscal device, one writer.
 */
import type { AdapterJob, CommandResultFrame, DeviceCommandJob, FiscalJob, FiscalResultFrame } from '../../supabase/functions/connector-agent/protocol.ts';
import {
  type DeviceCommandResult, failed, type FiscalAdapter, type FiscalResult, READ_ONLY_COMMANDS, unknown as unknownResult,
} from '../../supabase/functions/_shared/fiscal/types.ts';
import type { Journal } from './journal.ts';

export interface RunnerOptions {
  journal: Journal;
  /** Builds the adapter for a job; throws FiscalConfigError when the configuration is refused. */
  adapterFor: (job: AdapterJob) => FiscalAdapter;
  log?: (message: string) => void;
}

export interface Runner {
  /** Run one job and return the frame that reports it (the journal also holds it as pending). */
  runJob(job: FiscalJob): Promise<FiscalResultFrame>;
  /** Run one device command and return the frame that reports it. */
  runCommand(job: DeviceCommandJob): Promise<CommandResultFrame>;
  /** At startup: report every command that started and never got a result as unknown. */
  recoverCommands(): Promise<CommandResultFrame[]>;
  /** At startup: ask the device about every document that started but never got a result. */
  recoverUnresolved(): Promise<FiscalResultFrame[]>;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const unknownCommand = (error: string): DeviceCommandResult => ({ status: 'unknown', error });

export function createRunner(opts: RunnerOptions): Runner {
  const { journal, adapterFor } = opts;
  const log = opts.log ?? (() => undefined);
  let tail: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.catch(() => undefined);
    return run;
  };

  const frameOf = (job: FiscalJob, result: FiscalResult, mode: 'issue' | 'status' = job.mode): FiscalResultFrame =>
    ({ type: 'fiscal_result', document_id: job.document_id, mode, result });

  /**
   * Queue a frame that is not a recorded result (a replay, a refusal) so the
   * client sends it like any other. It changes no document state.
   */
  async function queue(frame: FiscalResultFrame): Promise<FiscalResultFrame> {
    try {
      await journal.enqueue(frame);
    } catch (e) {
      log(`journal could not queue the frame for ${frame.document_id}: ${message(e)}`);
    }
    return frame;
  }

  async function runStatus(job: FiscalJob): Promise<FiscalResultFrame> {
    let adapter: FiscalAdapter;
    try {
      adapter = adapterFor(job);
    } catch (e) {
      // Not recorded as a result: the document stays unresolved and is checked again at the next start.
      return queue(frameOf(job, unknownResult(`The status check could not run: ${message(e)}`), 'status'));
    }
    let result: FiscalResult;
    try {
      result = await adapter.status(job.request.idempotency_key, { request: job.request, probe: journal.state(job.document_id)?.probe });
    } catch (e) {
      result = unknownResult(`The status check ended with an error: ${message(e)}`);
    }
    return report(job, 'status', result);
  }

  async function runIssue(job: FiscalJob): Promise<FiscalResultFrame> {
    let adapter: FiscalAdapter;
    try {
      adapter = adapterFor(job);
    } catch (e) {
      // Nothing was started; no document state, so a corrected configuration can run this document.
      return queue(frameOf(job, failed(`Refused by the agent: ${message(e)}`, false)));
    }
    try {
      await journal.recordStarted(job); // on disk before the device is touched
    } catch (e) {
      return queue(frameOf(job, failed(`The agent journal is not writable, so nothing was sent: ${message(e)}`, true)));
    }
    let result: FiscalResult;
    try {
      result = await adapter.issue(job.request, { onBeforeSend: (probe) => journal.recordProbe(job.document_id, probe) });
    } catch (e) {
      result = unknownResult(`issue() ended with an error after the call may have reached the device: ${message(e)}`);
    }
    return report(job, 'issue', result);
  }

  async function report(job: FiscalJob, mode: 'issue' | 'status', result: FiscalResult): Promise<FiscalResultFrame> {
    try {
      return await journal.recordResult(job.document_id, mode, result);
    } catch (e) {
      // The result is lost on disk but still reported; a restart would ask status() for it.
      log(`journal could not record the result of ${job.document_id}: ${message(e)}`);
      return { type: 'fiscal_result', document_id: job.document_id, mode, result };
    }
  }

  async function run(job: FiscalJob): Promise<FiscalResultFrame> {
    const prior = journal.state(job.document_id);
    if (prior?.result && prior.result.status !== 'unknown') {
      log(`document ${job.document_id}: answered from the journal (${prior.result.status}), device not asked`);
      return queue(frameOf(job, prior.result));
    }
    if (job.mode === 'status' || prior?.started) {
      if (job.mode === 'issue') log(`document ${job.document_id}: issue job for a started document, running status instead`);
      return runStatus(job);
    }
    return runIssue(job);
  }

  // ------------------------------------------------------ device commands

  const commandFrame = (job: DeviceCommandJob, result: DeviceCommandResult): CommandResultFrame =>
    ({ type: 'command_result', command_id: job.command_id, result });

  async function queueCommand(frame: CommandResultFrame): Promise<CommandResultFrame> {
    try {
      await journal.enqueue(frame);
    } catch (e) {
      log(`journal could not queue the frame for command ${frame.command_id}: ${message(e)}`);
    }
    return frame;
  }

  async function reportCommand(job: DeviceCommandJob, result: DeviceCommandResult): Promise<CommandResultFrame> {
    try {
      return await journal.recordCommandResult(job.command_id, result);
    } catch (e) {
      log(`journal could not record the result of command ${job.command_id}: ${message(e)}`);
      return commandFrame(job, result);
    }
  }

  async function runCommandNow(job: DeviceCommandJob): Promise<CommandResultFrame> {
    const prior = journal.commandState(job.command_id);
    const readOnly = READ_ONLY_COMMANDS.includes(job.command.kind);
    if (prior?.result && !(readOnly && prior.result.status !== 'ok')) {
      log(`command ${job.command_id}: answered from the journal (${prior.result.status}), device not asked`);
      return queueCommand(commandFrame(job, prior.result));
    }
    if (prior?.started && !readOnly) {
      // It started and has no result: the agent stopped while it ran. Never run again.
      log(`command ${job.command_id}: started earlier without a result, not run again`);
      return reportCommand(job, unknownCommand('The agent started this command and stopped before it had an answer; the device may have run it. It is not run again: check the device (and its paper slips) first'));
    }
    let adapter: FiscalAdapter;
    try {
      adapter = adapterFor(job);
    } catch (e) {
      // Nothing was started; no journal state, so a corrected configuration can run the same command.
      return queueCommand(commandFrame(job, { status: 'failed', retryable: false, error: `Refused by the agent: ${message(e)}`, category: 'other' }));
    }
    if (!adapter.command) {
      return queueCommand(commandFrame(job, { status: 'failed', retryable: false, error: `The ${job.adapter} adapter has no device commands`, category: 'other' }));
    }
    try {
      await journal.recordCommandStarted(job); // on disk before the device is touched
    } catch (e) {
      return queueCommand(commandFrame(job, { status: 'failed', retryable: true, error: `The agent journal is not writable, so nothing was sent: ${message(e)}`, category: 'other' }));
    }
    let result: DeviceCommandResult;
    try {
      result = await adapter.command(job.command);
    } catch (e) {
      result = unknownCommand(`The command ended with an error after it may have reached the device: ${message(e)}`);
    }
    return reportCommand(job, result);
  }

  return {
    runJob: (job) => serial(() => run(job)),
    runCommand: (job) => serial(() => runCommandNow(job)),
    async recoverCommands() {
      const frames: CommandResultFrame[] = [];
      for (const job of journal.unresolvedCommands()) {
        if (READ_ONLY_COMMANDS.includes(job.command.kind)) continue; // asked again by the hub
        log(`command ${job.command_id}: started but never finished, reported unknown`);
        frames.push(await serial(() => runCommandNow(job)));
      }
      return frames;
    },
    async recoverUnresolved() {
      const frames: FiscalResultFrame[] = [];
      for (const job of journal.unresolved()) {
        log(`document ${job.document_id}: started but never finished, running status`);
        frames.push(await serial(() => run(job)));
      }
      return frames;
    },
  };
}
