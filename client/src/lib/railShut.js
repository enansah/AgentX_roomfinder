import { useState } from 'react';

// the PC side menu can be folded to icons; each site remembers it on this device under its own key
export function useRailShut(key) {
  const [shut, setShut] = useState(() => {
    try {
      return localStorage.getItem(key) === 'shut';
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setShut(!shut);
    try {
      localStorage.setItem(key, shut ? 'open' : 'shut');
    } catch {}
  };
  return [shut, toggle];
}
