import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '@/store/appStore';
import {
  clearCustomRingtone,
  loadCustomRingtone,
  saveCustomRingtone,
  validateBackupJson,
} from '@/store/persistence';
import {
  clampRingtoneDuration,
  formatClockSeconds,
  getTimerDisplaySeconds,
  getTimerElapsedSeconds,
  MAX_RINGTONE_SECONDS,
  sendDesktopNotification,
} from '@/domain/timerUtils';
import {
  isBackupReminderDue,
  pullBackupFromCloud,
  pushBackupToCloud,
  signInWithEmail,
} from '@/api/supabaseApi';

describe('Part 1 Features: Focus Timer / Pomodoro, Projects, Backup Reminder & Supabase Sync', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAppStore.getState().resetToDemo();
    useAppStore.getState().resetTimer();
  });

  describe('1. Focus Timer & Pomodoro', () => {
    it('starts timer for a todo task, moves it to in_progress, and saves a timer TimeLog on stop', () => {
      const store = useAppStore.getState();
      const t2Before = store.tasks.find((t) => t.id === 't2');
      expect(t2Before?.status).toBe('todo');

      store.startTimerForTask('t2', 'stopwatch');
      const afterStart = useAppStore.getState();
      expect(afterStart.timer.status).toBe('running');
      expect(afterStart.timer.taskId).toBe('t2');
      expect(afterStart.timerWidgetOpen).toBe(true);
      expect(afterStart.tasks.find((t) => t.id === 't2')?.status).toBe('in_progress');

      // Simulate 125 seconds elapsed
      useAppStore.getState().updateTimerConfig({
        accumulatedSeconds: 125,
        startedAtMs: Date.now(),
      });

      const beforeLogsCount = useAppStore.getState().timeLogs.length;
      const saved = useAppStore.getState().stopAndSaveTimer({ minSeconds: 1 });
      expect(saved).not.toBeNull();
      expect(saved?.source).toBe('timer');
      expect(saved?.taskId).toBe('t2');
      expect(saved?.categoryId).toBe('study');
      expect(useAppStore.getState().timeLogs.length).toBe(beforeLogsCount + 1);
      expect(useAppStore.getState().timer.status).toBe('idle');
    });

    it('completes Pomodoro focus phase, logs TimeLog, and advances to short_break / long_break', () => {
      useAppStore.getState().updateTimerConfig({
        mode: 'pomodoro',
        phase: 'focus',
        focusMinutes: 25,
        shortBreakMinutes: 5,
        longBreakMinutes: 15,
        cyclesBeforeLongBreak: 4,
        completedFocusCycles: 3,
      });
      useAppStore.getState().startTimerForTask('t1', 'pomodoro');

      const result = useAppStore.getState().completePomodoroPhase();
      expect(result.savedLog).not.toBeNull();
      expect(result.savedLog?.source).toBe('timer');
      expect(result.savedLog?.taskId).toBe('t1');
      expect(result.nextPhase).toBe('long_break');
      expect(useAppStore.getState().timer.completedFocusCycles).toBe(4);
      expect(useAppStore.getState().timer.phase).toBe('long_break');
    });

    it('formats clock seconds and computes Pomodoro countdown vs Stopwatch count-up', () => {
      expect(formatClockSeconds(0)).toBe('00:00');
      expect(formatClockSeconds(125)).toBe('02:05');
      expect(formatClockSeconds(3661)).toBe('01:01:01');

      const now = 1_700_000_060_000;
      const pomodoroTimer = {
        ...useAppStore.getState().timer,
        status: 'running' as const,
        mode: 'pomodoro' as const,
        phase: 'focus' as const,
        focusMinutes: 25,
        accumulatedSeconds: 0,
        startedAtMs: now - 60_000,
      };
      expect(getTimerElapsedSeconds(pomodoroTimer, now)).toBe(60);
      expect(getTimerDisplaySeconds(pomodoroTimer, now)).toBe(24 * 60);

      const stopwatchTimer = {
        ...pomodoroTimer,
        mode: 'stopwatch' as const,
      };
      expect(getTimerDisplaySeconds(stopwatchTimer, now)).toBe(60);
    });
  });

  describe('2. Projects (CRUD, Task linking, Backup compatibility)', () => {
    it('creates, updates, deletes projects and unlinks tasks with Undo support', () => {
      const created = useAppStore.getState().addProject({
        name: 'Đồ án WebFlow',
        description: 'Dự án môn học',
        color: '#2563EB',
        status: 'active',
        targetDate: '2026-12-30',
      });
      expect(useAppStore.getState().projects.some((p) => p.id === created.id)).toBe(true);

      useAppStore.getState().updateTask('t1', { projectId: created.id });
      expect(useAppStore.getState().tasks.find((t) => t.id === 't1')?.projectId).toBe(created.id);

      useAppStore.getState().updateProject(created.id, { status: 'completed' });
      expect(useAppStore.getState().projects.find((p) => p.id === created.id)?.status).toBe(
        'completed',
      );

      useAppStore.getState().deleteProject(created.id);
      expect(useAppStore.getState().projects.some((p) => p.id === created.id)).toBe(false);
      expect(useAppStore.getState().tasks.find((t) => t.id === 't1')?.projectId).toBeUndefined();

      // Undo restores both project and task link
      useAppStore.getState().undo();
      expect(useAppStore.getState().projects.some((p) => p.id === created.id)).toBe(true);
      expect(useAppStore.getState().tasks.find((t) => t.id === 't1')?.projectId).toBe(created.id);
    });

    it('keeps 100% backward compatibility with legacy backups missing projects[]', () => {
      const legacyJson = JSON.stringify({
        schemaVersion: 1,
        seeded: true,
        categories: [{ id: 'work', name: 'Công việc', kind: 'work', color: '#CFE5D6' }],
        tasks: [],
        events: [],
      });
      const res = validateBackupJson(legacyJson);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.projects).toEqual([]);
        expect(res.summary.projects).toBe(0);
      }
    });
  });

  describe('3. Periodic Backup Reminder & Supabase Cloud Sync', () => {
    it('evaluates backup reminder due state accurately', () => {
      const nowMs = Date.parse('2026-12-10T10:00:00+07:00');
      expect(
        isBackupReminderDue(
          { backupReminderEnabled: true, backupReminderIntervalDays: 7 },
          nowMs,
        ).due,
      ).toBe(true);

      expect(
        isBackupReminderDue(
          { backupReminderEnabled: false, backupReminderIntervalDays: 7 },
          nowMs,
        ).due,
      ).toBe(false);

      expect(
        isBackupReminderDue(
          {
            backupReminderEnabled: true,
            backupReminderIntervalDays: 7,
            lastBackupAt: '2026-12-08T10:00:00+07:00',
          },
          nowMs,
        ),
      ).toEqual({ due: false, daysSinceLastBackup: 2 });

      expect(
        isBackupReminderDue(
          {
            backupReminderEnabled: true,
            backupReminderIntervalDays: 7,
            lastBackupAt: '2026-12-01T10:00:00+07:00',
          },
          nowMs,
        ),
      ).toEqual({ due: true, daysSinceLastBackup: 9 });

      // Snoozed into future
      expect(
        isBackupReminderDue(
          {
            backupReminderEnabled: true,
            backupReminderIntervalDays: 7,
            lastBackupAt: '2026-11-01T10:00:00+07:00',
            backupReminderSnoozedUntil: '2026-12-11T10:00:00+07:00',
          },
          nowMs,
        ).due,
      ).toBe(false);
    });

    it('authenticates, pushes, and pulls validated backups via Supabase REST API', async () => {
      const creds = { url: 'https://demo.supabase.co', anonKey: 'anon-key-123' };

      const mockSignInFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            access_token: 'jwt-token',
            refresh_token: 'refresh-token',
            expires_in: 3600,
            user: { id: 'user-uuid-1', email: 'test@weekflow.app' },
          }),
          { status: 200 },
        ),
      );

      const authRes = await signInWithEmail(
        'test@weekflow.app',
        'secret123',
        mockSignInFetch as unknown as typeof fetch,
        creds,
      );
      expect(authRes.ok).toBe(true);
      if (!authRes.ok) return;

      const state = useAppStore.getState();
      const snapshot = {
        schemaVersion: 1 as const,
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

      const mockPushFetch = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
      const pushRes = await pushBackupToCloud(
        authRes.session,
        snapshot,
        mockPushFetch as unknown as typeof fetch,
        creds,
      );
      expect(pushRes.ok).toBe(true);
      expect(mockPushFetch).toHaveBeenCalledWith(
        'https://demo.supabase.co/rest/v1/weekflow_backups?on_conflict=user_id',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer jwt-token',
            apikey: 'anon-key-123',
          }),
        }),
      );

      const mockPullFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify([{ payload: snapshot, updated_at: '2026-12-10T10:00:00Z' }]),
          { status: 200 },
        ),
      );
      const pullRes = await pullBackupFromCloud(
        authRes.session,
        mockPullFetch as unknown as typeof fetch,
        creds,
      );
      expect(pullRes.ok).toBe(true);
      if (pullRes.ok) {
        expect(pullRes.exists).toBe(true);
        expect(pullRes.counts?.projects).toBe(snapshot.projects.length);
        expect(pullRes.counts?.tasks).toBe(snapshot.tasks.length);
      }
    });
  });

  describe('4. Built-in Theme Protection', () => {
    it('prevents deleting preset themes while allowing deletion of custom themes', () => {
      const initialCount = useAppStore.getState().themes.length;
      useAppStore.getState().deleteTheme('sage');
      useAppStore.getState().deleteTheme('ocean');
      expect(useAppStore.getState().themes.length).toBe(initialCount);
      expect(useAppStore.getState().themes.some((t) => t.id === 'sage')).toBe(true);

      const base = useAppStore.getState().themes[0];
      useAppStore.getState().saveTheme({
        ...base,
        id: 'custom-test-theme',
        name: 'My Custom Theme',
        builtin: false,
      });
      expect(useAppStore.getState().themes.some((t) => t.id === 'custom-test-theme')).toBe(true);

      useAppStore.getState().deleteTheme('custom-test-theme');
      expect(useAppStore.getState().themes.some((t) => t.id === 'custom-test-theme')).toBe(false);
    });
  });

  describe('5. Custom Ringtone (max 10s) & Windows Notification', () => {
    it('clamps ringtone duration strictly within 1..10 seconds', () => {
      expect(MAX_RINGTONE_SECONDS).toBe(10);
      expect(clampRingtoneDuration(0)).toBe(1);
      expect(clampRingtoneDuration(-5)).toBe(1);
      expect(clampRingtoneDuration(7)).toBe(7);
      expect(clampRingtoneDuration(25)).toBe(10);
      expect(clampRingtoneDuration(Number.NaN)).toBe(4);
    });

    it('validates and persists custom ringtone audio data URLs safely', () => {
      clearCustomRingtone();
      expect(loadCustomRingtone()).toBeNull();

      const bad = saveCustomRingtone({ name: 'bad.txt', dataUrl: 'data:text/plain;base64,abc' });
      expect(bad.ok).toBe(false);

      const good = saveCustomRingtone({
        name: 'alarm.mp3',
        dataUrl: 'data:audio/mpeg;base64,SUQzAw==',
      });
      expect(good.ok).toBe(true);
      expect(loadCustomRingtone()).toEqual({
        name: 'alarm.mp3',
        dataUrl: 'data:audio/mpeg;base64,SUQzAw==',
      });

      clearCustomRingtone();
      expect(loadCustomRingtone()).toBeNull();
    });

    it('sends desktop notification only when Notification permission is granted', () => {
      const notifSpy = vi.fn();
      class MockNotification {
        static permission: NotificationPermission = 'granted';
        onclick: (() => void) | null = null;
        close = vi.fn();
        constructor(title: string, options?: NotificationOptions) {
          notifSpy(title, options);
        }
      }
      const orig = globalThis.Notification;
      (globalThis as unknown as { Notification: unknown }).Notification = MockNotification;
      try {
        expect(sendDesktopNotification('Hết giờ!', 'Hoàn thành Pomodoro')).toBe(true);
        expect(notifSpy).toHaveBeenCalledWith(
          'Hết giờ!',
          expect.objectContaining({ body: 'Hoàn thành Pomodoro', tag: 'weekflow-pomodoro' }),
        );

        MockNotification.permission = 'denied';
        expect(sendDesktopNotification('Blocked', 'Should not fire')).toBe(false);
      } finally {
        (globalThis as unknown as { Notification: unknown }).Notification = orig;
      }
    });
  });
});
