/**
 * @vitest-environment node
 *
 * The floor monitor's tiles as the plan draws them: the state in words, how long, who, what it owes.
 */
import { describe, expect, it } from 'vitest';
import type { FloorTileData } from '@/components/monitor/FloorTile';
import type { FloorStatus } from '@/components/monitor/floor-state';
import { monitorInfo } from './adapters';

const NOW = Date.parse('2026-12-01T20:00:00Z');
const minutesAgo = (m: number) => NOW - m * 60_000;

const tile = (id: string, status: FloorStatus, over: Partial<FloorTileData> = {}): FloorTileData => ({
  id, number: 1, sectionName: 'Terrace', sectionColor: null, status, seatedSince: new Date(minutesAgo(40)).toISOString(), guestName: null, covers: null,
  owed: 0, cooking: 0, readyCount: 0, awaitingPayment: 0, waiterName: 'Amra Kovač', goingName: null, ...over,
});
const status = (kind: FloorStatus['kind'], since: number | null = null): FloorStatus => ({ kind, since, also: [] });

describe('the monitor\'s tiles on the plan', () => {
  it('keeps the loud states and says how long they have waited', () => {
    const info = monitorInfo([
      tile('a', status('calling', minutesAgo(2))), tile('b', status('bill', minutesAgo(5))), tile('c', status('ready', minutesAgo(3))), tile('d', status('late', minutesAgo(18))),
    ], NOW, true);
    expect([...info.values()].map((i) => [i.kind, i.age])).toEqual([['calling', '2m'], ['bill', '5m'], ['ready', '3m'], ['late', '18m']]);
  });

  it('splits "seated" into ordered, owes and seated, by what the table has', () => {
    const info = monitorInfo([
      tile('a', status('seated'), { cooking: 2 }), tile('b', status('seated'), { owed: 24 }), tile('c', status('seated')), tile('d', status('seated'), { cooking: 1, owed: 9 }),
    ], NOW, true);
    expect([...info.values()].map((i) => i.kind)).toEqual(['ordered', 'owes', 'seated', 'ordered']);
    // How long the guests have sat, for the quiet ones.
    expect(info.get('c')?.age).toBe('40m');
    expect(info.get('b')?.owes).toBe('24.00 KM');
  });

  it('has a free table with no age, and the waiter\'s initials only when asked', () => {
    const t = tile('a', status('free'), { seatedSince: null });
    expect(monitorInfo([t], NOW, true).get('a')).toMatchObject({ kind: 'free', age: null, initials: 'AK', interactive: true });
    expect(monitorInfo([t], NOW, false).get('a')?.initials).toBeNull();
  });
});
