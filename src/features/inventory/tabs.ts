/** The tabs of Admin → Inventory: one screen each. ?tab=<id> opens one, so a link (the low-stock card) can point straight at it. */
export const INVENTORY_TABS = [
  { id: 'stock', label: 'Stock' },
  { id: 'ingredients', label: 'Ingredients' },
  { id: 'recipes', label: 'Recipes' },
  { id: 'goods-in', label: 'Goods in' },
  { id: 'counts', label: 'Counts' },
  { id: 'reports', label: 'Reports' },
] as const;

export type InventoryTab = (typeof INVENTORY_TABS)[number]['id'];

export const isInventoryTab = (value: string | null): value is InventoryTab => INVENTORY_TABS.some((t) => t.id === value);
