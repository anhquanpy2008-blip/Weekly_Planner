import React, { useRef, useState } from 'react';
import {
  Bell,
  Download,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import type { PersistedAppData } from '@/domain/types';
import {
  exportBackupJson,
  parseAndValidateBackupJson,
  type BackupImportPreview,
} from '@/store/persistence';
import { formatDateVi, getVietnamNow, parseIsoToVnLocal } from '@/domain/dateUtils';
import { Modal } from '@/components/ui/Modal';

export function BackupSection() {
  const state = useAppStore();
  const restoreBackup = useAppStore((s) => s.restoreBackup);
  const resetToDemo = useAppStore((s) => s.resetToDemo);
  const clearAllData = useAppStore((s) => s.clearAllData);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const markBackupCompleted = useAppStore((s) => s.markBackupCompleted);
  const showToast = useAppStore((s) => s.showToast);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState('');
  const [pendingImport, setPendingImport] = useState<BackupImportPreview | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmDemoOpen, setConfirmDemoOpen] = useState(false);

  const getCurrentPersistedSnapshot = (): PersistedAppData => ({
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

  const handleExport = () => {
    const json = exportBackupJson(getCurrentPersistedSnapshot());
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `weekflow-backup-${getVietnamNow().dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    markBackupCompleted('json');
    showToast('Đã tải xuống bản sao lưu JSON', { type: 'success' });
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError('');
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = parseAndValidateBackupJson(String(reader.result ?? ''));
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      setPendingImport(result.preview);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const formatIsoLabel = (iso?: string) => {
    if (!iso) return 'Chưa từng thực hiện';
    try {
      const loc = parseIsoToVnLocal(iso);
      return `${formatDateVi(loc.dateStr)} · ${loc.timeStr}`;
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-5">
      {/* Row 1: JSON Backup & Periodic Reminder */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="wf-card p-5 space-y-4">
          <h2 className="text-[15px] font-medium">Sao lưu &amp; Khôi phục JSON</h2>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--wf-muted)' }}>
            WeekFlow lưu dữ liệu cục bộ trên trình duyệt hiện tại (<code>localStorage</code>). Xuất
            tệp JSON để lưu trữ an toàn hoặc chuyển sang máy khác bất cứ lúc nào.
          </p>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="wf-btn-primary px-4 py-2.5 text-sm inline-flex items-center gap-2"
            >
              <Download size={16} />
              Xuất bản sao lưu (.json)
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="wf-btn-secondary px-4 py-2.5 text-sm inline-flex items-center gap-2"
            >
              <Upload size={16} />
              Nhập bản sao lưu (.json)
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={handleImportFile}
            />
          </div>

          {importError && (
            <div
              className="p-3 rounded-xl border text-xs"
              style={{
                borderColor: 'var(--wf-danger)',
                color: 'var(--wf-danger)',
                backgroundColor: 'color-mix(in srgb, var(--wf-danger) 10%, transparent)',
              }}
              role="alert"
            >
              {importError} (Dữ liệu hiện tại của bạn vẫn được giữ nguyên an toàn.)
            </div>
          )}
        </div>

        {/* Periodic Backup Reminder */}
        <div className="wf-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-medium flex items-center gap-2">
              <Bell className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--wf-primary)' }} />
              Tự nhắc sao lưu định kỳ
            </h2>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={state.settings.backupReminderEnabled !== false}
                onChange={(e) =>
                  updateSettings({ backupReminderEnabled: e.target.checked })
                }
              />
              <span>Bật nhắc nhở</span>
            </label>
          </div>

          <div className="space-y-2.5 text-xs">
            <div
              className="flex items-center justify-between py-1.5 border-b"
              style={{ borderColor: 'var(--wf-border)' }}
            >
              <span style={{ color: 'var(--wf-muted)' }}>Lần sao lưu gần nhất</span>
              <span className="wf-mono font-medium">
                {formatIsoLabel(state.settings.lastBackupAt)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <label htmlFor="backup-interval" style={{ color: 'var(--wf-muted)' }}>
                Chu kỳ nhắc sao lưu
              </label>
              <select
                id="backup-interval"
                className="wf-input h-9 w-48 py-1.5 text-xs"
                value={state.settings.backupReminderIntervalDays ?? 7}
                disabled={state.settings.backupReminderEnabled === false}
                onChange={(e) =>
                  updateSettings({ backupReminderIntervalDays: Number(e.target.value) || 7 })
                }
              >
                <option value={3}>Mỗi 3 ngày</option>
                <option value={7}>Mỗi 7 ngày (Khuyên dùng)</option>
                <option value={14}>Mỗi 14 ngày</option>
                <option value={30}>Mỗi 30 ngày</option>
              </select>
            </div>
          </div>

          <p className="text-xs leading-relaxed" style={{ color: 'var(--wf-muted)' }}>
            Khi quá chu kỳ đã chọn, WeekFlow sẽ hiển thị thanh nhắc nhẹ ở đầu trang với nút sao lưu
            1 chạm để tránh mất dữ liệu khi xóa cache trình duyệt.
          </p>
        </div>
      </div>

      {/* Row 2: Reset & Clear Data */}
      <div className="wf-card p-5 space-y-4 max-w-2xl">
        <h2 className="text-[15px] font-medium flex items-center gap-2">
          <ShieldAlert className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--wf-warning)' }} />
          Đặt lại &amp; Xóa dữ liệu
        </h2>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--wf-muted)' }}>
          Các thao tác này ảnh hưởng trực tiếp đến dữ liệu hiện có trong trình duyệt. Bạn nên xuất
          bản sao lưu JSON trước khi thực hiện.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setConfirmDemoOpen(true)}
            className="wf-btn-secondary px-4 py-2 text-sm inline-flex items-center gap-1.5"
          >
            <RotateCcw size={15} />
            Khôi phục dữ liệu mẫu
          </button>
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="wf-btn-danger px-4 py-2 text-sm inline-flex items-center gap-1.5"
          >
            <Trash2 size={15} />
            Xóa toàn bộ dữ liệu
          </button>
        </div>
      </div>

      {/* Import Preview Confirmation Modal */}
      <Modal
        open={Boolean(pendingImport)}
        onClose={() => setPendingImport(null)}
        title="Xác nhận khôi phục bản sao lưu"
        subtitle="Kiểm tra số lượng dữ liệu trước khi thay thế dữ liệu hiện tại."
      >
        {pendingImport && (
          <div className="space-y-4">
            <div
              className="p-4 rounded-xl border grid grid-cols-2 gap-2 text-sm"
              style={{
                backgroundColor: 'var(--wf-surface-muted)',
                borderColor: 'var(--wf-border)',
              }}
            >
              <div>
                Sự kiện: <strong>{pendingImport.counts.events}</strong>
              </div>
              <div>
                Công việc: <strong>{pendingImport.counts.tasks}</strong>
              </div>
              <div>
                Dự án: <strong>{pendingImport.counts.projects}</strong>
              </div>
              <div>
                Ghi chú: <strong>{pendingImport.counts.notes}</strong>
              </div>
              <div>
                Mục tiêu: <strong>{pendingImport.counts.goals}</strong>
              </div>
              <div>
                Nhật ký thời gian: <strong>{pendingImport.counts.timeLogs}</strong>
              </div>
              <div>
                Theme tùy chỉnh: <strong>{pendingImport.counts.themes}</strong>
              </div>
            </div>
            <div className="flex justify-end gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleExport}
                className="wf-btn-secondary px-3 py-2 text-xs mr-auto"
              >
                Sao lưu dữ liệu hiện tại trước
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="wf-btn-secondary px-4 py-2 text-sm"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  restoreBackup(pendingImport.data);
                  setPendingImport(null);
                  showToast('Đã khôi phục toàn bộ dữ liệu từ bản sao lưu', {
                    canUndo: true,
                    type: 'success',
                  });
                }}
                className="wf-btn-primary px-4 py-2 text-sm"
              >
                Xác nhận khôi phục
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Reset Demo Modal */}
      <Modal
        open={confirmDemoOpen}
        onClose={() => setConfirmDemoOpen(false)}
        title="Khôi phục dữ liệu mẫu?"
        subtitle="Toàn bộ sự kiện, công việc, dự án, mục tiêu và ghi chú hiện tại sẽ được thay thế bằng bộ dữ liệu mẫu cho tuần hiện tại."
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDemoOpen(false)}
            className="wf-btn-secondary px-4 py-2 text-sm"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={() => {
              resetToDemo();
              setConfirmDemoOpen(false);
              showToast('Đã khôi phục dữ liệu mẫu cho tuần hiện tại', { canUndo: true });
            }}
            className="wf-btn-primary px-4 py-2 text-sm"
          >
            Đồng ý khôi phục
          </button>
        </div>
      </Modal>

      {/* Confirm Clear All Modal */}
      <Modal
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Xóa toàn bộ dữ liệu?"
        subtitle="Tất cả lịch trình, công việc, dự án, ghi chú, mục tiêu và nhật ký thời gian sẽ bị xóa trắng và không tự tạo lại dữ liệu mẫu."
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmClearOpen(false)}
            className="wf-btn-secondary px-4 py-2 text-sm"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={() => {
              clearAllData();
              setConfirmClearOpen(false);
              showToast('Đã xóa trắng toàn bộ dữ liệu', { canUndo: true });
            }}
            className="wf-btn-danger px-4 py-2 text-sm"
          >
            Xóa toàn bộ
          </button>
        </div>
      </Modal>
    </div>
  );
}
