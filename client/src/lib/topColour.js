import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

// Edge to edge: the phone's own top bar (status bar in the installed app, the browser's bar on Android and iPhone)
// takes the colour at the top of the page, so a teal header runs up under the clock and a white or dark page stays plain.

// the colour behind a point: the first element up the tree with a solid colour (or a gradient's first colour)
function colourAt(x, y) {
  let el = document.elementFromPoint(x, y);
  while (el && el !== document.documentElement) {
    const cs = getComputedStyle(el);
    const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (m) {
      const [r, g, b, a = '1'] = m[1].split(/[ ,/]+/);
      if (Number(a) >= 0.9) return `rgb(${r}, ${g}, ${b})`;
    }
    const grad = /gradient/.test(cs.backgroundImage) && cs.backgroundImage.match(/rgba?\([^)]+\)/);
    if (grad) return grad[0];
    el = el.parentElement;
  }
  return getComputedStyle(document.documentElement).backgroundColor || '#ffffff';
}

let last = '';
function paint() {
  if (document.visibilityState !== 'visible') return;
  const c = colourAt(window.innerWidth / 2, 2);
  if (c === last) return;
  last = c;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', c));
}

// once, inside the router: on every page change, light/dark switch, and now and then for pop-ups and headers that change
export function useTopColour() {
  const { pathname } = useLocation();
  useEffect(() => {
    const ts = [60, 400, 1200].map((ms) => setTimeout(paint, ms)); // after the page and its pieces have drawn
    return () => ts.forEach(clearTimeout);
  }, [pathname]);
  useEffect(() => {
    const mo = new MutationObserver(() => setTimeout(paint, 30));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const t = setInterval(paint, 1500);
    document.addEventListener('visibilitychange', paint);
    return () => {
      mo.disconnect();
      clearInterval(t);
      document.removeEventListener('visibilitychange', paint);
    };
  }, []);
}
