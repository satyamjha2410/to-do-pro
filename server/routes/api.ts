import { Router } from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { AppDatabase, backupTo, seedDefaultSettings } from '../db.js';
import { calculateStreak, type CompletionMap, medicineCompletion, taskCompletion } from '../streaks.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const tables = ['tasks', 'weight_entries', 'meals', 'medicines', 'medicine_logs', 'study_subjects', 'study_logs', 'day_notes', 'notes', 'settings', 'screen_time', 'lapses'] as const;
// Backups made before these tables existed have no entry for them; import treats them as empty.
const optionalTables = ['screen_time', 'lapses'] as const;
type Table = typeof tables[number];
type Json = Record<string, unknown>;

// The round trip rejects impossible dates such as 2026-02-31, which V8 would otherwise roll over.
function validDate(value: unknown): value is string { if (typeof value !== 'string' || !DATE.test(value)) return false; const parsed = new Date(`${value}T00:00:00Z`); return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value; }
type Column = { name: string; type: string; notnull: number; dflt_value: string | null };
/** Returns a reason when an import payload has a row, column or value the schema would not accept as-is. */
function importProblem(db: AppDatabase, input: Json): string | undefined {
  for (const table of tables) {
    const columns = new Map((db.prepare(`PRAGMA table_info(${table})`).all() as Column[]).map((column) => [column.name, column]));
    for (const row of input[table] as unknown[]) {
      if (typeof row !== 'object' || row === null || Array.isArray(row)) return `invalid ${table} row`;
      for (const [key, value] of Object.entries(row)) {
        const column = columns.get(key);
        if (!column) return `unknown column in ${table}`;
        if (value === null) { if (column.notnull) return `missing value in ${table}`; continue; }
        const typed = column.type === 'TEXT' ? typeof value === 'string' : typeof value === 'number' && Number.isFinite(value) && (column.type !== 'INTEGER' || Number.isInteger(value));
        if (!typed || (key === 'date' && !validDate(value))) return `invalid value in ${table}`;
      }
      for (const column of columns.values()) {
        if (column.notnull && column.dflt_value === null && !Object.prototype.hasOwnProperty.call(row, column.name)) return `missing value in ${table}`;
      }
    }
  }
}
function filterDays(days: CompletionMap, from: string, to: string): CompletionMap { return Object.fromEntries(Object.entries(days).filter(([day]) => day >= from && day <= to)); }
// A medicine counts as active on a day if it was logged that day, or it existed (created on/before) and is not archived.
// Unlogged days with active medicines are incomplete; days with none are neutral.
const medicineDays = `WITH RECURSIVE days(date) AS (
  SELECT MIN(day) FROM (SELECT substr(created_at, 1, 10) AS day FROM medicines UNION ALL SELECT date AS day FROM medicine_logs)
  UNION ALL SELECT date(date, '+1 day') FROM days WHERE date < ?
)
SELECT d.date, COUNT(m.id) AS active, COALESCE(SUM(l.taken), 0) AS taken FROM days d
JOIN medicines m ON (m.archived = 0 AND substr(m.created_at, 1, 10) <= d.date) OR EXISTS (SELECT 1 FROM medicine_logs x WHERE x.medicine_id = m.id AND x.date = d.date)
LEFT JOIN medicine_logs l ON l.medicine_id = m.id AND l.date = d.date
WHERE d.date <= ? GROUP BY d.date`;
function body(req: Request): Json { return (req.body && typeof req.body === 'object') ? req.body as Json : {}; }
function requiredString(value: unknown): string | undefined { return typeof value === 'string' && value.trim() ? value.trim() : undefined; }
function number(value: unknown, minimum = 0): number | undefined { return typeof value === 'number' && Number.isFinite(value) && value >= minimum ? value : undefined; }
function id(req: Request): number | undefined { const value = Number(req.params.id); return Number.isInteger(value) && value > 0 ? value : undefined; }
function bad(res: Response, message: string): void { res.status(400).json({ error: message }); }
function changed(res: Response, db: AppDatabase, statement: string, values: unknown[]): void {
  const result = db.prepare(statement).run(...(values as Array<string | number | bigint | null>));
  if (result.changes === 0) res.status(404).json({ error: 'Not found' }); else res.status(204).end();
}
function range(req: Request, res: Response): { from: string; to: string } | undefined {
  const { from, to } = req.query;
  if (!validDate(from) || !validDate(to) || from > to) { bad(res, 'from and to must be valid dates'); return; }
  return { from, to };
}

export function createApi(db: AppDatabase): Router {
  const router = Router();

  router.get('/tasks', (req, res) => {
    if (!validDate(req.query.date)) return bad(res, 'date must be YYYY-MM-DD');
    res.json(db.prepare('SELECT * FROM tasks WHERE date=? ORDER BY position, id').all(req.query.date));
  });
  router.post('/tasks', (req, res) => {
    const { date, title } = body(req); if (!validDate(date) || !requiredString(title)) return bad(res, 'valid date and title required');
    const position = (db.prepare('SELECT COALESCE(MAX(position), -1) AS position FROM tasks WHERE date=?').get(date) as { position: number }).position + 1;
    const result = db.prepare('INSERT INTO tasks (date,title,done,position,carried_over,created_at) VALUES (?,?,0,?,0,?)').run(date, requiredString(title)!, position, new Date().toISOString());
    res.status(201).json(db.prepare('SELECT * FROM tasks WHERE id=?').get(result.lastInsertRowid));
  });
  // All-time number of ticked tasks across every day (untick or delete a task and it drops out).
  const completedTotal = () => (db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE done=1').get() as { n: number }).n;
  router.get('/tasks/summary', (_req, res) => res.json({ completed: completedTotal() }));
  router.patch('/tasks/:id', (req, res) => {
    const taskId = id(req), input = body(req); if (!taskId) return bad(res, 'invalid id');
    const existing = db.prepare('SELECT * FROM tasks WHERE id=?').get(taskId) as Json | undefined; if (!existing) return res.status(404).json({ error: 'Not found' });
    if (input.date !== undefined && !validDate(input.date)) return bad(res, 'invalid date');
    if (input.title !== undefined && !requiredString(input.title)) return bad(res, 'title required');
    if (input.position !== undefined && (!Number.isInteger(input.position) || (input.position as number) < 0)) return bad(res, 'invalid position');
    if (input.done !== undefined && typeof input.done !== 'boolean') return bad(res, 'done must be boolean');
    const done = input.done === undefined ? existing.done : Number(input.done);
    const completed = input.done === undefined ? existing.completed_at : input.done ? new Date().toISOString() : null;
    db.prepare('UPDATE tasks SET date=?, title=?, position=?, done=?, completed_at=? WHERE id=?').run(...([input.date ?? existing.date, input.title ? requiredString(input.title) : existing.title, input.position ?? existing.position, done, completed, taskId] as Array<string | number | bigint | null>));
    res.json(db.prepare('SELECT * FROM tasks WHERE id=?').get(taskId));
  });
  router.delete('/tasks/:id', (req, res) => { const taskId = id(req); if (!taskId) return bad(res, 'invalid id'); changed(res, db, 'DELETE FROM tasks WHERE id=?', [taskId]); });
  router.post('/tasks/reorder', (req, res) => {
    const { date, ids } = body(req); if (!validDate(date) || !Array.isArray(ids) || !ids.every((x) => Number.isInteger(x) && x > 0)) return bad(res, 'valid date and ids required');
    db.exec('BEGIN'); try { ids.forEach((taskId, position) => db.prepare('UPDATE tasks SET position=? WHERE id=? AND date=?').run(position, taskId, date)); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; }
    res.status(204).end();
  });
  router.post('/tasks/carry-over', (req, res) => {
    const { date } = body(req); if (!validDate(date)) return bad(res, 'valid target date required');
    // The source is the latest earlier day with unfinished tasks, carried or not, so repeat clicks copy nothing
    // instead of walking back to ever-older days.
    const source = db.prepare('SELECT date FROM tasks WHERE date < ? AND done=0 ORDER BY date DESC LIMIT 1').get(date) as { date: string } | undefined;
    if (!source) return res.json({ copied: 0 });
    const sourceTasks = db.prepare('SELECT * FROM tasks WHERE date=? AND done=0 AND carried_over=0 ORDER BY position,id').all(source.date) as Array<{ id: number; title: string }>;
    if (!sourceTasks.length) return res.json({ copied: 0 });
    const max = (db.prepare('SELECT COALESCE(MAX(position), -1) AS position FROM tasks WHERE date=?').get(date) as { position: number }).position;
    db.exec('BEGIN'); try { sourceTasks.forEach((task, index) => { db.prepare('INSERT INTO tasks (date,title,done,position,carried_over,created_at) VALUES (?,?,0,?,0,?)').run(date, task.title, max + index + 1, new Date().toISOString()); db.prepare('UPDATE tasks SET carried_over=1 WHERE id=?').run(task.id); }); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; }
    res.json({ copied: sourceTasks.length, sourceDate: source.date });
  });

  router.get('/weight', (req, res) => { const dates = range(req, res); if (dates) res.json(db.prepare('SELECT * FROM weight_entries WHERE date BETWEEN ? AND ? ORDER BY date').all(dates.from, dates.to)); });
  router.put('/weight/:date', (req, res) => { const value = number(body(req).value, 0); if (!validDate(req.params.date) || value === undefined || value === 0) return bad(res, 'valid date and positive value required'); db.prepare('INSERT INTO weight_entries (date,value) VALUES (?,?) ON CONFLICT(date) DO UPDATE SET value=excluded.value').run(req.params.date, value); res.json({ date: req.params.date, value }); });
  router.delete('/weight/:date', (req, res) => { if (!validDate(req.params.date)) return bad(res, 'invalid date'); changed(res, db, 'DELETE FROM weight_entries WHERE date=?', [req.params.date]); });

  router.get('/meals', (req, res) => { if (!validDate(req.query.date)) return bad(res, 'date must be YYYY-MM-DD'); res.json(db.prepare('SELECT * FROM meals WHERE date=? ORDER BY id').all(req.query.date)); });
  router.post('/meals', (req, res) => { const { date, name, kcal } = body(req), calories = number(kcal); if (!validDate(date) || !requiredString(name) || calories === undefined) return bad(res, 'valid date, name and kcal required'); const result = db.prepare('INSERT INTO meals (date,name,kcal) VALUES (?,?,?)').run(date, requiredString(name)!, calories); res.status(201).json(db.prepare('SELECT * FROM meals WHERE id=?').get(result.lastInsertRowid)); });
  router.patch('/meals/:id', (req, res) => { const mealId = id(req), input = body(req), calories = input.kcal === undefined ? undefined : number(input.kcal); if (!mealId || (input.date !== undefined && !validDate(input.date)) || (input.name !== undefined && !requiredString(input.name)) || (input.kcal !== undefined && calories === undefined)) return bad(res, 'invalid meal'); const row = db.prepare('SELECT * FROM meals WHERE id=?').get(mealId) as Json | undefined; if (!row) return res.status(404).json({ error: 'Not found' }); db.prepare('UPDATE meals SET date=?,name=?,kcal=? WHERE id=?').run(...([input.date ?? row.date, input.name ? requiredString(input.name) : row.name, calories ?? row.kcal, mealId] as Array<string | number | bigint | null>)); res.json(db.prepare('SELECT * FROM meals WHERE id=?').get(mealId)); });
  router.delete('/meals/:id', (req, res) => { const mealId = id(req); if (!mealId) return bad(res, 'invalid id'); changed(res, db, 'DELETE FROM meals WHERE id=?', [mealId]); });

  router.get('/medicines', (_req, res) => res.json(db.prepare('SELECT * FROM medicines ORDER BY archived,name').all()));
  router.post('/medicines', (req, res) => { const name = requiredString(body(req).name); if (!name) return bad(res, 'name required'); const result = db.prepare('INSERT INTO medicines (name,archived,created_at) VALUES (?,0,?)').run(name, new Date().toISOString()); res.status(201).json(db.prepare('SELECT * FROM medicines WHERE id=?').get(result.lastInsertRowid)); });
  router.patch('/medicines/:id', (req, res) => { const medicineId = id(req), input = body(req); if (!medicineId || (input.name !== undefined && !requiredString(input.name)) || (input.archived !== undefined && typeof input.archived !== 'boolean')) return bad(res, 'invalid medicine'); const row = db.prepare('SELECT * FROM medicines WHERE id=?').get(medicineId) as Json | undefined; if (!row) return res.status(404).json({ error: 'Not found' }); db.prepare('UPDATE medicines SET name=?, archived=? WHERE id=?').run(...([input.name ? requiredString(input.name) : row.name, input.archived === undefined ? row.archived : Number(input.archived), medicineId] as Array<string | number | bigint | null>)); res.json(db.prepare('SELECT * FROM medicines WHERE id=?').get(medicineId)); });
  router.delete('/medicines/:id', (req, res) => { const medicineId = id(req); if (!medicineId) return bad(res, 'invalid id'); changed(res, db, 'DELETE FROM medicines WHERE id=?', [medicineId]); });
  router.get('/medicines/day/:date', (req, res) => { if (!validDate(req.params.date)) return bad(res, 'invalid date'); res.json(db.prepare('SELECT m.*, COALESCE(l.taken,0) AS taken FROM medicines m LEFT JOIN medicine_logs l ON l.medicine_id=m.id AND l.date=? WHERE m.archived=0 OR l.medicine_id IS NOT NULL ORDER BY m.name').all(req.params.date)); });
  router.put('/medicines/:id/logs/:date', (req, res) => { const medicineId = id(req), taken = body(req).taken; if (!medicineId || !validDate(req.params.date) || typeof taken !== 'boolean') return bad(res, 'valid id, date and taken required'); if (!db.prepare('SELECT 1 FROM medicines WHERE id=?').get(medicineId)) return res.status(404).json({ error: 'Not found' }); db.prepare('INSERT INTO medicine_logs (medicine_id,date,taken) VALUES (?,?,?) ON CONFLICT(medicine_id,date) DO UPDATE SET taken=excluded.taken').run(medicineId, req.params.date, Number(taken)); res.json({ medicine_id: medicineId, date: req.params.date, taken }); });

  router.get('/study/subjects', (_req, res) => res.json(db.prepare('SELECT * FROM study_subjects ORDER BY name').all()));
  router.post('/study/subjects', (req, res) => { const name = requiredString(body(req).name); if (!name) return bad(res, 'name required'); try { const result = db.prepare('INSERT INTO study_subjects (name) VALUES (?)').run(name); res.status(201).json(db.prepare('SELECT * FROM study_subjects WHERE id=?').get(result.lastInsertRowid)); } catch { bad(res, 'subject already exists'); } });
  router.get('/study/logs', (req, res) => { if (!validDate(req.query.date)) return bad(res, 'date must be YYYY-MM-DD'); res.json(db.prepare('SELECT l.*,s.name AS subject_name FROM study_logs l JOIN study_subjects s ON s.id=l.subject_id WHERE l.date=? ORDER BY l.id').all(req.query.date)); });
  router.post('/study/logs', (req, res) => { const { date, subject_id, minutes, note = '' } = body(req), duration = number(minutes, 1); if (!validDate(date) || !Number.isInteger(subject_id) || !duration || typeof note !== 'string') return bad(res, 'valid date, subject_id, positive minutes and note required'); try { const result = db.prepare('INSERT INTO study_logs (date,subject_id,minutes,note) VALUES (?,?,?,?)').run(date, subject_id as number, duration, note); res.status(201).json(db.prepare('SELECT * FROM study_logs WHERE id=?').get(result.lastInsertRowid)); } catch { bad(res, 'subject not found'); } });
  router.patch('/study/logs/:id', (req, res) => { const logId = id(req), input = body(req), duration = input.minutes === undefined ? undefined : number(input.minutes, 1); if (!logId || (input.date !== undefined && !validDate(input.date)) || (input.subject_id !== undefined && !Number.isInteger(input.subject_id)) || (input.minutes !== undefined && !duration) || (input.note !== undefined && typeof input.note !== 'string')) return bad(res, 'invalid study log'); const row = db.prepare('SELECT * FROM study_logs WHERE id=?').get(logId) as Json | undefined; if (!row) return res.status(404).json({ error: 'Not found' }); try { db.prepare('UPDATE study_logs SET date=?,subject_id=?,minutes=?,note=? WHERE id=?').run(...([input.date ?? row.date, input.subject_id ?? row.subject_id, duration ?? row.minutes, input.note ?? row.note, logId] as Array<string | number | bigint | null>)); res.json(db.prepare('SELECT * FROM study_logs WHERE id=?').get(logId)); } catch { bad(res, 'subject not found'); } });
  router.delete('/study/logs/:id', (req, res) => { const logId = id(req); if (!logId) return bad(res, 'invalid id'); changed(res, db, 'DELETE FROM study_logs WHERE id=?', [logId]); });

  // Mobile screen time: one total (in minutes) per day, like weight.
  router.get('/screen-time', (req, res) => { const dates = range(req, res); if (dates) res.json(db.prepare('SELECT * FROM screen_time WHERE date BETWEEN ? AND ? ORDER BY date').all(dates.from, dates.to)); });
  router.put('/screen-time/:date', (req, res) => {
    const minutes = body(req).minutes;
    if (!validDate(req.params.date) || typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return bad(res, 'valid date and whole minutes between 1 and 1440 required');
    db.prepare('INSERT INTO screen_time (date,minutes) VALUES (?,?) ON CONFLICT(date) DO UPDATE SET minutes=excluded.minutes').run(req.params.date, minutes);
    res.json({ date: req.params.date, minutes });
  });
  router.delete('/screen-time/:date', (req, res) => { if (!validDate(req.params.date)) return bad(res, 'invalid date'); changed(res, db, 'DELETE FROM screen_time WHERE date=?', [req.params.date]); });

  // Lapses: every click is one row. `total` spans all days; `day` is the count for the requested date.
  const lapseSummary = (date: string) => ({ total: (db.prepare('SELECT COUNT(*) AS n FROM lapses').get() as { n: number }).n, day: (db.prepare('SELECT COUNT(*) AS n FROM lapses WHERE date=?').get(date) as { n: number }).n });
  router.get('/lapses/summary', (req, res) => { if (!validDate(req.query.date)) return bad(res, 'date must be YYYY-MM-DD'); res.json(lapseSummary(req.query.date)); });
  router.post('/lapses', (req, res) => { const { date } = body(req); if (!validDate(date)) return bad(res, 'valid date required'); db.prepare('INSERT INTO lapses (date,created_at) VALUES (?,?)').run(date, new Date().toISOString()); res.status(201).json(lapseSummary(date)); });
  router.post('/lapses/undo', (req, res) => { const { date } = body(req); if (!validDate(date)) return bad(res, 'valid date required'); db.prepare('DELETE FROM lapses WHERE id=(SELECT MAX(id) FROM lapses WHERE date=?)').run(date); res.json(lapseSummary(date)); });

  router.get('/day-notes/:date', (req, res) => { if (!validDate(req.params.date)) return bad(res, 'invalid date'); res.json(db.prepare('SELECT date,body FROM day_notes WHERE date=?').get(req.params.date) ?? { date: req.params.date, body: '' }); });
  router.put('/day-notes/:date', (req, res) => { const text = body(req).body; if (!validDate(req.params.date) || typeof text !== 'string') return bad(res, 'valid date and body required'); db.prepare('INSERT INTO day_notes (date,body) VALUES (?,?) ON CONFLICT(date) DO UPDATE SET body=excluded.body').run(req.params.date, text); res.json({ date: req.params.date, body: text }); });
  router.get('/notes', (req, res) => { const q = typeof req.query.q === 'string' ? req.query.q : ''; const pattern = `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`; res.json(db.prepare("SELECT * FROM notes WHERE title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\' ORDER BY updated_at DESC").all(pattern, pattern)); });
  router.post('/notes', (req, res) => { const { title, body: text } = body(req); if (!requiredString(title) || typeof text !== 'string') return bad(res, 'title and body required'); const result = db.prepare('INSERT INTO notes (title,body,updated_at) VALUES (?,?,?)').run(requiredString(title)!, text, new Date().toISOString()); res.status(201).json(db.prepare('SELECT * FROM notes WHERE id=?').get(result.lastInsertRowid)); });
  router.patch('/notes/:id', (req, res) => { const noteId = id(req), input = body(req); if (!noteId || (input.title !== undefined && !requiredString(input.title)) || (input.body !== undefined && typeof input.body !== 'string')) return bad(res, 'invalid note'); const row = db.prepare('SELECT * FROM notes WHERE id=?').get(noteId) as Json | undefined; if (!row) return res.status(404).json({ error: 'Not found' }); db.prepare('UPDATE notes SET title=?,body=?,updated_at=? WHERE id=?').run(...([input.title ? requiredString(input.title) : row.title, input.body ?? row.body, new Date().toISOString(), noteId] as Array<string | number | bigint | null>)); res.json(db.prepare('SELECT * FROM notes WHERE id=?').get(noteId)); });
  router.delete('/notes/:id', (req, res) => { const noteId = id(req); if (!noteId) return bad(res, 'invalid id'); changed(res, db, 'DELETE FROM notes WHERE id=?', [noteId]); });

  router.get('/settings', (_req, res) => res.json(Object.fromEntries((db.prepare('SELECT key,value FROM settings').all() as Array<{ key: string; value: string }>).map(({ key, value }) => [key, key === 'calorie_goal' ? Number(value) : value]))));
  router.put('/settings', (req, res) => { const input = body(req); if ((input.calorie_goal !== undefined && number(input.calorie_goal) === undefined) || (input.weight_unit !== undefined && input.weight_unit !== 'kg' && input.weight_unit !== 'lb') || (input.theme !== undefined && !['light', 'dark', 'system'].includes(input.theme as string))) return bad(res, 'invalid settings'); for (const key of ['calorie_goal', 'weight_unit', 'theme'] as const) if (input[key] !== undefined) db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(input[key])); res.json(Object.fromEntries((db.prepare('SELECT key,value FROM settings').all() as Array<{ key: string; value: string }>).map(({ key, value }) => [key, key === 'calorie_goal' ? Number(value) : value]))); });

  router.get('/stats', (req, res) => { const dates = range(req, res); if (!dates) return; const taskRows = db.prepare('SELECT date,COUNT(*) AS total,SUM(done) AS done FROM tasks WHERE date <= ? GROUP BY date').all(dates.to) as Array<{ date: string; total: number; done: number }>; const medicineRows = db.prepare(medicineDays).all(dates.to, dates.to) as Array<{ date: string; active: number; taken: number }>;
    // Streaks use all history up to `to` (treated as today); only the heatmap days are limited to the range.
    const streak = (days: CompletionMap) => ({ ...calculateStreak(days, dates.to), days: filterDays(days, dates.from, dates.to) }); res.json({ weight: db.prepare('SELECT * FROM weight_entries WHERE date BETWEEN ? AND ? ORDER BY date').all(dates.from, dates.to), calories: db.prepare('SELECT date,SUM(kcal) AS kcal FROM meals WHERE date BETWEEN ? AND ? GROUP BY date ORDER BY date').all(dates.from, dates.to), study: db.prepare("SELECT date(date, '-' || ((CAST(strftime('%w',date) AS INTEGER)+6)%7) || ' days') AS week,SUM(minutes) AS minutes FROM study_logs WHERE date BETWEEN ? AND ? GROUP BY week ORDER BY week").all(dates.from, dates.to), streaks: { tasks: streak(taskCompletion(taskRows)), medicines: streak(medicineCompletion(medicineRows)) },
      screenTime: db.prepare('SELECT date,minutes FROM screen_time WHERE date BETWEEN ? AND ? ORDER BY date').all(dates.from, dates.to),
      lapses: db.prepare('SELECT date,COUNT(*) AS count FROM lapses WHERE date BETWEEN ? AND ? GROUP BY date ORDER BY date').all(dates.from, dates.to),
      lapseTotal: (db.prepare('SELECT COUNT(*) AS n FROM lapses').get() as { n: number }).n,
      tasksCompleted: { total: completedTotal(), inRange: (db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE done=1 AND date BETWEEN ? AND ?').get(dates.from, dates.to) as { n: number }).n } }); });

  router.get('/backup/export', (_req, res) => { const output: Json = { version: 1 }; for (const table of tables) output[table] = db.prepare(`SELECT * FROM ${table}`).all(); res.json(output); });
  router.post('/backup/import', (req, res) => {
    const input = body(req); for (const table of optionalTables) input[table] ??= [];
    if (input.version !== 1 || !tables.every((table) => Array.isArray(input[table]))) return bad(res, 'invalid backup schema');
    // Rows are validated against the live schema before the snapshot and transaction: only known column names
    // (which are interpolated into SQL below) with correctly typed values are accepted. Constraint failures roll back.
    const problem = importProblem(db, input); if (problem) return bad(res, `invalid backup data: ${problem}`);
    const snapshot = path.join(path.dirname(db.filePath), `backup-${Date.now()}.db`); backupTo(db, snapshot);
    db.exec('BEGIN'); try { db.exec('DELETE FROM medicine_logs; DELETE FROM study_logs; DELETE FROM tasks; DELETE FROM weight_entries; DELETE FROM meals; DELETE FROM medicines; DELETE FROM study_subjects; DELETE FROM day_notes; DELETE FROM notes; DELETE FROM settings; DELETE FROM screen_time; DELETE FROM lapses;'); for (const table of tables) { for (const row of input[table] as Json[]) { const keys = Object.keys(row); if (!keys.length) continue; db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...keys.map((key) => row[key] as string | number | bigint | null)); } } seedDefaultSettings(db); db.exec('COMMIT'); } catch { db.exec('ROLLBACK'); return bad(res, 'invalid backup data'); }
    res.json({ imported: true });
  });
  return router;
}
