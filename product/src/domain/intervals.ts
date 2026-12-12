import type { Availability, Holiday, Interval, MaterializedEvent } from '@/domain/types';
import {
  getIsoWeekday,
  MS_PER_MINUTE,
  parseEventTimeMs,
  toVietnamIso,
  vnDateEndMs,
  vnDateStartMs,
} from '@/domain/dateUtils';

/**
 * Half-open interval overlap check: [a.start, a.end) overlaps [b.start, b.end)
 * Adjacent intervals (a.end === b.start) do NOT overlap.
 */
export function intervalsOverlap(a: Interval, b: Interval): boolean {
  return a.startMs < b.endMs && b.startMs < a.endMs;
}

/**
 * Merge overlapping or adjacent intervals into sorted disjoint intervals.
 */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const valid = intervals
    .filter((i) => i.endMs > i.startMs)
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  if (valid.length === 0) return [];
  const merged: Interval[] = [{ ...valid[0] }];
  for (let i = 1; i < valid.length; i++) {
    const cur = valid[i];
    const last = merged[merged.length - 1];
    if (cur.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, cur.endMs);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

/**
 * Clip an interval to [boundStartMs, boundEndMs). Returns null if empty.
 */
export function clipInterval(interval: Interval, boundStartMs: number, boundEndMs: number): Interval | null {
  const startMs = Math.max(interval.startMs, boundStartMs);
  const endMs = Math.min(interval.endMs, boundEndMs);
  if (endMs <= startMs) return null;
  return { startMs, endMs };
}

/**
 * Subtract a list of busy intervals from a list of available window intervals.
 */
export function subtractIntervals(windows: Interval[], busy: Interval[]): Interval[] {
  const mergedWindows = mergeIntervals(windows);
  const mergedBusy = mergeIntervals(busy);
  if (mergedWindows.length === 0) return [];
  if (mergedBusy.length === 0) return mergedWindows;

  const result: Interval[] = [];
  for (const w of mergedWindows) {
    let cursor = w.startMs;
    for (const b of mergedBusy) {
      if (b.endMs <= cursor) continue;
      if (b.startMs >= w.endMs) break;
      if (b.startMs > cursor) {
        result.push({ startMs: cursor, endMs: Math.min(b.startMs, w.endMs) });
      }
      cursor = Math.max(cursor, b.endMs);
      if (cursor >= w.endMs) break;
    }
    if (cursor < w.endMs) {
      result.push({ startMs: cursor, endMs: w.endMs });
    }
  }
  return result;
}

export function totalIntervalMinutes(intervals: Interval[]): number {
  return intervals.reduce((acc, iv) => acc + Math.max(0, iv.endMs - iv.startMs) / MS_PER_MINUTE, 0);
}

/**
 * Convert a date's availability config into millisecond intervals.
 */
export function getDayAvailabilityWindows(
  dateStr: string,
  availability: Availability[],
  confirmedLeaves: Holiday[] = [],
): Interval[] {
  const hasBlockingLeave = confirmedLeaves.some(
    (h) => h.date === dateStr && h.confirmed && h.blocksAvailability,
  );
  if (hasBlockingLeave) return [];

  const weekday = getIsoWeekday(dateStr);
  const config = availability.find((a) => a.weekday === weekday);
  if (!config || config.windows.length === 0) return [];

  const windows: Interval[] = [];
  for (const w of config.windows) {
    const startMs = Date.parse(toVietnamIso(dateStr, w.start));
    const endMs = Date.parse(toVietnamIso(dateStr, w.end));
    if (endMs > startMs) {
      windows.push({ startMs, endMs });
    }
  }
  return mergeIntervals(windows);
}

/**
 * Convert busy events into millisecond intervals clipped to a specific local day.
 */
export function getDayBusyIntervals(
  dateStr: string,
  events: Pick<MaterializedEvent, 'start' | 'end' | 'allDay' | 'busy'>[],
): Interval[] {
  const dayStart = vnDateStartMs(dateStr);
  const dayEnd = vnDateEndMs(dateStr);
  const raw: Interval[] = [];
  for (const ev of events) {
    if (!ev.busy) continue;
    const startMs = parseEventTimeMs(ev.start, ev.allDay);
    const endMs = parseEventTimeMs(ev.end, ev.allDay);
    const clipped = clipInterval({ startMs, endMs }, dayStart, dayEnd);
    if (clipped) raw.push(clipped);
  }
  return mergeIntervals(raw);
}

/**
 * Compute free intervals for a given date.
 * If `cutoffMs` is provided (e.g., current time for today), intervals before cutoff are excluded.
 */
export function getFreeIntervalsForDay(
  dateStr: string,
  availability: Availability[],
  events: Pick<MaterializedEvent, 'start' | 'end' | 'allDay' | 'busy'>[],
  options?: {
    cutoffMs?: number;
    minDurationMinutes?: number;
    confirmedLeaves?: Holiday[];
  },
): Interval[] {
  let windows = getDayAvailabilityWindows(dateStr, availability, options?.confirmedLeaves);
  if (options?.cutoffMs !== undefined) {
    const cutoff = options.cutoffMs;
    windows = windows
      .map((w) => ({ startMs: Math.max(w.startMs, cutoff), endMs: w.endMs }))
      .filter((w) => w.endMs > w.startMs);
  }
  const busy = getDayBusyIntervals(dateStr, events);
  const free = subtractIntervals(windows, busy);
  const minMins = options?.minDurationMinutes ?? 0;
  if (minMins > 0) {
    return free.filter((iv) => (iv.endMs - iv.startMs) / MS_PER_MINUTE >= minMins);
  }
  return free;
}

export function findFreeSlotsForDay(
  dateStr: string,
  availability: Availability[],
  events: Pick<MaterializedEvent, 'start' | 'end' | 'allDay' | 'busy'>[],
  durationMinutes: number,
  options?: {
    nowMs?: number;
    breakBufferMinutes?: number;
    confirmedLeaves?: Holiday[];
  },
): Interval[] {
  const breakMs = (options?.breakBufferMinutes ?? 0) * MS_PER_MINUTE;
  const paddedEvents =
    breakMs > 0
      ? events.map((ev) => {
          if (!ev.busy || ev.allDay) return ev;
          const s = parseEventTimeMs(ev.start, false) - breakMs;
          const e = parseEventTimeMs(ev.end, false) + breakMs;
          return {
            ...ev,
            start: new Date(s).toISOString(),
            end: new Date(e).toISOString(),
          };
        })
      : events;

  return getFreeIntervalsForDay(dateStr, availability, paddedEvents, {
    cutoffMs: options?.nowMs,
    minDurationMinutes: durationMinutes,
    confirmedLeaves: options?.confirmedLeaves,
  });
}
