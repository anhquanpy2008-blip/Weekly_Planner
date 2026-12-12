# Prompt for Antigravity

Build WeekFlow, a polished, fully interactive, Vietnamese-first personal weekly planner as a **frontend-only** React + TypeScript + Vite application.

Read README.md, AGENTS.md, all files in docs/, design/ and fixtures/ before writing code. Use the PNG/SVG mockups as visual references and design/theme-tokens.json as initial design tokens. Implement actual semantic HTML and React components; never use mockup images as UI backgrounds.

Do not add a backend, authentication, Supabase, Firebase, database server, serverless functions or secret API keys. Store data locally with a versioned persistent Zustand store (or an equivalent typed store), seed realistic demo data once relative to the current week, and support import/export and reset. All Dashboard figures must be derived from actual stored events, tasks, goals and time logs. Handle public holiday fetch failures gracefully with clearly labeled cached/local data. Use Vietnam UTC+7 lunar-calendar behavior and Monday-start weeks. No fabricated official leave schedule.

Follow the milestone order in docs/04_IMPLEMENTATION_PLAN.md. Start by inspecting the workspace; preserve existing files and conventions. Create a short implementation checklist, then execute it. Build a complete vertical slice (calendar + tasks + persistence) before secondary enhancements. Implement all P0 features before P1 and P2. Use consistent, stable versions of dependencies and free/open components only. Build the application itself rather than just describing a plan.

Required experience: week/day/month calendar, create/edit/delete events, drag/resize, copy event/day/week, explicit merge/replace/skip conflict behavior, weekly recurrence and linked templates, tasks with priorities/deadlines/subtasks, task scheduling, daily dashboard, weekly goals, notes, public holidays and lunar dates, free time calculation, planned vs actual study/work time, dark/light/custom themes, responsive navigation, accessible keyboard interactions, local persistence, and backup/restore.

Run npm install, npm run build and automated tests. Start the app and inspect the key workflows in a browser if available. Fix errors before declaring success. Report completed features, remaining limitations, commands and test results honestly. Do not claim tests ran if they did not. Never introduce placeholders or fake interactions for completed P0 features. If time or tooling limits arise, complete a working P0 slice and clearly list any unfinished items rather than silently removing requirements.
