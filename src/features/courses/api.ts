/**
 * Courses: typed calls to the RPCs of supabase/migrations/20261229000100_courses.sql, and their hooks.
 *
 * Writes take one idempotency key per tap (phase1.md 2.9): the caller makes it when the person taps and passes the
 * same key again on a retry, so a fire that did reach the server is never sent twice.
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { AdminCourses, AutoFire, CheckCourses, CourseDraft, FireResult, GuestCourses, StaffCourses } from './model';

export const COURSE_KEYS = {
  all: ['courses'] as const,
  staff: () => ['courses', 'staff'] as const,
  check: (checkId: string) => ['courses', 'check', checkId] as const,
  guest: (sessionId: string) => ['courses', 'guest', sessionId] as const,
  admin: () => ['courses', 'admin'] as const,
};

interface RpcError { message: string; code?: string; details?: string | null; hint?: string | null }

/** Untyped on purpose: the generated types grew past TS's instantiation depth (see rpcJson in guest-api). */
async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const call = supabase.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: RpcError | null }>;
  const { data, error } = await call.call(supabase, fn, args);
  if (error) throw Object.assign(new Error(error.message), error);
  return data as T;
}

// ------------------------------------------------------------- staff

/** The switch and the list; `withItems` adds each dish's course (the waiter's pad only: the kitchen and the till do not need it). */
export const fetchStaffCourses = (withItems = false) => rpc<StaffCourses>('staff_courses', { _with_items: withItems });
export const fetchCheckCourses = (checkId: string) => rpc<CheckCourses>('staff_check_courses', { _check_id: checkId });

/** Fire the table's next held course (or the one named). `source`: where the tap was ('waiter' phone or 'till'). */
export const fireCourse = (checkId: string, idempotencyKey: string, course: number | null = null, source: 'waiter' | 'till' = 'waiter') =>
  rpc<FireResult>('staff_fire_course', { _check_id: checkId, _idempotency_key: idempotencyKey, _course: course, _source: source });

/** The automatic timer, from every open kitchen screen. Returns how many courses it fired. */
export const courseTick = () => rpc<number>('staff_courses_tick');

/** staff_place_order with the waiter's course on some lines (each line may carry "course"). */
export const placeOrderWithCourses = <T>(checkId: string, items: unknown[], idempotencyKey: string, guestLabel: string | null = null) =>
  rpc<T>('staff_place_order_courses', { _check_id: checkId, _items: items, _idempotency_key: idempotencyKey, _guest_label: guestLabel });

/** The switch, the list and each dish's course; refreshed every minute and on focus. */
export function useStaffCourses(enabled = true, withItems = false) {
  return useQuery({
    queryKey: [...COURSE_KEYS.staff(), withItems ? 'items' : 'list'], queryFn: () => fetchStaffCourses(withItems),
    enabled, staleTime: 60_000, retry: 1,
  });
}

// ------------------------------------------------------------- guest

export const fetchGuestCourses = (sessionId: string, sessionToken: string) =>
  rpc<GuestCourses>('guest_course_status', { _session_id: sessionId, _session_token: sessionToken });

// ------------------------------------------------------------- admin

export const fetchAdminCourses = () => rpc<AdminCourses>('admin_get_courses');

export const saveCourses = (args: { courses: CourseDraft[]; autoFire: AutoFire; minutes: number; defaultCourse: number; idempotencyKey: string }) =>
  rpc<AdminCourses>('admin_save_courses', {
    _courses: args.courses.map((c) => ({ name: c.name.trim(), name_bs: c.name_bs.trim() || null, name_ar: c.name_ar.trim() || null, fire_at_once: c.fire_at_once })),
    _auto_fire: args.autoFire,
    _auto_fire_minutes: args.minutes,
    _default_course: args.defaultCourse,
    _idempotency_key: args.idempotencyKey,
  });

export const setCourse = (target: 'category' | 'item', id: string, course: number | null) =>
  rpc<{ target: string; id: string; course: number | null }>('admin_set_course', { _target: target, _id: id, _course: course });
