/** Formats a date in local time; API dates intentionally never use UTC conversion. */
export function localDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shiftDate(date: string, days: number): string {
  const local = new Date(`${date}T12:00:00`);
  local.setDate(local.getDate() + days);
  return localDate(local);
}
