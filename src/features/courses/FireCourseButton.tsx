/**
 * "Fire mains": sends a table's next held course to the kitchen. On the waiter phone's table card (slot
 * 'waiter.table.actions') and on the till's check panel. Shows nothing when courses are off or nothing waits.
 *
 * One idempotency key per tap, kept until the server answers: a second tap after a dropped connection fires nothing
 * twice. The kitchen ticket prints from the server's side (the print queue), not from this phone.
 */
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Flame, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { COURSE_KEYS, fetchCheckCourses, fireCourse, useStaffCourses } from './api';
import { errorText, fireLabel } from './model';

export default function FireCourseButton({ checkId, source = 'waiter', className = '' }: {
  checkId: string;
  source?: 'waiter' | 'till';
  className?: string;
}) {
  const qc = useQueryClient();
  // One cached read of the switch for every table card; a table's own view only while courses are on.
  const courses = useStaffCourses();
  const view = useQuery({
    queryKey: COURSE_KEYS.check(checkId), queryFn: () => fetchCheckCourses(checkId),
    enabled: !!checkId && !!courses.data?.enabled, refetchInterval: 15_000, staleTime: 5_000, retry: 1,
  });
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ key: string; course: number } | null>(null);
  const next = view.data?.enabled ? view.data.next : null;
  if (!next) return null;
  const waiting = view.data?.courses.find((c) => c.course === next.course)?.held ?? 0;

  const fire = async () => {
    if (busy) return;
    if (!pending.current || pending.current.course !== next.course) pending.current = { key: newIdempotencyKey(), course: next.course };
    setBusy(true);
    try {
      const r = await fireCourse(checkId, pending.current.key, next.course, source);
      pending.current = null;
      if (r.fired) toast.success(`${r.name} sent to the kitchen`, { description: `${r.lines} line${r.lines === 1 ? '' : 's'} · the ticket prints now` });
      else toast.info(`${next.name} already went to the kitchen`);
      void qc.invalidateQueries({ queryKey: COURSE_KEYS.all });
      void qc.invalidateQueries({ queryKey: ['till'] });
    } catch (error) {
      toast.error(`${next.name} not sent: ${errorText(error)}`, { duration: 8000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      onClick={() => { void fire(); }}
      disabled={busy}
      data-fire-course={next.course}
      aria-label={`${fireLabel(next.name)} for this table${waiting ? `: ${waiting} waiting` : ''}`}
      className={`min-h-[44px] w-full rounded-xl text-base font-semibold ${className}`}
    >
      {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden /> : <Flame className="mr-1.5 h-4 w-4" aria-hidden />}
      {fireLabel(next.name)}
      {waiting > 0 && <span className="ml-1.5 rounded-full bg-primary-foreground/20 px-1.5 text-sm tabular-nums">{waiting}</span>}
    </Button>
  );
}

/** The slot's shape: the waiter phone's table card. */
export function WaiterFireCourse({ checkId }: { checkId: string }) {
  return <FireCourseButton checkId={checkId} source="waiter" />;
}
