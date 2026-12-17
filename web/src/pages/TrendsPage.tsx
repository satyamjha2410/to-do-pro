import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, Settings, Stats, Streak } from '../api';
import { localDate, shiftDate } from '../date';

type Range = '7d' | '30d' | '90d' | 'all';
const rangeDays: Record<Exclude<Range, 'all'>, number> = { '7d': 7, '30d': 30, '90d': 90 };
const defaults: Settings = { calorie_goal: 2000, weight_unit: 'kg', theme: 'system' };

function dateRange(range: Range): [string, string] {
  const to = localDate();
  return range === 'all' ? ['1970-01-01', to] : [shiftDate(to, -(rangeDays[range] - 1)), to];
}

function daysBetween(from: string, to: string) {
  const days: string[] = [];
  for (let value = from; value <= to; value = shiftDate(value, 1)) days.push(value);
  return days;
}

function ChartShell({ title, children, empty }: { title: string; children: React.ReactNode; empty: boolean }) {
  return <section className="panel chart-panel" aria-label={title}><h2>{title}</h2>{empty ? <p className="muted">No data in this range yet.</p> : <div className="chart">{children}</div>}</section>;
}

function StreakCard({ label, streak }: { label: string; streak: Streak }) {
  return <section className="panel streak-card" aria-label={`${label} streak`}><h2>{label}</h2><p><strong>{streak.current}</strong> current day{streak.current === 1 ? '' : 's'}</p><p className="muted">Best: {streak.best} day{streak.best === 1 ? '' : 's'}</p></section>;
}

function Heatmap({ streaks, range }: { streaks: Stats['streaks']; range: Range }) {
  const [kind, setKind] = useState<'tasks' | 'medicines'>('tasks');
  const days = streaks[kind].days;
  const [start, end] = dateRange(range);
  const keys = Object.keys(days).sort();
  const calendar = range === 'all' && keys.length ? daysBetween(keys[0], keys[keys.length - 1]) : daysBetween(start, end);
  const label = kind === 'tasks' ? 'task-day completion' : 'medicine-day completion';
  return <section className="panel heatmap-panel" aria-label="Completion calendar"><div className="heatmap-heading"><h2>Completion calendar</h2><label>Show <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}><option value="tasks">Task days</option><option value="medicines">Medicine days</option></select></label></div><div className="heatmap" role="grid" aria-label={label}>{calendar.map((day) => { const complete = days[day]; const state = complete === undefined ? 'neutral' : complete ? 'complete' : 'incomplete'; const title = `${day}: ${complete === undefined ? 'no applicable data' : complete ? 'complete' : 'incomplete'} ${label}`; return <span key={day} className={`heatmap-cell ${state}`} role="gridcell" aria-label={title} title={title} />; })}</div><p className="muted">Green is complete, gray is incomplete, and blank is not applicable.</p></section>;
}

export function TrendsPage() {
  const [range, setRange] = useState<Range>('30d');
  const [stats, setStats] = useState<Stats>();
  const [settings, setSettings] = useState<Settings>(defaults);
  const [error, setError] = useState('');
  const [from, to] = useMemo(() => dateRange(range), [range]);

  useEffect(() => {
    let cancelled = false;
    setStats(undefined); setError('');
    Promise.all([api.stats(from, to), api.settings()]).then(([nextStats, nextSettings]) => { if (!cancelled) { setStats(nextStats); setSettings(nextSettings); } })
      .catch((reason: unknown) => !cancelled && setError(reason instanceof Error ? reason.message : 'Unable to load trends.'));
    return () => { cancelled = true; };
  }, [from, to]);

  const streaks = stats?.streaks ?? { tasks: { current: 0, best: 0, days: {} }, medicines: { current: 0, best: 0, days: {} } };
  const tooltipStyle = { backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' };
  return <main className="page trends-page"><h1>Trends</h1><div className="range-selector" aria-label="Trend range">{(['7d', '30d', '90d', 'all'] as Range[]).map((value) => <button type="button" key={value} className={value === range ? 'active-range' : ''} aria-pressed={value === range} onClick={() => setRange(value)}>{value}</button>)}</div>{error && <p role="alert" className="error">{error}</p>}{!stats && !error ? <p>Loading trends…</p> : <><div className="streak-grid"><StreakCard label="Task days" streak={streaks.tasks} /><StreakCard label="Medicine days" streak={streaks.medicines} /><section className="panel streak-card" aria-label="Tasks completed"><h2>Tasks completed</h2><p><strong>{stats?.tasksCompleted?.total ?? 0}</strong> total, all days</p><p className="muted">{stats?.tasksCompleted?.inRange ?? 0} in this range</p></section><section className="panel streak-card" aria-label="Total lapses"><h2>Lapses</h2><p><strong>{stats?.lapseTotal ?? 0}</strong> total, all days</p><p className="muted">{(stats?.lapses ?? []).reduce((sum, day) => sum + day.count, 0)} in this range</p></section></div><div className="trend-grid"><ChartShell title="Weight over time" empty={!stats?.weight.length}><ResponsiveContainer width="100%" height={240}><LineChart data={stats?.weight}><CartesianGrid stroke="var(--chart-grid)" /><XAxis dataKey="date" stroke="var(--muted)" /><YAxis stroke="var(--muted)" unit={` ${settings.weight_unit}`} /><Tooltip contentStyle={tooltipStyle} /><Line type="monotone" dataKey="value" stroke="var(--chart-line)" name={`Weight (${settings.weight_unit})`} /></LineChart></ResponsiveContainer></ChartShell><ChartShell title="Daily calories" empty={!stats?.calories.length}><ResponsiveContainer width="100%" height={240}><BarChart data={stats?.calories}><CartesianGrid stroke="var(--chart-grid)" /><XAxis dataKey="date" stroke="var(--muted)" /><YAxis stroke="var(--muted)" /><Tooltip contentStyle={tooltipStyle} /><ReferenceLine y={settings.calorie_goal} stroke="var(--danger)" label="Goal" /><Bar dataKey="kcal" fill="var(--chart-bar)" name="Calories" /></BarChart></ResponsiveContainer></ChartShell><ChartShell title="Study minutes per week" empty={!stats?.study.length}><ResponsiveContainer width="100%" height={240}><BarChart data={stats?.study}><CartesianGrid stroke="var(--chart-grid)" /><XAxis dataKey="week" stroke="var(--muted)" /><YAxis stroke="var(--muted)" /><Tooltip contentStyle={tooltipStyle} /><Bar dataKey="minutes" fill="var(--chart-bar)" name="Minutes" /></BarChart></ResponsiveContainer></ChartShell><ChartShell title="Mobile screen time" empty={!stats?.screenTime?.length}><ResponsiveContainer width="100%" height={240}><BarChart data={(stats?.screenTime ?? []).map((day) => ({ date: day.date, hours: Math.round((day.minutes / 60) * 100) / 100 }))}><CartesianGrid stroke="var(--chart-grid)" /><XAxis dataKey="date" stroke="var(--muted)" /><YAxis stroke="var(--muted)" unit=" h" /><Tooltip contentStyle={tooltipStyle} /><Bar dataKey="hours" fill="var(--chart-bar)" name="Screen time (hours)" /></BarChart></ResponsiveContainer></ChartShell><ChartShell title="Lapses per day" empty={!stats?.lapses?.length}><ResponsiveContainer width="100%" height={240}><BarChart data={stats?.lapses}><CartesianGrid stroke="var(--chart-grid)" /><XAxis dataKey="date" stroke="var(--muted)" /><YAxis stroke="var(--muted)" allowDecimals={false} /><Tooltip contentStyle={tooltipStyle} /><Bar dataKey="count" fill="var(--danger)" name="Lapses" /></BarChart></ResponsiveContainer></ChartShell><Heatmap streaks={streaks} range={range} /></div></>}</main>;
}
