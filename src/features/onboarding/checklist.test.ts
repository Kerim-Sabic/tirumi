import { describe, expect, it } from 'vitest';
import type { OnboardingState } from './api';
import { buildChecklist, testMenuUrl } from './checklist';

const empty = (): OnboardingState => ({
  venue: { id: 'v1', name: 'Luna', slug: 'luna', is_live: false, currency: 'BAM' },
  counts: { categories: 0, items: 0, items_available: 0, tables: 0, sections: 0, waiters: 0, waiters_with_pin: 0, printers: 0, printers_seen: 0, orders: 0 },
  settings: { print_header: 'Luna', service_open: null, service_close: null, ordering_enabled: true },
  state: { marks: {}, test_started_at: null, test_seen_at: null, test_cleared_at: null, live_at: null, test_table: null },
  test_order: null,
});
const status = (s: OnboardingState, id: string, o?: Parameters<typeof buildChecklist>[1]) => buildChecklist(s, o).steps.find((x) => x.id === id)!;

describe('the setup checklist, from data', () => {
  it('starts at an empty restaurant: nothing done, the menu is next, going live is not possible', () => {
    const list = buildChecklist(empty());
    expect(list.done).toBe(0);
    expect(list.ready).toBe(false);
    expect(list.next?.id).toBe('details');
    expect(status(empty(), 'menu')).toMatchObject({ status: 'todo', summary: 'The menu is empty', required: true });
    expect(status(empty(), 'live').summary).toBe('Needs a menu and tables');
  });

  it('turns the menu green by itself when a dish is on it, with the count in plain words', () => {
    const s = empty();
    s.counts = { ...s.counts, items: 23, items_available: 23, categories: 6 };
    expect(status(s, 'menu')).toMatchObject({ status: 'done', summary: '23 dishes on the menu in 6 categories' });
    s.counts.items_available = 1; s.counts.categories = 1;
    expect(status(s, 'menu').summary).toBe('1 dish on the menu in 1 category');
  });

  it('is ready to go live with a menu and tables, and not before', () => {
    const s = empty();
    s.counts = { ...s.counts, items_available: 5, items: 5 };
    expect(buildChecklist(s).ready).toBe(false);
    s.counts.tables = 8; s.counts.sections = 2;
    expect(buildChecklist(s).ready).toBe(true);
    expect(status(s, 'tables').summary).toBe('8 tables in 2 areas');
    expect(status(s, 'live').summary).toBe('Ready to open');
  });

  it('shows the steps that only the owner can confirm as done once marked', () => {
    const s = empty();
    s.counts.tables = 3;
    expect(status(s, 'qr').status).toBe('todo');
    s.state.marks = { qr: '2026-12-19T10:00:00Z', screens: '2026-12-19T10:05:00Z' };
    expect(status(s, 'qr').status).toBe('done');
    expect(status(s, 'screens').status).toBe('done');
  });

  it('counts staff only with a PIN', () => {
    const s = empty();
    s.counts.waiters = 2;
    expect(status(s, 'staff')).toMatchObject({ status: 'todo', summary: '2 waiters, none with a PIN yet' });
    s.counts.waiters_with_pin = 1;
    expect(status(s, 'staff')).toMatchObject({ status: 'done', summary: '1 waiter with a PIN, 1 without' });
  });

  it('follows the test order: not tried, waiting, reached the kitchen, cancelled', () => {
    const s = empty();
    s.counts = { ...s.counts, items_available: 3, tables: 2 };
    expect(status(s, 'test')).toMatchObject({ status: 'todo', summary: 'Not tried yet' });
    s.state.test_started_at = '2026-12-19T10:00:00Z';
    s.state.test_table = { id: 't1', number: 1, qr_token: 'abc' };
    expect(status(s, 'test')).toMatchObject({ status: 'waiting', summary: 'Waiting for an order from table 1' });
    s.test_order = { id: 'o1', code: 'A12', status: 'pending', created_at: '2026-12-19T10:01:00Z', released_to_kitchen_at: '2026-12-19T10:01:01Z', total: 9, has_ticket: true };
    expect(status(s, 'test')).toMatchObject({ status: 'done' });
    s.state.test_seen_at = '2026-12-19T10:01:05Z';
    s.state.test_cleared_at = '2026-12-19T10:02:00Z';
    s.test_order = { ...s.test_order, status: 'cancelled' };
    expect(status(s, 'test')).toMatchObject({ status: 'done' });
    expect(status(s, 'test').summary).toMatch(/cancelled: no money, stock or report was touched/);
  });

  it('a cancelled order that never reached the kitchen is not a passed test', () => {
    const s = empty();
    s.counts = { ...s.counts, items_available: 3, tables: 2 };
    s.state.test_started_at = '2026-12-19T10:00:00Z';
    s.state.test_cleared_at = '2026-12-19T10:00:30Z';
    s.test_order = { id: 'o1', code: 'A12', status: 'cancelled', created_at: '2026-12-19T10:00:10Z', released_to_kitchen_at: null, total: 9, has_ticket: false };
    expect(status(s, 'test').status).toBe('todo');
  });

  it('includes the features step only when its page exists', () => {
    expect(buildChecklist(empty()).steps.some((x) => x.id === 'features')).toBe(false);
    expect(buildChecklist(empty(), { featuresRoute: true }).steps.some((x) => x.id === 'features')).toBe(true);
  });

  it('is live when the restaurant is live', () => {
    const s = empty();
    s.venue.is_live = true;
    expect(buildChecklist(s)).toMatchObject({ live: true });
    expect(status(s, 'live')).toMatchObject({ status: 'done', summary: 'Your restaurant is live' });
  });

  it('says where the test menu is: the same address the QR code on the table opens', () => {
    expect(testMenuUrl('https://luna.example', { number: 4, qr_token: 'tok' })).toBe('https://luna.example/table/4?token=tok');
  });
});
