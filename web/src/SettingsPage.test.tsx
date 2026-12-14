// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';

function response(body: unknown, status = 200) { return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })); }

function renderSettings(fetchMock: ReturnType<typeof vi.fn>) {
  window.history.pushState({}, '', '/settings');
  vi.stubGlobal('fetch', fetchMock);
  render(<BrowserRouter><App /></BrowserRouter>);
}

function fileWithText(text: string) {
  const file = new File([text], 'backup.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: vi.fn().mockResolvedValue(text) });
  return file;
}

describe('Settings backup controls', () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:export') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  });

  it('downloads an export from the backup endpoint', async () => {
    const fetchMock = vi.fn((input: string) => input.includes('/backup/export') ? response({ version: 1 }) : response(input.includes('/medicines') ? [] : { calorie_goal: 2000, weight_unit: 'kg', theme: 'system' }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderSettings(fetchMock);
    fireEvent.click(await screen.findByRole('button', { name: 'Export data' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/backup/export'));
    expect(click).toHaveBeenCalled();
  });

  it('does not post when import is cancelled', async () => {
    const fetchMock = vi.fn((input: string, _init?: RequestInit) => response(input.includes('/medicines') ? [] : { calorie_goal: 2000, weight_unit: 'kg', theme: 'system' }));
    window.confirm = vi.fn(() => false);
    renderSettings(fetchMock);
    fireEvent.change(await screen.findByLabelText('Import data'), { target: { files: [fileWithText('{"version":1}')] } });
    await waitFor(() => expect(window.confirm).toHaveBeenCalled());
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'POST')).toBe(false);
  });

  it('posts a confirmed import and shows a server validation error inline', async () => {
    const fetchMock = vi.fn((input: string, init?: RequestInit) => {
      if (input.includes('/backup/import')) return response({ error: 'invalid backup schema' }, 400);
      return response(input.includes('/medicines') ? [] : { calorie_goal: 2000, weight_unit: 'kg', theme: 'system' });
    });
    window.confirm = vi.fn(() => true);
    renderSettings(fetchMock);
    fireEvent.change(await screen.findByLabelText('Import data'), { target: { files: [fileWithText('{"version":1}')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('invalid backup schema Nothing was imported.');
    expect(fetchMock).toHaveBeenCalledWith('/api/backup/import', expect.objectContaining({ method: 'POST' }));
  });
});
