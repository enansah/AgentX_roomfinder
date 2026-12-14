import { useEffect } from 'react';
import Icon from './Icon.jsx';
import { useBack } from '../lib/back.js';

// Pop-up frame: title (or a custom head), close button, body and optional buttons. Esc closes it.
// corner: on tablets and PCs a chat button's pop-up sits in the bottom corner by the button;
// 'up' slides up into it, 'next' (a pop-up opened from that one) shows in the same spot.
export default function Sheet({ title, head, onClose, closeLabel = 'Close', children, foot, className = '', corner = '' }) {
  // phone Back closes it
  useBack(onClose);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className={'sheet-bg' + (corner ? ' msgpop' + (corner === 'next' ? ' msgnext' : '') : '')} onClick={onClose}>
      <div className={'sheet ' + className} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          {head || <h2>{title}</h2>}
          <button className="ib gh" onClick={onClose} aria-label={closeLabel}>
            <Icon name="close" />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
        {foot && <div className="sheet-foot">{foot}</div>}
      </div>
    </div>
  );
}
