import * as React from 'react';
import { newKey } from './api';
import { createIntent } from './model';

/**
 * One idempotency key for one intent (docs/architecture/phase1.md 2.9): the same while the same request is being
 * retried, new when what is sent changes, and new after it succeeded.
 */
export function useIntent() {
  const ref = React.useRef<ReturnType<typeof createIntent> | null>(null);
  if (!ref.current) ref.current = createIntent(newKey);
  return ref.current;
}
