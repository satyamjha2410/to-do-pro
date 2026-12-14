# to-do-pro — Planning Document (SPEC)

**Goal**: Build a local-first daily habit-tracker web app, "to-do-pro". For each day it has a task planner, task completion tracking, and weight, calorie, medicine and study trackers, plus notes. All data lives in a SQLite file on disk so it is still there when the app is reopened after shutdown.

**Why**: One place to plan and log each day, surviving laptop shutdowns without cloud accounts or browser-storage fragility.

## Tech choices
- Backend: Node.js (v26 installed) + Express + built-in `node:sqlite` (no native compile). Data in `data/to-do-pro.db`; server binds to 127.0.0.1 only.
- Frontend: React + TypeScript via Vite; Recharts for charts; dark mode via CSS variables.
- Run model: `npm install`, `npm run build`, `npm start` serves API + UI at http://localhost:4000. `npm run dev` for hot reload.
- Tests: Vitest; backend API tests with supertest on a temp DB file; frontend logic tests for streak and carry-over helpers.
- Durability: every change written to SQLite immediately with `journal_mode=DELETE`, `synchronous=FULL` so the .db file is always self-contained. Notes autosave with a 500 ms debounce and flush on blur and page close.

## Non-goals
- Multi-user / login / authentication
- Cloud sync
- Mobile or native apps
- Reminders / notifications
- Macro tracking (protein/carbs/fat)
- Medicine dose schedules
- Per-subject study targets

## Acceptance criteria
1. Day view with date navigation (prev, next, today, date picker) shows panels for the selected date: Plan, Weight, Calories, Medicine, Study, Day Notes.
2. Tasks: add, edit, tick, untick, reorder, delete for any date; panel shows completed/total.
3. Weight: log one weight per day, edit, clear. Unit (kg/lb) set in Settings.
4. Calories: add/edit/delete meal items (name + kcal) per day; panel shows day total vs configurable daily goal with a progress bar.
5. Medicine: in Settings manage a medicine list (add, rename, archive). Each day shows active medicines with a taken/not-taken tick. Archived medicines keep history.
6. Study: log entries (subject, minutes, optional note) per day; subjects created inline; panel shows day total minutes.
7. Notes: each day has a free-text note; separate General Notes section with list of notes (title + body): add, edit, delete, search.
8. Persistence: after stopping the server (or shutting down the laptop) and restarting, all data reappears unchanged; verified by automated restart test and manual check.
9. Carry over: "Carry over unfinished" button copies the previous day's unfinished tasks to the selected day; originals flagged as carried so repeated clicks never create duplicates.
10. Streaks and heatmap: Trends page shows streak counters and a calendar heatmap. A "task day" is complete when it has >=1 task and all are done. A "medicine day" is complete when all medicines active that day were taken. Shows current and best streak for each.
11. Charts: Trends page shows weight-over-time line chart, daily-calories bar chart with goal line, and study minutes per week; range selector 7d / 30d / 90d / all.
12. Dark mode: light/dark toggle persists across restarts and defaults to OS preference.
13. Export/Import: Export downloads versioned JSON of all data. Import validates the file, asks for confirmation, auto-copies the current DB to `data/backup-<timestamp>.db`, then replaces data. An invalid file changes nothing.
14. Security default: server listens only on 127.0.0.1.
15. Automatic backups: on start and daily, create a consistent daily DB backup, retaining the newest 14; data and backup directories are configurable for tests.

## Approach
- Layout: `server/` (`index.ts` Express app, `db.ts` schema + migrations via `PRAGMA user_version`, `routes/*.ts` for tasks, weight, meals, medicines, study, notes, settings, stats, backup, `streaks.ts` pure functions); `web/` (Vite React app: `pages/Day`, `pages/Trends`, `pages/Notes`, `pages/Settings`, `components/`, `api.ts`); `data/` (gitignored DB); root `package.json`, `README.md`, `.gitignore`.
- Tables: tasks(id, date, title, done, position, carried_over, created_at, completed_at); weight_entries(date PK, value); meals(id, date, name, kcal); medicines(id, name, archived, created_at); medicine_logs(medicine_id, date, taken); study_subjects(id, name); study_logs(id, date, subject_id, minutes, note); day_notes(date PK, body); notes(id, title, body, updated_at); settings(key, value) holding calorie goal, weight unit, theme.
- REST API under `/api/...`, dates as YYYY-MM-DD local time. In production the server serves `web/dist` statically.
- `server/backup.ts` creates consistent daily SQLite backups and applies retention.
- Build slices: (1) scaffold, DB and API with tests; (2) Day view UI for all six panels + Settings; (3) Trends, streaks, carry-over, General Notes; (4) export/import, dark mode, README, final full test run.

## Refactors
None (new project).

## Contract changes
None (new project, no existing contracts).

## Test strategy
- API tests: CRUD per resource covering ACs 2-7 and 9; restart test on same DB file (AC 8); export/import and bad-file rejection (AC 13).
- Unit tests: streak functions and date helpers (AC 10).
- UI smoke test of Day view with mocked API (AC 1).
- Manual: run, add data, stop, restart, confirm data returns; check charts, dark mode, and 127.0.0.1 binding (ACs 11, 12, 14).

## Risks
- `node:sqlite` may print an "experimental" warning on some Node versions; works on Node 26; isolated in `db.ts` so it can be swapped for `better-sqlite3` later.
- Copying the .db while running is safe with this durability setting, but stopping the server first is cleaner for backups.
- Moving between machines means copying the `data/` folder or using JSON export/import.
