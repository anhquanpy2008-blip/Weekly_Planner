import type { Holiday, MaterializedEvent, PersistedAppData, Priority, Task } from '../../src/domain/types.js';
import {
  addDaysToDateOnly,
  getIsoWeekday,
  getMondayOfWeek,
  getWeekDates,
  msToVietnamIso,
  parseDateOnly,
  parseEventTimeMs,
  parseIsoToVnLocal,
  vnDateEndMs,
  vnDateStartMs,
} from '../../src/domain/dateUtils.js';
import { getFreeIntervalsForDay, totalIntervalMinutes } from '../../src/domain/intervals.js';
import { materializeEventsForRange } from '../../src/domain/recurrence.js';
import {
  computeDailyBreakdown,
  computeGoalProgress,
  computeWeeklyTaskStats,
  isTaskOverdue,
  isTaskUpcomingDeadline,
  sortTasksByPriorityAndDue,
} from '../../src/domain/stats.js';
import { getServerEnvValue } from './db.js';

const WEEKDAY_NAMES_VI: Record<number, string> = {
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7',
  7: 'Chủ nhật',
};

const PRIORITY_LABEL_VI: Record<Priority, string> = {
  urgent: 'Khẩn',
  high: 'Cao',
  medium: 'TB',
  low: 'Thấp',
  none: '',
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

export function formatShortDdMm(dateStr: string): string {
  const { month, day } = parseDateOnly(dateStr);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

export function formatDurationVi(minutes: number): string {
  const mins = Math.max(0, Math.round(minutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} phút`;
  if (m === 0) return `${h} giờ`;
  return `${h}g ${m}p`;
}

export function isValidTimeHhMm(value: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return false;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

export async function sendTelegramMessage(
  chatId: number | string,
  htmlText: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; status: number }> {
  const token = getServerEnvValue('TELEGRAM_BOT_TOKEN') || getServerEnvValue('TBT');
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

function collectAllHolidays(data: PersistedAppData, years: number[]): Holiday[] {
  const all: Holiday[] = [...(data.manualHolidays ?? [])];
  for (const y of years) {
    const cached = data.holidayCache?.[y]?.holidays;
    if (Array.isArray(cached)) all.push(...cached);
  }
  const seen = new Set<string>();
  const deduped: Holiday[] = [];
  for (const h of all) {
    const key = `${h.date}::${h.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(h);
  }
  return deduped.sort((a, b) => a.date.localeCompare(b.date));
}

function collectHolidaysForDate(data: PersistedAppData, dateStr: string): Holiday[] {
  const { year } = parseDateOnly(dateStr);
  return collectAllHolidays(data, [year]).filter((h) => h.date === dateStr);
}

function getTaskDueDateStr(task: Task): string | null {
  if (task.dueAt) {
    const parsed = parseIsoToVnLocal(task.dueAt);
    return parsed.dateStr || null;
  }
  return task.dueDate ?? null;
}

function materializeRange(
  data: PersistedAppData,
  startDate: string,
  endDate: string,
): MaterializedEvent[] {
  const startYear = parseDateOnly(startDate).year;
  const endYear = parseDateOnly(endDate).year;
  const years = startYear === endYear ? [startYear] : [startYear, endYear];
  const confirmedLeaves = collectAllHolidays(data, years).filter((h) => h.confirmed);
  return materializeEventsForRange(
    {
      events: data.events,
      weeklyRules: data.weeklyRules,
      eventExceptions: data.eventExceptions,
      templates: data.templates,
      assignments: data.assignments,
      templateExceptions: data.templateExceptions,
      confirmedLeaves,
    },
    startDate,
    endDate,
  );
}

export function formatDayScheduleMessage(
  data: PersistedAppData,
  targetDate: string,
  mode: 'today' | 'tomorrow' | 'digest',
  nowMs: number = Date.now(),
): string {
  const holidays = collectHolidaysForDate(data, targetDate);
  const dayEvents = materializeRange(data, targetDate, targetDate);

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
    lines.push(`☀️ <b>Bản tin WeekFlow — ${escapeTelegramHtml(dateHeading)}</b>`);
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

export function formatWeekScheduleMessage(data: PersistedAppData, todayDate: string): string {
  const monday = getMondayOfWeek(todayDate);
  const sunday = addDaysToDateOnly(monday, 6);
  const dates = getWeekDates(monday);
  const weekEvents = materializeRange(data, monday, sunday);

  const lines: string[] = [
    `📆 <b>Lịch tuần (${formatShortDdMm(monday)} – ${formatShortDdMm(sunday)})</b>`,
  ];

  let anyEvent = false;
  for (const d of dates) {
    const dayStart = vnDateStartMs(d);
    const dayEnd = vnDateEndMs(d);
    const matching = weekEvents
      .filter((ev) => {
        const s = parseEventTimeMs(ev.start, ev.allDay);
        const e = parseEventTimeMs(ev.end, ev.allDay);
        return s < dayEnd && e > dayStart;
      })
      .sort((a, b) => parseEventTimeMs(a.start, a.allDay) - parseEventTimeMs(b.start, b.allDay));

    if (matching.length === 0) continue;
    anyEvent = true;
    const wd = WEEKDAY_NAMES_VI[getIsoWeekday(d)] ?? '';
    const isToday = d === todayDate ? ' (Hôm nay)' : '';
    lines.push('');
    lines.push(`<b>${wd} ${formatShortDdMm(d)}${isToday}</b>`);
    for (const ev of matching.slice(0, 6)) {
      if (ev.allDay) {
        lines.push(`• Cả ngày · ${escapeTelegramHtml(ev.title)}`);
      } else {
        const st = parseIsoToVnLocal(ev.start).timeStr;
        const et = parseIsoToVnLocal(ev.end).timeStr;
        lines.push(`• ${st}–${et} · ${escapeTelegramHtml(ev.title)}`);
      }
    }
    if (matching.length > 6) {
      lines.push(`<i>...và ${matching.length - 6} sự kiện khác</i>`);
    }
  }

  if (!anyEvent) {
    lines.push('');
    lines.push('Tuần này chưa có sự kiện nào trên lịch.');
  }

  return lines.join('\n');
}

export function formatNextEventMessage(
  data: PersistedAppData,
  todayDate: string,
  nowMs: number,
): string {
  const endDate = addDaysToDateOnly(todayDate, 7);
  const events = materializeRange(data, todayDate, endDate)
    .filter((ev) => !ev.allDay)
    .map((ev) => ({
      ev,
      startMs: parseEventTimeMs(ev.start, false),
      endMs: parseEventTimeMs(ev.end, false),
    }))
    .sort((a, b) => a.startMs - b.startMs);

  const current = events.filter((item) => item.startMs <= nowMs && item.endMs > nowMs);
  const upcoming = events.find((item) => item.startMs > nowMs);

  const lines: string[] = ['⏭ <b>Sự kiện hiện tại &amp; tiếp theo</b>'];

  if (current.length > 0) {
    lines.push('');
    lines.push('🟢 <b>Đang diễn ra:</b>');
    for (const item of current) {
      const st = parseIsoToVnLocal(item.ev.start).timeStr;
      const et = parseIsoToVnLocal(item.ev.end).timeStr;
      const leftMin = Math.max(1, Math.round((item.endMs - nowMs) / 60000));
      lines.push(
        `• ${st}–${et} · ${escapeTelegramHtml(item.ev.title)} (còn ${formatDurationVi(leftMin)})`,
      );
    }
  } else {
    lines.push('');
    lines.push('🟢 <b>Đang diễn ra:</b> Không có sự kiện nào.');
  }

  if (upcoming) {
    const stLocal = parseIsoToVnLocal(upcoming.ev.start);
    const etLocal = parseIsoToVnLocal(upcoming.ev.end);
    const diffMin = Math.max(1, Math.round((upcoming.startMs - nowMs) / 60000));
    const dateTag = stLocal.dateStr === todayDate ? 'Hôm nay' : formatShortDdMm(stLocal.dateStr);
    lines.push('');
    lines.push('⏳ <b>Tiếp theo:</b>');
    lines.push(
      `• ${dateTag} ${stLocal.timeStr}–${etLocal.timeStr} · ${escapeTelegramHtml(upcoming.ev.title)} (sau ${formatDurationVi(diffMin)})`,
    );
  } else {
    lines.push('');
    lines.push('⏳ <b>Tiếp theo:</b> Không có sự kiện nào trong 7 ngày tới.');
  }

  return lines.join('\n');
}

export function formatTasksListMessage(
  data: PersistedAppData,
  filter: 'open' | 'overdue' | 'deadlines',
  nowMs: number,
): string {
  const sorted = sortTasksByPriorityAndDue(data.tasks).filter((t) => t.status !== 'done');
  let items: Task[];
  let title: string;
  let emptyText: string;

  if (filter === 'overdue') {
    items = sorted.filter((t) => isTaskOverdue(t, nowMs));
    title = `⚠️ <b>Công việc quá hạn (${items.length})</b>`;
    emptyText = 'Tuyệt vời! Bạn không có công việc nào bị quá hạn.';
  } else if (filter === 'deadlines') {
    items = sorted.filter((t) => isTaskUpcomingDeadline(t, nowMs, 7));
    title = `⏰ <b>Deadline trong 7 ngày tới (${items.length})</b>`;
    emptyText = 'Không có công việc nào đến hạn trong 7 ngày tới.';
  } else {
    items = sorted;
    title = `📋 <b>Công việc đang mở (${items.length})</b>`;
    emptyText = 'Hiện không có công việc nào đang mở.';
  }

  const lines: string[] = [title];
  if (items.length === 0) {
    lines.push('');
    lines.push(emptyText);
    return lines.join('\n');
  }

  lines.push('');
  const maxShown = 12;
  for (const t of items.slice(0, maxShown)) {
    const dueStr = getTaskDueDateStr(t);
    const duePart = dueStr ? ` · hạn ${formatShortDdMm(dueStr)}` : '';
    const prio = PRIORITY_LABEL_VI[t.priority];
    const prioPart = prio ? ` [${prio}]` : '';
    lines.push(`• ${escapeTelegramHtml(t.title)}${prioPart}${duePart}`);
  }
  if (items.length > maxShown) {
    lines.push(`<i>...và ${items.length - maxShown} công việc khác</i>`);
  }

  return lines.join('\n');
}

export function formatGoalsMessage(data: PersistedAppData, todayDate: string): string {
  const monday = getMondayOfWeek(todayDate);
  const sunday = addDaysToDateOnly(monday, 6);
  const weekGoals = data.goals.filter((g) => g.week === monday);

  const lines: string[] = [
    `🎯 <b>Mục tiêu tuần (${formatShortDdMm(monday)} – ${formatShortDdMm(sunday)})</b>`,
  ];

  if (weekGoals.length === 0) {
    lines.push('');
    lines.push('Tuần này chưa đặt mục tiêu nào.');
    return lines.join('\n');
  }

  lines.push('');
  for (const g of weekGoals) {
    const prog = computeGoalProgress(g, data.tasks, data.timeLogs);
    const mark = prog.completed ? '✅' : '▫️';
    lines.push(
      `${mark} <b>${escapeTelegramHtml(g.title)}</b> — ${prog.percentCapped}% (${escapeTelegramHtml(prog.displayText)})`,
    );
  }

  return lines.join('\n');
}

export function formatWeeklyStatsMessage(
  data: PersistedAppData,
  todayDate: string,
  nowDate: Date,
): string {
  const monday = getMondayOfWeek(todayDate);
  const sunday = addDaysToDateOnly(monday, 6);
  const weekEvents = materializeRange(data, monday, sunday);
  const taskStats = computeWeeklyTaskStats(data.tasks, weekEvents, monday, nowDate);
  const confirmedLeaves = collectAllHolidays(data, [parseDateOnly(monday).year]).filter(
    (h) => h.confirmed,
  );
  const daily = computeDailyBreakdown(
    weekEvents,
    data.timeLogs,
    data.settings.availability,
    monday,
    confirmedLeaves,
  );

  const totalPlannedMin = daily.reduce((s, r) => s + r.plannedMinutes, 0);
  const totalActualMin = daily.reduce((s, r) => s + r.actualMinutes, 0);

  const lines: string[] = [
    `📊 <b>Thống kê tuần (${formatShortDdMm(monday)} – ${formatShortDdMm(sunday)})</b>`,
    '',
    `• Công việc tuần: <b>${taskStats.completedCount}/${taskStats.eligibleCount}</b> (${taskStats.completionPercent}%)`,
    `• Quá hạn: <b>${taskStats.overdueCount}</b> · Sắp đến hạn (7 ngày): <b>${taskStats.upcomingDeadlineCount}</b>`,
    `• Giờ lên lịch: <b>${formatDurationVi(totalPlannedMin)}</b>`,
    `• Giờ thực tế đã ghi: <b>${formatDurationVi(totalActualMin)}</b>`,
  ];

  if (taskStats.onTimePercent !== null) {
    lines.push(`• Hoàn thành đúng hạn: <b>${taskStats.onTimePercent}%</b>`);
  }

  return lines.join('\n');
}

export function formatFreeSlotsMessage(data: PersistedAppData, todayDate: string): string {
  const dayEvents = materializeRange(data, todayDate, todayDate);
  const confirmedLeaves = collectHolidaysForDate(data, todayDate).filter((h) => h.confirmed);
  const freeIvs = getFreeIntervalsForDay(todayDate, data.settings.availability, dayEvents, {
    confirmedLeaves,
  });

  const lines: string[] = [`🕊 <b>Khung giờ rảnh hôm nay — ${formatShortDdMm(todayDate)}</b>`];

  if (freeIvs.length === 0) {
    lines.push('');
    lines.push('Hôm nay không còn khung giờ rảnh nào trong khung khả dụng của bạn.');
    return lines.join('\n');
  }

  const totalMin = totalIntervalMinutes(freeIvs);
  lines.push('');
  for (const iv of freeIvs) {
    const startStr = parseIsoToVnLocal(msToVietnamIso(iv.startMs)).timeStr;
    const endStr = parseIsoToVnLocal(msToVietnamIso(iv.endMs)).timeStr;
    const durMin = Math.round((iv.endMs - iv.startMs) / 60000);
    lines.push(`• ${startStr}–${endStr} (${formatDurationVi(durMin)})`);
  }
  lines.push('');
  lines.push(`Tổng thời gian rảnh: <b>${formatDurationVi(totalMin)}</b>`);

  return lines.join('\n');
}

export function formatPinnedNotesMessage(data: PersistedAppData): string {
  const pinned = data.notes
    .filter((n) => n.pinned)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  const lines: string[] = [`📌 <b>Ghi chú đã ghim (${pinned.length})</b>`];
  if (pinned.length === 0) {
    lines.push('');
    lines.push('Bạn chưa ghim ghi chú nào.');
    return lines.join('\n');
  }

  lines.push('');
  for (const n of pinned.slice(0, 8)) {
    const title = n.title.trim() || 'Ghi chú không tiêu đề';
    const preview = n.body.replace(/\s+/g, ' ').trim().slice(0, 90);
    const snippet = preview ? `\n  <i>${escapeTelegramHtml(preview)}${n.body.length > 90 ? '…' : ''}</i>` : '';
    lines.push(`• <b>${escapeTelegramHtml(title)}</b>${snippet}`);
  }
  if (pinned.length > 8) {
    lines.push(`<i>...và ${pinned.length - 8} ghi chú khác</i>`);
  }

  return lines.join('\n');
}

export function formatUpcomingHolidaysMessage(data: PersistedAppData, todayDate: string): string {
  const year = parseDateOnly(todayDate).year;
  const endDate = addDaysToDateOnly(todayDate, 90);
  const holidays = collectAllHolidays(data, [year, year + 1]).filter(
    (h) => h.date >= todayDate && h.date <= endDate,
  );

  const lines: string[] = ['🎉 <b>Ngày lễ &amp; nghỉ sắp tới (90 ngày)</b>'];
  if (holidays.length === 0) {
    lines.push('');
    lines.push('Không có ngày lễ hay ngày nghỉ nào trong 90 ngày tới.');
    return lines.join('\n');
  }

  lines.push('');
  for (const h of holidays.slice(0, 10)) {
    const wd = WEEKDAY_NAMES_VI[getIsoWeekday(h.date)] ?? '';
    lines.push(`• ${wd} ${formatShortDdMm(h.date)} — ${escapeTelegramHtml(h.name)}`);
  }

  return lines.join('\n');
}
