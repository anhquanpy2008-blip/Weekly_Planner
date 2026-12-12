import type { MaterializedEvent } from '@/domain/types';
import {
  addDaysToDateOnly,
  parseEventTimeMs,
  parseIsoToVnLocal,
  toVietnamIso,
} from '@/domain/dateUtils';
import { intervalsOverlap } from '@/domain/intervals';
import { materializeEventsForRange, type MaterializeInput } from '@/domain/recurrence';
import type {
  EventConflictInfo,
  ImportEventDraft,
} from '@/features/smart-input/types';

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

function formatRange(ev: { allDay: boolean; start: string; end: string }): string {
  if (ev.allDay) return 'Cả ngày';
  const s = parseIsoToVnLocal(ev.start);
  const e = parseIsoToVnLocal(ev.end);
  return `${s.timeStr}–${e.timeStr}`;
}

/**
 * Run duplicate & overlap conflict detection across existing materialized events
 * and within the proposed import batch itself.
 */
export function annotateImportConflicts(
  drafts: ImportEventDraft[],
  materializeInput: MaterializeInput,
): ImportEventDraft[] {
  if (drafts.length === 0) return [];

  const validDates = drafts.map((d) => d.date).filter(Boolean).sort();
  const minDate = validDates[0];
  const maxDate = validDates[validDates.length - 1];

  const existing: MaterializedEvent[] =
    minDate && maxDate
      ? materializeEventsForRange(
          materializeInput,
          addDaysToDateOnly(minDate, -1),
          addDaysToDateOnly(maxDate, 1),
        )
      : [];

  return drafts.map((draft, idx) => {
    const conflicts: EventConflictInfo[] = [];

    if (draft.validationError) {
      return { ...draft, conflicts };
    }

    const candStartMs = draft.allDay
      ? Date.parse(`${draft.date}T00:00:00+07:00`)
      : Date.parse(toVietnamIso(draft.date, draft.startTime));
    const candEndMs = draft.allDay
      ? Date.parse(`${addDaysToDateOnly(draft.date, 1)}T00:00:00+07:00`)
      : Date.parse(toVietnamIso(draft.date, draft.endTime));

    // 1. Check against existing store events / recurring instances / templates
    for (const ex of existing) {
      const exStartMs = parseEventTimeMs(ex.start, ex.allDay);
      const exEndMs = parseEventTimeMs(ex.end, ex.allDay);

      const isSameTitle = normalizeTitle(draft.title) === normalizeTitle(ex.title);
      const isExactSameTime =
        draft.allDay === ex.allDay && candStartMs === exStartMs && candEndMs === exEndMs;

      if (isSameTitle && isExactSameTime) {
        conflicts.push({
          kind: 'duplicate',
          existingEventId: ex.id,
          existingSourceType: ex.sourceType,
          existingSeriesId: ex.seriesId,
          existingOccurrenceDate: ex.occurrenceDate,
          existingAssignmentId: ex.assignmentId,
          existingBlockId: ex.blockId,
          existingTitle: ex.title,
          existingTimeRange: formatRange(ex),
        });
        continue;
      }

      if (!draft.allDay && !ex.allDay && ex.busy) {
        if (intervalsOverlap({ startMs: candStartMs, endMs: candEndMs }, { startMs: exStartMs, endMs: exEndMs })) {
          conflicts.push({
            kind: 'overlap',
            existingEventId: ex.id,
            existingSourceType: ex.sourceType,
            existingSeriesId: ex.seriesId,
            existingOccurrenceDate: ex.occurrenceDate,
            existingAssignmentId: ex.assignmentId,
            existingBlockId: ex.blockId,
            existingTitle: ex.title,
            existingTimeRange: formatRange(ex),
          });
        }
      }
    }

    // 2. Check overlaps with earlier selected drafts in the same batch
    if (!draft.allDay) {
      for (let j = 0; j < drafts.length; j++) {
        if (j === idx) continue;
        const other = drafts[j];
        if (!other.selected || other.allDay || other.validationError) continue;
        if (other.date !== draft.date) continue;
        const oStart = Date.parse(toVietnamIso(other.date, other.startTime));
        const oEnd = Date.parse(toVietnamIso(other.date, other.endTime));
        if (intervalsOverlap({ startMs: candStartMs, endMs: candEndMs }, { startMs: oStart, endMs: oEnd })) {
          conflicts.push({
            kind: 'batch_overlap',
            existingTitle: `${other.title} (trong đợt nhập này)`,
            existingTimeRange: `${other.startTime}–${other.endTime}`,
          });
        }
      }
    }

    // Default safe conflictAction: skip exact duplicates, keep overlaps until user chooses
    const hasDuplicate = conflicts.some((c) => c.kind === 'duplicate');
    const nextAction =
      draft.conflicts.length === 0 && hasDuplicate ? 'skip' : draft.conflictAction;

    return {
      ...draft,
      conflicts,
      conflictAction: nextAction,
    };
  });
}
