// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChallengeBanner } from './ChallengeBanner';
import { challengeDay, quoteFor } from './challenge';

describe('140-day challenge', () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('treats 17 Dec 2026 as day 1 and counts onward, across month and year ends', () => {
    expect(challengeDay('2026-12-17')).toBe(1);
    expect(challengeDay('2026-12-18')).toBe(2);
    expect(challengeDay('2027-01-01')).toBe(16);
    expect(challengeDay('2027-05-05')).toBe(140);
    expect(challengeDay('2027-05-06')).toBe(141);
    expect(challengeDay('2026-12-16')).toBe(0);
  });

  it('gives the same quote for a date and a different one the next day', () => {
    expect(quoteFor('2026-12-17')).toBe(quoteFor('2026-12-17'));
    expect(quoteFor('2026-12-17')).not.toBe(quoteFor('2026-12-18'));
    expect(quoteFor('2020-01-01')).toBeTruthy();
  });

  it('uses "140-day challenge" as the heading', () => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-20T09:00:00')); render(<MemoryRouter><ChallengeBanner /></MemoryRouter>); expect(screen.getByText('140-day challenge')).toBeInTheDocument(); expect(screen.getByText('Challenge day 4 of 140')).toBeInTheDocument(); });

  it('follows the date being viewed on a Day page, falling back to today elsewhere', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-16T09:00:00'));
    render(<MemoryRouter initialEntries={['/day/2026-12-17']}><ChallengeBanner /></MemoryRouter>);
    expect(screen.getByText('Challenge day 1 of 140')).toBeInTheDocument(); cleanup();
    render(<MemoryRouter initialEntries={['/day/2026-12-19']}><ChallengeBanner /></MemoryRouter>);
    expect(screen.getByText('Challenge day 3 of 140')).toBeInTheDocument(); cleanup();
    render(<MemoryRouter initialEntries={['/trends']}><ChallengeBanner /></MemoryRouter>);
    expect(screen.getByText('140-day challenge')).toBeInTheDocument(); expect(screen.queryByText(/Challenge day/)).toBeNull(); cleanup();
    render(<MemoryRouter initialEntries={['/day/not-a-date']}><ChallengeBanner /></MemoryRouter>);
    expect(screen.getByText('140-day challenge')).toBeInTheDocument(); expect(screen.queryByText(/undefined/)).toBeNull();
  });

  const at = (iso: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${iso}T09:00:00`)); render(<MemoryRouter><ChallengeBanner /></MemoryRouter>); };

  it('shows only the title before the start, Day N of 140 during, and a finish message after', () => {
    at('2026-12-16'); expect(screen.getByText('140-day challenge')).toBeInTheDocument(); cleanup();
    at('2026-12-17'); expect(screen.getByText('Challenge day 1 of 140')).toBeInTheDocument(); expect(screen.getByText('139 days to go')).toBeInTheDocument(); cleanup();
    at('2027-05-05'); expect(screen.getByText('Challenge day 140 of 140')).toBeInTheDocument(); expect(screen.getByText('Final day. Finish strong!')).toBeInTheDocument(); cleanup();
    at('2027-05-06'); expect(screen.getByText('Complete 🎉')).toBeInTheDocument();
  });
});
