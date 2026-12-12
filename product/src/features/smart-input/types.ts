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
  weekdays: number[]; // ISO 1=Mon..7=Sun
  intervalWeeks: number;
  untilDate?: string; // YYYY-MM-DD
}

export interface ImportEventDraft {
  tempId: string;
  selected: boolean;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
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
  dueDate?: string; // YYYY-MM-DD
  dueTime?: string; // HH:mm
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
  date?: string; // YYYY-MM-DD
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
  selectedWeekStart: string; // Monday YYYY-MM-DD
  todayDate: string; // YYYY-MM-DD
  timeZone: 'Asia/Ho_Chi_Minh';
}
