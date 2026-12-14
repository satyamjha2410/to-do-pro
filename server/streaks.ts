export type CompletionMap = Record<string, boolean>;
export type Streak = { current: number; best: number; days: CompletionMap };

function addDays(date: string, days: number): string {
  const cursor = new Date(`${date}T00:00:00Z`);
  cursor.setUTCDate(cursor.getUTCDate() + days);
  return cursor.toISOString().slice(0, 10);
}

function localToday(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * A streak is a run of consecutive calendar days marked complete; a missing day breaks it.
 * Today does not break the current streak until it is complete, because the day is still in progress.
 * Days without active medicines are neutral and omitted from the medicine streak map.
 */
export function calculateStreak(days: CompletionMap, today = localToday()): Streak {
  const ordered = Object.keys(days).sort();
  let best = 0, run = 0, previous: string | undefined;
  for (const day of ordered) {
    run = days[day] ? (previous !== undefined && addDays(previous, 1) === day ? run + 1 : 1) : 0;
    best = Math.max(best, run);
    previous = day;
  }
  let current = 0;
  for (let cursor = new Date(`${days[today] ? today : addDays(today, -1)}T00:00:00Z`); ; cursor.setUTCDate(cursor.getUTCDate() - 1)) {
    const key = cursor.toISOString().slice(0, 10);
    if (!days[key]) break;
    current++;
  }
  return { current, best, days };
}

export function taskCompletion(rows: Array<{ date: string; total: number; done: number }>): CompletionMap {
  return Object.fromEntries(rows.filter((row) => row.total > 0).map((row) => [row.date, row.done === row.total]));
}

export function medicineCompletion(rows: Array<{ date: string; active: number; taken: number }>): CompletionMap {
  return Object.fromEntries(rows.filter((row) => row.active > 0).map((row) => [row.date, row.taken === row.active]));
}
