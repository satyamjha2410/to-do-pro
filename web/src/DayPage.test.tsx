// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';

function response(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
}

describe('Day view', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/day/2025-01-02');
    vi.stubGlobal('fetch', vi.fn((input: string) => {
      if (input.includes('/weight')) return response([]);
      if (input.includes('/tasks')) return response([]);
      if (input.includes('/meals')) return response([]);
      if (input.includes('/medicines/day')) return response([]);
      if (input.includes('/study/subjects')) return response([]);
      if (input.includes('/study/logs')) return response([]);
      if (input.includes('/settings')) return response({ calorie_goal: 2000, weight_unit: 'kg', theme: 'system' });
      if (input.includes('/day-notes')) return response({ date: '2025-01-02', body: '' });
      return response({});
    }));
  });

  it('renders all six panels for the selected date', async () => {
    render(<BrowserRouter><App /></BrowserRouter>);
    for (const panel of ['Plan', 'Weight', 'Calories', 'Medicine', 'Study', 'Day Notes']) {
      expect(await screen.findByRole('region', { name: panel })).toBeInTheDocument();
    }
    expect(screen.getByDisplayValue('2025-01-02')).toBeInTheDocument();
  });
});
