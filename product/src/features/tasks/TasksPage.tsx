import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlignLeft,
  CalendarPlus,
  Check,
  Clock,
  FolderKanban,
  Layers,
  List,
  Pause,
  Play,
  Plus,
  Search,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import type { Priority, Project, Task, TaskStatus } from '@/domain/types';
import {
  formatDurationVi,
  formatShortDateVi,
  getMondayOfWeek,
  getVietnamNow,
  MS_PER_MINUTE,
  msToVietnamIso,
  parseIsoToVnLocal,
  toVietnamIso,
} from '@/domain/dateUtils';
import {
  getTaskDueBoundaryMs,
  isTaskOverdue,
  isTaskUpcomingDeadline,
  sortTasksByPriorityAndDue,
} from '@/domain/stats';
import { PriorityBadge, PRIORITY_OPTIONS, STATUS_LABELS } from '@/components/ui/PriorityBadge';
import { Modal } from '@/components/ui/Modal';
import { EventEditorModal } from '@/features/planner/EventEditorModal';
import { ProjectManagerModal } from '@/features/tasks/ProjectManagerModal';

type TaskFilter = 'all' | 'today' | 'week' | 'upcoming' | 'overdue' | 'done';
type TaskSort = 'priority' | 'deadline' | 'title';

export function TasksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tasks = useAppStore((s) => s.tasks);
  const projects = useAppStore((s) => s.projects);
  const categories = useAppStore((s) => s.categories);
  const events = useAppStore((s) => s.events);
  const timer = useAppStore((s) => s.timer);
  const selectedWeek = useAppStore((s) => s.selectedWeek);
  const defaultPriority = useAppStore((s) => s.settings.defaultTaskPriority);

  const addTask = useAppStore((s) => s.addTask);
  const updateTask = useAppStore((s) => s.updateTask);
  const deleteTask = useAppStore((s) => s.deleteTask);
  const setTaskStatus = useAppStore((s) => s.setTaskStatus);
  const toggleSubtask = useAppStore((s) => s.toggleSubtask);
  const addSubtask = useAppStore((s) => s.addSubtask);
  const deleteSubtask = useAppStore((s) => s.deleteSubtask);
  const addTimeLog = useAppStore((s) => s.addTimeLog);
  const startTimerForTask = useAppStore((s) => s.startTimerForTask);
  const pauseTimer = useAppStore((s) => s.pauseTimer);
  const setTimerExpanded = useAppStore((s) => s.setTimerExpanded);
  const showToast = useAppStore((s) => s.showToast);
  const openSmartInput = useAppStore((s) => s.openSmartInput);

  const initialFilter = (searchParams.get('filter') as TaskFilter) || 'week';
  const [filter, setFilter] = useState<TaskFilter>(
    ['all', 'today', 'week', 'upcoming', 'overdue', 'done'].includes(initialFilter)
      ? initialFilter
      : 'week',
  );
  const [projectFilter, setProjectFilter] = useState<string>(
    () => searchParams.get('projectId') || 'all',
  );
  const [groupByProject, setGroupByProject] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<TaskSort>('priority');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(tasks[0]?.id ?? null);

  // Create task modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCat, setNewCat] = useState(categories[0]?.id ?? 'work');
  const [newProjectId, setNewProjectId] = useState('');
  const [newPriority, setNewPriority] = useState<Priority>(defaultPriority);
  const [newDueDate, setNewDueDate] = useState('');
  const [newDueTime, setNewDueTime] = useState('');
  const [newEstimate, setNewEstimate] = useState('60');
  const [newDesc, setNewDesc] = useState('');

  // Detail draft state
  const [newSubtaskText, setNewSubtaskText] = useState('');

  // Schedule modal for selected task
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);

  // Log time modal
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logDate, setLogDate] = useState(() => getVietnamNow().dateStr);
  const [logStart, setLogStart] = useState('19:00');
  const [logDuration, setLogDuration] = useState(60);

  // Delete confirmation modal
  const [deleteConfirmTask, setDeleteConfirmTask] = useState<Task | null>(null);

  useEffect(() => {
    const paramFilter = searchParams.get('filter') as TaskFilter | null;
    if (paramFilter && ['all', 'today', 'week', 'upcoming', 'overdue', 'done'].includes(paramFilter)) {
      setFilter(paramFilter);
    }
    const paramId = searchParams.get('taskId');
    if (paramId && tasks.some((t) => t.id === paramId)) {
      setSelectedTaskId(paramId);
    }
    const paramProject = searchParams.get('projectId');
    if (paramProject) {
      setProjectFilter(paramProject);
    }
  }, [searchParams, tasks]);

  const vnNow = getVietnamNow();
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const activeProjectsWithStats = useMemo(
    () =>
      projects
        .filter((p) => p.status !== 'archived')
        .map((p) => {
          const pTasks = tasks.filter((t) => t.projectId === p.id);
          const done = pTasks.filter((t) => t.status === 'done').length;
          const percent = pTasks.length > 0 ? Math.round((done / pTasks.length) * 100) : 0;
          return { project: p, total: pTasks.length, done, percent };
        }),
    [projects, tasks],
  );

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (projectFilter === 'none' && t.projectId) return false;
      if (projectFilter !== 'all' && projectFilter !== 'none' && t.projectId !== projectFilter) {
        return false;
      }
      if (q && !t.title.toLowerCase().includes(q) && !(t.description ?? '').toLowerCase().includes(q)) {
        return false;
      }
      const dueDateOnly = t.dueAt ? parseIsoToVnLocal(t.dueAt).dateStr : t.dueDate;
      switch (filter) {
        case 'today':
          return dueDateOnly === vnNow.dateStr;
        case 'week':
          return (
            t.plannedWeek === selectedWeek ||
            (dueDateOnly !== undefined && getMondayOfWeek(dueDateOnly) === selectedWeek)
          );
        case 'upcoming':
          return isTaskUpcomingDeadline(t, vnNow.ms, 7);
        case 'overdue':
          return isTaskOverdue(t, vnNow.ms);
        case 'done':
          return t.status === 'done';
        default:
          return true;
      }
    });

    if (sortBy === 'priority') return sortTasksByPriorityAndDue(list);
    if (sortBy === 'deadline') {
      return [...list].sort((a, b) => {
        const ad = getTaskDueBoundaryMs(a) ?? Number.MAX_SAFE_INTEGER;
        const bd = getTaskDueBoundaryMs(b) ?? Number.MAX_SAFE_INTEGER;
        return ad - bd;
      });
    }
    return [...list].sort((a, b) => a.title.localeCompare(b.title, 'vi'));
  }, [tasks, search, filter, projectFilter, sortBy, vnNow.dateStr, vnNow.ms, selectedWeek]);

  const groupedByProject = useMemo(() => {
    const groups: { project: Project | null; tasks: Task[] }[] = [];
    const byId = new Map<string, Task[]>();
    const ungrouped: Task[] = [];
    for (const t of filteredTasks) {
      if (t.projectId && projectMap.has(t.projectId)) {
        const arr = byId.get(t.projectId) ?? [];
        arr.push(t);
        byId.set(t.projectId, arr);
      } else {
        ungrouped.push(t);
      }
    }
    for (const p of projects) {
      const list = byId.get(p.id);
      if (list && list.length > 0) {
        groups.push({ project: p, tasks: list });
      }
    }
    if (ungrouped.length > 0) {
      groups.push({ project: null, tasks: ungrouped });
    }
    return groups;
  }, [filteredTasks, projects, projectMap]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? null,
    [tasks, selectedTaskId],
  );

  const linkedEventsForSelected = useMemo(
    () => (selectedTask ? events.filter((e) => e.taskId === selectedTask.id) : []),
    [events, selectedTask],
  );

  const handleFilterChange = (f: TaskFilter) => {
    setFilter(f);
    setSearchParams({ filter: f });
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const dueAt = newDueDate && newDueTime ? toVietnamIso(newDueDate, newDueTime) : undefined;
    const dueDate = newDueDate && !newDueTime ? newDueDate : undefined;
    const created = addTask({
      title: newTitle.trim(),
      description: newDesc.trim() || undefined,
      categoryId: newCat,
      projectId: newProjectId || undefined,
      priority: newPriority,
      status: 'todo',
      dueAt,
      dueDate,
      plannedWeek: newDueDate ? getMondayOfWeek(newDueDate) : selectedWeek,
      estimateMinutes: Number(newEstimate) > 0 ? Number(newEstimate) : undefined,
      subtasks: [],
      tags: [],
    });
    setSelectedTaskId(created.id);
    setNewTitle('');
    setNewDesc('');
    setNewDueDate('');
    setNewDueTime('');
    setNewProjectId('');
    setCreateOpen(false);
    showToast(`Đã tạo công việc "${created.title}"`, { canUndo: true, type: 'success' });
  };

  const handleLogTimeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || logDuration <= 0) return;
    const startIso = toVietnamIso(logDate, logStart);
    const endIso = msToVietnamIso(Date.parse(startIso) + logDuration * MS_PER_MINUTE);
    addTimeLog({
      taskId: selectedTask.id,
      categoryId: selectedTask.categoryId,
      startAt: startIso,
      endAt: endIso,
      source: 'manual',
    });
    setLogModalOpen(false);
    showToast(`Đã ghi nhận ${formatDurationVi(logDuration)} cho "${selectedTask.title}"`, {
      canUndo: true,
      type: 'success',
    });
  };

  const formatTaskDeadline = (t: Task) => {
    if (t.dueAt) {
      const loc = parseIsoToVnLocal(t.dueAt);
      return `${formatShortDateVi(loc.dateStr)} · ${loc.timeStr}`;
    }
    if (t.dueDate) return formatShortDateVi(t.dueDate);
    return '—';
  };

  const getProgressPercent = (t: Task) => {
    if (t.subtasks.length > 0) {
      const done = t.subtasks.filter((s) => s.done).length;
      return Math.round((done / t.subtasks.length) * 100);
    }
    if (t.status === 'done') return 100;
    return Math.min(100, Math.max(0, t.manualProgress ?? 0));
  };

  return (
    <div className="space-y-6 wf-enter">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium leading-[1.15] tracking-[-0.02em]">
            Công việc
          </h1>
          <p className="text-xs sm:text-[13px] mt-1.5" style={{ color: 'var(--wf-muted)' }}>
            Quản lý đầu việc, độ ưu tiên và lịch thực hiện theo tuần
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setProjectModalOpen(true)}
            className="wf-btn-secondary h-9 px-3.5 text-sm inline-flex items-center gap-2"
          >
            <FolderKanban className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--wf-muted)' }} />
            <span>Dự án ({projects.length})</span>
          </button>
          <button
            type="button"
            onClick={() => openSmartInput()}
            className="wf-btn-secondary h-9 px-3.5 text-sm inline-flex items-center gap-2"
          >
            <AlignLeft className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--wf-muted)' }} />
            <span>Smart Input</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setNewProjectId(
                projectFilter !== 'all' && projectFilter !== 'none' ? projectFilter : '',
              );
              setCreateOpen(true);
            }}
            className="wf-btn-primary h-9 px-4 text-sm inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            Tạo mới
          </button>
        </div>
      </header>

      {/* Project Progress Strip */}
      {activeProjectsWithStats.length > 0 && (
        <section aria-label="Tiến độ dự án" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {activeProjectsWithStats.map(({ project, total, done, percent }) => {
            const active = projectFilter === project.id;
            return (
              <button
                key={project.id}
                type="button"
                onClick={() => setProjectFilter(active ? 'all' : project.id)}
                className="wf-card p-3.5 text-left space-y-2 cursor-pointer transition-all"
                style={{
                  borderColor: active ? project.color : 'var(--wf-border)',
                  backgroundColor: active
                    ? 'color-mix(in srgb, var(--wf-primary) 5%, var(--wf-surface))'
                    : 'var(--wf-surface)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: project.color }}
                    />
                    <span className="text-sm font-medium truncate">{project.name}</span>
                  </div>
                  <span className="text-xs wf-mono shrink-0" style={{ color: 'var(--wf-muted)' }}>
                    {percent}%
                  </span>
                </div>
                <div
                  className="h-1.5 rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--wf-surface-muted)' }}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${percent}%`, backgroundColor: project.color }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--wf-muted)' }}>
                  <span className="wf-mono">
                    {done}/{total} công việc
                  </span>
                  {project.targetDate && (
                    <span className="wf-mono">Hạn {formatShortDateVi(project.targetDate)}</span>
                  )}
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Task List Panel */}
        <div className={`wf-card p-5 space-y-4 ${selectedTask ? 'lg:col-span-8' : 'lg:col-span-12'}`}>
          {/* Filter Tabs */}
          <div className="wf-segmented flex-wrap" role="tablist" aria-label="Bộ lọc công việc">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'today', label: 'Hôm nay' },
                { id: 'week', label: 'Tuần này' },
                { id: 'upcoming', label: 'Sắp tới' },
                { id: 'overdue', label: 'Quá hạn' },
                { id: 'done', label: 'Đã xong' },
              ] as { id: TaskFilter; label: string }[]
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleFilterChange(tab.id)}
                  className="wf-segmented-item text-xs sm:text-[13px]"
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Search, Project Filter, Group & Sort */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                strokeWidth={1.5}
                style={{ color: 'var(--wf-muted)' }}
              />
              <input
                type="text"
                className="wf-input pl-9 h-9"
                placeholder="Tìm công việc"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Tìm kiếm công việc"
              />
            </div>
            <select
              className="wf-input sm:w-44 h-9"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              aria-label="Lọc theo dự án"
            >
              <option value="all">Tất cả dự án</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="none">Không thuộc dự án</option>
            </select>
            <select
              className="wf-input sm:w-40 h-9"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as TaskSort)}
              aria-label="Sắp xếp công việc"
            >
              <option value="priority">Ưu tiên ↓</option>
              <option value="deadline">Deadline gần nhất</option>
              <option value="title">Tên A → Z</option>
            </select>
            <button
              type="button"
              onClick={() => setGroupByProject((v) => !v)}
              aria-pressed={groupByProject}
              title={groupByProject ? 'Đang nhóm theo dự án' : 'Nhóm theo dự án'}
              className="wf-btn-secondary h-9 px-3 text-xs inline-flex items-center justify-center gap-1.5 shrink-0"
              style={
                groupByProject
                  ? {
                      borderColor: 'var(--wf-primary)',
                      color: 'var(--wf-primary)',
                    }
                  : undefined
              }
            >
              {groupByProject ? (
                <>
                  <Layers className="w-3.5 h-3.5" />
                  <span>Theo dự án</span>
                </>
              ) : (
                <>
                  <List className="w-3.5 h-3.5" />
                  <span>Danh sách</span>
                </>
              )}
            </button>
          </div>

          {/* List Header */}
          <div
            className="hidden sm:grid sm:grid-cols-12 px-3 py-1.5 text-xs font-normal border-b"
            style={{ color: 'var(--wf-muted)', borderColor: 'var(--wf-border)' }}
          >
            <div className="col-span-7">Công việc</div>
            <div className="col-span-3">Ưu tiên</div>
            <div className="col-span-2 text-right">Deadline</div>
          </div>

          {/* Task Rows */}
          {filteredTasks.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm" style={{ color: 'var(--wf-muted)' }}>
                Không có công việc nào khớp bộ lọc này
              </p>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="wf-btn-secondary h-8 px-3 text-xs"
              >
                Thêm công việc mới
              </button>
            </div>
          ) : (() => {
            const renderTaskRow = (task: Task) => {
              const isSelected = task.id === selectedTaskId;
              const overdue = isTaskOverdue(task, vnNow.ms);
              const cat = catMap.get(task.categoryId);
              const proj = task.projectId ? projectMap.get(task.projectId) : undefined;
              const doneSubs = task.subtasks.filter((s) => s.done).length;
              const sessionCount = events.filter((e) => e.taskId === task.id).length;
              const isThisTaskRunning = timer.status === 'running' && timer.taskId === task.id;
              const isThisTaskPaused = timer.status === 'paused' && timer.taskId === task.id;

              return (
                <div
                  key={task.id}
                  onClick={() => setSelectedTaskId(task.id)}
                  className="relative grid grid-cols-12 items-center gap-2 px-3 py-3 rounded-lg cursor-pointer transition-colors"
                  style={{
                    backgroundColor: isSelected ? 'var(--wf-surface-muted)' : 'transparent',
                  }}
                >
                  {isSelected && (
                    <span
                      className="absolute left-0 top-2 bottom-2 w-[2.5px] rounded-r-full"
                      style={{ backgroundColor: 'var(--wf-primary)' }}
                      aria-hidden="true"
                    />
                  )}
                  <div className="col-span-12 sm:col-span-7 flex items-start gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setTaskStatus(task.id, task.status === 'done' ? 'todo' : 'done');
                      }}
                      aria-label={
                        task.status === 'done'
                          ? `Đánh dấu chưa xong: ${task.title}`
                          : `Hoàn thành: ${task.title}`
                      }
                      className="mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                      style={{
                        backgroundColor:
                          task.status === 'done' ? 'var(--wf-primary)' : 'var(--wf-surface)',
                        borderColor:
                          task.status === 'done' ? 'var(--wf-primary)' : 'var(--wf-border)',
                        color: 'var(--wf-on-primary)',
                      }}
                    >
                      {task.status === 'done' && <Check className="w-3 h-3" strokeWidth={2} />}
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isThisTaskRunning) {
                          pauseTimer();
                        } else {
                          startTimerForTask(task.id);
                        }
                      }}
                      aria-label={isThisTaskRunning ? 'Tạm dừng bấm giờ' : 'Bắt đầu bấm giờ'}
                      title={
                        isThisTaskRunning
                          ? `Tạm dừng bấm giờ (${task.title})`
                          : isThisTaskPaused
                            ? `Tiếp tục bấm giờ (${task.title})`
                            : `Bắt đầu bấm giờ (${task.title})`
                      }
                      className="mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                      style={{
                        backgroundColor: isThisTaskRunning
                          ? 'var(--wf-primary)'
                          : isThisTaskPaused
                            ? 'color-mix(in srgb, var(--wf-primary) 14%, transparent)'
                            : 'var(--wf-surface)',
                        borderColor:
                          isThisTaskRunning || isThisTaskPaused
                            ? 'var(--wf-primary)'
                            : 'var(--wf-border)',
                        color: isThisTaskRunning
                          ? 'var(--wf-on-primary)'
                          : isThisTaskPaused
                            ? 'var(--wf-primary)'
                            : 'var(--wf-muted)',
                      }}
                    >
                      {isThisTaskRunning ? (
                        <Pause className="w-3 h-3" />
                      ) : (
                        <Play className="w-3 h-3 ml-0.5" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <div
                        className={`text-sm font-medium truncate ${
                          task.status === 'done' ? 'line-through opacity-55' : ''
                        }`}
                      >
                        {task.title}
                      </div>
                      <div
                        className="flex flex-wrap items-center gap-2 text-xs mt-0.5"
                        style={{ color: 'var(--wf-muted)' }}
                      >
                        <span>{cat?.name ?? 'Khác'}</span>
                        {proj && !groupByProject && (
                          <span className="inline-flex items-center gap-1">
                            <span
                              className="w-2 h-2 rounded-full inline-block"
                              style={{ backgroundColor: proj.color }}
                            />
                            <span>{proj.name}</span>
                          </span>
                        )}
                        {task.subtasks.length > 0 && (
                          <span className="wf-mono">
                            · {doneSubs}/{task.subtasks.length} mục con
                          </span>
                        )}
                        {sessionCount > 0 && (
                          <span className="wf-mono">· {sessionCount} buổi trên lịch</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="col-span-6 sm:col-span-3 pl-7 sm:pl-0">
                    <PriorityBadge priority={task.priority} />
                  </div>

                  <div className="col-span-6 sm:col-span-2 text-right text-xs wf-mono">
                    <span
                      className={overdue ? 'font-medium' : ''}
                      style={{ color: overdue ? 'var(--wf-danger)' : 'var(--wf-muted)' }}
                    >
                      {overdue ? `Quá hạn · ` : ''}
                      {formatTaskDeadline(task)}
                    </span>
                  </div>
                </div>
              );
            };

            if (groupByProject) {
              return (
                <div className="space-y-4">
                  {groupedByProject.map((group) => {
                    const doneCount = group.tasks.filter((t) => t.status === 'done').length;
                    const pct =
                      group.tasks.length > 0
                        ? Math.round((doneCount / group.tasks.length) * 100)
                        : 0;
                    return (
                      <div
                        key={group.project?.id ?? 'ungrouped'}
                        className="rounded-xl border overflow-hidden"
                        style={{ borderColor: 'var(--wf-border)' }}
                      >
                        <div
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 border-b"
                          style={{
                            backgroundColor: 'var(--wf-surface-muted)',
                            borderColor: 'var(--wf-border)',
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: group.project?.color ?? 'var(--wf-muted)',
                              }}
                            />
                            <span className="text-sm font-medium truncate">
                              {group.project ? group.project.name : 'Chưa gắn dự án'}
                            </span>
                            <span className="text-xs wf-mono" style={{ color: 'var(--wf-muted)' }}>
                              ({doneCount}/{group.tasks.length} · {pct}%)
                            </span>
                          </div>
                          {group.project && (
                            <button
                              type="button"
                              onClick={() => {
                                setNewProjectId(group.project!.id);
                                setCreateOpen(true);
                              }}
                              className="text-xs font-medium cursor-pointer shrink-0"
                              style={{ color: 'var(--wf-primary)' }}
                            >
                              + Thêm việc
                            </button>
                          )}
                        </div>
                        <div className="divide-y" style={{ borderColor: 'var(--wf-border)' }}>
                          {group.tasks.map(renderTaskRow)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            }

            return (
              <div className="divide-y" style={{ borderColor: 'var(--wf-border)' }}>
                {filteredTasks.map(renderTaskRow)}
              </div>
            );
          })()}
        </div>

        {/* Task Detail Panel */}
        {selectedTask && (
          <div className="wf-card p-5 lg:col-span-4 space-y-4 sticky top-6">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-normal" style={{ color: 'var(--wf-muted)' }}>
                  Chi tiết công việc
                </div>
                <input
                  type="text"
                  className="text-base font-medium bg-transparent border-b border-transparent focus:border-current outline-none w-full mt-1"
                  value={selectedTask.title}
                  onChange={(e) => updateTask(selectedTask.id, { title: e.target.value })}
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedTaskId(null)}
                aria-label="Đóng chi tiết"
                className="w-7 h-7 flex items-center justify-center rounded-md cursor-pointer transition-colors hover:bg-[var(--wf-surface-muted)]"
                style={{ color: 'var(--wf-muted)' }}
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            {/* Status */}
            <div>
              <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
                Trạng thái
              </label>
              <select
                className="wf-input"
                value={selectedTask.status}
                onChange={(e) => setTaskStatus(selectedTask.id, e.target.value as TaskStatus)}
              >
                {(['todo', 'in_progress', 'done'] as TaskStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            {/* Priority & Category */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
                  Độ ưu tiên
                </label>
                <select
                  className="wf-input"
                  value={selectedTask.priority}
                  onChange={(e) =>
                    updateTask(selectedTask.id, { priority: e.target.value as Priority })
                  }
                >
                  {PRIORITY_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
                  Danh mục
                </label>
                <select
                  className="wf-input"
                  value={selectedTask.categoryId}
                  onChange={(e) => updateTask(selectedTask.id, { categoryId: e.target.value })}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Project */}
            <div>
              <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
                Dự án
              </label>
              <select
                className="wf-input"
                value={selectedTask.projectId ?? ''}
                onChange={(e) =>
                  updateTask(selectedTask.id, { projectId: e.target.value || undefined })
                }
              >
                <option value="">Không thuộc dự án</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Deadline & Estimate */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
                  Hạn hoàn thành
                </label>
                <input
                  type="date"
                  className="wf-input text-xs"
                  value={
                    selectedTask.dueAt
                      ? parseIsoToVnLocal(selectedTask.dueAt).dateStr
                      : (selectedTask.dueDate ?? '')
                  }
                  onChange={(e) =>
                    updateTask(selectedTask.id, {
                      dueDate: e.target.value || undefined,
                      dueAt: undefined,
                    })
                  }
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
                  Dự kiến (phút)
                </label>
                <input
                  type="number"
                  min={0}
                  step={15}
                  className="wf-input text-xs"
                  value={selectedTask.estimateMinutes ?? ''}
                  onChange={(e) =>
                    updateTask(selectedTask.id, {
                      estimateMinutes: Number(e.target.value) > 0 ? Number(e.target.value) : undefined,
                    })
                  }
                />
              </div>
            </div>

            {/* Progress */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Tiến độ</span>
                <span style={{ color: 'var(--wf-muted)' }}>
                  {selectedTask.subtasks.length > 0
                    ? `${selectedTask.subtasks.filter((s) => s.done).length}/${selectedTask.subtasks.length}`
                    : `${getProgressPercent(selectedTask)}%`}
                </span>
              </div>
              <div
                className="h-1.5 rounded-full overflow-hidden"
                style={{ backgroundColor: 'var(--wf-surface-muted)' }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${getProgressPercent(selectedTask)}%`,
                    backgroundColor: 'var(--wf-primary)',
                  }}
                />
              </div>
              {selectedTask.subtasks.length === 0 && selectedTask.status !== 'done' && (
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={selectedTask.manualProgress ?? 0}
                  onChange={(e) =>
                    updateTask(selectedTask.id, { manualProgress: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--wf-primary)]"
                  aria-label="Tiến độ thủ công"
                />
              )}
            </div>

            {/* Subtasks */}
            <div className="space-y-2">
              <div className="text-xs font-semibold">Công việc con</div>
              {selectedTask.subtasks.map((st) => (
                <div key={st.id} className="flex items-center justify-between gap-2 text-sm">
                  <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={st.done}
                      onChange={() => toggleSubtask(selectedTask.id, st.id)}
                    />
                    <span className={`truncate ${st.done ? 'line-through opacity-60' : ''}`}>
                      {st.title}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => deleteSubtask(selectedTask.id, st.id)}
                    className="p-1 cursor-pointer"
                    style={{ color: 'var(--wf-muted)' }}
                    aria-label={`Xóa mục con ${st.title}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newSubtaskText.trim()) return;
                  addSubtask(selectedTask.id, newSubtaskText);
                  setNewSubtaskText('');
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  className="wf-input text-xs py-1.5"
                  placeholder="Thêm việc con..."
                  value={newSubtaskText}
                  onChange={(e) => setNewSubtaskText(e.target.value)}
                />
                <button type="submit" className="wf-btn-secondary px-2.5 text-xs">
                  +
                </button>
              </form>
            </div>

            {/* Linked Calendar Sessions */}
            {linkedEventsForSelected.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold">
                  Đã xếp trên lịch ({linkedEventsForSelected.length} buổi)
                </div>
                <div className="space-y-1">
                  {linkedEventsForSelected.map((ev) => {
                    const s = ev.allDay ? null : parseIsoToVnLocal(ev.start);
                    const e = ev.allDay ? null : parseIsoToVnLocal(ev.end);
                    return (
                      <div
                        key={ev.id}
                        className="text-xs px-2.5 py-1.5 rounded-lg flex items-center justify-between"
                        style={{ backgroundColor: 'var(--wf-surface-muted)' }}
                      >
                        <span className="truncate">{ev.title}</span>
                        <span className="shrink-0 ml-2" style={{ color: 'var(--wf-muted)' }}>
                          {s && e
                            ? `${formatShortDateVi(s.dateStr)} ${s.timeStr}–${e.timeStr}`
                            : formatShortDateVi(ev.start.slice(0, 10))}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--wf-border)' }}>
              <button
                type="button"
                onClick={() => {
                  if (timer.status === 'running' && timer.taskId === selectedTask.id) {
                    pauseTimer();
                  } else {
                    startTimerForTask(selectedTask.id, 'pomodoro');
                    setTimerExpanded(true);
                  }
                }}
                className="wf-btn-primary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2"
              >
                {timer.status === 'running' && timer.taskId === selectedTask.id ? (
                  <>
                    <Pause className="w-4 h-4" />
                    Tạm dừng bấm giờ
                  </>
                ) : (
                  <>
                    <Timer className="w-4 h-4" />
                    Bắt đầu bấm giờ
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setScheduleModalOpen(true)}
                className="wf-btn-secondary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2"
              >
                <CalendarPlus className="w-4 h-4" />
                + Xếp vào lịch
              </button>
              <button
                type="button"
                onClick={() => setLogModalOpen(true)}
                className="wf-btn-secondary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2"
              >
                <Clock className="w-4 h-4" />
                Ghi nhận thời gian
              </button>
              <button
                type="button"
                onClick={() => setDeleteConfirmTask(selectedTask)}
                className="wf-btn-secondary w-full py-2 text-xs inline-flex items-center justify-center gap-1.5"
                style={{ color: 'var(--wf-danger)', borderColor: 'var(--wf-danger)' }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa công việc
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create Task Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Thêm công việc mới"
        subtitle="Thiết lập độ ưu tiên, hạn hoàn thành và thời gian dự kiến."
      >
        <form onSubmit={handleCreateTask} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Tên công việc *
            </label>
            <input
              type="text"
              className="wf-input"
              placeholder="VD: Ôn tập cấu trúc dữ liệu..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Danh mục
              </label>
              <select
                className="wf-input"
                value={newCat}
                onChange={(e) => setNewCat(e.target.value)}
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
                Độ ưu tiên
              </label>
              <select
                className="wf-input"
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as Priority)}
              >
                {PRIORITY_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Dự án (tùy chọn)
            </label>
            <select
              className="wf-input"
              value={newProjectId}
              onChange={(e) => setNewProjectId(e.target.value)}
            >
              <option value="">Không thuộc dự án</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Hạn ngày
              </label>
              <input
                type="date"
                className="wf-input"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Giờ (tùy chọn)
              </label>
              <input
                type="time"
                className="wf-input"
                value={newDueTime}
                onChange={(e) => setNewDueTime(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Dự kiến (phút)
              </label>
              <input
                type="number"
                min={5}
                step={5}
                className="wf-input"
                value={newEstimate}
                onChange={(e) => setNewEstimate(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Mô tả
            </label>
            <textarea
              className="wf-input min-h-[70px]"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="wf-btn-secondary px-4 py-2 text-sm"
            >
              Hủy
            </button>
            <button type="submit" className="wf-btn-primary px-4 py-2 text-sm">
              Tạo công việc
            </button>
          </div>
        </form>
      </Modal>

      {/* Schedule Task to Calendar Modal */}
      {selectedTask && (
        <EventEditorModal
          open={scheduleModalOpen}
          onClose={() => setScheduleModalOpen(false)}
          initialTaskId={selectedTask.id}
          initialTitle={selectedTask.title}
          initialCategoryId={selectedTask.categoryId}
          initialDate={vnNow.dateStr}
          initialStartTime="19:00"
          initialEndTime={
            selectedTask.estimateMinutes
              ? parseIsoToVnLocal(
                  msToVietnamIso(
                    Date.parse(toVietnamIso(vnNow.dateStr, '19:00')) +
                      Math.min(180, selectedTask.estimateMinutes) * MS_PER_MINUTE,
                  ),
                ).timeStr
              : '20:30'
          }
        />
      )}

      {/* Quick Time Log Modal */}
      <Modal
        open={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        title="Ghi nhận thời gian thực tế"
        subtitle={selectedTask ? `Công việc: ${selectedTask.title}` : undefined}
      >
        <form onSubmit={handleLogTimeSubmit} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
                Ngày thực hiện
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
                Giờ bắt đầu
              </label>
              <input
                type="time"
                className="wf-input"
                value={logStart}
                onChange={(e) => setLogStart(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Thời lượng thực tế (phút)
            </label>
            <input
              type="number"
              min={5}
              max={720}
              step={5}
              className="wf-input"
              value={logDuration}
              onChange={(e) => setLogDuration(Number(e.target.value) || 30)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLogModalOpen(false)}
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

      {/* Delete Confirmation Modal with Linked Events Policy */}
      <Modal
        open={Boolean(deleteConfirmTask)}
        onClose={() => setDeleteConfirmTask(null)}
        title="Xác nhận xóa công việc"
        subtitle={deleteConfirmTask ? `"${deleteConfirmTask.title}"` : undefined}
      >
        {deleteConfirmTask && (
          <div className="space-y-4 text-sm">
            {events.filter((e) => e.taskId === deleteConfirmTask.id).length > 0 ? (
              <p style={{ color: 'var(--wf-muted)' }}>
                Công việc này đang liên kết với{' '}
                <strong>{events.filter((e) => e.taskId === deleteConfirmTask.id).length} buổi</strong>{' '}
                trên lịch tuần. Bạn muốn xử lý các buổi lịch đó như thế nào?
              </p>
            ) : (
              <p style={{ color: 'var(--wf-muted)' }}>
                Bạn có chắc muốn xóa công việc này không? (Bạn vẫn có thể Hoàn tác ngay sau đó.)
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmTask(null)}
                className="wf-btn-secondary px-3.5 py-2 text-xs"
              >
                Hủy
              </button>
              {events.filter((e) => e.taskId === deleteConfirmTask.id).length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    deleteTask(deleteConfirmTask.id, true);
                    setSelectedTaskId(null);
                    setDeleteConfirmTask(null);
                    showToast('Đã xóa công việc và các buổi lịch liên kết', { canUndo: true });
                  }}
                  className="wf-btn-danger px-3.5 py-2 text-xs"
                >
                  Xóa cả buổi lịch
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  deleteTask(deleteConfirmTask.id, false);
                  setSelectedTaskId(null);
                  setDeleteConfirmTask(null);
                  showToast('Đã xóa công việc (giữ lại lịch đã xếp)', { canUndo: true });
                }}
                className="wf-btn-primary px-3.5 py-2 text-xs"
              >
                {events.filter((e) => e.taskId === deleteConfirmTask.id).length > 0
                  ? 'Chỉ xóa việc (giữ lịch)'
                  : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        )}
      </Modal>
      <ProjectManagerModal
        open={projectModalOpen}
        onClose={() => setProjectModalOpen(false)}
        onSelectProject={(projectId) => setProjectFilter(projectId)}
      />
    </div>
  );
}
