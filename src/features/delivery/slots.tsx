/**
 * Delivery orders: its slot registrations. The alarm ("an order needs you") sits with the print alert at the top of the
 * kitchen display, the waiter's phone and the manager's admin. The kitchen card and the ticket show the channel through
 * src/features/delivery/kitchen.tsx, and the waiter screen mounts DeliveryWaiterLink.
 */
import { registerSlot } from '@/components/slots';
import DeliveryAlarmBar from './DeliveryAlarmBar';

registerSlot('staff.print-alert', DeliveryAlarmBar, { id: 'delivery.alarm', label: 'Delivery alarm', order: 20 });
