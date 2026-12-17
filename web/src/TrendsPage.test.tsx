// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { localDate } from './date';

const settings = { calorie_goal: 2000, weight_unit: 'kg' as const, theme: 'system' as const };
const today = localDate();
const populated = {
  weight: [{ date: today, value: 72.4 }], calories: [{ date: today, kcal: 1800 }], study: [{ week: today, minutes: 90 }],
  streaks: { tasks: { current: 2, best: 4, days: { [today]: true } }, medicines: { current: 1, best: 3, days: { [today]: true } } },
  screenTime: [{ date: today, minutes: 195 }], lapses: [{ date: today, count: 3 }], lapseTotal: 11, tasksCompleted: { total: 42, inRange: 9 },
};

function response(body: unknown) { return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })); }

describe('Trends page', () => {
  beforeEach(() => { window.history.pushState({}, '', '/trends'); });

  it('renders charts, streak cards, and an accessible completion heatmap', async () => {
    vi.stubGlobal('fetch', vi.fn((input: string) => response(input.includes('/stats') ? populated : settings)));
    render(<BrowserRouter><App /></BrowserRouter>);
    expect(await screen.findByRole('region', { name: 'Weight over time' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Daily calories' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Study minutes per week' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Mobile screen time' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Lapses per day' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Tasks completed' })).toHaveTextContent('42 total, all days');
    expect(screen.getByRole('region', { name: 'Tasks completed' })).toHaveTextContent('9 in this range');
    expect(screen.getByRole('region', { name: 'Total lapses' })).toHaveTextContent('11 total, all days');
    expect(screen.getByRole('region', { name: 'Total lapses' })).toHaveTextContent('3 in this range');
    expect(screen.getByRole('region', { name: 'Task days streak' })).toHaveTextContent('Best: 4 days');
    expect(screen.getByRole('gridcell', { name: new RegExp(`${today}: complete task-day completion`, 'i') })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '7d' })).toBeInTheDocument();
  });

  it('shows friendly empty states when no chart data exists', async () => {
    vi.stubGlobal('fetch', vi.fn((input: string) => response(input.includes('/stats') ? { weight: [], calories: [], study: [], screenTime: [], lapses: [], lapseTotal: 0, tasksCompleted: { total: 0, inRange: 0 }, streaks: { tasks: { current: 0, best: 0, days: {} }, medicines: { current: 0, best: 0, days: {} } } } : settings)));
    render(<BrowserRouter><App /></BrowserRouter>);
    expect(await screen.findAllByText('No data in this range yet.')).toHaveLength(5);
  });
});
