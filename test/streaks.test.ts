import { describe, expect, it } from 'vitest';
import { calculateStreak, medicineCompletion, taskCompletion } from '../server/streaks.js';

describe('streaks', () => {
  it('calculates current and best task streaks', () => {
    const days = taskCompletion([{ date: '2026-01-01', total: 1, done: 1 }, { date: '2026-01-02', total: 2, done: 1 }, { date: '2026-01-03', total: 1, done: 1 }]);
    expect(calculateStreak(days, '2026-01-03')).toMatchObject({ current: 1, best: 1, days });
  });
  it('breaks runs on missing days and keeps the current streak while today is in progress', () => {
    const days = { '2026-01-01': true, '2026-01-02': true, '2026-01-04': true, '2026-01-05': true, '2026-01-06': false };
    expect(calculateStreak(days, '2026-01-06')).toMatchObject({ current: 2, best: 2 });
    expect(calculateStreak(days, '2026-01-07')).toMatchObject({ current: 0, best: 2 });
  });
  it('does not count medicine-free days', () => {
    expect(medicineCompletion([{ date: '2026-01-01', active: 0, taken: 0 }, { date: '2026-01-02', active: 1, taken: 1 }])).toEqual({ '2026-01-02': true });
  });
});
