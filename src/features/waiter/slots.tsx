/**
 * Workstream B — waiter ordering, shared check, shared cart, another round: its slot registrations.
 * Imported once by src/features/slots.ts (so by App.tsx, on every page).
 *
 * - A table card on the waiter's phone gets "Order" and "Check" (before workstream E's "Pay or split").
 * - The guest's tab gets "Another round" and the table's shared cart.
 */
import { registerSlot } from '@/components/slots';
import AnotherRound from './AnotherRound';
import TableCart from './TableCart';
import TableOrderButtons from './TableOrderButtons';

registerSlot('waiter.table.actions', TableOrderButtons, { id: 'waiter.order', label: 'Order', order: 10 });
registerSlot('guest.tab.after-orders', AnotherRound, { id: 'waiter.another-round', order: 10 });
registerSlot('guest.tab.after-orders', TableCart, { id: 'waiter.table-cart', order: 20 });
