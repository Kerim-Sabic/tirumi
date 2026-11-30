/**
 * "Get ready to open": the steps from an empty restaurant to its first real order, and where each stands.
 * Every status is computed from data the restaurant already has (dishes, tables, waiters, printers, the test
 * order); only two steps no table can show (QR codes printed, a screen opened) are the owner's say-so.
 * Pure: no React, no network. The screens only draw what this returns.
 */
import type { OnboardingState } from './api';

export type StepId = 'details' | 'menu' | 'tables' | 'qr' | 'staff' | 'screens' | 'features' | 'test' | 'live';
export type StepStatus = 'done' | 'todo' | 'waiting' | 'optional';

export interface Step {
  id: StepId;
  title: string;
  /** What is true now, in plain words ("23 dishes on the menu"). */
  summary: string;
  /** What to do when it is not done. */
  hint: string;
  status: StepStatus;
  /** Needed before the restaurant can go live. */
  required: boolean;
  /** Where the step's own screen is. */
  to?: string;
  cta: string;
  /** For the steps whose action is on this page rather than a screen of its own. */
  action?: 'import' | 'create-tables' | 'mark-qr' | 'mark-screens' | 'test' | 'go-live';
}

export interface Checklist {
  steps: Step[];
  /** Steps done of the steps there are (optional steps count when done, and are left out of the total when not). */
  done: number;
  total: number;
  /** A menu and tables: what the server needs before it will mark the restaurant live. */
  ready: boolean;
  live: boolean;
  /** The first step still to do, to continue from. */
  next: Step | null;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "09:00:00" to "09:00". */
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '');

export function buildChecklist(s: OnboardingState, options: { featuresRoute?: boolean } = {}): Checklist {
  const c = s.counts;
  const marks = s.state.marks ?? {};
  const hours = !!(s.settings.service_open && s.settings.service_close);
  const testSeen = !!s.state.test_seen_at || !!(s.test_order && (s.test_order.has_ticket || s.test_order.released_to_kitchen_at) && s.test_order.status !== 'cancelled');
  const testOpen = !!s.state.test_started_at && !s.state.test_cleared_at;
  const live = s.venue.is_live;
  const ready = c.items_available > 0 && c.tables > 0;

  const steps: Step[] = [
    {
      id: 'details', title: 'Opening hours', required: false, to: '/admin/service', cta: 'Set the hours',
      status: hours ? 'done' : 'todo',
      summary: hours ? `Open ${hhmm(s.settings.service_open)} to ${hhmm(s.settings.service_close)}` : 'No opening hours set yet',
      hint: 'Guests can order only while you are open. Set when your day starts and ends, or leave it open all day.',
    },
    {
      id: 'menu', title: 'Your menu', required: true, to: '/admin/menu', cta: 'Import your menu', action: 'import',
      status: c.items_available > 0 ? 'done' : 'todo',
      summary: c.items_available > 0
        ? `${plural(c.items_available, 'dish', 'dishes')} on the menu in ${plural(c.categories, 'category', 'categories')}`
        : 'The menu is empty',
      hint: 'Upload a spreadsheet, a till’s item list, a PDF or a photo of your menu, or paste it. You check it before anything is saved. You can also add dishes one by one.',
    },
    {
      id: 'tables', title: 'Tables and areas', required: true, to: '/admin/tables', cta: 'Set up tables', action: 'create-tables',
      status: c.tables > 0 ? 'done' : 'todo',
      summary: c.tables > 0
        ? `${plural(c.tables, 'table')}${c.sections > 0 ? ` in ${plural(c.sections, 'area')}` : ''}`
        : 'No tables yet',
      hint: 'Every table gets its own QR code. Tell us how many tables you have and in which area (inside, terrace, garden).',
    },
    {
      id: 'qr', title: 'QR codes printed', required: false, to: '/admin/qr-codes', cta: 'Print the codes', action: 'mark-qr',
      status: marks.qr ? 'done' : 'todo',
      summary: marks.qr ? 'Printed and on the tables' : c.tables > 0 ? 'Not marked as printed yet' : 'Add tables first',
      hint: 'Print the sheet, cut it up and stick one on each table. Then tap “They are on the tables”.',
    },
    {
      id: 'staff', title: 'Staff', required: false, to: '/admin/waiters', cta: 'Add staff',
      status: c.waiters_with_pin > 0 ? 'done' : 'todo',
      summary: c.waiters_with_pin > 0
        ? `${plural(c.waiters_with_pin, 'waiter')} with a PIN${c.waiters > c.waiters_with_pin ? `, ${c.waiters - c.waiters_with_pin} without` : ''}`
        : c.waiters > 0 ? `${plural(c.waiters, 'waiter')}, none with a PIN yet` : 'No waiters yet',
      hint: 'Add each waiter with a floor PIN, and a sign-in for the kitchen tablet.',
    },
    {
      id: 'screens', title: 'Kitchen screen and printers', required: false, to: '/admin/printing', cta: 'Set up the screens', action: 'mark-screens',
      status: c.printers_seen > 0 || marks.screens ? 'done' : 'optional',
      summary: c.printers_seen > 0
        ? `${plural(c.printers_seen, 'printer')} connected`
        : marks.screens ? 'A kitchen screen was opened' : 'Optional: orders can show on a screen or print',
      hint: 'Open the kitchen display on a tablet, or connect a ticket printer and print a test ticket.',
    },
    ...(options.featuresRoute ? [{
      id: 'features' as const, title: 'Features', required: false, to: '/admin/features', cta: 'See the features',
      status: 'optional' as const,
      summary: 'Optional: switch on what you will use', hint: 'Daily menu, stock, loyalty and more can be switched on when you need them.',
    }] : []),
    {
      id: 'test', title: 'A test order', required: false, cta: 'Start a test order', action: 'test',
      status: testSeen ? 'done' : testOpen ? 'waiting' : 'todo',
      summary: testSeen
        ? s.state.test_cleared_at ? 'The test order reached the kitchen and was cancelled: no money or stock was touched (the day’s report counts it as one cancelled order)' : `Order ${s.test_order?.code ?? ''} reached the kitchen`.replace('  ', ' ')
        : testOpen ? `Waiting for an order from table ${s.state.test_table?.number ?? ''}`.trim() : c.items_available > 0 && c.tables > 0 ? 'Not tried yet' : 'Needs a menu and a table first',
      hint: 'We open your guest menu at a free table. Order one dish as a guest would, then watch it arrive in the kitchen. The test is cancelled afterwards: it is never counted as a sale.',
    },
    {
      id: 'live', title: 'Go live', required: true, cta: live ? 'Live' : 'Go live', action: 'go-live',
      status: live ? 'done' : 'todo',
      summary: live ? 'Your restaurant is live' : ready ? 'Ready to open' : 'Needs a menu and tables',
      hint: 'Marks the restaurant as open for guests. You can still change everything afterwards.',
    },
  ];

  // Optional steps count only once done; the rest are the total.
  const counted = steps.filter((st) => st.required || st.status === 'done' || ['details', 'qr', 'staff', 'test'].includes(st.id));
  const done = counted.filter((st) => st.status === 'done').length;
  // What to do next: the first thing the restaurant cannot open without (a menu, tables), then the rest in order.
  const open = steps.filter((st) => st.status !== 'done' && st.status !== 'optional');
  const next = open.find((st) => st.required && st.id !== 'live') ?? open[0] ?? null;
  return { steps, done, total: counted.length, ready, live, next };
}

/** The address of the guest menu at the test table: what the QR code on it opens. */
export function testMenuUrl(origin: string, table: { number: number; qr_token: string }): string {
  return `${origin}/table/${table.number}?token=${table.qr_token}`;
}
