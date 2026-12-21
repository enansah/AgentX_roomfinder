import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon.jsx';
import { COUNTRIES, countryOf, typeAbroad, typePhone } from '../lib/phone.js';
import { FLAGS } from './flags.js';

// a country's flag (a small picture, the same on every phone and computer)
function Flag({ cc }) {
  const F = FLAGS[cc];
  return F ? <F className="cc-flag" aria-hidden="true" /> : <span className="cc-code">{cc}</span>;
}

// Phone number input with a flag in front. Spaces are added as the user types.
// world: tapping the flag opens a country list (codes abroad go by WhatsApp). email: the same box takes an email too (sign-in).
export default function PhoneField({
  value,
  onChange,
  autoFocus,
  label = 'Phone number',
  hint = "We send a code to check it's yours.",
  world = false,
  email = false,
  className = 'field', // other forms pass their own field and label looks (List my hostel: hs-f, lbl)
  labelClass = 'field-label',
  placeholder,
  ...rest
}) {
  const id = useId();
  const box = useRef(null);
  const flagBtn = useRef(null);
  const [open, setOpen] = useState(false);
  const [cc, setCc] = useState(() => countryOf(value));
  const c = COUNTRIES.find((x) => x[0] === cc) || COUNTRIES[0];
  const mail = email && /[a-z@]/i.test(value || '');
  // the box shows the number without the dial code, which sits on the flag
  const shown =
    mail || cc === 'GH'
      ? value
      : String(value || '')
          .replace('+' + c[2], '')
          .trim();

  // a letter or @ makes it an email; otherwise it's formatted as a number of the chosen country
  const type = (text) => {
    if (email && /[a-z@]/i.test(text)) return onChange(text.trimStart());
    onChange(cc === 'GH' ? typePhone(text) : typeAbroad(c[2], text));
  };
  // another country: the digits stay, the dial code changes
  const pick = (code) => {
    const digits = mail ? '' : String(shown || '').replace(/\D/g, '');
    setCc(code);
    setOpen(false);
    onChange(code === 'GH' ? typePhone(digits) : typeAbroad(COUNTRIES.find((x) => x[0] === code)[2], digits));
    flagBtn.current?.focus();
  };

  return (
    <div className={className} {...rest}>
      {label && (
        <label htmlFor={id} className={labelClass}>
          {label}
        </label>
      )}
      <span className="phone-in" ref={box}>
        {!mail &&
          (world ? (
            <button
              type="button"
              ref={flagBtn}
              className={'phone-flag pick' + (open ? ' open' : '')}
              onClick={() => setOpen(!open)}
              aria-haspopup="listbox"
              aria-expanded={open}
              aria-label={'Country: ' + c[1] + ' (+' + c[2] + '). Change'}
            >
              <Flag cc={cc} />
              {cc !== 'GH' && <small>+{c[2]}</small>}
              <Icon name="down" size={12} />
            </button>
          ) : (
            <span className="phone-flag" aria-hidden="true">
              <Flag cc={cc} />
              {cc}
            </span>
          ))}
        <input
          id={id}
          type={email ? 'text' : 'tel'}
          inputMode={email ? 'text' : 'numeric'}
          autoComplete={email ? 'username' : 'tel-national'}
          autoCapitalize="none"
          spellCheck={false}
          placeholder={email ? 'Number or email' : cc === 'GH' ? placeholder || '024 455 6677' : 'Your number'}
          value={shown}
          onChange={(e) => type(e.target.value)}
          autoFocus={autoFocus}
        />
      </span>
      {hint && <small className="field-hint">{!mail && cc !== 'GH' ? 'We send the code by WhatsApp.' : hint}</small>}
      {open && <CountryList at={box.current} btn={flagBtn.current} cc={cc} onPick={pick} onClose={() => setOpen(false)} />}
    </div>
  );
}

// The country list under the number box: a search, then every country with its flag, name and dial code (Ghana first).
// It sits on top of everything (pop-ups too) and flips above the box when there is no room below.
function CountryList({ at, btn, cc, onPick, onClose }) {
  const [q, setQ] = useState('');
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const find = q.trim().toLowerCase().replace(/^\+/, '');
  const list = COUNTRIES.filter(([k, n, d]) => !find || n.toLowerCase().includes(find) || d.startsWith(find) || k.toLowerCase() === find);

  // place it by the box, and again when the page scrolls or the window changes size
  useLayoutEffect(() => {
    const place = () => {
      const r = at.getBoundingClientRect();
      const w = Math.min(Math.max(r.width, 280), window.innerWidth - 16);
      const below = window.innerHeight - r.bottom - 12;
      const up = below < 240 && r.top > below;
      setPos({
        left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)),
        width: w,
        top: up ? 'auto' : r.bottom + 6,
        bottom: up ? window.innerHeight - r.top + 6 : 'auto',
        maxHeight: Math.min(340, up ? r.top - 12 : below),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => (window.removeEventListener('resize', place), window.removeEventListener('scroll', place, true));
  }, [at]);

  // tapping outside or Esc closes it; the chosen country starts in view
  useEffect(() => {
    const out = (e) => !ref.current?.contains(e.target) && !btn?.contains(e.target) && onClose();
    const esc = (e) => e.key === 'Escape' && (e.stopPropagation(), onClose(), btn?.focus());
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', esc, true);
    ref.current?.querySelector('.cc-opt.on')?.scrollIntoView({ block: 'center' });
    return () => (document.removeEventListener('pointerdown', out), document.removeEventListener('keydown', esc, true));
  }, [btn, onClose]);

  // the search box gets the keys on a PC; on a phone the keyboard waits until they tap it
  const fine = window.matchMedia?.('(pointer: fine)').matches;

  return createPortal(
    <div className="cc-list" ref={ref} style={pos || { visibility: 'hidden' }} onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()}>
      <label className="cc-search">
        <Icon name="search" size={16} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && list[0] && (e.preventDefault(), onPick(list[0][0]))}
          placeholder="Search country or code"
          aria-label="Search country or code"
          autoFocus={fine}
        />
      </label>
      <div className="cc-opts" role="listbox" aria-label="Country">
        {list.map(([k, n, d]) => (
          <button
            key={k}
            type="button"
            role="option"
            aria-selected={k === cc}
            className={'cc-opt' + (k === cc ? ' on' : '')}
            onClick={() => onPick(k)}
          >
            <Flag cc={k} />
            <span className="cc-name">{n}</span>
            <small>+{d}</small>
            {k === cc && <Icon name="check" size={16} />}
          </button>
        ))}
        {!list.length && <p className="cc-none">No country matches "{q.trim()}"</p>}
      </div>
    </div>,
    document.body,
  );
}
