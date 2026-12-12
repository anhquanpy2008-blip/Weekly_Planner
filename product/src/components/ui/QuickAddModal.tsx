import React, { useState } from 'react';
import { Calendar, CheckSquare, Clock, FileText } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useAppStore } from '@/store/appStore';
import { getVietnamNow, toVietnamIso } from '@/domain/dateUtils';
import type { Priority } from '@/domain/types';

type QuickTab = 'event' | 'task' | 'note' | 'log';

export function QuickAddModal() {
  const open = useAppStore((s) => s.quickAddModalOpen);
  const setOpen = useAppStore((s) => s.setQuickAddModalOpen);
  const categories = useAppStore((s) => s.categories);
  const projects = useAppStore((s) => s.projects);
  const selectedWeek = useAppStore((s) => s.selectedWeek);
  const defaultPriority = useAppStore((s) => s.settings.defaultTaskPriority);
  const addEvent = useAppStore((s) => s.addEvent);
  const addTask = useAppStore((s) => s.addTask);
  const addNote = useAppStore((s) => s.addNote);
  const addTimeLog = useAppStore((s) => s.addTimeLog);
  const showToast = useAppStore((s) => s.showToast);

  const today = getVietnamNow().dateStr;
  const defaultCatId = categories[0]?.id ?? 'work';

  const [tab, setTab] = useState<QuickTab>('event');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState(defaultCatId);
  const [date, setDate] = useState(today);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [priority, setPriority] = useState<Priority>(defaultPriority);
  const [projectId, setProjectId] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [error, setError] = useState('');

  const resetForm = () => {
    setTitle('');
    setNoteBody('');
    setError('');
  };

  const handleClose = () => {
    resetForm();
    setOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Vui lòng nhập tiêu đề.');
      return;
    }

    if (tab === 'event') {
      const startIso = toVietnamIso(date, startTime);
      const endIso = toVietnamIso(date, endTime);
      if (Date.parse(endIso) <= Date.parse(startIso)) {
        setError('Giờ kết thúc phải sau giờ bắt đầu.');
        return;
      }
      addEvent({
        title: trimmed,
        categoryId,
        allDay: false,
        start: startIso,
        end: endIso,
        busy: true,
      });
      showToast(`Đã thêm lịch "${trimmed}"`, { canUndo: true, type: 'success' });
      handleClose();
      return;
    }

    if (tab === 'task') {
      addTask({
        title: trimmed,
        categoryId,
        projectId: projectId || undefined,
        priority,
        status: 'todo',
        dueDate: date || undefined,
        plannedWeek: selectedWeek,
        subtasks: [],
        tags: [],
      });
      setProjectId('');
      showToast(`Đã thêm công việc "${trimmed}"`, { canUndo: true, type: 'success' });
      handleClose();
      return;
    }

    if (tab === 'note') {
      addNote({
        title: trimmed,
        body: noteBody,
        pinned: false,
        tags: [],
        date: today,
        week: selectedWeek,
      });
      showToast(`Đã lưu ghi chú "${trimmed}"`, { canUndo: true, type: 'success' });
      handleClose();
      return;
    }

    if (tab === 'log') {
      const startIso = toVietnamIso(date, startTime);
      const endIso = toVietnamIso(date, endTime);
      if (Date.parse(endIso) <= Date.parse(startIso)) {
        setError('Giờ kết thúc phải sau giờ bắt đầu.');
        return;
      }
      addTimeLog({
        categoryId,
        startAt: startIso,
        endAt: endIso,
        source: 'manual',
        note: trimmed,
      });
      showToast(`Đã ghi nhận thời gian thực tế`, { canUndo: true, type: 'success' });
      handleClose();
    }
  };

  const tabs: { id: QuickTab; label: string; icon: React.ReactNode }[] = [
    { id: 'event', label: 'Lịch trình', icon: <Calendar className="w-4 h-4" strokeWidth={1.5} /> },
    { id: 'task', label: 'Công việc', icon: <CheckSquare className="w-4 h-4" strokeWidth={1.5} /> },
    { id: 'note', label: 'Ghi chú', icon: <FileText className="w-4 h-4" strokeWidth={1.5} /> },
    { id: 'log', label: 'Log thực tế', icon: <Clock className="w-4 h-4" strokeWidth={1.5} /> },
  ];

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Tạo nhanh"
      subtitle="Thêm lịch trình, công việc, ghi chú hoặc thời gian thực tế"
    >
      <div className="wf-segmented grid grid-cols-2 sm:grid-cols-4 w-full mb-4" role="tablist">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(t.id);
                setError('');
              }}
              className="wf-segmented-item flex items-center justify-center gap-1.5 text-xs"
            >
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
            {tab === 'log' ? 'Nội dung phiên làm việc / học tập *' : 'Tiêu đề *'}
          </label>
          <input
            type="text"
            className="wf-input"
            placeholder={
              tab === 'event'
                ? 'VD: Họp nhóm dự án'
                : tab === 'task'
                  ? 'VD: Hoàn thành bài tập React'
                  : tab === 'note'
                    ? 'VD: Ý tưởng tuần mới'
                    : 'VD: Ôn tập tiếng Anh buổi sáng'
            }
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
        </div>

        {tab !== 'note' && (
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
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                {tab === 'task' ? 'Hạn hoàn thành (Deadline)' : 'Ngày'}
              </label>
              <input
                type="date"
                className="wf-input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>
        )}

        {(tab === 'event' || tab === 'log') && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Bắt đầu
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
                Kết thúc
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

        {tab === 'task' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Dự án (tùy chọn)
              </label>
              <select
                className="wf-input"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
              >
                <option value="">Không thuộc dự án</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Độ ưu tiên
              </label>
              <select
                className="wf-input"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
              >
                <option value="urgent">Khẩn cấp</option>
                <option value="high">Cao</option>
                <option value="medium">Trung bình</option>
                <option value="low">Thấp</option>
                <option value="none">Không ưu tiên</option>
              </select>
            </div>
          </div>
        )}

        {tab === 'note' && (
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Nội dung (hỗ trợ Markdown cơ bản)
            </label>
            <textarea
              className="wf-input min-h-[110px]"
              placeholder="Ghi lại ý tưởng, danh sách hoặc kế hoạch..."
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
            />
          </div>
        )}

        {error && (
          <p className="text-xs font-medium" style={{ color: 'var(--wf-danger)' }}>
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" onClick={handleClose} className="wf-btn-secondary px-4 py-2 text-sm">
            Hủy
          </button>
          <button type="submit" className="wf-btn-primary px-4 py-2 text-sm">
            Lưu
          </button>
        </div>
      </form>
    </Modal>
  );
}
