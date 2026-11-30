/**
 * @vitest-environment node
 *
 * A take-away order on every network-printer path (supabase/functions/_shared/cloud-print.ts, spoken to as a Star and an Epson printer
 * speak): the same PICKUP block, never "TABLE 0", for the ordinary ticket, a reprint, a ticket moved to the fallback printer and a
 * batched strip that mixes a table order with a pickup order.
 */
import { describe, expect, it } from 'vitest';
import {
  handleCloudPrint, STAR_STARPRNT, type ClaimedTicket, type CloudPrintBackend, type CloudPrinter,
} from '../../../supabase/functions/_shared/cloud-print.ts';
import { ticketOrderFromRow } from '../../../supabase/functions/_shared/ticket-order.ts';
import type { TicketOrder } from '../../../supabase/functions/_shared/ticket-layout.ts';

const TOKEN = 'a'.repeat(40);
const BASE = `https://proj.supabase.co/functions/v1/cloudprnt/${TOKEN}`;
const NOW = new Date('2026-12-04T11:14:00.000Z');

const line = { quantity: 1, notes: null, station: 'kitchen', menu_items: { name: 'House Burger', allergens: null }, unit_price: 18.5 };
const tableOrder: TicketOrder = ticketOrderFromRow({
  id: 'o-table', order_code: '046', created_at: '2026-12-04T11:10:00Z', guest_name: 'Amina', total: 18.5,
  table_sessions: { tables: { table_number: 7, sections: { name: 'Terasa' } } }, order_items: [line],
}, 'Marko');
const pickupOrder: TicketOrder = ticketOrderFromRow({
  id: 'o-pickup', order_code: '047', created_at: '2026-12-04T11:12:00Z', guest_name: 'Amra', total: 37,
  table_sessions: { tables: { table_number: 0, is_takeaway: true } },
  pickup_orders: { guest_name: 'Amra', pickup_at: '2026-12-04T11:30:00Z', asap: false },
  order_items: [{ ...line, quantity: 2 }],
}, null);
const asapOrder: TicketOrder = ticketOrderFromRow({
  id: 'o-asap', order_code: '048', created_at: '2026-12-04T11:13:00Z', guest_name: 'Kenan', total: 9,
  table_sessions: { tables: { table_number: 0, is_takeaway: true } },
  pickup_orders: { guest_name: 'Kenan', pickup_at: '2026-12-04T11:25:00Z', asap: true },
  order_items: [line],
}, null);

const printer: CloudPrinter = { id: 'p-1', name: 'Kitchen printer', station: 'kitchen', paper_width: 80, plain_text: true, next_ticket_id: 't-1', test_pending: false };

type Member = { ticket_id: string; order_id: string; ticket_type: string; original_printed_at: string | null };

/** A queue with one claim ready: the job the printer is handed, whatever it asks for. */
function fake(orders: Record<string, TicketOrder>, claimed: ClaimedTicket) {
  const calls: { fn: string; args: unknown[] }[] = [];
  let handed = false;
  const backend: CloudPrintBackend = {
    async checkin(token) { return token === TOKEN ? { ...printer, next_ticket_id: handed ? null : claimed.ticket_id } : null; },
    async claim() { if (handed) return null; handed = true; return claimed; },
    async report(token, ticketId, ok, error) { calls.push({ fn: 'report', args: [ticketId, ok, error] }); return ticketId; },
    async testDone() { /* not used */ },
    async loadOrder(orderId) { return orders[orderId] ?? null; },
    async settings() { return { header: 'Zelena Bašta', footer: null }; },
  };
  return { backend, calls };
}

const job = (over: Partial<ClaimedTicket> & { batch?: Member[] }): ClaimedTicket => ({
  ticket_id: 't-1', order_id: 'o-pickup', ticket_type: 'kitchen', original_printed_at: null, paper_width: 80, plain_text: true, ...over,
});

/** The Star conversation for one job: poll, fetch the job as text, confirm. Returns the paper. */
async function starPaper(backend: CloudPrintBackend): Promise<string> {
  const poll = await handleCloudPrint(new Request(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ statusCode: '200%20OK' }) }), backend, { now: NOW });
  const { jobToken } = await poll.json() as { jobReady: boolean; jobToken: string };
  const res = await handleCloudPrint(new Request(`${BASE}?type=text/plain&token=${jobToken}`), backend, { now: NOW });
  expect(res.status).toBe(200);
  return res.text();
}

/** The Epson conversation for one job: ask for work, read the ePOS-Print XML. */
async function epsonPaper(backend: CloudPrintBackend): Promise<string> {
  const res = await handleCloudPrint(new Request(BASE, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ConnectionType: 'GetRequest', ID: 'printer-1' }).toString(),
  }), backend, { now: NOW });
  return res.text();
}

const noTable = (paper: string) => {
  expect(paper).not.toMatch(/TABLE\s+[-0?]/i);
  expect(paper).not.toMatch(/\bTABLE\b/);
};

describe('the ordinary ticket of a take-away order', () => {
  it('Star: PICKUP, the time and the name, then the order code; no TABLE anywhere', async () => {
    const { backend } = fake({ 'o-pickup': pickupOrder }, job({}));
    const paper = await starPaper(backend);
    expect(paper).toContain('KITCHEN ORDER');
    expect(paper).toContain('PICKUP 12:30 Amra');
    expect(paper).toContain('#047');
    expect(paper).toContain('2 x House Burger');
    noTable(paper);
  });

  it('Star, as styled StarPRNT bytes, carries the same words', async () => {
    const { backend } = fake({ 'o-pickup': pickupOrder }, job({ plain_text: false }));
    const poll = await handleCloudPrint(new Request(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), backend, { now: NOW });
    const { jobToken } = await poll.json() as { jobToken: string };
    const res = await handleCloudPrint(new Request(`${BASE}?type=${encodeURIComponent(STAR_STARPRNT)}&token=${jobToken}`), backend, { now: NOW });
    const bytes = new Uint8Array(await res.arrayBuffer());
    const ascii = Array.from(bytes, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ' ')).join('');
    expect(ascii).toContain('PICKUP 12:30 Amra');
    expect(ascii).not.toMatch(/TABLE/);
  });

  it('Epson: the ePOS-Print XML says PICKUP too', async () => {
    const { backend } = fake({ 'o-pickup': pickupOrder }, job({}));
    const xml = await epsonPaper(backend);
    expect(xml).toContain('PICKUP 12:30 Amra');
    expect(xml).not.toMatch(/TABLE/);
  });

  it('an as-soon-as-possible order says ASAP before its time', async () => {
    const { backend } = fake({ 'o-asap': asapOrder }, job({ order_id: 'o-asap' }));
    const paper = await starPaper(backend);
    expect(paper).toContain('PICKUP ASAP 12:25 Kenan');
    noTable(paper);
  });

  it('a table order prints its table, as before', async () => {
    const { backend } = fake({ 'o-table': tableOrder }, job({ order_id: 'o-table' }));
    const paper = await starPaper(backend);
    expect(paper).toContain('TABLE 7');
    expect(paper).not.toContain('PICKUP');
  });
});

describe('a reprint and a ticket moved to the fallback printer', () => {
  it('a reprint carries the REPRINT band with the original time, and the same PICKUP block', async () => {
    const { backend } = fake({ 'o-pickup': pickupOrder }, job({ original_printed_at: '2026-12-04T11:12:30Z' }));
    const paper = await starPaper(backend);
    expect(paper).toContain('*** REPRINT ***');
    expect(paper).toContain('ORIGINAL');
    expect(paper).toContain('PICKUP 12:30 Amra');
    noTable(paper);
  });

  it('the fallback printer renders the same order the same way (the layout does not depend on which printer prints it)', async () => {
    const onKitchen = await starPaper(fake({ 'o-pickup': pickupOrder }, job({})).backend);
    // The Bar printer (a different station and paper width) is handed the kitchen ticket moved to it.
    const bar = fake({ 'o-pickup': pickupOrder }, job({ paper_width: 58 }));
    const onBar = await starPaper(bar.backend);
    // 58 mm paper holds 16 double-size characters: the line wraps after the time, as it does on every path.
    expect(onBar).toMatch(/PICKUP 12:30\s+Amra/);
    expect(onBar).toContain('KITCHEN ORDER');
    noTable(onBar);
    expect(onKitchen).toContain('PICKUP 12:30 Amra');
  });

  it('an order that cannot be loaded is reported failed, so print safety retries it, and nothing prints "TABLE 0" in its place', async () => {
    const { backend, calls } = fake({}, job({}));
    const poll = await handleCloudPrint(new Request(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), backend, { now: NOW });
    const { jobToken } = await poll.json() as { jobToken: string };
    const res = await handleCloudPrint(new Request(`${BASE}?type=text/plain&token=${jobToken}`), backend, { now: NOW });
    expect(res.status).toBe(404);
    expect(calls).toEqual([{ fn: 'report', args: ['t-1', false, 'The order could not be loaded'] }]);
  });
});

describe('a batched strip', () => {
  const members: Member[] = [
    { ticket_id: 't-1', order_id: 'o-table', ticket_type: 'kitchen', original_printed_at: null },
    { ticket_id: 't-2', order_id: 'o-pickup', ticket_type: 'kitchen', original_printed_at: null },
    { ticket_id: 't-3', order_id: 'o-asap', ticket_type: 'kitchen', original_printed_at: null },
  ];
  const orders = { 'o-table': tableOrder, 'o-pickup': pickupOrder, 'o-asap': asapOrder };

  it('mixes a table order and pickup orders on one strip: each keeps its own table or PICKUP block, in order', async () => {
    const { backend } = fake(orders, job({ ticket_id: 't-1', order_id: 'o-table', batch: members }));
    const paper = await starPaper(backend);
    expect(paper).toContain('3 ORDERS TOGETHER');
    expect(paper).toContain('ORDER 2 OF 3');
    expect(paper).toContain('ORDER 3 OF 3');
    const table = paper.indexOf('TABLE 7');
    const pickup = paper.indexOf('PICKUP 12:30 Amra');
    const asap = paper.indexOf('PICKUP ASAP 12:25 Kenan');
    expect(table).toBeGreaterThan(-1);
    expect(pickup).toBeGreaterThan(table);
    expect(asap).toBeGreaterThan(pickup);
    // The only table on the strip is the real one.
    expect(paper.match(/TABLE/g)).toHaveLength(1);
    expect(paper).toContain('#046');
    expect(paper).toContain('#047');
    expect(paper).toContain('#048');
  });

  it('a strip of pickup orders only has no table at all, on Epson too', async () => {
    const only = members.slice(1);
    const xml = await epsonPaper(fake(orders, job({ ticket_id: 't-2', order_id: 'o-pickup', batch: only })).backend);
    expect(xml).toContain('2 ORDERS TOGETHER');
    expect(xml).toContain('PICKUP 12:30 Amra');
    expect(xml).toContain('PICKUP ASAP 12:25 Kenan');
    expect(xml).not.toMatch(/TABLE/);
  });

  it('a reprint inside a strip keeps its own REPRINT band and its PICKUP block', async () => {
    const withReprint = members.map((m) => (m.order_id === 'o-pickup' ? { ...m, original_printed_at: '2026-12-04T11:12:30Z' } : m));
    const paper = await starPaper(fake(orders, job({ ticket_id: 't-1', order_id: 'o-table', batch: withReprint })).backend);
    expect(paper.match(/\*\*\* REPRINT \*\*\*/g)).toHaveLength(1);
    expect(paper.indexOf('REPRINT')).toBeGreaterThan(paper.indexOf('ORDER 2 OF 3'));
    expect(paper).toContain('PICKUP 12:30 Amra');
  });

  it('when one order of a strip cannot be loaded, the whole job is reported failed (none is confirmed as printed)', async () => {
    const { backend, calls } = fake({ 'o-table': tableOrder }, job({ ticket_id: 't-1', order_id: 'o-table', batch: members.slice(0, 2) }));
    const poll = await handleCloudPrint(new Request(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), backend, { now: NOW });
    const { jobToken } = await poll.json() as { jobToken: string };
    const res = await handleCloudPrint(new Request(`${BASE}?type=text/plain&token=${jobToken}`), backend, { now: NOW });
    expect(res.status).toBe(404);
    expect(calls).toEqual([{ fn: 'report', args: ['t-1', false, 'An order of this batch could not be loaded'] }]);
  });
});
