/**
 * The outbox every connector reads (docs/architecture/phase1.md 2.8).
 * Writers call public.emit_event() in the same transaction as the change;
 * the list below must match the CHECK on public.domain_events.type
 * (supabase/tests/w0-contracts.test.ts compares them).
 */
import type { CurrencyCode, Minor } from './money';
import type { LineSource, OrderLineView } from './order';
import type { PaymentView } from './payment';

export const EVENT_TYPES = [
  'check.opened', 'check.closed',
  'order.placed', 'order.status_changed', 'order.cancelled',
  'line.voided', 'adjustment.applied', 'adjustment.voided',
  'payment.recorded', 'payment.voided', 'refund.recorded',
  'shift.opened', 'shift.closed', 'day.closed',
  'menu.changed', 'item.availability_changed',
  'fiscal.requested', 'fiscal.issued', 'fiscal.failed', 'fiscal.unknown',
  'guest.joined',
  // Print safety (20261224000100): a ticket did not print, was printed again by a person, or printed after it had failed.
  'print.failed', 'print.reprinted', 'print.recovered',
  // Courses (20261229000100): a held course of a table was sent to the kitchen.
  'course.fired',
  // Walk-in waitlist (20261230000100): ids, party size and minutes only; never the guest's name or note.
  'waitlist.joined', 'waitlist.called', 'waitlist.seated', 'waitlist.left', 'waitlist.no_show',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export interface EventPayloads {
  'check.opened': { check_id: string; table_id: string; table_number: number; opened_by: 'guest' | 'waiter' | 'till'; covers: number | null };
  'check.closed': { check_id: string; gross_minor: Minor; adjustments_minor: Minor; paid_minor: Minor; currency: CurrencyCode };
  'order.placed': { order_id: string; check_id: string; order_code: string | null; added_via: LineSource; lines: OrderLineView[]; total_minor: Minor; currency: CurrencyCode };
  /** Reserved: nobody emits it in phase 1. */
  'order.status_changed': { order_id: string; check_id: string; from: string; to: string };
  'order.cancelled': { order_id: string; check_id: string; reason: string };
  'line.voided': { order_item_id: string; order_id: string; check_id: string; quantity: number; amount_minor: Minor; reason: string; by: string | null; currency: CurrencyCode };
  'adjustment.applied': { adjustment_id: string; check_id: string; order_item_id: string | null; kind: string; amount_minor: Minor; reason: string; currency: CurrencyCode };
  'adjustment.voided': { adjustment_id: string; check_id: string; order_item_id: string | null; kind: string; amount_minor: Minor; reason: string; currency: CurrencyCode };
  'payment.recorded': PaymentView;
  'payment.voided': { payment_id: string; reason: string };
  'refund.recorded': PaymentView;
  'shift.opened': { shift_id: string; opening_float_minor: Minor; currency: CurrencyCode };
  'shift.closed': { shift_id: string; expected_cash_minor: Minor; counted_cash_minor: Minor; currency: CurrencyCode };
  'day.closed': { business_day: string; z_number: number; totals: Record<string, unknown> };
  'menu.changed': { menu_item_ids: string[] };
  'item.availability_changed': { menu_item_id: string; available: boolean; until: string | null; reason: 'manual' | 'stock' | 'daypart' };
  'fiscal.requested': { fiscal_document_id: string; payment_id: string; adapter: string };
  'fiscal.issued': { fiscal_document_id: string; payment_id: string; adapter: string; receipt_number: string };
  'fiscal.failed': { fiscal_document_id: string; payment_id: string; adapter: string; error: string };
  'fiscal.unknown': { fiscal_document_id: string; payment_id: string; adapter: string; error: string };
  /** No phone, no name: identifiers never leave in events. */
  'guest.joined': { guest_id: string; check_id: string };
  /** A kitchen or bar ticket needs a person. No guest data: the table and the order code only. */
  'print.failed': { ticket_id: string; station: 'kitchen' | 'bar'; kind: 'printer_error' | 'no_printer' | 'no_ack'; printer: string | null; table_number: number | null; order_code: string | null };
  'print.reprinted': { ticket_id: string; station: 'kitchen' | 'bar'; previous_status: string };
  'print.recovered': { ticket_id: string; station: 'kitchen' | 'bar'; fallback: boolean };
  /** A waiter, the till or the venue's timer fired a table's course. No guest data. */
  'course.fired': { check_id: string; course: number; name: string; how: 'waiter' | 'till' | 'auto_ready' | 'auto_minutes'; order_ids: string[]; lines: number };
  /** The walk-in queue. No name, no note: an entry id, the party size and minutes. */
  'waitlist.joined': { entry_id: string; party_size: number; source: 'staff' | 'guest'; position: number };
  'waitlist.called': { entry_id: string; party_size: number; again: boolean; waited_minutes: number };
  'waitlist.seated': { entry_id: string; party_size: number; table_number: number | null; waited_minutes: number };
  'waitlist.left': { entry_id: string; party_size: number; by: 'staff' | 'guest'; was: 'waiting' | 'called'; waited_minutes: number };
  'waitlist.no_show': { entry_id: string; party_size: number; called_minutes: number };
}

/** What a connector receives. */
export interface EventEnvelope<T extends EventType = EventType> {
  event_id: string;
  type: T;
  version: 1;
  venue_id: string;
  occurred_at: string;
  idempotency_key: string | null;
  aggregate: { type: string; id: string };
  payload: EventPayloads[T];
}

export const isEventType = (s: string): s is EventType => (EVENT_TYPES as readonly string[]).includes(s);
