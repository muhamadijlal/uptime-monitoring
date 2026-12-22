import { useEffect, useState } from 'react';

const STORAGE_KEY = 'travoypark-monitor-theme';

function readStoredTheme() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark'; // Storage can be blocked by the browser; the choice is then just not remembered.
  }
}

export function useTheme() {
  const [theme, setTheme] = useState(readStoredTheme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Same as above: nothing to do.
    }
  }, [theme]);
  const toggleTheme = () => setTheme((current) => (current === 'dark' ? 'light' : 'dark'));
  return { theme, toggleTheme };
}
