/**
 * What a member of staff can do with an intent the server refused or answered with a note
 * (docs/offline.md section 3). A resolution that sends something again makes a NEW intent with a
 * NEW key: the refused one is never re-sent as if it had been accepted.
 */
import { newIdempotencyKey } from '@/contracts/idempotency';
import type { Intent } from './model';
import type { PaymentArgs } from './model';
import type { OfflineQueue } from './queue';
import type { OpenAndPlaceArgs, PlaceArgs } from './senders';

export interface Resolution {
  id: string;
  label: string;
  primary?: boolean;
  run: () => Promise<void>;
}

const money = (minor: number) => (minor / 100).toFixed(2);

function withoutRefused(a: PlaceArgs | OpenAndPlaceArgs, refused: string[]) {
  const keep = a.items.map((item, i) => ({ item, total: a.lineTotalsMinor?.[i] ?? 0 })).filter((x) => !refused.includes(x.item.menu_item_id));
  return {
    items: keep.map((x) => x.item),
    lineTotalsMinor: keep.map((x) => x.total),
    expectedTotalMinor: keep.reduce((s, x) => s + x.total, 0),
  };
}

export function resolutionsFor(intent: Intent, queue: OfflineQueue): Resolution[] {
  const discard: Resolution = { id: 'discard', label: 'Discard', run: async () => { await queue.dismiss(intent.id); } };
  if (intent.status === 'done') {
    return [{ id: 'ok', label: 'OK', primary: true, run: async () => { await queue.dismiss(intent.id); } }];
  }
  if (intent.status === 'failed') {
    return [{ id: 'retry', label: 'Try again', primary: true, run: () => queue.retry(intent.id) }, discard];
  }
  if (intent.status !== 'conflict' || !intent.conflict) return [];
  const c = intent.conflict;

  if (c.code === 'stale') {
    return [{ id: 'retry', label: 'Send it now', primary: true, run: () => queue.retry(intent.id) }, discard];
  }

  if (c.code === 'sold_out' && (intent.kind === 'order.place' || intent.kind === 'order.open_and_place')) {
    const a = intent.args as PlaceArgs | OpenAndPlaceArgs;
    const rest = withoutRefused(a, c.refusedItemIds ?? []);
    if (rest.items.length === 0) return [discard];
    return [{
      id: 'without', primary: true,
      label: `Send without ${c.refusedItemIds && c.refusedItemIds.length > 1 ? 'them' : 'it'}`,
      run: async () => {
        await queue.enqueue({
          id: newIdempotencyKey(), kind: intent.kind, label: intent.label.replace(/· \d+ items?$/, `· ${rest.items.reduce((s, i) => s + i.quantity, 0)} items`),
          scope: intent.scope,
          args: { ...a, ...rest, ...(intent.kind === 'order.open_and_place' ? { openKey: newIdempotencyKey(), checkId: null } : {}) },
        });
        await queue.dismiss(intent.id);
      },
    }, discard];
  }

  if ((c.code === 'freed' || c.code === 'closed') && intent.kind === 'order.place' && intent.scope.tableId) {
    const a = intent.args as PlaceArgs;
    return [{
      id: 'reopen', primary: true, label: 'Open the table again and send',
      run: async () => {
        const next: OpenAndPlaceArgs = {
          tableId: intent.scope.tableId!, covers: null, openKey: newIdempotencyKey(), items: a.items, guestLabel: a.guestLabel,
          expectedTotalMinor: a.expectedTotalMinor, lineTotalsMinor: a.lineTotalsMinor, checkId: null,
        };
        await queue.enqueue({ id: newIdempotencyKey(), kind: 'order.open_and_place', label: intent.label, scope: { ...intent.scope, checkId: null }, args: next });
        await queue.dismiss(intent.id);
      },
    }, discard];
  }

  if (c.code === 'overpay' && intent.kind === 'payment.record' && (c.dueMinor ?? 0) > 0) {
    const a = intent.args as PaymentArgs;
    const due = c.dueMinor!;
    return [{
      id: 'record-due', primary: true, label: `Record ${money(due)} cash instead`,
      run: async () => {
        const next: PaymentArgs = { ...a, amountMinor: due, tipMinor: 0, allocations: null };
        await queue.enqueue({ id: newIdempotencyKey(), kind: 'payment.record', label: intent.label.replace(/[\d.,]+ cash/, `${money(due)} cash`), scope: intent.scope, args: next });
        await queue.dismiss(intent.id);
      },
    }, { ...discard, label: 'Discard: give the money back' }];
  }

  return [discard];
}
