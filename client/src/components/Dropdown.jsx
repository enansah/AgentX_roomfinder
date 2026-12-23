import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { useBack } from '../lib/back.js';

// A pick-one drop-down: a button showing the choice, and a list that opens under it (or above it near the bottom of the screen).
// Tapping outside closes it. The parent decides which one is open, so only one opens at a time.
// other: the most months that can be typed; adds an "Other" choice with a box for the number (Advance, Agreement length)
export default function Dropdown({ label, text, icon, open, onToggle, onClose, options, value, onPick, other = 0 }) {
  // phone Back closes the list
  useBack(onClose, open);
  const btn = useRef(null);
  const typed = useRef(null); // the number typed under Other, as it stands
  const [up, setUp] = useState(false);
  const [oth, setOth] = useState(false); // "Other" is picked in the open list

  // open upwards when there isn't room below
  const toggle = () => {
    if (!open && btn.current) {
      const r = btn.current.getBoundingClientRect();
      // with "Other" the list is taller: upwards only when all of it fits under the page header, else the page scrolls to it
      setUp(window.innerHeight - r.bottom < (other ? 420 : 300) && (!other || r.top > 560));
    }
    setOth(!!other && !!value && !options.some((o) => o.v === value));
    onToggle();
  };
  // a tap outside keeps a number typed under Other
  const outside = () => (typed.current ? typed.current() : onClose());

  return (
    <div className="rg-dd">
      <button type="button" ref={btn} className="rg-b" onClick={toggle} aria-haspopup="listbox" aria-expanded={open} aria-label={label + ': ' + text}>
        {icon && <Icon name={icon} size={16} />}
        <span className="rg-t">{text}</span>
        <Icon name="next" size={16} className={'rg-ch' + (open ? ' open' : '')} />
      </button>
      {open && (
        <>
          <div className="rg-bg" onClick={outside} />
          <div className={'rg-m' + (up ? ' up' : '') + (other ? ' rg-mo' : '')} role="listbox" aria-label={label}>
            {options.map((o) => (
              <button
                type="button"
                key={o.v}
                className={'rg-o' + (o.v === value && !oth ? ' on' : '')}
                role="option"
                aria-selected={o.v === value && !oth}
                onClick={() => onPick(o.v)}
              >
                <span>{o.label}</span>
              </button>
            ))}
            {other > 0 && <OtherMonths max={other} label={label} value={value} show={oth} setShow={setOth} saveRef={typed} onPick={onPick} onClose={onClose} />}
          </div>
        </>
      )}
    </div>
  );
}

// "Other": a number of months, typed or set with − and +. Done, Enter or a tap outside keeps it.
function OtherMonths({ max, label, value, show, setShow, saveRef, onPick, onClose }) {
  const [n, setN] = useState(value ? String(value) : '');
  const [err, setErr] = useState('');
  const box = useRef(null);
  const input = useRef(null);
  const change = (v) => (setN(v), setErr(''));
  const num = Number(n) || 0;
  const step = (d) => change(String(Math.min(max, Math.max(1, num + d))));
  const save = () => (num >= 1 && num <= max ? onPick(num) : setErr(`Enter 1 to ${max} months`));

  // tapped outside: an empty box just closes
  useEffect(() => {
    saveRef.current = show ? () => (n ? save() : onClose()) : null;
    return () => (saveRef.current = null);
  });
  // opened: on a computer, start typing straight away; the box and its message stay in view
  useEffect(() => {
    if (!show) return;
    if (matchMedia('(hover: hover)').matches) input.current.select();
  }, [show]);
  useEffect(() => void box.current?.scrollIntoView({ block: 'nearest' }), [show, err]);

  return (
    <>
      <button type="button" className={'rg-o' + (show ? ' on' : '')} role="option" aria-selected={show} onClick={() => setShow(!show)}>
        <span>Other</span>
      </button>
      {show && (
        <div className="rg-ot" ref={box}>
          <div className="rg-on">
            <button type="button" onClick={() => step(-1)} disabled={num <= 1} aria-label="Fewer months">
              <Icon name="minus" size={18} />
            </button>
            <input
              ref={input}
              inputMode="numeric"
              value={n}
              onChange={(e) => change(e.target.value.replace(/\D/g, '').slice(0, 2))}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), save())}
              placeholder="0"
              aria-label={label + ' in months'}
              aria-invalid={!!err}
            />
            <button type="button" onClick={() => step(1)} disabled={num >= max} aria-label="More months">
              <Icon name="plus" size={18} />
            </button>
          </div>
          <small className={err ? 'bad' : ''} role={err ? 'alert' : undefined}>
            {err || `Months, 1 to ${max}`}
          </small>
          <button type="button" className="btn sm" onClick={save}>
            Done
          </button>
        </div>
      )}
    </>
  );
}
