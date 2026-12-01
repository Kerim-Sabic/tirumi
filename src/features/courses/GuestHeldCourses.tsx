/**
 * On the guest's tab (slot 'guest.tab.after-orders'): a course that waits, said plainly, in the guest's
 * language: "Mains: sent to the kitchen after your starters". Nothing when courses are off or nothing waits.
 */
import { useQuery } from '@tanstack/react-query';
import { Hourglass } from 'lucide-react';
import type { SlotProps } from '@/components/slots';
import { COURSE_KEYS, fetchGuestCourses } from './api';
import { courseText, heldSentence } from './strings';

export default function GuestHeldCourses({ sessionId, sessionToken, lang }: SlotProps['guest.tab.after-orders']) {
  const view = useQuery({
    queryKey: COURSE_KEYS.guest(sessionId),
    queryFn: () => fetchGuestCourses(sessionId, sessionToken),
    enabled: !!sessionId && !!sessionToken,
    // Off at this restaurant: asked once, never again.
    refetchInterval: (q) => (q.state.data?.enabled ? 15_000 : false),
    staleTime: 5_000,
    retry: 1,
  });
  const held = view.data?.enabled ? view.data.held : [];
  if (held.length === 0) return null;
  return (
    <section className="mx-4 mt-3 rounded-3xl border border-border/70 bg-card px-4 py-3 shadow-[0_1px_2px_rgba(20,30,25,0.04)]"
      aria-label={courseText('title', lang)} data-guest-held-courses>
      <p className="flex items-center gap-2 font-sans text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
        <Hourglass className="h-4 w-4" aria-hidden /> {courseText('title', lang)}
      </p>
      <ul className="mt-1.5 space-y-1.5">
        {held.map((h) => (
          <li key={h.course} className="font-sans text-[15px] leading-snug text-foreground">
            {heldSentence(h, lang)}
          </li>
        ))}
      </ul>
    </section>
  );
}
