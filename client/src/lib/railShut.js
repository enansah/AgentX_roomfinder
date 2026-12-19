import { useEffect, useState } from 'react';

const TABLET = '(min-width: 768px) and (max-width: 1099px)';

// the PC side menu can be folded to icons; each site remembers it on this device under its own key.
// On tablets (768-1099px) the menu is always icons, so the same button opens it over the page for a moment (peek);
// the peek closes when the window crosses into another size, so the button never gets stuck
export function useRailShut(key) {
  const [shut, setShut] = useState(() => {
    try {
      return localStorage.getItem(key) === 'shut';
    } catch {
      return false;
    }
  });
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(TABLET);
    const ch = () => setPeek(false);
    mq.addEventListener('change', ch);
    return () => mq.removeEventListener('change', ch);
  }, []);
  const toggle = () => {
    if (window.matchMedia(TABLET).matches) return setPeek((p) => !p);
    setPeek(false);
    setShut(!shut);
    try {
      localStorage.setItem(key, shut ? 'open' : 'shut');
    } catch {}
  };
  return [shut, toggle, peek, setPeek];
}
