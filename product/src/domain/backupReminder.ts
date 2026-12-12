import type { AppSettings } from './types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function isBackupReminderDue(
  settings: Pick<
    AppSettings,
    | 'backupReminderEnabled'
    | 'backupReminderIntervalDays'
    | 'lastBackupAt'
    | 'backupReminderSnoozedUntil'
  >,
  nowMs: number = Date.now(),
): { due: boolean; daysSinceLastBackup: number | null } {
  if (settings.backupReminderEnabled === false) {
    return { due: false, daysSinceLastBackup: null };
  }
  if (settings.backupReminderSnoozedUntil) {
    const snoozeMs = Date.parse(settings.backupReminderSnoozedUntil);
    if (!Number.isNaN(snoozeMs) && snoozeMs > nowMs) {
      return { due: false, daysSinceLastBackup: null };
    }
  }
  if (!settings.lastBackupAt) {
    return { due: true, daysSinceLastBackup: null };
  }
  const lastMs = Date.parse(settings.lastBackupAt);
  if (Number.isNaN(lastMs)) {
    return { due: true, daysSinceLastBackup: null };
  }
  const intervalDays = Math.max(1, settings.backupReminderIntervalDays ?? 7);
  const diffDays = Math.floor((nowMs - lastMs) / MS_PER_DAY);
  return {
    due: nowMs - lastMs >= intervalDays * MS_PER_DAY,
    daysSinceLastBackup: Math.max(0, diffDays),
  };
}
