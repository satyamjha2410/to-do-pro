export type DebouncedSaver = { schedule(value: string): void; flush(): Promise<void>; cancel(): void };

/** Debounces writes while allowing the latest pending value to be persisted immediately. */
export function createDebouncedSaver(save: (value: string) => Promise<void>, delay = 500): DebouncedSaver {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: string | undefined;
  const flush = async () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    if (pending === undefined) return;
    const value = pending;
    pending = undefined;
    await save(value);
  };
  return {
    schedule(value) {
      pending = value;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void flush(); }, delay);
    },
    flush,
    cancel() { if (timer) clearTimeout(timer); timer = undefined; pending = undefined; },
  };
}
