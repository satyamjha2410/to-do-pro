// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';

function response(body: unknown, status = 200) {
  return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}

type Call = { url: string; method: string; body?: any };
let calls: Call[];
let lapseState: { total: number; day: number };
let screenTime: Array<{ date: string; minutes: number }>;
let completedTotal = 128;

function mockApi() {
  calls = []; lapseState = { total: 7, day: 2 }; screenTime = [];
  vi.stubGlobal('fetch', vi.fn((input: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ url: input, method, body: init?.body ? JSON.parse(init.body as string) : undefined });
    if (input.includes('/tasks/summary')) return response({ completed: completedTotal });
    if (input.includes('/screen-time')) {
      if (method === 'PUT') { screenTime = [{ date: '2025-01-02', minutes: JSON.parse(init!.body as string).minutes }]; return response(screenTime[0]); }
      return response(screenTime);
    }
    if (input.includes('/lapses/undo')) { lapseState = { total: lapseState.total - 1, day: lapseState.day - 1 }; return response(lapseState); }
    if (input.includes('/lapses/summary')) return response(lapseState);
    if (input.includes('/lapses')) { lapseState = { total: lapseState.total + 1, day: lapseState.day + 1 }; return response(lapseState, 201); }
    if (input.includes('/weight')) return response([]);
    if (input.includes('/tasks')) return response([]);
    if (input.includes('/meals')) return response([]);
    if (input.includes('/medicines/day')) return response([]);
    if (input.includes('/study/subjects')) return method === 'POST' ? response({ id: 1, name: 'General' }, 201) : response([]);
    if (input.includes('/study/logs')) return method === 'POST' ? response({ id: 1 }, 201) : response([]);
    if (input.includes('/settings')) return response({ calorie_goal: 2000, weight_unit: 'kg', theme: 'system' });
    if (input.includes('/day-notes')) return response({ date: '2025-01-02', body: '' });
    return response({});
  }));
}

describe('Day view', () => {
  beforeEach(() => { window.history.pushState({}, '', '/day/2025-01-02'); mockApi(); });
  afterEach(cleanup);

  it('renders all panels for the selected date, including screen time and lapses', async () => {
    render(<BrowserRouter><App /></BrowserRouter>);
    for (const panel of ['Mobile screen time', 'Lapses', 'Plan', 'Weight', 'Calories', 'Medicine', 'Study', 'Day Notes']) {
      expect(await screen.findByRole('region', { name: panel })).toBeInTheDocument();
    }
    expect(screen.getByDisplayValue('2025-01-02')).toBeInTheDocument();
  });

  it('shows the all-time completed-task total in the Plan panel', async () => {
    render(<BrowserRouter><App /></BrowserRouter>);
    const plan = await screen.findByRole('region', { name: 'Plan' });
    expect(plan).toHaveTextContent('128 tasks completed in total');
    expect(plan).toHaveTextContent('0/0 complete today');
  });

  it('saves a study entry when only minutes are typed (subject defaults to General) and lists the refreshed entries', async () => {
    render(<BrowserRouter><App /></BrowserRouter>);
    fireEvent.change(await screen.findByLabelText('Study minutes'), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
    await waitFor(() => expect(calls.find((call) => call.url.includes('/study/logs') && call.method === 'POST')).toBeTruthy());
    expect(calls.find((call) => call.url.includes('/study/subjects') && call.method === 'POST')?.body).toEqual({ name: 'General' });
    expect(calls.find((call) => call.url.includes('/study/logs') && call.method === 'POST')?.body).toMatchObject({ date: '2025-01-02', subject_id: 1, minutes: 45 });
    await waitFor(() => expect(screen.getByLabelText('Study minutes')).toHaveValue(null));
  });

  it('shows a message and sends nothing when study minutes are missing, keeping what was typed', async () => {
    render(<BrowserRouter><App /></BrowserRouter>);
    fireEvent.change(await screen.findByLabelText('Study subject'), { target: { value: 'Math' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('whole minutes');
    expect(screen.getByLabelText('Study subject')).toHaveValue('Math');
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('increments the global lapse counter on click and undoes the latest one', async () => {
    render(<BrowserRouter><App /></BrowserRouter>);
    const panel = await screen.findByRole('region', { name: 'Lapses' });
    expect(panel).toHaveTextContent('7 total'); expect(panel).toHaveTextContent('2 on this day');
    fireEvent.click(screen.getByRole('button', { name: '+1 lapse' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Lapses' })).toHaveTextContent('8 total'));
    expect(calls.find((call) => call.url === '/api/lapses' && call.method === 'POST')?.body).toEqual({ date: '2025-01-02' });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Lapses' })).toHaveTextContent('7 total'));
  });

  it('saves screen time as total minutes and rejects an empty value', async () => {
    render(<BrowserRouter><App /></BrowserRouter>);
    const panel = await screen.findByRole('region', { name: 'Mobile screen time' });
    expect(panel).toHaveTextContent('Not logged');
    fireEvent.click(within(panel).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter hours and minutes');
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);
    fireEvent.change(screen.getByLabelText('Screen time hours'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Screen time minutes'), { target: { value: '25' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Mobile screen time' })).toHaveTextContent('3h 25m'));
    expect(calls.find((call) => call.method === 'PUT' && call.url.includes('/screen-time/2025-01-02'))?.body).toEqual({ minutes: 205 });
  });
});
