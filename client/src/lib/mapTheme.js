import { useState } from 'react';
import { useTheme } from './theme.jsx';

const KEY = 'agx-map-theme';

// The maps' own light or dark look: follows the app's theme until the sun/moon button on a map is tapped.
// Kept on this device for both maps; picking the app's own look again goes back to following the app.
export function useMapDark() {
  const { dark } = useTheme();
  const [pick, setPick] = useState(() => {
    try {
      return localStorage.getItem(KEY) || '';
    } catch {
      return '';
    }
  });
  const mapDark = pick ? pick === 'dark' : dark;
  const toggle = () => {
    const v = mapDark ? 'light' : 'dark';
    const same = v === (dark ? 'dark' : 'light');
    try {
      if (same) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, v);
    } catch {}
    setPick(same ? '' : v);
  };
  return [mapDark, toggle];
}
