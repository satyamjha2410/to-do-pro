// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';

function response(body: unknown, status = 200) { return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })); }

describe('General Notes page', () => {
  beforeEach(() => { window.history.pushState({}, '', '/notes'); window.confirm = vi.fn(() => true); });

  it('lists, searches, creates, and deletes notes', async () => {
    const fetchMock = vi.fn((input: string, init?: RequestInit) => {
      if (input.includes('/settings')) return response({ calorie_goal: 2000, weight_unit: 'kg', theme: 'system' });
      if (input.includes('/notes?q=work')) return response([{ id: 1, title: 'Work plan', body: 'Plan sprint', updated_at: '2025-01-01T10:00:00.000Z' }]);
      if (input.includes('/notes?q=')) return response([{ id: 1, title: 'First note', body: 'Remember this', updated_at: '2025-01-01T10:00:00.000Z' }]);
      if (input.includes('/notes') && init?.method === 'POST') return response({ id: 2, title: 'New thought', body: 'Fresh idea', updated_at: '2025-01-02T10:00:00.000Z' }, 201);
      if (input.includes('/notes/2') && init?.method === 'DELETE') return response({}, 204);
      return response({});
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<BrowserRouter><App /></BrowserRouter>);
    expect(await screen.findByText('First note')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: 'work' } });
    expect(await screen.findByText('Work plan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New note' }));
    fireEvent.change(screen.getByLabelText('Note title'), { target: { value: 'New thought' } });
    fireEvent.change(screen.getByLabelText('Note body'), { target: { value: 'Fresh idea' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Delete note' })).not.toBeInTheDocument());
    expect(window.confirm).toHaveBeenCalled();
  });
});
