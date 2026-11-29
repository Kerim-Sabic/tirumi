/**
 * Workstream E — till core: its slot registrations.
 * - the pay sheet on the waiter phone's table card ('waiter.table.actions');
 * - day close (Z), past Z reports and the accountant's export in Admin → Daily report ('admin.reports.tabs').
 */
import { registerSlot } from '@/components/slots';
import DayCloseSection from './DayCloseSection';
import WaiterPayButton from './WaiterPayButton';

registerSlot('waiter.table.actions', WaiterPayButton, { id: 'till.pay', label: 'Pay or split', order: 50 });
registerSlot('admin.reports.tabs', DayCloseSection, { id: 'till.day-close', label: 'Close the day (Z)', order: 10 });
