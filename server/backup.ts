import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { AppDatabase, backupTo } from './db.js';

export function dataDirectory(db: AppDatabase): string { return path.dirname(db.filePath); }

export function createDailyBackup(db: AppDatabase, dir = process.env.TODO_PRO_BACKUP_DIR ?? path.join(dataDirectory(db), 'backups'), now = new Date()): string | undefined {
  mkdirSync(dir, { recursive: true });
  const day = now.toISOString().slice(0, 10);
  const destination = path.join(dir, `to-do-pro-${day}.db`);
  if (!existsSync(destination)) backupTo(db, destination);
  const files = readdirSync(dir).filter((file) => /^to-do-pro-\d{4}-\d{2}-\d{2}\.db$/.test(file)).sort().reverse();
  for (const old of files.slice(14)) rmSync(path.join(dir, old));
  return destination;
}

export function startDailyBackups(db: AppDatabase): () => void {
  createDailyBackup(db);
  // Checked hourly (one file per day, idempotent) so a backup still happens after laptop sleep;
  // a failure is logged rather than crashing the running server.
  const timer = setInterval(() => {
    try { createDailyBackup(db); } catch (error) { console.error('to-do-pro: automatic backup failed', error); }
  }, 60 * 60 * 1000);
  timer.unref();
  return () => clearInterval(timer);
}
