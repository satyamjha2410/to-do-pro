import { useEffect, useRef, useState } from 'react';
import { createDebouncedSaver } from './autosave';

export function useNotesAutosave(body: string, enabled: boolean, save: (body: string) => Promise<void>) {
  const saveRef = useRef(save);
  saveRef.current = save;
  const [status, setStatus] = useState<'Saved' | 'Saving…'>('Saved');
  const saver = useRef(createDebouncedSaver(async (value) => {
    setStatus('Saving…');
    await saveRef.current(value);
    setStatus('Saved');
  }));

  useEffect(() => {
    if (!enabled) return;
    saver.current.schedule(body);
  }, [body, enabled]);

  useEffect(() => {
    const flush = () => { void saver.current.flush(); };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      void saver.current.flush();
    };
  }, []);
  return { status, flush: () => saver.current.flush() };
}
