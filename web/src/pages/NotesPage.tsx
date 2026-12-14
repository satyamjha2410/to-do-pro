import { FormEvent, useEffect, useState } from 'react';
import { api, GeneralNote } from '../api';

const emptyDraft = { title: '', body: '' };

function formatUpdated(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString();
}

export function NotesPage() {
  const [notes, setNotes] = useState<GeneralNote[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<GeneralNote | undefined>();
  const [draft, setDraft] = useState(emptyDraft);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api.notes(query).then((next) => { if (!cancelled) setNotes(next); })
      .catch((reason: unknown) => !cancelled && setError(reason instanceof Error ? reason.message : 'Unable to load notes.'));
    return () => { cancelled = true; };
  }, [query]);

  function select(note: GeneralNote) {
    setSelected(note); setDraft({ title: note.title, body: note.body }); setStatus(''); setError('');
  }

  function newNote() {
    setSelected(undefined); setDraft(emptyDraft); setStatus(''); setError('');
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft.title.trim()) { setError('A title is required.'); return; }
    setError(''); setStatus('Saving…');
    try {
      const saved = selected
        ? await api.updateNote(selected.id, { title: draft.title, body: draft.body })
        : await api.createNote(draft.title, draft.body);
      setSelected(saved); setDraft({ title: saved.title, body: saved.body }); setStatus('Saved');
      setNotes((current) => [saved, ...current.filter((note) => note.id !== saved.id)]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save note.'); setStatus(''); }
  }

  async function remove() {
    if (!selected || !window.confirm(`Delete “${selected.title}”?`)) return;
    setError('');
    try {
      await api.deleteNote(selected.id);
      setNotes((current) => current.filter((note) => note.id !== selected.id));
      newNote();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to delete note.'); }
  }

  return <main className="page notes-page">
    <h1>General Notes</h1>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="notes-layout">
      <section className="panel" aria-label="Notes list">
        <div className="notes-controls"><label>Search notes <input value={query} onChange={(event) => setQuery(event.target.value)} /></label><button type="button" onClick={newNote}>New note</button></div>
        {notes.length ? <ul className="notes-list">{notes.map((note) => <li key={note.id}><button type="button" className={selected?.id === note.id ? 'selected-note' : ''} onClick={() => select(note)}><strong>{note.title}</strong><span>{note.body || 'No text yet'}</span><small>Updated {formatUpdated(note.updated_at)}</small></button></li>)}</ul> : <p className="muted">No notes found. Create one to keep thoughts outside a single day.</p>}
      </section>
      <section className="panel" aria-label="Note editor">
        <h2>{selected ? 'Edit note' : 'New note'}</h2>
        <form className="stack-form" onSubmit={(event) => void save(event)}>
          <label>Title <input aria-label="Note title" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
          <label>Body <textarea aria-label="Note body" value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} /></label>
          <div className="inline-form"><button type="submit">Save note</button>{selected && <button type="button" onClick={() => void remove()}>Delete note</button>}<span className="saved-status" aria-live="polite">{status}</span></div>
        </form>
      </section>
    </div>
  </main>;
}
