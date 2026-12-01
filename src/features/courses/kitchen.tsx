/**
 * Courses on the kitchen board: the held lines of a ticket, under "Wait", greyed, with no button. The database
 * keeps such a line pending whatever a stale screen asks (course_hold_guard), so it cannot be started by mistake.
 * The board's data helpers are in kitchen-data.ts.
 */
import { Hourglass } from 'lucide-react';
import type { KitchenItem } from '@/components/staff/KitchenOrderCard';

/** The held lines of one ticket, grouped by course: "Wait · Mains". */
export function HeldCourseLines({ items }: { items: readonly KitchenItem[] }) {
  const groups = new Map<string, KitchenItem[]>();
  for (const item of items) {
    const name = item.course_name ?? (item.course ? `Course ${item.course}` : 'Later');
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return (
    <>
      {[...groups.entries()].map(([name, lines]) => (
        <section key={name} aria-label={`${name}: waiting, not fired yet`} data-held-course={name}
          className="mt-1 rounded-xl border border-dashed border-border bg-background/60 px-2.5 py-1.5">
          <p className="flex items-center gap-1.5 text-xs md:text-sm font-sans font-semibold uppercase tracking-wide text-muted-foreground">
            <Hourglass className="h-3.5 w-3.5" aria-hidden />
            Wait · {name}
          </p>
          <ul className="mt-0.5 space-y-0.5">
            {lines.map((item) => (
              <li key={item.id} className="flex min-h-[32px] items-center gap-2 text-[15px] md:text-[17px] font-sans leading-snug text-muted-foreground">
                <span className="tabular-nums font-semibold">{item.quantity}×</span>
                <span className="min-w-0 flex-1">{item.menu_item_name}{item.notes ? <span className="text-sm"> · {item.notes}</span> : null}</span>
                <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide">Wait</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
