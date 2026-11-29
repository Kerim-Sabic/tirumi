/**
 * Slot registry: features add components to named places in pages they do not
 * own, so parallel branches never edit the same page (phase1.md 2.12).
 *
 *   // src/features/crm/slots.tsx
 *   registerSlot('guest.tab.footer', LoyaltyJoinCard, { id: 'crm.join-card', order: 10 });
 */
import type { ComponentType } from 'react';
import type { SlotName, SlotProps } from './types';

export interface SlotEntry<N extends SlotName = SlotName> {
  /** Unique per slot: "<feature>.<what>". Registering the same id again replaces it (hot reload). */
  id: string;
  Component: ComponentType<SlotProps[N]>;
  /** For tab-like slots: the tab's name. */
  label?: string;
  /** Lower first; ties by id. Default 100. */
  order: number;
}

const entries = new Map<SlotName, SlotEntry[]>();
const listeners = new Set<() => void>();

export function registerSlot<N extends SlotName>(
  name: N,
  Component: ComponentType<SlotProps[N]>,
  options: { id: string; label?: string; order?: number },
): () => void {
  if (!options.id) throw new Error(`registerSlot('${name}') needs an id`);
  const list = (entries.get(name) ?? []).filter((e) => e.id !== options.id);
  const entry: SlotEntry<N> = { id: options.id, Component, label: options.label, order: options.order ?? 100 };
  list.push(entry as unknown as SlotEntry);
  list.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  entries.set(name, list);
  listeners.forEach((l) => l());
  return () => {
    entries.set(name, (entries.get(name) ?? []).filter((e) => e.id !== options.id));
    listeners.forEach((l) => l());
  };
}

/** One empty list for every empty slot: useSyncExternalStore needs a stable snapshot. */
const EMPTY: readonly SlotEntry[] = Object.freeze([]);

/** The entries of a slot. The same array until the slot changes (a stable snapshot for React). */
export function slotEntries<N extends SlotName>(name: N): readonly SlotEntry<N>[] {
  return (entries.get(name) ?? EMPTY) as unknown as readonly SlotEntry<N>[];
}

export function subscribeSlots(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Tests only. */
export function clearSlots(): void {
  entries.clear();
  listeners.forEach((l) => l());
}
