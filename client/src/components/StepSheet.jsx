import { useEffect } from 'react';
import Icon from './Icon.jsx';
import Logo from './Logo.jsx';
import CodeBoxes from './CodeBoxes.jsx';
import { useBack } from '../lib/back.js';

// Steps pop-up with a teal band, step count and progress bar (Book this room, Join here). Esc closes it.
// page: on tablets and PCs it fills the screen like the sign-in page, the band as the header bar with the title
// segs/filled: the bar in parts, one per step, done and current ones filled (like the sign-in pages)
export default function StepSheet({ label, stepText, pct, segs = 0, filled = 0, onClose, children, error, canBack, onBack, nextLabel, onNext, busy, page = false }) {
  // phone Back closes it, or goes to the step before
  useBack(onClose);
  useBack(() => onBack(), canBack ? 'step-' + pct : false);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className={'sheet-bg ijbg' + (page ? ' ijpage' : '')} onClick={onClose}>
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
          {page && <h1 className="ij-title">{label}</h1>}
          {segs ? (
            <div className="ij-bar ij-segs" role="img" aria-label={stepText}>
              {Array.from({ length: segs }, (_, i) => (
                <i key={i} className={i < filled ? 'on' : ''} />
              ))}
            </div>
          ) : (
            <div className="ij-bar">
              <i style={{ width: pct + '%' }} />
            </div>
          )}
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

// the six SMS code boxes; devCode shows while no real SMS is sent
export function OtpBoxes({ value, onChange, devCode }) {
  return (
    <>
      <CodeBoxes value={value} onChange={onChange} />
      {devCode && <span className="hint">Development: no SMS is sent yet. Your code is {devCode}.</span>}
    </>
  );
}
