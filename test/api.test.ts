import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { openDatabase, type AppDatabase } from '../server/db.js';
import { createDailyBackup } from '../server/backup.js';
import { startServer } from '../server/index.js';

describe('API', () => {
  let dir: string, db: AppDatabase, api: any;
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'to-do-pro-')); db = openDatabase(dir); api = request(createApp(db)); });
  afterEach(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

  it('creates, toggles, reorders and deletes tasks', async () => {
    const task = (await api.post('/api/tasks').send({ date: '2026-01-02', title: 'Walk' }).expect(201)).body;
    expect(task.done).toBe(0);
    await api.patch(`/api/tasks/${task.id}`).send({ done: true }).expect(200).expect(({ body }: { body: any }) => expect(body.completed_at).toBeTruthy());
    await api.post('/api/tasks/reorder').send({ date: '2026-01-02', ids: [task.id] }).expect(204);
    await api.delete(`/api/tasks/${task.id}`).expect(204);
  });

  it('carries unfinished tasks once from the latest earlier day', async () => {
    await api.post('/api/tasks').send({ date: '2026-01-01', title: 'Carry me' }).expect(201);
    await api.post('/api/tasks/carry-over').send({ date: '2026-01-03' }).expect(200).expect({ copied: 1, sourceDate: '2026-01-01' });
    await api.post('/api/tasks/carry-over').send({ date: '2026-01-03' }).expect(200).expect({ copied: 0 });
    await api.get('/api/tasks?date=2026-01-03').expect(200).expect(({ body }: { body: any }) => expect(body).toHaveLength(1));
  });

  it('supports weight and meals CRUD', async () => {
    await api.put('/api/weight/2026-01-02').send({ value: 70.5 }).expect(200);
    await api.get('/api/weight?from=2026-01-01&to=2026-01-03').expect(200).expect(({ body }: { body: any }) => expect(body[0].value).toBe(70.5));
    const meal = (await api.post('/api/meals').send({ date: '2026-01-02', name: 'Lunch', kcal: 400 }).expect(201)).body;
    await api.patch(`/api/meals/${meal.id}`).send({ kcal: 450 }).expect(200).expect(({ body }: { body: any }) => expect(body.kcal).toBe(450));
    await api.delete(`/api/meals/${meal.id}`).expect(204);
    await api.delete('/api/weight/2026-01-02').expect(204);
  });

  it('supports medicines and day logs', async () => {
    const medicine = (await api.post('/api/medicines').send({ name: 'Vitamin' }).expect(201)).body;
    await api.put(`/api/medicines/${medicine.id}/logs/2026-01-02`).send({ taken: true }).expect(200);
    await api.patch(`/api/medicines/${medicine.id}`).send({ archived: true, name: 'Vitamin D' }).expect(200);
    await api.get('/api/medicines/day/2026-01-02').expect(200).expect(({ body }: { body: any }) => expect(body[0]).toMatchObject({ name: 'Vitamin D', taken: 1 }));
    await api.delete(`/api/medicines/${medicine.id}`).expect(204);
  });

  it('supports study, day notes, general notes, and settings', async () => {
    const subject = (await api.post('/api/study/subjects').send({ name: 'Maths' }).expect(201)).body;
    const log = (await api.post('/api/study/logs').send({ date: '2026-01-02', subject_id: subject.id, minutes: 30, note: 'Algebra' }).expect(201)).body;
    await api.patch(`/api/study/logs/${log.id}`).send({ minutes: 45 }).expect(200);
    await api.delete(`/api/study/logs/${log.id}`).expect(204);
    await api.put('/api/day-notes/2026-01-02').send({ body: 'Good day' }).expect(200);
    const note = (await api.post('/api/notes').send({ title: 'Idea', body: 'Try this' }).expect(201)).body;
    await api.get('/api/notes?q=Try').expect(200).expect(({ body }: { body: any }) => expect(body).toHaveLength(1));
    await api.patch(`/api/notes/${note.id}`).send({ title: 'Better idea' }).expect(200);
    await api.delete(`/api/notes/${note.id}`).expect(204);
    await api.put('/api/settings').send({ calorie_goal: 2200, weight_unit: 'lb', theme: 'dark' }).expect(200).expect(({ body }: { body: any }) => expect(body).toMatchObject({ calorie_goal: 2200, weight_unit: 'lb', theme: 'dark' }));
  });

  it('rejects malformed dates and values', async () => {
    await api.post('/api/tasks').send({ date: 'tomorrow', title: 'Nope' }).expect(400);
    await api.post('/api/meals').send({ date: '2026-01-01', name: 'Bad', kcal: -1 }).expect(400);
    await api.put('/api/weight/2026-01-01').send({ value: 'nope' }).expect(400);
  });

  it('exports and atomically imports data while rejecting invalid files', async () => {
    await api.post('/api/tasks').send({ date: '2026-01-02', title: 'Exported' }).expect(201);
    const exported = (await api.get('/api/backup/export').expect(200)).body;
    await api.post('/api/tasks').send({ date: '2026-01-02', title: 'Added after export' }).expect(201);
    await api.post('/api/backup/import').send({ version: 1, tasks: [] }).expect(400);
    await api.get('/api/tasks?date=2026-01-02').expect(200).expect(({ body }: { body: any }) => expect(body).toHaveLength(2));
    await api.post('/api/backup/import').send(exported).expect(200);
    await api.get('/api/tasks?date=2026-01-02').expect(200).expect(({ body }: { body: any }) => expect(body.map((task: any) => task.title)).toEqual(['Exported']));
    expect(readdirSync(dir).some((file) => /^backup-\d+\.db$/.test(file))).toBe(true);
  });

  it('rejects imports with unknown columns, bad values, or constraint failures without changing data', async () => {
    await api.post('/api/notes').send({ title: 'Keep me', body: '' }).expect(201);
    const exported = (await api.get('/api/backup/export').expect(200)).body;
    const injected = { ...exported, notes: [{ title: 'a', body: 'b', 'updated_at) SELECT ?,?,? UNION ALL SELECT key,value,value FROM settings --': 'c' }] };
    await api.post('/api/backup/import').send(injected).expect(400);
    await api.post('/api/backup/import').send({ ...exported, meals: [{ date: '2026-02-31', name: 'x', kcal: 1 }] }).expect(400);
    await api.post('/api/backup/import').send({ ...exported, meals: [{ date: '2026-01-01', name: 'x', kcal: 'lots' }] }).expect(400);
    // Missing required columns are rejected before a snapshot or transaction is started.
    await api.post('/api/backup/import').send({ ...exported, tasks: [{ date: '2026-01-01' }] }).expect(400);
    expect(readdirSync(dir).some((file) => /^backup-\d+\.db$/.test(file))).toBe(false);
    await api.get('/api/notes').expect(200).expect(({ body }: { body: any }) => expect(body.map((note: any) => note.title)).toEqual(['Keep me']));
    await api.post('/api/backup/import').send({ ...exported, settings: [] }).expect(200);
    await api.get('/api/settings').expect(200).expect(({ body }: { body: any }) => expect(body).toEqual({ calorie_goal: 2000, weight_unit: 'kg', theme: 'system' }));
  });

  it('applies the durable journal settings', () => {
    expect(db.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'delete' });
    expect(db.prepare('PRAGMA synchronous').get()).toEqual({ synchronous: 2 });
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
  });

  it('rejects impossible calendar dates and non-local Host headers', async () => {
    await api.post('/api/tasks').send({ date: '2026-02-31', title: 'Nope' }).expect(400);
    await api.get('/api/settings').set('Host', 'attacker.example:4000').expect(403);
  });

  it('treats LIKE wildcards in note search literally', async () => {
    await api.post('/api/notes').send({ title: '100% sure', body: '' }).expect(201);
    await api.post('/api/notes').send({ title: '1000 things', body: '' }).expect(201);
    await api.get(`/api/notes?q=${encodeURIComponent('100%')}`).expect(200).expect(({ body }: { body: any }) => expect(body.map((note: any) => note.title)).toEqual(['100% sure']));
  });

  it('does not walk back to older days on repeated carry-over', async () => {
    await api.post('/api/tasks').send({ date: '2026-01-01', title: 'Old' }).expect(201);
    await api.post('/api/tasks').send({ date: '2026-01-02', title: 'Recent' }).expect(201);
    await api.post('/api/tasks/carry-over').send({ date: '2026-01-03' }).expect(200).expect({ copied: 1, sourceDate: '2026-01-02' });
    await api.post('/api/tasks/carry-over').send({ date: '2026-01-03' }).expect(200).expect({ copied: 0 });
    await api.get('/api/tasks?date=2026-01-03').expect(200).expect(({ body }: { body: any }) => expect(body.map((task: any) => task.title)).toEqual(['Recent']));
  });

  it('computes streaks over consecutive days and medicines active on each day', async () => {
    for (const date of ['2026-01-01', '2026-01-02', '2026-01-04', '2026-01-05']) {
      const task = (await api.post('/api/tasks').send({ date, title: 'Habit' }).expect(201)).body;
      await api.patch(`/api/tasks/${task.id}`).send({ done: true }).expect(200);
    }
    const first = (await api.post('/api/medicines').send({ name: 'First' }).expect(201)).body;
    for (const date of ['2026-01-01', '2026-01-02']) await api.put(`/api/medicines/${first.id}/logs/${date}`).send({ taken: true }).expect(200);
    await api.put(`/api/medicines/${first.id}/logs/2026-01-04`).send({ taken: false }).expect(200);
    await api.post('/api/medicines').send({ name: 'Added later' }).expect(201);
    const stats = (await api.get('/api/stats?from=2026-01-02&to=2026-01-05').expect(200)).body;
    expect(stats.streaks.tasks).toMatchObject({ current: 2, best: 2 });
    expect(Object.keys(stats.streaks.tasks.days)).toEqual(['2026-01-02', '2026-01-04', '2026-01-05']);
    // A medicine added later does not retroactively break earlier days.
    expect(stats.streaks.medicines).toMatchObject({ best: 2, days: { '2026-01-02': true, '2026-01-04': false } });
  });

  it('persists after reopening the same database', async () => {
    await api.post('/api/tasks').send({ date: '2026-01-02', title: 'Persistent' }).expect(201);
    db.close(); db = openDatabase(dir); api = request(createApp(db));
    await api.get('/api/tasks?date=2026-01-02').expect(200).expect(({ body }: { body: any }) => expect(body[0].title).toBe('Persistent'));
  });
});

describe('backups and server binding', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'to-do-pro-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('retains only the newest fourteen daily backups', () => {
    const db = openDatabase(dir), backupDir = path.join(dir, 'backups');
    for (let day = 1; day <= 15; day++) createDailyBackup(db, backupDir, new Date(Date.UTC(2026, 0, day)));
    expect(readdirSync(backupDir).filter((file) => file.endsWith('.db'))).toHaveLength(14);
    expect(readdirSync(backupDir)).not.toContain('to-do-pro-2026-01-01.db');
    db.close();
  });

  it('binds the server to loopback only', async () => {
    const oldPort = process.env.PORT, oldBackupDir = process.env.TODO_PRO_BACKUP_DIR;
    process.env.PORT = '0'; delete process.env.TODO_PRO_BACKUP_DIR; // never write into a real backup directory
    const running = startServer(dir);
    await new Promise<void>((resolve) => running.server.on('listening', resolve));
    expect(running.server.address()).toMatchObject({ address: '127.0.0.1' });
    await new Promise<void>((resolve) => running.server.close(() => resolve()));
    running.stopBackups(); running.db.close();
    if (oldPort === undefined) delete process.env.PORT; else process.env.PORT = oldPort;
    if (oldBackupDir !== undefined) process.env.TODO_PRO_BACKUP_DIR = oldBackupDir;
  });
});
