import type {
  Availability,
  Category,
  Goal,
  Holiday,
  Interval,
  MaterializedEvent,
  Priority,
  Task,
  TimeLog,
} from '@/domain/types';
import {
  addDaysToDateOnly,
  getMondayOfWeek,
  getVietnamNow,
  getWeekDates,
  MS_PER_DAY,
  parseEventTimeMs,
  vnDateEndMs,
  vnDateStartMs,
} from '@/domain/dateUtils';
import {
  clipInterval,
  getFreeIntervalsForDay,
  mergeIntervals,
  totalIntervalMinutes,
} from '@/domain/intervals';

export const PRIORITY_ORDER: Record<Priority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
  none: 4,
};

/**
 * Returns the exclusive expiration boundary (epoch ms) for a task's due date/time.
 * Date-only due expires at next local midnight (end of that day in Vietnam).
 */
export function getTaskDueBoundaryMs(task: Task): number | null {
  if (task.dueAt) {
    const ms = Date.parse(task.dueAt);
    return Number.isNaN(ms) ? null : ms;
  }
  if (task.dueDate) {
    return vnDateEndMs(task.dueDate);
  }
  return null;
}

export function isTaskOverdue(task: Task, nowMs: number): boolean {
  if (task.status === 'done') return false;
  const boundary = getTaskDueBoundaryMs(task);
  if (boundary === null) return false;
  return boundary <= nowMs;
}

export function isTaskUpcomingDeadline(task: Task, nowMs: number, daysAhead = 7): boolean {
  if (task.status === 'done') return false;
  const boundary = getTaskDueBoundaryMs(task);
  if (boundary === null) return false;
  return boundary > nowMs && boundary <= nowMs + daysAhead * MS_PER_DAY;
}

export function sortTasksByPriorityAndDue(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.status === 'done' && b.status !== 'done') return 1;
    if (a.status !== 'done' && b.status === 'done') return -1;
    const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    if (pDiff !== 0) return pDiff;
    const aDue = getTaskDueBoundaryMs(a) ?? Number.MAX_SAFE_INTEGER;
    const bDue = getTaskDueBoundaryMs(b) ?? Number.MAX_SAFE_INTEGER;
    if (aDue !== bDue) return aDue - bDue;
    return a.title.localeCompare(b.title, 'vi');
  });
}

/**
 * Weekly eligible tasks denominator:
 * tasks explicitly planned for selected week OR due in week OR linked to an event in week;
 * deduplicated by task ID.
 */
export function getWeeklyEligibleTasks(
  tasks: Task[],
  weekEvents: MaterializedEvent[],
  weekStart: string,
): Task[] {
  const monday = getMondayOfWeek(weekStart);
  const weekStartMs = vnDateStartMs(monday);
  const weekEndMs = vnDateStartMs(addDaysToDateOnly(monday, 7));

  const linkedTaskIds = new Set<string>();
  for (const ev of weekEvents) {
    if (ev.taskId) linkedTaskIds.add(ev.taskId);
  }

  const eligibleMap = new Map<string, Task>();
  for (const task of tasks) {
    const isPlanned = task.plannedWeek === monday;
    const isLinked = linkedTaskIds.has(task.id);
    let isDueInWeek = false;
    if (task.dueAt) {
      const ms = Date.parse(task.dueAt);
      isDueInWeek = ms >= weekStartMs && ms < weekEndMs;
    } else if (task.dueDate) {
      const dMs = vnDateStartMs(task.dueDate);
      isDueInWeek = dMs >= weekStartMs && dMs < weekEndMs;
    }

    if (isPlanned || isLinked || isDueInWeek) {
      eligibleMap.set(task.id, task);
    }
  }
  return Array.from(eligibleMap.values());
}

export interface WeeklyTaskStats {
  eligibleCount: number;
  completedCount: number;
  completionPercent: number;
  overdueCount: number;
  upcomingDeadlineCount: number;
  onTimeCompletedCount: number;
  completedWithDeadlineCount: number;
  onTimePercent: number | null;
}

export function computeWeeklyTaskStats(
  tasks: Task[],
  weekEvents: MaterializedEvent[],
  weekStart: string,
  now: Date = new Date(),
): WeeklyTaskStats {
  const monday = getMondayOfWeek(weekStart);
  const weekEndMs = vnDateStartMs(addDaysToDateOnly(monday, 7));
  const nowMs = now.getTime();

  const eligible = getWeeklyEligibleTasks(tasks, weekEvents, monday);
  const completedInWeek = eligible.filter((t) => {
    if (t.status !== 'done') return false;
    if (!t.completedAt) return true;
    const cMs = Date.parse(t.completedAt);
    return Number.isNaN(cMs) || cMs < weekEndMs;
  });

  const eligibleCount = eligible.length;
  const completedCount = completedInWeek.length;
  const completionPercent = eligibleCount === 0 ? 0 : Math.round((completedCount / eligibleCount) * 100);

  const overdueCount = tasks.filter((t) => isTaskOverdue(t, nowMs)).length;
  const upcomingDeadlineCount = tasks.filter((t) => isTaskUpcomingDeadline(t, nowMs, 7)).length;

  let onTimeCompletedCount = 0;
  let completedWithDeadlineCount = 0;
  for (const t of completedInWeek) {
    const dueBoundary = getTaskDueBoundaryMs(t);
    if (dueBoundary !== null) {
      completedWithDeadlineCount++;
      const compMs = t.completedAt ? Date.parse(t.completedAt) : nowMs;
      if (compMs <= dueBoundary) {
        onTimeCompletedCount++;
      }
    }
  }

  return {
    eligibleCount,
    completedCount,
    completionPercent,
    overdueCount,
    upcomingDeadlineCount,
    onTimeCompletedCount,
    completedWithDeadlineCount,
    onTimePercent:
      completedWithDeadlineCount === 0
        ? null
        : Math.round((onTimeCompletedCount / completedWithDeadlineCount) * 100),
  };
}

export interface CategoryMinutes {
  categoryId: string;
  categoryName: string;
  kind: Category['kind'];
  color: string;
  minutes: number;
}

export interface PlannedTimeStats {
  totalBusyUnionMinutes: number;
  studyWorkUnionMinutes: number;
  byCategory: CategoryMinutes[];
  hasCategoryOverlap: boolean;
}

export function computePlannedTimeStats(
  weekEvents: MaterializedEvent[],
  categories: Category[],
  weekStart: string,
): PlannedTimeStats {
  const monday = getMondayOfWeek(weekStart);
  const weekStartMs = vnDateStartMs(monday);
  const weekEndMs = vnDateStartMs(addDaysToDateOnly(monday, 7));

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const allBusyIntervals: Interval[] = [];
  const studyWorkIntervals: Interval[] = [];
  const byCatIntervals = new Map<string, Interval[]>();

  for (const ev of weekEvents) {
    if (!ev.busy || ev.allDay) continue;
    const clipped = clipInterval(
      {
        startMs: parseEventTimeMs(ev.start, false),
        endMs: parseEventTimeMs(ev.end, false),
      },
      weekStartMs,
      weekEndMs,
    );
    if (!clipped) continue;

    allBusyIntervals.push(clipped);
    const cat = catMap.get(ev.categoryId);
    if (cat && (cat.kind === 'work' || cat.kind === 'study')) {
      studyWorkIntervals.push(clipped);
    }
    const list = byCatIntervals.get(ev.categoryId) ?? [];
    list.push(clipped);
    byCatIntervals.set(ev.categoryId, list);
  }

  const totalBusyUnionMinutes = totalIntervalMinutes(mergeIntervals(allBusyIntervals));
  const studyWorkUnionMinutes = totalIntervalMinutes(mergeIntervals(studyWorkIntervals));

  const byCategory: CategoryMinutes[] = categories.map((cat) => {
    const ivs = byCatIntervals.get(cat.id) ?? [];
    return {
      categoryId: cat.id,
      categoryName: cat.name,
      kind: cat.kind,
      color: cat.color,
      minutes: totalIntervalMinutes(mergeIntervals(ivs)),
    };
  });

  const sumByCategory = byCategory.reduce((s, c) => s + c.minutes, 0);
  const hasCategoryOverlap = sumByCategory > totalBusyUnionMinutes + 0.5;

  return {
    totalBusyUnionMinutes,
    studyWorkUnionMinutes,
    byCategory,
    hasCategoryOverlap,
  };
}

export interface ActualTimeStats {
  totalActualUnionMinutes: number;
  studyWorkActualUnionMinutes: number;
  byCategory: CategoryMinutes[];
  hasOverlap: boolean;
}

export function computeActualTimeStats(
  timeLogs: TimeLog[],
  categories: Category[],
  weekStart: string,
): ActualTimeStats {
  const monday = getMondayOfWeek(weekStart);
  const weekStartMs = vnDateStartMs(monday);
  const weekEndMs = vnDateStartMs(addDaysToDateOnly(monday, 7));

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const allIntervals: Interval[] = [];
  const studyWorkIntervals: Interval[] = [];
  const byCatIntervals = new Map<string, Interval[]>();

  for (const log of timeLogs) {
    const startMs = Date.parse(log.startAt);
    const endMs = Date.parse(log.endAt);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) continue;
    const clipped = clipInterval({ startMs, endMs }, weekStartMs, weekEndMs);
    if (!clipped) continue;

    allIntervals.push(clipped);
    const cat = catMap.get(log.categoryId);
    if (cat && (cat.kind === 'work' || cat.kind === 'study')) {
      studyWorkIntervals.push(clipped);
    }
    const list = byCatIntervals.get(log.categoryId) ?? [];
    list.push(clipped);
    byCatIntervals.set(log.categoryId, list);
  }

  const totalActualUnionMinutes = totalIntervalMinutes(mergeIntervals(allIntervals));
  const studyWorkActualUnionMinutes = totalIntervalMinutes(mergeIntervals(studyWorkIntervals));

  const byCategory: CategoryMinutes[] = categories.map((cat) => {
    const ivs = byCatIntervals.get(cat.id) ?? [];
    return {
      categoryId: cat.id,
      categoryName: cat.name,
      kind: cat.kind,
      color: cat.color,
      minutes: totalIntervalMinutes(mergeIntervals(ivs)),
    };
  });

  const sumByCategory = byCategory.reduce((s, c) => s + c.minutes, 0);
  const hasOverlap = sumByCategory > totalActualUnionMinutes + 0.5;

  return {
    totalActualUnionMinutes,
    studyWorkActualUnionMinutes,
    byCategory,
    hasOverlap,
  };
}

export interface GoalProgressResult {
  goal: Goal;
  actual: number;
  target: number;
  percentRaw: number;
  percentCapped: number;
  completed: boolean;
  displayText: string;
}

export function computeGoalProgress(
  goal: Goal,
  tasks: Task[],
  timeLogs: TimeLog[],
): GoalProgressResult {
  const target = Math.max(1, goal.target);
  const weekStartMs = vnDateStartMs(goal.week);
  const weekEndMs = vnDateStartMs(addDaysToDateOnly(goal.week, 7));

  let actual = 0;
  let displayText = '';

  if (goal.metric === 'task_count') {
    const ids = new Set(goal.taskIds ?? []);
    const matching = tasks.filter((t) => {
      if (ids.size > 0) return ids.has(t.id);
      if (goal.categoryId) return t.categoryId === goal.categoryId && t.plannedWeek === goal.week;
      return t.plannedWeek === goal.week;
    });
    actual = matching.filter((t) => {
      if (t.status !== 'done') return false;
      if (!t.completedAt) return true;
      const cMs = Date.parse(t.completedAt);
      return Number.isNaN(cMs) || cMs < weekEndMs;
    }).length;
    displayText = `${actual}/${target} việc`;
  } else if (goal.metric === 'minutes') {
    const intervals: Interval[] = [];
    for (const log of timeLogs) {
      if (goal.categoryId && log.categoryId !== goal.categoryId) continue;
      if (goal.taskIds && goal.taskIds.length > 0 && (!log.taskId || !goal.taskIds.includes(log.taskId))) {
        continue;
      }
      const startMs = Date.parse(log.startAt);
      const endMs = Date.parse(log.endAt);
      const clipped = clipInterval({ startMs, endMs }, weekStartMs, weekEndMs);
      if (clipped) intervals.push(clipped);
    }
    actual = Math.round(totalIntervalMinutes(mergeIntervals(intervals)));
    const actualHours = (actual / 60).toFixed(actual % 60 === 0 ? 0 : 1);
    const targetHours = (target / 60).toFixed(target % 60 === 0 ? 0 : 1);
    displayText = `${actualHours}/${targetHours} giờ (${actual}/${target} phút)`;
  } else if (goal.metric === 'count') {
    actual = Math.max(0, goal.manualValue ?? 0);
    displayText = `${actual}/${target} lần`;
  } else {
    actual = Math.min(100, Math.max(0, goal.manualValue ?? 0));
    displayText = `${actual}%`;
  }

  const denom = goal.metric === 'manual_percent' ? 100 : target;
  const percentRaw = Math.round((actual / denom) * 100);
  const percentCapped = Math.min(100, Math.max(0, percentRaw));

  return {
    goal,
    actual,
    target,
    percentRaw,
    percentCapped,
    completed: percentRaw >= 100,
    displayText,
  };
}

export interface DailyAnalyticsRow {
  date: string;
  label: string;
  plannedHours: number;
  actualHours: number;
  freeHours: number;
  plannedMinutes: number;
  actualMinutes: number;
  freeMinutes: number;
}

export function computeDailyBreakdown(
  weekEvents: MaterializedEvent[],
  timeLogs: TimeLog[],
  availability: Availability[],
  weekStart: string,
  confirmedLeaves: Holiday[] = [],
): DailyAnalyticsRow[] {
  const dates = getWeekDates(weekStart);
  const labels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

  return dates.map((date, idx) => {
    const dayStart = vnDateStartMs(date);
    const dayEnd = vnDateEndMs(date);

    const plannedIvs: Interval[] = [];
    for (const ev of weekEvents) {
      if (!ev.busy || ev.allDay) continue;
      const clipped = clipInterval(
        { startMs: parseEventTimeMs(ev.start, false), endMs: parseEventTimeMs(ev.end, false) },
        dayStart,
        dayEnd,
      );
      if (clipped) plannedIvs.push(clipped);
    }

    const actualIvs: Interval[] = [];
    for (const log of timeLogs) {
      const clipped = clipInterval(
        { startMs: Date.parse(log.startAt), endMs: Date.parse(log.endAt) },
        dayStart,
        dayEnd,
      );
      if (clipped) actualIvs.push(clipped);
    }

    const plannedMinutes = Math.round(totalIntervalMinutes(mergeIntervals(plannedIvs)));
    const actualMinutes = Math.round(totalIntervalMinutes(mergeIntervals(actualIvs)));
    const freeIvs = getFreeIntervalsForDay(date, availability, weekEvents, { confirmedLeaves });
    const freeMinutes = Math.round(totalIntervalMinutes(freeIvs));

    return {
      date,
      label: labels[idx],
      plannedMinutes,
      actualMinutes,
      freeMinutes,
      plannedHours: Number((plannedMinutes / 60).toFixed(2)),
      actualHours: Number((actualMinutes / 60).toFixed(2)),
      freeHours: Number((freeMinutes / 60).toFixed(2)),
    };
  });
}

export function getCurrentAndNextEvent(
  todayEvents: MaterializedEvent[],
  now: Date = new Date(),
): { current: MaterializedEvent | null; next: MaterializedEvent | null } {
  const nowMs = getVietnamNow(now).ms;
  const timed = todayEvents
    .filter((ev) => !ev.allDay)
    .sort((a, b) => parseEventTimeMs(a.start, false) - parseEventTimeMs(b.start, false));

  let current: MaterializedEvent | null = null;
  let next: MaterializedEvent | null = null;

  for (const ev of timed) {
    const startMs = parseEventTimeMs(ev.start, false);
    const endMs = parseEventTimeMs(ev.end, false);
    if (startMs <= nowMs && nowMs < endMs && !current) {
      current = ev;
    } else if (startMs > nowMs && !next) {
      next = ev;
    }
  }
  return { current, next };
}
