import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlignLeft,
  ArrowRight,
  Calendar,
  CalendarDays,
  Check,
  Clock,
  FolderKanban,
  Pause,
  Pin,
  Play,
  Plus,
} from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import {
  diffDaysDateOnly,
  formatDateVi,
  formatDurationCompact,
  formatShortDateVi,
  formatWeekRangeVi,
  getIsoWeekday,
  getIsoWeekNumber,
  getShortVietnameseWeekday,
  getVietnameseWeekday,
  getVietnamNow,
  getWeekDates,
  msToVnTimeStr,
  parseIsoToVnLocal,
} from '@/domain/dateUtils';
import { formatLunarShort } from '@/services/lunarProvider';
import { fetchGroqServerStatus, getGroqConfigStatus, type GroqConfigStatus } from '@/api/groqApi';
import { getFreeIntervalsForDay, totalIntervalMinutes } from '@/domain/intervals';
import { materializeEventsForRange } from '@/domain/recurrence';
import {
  computeActualTimeStats,
  computeGoalProgress,
  computePlannedTimeStats,
  computeWeeklyTaskStats,
  getCurrentAndNextEvent,
  isTaskOverdue,
  sortTasksByPriorityAndDue,
} from '@/domain/stats';
import { getCategoryCssColor } from '@/styles/tokens';
import { PriorityBadge } from '@/components/ui/PriorityBadge';

export function DashboardPage() {
  const navigate = useNavigate();
  const [quickSmartText, setQuickSmartText] = useState('');
  const [groqConfig, setGroqConfig] = useState<GroqConfigStatus>(() => getGroqConfigStatus());

  useEffect(() => {
    let active = true;
    void fetchGroqServerStatus().then((status) => {
      if (active) setGroqConfig(status);
    });
    return () => {
      active = false;
    };
  }, []);
  const openSmartInput = useAppStore((s) => s.openSmartInput);
  const selectedWeek = useAppStore((s) => s.selectedWeek);
  const categories = useAppStore((s) => s.categories);
  const tasks = useAppStore((s) => s.tasks);
  const projects = useAppStore((s) => s.projects);
  const timer = useAppStore((s) => s.timer);
  const events = useAppStore((s) => s.events);
  const weeklyRules = useAppStore((s) => s.weeklyRules);
  const eventExceptions = useAppStore((s) => s.eventExceptions);
  const templates = useAppStore((s) => s.templates);
  const assignments = useAppStore((s) => s.assignments);
  const templateExceptions = useAppStore((s) => s.templateExceptions);
  const goals = useAppStore((s) => s.goals);
  const notes = useAppStore((s) => s.notes);
  const timeLogs = useAppStore((s) => s.timeLogs);
  const manualHolidays = useAppStore((s) => s.manualHolidays);
  const holidayCache = useAppStore((s) => s.holidayCache);
  const settings = useAppStore((s) => s.settings);
  const setTaskStatus = useAppStore((s) => s.setTaskStatus);
  const startTimerForTask = useAppStore((s) => s.startTimerForTask);
  const pauseTimer = useAppStore((s) => s.pauseTimer);
  const setQuickAddModalOpen = useAppStore((s) => s.setQuickAddModalOpen);

  const vnNow = getVietnamNow();
  const todayStr = vnNow.dateStr;
  const weekDates = useMemo(() => getWeekDates(selectedWeek), [selectedWeek]);
  const weekEndStr = weekDates[6];
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const weekEvents = useMemo(
    () =>
      materializeEventsForRange(
        {
          events,
          weeklyRules,
          eventExceptions,
          templates,
          assignments,
          templateExceptions,
          confirmedLeaves: manualHolidays.filter((h) => h.type === 'confirmed_leave'),
        },
        selectedWeek,
        weekEndStr,
      ),
    [
      events,
      weeklyRules,
      eventExceptions,
      templates,
      assignments,
      templateExceptions,
      manualHolidays,
      selectedWeek,
      weekEndStr,
    ],
  );

  const todayEvents = useMemo(() => {
    const dayEvs = materializeEventsForRange(
      {
        events,
        weeklyRules,
        eventExceptions,
        templates,
        assignments,
        templateExceptions,
        confirmedLeaves: manualHolidays.filter((h) => h.type === 'confirmed_leave'),
      },
      todayStr,
      todayStr,
    );
    return dayEvs.sort((a, b) => a.start.localeCompare(b.start));
  }, [
    events,
    weeklyRules,
    eventExceptions,
    templates,
    assignments,
    templateExceptions,
    manualHolidays,
    todayStr,
  ]);

  const taskStats = useMemo(
    () => computeWeeklyTaskStats(tasks, weekEvents, selectedWeek),
    [tasks, weekEvents, selectedWeek],
  );

  const plannedStats = useMemo(
    () => computePlannedTimeStats(weekEvents, categories, selectedWeek),
    [weekEvents, categories, selectedWeek],
  );

  const actualStats = useMemo(
    () => computeActualTimeStats(timeLogs, categories, selectedWeek),
    [timeLogs, categories, selectedWeek],
  );

  const remainingFreeToday = useMemo(
    () =>
      getFreeIntervalsForDay(todayStr, settings.availability, todayEvents, {
        cutoffMs: vnNow.ms,
        confirmedLeaves: manualHolidays.filter((h) => h.type === 'confirmed_leave'),
      }),
    [todayStr, settings.availability, todayEvents, vnNow.ms, manualHolidays],
  );

  const remainingFreeMinutes = useMemo(
    () => totalIntervalMinutes(remainingFreeToday),
    [remainingFreeToday],
  );

  const { current: currentEvent, next: nextEvent } = useMemo(
    () => getCurrentAndNextEvent(todayEvents),
    [todayEvents],
  );

  const priorityPendingTasks = useMemo(
    () => sortTasksByPriorityAndDue(tasks.filter((t) => t.status !== 'done')).slice(0, 5),
    [tasks],
  );

  const activeProjectsSummary = useMemo(
    () =>
      projects
        .filter((p) => p.status === 'active')
        .map((p) => {
          const pTasks = tasks.filter((t) => t.projectId === p.id);
          const done = pTasks.filter((t) => t.status === 'done').length;
          const percent = pTasks.length > 0 ? Math.round((done / pTasks.length) * 100) : 0;
          return { project: p, total: pTasks.length, done, percent };
        })
        .slice(0, 4),
    [projects, tasks],
  );

  const weekGoalProgress = useMemo(
    () =>
      goals
        .filter((g) => g.week === selectedWeek)
        .map((g) => computeGoalProgress(g, tasks, timeLogs)),
    [goals, selectedWeek, tasks, timeLogs],
  );

  const nextHoliday = useMemo(() => {
    const yearHolidays = [
      ...(holidayCache[vnNow.year]?.holidays ?? []),
      ...(holidayCache[vnNow.year + 1]?.holidays ?? []),
      ...manualHolidays,
    ];
    return (
      yearHolidays
        .filter((h) => h.date >= todayStr)
        .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
    );
  }, [holidayCache, manualHolidays, todayStr, vnNow.year]);

  const pinnedNote = useMemo(
    () => notes.find((n) => n.pinned) ?? notes[0] ?? null,
    [notes],
  );

  const eventsByDay = useMemo(() => {
    const map = new Map<string, typeof weekEvents>();
    for (const d of weekDates) map.set(d, []);
    for (const ev of weekEvents) {
      const startDate = ev.allDay ? ev.start.slice(0, 10) : parseIsoToVnLocal(ev.start).dateStr;
      const list = map.get(startDate);
      if (list) list.push(ev);
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.start.localeCompare(b.start));
    }
    return map;
  }, [weekDates, weekEvents]);

  return (
    <div className="space-y-6 wf-enter">
      {/* Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium leading-[1.15] tracking-[-0.02em]">
            {getVietnameseWeekday(vnNow.weekday)}, {formatShortDateVi(todayStr)}
          </h1>
          <p className="text-xs sm:text-[13px] mt-1.5 wf-mono" style={{ color: 'var(--wf-muted)' }}>
            Tuần {getIsoWeekNumber(selectedWeek)} · {formatWeekRangeVi(selectedWeek)} ·{' '}
            {formatLunarShort(todayStr)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openSmartInput()}
            className="wf-btn-secondary h-9 px-3.5 text-sm inline-flex items-center gap-2"
          >
            <AlignLeft className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--wf-muted)' }} />
            <span>Smart Input</span>
          </button>
          <button
            type="button"
            onClick={() => setQuickAddModalOpen(true)}
            className="wf-btn-primary h-9 px-4 text-sm inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            Tạo mới
          </button>
        </div>
      </header>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => navigate('/tasks?filter=week')}
          className="wf-card-interactive p-5 text-left cursor-pointer"
        >
          <div className="text-xs font-normal" style={{ color: 'var(--wf-muted)' }}>
            Tiến độ tuần
          </div>
          <div className="text-[28px] font-medium leading-none mt-3 wf-tabular">
            {taskStats.completionPercent}%
          </div>
          <div className="text-xs mt-2 wf-tabular" style={{ color: 'var(--wf-muted)' }}>
            {taskStats.completedCount} / {taskStats.eligibleCount} công việc
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/analytics')}
          className="wf-card-interactive p-5 text-left cursor-pointer"
        >
          <div className="text-xs font-normal" style={{ color: 'var(--wf-muted)' }}>
            Học tập &amp; làm việc
          </div>
          <div className="text-[28px] font-medium leading-none mt-3 wf-tabular">
            {formatDurationCompact(plannedStats.studyWorkUnionMinutes)}
          </div>
          <div className="text-xs mt-2 wf-tabular" style={{ color: 'var(--wf-muted)' }}>
            Kế hoạch · Thực tế {formatDurationCompact(actualStats.studyWorkActualUnionMinutes)}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            navigate(taskStats.overdueCount > 0 ? '/tasks?filter=overdue' : '/tasks?filter=upcoming')
          }
          className="wf-card-interactive p-5 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-normal" style={{ color: 'var(--wf-muted)' }}>
              Deadline sắp đến
            </span>
            {taskStats.overdueCount > 0 && (
              <span
                className="text-xs font-medium wf-tabular"
                style={{ color: 'var(--wf-danger)' }}
              >
                {taskStats.overdueCount} quá hạn
              </span>
            )}
          </div>
          <div className="text-[28px] font-medium leading-none mt-3 wf-tabular">
            {taskStats.upcomingDeadlineCount}
          </div>
          <div className="text-xs mt-2" style={{ color: 'var(--wf-muted)' }}>
            Trong 7 ngày tới
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/planner')}
          className="wf-card-interactive p-5 text-left cursor-pointer"
        >
          <div className="text-xs font-normal" style={{ color: 'var(--wf-muted)' }}>
            Thời gian trống
          </div>
          <div className="text-[28px] font-medium leading-none mt-3 wf-tabular">
            {formatDurationCompact(remainingFreeMinutes)}
          </div>
          <div className="text-xs mt-2" style={{ color: 'var(--wf-muted)' }}>
            Còn lại hôm nay
          </div>
        </button>
      </div>

      {/* Main 12-Col Grid: Week Preview (8) + Today Agenda (4) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Compact Week Preview — Primary Visual Moment */}
        <section className="wf-card p-5 xl:col-span-8 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-medium">Lịch tuần</h2>
              <p className="text-xs mt-0.5 wf-mono" style={{ color: 'var(--wf-muted)' }}>
                {formatWeekRangeVi(selectedWeek)}
              </p>
            </div>
            <Link
              to="/planner"
              className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--wf-primary)' }}
            >
              Mở lịch đầy đủ <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <div className="grid grid-cols-7 gap-2 min-w-[600px]">
              {weekDates.map((date) => {
                const isToday = date === todayStr;
                const wd = getIsoWeekday(date);
                const dayNum = Number(date.slice(8, 10));
                const list = eventsByDay.get(date) ?? [];

                return (
                  <div
                    key={date}
                    onClick={() => navigate('/planner')}
                    className="rounded-lg p-2 min-h-[224px] flex flex-col gap-1.5 cursor-pointer border transition-colors"
                    style={{
                      backgroundColor: isToday
                        ? 'color-mix(in srgb, var(--wf-primary) 5%, var(--wf-surface))'
                        : 'var(--wf-bg)',
                      borderColor: 'var(--wf-border)',
                      borderTopWidth: isToday ? '2px' : '1px',
                      borderTopColor: isToday ? 'var(--wf-primary)' : 'var(--wf-border)',
                    }}
                  >
                    <div
                      className="flex items-baseline justify-between pb-1.5 border-b"
                      style={{ borderColor: 'var(--wf-border)' }}
                    >
                      <span
                        className="text-xs font-normal"
                        style={{ color: isToday ? 'var(--wf-primary)' : 'var(--wf-muted)' }}
                      >
                        {getShortVietnameseWeekday(wd)}
                      </span>
                      <span
                        className="text-xs font-medium wf-mono"
                        style={{ color: isToday ? 'var(--wf-primary)' : 'var(--wf-text)' }}
                      >
                        {String(dayNum).padStart(2, '0')}
                      </span>
                    </div>

                    {list.length === 0 ? (
                      <div
                        className="text-xs text-center py-8 opacity-40"
                        style={{ color: 'var(--wf-muted)' }}
                      >
                        —
                      </div>
                    ) : (
                      list.slice(0, 5).map((ev) => {
                        const cat = catMap.get(ev.categoryId);
                        const startT = ev.allDay ? 'Cả ngày' : parseIsoToVnLocal(ev.start).timeStr;
                        return (
                          <div
                            key={ev.id}
                            className="px-2 py-1.5 rounded-md text-xs leading-tight"
                            style={{
                              backgroundColor: getCategoryCssColor(cat?.kind ?? 'other'),
                              color: 'var(--wf-cat-text)',
                            }}
                          >
                            <div className="font-medium truncate">{ev.title}</div>
                            <div className="opacity-75 text-[11px] wf-mono mt-0.5">{startT}</div>
                          </div>
                        );
                      })
                    )}
                    {list.length > 5 && (
                      <div
                        className="text-[11px] text-center font-medium wf-mono pt-0.5"
                        style={{ color: 'var(--wf-muted)' }}
                      >
                        +{list.length - 5} mục
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Today Agenda */}
        <section className="wf-card p-5 xl:col-span-4 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-medium">Lịch trình hôm nay</h2>
                <p className="text-xs mt-0.5 wf-mono" style={{ color: 'var(--wf-muted)' }}>
                  {getVietnameseWeekday(vnNow.weekday)} · {formatShortDateVi(todayStr)}
                </p>
              </div>
              <CalendarDays
                className="w-4 h-4"
                strokeWidth={1.5}
                style={{ color: 'var(--wf-muted)' }}
              />
            </div>

            {todayEvents.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm" style={{ color: 'var(--wf-muted)' }}>
                  Hôm nay chưa có sự kiện nào
                </p>
                <button
                  type="button"
                  onClick={() => setQuickAddModalOpen(true)}
                  className="wf-btn-secondary h-8 px-3 text-xs"
                >
                  Thêm lịch hôm nay
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-[268px] overflow-y-auto pr-1">
                {todayEvents.map((ev) => {
                  const cat = catMap.get(ev.categoryId);
                  const startStr = ev.allDay ? 'Cả ngày' : parseIsoToVnLocal(ev.start).timeStr;
                  const endStr = ev.allDay ? '' : parseIsoToVnLocal(ev.end).timeStr;
                  return (
                    <div
                      key={ev.id}
                      onClick={() => navigate('/planner')}
                      className="px-3 py-2.5 rounded-lg cursor-pointer border-l-[3px] transition-colors"
                      style={{
                        backgroundColor: 'var(--wf-bg)',
                        borderLeftColor: getCategoryCssColor(cat?.kind ?? 'other'),
                      }}
                    >
                      <div className="text-xs wf-mono" style={{ color: 'var(--wf-muted)' }}>
                        {ev.allDay ? 'Cả ngày' : `${startStr} – ${endStr}`}
                      </div>
                      <div className="text-sm font-medium mt-0.5 truncate">{ev.title}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div
            className="pt-3 border-t flex items-center gap-2 text-xs"
            style={{ borderColor: 'var(--wf-border)' }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{
                backgroundColor:
                  currentEvent || nextEvent ? 'var(--wf-primary)' : 'var(--wf-muted)',
              }}
              aria-hidden="true"
            />
            {currentEvent ? (
              <span className="font-medium truncate" style={{ color: 'var(--wf-text)' }}>
                Đang diễn ra: {currentEvent.title}
              </span>
            ) : nextEvent ? (
              <span className="font-medium truncate" style={{ color: 'var(--wf-text)' }}>
                Tiếp theo:{' '}
                <span className="wf-mono">{parseIsoToVnLocal(nextEvent.start).timeStr}</span> ·{' '}
                {nextEvent.title}
              </span>
            ) : (
              <span style={{ color: 'var(--wf-muted)' }}>Không còn sự kiện sắp tới hôm nay</span>
            )}
          </div>
        </section>
      </div>

      {/* Smart Input & Upcoming Holiday Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="wf-card p-5 lg:col-span-8 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-medium">Nhập lịch nhanh</h2>
            <span className="text-xs wf-mono" style={{ color: 'var(--wf-muted)' }}>
              {groqConfig.configured ? 'Groq AI · Offline' : 'Offline Parser'}
            </span>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              openSmartInput(quickSmartText);
              setQuickSmartText('');
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              className="wf-input flex-1 text-sm h-9"
              placeholder='Ví dụ: "T2-T6 08:00-12:00 Làm việc" hoặc "Nộp báo cáo thứ 6"'
              value={quickSmartText}
              onChange={(e) => setQuickSmartText(e.target.value)}
            />
            <button
              type="submit"
              className="wf-btn-secondary h-9 px-4 text-sm inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              Mở Smart Input
            </button>
          </form>
        </section>

        <section className="wf-card p-5 lg:col-span-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-medium flex items-center gap-2">
              <Calendar className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--wf-muted)' }} />
              Ngày lễ sắp tới
            </h2>
            <Link
              to="/settings"
              className="text-xs font-medium hover:underline"
              style={{ color: 'var(--wf-primary)' }}
            >
              Chi tiết
            </Link>
          </div>
          {nextHoliday ? (
            <div className="space-y-1">
              <div className="text-sm font-medium truncate">{nextHoliday.name}</div>
              <div
                className="text-xs wf-mono flex flex-wrap items-center gap-2"
                style={{ color: 'var(--wf-muted)' }}
              >
                <span>{formatDateVi(nextHoliday.date)}</span>
                <span>({formatLunarShort(nextHoliday.date)})</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                <span className="font-medium wf-tabular" style={{ color: 'var(--wf-primary)' }}>
                  {diffDaysDateOnly(todayStr, nextHoliday.date) === 0
                    ? 'Hôm nay'
                    : `Còn ${diffDaysDateOnly(todayStr, nextHoliday.date)} ngày`}
                </span>
                <span className="truncate" style={{ color: 'var(--wf-muted)' }}>
                  {nextHoliday.status === 'confirmed' || nextHoliday.confirmed
                    ? 'Chính thức'
                    : 'Dự kiến'}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-xs" style={{ color: 'var(--wf-muted)' }}>
              Chưa có dữ liệu ngày lễ sắp tới
            </p>
          )}
        </section>
      </div>

      {/* Bottom 2-Col Grid: Priority Tasks + Goals & Free Slots */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Priority Tasks */}
        <section className="wf-card p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-medium">Công việc cần ưu tiên</h2>
            <Link
              to="/tasks"
              className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--wf-primary)' }}
            >
              Xem tất cả <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </Link>
          </div>

          {priorityPendingTasks.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm" style={{ color: 'var(--wf-muted)' }}>
                Không còn công việc tồn đọng
              </p>
              <button
                type="button"
                onClick={() => navigate('/tasks')}
                className="wf-btn-secondary h-8 px-3 text-xs"
              >
                Quản lý công việc
              </button>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--wf-border)' }}>
              {priorityPendingTasks.map((task) => {
                const overdue = isTaskOverdue(task, vnNow.ms);
                const dueLabel = task.dueAt
                  ? formatShortDateVi(parseIsoToVnLocal(task.dueAt).dateStr)
                  : task.dueDate
                    ? formatShortDateVi(task.dueDate)
                    : '—';

                const isRunning = timer.status === 'running' && timer.taskId === task.id;
                return (
                  <div
                    key={task.id}
                    className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setTaskStatus(task.id, 'done')}
                        aria-label={`Hoàn thành ${task.title}`}
                        className="w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors hover:border-[var(--wf-primary)]"
                        style={{
                          borderColor: 'var(--wf-border)',
                          backgroundColor: 'var(--wf-surface)',
                        }}
                      >
                        {task.status === 'done' && <Check className="w-3 h-3" strokeWidth={2} />}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          isRunning ? pauseTimer() : startTimerForTask(task.id)
                        }
                        aria-label={isRunning ? 'Tạm dừng bấm giờ' : 'Bắt đầu bấm giờ'}
                        title={isRunning ? 'Tạm dừng' : 'Bấm giờ tập trung'}
                        className="w-6 h-6 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                        style={{
                          backgroundColor: isRunning ? 'var(--wf-primary)' : 'var(--wf-surface)',
                          borderColor: isRunning ? 'var(--wf-primary)' : 'var(--wf-border)',
                          color: isRunning ? 'var(--wf-on-primary)' : 'var(--wf-muted)',
                        }}
                      >
                        {isRunning ? (
                          <Pause className="w-3 h-3" />
                        ) : (
                          <Play className="w-3 h-3 ml-0.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/tasks?taskId=${task.id}`)}
                        className="text-sm font-normal truncate text-left hover:underline cursor-pointer"
                      >
                        {task.title}
                      </button>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <PriorityBadge priority={task.priority} />
                      <span
                        className="text-xs wf-mono min-w-[48px] text-right"
                        style={{ color: overdue ? 'var(--wf-danger)' : 'var(--wf-muted)' }}
                      >
                        {overdue ? 'Quá hạn' : dueLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Goals & Free Intervals + Pinned Note */}
        <section className="wf-card p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-medium">Mục tiêu &amp; thời gian trống</h2>
            <Link
              to="/goals"
              className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--wf-primary)' }}
            >
              Chi tiết <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </Link>
          </div>

          {weekGoalProgress.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--wf-muted)' }}>
              Chưa có mục tiêu nào cho tuần này
            </p>
          ) : (
            <div className="space-y-3">
              {weekGoalProgress.slice(0, 3).map((gp) => (
                <div key={gp.goal.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium truncate">{gp.goal.title}</span>
                    <span
                      className="text-xs wf-mono shrink-0 ml-2"
                      style={{ color: 'var(--wf-muted)' }}
                    >
                      {gp.displayText}
                    </span>
                  </div>
                  <div
                    className="h-1.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--wf-surface-muted)' }}
                  >
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${gp.percentCapped}%`,
                        backgroundColor: 'var(--wf-primary)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Free Intervals Today */}
          <div className="pt-3 border-t space-y-1" style={{ borderColor: 'var(--wf-border)' }}>
            <div
              className="flex items-center gap-2 text-xs font-medium wf-mono"
              style={{ color: 'var(--wf-primary)' }}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
              {remainingFreeToday.length > 0 ? (
                <span>
                  {remainingFreeToday
                    .map((iv) => `${msToVnTimeStr(iv.startMs)}–${msToVnTimeStr(iv.endMs)}`)
                    .join(' · ')}
                </span>
              ) : (
                <span>Hôm nay đã kín khung giờ hoạt động</span>
              )}
            </div>
            <p className="text-xs" style={{ color: 'var(--wf-muted)' }}>
              Khoảng trống phù hợp cho việc cá nhân hoặc tự học
            </p>
          </div>

          {/* Pinned Note Preview */}
          {pinnedNote && (
            <div
              onClick={() => navigate('/notes')}
              className="p-3 rounded-lg cursor-pointer border transition-colors hover:border-[var(--wf-primary)]"
              style={{
                backgroundColor: 'var(--wf-bg)',
                borderColor: 'var(--wf-border)',
              }}
            >
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <Pin
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.5}
                  style={{ color: 'var(--wf-muted)' }}
                />
                <span className="truncate">{pinnedNote.title}</span>
              </div>
              <p className="text-xs mt-1 line-clamp-2" style={{ color: 'var(--wf-muted)' }}>
                {pinnedNote.body.replace(/[#*-]/g, '').trim()}
              </p>
            </div>
          )}
        </section>
      </div>
      {/* Active Projects Progress */}
      {activeProjectsSummary.length > 0 && (
        <section className="wf-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-medium flex items-center gap-2">
              <FolderKanban className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--wf-muted)' }} />
              Tiến độ dự án đang thực hiện
            </h2>
            <Link
              to="/tasks"
              className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--wf-primary)' }}
            >
              Quản lý dự án <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {activeProjectsSummary.map(({ project, total, done, percent }) => (
              <button
                key={project.id}
                type="button"
                onClick={() => navigate(`/tasks?projectId=${project.id}`)}
                className="p-3.5 rounded-xl border text-left space-y-2 cursor-pointer transition-colors hover:border-[var(--wf-primary)]"
                style={{
                  backgroundColor: 'var(--wf-bg)',
                  borderColor: 'var(--wf-border)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: project.color }}
                    />
                    <span className="text-sm font-medium truncate">{project.name}</span>
                  </div>
                  <span className="text-xs wf-mono shrink-0" style={{ color: 'var(--wf-muted)' }}>
                    {percent}%
                  </span>
                </div>
                <div
                  className="h-1.5 rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--wf-surface-muted)' }}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${percent}%`, backgroundColor: project.color }}
                  />
                </div>
                <div className="text-[11px] wf-mono" style={{ color: 'var(--wf-muted)' }}>
                  {done}/{total} công việc hoàn thành
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
