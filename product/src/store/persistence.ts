import { z } from 'zod';
import type { FocusTimerState, PersistedAppData } from '@/domain/types';
import { createDemoSeedData, createEmptyAppData, DEFAULT_AVAILABILITY, DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '@/store/seed';
import { PRESET_THEMES } from '@/styles/tokens';

export const STORAGE_KEY = 'weekflow:v1';
export const TIMER_STORAGE_KEY = 'weekflow:timer:v1';
export const CUSTOM_RINGTONE_KEY = 'weekflow:ringtone:v1';
export const MAX_CUSTOM_RINGTONE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024; // 5 MB

const hexSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

const categorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(['work', 'study', 'personal', 'health', 'rest', 'other']),
  color: hexSchema,
});

const projectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  color: hexSchema,
  status: z.enum(['active', 'completed', 'archived']).default('active'),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const subtaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  done: z.boolean(),
});

const taskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional(),
  categoryId: z.string().min(1),
  priority: z.enum(['urgent', 'high', 'medium', 'low', 'none']),
  status: z.enum(['todo', 'in_progress', 'done']),
  dueAt: z.string().optional(),
  dueDate: z.string().optional(),
  plannedWeek: z.string().optional(),
  estimateMinutes: z.number().nonnegative().optional(),
  manualProgress: z.number().min(0).max(100).optional(),
  subtasks: z.array(subtaskSchema),
  tags: z.array(z.string()),
  projectId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().optional(),
});

const eventSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  categoryId: z.string().min(1),
  taskId: z.string().optional(),
  description: z.string().optional(),
  location: z.string().optional(),
  allDay: z.boolean(),
  start: z.string().min(1),
  end: z.string().min(1),
  busy: z.boolean(),
  seriesId: z.string().optional(),
  templateId: z.string().optional(),
  reminderMinutes: z.number().nonnegative().optional(),
});

const weeklyRuleSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  categoryId: z.string().min(1),
  weekdays: z.array(z.number().int().min(1).max(7)),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  untilDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  count: z.number().int().positive().optional(),
  intervalWeeks: z.number().int().min(1),
  localStartTime: z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes: z.number().positive(),
  busy: z.boolean(),
  taskId: z.string().optional(),
  description: z.string().optional(),
  location: z.string().optional(),
  skipConfirmedLeave: z.boolean().optional(),
});

const eventExceptionSchema = z.object({
  seriesId: z.string().min(1),
  occurrenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  cancelled: z.boolean().optional(),
  override: z.record(z.unknown()).optional(),
});

const templateBlockSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  categoryId: z.string().min(1),
  localStartTime: z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes: z.number().positive(),
  busy: z.boolean(),
  description: z.string().optional(),
  location: z.string().optional(),
});

const dayTemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  blocks: z.array(templateBlockSchema),
});

const templateAssignmentSchema = z.object({
  id: z.string().min(1),
  templateId: z.string().min(1),
  weekdays: z.array(z.number().int().min(1).max(7)),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  untilDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const templateExceptionSchema = z.object({
  assignmentId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  blockId: z.string().min(1),
  cancelled: z.boolean().optional(),
  override: z.record(z.unknown()).optional(),
});

const noteSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  body: z.string(),
  pinned: z.boolean(),
  tags: z.array(z.string()),
  date: z.string().optional(),
  week: z.string().optional(),
  taskId: z.string().optional(),
  eventId: z.string().optional(),
  updatedAt: z.string(),
});

const goalSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  metric: z.enum(['task_count', 'minutes', 'count', 'manual_percent']),
  target: z.number().positive(),
  categoryId: z.string().optional(),
  taskIds: z.array(z.string()).optional(),
  manualValue: z.number().optional(),
});

const timeLogSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().optional(),
  eventId: z.string().optional(),
  categoryId: z.string().min(1),
  startAt: z.string(),
  endAt: z.string(),
  source: z.enum(['manual', 'timer']),
  note: z.string().optional(),
});

const holidaySchema = z.object({
  id: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  name: z.string().min(1),
  type: z.enum(['observance', 'public_holiday', 'personal_leave', 'confirmed_leave']),
  source: z.string(),
  confirmed: z.boolean(),
  blocksAvailability: z.boolean().optional(),
});

const themeTokensSchema = z.object({
  background: hexSchema,
  surface: hexSchema,
  surfaceMuted: hexSchema,
  sidebar: hexSchema,
  text: hexSchema,
  muted: hexSchema,
  border: hexSchema,
  primary: hexSchema,
  onPrimary: hexSchema,
  focus: hexSchema,
  danger: hexSchema,
  warning: hexSchema,
  success: hexSchema,
  categoryWork: hexSchema,
  categoryStudy: hexSchema,
  categoryHealth: hexSchema,
  categoryPersonal: hexSchema,
  categoryRest: hexSchema,
  categoryOther: hexSchema,
  categoryText: hexSchema,
});

const SAFE_PRESET_BG_IDS = new Set(['aurora-night', 'zen-ripples']);
const SAFE_IDB_SOURCE_RE = /^idb:[A-Za-z0-9_-]{1,120}$/;
const SAFE_THEME_ASSET_RE = /^\/themes\/[A-Za-z0-9._-]{1,120}$/;
const SAFE_RASTER_DATA_URL_RE = /^data:image\/(png|jpeg|webp|avif|gif);base64,[A-Za-z0-9+/=]+$/;
const SAFE_POSTER_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

/**
 * Restricts background sources to local IndexedDB blobs, built-in `/themes/` assets,
 * built-in preset keys, or safe raster data URLs. Blocks external HTTP(S) URLs to prevent
 * IP-tracking or untrusted remote asset loading from imported backup/theme JSON files.
 */
export function isSafeThemeBackgroundSource(
  kind: 'none' | 'image' | 'video' | 'preset',
  source: string,
): boolean {
  if (kind === 'none') return source === '';
  if (kind === 'preset') return SAFE_PRESET_BG_IDS.has(source);
  if (SAFE_IDB_SOURCE_RE.test(source)) return true;
  if (SAFE_THEME_ASSET_RE.test(source)) return true;
  if (kind === 'image' && SAFE_RASTER_DATA_URL_RE.test(source)) return true;
  return false;
}

export function isSafeThemePosterUrl(url: string): boolean {
  return SAFE_THEME_ASSET_RE.test(url) || SAFE_POSTER_DATA_URL_RE.test(url);
}

const themeBackgroundSchema = z
  .object({
    kind: z.enum(['none', 'image', 'video', 'preset']),
    source: z.string(),
    mimeType: z.string().max(100).optional(),
    fileName: z.string().max(255).optional(),
    fileSize: z.number().nonnegative().optional(),
    isAnimated: z.boolean().optional(),
    posterUrl: z
      .string()
      .refine((v) => isSafeThemePosterUrl(v), {
        message: 'posterUrl chỉ chấp nhận ảnh tĩnh nội bộ (/themes/ hoặc data:image/).',
      })
      .optional(),
    alt: z.string().max(300).optional(),
    overlayOpacity: z.number().min(0.2).max(0.95).default(0.7),
    blurPx: z.number().min(0).max(24).default(0),
    surfaceOpacity: z.number().min(0.65).max(1).default(0.92),
    position: z.enum(['center', 'top', 'bottom']).optional(),
  })
  .refine((bg) => isSafeThemeBackgroundSource(bg.kind, bg.source), {
    message: 'Nguồn hình nền không được phép (chỉ chấp nhận idb:, /themes/, mẫu có sẵn hoặc data:image/).',
    path: ['source'],
  });

const timeWindowSchema = z.object({
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
});

const availabilitySchema = z.object({
  weekday: z.number().int().min(1).max(7),
  windows: z.array(timeWindowSchema),
});

const settingsSchema = z
  .object({
    locale: z.literal('vi-VN').optional(),
    timeZone: z.literal('Asia/Ho_Chi_Minh').optional(),
    weekStartsOn: z.literal(1).optional(),
    themeMode: z.enum(['light', 'dark', 'system']).optional(),
    lightThemeId: z.string().min(1).max(100).optional(),
    darkThemeId: z.string().min(1).max(100).optional(),
    displayStartHour: z.number().int().min(0).max(23).optional(),
    displayEndHour: z.number().int().min(1).max(24).optional(),
    showLunarDates: z.boolean().optional(),
    showPublicHolidays: z.boolean().optional(),
    showPersonalLeave: z.boolean().optional(),
    holidaySchedule: z.enum(['nha_nuoc', 'doanh_nghiep_t7cn', 'doanh_nghiep_cn']).optional(),
    defaultTaskPriority: z.enum(['urgent', 'high', 'medium', 'low', 'none']).optional(),
    availability: z.array(availabilitySchema).length(7).optional(),
    backupReminderEnabled: z.boolean().optional(),
    backupReminderIntervalDays: z.number().int().min(1).max(365).optional(),
    lastBackupAt: z.string().max(64).optional(),
    backupReminderSnoozedUntil: z.string().max(64).optional(),
    lastCloudSyncAt: z.string().max(64).optional(),
    pauseThemeAnimation: z.boolean().optional(),
  })
  .strip();

const themeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  mode: z.enum(['light', 'dark']),
  builtin: z.boolean().optional(),
  tokens: themeTokensSchema,
  background: themeBackgroundSchema.optional(),
});

const persistedSchema = z.object({
  schemaVersion: z.literal(1),
  seeded: z.boolean().optional().default(true),
  categories: z.array(categorySchema).min(1),
  projects: z.array(projectSchema).default([]),
  tasks: z.array(taskSchema),
  events: z.array(eventSchema),
  weeklyRules: z.array(weeklyRuleSchema).default([]),
  eventExceptions: z.array(eventExceptionSchema).default([]),
  templates: z.array(dayTemplateSchema).default([]),
  assignments: z.array(templateAssignmentSchema).default([]),
  templateExceptions: z.array(templateExceptionSchema).default([]),
  notes: z.array(noteSchema).default([]),
  goals: z.array(goalSchema).default([]),
  timeLogs: z.array(timeLogSchema).default([]),
  manualHolidays: z.array(holidaySchema).default([]),
  settings: settingsSchema.optional(),
  themes: z.array(themeSchema).optional(),
  holidayCache: z.record(z.unknown()).optional(),
});

export interface BackupSummary {
  events: number;
  tasks: number;
  projects: number;
  notes: number;
  goals: number;
  timeLogs: number;
  rules: number;
  templates: number;
  themes: number;
  manualHolidays: number;
}

export type BackupValidationResult =
  | {
      ok: true;
      data: PersistedAppData;
      summary: BackupSummary;
      counts: BackupSummary;
    }
  | {
      ok: false;
      error: string;
    };

function normalizePersistedData(parsed: z.infer<typeof persistedSchema>): PersistedAppData {
  const categoryIds = new Set(parsed.categories.map((c) => c.id));
  const fallbackCatId = parsed.categories[0]?.id ?? DEFAULT_CATEGORIES[0].id;
  const projectIds = new Set(parsed.projects.map((p) => p.id));

  const ensureCat = (id: string) => (categoryIds.has(id) ? id : fallbackCatId);
  const ensureProject = (id?: string) => (id && projectIds.has(id) ? id : undefined);

  const mergedThemes = [...PRESET_THEMES];
  if (parsed.themes) {
    for (const t of parsed.themes) {
      if (!mergedThemes.some((m) => m.id === t.id)) {
        mergedThemes.push(t);
      }
    }
  }

  const rawSettings = (parsed.settings ?? {}) as Partial<PersistedAppData['settings']>;
  const settings: PersistedAppData['settings'] = {
    ...DEFAULT_SETTINGS,
    ...rawSettings,
    locale: 'vi-VN',
    timeZone: 'Asia/Ho_Chi_Minh',
    weekStartsOn: 1,
    availability:
      Array.isArray(rawSettings.availability) && rawSettings.availability.length === 7
        ? rawSettings.availability
        : DEFAULT_AVAILABILITY,
  };

  return {
    schemaVersion: 1,
    seeded: parsed.seeded ?? true,
    categories: parsed.categories,
    projects: parsed.projects,
    tasks: parsed.tasks.map((t) => ({
      ...t,
      categoryId: ensureCat(t.categoryId),
      projectId: ensureProject(t.projectId),
    })),
    events: parsed.events.map((e) => ({ ...e, categoryId: ensureCat(e.categoryId) })),
    weeklyRules: parsed.weeklyRules.map((r) => ({ ...r, categoryId: ensureCat(r.categoryId) })),
    eventExceptions: parsed.eventExceptions as PersistedAppData['eventExceptions'],
    templates: parsed.templates.map((tpl) => ({
      ...tpl,
      blocks: tpl.blocks.map((b) => ({ ...b, categoryId: ensureCat(b.categoryId) })),
    })),
    assignments: parsed.assignments,
    templateExceptions: parsed.templateExceptions as PersistedAppData['templateExceptions'],
    notes: parsed.notes,
    goals: parsed.goals,
    timeLogs: parsed.timeLogs.map((l) => ({ ...l, categoryId: ensureCat(l.categoryId) })),
    manualHolidays: parsed.manualHolidays,
    settings,
    themes: mergedThemes,
    holidayCache: (parsed.holidayCache as PersistedAppData['holidayCache']) ?? {},
  };
}

export function validateBackupJson(rawText: string): BackupValidationResult {
  if (rawText.length > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'Tệp sao lưu vượt quá giới hạn 5MB.' };
  }
  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Tệp JSON không hợp lệ (lỗi cú pháp).' };
  }

  if (typeof json !== 'object' || json === null) {
    return { ok: false, error: 'Cấu trúc tệp sao lưu không hợp lệ.' };
  }

  const version = (json as Record<string, unknown>).schemaVersion;
  if (version !== 1) {
    return {
      ok: false,
      error: `Phiên bản schema không được hỗ trợ (${String(version)}). Chỉ hỗ trợ schemaVersion: 1.`,
    };
  }

  const result = persistedSchema.safeParse(json);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    return {
      ok: false,
      error: `Dữ liệu sao lưu không đúng định dạng tại "${firstIssue.path.join('.')}": ${firstIssue.message}`,
    };
  }

  const data = normalizePersistedData(result.data);
  const summary: BackupSummary = {
    events: data.events.length,
    tasks: data.tasks.length,
    projects: data.projects.length,
    notes: data.notes.length,
    goals: data.goals.length,
    timeLogs: data.timeLogs.length,
    rules: data.weeklyRules.length,
    templates: data.templates.length,
    themes: data.themes.filter((t) => !t.builtin).length,
    manualHolidays: data.manualHolidays.length,
  };
  return {
    ok: true,
    data,
    summary,
    counts: summary,
  };
}

export function loadPersistedState(now: Date = new Date()): {
  data: PersistedAppData;
  corruptedRecovered: boolean;
} {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { data: createDemoSeedData(now), corruptedRecovered: false };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createDemoSeedData(now);
      savePersistedState(seeded);
      return { data: seeded, corruptedRecovered: false };
    }
    const validation = validateBackupJson(raw);
    if (validation.ok && validation.data) {
      return { data: validation.data, corruptedRecovered: false };
    }
    // Corrupt data: keep a backup copy under a separate key and recover cleanly
    window.localStorage.setItem(`${STORAGE_KEY}:corrupt_backup`, raw);
    const empty = createEmptyAppData(true);
    savePersistedState(empty);
    return { data: empty, corruptedRecovered: true };
  } catch {
    return { data: createDemoSeedData(now), corruptedRecovered: true };
  }
}

export function savePersistedState(data: PersistedAppData): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Storage quota exceeded or restricted mode; keep runtime state intact
  }
}

export function exportAppDataJson(data: PersistedAppData): string {
  return JSON.stringify(data, null, 2);
}

export const exportBackupJson = exportAppDataJson;

export interface BackupImportPreview {
  data: PersistedAppData;
  counts: BackupSummary;
}

export function parseAndValidateBackupJson(
  rawText: string,
): { ok: true; preview: BackupImportPreview } | { ok: false; error: string } {
  const res = validateBackupJson(rawText);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  return { ok: true, preview: { data: res.data, counts: res.counts } };
}

export function createDefaultTimerState(defaultCategoryId = 'work'): FocusTimerState {
  return {
    status: 'idle',
    mode: 'pomodoro',
    phase: 'focus',
    taskId: undefined,
    categoryId: defaultCategoryId,
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    cyclesBeforeLongBreak: 4,
    completedFocusCycles: 0,
    accumulatedSeconds: 0,
    startedAtMs: undefined,
    sessionStartIso: undefined,
    soundEnabled: true,
    ringtonePreset: 'chime',
    ringtoneDurationSec: 4,
    desktopNotificationEnabled: false,
  };
}

export function loadTimerState(defaultCategoryId = 'work'): FocusTimerState {
  const fallback = createDefaultTimerState(defaultCategoryId);
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<FocusTimerState>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !['idle', 'running', 'paused'].includes(String(parsed.status)) ||
      !['stopwatch', 'pomodoro'].includes(String(parsed.mode)) ||
      !['focus', 'short_break', 'long_break'].includes(String(parsed.phase))
    ) {
      return fallback;
    }
    const validPresets = ['chime', 'bell', 'digital', 'calm', 'custom'];
    const rawDur = Number(parsed.ringtoneDurationSec);
    return {
      ...fallback,
      ...parsed,
      focusMinutes: Math.max(1, Number(parsed.focusMinutes) || 25),
      shortBreakMinutes: Math.max(1, Number(parsed.shortBreakMinutes) || 5),
      longBreakMinutes: Math.max(1, Number(parsed.longBreakMinutes) || 15),
      cyclesBeforeLongBreak: Math.max(1, Number(parsed.cyclesBeforeLongBreak) || 4),
      completedFocusCycles: Math.max(0, Number(parsed.completedFocusCycles) || 0),
      accumulatedSeconds: Math.max(0, Number(parsed.accumulatedSeconds) || 0),
      ringtonePreset: validPresets.includes(String(parsed.ringtonePreset))
        ? (parsed.ringtonePreset as FocusTimerState['ringtonePreset'])
        : 'chime',
      ringtoneDurationSec: Number.isFinite(rawDur)
        ? Math.min(10, Math.max(1, Math.round(rawDur)))
        : 4,
      desktopNotificationEnabled: Boolean(parsed.desktopNotificationEnabled),
    };
  } catch {
    return fallback;
  }
}

export function saveTimerState(timer: FocusTimerState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(timer));
  } catch {
    // Ignore storage errors
  }
}

export interface CustomRingtoneData {
  name: string;
  dataUrl: string;
}

export function loadCustomRingtone(): CustomRingtoneData | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(CUSTOM_RINGTONE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CustomRingtoneData>;
    if (
      parsed &&
      typeof parsed.name === 'string' &&
      typeof parsed.dataUrl === 'string' &&
      parsed.dataUrl.startsWith('data:audio/')
    ) {
      return { name: parsed.name, dataUrl: parsed.dataUrl };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCustomRingtone(data: CustomRingtoneData): { ok: boolean; error?: string } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ok: false, error: 'Trình duyệt không hỗ trợ lưu trữ cục bộ.' };
  }
  if (!data.dataUrl.startsWith('data:audio/')) {
    return { ok: false, error: 'Tệp không phải định dạng âm thanh hợp lệ.' };
  }
  // Base64 overhead ~4/3; check approximate size
  if (data.dataUrl.length > MAX_CUSTOM_RINGTONE_BYTES * 1.45) {
    return { ok: false, error: 'Tệp âm thanh vượt quá giới hạn 2MB.' };
  }
  try {
    window.localStorage.setItem(CUSTOM_RINGTONE_KEY, JSON.stringify(data));
    return { ok: true };
  } catch {
    return { ok: false, error: 'Bộ nhớ trình duyệt không đủ để lưu tệp âm thanh này.' };
  }
}

export function clearCustomRingtone(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(CUSTOM_RINGTONE_KEY);
  } catch {
    // Ignore
  }
}
