import { describe, expect, it } from 'vitest';
import {
  clampSetting, fallbackChoices, isReprinting, loudCount, loudIds, minutesSince, needsPerson, printerHealth, settingsChanged, settingsOf,
  sortFailures, stationNotices,
} from './model';
import { failure, minutesAgo, NOW, printer, state, station } from './fixtures';

describe('which failures need a person', () => {
  it('a failed ticket needs a person; a reprint already on its way does not, and is still shown', () => {
    expect(needsPerson(failure())).toBe(true);
    expect(needsPerson(failure({ ticket_status: 'queued' }))).toBe(false);
    expect(isReprinting(failure({ ticket_status: 'queued' }))).toBe(true);
    expect(isReprinting(failure({ ticket_status: 'claimed' }))).toBe(true);
    expect(isReprinting(failure())).toBe(false);
  });

  it('the loud count and ids are the failed ones only, so a reprint in flight does not ring again', () => {
    const s = state({ failures: [failure({ id: 'a' }), failure({ id: 'b', ticket_status: 'queued' }), failure({ id: 'c' })] });
    expect(loudCount(s)).toBe(2);
    expect(loudIds(s)).toEqual(['a', 'c']);
    expect(loudCount(undefined)).toBe(0);
    expect(loudIds(undefined)).toEqual([]);
  });

  it('lists the ones that need a person first, the oldest first', () => {
    const sorted = sortFailures([
      failure({ id: 'reprinting', ticket_status: 'queued', created_at: minutesAgo(30) }),
      failure({ id: 'newer', created_at: minutesAgo(2) }),
      failure({ id: 'older', created_at: minutesAgo(9) }),
    ]);
    expect(sorted.map((f) => f.id)).toEqual(['older', 'newer', 'reprinting']);
  });
});

describe('printer health', () => {
  it('online, offline (it was seen once), never connected, switched off', () => {
    expect(printerHealth(printer())).toBe('online');
    expect(printerHealth(printer({ online: false, last_seen_at: minutesAgo(5) }))).toBe('offline');
    expect(printerHealth(printer({ online: false, last_seen_at: null }))).toBe('never');
    expect(printerHealth(printer({ enabled: false, online: false }))).toBe('off');
  });

  it('counts whole minutes, never negative, and says nothing for no time', () => {
    const now = Date.parse(NOW);
    expect(minutesSince(minutesAgo(4), now)).toBe(4);
    expect(minutesSince(new Date(now + 60_000).toISOString(), now)).toBe(0);
    expect(minutesSince(null, now)).toBeNull();
    expect(minutesSince('not a date', now)).toBeNull();
  });
});

describe('the offline notice', () => {
  it('says nothing while a printer for the station is online, or the station has none (tablets)', () => {
    expect(stationNotices(state())).toEqual([]);
    expect(stationNotices(state({ stations: { kitchen: station({ has_printer: false, online: false }), bar: station() } }))).toEqual([]);
    expect(stationNotices(undefined)).toEqual([]);
  });

  it('names the silent printer, and the fallback only when it is online', () => {
    const kitchen = printer({ online: false, last_seen_at: minutesAgo(6) });
    const bar = printer({ id: 'p-bar', name: 'Bar printer', station: 'bar' });
    const waiting = state({ printers: [kitchen, bar], stations: { kitchen: station({ online: false, fallback_printer_id: 'p-bar', fallback_online: false }), bar: station() } });
    expect(stationNotices(waiting)).toEqual([{ station: 'kitchen', printers: ['Kitchen printer'], fallback: null }]);
    const moved = state({ printers: [kitchen, bar], stations: { kitchen: station({ online: false, fallback_printer_id: 'p-bar', fallback_online: true }), bar: station() } });
    expect(stationNotices(moved)).toEqual([{ station: 'kitchen', printers: ['Kitchen printer'], fallback: 'Bar printer' }]);
  });
});

describe('the settings form', () => {
  it('knows what changed, reads the saved values back, and keeps numbers inside what the server accepts', () => {
    const saved = settingsOf(station({ batch_window_seconds: 15, fallback_printer_id: 'p-bar' }));
    expect(saved).toEqual({ batch_window_seconds: 15, fallback_printer_id: 'p-bar', ack_timeout_seconds: 90, max_retries: 2 });
    expect(settingsChanged(saved, { ...saved })).toBe(false);
    expect(settingsChanged(saved, { ...saved, fallback_printer_id: null })).toBe(true);
    expect(settingsChanged(saved, { ...saved, max_retries: 3 })).toBe(true);
    expect(clampSetting('batch_window_seconds', 75)).toBe(60);
    expect(clampSetting('batch_window_seconds', -3)).toBe(0);
    expect(clampSetting('ack_timeout_seconds', 5)).toBe(30);
    expect(clampSetting('max_retries', 9)).toBe(5);
    expect(clampSetting('max_retries', Number.NaN)).toBe(0);
  });

  it('offers every enabled printer as a fallback, and not a switched-off one', () => {
    const s = state({ printers: [printer(), printer({ id: 'x', name: 'Old', enabled: false, online: false })] });
    expect(fallbackChoices(s).map((p) => p.name)).toEqual(['Kitchen printer']);
  });
});
