import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { useBack } from '../lib/back.js';
import './appearance.css';

// A card on a profile or account page that drops down from its heading (Appearance, Alerts, Your devices).
// Tapping the heading opens it and folds it back up. A tap anywhere outside it, Escape or the phone's Back
// folds it back up too, with a short slide.
// sub: the line under the title; subOpen: that line while open; start: open from the start;
// row: a line in a settings list (the landlord and tenant Account page) instead of a card of its own
export default function DropCard({ icon, title, sub, subOpen = sub, className = 'card', row = false, start = false, children }) {
  const [open, setOpen] = useState(start);
  const [shut, setShut] = useState(false); // folding back up: the inside slides up, then goes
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
  const body = open && <div className={(row ? 'ap-row-b ' : '') + 'ap-body' + (shut ? ' shut' : '')}>{children}</div>;

  if (row)
    return (
      <div ref={box} className={'ap-row' + (open ? ' open' : '')}>
        <button className="srow" onClick={toggle} aria-expanded={open && !shut}>
          <Icon name={icon} />
          <span className="grow">
            {title}
            <small>{open ? subOpen : sub}</small>
          </span>
          {chev}
        </button>
        {body}
      </div>
    );

  return (
    <div ref={box} className={className + ' ap-in' + (open ? ' open' : '')}>
      <button className="ap-in-h ap-drop" onClick={toggle} aria-expanded={open && !shut}>
        <span className="ap-in-ic">
          <Icon name={icon} />
        </span>
        <span className="ap-drop-t">
          <b>{title}</b>
          <small>{open ? subOpen : sub}</small>
        </span>
        {chev}
      </button>
      {body}
    </div>
  );
}
