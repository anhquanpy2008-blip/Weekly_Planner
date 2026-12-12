import type {
  AppSettings,
  Availability,
  CalendarEvent,
  Category,
  Goal,
  Note,
  PersistedAppData,
  Project,
  Task,
  TimeLog,
} from '@/domain/types';
import {
  addDaysToDateOnly,
  addMinutesToIso,
  getMondayOfWeek,
  getVietnamNow,
  toVietnamIso,
} from '@/domain/dateUtils';
import { PRESET_THEMES } from '@/styles/tokens';

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'work', name: 'Công việc', kind: 'work', color: '#CFE5D6' },
  { id: 'study', name: 'Học tập', kind: 'study', color: '#E4DDF3' },
  { id: 'health', name: 'Sức khỏe', kind: 'health', color: '#F4E2BF' },
  { id: 'personal', name: 'Cá nhân', kind: 'personal', color: '#D9E8F5' },
  { id: 'rest', name: 'Nghỉ ngơi', kind: 'rest', color: '#F2DCD5' },
  { id: 'other', name: 'Khác', kind: 'other', color: '#E5E8E4' },
];

export const DEFAULT_AVAILABILITY: Availability[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
  weekday,
  windows: [{ start: '06:00', end: '23:00' }],
}));

export const DEFAULT_SETTINGS: AppSettings = {
  locale: 'vi-VN',
  timeZone: 'Asia/Ho_Chi_Minh',
  weekStartsOn: 1,
  themeMode: 'light',
  lightThemeId: 'sage',
  darkThemeId: 'forest',
  displayStartHour: 6,
  displayEndHour: 23,
  showLunarDates: true,
  showPublicHolidays: true,
  showPersonalLeave: true,
  defaultTaskPriority: 'medium',
  availability: DEFAULT_AVAILABILITY,
  backupReminderEnabled: true,
  backupReminderIntervalDays: 7,
};

export function createEmptyAppData(seeded = true): PersistedAppData {
  return {
    schemaVersion: 1,
    seeded,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    projects: [],
    tasks: [],
    events: [],
    weeklyRules: [],
    eventExceptions: [],
    templates: [],
    assignments: [],
    templateExceptions: [],
    notes: [],
    goals: [],
    timeLogs: [],
    manualHolidays: [],
    settings: {
      ...DEFAULT_SETTINGS,
      availability: DEFAULT_AVAILABILITY.map((a) => ({
        weekday: a.weekday,
        windows: a.windows.map((w) => ({ ...w })),
      })),
    },
    themes: PRESET_THEMES.map((t) => ({ ...t, tokens: { ...t.tokens } })),
    holidayCache: {},
  };
}

/**
 * Materializes the demo-seed.json dataset relative to Monday of the current Vietnam week.
 */
export function createDemoSeedData(now: Date = new Date()): PersistedAppData {
  const vnNow = getVietnamNow(now);
  const monday = getMondayOfWeek(vnNow.dateStr);
  const nowIso = vnNow.iso;

  const mkEvent = (
    id: string,
    title: string,
    categoryId: string,
    dayOffset: number,
    startTime: string,
    durationMinutes: number,
    busy: boolean,
    taskId?: string,
  ): CalendarEvent => {
    const dateStr = addDaysToDateOnly(monday, dayOffset);
    const { startIso, endIso } = addMinutesToIso(dateStr, startTime, durationMinutes);
    return {
      id,
      title,
      categoryId,
      taskId,
      allDay: false,
      start: startIso,
      end: endIso,
      busy,
    };
  };

  const events: CalendarEvent[] = [
    mkEvent('w00', 'Làm việc', 'work', 0, '08:00', 240, true),
    mkEvent('w01', 'Làm việc', 'work', 0, '13:00', 240, true),
    mkEvent('w10', 'Làm việc', 'work', 1, '08:00', 240, true),
    mkEvent('w11', 'Làm việc', 'work', 1, '13:00', 240, true),
    mkEvent('w20', 'Làm việc', 'work', 2, '08:00', 240, true),
    mkEvent('w21', 'Làm việc', 'work', 2, '13:00', 240, true),
    mkEvent('w30', 'Làm việc', 'work', 3, '08:00', 240, true),
    mkEvent('w31', 'Làm việc', 'work', 3, '13:00', 240, true),
    mkEvent('w40', 'Làm việc', 'work', 4, '08:00', 240, true),
    mkEvent('w41', 'Làm việc', 'work', 4, '13:00', 240, true),
    mkEvent('s0', 'Tự học / nghiên cứu', 'study', 0, '19:00', 90, true, 't1'),
    mkEvent('s2', 'Tự học / nghiên cứu', 'study', 2, '19:00', 90, true, 't1'),
    mkEvent('s4', 'Tự học / nghiên cứu', 'study', 4, '19:00', 90, true, 't1'),
    mkEvent('gym', 'Tập thể dục', 'health', 1, '17:30', 60, true),
    mkEvent('review', 'Review tuần', 'personal', 6, '19:00', 45, true),
  ];

  const mondayIsoMorning = toVietnamIso(monday, '09:00');
  const projects: Project[] = [
    {
      id: 'p1',
      name: 'Báo cáo & Dự án Quý',
      description: 'Tổng hợp số liệu, slide trình bày và các đầu việc ưu tiên cao.',
      color: '#3D7A5A',
      status: 'active',
      targetDate: addDaysToDateOnly(monday, 4),
      createdAt: mondayIsoMorning,
      updatedAt: nowIso,
    },
    {
      id: 'p2',
      name: 'Nâng cao chuyên môn',
      description: 'Luyện tiếng Anh và cập nhật kiến thức React/Frontend hàng tuần.',
      color: '#6C5CE7',
      status: 'active',
      targetDate: addDaysToDateOnly(monday, 13),
      createdAt: mondayIsoMorning,
      updatedAt: nowIso,
    },
  ];

  const tasks: Task[] = [
    {
      id: 't1',
      title: 'Hoàn thành báo cáo dự án',
      description: 'Tổng hợp số liệu tuần và hoàn thiện bản trình bày cho cuộc họp.',
      categoryId: 'work',
      priority: 'urgent',
      status: 'in_progress',
      dueAt: toVietnamIso(addDaysToDateOnly(monday, 3), '17:00'),
      plannedWeek: monday,
      estimateMinutes: 180,
      subtasks: [
        { id: 'st1', title: 'Thu thập tài liệu', done: true },
        { id: 'st2', title: 'Viết báo cáo', done: false },
      ],
      tags: ['dự án', 'ưu tiên'],
      projectId: 'p1',
      createdAt: mondayIsoMorning,
      updatedAt: nowIso,
    },
    {
      id: 't2',
      title: 'Ôn tập tiếng Anh',
      description: 'Luyện nghe và tổng hợp từ vựng chuyên ngành.',
      categoryId: 'study',
      priority: 'high',
      status: 'todo',
      dueDate: addDaysToDateOnly(monday, 4),
      plannedWeek: monday,
      estimateMinutes: 90,
      subtasks: [],
      tags: ['học tập'],
      projectId: 'p2',
      createdAt: mondayIsoMorning,
      updatedAt: nowIso,
    },
    {
      id: 't3',
      title: 'Chuẩn bị kế hoạch tuần',
      categoryId: 'personal',
      priority: 'medium',
      status: 'done',
      plannedWeek: monday,
      subtasks: [],
      tags: ['kế hoạch'],
      projectId: 'p1',
      createdAt: mondayIsoMorning,
      updatedAt: mondayIsoMorning,
      completedAt: toVietnamIso(monday, '10:30'),
    },
    {
      id: 't4',
      title: 'Đọc tài liệu React',
      description: 'Ôn tập các pattern tối ưu hiệu năng và state management.',
      categoryId: 'study',
      priority: 'medium',
      status: 'todo',
      dueDate: addDaysToDateOnly(monday, 6),
      plannedWeek: monday,
      estimateMinutes: 60,
      subtasks: [],
      tags: ['frontend'],
      projectId: 'p2',
      createdAt: mondayIsoMorning,
      updatedAt: nowIso,
    },
    {
      id: 't5',
      title: 'Sắp xếp bàn làm việc',
      categoryId: 'personal',
      priority: 'low',
      status: 'done',
      plannedWeek: monday,
      subtasks: [],
      tags: [],
      createdAt: mondayIsoMorning,
      updatedAt: mondayIsoMorning,
      completedAt: toVietnamIso(monday, '11:00'),
    },
  ];

  const notes: Note[] = [
    {
      id: 'n1',
      title: 'Kế hoạch tuần',
      body: '## 3 việc quan trọng\n- Hoàn thành báo cáo\n- Học tiếng Anh\n- Dành thời gian nghỉ ngơi',
      pinned: true,
      tags: ['tuần'],
      week: monday,
      updatedAt: nowIso,
    },
  ];

  const goals: Goal[] = [
    {
      id: 'g1',
      title: 'Học tập 5 giờ',
      metric: 'minutes',
      target: 300,
      categoryId: 'study',
      week: monday,
    },
    {
      id: 'g2',
      title: 'Hoàn thành công việc tuần',
      metric: 'task_count',
      target: 5,
      taskIds: ['t1', 't2', 't3', 't4', 't5'],
      week: monday,
    },
    {
      id: 'g3',
      title: 'Tập thể dục 3 buổi',
      metric: 'count',
      target: 3,
      manualValue: 1,
      week: monday,
    },
  ];

  const logTimes = addMinutesToIso(monday, '07:00', 60);
  const timeLogs: TimeLog[] = [
    {
      id: 'l1',
      categoryId: 'study',
      taskId: 't2',
      startAt: logTimes.startIso,
      endAt: logTimes.endIso,
      source: 'manual',
      note: 'Ôn từ vựng buổi sáng',
    },
  ];

  const base = createEmptyAppData(true);
  return {
    ...base,
    projects,
    events,
    tasks,
    notes,
    goals,
    timeLogs,
  };
}
