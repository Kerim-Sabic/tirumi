/** A check's lines as the till's arithmetic (./split.ts) takes them. */
import type { TillCheck } from './api';
import type { TillLine } from './split';

export function tillLines(check: TillCheck): TillLine[] {
  return check.orders.filter((o) => o.status !== 'cancelled').flatMap((o) => o.lines.map((l) => {
    const raw = l as unknown as { paid_quantity?: number; name_bs?: string | null };
    return {
      id: l.id, order_id: l.order_id, name: l.name, quantity: l.quantity, voided_quantity: l.voided_quantity,
      paid_quantity: Number(raw.paid_quantity ?? 0), unit_price_minor: l.unit_price_minor, guest_label: l.guest_label,
      modifiers: (l.modifiers ?? []).map((m) => ({ name: m.name, quantity: m.quantity })),
    };
  }));
}
