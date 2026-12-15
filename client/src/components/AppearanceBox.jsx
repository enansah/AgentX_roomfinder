import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { useTheme } from '../lib/theme.jsx';
import { useBack } from '../lib/back.js';

const THEMES = [
  ['auto', 'Automatic', 'Follows your phone'],
  ['light', 'Light', 'Always light'],
  ['dark', 'Dark', 'Always dark'],
];

// where the pop-up goes: just below the button and lined up with it, above it when there's no room below,
// beside it when the button is a folded menu icon; always kept 8px inside the screen
function placeBy(at, box) {
  const r = at.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const fit = (v, size, max) => Math.max(8, Math.min(v, max - size - 8));
  if (r.width < 80) return { left: fit(r.right + 8, box.width, vw), top: fit(r.top, box.height, vh) };
  const below = r.bottom + 8;
  const top = below + box.height <= vh - 8 ? below : r.top - 8 - box.height >= 8 ? r.top - 8 - box.height : fit(below, box.height, vh);
  return { left: fit(r.left, box.width, vw), top };
}

// Appearance pop-up: pick Automatic, Light or Dark; the change shows straight away.
// With `at` (the button that opened it) it opens beneath that button; without, in the middle of the screen.
export default function AppearanceBox({ onClose, at }) {
  // phone Back closes it
  useBack(onClose);
  const { pref, dark, setPref } = useTheme();

  // close with the Esc key
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // place it by the button, and again when the window changes size or the page scrolls
  const boxRef = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    if (!at) return;
    const put = () => boxRef.current && setPos(placeBy(at, boxRef.current.getBoundingClientRect()));
    put();
    window.addEventListener('resize', put);
    window.addEventListener('scroll', put, true);
    return () => (window.removeEventListener('resize', put), window.removeEventListener('scroll', put, true));
  }, [at]);

  return (
    <div className={'shr-bg' + (at ? ' ap-pop' : '')} onClick={onClose}>
      <div
        ref={boxRef}
        className="shr-box ap-box"
        role="dialog"
        aria-modal="true"
        aria-label="Appearance"
        style={at ? (pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }) : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shr-h">
          <span className="shr-hi">
            <Icon name={dark ? 'moon' : 'sun'} />
          </span>
          <b>Appearance</b>
          <button className="ib gh" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <span className="ap-lbl">Theme</span>
        <div className="ap-cards" role="group" aria-label="Theme">
          {THEMES.map(([k, label, note]) => (
            <button key={k} className={'ap-card' + (pref === k ? ' on' : '')} aria-pressed={pref === k} onClick={() => setPref(k)}>
              {/* small picture of the theme: light half, dark half, or both */}
              <span className={'ap-prev ' + k} aria-hidden="true">
                <i className="ap-l">
                  <u />
                  <u />
                </i>
                <i className="ap-d">
                  <u />
                  <u />
                </i>
              </span>
              <b>{label}</b>
              <small>{note}</small>
              <span className="ap-tick">
                <Icon name="check" size={16} />
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
