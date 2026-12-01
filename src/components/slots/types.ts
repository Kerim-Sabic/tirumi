/**
 * The slots phase-1 workstreams render into (docs/architecture/phase1.md 2.12),
 * and the props each one receives. A slot is placed once in a page; features
 * register components into it from src/features/<ws>/slots.tsx.
 */
import type { ModifierSelection } from '@/contracts/order';

export type SlotLang = 'bs' | 'en' | 'ar';

interface AdminSlot {
  /** The restaurant the admin page is about (public.venues.id); null while roles load. */
  venueId: string | null;
  venueSlug: string | null;
}

export interface SlotProps {
  /** Under the "order sent" confirmation (PaymentStatus). */
  'guest.order-sent.after': { orderId: string | null; orderCode: string | null; tableNumber: string | null; lang: SlotLang };
  /** On the guest's tab, after the list of orders. */
  'guest.tab.after-orders': { sessionId: string; sessionToken: string; lang: SlotLang };
  /** On the guest's tab, at the end of the page (above the fixed buttons). */
  'guest.tab.footer': { sessionId: string; sessionToken: string; lang: SlotLang };
  /** The dish sheet's options (workstream A places and fills it). */
  'guest.dish.options': {
    item: { id: string; price: number };
    value: ModifierSelection[];
    onChange: (value: ModifierSelection[]) => void;
    lang: SlotLang;
  };
  /** Inside a table card on the waiter phone, as buttons. */
  'waiter.table.actions': { checkId: string; tableId: string; tableNumber: number | string };
  /** Under the table's title on the waiter phone. */
  'waiter.table.header': { checkId: string; tableId: string; tableNumber: number | string };
  /** One more panel in the menu editor's item form (workstream A places it). */
  'admin.menu-item.panel': AdminSlot & { itemId: string };
  /** More tabs in Admin → Menu (workstream A places it; label from the registration). */
  'admin.menu.tabs': AdminSlot;
  /** More sections in Admin → Daily report. */
  'admin.reports.tabs': AdminSlot;
  /** More cards on the admin dashboard. */
  'admin.dashboard.cards': AdminSlot;
  /** A persistent alert at the top of a staff screen (print safety: a ticket did not print). Renders nothing when all is well. */
  'staff.print-alert': { screen: 'kitchen' | 'waiter' | 'admin' };
  /** Small buttons in the header of the waiter phone and the floor monitor (the walk-in waitlist). Renders nothing while its feature is off. */
  'staff.quick-links': { screen: 'waiter' | 'monitor' };
}

export type SlotName = keyof SlotProps;

export const SLOT_NAMES: readonly SlotName[] = [
  'guest.order-sent.after', 'guest.tab.after-orders', 'guest.tab.footer', 'guest.dish.options',
  'waiter.table.actions', 'waiter.table.header',
  'admin.menu-item.panel', 'admin.menu.tabs', 'admin.reports.tabs', 'admin.dashboard.cards',
  'staff.print-alert', 'staff.quick-links',
];
