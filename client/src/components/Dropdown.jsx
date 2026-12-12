import { useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { useBack } from '../lib/back.js';

// A pick-one drop-down: a button showing the choice, and a list that opens under it (or above it near the bottom of the screen).
// Tapping outside closes it. The parent decides which one is open, so only one opens at a time.
export default function Dropdown({ label, text, icon, open, onToggle, onClose, options, value, onPick }) {
  // phone Back closes the list
  useBack(onClose, open);
  const btn = useRef(null);
  const [up, setUp] = useState(false);

  // open upwards when there isn't room below
  const toggle = () => {
    if (!open && btn.current) setUp(window.innerHeight - btn.current.getBoundingClientRect().bottom < 300);
    onToggle();
  };

  return (
    <div className="rg-dd">
      <button type="button" ref={btn} className="rg-b" onClick={toggle} aria-haspopup="listbox" aria-expanded={open} aria-label={label + ': ' + text}>
        {icon && <Icon name={icon} size={16} />}
        <span className="rg-t">{text}</span>
        <Icon name="next" size={16} className={'rg-ch' + (open ? ' open' : '')} />
      </button>
      {open && (
        <>
          <div className="rg-bg" onClick={onClose} />
          <div className={'rg-m' + (up ? ' up' : '')} role="listbox" aria-label={label}>
            {options.map((o) => (
              <button type="button" key={o.v} className={'rg-o' + (o.v === value ? ' on' : '')} role="option" aria-selected={o.v === value} onClick={() => onPick(o.v)}>
                <span>{o.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
