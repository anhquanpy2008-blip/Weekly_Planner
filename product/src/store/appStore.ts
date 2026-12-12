import { create } from 'zustand';
import type {
  AppSettings,
  CalendarEvent,
  Category,
  DayTemplate,
  EventException,
  FocusTimerMode,
  FocusTimerPhase,
  FocusTimerState,
  Goal,
  Holiday,
  Note,
  PersistedAppData,
  Project,
  Task,
  TaskStatus,
  TemplateAssignment,
  TemplateException,
  Theme,
  ThemeMode,
  TimeLog,
  WeeklyRule,
} from '@/domain/types';
import {
  generateId,
  getMondayOfWeek,
  getVietnamNow,
  MS_PER_MINUTE,
  msToVietnamIso,
} from '@/domain/dateUtils';
import {
  getTimerElapsedSeconds,
  getTimerPhaseDurationSeconds,
} from '@/domain/timerUtils';
import type { CopyPlanResult } from '@/domain/copy';
import type { SmartImportCommitPayload } from '@/features/smart-input/services/importService';
import { createDemoSeedData, createEmptyAppData } from '@/store/seed';
import {
  loadPersistedState,
  loadTimerState,
  savePersistedState,
  saveTimerState,
} from '@/store/persistence';
import { fetchVietnamHolidays, isHolidayCacheFresh } from '@/api/holidaysApi';
import { isBuiltinTheme } from '@/styles/tokens';
import { deleteThemeMediaBlob } from '@/store/themeMediaStore';

interface UndoEntry {
  label: string;
  snapshot: PersistedAppData;
}

export interface ToastInfo {
  id: string;
  message: string;
  canUndo?: boolean;
  type?: 'info' | 'success' | 'warning' | 'error';
}

export interface AppState extends PersistedAppData {
  // Ephemeral UI state (not persisted)
  selectedWeek: string;
  corruptedRecovered: boolean;
  undoStack: UndoEntry[];
  toast: ToastInfo | null;
  holidayLoadingYears: Record<number, boolean>;
  quickAddModalOpen: boolean;
  smartInputOpen: boolean;
  smartInputInitialText: string;
  timer: FocusTimerState;
  timerWidgetOpen: boolean;
  timerExpanded: boolean;
  /** Ephemeral draft theme being edited in Theme Studio (not persisted) */
  previewTheme: Theme | null;

  // Navigation / UI helpers
  setPreviewTheme: (theme: Theme | null) => void;
  setSelectedWeek: (weekMonday: string) => void;
  setQuickAddModalOpen: (open: boolean) => void;
  openSmartInput: (initialText?: string) => void;
  closeSmartInput: () => void;
  applySmartImportBatch: (payload: SmartImportCommitPayload, label: string) => void;
  showToast: (message: string, options?: { canUndo?: boolean; type?: ToastInfo['type'] }) => void;
  dismissToast: () => void;
  undo: () => void;

  // Focus Timer / Pomodoro
  setTimerWidgetOpen: (open: boolean) => void;
  setTimerExpanded: (expanded: boolean) => void;
  startTimerForTask: (taskId: string, mode?: FocusTimerMode) => void;
  startFreeTimer: (mode?: FocusTimerMode, categoryId?: string) => void;
  pauseTimer: () => void;
  resumeTimer: () => void;
  stopAndSaveTimer: (options?: { minSeconds?: number; note?: string }) => TimeLog | null;
  completePomodoroPhase: () => { savedLog: TimeLog | null; nextPhase: FocusTimerPhase };
  skipTimerPhase: () => void;
  resetTimer: () => void;
  updateTimerConfig: (patch: Partial<FocusTimerState>) => void;

  // Projects
  addProject: (project: Omit<Project, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Project;
  updateProject: (id: string, patch: Partial<Project>) => void;
  deleteProject: (id: string) => void;

  // Events
  addEvent: (ev: Omit<CalendarEvent, 'id'> & { id?: string }) => CalendarEvent;
  updateEvent: (id: string, patch: Partial<CalendarEvent>) => void;
  deleteEvent: (id: string) => void;
  duplicateEvent: (id: string) => CalendarEvent | null;

  // Weekly Recurrence Rules & Exceptions
  addWeeklyRule: (rule: Omit<WeeklyRule, 'id'> & { id?: string }) => WeeklyRule;
  updateWeeklyRule: (id: string, patch: Partial<WeeklyRule>) => void;
  deleteWeeklyRule: (id: string) => void;
  upsertEventException: (exc: EventException) => void;

  // Day Templates & Linked Assignments
  addTemplate: (tpl: DayTemplate) => void;
  updateTemplate: (id: string, patch: Partial<DayTemplate>) => void;
  deleteTemplate: (id: string) => void;
  addAssignment: (assignment: Omit<TemplateAssignment, 'id'> & { id?: string }) => TemplateAssignment;
  deleteAssignment: (id: string) => void;
  upsertTemplateException: (exc: TemplateException) => void;
  unlinkTemplateDate: (assignmentId: string, date: string, materializedEventsOnDate: CalendarEvent[]) => void;

  // Copy commit
  applyCopyPlan: (plan: CopyPlanResult, label: string) => void;

  // Tasks
  addTask: (task: Omit<Task, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Task;
  updateTask: (id: string, patch: Partial<Task>) => void;
  deleteTask: (id: string, deleteLinkedEvents: boolean) => void;
  setTaskStatus: (id: string, status: TaskStatus) => void;
  toggleSubtask: (taskId: string, subtaskId: string) => void;
  addSubtask: (taskId: string, title: string) => void;
  deleteSubtask: (taskId: string, subtaskId: string) => void;

  // Notes
  addNote: (note: Omit<Note, 'id' | 'updatedAt'> & { id?: string }) => Note;
  updateNote: (id: string, patch: Partial<Note>) => void;
  deleteNote: (id: string) => void;
  togglePinNote: (id: string) => void;

  // Goals
  addGoal: (goal: Omit<Goal, 'id'> & { id?: string }) => Goal;
  updateGoal: (id: string, patch: Partial<Goal>) => void;
  deleteGoal: (id: string) => void;
  incrementGoalCount: (id: string, delta: number) => void;

  // TimeLogs
  addTimeLog: (log: Omit<TimeLog, 'id'> & { id?: string }) => TimeLog;
  updateTimeLog: (id: string, patch: Partial<TimeLog>) => void;
  deleteTimeLog: (id: string) => void;

  // Holidays
  loadHolidaysForYear: (year: number, forceRefresh?: boolean) => Promise<void>;
  addManualHoliday: (holiday: Omit<Holiday, 'id'> & { id?: string }) => Holiday;
  updateManualHoliday: (id: string, patch: Partial<Holiday>) => void;
  deleteManualHoliday: (id: string) => void;

  // Categories
  addCategory: (cat: Omit<Category, 'id'> & { id?: string }) => Category;
  updateCategory: (id: string, patch: Partial<Category>) => void;
  deleteCategory: (id: string) => void;

  // Themes & Settings
  setThemeMode: (mode: ThemeMode) => void;
  setActiveThemeId: (mode: 'light' | 'dark', themeId: string) => void;
  saveTheme: (theme: Theme) => void;
  deleteTheme: (themeId: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;

  // Backup / Reset
  restoreBackup: (data: PersistedAppData) => void;
  resetToDemo: () => void;
  clearAllData: () => void;
  markBackupCompleted: (source?: 'json' | 'cloud') => void;
  snoozeBackupReminder: (hours?: number) => void;
}

function extractPersisted(state: AppState): PersistedAppData {
  return {
    schemaVersion: 1,
    seeded: state.seeded,
    categories: state.categories,
    projects: state.projects,
    tasks: state.tasks,
    events: state.events,
    weeklyRules: state.weeklyRules,
    eventExceptions: state.eventExceptions,
    templates: state.templates,
    assignments: state.assignments,
    templateExceptions: state.templateExceptions,
    notes: state.notes,
    goals: state.goals,
    timeLogs: state.timeLogs,
    manualHolidays: state.manualHolidays,
    settings: state.settings,
    themes: state.themes,
    holidayCache: state.holidayCache,
  };
}

const initialLoad = loadPersistedState();
const initialWeek = getMondayOfWeek(getVietnamNow().dateStr);
const initialTimer = loadTimerState(initialLoad.data.categories[0]?.id ?? 'work');

export const useAppStore = create<AppState>((set, get) => {
  const setTimerState = (updater: (prev: FocusTimerState) => FocusTimerState) => {
    set((state) => {
      const next = updater(state.timer);
      saveTimerState(next);
      return { timer: next };
    });
  };
  const commit = (
    updater: (prev: PersistedAppData) => Partial<PersistedAppData>,
    undoLabel?: string,
  ) => {
    set((state) => {
      const prevPersisted = extractPersisted(state);
      const patch = updater(prevPersisted);
      const nextPersisted: PersistedAppData = { ...prevPersisted, ...patch };
      savePersistedState(nextPersisted);

      const nextUndo = undoLabel
        ? [...state.undoStack.slice(-9), { label: undoLabel, snapshot: prevPersisted }]
        : state.undoStack;

      return {
        ...patch,
        undoStack: nextUndo,
      };
    });
  };

  return {
    ...initialLoad.data,
    selectedWeek: initialWeek,
    corruptedRecovered: initialLoad.corruptedRecovered,
    undoStack: [],
    toast: initialLoad.corruptedRecovered
      ? {
          id: generateId('toast'),
          message: 'Dữ liệu cũ bị lỗi định dạng và đã được khôi phục an toàn.',
          type: 'warning',
        }
      : null,
    holidayLoadingYears: {},
    quickAddModalOpen: false,
    smartInputOpen: false,
    smartInputInitialText: '',
    timer: initialTimer,
    timerWidgetOpen: initialTimer.status !== 'idle',
    timerExpanded: false,
    previewTheme: null,

    setPreviewTheme: (theme) => set({ previewTheme: theme }),
    setSelectedWeek: (weekMonday) => set({ selectedWeek: getMondayOfWeek(weekMonday) }),
    setQuickAddModalOpen: (open) => set({ quickAddModalOpen: open }),
    setTimerWidgetOpen: (open) => set({ timerWidgetOpen: open }),
    setTimerExpanded: (expanded) => set({ timerExpanded: expanded }),

    // --- FOCUS TIMER / POMODORO ---
    startTimerForTask: (taskId, mode) => {
      const state = get();
      const task = state.tasks.find((t) => t.id === taskId);
      if (!task) return;

      // If same task is paused, just resume
      if (state.timer.taskId === taskId && state.timer.status === 'paused') {
        if (mode && mode !== state.timer.mode) {
          setTimerState((prev) => ({ ...prev, mode }));
        }
        get().resumeTimer();
        set({ timerWidgetOpen: true });
        return;
      }

      // If another focus session was active with >= 60s, save it before switching
      if (
        state.timer.status !== 'idle' &&
        state.timer.phase === 'focus' &&
        getTimerElapsedSeconds(state.timer) >= 60
      ) {
        get().stopAndSaveTimer({ minSeconds: 60 });
      }

      if (task.status === 'todo') {
        get().setTaskStatus(task.id, 'in_progress');
      }

      const nowMs = Date.now();
      const nowIso = msToVietnamIso(nowMs);
      setTimerState((prev) => ({
        ...prev,
        status: 'running',
        mode: mode ?? prev.mode,
        phase: 'focus',
        taskId: task.id,
        categoryId: task.categoryId,
        accumulatedSeconds: 0,
        startedAtMs: nowMs,
        sessionStartIso: nowIso,
      }));
      set({ timerWidgetOpen: true });
    },

    startFreeTimer: (mode, categoryId) => {
      const state = get();
      const nowMs = Date.now();
      const nowIso = msToVietnamIso(nowMs);
      setTimerState((prev) => ({
        ...prev,
        status: 'running',
        mode: mode ?? prev.mode,
        phase: prev.mode === 'pomodoro' ? prev.phase : 'focus',
        categoryId: categoryId ?? prev.categoryId ?? state.categories[0]?.id ?? 'work',
        accumulatedSeconds: prev.status === 'paused' ? prev.accumulatedSeconds : 0,
        startedAtMs: nowMs,
        sessionStartIso: prev.sessionStartIso ?? nowIso,
      }));
      set({ timerWidgetOpen: true });
    },

    pauseTimer: () => {
      const nowMs = Date.now();
      setTimerState((prev) => {
        if (prev.status !== 'running') return prev;
        return {
          ...prev,
          status: 'paused',
          accumulatedSeconds: getTimerElapsedSeconds(prev, nowMs),
          startedAtMs: undefined,
        };
      });
    },

    resumeTimer: () => {
      const nowMs = Date.now();
      const nowIso = msToVietnamIso(nowMs);
      setTimerState((prev) => {
        if (prev.status === 'running') return prev;
        return {
          ...prev,
          status: 'running',
          startedAtMs: nowMs,
          sessionStartIso: prev.sessionStartIso ?? nowIso,
        };
      });
      set({ timerWidgetOpen: true });
    },

    stopAndSaveTimer: (options) => {
      const state = get();
      const timer = state.timer;
      const nowMs = Date.now();
      const elapsedSec = getTimerElapsedSeconds(timer, nowMs);
      const minSec = options?.minSeconds ?? 1;

      let createdLog: TimeLog | null = null;
      if (timer.phase === 'focus' && elapsedSec >= minSec) {
        const durationMin = Math.max(1, Math.round(elapsedSec / 60));
        const endIso = msToVietnamIso(nowMs);
        const startIso = msToVietnamIso(nowMs - durationMin * MS_PER_MINUTE);
        const task = timer.taskId ? state.tasks.find((t) => t.id === timer.taskId) : undefined;
        const noteText =
          options?.note ??
          (timer.mode === 'pomodoro'
            ? `Tập trung (${durationMin} phút)${task ? ` · ${task.title}` : ''}`
            : `Bấm giờ (${durationMin} phút)${task ? ` · ${task.title}` : ''}`);
        createdLog = get().addTimeLog({
          taskId: task?.id,
          categoryId: task?.categoryId ?? timer.categoryId ?? state.categories[0]?.id ?? 'work',
          startAt: startIso,
          endAt: endIso,
          source: 'timer',
          note: noteText,
        });
      }

      setTimerState((prev) => ({
        ...prev,
        status: 'idle',
        phase: 'focus',
        accumulatedSeconds: 0,
        startedAtMs: undefined,
        sessionStartIso: undefined,
      }));
      return createdLog;
    },

    completePomodoroPhase: () => {
      const state = get();
      const timer = state.timer;
      const nowMs = Date.now();
      let savedLog: TimeLog | null = null;
      let nextPhase: FocusTimerPhase = 'focus';
      let nextCompletedCycles = timer.completedFocusCycles;

      if (timer.phase === 'focus') {
        const elapsedSec = Math.max(
          getTimerElapsedSeconds(timer, nowMs),
          getTimerPhaseDurationSeconds(timer),
        );
        const durationMin = Math.max(1, Math.round(elapsedSec / 60));
        const endIso = msToVietnamIso(nowMs);
        const startIso = msToVietnamIso(nowMs - durationMin * MS_PER_MINUTE);
        const task = timer.taskId ? state.tasks.find((t) => t.id === timer.taskId) : undefined;
        savedLog = get().addTimeLog({
          taskId: task?.id,
          categoryId: task?.categoryId ?? timer.categoryId ?? state.categories[0]?.id ?? 'work',
          startAt: startIso,
          endAt: endIso,
          source: 'timer',
          note: `Tập trung ${timer.focusMinutes}p${task ? ` · ${task.title}` : ''}`,
        });
        nextCompletedCycles += 1;
        nextPhase =
          nextCompletedCycles % timer.cyclesBeforeLongBreak === 0
            ? 'long_break'
            : 'short_break';
      } else {
        nextPhase = 'focus';
      }

      setTimerState((prev) => ({
        ...prev,
        status: 'idle',
        phase: nextPhase,
        completedFocusCycles: nextCompletedCycles,
        accumulatedSeconds: 0,
        startedAtMs: undefined,
        sessionStartIso: undefined,
      }));
      return { savedLog, nextPhase };
    },

    skipTimerPhase: () => {
      setTimerState((prev) => {
        const nextPhase: FocusTimerPhase =
          prev.phase === 'focus' ? 'short_break' : 'focus';
        return {
          ...prev,
          status: 'idle',
          phase: nextPhase,
          accumulatedSeconds: 0,
          startedAtMs: undefined,
          sessionStartIso: undefined,
        };
      });
    },

    resetTimer: () => {
      setTimerState((prev) => ({
        ...prev,
        status: 'idle',
        accumulatedSeconds: 0,
        startedAtMs: undefined,
        sessionStartIso: undefined,
      }));
    },

    updateTimerConfig: (patch) => {
      setTimerState((prev) => ({
        ...prev,
        ...patch,
      }));
    },

    // --- PROJECTS ---
    addProject: (project) => {
      const nowIso = getVietnamNow().iso;
      const created: Project = {
        ...project,
        id: project.id ?? generateId('proj'),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      commit((s) => ({ projects: [...s.projects, created] }), `Tạo dự án "${created.name}"`);
      return created;
    },
    updateProject: (id, patch) => {
      const nowIso = getVietnamNow().iso;
      commit(
        (s) => ({
          projects: s.projects.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: nowIso } : p)),
        }),
        'Cập nhật dự án',
      );
    },
    deleteProject: (id) => {
      const target = get().projects.find((p) => p.id === id);
      commit(
        (s) => ({
          projects: s.projects.filter((p) => p.id !== id),
          tasks: s.tasks.map((t) => (t.projectId === id ? { ...t, projectId: undefined } : t)),
        }),
        target ? `Xóa dự án "${target.name}"` : 'Xóa dự án',
      );
    },
    openSmartInput: (initialText = '') =>
      set({ smartInputOpen: true, smartInputInitialText: initialText }),
    closeSmartInput: () => set({ smartInputOpen: false, smartInputInitialText: '' }),
    applySmartImportBatch: (payload, label) => {
      commit((s) => {
        const delSet = new Set(payload.deleteEventIds);
        const nextEvents = [
          ...s.events.filter((e) => !delSet.has(e.id)),
          ...payload.newEvents,
        ];
        const nextEvExc = [...s.eventExceptions];
        for (const exc of payload.newEventExceptions) {
          const idx = nextEvExc.findIndex(
            (e) => e.seriesId === exc.seriesId && e.occurrenceDate === exc.occurrenceDate,
          );
          if (idx >= 0) nextEvExc[idx] = { ...nextEvExc[idx], ...exc };
          else nextEvExc.push(exc);
        }
        const nextTplExc = [...s.templateExceptions];
        for (const exc of payload.newTemplateExceptions) {
          const idx = nextTplExc.findIndex(
            (e) =>
              e.assignmentId === exc.assignmentId &&
              e.date === exc.date &&
              e.blockId === exc.blockId,
          );
          if (idx >= 0) nextTplExc[idx] = { ...nextTplExc[idx], ...exc };
          else nextTplExc.push(exc);
        }
        return {
          events: nextEvents,
          weeklyRules: [...s.weeklyRules, ...payload.newRules],
          tasks: [...payload.newTasks, ...s.tasks],
          notes: [...payload.newNotes, ...s.notes],
          eventExceptions: nextEvExc,
          templateExceptions: nextTplExc,
        };
      }, label);
    },
    showToast: (message, options) =>
      set({
        toast: {
          id: generateId('toast'),
          message,
          canUndo: options?.canUndo,
          type: options?.type ?? 'info',
        },
      }),
    dismissToast: () => set({ toast: null }),

    undo: () => {
      const stack = get().undoStack;
      if (stack.length === 0) return;
      const last = stack[stack.length - 1];
      savePersistedState(last.snapshot);
      set({
        ...last.snapshot,
        undoStack: stack.slice(0, -1),
        toast: {
          id: generateId('toast'),
          message: `Đã hoàn tác: ${last.label}`,
          type: 'info',
        },
      });
    },

    // --- EVENTS ---
    addEvent: (ev) => {
      const created: CalendarEvent = { ...ev, id: ev.id ?? generateId('ev') };
      commit((s) => ({ events: [...s.events, created] }), `Thêm lịch "${created.title}"`);
      return created;
    },
    updateEvent: (id, patch) => {
      commit(
        (s) => ({
          events: s.events.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        }),
        'Cập nhật sự kiện',
      );
    },
    deleteEvent: (id) => {
      const target = get().events.find((e) => e.id === id);
      commit(
        (s) => ({ events: s.events.filter((e) => e.id !== id) }),
        target ? `Xóa lịch "${target.title}"` : 'Xóa sự kiện',
      );
    },
    duplicateEvent: (id) => {
      const orig = get().events.find((e) => e.id === id);
      if (!orig) return null;
      const copy: CalendarEvent = {
        ...orig,
        id: generateId('ev'),
        seriesId: undefined,
        templateId: undefined,
      };
      commit((s) => ({ events: [...s.events, copy] }), `Nhân bản "${orig.title}"`);
      return copy;
    },

    // --- WEEKLY RULES ---
    addWeeklyRule: (rule) => {
      const created: WeeklyRule = { ...rule, id: rule.id ?? generateId('rule') };
      commit((s) => ({ weeklyRules: [...s.weeklyRules, created] }), `Tạo lịch lặp "${created.title}"`);
      return created;
    },
    updateWeeklyRule: (id, patch) => {
      commit(
        (s) => ({
          weeklyRules: s.weeklyRules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
        }),
        'Cập nhật chuỗi lịch lặp',
      );
    },
    deleteWeeklyRule: (id) => {
      commit(
        (s) => ({
          weeklyRules: s.weeklyRules.filter((r) => r.id !== id),
          eventExceptions: s.eventExceptions.filter((ex) => ex.seriesId !== id),
        }),
        'Xóa chuỗi lịch lặp',
      );
    },
    upsertEventException: (exc) => {
      commit((s) => {
        const idx = s.eventExceptions.findIndex(
          (e) => e.seriesId === exc.seriesId && e.occurrenceDate === exc.occurrenceDate,
        );
        const next = [...s.eventExceptions];
        if (idx >= 0) {
          next[idx] = { ...next[idx], ...exc, override: { ...next[idx].override, ...exc.override } };
        } else {
          next.push(exc);
        }
        return { eventExceptions: next };
      }, 'Cập nhật buổi lặp');
    },

    // --- TEMPLATES ---
    addTemplate: (tpl) => {
      commit((s) => ({ templates: [...s.templates, tpl] }), `Tạo mẫu ngày "${tpl.name}"`);
    },
    updateTemplate: (id, patch) => {
      commit(
        (s) => ({
          templates: s.templates.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        }),
        'Cập nhật mẫu lịch',
      );
    },
    deleteTemplate: (id) => {
      commit(
        (s) => {
          const removedAssignIds = new Set(
            s.assignments.filter((a) => a.templateId === id).map((a) => a.id),
          );
          return {
            templates: s.templates.filter((t) => t.id !== id),
            assignments: s.assignments.filter((a) => a.templateId !== id),
            templateExceptions: s.templateExceptions.filter(
              (ex) => !removedAssignIds.has(ex.assignmentId),
            ),
          };
        },
        'Xóa mẫu lịch',
      );
    },
    addAssignment: (assignment) => {
      const created: TemplateAssignment = {
        ...assignment,
        id: assignment.id ?? generateId('asgn'),
      };
      commit((s) => ({ assignments: [...s.assignments, created] }), 'Liên kết mẫu lịch');
      return created;
    },
    deleteAssignment: (id) => {
      commit(
        (s) => ({
          assignments: s.assignments.filter((a) => a.id !== id),
          templateExceptions: s.templateExceptions.filter((ex) => ex.assignmentId !== id),
        }),
        'Hủy liên kết mẫu lịch',
      );
    },
    upsertTemplateException: (exc) => {
      commit((s) => {
        const idx = s.templateExceptions.findIndex(
          (e) =>
            e.assignmentId === exc.assignmentId &&
            e.date === exc.date &&
            e.blockId === exc.blockId,
        );
        const next = [...s.templateExceptions];
        if (idx >= 0) {
          next[idx] = { ...next[idx], ...exc, override: { ...next[idx].override, ...exc.override } };
        } else {
          next.push(exc);
        }
        return { templateExceptions: next };
      }, 'Chỉnh sửa buổi từ mẫu');
    },
    unlinkTemplateDate: (assignmentId, date, materializedEventsOnDate) => {
      commit((s) => {
        const assignment = s.assignments.find((a) => a.id === assignmentId);
        const tpl = assignment ? s.templates.find((t) => t.id === assignment.templateId) : null;
        const newExceptions: TemplateException[] = tpl
          ? tpl.blocks.map((b) => ({
              assignmentId,
              date,
              blockId: b.id,
              cancelled: true,
            }))
          : [];
        const independentEvents: CalendarEvent[] = materializedEventsOnDate.map((ev) => ({
          ...ev,
          id: generateId('ev'),
          templateId: undefined,
          seriesId: undefined,
        }));
        const filteredEx = s.templateExceptions.filter(
          (ex) => !(ex.assignmentId === assignmentId && ex.date === date),
        );
        return {
          templateExceptions: [...filteredEx, ...newExceptions],
          events: [...s.events, ...independentEvents],
        };
      }, 'Tách ngày khỏi mẫu lịch');
    },

    // --- COPY COMMIT ---
    applyCopyPlan: (plan, label) => {
      commit((s) => {
        const delSet = new Set(plan.deleteEventIds);
        const nextEvents = [
          ...s.events.filter((e) => !delSet.has(e.id)),
          ...plan.newEvents,
        ];
        const nextEvExc = [...s.eventExceptions];
        for (const exc of plan.newEventExceptions) {
          const idx = nextEvExc.findIndex(
            (e) => e.seriesId === exc.seriesId && e.occurrenceDate === exc.occurrenceDate,
          );
          if (idx >= 0) nextEvExc[idx] = { ...nextEvExc[idx], ...exc };
          else nextEvExc.push(exc);
        }
        const nextTplExc = [...s.templateExceptions];
        for (const exc of plan.newTemplateExceptions) {
          const idx = nextTplExc.findIndex(
            (e) =>
              e.assignmentId === exc.assignmentId &&
              e.date === exc.date &&
              e.blockId === exc.blockId,
          );
          if (idx >= 0) nextTplExc[idx] = { ...nextTplExc[idx], ...exc };
          else nextTplExc.push(exc);
        }
        return {
          events: nextEvents,
          eventExceptions: nextEvExc,
          templateExceptions: nextTplExc,
        };
      }, label);
    },

    // --- TASKS ---
    addTask: (task) => {
      const nowIso = getVietnamNow().iso;
      const created: Task = {
        ...task,
        id: task.id ?? generateId('task'),
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: task.status === 'done' ? nowIso : undefined,
      };
      commit((s) => ({ tasks: [created, ...s.tasks] }), `Thêm công việc "${created.title}"`);
      return created;
    },
    updateTask: (id, patch) => {
      const nowIso = getVietnamNow().iso;
      commit((s) => ({
        tasks: s.tasks.map((t) => {
          if (t.id !== id) return t;
          const nextStatus = patch.status ?? t.status;
          let completedAt = t.completedAt;
          if (nextStatus === 'done' && t.status !== 'done') {
            completedAt = nowIso;
          } else if (nextStatus !== 'done') {
            completedAt = undefined;
          }
          return { ...t, ...patch, updatedAt: nowIso, completedAt };
        }),
      }), 'Cập nhật công việc');
    },
    deleteTask: (id, deleteLinkedEvents) => {
      const target = get().tasks.find((t) => t.id === id);
      commit(
        (s) => ({
          tasks: s.tasks.filter((t) => t.id !== id),
          events: deleteLinkedEvents
            ? s.events.filter((e) => e.taskId !== id)
            : s.events.map((e) => (e.taskId === id ? { ...e, taskId: undefined } : e)),
          goals: s.goals.map((g) =>
            g.taskIds ? { ...g, taskIds: g.taskIds.filter((tid) => tid !== id) } : g,
          ),
        }),
        target ? `Xóa công việc "${target.title}"` : 'Xóa công việc',
      );
    },
    setTaskStatus: (id, status) => {
      get().updateTask(id, { status });
    },
    toggleSubtask: (taskId, subtaskId) => {
      const nowIso = getVietnamNow().iso;
      commit((s) => ({
        tasks: s.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                updatedAt: nowIso,
                subtasks: t.subtasks.map((st) =>
                  st.id === subtaskId ? { ...st, done: !st.done } : st,
                ),
              }
            : t,
        ),
      }));
    },
    addSubtask: (taskId, title) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const nowIso = getVietnamNow().iso;
      commit((s) => ({
        tasks: s.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                updatedAt: nowIso,
                subtasks: [...t.subtasks, { id: generateId('st'), title: trimmed, done: false }],
              }
            : t,
        ),
      }));
    },
    deleteSubtask: (taskId, subtaskId) => {
      const nowIso = getVietnamNow().iso;
      commit((s) => ({
        tasks: s.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                updatedAt: nowIso,
                subtasks: t.subtasks.filter((st) => st.id !== subtaskId),
              }
            : t,
        ),
      }));
    },

    // --- NOTES ---
    addNote: (note) => {
      const nowIso = getVietnamNow().iso;
      const created: Note = {
        ...note,
        id: note.id ?? generateId('note'),
        updatedAt: nowIso,
      };
      commit((s) => ({ notes: [created, ...s.notes] }), 'Tạo ghi chú');
      return created;
    },
    updateNote: (id, patch) => {
      const nowIso = getVietnamNow().iso;
      commit((s) => ({
        notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: nowIso } : n)),
      }));
    },
    deleteNote: (id) => {
      commit((s) => ({ notes: s.notes.filter((n) => n.id !== id) }), 'Xóa ghi chú');
    },
    togglePinNote: (id) => {
      commit((s) => ({
        notes: s.notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)),
      }));
    },

    // --- GOALS ---
    addGoal: (goal) => {
      const created: Goal = { ...goal, id: goal.id ?? generateId('goal') };
      commit((s) => ({ goals: [...s.goals, created] }), `Thêm mục tiêu "${created.title}"`);
      return created;
    },
    updateGoal: (id, patch) => {
      commit(
        (s) => ({ goals: s.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }),
        'Cập nhật mục tiêu',
      );
    },
    deleteGoal: (id) => {
      commit((s) => ({ goals: s.goals.filter((g) => g.id !== id) }), 'Xóa mục tiêu');
    },
    incrementGoalCount: (id, delta) => {
      commit((s) => ({
        goals: s.goals.map((g) =>
          g.id === id ? { ...g, manualValue: Math.max(0, (g.manualValue ?? 0) + delta) } : g,
        ),
      }));
    },

    // --- TIME LOGS ---
    addTimeLog: (log) => {
      const created: TimeLog = { ...log, id: log.id ?? generateId('log') };
      commit((s) => ({ timeLogs: [created, ...s.timeLogs] }), 'Ghi nhận thời gian');
      return created;
    },
    updateTimeLog: (id, patch) => {
      commit(
        (s) => ({ timeLogs: s.timeLogs.map((l) => (l.id === id ? { ...l, ...patch } : l)) }),
        'Cập nhật log thời gian',
      );
    },
    deleteTimeLog: (id) => {
      commit((s) => ({ timeLogs: s.timeLogs.filter((l) => l.id !== id) }), 'Xóa log thời gian');
    },

    // --- HOLIDAYS ---
    loadHolidaysForYear: async (year, forceRefresh = false) => {
      const state = get();
      const schedule = state.settings.holidaySchedule ?? 'nha_nuoc';
      if (!forceRefresh && isHolidayCacheFresh(state.holidayCache[year], schedule)) {
        return;
      }
      if (state.holidayLoadingYears[year]) return;

      set((s) => ({
        holidayLoadingYears: { ...s.holidayLoadingYears, [year]: true },
      }));

      try {
        const result = await fetchVietnamHolidays(year, fetch, {
          schedule,
          previousValidCache: state.holidayCache[year],
        });
        commit((s) => ({
          holidayCache: {
            ...s.holidayCache,
            [year]: result,
          },
        }));
      } finally {
        set((s) => ({
          holidayLoadingYears: { ...s.holidayLoadingYears, [year]: false },
        }));
      }
    },
    addManualHoliday: (holiday) => {
      const created: Holiday = { ...holiday, id: holiday.id ?? generateId('hol') };
      commit(
        (s) => ({ manualHolidays: [...s.manualHolidays, created] }),
        `Thêm ngày nghỉ "${created.name}"`,
      );
      return created;
    },
    updateManualHoliday: (id, patch) => {
      commit((s) => ({
        manualHolidays: s.manualHolidays.map((h) => (h.id === id ? { ...h, ...patch } : h)),
      }));
    },
    deleteManualHoliday: (id) => {
      commit(
        (s) => ({ manualHolidays: s.manualHolidays.filter((h) => h.id !== id) }),
        'Xóa ngày nghỉ cá nhân',
      );
    },

    // --- CATEGORIES ---
    addCategory: (cat) => {
      const created: Category = { ...cat, id: cat.id ?? generateId('cat') };
      commit((s) => ({ categories: [...s.categories, created] }), `Thêm danh mục "${created.name}"`);
      return created;
    },
    updateCategory: (id, patch) => {
      commit((s) => ({
        categories: s.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
    },
    deleteCategory: (id) => {
      const cats = get().categories;
      if (cats.length <= 1) return;
      const fallbackId = cats.find((c) => c.id !== id)!.id;
      commit(
        (s) => ({
          categories: s.categories.filter((c) => c.id !== id),
          events: s.events.map((e) => (e.categoryId === id ? { ...e, categoryId: fallbackId } : e)),
          tasks: s.tasks.map((t) => (t.categoryId === id ? { ...t, categoryId: fallbackId } : t)),
          timeLogs: s.timeLogs.map((l) =>
            l.categoryId === id ? { ...l, categoryId: fallbackId } : l,
          ),
        }),
        'Xóa danh mục',
      );
    },

    // --- THEMES & SETTINGS ---
    setThemeMode: (mode) => {
      commit((s) => ({ settings: { ...s.settings, themeMode: mode } }));
    },
    setActiveThemeId: (mode, themeId) => {
      commit((s) => ({
        settings: {
          ...s.settings,
          ...(mode === 'dark' ? { darkThemeId: themeId } : { lightThemeId: themeId }),
        },
      }));
    },
    saveTheme: (theme) => {
      commit((s) => {
        const exists = s.themes.some((t) => t.id === theme.id);
        return {
          themes: exists
            ? s.themes.map((t) => (t.id === theme.id ? theme : t))
            : [...s.themes, theme],
        };
      }, `Lưu theme "${theme.name}"`);
    },
    deleteTheme: (themeId) => {
      const existing = get().themes.find((t) => t.id === themeId);
      if (!existing || isBuiltinTheme(existing)) return;
      if (existing.background?.source) {
        void deleteThemeMediaBlob(existing.background.source);
      }
      commit((s) => {
        const target = s.themes.find((t) => t.id === themeId);
        if (!target || isBuiltinTheme(target)) return {};
        const nextThemes = s.themes.filter((t) => t.id !== themeId);
        const nextSettings = { ...s.settings };
        if (nextSettings.lightThemeId === themeId) nextSettings.lightThemeId = 'sage';
        if (nextSettings.darkThemeId === themeId) nextSettings.darkThemeId = 'forest';
        return { themes: nextThemes, settings: nextSettings };
      }, 'Xóa theme tùy chỉnh');
    },
    updateSettings: (patch) => {
      commit((s) => ({ settings: { ...s.settings, ...patch } }));
    },

    // --- BACKUP / RESET ---
    restoreBackup: (data) => {
      commit(() => data, 'Khôi phục bản sao lưu');
    },
    resetToDemo: () => {
      const demo = createDemoSeedData();
      commit(() => demo, 'Khôi phục dữ liệu mẫu');
    },
    clearAllData: () => {
      const empty = createEmptyAppData(true);
      commit(() => empty, 'Xóa toàn bộ dữ liệu');
    },
    markBackupCompleted: (source = 'json') => {
      const nowIso = getVietnamNow().iso;
      commit((s) => ({
        settings: {
          ...s.settings,
          lastBackupAt: nowIso,
          backupReminderSnoozedUntil: undefined,
          ...(source === 'cloud' ? { lastCloudSyncAt: nowIso } : {}),
        },
      }));
    },
    snoozeBackupReminder: (hours = 24) => {
      const untilIso = msToVietnamIso(Date.now() + hours * 60 * MS_PER_MINUTE);
      commit((s) => ({
        settings: {
          ...s.settings,
          backupReminderSnoozedUntil: untilIso,
        },
      }));
    },
  };
});
