/**
 * Courses, hold and fire (i7/courses): the shapes the RPCs of
 * supabase/migrations/20261229000100_courses.sql return, and the pure rules the
 * screens share. No React, no client: unit-tested in model.test.ts.
 */

export type AutoFire = 'off' | 'ready' | 'minutes';

export interface Course {
  course: number;
  name: string;
  name_bs: string | null;
  name_ar: string | null;
  fire_at_once: boolean;
}

/** staff_courses(): the switch, the list, and each dish's course as the menu sets it. */
export interface StaffCourses {
  enabled: boolean;
  auto_fire: AutoFire;
  auto_fire_minutes: number;
  default_course: number;
  courses: Course[];
  /** menu_item_id → course; empty while the switch is off. */
  items: Record<string, number>;
}

/** staff_check_courses(): one table. */
export interface CheckCourses {
  check_id: string;
  enabled: boolean;
  next: { course: number; name: string } | null;
  courses: { course: number; name: string; fire_at_once: boolean; held: number; sent: number; fired_at: string | null; how: string | null }[];
}

export interface FireResult {
  fired: boolean;
  check_id: string;
  course: number | null;
  name: string | null;
  lines: number;
  replayed?: boolean;
}

/** guest_course_status(): what of the guest's table waits, in their three languages. */
export interface GuestCourses {
  enabled: boolean;
  held: {
    course: number;
    name: string;
    name_bs: string;
    name_ar: string;
    items: number;
    after: { course: number; name: string; name_bs: string; name_ar: string } | null;
  }[];
}

/** admin_get_courses(). */
export interface AdminCourses {
  enabled: boolean;
  auto_fire: AutoFire;
  auto_fire_minutes: number;
  default_course: number;
  courses: Course[];
  categories: { id: string; name: string; name_bs: string | null; course: number | null }[];
  overrides: { id: string; name: string; course: number | null }[];
}

/** One row of the admin's list while it is being edited. */
export interface CourseDraft {
  name: string;
  name_bs: string;
  name_ar: string;
  fire_at_once: boolean;
}

export const MAX_COURSES = 6;
export const NAME_MAX = 40;

export const toDraft = (c: Course): CourseDraft => ({
  name: c.name, name_bs: c.name_bs ?? '', name_ar: c.name_ar ?? '', fire_at_once: c.fire_at_once,
});

/** The words on the fire button: "Fire mains". */
export const fireLabel = (name: string): string => `Fire ${name.toLocaleLowerCase('en')}`;

/** A course's name, by number, from the list ("Course 3" when the list does not have it). */
export function courseName(courses: readonly Pick<Course, 'course' | 'name'>[], n: number | null | undefined): string {
  if (n == null) return '';
  return courses.find((c) => c.course === n)?.name ?? `Course ${n}`;
}

/** What the admin may save, or why not. */
export function draftProblem(drafts: readonly CourseDraft[], defaultCourse: number): string | null {
  if (drafts.length < 1) return 'Keep at least one course.';
  if (drafts.length > MAX_COURSES) return `Up to ${MAX_COURSES} courses.`;
  const empty = drafts.findIndex((d) => !d.name.trim());
  if (empty >= 0) return `Course ${empty + 1} needs a name.`;
  const long = drafts.findIndex((d) => [d.name, d.name_bs, d.name_ar].some((v) => v.trim().length > NAME_MAX));
  if (long >= 0) return `Course ${long + 1}: names are up to ${NAME_MAX} characters.`;
  const seen = new Set<string>();
  for (const d of drafts) {
    const k = d.name.trim().toLocaleLowerCase();
    if (seen.has(k)) return `Two courses are called “${d.name.trim()}”.`;
    seen.add(k);
  }
  if (defaultCourse < 1 || defaultCourse > drafts.length) return 'Pick the default course for dishes.';
  if (drafts[defaultCourse - 1]?.fire_at_once) return 'The default course for dishes cannot be one that is sent at once.';
  return null;
}

/** Move a row up or down; the default course follows the row it pointed at. */
export function moveDraft(drafts: readonly CourseDraft[], index: number, by: -1 | 1, defaultCourse: number): { drafts: CourseDraft[]; defaultCourse: number } {
  const to = index + by;
  if (to < 0 || to >= drafts.length) return { drafts: [...drafts], defaultCourse };
  const next = [...drafts];
  [next[index], next[to]] = [next[to], next[index]];
  const d = defaultCourse - 1;
  const nd = d === index ? to : d === to ? index : d;
  return { drafts: next, defaultCourse: nd + 1 };
}

/** Remove a row; the default course follows, or falls back to the first course not sent at once. */
export function removeDraft(drafts: readonly CourseDraft[], index: number, defaultCourse: number): { drafts: CourseDraft[]; defaultCourse: number } {
  const next = drafts.filter((_, i) => i !== index);
  let d = defaultCourse - 1;
  if (d === index) d = Math.max(0, next.findIndex((x) => !x.fire_at_once));
  else if (d > index) d -= 1;
  return { drafts: next, defaultCourse: Math.min(Math.max(d + 1, 1), Math.max(next.length, 1)) };
}

export const AUTO_FIRE_LABEL: Record<AutoFire, string> = {
  off: 'Only when a waiter fires it',
  ready: 'When the previous course is ready',
  minutes: 'A set time after the previous course',
};

/** A database error as a sentence for staff. */
export function errorText(error: unknown): string {
  const message = (error as { message?: string } | null)?.message ?? String(error ?? 'Something went wrong');
  if (message.includes('idempotency_conflict')) return 'That tap was already used for something else. Try again.';
  if (message.includes('idempotency_in_progress')) return 'The first try is still on its way. Wait a moment and try again.';
  if (/Failed to fetch|NetworkError|network|timeout/i.test(message)) return 'No connection. Check the internet and try again.';
  return message;
}
