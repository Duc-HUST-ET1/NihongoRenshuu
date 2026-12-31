import { useEffect, useState } from 'react';
import { isDark, readTheme, THEME_KEY, themeColors, type Theme } from './theme';

export type ThemeSetting = { choice: Theme; choose: (theme: Theme) => void };

export function useTheme(): ThemeSetting {
  const [choice, setChoice] = useState(() => readTheme(localStorage));

  useEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = isDark(choice, system.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', themeColors[dark ? 'dark' : 'light']);
    };
    const follow = (event: StorageEvent) => { if (event.key === THEME_KEY || event.key === null) setChoice(readTheme(localStorage)); };
    apply();
    system.addEventListener('change', apply);
    window.addEventListener('storage', follow);
    return () => { system.removeEventListener('change', apply); window.removeEventListener('storage', follow); };
  }, [choice]);

  const choose = (theme: Theme) => {
    setChoice(theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* It still applies until the page closes. */ }
  };
  return { choice, choose };
}
