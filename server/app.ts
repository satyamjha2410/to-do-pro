import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AppDatabase } from './db.js';
import { createApi } from './routes/api.js';

/** Host names accepted on requests; anything else (e.g. a DNS-rebinding page) is refused. */
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

export function createApp(db: AppDatabase) {
  const app = express();
  app.use((req, res, next) => { if (localHosts.has(req.hostname)) next(); else res.status(403).json({ error: 'Forbidden host' }); });
  // Generous limit so a full export of years of notes can always be re-imported.
  app.use(express.json({ limit: '50mb' }));
  app.use('/api', createApi(db));
  const dist = fileURLToPath(new URL('../web/dist', import.meta.url));
  if (existsSync(dist)) { app.use(express.static(dist)); app.get('/{*path}', (_req, res) => res.sendFile(path.join(dist, 'index.html'))); }
  return app;
}
