import { useEffect, useRef, useState } from 'react';
import { onStaffHost, onPartnersHost } from './site.js';

// Pages a pull can refresh: dashboards and lists. Forms (add a room or tenant, list a hostel, sign up) and chat threads are left out,
// so nothing typed is lost.
const OK = /^\/(landlord(\/(tenants|rooms|account|plan|help))?|rooms|saved|rent|account|help|hostel|hostels\/student|hostels\/find|staff|partners)(\/|$)/;
const NO = /^\/(landlord\/rooms\/(new|[^/]+\/edit)|landlord\/tenants\/new|landlord\/join|landlord\/verify|hostels\/list)(\/|$)/;
export const canPull = (path) => onStaffHost || onPartnersHost || (OK.test(path) && !NO.test(path)); // every page on the staff and partners addresses

const PULL_MAX = 110; // how far the icon can come down (px)
const PULL_GO = 70; // let go past this to refresh
export const DOTS = [...Array(8)].map((_, i) => [20 + 15 * Math.sin((i * Math.PI) / 4), 20 - 15 * Math.cos((i * Math.PI) / 4)]); // round the badge, from the top
// a pop-up is open: pulling scrolls it instead
const POPUP = '[aria-modal="true"], .sheet-bg, .shr-bg, .lg-bg, .dlg-bg, .hs-modal-bg, .hs-rscrim, .nscrim, .wsm-bg, .rg-bg, .hs-dd-bg, .hs-na-bg';

// is every scrolling box under the finger already at its top?
function atTop(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight && n.scrollTop > 0) return false;
  }
  return (document.scrollingElement?.scrollTop || 0) <= 0;
}

// Pull down at the top of a page to refresh it (touch screens). Returns a number that goes up on each refresh,
// to use as the page's key so it opens again and fetches fresh data, and the AGENTX refresh icon to draw.
export function usePullRefresh(path) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const [n, setN] = useState(0);
  const st = useRef(null);
  const pullAt = useRef(0); // the pull now, for the touch handlers
  const live = useRef({ path, busy });
  live.current = { path, busy };

  useEffect(() => {
    const start = (e) => {
      st.current = null;
      if (live.current.busy || e.touches.length !== 1 || !canPull(live.current.path) || document.querySelector(POPUP)) return;
      const t = e.target;
      if (t.closest?.('.leaflet-container, input, textarea, select, [contenteditable="true"], .no-ptr') || !atTop(t)) return;
      st.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, on: false };
    };
    const move = (e) => {
      const s = st.current;
      if (!s) return;
      const dx = e.touches[0].clientX - s.x,
        dy = e.touches[0].clientY - s.y;
      // a sideways swipe or a push up is not a pull
      if (!s.on && (dy < 0 || Math.abs(dx) > Math.abs(dy))) return void (st.current = null);
      if (!s.on && dy < 8) return;
      s.on = true;
      if (e.cancelable) e.preventDefault();
      pullAt.current = Math.min(PULL_MAX, (dy - 8) * 0.5);
      setPull(pullAt.current);
    };
    const end = () => {
      const s = st.current;
      st.current = null;
      if (!s?.on) return;
      const go = pullAt.current >= PULL_GO;
      pullAt.current = 0;
      if (!go) return setPull(0);
      // refresh: the icon holds and spins, the page opens again, then the icon goes back up
      setPull(PULL_GO);
      setBusy(true);
      try {
        navigator.vibrate?.(15);
      } catch {
        // no vibration here
      }
      setTimeout(() => {
        window.__agxPulled = Date.now(); // the page's entry sound stays quiet
        setN((x) => x + 1);
      }, 250);
      setTimeout(() => (setBusy(false), setPull(0)), 1600); // long enough to see the dots go round
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('touchend', end);
    document.addEventListener('touchcancel', end);
    return () => {
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
    };
  }, []);

  const ready = pull >= PULL_GO;
  const ui =
    pull > 0 || busy ? (
      <div
        className={'ptr' + (busy ? ' busy' : '') + (ready ? ' ready' : '') + (st.current?.on ? ' drag' : '')}
        style={{ '--p': Math.min(1, pull / PULL_GO), translate: '-50% ' + pull + 'px' }}
        role="status"
        aria-label={busy ? 'Refreshing' : ready ? 'Let go to refresh' : 'Pull to refresh'}
      >
        {/* eight teal dots light up one by one as you pull, then glow in turn while refreshing; the AGENTX X sits in the middle */}
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <g className="ptr-dots">
            {DOTS.map(([x, y], i) => (
              <circle key={i} className="ptr-dot" cx={x} cy={y} r="2.6" style={{ '--i': i }} />
            ))}
          </g>
          <path className="ptr-x" d="M16 15l8 10M24 15l-8 10" />
        </svg>
      </div>
    ) : null;
  return [n, ui];
}
