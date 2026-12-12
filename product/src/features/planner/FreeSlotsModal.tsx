import { useMemo, useState } from 'react';
import { Clock, Sparkles } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useAppStore } from '@/store/appStore';
import {
  formatDurationVi,
  getVietnamNow,
  MS_PER_MINUTE,
  parseIsoToVnLocal,
  msToVietnamIso,
} from '@/domain/dateUtils';
import { findFreeSlotsForDay } from '@/domain/intervals';
import { materializeEventsForRange } from '@/domain/recurrence';

interface FreeSlotsModalProps {
  open: boolean;
  onClose: () => void;
  initialDate?: string;
  initialTaskId?: string;
  onSelectSlot: (slot: { date: string; startTime: string; endTime: string; taskId?: string }) => void;
}

export function FreeSlotsModal({
  open,
  onClose,
  initialDate,
  initialTaskId,
  onSelectSlot,
}: FreeSlotsModalProps) {
  const events = useAppStore((s) => s.events);
  const weeklyRules = useAppStore((s) => s.weeklyRules);
  const eventExceptions = useAppStore((s) => s.eventExceptions);
  const templates = useAppStore((s) => s.templates);
  const assignments = useAppStore((s) => s.assignments);
  const templateExceptions = useAppStore((s) => s.templateExceptions);
  const manualHolidays = useAppStore((s) => s.manualHolidays);
  const availability = useAppStore((s) => s.settings.availability);
  const tasks = useAppStore((s) => s.tasks);

  const today = getVietnamNow().dateStr;
  const [date, setDate] = useState(initialDate ?? today);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [breakMinutes, setBreakMinutes] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState(initialTaskId ?? '');

  const slots = useMemo(() => {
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
      date,
      date,
    );
    const now = getVietnamNow();
    return findFreeSlotsForDay(date, availability, mat, durationMinutes, {
      nowMs: date === now.dateStr ? now.ms : undefined,
      breakBufferMinutes: breakMinutes,
      confirmedLeaves: manualHolidays.filter((h) => h.type === 'confirmed_leave'),
    });
  }, [
    date,
    durationMinutes,
    breakMinutes,
    events,
    weeklyRules,
    eventExceptions,
    templates,
    assignments,
    templateExceptions,
    manualHolidays,
    availability,
  ]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tìm khung giờ trống"
      subtitle="Tính toán tự động từ khung giờ khả dụng và lịch bận thực tế."
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Chọn ngày
            </label>
            <input
              type="date"
              className="wf-input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Thời lượng cần (phút)
            </label>
            <select
              className="wf-input"
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
            >
              <option value={30}>30 phút</option>
              <option value={45}>45 phút</option>
              <option value={60}>1 giờ</option>
              <option value={90}>1 giờ 30 phút</option>
              <option value={120}>2 giờ</option>
              <option value={180}>3 giờ</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Nghỉ đệm (phút)
            </label>
            <select
              className="wf-input"
              value={breakMinutes}
              onChange={(e) => setBreakMinutes(Number(e.target.value))}
            >
              <option value={0}>Không cần đệm</option>
              <option value={10}>10 phút</option>
              <option value={15}>15 phút</option>
              <option value={30}>30 phút</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
            Xếp lịch cho công việc (tùy chọn)
          </label>
          <select
            className="wf-input"
            value={selectedTaskId}
            onChange={(e) => setSelectedTaskId(e.target.value)}
          >
            <option value="">— Chọn công việc để gắn kèm —</option>
            {tasks
              .filter((t) => t.status !== 'done')
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
          </select>
        </div>

        <div className="space-y-2 max-h-64 overflow-y-auto">
          {slots.length === 0 ? (
            <div className="wf-card-muted p-4 text-center text-xs" style={{ color: 'var(--wf-muted)' }}>
              Không tìm thấy khoảng trống liên tục đủ {formatDurationVi(durationMinutes)} trong ngày này.
            </div>
          ) : (
            slots.map((slot, idx) => {
              const startLocal = parseIsoToVnLocal(msToVietnamIso(slot.startMs));
              const endLocal = parseIsoToVnLocal(msToVietnamIso(slot.endMs));
              const suggestedEndIso = msToVietnamIso(
                Math.min(slot.endMs, slot.startMs + durationMinutes * MS_PER_MINUTE),
              );
              const suggestedEnd = parseIsoToVnLocal(suggestedEndIso);
              const availMins = Math.round((slot.endMs - slot.startMs) / MS_PER_MINUTE);

              return (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border"
                  style={{ borderColor: 'var(--wf-border)', backgroundColor: 'var(--wf-surface)' }}
                >
                  <div className="flex items-center gap-2.5">
                    <Clock className="w-4 h-4 shrink-0" style={{ color: 'var(--wf-primary)' }} />
                    <div>
                      <div className="text-sm font-semibold">
                        {startLocal.timeStr} – {endLocal.timeStr}
                      </div>
                      <div className="text-xs" style={{ color: 'var(--wf-muted)' }}>
                        Trống {formatDurationVi(availMins)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSlot({
                        date,
                        startTime: startLocal.timeStr,
                        endTime: suggestedEnd.timeStr,
                        taskId: selectedTaskId || undefined,
                      });
                      onClose();
                    }}
                    className="wf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Chọn {startLocal.timeStr}–{suggestedEnd.timeStr}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
