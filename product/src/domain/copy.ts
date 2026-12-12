import type {
  CalendarEvent,
  ConflictPolicy,
  DayTemplate,
  EventException,
  MaterializedEvent,
  TemplateException,
} from '@/domain/types';
import {
  addDaysToDateOnly,
  diffDaysDateOnly,
  generateId,
  getMondayOfWeek,
  MS_PER_MINUTE,
  msToVietnamIso,
  parseEventTimeMs,
  parseIsoToVnLocal,
  toVietnamIso,
} from '@/domain/dateUtils';
import { intervalsOverlap } from '@/domain/intervals';
import { materializeEventsForRange, type MaterializeInput } from '@/domain/recurrence';

export interface CopyConflictTarget {
  existing: MaterializedEvent;
  incomingTitle: string;
  targetDate: string;
  reason: 'duplicate' | 'overlap';
}

export interface CopyPlanResult {
  newEvents: CalendarEvent[];
  deleteEventIds: string[];
  newEventExceptions: EventException[];
  newTemplateExceptions: TemplateException[];
  skippedCount: number;
  replacedCount: number;
  conflictWarnings: CopyConflictTarget[];
}

export interface CopyOptions {
  policy: ConflictPolicy;
  keepTaskLink?: boolean;
  selectedEventIds?: string[];
}

function isExactDuplicate(a: CalendarEvent, b: MaterializedEvent): boolean {
  return (
    a.title.trim().toLowerCase() === b.title.trim().toLowerCase() &&
    a.allDay === b.allDay &&
    parseEventTimeMs(a.start, a.allDay) === parseEventTimeMs(b.start, b.allDay) &&
    parseEventTimeMs(a.end, a.allDay) === parseEventTimeMs(b.end, b.allDay)
  );
}

function shiftEventToDate(
  source: MaterializedEvent,
  targetDate: string,
  keepTaskLink: boolean,
): CalendarEvent {
  if (source.allDay) {
    const startDate = source.start.slice(0, 10);
    const endDate = source.end.slice(0, 10);
    const spanDays = Math.max(1, diffDaysDateOnly(startDate, endDate));
    return {
      id: generateId('ev'),
      title: source.title,
      categoryId: source.categoryId,
      taskId: keepTaskLink ? source.taskId : undefined,
      description: source.description,
      location: source.location,
      allDay: true,
      start: targetDate,
      end: addDaysToDateOnly(targetDate, spanDays),
      busy: source.busy,
      reminderMinutes: source.reminderMinutes,
    };
  }

  const startLocal = parseIsoToVnLocal(source.start);
  const startMs = parseEventTimeMs(source.start, false);
  const endMs = parseEventTimeMs(source.end, false);
  const durationMs = Math.max(15 * MS_PER_MINUTE, endMs - startMs);

  const newStartIso = toVietnamIso(targetDate, startLocal.timeStr);
  const newStartMs = Date.parse(newStartIso);
  const newEndIso = msToVietnamIso(newStartMs + durationMs);

  return {
    id: generateId('ev'),
    title: source.title,
    categoryId: source.categoryId,
    taskId: keepTaskLink ? source.taskId : undefined,
    description: source.description,
    location: source.location,
    allDay: false,
    start: newStartIso,
    end: newEndIso,
    busy: source.busy,
    reminderMinutes: source.reminderMinutes,
  };
}

/**
 * Filter materialized events whose start date belongs to `sourceDate`.
 */
export function getEventsOwnedByDate(
  input: MaterializeInput,
  sourceDate: string,
): MaterializedEvent[] {
  const materialized = materializeEventsForRange(input, sourceDate, sourceDate);
  return materialized.filter((ev) => {
    const startDate = ev.allDay ? ev.start.slice(0, 10) : parseIsoToVnLocal(ev.start).dateStr;
    return startDate === sourceDate;
  });
}

function planMappedCopies(
  input: MaterializeInput,
  pairs: { source: MaterializedEvent; targetDate: string }[],
  options: CopyOptions,
): CopyPlanResult {
  const newEvents: CalendarEvent[] = [];
  const deleteEventIdSet = new Set<string>();
  const newEventExceptions: EventException[] = [];
  const newTemplateExceptions: TemplateException[] = [];
  const conflictWarnings: CopyConflictTarget[] = [];
  let skippedCount = 0;
  let replacedCount = 0;

  if (pairs.length === 0) {
    return {
      newEvents,
      deleteEventIds: [],
      newEventExceptions,
      newTemplateExceptions,
      skippedCount,
      replacedCount,
      conflictWarnings,
    };
  }

  const targetDates = Array.from(new Set(pairs.map((p) => p.targetDate))).sort();
  const minTarget = targetDates[0];
  const maxTarget = targetDates[targetDates.length - 1];
  const existingInRange = materializeEventsForRange(input, minTarget, maxTarget);

  const cancelledKeys = new Set<string>();

  for (const { source, targetDate } of pairs) {
    const candidate = shiftEventToDate(source, targetDate, Boolean(options.keepTaskLink));
    const candStart = parseEventTimeMs(candidate.start, candidate.allDay);
    const candEnd = parseEventTimeMs(candidate.end, candidate.allDay);

    const conflicts = existingInRange.filter((ex) => {
      if (cancelledKeys.has(ex.id)) return false;
      if (isExactDuplicate(candidate, ex)) return true;
      if (!candidate.busy || !ex.busy) return false;
      if (candidate.allDay || ex.allDay) return false;
      const exStart = parseEventTimeMs(ex.start, ex.allDay);
      const exEnd = parseEventTimeMs(ex.end, ex.allDay);
      return intervalsOverlap({ startMs: candStart, endMs: candEnd }, { startMs: exStart, endMs: exEnd });
    });

    if (conflicts.length === 0) {
      newEvents.push(candidate);
      continue;
    }

    for (const c of conflicts) {
      conflictWarnings.push({
        existing: c,
        incomingTitle: candidate.title,
        targetDate,
        reason: isExactDuplicate(candidate, c) ? 'duplicate' : 'overlap',
      });
    }

    if (options.policy === 'skip') {
      skippedCount++;
      continue;
    }

    if (options.policy === 'replace') {
      for (const c of conflicts) {
        if (cancelledKeys.has(c.id)) continue;
        cancelledKeys.add(c.id);
        replacedCount++;
        if (c.sourceType === 'event') {
          deleteEventIdSet.add(c.id);
        } else if (c.sourceType === 'rule' && c.seriesId && c.occurrenceDate) {
          newEventExceptions.push({
            seriesId: c.seriesId,
            occurrenceDate: c.occurrenceDate,
            cancelled: true,
          });
        } else if (
          c.sourceType === 'template' &&
          c.assignmentId &&
          c.occurrenceDate &&
          c.blockId
        ) {
          newTemplateExceptions.push({
            assignmentId: c.assignmentId,
            date: c.occurrenceDate,
            blockId: c.blockId,
            cancelled: true,
          });
        }
      }
      newEvents.push(candidate);
      continue;
    }

    // policy === 'keep'
    newEvents.push(candidate);
  }

  return {
    newEvents,
    deleteEventIds: Array.from(deleteEventIdSet),
    newEventExceptions,
    newTemplateExceptions,
    skippedCount,
    replacedCount,
    conflictWarnings,
  };
}

/**
 * Plan copying events from `sourceDate` to one or more `targetDates` (excluding self-copy).
 */
export function planCopyDay(
  input: MaterializeInput,
  sourceDate: string,
  targetDates: string[],
  options: CopyOptions,
): CopyPlanResult {
  const validTargets = Array.from(new Set(targetDates)).filter((d) => d !== sourceDate);
  let sourceEvents = getEventsOwnedByDate(input, sourceDate);
  if (options.selectedEventIds && options.selectedEventIds.length > 0) {
    const selectedSet = new Set(options.selectedEventIds);
    sourceEvents = sourceEvents.filter((e) => selectedSet.has(e.id));
  }

  const pairs: { source: MaterializedEvent; targetDate: string }[] = [];
  for (const targetDate of validTargets) {
    for (const source of sourceEvents) {
      pairs.push({ source, targetDate });
    }
  }
  return planMappedCopies(input, pairs, options);
}

/**
 * Plan copying all materialized events from `sourceWeekStart` (Monday) to `targetWeekStart` (Monday).
 */
export function planCopyWeek(
  input: MaterializeInput,
  sourceWeekStart: string,
  targetWeekStart: string,
  options: CopyOptions,
): CopyPlanResult {
  const srcMon = getMondayOfWeek(sourceWeekStart);
  const tgtMon = getMondayOfWeek(targetWeekStart);
  if (srcMon === tgtMon) {
    return {
      newEvents: [],
      deleteEventIds: [],
      newEventExceptions: [],
      newTemplateExceptions: [],
      skippedCount: 0,
      replacedCount: 0,
      conflictWarnings: [],
    };
  }

  const srcSun = addDaysToDateOnly(srcMon, 6);
  const allSrc = materializeEventsForRange(input, srcMon, srcSun);
  const pairs: { source: MaterializedEvent; targetDate: string }[] = [];

  for (const ev of allSrc) {
    const evStartDate = ev.allDay ? ev.start.slice(0, 10) : parseIsoToVnLocal(ev.start).dateStr;
    const offset = diffDaysDateOnly(srcMon, evStartDate);
    if (offset < 0 || offset > 6) continue;
    pairs.push({
      source: ev,
      targetDate: addDaysToDateOnly(tgtMon, offset),
    });
  }

  return planMappedCopies(input, pairs, options);
}

/**
 * Build a DayTemplate from a list of timed events on a source day.
 */
export function createDayTemplateFromEvents(
  name: string,
  events: MaterializedEvent[],
): DayTemplate {
  const blocks = events
    .filter((ev) => !ev.allDay)
    .map((ev) => {
      const startLocal = parseIsoToVnLocal(ev.start);
      const startMs = parseEventTimeMs(ev.start, false);
      const endMs = parseEventTimeMs(ev.end, false);
      const durationMinutes = Math.max(15, Math.round((endMs - startMs) / MS_PER_MINUTE));
      return {
        id: generateId('blk'),
        title: ev.title,
        categoryId: ev.categoryId,
        localStartTime: startLocal.timeStr,
        durationMinutes,
        busy: ev.busy,
        description: ev.description,
        location: ev.location,
      };
    });

  return {
    id: generateId('tpl'),
    name,
    blocks,
  };
}
