# 02 — Design system & UI guidelines

## Visual direction
Calm, focused, warm productivity interface. Reference images under design/ are original static wireframe/mockups, not pixel-perfect mandates. Desktop 1440px: 230–248px sidebar, 24–32px page padding, sticky top bar, maximum comfortable width ~1600px. White/soft tinted cards, 1px borders, 12–16px radius, subtle shadows only on overlays. Avoid loud gradients, glassmorphism, oversized headers and excessive decoration. Font: Inter or Be Vietnam Pro, fallback system sans-serif; 14px body, 12px metadata, 24–30px headings, 28px KPI. Use icons with text or accessible names. Keep whitespace intentional.

## Reference images
- `01-dashboard.png` / `.svg`: desktop overview with KPIs, agenda, weekly mini calendar, tasks, goals and free time.
- `02-weekly-planner.png` / `.svg`: week grid, category colors, toolbar, copy-day dialog.
- `03-tasks.png` / `.svg`: task list with filters and detail panel.
- `04-theme-studio.png` / `.svg`: dark theme studio and palette editor.
All mockup values are illustrative only, and do not override real calculation rules. On small screens reflow; do not screenshot the mockup and embed it as the application.

## Layout rules
- Desktop sidebar: logo, main routes, lower settings; collapsible. Header with breadcrumb/current date, quick add, theme switch. Route nav and active state consistent.
- Dashboard 12-column grid: 4 KPI cards, agenda (4 cols), week preview (8 cols), task list and goals/free intervals. On tablet 2 columns; on phone 1 column with summary and today first.
- Planner: sticky weekday header and hour axis, scrollable time grid, compact event pills with time/title/category. Event color based on category; conflict icon with tooltip. Toolbar previous/today/next, range, view, copy and add. Copy modal: source/target, independent vs linked, conflict rule, preview, cancel/confirm.
- Tasks: filter tabs, search, sort, priority markers, deadlines, status and checkboxes. Details in drawer desktop, full screen mobile. Kanban P1.
- Goals: progress bars plus actual/target text. Notes: split pane or responsive list/detail.
- Theme settings: preview panel, presets, color controls, validate contrast. Light/dark/system mode separate from palette. Dark palette should not simply invert colors.
- Mobile <= 767px: bottom nav for Dashboard/Planner/Tasks/More or drawer; touch targets >=44px; avoid hover-only interactions. Planner uses agenda/day or horizontally scrollable grid. Dialogs fit viewport; keep CTA visible.

## Semantic tokens
`design/theme-tokens.json` defines 6 initial themes; convert to CSS variables (background, surface, surfaceMuted, sidebar, text, muted, border, primary, onPrimary, focus, danger, warning, success and category colors). Themes have mode and name. Apply variables to all components including calendar, charts, overlays, forms and empty states. Use primary for interactive emphasis; use low saturation backgrounds for events. Text on pastel category chips should be dark and readable. Priority red/orange/yellow/green/gray must include labels/icons, not color alone. Do not override accessible focus rings.

## Accessibility and state
WCAG AA target: contrast >=4.5:1 normal text, >=3:1 large text/UI controls as applicable; prevent custom palettes with inadequate contrast or offer automatic correction. Keyboard navigation, aria labels, modal focus trap and Escape, clear focus, status announcements for save and errors. Support prefers-reduced-motion. Provide loading skeleton only for real async work; offline badge, empty CTA, error recovery. No toast-only critical errors. Theme editor should preview before save, allow reset and distinguish active vs unsaved draft.

## Interaction consistency
Primary button = create/save; secondary = cancel/options; destructive = explicit confirmation. Dates use dd/MM/yyyy, 24-hour time, durations in minutes/hours, week starts Monday. Use natural Vietnamese labels (Tổng quan, Lịch tuần, Công việc, Ghi chú, Mục tiêu, Thống kê, Cài đặt). Avoid overcrowding; progressive disclosure for advanced recurrence and copy options. Provide shortcuts only where discoverable.
