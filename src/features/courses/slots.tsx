/**
 * Courses, hold and fire (i7/courses): its slot registrations.
 * - the waiter phone's table card: "Fire mains" ('waiter.table.actions');
 * - the guest's tab: what waits, in their language ('guest.tab.after-orders');
 * - the dish editor: the dish's own course ('admin.menu-item.panel').
 * The kitchen card, the ticket, the till's check panel and the waiter's pad import from this folder directly
 * (kitchen.tsx, FireCourseButton.tsx, pad.tsx): they have no slot.
 */
import { Suspense, lazy } from 'react';
import { registerSlot, type SlotProps } from '@/components/slots';
import { WaiterFireCourse } from './FireCourseButton';
import GuestHeldCourses from './GuestHeldCourses';

const ItemCoursePanel = lazy(() => import('./ItemCoursePanel'));

registerSlot('waiter.table.actions', ({ checkId }) => <WaiterFireCourse checkId={checkId} />, { id: 'courses.fire', label: 'Fire course', order: 10 });
registerSlot('guest.tab.after-orders', GuestHeldCourses, { id: 'courses.guest-held', order: 5 });
registerSlot('admin.menu-item.panel', (props: SlotProps['admin.menu-item.panel']) => (
  <Suspense fallback={null}><ItemCoursePanel {...props} /></Suspense>
), { id: 'courses.item-course', order: 20 });
