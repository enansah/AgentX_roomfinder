import { useEffect, useRef } from 'react';
import Icon from './Icon.jsx';
import { useBack } from '../lib/back.js';

// Pop-up frame: title (or a custom head), close button, body and optional buttons. Esc closes it.
// corner: on tablets and PCs a chat button's pop-up sits in the bottom corner by the button;
// 'up' slides up into it, 'next' (a pop-up opened from that one) shows in the same spot.
// trap: the keyboard starts on the close button and Tab stays inside the pop-up.
// noClose: no ✕ in the head (the head has its own back button).
// onDismiss: what tapping outside, Esc and ✕ do, when that's more than onClose (phone Back always uses onClose).
// onBack: a ‹ before the title that goes back to the pop-up this one was opened from (phone Back does the same);
// ✕, Esc and tapping outside still close everything.
export default function Sheet({
  title,
  head,
  onClose,
  onDismiss,
  closeLabel = 'Close',
  children,
  foot,
  className = '',
  corner = '',
  trap = false,
  noClose = false,
  onBack,
}) {
  const dismiss = onDismiss || onClose;
  const box = useRef(null);
  useEffect(() => {
    if (trap) box.current?.querySelector('.sheet-head .ib')?.focus({ preventScroll: true });
  }, [trap]);
  const tab = (e) => {
    if (!trap || e.key !== 'Tab') return;
    const all = [...box.current.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled);
    if (!all.length) return;
    const [a, z] = [all[0], all[all.length - 1]];
    if (e.shiftKey && document.activeElement === a) (e.preventDefault(), z.focus());
    else if (!e.shiftKey && document.activeElement === z) (e.preventDefault(), a.focus());
  };
  // phone Back closes it (or goes back, when there is somewhere to go back to)
  useBack(onBack || onClose);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && dismiss();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dismiss]);

  return (
    <div className={'sheet-bg' + (corner ? ' msgpop' + (corner === 'next' ? ' msgnext' : '') : '')} onClick={dismiss}>
      <div ref={box} className={'sheet ' + className} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} onKeyDown={tab}>
        <div className="sheet-head">
          {onBack ? (
            <div className="sheet-lead">
              <button className="ib gh sheet-back" onClick={onBack} aria-label="Back" title="Back">
                <Icon name="back" />
              </button>
              {head || <h2>{title}</h2>}
            </div>
          ) : (
            head || <h2>{title}</h2>
          )}
          {!noClose && (
            <button className="ib gh" onClick={dismiss} aria-label={closeLabel}>
              <Icon name="close" />
            </button>
          )}
        </div>
        <div className="sheet-body">{children}</div>
        {foot && <div className="sheet-foot">{foot}</div>}
      </div>
    </div>
  );
}
