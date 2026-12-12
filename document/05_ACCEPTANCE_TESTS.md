# 05 — Acceptance checklist

Use fixed clock in unit tests and seed relative to current local week in app. Test real browser if available. Check every P0 item, mark unimplemented explicitly. Suggested cases:

## P0 core
- [ ] App starts and builds; route navigation and responsive layout work at 1440, 1024, 390 px. No horizontal page overflow. No console errors or dead buttons. Vietnamese labels and 24h time.
- [ ] Create/edit/delete event with title/start/end validation. Drag and resize update store and survive reload. Day/month/week navigation, today button, all-day event, event crossing midnight.
- [ ] Copy Monday to Tue/Wed/Fri; independent copies have new IDs and edits do not propagate. Self-copy disabled. Cross-week copy and duration preserved. No duplicate task/log/holiday records. Copy preview shows collisions, skip/replace/keep policies behave correctly, cancel leaves unchanged, undo restores if implemented. Replace modifies only conflicting occurrences.
- [ ] Linked template Mon–Fri: template edit updates all linked dates; per-date exception only affects one date; unlink preserves independent event(s). Recurrence range, weekdays, end/count, edit/delete occurrence vs series, week/year boundary. No infinite expansion.
- [ ] Task priority sorting, status filters, due date/overdue, subtasks, reversible complete. Scheduling same task twice produces two sessions, not duplicate tasks. Finishing event does not auto-complete task. Task removal has explicit unlink/delete policy.
- [ ] Dashboard lists today, next/current, deadlines, overdue/pending and goals. Changes to tasks/events/logs immediately update KPI; reload preserves. No hard-coded chart/KPI values, no fake empty progress. For 2/5 eligible tasks done show 40%. Dedup eligible task linked multiple times. Date-only due remains valid until midnight next day.
- [ ] Availability sample 08–18, busy 09–11 + 10–12 + 14–15 yields 6h free; at 13:00 yields 4h remaining. Adjacent and crossing-midnight intervals, no events, fully booked, all-day busy vs marker, today cutoff, weekend availability. Suggest slots only with enough continuous time.
- [ ] Planned vs actual differs; overlapping planned work/study 09–11 and 10–12 union 3h (category totals may be 2h each labeled). Actual logs clipped to week. Goal minutes based on actual logs; 60/120 => 50%; 0 target blocked. Empty week shows meaningful zero/empty.
- [ ] Notes create/edit/delete/pin/search/autosave/link/export; Markdown HTML sanitized or disabled. No script injection.
- [ ] Holiday fetch by year, loading/cache/refresh; validated provider; simulated timeout/404/invalid JSON uses labeled fallback. Calendar stays usable offline. Public holiday vs observance vs confirmed leave clearly differentiated. Verify known date conversions: 2026-02-17 lunar 1/1; 2027-02-06 lunar 1/1; test at least one independently verified leap-month date. Fixed dates and manual leave display; no unsupported official leave claims.
- [ ] Light/dark/system and presets apply across entire app. Custom color/name edit, live preview, save/rename/duplicate/delete/reset, import/export, invalid hex and low contrast handled. Keyboard and focus contrast usable. No loss on reload.
- [ ] Backup valid JSON restore, invalid or unsupported version rejected without data loss, import preview and confirm. Clear all confirmation, no silent reseed. No backend, no auth, no secret, no personal data transmitted. Offline local operations work after app loaded.

## P1 (after P0)
- [ ] Kanban status drag, recurring task rules; habits tracker uses per-day logs and goals; optional Pomodoro pause/resume/timer survives reload with timestamp and logs on confirmation.
- [ ] Weekly review, search and smart slots proposals are real interactions; no automatic changes without approval. .ics import/export valid dates/timezone, malformed files rejected. PWA offline shell and notification limitations documented.

## Suggested smoke scenario
Seed demo. Create a work event Monday 08–12; copy to Tue–Fri. Create high-priority study task due Friday, schedule a 90-minute session in free time, create related note and weekly goal 120 minutes. Log 60 minutes actual and complete task. Check dashboard and analytics; change to custom dark theme; reload; export backup; simulate holiday API failure. Verify all data remains coherent and inspect mobile layout.
