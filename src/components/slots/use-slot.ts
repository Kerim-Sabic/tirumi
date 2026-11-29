import { useSyncExternalStore } from 'react';
import { slotEntries, subscribeSlots, type SlotEntry } from './registry';
import type { SlotName } from './types';

/** The entries registered for a slot, re-rendering when a feature registers (for tab-like slots). */
export function useSlot<N extends SlotName>(name: N): readonly SlotEntry<N>[] {
  return useSyncExternalStore(subscribeSlots, () => slotEntries(name), () => slotEntries(name));
}
