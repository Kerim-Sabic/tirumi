/**
 * One ticket for several orders (the batching window, supabase/migrations/20261224000100_print_safety.sql).
 *
 * A station can be told to hold its tickets for a few seconds and print the orders that arrived in that time as one
 * ticket, so a busy pass gets one strip of paper instead of five. Each order keeps its own table, code, time and lines
 * exactly as buildTicket() writes them (nothing is merged: two tables never share a line), under one station band
 * that says how many orders are on the strip, and a heavy divider between orders. The restaurant's header is on top
 * once and its footer at the bottom once. An order that is a reprint keeps its own REPRINT band.
 *
 * Pure and runtime-neutral, like ticket-layout.ts, so it is unit-tested (src/features/print-safety/print-batch.test.ts)
 * and runs unchanged in the cloudprnt edge function.
 */
import { buildTicket, paperColumns, type TicketLine, type TicketOptions, type TicketOrder } from './ticket-layout.ts';

export interface BatchMember {
  order: TicketOrder;
  /** When this order's ticket FIRST printed, when it is a reprint. */
  reprintOf: string | null;
}

const centered = (value: string, width: number): string => {
  const pad = Math.max(0, Math.floor((width - value.length) / 2));
  return `${' '.repeat(pad)}${value}`.padEnd(width);
};

const band = (value: string, width: number): string => centered(value, width).slice(0, Math.max(width, value.length));

/** How a batch of orders reads on paper: "3 ORDERS TOGETHER", then "ORDER 2 OF 3" before each later order. */
export function buildBatchTicket(members: readonly BatchMember[], options: Omit<TicketOptions, 'reprintOf'> = {}): TicketLine[] {
  if (members.length === 0) return [];
  const cols = paperColumns(options.paperWidth);
  const lines: TicketLine[] = [];

  members.forEach((member, index) => {
    const first = index === 0;
    const last = index === members.length - 1;
    const one = buildTicket(member.order, {
      ...options,
      header: first ? options.header : null,
      footer: last ? options.footer : null,
      reprintOf: member.reprintOf,
    });

    if (first) {
      // The station band is the first thing on the paper (after the header): put the count right under it.
      const at = one.findIndex((l) => l.kind === 'station');
      const together: TicketLine = {
        text: band(`${members.length} ORDERS TOGETHER`, cols), bold: true, invert: true, kind: 'station',
      };
      lines.push(...one.slice(0, at + 1), together, ...one.slice(at + 1));
      return;
    }
    // Later orders: no header and no second station band; a divider and "ORDER n OF m" instead.
    const body = one.filter((l) => l.kind !== 'header' && l.kind !== 'station');
    lines.push({ text: '', kind: 'gap' });
    lines.push({ text: '#'.repeat(cols), bold: true, kind: 'rule' });
    lines.push({ text: band(`ORDER ${index + 1} OF ${members.length}`, cols), bold: true, invert: true, kind: 'station' });
    lines.push(...body);
  });
  return lines;
}
