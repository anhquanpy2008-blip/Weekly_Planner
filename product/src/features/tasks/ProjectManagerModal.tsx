import React, { useState } from 'react';
import { FolderKanban, Pencil, Plus, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useAppStore } from '@/store/appStore';
import type { Project, ProjectStatus } from '@/domain/types';
import { formatShortDateVi } from '@/domain/dateUtils';

const PROJECT_COLORS = [
  '#3D7A5A',
  '#6C5CE7',
  '#2563EB',
  '#D97706',
  '#DC2626',
  '#0891B2',
  '#9333EA',
  '#4B5563',
];

const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  active: 'Đang thực hiện',
  completed: 'Hoàn thành',
  archived: 'Lưu trữ',
};

interface ProjectManagerModalProps {
  open: boolean;
  onClose: () => void;
  onSelectProject?: (projectId: string) => void;
}

export function ProjectManagerModal({
  open,
  onClose,
  onSelectProject,
}: ProjectManagerModalProps) {
  const projects = useAppStore((s) => s.projects);
  const tasks = useAppStore((s) => s.tasks);
  const addProject = useAppStore((s) => s.addProject);
  const updateProject = useAppStore((s) => s.updateProject);
  const deleteProject = useAppStore((s) => s.deleteProject);
  const showToast = useAppStore((s) => s.showToast);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(PROJECT_COLORS[0]);
  const [targetDate, setTargetDate] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('active');

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setColor(PROJECT_COLORS[0]);
    setTargetDate('');
    setStatus('active');
  };

  const startEdit = (project: Project) => {
    setEditingId(project.id);
    setName(project.name);
    setDescription(project.description ?? '');
    setColor(project.color);
    setTargetDate(project.targetDate ?? '');
    setStatus(project.status);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    if (editingId) {
      updateProject(editingId, {
        name: trimmed,
        description: description.trim() || undefined,
        color,
        targetDate: targetDate || undefined,
        status,
      });
      showToast(`Đã cập nhật dự án "${trimmed}"`, { canUndo: true, type: 'success' });
    } else {
      const created = addProject({
        name: trimmed,
        description: description.trim() || undefined,
        color,
        targetDate: targetDate || undefined,
        status: 'active',
      });
      showToast(`Đã tạo dự án "${created.name}"`, { canUndo: true, type: 'success' });
      if (onSelectProject) onSelectProject(created.id);
    }
    resetForm();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        resetForm();
        onClose();
      }}
      title="Quản lý dự án"
      subtitle="Nhóm công việc theo dự án, theo dõi tiến độ và lọc nhanh."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Create / Edit Project Form */}
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-xl border space-y-3"
          style={{
            backgroundColor: 'var(--wf-surface-muted)',
            borderColor: 'var(--wf-border)',
          }}
        >
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <FolderKanban className="w-3.5 h-3.5" style={{ color: 'var(--wf-primary)' }} />
            {editingId ? 'Chỉnh sửa dự án' : 'Tạo dự án mới'}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
                Tên dự án *
              </label>
              <input
                type="text"
                className="wf-input h-9 text-sm"
                placeholder="VD: Đồ án Web, Học IELTS..."
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
                Hạn mục tiêu (tùy chọn)
              </label>
              <input
                type="date"
                className="wf-input h-9 text-sm"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
              Mô tả ngắn
            </label>
            <input
              type="text"
              className="wf-input h-9 text-sm"
              placeholder="Mục tiêu hoặc phạm vi dự án..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs mr-1" style={{ color: 'var(--wf-muted)' }}>
                Màu:
              </span>
              {PROJECT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Chọn màu ${c}`}
                  className="w-6 h-6 rounded-full cursor-pointer transition-transform"
                  style={{
                    backgroundColor: c,
                    outline: color === c ? '2px solid var(--wf-text)' : 'none',
                    outlineOffset: '2px',
                  }}
                />
              ))}
            </div>

            {editingId && (
              <select
                className="wf-input h-8 text-xs w-36"
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                aria-label="Trạng thái dự án"
              >
                {(['active', 'completed', 'archived'] as ProjectStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {PROJECT_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-2 ml-auto">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="wf-btn-secondary h-8 px-3 text-xs"
                >
                  Hủy sửa
                </button>
              )}
              <button
                type="submit"
                className="wf-btn-primary h-8 px-3.5 text-xs inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                {editingId ? 'Lưu thay đổi' : 'Thêm dự án'}
              </button>
            </div>
          </div>
        </form>

        {/* Project List */}
        <div className="space-y-2">
          <div className="text-xs font-medium" style={{ color: 'var(--wf-muted)' }}>
            Danh sách dự án ({projects.length})
          </div>
          {projects.length === 0 ? (
            <p className="text-sm py-6 text-center" style={{ color: 'var(--wf-muted)' }}>
              Chưa có dự án nào. Tạo dự án đầu tiên ở trên để gom nhóm công việc.
            </p>
          ) : (
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {projects.map((p) => {
                const projectTasks = tasks.filter((t) => t.projectId === p.id);
                const doneCount = projectTasks.filter((t) => t.status === 'done').length;
                const percent =
                  projectTasks.length > 0
                    ? Math.round((doneCount / projectTasks.length) * 100)
                    : 0;
                return (
                  <div
                    key={p.id}
                    className="p-3 rounded-xl border flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--wf-surface)',
                      borderColor: 'var(--wf-border)',
                    }}
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="text-sm font-medium truncate">{p.name}</span>
                        <span
                          className="text-[11px] px-1.5 py-0.5 rounded"
                          style={{
                            backgroundColor: 'var(--wf-surface-muted)',
                            color: 'var(--wf-muted)',
                          }}
                        >
                          {PROJECT_STATUS_LABELS[p.status]}
                        </span>
                        {p.targetDate && (
                          <span className="text-[11px] wf-mono" style={{ color: 'var(--wf-muted)' }}>
                            · Hạn {formatShortDateVi(p.targetDate)}
                          </span>
                        )}
                      </div>
                      {p.description && (
                        <p className="text-xs truncate" style={{ color: 'var(--wf-muted)' }}>
                          {p.description}
                        </p>
                      )}
                      <div className="flex items-center gap-2">
                        <div
                          className="h-1.5 flex-1 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--wf-surface-muted)' }}
                        >
                          <div
                            className="h-full rounded-full transition-[width] duration-300"
                            style={{ width: `${percent}%`, backgroundColor: p.color }}
                          />
                        </div>
                        <span className="text-[11px] wf-mono shrink-0" style={{ color: 'var(--wf-muted)' }}>
                          {doneCount}/{projectTasks.length} ({percent}%)
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(p)}
                        aria-label={`Sửa dự án ${p.name}`}
                        className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer hover:bg-[var(--wf-surface-muted)]"
                        style={{ color: 'var(--wf-muted)' }}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteProject(p.id);
                          showToast(`Đã xóa dự án "${p.name}"`, { canUndo: true });
                        }}
                        aria-label={`Xóa dự án ${p.name}`}
                        className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer hover:bg-[var(--wf-surface-muted)]"
                        style={{ color: 'var(--wf-danger)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
