import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import {
  addDaysToDateOnly,
  formatDurationCompact,
  formatDurationVi,
  formatShortDateVi,
  formatWeekRangeVi,
  getMondayOfWeek,
  getVietnamNow,
  MS_PER_MINUTE,
  msToVietnamIso,
  parseIsoToVnLocal,
  toVietnamIso,
  vnDateStartMs,
} from '@/domain/dateUtils';
import { intervalsOverlap } from '@/domain/intervals';
import { materializeEventsForRange } from '@/domain/recurrence';
import {
  computeActualTimeStats,
  computeDailyBreakdown,
  computeGoalProgress,
  computePlannedTimeStats,
  computeWeeklyTaskStats,
} from '@/domain/stats';
import { Modal } from '@/components/ui/Modal';

export function AnalyticsPage() {
  const selectedWeek = useAppStore((s) => s.selectedWeek);
  const setSelectedWeek = useAppStore((s) => s.setSelectedWeek);
  const categories = useAppStore((s) => s.categories);
  const tasks = useAppStore((s) => s.tasks);
  const events = useAppStore((s) => s.events);
  const weeklyRules = useAppStore((s) => s.weeklyRules);
  const eventExceptions = useAppStore((s) => s.eventExceptions);
  const templates = useAppStore((s) => s.templates);
  const assignments = useAppStore((s) => s.assignments);
  const templateExceptions = useAppStore((s) => s.templateExceptions);
  const goals = useAppStore((s) => s.goals);
  const timeLogs = useAppStore((s) => s.timeLogs);
  const manualHolidays = useAppStore((s) => s.manualHolidays);
  const availability = useAppStore((s) => s.settings.availability);

  const addTimeLog = useAppStore((s) => s.addTimeLog);
  const deleteTimeLog = useAppStore((s) => s.deleteTimeLog);
  const showToast = useAppStore((s) => s.showToast);

  const [logOpen, setLogOpen] = useState(false);
  const [logDate, setLogDate] = useState(() => getVietnamNow().dateStr);
  const [logStart, setLogStart] = useState('19:00');
  const [logMinutes, setLogMinutes] = useState(60);
  const [logCategoryId, setLogCategoryId] = useState(categories[0]?.id ?? 'study');
  const [logTaskId, setLogTaskId] = useState('');
  const [logError, setLogError] = useState('');
  const [allowOverlap, setAllowOverlap] = useState(false);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const weekEvents = useMemo(
    () =>
      materializeEventsForRange(
        {
          events,
          weeklyRules,
          eventExceptions,
          templates,
          assignments,
          templateExceptions,
          confirmedLeaves: manualHolidays.filter((h) => h.type === 'confirmed_leave'),
        },
        selectedWeek,
        addDaysToDateOnly(selectedWeek, 6),
      ),
    [
      events,
      weeklyRules,
      eventExceptions,
      templates,
      assignments,
      templateExceptions,
      manualHolidays,
      selectedWeek,
    ],
  );

  const taskStats = useMemo(
    () => computeWeeklyTaskStats(tasks, weekEvents, selectedWeek),
    [tasks, weekEvents, selectedWeek],
  );
  const plannedStats = useMemo(
    () => computePlannedTimeStats(weekEvents, categories, selectedWeek),
    [weekEvents, categories, selectedWeek],
  );
  const actualStats = useMemo(
    () => computeActualTimeStats(timeLogs, categories, selectedWeek),
    [timeLogs, categories, selectedWeek],
  );
  const dailyRows = useMemo(
    () =>
      computeDailyBreakdown(
        weekEvents,
        timeLogs,
        availability,
        selectedWeek,
        manualHolidays.filter((h) => h.type === 'confirmed_leave'),
      ),
    [weekEvents, timeLogs, availability, selectedWeek, manualHolidays],
  );
  const weekGoals = useMemo(
    () =>
      goals
        .filter((g) => g.week === selectedWeek)
        .map((g) => computeGoalProgress(g, tasks, timeLogs)),
    [goals, selectedWeek, tasks, timeLogs],
  );

  const weekStartMs = vnDateStartMs(selectedWeek);
  const weekEndMs = vnDateStartMs(addDaysToDateOnly(selectedWeek, 7));

  const weekTimeLogs = useMemo(
    () =>
      timeLogs
        .filter((l) => {
          const s = Date.parse(l.startAt);
          const e = Date.parse(l.endAt);
          return s < weekEndMs && e > weekStartMs;
        })
        .sort((a, b) => b.startAt.localeCompare(a.startAt)),
    [timeLogs, weekStartMs, weekEndMs],
  );

  const totalWeekFreeMinutes = useMemo(
    () => dailyRows.reduce((s, r) => s + r.freeMinutes, 0),
    [dailyRows],
  );

  const handleAddLog = (e: React.FormEvent) => {
    e.preventDefault();
    setLogError('');
    if (logMinutes <= 0) {
      setLogError('Thời lượng phải lớn hơn 0 phút.');
      return;
    }
    const startAt = toVietnamIso(logDate, logStart);
    const startMs = Date.parse(startAt);
    const endMs = startMs + logMinutes * MS_PER_MINUTE;
    const endAt = msToVietnamIso(endMs);

    const hasOverlap = timeLogs.some((l) =>
      intervalsOverlap(
        { startMs, endMs },
        { startMs: Date.parse(l.startAt), endMs: Date.parse(l.endAt) },
      ),
    );
    if (hasOverlap && !allowOverlap) {
      setLogError(
        'Khoảng thời gian này bị chồng lấp với một nhật ký đã có. Hãy đổi giờ hoặc tích "Cho phép chồng lấp".',
      );
      return;
    }

    addTimeLog({
      categoryId: logCategoryId,
      taskId: logTaskId || undefined,
      startAt,
      endAt,
      source: 'manual',
    });
    setLogOpen(false);
    setAllowOverlap(false);
    showToast(`Đã ghi nhận ${formatDurationVi(logMinutes)} thực tế`, {
      canUndo: true,
      type: 'success',
    });
  };

  return (
    <div className="space-y-6 wf-enter">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium leading-[1.15] tracking-[-0.02em]">
            Thống kê tuần
          </h1>
          <p className="text-xs sm:text-[13px] mt-1.5" style={{ color: 'var(--wf-muted)' }}>
            So sánh thời gian kế hoạch và thực tế theo ngày và danh mục
          </p>
        </div>
        <button
          type="button"
          onClick={() => setLogOpen(true)}
          className="wf-btn-primary h-9 px-4 text-sm inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" strokeWidth={1.5} />
          Ghi nhận thời gian
        </button>
      </header>

      {/* Week Selector */}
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

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="wf-card p-5">
          <div className="text-xs font-normal" style={{ color: 'var(--wf-muted)' }}>
            Tổng kế hoạch (đã gộp trùng)
          </div>
          <div className="text-[28px] font-medium leading-none mt-3 wf-tabular">
            {formatDurationCompact(plannedStats.totalBusyUnionMinutes)}
          </div>
          <div className="text-xs mt-2 wf-tabular" style={{ color: 'var(--wf-muted)' }}>
            Học &amp; làm: {formatDurationCompact(plannedStats.studyWorkUnionMinutes)}
          </div>
        </div>

        <div className="wf-card p-5">
          <div className="text-xs font-normal" style={{ color: 'var(--wf-muted)' }}>
            Thời gian thực tế
          </div>
          <div className="text-[28px] font-medium leading-none mt-3 wf-tabular">
            {formatDurationCompact(actualStats.totalActualUnionMinutes)}
          </div>
          <div className="text-xs mt-2 wf-tabular" style={{ color: 'var(--wf-muted)' }}>
            {weekTimeLogs.length} phiên đã ghi nhận
          </div>
        </div>

        <div className="wf-card p-5">
          <div className="text-xs font-normal" style={{ color: 'var(--wf-muted)' }}>
            Công việc &amp; đúng hạn
          </div>
          <div className="text-[28px] font-medium leading-none mt-3 wf-tabular">
            {taskStats.completionPercent}%
          </div>
          <div className="text-xs mt-2 wf-tabular" style={{ color: 'var(--wf-muted)' }}>
            {taskStats.completedCount}/{taskStats.eligibleCount} xong · Đúng hạn:{' '}
            {taskStats.onTimePercent !== null ? `${taskStats.onTimePercent}%` : '—'}
          </div>
        </div>

        <div className="wf-card p-5">
          <div className="text-xs font-normal" style={{ color: 'var(--wf-muted)' }}>
            Mục tiêu &amp; giờ trống tuần
          </div>
          <div className="text-[28px] font-medium leading-none mt-3 wf-tabular">
            {weekGoals.filter((g) => g.completed).length}/{weekGoals.length}
          </div>
          <div className="text-xs mt-2 wf-tabular" style={{ color: 'var(--wf-muted)' }}>
            Trống khả dụng: {formatDurationCompact(totalWeekFreeMinutes)}
          </div>
        </div>
      </div>

      {/* Charts — Primary Chart (8 cols) + Ranked Category Breakdown (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="wf-card p-5 lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-medium">Kế hoạch vs Thực tế theo ngày</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--wf-muted)' }}>
                Đơn vị: giờ · Cột nhấn biểu thị thời gian thực tế đã ghi nhận
              </p>
            </div>
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={dailyRows}
                margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                barGap={4}
              >
                <CartesianGrid vertical={false} stroke="var(--wf-border)" strokeDasharray="2 4" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--wf-muted)', fontSize: 11, fontFamily: 'var(--wf-font-mono)' }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--wf-muted)', fontSize: 11, fontFamily: 'var(--wf-font-mono)' }}
                />
                <Tooltip
                  cursor={{ fill: 'var(--wf-surface-muted)', opacity: 0.55 }}
                  contentStyle={{
                    backgroundColor: 'var(--wf-surface)',
                    borderColor: 'var(--wf-border)',
                    borderRadius: '8px',
                    color: 'var(--wf-text)',
                    fontSize: '12px',
                    boxShadow: 'var(--wf-shadow-float)',
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: 12, paddingTop: 8 }}
                  iconType="circle"
                  iconSize={8}
                />
                <Bar
                  dataKey="plannedHours"
                  name="Kế hoạch (giờ)"
                  fill="color-mix(in srgb, var(--wf-muted) 34%, transparent)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                />
                <Bar
                  dataKey="actualHours"
                  name="Thực tế (giờ)"
                  fill="var(--wf-primary)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="wf-card p-5 lg:col-span-4 space-y-4">
          <h2 className="text-[15px] font-medium">Phân bổ theo danh mục</h2>
          {plannedStats.hasCategoryOverlap && (
            <div
              className="p-3 rounded-lg text-xs flex items-start gap-2 border"
              style={{
                borderColor: 'var(--wf-border)',
                backgroundColor: 'var(--wf-surface-muted)',
                color: 'var(--wf-text)',
              }}
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                strokeWidth={1.5}
                style={{ color: 'var(--wf-warning)' }}
              />
              <span>
                Có sự kiện trùng giờ giữa các danh mục; tổng chung đã được gộp hợp tập (union).
              </span>
            </div>
          )}
          <div className="space-y-3">
            {plannedStats.byCategory.map((cat) => {
              const actualCat = actualStats.byCategory.find(
                (a) => a.categoryId === cat.categoryId,
              );
              const maxMin = Math.max(
                60,
                ...plannedStats.byCategory.map((c) => c.minutes),
              );
              return (
                <div key={cat.categoryId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{cat.categoryName}</span>
                    <span className="wf-mono" style={{ color: 'var(--wf-muted)' }}>
                      KH {formatDurationCompact(cat.minutes)} · TT{' '}
                      {formatDurationCompact(actualCat?.minutes ?? 0)}
                    </span>
                  </div>
                  <div
                    className="h-1.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--wf-surface-muted)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, Math.round((cat.minutes / maxMin) * 100))}%`,
                        backgroundColor: 'var(--wf-primary)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Time Logs List */}
      <div className="wf-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-medium">Nhật ký thời gian thực tế trong tuần</h2>
          <span className="text-xs wf-mono" style={{ color: 'var(--wf-muted)' }}>
            {weekTimeLogs.length} bản ghi
          </span>
        </div>

        {weekTimeLogs.length === 0 ? (
          <p className="text-sm py-6 text-center" style={{ color: 'var(--wf-muted)' }}>
            Chưa có thời gian thực tế nào được ghi nhận trong tuần này
          </p>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--wf-border)' }}>
            {weekTimeLogs.map((log) => {
              const s = parseIsoToVnLocal(log.startAt);
              const e = parseIsoToVnLocal(log.endAt);
              const mins = Math.round(
                (Date.parse(log.endAt) - Date.parse(log.startAt)) / MS_PER_MINUTE,
              );
              const cat = catMap.get(log.categoryId);
              const task = log.taskId ? tasks.find((t) => t.id === log.taskId) : null;
              return (
                <div
                  key={log.id}
                  className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium truncate">
                        {task ? task.title : (cat?.name ?? 'Hoạt động')}
                      </span>
                      <span
                        className="text-[11px] px-1.5 py-0.5 rounded shrink-0 font-medium"
                        style={{
                          backgroundColor:
                            log.source === 'timer'
                              ? 'color-mix(in srgb, var(--wf-primary) 14%, transparent)'
                              : 'var(--wf-surface-muted)',
                          color: log.source === 'timer' ? 'var(--wf-primary)' : 'var(--wf-muted)',
                        }}
                      >
                        {log.source === 'timer' ? 'Bấm giờ' : 'Nhập tay'}
                      </span>
                    </div>
                    <div className="text-xs wf-mono mt-0.5" style={{ color: 'var(--wf-muted)' }}>
                      {formatShortDateVi(s.dateStr)} · {s.timeStr} – {e.timeStr} ·{' '}
                      {cat?.name ?? 'Khác'}
                      {log.note ? ` · ${log.note}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs wf-mono" style={{ color: 'var(--wf-muted)' }}>
                      {formatDurationVi(mins)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        deleteTimeLog(log.id);
                        showToast('Đã xóa bản ghi thời gian', { canUndo: true });
                      }}
                      aria-label="Xóa nhật ký thời gian"
                      className="w-7 h-7 flex items-center justify-center rounded-md cursor-pointer transition-colors hover:bg-[var(--wf-surface-muted)]"
                      style={{ color: 'var(--wf-muted)' }}
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Time Log Modal */}
      <Modal
        open={logOpen}
        onClose={() => setLogOpen(false)}
        title="Ghi nhận thời gian thực tế"
        subtitle="Dùng để theo dõi tiến độ mục tiêu theo phút và so sánh với kế hoạch."
      >
        <form onSubmit={handleAddLog} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Ngày
              </label>
              <input
                type="date"
                className="wf-input"
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Bắt đầu
              </label>
              <input
                type="time"
                className="wf-input"
                value={logStart}
                onChange={(e) => setLogStart(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Thời lượng (phút)
              </label>
              <input
                type="number"
                min={5}
                max={720}
                step={5}
                className="wf-input"
                value={logMinutes}
                onChange={(e) => setLogMinutes(Number(e.target.value) || 30)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Danh mục
              </label>
              <select
                className="wf-input"
                value={logCategoryId}
                onChange={(e) => setLogCategoryId(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Gắn công việc (tùy chọn)
            </label>
            <select
              className="wf-input"
              value={logTaskId}
              onChange={(e) => setLogTaskId(e.target.value)}
            >
              <option value="">— Không gắn —</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--wf-muted)' }}>
            <input
              type="checkbox"
              checked={allowOverlap}
              onChange={(e) => setAllowOverlap(e.target.checked)}
            />
            <span>Cho phép chồng lấp với nhật ký khác</span>
          </label>

          {logError && (
            <p className="text-xs font-medium" style={{ color: 'var(--wf-danger)' }}>
              {logError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLogOpen(false)}
              className="wf-btn-secondary px-4 py-2 text-sm"
            >
              Hủy
            </button>
            <button type="submit" className="wf-btn-primary px-4 py-2 text-sm">
              Lưu thời gian
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
