import { useEffect } from 'react';
import Icon from './Icon.jsx';
import Logo from './Logo.jsx';
import { useBack } from '../lib/back.js';

// Steps pop-up with a teal band, step count and progress bar (Book this room, Join here). Esc closes it.
export default function StepSheet({ label, stepText, pct, onClose, children, error, canBack, onBack, nextLabel, onNext, busy }) {
  // phone Back closes it, or goes to the step before
  useBack(onClose);
  useBack(() => onBack(), canBack ? 'step-' + pct : false);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="sheet-bg ijbg" onClick={onClose}>
      <div className="sheet ijcard" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <div className="ij-band">
          <div className="ij-top">
            <span className="ij-logo">
              <Logo />
            </span>
            <span className="ij-stepno">{stepText}</span>
            <button className="ij-x" onClick={onClose} aria-label="Close">
              <Icon name="close" />
            </button>
          </div>
          <div className="ij-bar">
            <i style={{ width: pct + '%' }} />
          </div>
        </div>
        <div className="sheet-body ij-body">
          {children}
          {error && <span className="err">{error}</span>}
        </div>
        <div className="sheet-foot ij-foot">
          {canBack && (
            <button className="btn ghost" onClick={onBack} disabled={busy}>
              Back
            </button>
          )}
          <button className="btn pri grow" onClick={onNext} disabled={busy}>
            {busy ? 'Please wait…' : nextLabel}
            {!busy && <Icon name="next" size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
}

// six boxes over one hidden input for the SMS code; devCode shows while no real SMS is sent
export function OtpBoxes({ value, onChange, devCode }) {
  return (
    <>
      <div className="otp">
        <input
          className="otp-in"
          inputMode="numeric"
          maxLength={6}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
          aria-label="6-digit code"
          autoComplete="one-time-code"
          autoFocus
        />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={'otp-box' + (value[i] ? ' full' : '') + (i === value.length ? ' next' : '')}>
            {value[i] || ''}
          </span>
        ))}
      </div>
      {devCode && <span className="hint">Development: no SMS is sent yet. Your code is {devCode}.</span>}
    </>
  );
}
