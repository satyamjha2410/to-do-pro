export type Task = { id: number; date: string; title: string; done: number | boolean; position: number; carried_over: number | boolean };
export type Weight = { date: string; value: number };
export type Meal = { id: number; date: string; name: string; kcal: number };
export type Medicine = { id: number; name: string; archived: number | boolean; taken?: number | boolean };
export type Subject = { id: number; name: string };
export type StudyLog = { id: number; date: string; subject_id: number; subject_name: string; minutes: number; note: string };
export type Settings = { calorie_goal: number; weight_unit: 'kg' | 'lb'; theme: 'light' | 'dark' | 'system' };
export type DayNote = { date: string; body: string };
export type GeneralNote = { id: number; title: string; body: string; updated_at: string };
export type Streak = { current: number; best: number; days: Record<string, boolean> };
export type ScreenTime = { date: string; minutes: number };
export type LapseSummary = { total: number; day: number };
export type Stats = {
  weight: Weight[];
  calories: Array<{ date: string; kcal: number }>;
  study: Array<{ week: string; minutes: number }>;
  streaks: { tasks: Streak; medicines: Streak };
  screenTime: ScreenTime[];
  lapses: Array<{ date: string; count: number }>;
  lapseTotal: number;
  tasksCompleted: { total: number; inRange: number };
};

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(typeof payload.error === 'string' ? payload.error : `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

async function exportData(): Promise<Blob> {
  const response = await fetch('/api/backup/export');
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(typeof payload.error === 'string' ? payload.error : `Request failed (${response.status})`);
  }
  return response.blob();
}

const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export const api = {
  tasks: (date: string) => request<Task[]>(`/tasks?date=${date}`),
  tasksCompleted: () => request<{ completed: number }>('/tasks/summary'),
  createTask: (date: string, title: string) => request<Task>('/tasks', json('POST', { date, title })),
  updateTask: (id: number, changes: Partial<Pick<Task, 'title' | 'done' | 'position'>>) => request<Task>(`/tasks/${id}`, json('PATCH', changes)),
  deleteTask: (id: number) => request<void>(`/tasks/${id}`, json('DELETE')),
  reorderTasks: (date: string, ids: number[]) => request<void>('/tasks/reorder', json('POST', { date, ids })),
  carryOver: (date: string) => request<{ copied: number; sourceDate?: string }>('/tasks/carry-over', json('POST', { date })),
  weight: (date: string) => request<Weight[]>(`/weight?from=${date}&to=${date}`),
  saveWeight: (date: string, value: number) => request<Weight>(`/weight/${date}`, json('PUT', { value })),
  clearWeight: (date: string) => request<void>(`/weight/${date}`, json('DELETE')),
  meals: (date: string) => request<Meal[]>(`/meals?date=${date}`),
  createMeal: (date: string, name: string, kcal: number) => request<Meal>('/meals', json('POST', { date, name, kcal })),
  updateMeal: (id: number, changes: Partial<Pick<Meal, 'name' | 'kcal'>>) => request<Meal>(`/meals/${id}`, json('PATCH', changes)),
  deleteMeal: (id: number) => request<void>(`/meals/${id}`, json('DELETE')),
  medicinesForDay: (date: string) => request<Medicine[]>(`/medicines/day/${date}`),
  medicines: () => request<Medicine[]>('/medicines'),
  createMedicine: (name: string) => request<Medicine>('/medicines', json('POST', { name })),
  updateMedicine: (id: number, changes: Partial<Pick<Medicine, 'name' | 'archived'>>) => request<Medicine>(`/medicines/${id}`, json('PATCH', changes)),
  logMedicine: (id: number, date: string, taken: boolean) => request(`/medicines/${id}/logs/${date}`, json('PUT', { taken })),
  subjects: () => request<Subject[]>('/study/subjects'),
  createSubject: (name: string) => request<Subject>('/study/subjects', json('POST', { name })),
  studyLogs: (date: string) => request<StudyLog[]>(`/study/logs?date=${date}`),
  createStudyLog: (date: string, subject_id: number, minutes: number, note: string) => request<StudyLog>('/study/logs', json('POST', { date, subject_id, minutes, note })),
  deleteStudyLog: (id: number) => request<void>(`/study/logs/${id}`, json('DELETE')),
  screenTime: (date: string) => request<ScreenTime[]>(`/screen-time?from=${date}&to=${date}`),
  saveScreenTime: (date: string, minutes: number) => request<ScreenTime>(`/screen-time/${date}`, json('PUT', { minutes })),
  clearScreenTime: (date: string) => request<void>(`/screen-time/${date}`, json('DELETE')),
  lapses: (date: string) => request<LapseSummary>(`/lapses/summary?date=${date}`),
  addLapse: (date: string) => request<LapseSummary>('/lapses', json('POST', { date })),
  undoLapse: (date: string) => request<LapseSummary>('/lapses/undo', json('POST', { date })),
  note: (date: string) => request<DayNote>(`/day-notes/${date}`),
  // keepalive lets the final flush on page close complete; browsers cap keepalive bodies at 64 KiB.
  saveNote: (date: string, body: string) => {
    const init = json('PUT', { body });
    return request<DayNote>(`/day-notes/${date}`, { ...init, keepalive: new TextEncoder().encode(init.body as string).length < 60_000 });
  },
  notes: (query = '') => request<GeneralNote[]>(`/notes?q=${encodeURIComponent(query)}`),
  createNote: (title: string, body: string) => request<GeneralNote>('/notes', json('POST', { title, body })),
  updateNote: (id: number, changes: Partial<Pick<GeneralNote, 'title' | 'body'>>) => request<GeneralNote>(`/notes/${id}`, json('PATCH', changes)),
  deleteNote: (id: number) => request<void>(`/notes/${id}`, json('DELETE')),
  settings: () => request<Settings>('/settings'),
  saveSettings: (changes: Partial<Settings>) => request<Settings>('/settings', json('PUT', changes)),
  stats: (from: string, to: string) => request<Stats>(`/stats?from=${from}&to=${to}`),
  exportData,
  importData: (data: unknown) => request<{ imported: true }>('/backup/import', json('POST', data)),
};
