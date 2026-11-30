/** "Another round" for a guest: the round's lines into the phone's own cart (src/lib/cart-store.ts). */
import { useCartStore } from '@/lib/cart-store';
import { snapshotToCart } from '@/features/modifiers/model';
import type { Round } from './api';

/** Put a round into the phone's own cart. Returns what went in; a combo needs its parts chosen again, so it is left out. */
export function addRoundToCart(round: Pick<Round, 'lines'>): { added: Round['lines']; skipped: Round['lines'] } {
  const { addItem } = useCartStore.getState();
  const added: Round['lines'] = [];
  const skipped: Round['lines'] = [];
  for (const r of round.lines) {
    if (r.line.choices && r.line.choices.length > 0) { skipped.push(r); continue; }
    const explicit = Array.isArray(r.line.modifiers);
    for (let i = 0; i < r.quantity; i += 1) {
      addItem({
        id: r.line.menu_item_id, menuItemId: r.line.menu_item_id,
        name: r.name, name_bs: r.name_bs, name_ar: r.name_ar,
        price: r.unit_price_minor / 100,
        // The options it was ordered with, or nothing: "as it comes".
        ...(explicit ? { modifiers: snapshotToCart(r.modifiers) } : {}),
        ...(r.line.notes ? { notes: r.line.notes } : {}),
      });
    }
    added.push(r);
  }
  return { added, skipped };
}
