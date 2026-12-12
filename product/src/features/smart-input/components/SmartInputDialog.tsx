import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignLeft,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Cpu,
  Eraser,
  FileText,
  ListTodo,
  Loader2,
  Repeat,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { PRIORITY_OPTIONS } from '@/components/ui/PriorityBadge';
import { useAppStore } from '@/store/appStore';
import type { CategoryKind, Priority } from '@/domain/types';
import {
  formatWeekRangeVi,
  getIsoWeekNumber,
  getIsoWeekday,
  getShortVietnameseWeekday,
  getVietnamNow,
} from '@/domain/dateUtils';
import {
  fetchGroqServerStatus,
  getGroqConfigStatus,
  GroqApiError,
  type GroqConfigStatus,
} from '@/api/groqApi';
import { parseLocalSmartInput, shouldEscalateToAi } from '@/features/smart-input/parsers/localParser';
import { parseWithGroqAi } from '@/features/smart-input/parsers/aiParser';
import { validateEventTimes } from '@/features/smart-input/schemas/importSchema';
import { annotateImportConflicts } from '@/features/smart-input/utils/conflictDetection';
import { buildSmartImportPayload } from '@/features/smart-input/services/importService';
import type {
  ConflictResolutionAction,
  ImportEventDraft,
  ImportNoteDraft,
  ImportTaskDraft,
  ParseContext,
  ParseMode,
  SmartParseResult,
} from '@/features/smart-input/types';

const EXAMPLE_INPUTS: { label: string; text: string }[] = [
  {
    label: 'Lịch tuần tiếng Việt tự nhiên',
    text: `Thứ 2 đến thứ 6:
8h–12h làm việc tại công ty.
13h–17h30 làm việc.

Thứ 2, 4, 6:
18h–19h tập gym.

Thứ 3:
20h–22h học tiếng Anh.

Thứ 7:
8h–11h nghiên cứu AI.

Chủ nhật:
Nghỉ ngơi và chuẩn bị cho tuần tiếp theo.`,
  },
  {
    label: 'Lịch làm việc + nghỉ trưa + công việc',
    text: `Thứ 2 đến thứ 6 làm việc từ 8h đến 17h, nghỉ trưa từ 12h đến 13h.
Thứ 3 và thứ 5 học tiếng Anh từ 19h đến 21h.
Nộp báo cáo trước thứ 6, ưu tiên cao.
Hoàn thành bài tập React trước chủ nhật.
Chuẩn bị slide thuyết trình vào thứ 4, dự kiến mất 2 tiếng.`,
  },
  {
    label: 'Cú pháp nhanh Offline (T2-T6 & TASK)',
    text: `T2-T6 08:00-12:00 Làm việc
T2-T6 13:30-17:30 Làm việc
T4,T6 18:00-19:00 Gym
T3 19:00-21:00 Học tiếng Anh
TASK Nộp báo cáo | T6 | high
TASK Hoàn thành bài tập | CN | medium
TASK Đọc tài liệu | tomorrow | low`,
  },
];

const CATEGORY_KIND_OPTIONS: { value: CategoryKind; label: string }[] = [
  { value: 'work', label: 'Công việc' },
  { value: 'study', label: 'Học tập' },
  { value: 'health', label: 'Sức khỏe' },
  { value: 'personal', label: 'Cá nhân' },
  { value: 'rest', label: 'Nghỉ ngơi' },
  { value: 'other', label: 'Khác' },
];

export const SmartInputDialog: React.FC = () => {
  const open = useAppStore((s) => s.smartInputOpen);
  const initialText = useAppStore((s) => s.smartInputInitialText);
  const closeSmartInput = useAppStore((s) => s.closeSmartInput);
  const selectedWeek = useAppStore((s) => s.selectedWeek);
  const categories = useAppStore((s) => s.categories);
  const events = useAppStore((s) => s.events);
  const weeklyRules = useAppStore((s) => s.weeklyRules);
  const eventExceptions = useAppStore((s) => s.eventExceptions);
  const templates = useAppStore((s) => s.templates);
  const assignments = useAppStore((s) => s.assignments);
  const templateExceptions = useAppStore((s) => s.templateExceptions);
  const manualHolidays = useAppStore((s) => s.manualHolidays);
  const applySmartImportBatch = useAppStore((s) => s.applySmartImportBatch);
  const showToast = useAppStore((s) => s.showToast);

  const [groqConfig, setGroqConfig] = useState<GroqConfigStatus>(() => getGroqConfigStatus());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void fetchGroqServerStatus().then((status) => {
      if (active) setGroqConfig(status);
    });
    return () => {
      active = false;
    };
  }, [open]);

  const [inputText, setInputText] = useState('');
  const [parseMode, setParseMode] = useState<ParseMode>('auto');
  const [exampleIdx, setExampleIdx] = useState(0);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [confirmReplacePending, setConfirmReplacePending] = useState(false);

  // Parsed & editable preview state
  const [parseSource, setParseSource] = useState<'local' | 'ai'>('local');
  const [modelUsed, setModelUsed] = useState<string | undefined>(undefined);
  const [eventDrafts, setEventDrafts] = useState<ImportEventDraft[]>([]);
  const [taskDrafts, setTaskDrafts] = useState<ImportTaskDraft[]>([]);
  const [noteDrafts, setNoteDrafts] = useState<ImportNoteDraft[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [unresolvedLines, setUnresolvedLines] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      if (initialText) {
        setInputText(initialText);
      }
      setStep('input');
      setParseError(null);
      setConfirmReplacePending(false);
    } else {
      abortRef.current?.abort();
    }
  }, [open, initialText]);

  const materializeInput = useMemo(
    () => ({
      events,
      weeklyRules,
      eventExceptions,
      templates,
      assignments,
      templateExceptions,
      confirmedLeaves: manualHolidays,
    }),
    [events, weeklyRules, eventExceptions, templates, assignments, templateExceptions, manualHolidays],
  );

  const applyParsedResult = (result: SmartParseResult) => {
    const annotatedEvents = annotateImportConflicts(result.events, materializeInput);
    setParseSource(result.source);
    setModelUsed(result.modelUsed);
    setEventDrafts(annotatedEvents);
    setTaskDrafts(result.tasks);
    setNoteDrafts(result.notes);
    setWarnings(result.warnings);
    setUnresolvedLines(result.unresolvedLines);
    setStep('preview');
  };

  const runParse = async (forcedMode?: ParseMode) => {
    if (isParsing) return;
    const trimmed = inputText.trim();
    if (!trimmed) {
      setParseError('Vui lòng nhập nội dung lịch trình hoặc công việc trước khi phân tích.');
      return;
    }

    setParseError(null);
    const mode = forcedMode ?? parseMode;
    const ctx: ParseContext = {
      selectedWeekStart: selectedWeek,
      todayDate: getVietnamNow().dateStr,
      timeZone: 'Asia/Ho_Chi_Minh',
    };

    if (mode === 'local') {
      const localRes = parseLocalSmartInput(trimmed, ctx);
      applyParsedResult(localRes);
      return;
    }

    if (mode === 'auto') {
      const localRes = parseLocalSmartInput(trimmed, ctx);
      if (!groqConfig.configured || !shouldEscalateToAi(trimmed, localRes)) {
        applyParsedResult(localRes);
        return;
      }
    }

    // AI Parser path
    if (!groqConfig.configured) {
      setParseError(
        'AI chưa được cấu hình (thiếu GROQ_API_KEY trên máy chủ). Bạn có thể chuyển sang bộ phân tích Offline ngay bên dưới.',
      );
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsParsing(true);

    try {
      const aiRes = await parseWithGroqAi(trimmed, ctx, { signal: controller.signal });
      applyParsedResult(aiRes);
    } catch (err) {
      if (err instanceof GroqApiError) {
        setParseError(err.message);
      } else if (err instanceof Error) {
        setParseError(err.message);
      } else {
        setParseError('Không thể phân tích bằng AI. Bạn có thể thử bộ phân tích offline.');
      }
    } finally {
      setIsParsing(false);
      abortRef.current = null;
    }
  };

  const handleCancelRequest = () => {
    abortRef.current?.abort();
    setIsParsing(false);
  };

  const updateEventDraft = (tempId: string, patch: Partial<ImportEventDraft>) => {
    setEventDrafts((prev) => {
      const updated = prev.map((ev) => {
        if (ev.tempId !== tempId) return ev;
        const next = { ...ev, ...patch };
        next.validationError = validateEventTimes(next.allDay, next.startTime, next.endTime);
        return next;
      });
      return annotateImportConflicts(updated, materializeInput);
    });
  };

  const updateTaskDraft = (tempId: string, patch: Partial<ImportTaskDraft>) => {
    setTaskDrafts((prev) => prev.map((t) => (t.tempId === tempId ? { ...t, ...patch } : t)));
  };

  const summary = useMemo(() => {
    const selectedEvents = eventDrafts.filter((e) => e.selected && !e.validationError);
    const selectedTasks = taskDrafts.filter((t) => t.selected && t.title.trim().length > 0);
    const selectedNotes = noteDrafts.filter((n) => n.selected);
    const conflictCount = eventDrafts.filter((e) => e.conflicts.length > 0).length;
    const replaceCount = selectedEvents.filter(
      (e) =>
        e.conflictAction === 'replace' &&
        e.conflicts.some((c) => c.kind === 'duplicate' || c.kind === 'overlap'),
    ).length;
    return {
      totalEvents: eventDrafts.length,
      totalTasks: taskDrafts.length,
      totalNotes: noteDrafts.length,
      selectedTotal: selectedEvents.length + selectedTasks.length + selectedNotes.length,
      conflictCount,
      replaceCount,
      warningCount: warnings.length + unresolvedLines.length,
    };
  }, [eventDrafts, taskDrafts, noteDrafts, warnings.length, unresolvedLines.length]);

  const executeImport = (importAllValid: boolean) => {
    const targetEvents = importAllValid
      ? eventDrafts.map((e) => ({ ...e, selected: !e.validationError }))
      : eventDrafts;
    const targetTasks = importAllValid
      ? taskDrafts.map((t) => ({ ...t, selected: true }))
      : taskDrafts;
    const targetNotes = importAllValid
      ? noteDrafts.map((n) => ({ ...n, selected: true }))
      : noteDrafts;

    const hasReplace = targetEvents.some(
      (e) =>
        e.selected &&
        e.conflictAction === 'replace' &&
        e.conflicts.some((c) => c.kind === 'duplicate' || c.kind === 'overlap'),
    );

    if (hasReplace && !confirmReplacePending) {
      setConfirmReplacePending(true);
      return;
    }

    const payload = buildSmartImportPayload(
      targetEvents,
      targetTasks,
      targetNotes,
      categories,
      selectedWeek,
    );

    const totalAdded =
      payload.newEvents.length +
      payload.newRules.length +
      payload.newTasks.length +
      payload.newNotes.length;

    if (totalAdded === 0) {
      showToast('Không có mục hợp lệ nào để nhập (các mục trùng đã được bỏ qua).', {
        type: 'warning',
      });
      return;
    }

    applySmartImportBatch(
      payload,
      `Smart Input (${payload.newEvents.length + payload.newRules.length} lịch, ${payload.newTasks.length} công việc)`,
    );

    showToast(
      `Đã nhập ${payload.newEvents.length + payload.newRules.length} lịch trình, ${payload.newTasks.length} công việc${
        payload.skippedCount > 0 ? ` (bỏ qua ${payload.skippedCount} trùng)` : ''
      }`,
      { canUndo: true, type: 'success' },
    );
    setConfirmReplacePending(false);
    setInputText('');
    closeSmartInput();
  };

  return (
    <Modal
      open={open}
      onClose={closeSmartInput}
      title="Smart Input — Nhập lịch thông minh"
      subtitle={`Tuần đang chọn: ${formatWeekRangeVi(selectedWeek)} (Tuần ${getIsoWeekNumber(selectedWeek)}) · Múi giờ Việt Nam (UTC+7)`}
      maxWidthClass="max-w-3xl"
    >
      {step === 'input' ? (
        <div className="space-y-4">
          {/* Status & Mode Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs">
              {groqConfig.configured ? (
                <span
                  className="inline-flex items-center gap-1.5 font-medium wf-mono"
                  style={{ color: 'var(--wf-success)' }}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: 'var(--wf-success)' }}
                  />
                  Groq AI ({groqConfig.model})
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 font-normal wf-mono"
                  style={{ color: 'var(--wf-muted)' }}
                >
                  <WifiOff className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Chế độ Offline (chưa cấu hình Groq key)
                </span>
              )}
            </div>

            <div className="wf-segmented" role="tablist" aria-label="Chế độ phân tích">
              {(
                [
                  { id: 'auto', label: 'Tự động' },
                  { id: 'local', label: 'Offline Parser' },
                  { id: 'ai', label: 'Groq AI' },
                ] as { id: ParseMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={parseMode === m.id}
                  onClick={() => setParseMode(m.id)}
                  className="wf-segmented-item text-xs"
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Multiline Textarea */}
          <div>
            <textarea
              rows={8}
              className="wf-input resize-y text-sm leading-relaxed"
              placeholder={`Nhập lịch trình cả tuần hoặc danh sách công việc bằng tiếng Việt / tiếng Anh...\n\nVí dụ:\nThứ 2 đến thứ 6: 8h-12h làm việc, 13h-17h làm việc\nThứ 2, 4, 6: 18h-19h tập gym\nTASK Nộp báo cáo | T6 | high`}
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                setParseError(null);
              }}
              disabled={isParsing}
              aria-label="Nội dung lịch trình ngôn ngữ tự nhiên"
            />
            <div
              className="flex flex-wrap items-center justify-between gap-2 mt-1.5 text-xs"
              style={{ color: 'var(--wf-muted)' }}
            >
              <span>{inputText.length} ký tự</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const ex = EXAMPLE_INPUTS[exampleIdx % EXAMPLE_INPUTS.length];
                    setInputText(ex.text);
                    setExampleIdx((i) => i + 1);
                    setParseError(null);
                  }}
                  className="wf-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Chèn ví dụ ({EXAMPLE_INPUTS[exampleIdx % EXAMPLE_INPUTS.length].label})
                </button>
                {inputText.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setInputText('');
                      setParseError(null);
                    }}
                    className="wf-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1"
                  >
                    <Eraser size={12} />
                    Xóa
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Error Banner (preserves user text + offers Local Parser fallback) */}
          {parseError && (
            <div
              className="p-3.5 rounded-xl border text-xs space-y-2"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--wf-danger) 10%, transparent)',
                borderColor: 'var(--wf-danger)',
              }}
              role="alert"
            >
              <div className="font-semibold" style={{ color: 'var(--wf-danger)' }}>
                {parseError}
              </div>
              <button
                type="button"
                onClick={() => void runParse('local')}
                className="wf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
              >
                <Cpu size={13} />
                Thử phân tích bằng Offline Parser
              </button>
            </div>
          )}

          {/* Input Actions */}
          <div
            className="pt-3 border-t flex items-center justify-between gap-2 flex-wrap"
            style={{ borderColor: 'var(--wf-border)' }}
          >
            <span className="text-xs" style={{ color: 'var(--wf-muted)' }}>
              AI chỉ đề xuất dữ liệu — bạn luôn xem trước & chỉnh sửa trước khi lưu.
            </span>
            <div className="flex items-center gap-2">
              {isParsing ? (
                <button
                  type="button"
                  onClick={handleCancelRequest}
                  className="wf-btn-secondary px-4 py-2 text-sm"
                >
                  Hủy yêu cầu
                </button>
              ) : (
                <button
                  type="button"
                  onClick={closeSmartInput}
                  className="wf-btn-secondary px-4 py-2 text-sm"
                >
                  Đóng
                </button>
              )}
              <button
                type="button"
                disabled={isParsing || !inputText.trim()}
                onClick={() => void runParse()}
                className="wf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5"
              >
                {isParsing ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Đang phân tích...
                  </>
                ) : (
                  <>
                    <AlignLeft className="w-4 h-4" strokeWidth={1.5} />
                    Phân tích lịch
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Editable Preview Step */
        <div className="space-y-4">
          {/* Summary Bar */}
          <div
            className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              backgroundColor: 'var(--wf-surface-muted)',
              borderColor: 'var(--wf-border)',
            }}
          >
            <div className="flex flex-wrap items-center gap-3 font-medium">
              <span className="inline-flex items-center gap-1">
                <Calendar size={13} style={{ color: 'var(--wf-primary)' }} />
                {summary.totalEvents} sự kiện
              </span>
              <span className="inline-flex items-center gap-1">
                <ListTodo size={13} style={{ color: 'var(--wf-primary)' }} />
                {summary.totalTasks} công việc
              </span>
              {summary.totalNotes > 0 && (
                <span className="inline-flex items-center gap-1">
                  <FileText size={13} />
                  {summary.totalNotes} ghi chú
                </span>
              )}
              {summary.conflictCount > 0 && (
                <span
                  className="inline-flex items-center gap-1 font-semibold"
                  style={{ color: 'var(--wf-warning)' }}
                >
                  <AlertTriangle size={13} />
                  {summary.conflictCount} trùng/xung đột
                </span>
              )}
            </div>
            <span style={{ color: 'var(--wf-muted)' }}>
              Nguồn: {parseSource === 'ai' ? `Groq AI (${modelUsed})` : 'Offline Parser'} · Đã chọn:{' '}
              <strong>{summary.selectedTotal}</strong>
            </span>
          </div>

          {/* Warnings & Unresolved */}
          {(warnings.length > 0 || unresolvedLines.length > 0) && (
            <div
              className="p-3 rounded-xl border text-xs space-y-1.5"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--wf-warning) 10%, transparent)',
                borderColor: 'var(--wf-warning)',
              }}
            >
              {warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <AlertTriangle size={13} className="shrink-0 mt-0.5" style={{ color: 'var(--wf-warning)' }} />
                  <span>{w}</span>
                </div>
              ))}
              {unresolvedLines.length > 0 && (
                <div className="pt-1">
                  <div className="font-semibold mb-1">Dòng chưa phân tích được (không tự ý bỏ qua):</div>
                  <ul className="list-disc pl-4 space-y-0.5" style={{ color: 'var(--wf-muted)' }}>
                    {unresolvedLines.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Events Section */}
          {eventDrafts.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-medium" style={{ color: 'var(--wf-muted)' }}>
                Sự kiện đề xuất ({eventDrafts.length})
              </h3>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {eventDrafts.map((ev) => {
                  const hasConflict = ev.conflicts.length > 0;
                  return (
                    <div
                      key={ev.tempId}
                      className="p-3 rounded-xl border space-y-2"
                      style={{
                        backgroundColor: 'var(--wf-surface)',
                        borderColor: ev.validationError
                          ? 'var(--wf-danger)'
                          : hasConflict
                            ? 'var(--wf-warning)'
                            : 'var(--wf-border)',
                        opacity: ev.selected ? 1 : 0.55,
                      }}
                    >
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-1 flex justify-center">
                          <input
                            type="checkbox"
                            checked={ev.selected}
                            onChange={(e) => updateEventDraft(ev.tempId, { selected: e.target.checked })}
                            aria-label={`Chọn sự kiện ${ev.title}`}
                          />
                        </div>
                        <input
                          type="text"
                          className="col-span-10 sm:col-span-4 wf-input py-1 text-xs font-medium"
                          value={ev.title}
                          onChange={(e) => updateEventDraft(ev.tempId, { title: e.target.value })}
                        />
                        <input
                          type="date"
                          className="col-span-5 sm:col-span-2 wf-input py-1 text-xs"
                          value={ev.date}
                          onChange={(e) => updateEventDraft(ev.tempId, { date: e.target.value })}
                        />
                        {!ev.allDay ? (
                          <div className="col-span-6 sm:col-span-3 flex items-center gap-1">
                            <input
                              type="time"
                              className="wf-input py-1 px-1.5 text-xs"
                              value={ev.startTime}
                              onChange={(e) =>
                                updateEventDraft(ev.tempId, { startTime: e.target.value })
                              }
                            />
                            <span className="text-xs">–</span>
                            <input
                              type="time"
                              className="wf-input py-1 px-1.5 text-xs"
                              value={ev.endTime}
                              onChange={(e) =>
                                updateEventDraft(ev.tempId, { endTime: e.target.value })
                              }
                            />
                          </div>
                        ) : (
                          <div className="col-span-6 sm:col-span-3 text-xs font-medium px-2" style={{ color: 'var(--wf-muted)' }}>
                            Cả ngày
                          </div>
                        )}
                        <div className="col-span-12 sm:col-span-2 flex items-center gap-1">
                          <select
                            className="wf-input py-1 px-1.5 text-xs flex-1"
                            value={ev.categoryKind}
                            onChange={(e) =>
                              updateEventDraft(ev.tempId, {
                                categoryKind: e.target.value as CategoryKind,
                              })
                            }
                          >
                            {CATEGORY_KIND_OPTIONS.map((c) => (
                              <option key={c.value} value={c.value}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setEventDrafts((prev) => prev.filter((x) => x.tempId !== ev.tempId))
                            }
                            aria-label="Xóa mục này khỏi danh sách nhập"
                            className="p-1 cursor-pointer"
                            style={{ color: 'var(--wf-danger)' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      {/* Recurrence badge & toggle */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pl-7 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            updateEventDraft(ev.tempId, {
                              recurrence: ev.recurrence
                                ? null
                                : { weekdays: [getIsoWeekday(ev.date)], intervalWeeks: 1 },
                            })
                          }
                          className="inline-flex items-center gap-1 cursor-pointer underline"
                          style={{ color: ev.recurrence ? 'var(--wf-primary)' : 'var(--wf-muted)' }}
                        >
                          <Repeat size={11} />
                          {ev.recurrence
                            ? `Lặp hàng tuần (${ev.recurrence.weekdays.map(getShortVietnameseWeekday).join(', ')}${ev.recurrence.untilDate ? ` đến ${ev.recurrence.untilDate}` : ''})`
                            : 'Sự kiện một lần (bấm để bật lặp tuần)'}
                        </button>

                        {ev.validationError && (
                          <span className="font-medium" style={{ color: 'var(--wf-danger)' }}>
                            {ev.validationError}
                          </span>
                        )}
                      </div>

                      {/* Conflict Resolver */}
                      {hasConflict && (
                        <div
                          className="ml-7 p-2 rounded-lg text-[11px] flex flex-wrap items-center justify-between gap-2"
                          style={{
                            backgroundColor: 'color-mix(in srgb, var(--wf-warning) 12%, transparent)',
                          }}
                        >
                          <span>
                            <strong>
                              {ev.conflicts[0].kind === 'duplicate' ? 'Trùng y hệt:' : 'Chồng giờ:'}
                            </strong>{' '}
                            {ev.conflicts[0].existingTitle} ({ev.conflicts[0].existingTimeRange})
                          </span>
                          <select
                            className="wf-input py-0.5 px-2 text-[11px] w-auto"
                            value={ev.conflictAction}
                            onChange={(e) =>
                              updateEventDraft(ev.tempId, {
                                conflictAction: e.target.value as ConflictResolutionAction,
                              })
                            }
                            aria-label="Cách xử lý xung đột"
                          >
                            <option value="skip">Bỏ qua mục này</option>
                            <option value="keep">Giữ cả hai</option>
                            <option value="replace">Thay thế lịch cũ</option>
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tasks Section */}
          {taskDrafts.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-medium" style={{ color: 'var(--wf-muted)' }}>
                Công việc đề xuất ({taskDrafts.length})
              </h3>
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {taskDrafts.map((t) => (
                  <div
                    key={t.tempId}
                    className="p-2.5 rounded-xl border grid grid-cols-12 gap-2 items-center"
                    style={{
                      backgroundColor: 'var(--wf-surface)',
                      borderColor: 'var(--wf-border)',
                      opacity: t.selected ? 1 : 0.55,
                    }}
                  >
                    <div className="col-span-1 flex justify-center">
                      <input
                        type="checkbox"
                        checked={t.selected}
                        onChange={(e) => updateTaskDraft(t.tempId, { selected: e.target.checked })}
                        aria-label={`Chọn công việc ${t.title}`}
                      />
                    </div>
                    <input
                      type="text"
                      className="col-span-10 sm:col-span-5 wf-input py-1 text-xs font-medium"
                      value={t.title}
                      onChange={(e) => updateTaskDraft(t.tempId, { title: e.target.value })}
                    />
                    <input
                      type="date"
                      className="col-span-5 sm:col-span-2 wf-input py-1 text-xs"
                      value={t.dueDate ?? ''}
                      onChange={(e) =>
                        updateTaskDraft(t.tempId, { dueDate: e.target.value || undefined })
                      }
                    />
                    <select
                      className="col-span-5 sm:col-span-3 wf-input py-1 text-xs"
                      value={t.priority}
                      onChange={(e) =>
                        updateTaskDraft(t.tempId, { priority: e.target.value as Priority })
                      }
                    >
                      {PRIORITY_OPTIONS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setTaskDrafts((prev) => prev.filter((x) => x.tempId !== t.tempId))
                      }
                      aria-label="Xóa công việc khỏi danh sách nhập"
                      className="col-span-2 sm:col-span-1 p-1 cursor-pointer flex justify-center"
                      style={{ color: 'var(--wf-danger)' }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Replace Explicit Confirmation Banner */}
          {confirmReplacePending && (
            <div
              className="p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--wf-danger) 10%, transparent)',
                borderColor: 'var(--wf-danger)',
              }}
            >
              <span className="font-semibold" style={{ color: 'var(--wf-danger)' }}>
                Xác nhận thay thế {summary.replaceCount} lịch cũ bị trùng? (Bạn vẫn có thể Hoàn tác ngay sau khi nhập)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReplacePending(false)}
                  className="wf-btn-secondary px-3 py-1 text-xs"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => executeImport(false)}
                  className="wf-btn-danger px-3 py-1 text-xs"
                >
                  Xác nhận thay thế & Nhập
                </button>
              </div>
            </div>
          )}

          {/* Preview Actions */}
          <div
            className="pt-3 border-t flex flex-wrap items-center justify-between gap-2"
            style={{ borderColor: 'var(--wf-border)' }}
          >
            <button
              type="button"
              onClick={() => {
                setStep('input');
                setConfirmReplacePending(false);
              }}
              className="wf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <ArrowLeft size={14} />
              Sửa văn bản
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={closeSmartInput}
                className="wf-btn-secondary px-3 py-2 text-xs"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={eventDrafts.length + taskDrafts.length + noteDrafts.length === 0}
                onClick={() => executeImport(true)}
                className="wf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1"
              >
                <CheckCircle2 size={14} />
                Nhập tất cả hợp lệ
              </button>
              <button
                type="button"
                disabled={summary.selectedTotal === 0}
                onClick={() => executeImport(false)}
                className="wf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} />
                Nhập mục đã chọn ({summary.selectedTotal})
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};
