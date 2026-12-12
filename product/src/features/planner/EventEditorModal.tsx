import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Copy, Repeat, Trash2, Unlink } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useAppStore } from '@/store/appStore';
import type { MaterializedEvent } from '@/domain/types';
import {
  addDaysToDateOnly,
  getIsoWeekday,
  getVietnamNow,
  MS_PER_MINUTE,
  parseEventTimeMs,
  parseIsoToVnLocal,
  toVietnamIso,
} from '@/domain/dateUtils';
import { intervalsOverlap } from '@/domain/intervals';
import { materializeEventsForRange } from '@/domain/recurrence';

interface EventEditorModalProps {
  open: boolean;
  onClose: () => void;
  editingEvent?: MaterializedEvent | null;
  initialDate?: string;
  initialStartTime?: string;
  initialEndTime?: string;
  initialTaskId?: string;
  initialTitle?: string;
  initialCategoryId?: string;
}

const WEEKDAY_CHIPS = [
  { num: 1, label: 'T2' },
  { num: 2, label: 'T3' },
  { num: 3, label: 'T4' },
  { num: 4, label: 'T5' },
  { num: 5, label: 'T6' },
  { num: 6, label: 'T7' },
  { num: 7, label: 'CN' },
];

export function EventEditorModal({
  open,
  onClose,
  editingEvent,
  initialDate,
  initialStartTime,
  initialEndTime,
  initialTaskId,
  initialTitle,
  initialCategoryId,
}: EventEditorModalProps) {
  const categories = useAppStore((s) => s.categories);
  const tasks = useAppStore((s) => s.tasks);
  const events = useAppStore((s) => s.events);
  const weeklyRules = useAppStore((s) => s.weeklyRules);
  const eventExceptions = useAppStore((s) => s.eventExceptions);
  const templates = useAppStore((s) => s.templates);
  const assignments = useAppStore((s) => s.assignments);
  const templateExceptions = useAppStore((s) => s.templateExceptions);
  const manualHolidays = useAppStore((s) => s.manualHolidays);

  const addEvent = useAppStore((s) => s.addEvent);
  const updateEvent = useAppStore((s) => s.updateEvent);
  const deleteEvent = useAppStore((s) => s.deleteEvent);
  const duplicateEvent = useAppStore((s) => s.duplicateEvent);
  const addWeeklyRule = useAppStore((s) => s.addWeeklyRule);
  const updateWeeklyRule = useAppStore((s) => s.updateWeeklyRule);
  const deleteWeeklyRule = useAppStore((s) => s.deleteWeeklyRule);
  const upsertEventException = useAppStore((s) => s.upsertEventException);
  const upsertTemplateException = useAppStore((s) => s.upsertTemplateException);
  const unlinkTemplateDate = useAppStore((s) => s.unlinkTemplateDate);
  const showToast = useAppStore((s) => s.showToast);

  const today = getVietnamNow().dateStr;
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? 'work');
  const [allDay, setAllDay] = useState(false);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [busy, setBusy] = useState(true);
  const [taskId, setTaskId] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState('');

  // Recurrence fields
  const [isRecurring, setIsRecurring] = useState(false);
  const [weekdays, setWeekdays] = useState<number[]>([1]);
  const [intervalWeeks, setIntervalWeeks] = useState(1);
  const [untilDate, setUntilDate] = useState('');
  const [count, setCount] = useState('');
  const [skipConfirmedLeave, setSkipConfirmedLeave] = useState(false);

  // Scope for editing series / template
  const [editScope, setEditScope] = useState<'occurrence' | 'series'>('occurrence');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setEditScope('occurrence');

    if (editingEvent) {
      setTitle(editingEvent.title);
      setCategoryId(editingEvent.categoryId);
      setAllDay(editingEvent.allDay);
      setBusy(editingEvent.busy);
      setTaskId(editingEvent.taskId ?? '');
      setLocation(editingEvent.location ?? '');
      setDescription(editingEvent.description ?? '');
      setReminderMinutes(
        editingEvent.reminderMinutes !== undefined ? String(editingEvent.reminderMinutes) : '',
      );

      if (editingEvent.allDay) {
        const sDate = editingEvent.start.slice(0, 10);
        const eDateExcl = editingEvent.end.slice(0, 10);
        const eDateIncl = addDaysToDateOnly(eDateExcl, -1);
        setStartDate(sDate);
        setEndDate(eDateIncl >= sDate ? eDateIncl : sDate);
        setStartTime('09:00');
        setEndTime('10:00');
      } else {
        const sLoc = parseIsoToVnLocal(editingEvent.start);
        const eLoc = parseIsoToVnLocal(editingEvent.end);
        setStartDate(sLoc.dateStr);
        setEndDate(eLoc.dateStr);
        setStartTime(sLoc.timeStr);
        setEndTime(eLoc.timeStr);
      }

      if (editingEvent.sourceType === 'rule' && editingEvent.seriesId) {
        const rule = weeklyRules.find((r) => r.id === editingEvent.seriesId);
        if (rule) {
          setIsRecurring(true);
          setWeekdays(rule.weekdays);
          setIntervalWeeks(rule.intervalWeeks);
          setUntilDate(rule.untilDate ?? '');
          setCount(rule.count ? String(rule.count) : '');
          setSkipConfirmedLeave(Boolean(rule.skipConfirmedLeave));
        }
      } else {
        setIsRecurring(false);
      }
    } else {
      const d = initialDate ?? today;
      setTitle(initialTitle ?? '');
      setCategoryId(initialCategoryId ?? categories[0]?.id ?? 'work');
      setAllDay(false);
      setStartDate(d);
      setEndDate(d);
      setStartTime(initialStartTime ?? '09:00');
      setEndTime(initialEndTime ?? '10:30');
      setBusy(true);
      setTaskId(initialTaskId ?? '');
      setLocation('');
      setDescription('');
      setReminderMinutes('');
      setIsRecurring(false);
      setWeekdays([getIsoWeekday(d)]);
      setIntervalWeeks(1);
      setUntilDate('');
      setCount('');
      setSkipConfirmedLeave(false);
    }
  }, [
    open,
    editingEvent,
    initialDate,
    initialStartTime,
    initialEndTime,
    initialTaskId,
    initialTitle,
    initialCategoryId,
    categories,
    today,
    weeklyRules,
  ]);

  // Conflict preview
  const overlappingEvents = useMemo(() => {
    if (!open || allDay || !busy) return [];
    try {
      const sMs = Date.parse(toVietnamIso(startDate, startTime));
      const eMs = Date.parse(toVietnamIso(endDate, endTime));
      if (Number.isNaN(sMs) || Number.isNaN(eMs) || eMs <= sMs) return [];
      const mat = materializeEventsForRange(
        {
          events,
          weeklyRules,
          eventExceptions,
          templates,
          assignments,
          templateExceptions,
          confirmedLeaves: manualHolidays.filter((h) => h.type === 'confirmed_leave'),
        },
        startDate,
        endDate,
      );
      return mat.filter((ev) => {
        if (editingEvent && ev.id === editingEvent.id) return false;
        if (!ev.busy || ev.allDay) return false;
        return intervalsOverlap(
          { startMs: sMs, endMs: eMs },
          {
            startMs: parseEventTimeMs(ev.start, false),
            endMs: parseEventTimeMs(ev.end, false),
          },
        );
      });
    } catch {
      return [];
    }
  }, [
    open,
    allDay,
    busy,
    startDate,
    endDate,
    startTime,
    endTime,
    events,
    weeklyRules,
    eventExceptions,
    templates,
    assignments,
    templateExceptions,
    manualHolidays,
    editingEvent,
  ]);

  const toggleWeekday = (wd: number) => {
    setWeekdays((prev) =>
      prev.includes(wd) ? (prev.length > 1 ? prev.filter((x) => x !== wd) : prev) : [...prev, wd].sort(),
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Vui lòng nhập tiêu đề sự kiện.');
      return;
    }

    let startVal: string;
    let endVal: string;
    let durationMinutes = 60;

    if (allDay) {
      if (endDate < startDate) {
        setError('Ngày kết thúc không được trước ngày bắt đầu.');
        return;
      }
      startVal = startDate;
      endVal = addDaysToDateOnly(endDate, 1); // exclusive end date
    } else {
      startVal = toVietnamIso(startDate, startTime);
      endVal = toVietnamIso(endDate, endTime);
      const sMs = Date.parse(startVal);
      const eMs = Date.parse(endVal);
      if (Number.isNaN(sMs) || Number.isNaN(eMs) || eMs <= sMs) {
        setError('Thời gian kết thúc phải sau thời gian bắt đầu.');
        return;
      }
      durationMinutes = Math.round((eMs - sMs) / MS_PER_MINUTE);
    }

    const rem = reminderMinutes.trim() ? Number(reminderMinutes) : undefined;

    // Case 1: Editing existing rule occurrence
    if (editingEvent && editingEvent.sourceType === 'rule' && editingEvent.seriesId) {
      if (editScope === 'occurrence' && editingEvent.occurrenceDate) {
        upsertEventException({
          seriesId: editingEvent.seriesId,
          occurrenceDate: editingEvent.occurrenceDate,
          cancelled: false,
          override: {
            title: trimmed,
            categoryId,
            allDay,
            start: startVal,
            end: endVal,
            busy,
            taskId: taskId || undefined,
            location: location.trim() || undefined,
            description: description.trim() || undefined,
            reminderMinutes: rem,
          },
        });
        showToast('Đã cập nhật buổi lặp này', { canUndo: true, type: 'success' });
      } else {
        updateWeeklyRule(editingEvent.seriesId, {
          title: trimmed,
          categoryId,
          weekdays,
          intervalWeeks: Math.max(1, intervalWeeks),
          untilDate: untilDate || undefined,
          count: count ? Math.max(1, Number(count)) : undefined,
          localStartTime: startTime,
          durationMinutes,
          busy,
          taskId: taskId || undefined,
          location: location.trim() || undefined,
          description: description.trim() || undefined,
          skipConfirmedLeave,
        });
        showToast('Đã cập nhật toàn bộ chuỗi lịch lặp', { canUndo: true, type: 'success' });
      }
      onClose();
      return;
    }

    // Case 2: Editing template occurrence
    if (
      editingEvent &&
      editingEvent.sourceType === 'template' &&
      editingEvent.assignmentId &&
      editingEvent.occurrenceDate &&
      editingEvent.blockId
    ) {
      upsertTemplateException({
        assignmentId: editingEvent.assignmentId,
        date: editingEvent.occurrenceDate,
        blockId: editingEvent.blockId,
        cancelled: false,
        override: {
          title: trimmed,
          categoryId,
          start: startVal,
          end: endVal,
          busy,
          location: location.trim() || undefined,
          description: description.trim() || undefined,
        },
      });
      showToast('Đã cập nhật buổi này (ghi đè mẫu)', { canUndo: true, type: 'success' });
      onClose();
      return;
    }

    // Case 3: Editing standalone event
    if (editingEvent && editingEvent.sourceType === 'event') {
      updateEvent(editingEvent.id, {
        title: trimmed,
        categoryId,
        allDay,
        start: startVal,
        end: endVal,
        busy,
        taskId: taskId || undefined,
        location: location.trim() || undefined,
        description: description.trim() || undefined,
        reminderMinutes: rem,
      });
      showToast('Đã lưu thay đổi sự kiện', { canUndo: true, type: 'success' });
      onClose();
      return;
    }

    // Case 4: Creating new recurring weekly rule
    if (isRecurring && !allDay) {
      addWeeklyRule({
        title: trimmed,
        categoryId,
        weekdays: weekdays.length > 0 ? weekdays : [getIsoWeekday(startDate)],
        startDate,
        untilDate: untilDate || undefined,
        count: count ? Math.max(1, Number(count)) : undefined,
        intervalWeeks: Math.max(1, intervalWeeks),
        localStartTime: startTime,
        durationMinutes,
        busy,
        taskId: taskId || undefined,
        location: location.trim() || undefined,
        description: description.trim() || undefined,
        skipConfirmedLeave,
      });
      showToast(`Đã tạo lịch lặp "${trimmed}"`, { canUndo: true, type: 'success' });
      onClose();
      return;
    }

    // Case 5: Creating new standalone event
    addEvent({
      title: trimmed,
      categoryId,
      allDay,
      start: startVal,
      end: endVal,
      busy,
      taskId: taskId || undefined,
      location: location.trim() || undefined,
      description: description.trim() || undefined,
      reminderMinutes: rem,
    });
    showToast(`Đã thêm lịch "${trimmed}"`, { canUndo: true, type: 'success' });
    onClose();
  };

  const handleDelete = () => {
    if (!editingEvent) return;
    if (editingEvent.sourceType === 'event') {
      deleteEvent(editingEvent.id);
      showToast(`Đã xóa "${editingEvent.title}"`, { canUndo: true });
      onClose();
      return;
    }
    if (editingEvent.sourceType === 'rule' && editingEvent.seriesId) {
      if (editScope === 'series') {
        deleteWeeklyRule(editingEvent.seriesId);
        showToast('Đã xóa toàn bộ chuỗi lịch lặp', { canUndo: true });
      } else if (editingEvent.occurrenceDate) {
        upsertEventException({
          seriesId: editingEvent.seriesId,
          occurrenceDate: editingEvent.occurrenceDate,
          cancelled: true,
        });
        showToast('Đã xóa buổi lặp này', { canUndo: true });
      }
      onClose();
      return;
    }
    if (
      editingEvent.sourceType === 'template' &&
      editingEvent.assignmentId &&
      editingEvent.occurrenceDate &&
      editingEvent.blockId
    ) {
      upsertTemplateException({
        assignmentId: editingEvent.assignmentId,
        date: editingEvent.occurrenceDate,
        blockId: editingEvent.blockId,
        cancelled: true,
      });
      showToast('Đã ẩn buổi này khỏi ngày', { canUndo: true });
      onClose();
    }
  };

  const handleUnlinkTemplateDay = () => {
    if (
      !editingEvent ||
      editingEvent.sourceType !== 'template' ||
      !editingEvent.assignmentId ||
      !editingEvent.occurrenceDate
    ) {
      return;
    }
    const dayMat = materializeEventsForRange(
      {
        events: [],
        weeklyRules: [],
        eventExceptions: [],
        templates,
        assignments: assignments.filter((a) => a.id === editingEvent.assignmentId),
        templateExceptions,
      },
      editingEvent.occurrenceDate,
      editingEvent.occurrenceDate,
    );
    unlinkTemplateDate(editingEvent.assignmentId, editingEvent.occurrenceDate, dayMat);
    showToast('Đã tách ngày này thành các sự kiện độc lập', { canUndo: true });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingEvent ? 'Chỉnh sửa lịch trình' : 'Thêm lịch trình mới'}
      subtitle={
        editingEvent?.sourceType === 'rule'
          ? 'Sự kiện thuộc chuỗi lặp hàng tuần'
          : editingEvent?.sourceType === 'template'
            ? 'Sự kiện được tạo từ mẫu ngày liên kết'
            : undefined
      }
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSave} className="space-y-4">
        {editingEvent?.sourceType === 'rule' && (
          <div className="wf-card-muted p-3 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold">Phạm vi áp dụng:</span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="editScope"
                checked={editScope === 'occurrence'}
                onChange={() => setEditScope('occurrence')}
              />
              Chỉ buổi này ({editingEvent.occurrenceDate})
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="editScope"
                checked={editScope === 'series'}
                onChange={() => setEditScope('series')}
              />
              Toàn bộ chuỗi lặp
            </label>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
            Tiêu đề *
          </label>
          <input
            type="text"
            className="wf-input"
            placeholder="VD: Làm việc tại công ty, Tự học tiếng Anh..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Danh mục
            </label>
            <select
              className="wf-input"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-4 pb-2">
            <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={allDay}
                onChange={(e) => setAllDay(e.target.checked)}
              />
              Cả ngày
            </label>
            <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={busy}
                onChange={(e) => setBusy(e.target.checked)}
              />
              Tính là bận
            </label>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Ngày bắt đầu
            </label>
            <input
              type="date"
              className="wf-input"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Ngày kết thúc
            </label>
            <input
              type="date"
              className="wf-input"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>

        {!allDay && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Giờ bắt đầu (24h)
              </label>
              <input
                type="time"
                className="wf-input"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Giờ kết thúc (24h)
              </label>
              <input
                type="time"
                className="wf-input"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* Recurrence toggle for new events or series edit */}
        {((!editingEvent && !allDay) ||
          (editingEvent?.sourceType === 'rule' && editScope === 'series')) && (
          <div className="wf-card-muted p-3.5 space-y-3">
            <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={isRecurring}
                disabled={editingEvent?.sourceType === 'rule'}
                onChange={(e) => setIsRecurring(e.target.checked)}
              />
              <Repeat className="w-4 h-4" />
              Lặp lại hàng tuần
            </label>

            {isRecurring && (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_CHIPS.map((d) => {
                    const active = weekdays.includes(d.num);
                    return (
                      <button
                        key={d.num}
                        type="button"
                        onClick={() => toggleWeekday(d.num)}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--wf-primary)' : 'var(--wf-surface)',
                          color: active ? 'var(--wf-on-primary)' : 'var(--wf-text)',
                          borderColor: active ? 'var(--wf-primary)' : 'var(--wf-border)',
                        }}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] mb-1" style={{ color: 'var(--wf-muted)' }}>
                      Mỗi (tuần)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      className="wf-input"
                      value={intervalWeeks}
                      onChange={(e) => setIntervalWeeks(Math.max(1, Number(e.target.value) || 1))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] mb-1" style={{ color: 'var(--wf-muted)' }}>
                      Đến ngày (tùy chọn)
                    </label>
                    <input
                      type="date"
                      className="wf-input"
                      value={untilDate}
                      onChange={(e) => setUntilDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] mb-1" style={{ color: 'var(--wf-muted)' }}>
                      Số buổi tối đa
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      placeholder="VD: 12"
                      className="wf-input"
                      value={count}
                      onChange={(e) => setCount(e.target.value)}
                    />
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipConfirmedLeave}
                    onChange={(e) => setSkipConfirmedLeave(e.target.checked)}
                  />
                  Bỏ qua các ngày nghỉ đã xác nhận (Confirmed leave)
                </label>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Liên kết công việc (tùy chọn)
            </label>
            <select
              className="wf-input"
              value={taskId}
              onChange={(e) => setTaskId(e.target.value)}
            >
              <option value="">— Không liên kết —</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Địa điểm (tùy chọn)
            </label>
            <input
              type="text"
              className="wf-input"
              placeholder="VD: Phòng họp B, Thư viện..."
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Ghi chú chi tiết
            </label>
            <textarea
              className="wf-input min-h-[70px]"
              placeholder="Mô tả nội dung buổi làm việc / học tập..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Nhắc trước (phút)
            </label>
            <input
              type="number"
              min={0}
              max={1440}
              placeholder="VD: 15"
              className="wf-input"
              value={reminderMinutes}
              onChange={(e) => setReminderMinutes(e.target.value)}
            />
          </div>
        </div>

        {overlappingEvents.length > 0 && (
          <div
            className="flex items-start gap-2.5 p-3 rounded-xl border text-xs"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--wf-warning) 12%, transparent)',
              borderColor: 'var(--wf-warning)',
              color: 'var(--wf-text)',
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--wf-warning)' }} />
            <div>
              <div className="font-semibold">Cảnh báo trùng lịch ({overlappingEvents.length})</div>
              <div style={{ color: 'var(--wf-muted)' }}>
                Trùng thời gian với: {overlappingEvents.map((e) => e.title).join(', ')}. Bạn vẫn có
                thể lưu nếu muốn giữ cả hai.
              </div>
            </div>
          </div>
        )}

        {error && (
          <p className="text-xs font-medium" style={{ color: 'var(--wf-danger)' }}>
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--wf-border)' }}>
          <div className="flex items-center gap-2">
            {editingEvent && (
              <button
                type="button"
                onClick={handleDelete}
                className="wf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
                style={{ color: 'var(--wf-danger)', borderColor: 'var(--wf-danger)' }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {editingEvent.sourceType === 'rule' && editScope === 'series'
                  ? 'Xóa chuỗi'
                  : 'Xóa'}
              </button>
            )}
            {editingEvent?.sourceType === 'event' && (
              <button
                type="button"
                onClick={() => {
                  duplicateEvent(editingEvent.id);
                  showToast(`Đã nhân bản "${editingEvent.title}"`, { canUndo: true });
                  onClose();
                }}
                className="wf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                Nhân bản
              </button>
            )}
            {editingEvent?.sourceType === 'template' && (
              <button
                type="button"
                onClick={handleUnlinkTemplateDay}
                className="wf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Unlink className="w-3.5 h-3.5" />
                Tách ngày khỏi mẫu
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="wf-btn-secondary px-4 py-2 text-sm">
              Hủy
            </button>
            <button type="submit" className="wf-btn-primary px-4 py-2 text-sm">
              {editingEvent ? 'Lưu thay đổi' : 'Thêm vào lịch'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
