import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, ReactNode } from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'app-theme';
const DEFAULT_MODE: ThemeMode = 'system';

function resolveEffective(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Always sets exactly one of `.dark` / `.light` on <html>. The `.light` class is
 * what makes the `@media (prefers-color-scheme: dark)` blocks in the CSS back
 * off (`:root:not(.light)`), and `color-scheme` keeps native controls, scrollbars
 * and the canvas in step with the chosen theme instead of the OS.
 */
export function applyTheme(effective: 'light' | 'dark') {
  const root = document.documentElement;
  root.classList.toggle('dark', effective === 'dark');
  root.classList.toggle('light', effective === 'light');
  root.style.colorScheme = effective;
}

interface ThemeContextType {
  mode: ThemeMode;
  effective: 'light' | 'dark';
  /** Persists the choice. */
  setMode: (mode: ThemeMode) => void;
  /** Live-previews a mode without saving it; pass null to drop the preview. */
  previewMode: (mode: ThemeMode | null) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  mode: DEFAULT_MODE,
  effective: 'light',
  setMode: () => {},
  previewMode: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'system' || stored === 'light' || stored === 'dark') return stored;
    } catch { /* ignore */ }
    return DEFAULT_MODE;
  });
  const [preview, setPreview] = useState<ThemeMode | null>(null);
  const active = preview ?? mode;
  const [effective, setEffective] = useState<'light' | 'dark'>(() => resolveEffective(active));

  useLayoutEffect(() => {
    const next = resolveEffective(active);
    setEffective(next);
    applyTheme(next);
  }, [active]);

  useEffect(() => {
    if (active !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      const next = mq.matches ? 'dark' : 'light';
      setEffective(next);
      applyTheme(next);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [active]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore */ }
  }, []);

  const previewMode = useCallback((next: ThemeMode | null) => setPreview(next), []);

  const value = useMemo(() => ({ mode, effective, setMode, previewMode }), [mode, effective, setMode, previewMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
