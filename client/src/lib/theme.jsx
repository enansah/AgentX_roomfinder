import { createContext, useContext, useEffect, useState } from 'react';

const KEY = 'agx-theme';
const TEXT = 'agx-text';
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

  // text size on this device: normal, or large (bigger text and buttons)
  const [textLg, setTextLgState] = useState(() => {
    try {
      return localStorage.getItem(TEXT) === 'large';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.dataset.text = textLg ? 'large' : 'normal';
  }, [textLg]);
  const setTextLg = (on) => {
    try {
      if (on) localStorage.setItem(TEXT, 'large');
      else localStorage.removeItem(TEXT);
    } catch {}
    setTextLgState(!!on);
  };

  const setPref = (v) => {
    try {
      if (v === 'auto') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, v);
    } catch {}
    setPrefState(v);
  };

  return <Ctx.Provider value={{ pref, dark, setPref, textLg, setTextLg }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);

export const THEME_NAMES = { auto: 'Automatic', light: 'Light', dark: 'Dark' };
