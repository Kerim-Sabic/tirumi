/**
 * Print safety: its slot registrations.
 * - the persistent "a ticket did not print" alert at the top of the kitchen display, the waiter's phone and the admin;
 * - a card on the admin dashboard with today's count of tickets that did not print.
 */
import { registerSlot } from '@/components/slots';
import PrintAlertBar from './PrintAlertBar';
import PrintFailuresCard from './DashboardCard';

registerSlot('staff.print-alert', PrintAlertBar, { id: 'print-safety.alert', label: 'Print alert', order: 10 });
registerSlot('admin.dashboard.cards', PrintFailuresCard, { id: 'print-safety.failed-today', label: 'Print safety', order: 80 });
