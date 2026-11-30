/**
 * Workstream C — guest CRM: its slot registrations. Imported once by src/features/slots.ts.
 * - under "Order sent": the join card (after the order, never before) or the guest's card;
 * - at the end of the guest's tab: the card, a code field and the neutral review ask;
 * - on the waiter phone's table card: "Guest card" (rewards and codes onto the check).
 */
import { registerSlot } from '@/components/slots';
import { OrderSentGuestCard, TabGuestCard } from './guest/GuestCrmSlots';
import WaiterLoyalty from './waiter/WaiterLoyalty';

registerSlot('guest.order-sent.after', OrderSentGuestCard, { id: 'crm.join-card', order: 10 });
registerSlot('guest.tab.footer', TabGuestCard, { id: 'crm.guest-card', order: 10 });
registerSlot('waiter.table.actions', WaiterLoyalty, { id: 'crm.guest-card', label: 'Guest card', order: 60 });
