import type { ImageMetadata } from 'astro';
import type { ScreenId } from '../content/types';

const files = import.meta.glob<{ default: ImageMetadata }>('../assets/screens/*.webp', { eager: true });

export function screen(id: ScreenId): ImageMetadata {
  const f = files[`../assets/screens/${id}.webp`];
  if (!f) throw new Error(`Missing screen ${id}; run npm run assets`);
  return f.default;
}

/** The phone-sized crop shown below 720 px wide, if there is one ("<id>--m"). */
export function mobileCrop(id: ScreenId): ImageMetadata | null {
  return files[`../assets/screens/${id}--m.webp`]?.default ?? null;
}

const PANELS: ScreenId[] = ['admin-11-cash', 'admin-03-flag', 'admin-02-why', 'admin-01-kpis', 'admin-04-tiles', 'kitchen-01-ticket', 'floor-02-crop', 'tv-02-board',
  'till-02-pay-panel', 'till-04-x-panel', 'till-05-shift-panel', 'admin-28-times-panel', 'admin-30-stock-panel', 'kitchen-05-sold-out-panel', 'admin-31-fiscal-panel',
  'admin-29-day-price-panel', 'admin-33-recipe-panel', 'admin-34-goods-in-panel', 'admin-36-food-cost-panel', 'admin-36-accountant-panel',
  'admin-37-capacity-panel', 'admin-38-get-ready-panel', 'admin-40-review-panel', 'admin-42-features-panel', 'admin-43-printers-panel',
  'admin-43-rules-panel', 'kitchen-06-alert-panel'];

/** phone: a guest or waiter capture; panel: a crop of one part of a screen; desk: a whole desktop screen. */
export function kindOf(id: ScreenId): 'phone' | 'panel' | 'desk' {
  if (PANELS.includes(id)) return 'panel';
  if (id.startsWith('guest-') || id.startsWith('waiter-')) return 'phone';
  return 'desk';
}

export function isPhone(id: ScreenId): boolean {
  return kindOf(id) === 'phone';
}
