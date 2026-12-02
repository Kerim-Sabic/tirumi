/**
 * Courses (i7/courses) outside the database (supabase/tests/i7-courses.test.ts covers the SQL): the admin list's
 * rules, the guest's sentence in three languages, the ticket filter both printers share, the pad's send path, and
 * the screens: the Fire button (one key per tap, kept on retry), the guest's notice, the kitchen's "Wait" lines and
 * a bump that never starts a held line.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc, from: vi.fn() } }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), toasts) }));

import { nextBump } from '@/lib/kds-actions';
import { buildKitchenTicketText } from '@/lib/ticket-export';
import { applyTicketCourse, readCourseBlock } from '../../../supabase/functions/_shared/ticket-course.ts';
import { buildTicket, ticketToText } from '../../../supabase/functions/_shared/ticket-layout.ts';
import FireCourseButton from './FireCourseButton';
import GuestHeldCourses from './GuestHeldCourses';
import { HeldCourseLines } from './kitchen';
import { draftProblem, fireLabel, moveDraft, removeDraft, type CourseDraft } from './model';
import { sendRound, setLineCourse, withCourses, type CoursedLine } from './pad-model';
import { COURSE_STRINGS, bsAfter, heldSentence } from './strings';

const KITCHEN = { paperWidth: 80, header: '', footer: '', showPrices: false, station: 'kitchen' as const };
const answer = (data: unknown) => rpc.mockResolvedValueOnce({ data, error: null });
const refuse = (message: string) => rpc.mockResolvedValueOnce({ data: null, error: { message } });

function wrap(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

beforeEach(() => {
  rpc.mockReset();
  Object.values(toasts).forEach((t) => t.mockReset());
});
afterEach(cleanup);

const d = (name: string, fire_at_once = false): CourseDraft => ({ name, name_bs: '', name_ar: '', fire_at_once });

describe('the admin list', () => {
  it('says what stops a save', () => {
    expect(draftProblem([d('Drinks', true), d('Starters'), d('Mains')], 3)).toBeNull();
    expect(draftProblem([], 1)).toMatch(/at least one/);
    expect(draftProblem([d('A'), d('B'), d('C'), d('D'), d('E'), d('F'), d('G')], 1)).toMatch(/Up to 6/);
    expect(draftProblem([d('Drinks'), d('  ')], 1)).toBe('Course 2 needs a name.');
    expect(draftProblem([d('Mains'), d('mains')], 1)).toMatch(/Two courses/);
    expect(draftProblem([d('Drinks', true), d('Mains')], 1)).toMatch(/cannot be one that is sent at once/);
    expect(draftProblem([d('x'.repeat(41))], 1)).toMatch(/up to 40/);
  });

  it('moves and removes rows, the default course following its row', () => {
    const list = [d('Drinks', true), d('Starters'), d('Mains')];
    const up = moveDraft(list, 2, -1, 3);
    expect(up.drafts.map((x) => x.name)).toEqual(['Drinks', 'Mains', 'Starters']);
    expect(up.defaultCourse).toBe(2);
    expect(moveDraft(list, 0, -1, 3).drafts.map((x) => x.name)).toEqual(['Drinks', 'Starters', 'Mains']);
    const gone = removeDraft(list, 2, 3);
    expect(gone.drafts.map((x) => x.name)).toEqual(['Drinks', 'Starters']);
    expect(gone.defaultCourse).toBe(2);
    expect(removeDraft(list, 0, 3).defaultCourse).toBe(2);
  });

  it('labels the fire button', () => {
    expect(fireLabel('Mains')).toBe('Fire mains');
  });
});

describe('the guest\'s words', () => {
  const held = {
    name: 'Mains', name_bs: 'Glavna jela', name_ar: 'الأطباق الرئيسية',
    after: { name: 'Starters', name_bs: 'Predjela', name_ar: 'المقبلات' },
  };
  it('says a held course plainly in every guest language', () => {
    expect(heldSentence(held, 'en')).toBe('Mains: sent to the kitchen after your starters');
    expect(heldSentence(held, 'bs')).toBe('Glavna jela: šaljemo u kuhinju nakon predjela');
    expect(heldSentence(held, 'ar')).toBe('الأطباق الرئيسية: تُرسل إلى المطبخ بعد المقبلات');
    expect(heldSentence({ ...held, after: null }, 'en')).toMatch(/^Mains: the kitchen starts when your waiter sends it$/);
    expect(bsAfter('Glavna jela')).toBe('glavnih jela');
    expect(bsAfter('Riblji meni')).toBe('riblji meni');
    for (const entry of Object.values(COURSE_STRINGS)) for (const lang of ['en', 'bs', 'ar'] as const) expect(entry[lang]).toBeTruthy();
  });

  it('shows the notice on the tab only while something waits', async () => {
    answer({ enabled: true, held: [{ course: 3, items: 2, ...held }] });
    wrap(<GuestHeldCourses sessionId="S" sessionToken="tok" lang="bs" />);
    expect(await screen.findByText('Glavna jela: šaljemo u kuhinju nakon predjela')).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('guest_course_status', { _session_id: 'S', _session_token: 'tok' });
    cleanup();
    answer({ enabled: true, held: [] });
    const { container } = wrap(<GuestHeldCourses sessionId="S" sessionToken="tok" lang="en" />);
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(container.textContent).toBe('');
  });
});

describe('the ticket', () => {
  const order = {
    id: 'o1', order_code: 'A12', table_number: 7, created_at: '2026-12-01T19:00:00Z', guest_name: null, section_name: null,
    notes: null, status: 'pending', total: 0,
    items: [
      { id: 'l1', quantity: 1, menu_item_name: 'Soup', notes: null, station: 'kitchen' },
      { id: 'l2', quantity: 2, menu_item_name: 'Steak', notes: null, station: 'kitchen' },
    ],
  };
  it('prints only the lines the claimed ticket carries, headed with the course; no block, as before', () => {
    const block = readCourseBlock({ course: { lines: ['l2'], names: ['Mains'], held: [{ name: 'Desserts', lines: 1 }] } });
    const paper = applyTicketCourse(order, block);
    const text = buildKitchenTicketText(paper, KITCHEN);
    expect(text).toContain('MAINS');
    expect(text).toContain('2 x Steak');
    expect(text).not.toContain('Soup');
    expect(text).toContain('Waiting: Desserts (do not start)');
    expect(applyTicketCourse(order, readCourseBlock({ items: [] }))).toBe(order);
    expect(readCourseBlock(null)).toBeNull();
    // Without the block the paper is the same as before courses existed.
    const before = ticketToText(buildTicket({ ...order, items: order.items.map(({ id: _id, ...rest }) => rest) }, { station: 'kitchen' }));
    expect(buildKitchenTicketText(order, KITCHEN)).toBe(before);
  });
});

describe('the waiter\'s pad', () => {
  const lines: CoursedLine[] = [{ id: 'a', menu_item_id: 'soup', name: 'Soup' }, { id: 'b', menu_item_id: 'steak', name: 'Steak' }];
  it('keeps the waiter\'s course on a line and sends through the wrapper only when one is set', async () => {
    const changed = setLineCourse(lines, 'b', 2);
    expect(changed[1].course).toBe(2);
    expect(setLineCourse(changed, 'b', undefined)[1]).not.toHaveProperty('course');
    expect(withCourses(changed, [{ menu_item_id: 'soup' }, { menu_item_id: 'steak' }])).toEqual([{ menu_item_id: 'soup' }, { menu_item_id: 'steak', course: 2 }]);

    const plain = vi.fn().mockResolvedValue({ order_id: 'o1' });
    await sendRound('c1', lines, [{ menu_item_id: 'soup' }], 'k1', plain);
    expect(plain).toHaveBeenCalledWith('c1', [{ menu_item_id: 'soup' }], 'k1');
    expect(rpc).not.toHaveBeenCalled();

    answer({ order_id: 'o2' });
    await sendRound('c1', changed, [{ menu_item_id: 'soup' }, { menu_item_id: 'steak' }], 'k2', plain);
    expect(rpc).toHaveBeenLastCalledWith('staff_place_order_courses', {
      _check_id: 'c1', _items: [{ menu_item_id: 'soup' }, { menu_item_id: 'steak', course: 2 }], _idempotency_key: 'k2', _guest_label: null });
  });
});

describe('Fire mains', () => {
  const view = { check_id: 'c1', enabled: true, next: { course: 3, name: 'Mains' }, courses: [{ course: 3, name: 'Mains', held: 2, sent: 0, fire_at_once: false, fired_at: null, how: null }] };
  const on = { enabled: true, auto_fire: 'off', auto_fire_minutes: 15, default_course: 3, courses: [], items: {} };
  it('fires the next course with one key per tap, the same key again after a failure', async () => {
    answer(on);
    answer(view);
    wrap(<FireCourseButton checkId="c1" source="till" />);
    const button = await screen.findByRole('button', { name: /Fire mains for this table: 2 waiting/ });
    expect(button.className).toMatch(/min-h-\[44px\]/);
    refuse('Failed to fetch');
    fireEvent.click(button);
    await waitFor(() => expect(toasts.error).toHaveBeenCalled());
    const first = rpc.mock.calls.find((c) => c[0] === 'staff_fire_course')![1];
    expect(first).toMatchObject({ _check_id: 'c1', _course: 3, _source: 'till' });
    answer({ fired: true, check_id: 'c1', course: 3, name: 'Mains', lines: 2 });
    fireEvent.click(screen.getByRole('button', { name: /Fire mains/ }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith('Mains sent to the kitchen', expect.anything()));
    const calls = rpc.mock.calls.filter((c) => c[0] === 'staff_fire_course');
    expect(calls[1][1]._idempotency_key).toBe(first._idempotency_key);
  });

  it('shows nothing when nothing waits, and asks nothing more when courses are off', async () => {
    answer(on);
    answer({ ...view, next: null });
    const { container } = wrap(<FireCourseButton checkId="c1" />);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('staff_check_courses', { _check_id: 'c1' }));
    expect(container.textContent).toBe('');
    cleanup();
    rpc.mockReset();
    answer({ ...on, enabled: false });
    wrap(<FireCourseButton checkId="c2" />);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('staff_courses', { _with_items: false }));
    await new Promise((r) => setTimeout(r, 50));
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(['staff_courses']);
  });
});

describe('the kitchen', () => {
  it('shows a held course under Wait, and a bump never starts it', () => {
    const held = [{ id: 'l2', quantity: 2, unit_price: 0, notes: 'medium', status: 'pending' as const, station: 'kitchen', started_at: null, ready_at: null,
      menu_item_name: 'Steak', allergens: null, course: 3, course_name: 'Mains', course_held: true }];
    render(<HeldCourseLines items={held} />);
    expect(screen.getByRole('region', { name: 'Mains: waiting, not fired yet' }).textContent).toMatch(/Wait · Mains.*2×.*Steak.*medium.*Wait/);
    expect(screen.queryByRole('button')).toBeNull();

    const order = { id: 'o', status: 'preparing', created_at: '2026-12-01T19:00:00Z', items: [
      { id: 'l1', status: 'ready', station: 'kitchen' }, { id: 'l2', status: 'pending', station: 'kitchen', course_held: true }] };
    expect(nextBump(order, 'all')).toBeNull();
    expect(nextBump({ ...order, items: [{ id: 'l1', status: 'pending', station: 'kitchen' }, order.items[1]] }, 'kitchen'))
      .toEqual({ kind: 'start', itemIds: ['l1'], label: 'Start all (1)' });
  });
});
