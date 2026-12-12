import type { Holiday, PersistedAppData, Task } from '../../src/domain/types';
import {
  getIsoWeekday,
  getMondayOfWeek,
  parseDateOnly,
  parseIsoToVnLocal,
  vnDateEndMs,
  vnDateStartMs,
} from '../../src/domain/dateUtils';
import { materializeEventsForRange } from '../../src/domain/recurrence';
import {
  computeGoalProgress,
  isTaskOverdue,
  sortTasksByPriorityAndDue,
} from '../../src/domain/stats';
import { getServerEnvValue } from './db';

const WEEKDAY_NAMES_VI: Record<number, string> = {
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7',
  7: 'Chủ nhật',
};

export function escapeTelegramHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function formatVnDateHeading(dateStr: string): string {
  const wd = WEEKDAY_NAMES_VI[getIsoWeekday(dateStr)] ?? '';
  const { year, month, day } = parseDateOnly(dateStr);
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return `${wd}, ${dd}/${mm}/${year}`;
}

export async function sendTelegramMessage(
  chatId: number | string,
  htmlText: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; status: number }> {
  const token = getServerEnvValue('TELEGRAM_BOT_TOKEN');
  if (!token) {
    return { ok: false, status: 503 };
  }
  const res = await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  return { ok: res.ok, status: res.status };
}

function collectHolidaysForDate(data: PersistedAppData, dateStr: string): Holiday[] {
  const { year } = parseDateOnly(dateStr);
  const cached = data.holidayCache?.[year]?.holidays ?? [];
  const all = [...(data.manualHolidays ?? []), ...cached];
  const seen = new Set<string>();
  const matched: Holiday[] = [];
  for (const h of all) {
    if (h.date !== dateStr) continue;
    const key = `${h.date}::${h.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    matched.push(h);
  }
  return matched;
}

function getTaskDueDateStr(task: Task): string | null {
  if (task.dueAt) {
    const parsed = parseIsoToVnLocal(task.dueAt);
    return parsed.dateStr || null;
  }
  return task.dueDate ?? null;
}

export function formatDayScheduleMessage(
  data: PersistedAppData,
  targetDate: string,
  mode: 'today' | 'tomorrow' | 'digest',
  nowMs: number = Date.now(),
): string {
  const holidays = collectHolidaysForDate(data, targetDate);
  const confirmedLeaves = [
    ...(data.manualHolidays ?? []),
    ...holidays,
  ].filter((h) => h.confirmed);

  const dayEvents = materializeEventsForRange(
    {
      events: data.events,
      weeklyRules: data.weeklyRules,
      eventExceptions: data.eventExceptions,
      templates: data.templates,
      assignments: data.assignments,
      templateExceptions: data.templateExceptions,
      confirmedLeaves,
    },
    targetDate,
    targetDate,
  );

  const allDayEvents = dayEvents.filter((e) => e.allDay);
  const timedEvents = dayEvents
    .filter((e) => !e.allDay)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));

  const dayStartMs = vnDateStartMs(targetDate);
  const dayEndMs = vnDateEndMs(targetDate);

  const dueTasks: Task[] = [];
  const overdueTasks: Task[] = [];

  for (const task of sortTasksByPriorityAndDue(data.tasks)) {
    if (task.status === 'done') continue;
    const dueStr = getTaskDueDateStr(task);
    if (mode !== 'tomorrow' && isTaskOverdue(task, nowMs) && dueStr !== targetDate) {
      overdueTasks.push(task);
      continue;
    }
    if (dueStr === targetDate) {
      dueTasks.push(task);
      continue;
    }
    if (task.dueAt) {
      const ms = Date.parse(task.dueAt);
      if (!Number.isNaN(ms) && ms >= dayStartMs && ms < dayEndMs) {
        dueTasks.push(task);
      }
    }
  }

  const combinedTasks = [...overdueTasks, ...dueTasks];

  const monday = getMondayOfWeek(targetDate);
  const weekGoals = data.goals.filter((g) => g.week === monday);
  const goalResults = weekGoals.map((g) => computeGoalProgress(g, data.tasks, data.timeLogs));

  const dateHeading = formatVnDateHeading(targetDate);
  const lines: string[] = [];

  if (mode === 'digest') {
    lines.push(`☀️ <b>Chào buổi sáng! ${escapeTelegramHtml(dateHeading)}</b>`);
  } else if (mode === 'today') {
    lines.push(`📅 <b>Lịch hôm nay — ${escapeTelegramHtml(dateHeading)}</b>`);
  } else {
    lines.push(`📅 <b>Lịch ngày mai — ${escapeTelegramHtml(dateHeading)}</b>`);
  }

  const isEmptyDay =
    allDayEvents.length === 0 &&
    timedEvents.length === 0 &&
    combinedTasks.length === 0 &&
    holidays.length === 0 &&
    (mode !== 'digest' || goalResults.length === 0);

  if (isEmptyDay) {
    lines.push('');
    lines.push(
      mode === 'tomorrow'
        ? 'Ngày mai chưa có lịch trình hay công việc đến hạn nào.'
        : 'Hôm nay chưa có lịch trình hay công việc đến hạn nào. Chúc bạn một ngày nhẹ nhàng!',
    );
    return lines.join('\n');
  }

  if (holidays.length > 0) {
    lines.push('');
    lines.push('🎉 <b>Ngày lễ / Nghỉ:</b>');
    for (const h of holidays) {
      lines.push(`• ${escapeTelegramHtml(h.name)}`);
    }
  }

  if (allDayEvents.length > 0 || timedEvents.length > 0) {
    lines.push('');
    lines.push('🗓 <b>Lịch trình:</b>');
    for (const ev of allDayEvents) {
      lines.push(`• Cả ngày — ${escapeTelegramHtml(ev.title)}`);
    }
    for (const ev of timedEvents) {
      const startTime = parseIsoToVnLocal(ev.start).timeStr;
      const endTime = parseIsoToVnLocal(ev.end).timeStr;
      const loc = ev.location ? ` (${escapeTelegramHtml(ev.location)})` : '';
      lines.push(`• ${startTime}–${endTime} · ${escapeTelegramHtml(ev.title)}${loc}`);
    }
  } else {
    lines.push('');
    lines.push('🗓 <b>Lịch trình:</b> Không có sự kiện nào.');
  }

  if (combinedTasks.length > 0) {
    lines.push('');
    lines.push('✅ <b>Công việc cần chú ý:</b>');
    const maxItems = 5;
    const shown = combinedTasks.slice(0, maxItems);
    const overdueIds = new Set(overdueTasks.map((t) => t.id));
    for (const t of shown) {
      const badge = overdueIds.has(t.id) ? ' [Quá hạn]' : '';
      lines.push(`• ${escapeTelegramHtml(t.title)}${badge}`);
    }
    if (combinedTasks.length > maxItems) {
      lines.push(`<i>...và ${combinedTasks.length - maxItems} công việc khác</i>`);
    }
  }

  if (mode === 'digest' && goalResults.length > 0) {
    const avgPct = Math.round(
      goalResults.reduce((acc, r) => acc + r.percentCapped, 0) / goalResults.length,
    );
    lines.push('');
    lines.push(`🎯 <b>Mục tiêu tuần (${avgPct}%):</b>`);
    for (const r of goalResults.slice(0, 4)) {
      lines.push(`• ${escapeTelegramHtml(r.goal.title)}: ${r.percentCapped}%`);
    }
  }

  return lines.join('\n');
}
