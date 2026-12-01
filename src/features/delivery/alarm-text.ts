/** What happened to a delivery order, in one sentence (the counter list's alarm and the alarm bar). */
import type { AttentionReason, DeliveryOrder } from './model';
import type { DeliveryKey } from './strings';

export type Say = (key: DeliveryKey, vars?: Record<string, string | number>) => string;

/** What happened, in one sentence, for the row's alarm. */
export function alarmSentence(o: DeliveryOrder, say: Say): string {
  const reason: AttentionReason | null = o.attention_reason;
  if (!reason) return '';
  const names = (list: { name: string }[] | undefined) => (list ?? []).map((l) => l.name).join(', ');
  switch (reason) {
    case 'unavailable': return say('at_unavailable', { what: names(o.attention_detail?.unavailable) || '…' });
    case 'unmapped_lines': return say('at_unmapped_lines', { what: names(o.attention_detail?.unmapped) || '…' });
    case 'menu_only': return say('at_menu_only');
    case 'kitchen_failed': return say('at_kitchen_failed');
    case 'invalid_lines': return say('at_invalid_lines');
    case 'changed_by_platform': return say('at_changed_by_platform');
    case 'cancelled_by_platform': return say('at_cancelled_by_platform');
    case 'cancelled_after_handover': return say('at_cancelled_after_handover');
    default: return '';
  }
}
