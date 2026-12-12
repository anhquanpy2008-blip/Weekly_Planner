import { useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import type {
  DateSelectArg,
  DatesSetArg,
  EventClickArg,
  EventContentArg,
  EventDropArg,
  EventInput,
  DayHeaderContentArg,
} from '@fullcalendar/core';
import type { EventResizeDoneArg } from '@fullcalendar/interaction';
import {
  AlertTriangle,
  AlignLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Layers,
  Plus,
  Repeat,
} from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import type { Holiday, MaterializedEvent } from '@/domain/types';
import {
  addDaysToDateOnly,
  formatDateOnly,
  formatDateVi,
  formatDurationCompact,
  formatShortDateVi,
  formatWeekRangeVi,
  getIsoWeekday,
  getIsoWeekNumber,
  getMondayOfWeek,
  getShortVietnameseWeekday,
  getVietnameseWeekday,
  getVietnamNow,
  MS_PER_MINUTE,
  msToVietnamIso,
  parseIsoToVnLocal,
} from '@/domain/dateUtils';
import { materializeEventsForRange } from '@/domain/recurrence';
import { getCategoryCssColor } from '@/styles/tokens';
import { formatLunarFullVi, formatLunarHeaderLabel } from '@/services/lunarProvider';
import { EventEditorModal } from '@/features/planner/EventEditorModal';
import { CopyScheduleModal } from '@/features/planner/CopyScheduleModal';
import { FreeSlotsModal } from '@/features/planner/FreeSlotsModal';
import { TemplatesModal } from '@/features/planner/TemplatesModal';

type CalendarViewType = 'timeGridWeek' | 'timeGridDay' | 'dayGridMonth' | 'listWeek';

function dateToLocalYmd(d: Date): string {
  return formatDateOnly(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function PlannerPage() {
  const calendarRef = useRef<FullCalendar | null>(null);

  const selectedWeek = useAppStore((s) => s.selectedWeek);
  const setSelectedWeek = useAppStore((s) => s.setSelectedWeek);
  const setQuickAddModalOpen = useAppStore((s) => s.setQuickAddModalOpen);
  const openSmartInput = useAppStore((s) => s.openSmartInput);
  const categories = useAppStore((s) => s.categories);
  const events = useAppStore((s) => s.events);
  const weeklyRules = useAppStore((s) => s.weeklyRules);
  const eventExceptions = useAppStore((s) => s.eventExceptions);
  const templates = useAppStore((s) => s.templates);
  const assignments = useAppStore((s) => s.assignments);
  const templateExceptions = useAppStore((s) => s.templateExceptions);
  const manualHolidays = useAppStore((s) => s.manualHolidays);
  const holidayCache = useAppStore((s) => s.holidayCache);
  const settings = useAppStore((s) => s.settings);

  const updateEvent = useAppStore((s) => s.updateEvent);
  const upsertEventException = useAppStore((s) => s.upsertEventException);
  const upsertTemplateException = useAppStore((s) => s.upsertTemplateException);
  const loadHolidaysForYear = useAppStore((s) => s.loadHolidaysForYear);
  const showToast = useAppStore((s) => s.showToast);

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [activeView, setActiveView] = useState<CalendarViewType>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'listWeek' : 'timeGridWeek',
  );
  const [visibleRange, setVisibleRange] = useState<{ start: string; end: string }>(() => ({
    start: selectedWeek,
    end: addDaysToDateOnly(selectedWeek, 6),
  }));

  // Modals
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<MaterializedEvent | null>(null);
  const [editorDefaults, setEditorDefaults] = useState<{
    date?: string;
    startTime?: string;
    endTime?: string;
    taskId?: string;
  }>({});
  const [copyOpen, setCopyOpen] = useState(false);
  const [freeSlotsOpen, setFreeSlotsOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Ensure holidays for visible year(s) are loaded
  useEffect(() => {
    const startYear = Number(visibleRange.start.slice(0, 4));
    const endYear = Number(visibleRange.end.slice(0, 4));
    if (startYear) void loadHolidaysForYear(startYear, false);
    if (endYear && endYear !== startYear) void loadHolidaysForYear(endYear, false);
  }, [visibleRange.start, visibleRange.end, loadHolidaysForYear]);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const materializedEvents = useMemo(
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
        visibleRange.start,
        visibleRange.end,
      ),
    [
      events,
      weeklyRules,
      eventExceptions,
      templates,
      assignments,
      templateExceptions,
      manualHolidays,
      visibleRange.start,
      visibleRange.end,
    ],
  );

  // Combine visible holiday/leave markers
  const visibleHolidays = useMemo<Holiday[]>(() => {
    const years = new Set([
      Number(visibleRange.start.slice(0, 4)),
      Number(visibleRange.end.slice(0, 4)),
    ]);
    const list: Holiday[] = [];
    if (settings.showPublicHolidays) {
      for (const y of years) {
        const cached = holidayCache[y]?.holidays ?? [];
        list.push(...cached);
      }
    }
    if (settings.showPersonalLeave) {
      list.push(...manualHolidays);
    }
    return list.filter((h) => h.date >= visibleRange.start && h.date <= visibleRange.end);
  }, [
    visibleRange.start,
    visibleRange.end,
    settings.showPublicHolidays,
    settings.showPersonalLeave,
    holidayCache,
    manualHolidays,
  ]);

  const fcEvents = useMemo<EventInput[]>(() => {
    const eventInputs: EventInput[] = materializedEvents.map((ev) => {
      const cat = catMap.get(ev.categoryId);
      const bg = getCategoryCssColor(cat?.kind ?? 'other');
      return {
        id: ev.id,
        title: ev.title,
        start: ev.start,
        end: ev.end,
        allDay: ev.allDay,
        backgroundColor: bg,
        borderColor: ev.hasConflict ? 'var(--wf-danger)' : 'transparent',
        textColor: 'var(--wf-cat-text)',
        editable: true,
        extendedProps: {
          kind: 'user_event',
          materialized: ev,
          categoryName: cat?.name ?? 'Khác',
        },
      };
    });

    const holidayInputs: EventInput[] = visibleHolidays.map((h) => {
      const isLeave = h.type === 'confirmed_leave' || h.type === 'personal_leave';
      const isPublic = h.type === 'public_holiday';
      return {
        id: `hol_${h.id}`,
        title: `${isLeave ? 'Nghỉ: ' : isPublic ? 'Lễ: ' : ''}${h.name}`,
        start: h.date,
        end: addDaysToDateOnly(h.date, 1),
        allDay: true,
        editable: false,
        startEditable: false,
        durationEditable: false,
        backgroundColor: isLeave
          ? 'color-mix(in srgb, var(--wf-danger) 18%, var(--wf-surface))'
          : isPublic
            ? 'color-mix(in srgb, var(--wf-warning) 20%, var(--wf-surface))'
            : 'var(--wf-surface-muted)',
        borderColor: isLeave
          ? 'var(--wf-danger)'
          : isPublic
            ? 'var(--wf-warning)'
            : 'var(--wf-border)',
        textColor: 'var(--wf-text)',
        extendedProps: {
          kind: 'holiday',
          holiday: h,
        },
      };
    });

    return [...holidayInputs, ...eventInputs];
  }, [materializedEvents, visibleHolidays, catMap]);

  const handleDatesSet = (arg: DatesSetArg) => {
    const startStr = dateToLocalYmd(arg.start);
    const endExclStr = dateToLocalYmd(arg.end);
    const endInclStr = addDaysToDateOnly(endExclStr, -1);
    setVisibleRange((prev) =>
      prev.start === startStr && prev.end === endInclStr
        ? prev
        : { start: startStr, end: endInclStr },
    );
    const mon = getMondayOfWeek(startStr);
    if (mon !== selectedWeek) {
      setSelectedWeek(mon);
    }
  };

  const handleViewChange = (nextView: CalendarViewType) => {
    setActiveView(nextView);
    calendarRef.current?.getApi().changeView(nextView);
  };

  const handleSelectSlot = (arg: DateSelectArg) => {
    if (arg.allDay) {
      setEditingEvent(null);
      setEditorDefaults({
        date: dateToLocalYmd(arg.start),
        startTime: '09:00',
        endTime: '10:30',
      });
    } else {
      const s = parseIsoToVnLocal(msToVietnamIso(arg.start.getTime()));
      const e = parseIsoToVnLocal(msToVietnamIso(arg.end.getTime()));
      setEditingEvent(null);
      setEditorDefaults({
        date: s.dateStr,
        startTime: s.timeStr,
        endTime: e.timeStr,
      });
    }
    setEditorOpen(true);
    arg.view.calendar.unselect();
  };

  const handleEventClick = (arg: EventClickArg) => {
    if (arg.event.extendedProps.kind === 'holiday') {
      const h = arg.event.extendedProps.holiday as Holiday;
      showToast(`${h.name} · Nguồn: ${h.source}`, { type: 'info' });
      return;
    }
    const mat = arg.event.extendedProps.materialized as MaterializedEvent | undefined;
    if (!mat) return;
    setEditingEvent(mat);
    setEditorDefaults({});
    setEditorOpen(true);
  };

  const persistMovedOrResized = (mat: MaterializedEvent, newStart: Date, newEnd: Date | null) => {
    let startStr: string;
    let endStr: string;
    if (mat.allDay) {
      startStr = dateToLocalYmd(newStart);
      endStr = newEnd ? dateToLocalYmd(newEnd) : addDaysToDateOnly(startStr, 1);
    } else {
      startStr = msToVietnamIso(newStart.getTime());
      endStr = newEnd
        ? msToVietnamIso(newEnd.getTime())
        : msToVietnamIso(newStart.getTime() + 60 * MS_PER_MINUTE);
    }

    if (mat.sourceType === 'event') {
      updateEvent(mat.id, { start: startStr, end: endStr });
      showToast(`Đã cập nhật lịch "${mat.title}"`, { canUndo: true });
    } else if (mat.sourceType === 'rule' && mat.seriesId && mat.occurrenceDate) {
      upsertEventException({
        seriesId: mat.seriesId,
        occurrenceDate: mat.occurrenceDate,
        cancelled: false,
        override: { start: startStr, end: endStr },
      });
      showToast(`Đã dời riêng buổi "${mat.title}"`, { canUndo: true });
    } else if (
      mat.sourceType === 'template' &&
      mat.assignmentId &&
      mat.occurrenceDate &&
      mat.blockId
    ) {
      upsertTemplateException({
        assignmentId: mat.assignmentId,
        date: mat.occurrenceDate,
        blockId: mat.blockId,
        cancelled: false,
        override: { start: startStr, end: endStr },
      });
      showToast(`Đã điều chỉnh buổi "${mat.title}" cho ngày này`, { canUndo: true });
    }
  };

  const handleEventDrop = (arg: EventDropArg) => {
    const mat = arg.event.extendedProps.materialized as MaterializedEvent | undefined;
    if (!mat || !arg.event.start) {
      arg.revert();
      return;
    }
    persistMovedOrResized(mat, arg.event.start, arg.event.end);
  };

  const handleEventResize = (arg: EventResizeDoneArg) => {
    const mat = arg.event.extendedProps.materialized as MaterializedEvent | undefined;
    if (!mat || !arg.event.start) {
      arg.revert();
      return;
    }
    persistMovedOrResized(mat, arg.event.start, arg.event.end);
  };

  const renderDayHeader = (arg: DayHeaderContentArg) => {
    const ymd = dateToLocalYmd(arg.date);
    const wd = getIsoWeekday(ymd);
    const isMonthView = arg.view.type === 'dayGridMonth';

    if (isMonthView) {
      return (
        <div className="py-1 text-xs font-semibold" style={{ color: 'var(--wf-text)' }}>
          {getShortVietnameseWeekday(wd)}
        </div>
      );
    }

    const gregorianShort = formatShortDateVi(ymd); // DD/MM
    const gregorianFull = `${getVietnameseWeekday(wd)}, ${formatDateVi(ymd)}`;
    const lunarLabel = settings.showLunarDates ? formatLunarHeaderLabel(ymd) : '';
    const tooltip = `${gregorianFull} (Dương lịch) · ${formatLunarFullVi(ymd)}`;
    const isToday = ymd === getVietnamNow().dateStr;

    return (
      <div
        className="flex flex-col items-center leading-tight py-1 px-1 select-none"
        title={tooltip}
        aria-label={tooltip}
      >
        <span
          className="text-xs font-normal"
          style={{ color: isToday ? 'var(--wf-primary)' : 'var(--wf-muted)' }}
        >
          {getShortVietnameseWeekday(wd)}
        </span>
        <span
          className="text-sm font-medium mt-0.5 wf-mono"
          style={{ color: isToday ? 'var(--wf-primary)' : 'var(--wf-text)' }}
        >
          {gregorianShort}
        </span>
        {lunarLabel && (
          <span
            className="text-[11px] font-normal mt-0.5 wf-mono"
            style={{ color: 'var(--wf-muted)' }}
          >
            {lunarLabel}
          </span>
        )}
      </div>
    );
  };

  const renderEventContent = (arg: EventContentArg) => {
    if (arg.event.extendedProps.kind === 'holiday') {
      return (
        <div className="px-1.5 py-0.5 text-[11px] font-medium truncate">
          {arg.event.title}
        </div>
      );
    }

    const mat = arg.event.extendedProps.materialized as MaterializedEvent | undefined;
    const isShort =
      mat && !mat.allDay && (Date.parse(mat.end) - Date.parse(mat.start)) / MS_PER_MINUTE <= 45;
    const startTime = mat && !mat.allDay ? parseIsoToVnLocal(mat.start).timeStr : '';
    const durMins =
      mat && !mat.allDay
        ? Math.round((Date.parse(mat.end) - Date.parse(mat.start)) / MS_PER_MINUTE)
        : 0;

    return (
      <div className="h-full flex flex-col justify-between overflow-hidden px-1 py-0.5 leading-tight">
        <div className="flex items-start justify-between gap-1">
          <span className="font-semibold text-[12px] truncate">{arg.event.title}</span>
          <div className="flex items-center gap-0.5 shrink-0">
            {mat?.sourceType === 'rule' && (
              <Repeat className="w-3 h-3 opacity-70" aria-label="Lịch lặp" />
            )}
            {mat?.hasConflict && (
              <span title="Trùng thời gian với sự kiện bận khác">
                <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--wf-danger)' }} />
              </span>
            )}
          </div>
        </div>
        {!mat?.allDay && !isShort && (
          <div className="text-[11px] opacity-80 truncate">
            {startTime} · {formatDurationCompact(durMins)}
          </div>
        )}
      </div>
    );
  };

  const slotMinTime = `${String(settings.displayStartHour).padStart(2, '0')}:00:00`;
  const slotMaxTime = `${String(Math.min(24, settings.displayEndHour)).padStart(2, '0')}:00:00`;

  return (
    <div className="space-y-5 wf-enter">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium leading-[1.15] tracking-[-0.02em]">
            Lịch tuần
          </h1>
          <p className="text-xs sm:text-[13px] mt-1.5 wf-mono" style={{ color: 'var(--wf-muted)' }}>
            Tuần {getIsoWeekNumber(selectedWeek)} · {formatWeekRangeVi(selectedWeek)}
          </p>
        </div>
        <div className="flex items-center gap-2">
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
            onClick={() => setQuickAddModalOpen(true)}
            className="wf-btn-primary h-9 px-4 text-sm inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            Tạo mới
          </button>
        </div>
      </header>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => calendarRef.current?.getApi().prev()}
            aria-label="Tuần trước"
            className="wf-btn-secondary w-9 h-9 inline-flex items-center justify-center"
          >
            <ChevronLeft className="w-4 h-4" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => calendarRef.current?.getApi().today()}
            className="wf-btn-secondary h-9 px-3.5 text-xs sm:text-sm"
          >
            Hôm nay
          </button>
          <button
            type="button"
            onClick={() => calendarRef.current?.getApi().next()}
            aria-label="Tuần sau"
            className="wf-btn-secondary w-9 h-9 inline-flex items-center justify-center"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTemplatesOpen(true)}
            className="wf-btn-secondary h-9 px-3 text-xs sm:text-sm inline-flex items-center gap-1.5"
          >
            <Layers className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--wf-muted)' }} />
            <span className="hidden sm:inline">Mẫu ngày</span>
          </button>
          <button
            type="button"
            onClick={() => setFreeSlotsOpen(true)}
            className="wf-btn-secondary h-9 px-3 text-xs sm:text-sm inline-flex items-center gap-1.5"
          >
            <Clock className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--wf-muted)' }} />
            <span className="hidden sm:inline">Giờ trống</span>
          </button>
          <button
            type="button"
            onClick={() => setCopyOpen(true)}
            className="wf-btn-secondary h-9 px-3 text-xs sm:text-sm inline-flex items-center gap-1.5"
          >
            <Copy className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--wf-muted)' }} />
            Sao chép
          </button>

          {/* View Switcher */}
          <div className="wf-segmented" role="tablist" aria-label="Chế độ xem lịch">
            {(
              [
                { id: 'timeGridWeek', label: 'Tuần' },
                { id: 'timeGridDay', label: 'Ngày' },
                { id: 'dayGridMonth', label: 'Tháng' },
                { id: 'listWeek', label: 'Danh sách' },
              ] as { id: CalendarViewType; label: string }[]
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={activeView === v.id}
                onClick={() => handleViewChange(v.id)}
                className="wf-segmented-item text-xs"
              >
                {v.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingEvent(null);
              setEditorDefaults({
                date: getVietnamNow().dateStr,
                startTime: '09:00',
                endTime: '10:30',
              });
              setEditorOpen(true);
            }}
            className="wf-btn-primary h-9 px-3.5 text-xs sm:text-sm inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            Lịch
          </button>
        </div>
      </div>

      {/* Category legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs">
        {categories.map((c) => (
          <span key={c.id} className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full border"
              style={{
                backgroundColor: getCategoryCssColor(c.kind),
                borderColor: 'color-mix(in srgb, var(--wf-text) 16%, transparent)',
              }}
            />
            <span style={{ color: 'var(--wf-muted)' }}>{c.name}</span>
          </span>
        ))}
      </div>

      {/* FullCalendar Container */}
      <div className="wf-card p-2 sm:p-3 wf-calendar overflow-x-auto">
        <div className={isMobile && activeView === 'timeGridWeek' ? 'min-w-[680px]' : ''}>
          <FullCalendar
            ref={calendarRef}
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
            initialView={activeView}
            initialDate={selectedWeek}
            headerToolbar={false}
            firstDay={1}
            locale="vi"
            allDayText="Cả ngày"
            noEventsText="Không có hoạt động nào trong khoảng thời gian này."
            slotMinTime={slotMinTime}
            slotMaxTime={slotMaxTime}
            slotDuration="00:30:00"
            slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            nowIndicator={true}
            selectable={true}
            selectMirror={true}
            editable={true}
            eventOverlap={true}
            height="auto"
            contentHeight={activeView === 'dayGridMonth' ? 620 : 680}
            events={fcEvents}
            datesSet={handleDatesSet}
            select={handleSelectSlot}
            eventClick={handleEventClick}
            eventDrop={handleEventDrop}
            eventResize={handleEventResize}
            dayHeaderContent={renderDayHeader}
            eventContent={renderEventContent}
          />
        </div>
      </div>

      {/* Modals */}
      <EventEditorModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        editingEvent={editingEvent}
        initialDate={editorDefaults.date}
        initialStartTime={editorDefaults.startTime}
        initialEndTime={editorDefaults.endTime}
        initialTaskId={editorDefaults.taskId}
      />

      <CopyScheduleModal
        open={copyOpen}
        onClose={() => setCopyOpen(false)}
        currentWeekStart={selectedWeek}
      />

      <FreeSlotsModal
        open={freeSlotsOpen}
        onClose={() => setFreeSlotsOpen(false)}
        onSelectSlot={(slot) => {
          setEditingEvent(null);
          setEditorDefaults(slot);
          setEditorOpen(true);
        }}
      />

      <TemplatesModal open={templatesOpen} onClose={() => setTemplatesOpen(false)} />
    </div>
  );
}
