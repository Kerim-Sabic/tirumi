/**
 * Courses on the waiter's order pad (src/features/waiter/OrderPad.tsx): each line shows its course and the waiter
 * can move it to another before sending ("the soup as a main"). A line the waiter did not touch goes as the menu
 * says, decided by the server. Sending with a course on any line goes through staff_place_order_courses, a thin
 * wrapper over staff_place_order with the same idempotency key, so a retried send is still one order.
 */
import { ChevronDown, Layers } from 'lucide-react';
import { useStaffCourses } from './api';
import type { CoursedLine } from './pad-model';

/** "Course: Mains ▾" under a pad line. Nothing while courses are off. 44 px to tap. */
export function CourseChip({ line, onChange }: { line: CoursedLine; onChange: (course: number | undefined) => void }) {
  const courses = useStaffCourses(true, true);
  if (!courses.data?.enabled || courses.data.courses.length === 0) return null;
  const menuCourse = courses.data.items[line.menu_item_id];
  const value = line.course ?? menuCourse ?? '';
  return (
    <label className="mt-1 flex min-h-[44px] items-center gap-2 text-[13px] text-muted-foreground" data-course-chip>
      <Layers className="h-4 w-4 shrink-0" aria-hidden />
      <span className="shrink-0">Course</span>
      <span className="relative inline-flex min-w-0">
        <select
          value={value}
          aria-label={`Course for ${line.name}`}
          onChange={(e) => {
            const n = Number(e.target.value);
            onChange(!n || n === menuCourse ? undefined : n);
          }}
          className={`h-11 min-w-0 appearance-none rounded-full border py-0 pl-3.5 pr-9 text-[14px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            line.course ? 'border-primary bg-primary/10 text-foreground' : 'border-border bg-card text-foreground'}`}
        >
          {courses.data.courses.map((c) => (
            <option key={c.course} value={c.course}>{c.name}{c.course === menuCourse ? ' (menu)' : ''}</option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      </span>
    </label>
  );
}
