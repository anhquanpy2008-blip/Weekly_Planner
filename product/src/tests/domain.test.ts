import { describe, expect, it } from 'vitest';
import {
  getFreeIntervalsForDay,
  intervalsOverlap,
  mergeIntervals,
  totalIntervalMinutes,
} from '@/domain/intervals';
import { toVietnamIso } from '@/domain/dateUtils';
import { materializeEventsForRange } from '@/domain/recurrence';
import { planCopyDay, planCopyWeek } from '@/domain/copy';
import {
  computeActualTimeStats,
  computeGoalProgress,
  computePlannedTimeStats,
  computeWeeklyTaskStats,
  isTaskOverdue,
} from '@/domain/stats';
import type {
  Availability,
  CalendarEvent,
  Category,
  DayTemplate,
  Goal,
  MaterializedEvent,
  Task,
  TemplateAssignment,
  TimeLog,
  WeeklyRule,
} from '@/domain/types';

const SAMPLE_CATEGORIES: Category[] = [
  { id: 'work', name: 'Công việc', kind: 'work', color: '#CFE5D6' },
  { id: 'study', name: 'Học tập', kind: 'study', color: '#E4DDF3' },
];

describe('Intervals & Availability (Vietnam UTC+7)', () => {
  const availability: Availability[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday,
    windows: [{ start: '08:00', end: '18:00' }],
  }));

  it('computes 6h free for 08-18 minus overlapping 09-11, 10-12, 14-15 and 4h remaining after 13:00', () => {
    const date = '2026-12-07';
    const busyEvents: MaterializedEvent[] = [
      {
        id: 'e1',
        title: 'A',
        categoryId: 'work',
        allDay: false,
        start: toVietnamIso(date, '09:00'),
        end: toVietnamIso(date, '11:00'),
        busy: true,
        sourceType: 'event',
      },
      {
        id: 'e2',
        title: 'B',
        categoryId: 'study',
        allDay: false,
        start: toVietnamIso(date, '10:00'),
        end: toVietnamIso(date, '12:00'),
        busy: true,
        sourceType: 'event',
      },
      {
        id: 'e3',
        title: 'C',
        categoryId: 'work',
        allDay: false,
        start: toVietnamIso(date, '14:00'),
        end: toVietnamIso(date, '15:00'),
        busy: true,
        sourceType: 'event',
      },
    ];

    const freeAllDay = getFreeIntervalsForDay(date, availability, busyEvents);
    expect(totalIntervalMinutes(freeAllDay)).toBe(360); // 6h: 08-09, 12-14, 15-18

    const cutoff13 = Date.parse(toVietnamIso(date, '13:00'));
    const freeRemaining = getFreeIntervalsForDay(date, availability, busyEvents, {
      cutoffMs: cutoff13,
    });
    expect(totalIntervalMinutes(freeRemaining)).toBe(240); // 4h: 13-14, 15-18
  });

  it('treats adjacent intervals as non-overlapping and merges them', () => {
    const a = { startMs: 1000, endMs: 2000 };
    const b = { startMs: 2000, endMs: 3000 };
    expect(intervalsOverlap(a, b)).toBe(false);
    expect(mergeIntervals([b, a])).toEqual([{ startMs: 1000, endMs: 3000 }]);
  });
});

describe('Recurrence & Linked Day Templates', () => {
  it('expands weekly rules within range and applies per-date exceptions', () => {
    const rule: WeeklyRule = {
      id: 'r1',
      title: 'Standup',
      categoryId: 'work',
      weekdays: [1, 3, 5],
      startDate: '2026-12-07',
      intervalWeeks: 1,
      localStartTime: '09:00',
      durationMinutes: 30,
      busy: true,
    };

    const result = materializeEventsForRange(
      {
        events: [],
        weeklyRules: [rule],
        eventExceptions: [
          { seriesId: 'r1', occurrenceDate: '2026-12-09', cancelled: true },
          { seriesId: 'r1', occurrenceDate: '2026-12-11', override: { title: 'Demo Friday' } },
        ],
        templates: [],
        assignments: [],
        templateExceptions: [],
      },
      '2026-12-07',
      '2026-12-13',
    );

    expect(result).toHaveLength(2);
    expect(result[0].title).toBe('Standup');
    expect(result[1].title).toBe('Demo Friday');
  });

  it('materializes linked templates and respects per-date exceptions', () => {
    const tpl: DayTemplate = {
      id: 'tpl1',
      name: 'Workday',
      blocks: [
        {
          id: 'b1',
          title: 'Deep Work',
          categoryId: 'work',
          localStartTime: '08:00',
          durationMinutes: 120,
          busy: true,
        },
      ],
    };
    const asgn: TemplateAssignment = {
      id: 'a1',
      templateId: 'tpl1',
      weekdays: [1, 2, 3],
      startDate: '2026-12-07',
    };

    const result = materializeEventsForRange(
      {
        events: [],
        weeklyRules: [],
        eventExceptions: [],
        templates: [tpl],
        assignments: [asgn],
        templateExceptions: [
          {
            assignmentId: 'a1',
            date: '2026-12-08',
            blockId: 'b1',
            override: { title: 'Workshop' },
          },
        ],
      },
      '2026-12-07',
      '2026-12-13',
    );

    expect(result).toHaveLength(3);
    expect(result.map((r) => r.title)).toEqual(['Deep Work', 'Workshop', 'Deep Work']);
  });
});

describe('Copy Day & Copy Week Policies', () => {
  const monEvent: CalendarEvent = {
    id: 'ev1',
    title: 'Làm việc',
    categoryId: 'work',
    allDay: false,
    start: toVietnamIso('2026-12-07', '08:00'),
    end: toVietnamIso('2026-12-07', '12:00'),
    busy: true,
  };
  const tueConflict: CalendarEvent = {
    id: 'ev2',
    title: 'Họp đột xuất',
    categoryId: 'work',
    allDay: false,
    start: toVietnamIso('2026-12-08', '10:00'),
    end: toVietnamIso('2026-12-08', '11:00'),
    busy: true,
  };
  const baseInput = {
    events: [monEvent, tueConflict],
    weeklyRules: [],
    eventExceptions: [],
    templates: [],
    assignments: [],
    templateExceptions: [],
  };

  it('skips conflicts by default and prevents self-copy', () => {
    const plan = planCopyDay(baseInput, '2026-12-07', ['2026-12-07', '2026-12-08', '2026-12-09'], {
      policy: 'skip',
    });
    expect(plan.newEvents).toHaveLength(1); // Only 2026-12-09
    expect(plan.skippedCount).toBe(1); // 2026-12-08 skipped
    expect(plan.newEvents[0].id).not.toBe(monEvent.id);
  });

  it('replaces only conflicting events when policy is replace', () => {
    const plan = planCopyDay(baseInput, '2026-12-07', ['2026-12-08'], { policy: 'replace' });
    expect(plan.newEvents).toHaveLength(1);
    expect(plan.deleteEventIds).toEqual(['ev2']);
    expect(plan.replacedCount).toBe(1);
  });

  it('blocks self-copy on copy week and copies to next week', () => {
    const selfPlan = planCopyWeek(baseInput, '2026-12-07', '2026-12-07', { policy: 'skip' });
    expect(selfPlan.newEvents).toHaveLength(0);

    const nextPlan = planCopyWeek(baseInput, '2026-12-07', '2026-12-14', { policy: 'skip' });
    expect(nextPlan.newEvents).toHaveLength(2);
  });
});

describe('Dashboard Stats, Planned vs Actual, and Goals', () => {
  it('computes 2/5 eligible tasks as 40%, handles 0/0 as 0%, and deduplicates linked tasks', () => {
    const weekStart = '2026-12-07';
    const tasks: Task[] = [1, 2, 3, 4, 5].map((n) => ({
      id: `t${n}`,
      title: `Task ${n}`,
      categoryId: 'work',
      priority: 'medium',
      status: n <= 2 ? 'done' : 'todo',
      plannedWeek: weekStart,
      subtasks: [],
      tags: [],
      createdAt: toVietnamIso(weekStart, '08:00'),
      updatedAt: toVietnamIso(weekStart, '08:00'),
      completedAt: n <= 2 ? toVietnamIso(weekStart, '10:00') : undefined,
    }));
    const dupLinkedEvents: MaterializedEvent[] = [
      {
        id: 'e1',
        title: 'S1',
        categoryId: 'work',
        taskId: 't1',
        allDay: false,
        start: toVietnamIso(weekStart, '08:00'),
        end: toVietnamIso(weekStart, '09:00'),
        busy: true,
        sourceType: 'event',
      },
      {
        id: 'e2',
        title: 'S2',
        categoryId: 'work',
        taskId: 't1',
        allDay: false,
        start: toVietnamIso(weekStart, '10:00'),
        end: toVietnamIso(weekStart, '11:00'),
        busy: true,
        sourceType: 'event',
      },
    ];

    const stats = computeWeeklyTaskStats(tasks, dupLinkedEvents, weekStart);
    expect(stats.eligibleCount).toBe(5);
    expect(stats.completedCount).toBe(2);
    expect(stats.completionPercent).toBe(40);

    const emptyStats = computeWeeklyTaskStats([], [], weekStart);
    expect(emptyStats.eligibleCount).toBe(0);
    expect(emptyStats.completionPercent).toBe(0);
  });

  it('keeps date-only due tasks valid until next local midnight', () => {
    const task: Task = {
      id: 't1',
      title: 'Report',
      categoryId: 'work',
      priority: 'high',
      status: 'todo',
      dueDate: '2026-12-08',
      subtasks: [],
      tags: [],
      createdAt: toVietnamIso('2026-12-07', '08:00'),
      updatedAt: toVietnamIso('2026-12-07', '08:00'),
    };
    expect(isTaskOverdue(task, Date.parse(toVietnamIso('2026-12-08', '23:59')))).toBe(false);
    expect(isTaskOverdue(task, Date.parse(toVietnamIso('2026-12-09', '00:00')))).toBe(true);
  });

  it('unions overlapping planned work/study 09-11 + 10-12 to 3h and computes goal minutes from actual logs only', () => {
    const weekStart = '2026-12-07';
    const weekEvents: MaterializedEvent[] = [
      {
        id: 'w1',
        title: 'Work',
        categoryId: 'work',
        allDay: false,
        start: toVietnamIso(weekStart, '09:00'),
        end: toVietnamIso(weekStart, '11:00'),
        busy: true,
        sourceType: 'event',
      },
      {
        id: 's1',
        title: 'Study',
        categoryId: 'study',
        allDay: false,
        start: toVietnamIso(weekStart, '10:00'),
        end: toVietnamIso(weekStart, '12:00'),
        busy: true,
        sourceType: 'event',
      },
    ];

    const planned = computePlannedTimeStats(weekEvents, SAMPLE_CATEGORIES, weekStart);
    expect(planned.studyWorkUnionMinutes).toBe(180); // 3h union
    expect(planned.hasCategoryOverlap).toBe(true);

    const logs: TimeLog[] = [
      {
        id: 'l1',
        categoryId: 'study',
        startAt: toVietnamIso(weekStart, '19:00'),
        endAt: toVietnamIso(weekStart, '20:00'),
        source: 'manual',
      },
    ];
    const actual = computeActualTimeStats(logs, SAMPLE_CATEGORIES, weekStart);
    expect(actual.totalActualUnionMinutes).toBe(60);

    const goal: Goal = {
      id: 'g1',
      title: 'Study 2h',
      week: weekStart,
      metric: 'minutes',
      target: 120,
      categoryId: 'study',
    };
    const progress = computeGoalProgress(goal, [], logs);
    expect(progress.actual).toBe(60);
    expect(progress.percentRaw).toBe(50);
  });
});
