import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  ChevronDown,
  ChevronUp,
  Clock,
  GripVertical,
  Music,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  Timer,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import type { RingtonePreset } from '@/domain/types';
import {
  clearCustomRingtone,
  loadCustomRingtone,
  MAX_CUSTOM_RINGTONE_BYTES,
  saveCustomRingtone,
  type CustomRingtoneData,
} from '@/store/persistence';
import {
  clampRingtoneDuration,
  formatClockSeconds,
  getDesktopNotificationStatus,
  getPhaseLabelVi,
  getTimerDisplaySeconds,
  getTimerElapsedSeconds,
  getTimerPhaseDurationSeconds,
  isPomodoroPhaseFinished,
  MAX_RINGTONE_SECONDS,
  MIN_RINGTONE_SECONDS,
  playTimerRingtone,
  requestDesktopNotificationPermission,
  RINGTONE_PRESET_LABELS,
  sendDesktopNotification,
  stopTimerRingtone,
  type DesktopNotificationStatus,
} from '@/domain/timerUtils';

const TIMER_LAYOUT_KEY = 'weekflow:timer_layout:v1';
const MIN_WIDTH = 280;
const MAX_WIDTH = 640;
const DEFAULT_WIDTH = 360;
const MIN_EXPANDED_HEIGHT = 280;
const VIEWPORT_MARGIN = 8;

interface TimerLayout {
  /** null means anchor to bottom-right by default */
  x: number | null;
  y: number | null;
  width: number;
  /** null means auto height */
  height: number | null;
}

function loadTimerLayout(): TimerLayout {
  const fallback: TimerLayout = { x: null, y: null, width: DEFAULT_WIDTH, height: null };
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(TIMER_LAYOUT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TimerLayout>;
    return {
      x: typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? parsed.x : null,
      y: typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? parsed.y : null,
      width:
        typeof parsed.width === 'number' && Number.isFinite(parsed.width)
          ? Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, parsed.width))
          : DEFAULT_WIDTH,
      height:
        typeof parsed.height === 'number' && Number.isFinite(parsed.height)
          ? Math.max(MIN_EXPANDED_HEIGHT, parsed.height)
          : null,
    };
  } catch {
    return fallback;
  }
}

function saveTimerLayout(layout: TimerLayout): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(TIMER_LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage errors
  }
}

const POMODORO_PRESETS = [
  { label: '25 / 5', focus: 25, shortBreak: 5, longBreak: 15 },
  { label: '50 / 10', focus: 50, shortBreak: 10, longBreak: 20 },
  { label: '15 / 3', focus: 15, shortBreak: 3, longBreak: 10 },
];

type ResizeEdge = 'left' | 'right' | 'bottom' | 'bottom-right';

export function FocusTimerBar() {
  const timer = useAppStore((s) => s.timer);
  const timerWidgetOpen = useAppStore((s) => s.timerWidgetOpen);
  const timerExpanded = useAppStore((s) => s.timerExpanded);
  const tasks = useAppStore((s) => s.tasks);
  const categories = useAppStore((s) => s.categories);

  const setTimerWidgetOpen = useAppStore((s) => s.setTimerWidgetOpen);
  const setTimerExpanded = useAppStore((s) => s.setTimerExpanded);
  const startFreeTimer = useAppStore((s) => s.startFreeTimer);
  const pauseTimer = useAppStore((s) => s.pauseTimer);
  const resumeTimer = useAppStore((s) => s.resumeTimer);
  const stopAndSaveTimer = useAppStore((s) => s.stopAndSaveTimer);
  const completePomodoroPhase = useAppStore((s) => s.completePomodoroPhase);
  const skipTimerPhase = useAppStore((s) => s.skipTimerPhase);
  const resetTimer = useAppStore((s) => s.resetTimer);
  const updateTimerConfig = useAppStore((s) => s.updateTimerConfig);
  const showToast = useAppStore((s) => s.showToast);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [layout, setLayout] = useState<TimerLayout>(() => loadTimerLayout());
  const [isInteracting, setIsInteracting] = useState(false);
  const [isRinging, setIsRinging] = useState(false);
  const [customRingtone, setCustomRingtone] = useState<CustomRingtoneData | null>(() =>
    loadCustomRingtone(),
  );
  const [notifStatus, setNotifStatus] = useState<DesktopNotificationStatus>(() =>
    getDesktopNotificationStatus(),
  );
  const panelRef = useRef<HTMLElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      stopTimerRingtone();
    };
  }, []);

  useEffect(() => {
    saveTimerLayout(layout);
  }, [layout]);

  // Keep dragged widget inside viewport on window resize
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const clampToViewport = () => {
      setLayout((prev) => {
        if (prev.x === null || prev.y === null) return prev;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const rect = panelRef.current?.getBoundingClientRect();
        const w = Math.min(prev.width, vw - VIEWPORT_MARGIN * 2);
        const h = rect ? rect.height : 72;
        return {
          ...prev,
          width: Math.max(MIN_WIDTH, w),
          x: Math.max(VIEWPORT_MARGIN, Math.min(prev.x, vw - w - VIEWPORT_MARGIN)),
          y: Math.max(VIEWPORT_MARGIN, Math.min(prev.y, vh - Math.min(h, vh - 40) - VIEWPORT_MARGIN)),
        };
      });
    };
    window.addEventListener('resize', clampToViewport);
    return () => window.removeEventListener('resize', clampToViewport);
  }, []);

  useEffect(() => {
    if (timer.status !== 'running') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      const latestTimer = useAppStore.getState().timer;
      if (isPomodoroPhaseFinished(latestTimer, current)) {
        const wasFocus = latestTimer.phase === 'focus';
        const { savedLog, nextPhase } = completePomodoroPhase();
        if (latestTimer.soundEnabled) {
          const custom = loadCustomRingtone();
          setIsRinging(true);
          playTimerRingtone({
            preset: latestTimer.ringtonePreset,
            durationSec: latestTimer.ringtoneDurationSec,
            customDataUrl: custom?.dataUrl,
            onEnded: () => setIsRinging(false),
          });
        }
        const taskTitle = latestTimer.taskId
          ? useAppStore.getState().tasks.find((t) => t.id === latestTimer.taskId)?.title
          : undefined;
        if (latestTimer.desktopNotificationEnabled) {
          if (wasFocus) {
            sendDesktopNotification(
              'WeekFlow — Hết giờ tập trung!',
              `${taskTitle ? `Công việc: ${taskTitle}. ` : ''}Đã lưu TimeLog. Tiếp theo: ${getPhaseLabelVi(nextPhase)}.`,
            );
          } else {
            sendDesktopNotification(
              'WeekFlow — Hết giờ nghỉ!',
              'Sẵn sàng bắt đầu phiên tập trung tiếp theo.',
            );
          }
        }
        if (wasFocus) {
          showToast(
            savedLog
              ? `Hoàn thành phiên tập trung! Đã tự động lưu thời gian. Tiếp theo: ${getPhaseLabelVi(nextPhase)}.`
              : `Hoàn thành phiên tập trung! Tiếp theo: ${getPhaseLabelVi(nextPhase)}.`,
            { canUndo: Boolean(savedLog), type: 'success' },
          );
        } else {
          showToast('Hết giờ nghỉ! Sẵn sàng cho phiên tập trung tiếp theo.', { type: 'info' });
        }
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [timer.status, completePomodoroPhase, showToast]);

  const displaySeconds = getTimerDisplaySeconds(timer, nowMs);
  const elapsedSeconds = getTimerElapsedSeconds(timer, nowMs);
  const formattedClock = formatClockSeconds(displaySeconds);

  const activeTask = useMemo(
    () => (timer.taskId ? tasks.find((t) => t.id === timer.taskId) : undefined),
    [tasks, timer.taskId],
  );
  const activeTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'done'),
    [tasks],
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (timer.status === 'running') {
      const label =
        timer.mode === 'pomodoro' ? getPhaseLabelVi(timer.phase) : 'Bấm giờ';
      document.title = `${formattedClock} · ${label} — WeekFlow`;
    } else {
      document.title = 'WeekFlow — Lập kế hoạch tuần';
    }
  }, [timer.status, timer.mode, timer.phase, formattedClock]);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, select')) return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;

    e.preventDefault();
    setIsInteracting(true);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startLeft = rect.left;
    const startTop = rect.top;
    const panelWidth = rect.width;
    const panelHeight = rect.height;

    const onMove = (ev: PointerEvent) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const nextX = Math.max(
        VIEWPORT_MARGIN,
        Math.min(startLeft + (ev.clientX - startClientX), vw - panelWidth - VIEWPORT_MARGIN),
      );
      const nextY = Math.max(
        VIEWPORT_MARGIN,
        Math.min(startTop + (ev.clientY - startClientY), vh - panelHeight - VIEWPORT_MARGIN),
      );
      setLayout((prev) => ({ ...prev, x: nextX, y: nextY }));
    };

    const onUp = () => {
      setIsInteracting(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleResizeStart = (edge: ResizeEdge, e: React.PointerEvent<HTMLDivElement>) => {
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;

    e.preventDefault();
    e.stopPropagation();
    setIsInteracting(true);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startLeft = rect.left;
    const startTop = rect.top;
    const startWidth = rect.width;
    const startHeight = rect.height;
    const wasAnchored = layout.x === null || layout.y === null;

    const onMove = (ev: PointerEvent) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dx = ev.clientX - startClientX;
      const dy = ev.clientY - startClientY;
      const maxAllowedWidth = Math.min(MAX_WIDTH, vw - VIEWPORT_MARGIN * 2);
      const maxAllowedHeight = Math.max(MIN_EXPANDED_HEIGHT, Math.floor(vh * 0.85));

      let nextX = wasAnchored ? startLeft : (layout.x ?? startLeft);
      let nextY = wasAnchored ? startTop : (layout.y ?? startTop);
      let nextWidth = startWidth;
      let nextHeight: number | null = layout.height;

      if (edge === 'right' || edge === 'bottom-right') {
        nextWidth = Math.max(
          MIN_WIDTH,
          Math.min(maxAllowedWidth, startWidth + dx, vw - nextX - VIEWPORT_MARGIN),
        );
      }

      if (edge === 'left') {
        const rightEdge = startLeft + startWidth;
        const proposedWidth = Math.max(MIN_WIDTH, Math.min(maxAllowedWidth, startWidth - dx));
        const proposedLeft = Math.max(VIEWPORT_MARGIN, rightEdge - proposedWidth);
        nextX = proposedLeft;
        nextWidth = Math.max(MIN_WIDTH, rightEdge - proposedLeft);
      }

      if ((edge === 'bottom' || edge === 'bottom-right') && timerExpanded) {
        nextHeight = Math.max(
          MIN_EXPANDED_HEIGHT,
          Math.min(maxAllowedHeight, startHeight + dy, vh - nextY - VIEWPORT_MARGIN),
        );
      }

      setLayout({
        x: wasAnchored && edge !== 'left' ? null : nextX,
        y: wasAnchored && edge !== 'left' ? null : nextY,
        width: Math.round(nextWidth),
        height: nextHeight ? Math.round(nextHeight) : null,
      });
    };

    const onUp = () => {
      setIsInteracting(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (!timerWidgetOpen) return null;

  const phaseDuration = getTimerPhaseDurationSeconds(timer);
  const progressPercent =
    timer.mode === 'pomodoro' && phaseDuration > 0
      ? Math.min(100, Math.round((elapsedSeconds / phaseDuration) * 100))
      : 0;

  const handleTogglePlay = () => {
    if (isRinging) {
      stopTimerRingtone();
      setIsRinging(false);
    }
    if (timer.status === 'running') {
      pauseTimer();
    } else if (timer.status === 'paused') {
      resumeTimer();
    } else {
      startFreeTimer(timer.mode, timer.categoryId);
    }
  };

  const handlePreviewRingtone = () => {
    if (isRinging) {
      stopTimerRingtone();
      setIsRinging(false);
      return;
    }
    if (timer.ringtonePreset === 'custom' && !customRingtone) {
      showToast('Vui lòng chọn tệp âm thanh trước khi nghe thử.', { type: 'warning' });
      return;
    }
    setIsRinging(true);
    playTimerRingtone({
      preset: timer.ringtonePreset,
      durationSec: timer.ringtoneDurationSec,
      customDataUrl: customRingtone?.dataUrl,
      onEnded: () => setIsRinging(false),
    });
  };

  const handleUploadRingtone = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      showToast('Vui lòng chọn tệp âm thanh (.mp3, .wav, .ogg, .m4a).', { type: 'error' });
      return;
    }
    if (file.size > MAX_CUSTOM_RINGTONE_BYTES) {
      showToast('Tệp âm thanh vượt quá giới hạn 2MB.', { type: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const saved = saveCustomRingtone({ name: file.name, dataUrl });
      if (!saved.ok) {
        showToast(saved.error ?? 'Không thể lưu nhạc chuông.', { type: 'error' });
        return;
      }
      setCustomRingtone({ name: file.name, dataUrl });
      updateTimerConfig({ ringtonePreset: 'custom', soundEnabled: true });
      showToast(`Đã chọn nhạc chuông "${file.name}" (tự dừng sau ${timer.ringtoneDurationSec}s)`, {
        type: 'success',
      });
    };
    reader.readAsDataURL(file);
  };

  const handleToggleDesktopNotification = async () => {
    if (timer.desktopNotificationEnabled) {
      updateTimerConfig({ desktopNotificationEnabled: false });
      return;
    }
    const current = getDesktopNotificationStatus();
    if (current === 'unsupported') {
      setNotifStatus('unsupported');
      showToast('Trình duyệt hiện tại không hỗ trợ thông báo Windows.', { type: 'warning' });
      return;
    }
    if (current === 'granted') {
      setNotifStatus('granted');
      updateTimerConfig({ desktopNotificationEnabled: true });
      showToast('Đã bật thông báo khi hết giờ tập trung', { type: 'success' });
      return;
    }
    const perm = await requestDesktopNotificationPermission();
    setNotifStatus(perm);
    if (perm === 'granted') {
      updateTimerConfig({ desktopNotificationEnabled: true });
      sendDesktopNotification(
        'WeekFlow — Đã bật thông báo',
        'Bạn sẽ nhận được thông báo khi hết giờ tập trung.',
      );
    } else if (perm === 'denied') {
      updateTimerConfig({ desktopNotificationEnabled: false });
      showToast(
        'Trình duyệt đang chặn thông báo. Hãy bật lại quyền Thông báo ở biểu tượng ổ khóa trên thanh địa chỉ.',
        { type: 'warning' },
      );
    }
  };

  const handleStopAndSave = () => {
    const saved = stopAndSaveTimer({ minSeconds: 1 });
    if (saved) {
      const mins = Math.max(
        1,
        Math.round((Date.parse(saved.endAt) - Date.parse(saved.startAt)) / 60000),
      );
      showToast(`Đã lưu ${mins} phút vào Nhật ký thời gian (Bấm giờ)`, {
        canUndo: true,
        type: 'success',
      });
    } else {
      showToast('Đã dừng bộ đếm thời gian', { type: 'info' });
    }
  };

  const isBreak = timer.mode === 'pomodoro' && timer.phase !== 'focus';
  const hasCustomPos = layout.x !== null && layout.y !== null;

  return (
    <aside
      ref={panelRef}
      aria-label="Bộ bấm giờ tập trung"
      className={`fixed z-40 rounded-2xl border shadow-lg flex flex-col ${
        hasCustomPos ? '' : 'right-4 bottom-20 md:bottom-5'
      } ${isInteracting ? 'select-none' : 'transition-[border-color,box-shadow] duration-150'}`}
      style={{
        ...(hasCustomPos ? { left: `${layout.x}px`, top: `${layout.y}px` } : {}),
        width: `min(${layout.width}px, calc(100vw - 16px))`,
        height: timerExpanded && layout.height ? `${layout.height}px` : undefined,
        maxHeight: '85vh',
        backgroundColor: 'var(--wf-surface)',
        borderColor: timer.status === 'running' ? 'var(--wf-primary)' : 'var(--wf-border)',
        boxShadow: 'var(--wf-shadow-float)',
      }}
    >
      {/* Left Resize Handle */}
      <div
        onPointerDown={(e) => handleResizeStart('left', e)}
        title="Kéo để thay đổi chiều rộng"
        aria-hidden="true"
        className="absolute left-0 top-3 bottom-3 w-1.5 cursor-ew-resize z-10 rounded-l-2xl hover:bg-[var(--wf-primary)]/20"
      />
      {/* Right Resize Handle */}
      <div
        onPointerDown={(e) => handleResizeStart('right', e)}
        title="Kéo để thay đổi chiều rộng"
        aria-hidden="true"
        className="absolute right-0 top-3 bottom-3 w-1.5 cursor-ew-resize z-10 rounded-r-2xl hover:bg-[var(--wf-primary)]/20"
      />

      {/* Draggable Compact Header Bar */}
      <div
        onPointerDown={handleDragStart}
        onDoubleClick={() => setTimerExpanded(!timerExpanded)}
        title="Kéo để di chuyển · Nhấp đúp để mở rộng/thu nhỏ"
        className="px-3 py-2.5 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripVertical
            className="w-3.5 h-3.5 shrink-0 opacity-50"
            style={{ color: 'var(--wf-muted)' }}
            aria-hidden="true"
          />
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{
              backgroundColor:
                timer.status === 'running'
                  ? 'color-mix(in srgb, var(--wf-primary) 16%, transparent)'
                  : 'var(--wf-surface-muted)',
              color: timer.status === 'running' ? 'var(--wf-primary)' : 'var(--wf-muted)',
            }}
          >
            {timer.mode === 'pomodoro' ? (
              <Timer className="w-4 h-4" strokeWidth={1.75} />
            ) : (
              <Clock className="w-4 h-4" strokeWidth={1.75} />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="text-lg font-semibold wf-mono leading-none tracking-tight"
                data-testid="focus-timer-clock"
              >
                {formattedClock}
              </span>
              <span
                className="text-[11px] px-1.5 py-0.5 rounded font-medium shrink-0"
                style={{
                  backgroundColor: isBreak
                    ? 'color-mix(in srgb, var(--wf-success) 16%, transparent)'
                    : 'var(--wf-surface-muted)',
                  color: isBreak ? 'var(--wf-success)' : 'var(--wf-muted)',
                }}
              >
                {timer.mode === 'pomodoro' ? getPhaseLabelVi(timer.phase) : 'Bấm giờ'}
              </span>
            </div>
            <div className="text-xs truncate mt-0.5" style={{ color: 'var(--wf-muted)' }}>
              {activeTask ? activeTask.title : 'Tập trung tự do'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isRinging && (
            <button
              type="button"
              onClick={() => {
                stopTimerRingtone();
                setIsRinging(false);
              }}
              className="h-8 px-2 rounded-lg text-[11px] font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--wf-danger)',
                color: '#ffffff',
              }}
            >
              Tắt chuông
            </button>
          )}
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={timer.status === 'running' ? 'Tạm dừng bấm giờ' : 'Bắt đầu bấm giờ'}
            className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--wf-primary)',
              color: 'var(--wf-on-primary)',
            }}
          >
            {timer.status === 'running' ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5 ml-0.5" />
            )}
          </button>

          {timer.status !== 'idle' && (
            <button
              type="button"
              onClick={handleStopAndSave}
              aria-label="Dừng và lưu thời gian"
              title="Dừng và lưu vào TimeLog"
              className="w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer"
              style={{
                borderColor: 'var(--wf-border)',
                color: 'var(--wf-text)',
                backgroundColor: 'var(--wf-surface-muted)',
              }}
            >
              <Square className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setTimerExpanded(!timerExpanded)}
            aria-label={timerExpanded ? 'Thu gọn bảng bấm giờ' : 'Mở rộng bảng bấm giờ'}
            title={timerExpanded ? 'Thu gọn' : 'Mở rộng'}
            className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--wf-muted)' }}
          >
            {timerExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>

          {timer.status === 'idle' && (
            <button
              type="button"
              onClick={() => setTimerWidgetOpen(false)}
              aria-label="Đóng bộ bấm giờ"
              title="Đóng"
              className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
              style={{ color: 'var(--wf-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Pomodoro Progress Strip */}
      {timer.mode === 'pomodoro' && (
        <div
          className="h-1 w-full overflow-hidden shrink-0"
          style={{ backgroundColor: 'var(--wf-surface-muted)' }}
        >
          <div
            className="h-full transition-[width] duration-300"
            style={{
              width: `${progressPercent}%`,
              backgroundColor: isBreak ? 'var(--wf-success)' : 'var(--wf-primary)',
            }}
          />
        </div>
      )}

      {/* Expanded Controls */}
      {timerExpanded && (
        <div
          className="p-3.5 border-t space-y-3 text-xs overflow-y-auto flex-1 min-h-0"
          style={{ borderColor: 'var(--wf-border)' }}
        >
          {/* Mode Switch */}
          <div className="wf-segmented grid grid-cols-2 w-full">
            <button
              type="button"
              aria-selected={timer.mode === 'pomodoro'}
              onClick={() =>
                updateTimerConfig({
                  mode: 'pomodoro',
                  phase: 'focus',
                  status: 'idle',
                  accumulatedSeconds: 0,
                  startedAtMs: undefined,
                })
              }
              className="wf-segmented-item text-xs"
            >
              Đếm ngược
            </button>
            <button
              type="button"
              aria-selected={timer.mode === 'stopwatch'}
              onClick={() =>
                updateTimerConfig({
                  mode: 'stopwatch',
                  phase: 'focus',
                  status: 'idle',
                  accumulatedSeconds: 0,
                  startedAtMs: undefined,
                })
              }
              className="wf-segmented-item text-xs"
            >
              Bấm giờ tự do
            </button>
          </div>

          {/* Pomodoro Presets */}
          {timer.mode === 'pomodoro' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--wf-muted)' }}>Nhịp tập trung (phút)</span>
                <span className="wf-mono" style={{ color: 'var(--wf-muted)' }}>
                  Đã xong: {timer.completedFocusCycles} phiên
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {POMODORO_PRESETS.map((preset) => {
                  const active =
                    timer.focusMinutes === preset.focus &&
                    timer.shortBreakMinutes === preset.shortBreak;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={timer.status === 'running'}
                      onClick={() =>
                        updateTimerConfig({
                          focusMinutes: preset.focus,
                          shortBreakMinutes: preset.shortBreak,
                          longBreakMinutes: preset.longBreak,
                          accumulatedSeconds: 0,
                        })
                      }
                      className="py-1.5 px-2 rounded-lg border font-medium cursor-pointer disabled:opacity-50"
                      style={{
                        borderColor: active ? 'var(--wf-primary)' : 'var(--wf-border)',
                        backgroundColor: active
                          ? 'color-mix(in srgb, var(--wf-primary) 12%, transparent)'
                          : 'var(--wf-surface)',
                        color: active ? 'var(--wf-primary)' : 'var(--wf-text)',
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span style={{ color: 'var(--wf-muted)' }}>Tập trung (phút)</span>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    disabled={timer.status === 'running'}
                    className="wf-input h-9 py-1.5 text-xs"
                    value={timer.focusMinutes}
                    onChange={(e) =>
                      updateTimerConfig({
                        focusMinutes: Math.max(1, Math.min(180, Number(e.target.value) || 25)),
                      })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--wf-muted)' }}>Nghỉ ngắn (phút)</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    disabled={timer.status === 'running'}
                    className="wf-input h-9 py-1.5 text-xs"
                    value={timer.shortBreakMinutes}
                    onChange={(e) =>
                      updateTimerConfig({
                        shortBreakMinutes: Math.max(1, Math.min(60, Number(e.target.value) || 5)),
                      })
                    }
                  />
                </label>
              </div>
            </div>
          )}

          {/* Task & Category binding */}
          <div className="space-y-2">
            <label className="block space-y-1">
              <span style={{ color: 'var(--wf-muted)' }}>Gắn với công việc</span>
              <select
                className="wf-input h-9 py-1.5 text-xs"
                value={timer.taskId ?? ''}
                onChange={(e) => {
                  const nextTaskId = e.target.value || undefined;
                  const found = tasks.find((t) => t.id === nextTaskId);
                  updateTimerConfig({
                    taskId: nextTaskId,
                    categoryId: found ? found.categoryId : timer.categoryId,
                  });
                }}
              >
                <option value="">Tập trung tự do (không gắn task)</option>
                {activeTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>

            {!timer.taskId && (
              <label className="block space-y-1">
                <span style={{ color: 'var(--wf-muted)' }}>Danh mục ghi nhận</span>
                <select
                  className="wf-input h-9 py-1.5 text-xs"
                  value={timer.categoryId}
                  onChange={(e) => updateTimerConfig({ categoryId: e.target.value })}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {/* Ringtone & Windows Notification Settings */}
          <div
            className="pt-2.5 border-t space-y-2.5"
            style={{ borderColor: 'var(--wf-border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium inline-flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5" style={{ color: 'var(--wf-primary)' }} />
                Nhạc chuông hết giờ
              </span>
              <button
                type="button"
                onClick={handlePreviewRingtone}
                className="wf-btn-secondary h-7 px-2 text-[11px] inline-flex items-center gap-1"
              >
                {isRinging ? (
                  <>
                    <Square className="w-3 h-3" />
                    Dừng
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" />
                    Nghe thử
                  </>
                )}
              </button>
            </div>

            <div className="space-y-2">
              <select
                aria-label="Chọn nhạc chuông"
                className="wf-input h-9 py-1.5 text-xs"
                value={timer.ringtonePreset}
                onChange={(e) =>
                  updateTimerConfig({ ringtonePreset: e.target.value as RingtonePreset })
                }
              >
                {(Object.keys(RINGTONE_PRESET_LABELS) as RingtonePreset[]).map((key) => (
                  <option key={key} value={key}>
                    {RINGTONE_PRESET_LABELS[key]}
                  </option>
                ))}
              </select>

              {timer.ringtonePreset === 'custom' && (
                <div
                  className="p-2 rounded-lg border flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--wf-surface-muted)',
                    borderColor: 'var(--wf-border)',
                  }}
                >
                  <span className="truncate text-[11px]" style={{ color: 'var(--wf-muted)' }}>
                    {customRingtone ? customRingtone.name : 'Chưa chọn tệp âm thanh (≤ 2MB)'}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => audioInputRef.current?.click()}
                      className="wf-btn-secondary h-7 px-2 text-[11px] inline-flex items-center gap-1"
                    >
                      <Upload className="w-3 h-3" />
                      Chọn tệp
                    </button>
                    {customRingtone && (
                      <button
                        type="button"
                        onClick={() => {
                          stopTimerRingtone();
                          setIsRinging(false);
                          clearCustomRingtone();
                          setCustomRingtone(null);
                          updateTimerConfig({ ringtonePreset: 'chime' });
                        }}
                        aria-label="Xóa nhạc chuông tự chọn"
                        className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
                        style={{ color: 'var(--wf-danger)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <input
                      ref={audioInputRef}
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={handleUploadRingtone}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="wf-ringtone-duration"
                  className="shrink-0"
                  style={{ color: 'var(--wf-muted)' }}
                >
                  Thời lượng phát (tối đa {MAX_RINGTONE_SECONDS}s)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="wf-ringtone-duration"
                    type="range"
                    min={MIN_RINGTONE_SECONDS}
                    max={MAX_RINGTONE_SECONDS}
                    step={1}
                    value={timer.ringtoneDurationSec}
                    onChange={(e) =>
                      updateTimerConfig({
                        ringtoneDurationSec: clampRingtoneDuration(Number(e.target.value)),
                      })
                    }
                    className="w-24 accent-[var(--wf-primary)]"
                  />
                  <span className="wf-mono w-7 text-right font-medium">
                    {timer.ringtoneDurationSec}s
                  </span>
                </div>
              </div>
            </div>

            {/* Windows Desktop Notification Toggle */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleToggleDesktopNotification()}
                className="inline-flex items-center gap-1.5 cursor-pointer text-left"
                style={{
                  color: timer.desktopNotificationEnabled ? 'var(--wf-primary)' : 'var(--wf-text)',
                }}
              >
                {timer.desktopNotificationEnabled ? (
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <BellOff className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--wf-muted)' }} />
                )}
                <span className="font-medium">Thông báo Windows</span>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px]" style={{ color: 'var(--wf-muted)' }}>
                  {notifStatus === 'unsupported'
                    ? 'Không hỗ trợ'
                    : notifStatus === 'denied'
                      ? 'Đang bị chặn'
                      : timer.desktopNotificationEnabled && notifStatus === 'granted'
                        ? 'Đã bật'
                        : 'Đang tắt'}
                </span>
                {timer.desktopNotificationEnabled && notifStatus === 'granted' && (
                  <button
                    type="button"
                    onClick={() =>
                      sendDesktopNotification(
                        'WeekFlow — Thử thông báo',
                        'Thông báo hết giờ tập trung đã sẵn sàng hoạt động!',
                      )
                    }
                    className="wf-btn-secondary h-6 px-2 text-[11px]"
                  >
                    Thử
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Secondary Actions */}
          <div
            className="flex items-center justify-between pt-2 border-t"
            style={{ borderColor: 'var(--wf-border)' }}
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={resetTimer}
                className="wf-btn-secondary h-7 px-2 text-xs inline-flex items-center gap-1"
                title="Đặt lại đồng hồ (không lưu)"
              >
                <RotateCcw className="w-3 h-3" />
                Đặt lại
              </button>
              {timer.mode === 'pomodoro' && (
                <button
                  type="button"
                  onClick={skipTimerPhase}
                  className="wf-btn-secondary h-7 px-2 text-xs inline-flex items-center gap-1"
                  title="Chuyển sang phiên tiếp theo"
                >
                  <SkipForward className="w-3 h-3" />
                  Đổi phiên
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => updateTimerConfig({ soundEnabled: !timer.soundEnabled })}
              aria-label={timer.soundEnabled ? 'Tắt âm báo' : 'Bật âm báo'}
              className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
              style={{ color: timer.soundEnabled ? 'var(--wf-primary)' : 'var(--wf-muted)' }}
              title={timer.soundEnabled ? 'Đang bật âm báo' : 'Đang tắt âm báo'}
            >
              {timer.soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Bottom & Corner Resize Handles (when expanded) */}
      {timerExpanded && (
        <>
          <div
            onPointerDown={(e) => handleResizeStart('bottom', e)}
            title="Kéo để thay đổi chiều cao"
            aria-hidden="true"
            className="absolute left-3 right-5 bottom-0 h-1.5 cursor-ns-resize z-10 hover:bg-[var(--wf-primary)]/20"
          />
          <div
            onPointerDown={(e) => handleResizeStart('bottom-right', e)}
            title="Kéo để thay đổi kích thước"
            aria-hidden="true"
            className="absolute right-1 bottom-1 w-3.5 h-3.5 cursor-nwse-resize z-20 flex items-end justify-end opacity-45 hover:opacity-90"
            style={{ color: 'var(--wf-muted)' }}
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path
                d="M9 1L1 9M9 5L5 9"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </>
      )}
    </aside>
  );
}
