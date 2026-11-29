import { useSyncExternalStore } from 'react';

export type ThemePref = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';
const KEY = 'dawadar-theme';

export const resolveTheme = (pref: ThemePref, systemDark: boolean): Theme => (pref === 'system' ? (systemDark ? 'dark' : 'light') : pref);

export function loadThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    // Light is the default (founder, 29 Nov); dark only when chosen.
    return v === 'dark' ? 'dark' : 'light';
  } catch { return 'light'; }
}
export function saveThemePref(p: ThemePref) {
  try { localStorage.setItem(KEY, p); } catch { /* private mode: the choice lasts this visit only */ }
}

// ---------- browser wiring ----------
const listeners = new Set<() => void>();
let pref: ThemePref = typeof window === 'undefined' ? 'light' : loadThemePref();
const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);
export const currentTheme = (): Theme => resolveTheme(pref, media()?.matches ?? false);

/** Puts the theme on <html> so the CSS tokens switch. */
export function applyTheme() {
  if (typeof document === 'undefined') return;
  const t = currentTheme();
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#121411' : '#0B6E4F');
  listeners.forEach((l) => l());
}
export function toggleTheme() {
  pref = currentTheme() === 'dark' ? 'light' : 'dark';
  saveThemePref(pref);
  applyTheme();
}
media()?.addEventListener?.('change', () => { if (pref === 'system') applyTheme(); });
export const useTheme = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, currentTheme, currentTheme);
