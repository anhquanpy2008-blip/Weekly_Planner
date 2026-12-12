export type Priority = 'urgent' | 'high' | 'medium' | 'low' | 'none';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type CategoryKind = 'work' | 'study' | 'personal' | 'health' | 'rest' | 'other';
export type ThemeMode = 'light' | 'dark' | 'system';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string;
}

export type ProjectStatus = 'active' | 'completed' | 'archived';

export interface Project {
  id: string;
  name: string;
  description?: string;
  color: string;
  status: ProjectStatus;
  targetDate?: string;
  createdAt: string;
  updatedAt: string;
}

export type FocusTimerMode = 'stopwatch' | 'pomodoro';
export type FocusTimerPhase = 'focus' | 'short_break' | 'long_break';
export type FocusTimerStatus = 'idle' | 'running' | 'paused';
export type RingtonePreset = 'chime' | 'bell' | 'digital' | 'calm' | 'custom';

export interface FocusTimerState {
  status: FocusTimerStatus;
  mode: FocusTimerMode;
  phase: FocusTimerPhase;
  taskId?: string;
  categoryId: string;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  cyclesBeforeLongBreak: number;
  completedFocusCycles: number;
  /** Accumulated elapsed seconds before the current running segment */
  accumulatedSeconds: number;
  /** Epoch ms when the current running segment started */
  startedAtMs?: number;
  /** Vietnam ISO timestamp when the current focus session began */
  sessionStartIso?: string;
  /** Sound notification toggle */
  soundEnabled: boolean;
  /** Selected ringtone preset or custom uploaded audio */
  ringtonePreset: RingtonePreset;
  /** Ringtone playback duration in seconds (clamped 1..10s) */
  ringtoneDurationSec: number;
  /** Windows / browser desktop notification toggle */
  desktopNotificationEnabled: boolean;
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  categoryId: string;
  priority: Priority;
  status: TaskStatus;
  dueAt?: string;
  dueDate?: string;
  plannedWeek?: string;
  estimateMinutes?: number;
  manualProgress?: number;
  subtasks: Subtask[];
  tags: string[];
  projectId?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  categoryId: string;
  taskId?: string;
  description?: string;
  location?: string;
  allDay: boolean;
  start: string;
  end: string;
  busy: boolean;
  seriesId?: string;
  templateId?: string;
  reminderMinutes?: number;
}

export interface WeeklyRule {
  id: string;
  title: string;
  categoryId: string;
  weekdays: number[];
  startDate: string;
  untilDate?: string;
  count?: number;
  intervalWeeks: number;
  localStartTime: string;
  durationMinutes: number;
  busy: boolean;
  taskId?: string;
  description?: string;
  location?: string;
  skipConfirmedLeave?: boolean;
}

export interface EventException {
  seriesId: string;
  occurrenceDate: string;
  cancelled?: boolean;
  override?: Partial<Omit<CalendarEvent, 'id' | 'seriesId'>>;
}

export interface TemplateBlock {
  id: string;
  title: string;
  categoryId: string;
  localStartTime: string;
  durationMinutes: number;
  busy: boolean;
  description?: string;
  location?: string;
}

export interface DayTemplate {
  id: string;
  name: string;
  blocks: TemplateBlock[];
}

export interface TemplateAssignment {
  id: string;
  templateId: string;
  weekdays: number[];
  startDate: string;
  untilDate?: string;
}

export interface TemplateException {
  assignmentId: string;
  date: string;
  blockId: string;
  cancelled?: boolean;
  override?: Partial<Omit<CalendarEvent, 'id' | 'templateId'>>;
}

export interface MaterializedEvent extends CalendarEvent {
  sourceType: 'event' | 'rule' | 'template';
  occurrenceDate?: string;
  assignmentId?: string;
  blockId?: string;
  hasConflict?: boolean;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  tags: string[];
  date?: string;
  week?: string;
  taskId?: string;
  eventId?: string;
  updatedAt: string;
}

export type GoalMetric = 'task_count' | 'minutes' | 'count' | 'manual_percent';

export interface Goal {
  id: string;
  title: string;
  week: string;
  metric: GoalMetric;
  target: number;
  categoryId?: string;
  taskIds?: string[];
  manualValue?: number;
}

export interface TimeLog {
  id: string;
  taskId?: string;
  eventId?: string;
  categoryId: string;
  startAt: string;
  endAt: string;
  source: 'manual' | 'timer';
  note?: string;
}

export type HolidayType =
  | 'observance'
  | 'public_holiday'
  | 'personal_leave'
  | 'confirmed_leave';

export type HolidayScheduleGroup = 'nha_nuoc' | 'doanh_nghiep_t7cn' | 'doanh_nghiep_cn';

export type HolidayStatus = 'confirmed' | 'estimated' | 'unknown';

export interface Holiday {
  id: string;
  date: string;
  name: string;
  localName?: string;
  type: HolidayType;
  status?: HolidayStatus;
  source: string;
  sourceDetail?: string;
  confirmed: boolean;
  blocksAvailability?: boolean;
}

export interface HolidayYearCache {
  year: number;
  schedule?: HolidayScheduleGroup;
  fetchedAt: string;
  provider: string;
  status: 'live' | 'fallback' | 'error';
  errorMessage?: string;
  holidays: Holiday[];
}

export interface ThemeTokens {
  background: string;
  surface: string;
  surfaceMuted: string;
  sidebar: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  onPrimary: string;
  focus: string;
  danger: string;
  warning: string;
  success: string;
  categoryWork: string;
  categoryStudy: string;
  categoryHealth: string;
  categoryPersonal: string;
  categoryRest: string;
  categoryOther: string;
  categoryText: string;
}

export type ThemeBackgroundKind = 'none' | 'image' | 'video' | 'preset';
export type ThemeBackgroundPosition = 'center' | 'top' | 'bottom';

export interface ThemeBackground {
  kind: ThemeBackgroundKind;
  /**
   * Source identifier:
   * - `preset`: built-in preset key ('aurora-night' | 'zen-ripples')
   * - `image` / `video`: `idb:<mediaId>` for user-uploaded files or `/themes/...` / `data:...`
   */
  source: string;
  /** MIME type of the uploaded or sample media */
  mimeType?: string;
  /** Original uploaded file name */
  fileName?: string;
  /** File size in bytes */
  fileSize?: number;
  /** True for videos, animated presets, GIFs, or animated WebP/AVIF */
  isAnimated?: boolean;
  /** Lightweight static fallback frame (data URL or asset path) for prefers-reduced-motion & Pause */
  posterUrl?: string;
  /** Descriptive alt text for thumbnails/previews (decorative fullscreen backdrop uses alt="") */
  alt?: string;
  /** Theme-tinted overlay scrim opacity (0.25 - 0.92) to maintain text legibility & focus */
  overlayOpacity: number;
  /** Background Gaussian blur in pixels (0 - 20) */
  blurPx: number;
  /** Card / surface opacity when background is active (0.72 - 1) */
  surfaceOpacity: number;
  /** Object position alignment */
  position?: ThemeBackgroundPosition;
}

export interface Theme {
  id: string;
  name: string;
  mode: 'light' | 'dark';
  builtin?: boolean;
  tokens: ThemeTokens;
  background?: ThemeBackground;
}

export interface TimeWindow {
  start: string;
  end: string;
}

export interface Availability {
  weekday: number;
  windows: TimeWindow[];
}

export interface AppSettings {
  locale: 'vi-VN';
  timeZone: 'Asia/Ho_Chi_Minh';
  weekStartsOn: 1;
  themeMode: ThemeMode;
  lightThemeId: string;
  darkThemeId: string;
  displayStartHour: number;
  displayEndHour: number;
  showLunarDates: boolean;
  showPublicHolidays: boolean;
  showPersonalLeave: boolean;
  holidaySchedule?: HolidayScheduleGroup;
  defaultTaskPriority: Priority;
  availability: Availability[];
  backupReminderEnabled?: boolean;
  backupReminderIntervalDays?: number;
  lastBackupAt?: string;
  backupReminderSnoozedUntil?: string;
  lastCloudSyncAt?: string;
  /** Global pause control for animated theme backgrounds (accessibility for >5s loops) */
  pauseThemeAnimation?: boolean;
}

export interface PersistedAppData {
  schemaVersion: 1;
  seeded: boolean;
  categories: Category[];
  projects: Project[];
  tasks: Task[];
  events: CalendarEvent[];
  weeklyRules: WeeklyRule[];
  eventExceptions: EventException[];
  templates: DayTemplate[];
  assignments: TemplateAssignment[];
  templateExceptions: TemplateException[];
  notes: Note[];
  goals: Goal[];
  timeLogs: TimeLog[];
  manualHolidays: Holiday[];
  settings: AppSettings;
  themes: Theme[];
  holidayCache: Record<number, HolidayYearCache>;
}

export interface Interval {
  startMs: number;
  endMs: number;
}

export type ConflictPolicy = 'skip' | 'replace' | 'keep';
