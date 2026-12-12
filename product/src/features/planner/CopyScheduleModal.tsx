import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarRange, Copy, Link2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useAppStore } from '@/store/appStore';
import type { ConflictPolicy } from '@/domain/types';
import {
  addDaysToDateOnly,
  formatShortDateVi,
  formatWeekRangeVi,
  getIsoWeekday,
  getMondayOfWeek,
  getVietnameseWeekday,
  getWeekDates,
} from '@/domain/dateUtils';
import {
  createDayTemplateFromEvents,
  getEventsOwnedByDate,
  planCopyDay,
  planCopyWeek,
} from '@/domain/copy';

interface CopyScheduleModalProps {
  open: boolean;
  onClose: () => void;
  currentWeekStart: string;
}

export function CopyScheduleModal({ open, onClose, currentWeekStart }: CopyScheduleModalProps) {
  const events = useAppStore((s) => s.events);
  const weeklyRules = useAppStore((s) => s.weeklyRules);
  const eventExceptions = useAppStore((s) => s.eventExceptions);
  const templates = useAppStore((s) => s.templates);
  const assignments = useAppStore((s) => s.assignments);
  const templateExceptions = useAppStore((s) => s.templateExceptions);
  const manualHolidays = useAppStore((s) => s.manualHolidays);

  const applyCopyPlan = useAppStore((s) => s.applyCopyPlan);
  const addTemplate = useAppStore((s) => s.addTemplate);
  const addAssignment = useAppStore((s) => s.addAssignment);
  const showToast = useAppStore((s) => s.showToast);

  const weekDates = useMemo(() => getWeekDates(currentWeekStart), [currentWeekStart]);
  const nextWeekStart = useMemo(() => addDaysToDateOnly(currentWeekStart, 7), [currentWeekStart]);

  const [scope, setScope] = useState<'day' | 'week'>('day');
  const [sourceDate, setSourceDate] = useState(weekDates[0]);
  const [targetDates, setTargetDates] = useState<string[]>(weekDates.slice(1, 5));
  const [extraTargetDate, setExtraTargetDate] = useState('');
  const [copyMode, setCopyMode] = useState<'independent' | 'linked'>('independent');
  const [templateName, setTemplateName] = useState('Mẫu ngày làm việc');
  const [policy, setPolicy] = useState<ConflictPolicy>('skip');
  const [keepTaskLink, setKeepTaskLink] = useState(false);

  // Copy week state
  const [targetWeekStart, setTargetWeekStart] = useState(nextWeekStart);

  useEffect(() => {
    if (!open) return;
    setSourceDate(weekDates[0]);
    setTargetDates(weekDates.slice(1, 5));
    setTargetWeekStart(addDaysToDateOnly(currentWeekStart, 7));
    setPolicy('skip');
    setCopyMode('independent');
  }, [open, currentWeekStart, weekDates]);

  const matInput = useMemo(
    () => ({
      events,
      weeklyRules,
      eventExceptions,
      templates,
      assignments,
      templateExceptions,
      confirmedLeaves: manualHolidays.filter((h) => h.type === 'confirmed_leave'),
    }),
    [events, weeklyRules, eventExceptions, templates, assignments, templateExceptions, manualHolidays],
  );

  const sourceDayEvents = useMemo(
    () => getEventsOwnedByDate(matInput, sourceDate),
    [matInput, sourceDate],
  );

  const preview = useMemo(() => {
    if (scope === 'day') {
      return planCopyDay(matInput, sourceDate, targetDates, { policy, keepTaskLink });
    }
    return planCopyWeek(matInput, currentWeekStart, targetWeekStart, { policy, keepTaskLink });
  }, [matInput, scope, sourceDate, targetDates, currentWeekStart, targetWeekStart, policy, keepTaskLink]);

  const toggleTargetDate = (d: string) => {
    if (d === sourceDate) return;
    setTargetDates((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()));
  };

  const addExtraDate = () => {
    if (!extraTargetDate || extraTargetDate === sourceDate) return;
    if (!targetDates.includes(extraTargetDate)) {
      setTargetDates((prev) => [...prev, extraTargetDate].sort());
    }
    setExtraTargetDate('');
  };

  const handleConfirm = () => {
    if (scope === 'day' && copyMode === 'linked') {
      if (sourceDayEvents.length === 0) {
        showToast('Ngày nguồn không có lịch nào để tạo mẫu.', { type: 'warning' });
        return;
      }
      const tpl = createDayTemplateFromEvents(templateName.trim() || 'Mẫu ngày mới', sourceDayEvents);
      addTemplate(tpl);
      const selectedWeekdays = Array.from(
        new Set([sourceDate, ...targetDates].map((d) => getIsoWeekday(d))),
      ).sort();
      addAssignment({
        templateId: tpl.id,
        weekdays: selectedWeekdays,
        startDate: currentWeekStart,
      });
      showToast(`Đã tạo mẫu "${tpl.name}" và liên kết cho ${selectedWeekdays.length} thứ trong tuần`, {
        canUndo: true,
        type: 'success',
      });
      onClose();
      return;
    }

    if (preview.newEvents.length === 0 && preview.replacedCount === 0) {
      showToast('Không có sự kiện mới nào được sao chép.', { type: 'warning' });
      return;
    }

    const label =
      scope === 'day'
        ? `Sao chép lịch ngày ${formatShortDateVi(sourceDate)} sang ${targetDates.length} ngày`
        : `Sao chép tuần ${formatWeekRangeVi(currentWeekStart)}`;
    applyCopyPlan(preview, label);
    showToast(
      `Đã sao chép ${preview.newEvents.length} hoạt động${
        preview.skippedCount > 0 ? ` · bỏ qua ${preview.skippedCount} trùng` : ''
      }${preview.replacedCount > 0 ? ` · thay thế ${preview.replacedCount}` : ''}`,
      { canUndo: true, type: 'success' },
    );
    onClose();
  };

  const isSelfWeek = getMondayOfWeek(targetWeekStart) === getMondayOfWeek(currentWeekStart);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Sao chép lịch trình"
      subtitle="Chọn ngày hoặc tuần đích và cách xử lý lịch trùng."
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        {/* Scope Switch */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setScope('day')}
            className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-sm font-medium border cursor-pointer"
            style={{
              backgroundColor: scope === 'day' ? 'var(--wf-primary)' : 'var(--wf-surface-muted)',
              color: scope === 'day' ? 'var(--wf-on-primary)' : 'var(--wf-text)',
              borderColor: scope === 'day' ? 'var(--wf-primary)' : 'var(--wf-border)',
            }}
          >
            <Copy className="w-4 h-4" />
            Sao chép theo ngày
          </button>
          <button
            type="button"
            onClick={() => setScope('week')}
            className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-sm font-medium border cursor-pointer"
            style={{
              backgroundColor: scope === 'week' ? 'var(--wf-primary)' : 'var(--wf-surface-muted)',
              color: scope === 'week' ? 'var(--wf-on-primary)' : 'var(--wf-text)',
              borderColor: scope === 'week' ? 'var(--wf-primary)' : 'var(--wf-border)',
            }}
          >
            <CalendarRange className="w-4 h-4" />
            Sao chép cả tuần
          </button>
        </div>

        {scope === 'day' ? (
          <>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Sao chép từ</label>
              <select
                className="wf-input"
                value={sourceDate}
                onChange={(e) => {
                  const nextSrc = e.target.value;
                  setSourceDate(nextSrc);
                  setTargetDates((prev) => prev.filter((d) => d !== nextSrc));
                }}
              >
                {weekDates.map((d) => (
                  <option key={d} value={d}>
                    {getVietnameseWeekday(getIsoWeekday(d))} · {formatShortDateVi(d)}
                  </option>
                ))}
              </select>
              <p className="text-[11px] mt-1" style={{ color: 'var(--wf-muted)' }}>
                Tìm thấy {sourceDayEvents.length} hoạt động trong ngày nguồn (không bao gồm ngày lễ).
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Sao chép sang</label>
              <div className="grid grid-cols-2 gap-2">
                {weekDates.map((d) => {
                  const isSelf = d === sourceDate;
                  const checked = targetDates.includes(d);
                  return (
                    <label
                      key={d}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs ${
                        isSelf ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                      }`}
                      style={{
                        borderColor: checked ? 'var(--wf-primary)' : 'var(--wf-border)',
                        backgroundColor: checked ? 'var(--wf-surface-muted)' : 'var(--wf-surface)',
                      }}
                    >
                      <input
                        type="checkbox"
                        disabled={isSelf}
                        checked={checked}
                        onChange={() => toggleTargetDate(d)}
                      />
                      <span>
                        {getVietnameseWeekday(getIsoWeekday(d))} {formatShortDateVi(d)}
                      </span>
                    </label>
                  );
                })}
              </div>

              {/* Add date from another week */}
              <div className="flex items-center gap-2 mt-2.5">
                <input
                  type="date"
                  className="wf-input text-xs"
                  value={extraTargetDate}
                  onChange={(e) => setExtraTargetDate(e.target.value)}
                  aria-label="Thêm ngày đích khác tuần"
                />
                <button
                  type="button"
                  onClick={addExtraDate}
                  className="wf-btn-secondary px-3 py-2 text-xs shrink-0"
                >
                  + Thêm ngày
                </button>
              </div>
              {targetDates.filter((d) => !weekDates.includes(d)).length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {targetDates
                    .filter((d) => !weekDates.includes(d))
                    .map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => toggleTargetDate(d)}
                        className="text-xs px-2 py-1 rounded-lg border cursor-pointer"
                        style={{
                          backgroundColor: 'var(--wf-surface-muted)',
                          borderColor: 'var(--wf-border)',
                        }}
                      >
                        {formatShortDateVi(d)} ×
                      </button>
                    ))}
                </div>
              )}
            </div>

            <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--wf-border)' }}>
              <label className="block text-xs font-semibold">Chế độ sao chép</label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="copyMode"
                  checked={copyMode === 'independent'}
                  onChange={() => setCopyMode('independent')}
                />
                <span>Bản sao độc lập (sửa từng ngày không ảnh hưởng nhau)</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="copyMode"
                  checked={copyMode === 'linked'}
                  onChange={() => setCopyMode('linked')}
                />
                <span className="inline-flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5" /> Liên kết với mẫu lịch chung
                </span>
              </label>
              {copyMode === 'linked' && (
                <input
                  type="text"
                  className="wf-input text-sm mt-1"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="Tên mẫu lịch (VD: Lịch hành chính T2–T6)"
                />
              )}
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="wf-card-muted p-3 text-xs">
              <div className="font-semibold">Tuần nguồn:</div>
              <div>{formatWeekRangeVi(currentWeekStart)}</div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Chọn ngày bất kỳ thuộc tuần đích
              </label>
              <input
                type="date"
                className="wf-input"
                value={targetWeekStart}
                onChange={(e) => setTargetWeekStart(getMondayOfWeek(e.target.value))}
              />
              <p className="text-xs mt-1" style={{ color: isSelfWeek ? 'var(--wf-danger)' : 'var(--wf-muted)' }}>
                {isSelfWeek
                  ? 'Không thể tự sao chép tuần hiện tại lên chính nó. Vui lòng chọn tuần khác.'
                  : `Tuần đích: ${formatWeekRangeVi(targetWeekStart)}`}
              </p>
            </div>
          </div>
        )}

        {/* Conflict Policy */}
        {copyMode === 'independent' && (
          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Khi trùng lịch</label>
              <select
                className="wf-input"
                value={policy}
                onChange={(e) => setPolicy(e.target.value as ConflictPolicy)}
              >
                <option value="skip">Bỏ qua hoạt động trùng (Khuyên dùng)</option>
                <option value="replace">Thay thế chỉ các hoạt động bị trùng</option>
                <option value="keep">Giữ cả hai (có cảnh báo trùng)</option>
              </select>
            </div>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={keepTaskLink}
                onChange={(e) => setKeepTaskLink(e.target.checked)}
              />
              Giữ liên kết tới công việc gốc (không nhân bản công việc)
            </label>
          </div>
        )}

        {/* Preview Box */}
        <div className="wf-card-muted p-3.5 text-xs space-y-1.5">
          {copyMode === 'linked' && scope === 'day' ? (
            <>
              <div className="font-semibold">
                Xem trước: Tạo mẫu "{templateName || 'Mẫu ngày mới'}" · {sourceDayEvents.length} khung giờ
              </div>
              <div style={{ color: 'var(--wf-muted)' }}>
                Áp dụng lặp cho các thứ đã chọn. Sửa mẫu sẽ cập nhật đồng bộ tất cả ngày liên kết.
              </div>
            </>
          ) : (
            <>
              <div className="font-semibold">
                Xem trước: {scope === 'day' ? `${targetDates.length} ngày đích · ` : ''}
                {preview.newEvents.length} hoạt động sẽ được tạo
              </div>
              <div style={{ color: 'var(--wf-muted)' }}>
                {preview.conflictWarnings.length === 0
                  ? 'Không phát hiện xung đột lịch trình.'
                  : `Phát hiện ${preview.conflictWarnings.length} xung đột · Bỏ qua: ${preview.skippedCount} · Thay thế: ${preview.replacedCount}`}
              </div>
              {preview.conflictWarnings.length > 0 && (
                <div className="pt-1 space-y-1 max-h-24 overflow-y-auto">
                  {preview.conflictWarnings.slice(0, 5).map((w, idx) => (
                    <div key={idx} className="flex items-center gap-1.5" style={{ color: 'var(--wf-warning)' }}>
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {formatShortDateVi(w.targetDate)}: "{w.incomingTitle}" trùng với "{w.existing.title}"
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="wf-btn-secondary px-4 py-2 text-sm">
            Hủy
          </button>
          <button
            type="button"
            disabled={scope === 'week' && isSelfWeek}
            onClick={handleConfirm}
            className="wf-btn-primary px-5 py-2 text-sm"
          >
            Sao chép
          </button>
        </div>
      </div>
    </Modal>
  );
}
