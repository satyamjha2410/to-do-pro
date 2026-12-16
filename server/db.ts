import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type AppDatabase = DatabaseSync & { readonly filePath: string };

const migration = `
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY, date TEXT NOT NULL, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0, carried_over INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, completed_at TEXT
);
CREATE TABLE IF NOT EXISTS weight_entries (date TEXT PRIMARY KEY, value REAL NOT NULL);
CREATE TABLE IF NOT EXISTS meals (id INTEGER PRIMARY KEY, date TEXT NOT NULL, name TEXT NOT NULL, kcal REAL NOT NULL);
CREATE TABLE IF NOT EXISTS medicines (id INTEGER PRIMARY KEY, name TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS medicine_logs (medicine_id INTEGER NOT NULL, date TEXT NOT NULL, taken INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(medicine_id, date), FOREIGN KEY(medicine_id) REFERENCES medicines(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS study_subjects (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS study_logs (id INTEGER PRIMARY KEY, date TEXT NOT NULL, subject_id INTEGER NOT NULL, minutes INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', FOREIGN KEY(subject_id) REFERENCES study_subjects(id) ON DELETE RESTRICT);
CREATE TABLE IF NOT EXISTS day_notes (date TEXT PRIMARY KEY, body TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

/** Additive only: new tables, no changes to existing ones, so existing data is untouched. */
const migrationV2 = `
CREATE TABLE IF NOT EXISTS screen_time (date TEXT PRIMARY KEY, minutes INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lapses (id INTEGER PRIMARY KEY, date TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS lapses_date ON lapses(date);
`;

/** Anchored to the project root (not the shell's cwd) so the same database is always reopened. */
const defaultDataDir = fileURLToPath(new URL('../data', import.meta.url));

export function openDatabase(dataDir = process.env.TODO_PRO_DATA_DIR ?? defaultDataDir): AppDatabase {
  mkdirSync(dataDir, { recursive: true });
  const filePath = path.join(dataDir, 'to-do-pro.db');
  const db = new DatabaseSync(filePath) as AppDatabase;
  Object.defineProperty(db, 'filePath', { value: filePath });
  db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;');
  const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  if (version < 1) db.exec(`${migration} PRAGMA user_version=1;`);
  if (version < 2) {
    // An existing database gets a full copy before it is migrated.
    if (version >= 1) backupTo(db, path.join(dataDir, `pre-migration-v${version}-${Date.now()}.db`));
    db.exec(`${migrationV2} PRAGMA user_version=2;`);
  }
  seedDefaultSettings(db);
  return db;
}

/** Inserts any missing settings with their defaults; existing values are kept. */
export function seedDefaultSettings(db: DatabaseSync): void {
  for (const [key, value] of Object.entries({ calorie_goal: '2000', weight_unit: 'kg', theme: 'system' })) {
    db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run(key, value);
  }
}

export function backupTo(db: AppDatabase, destination: string): void {
  const escaped = destination.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
}
