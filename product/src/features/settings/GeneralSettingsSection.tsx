import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import type { CategoryKind, Priority } from '@/domain/types';
import { getVietnameseWeekday } from '@/domain/dateUtils';
import { PRIORITY_OPTIONS } from '@/components/ui/PriorityBadge';

export function GeneralSettingsSection() {
  const settings = useAppStore((s) => s.settings);
  const categories = useAppStore((s) => s.categories);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const addCategory = useAppStore((s) => s.addCategory);
  const deleteCategory = useAppStore((s) => s.deleteCategory);
  const showToast = useAppStore((s) => s.showToast);

  const [newCatName, setNewCatName] = useState('');
  const [newCatKind, setNewCatKind] = useState<CategoryKind>('other');

  const updateDayAvailability = (weekday: number, field: 'start' | 'end', value: string) => {
    const next = settings.availability.map((a) => {
      if (a.weekday !== weekday) return a;
      const win = a.windows[0] ?? { start: '06:00', end: '23:00' };
      return {
        ...a,
        windows: [{ ...win, [field]: value }],
      };
    });
    updateSettings({ availability: next });
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    addCategory({
      name: newCatName.trim(),
      kind: newCatKind,
      color: '#E5E8E4',
    });
    setNewCatName('');
    showToast('Đã thêm danh mục mới', { canUndo: true, type: 'success' });
  };

  return (
    <div className="space-y-5">
      {/* Display Hours & Default Priority */}
      <div className="wf-card p-5 space-y-4">
        <h2 className="text-base font-bold">Hiển thị lịch &amp; Công việc</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
              Giờ bắt đầu hiển thị trên lịch
            </label>
            <select
              className="wf-input"
              value={settings.displayStartHour}
              onChange={(e) =>
                updateSettings({
                  displayStartHour: Math.min(Number(e.target.value), settings.displayEndHour - 2),
                })
              }
            >
              {Array.from({ length: 12 }, (_, i) => i).map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
              Giờ kết thúc hiển thị trên lịch
            </label>
            <select
              className="wf-input"
              value={settings.displayEndHour}
              onChange={(e) =>
                updateSettings({
                  displayEndHour: Math.max(Number(e.target.value), settings.displayStartHour + 2),
                })
              }
            >
              {Array.from({ length: 12 }, (_, i) => i + 13).map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
              Độ ưu tiên mặc định cho công việc mới
            </label>
            <select
              className="wf-input"
              value={settings.defaultTaskPriority}
              onChange={(e) => updateSettings({ defaultTaskPriority: e.target.value as Priority })}
            >
              {PRIORITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Availability Windows */}
      <div className="wf-card p-5 space-y-3">
        <div>
          <h2 className="text-base font-bold">Khung giờ hoạt động hàng ngày (tính thời gian trống)</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--wf-muted)' }}>
            Bạn có thể đặt khung giờ khác nhau cho ngày làm việc và cuối tuần.
          </p>
        </div>
        <div className="divide-y" style={{ borderColor: 'var(--wf-border)' }}>
          {settings.availability.map((a) => {
            const win = a.windows[0] ?? { start: '06:00', end: '23:00' };
            return (
              <div key={a.weekday} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-medium w-24">{getVietnameseWeekday(a.weekday)}</span>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    className="wf-input py-1.5 text-xs w-32"
                    value={win.start}
                    onChange={(e) => updateDayAvailability(a.weekday, 'start', e.target.value)}
                  />
                  <span className="text-xs" style={{ color: 'var(--wf-muted)' }}>
                    đến
                  </span>
                  <input
                    type="time"
                    className="wf-input py-1.5 text-xs w-32"
                    value={win.end}
                    onChange={(e) => updateDayAvailability(a.weekday, 'end', e.target.value)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Categories */}
      <div className="wf-card p-5 space-y-4">
        <h2 className="text-base font-bold">Danh mục hoạt động</h2>
        <form onSubmit={handleAddCategory} className="flex flex-wrap gap-2">
          <input
            type="text"
            className="wf-input flex-1 min-w-[180px]"
            placeholder="Tên danh mục mới (VD: Dự án phụ, Ngoại ngữ...)"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
          />
          <select
            className="wf-input w-40"
            value={newCatKind}
            onChange={(e) => setNewCatKind(e.target.value as CategoryKind)}
          >
            <option value="work">Nhóm Công việc</option>
            <option value="study">Nhóm Học tập</option>
            <option value="health">Nhóm Sức khỏe</option>
            <option value="personal">Nhóm Cá nhân</option>
            <option value="rest">Nhóm Nghỉ ngơi</option>
            <option value="other">Khác</option>
          </select>
          <button type="submit" className="wf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1">
            <Plus className="w-4 h-4" />
            Thêm
          </button>
        </form>

        <div className="divide-y" style={{ borderColor: 'var(--wf-border)' }}>
          {categories.map((c) => (
            <div key={c.id} className="py-2 flex items-center justify-between text-sm">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-3.5 h-3.5 rounded-full border"
                  style={{ backgroundColor: c.color, borderColor: 'var(--wf-border)' }}
                />
                <span className="font-medium">{c.name}</span>
                <span className="text-xs" style={{ color: 'var(--wf-muted)' }}>
                  ({c.kind})
                </span>
              </div>
              {categories.length > 1 && (
                <button
                  type="button"
                  onClick={() => deleteCategory(c.id)}
                  className="p-1.5 cursor-pointer"
                  style={{ color: 'var(--wf-danger)' }}
                  aria-label={`Xóa danh mục ${c.name}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
