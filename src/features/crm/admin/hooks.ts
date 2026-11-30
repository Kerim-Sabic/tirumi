/** Hooks the CRM tabs share: the venue's currency and useWrite (one write, done the same way everywhere). */
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { newIdempotencyKey, useCrmOverview, useInvalidateCrm } from '../api';
import { errorText } from './model';

/** The venue's currency, from the overview the page reads anyway. */
export function useCurrency(): string {
  return useCrmOverview().data?.currency ?? 'BAM';
}

/**
 * One write, done the same way everywhere: an idempotency key per intent (the same key
 * again when the same thing is retried after a failure), a toast either way, and every
 * CRM query read again after a success.
 */
export function useWrite() {
  const invalidate = useInvalidateCrm();
  const [busy, setBusy] = useState<string | null>(null);
  const failed = useRef<{ intent: string; key: string } | null>(null);

  async function run<T>(opts: {
    /** What is being done; also the busy marker. Retried with the same intent → same key. */
    intent: string;
    work: (key: string) => Promise<T>;
    success?: string | ((r: T) => string);
    failure: string;
    /** Errors are shown here as well as in a toast. */
    onError?: (message: string) => void;
  }): Promise<T | null> {
    const key = failed.current?.intent === opts.intent ? failed.current.key : newIdempotencyKey();
    setBusy(opts.intent);
    try {
      const result = await opts.work(key);
      failed.current = null;
      if (opts.success) toast.success(typeof opts.success === 'function' ? opts.success(result) : opts.success);
      void invalidate();
      return result;
    } catch (error) {
      failed.current = { intent: opts.intent, key };
      const message = errorText(error);
      toast.error(`${opts.failure}: ${message}`);
      opts.onError?.(message);
      return null;
    } finally {
      setBusy(null);
    }
  }

  return { run, busy };
}
