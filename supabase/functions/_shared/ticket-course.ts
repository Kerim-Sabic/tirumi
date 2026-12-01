/**
 * Courses on a kitchen ticket (supabase/migrations/20261229000100_courses.sql), shared by the kitchen tablet and
 * the network printer so both print the same paper.
 *
 * With courses on, a kitchen ticket's payload carries a 'course' block: the ids of the order lines this paper
 * carries, the names of their courses, and what of the order still waits. Whoever prints reads the block from the
 * ticket AFTER claiming it (the database never changes a claimed ticket's lines) and prints exactly those lines,
 * headed with the course. A ticket without the block (courses off, a bar ticket, an older row) prints as before.
 */

export interface TicketCourseBlock {
  lines: string[];
  names: string[];
  held: { name: string; lines: number }[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The block from a ticket payload (or the block itself), or null when the ticket has none. */
export function readCourseBlock(payload: unknown): TicketCourseBlock | null {
  const raw = isRecord(payload) && isRecord(payload.course) ? payload.course : isRecord(payload) && Array.isArray(payload.lines) ? payload : null;
  if (!raw || !Array.isArray(raw.lines)) return null;
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const held = Array.isArray(raw.held)
    ? raw.held.filter(isRecord).map((h) => ({ name: String(h.name ?? ''), lines: Number(h.lines ?? 0) })).filter((h) => h.name)
    : [];
  return { lines: strings(raw.lines), names: strings(raw.names), held };
}

/**
 * The order as this paper prints it: only the block's lines, and the course heading. No block: the order as it is.
 * A line the block names that the order no longer has (voided since) is simply not printed.
 */
export function applyTicketCourse<T extends { items: { id?: string | null }[]; course?: { names: string[]; held: string[] } | null }>(
  order: T,
  block: TicketCourseBlock | null,
): T {
  if (!block) return order;
  const keep = new Set(block.lines);
  return {
    ...order,
    items: order.items.filter((item) => typeof item.id === 'string' && keep.has(item.id)),
    course: { names: block.names, held: block.held.map((h) => h.name) },
  };
}
