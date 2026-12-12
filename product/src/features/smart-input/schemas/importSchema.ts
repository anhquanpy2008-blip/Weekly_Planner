import { z } from 'zod';
import type { CategoryKind, Priority } from '@/domain/types';
import {
  addDaysToDateOnly,
  generateId,
  getIsoWeekday,
  getMondayOfWeek,
  isValidDateOnly,
  parseTimeToMinutes,
} from '@/domain/dateUtils';
import type {
  ImportEventDraft,
  ImportNoteDraft,
  ImportTaskDraft,
  ParseContext,
  SmartParseResult,
} from '@/features/smart-input/types';

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const categoryKindEnum = z.enum(['work', 'study', 'health', 'personal', 'rest', 'other']);
const priorityEnum = z.enum(['urgent', 'high', 'medium', 'low', 'none']);

const aiRecurrenceSchema = z
  .object({
    frequency: z.enum(['weekly']).optional().default('weekly'),
    intervalWeeks: z.number().int().min(1).max(12).optional().default(1),
    untilDate: z.string().nullable().optional(),
  })
  .nullable()
  .optional();

const aiEventSchema = z.object({
  title: z.string().min(1),
  date: z.string().nullable().optional(),
  daysOfWeek: z.array(z.number().int().min(1).max(7)).nullable().optional(),
  startTime: z.string().nullable().optional(),
  endTime: z.string().nullable().optional(),
  allDay: z.boolean().optional().default(false),
  category: categoryKindEnum.optional().default('other'),
  description: z.string().nullable().optional(),
  recurrence: aiRecurrenceSchema,
});

const aiTaskSchema = z.object({
  title: z.string().min(1),
  dueDate: z.string().nullable().optional(),
  dueTime: z.string().nullable().optional(),
  priority: priorityEnum.optional().default('medium'),
  category: categoryKindEnum.optional().default('other'),
  estimatedMinutes: z.number().int().positive().nullable().optional(),
  description: z.string().nullable().optional(),
  status: z.enum(['todo', 'in_progress', 'done']).optional().default('todo'),
});

const aiNoteSchema = z.object({
  title: z.string().min(1),
  body: z.string().optional().default(''),
  date: z.string().nullable().optional(),
  tags: z.array(z.string()).optional().default([]),
});

export const aiImportResponseSchema = z.object({
  events: z.array(aiEventSchema).optional().default([]),
  tasks: z.array(aiTaskSchema).optional().default([]),
  notes: z.array(aiNoteSchema).optional().default([]),
  warnings: z.array(z.string()).optional().default([]),
  unresolved: z.array(z.string()).optional().default([]),
});

export type AiImportRawResponse = z.infer<typeof aiImportResponseSchema>;

export function normalizeTimeString(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (timeRegex.test(trimmed)) return trimmed;
  const m = /^(\d{1,2})[:hH](\d{0,2})$/.exec(trimmed);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = m[2] ? Number(m[2]) : 0;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function validateEventTimes(
  allDay: boolean,
  startTime: string,
  endTime: string,
): string | undefined {
  if (allDay) return undefined;
  if (!timeRegex.test(startTime) || !timeRegex.test(endTime)) {
    return 'Định dạng giờ không hợp lệ (cần HH:mm).';
  }
  if (parseTimeToMinutes(endTime) <= parseTimeToMinutes(startTime)) {
    return 'Giờ kết thúc phải sau giờ bắt đầu.';
  }
  return undefined;
}

export function mapWeekdayToWeekDate(weekStartMonday: string, isoWeekday: number): string {
  const monday = getMondayOfWeek(weekStartMonday);
  return addDaysToDateOnly(monday, isoWeekday - 1);
}

/**
 * Validate raw AI JSON object with Zod and normalize into WeekFlow SmartParseResult.
 */
export function normalizeAiImportPayload(
  rawJson: unknown,
  ctx: ParseContext,
  modelUsed: string,
): SmartParseResult {
  const parsed = aiImportResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      `Dữ liệu JSON từ AI không đúng cấu trúc tại "${issue.path.join('.')}": ${issue.message}`,
    );
  }

  const data = parsed.data;
  const events: ImportEventDraft[] = [];
  const tasks: ImportTaskDraft[] = [];
  const notes: ImportNoteDraft[] = [];
  const warnings = [...data.warnings];
  const unresolvedLines = [...data.unresolved];

  for (const ev of data.events) {
    const title = ev.title.trim();
    if (!title) continue;

    const allDay = Boolean(ev.allDay) || (!ev.startTime && !ev.endTime);
    const normStart = normalizeTimeString(ev.startTime) ?? '08:00';
    const normEnd = normalizeTimeString(ev.endTime) ?? '09:00';

    if (!allDay && (!normalizeTimeString(ev.startTime) || !normalizeTimeString(ev.endTime))) {
      warnings.push(`Sự kiện "${title}" thiếu hoặc sai định dạng giờ — vui lòng kiểm tra lại.`);
    }

    const untilDate =
      ev.recurrence?.untilDate && dateRegex.test(ev.recurrence.untilDate) && isValidDateOnly(ev.recurrence.untilDate)
        ? ev.recurrence.untilDate
        : undefined;

    // Resolve target dates
    const targetDates: string[] = [];
    if (ev.date && dateRegex.test(ev.date) && isValidDateOnly(ev.date)) {
      targetDates.push(ev.date);
    } else if (ev.daysOfWeek && ev.daysOfWeek.length > 0) {
      const uniqueDays = Array.from(new Set(ev.daysOfWeek)).sort((a, b) => a - b);
      if (ev.recurrence) {
        // Recurring weekly rule: create ONE recurring draft starting on first matching weekday
        const firstDate = mapWeekdayToWeekDate(ctx.selectedWeekStart, uniqueDays[0]);
        events.push({
          tempId: generateId('imp_ev'),
          selected: true,
          title,
          date: firstDate,
          startTime: normStart,
          endTime: normEnd,
          allDay,
          categoryKind: ev.category as CategoryKind,
          description: ev.description ?? undefined,
          recurrence: {
            weekdays: uniqueDays,
            intervalWeeks: ev.recurrence.intervalWeeks ?? 1,
            untilDate,
          },
          conflictAction: 'keep',
          conflicts: [],
          validationError: validateEventTimes(allDay, normStart, normEnd),
        });
        continue;
      }
      for (const wd of uniqueDays) {
        targetDates.push(mapWeekdayToWeekDate(ctx.selectedWeekStart, wd));
      }
    } else {
      warnings.push(`Sự kiện "${title}" không rõ ngày cụ thể — tạm gắn vào ngày bắt đầu tuần.`);
      targetDates.push(ctx.selectedWeekStart);
    }

    for (const d of targetDates) {
      events.push({
        tempId: generateId('imp_ev'),
        selected: true,
        title,
        date: d,
        startTime: normStart,
        endTime: normEnd,
        allDay,
        categoryKind: ev.category as CategoryKind,
        description: ev.description ?? undefined,
        recurrence: ev.recurrence
          ? {
              weekdays: [getIsoWeekday(d)],
              intervalWeeks: ev.recurrence.intervalWeeks ?? 1,
              untilDate,
            }
          : null,
        conflictAction: 'keep',
        conflicts: [],
        validationError: validateEventTimes(allDay, normStart, normEnd),
      });
    }
  }

  for (const t of data.tasks) {
    const dueDate =
      t.dueDate && dateRegex.test(t.dueDate) && isValidDateOnly(t.dueDate) ? t.dueDate : undefined;
    if (t.dueDate && !dueDate) {
      warnings.push(`Công việc "${t.title}" có hạn ngày không hợp lệ (${t.dueDate}).`);
    }
    const dueTime = normalizeTimeString(t.dueTime) ?? undefined;
    tasks.push({
      tempId: generateId('imp_tk'),
      selected: true,
      title: t.title.trim(),
      dueDate,
      dueTime,
      priority: t.priority as Priority,
      categoryKind: t.category as CategoryKind,
      estimateMinutes: t.estimatedMinutes ?? undefined,
      description: t.description ?? undefined,
      status: t.status,
    });
  }

  for (const n of data.notes) {
    const date = n.date && dateRegex.test(n.date) && isValidDateOnly(n.date) ? n.date : undefined;
    notes.push({
      tempId: generateId('imp_nt'),
      selected: true,
      title: n.title.trim(),
      body: n.body,
      date,
      tags: n.tags,
    });
  }

  return {
    source: 'ai',
    modelUsed,
    events,
    tasks,
    notes,
    warnings,
    unresolvedLines,
  };
}
