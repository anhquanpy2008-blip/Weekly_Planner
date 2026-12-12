# 04 — Implementation milestones

Do not implement all features in one giant commit. Each milestone produces a running app; test and fix before moving on. Scope P0 first; P1 only after P0 acceptance; P2 explicitly excluded.

| Milestone | Deliverables | Exit criteria |
|---|---|---|
| M0 Foundation | Inspect repo; Vite React TS; router, layouts, CSS tokens, store, seed, types | App starts, responsive navigation, build succeeds, persistence smoke test |
| M1 Planner | Calendar views, event CRUD, drag/resize, copy day/week, recurrence, templates, conflict logic | Real events survive reload; copy preview/policies; recurrence exceptions tested |
| M2 Tasks | Task list, filters, priority, deadline, subtasks, scheduling links | Task CRUD and scheduling work; task completion updates data without duplicating tasks |
| M3 Dashboard + Goals | KPI selectors, today/next, deadline/pending, free slots, goals, manual time logs, analytics | All data derived from store; tests for intervals/weekly boundaries |
| M4 Notes + Holidays | Notes CRUD, lunar conversion, keyless holiday fetch/cache/fallback, personal leave | Offline/error states, known date fixtures, note persistence |
| M5 Themes + Settings | Light/dark/system, presets, custom editor, backup/restore, accessibility | Contrast check, theme persists, corrupt import safe, mobile layout |
| M6 Quality | Unit/UI tests, keyboard flow, browser walkthrough, README, build | All P0 acceptance checks passed or explicit unresolved list |
| M7 Optional P1 | Kanban, habits, focus timer, smart slots, review, PWA, .ics | Separate incremental scope; no backend |

## Implementation sequence detail
M0: design token CSS variables and app shell early so all pages consistent. Create domain types and seed materializer, stable IDs, storage migration tests. M1: pure interval/copy/recurrence functions before UI; connect calendar callbacks to store; modal and preview. M2: task editor and event link; deletion behavior explicitly preserve or unlink linked events with confirmation. M3: derive all dashboard metrics, add actual logs UI, use chart labels and empty states. M4: validate external data, cache and fallback; local notes safe Markdown rendering. M5: full settings and visual polish, responsive navigation and export. M6: test real user workflow and report limitations.

## Build/test commands expected
```sh
npm install
npm run dev
npm run build
npm run test
npm run test:e2e
```
If e2e requires browser install, document command and run if tools support it. Include lint/typecheck scripts where appropriate. Avoid fake successful outputs. No backend startup command, no `.env` secret requirement.
