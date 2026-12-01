/**
 * The walk-in waitlist: its slot registrations. A link with the number of parties waiting in the
 * header of the waiter phone and of the floor monitor ('staff.quick-links'); nothing at all
 * while the waitlist is switched off.
 */
import { registerSlot } from '@/components/slots';
import WaitlistQuickLink from './WaitlistQuickLink';

registerSlot('staff.quick-links', WaitlistQuickLink, { id: 'waitlist.link', label: 'Waitlist', order: 30 });
