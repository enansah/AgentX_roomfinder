import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { useTheme, THEME_NAMES } from '../lib/theme.jsx';
import { useBack } from '../lib/back.js';
import './appearance.css';

const THEMES = [
  ['auto', 'Automatic', 'Follows your phone'],
  ['light', 'Light', 'Always light'],
  ['dark', 'Dark', 'Always dark'],
];
const SIZES = [
  [false, 'n', 'Normal', 'Standard size'],
  [true, 'l', 'Large', 'Bigger text and buttons'],
];

// Appearance in a profile or account page: theme and text size on this device. Closed it shows the theme in use;
// tapping the heading drops the choices down (and folds them back up). A tap anywhere outside it, Escape
// or the phone's Back folds them back up too, with a short slide.
// row: a line in a settings list (the landlord and tenant Account page) instead of a card of its own
export default function AppearanceCard({ className = 'card', row = false }) {
  const { pref, dark, setPref, textLg, setTextLg } = useTheme();
  const [open, setOpen] = useState(false);
  const [shut, setShut] = useState(false); // folding back up: the choices slide up, then go
  const box = useRef(null);
  const timer = useRef(0);
  const fold = () => {
    if (!open || shut) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setOpen(false);
    setShut(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => (setOpen(false), setShut(false)), 160);
  };
  const toggle = () => (open ? fold() : (clearTimeout(timer.current), setShut(false), setOpen(true)));
  useEffect(() => () => clearTimeout(timer.current), []);
  // a tap or click outside the card, or Escape, folds it
  useEffect(() => {
    if (!open) return;
    const down = (e) => box.current && !box.current.contains(e.target) && fold();
    const key = (e) => e.key === 'Escape' && fold();
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('pointerdown', down), document.removeEventListener('keydown', key));
  });
  useBack(fold, open && !shut);
  const chev = (
    <svg className={'icon ap-chev' + (open ? ' up' : '')} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
  const choices = (
    <>
      <span className="ap-lbl">Theme</span>
      <div className="ap-cards" role="group" aria-label="Theme">
        {THEMES.map(([k, label, note]) => (
          <button key={k} className={'ap-card' + (pref === k ? ' on' : '')} aria-pressed={pref === k} onClick={() => setPref(k)}>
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
      <span className="ap-lbl">Text size</span>
      <div className="ap-cards two" role="group" aria-label="Text size">
        {SIZES.map(([on, k, label, note]) => (
          <button key={k} className={'ap-card' + (textLg === on ? ' on' : '')} aria-pressed={textLg === on} onClick={() => setTextLg(on)}>
            <span className={'ap-aa ' + k} aria-hidden="true">
              Aa
            </span>
            <b>{label}</b>
            <small>{note}</small>
            <span className="ap-tick">
              <Icon name="check" size={16} />
            </span>
          </button>
        ))}
      </div>
    </>
  );

  if (row)
    return (
      <div ref={box} className={'ap-row' + (open ? ' open' : '')}>
        <button className="srow" onClick={toggle} aria-expanded={open && !shut}>
          <Icon name={dark ? 'moon' : 'sun'} />
          <span className="grow">
            Appearance
            <small>{THEME_NAMES[pref]}</small>
          </span>
          {chev}
        </button>
        {open && <div className={'ap-row-b ap-body' + (shut ? ' shut' : '')}>{choices}</div>}
      </div>
    );

  return (
    <div ref={box} className={className + ' ap-in' + (open ? ' open' : '')}>
      <button className="ap-in-h ap-drop" onClick={toggle} aria-expanded={open && !shut}>
        <span className="ap-in-ic">
          <Icon name={dark ? 'moon' : 'sun'} />
        </span>
        <span className="ap-drop-t">
          <b>Appearance</b>
          <small>{open ? 'How AGENTX looks on this device' : THEME_NAMES[pref]}</small>
        </span>
        {chev}
      </button>
      {open && <div className={'ap-body' + (shut ? ' shut' : '')}>{choices}</div>}
    </div>
  );
}
