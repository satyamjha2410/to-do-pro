import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import { api, Medicine, Settings } from '../api';
import { publishThemePreference } from '../theme';

const fallback: Settings = { calorie_goal: 2000, weight_unit: 'kg', theme: 'system' };

export function SettingsPage() {
  const [settings, setSettings] = useState<Settings>(fallback); const [medicines, setMedicines] = useState<Medicine[]>([]); const [name, setName] = useState(''); const [showArchived, setShowArchived] = useState(false); const [error, setError] = useState(''); const [status, setStatus] = useState('');
  const load = () => Promise.all([api.settings(), api.medicines()]).then(([nextSettings, nextMedicines]) => { setSettings(nextSettings); setMedicines(nextMedicines); publishThemePreference(nextSettings.theme); }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load settings.'));
  useEffect(() => { void load(); }, []);
  const save = async (changes: Partial<Settings>) => { setError(''); try { const next = await api.saveSettings(changes); setSettings(next); publishThemePreference(next.theme); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save settings.'); } };
  const medicineAction = async (operation: () => Promise<unknown>) => { setError(''); try { await operation(); await load(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save medicine.'); } };
  const exportBackup = async () => {
    setError(''); setStatus('');
    try {
      const blob = await api.exportData();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = `to-do-pro-export-${localDate()}.json`; link.click();
      URL.revokeObjectURL(url);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to export data.'); }
  };
  const importBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(''); setStatus('');
    let data: unknown;
    try { data = JSON.parse(await file.text()); } catch { setError('The selected file is not valid JSON. Nothing was imported.'); return; }
    if (!window.confirm('This replaces ALL current data. An automatic copy of the current database is saved first.')) return;
    try { await api.importData(data); await load(); setStatus('Data imported successfully.'); } catch (reason) { setError(`${reason instanceof Error ? reason.message : 'Unable to import data.'} Nothing was imported.`); }
  };
  const visible = medicines.filter((medicine) => showArchived || !medicine.archived);
  return <main className="page settings"><h1>Settings</h1>{error && <p role="alert" className="error">{error}</p>}{status && <p role="status" className="saved-status">{status}</p>}
    <section className="panel"><h2>Daily preferences</h2><label>Calorie goal <input type="number" min="0" value={settings.calorie_goal} onChange={(event) => setSettings({ ...settings, calorie_goal: Number(event.target.value) })} onBlur={() => void save({ calorie_goal: settings.calorie_goal })} /></label><label>Weight unit <select value={settings.weight_unit} onChange={(event) => void save({ weight_unit: event.target.value as Settings['weight_unit'] })}><option value="kg">kg</option><option value="lb">lb</option></select></label><label>Theme <select value={settings.theme} onChange={(event) => void save({ theme: event.target.value as Settings['theme'] })}><option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option></select></label></section>
    <section className="panel"><h2>Medicines</h2><form className="inline-form" onSubmit={(event: FormEvent) => { event.preventDefault(); if (name.trim()) { void medicineAction(() => api.createMedicine(name.trim())); setName(''); } }}><input aria-label="Medicine name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Medicine name" /><button>Add</button></form><label><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} /> Show archived</label><ul className="items">{visible.map((medicine) => <MedicineRow key={medicine.id} medicine={medicine} action={medicineAction} />)}</ul></section>
    <section className="panel"><h2>Backup</h2><p>Data is stored in <code>data/to-do-pro.db</code>. Automatic daily backups are kept in <code>data/backups/</code> (the newest 14 are retained).</p><button type="button" onClick={() => void exportBackup()}>Export data</button><label className="secondary">Import data <input type="file" accept="application/json,.json" onChange={(event) => void importBackup(event)} /></label></section>
  </main>;
}

function localDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function MedicineRow({ medicine, action }: { medicine: Medicine; action: (operation: () => Promise<unknown>) => Promise<void> }) {
  const [editing, setEditing] = useState(false); const [name, setName] = useState(medicine.name);
  return <li>{editing ? <form className="inline-form" onSubmit={(event) => { event.preventDefault(); if (name.trim()) { void action(() => api.updateMedicine(medicine.id, { name: name.trim() })); setEditing(false); } }}><input aria-label="Medicine name" value={name} onChange={(event) => setName(event.target.value)} /><button>Save</button></form> : <><span>{medicine.name}{medicine.archived ? ' (archived)' : ''}</span><button onClick={() => setEditing(true)}>Rename</button><button onClick={() => void action(() => api.updateMedicine(medicine.id, { archived: !Boolean(medicine.archived) }))}>{medicine.archived ? 'Restore' : 'Archive'}</button></>}</li>;
}
