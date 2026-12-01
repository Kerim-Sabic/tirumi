/**
 * What each screen knows about a table, turned into what the plan draws (src/features/floor/state.ts). The plan itself knows
 * nothing about orders or payments: a screen says, for each table it has something to say about, its state, how long, and who.
 */
import { useEffect, useState } from 'react';
import type { FloorTileData } from '@/components/monitor/FloorTile';
import { km } from '@/lib/staff-api';
import { ageOf, initialsOf, planKind, type PlanTileInfo } from './state';

/** The time, moved on every 30 seconds: enough for "4m". No request is made. */
export function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/** The floor monitor's tiles (src/components/monitor/floor-state.ts says what each is) as the plan draws them. */
export function monitorInfo(tiles: readonly FloorTileData[], now: number, showWaiter: boolean): Map<string, PlanTileInfo> {
  const out = new Map<string, PlanTileInfo>();
  for (const t of tiles) {
    const k = t.status.kind;
    const kind = planKind({
      seated: k !== 'free',
      calling: k === 'calling', bill: k === 'bill', ready: k === 'ready', late: k === 'late',
      cooking: t.cooking, owed: t.owed,
    });
    const seatedMs = t.seatedSince ? new Date(t.seatedSince).getTime() : null;
    // The loud ones say how long they have been waiting; the rest how long the guests have sat.
    const age = k === 'free' ? null : ageOf(t.status.since !== null && t.status.since !== undefined && k !== 'seated' ? t.status.since : seatedMs, now);
    out.set(t.id, {
      kind,
      age,
      initials: showWaiter ? initialsOf(t.waiterName) : null,
      owes: t.owed > 0 ? km(t.owed) : null,
      interactive: true,
    });
  }
  return out;
}
