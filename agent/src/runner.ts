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
 * Jobs run one after another: one fiscal device, one writer.
 */
import type { FiscalJob, FiscalResultFrame } from '../../supabase/functions/connector-agent/protocol.ts';
import { failed, type FiscalAdapter, type FiscalResult, unknown as unknownResult } from '../../supabase/functions/_shared/fiscal/types.ts';
import type { Journal } from './journal.ts';

export interface RunnerOptions {
  journal: Journal;
  /** Builds the adapter for a job; throws FiscalConfigError when the configuration is refused. */
  adapterFor: (job: FiscalJob) => FiscalAdapter;
  log?: (message: string) => void;
}

export interface Runner {
  /** Run one job and return the frame that reports it (the journal also holds it as pending). */
  runJob(job: FiscalJob): Promise<FiscalResultFrame>;
  /** At startup: ask the device about every document that started but never got a result. */
  recoverUnresolved(): Promise<FiscalResultFrame[]>;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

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
      result = await adapter.status(job.request.idempotency_key);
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
      result = await adapter.issue(job.request);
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

  return {
    runJob: (job) => serial(() => run(job)),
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
