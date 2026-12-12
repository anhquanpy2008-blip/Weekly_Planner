import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, Target, Trash2 } from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import type { GoalMetric } from '@/domain/types';
import { addDaysToDateOnly, formatWeekRangeVi, getMondayOfWeek, getVietnamNow } from '@/domain/dateUtils';
import { computeGoalProgress, computeWeeklyTaskStats } from '@/domain/stats';
import { materializeEventsForRange } from '@/domain/recurrence';
import { Modal } from '@/components/ui/Modal';

const METRIC_LABELS: Record<GoalMetric, string> = {
  minutes: 'Thời gian thực tế (phút từ Time Log)',
  task_count: 'Số công việc hoàn thành',
  count: 'Số lần / buổi (tự cộng)',
  manual_percent: 'Tiến độ phần trăm thủ công (0–100%)',
};

export function GoalsPage() {
  const selectedWeek = useAppStore((s) => s.selectedWeek);
  const setSelectedWeek = useAppStore((s) => s.setSelectedWeek);
  const goals = useAppStore((s) => s.goals);
  const tasks = useAppStore((s) => s.tasks);
  const timeLogs = useAppStore((s) => s.timeLogs);
  const categories = useAppStore((s) => s.categories);
  const events = useAppStore((s) => s.events);
  const weeklyRules = useAppStore((s) => s.weeklyRules);
  const eventExceptions = useAppStore((s) => s.eventExceptions);
  const templates = useAppStore((s) => s.templates);
  const assignments = useAppStore((s) => s.assignments);
  const templateExceptions = useAppStore((s) => s.templateExceptions);

  const addGoal = useAppStore((s) => s.addGoal);
  const updateGoal = useAppStore((s) => s.updateGoal);
  const deleteGoal = useAppStore((s) => s.deleteGoal);
  const incrementGoalCount = useAppStore((s) => s.incrementGoalCount);
  const showToast = useAppStore((s) => s.showToast);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [metric, setMetric] = useState<GoalMetric>('minutes');
  const [target, setTarget] = useState('300');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? 'study');
  const [error, setError] = useState('');

  const weekGoals = useMemo(
    () =>
      goals
        .filter((g) => g.week === selectedWeek)
        .map((g) => computeGoalProgress(g, tasks, timeLogs)),
    [goals, selectedWeek, tasks, timeLogs],
  );

  const weekEvents = useMemo(
    () =>
      materializeEventsForRange(
        { events, weeklyRules, eventExceptions, templates, assignments, templateExceptions },
        selectedWeek,
        addDaysToDateOnly(selectedWeek, 6),
      ),
    [events, weeklyRules, eventExceptions, templates, assignments, templateExceptions, selectedWeek],
  );

  const taskStats = useMemo(
    () => computeWeeklyTaskStats(tasks, weekEvents, selectedWeek),
    [tasks, weekEvents, selectedWeek],
  );

  const completedGoalsCount = weekGoals.filter((g) => g.completed).length;
  const goalCompletionPercent =
    weekGoals.length === 0 ? 0 : Math.round((completedGoalsCount / weekGoals.length) * 100);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Vui lòng nhập tên mục tiêu.');
      return;
    }
    const numTarget = metric === 'manual_percent' ? 100 : Number(target);
    if (Number.isNaN(numTarget) || numTarget <= 0) {
      setError('Chỉ tiêu mục tiêu phải lớn hơn 0.');
      return;
    }
    addGoal({
      title: title.trim(),
      week: selectedWeek,
      metric,
      target: numTarget,
      categoryId: metric === 'minutes' || metric === 'task_count' ? categoryId : undefined,
      manualValue: metric === 'count' || metric === 'manual_percent' ? 0 : undefined,
    });
    setTitle('');
    setCreateOpen(false);
    showToast('Đã tạo mục tiêu tuần mới', { canUndo: true, type: 'success' });
  };

  return (
    <div className="space-y-6 wf-enter">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium leading-[1.15] tracking-[-0.02em]">
            Mục tiêu tuần
          </h1>
          <p className="text-xs sm:text-[13px] mt-1.5" style={{ color: 'var(--wf-muted)' }}>
            Theo dõi tiến độ mục tiêu từ thời gian thực tế và công việc đã hoàn thành
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="wf-btn-primary h-9 px-4 text-sm inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" strokeWidth={1.5} />
          Thêm mục tiêu
        </button>
      </header>

      {/* Week Selector & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedWeek(addDaysToDateOnly(selectedWeek, -7))}
            className="wf-btn-secondary w-9 h-9 inline-flex items-center justify-center"
            aria-label="Tuần trước"
          >
            <ChevronLeft className="w-4 h-4" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setSelectedWeek(getMondayOfWeek(getVietnamNow().dateStr))}
            className="wf-btn-secondary h-9 px-3.5 text-xs sm:text-sm wf-mono"
          >
            {formatWeekRangeVi(selectedWeek)}
          </button>
          <button
            type="button"
            onClick={() => setSelectedWeek(addDaysToDateOnly(selectedWeek, 7))}
            className="wf-btn-secondary w-9 h-9 inline-flex items-center justify-center"
            aria-label="Tuần sau"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex flex-wrap gap-3 text-xs">
          <div className="wf-card px-3.5 py-2 wf-tabular">
            <span style={{ color: 'var(--wf-muted)' }}>Đạt mục tiêu: </span>
            <span className="font-medium wf-mono">
              {completedGoalsCount}/{weekGoals.length} ({goalCompletionPercent}%)
            </span>
          </div>
          <div className="wf-card px-3.5 py-2 wf-tabular">
            <span style={{ color: 'var(--wf-muted)' }}>Công việc tuần: </span>
            <span className="font-medium wf-mono">
              {taskStats.completedCount}/{taskStats.eligibleCount} ({taskStats.completionPercent}%)
            </span>
          </div>
        </div>
      </div>

      {/* Goals List */}
      {weekGoals.length === 0 ? (
        <div className="wf-card p-10 text-center space-y-3">
          <Target className="w-7 h-7 mx-auto" strokeWidth={1.5} style={{ color: 'var(--wf-muted)' }} />
          <p className="text-sm" style={{ color: 'var(--wf-muted)' }}>
            Chưa có mục tiêu nào cho tuần này
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="wf-btn-primary h-9 px-4 text-sm"
          >
            Tạo mục tiêu đầu tiên
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {weekGoals.map((gp) => (
            <div key={gp.goal.id} className="wf-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-medium">{gp.goal.title}</h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--wf-muted)' }}>
                    {METRIC_LABELS[gp.goal.metric]}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    deleteGoal(gp.goal.id);
                    showToast(`Đã xóa mục tiêu "${gp.goal.title}"`, { canUndo: true });
                  }}
                  aria-label={`Xóa mục tiêu ${gp.goal.title}`}
                  className="w-7 h-7 flex items-center justify-center rounded-md cursor-pointer transition-colors hover:bg-[var(--wf-surface-muted)]"
                  style={{ color: 'var(--wf-muted)' }}
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs wf-mono">
                  <span className="font-medium">{gp.displayText}</span>
                  <span
                    className="font-medium"
                    style={{ color: gp.completed ? 'var(--wf-success)' : 'var(--wf-primary)' }}
                  >
                    {gp.percentRaw}%
                  </span>
                </div>
                <div
                  className="h-1.5 rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--wf-surface-muted)' }}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{
                      width: `${gp.percentCapped}%`,
                      backgroundColor: gp.completed ? 'var(--wf-success)' : 'var(--wf-primary)',
                    }}
                  />
                </div>
              </div>

              {gp.goal.metric === 'count' && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => incrementGoalCount(gp.goal.id, -1)}
                    className="wf-btn-secondary p-1.5"
                    aria-label="Giảm 1"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => incrementGoalCount(gp.goal.id, 1)}
                    className="wf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Cộng 1 buổi
                  </button>
                </div>
              )}

              {gp.goal.metric === 'manual_percent' && (
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={gp.goal.manualValue ?? 0}
                  onChange={(e) => updateGoal(gp.goal.id, { manualValue: Number(e.target.value) })}
                  className="w-full accent-[var(--wf-primary)]"
                  aria-label="Cập nhật phần trăm mục tiêu"
                />
              )}

              {gp.goal.metric === 'minutes' && (
                <p className="text-[11px]" style={{ color: 'var(--wf-muted)' }}>
                  Tính từ nhật ký thời gian thực tế (Time Log) trong tuần, không tính từ giờ kế hoạch.
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create Goal Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Tạo mục tiêu tuần mới"
        subtitle={`Áp dụng cho tuần ${formatWeekRangeVi(selectedWeek)}`}
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Tên mục tiêu *
            </label>
            <input
              type="text"
              className="wf-input"
              placeholder="VD: Học tập 5 giờ, Tập thể dục 3 buổi..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Cách đo lường
            </label>
            <select
              className="wf-input"
              value={metric}
              onChange={(e) => setMetric(e.target.value as GoalMetric)}
            >
              {(Object.keys(METRIC_LABELS) as GoalMetric[]).map((m) => (
                <option key={m} value={m}>
                  {METRIC_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          {metric !== 'manual_percent' && (
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Chỉ tiêu ({metric === 'minutes' ? 'phút' : metric === 'task_count' ? 'công việc' : 'lần'}) *
              </label>
              <input
                type="number"
                min={1}
                className="wf-input"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </div>
          )}
          {(metric === 'minutes' || metric === 'task_count') && (
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Lọc theo danh mục
              </label>
              <select
                className="wf-input"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">Tất cả danh mục</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {error && (
            <p className="text-xs font-medium" style={{ color: 'var(--wf-danger)' }}>
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="wf-btn-secondary px-4 py-2 text-sm"
            >
              Hủy
            </button>
            <button type="submit" className="wf-btn-primary px-4 py-2 text-sm">
              Lưu mục tiêu
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
