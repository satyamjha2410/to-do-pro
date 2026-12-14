# to-do-pro

to-do-pro is a local-first daily habit tracker for tasks, weight, calories, medicines, study, and notes. Its data is stored in SQLite on your computer; it has no accounts or cloud sync.

## Requirements

- Node.js 22.13 or later (tested on Node.js 26); earlier versions need a flag to use the built-in `node:sqlite` module

## Install and run

```sh
npm install
npm run build
npm start
```

Open <http://localhost:4000>. For development with hot reload, run `npm run dev` instead and open the URL that Vite prints (it forwards `/api` requests to port 4000).

## Data and backups

By default, data is stored in `data/to-do-pro.db`, so it persists when the server or computer is shut down. On startup and then daily, the app creates a consistent database backup in `data/backups/` and retains the newest 14 backups.

Set `TODO_PRO_DATA_DIR` to store the database in another directory, `TODO_PRO_BACKUP_DIR` to store automatic backups elsewhere, or `PORT` to choose a different port.

Use **Settings → Backup** to export all data as versioned JSON or import a previous export. Import replaces all current data only after confirmation and saves an automatic copy of the current database first. To back up or move all data manually, stop the server and copy the whole `data/` directory.

## Validation

```sh
npm test
npm run typecheck
npm run build
```

## Project layout

- `server/` — Express API, SQLite schema, backup process, and static production server
- `web/` — React/Vite user interface
- `data/` — local SQLite database and backups (created at runtime and ignored by Git)
- `test/` — backend API and persistence tests

## Security note

The server listens only on `127.0.0.1`, so it is intended for use on this computer only. Node may print an experimental warning for the built-in `node:sqlite` module; this is expected.
