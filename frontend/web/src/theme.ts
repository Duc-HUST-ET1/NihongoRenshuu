// Light or dark, chosen per device. index.html reads the same key before the first paint, so the
// page never flashes in the wrong colours; keep the two in step.
export const THEME_KEY = 'kotoba-theme';
// The browser's own bar takes the colour of the top bar.
export const themeColors = { light: '#ffffff', dark: '#1e1b2b' };

export type Theme = 'light' | 'dark' | 'system';

export function readTheme(storage: Pick<Storage, 'getItem'>): Theme {
  try {
    const stored = storage.getItem(THEME_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

export const isDark = (theme: Theme, systemDark: boolean): boolean => theme === 'dark' || (theme === 'system' && systemDark);
