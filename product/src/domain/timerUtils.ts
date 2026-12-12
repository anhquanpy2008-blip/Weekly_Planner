import type { FocusTimerPhase, FocusTimerState, RingtonePreset } from '@/domain/types';

export const MIN_RINGTONE_SECONDS = 1;
export const MAX_RINGTONE_SECONDS = 10;

export const RINGTONE_PRESET_LABELS: Record<RingtonePreset, string> = {
  chime: 'Chuông nhẹ (Chime)',
  bell: 'Chuông cổ điển (Bell)',
  digital: 'Bíp điện tử (Digital)',
  calm: 'Giai điệu êm dịu (Calm)',
  custom: 'Nhạc chuông tự chọn (file âm thanh)',
};

export function clampRingtoneDuration(seconds: number): number {
  if (!Number.isFinite(seconds)) return 4;
  return Math.min(MAX_RINGTONE_SECONDS, Math.max(MIN_RINGTONE_SECONDS, Math.round(seconds)));
}

export function getTimerPhaseDurationSeconds(
  timer: Pick<FocusTimerState, 'phase' | 'focusMinutes' | 'shortBreakMinutes' | 'longBreakMinutes'>,
): number {
  if (timer.phase === 'focus') return timer.focusMinutes * 60;
  if (timer.phase === 'short_break') return timer.shortBreakMinutes * 60;
  return timer.longBreakMinutes * 60;
}

export function getTimerElapsedSeconds(timer: FocusTimerState, nowMs: number = Date.now()): number {
  if (timer.status === 'running' && typeof timer.startedAtMs === 'number') {
    const delta = Math.max(0, Math.floor((nowMs - timer.startedAtMs) / 1000));
    return timer.accumulatedSeconds + delta;
  }
  return timer.accumulatedSeconds;
}

export function getTimerDisplaySeconds(timer: FocusTimerState, nowMs: number = Date.now()): number {
  const elapsed = getTimerElapsedSeconds(timer, nowMs);
  if (timer.mode === 'pomodoro') {
    const target = getTimerPhaseDurationSeconds(timer);
    return Math.max(0, target - elapsed);
  }
  return elapsed;
}

export function isPomodoroPhaseFinished(timer: FocusTimerState, nowMs: number = Date.now()): boolean {
  if (timer.mode !== 'pomodoro' || timer.status !== 'running') return false;
  return getTimerElapsedSeconds(timer, nowMs) >= getTimerPhaseDurationSeconds(timer);
}

export function formatClockSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function getPhaseLabelVi(phase: FocusTimerPhase): string {
  switch (phase) {
    case 'focus':
      return 'Tập trung';
    case 'short_break':
      return 'Nghỉ ngắn';
    case 'long_break':
      return 'Nghỉ dài';
  }
}

// --- Active Ringtone Playback Controller (strictly capped at 10s) ---

let activeStopFn: (() => void) | null = null;

export function stopTimerRingtone(): void {
  if (activeStopFn) {
    const fn = activeStopFn;
    activeStopFn = null;
    fn();
  }
}

interface MelodyNote {
  freq: number;
  offset: number;
  dur: number;
  type: OscillatorType;
  gain: number;
}

const MELODIES: Record<Exclude<RingtonePreset, 'custom'>, { loopSec: number; notes: MelodyNote[] }> = {
  chime: {
    loopSec: 1.5,
    notes: [
      { freq: 523.25, offset: 0.0, dur: 0.35, type: 'sine', gain: 0.16 },
      { freq: 659.25, offset: 0.16, dur: 0.35, type: 'sine', gain: 0.16 },
      { freq: 783.99, offset: 0.32, dur: 0.55, type: 'sine', gain: 0.18 },
      { freq: 1046.5, offset: 0.52, dur: 0.65, type: 'sine', gain: 0.14 },
    ],
  },
  bell: {
    loopSec: 1.4,
    notes: [
      { freq: 880, offset: 0.0, dur: 0.6, type: 'triangle', gain: 0.2 },
      { freq: 1318.5, offset: 0.0, dur: 0.45, type: 'sine', gain: 0.1 },
      { freq: 880, offset: 0.65, dur: 0.6, type: 'triangle', gain: 0.18 },
    ],
  },
  digital: {
    loopSec: 1.0,
    notes: [
      { freq: 1000, offset: 0.0, dur: 0.12, type: 'square', gain: 0.09 },
      { freq: 1000, offset: 0.18, dur: 0.12, type: 'square', gain: 0.09 },
      { freq: 1250, offset: 0.36, dur: 0.18, type: 'square', gain: 0.1 },
    ],
  },
  calm: {
    loopSec: 2.0,
    notes: [
      { freq: 392.0, offset: 0.0, dur: 0.55, type: 'sine', gain: 0.14 },
      { freq: 493.88, offset: 0.28, dur: 0.55, type: 'sine', gain: 0.14 },
      { freq: 587.33, offset: 0.56, dur: 0.65, type: 'sine', gain: 0.14 },
      { freq: 783.99, offset: 0.88, dur: 0.85, type: 'sine', gain: 0.12 },
    ],
  },
};

export interface PlayRingtoneOptions {
  preset: RingtonePreset;
  durationSec: number;
  customDataUrl?: string | null;
  onEnded?: () => void;
}

/**
 * Plays either a custom uploaded audio file or a built-in Web Audio melody,
 * automatically stopping after `clampRingtoneDuration(durationSec)` seconds (max 10s).
 */
export function playTimerRingtone(options: PlayRingtoneOptions): void {
  stopTimerRingtone();
  if (typeof window === 'undefined') {
    options.onEnded?.();
    return;
  }

  const maxSec = clampRingtoneDuration(options.durationSec);

  // 1. Custom uploaded audio file
  if (options.preset === 'custom' && options.customDataUrl) {
    try {
      const audio = new Audio(options.customDataUrl);
      audio.loop = true;
      let stopped = false;

      const finish = () => {
        if (stopped) return;
        stopped = true;
        window.clearTimeout(stopTimer);
        audio.pause();
        audio.currentTime = 0;
        if (activeStopFn === finish) activeStopFn = null;
        options.onEnded?.();
      };

      const stopTimer = window.setTimeout(finish, maxSec * 1000);
      activeStopFn = finish;
      void audio.play().catch(() => {
        finish();
      });
      return;
    } catch {
      // Fall through to built-in chime
    }
  }

  // 2. Built-in Web Audio synth melody
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      options.onEnded?.();
      return;
    }

    const ctx = new AudioCtx();
    const melodyKey: Exclude<RingtonePreset, 'custom'> =
      options.preset === 'custom' ? 'chime' : options.preset;
    const melody = MELODIES[melodyKey] ?? MELODIES.chime;

    const baseTime = ctx.currentTime + 0.02;
    let loopStart = 0;
    while (loopStart < maxSec) {
      for (const n of melody.notes) {
        const noteStart = loopStart + n.offset;
        if (noteStart >= maxSec) break;
        const noteDur = Math.min(n.dur, maxSec - noteStart);
        if (noteDur <= 0.02) continue;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = n.type;
        osc.frequency.value = n.freq;

        const absStart = baseTime + noteStart;
        gain.gain.setValueAtTime(0.0008, absStart);
        gain.gain.exponentialRampToValueAtTime(n.gain, absStart + Math.min(0.03, noteDur / 3));
        gain.gain.exponentialRampToValueAtTime(0.0008, absStart + noteDur);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(absStart);
        osc.stop(absStart + noteDur + 0.02);
      }
      loopStart += melody.loopSec;
    }

    let stopped = false;
    const finish = () => {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(stopTimer);
      void ctx.close().catch(() => undefined);
      if (activeStopFn === finish) activeStopFn = null;
      options.onEnded?.();
    };

    const stopTimer = window.setTimeout(finish, maxSec * 1000 + 80);
    activeStopFn = finish;
  } catch {
    options.onEnded?.();
  }
}

export function playTimerChime(): void {
  playTimerRingtone({ preset: 'chime', durationSec: 2 });
}

// --- Windows / Browser Desktop Notification Helpers ---

export type DesktopNotificationStatus = 'unsupported' | 'default' | 'granted' | 'denied';

export function getDesktopNotificationStatus(): DesktopNotificationStatus {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestDesktopNotificationPermission(): Promise<DesktopNotificationStatus> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function sendDesktopNotification(title: string, body: string): boolean {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  try {
    const n = new Notification(title, {
      body,
      tag: 'weekflow-pomodoro',
      silent: false,
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
