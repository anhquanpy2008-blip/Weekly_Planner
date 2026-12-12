import type {
  CalendarEvent,
  DayTemplate,
  EventException,
  Holiday,
  MaterializedEvent,
  TemplateAssignment,
  TemplateException,
  WeeklyRule,
} from '@/domain/types';
import {
  addDaysToDateOnly,
  addMinutesToIso,
  diffDaysDateOnly,
  getIsoWeekday,
  getMondayOfWeek,
  parseEventTimeMs,
  vnDateEndMs,
  vnDateStartMs,
} from '@/domain/dateUtils';
import { intervalsOverlap } from '@/domain/intervals';

const MAX_EXPANSION_DAYS = 400; // Safety guard against infinite expansion

export interface MaterializeInput {
  events: CalendarEvent[];
  weeklyRules: WeeklyRule[];
  eventExceptions: EventException[];
  templates: DayTemplate[];
  assignments: TemplateAssignment[];
  templateExceptions: TemplateException[];
  confirmedLeaves?: Holiday[];
}

/**
 * Expand single events, weekly recurrence rules, and linked day templates
 * for [rangeStartDate, rangeEndDate] inclusive (plus 1 prior day to capture cross-midnight overlaps).
 */
export function materializeEventsForRange(
  input: MaterializeInput,
  rangeStartDate: string,
  rangeEndDate: string,
): MaterializedEvent[] {
  const scanStartDate = addDaysToDateOnly(rangeStartDate, -1);
  const rangeStartMs = vnDateStartMs(rangeStartDate);
  const rangeEndMs = vnDateEndMs(rangeEndDate);
  const totalDays = Math.min(Math.max(0, diffDaysDateOnly(scanStartDate, rangeEndDate) + 1), MAX_EXPANSION_DAYS);

  const confirmedLeaveDates = new Set(
    (input.confirmedLeaves ?? [])
      .filter((h) => h.confirmed && (h.type === 'confirmed_leave' || h.type === 'personal_leave'))
      .map((h) => h.date),
  );

  const result: MaterializedEvent[] = [];

  // 1. Standalone events overlapping range
  for (const ev of input.events) {
    const startMs = parseEventTimeMs(ev.start, ev.allDay);
    const endMs = parseEventTimeMs(ev.end, ev.allDay);
    if (startMs < rangeEndMs && endMs > rangeStartMs) {
      result.push({
        ...ev,
        sourceType: 'event',
      });
    }
  }

  // 2. Weekly recurrence rules
  const excByRuleDate = new Map<string, EventException>();
  for (const exc of input.eventExceptions) {
    excByRuleDate.set(`${exc.seriesId}::${exc.occurrenceDate}`, exc);
  }

  for (const rule of input.weeklyRules) {
    if (rule.weekdays.length === 0 || rule.intervalWeeks < 1) continue;
    const ruleStartMonday = getMondayOfWeek(rule.startDate);
    const weekdaySet = new Set(rule.weekdays);

    // If count is specified, we count occurrences from rule.startDate up to rangeEndDate
    let occurrenceCount = 0;
    const countScanStart = rule.count !== undefined ? rule.startDate : scanStartDate;
    const effectiveStart = countScanStart < rule.startDate ? rule.startDate : countScanStart;
    const scanDays = Math.min(
      Math.max(0, diffDaysDateOnly(effectiveStart, rangeEndDate) + 1),
      rule.count !== undefined ? 1500 : MAX_EXPANSION_DAYS,
    );

    for (let i = 0; i < scanDays; i++) {
      const dateStr = addDaysToDateOnly(effectiveStart, i);
      if (dateStr < rule.startDate) continue;
      if (rule.untilDate && dateStr > rule.untilDate) break;

      const wd = getIsoWeekday(dateStr);
      if (!weekdaySet.has(wd)) continue;

      const curMonday = getMondayOfWeek(dateStr);
      const weekDiff = Math.round(diffDaysDateOnly(ruleStartMonday, curMonday) / 7);
      if (weekDiff < 0 || weekDiff % rule.intervalWeeks !== 0) continue;

      occurrenceCount++;
      if (rule.count !== undefined && occurrenceCount > rule.count) break;

      if (dateStr < scanStartDate) continue;

      if (rule.skipConfirmedLeave && confirmedLeaveDates.has(dateStr)) {
        continue;
      }

      const exc = excByRuleDate.get(`${rule.id}::${dateStr}`);
      if (exc?.cancelled) continue;

      const { startIso, endIso } = addMinutesToIso(dateStr, rule.localStartTime, rule.durationMinutes);
      const baseEvent: MaterializedEvent = {
        id: `${rule.id}::${dateStr}`,
        title: rule.title,
        categoryId: rule.categoryId,
        taskId: rule.taskId,
        description: rule.description,
        location: rule.location,
        allDay: false,
        start: startIso,
        end: endIso,
        busy: rule.busy,
        seriesId: rule.id,
        sourceType: 'rule',
        occurrenceDate: dateStr,
        ...(exc?.override ?? {}),
      };

      const startMs = parseEventTimeMs(baseEvent.start, baseEvent.allDay);
      const endMs = parseEventTimeMs(baseEvent.end, baseEvent.allDay);
      if (startMs < rangeEndMs && endMs > rangeStartMs) {
        result.push(baseEvent);
      }
    }
  }

  // 3. Linked Day Templates
  const templateById = new Map<string, DayTemplate>(input.templates.map((t) => [t.id, t]));
  const tplExcMap = new Map<string, TemplateException>();
  for (const exc of input.templateExceptions) {
    tplExcMap.set(`${exc.assignmentId}::${exc.date}::${exc.blockId}`, exc);
  }

  for (const assignment of input.assignments) {
    const tpl = templateById.get(assignment.templateId);
    if (!tpl || assignment.weekdays.length === 0) continue;
    const weekdaySet = new Set(assignment.weekdays);

    for (let i = 0; i < totalDays; i++) {
      const dateStr = addDaysToDateOnly(scanStartDate, i);
      if (dateStr < assignment.startDate) continue;
      if (assignment.untilDate && dateStr > assignment.untilDate) break;
      if (!weekdaySet.has(getIsoWeekday(dateStr))) continue;

      for (const block of tpl.blocks) {
        const exc = tplExcMap.get(`${assignment.id}::${dateStr}::${block.id}`);
        if (exc?.cancelled) continue;

        const { startIso, endIso } = addMinutesToIso(dateStr, block.localStartTime, block.durationMinutes);
        const ev: MaterializedEvent = {
          id: `${assignment.id}::${dateStr}::${block.id}`,
          title: block.title,
          categoryId: block.categoryId,
          description: block.description,
          location: block.location,
          allDay: false,
          start: startIso,
          end: endIso,
          busy: block.busy,
          templateId: tpl.id,
          sourceType: 'template',
          occurrenceDate: dateStr,
          assignmentId: assignment.id,
          blockId: block.id,
          ...(exc?.override ?? {}),
        };

        const startMs = parseEventTimeMs(ev.start, ev.allDay);
        const endMs = parseEventTimeMs(ev.end, ev.allDay);
        if (startMs < rangeEndMs && endMs > rangeStartMs) {
          result.push(ev);
        }
      }
    }
  }

  // 4. Mark conflicts among timed busy events
  const timedBusy = result
    .map((ev, index) => ({
      index,
      ev,
      startMs: parseEventTimeMs(ev.start, ev.allDay),
      endMs: parseEventTimeMs(ev.end, ev.allDay),
    }))
    .filter((item) => item.ev.busy && !item.ev.allDay);

  for (let i = 0; i < timedBusy.length; i++) {
    for (let j = i + 1; j < timedBusy.length; j++) {
      if (
        intervalsOverlap(
          { startMs: timedBusy[i].startMs, endMs: timedBusy[i].endMs },
          { startMs: timedBusy[j].startMs, endMs: timedBusy[j].endMs },
        )
      ) {
        result[timedBusy[i].index].hasConflict = true;
        result[timedBusy[j].index].hasConflict = true;
      }
    }
  }

  return result.sort(
    (a, b) => parseEventTimeMs(a.start, a.allDay) - parseEventTimeMs(b.start, b.allDay),
  );
}
