import { createContext, useContext, useEffect, useState } from 'react';

const KEY = 'agx-theme';
const Ctx = createContext(null);

// saved choice on this device: 'auto' (follows the phone), 'light' or 'dark'
const readPref = () => {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
};

const sysQuery = () => window.matchMedia?.('(prefers-color-scheme: dark)');

// Keeps the light/dark choice and puts data-theme on <html> so dark.css applies
export function ThemeProvider({ children }) {
  const [pref, setPrefState] = useState(readPref);
  const [sysDark, setSysDark] = useState(() => !!sysQuery()?.matches);
  const dark = pref === 'auto' ? sysDark : pref === 'dark';

  // follow the phone when it switches between light and dark
  useEffect(() => {
    const mq = sysQuery();
    if (!mq) return;
    const on = (e) => setSysDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // apply the theme to the page
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);

  const setPref = (v) => {
    try {
      if (v === 'auto') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, v);
    } catch {}
    setPrefState(v);
  };

  return <Ctx.Provider value={{ pref, dark, setPref }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);

export const THEME_NAMES = { auto: 'Automatic', light: 'Light', dark: 'Dark' };
