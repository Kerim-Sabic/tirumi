/**
 * Courses on the kitchen board (src/pages/KitchenDisplay.tsx):
 * - useCourseNames: the venue's course names, kept in a ref the board's row mapper reads;
 * - useCourseTimer: the venue's timed firing, from every open kitchen screen (runs in the offline demo too);
 * - ticketCourseFor / applyTicketCourse: which lines a claimed kitchen ticket carries, read after the claim
 *   (supabase/functions/_shared/ticket-course.ts).
 */
import { useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { readCourseBlock, type TicketCourseBlock } from '../../../supabase/functions/_shared/ticket-course.ts';
import { courseTick, useStaffCourses } from './api';

export { applyTicketCourse } from '../../../supabase/functions/_shared/ticket-course.ts';

/** Course number → name, for the board's row mapper (a ref, so the mapper's identity never changes). */
export function useCourseNames() {
  const courses = useStaffCourses();
  const names = useRef<Map<number, string>>(new Map());
  useEffect(() => {
    names.current = new Map((courses.data?.courses ?? []).map((c) => [c.course, c.name]));
  }, [courses.data]);
  return names;
}

/** Every half minute while the switch is on and the venue fires on a timer. Idempotent on the server. */
export function useCourseTimer() {
  const courses = useStaffCourses();
  const on = !!courses.data?.enabled && courses.data.auto_fire === 'minutes';
  useEffect(() => {
    if (!on) return;
    const tick = () => { void courseTick().catch(() => {}); };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [on]);
}

/**
 * The course block of a kitchen ticket, read after this device claimed it. Throws when it cannot be read: printing
 * every line instead could start a course that waits, and a failed print is retried and alerted like any other.
 */
export async function ticketCourseFor(orderId: string, type: 'kitchen' | 'bar'): Promise<TicketCourseBlock | null> {
  if (type !== 'kitchen') return null;
  const { data, error } = await supabase.from('order_ticket_events').select('payload').eq('order_id', orderId).eq('ticket_type', type).maybeSingle();
  if (error) throw new Error(`Could not read the ticket: ${error.message}`);
  return readCourseBlock((data as { payload?: unknown } | null)?.payload ?? null);
}
