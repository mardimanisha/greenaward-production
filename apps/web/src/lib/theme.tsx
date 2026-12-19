'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { readStorage, writeStorage } from './storage';

export type ThemeChoice = 'light' | 'dark' | 'system';
const KEY = 'gaf-theme';
/** Light unless the person picked Dark or System. */
export const DEFAULT_THEME: ThemeChoice = 'light';

const ThemeContext = createContext<{ theme: ThemeChoice; setTheme: (t: ThemeChoice) => void }>({ theme: DEFAULT_THEME, setTheme: () => {} });

/**
 * Runs before React to set the saved theme without a flash. Rendered inline in <head>.
 * The page is built with data-theme="light"; a saved Dark switches it, a saved System hands it to the device setting.
 */
export const themeInitScript = `try{var t=localStorage.getItem('${KEY}'),r=document.documentElement;if(t==='dark')r.setAttribute('data-theme','dark');else if(t==='system')r.removeAttribute('data-theme')}catch(e){}`;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>(DEFAULT_THEME);
  // Read the saved choice after mount so the server-built HTML and first client render match.
  useEffect(() => {
    const t = readStorage(KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (t === 'light' || t === 'dark' || t === 'system') setThemeState(t);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
  }, [theme]);
  const setTheme = (t: ThemeChoice) => { setThemeState(t); writeStorage(KEY, t); };
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
