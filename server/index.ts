import { createApp } from './app.js';
import { openDatabase } from './db.js';
import { startDailyBackups } from './backup.js';
import { pathToFileURL } from 'node:url';

export function startServer(dataDir?: string) {
  const db = openDatabase(dataDir);
  const stopBackups = startDailyBackups(db);
  const server = createApp(db).listen(Number(process.env.PORT ?? 4000), '127.0.0.1', () => console.log(`to-do-pro listening on 127.0.0.1:${process.env.PORT ?? 4000}`));
  function shutdown() { stopBackups(); server.close(() => { db.close(); process.exit(0); }); }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  return { server, db, stopBackups };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) startServer();
