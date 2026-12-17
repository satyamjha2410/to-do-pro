import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, LapseSummary, Meal, Medicine, Settings, StudyLog, Subject, Task } from '../api';
import { shiftDate, localDate } from '../date';
import { useNotesAutosave } from '../useNotesAutosave';

type DayData = { tasks: Task[]; weight?: number; meals: Meal[]; medicines: Medicine[]; subjects: Subject[]; studyLogs: StudyLog[]; settings: Settings; screenTime?: number; lapses: LapseSummary; completedTotal: number };
type LoadedDay = { date: string; value: DayData };
const defaults: Settings = { calorie_goal: 2000, weight_unit: 'kg', theme: 'system' };

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="panel" aria-label={title}><h2>{title}</h2>{children}</section>;
}

function ErrorMessage({ error }: { error: string }) { return error ? <p className="error" role="alert">{error}</p> : null; }

export function DayPage() {
  const { date = localDate() } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<LoadedDay | undefined>();
  const [error, setError] = useState<{ date: string; message: string } | undefined>();
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = () => setRefreshKey((key) => key + 1);
  const reportError = useCallback((message: string) => setError({ date, message }), [date]);

  // Clear only when the date changes; a refresh after an edit keeps the panels mounted (no flash, notes keep focus).
  useEffect(() => { setData(undefined); setError(undefined); }, [date]);
  useEffect(() => {
    let cancelled = false;
    Promise.all([api.tasks(date), api.weight(date), api.meals(date), api.medicinesForDay(date), api.subjects(), api.studyLogs(date), api.settings(), api.screenTime(date), api.lapses(date), api.tasksCompleted()])
      .then(([tasks, weights, meals, medicines, subjects, studyLogs, settings, screenTime, lapses, completed]) => {
        if (!cancelled) setData({ date, value: { tasks, weight: weights[0]?.value, meals, medicines, subjects, studyLogs, settings, screenTime: screenTime[0]?.minutes, lapses, completedTotal: completed.completed } });
      })
      .catch((reason: unknown) => !cancelled && reportError(reason instanceof Error ? reason.message : 'Unable to load this day.'));
    return () => { cancelled = true; };
  }, [date, refreshKey, reportError]);

  const action = useCallback(async (operation: () => Promise<unknown>) => {
    setError(undefined);
    try { await operation(); refresh(); } catch (reason) { reportError(reason instanceof Error ? reason.message : 'Unable to save your change.'); }
  }, [reportError]);
  const go = (next: string) => navigate(`/day/${next}`);

  const loaded = data?.date === date ? data.value : undefined;
  const currentError = error?.date === date ? error.message : '';
  if (!loaded && !currentError) return <main className="page"><p>Loading day…</p></main>;
  const current: DayData = loaded ?? { tasks: [], meals: [], medicines: [], subjects: [], studyLogs: [], settings: defaults, lapses: { total: 0, day: 0 }, completedTotal: 0 };
  return <main className="page">
    <div className="date-nav">
      <button onClick={() => go(shiftDate(date, -1))} aria-label="Previous day">←</button>
      <button onClick={() => go(shiftDate(date, 1))} aria-label="Next day">→</button>
      <button onClick={() => go(localDate())}>Today</button>
      <label>Date <input type="date" value={date} onChange={(event) => go(event.target.value)} /></label>
    </div>
    <ErrorMessage error={currentError} />
    <div className="mini-row">
      <ScreenTimePanel date={date} minutes={current.screenTime} action={action} />
      <LapsePanel date={date} summary={current.lapses} action={action} />
    </div>
    <div className="panel-grid">
      <PlanPanel date={date} tasks={current.tasks} completedTotal={current.completedTotal} action={action} />
      <WeightPanel date={date} weight={current.weight} unit={current.settings.weight_unit} action={action} />
      <CaloriesPanel date={date} meals={current.meals} goal={current.settings.calorie_goal} action={action} />
      <MedicinePanel date={date} medicines={current.medicines} action={action} />
      <StudyPanel date={date} subjects={current.subjects} logs={current.studyLogs} action={action} />
      {/* Keyed by date so a pending autosave flushes to the day it was typed on before the next day loads. */}
      <DayNotesPanel key={date} date={date} reportError={reportError} />
    </div>
  </main>;
}

function PlanPanel({ date, tasks, completedTotal, action }: { date: string; tasks: Task[]; completedTotal: number; action: (op: () => Promise<unknown>) => Promise<void> }) {
  const [title, setTitle] = useState(''); const [editing, setEditing] = useState<number | undefined>(); const [editTitle, setEditTitle] = useState('');
  const complete = tasks.filter((task) => Boolean(task.done)).length;
  const add = (event: FormEvent) => { event.preventDefault(); if (title.trim()) { void action(() => api.createTask(date, title.trim())); setTitle(''); } };
  const move = (index: number, direction: number) => {
    const copy = [...tasks]; const target = index + direction;
    if (target < 0 || target >= copy.length) return;
    [copy[index], copy[target]] = [copy[target], copy[index]];
    void action(() => api.reorderTasks(date, copy.map((task) => task.id)));
  };
  return <Panel title="Plan"><p className="muted">{complete}/{tasks.length} complete today</p><p className="counter"><strong aria-label="Total tasks completed">{completedTotal}</strong> tasks completed in total</p>
    <ul className="items">{tasks.map((task, index) => <li key={task.id}>
      <input aria-label={`Complete ${task.title}`} type="checkbox" checked={Boolean(task.done)} onChange={() => void action(() => api.updateTask(task.id, { done: !Boolean(task.done) }))} />
      {editing === task.id ? <form className="inline-form" onSubmit={(event) => { event.preventDefault(); if (editTitle.trim()) { void action(() => api.updateTask(task.id, { title: editTitle.trim() })); setEditing(undefined); } }}><input aria-label="Task title" value={editTitle} onChange={(event) => setEditTitle(event.target.value)} autoFocus /><button>Save</button></form> : <span className={task.done ? 'done' : ''}>{task.title}</span>}
      <button onClick={() => { setEditing(task.id); setEditTitle(task.title); }}>Edit</button><button onClick={() => move(index, -1)} disabled={index === 0}>↑</button><button onClick={() => move(index, 1)} disabled={index === tasks.length - 1}>↓</button><button onClick={() => void action(() => api.deleteTask(task.id))}>Delete</button>
    </li>)}</ul>
    <form className="inline-form" onSubmit={add}><input aria-label="New task" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Add a task" /><button>Add</button></form>
    <button className="secondary" onClick={() => void action(() => api.carryOver(date))}>Carry over unfinished</button>
  </Panel>;
}

function WeightPanel({ date, weight, unit, action }: { date: string; weight?: number; unit: string; action: (op: () => Promise<unknown>) => Promise<void> }) {
  const [value, setValue] = useState('');
  useEffect(() => setValue(weight === undefined ? '' : String(weight)), [weight]);
  return <Panel title="Weight"><form className="inline-form" onSubmit={(event) => { event.preventDefault(); const number = Number(value); if (number > 0) void action(() => api.saveWeight(date, number)); }}><input aria-label={`Weight in ${unit}`} type="number" min="0" step="0.1" value={value} onChange={(event) => setValue(event.target.value)} placeholder={`Weight (${unit})`} /><button>{weight === undefined ? 'Save' : 'Update'}</button>{weight !== undefined && <button type="button" onClick={() => void action(() => api.clearWeight(date))}>Clear</button>}</form></Panel>;
}

function CaloriesPanel({ date, meals, goal, action }: { date: string; meals: Meal[]; goal: number; action: (op: () => Promise<unknown>) => Promise<void> }) {
  const [name, setName] = useState(''); const [kcal, setKcal] = useState(''); const [editing, setEditing] = useState<number | undefined>(); const [editName, setEditName] = useState(''); const [editKcal, setEditKcal] = useState('');
  const total = meals.reduce((sum, meal) => sum + meal.kcal, 0);
  return <Panel title="Calories"><p>{total} / {goal} kcal</p><progress value={Math.min(total, goal)} max={goal || 1} aria-label="Calories progress" />
    <ul className="items">{meals.map((meal) => <li key={meal.id}>{editing === meal.id ? <form className="inline-form" onSubmit={(event) => { event.preventDefault(); const next = Number(editKcal); if (editName.trim() && next >= 0) { void action(() => api.updateMeal(meal.id, { name: editName.trim(), kcal: next })); setEditing(undefined); } }}><input aria-label="Meal name" value={editName} onChange={(event) => setEditName(event.target.value)} /><input aria-label="Meal calories" type="number" value={editKcal} onChange={(event) => setEditKcal(event.target.value)} /><button>Save</button></form> : <><span>{meal.name} — {meal.kcal} kcal</span><button onClick={() => { setEditing(meal.id); setEditName(meal.name); setEditKcal(String(meal.kcal)); }}>Edit</button><button onClick={() => void action(() => api.deleteMeal(meal.id))}>Delete</button></>}</li>)}</ul>
    <form className="inline-form" onSubmit={(event) => { event.preventDefault(); const calories = Number(kcal); if (name.trim() && calories >= 0) { void action(() => api.createMeal(date, name.trim(), calories)); setName(''); setKcal(''); } }}><input aria-label="Meal name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Meal" /><input aria-label="Calories" type="number" min="0" value={kcal} onChange={(event) => setKcal(event.target.value)} placeholder="kcal" /><button>Add</button></form>
  </Panel>;
}

function MedicinePanel({ date, medicines, action }: { date: string; medicines: Medicine[]; action: (op: () => Promise<unknown>) => Promise<void> }) {
  return <Panel title="Medicine">{medicines.length === 0 ? <p>No active medicines. <Link to="/settings">Manage medicines in Settings.</Link></p> : <ul className="items">{medicines.map((medicine) => <li key={medicine.id}><label><input type="checkbox" checked={Boolean(medicine.taken)} onChange={() => void action(() => api.logMedicine(medicine.id, date, !Boolean(medicine.taken)))} /> {medicine.name}</label></li>)}</ul>}</Panel>;
}

function StudyPanel({ date, subjects, logs, action }: { date: string; subjects: Subject[]; logs: StudyLog[]; action: (op: () => Promise<unknown>) => Promise<void> }) {
  const [subject, setSubject] = useState(''); const [minutes, setMinutes] = useState(''); const [note, setNote] = useState('');
  const total = logs.reduce((sum, log) => sum + log.minutes, 0);
  const [problem, setProblem] = useState('');
  const findSubject = (list: Subject[], name: string) => list.find((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase());
  const save = async (name: string, duration: number) => {
    let entrySubject = findSubject(subjects, name);
    if (!entrySubject) {
      // The subject may already exist if this panel's list is stale (for example after an earlier attempt that failed part-way).
      try { entrySubject = await api.createSubject(name); } catch (reason) { entrySubject = findSubject(await api.subjects(), name); if (!entrySubject) throw reason; }
    }
    await api.createStudyLog(date, entrySubject.id, duration, note);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const duration = Number(minutes);
    if (!Number.isInteger(duration) || duration < 1) { setProblem('Enter the study time as whole minutes (1 or more).'); return; }
    setProblem('');
    // The form is only cleared once the entry is saved, so a failed save never loses what was typed.
    void action(async () => { await save(subject.trim() || 'General', duration); setSubject(''); setMinutes(''); setNote(''); });
  };
  return <Panel title="Study"><p className="muted">{total} minutes</p><ul className="items">{logs.map((log) => <li key={log.id}><span>{log.subject_name}: {log.minutes} min{log.note ? ` — ${log.note}` : ''}</span><button onClick={() => void action(() => api.deleteStudyLog(log.id))}>Delete</button></li>)}</ul><form className="stack-form" onSubmit={submit}><input aria-label="Study subject" list="subjects" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Subject (optional, defaults to General)" /><datalist id="subjects">{subjects.map((item) => <option key={item.id} value={item.name} />)}</datalist><input aria-label="Study minutes" type="number" min="1" value={minutes} onChange={(event) => setMinutes(event.target.value)} placeholder="Minutes" /><input aria-label="Study note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional note" /><button>Add entry</button>{problem && <p className="error" role="alert">{problem}</p>}</form></Panel>;
}

function formatDuration(minutes: number) { return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`; }

function ScreenTimePanel({ date, minutes, action }: { date: string; minutes?: number; action: (op: () => Promise<unknown>) => Promise<void> }) {
  const [hours, setHours] = useState(''); const [mins, setMins] = useState(''); const [problem, setProblem] = useState('');
  useEffect(() => { setHours(minutes === undefined ? '' : String(Math.floor(minutes / 60))); setMins(minutes === undefined ? '' : String(minutes % 60)); setProblem(''); }, [date, minutes]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const h = Number(hours || 0), m = Number(mins || 0), total = h * 60 + m;
    if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0 || m > 59 || total < 1 || total > 1440) { setProblem('Enter hours and minutes (1 minute up to 24 hours).'); return; }
    setProblem(''); void action(() => api.saveScreenTime(date, total));
  };
  return <Panel title="Mobile screen time"><p className="counter"><strong>{minutes === undefined ? 'Not logged' : formatDuration(minutes)}</strong></p>
    <form className="inline-form" onSubmit={submit}><input aria-label="Screen time hours" className="small-number" type="number" min="0" max="24" value={hours} onChange={(event) => setHours(event.target.value)} placeholder="h" /><input aria-label="Screen time minutes" className="small-number" type="number" min="0" max="59" value={mins} onChange={(event) => setMins(event.target.value)} placeholder="min" /><button>{minutes === undefined ? 'Save' : 'Update'}</button>{minutes !== undefined && <button type="button" onClick={() => void action(() => api.clearScreenTime(date))}>Clear</button>}</form>
    {problem && <p className="error" role="alert">{problem}</p>}
  </Panel>;
}

function LapsePanel({ date, summary, action }: { date: string; summary: LapseSummary; action: (op: () => Promise<unknown>) => Promise<void> }) {
  return <Panel title="Lapses"><p className="counter"><strong aria-label="Total lapses">{summary.total}</strong> total</p><p className="muted">{summary.day} on this day</p>
    <div className="inline-form"><button type="button" onClick={() => void action(() => api.addLapse(date))}>+1 lapse</button><button type="button" disabled={summary.day === 0} onClick={() => void action(() => api.undoLapse(date))}>Undo</button></div>
  </Panel>;
}

function DayNotesPanel({ date, reportError }: { date: string; reportError: (message: string) => void }) {
  const [body, setBody] = useState(''); const [ready, setReady] = useState(false);
  useEffect(() => { let cancelled = false; setReady(false); api.note(date).then((note) => { if (!cancelled) { setBody(note.body); setReady(true); } }).catch((reason) => reportError(reason instanceof Error ? reason.message : 'Unable to load notes.')); return () => { cancelled = true; }; }, [date, reportError]);
  const { status, flush } = useNotesAutosave(body, ready, async (value) => { try { await api.saveNote(date, value); } catch (reason) { reportError(reason instanceof Error ? reason.message : 'Unable to save notes.'); throw reason; } });
  return <Panel title="Day Notes"><textarea aria-label="Day notes" value={body} onChange={(event) => setBody(event.target.value)} onBlur={() => { void flush(); }} placeholder="Reflect on your day…" /><p className="saved-status">{status}</p></Panel>;
}
