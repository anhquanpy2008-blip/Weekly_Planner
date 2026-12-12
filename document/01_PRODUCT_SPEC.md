# 01 — Product specification

## Product principles
Personal productivity, not team management. Support student, professional and hybrid presets through editable categories, not separate implementations. Vietnamese-first. Users may start immediately without account. P0 is required MVP, P1 enhancement, P2 future; deliver in this order.

## Navigation / routes
| Route | Page | Priority |
|---|---|---|
| `/` | Dashboard / Tổng quan | P0 |
| `/planner` | Lịch tuần (default), ngày, tháng, agenda | P0 |
| `/tasks` | Công việc, list + filters | P0 |
| `/notes` | Ghi chú | P0 |
| `/goals` | Mục tiêu | P0 |
| `/analytics` | Thống kê tuần | P0 |
| `/settings` | Cài đặt, theme, backup, holiday settings | P0 |
| `/habits` | Thói quen | P1 |
| `/focus` | Pomodoro / timer | P1 |

### Dashboard (P0)
Top bar: greeting, current Vietnamese date, selected week, Quick Add. KPI cards: weekly tasks completed/total, planned study/work hours (label actual separately), upcoming deadlines (next 7 days), free time remaining today. Main: today's agenda sorted by start; current/next event with time; pending task list priority/deadline sorted; upcoming deadlines and overdue badge; weekly goals with progress; remaining free intervals; compact week preview. Clicking each widget opens corresponding route/filter. Quick note and holiday next (if available). Empty dashboard provides actions. P1: widget reorder/visibility, countdown and review prompt.

### Weekly Planner (P0 core)
- Default current Monday–Sunday. Navigate previous/next/today; week/day/month/agenda views. Day headers display solar date and optional lunar date; holiday/leave markers in all-day row. Show current-time marker and configurable display range (default 06:00–23:00); allow full-day event editing. Desktop time grid, mobile day/agenda. Event category color plus text labels.
- Event editor: title required, date, start/end, all-day, category, description, location optional, linked task optional, repeat rule, busy/free, reminder optional. Validate end > start; all-day end exclusive. Support CRUD, click/select slot, drag move, resize, duplicate; keyboard/form alternatives. Past/ongoing status is not task completion.
- Conflict warning for overlapping busy events; let user confirm/undo; adjacent intervals not conflicting. Show preview before bulk overwrite.
- Copy event: new ID, preserve content/time duration, target date/time; do not duplicate task itself, completion or actual logs. Optional keep task link explicitly.
- Copy day: source date → multiple target dates, including another week. Copy all eligible events or selection; independent copy vs linked template. Conflict policies: skip overlapping/duplicate events; replace only overlapping conflicting target event occurrences (not entire day, not holidays); keep both with warning. Preview affected items and confirm. Default skip. Never copy holiday/leave system entries or logs. For cross-midnight events use start-date ownership and preserve duration.
- Copy week: source week to selected target week; align weekday/time; same policies; no self-copy. Undo or transactional cancellation. Copy only occurrences within source week, not entire recurrence rule unless explicitly selected.
- Weekly recurrence: weekdays, start date, optional until/count, weekly interval. Edit/delete scope: this occurrence, all, this and future (split series if implemented). Minimum P0 this occurrence + all; this and future P1. Date exceptions preserve individual modifications. Optional skip user-confirmed leave days; never silently skip holidays from unverified API.
- Day template: save recurring timetable pattern (time/category/title); apply independently or link selected weekdays to a template. Linked groups update together, with per-date overrides. Support unlink and edit a single date. Week template P1 (copy week P0).
- Free slots: find intervals of chosen duration within daily availability, optionally include breaks, exclude past time for today, select a slot to create a task event.

### Tasks (P0)
Fields: title, description, category, project/tag optional, priority (urgent/high/medium/low/none), status (todo/in_progress/done), due date/time optional, planned week optional, estimate minutes, subtasks, created/updated/completed timestamps, notes relation. Task list with Today / This week / Upcoming / Overdue / Done / All filters; sort by priority then due date; search; add/edit/delete/complete; completion reversible. Subtasks checklist; show count and progress. Manual percent optional only for tasks without subtasks, final completion requires explicit status or confirmed auto completion. Task scheduling creates a linked event, not a duplicate task. One task may have multiple sessions. Task due date remains distinct from scheduled time. Reschedule pending tasks using explicit user action, not silently. P1 Kanban, recurring tasks, projects, Eisenhower, attachments (local file size limits; defer if no IndexedDB).

### Notes (P0)
Create/edit/delete/search/pin; autosave with feedback, Markdown or plain text editor plus safe preview, tags; link note to event/task optionally; daily/weekly note via date/week key; export Markdown. No cloud attachments. P1 folders, templates, richer editor.

### Goals (P0)
Create/edit/delete goals with week start, metric (task_count, minutes, count, manual_percent), target, category/task IDs, optional manual value. Task-count uses selected tasks completed in that week; minutes use actual time logs only, not planned hours; count manual increments; manual percent bounded 0–100. Show raw actual/target plus progress capped visually at 100%. Dashboard weekly progress and goal details. Distinguish task completion rate vs goal completion rate. P1 monthly/yearly goals and review history.

### Analytics (P0)
Selected week, chart by weekday and category, separate planned and actual totals, completion rate, overdue, on-time completion, available time, completed vs remaining goals. Category totals can overlap if planning conflicts; mark or deduplicate and explain as architecture specifies. Empty states and labels, no invented productivity scores. User can add/edit/delete actual time logs manually; link to task/event/category. P1 Focus timer and planned-vs-actual trend, previous week comparison, export CSV.

### Holidays and lunar dates (P0)
Fetch keyless external public holiday API by year with validated normalization, timeout and cache; fallback to computed fixed/lunar dates or bundled fixture clearly labeled. Show loading, refresh, offline/error status and source. Distinguish observance, provider-reported public holiday, and confirmed actual leave. User can manually add/edit/remove personal leave and verified official schedules; no claim of official holiday duration if unknown. Lunar conversion on client (Vietnam UTC+7), handle leap month. Toggle lunar date, public holiday and personal leave layers.

### Settings and themes (P0)
Light/dark/system, preset themes Sage, Ocean, Lavender, Coffee, Midnight, Forest; custom theme editor with color inputs, live preview, name, save, rename, duplicate, delete, reset. Theme import/export JSON, validate contrast and malformed input; preserve semantic status colors; never apply unreadable theme silently. User can customize week display, working days, availability windows, categories, default task priority, language future option (Vietnamese default). Backup full JSON with preview/import validation and confirmation, reset demo/clear all data. P1 compact density, keyboard shortcuts, configurable widgets.

### Extras
P1: Habit tracker with frequency, per-date logs, respectful streaks; Focus timer (25/5, 50/10, custom, pause/resume, timestamp persistence and explicit completion); notification permission while app open, in-app reminders, weekly review, global search, .ics import/export (validate timezone/recurrence), PWA/offline shell, task auto-slot proposal by priority/deadline with user confirmation. P2: optional calendar sync, AI planner, multi-device sync/auth, collaboration and external attachments. These P2 features explicitly out of scope for frontend-only delivery. Never build them by simulating a backend.
