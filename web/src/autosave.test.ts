import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDebouncedSaver } from './autosave';

describe('notes autosave', () => {
  afterEach(() => vi.useRealTimers());

  it('writes only the latest value after the debounce delay', async () => {
    vi.useFakeTimers();
    const save = vi.fn().mockResolvedValue(undefined);
    const saver = createDebouncedSaver(save);
    saver.schedule('first');
    saver.schedule('latest');
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('latest');
  });

  it('flushes a pending note without waiting for the timer', async () => {
    vi.useFakeTimers();
    const save = vi.fn().mockResolvedValue(undefined);
    const saver = createDebouncedSaver(save);
    saver.schedule('save on blur');
    await saver.flush();
    expect(save).toHaveBeenCalledWith('save on blur');
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
