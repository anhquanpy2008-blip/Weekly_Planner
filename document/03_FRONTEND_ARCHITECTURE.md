# 03 — Frontend architecture

## Stack
React + TypeScript strict + Vite, React Router, Zustand persist (or equivalent), Tailwind CSS or plain CSS variables, shadcn/ui/Radix if suitable, Lucide React, FullCalendar free React timeGrid/dayGrid/list/interaction and optional RRule plugin (select a single compatible major), date-fns + timezone utility as needed, Recharts, React Hook Form + Zod, Vitest and Playwright. No server. Start with localStorage; IndexedDB only if needed for larger data. Avoid overengineering; use pure functions for logic. TanStack Query optional for holiday fetch, not required for local data.

## Suggested tree
```text
src/
  app/           App, routes, providers, layouts
  components/    ui, shared, navigation, empty states
  features/      dashboard, planner, tasks, notes, goals, analytics,
                 holidays, themes, settings, habits, focus
  domain/        types, selectors, recurrence, copy, scheduling, stats
  store/         appStore, migrations, seed, persistence
  services/      holidayProvider, lunarProvider, backup
  styles/        tokens, global, calendar overrides
  tests/         domain and UI tests
public/holidays/ optional offline fixtures
```

## Data model (contract, not SQL)
Use string UUIDs; ISO date/time with offset or UTC for timed events; date-only `YYYY-MM-DD` for local calendar dates/holidays; week key Monday `YYYY-MM-DD`. Avoid `new Date('YYYY-MM-DD')` for local date-only arithmetic. Default time zone Asia/Ho_Chi_Minh; use explicit parsing/formatting or timezone-aware helper. All day end date exclusive. Null is allowed where optional. Use numeric minutes, never formatted strings as data.
```ts
type Priority = 'urgent'|'high'|'medium'|'low'|'none';
type Status = 'todo'|'in_progress'|'done';
type Category = { id:string; name:string; kind:'work'|'study'|'personal'|'health'|'rest'|'other'; color:string };
type Task = { id:string; title:string; description?:string; categoryId:string; priority:Priority; status:Status;
  dueAt?:string; dueDate?:string; plannedWeek?:string; estimateMinutes?:number; manualProgress?:number;
  subtasks:{id:string; title:string; done:boolean}[]; tags:string[]; projectId?:string;
  createdAt:string; updatedAt:string; completedAt?:string };
type Event = { id:string; title:string; categoryId:string; taskId?:string; description?:string; location?:string;
  allDay:boolean; start:string; end:string; busy:boolean; seriesId?:string; templateId?:string; reminderMinutes?:number };
type WeeklyRule = { id:string; title:string; categoryId:string; weekdays:number[]; // ISO Mon=1..Sun=7
  startDate:string; untilDate?:string; count?:number; intervalWeeks:number; localStartTime:string; durationMinutes:number; busy:boolean; taskId?:string };
type EventException = { seriesId:string; occurrenceDate:string; cancelled?:boolean; override?:Partial<Event> };
type DayTemplate = { id:string; name:string; blocks:{id:string; title:string; categoryId:string; localStartTime:string; durationMinutes:number; busy:boolean}[] };
type TemplateAssignment = { id:string; templateId:string; weekdays:number[]; startDate:string; untilDate?:string };
type TemplateException = { assignmentId:string; date:string; blockId:string; cancelled?:boolean; override?:Partial<Event> };
type Note = { id:string; title:string; body:string; pinned:boolean; tags:string[]; date?:string; week?:string; taskId?:string; eventId?:string; updatedAt:string };
type Goal = { id:string; title:string; week:string; metric:'task_count'|'minutes'|'count'|'manual_percent'; target:number; categoryId?:string; taskIds?:string[]; manualValue?:number };
type TimeLog = { id:string; taskId?:string; eventId?:string; categoryId:string; startAt:string; endAt:string; source:'manual'|'timer' };
type Holiday = { id:string; date:string; name:string; type:'observance'|'public_holiday'|'personal_leave'|'confirmed_leave'; source:string; confirmed:boolean };
type Theme = { id:string; name:string; mode:'light'|'dark'; tokens:Record<string,string> };
type Availability = { weekday:number; windows:{start:string; end:string}[] };
```
Store slices: categories, tasks, events, weeklyRules, eventExceptions, templates, assignments, templateExceptions, notes, goals, timeLogs, manualHolidays, settings, themes, holidayCache. P1 habits/logs/timer. Use a single persistent app store plus temporary view state (modal, filters, hovered event) outside persisted state. Derive Dashboard and Analytics via selectors. Store `schemaVersion:1`, validate migrations, recover gracefully from corrupt data; offer backup before reset. Seed once; when user clears data do not reseed unless explicitly requested.

## Core algorithms
- Week interval = local Monday 00:00 to next Monday 00:00 exclusive. Use half-open intervals [start,end), `a.start < b.end && b.start < a.end`. Expand recurrence and linked templates only within visible range, include prior-day overlaps; cap expansion. Occurrence stable key = seriesId + original local date (template adds block ID). Merge exceptions; never persist all materialized occurrences. Restrict drag/move of generated occurrences to exception or explicit series edit.
- Copy planning = select source occurrences, map date offset/local time, preserve duration; generate unique IDs, strip original series/template link for independent copy; default skip exact duplicates and overlaps; replace only chosen conflicts using appropriate exception cancellation for series; preview before atomic commit. Keep both explicit. Undo snapshot/transaction. Linked template create one template + assignments rather than cloned recurrence series. One-date edits via exceptions; prevent duplicate same template/day assignment.
- Availability: take configured windows (default weekdays 06:00–23:00; users may set separate weekend windows), union and clip busy events to each window. Subtract merged intervals, exclude past before now for today's remaining free slots; do not double subtract overlaps. Confirmed leave can set availability empty if chosen. All-day holiday markers not busy by default. Example windows 08–18, busy 09–11 + 10–12 + 14–15 => free 08–09,12–14,15–18 (6h). At 13:00 remaining 13–14 and 15–18 (4h). Adjacent intervals merge. Cross-midnight split by local date boundaries.
- Planned time: sum clipped busy activity intervals by category, report overlapping category totals explicitly, use union for total overall busy/planned study+work time. Actual time: separate timeLogs only, union overlaps for overall tracked time; category breakdown label possible overlapping logs. Reject overlaps by default for new logs with explicit correction flow. Round display only; persist timestamps. Never mark Task done automatically because a scheduled event ended.
- Weekly task denominator = tasks explicitly planned for selected week OR due in week OR linked to an event in week; dedupe by task ID; exclude deleted tasks. Numerator = eligible tasks done by week end (completedAt < next Monday); if no eligible tasks display 0/0, not 100%. For past weeks clarify current task edits can affect historical stats; immutable history is future. On-time = tasks completed by their deadline / completed tasks with deadline; date-only due expires at next local midnight. Overdue = incomplete and due boundary passed. Upcoming deadline = incomplete with due boundary in [now,now+7 local days]. Progress counts goals independently, goal minutes use actual logs clipped to goal week. Do not average incompatible metrics without explicit label.
- Theme: draft preview separate from saved; validate allowed token keys and `#RRGGBB`; calculate relative luminance and contrast; persist theme selection and `system` mode; listen to matchMedia changes. Provide accessible fallback if invalid theme; no arbitrary CSS/HTML injection.

## Holiday / lunar service
Provider adapter interface `getHolidays(year, country): Promise<Holiday[]>`. Candidate external endpoint (documented keyless/CORS): `https://nagerholidays.com/api/v4/Holidays/VN/{year}`. Documentation: https://nagerholidays.com/api . Actual Vietnam response and browser CORS were not verified in this kit; check before using. v4 fields date,name,countryCode,nationalHoliday,holidayTypes; map only valid dates in requested year, country VN and appropriate type. Do not assume coverage is complete. If unsupported, choose a verified free keyless Vietnam provider or fallback; do not introduce proxy or secret. Cache per year+provider, refresh button, TTL e.g. 7 days, timeout ~8 seconds via AbortController, stale cache on failure, error/source UI. Do not fake fetch success. Bundle sample JSON under public/holidays/ and read it using `fetch` as offline-safe same-origin data if needed; clearly distinguish bundled fallback from live API. Generate fixed observances (Jan 1, Apr 30, May 1, Sep 2), lunar Tet (1/1 lunar), Hung Kings (10/3 lunar), Mid-Autumn (15/8 lunar; observance) using verified Vietnam lunar conversion. Do not infer official multi-day leave, observed substitutions or institution-specific schedules. Use manual leave editor. Duplicate by date+normalized title/type; retain source. Lunar library candidates: https://www.npmjs.com/package/@nhatnguyet/am-lich or https://github.com/tiendat77/vietnamese-lunar-calendar . Verify package version, license, API, Vietnam UTC+7, range and leap month with tests. Do not assume Chinese lunar calendar matches VN.

## Persistence & backups
Versioned localStorage key `weekflow:v1`. Validate imported JSON with schema + foreign keys, bounded file size, preview counts, replace only after explicit confirm, offer current export first. Malformed data never deletes existing data. Export entire local snapshot, including settings/themes; no secrets. Support clear all with confirmation. Local data may contain personal information; export warning. Avoid storing large attachments. Use storage events or warn multi-tab last-write risk; no cross-device promise.

## Reference documentation
- FullCalendar React: https://fullcalendar.io/docs/react
- Drag/resize: https://fullcalendar.io/docs/event-dragging-resizing
- Nager.Holidays API: https://nagerholidays.com/api
- Lunar candidates above. Verify live dependencies and pin lockfile during implementation.
