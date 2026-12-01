/**
 * Courses on the waiter's order pad, as pure rules: the waiter's course on a line, and how the round is sent
 * (src/features/courses/pad.tsx shows the chooser).
 */
import { placeOrderWithCourses } from './api';

export interface CoursedLine { id: string; menu_item_id: string; name: string; course?: number }

/** The waiter's course on one line; undefined puts it back to the menu's. */
export function setLineCourse<T extends CoursedLine>(lines: readonly T[], id: string, course: number | undefined): T[] {
  return lines.map((l) => {
    if (l.id !== id) return l;
    const next = { ...l };
    if (course === undefined) delete next.course; else next.course = course;
    return next;
  });
}

/** The pad's order input with the waiter's course on the lines that have one. */
export function withCourses<I extends object>(lines: readonly CoursedLine[], input: readonly I[]): (I & { course?: number })[] {
  return input.map((x, i) => (lines[i]?.course ? { ...x, course: lines[i].course } : x));
}

/**
 * Send the round: through the courses wrapper when the waiter chose a course for any line, else exactly as before.
 */
export function sendRound<R, I extends object>(
  checkId: string, lines: readonly CoursedLine[], input: I[], key: string,
  plain: (checkId: string, input: I[], key: string) => Promise<R>,
): Promise<R> {
  if (!lines.some((l) => l.course)) return plain(checkId, input, key);
  return placeOrderWithCourses<R>(checkId, withCourses(lines, input), key);
}
