import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useAppStore } from '@/store/appStore';
import { generateId, getVietnamNow } from '@/domain/dateUtils';
import type { TemplateBlock } from '@/domain/types';

interface TemplatesModalProps {
  open: boolean;
  onClose: () => void;
}

const WEEKDAYS = [
  { num: 1, label: 'T2' },
  { num: 2, label: 'T3' },
  { num: 3, label: 'T4' },
  { num: 4, label: 'T5' },
  { num: 5, label: 'T6' },
  { num: 6, label: 'T7' },
  { num: 7, label: 'CN' },
];

export function TemplatesModal({ open, onClose }: TemplatesModalProps) {
  const templates = useAppStore((s) => s.templates);
  const assignments = useAppStore((s) => s.assignments);
  const categories = useAppStore((s) => s.categories);
  const addTemplate = useAppStore((s) => s.addTemplate);
  const updateTemplate = useAppStore((s) => s.updateTemplate);
  const deleteTemplate = useAppStore((s) => s.deleteTemplate);
  const addAssignment = useAppStore((s) => s.addAssignment);
  const deleteAssignment = useAppStore((s) => s.deleteAssignment);
  const showToast = useAppStore((s) => s.showToast);

  const [newName, setNewName] = useState('');
  const [blockTitle, setBlockTitle] = useState('');
  const [blockStart, setBlockStart] = useState('08:00');
  const [blockDuration, setBlockDuration] = useState(120);
  const [blockCat, setBlockCat] = useState(categories[0]?.id ?? 'work');
  const [draftBlocks, setDraftBlocks] = useState<TemplateBlock[]>([]);
  const [assignWeekdays, setAssignWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);

  const addDraftBlock = () => {
    if (!blockTitle.trim()) return;
    setDraftBlocks((prev) => [
      ...prev,
      {
        id: generateId('blk'),
        title: blockTitle.trim(),
        categoryId: blockCat,
        localStartTime: blockStart,
        durationMinutes: Math.max(15, blockDuration),
        busy: true,
      },
    ]);
    setBlockTitle('');
  };

  const handleCreateTemplate = () => {
    if (!newName.trim() || draftBlocks.length === 0) {
      showToast('Nhập tên mẫu và thêm ít nhất 1 khung giờ.', { type: 'warning' });
      return;
    }
    const id = generateId('tpl');
    addTemplate({ id, name: newName.trim(), blocks: draftBlocks });
    if (assignWeekdays.length > 0) {
      addAssignment({
        templateId: id,
        weekdays: assignWeekdays,
        startDate: getVietnamNow().dateStr,
      });
    }
    setNewName('');
    setDraftBlocks([]);
    showToast(`Đã tạo và liên kết mẫu "${newName.trim()}"`, { canUndo: true, type: 'success' });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mẫu lịch ngày (Day Templates)"
      subtitle="Quản lý mẫu lịch liên kết. Khi sửa mẫu, mọi ngày đang liên kết sẽ tự động cập nhật."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Existing templates */}
        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--wf-muted)' }}>
            Mẫu hiện có ({templates.length})
          </h3>
          {templates.length === 0 ? (
            <div className="wf-card-muted p-4 text-xs" style={{ color: 'var(--wf-muted)' }}>
              Chưa có mẫu ngày nào. Bạn có thể tạo mới bên dưới hoặc chọn chế độ "Liên kết với mẫu lịch chung" trong hộp thoại Sao chép.
            </div>
          ) : (
            templates.map((tpl) => {
              const linked = assignments.filter((a) => a.templateId === tpl.id);
              return (
                <div
                  key={tpl.id}
                  className="p-3.5 rounded-xl border space-y-2"
                  style={{ borderColor: 'var(--wf-border)', backgroundColor: 'var(--wf-surface)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      className="font-semibold text-sm bg-transparent border-b border-transparent focus:border-current outline-none"
                      value={tpl.name}
                      onChange={(e) => updateTemplate(tpl.id, { name: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => deleteTemplate(tpl.id)}
                      className="p-1.5 rounded-lg cursor-pointer"
                      style={{ color: 'var(--wf-danger)' }}
                      aria-label={`Xóa mẫu ${tpl.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {tpl.blocks.map((b) => (
                      <span
                        key={b.id}
                        className="text-xs px-2.5 py-1 rounded-lg"
                        style={{ backgroundColor: 'var(--wf-surface-muted)' }}
                      >
                        {b.localStartTime} · {b.title} ({b.durationMinutes}p)
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--wf-muted)' }}>
                    {linked.length === 0 ? (
                      <span>Chưa liên kết ngày nào</span>
                    ) : (
                      linked.map((a) => (
                        <span
                          key={a.id}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border"
                          style={{ borderColor: 'var(--wf-border)' }}
                        >
                          Áp dụng: {a.weekdays.map((w) => WEEKDAYS.find((x) => x.num === w)?.label).join(', ')}
                          <button
                            type="button"
                            onClick={() => deleteAssignment(a.id)}
                            className="underline cursor-pointer"
                            style={{ color: 'var(--wf-danger)' }}
                          >
                            Gỡ
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Create new template */}
        <div className="pt-4 border-t space-y-3" style={{ borderColor: 'var(--wf-border)' }}>
          <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--wf-muted)' }}>
            Tạo mẫu ngày mới
          </h3>
          <input
            type="text"
            className="wf-input"
            placeholder="Tên mẫu (VD: Lịch học & làm việc chuẩn)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input
              type="text"
              className="wf-input col-span-2 sm:col-span-1"
              placeholder="Tên hoạt động"
              value={blockTitle}
              onChange={(e) => setBlockTitle(e.target.value)}
            />
            <input
              type="time"
              className="wf-input"
              value={blockStart}
              onChange={(e) => setBlockStart(e.target.value)}
            />
            <input
              type="number"
              min={15}
              step={15}
              className="wf-input"
              value={blockDuration}
              onChange={(e) => setBlockDuration(Number(e.target.value) || 60)}
              placeholder="Phút"
            />
            <select
              className="wf-input"
              value={blockCat}
              onChange={(e) => setBlockCat(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={addDraftBlock}
            className="wf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm khung giờ vào mẫu
          </button>

          {draftBlocks.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {draftBlocks.map((b) => (
                <span
                  key={b.id}
                  className="text-xs px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5"
                  style={{ backgroundColor: 'var(--wf-surface-muted)' }}
                >
                  {b.localStartTime} {b.title} ({b.durationMinutes}p)
                  <button
                    type="button"
                    onClick={() => setDraftBlocks((prev) => prev.filter((x) => x.id !== b.id))}
                    className="cursor-pointer font-bold"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          <div>
            <div className="text-xs mb-1.5" style={{ color: 'var(--wf-muted)' }}>
              Liên kết sẵn cho các thứ:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((w) => {
                const active = assignWeekdays.includes(w.num);
                return (
                  <button
                    key={w.num}
                    type="button"
                    onClick={() =>
                      setAssignWeekdays((prev) =>
                        prev.includes(w.num) ? prev.filter((x) => x !== w.num) : [...prev, w.num].sort(),
                      )
                    }
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--wf-primary)' : 'var(--wf-surface)',
                      color: active ? 'var(--wf-on-primary)' : 'var(--wf-text)',
                      borderColor: active ? 'var(--wf-primary)' : 'var(--wf-border)',
                    }}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button type="button" onClick={handleCreateTemplate} className="wf-btn-primary px-4 py-2 text-sm">
              Lưu mẫu ngày
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
