import type {
  CalendarEvent,
  Category,
  EventException,
  Note,
  Task,
  TemplateException,
  WeeklyRule,
} from '@/domain/types';
import {
  addDaysToDateOnly,
  generateId,
  getMondayOfWeek,
  getVietnamNow,
  parseTimeToMinutes,
  toVietnamIso,
} from '@/domain/dateUtils';
import type {
  ImportEventDraft,
  ImportNoteDraft,
  ImportTaskDraft,
} from '@/features/smart-input/types';

export interface SmartImportCommitPayload {
  newEvents: CalendarEvent[];
  newRules: WeeklyRule[];
  newTasks: Task[];
  newNotes: Note[];
  deleteEventIds: string[];
  newEventExceptions: EventException[];
  newTemplateExceptions: TemplateException[];
  skippedCount: number;
  replacedCount: number;
}

function resolveCategoryId(kind: string, categories: Category[]): string {
  const match = categories.find((c) => c.kind === kind);
  return match?.id ?? categories[0]?.id ?? 'work';
}

/**
 * Build a validated atomic commit payload from user-approved Smart Input drafts.
 */
export function buildSmartImportPayload(
  eventDrafts: ImportEventDraft[],
  taskDrafts: ImportTaskDraft[],
  noteDrafts: ImportNoteDraft[],
  categories: Category[],
  selectedWeekStart: string,
): SmartImportCommitPayload {
  const nowIso = getVietnamNow().iso;
  const newEvents: CalendarEvent[] = [];
  const newRules: WeeklyRule[] = [];
  const newTasks: Task[] = [];
  const newNotes: Note[] = [];
  const deleteEventIdSet = new Set<string>();
  const newEventExceptions: EventException[] = [];
  const newTemplateExceptions: TemplateException[] = [];
  let skippedCount = 0;
  let replacedCount = 0;

  for (const draft of eventDrafts) {
    if (!draft.selected || draft.validationError) continue;

    const hasExistingConflict = draft.conflicts.some(
      (c) => c.kind === 'duplicate' || c.kind === 'overlap',
    );
    if (hasExistingConflict && draft.conflictAction === 'skip') {
      skippedCount++;
      continue;
    }

    if (hasExistingConflict && draft.conflictAction === 'replace') {
      for (const c of draft.conflicts) {
        if (c.kind === 'batch_overlap') continue;
        replacedCount++;
        if (c.existingSourceType === 'event' && c.existingEventId) {
          deleteEventIdSet.add(c.existingEventId);
        } else if (
          c.existingSourceType === 'rule' &&
          c.existingSeriesId &&
          c.existingOccurrenceDate
        ) {
          newEventExceptions.push({
            seriesId: c.existingSeriesId,
            occurrenceDate: c.existingOccurrenceDate,
            cancelled: true,
          });
        } else if (
          c.existingSourceType === 'template' &&
          c.existingAssignmentId &&
          c.existingOccurrenceDate &&
          c.existingBlockId
        ) {
          newTemplateExceptions.push({
            assignmentId: c.existingAssignmentId,
            date: c.existingOccurrenceDate,
            blockId: c.existingBlockId,
            cancelled: true,
          });
        }
      }
    }

    const categoryId = resolveCategoryId(draft.categoryKind, categories);

    if (draft.recurrence && !draft.allDay) {
      const durationMinutes = Math.max(
        15,
        parseTimeToMinutes(draft.endTime) - parseTimeToMinutes(draft.startTime),
      );
      newRules.push({
        id: generateId('rule'),
        title: draft.title.trim(),
        categoryId,
        weekdays: draft.recurrence.weekdays,
        startDate: draft.date,
        untilDate: draft.recurrence.untilDate,
        intervalWeeks: Math.max(1, draft.recurrence.intervalWeeks),
        localStartTime: draft.startTime,
        durationMinutes,
        busy: true,
        description: draft.description,
      });
    } else if (draft.allDay) {
      newEvents.push({
        id: generateId('ev'),
        title: draft.title.trim(),
        categoryId,
        description: draft.description,
        allDay: true,
        start: draft.date,
        end: addDaysToDateOnly(draft.date, 1),
        busy: false,
      });
    } else {
      newEvents.push({
        id: generateId('ev'),
        title: draft.title.trim(),
        categoryId,
        description: draft.description,
        allDay: false,
        start: toVietnamIso(draft.date, draft.startTime),
        end: toVietnamIso(draft.date, draft.endTime),
        busy: true,
      });
    }
  }

  for (const t of taskDrafts) {
    if (!t.selected || !t.title.trim()) continue;
    const categoryId = resolveCategoryId(t.categoryKind, categories);
    const dueAt = t.dueDate && t.dueTime ? toVietnamIso(t.dueDate, t.dueTime) : undefined;
    const dueDate = t.dueDate && !t.dueTime ? t.dueDate : undefined;

    newTasks.push({
      id: generateId('task'),
      title: t.title.trim(),
      description: t.description,
      categoryId,
      priority: t.priority,
      status: t.status,
      dueAt,
      dueDate,
      plannedWeek: t.dueDate ? getMondayOfWeek(t.dueDate) : getMondayOfWeek(selectedWeekStart),
      estimateMinutes: t.estimateMinutes,
      subtasks: [],
      tags: [],
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: t.status === 'done' ? nowIso : undefined,
    });
  }

  for (const n of noteDrafts) {
    if (!n.selected || (!n.title.trim() && !n.body.trim())) continue;
    newNotes.push({
      id: generateId('note'),
      title: n.title.trim() || 'Ghi chú nhập nhanh',
      body: n.body,
      pinned: false,
      tags: n.tags,
      date: n.date,
      week: n.date ? getMondayOfWeek(n.date) : getMondayOfWeek(selectedWeekStart),
      updatedAt: nowIso,
    });
  }

  return {
    newEvents,
    newRules,
    newTasks,
    newNotes,
    deleteEventIds: Array.from(deleteEventIdSet),
    newEventExceptions,
    newTemplateExceptions,
    skippedCount,
    replacedCount,
  };
}
