import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { api } from './api';
import { ChallengeBanner } from './ChallengeBanner';
import { DayPage } from './pages/DayPage';
import { NotesPage } from './pages/NotesPage';
import { SettingsPage } from './pages/SettingsPage';
import { TrendsPage } from './pages/TrendsPage';
import { localDate } from './date';
import { publishThemePreference, resolveTheme, ThemePreference } from './theme';

export function App() {
  const [theme, setTheme] = useState<ThemePreference>('system');
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    let preference: ThemePreference = 'system';
    const onThemeChange = (event: Event) => { preference = (event as CustomEvent<ThemePreference>).detail; setTheme(preference); };
    const onSystemChange = () => { if (preference === 'system') publishThemePreference('system'); };
    window.addEventListener('themechange', onThemeChange);
    media.addEventListener('change', onSystemChange);
    void api.settings().then((settings) => publishThemePreference(settings.theme)).catch(() => publishThemePreference('system'));
    return () => { window.removeEventListener('themechange', onThemeChange); media.removeEventListener('change', onSystemChange); };
  }, []);
  const toggleTheme = async () => {
    const next = resolveTheme(theme, window.matchMedia('(prefers-color-scheme: dark)').matches) === 'dark' ? 'light' : 'dark';
    try { publishThemePreference(next); setTheme(next); await api.saveSettings({ theme: next }); } catch { publishThemePreference(theme); }
  };
  return <>
    <header className="topbar">
      <NavLink className="brand" to={`/day/${localDate()}`}>to-do-pro</NavLink>
      <nav aria-label="Main navigation">
        <NavLink to={`/day/${localDate()}`}>Today</NavLink>
        <NavLink to="/trends">Trends</NavLink>
        <NavLink to="/notes">Notes</NavLink>
        <NavLink to="/settings">Settings</NavLink>
      </nav>
      <button type="button" className="theme-toggle" onClick={() => void toggleTheme()} aria-label="Toggle light and dark mode">{resolveTheme(theme, window.matchMedia('(prefers-color-scheme: dark)').matches) === 'dark' ? 'Light mode' : 'Dark mode'}</button>
    </header>
    <ChallengeBanner />
    <Routes>
      <Route path="/" element={<Navigate replace to={`/day/${localDate()}`} />} />
      <Route path="/day/:date" element={<DayPage />} />
      <Route path="/trends" element={<TrendsPage />} />
      <Route path="/notes" element={<NotesPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="*" element={<Navigate replace to={`/day/${localDate()}`} />} />
    </Routes>
  </>;
}
