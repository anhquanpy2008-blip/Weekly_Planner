import type { CategoryKind, Priority } from '@/domain/types';
import {
  addDaysToDateOnly,
  generateId,
  getIsoWeekday,
  getMondayOfWeek,
  isValidDateOnly,
  parseTimeToMinutes,
} from '@/domain/dateUtils';
import {
  mapWeekdayToWeekDate,
  validateEventTimes,
} from '@/features/smart-input/schemas/importSchema';
import type {
  ImportEventDraft,
  ImportNoteDraft,
  ImportRecurrence,
  ImportTaskDraft,
  ParseContext,
  SmartParseResult,
} from '@/features/smart-input/types';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function inferCategory(text: string): CategoryKind {
  const lower = text.toLowerCase();
  if (/(làm việc|công ty|họp|báo cáo|dự án|meeting|work|office|slide|thuyết trình)/.test(lower)) {
    return 'work';
  }
  if (/(học|ôn tập|nghiên cứu|bài tập|đọc|tiếng anh|react|ai|study|class|course|exam)/.test(lower)) {
    return 'study';
  }
  if (/(gym|thể dục|chạy bộ|yoga|bơi|tập|sport|workout|health)/.test(lower)) {
    return 'health';
  }
  if (/(nghỉ ngơi|ngủ|thư giãn|rest|relax|nap)/.test(lower)) {
    return 'rest';
  }
  return 'personal';
}

function inferPriority(text: string): Priority {
  const lower = text.toLowerCase();
  if (/(khẩn cấp|gấp|urgent)/.test(lower)) return 'urgent';
  if (/(ưu tiên cao|quan trọng|high)/.test(lower)) return 'high';
  if (/(trung bình|medium)/.test(lower)) return 'medium';
  if (/(ưu tiên thấp|thấp|low)/.test(lower)) return 'low';
  return 'medium';
}

function parseSingleWeekdayToken(token: string): number | null {
  const t = token.trim().toLowerCase();
  if (/^(t2|thứ\s*2|thu\s*2|thứ\s*hai|mon|monday|2)$/.test(t)) return 1;
  if (/^(t3|thứ\s*3|thu\s*3|thứ\s*ba|tue|tues|tuesday|3)$/.test(t)) return 2;
  if (/^(t4|thứ\s*4|thu\s*4|thứ\s*tư|thứ\s*tu|wed|wednesday|4)$/.test(t)) return 3;
  if (/^(t5|thứ\s*5|thu\s*5|thứ\s*năm|thứ\s*nam|thu|thur|thurs|thursday|5)$/.test(t)) return 4;
  if (/^(t6|thứ\s*6|thu\s*6|thứ\s*sáu|thứ\s*sau|fri|friday|6)$/.test(t)) return 5;
  if (/^(t7|thứ\s*7|thu\s*7|thứ\s*bảy|thứ\s*bay|sat|saturday|7)$/.test(t)) return 6;
  if (/^(cn|chủ\s*nhật|chu\s*nhat|sun|sunday)$/.test(t)) return 7;
  return null;
}

/**
 * Parse weekday expression such as:
 * "T2-T6", "Thứ 2 đến thứ 6", "T2, T4, T6", "Thứ 2, 4, 6", "Thứ 3 và thứ 5", "Mon-Fri", "CN"
 */
export function parseWeekdayList(expr: string): number[] {
  const cleaned = expr.trim().replace(/:$/, '').trim();
  if (!cleaned) return [];

  // Range: "T2-T6", "Thứ 2 đến thứ 6", "Mon-Fri", "T2 đến CN"
  const rangeMatch =
    /^(t[2-7]|thứ\s*[2-7]|thu\s*[2-7]|thứ\s*(?:hai|ba|tư|tu|năm|nam|sáu|sau|bảy|bay)|cn|chủ\s*nhật|mon|monday|tue|tuesday|wed|wednesday|thu|thursday|fri|friday|sat|saturday|sun|sunday)\s*(?:-|–|—|đến|to)\s*(t[2-7]|thứ\s*[2-7]|thu\s*[2-7]|thứ\s*(?:hai|ba|tư|tu|năm|nam|sáu|sau|bảy|bay)|cn|chủ\s*nhật|mon|monday|tue|tuesday|wed|wednesday|thu|thursday|fri|friday|sat|saturday|sun|sunday)$/i.exec(
      cleaned,
    );
  if (rangeMatch) {
    const start = parseSingleWeekdayToken(rangeMatch[1]);
    const end = parseSingleWeekdayToken(rangeMatch[2]);
    if (start && end && start <= end) {
      const days: number[] = [];
      for (let d = start; d <= end; d++) days.push(d);
      return days;
    }
  }

  // List: "T2, T4, T6" or "Thứ 2, 4, 6" or "Thứ 3 và thứ 5"
  const parts = cleaned
    .replace(/^thứ\s+/i, 'T')
    .split(/\s*(?:,|và|and|&)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const days: number[] = [];
  for (const part of parts) {
    const wd = parseSingleWeekdayToken(part);
    if (wd) {
      days.push(wd);
    } else {
      return [];
    }
  }
  return Array.from(new Set(days)).sort((a, b) => a - b);
}

function parseTimeToken(raw: string): string | null {
  const m = /^(\d{1,2})(?:[:hH](\d{1,2})?)?$/.exec(raw.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = m[2] ? Number(m[2]) : 0;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${pad2(hh)}:${pad2(mm)}`;
}

interface ParsedTimeRange {
  startTime: string;
  endTime: string;
  matchedText: string;
}

function extractTimeRanges(line: string): ParsedTimeRange[] {
  const ranges: ParsedTimeRange[] = [];
  // Matches: "08:00-12:00", "8h–12h", "13h-17h30", "từ 8h đến 17h", "from 9:00 to 11:30"
  const regex =
    /(?:từ\s+|from\s+)?(\d{1,2}(?::\d{2}|[hH]\d{0,2}))\s*(?:-|–|—|đến|to)\s*(\d{1,2}(?::\d{2}|[hH]\d{0,2}))/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    const startTime = parseTimeToken(match[1]);
    const endTime = parseTimeToken(match[2]);
    if (startTime && endTime) {
      ranges.push({ startTime, endTime, matchedText: match[0] });
    }
  }
  return ranges;
}

function resolveRelativeDateToken(token: string, ctx: ParseContext): string | null {
  const t = token.trim().toLowerCase();
  if (isValidDateOnly(t)) return t;
  if (/^(hôm nay|hom nay|today)$/.test(t)) return ctx.todayDate;
  if (/^(ngày mai|ngay mai|mai|tomorrow)$/.test(t)) return addDaysToDateOnly(ctx.todayDate, 1);
  if (/^(tuần sau|tuan sau|next week)$/.test(t)) {
    return addDaysToDateOnly(getMondayOfWeek(ctx.selectedWeekStart), 7);
  }
  const wd = parseSingleWeekdayToken(t);
  if (wd) return mapWeekdayToWeekDate(ctx.selectedWeekStart, wd);
  return null;
}

function parseTaskLine(line: string, ctx: ParseContext): ImportTaskDraft | null {
  // Structured syntax: TASK Title | T6 | high
  const structured = /^TASK\s+(.+)$/i.exec(line.trim());
  if (structured) {
    const parts = structured[1].split('|').map((p) => p.trim());
    const title = parts[0];
    if (!title) return null;
    const dueDate = parts[1] ? (resolveRelativeDateToken(parts[1], ctx) ?? undefined) : undefined;
    const priority = parts[2] ? inferPriority(parts[2]) : 'medium';
    const estMatch = parts[3] ? /(\d+)/.exec(parts[3]) : null;
    return {
      tempId: generateId('imp_tk'),
      selected: true,
      title,
      dueDate,
      priority,
      categoryKind: inferCategory(title),
      estimateMinutes: estMatch ? Number(estMatch[1]) : undefined,
      status: 'todo',
    };
  }

  // Natural Vietnamese/English task heuristics (only if no time range)
  const lower = line.toLowerCase();
  const isNaturalTask =
    /^(nộp|hoàn thành|chuẩn bị|đọc|làm bài|ôn tập|viết|gửi|submit|finish|complete|prepare|read)\b/i.test(
      line.trim(),
    ) || /(trước\s+(?:thứ|t[2-7]|cn|chủ nhật|ngày mai|hôm nay)|deadline|ưu tiên)/i.test(lower);

  if (!isNaturalTask) return null;

  let dueDate: string | undefined;
  const dueMatch =
    /(?:trước|vào|before|by|on)\s+(thứ\s*[2-7]|t[2-7]|chủ\s*nhật|cn|hôm\s*nay|ngày\s*mai|today|tomorrow|\d{4}-\d{2}-\d{2})/i.exec(
      line,
    );
  if (dueMatch) {
    dueDate = resolveRelativeDateToken(dueMatch[1], ctx) ?? undefined;
  }

  let estimateMinutes: number | undefined;
  const estHourMatch = /(?:mất|dự kiến|khoảng|~)?\s*(\d+(?:\.\d+)?)\s*(?:tiếng|giờ|hours?|h\b)/i.exec(
    line,
  );
  const estMinMatch = /(?:mất|dự kiến|khoảng|~)?\s*(\d+)\s*(?:phút|mins?|minutes?)/i.exec(line);
  if (estHourMatch) {
    estimateMinutes = Math.round(Number(estHourMatch[1]) * 60);
  } else if (estMinMatch) {
    estimateMinutes = Number(estMinMatch[1]);
  }

  const cleanTitle = line
    .replace(/,?\s*ưu tiên\s+(?:khẩn cấp|cao|trung bình|thấp)/gi, '')
    .replace(/,?\s*dự kiến\s+(?:mất\s+)?\d+(?:\.\d+)?\s*(?:tiếng|giờ|phút)/gi, '')
    .replace(/\.$/, '')
    .trim();

  return {
    tempId: generateId('imp_tk'),
    selected: true,
    title: cleanTitle || line.trim(),
    dueDate,
    priority: inferPriority(line),
    categoryKind: inferCategory(line),
    estimateMinutes,
    status: 'todo',
  };
}

/**
 * Deterministic Offline Quick Input Parser (Vietnamese & English).
 * Works 100% without API key or internet connection.
 */
export function parseLocalSmartInput(input: string, ctx: ParseContext): SmartParseResult {
  const rawLines = input
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const events: ImportEventDraft[] = [];
  const tasks: ImportTaskDraft[] = [];
  const notes: ImportNoteDraft[] = [];
  const warnings: string[] = [];
  const unresolvedLines: string[] = [];

  let activeWeekdays: number[] = [];
  let activeDateOverride: string | null = null;

  for (const line of rawLines) {
    // 1. Check if line is a standalone weekday/date section header (e.g. "Thứ 2 đến thứ 6:" or "Chủ nhật:")
    if (line.endsWith(':')) {
      const headerBody = line.slice(0, -1).trim();
      const relDate = resolveRelativeDateToken(headerBody, ctx);
      const wds = parseWeekdayList(headerBody);
      if (wds.length > 0) {
        activeWeekdays = wds;
        activeDateOverride = null;
        continue;
      }
      if (relDate) {
        activeDateOverride = relDate;
        activeWeekdays = [getIsoWeekday(relDate)];
        continue;
      }
    }

    // 2. Check structured TASK syntax first
    if (/^TASK\s+/i.test(line)) {
      const parsedTask = parseTaskLine(line, ctx);
      if (parsedTask) {
        tasks.push(parsedTask);
        continue;
      }
    }

    // 3. Check for time ranges on this line
    const timeRanges = extractTimeRanges(line);
    if (timeRanges.length > 0) {
      // Extract optional weekday prefix before first time range
      let lineWeekdays = [...activeWeekdays];
      let lineDateOverride = activeDateOverride;

      const prefixMatch =
        /^((?:(?:thứ\s*[2-7]|thu\s*[2-7]|t[2-7]|chủ\s*nhật|cn|mon|tue|wed|thu|fri|sat|sun)(?:\s*(?:-|–|đến|to|,|và|and)\s*(?:thứ\s*[2-7]|thu\s*[2-7]|t[2-7]|chủ\s*nhật|cn|[2-7]|mon|tue|wed|thu|fri|sat|sun))*)|hôm\s*nay|ngày\s*mai|today|tomorrow|\d{4}-\d{2}-\d{2})\b[:\s-]*/i.exec(
          line,
        );

      let rest = line;
      if (prefixMatch) {
        const prefixToken = prefixMatch[1].trim();
        const wds = parseWeekdayList(prefixToken);
        if (wds.length > 0) {
          lineWeekdays = wds;
          lineDateOverride = null;
          rest = line.slice(prefixMatch[0].length).trim();
        } else {
          const rd = resolveRelativeDateToken(prefixToken, ctx);
          if (rd) {
            lineDateOverride = rd;
            lineWeekdays = [getIsoWeekday(rd)];
            rest = line.slice(prefixMatch[0].length).trim();
          }
        }
      }

      if (lineWeekdays.length === 0 && !lineDateOverride) {
        unresolvedLines.push(line);
        continue;
      }

      const isRecurring = /(mỗi tuần|hàng tuần|lặp lại|weekly|every week)/i.test(line);
      let untilDate: string | undefined;
      const untilMatch = /(?:đến|until)\s+(\d{4}-\d{2}-\d{2})/i.exec(line);
      if (untilMatch && isValidDateOnly(untilMatch[1])) {
        untilDate = untilMatch[1];
      }

      // Check lunch break splitting: e.g. "làm việc từ 8h đến 17h, nghỉ trưa từ 12h đến 13h"
      const hasLunchBreak = /(nghỉ trưa|lunch break)/i.test(line) && timeRanges.length >= 2;

      const cleanedTitle = rest
        .replace(/,?\s*(?:nghỉ trưa|lunch break).*$/i, '')
        .replace(timeRanges[0].matchedText, '')
        .replace(/(?:mỗi tuần|hàng tuần|lặp lại|weekly|every week)/gi, '')
        .replace(/^[,\s.\-:]+|[,\s.\-:]+$/g, '')
        .trim();
      const title = cleanedTitle || 'Hoạt động';
      const categoryKind = inferCategory(title);

      const blocks: { startTime: string; endTime: string }[] = [];
      if (hasLunchBreak) {
        const mainRange = timeRanges[0];
        const breakRange = timeRanges[1];
        if (
          parseTimeToMinutes(breakRange.startTime) > parseTimeToMinutes(mainRange.startTime) &&
          parseTimeToMinutes(breakRange.endTime) < parseTimeToMinutes(mainRange.endTime)
        ) {
          blocks.push({ startTime: mainRange.startTime, endTime: breakRange.startTime });
          blocks.push({ startTime: breakRange.endTime, endTime: mainRange.endTime });
        } else {
          blocks.push({ startTime: mainRange.startTime, endTime: mainRange.endTime });
        }
      } else {
        blocks.push({ startTime: timeRanges[0].startTime, endTime: timeRanges[0].endTime });
      }

      for (const blk of blocks) {
        const valErr = validateEventTimes(false, blk.startTime, blk.endTime);
        if (isRecurring) {
          const firstDate =
            lineDateOverride ?? mapWeekdayToWeekDate(ctx.selectedWeekStart, lineWeekdays[0]);
          const rec: ImportRecurrence = {
            weekdays: lineWeekdays,
            intervalWeeks: 1,
            untilDate,
          };
          events.push({
            tempId: generateId('imp_ev'),
            selected: true,
            title,
            date: firstDate,
            startTime: blk.startTime,
            endTime: blk.endTime,
            allDay: false,
            categoryKind,
            recurrence: rec,
            conflictAction: 'keep',
            conflicts: [],
            validationError: valErr,
          });
        } else {
          const targetDates = lineDateOverride
            ? [lineDateOverride]
            : lineWeekdays.map((wd) => mapWeekdayToWeekDate(ctx.selectedWeekStart, wd));
          for (const d of targetDates) {
            events.push({
              tempId: generateId('imp_ev'),
              selected: true,
              title,
              date: d,
              startTime: blk.startTime,
              endTime: blk.endTime,
              allDay: false,
              categoryKind,
              recurrence: null,
              conflictAction: 'keep',
              conflicts: [],
              validationError: valErr,
            });
          }
        }
      }
      continue;
    }

    // 4. Natural task without time range
    const naturalTask = parseTaskLine(line, ctx);
    if (naturalTask) {
      tasks.push(naturalTask);
      continue;
    }

    // 5. All-day activity under an active weekday header (e.g. "Chủ nhật:\nNghỉ ngơi và chuẩn bị...")
    if (activeWeekdays.length > 0 && !/(nghỉ làm buổi|trừ thứ|except)/i.test(line)) {
      const title = line.replace(/\.$/, '').trim();
      const targetDates = activeDateOverride
        ? [activeDateOverride]
        : activeWeekdays.map((wd) => mapWeekdayToWeekDate(ctx.selectedWeekStart, wd));
      for (const d of targetDates) {
        events.push({
          tempId: generateId('imp_ev'),
          selected: true,
          title,
          date: d,
          startTime: '08:00',
          endTime: '09:00',
          allDay: true,
          categoryKind: inferCategory(title),
          recurrence: null,
          conflictAction: 'keep',
          conflicts: [],
        });
      }
      continue;
    }

    // 6. Unrecognized line -> NEVER silently discard
    unresolvedLines.push(line);
  }

  if (unresolvedLines.length > 0) {
    warnings.push(
      `Có ${unresolvedLines.length} dòng chưa thể phân tích chắc chắn ở chế độ offline. Hãy kiểm tra mục "Nội dung chưa phân tích" hoặc dùng AI Parser.`,
    );
  }

  return {
    source: 'local',
    events,
    tasks,
    notes,
    warnings,
    unresolvedLines,
  };
}

/**
 * Determine whether Auto mode should escalate to Groq AI when AI is configured.
 */
export function shouldEscalateToAi(rawInput: string, localResult: SmartParseResult): boolean {
  if (localResult.unresolvedLines.length > 0) return true;
  if (localResult.events.length === 0 && localResult.tasks.length === 0) return true;
  // Complex natural phrasing: exceptions, "cuối tháng", multi-sentence recurrence instructions
  if (/(nghỉ làm buổi|trừ thứ|ngoại lệ|cuối tháng|except|skip|until end of)/i.test(rawInput)) {
    return true;
  }
  return false;
}
