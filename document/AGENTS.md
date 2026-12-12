# Agent instructions — WeekFlow

## Non-negotiable
- Frontend-only SPA. No auth, cloud storage, backend, secret, telemetry or paid SDK.
- React + TypeScript strict; Vite; UI Vietnamese by default; labels and dates localized with vi-VN. Default time zone Asia/Ho_Chi_Minh, Monday start. MVP may explicitly assume Vietnam timezone for all calendar operations.
- Store data locally with versioned migration and validation; do not overwrite existing user data on startup. Local persistence is not cloud sync. Confirm destructive operations, support undo for recent edits where feasible.
- Data-driven: no separate dashboard truth, no fake progress, no dead buttons. Show accessible empty/loading/error states. Preserve user entries if API fails.
- UI use semantic tokens from design/theme-tokens.json; accessibility and functional requirements override cosmetic differences in mockups. Mobile calendar defaults to agenda/day or horizontal scroll; no whole-page overflow.
- Follow product spec P0/P1/P2. Implement tests for time, copy, recurrence, stats, storage and theme. Use stable IDs and avoid storing computed values unnecessarily.
- Dependencies: select a mutually compatible stable FullCalendar major and matching docs (v6 and v7 imports differ); avoid premium plugins. If a dependency is unsuitable, implement equivalent functionality without changing requirements.
- Never embed API secrets in VITE_* (public bundle). Use only keyless public endpoints; fallback is required. Treat external JSON as untrusted and validate. Do not send user task data to providers.
- Use local fonts/system fallback, not external assets required for launch. Use Lucide icons, not emojis as main navigation. Reduced motion, focus indicators, labels and contrast.

## Workflow
Inspect → brief checklist → implement by milestone → build/test → browser walkthrough → fix → summarize. Read README and docs. Do not delete unrelated files or reset a repository. No need to wait for a backend. If an API cannot be verified, implement the fallback and disclose limitation.

## Definition of done
Working app with core interactions, reload persistence, usable mobile and desktop layouts, meaningful test coverage, clean TypeScript/build and honest README with setup, known limitations and feature status. See docs/05_ACCEPTANCE_TESTS.md.
