import type { CategoryKind, Priority, TaskStatus } from '@/domain/types';

export type ParseMode = 'auto' | 'local' | 'ai';

export type ConflictResolutionAction = 'skip' | 'keep' | 'replace';

export interface EventConflictInfo {
  kind: 'duplicate' | 'overlap' | 'batch_overlap';
  existingEventId?: string;
  existingSourceType?: 'event' | 'rule' | 'template';
  existingSeriesId?: string;
  existingOccurrenceDate?: string;
  existingAssignmentId?: string;
  existingBlockId?: string;
  existingTitle: string;
  existingTimeRange: string;
}

export interface ImportRecurrence {
  weekdays: number[];
  intervalWeeks: number;
  untilDate?: string;
}

export interface ImportEventDraft {
  tempId: string;
  selected: boolean;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  categoryKind: CategoryKind;
  description?: string;
  recurrence: ImportRecurrence | null;
  conflictAction: ConflictResolutionAction;
  conflicts: EventConflictInfo[];
  validationError?: string;
}

export interface ImportTaskDraft {
  tempId: string;
  selected: boolean;
  title: string;
  dueDate?: string;
  dueTime?: string;
  priority: Priority;
  categoryKind: CategoryKind;
  estimateMinutes?: number;
  description?: string;
  status: TaskStatus;
}

export interface ImportNoteDraft {
  tempId: string;
  selected: boolean;
  title: string;
  body: string;
  date?: string;
  tags: string[];
}

export interface SmartParseResult {
  source: 'local' | 'ai';
  modelUsed?: string;
  events: ImportEventDraft[];
  tasks: ImportTaskDraft[];
  notes: ImportNoteDraft[];
  warnings: string[];
  unresolvedLines: string[];
}

export interface ParseContext {
  selectedWeekStart: string;
  todayDate: string;
  timeZone: 'Asia/Ho_Chi_Minh';
}
