import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, ShieldAlert, X } from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import { exportBackupJson } from '@/store/persistence';
import { getVietnamNow } from '@/domain/dateUtils';
import { isBackupReminderDue } from '@/domain/backupReminder';

export function BackupReminderBanner() {
  const navigate = useNavigate();
  const state = useAppStore();
  const markBackupCompleted = useAppStore((s) => s.markBackupCompleted);
  const snoozeBackupReminder = useAppStore((s) => s.snoozeBackupReminder);
  const showToast = useAppStore((s) => s.showToast);

  const hasContent =
    state.tasks.length > 0 ||
    state.events.length > 0 ||
    state.notes.length > 0 ||
    state.projects.length > 0;

  const reminder = useMemo(
    () => isBackupReminderDue(state.settings),
    [state.settings],
  );

  if (!hasContent || !reminder.due) return null;

  const handleQuickBackup = () => {
    const json = exportBackupJson({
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
    });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `weekflow-backup-${getVietnamNow().dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    markBackupCompleted('json');
    showToast('Đã xuất bản sao lưu JSON và cập nhật lịch nhắc', { type: 'success' });
  };

  return (
    <div
      role="status"
      className="mb-5 px-4 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--wf-warning) 10%, var(--wf-surface))',
        borderColor: 'color-mix(in srgb, var(--wf-warning) 40%, var(--wf-border))',
      }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <ShieldAlert
          className="w-4 h-4 shrink-0"
          strokeWidth={1.75}
          style={{ color: 'var(--wf-warning)' }}
        />
        <span className="truncate">
          {reminder.daysSinceLastBackup === null
            ? 'Dữ liệu đang lưu cục bộ trên trình duyệt — bạn chưa sao lưu lần nào.'
            : `Đã ${reminder.daysSinceLastBackup} ngày kể từ lần sao lưu gần nhất. Hãy sao lưu để tránh mất dữ liệu khi xóa cache.`}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleQuickBackup}
          className="wf-btn-primary h-7 px-2.5 text-xs inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          Sao lưu ngay
        </button>
        <button
          type="button"
          onClick={() => navigate('/settings?tab=backup')}
          className="wf-btn-secondary h-7 px-2.5 text-xs"
        >
          Cài đặt sao lưu
        </button>
        <button
          type="button"
          onClick={() => snoozeBackupReminder(24)}
          aria-label="Nhắc lại sao lưu sau 24 giờ"
          title="Nhắc lại sau 24 giờ"
          className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
          style={{ color: 'var(--wf-muted)' }}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
