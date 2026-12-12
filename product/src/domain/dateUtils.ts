/**
 * Vietnam timezone (Asia/Ho_Chi_Minh, UTC+7, no DST) date utilities.
 * Avoids `new Date('YYYY-MM-DD')` for local date-only arithmetic.
 */

export const VN_OFFSET_MINUTES = 7 * 60;
export const VN_OFFSET_MS = VN_OFFSET_MINUTES * 60 * 1000;
export const MS_PER_MINUTE = 60 * 1000;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function parseDateOnly(dateStr: string): { year: number; month: number; day: number } {
  const parts = dateStr.split('-').map(Number);
  return { year: parts[0], month: parts[1], day: parts[2] };
}

export function formatDateOnly(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function isValidDateOnly(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const { year, month, day } = parseDateOnly(dateStr);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function dateOnlyToUtcMs(dateStr: string): number {
  const { year, month, day } = parseDateOnly(dateStr);
  return Date.UTC(year, month - 1, day);
}

/**
 * Local midnight in Vietnam (UTC+7) as epoch milliseconds.
 */
export function vnDateStartMs(dateStr: string): number {
  return dateOnlyToUtcMs(dateStr) - VN_OFFSET_MS;
}

/**
 * Exclusive end of local day in Vietnam (next day 00:00+07:00).
 */
export function vnDateEndMs(dateStr: string): number {
  return vnDateStartMs(dateStr) + MS_PER_DAY;
}

export function addDaysToDateOnly(dateStr: string, days: number): string {
  const ms = dateOnlyToUtcMs(dateStr) + days * MS_PER_DAY;
  const d = new Date(ms);
  return formatDateOnly(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function diffDaysDateOnly(fromDate: string, toDate: string): number {
  return Math.round((dateOnlyToUtcMs(toDate) - dateOnlyToUtcMs(fromDate)) / MS_PER_DAY);
}

/**
 * ISO weekday: Monday = 1 ... Sunday = 7
 */
export function getIsoWeekday(dateStr: string): number {
  const d = new Date(dateOnlyToUtcMs(dateStr));
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  return day === 0 ? 7 : day;
}

export function getMondayOfWeek(dateStr: string): string {
  const weekday = getIsoWeekday(dateStr);
  return addDaysToDateOnly(dateStr, -(weekday - 1));
}

export function getWeekDates(weekStartMonday: string): string[] {
  const monday = getMondayOfWeek(weekStartMonday);
  return Array.from({ length: 7 }, (_, i) => addDaysToDateOnly(monday, i));
}

export function getIsoWeekNumber(dateStr: string): number {
  const { year, month, day } = parseDateOnly(dateStr);
  const d = new Date(Date.UTC(year, month - 1, day));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / 7);
}

export function parseTimeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTimeStr(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function toVietnamIso(dateStr: string, timeStr: string): string {
  const normalizedTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  return `${dateStr}T${normalizedTime}+07:00`;
}

export function msToVietnamIso(ms: number): string {
  const shifted = new Date(ms + VN_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = pad2(shifted.getUTCMonth() + 1);
  const d = pad2(shifted.getUTCDate());
  const hh = pad2(shifted.getUTCHours());
  const mm = pad2(shifted.getUTCMinutes());
  const ss = pad2(shifted.getUTCSeconds());
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`;
}

export function msToVnDateOnly(ms: number): string {
  const shifted = new Date(ms + VN_OFFSET_MS);
  return formatDateOnly(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

export function msToVnTimeStr(ms: number): string {
  const shifted = new Date(ms + VN_OFFSET_MS);
  return `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
}

export function parseEventTimeMs(isoOrDate: string, isAllDay: boolean): number {
  if (isAllDay || /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) {
    return vnDateStartMs(isoOrDate.slice(0, 10));
  }
  const parsed = Date.parse(isoOrDate);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function parseIsoToVnLocal(iso: string): {
  dateStr: string;
  timeStr: string;
  minutesOfDay: number;
  ms: number;
} {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return {
      dateStr: iso,
      timeStr: '00:00',
      minutesOfDay: 0,
      ms: vnDateStartMs(iso),
    };
  }
  const ms = Date.parse(iso);
  const shifted = new Date(ms + VN_OFFSET_MS);
  const dateStr = formatDateOnly(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  );
  const hh = shifted.getUTCHours();
  const mm = shifted.getUTCMinutes();
  return {
    dateStr,
    timeStr: `${pad2(hh)}:${pad2(mm)}`,
    minutesOfDay: hh * 60 + mm,
    ms,
  };
}

export function getVietnamNow(now: Date = new Date()): {
  dateStr: string;
  timeStr: string;
  hour: number;
  minutesOfDay: number;
  weekday: number;
  year: number;
  month: number;
  day: number;
  ms: number;
  iso: string;
} {
  const ms = now.getTime();
  const shifted = new Date(ms + VN_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const dateStr = formatDateOnly(year, month, day);
  return {
    dateStr,
    timeStr: `${pad2(hour)}:${pad2(minute)}`,
    hour,
    minutesOfDay: hour * 60 + minute,
    weekday: getIsoWeekday(dateStr),
    year,
    month,
    day,
    ms,
    iso: msToVietnamIso(ms),
  };
}

export function addMinutesToIso(dateStr: string, startTime: string, durationMinutes: number): {
  startIso: string;
  endIso: string;
} {
  const startIso = toVietnamIso(dateStr, startTime);
  const startMs = Date.parse(startIso);
  const endMs = startMs + durationMinutes * MS_PER_MINUTE;
  return {
    startIso,
    endIso: msToVietnamIso(endMs),
  };
}

export function getVietnameseGreeting(hour: number): string {
  if (hour < 12) return 'Chào buổi sáng!';
  if (hour < 18) return 'Chào buổi chiều!';
  return 'Chào buổi tối!';
}

const WEEKDAY_NAMES: Record<number, string> = {
  1: 'Thứ Hai',
  2: 'Thứ Ba',
  3: 'Thứ Tư',
  4: 'Thứ Năm',
  5: 'Thứ Sáu',
  6: 'Thứ Bảy',
  7: 'Chủ nhật',
};

const WEEKDAY_SHORT: Record<number, string> = {
  1: 'T2',
  2: 'T3',
  3: 'T4',
  4: 'T5',
  5: 'T6',
  6: 'T7',
  7: 'CN',
};

export function getVietnameseWeekday(isoWeekday: number): string {
  return WEEKDAY_NAMES[isoWeekday] ?? '';
}

export function getShortVietnameseWeekday(isoWeekday: number): string {
  return WEEKDAY_SHORT[isoWeekday] ?? '';
}

export function formatDateVi(dateStr: string): string {
  if (!isValidDateOnly(dateStr)) return dateStr;
  const { year, month, day } = parseDateOnly(dateStr);
  return `${pad2(day)}/${pad2(month)}/${year}`;
}

export function formatShortDateVi(dateStr: string): string {
  if (!isValidDateOnly(dateStr)) return dateStr;
  const { month, day } = parseDateOnly(dateStr);
  return `${pad2(day)}/${pad2(month)}`;
}

export function formatFullDateVi(dateStr: string): string {
  if (!isValidDateOnly(dateStr)) return dateStr;
  const { year, month, day } = parseDateOnly(dateStr);
  const wd = getVietnameseWeekday(getIsoWeekday(dateStr));
  return `${wd}, ${pad2(day)} tháng ${pad2(month)}, ${year}`;
}

export function formatWeekRangeVi(weekStart: string): string {
  const end = addDaysToDateOnly(weekStart, 6);
  const s = parseDateOnly(weekStart);
  const e = parseDateOnly(end);
  if (s.year !== e.year) {
    return `${pad2(s.day)}/${pad2(s.month)}/${s.year} – ${pad2(e.day)}/${pad2(e.month)}/${e.year}`;
  }
  if (s.month === e.month) {
    return `${pad2(s.day)} – ${pad2(e.day)} tháng ${pad2(e.month)}, ${e.year}`;
  }
  return `${pad2(s.day)}/${pad2(s.month)} – ${pad2(e.day)}/${pad2(e.month)}/${e.year}`;
}

export function formatDurationVi(minutes: number): string {
  const rounded = Math.round(minutes);
  if (rounded <= 0) return '0 phút';
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m} phút`;
  if (m === 0) return `${h} giờ`;
  return `${h}h ${m}m`;
}

export function formatDurationCompact(minutes: number): string {
  const rounded = Math.round(minutes);
  if (rounded <= 0) return '0h';
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
