import { useEffect } from 'react';
import { useBack } from '../lib/back.js';

// A pop-up that asks before doing something: title, message and two buttons. Esc or tapping outside cancels.
export default function Dialog({ title, children, cancelLabel = 'Cancel', okLabel, onCancel, onOk, danger, busy }) {
  // phone Back closes it
  useBack(onCancel);
  // close with the Esc key
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="dlg-bg" onClick={onCancel}>
      <div className="dlg" role="alertdialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        <div className="dlg-msg">{children}</div>
        <div className="dlg-btns">
          <button className="btn sec" onClick={onCancel} autoFocus>
            {cancelLabel}
          </button>
          <button className={'btn' + (danger ? ' danger' : '')} onClick={onOk} disabled={busy}>
            {busy ? 'Please wait…' : okLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
