import { useLayoutEffect, useRef } from 'react';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';
import Arcs from '../components/Arcs.jsx';

// First visit: "What are you looking for?" Homes or Hostels. The logo starts big in the middle and flies to the top.
export default function Choose({ onPick }) {
  const host = useRef(null);
  const logo = useRef(null);

  // measure how far the logo is from the middle of the screen, then let it fly back to its place
  useLayoutEffect(() => {
    const el = logo.current;
    if (el.classList.contains('go')) return; // measured once (React runs this twice while developing)
    const h = host.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const fs = parseFloat(getComputedStyle(el).fontSize) || 26;
    el.style.setProperty('--lx', (h.left + h.width / 2 - (r.left + r.width / 2)).toFixed(1) + 'px');
    el.style.setProperty('--ly', (h.top + h.height / 2 - (r.top + r.height / 2)).toFixed(1) + 'px');
    el.style.setProperty('--ls', ((window.innerWidth >= 768 ? 84 : 60) / fs).toFixed(3));
    el.classList.add('go');
  }, []);

  return (
    <div className="wchoose" ref={host}>
      <Arcs />
      <div className="wc-dots" />
      <div className="wc-in">
        <span className="wc-logo" ref={logo}>
          <Logo />
        </span>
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
