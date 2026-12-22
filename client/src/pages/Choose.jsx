import { useLayoutEffect, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';
import { DOTS } from '../lib/pullRefresh.jsx';

// a fresh open shows the logo in the middle with the loading dots under it for about 3 seconds first (once per visit)
const SEEN = 'agx-wc-seen';
const freshOpen = () => {
  try {
    if (sessionStorage.getItem(SEEN)) return false;
    sessionStorage.setItem(SEEN, '1');
    return !window.agxBooted; // the installed app's opening screen just showed: no second wait, the logo goes straight up
  } catch {
    return false;
  }
};

// First visit: "What are you looking for?" Homes or Hostels. The logo starts big in the middle and flies to the top.
export default function Choose({ onPick }) {
  const host = useRef(null);
  const logo = useRef(null);
  const [hold] = useState(freshOpen);

  // measure how far the logo is from the middle of the screen, then let it fly back to its place
  useLayoutEffect(() => {
    const el = logo.current;
    if (el.classList.contains('go')) return; // measured once (React runs this twice while developing)
    const h = host.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const fs = parseFloat(getComputedStyle(el).fontSize) || 26;
    el.style.setProperty('--lx', (h.left + h.width / 2 - (r.left + r.width / 2)).toFixed(1) + 'px');
    el.style.setProperty('--ly', (h.top + h.height / 2 - (r.top + r.height / 2)).toFixed(1) + 'px');
    el.style.setProperty('--ls', ((window.innerWidth >= 768 ? 66 : 47) / fs).toFixed(3));
    el.classList.add('go');
  }, []);

  return (
    <div className={'wchoose' + (hold ? ' hold' : '')} ref={host}>
      <div className="wc-dots" />
      {hold && (
        <svg className="wc-wait" viewBox="0 0 40 40" aria-hidden="true">
          <g className="pg-dots">
            {DOTS.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r="2.6" style={{ '--i': i }} />
            ))}
          </g>
          <path className="pg-x" d="M16 15l8 10M24 15l-8 10" />
        </svg>
      )}
      <div className="wc-in">
        <span className="wc-logo" ref={logo}>
          <Logo />
        </span>
        {/* what AGENTX is, for people who come from a search */}
        <p className="wc-what">Rooms and hostels in Ghana, straight from the owners. No agents.</p>
        <div className="wc-head">
          <h1>What are you looking for?</h1>
          <p>Pick one to start. You can switch any time.</p>
        </div>
        <div className="wc-grid">
          <button className="wc-card" onClick={() => onPick('homes')}>
            <span className="wc-ic">
              <Icon name="home" size={28} />
            </span>
            <span className="wc-t">
              <small>AGENTX</small>
              <b>HOMES</b>
              <span>Rooms and houses to rent, and rent collection for landlords</span>
            </span>
            <Icon name="next" className="wc-go" />
          </button>
          <button className="wc-card hs" onClick={() => onPick('hostels')}>
            <span className="wc-ic">
              <Icon name="school" size={28} />
            </span>
            <span className="wc-t">
              <small>AGENTX</small>
              <b>HOSTELS</b>
              <span>Student hostels near your campus</span>
            </span>
            <Icon name="next" className="wc-go" />
          </button>
        </div>
        <small className="wc-foot">One account works for both.</small>
      </div>
    </div>
  );
}
