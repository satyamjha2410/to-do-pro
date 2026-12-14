import { describe, expect, it } from 'vitest';
import { localDate, shiftDate } from './date';

describe('local date helpers', () => {
  it('formats dates from local calendar fields rather than UTC', () => {
    const date = new Date(2025, 0, 2, 0, 30);
    expect(localDate(date)).toBe('2025-01-02');
  });

  it('moves across month and year boundaries', () => {
    expect(shiftDate('2025-01-01', -1)).toBe('2024-12-31');
    expect(shiftDate('2024-02-28', 1)).toBe('2024-02-29');
  });
});
