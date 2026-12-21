import { useEffect, useRef, useState } from 'react';
import { useToast } from '../lib/toast.jsx';

// The ⋮ on a chat message: Copy (text), Edit (my text, 15 minutes), Delete for everyone (my text or voice note).
// It sits inside my own bubbles; on the other person's, a long press (phones) or a right click opens Copy.
// text: the words ('' for a voice note); mine: my message; sentAt: when it was sent; onEdit(), onDelete() (a promise)
export const EDIT_MS = 15 * 60e3;
export default function MsgMenu({ text = '', mine, sentAt, onEdit, onDelete }) {
  const say = useToast();
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false); // "Delete for everyone?"
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState(false); // near the bottom of the screen: the menu opens upward
  const box = useRef(null);
  const canEdit = mine && !!text && !!onEdit && Date.now() - new Date(sentAt) < EDIT_MS;
  const canDelete = mine && !!onDelete;

  // a long press or right click on the bubble opens the menu
  useEffect(() => {
    const bubble = box.current?.parentElement;
    if (!bubble) return;
    let t = null;
    const show = () => (setOpen(true), setAsk(false), navigator.vibrate?.(15));
    const ctx = (e) => (e.preventDefault(), show());
    const down = (e) => {
      if (e.target.closest('button, a, input')) return;
      t = setTimeout(show, 500);
    };
    const up = () => clearTimeout(t);
    bubble.addEventListener('contextmenu', ctx);
    bubble.addEventListener('touchstart', down, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach((e) => bubble.addEventListener(e, up, { passive: true }));
    return () => {
      clearTimeout(t);
      bubble.removeEventListener('contextmenu', ctx);
      bubble.removeEventListener('touchstart', down);
      ['touchend', 'touchmove', 'touchcancel'].forEach((e) => bubble.removeEventListener(e, up));
    };
  }, []);
  // a tap anywhere else closes it; the bubble is lit while its menu is open
  useEffect(() => {
    box.current?.parentElement?.classList.toggle('msgm-held', open);
    if (!open) return;
    setUp((box.current?.getBoundingClientRect().bottom || 0) > window.innerHeight - 200);
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => (document.removeEventListener('pointerdown', away), document.removeEventListener('keydown', esc));
  }, [open]);

  if (!text && !canDelete) return null; // nothing to do (someone else's voice note)
  const copy = async () => {
    setOpen(false);
    try {
      await navigator.clipboard.writeText(text);
      say('Copied');
    } catch {
      say('Could not copy on this browser.');
    }
  };
  const del = async () => {
    setBusy(true);
    try {
      await onDelete();
      setOpen(false);
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className={'msgm' + (mine ? ' me' : '') + (open ? ' on' : '') + (up ? ' up' : '')} ref={box}>
      {mine && (
        <button type="button" className="msgm-b" onClick={() => (setOpen(!open), setAsk(false))} aria-label="Message options" aria-expanded={open}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <circle cx="12" cy="5" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="12" cy="19" r="1.8" />
          </svg>
        </button>
      )}
      {open && (
        <span className="msgm-pop" role="menu">
          {ask ? (
            <>
              <b className="msgm-q">Delete for everyone?</b>
              <span className="msgm-two">
                <button type="button" onClick={() => setAsk(false)} disabled={busy}>
                  Cancel
                </button>
                <button type="button" className="danger" onClick={del} disabled={busy}>
                  Delete
                </button>
              </span>
            </>
          ) : (
            <>
              {text && (
                <button type="button" role="menuitem" onClick={copy}>
                  Copy
                </button>
              )}
              {canEdit && (
                <button type="button" role="menuitem" onClick={() => (setOpen(false), onEdit())}>
                  Edit
                </button>
              )}
              {canDelete && (
                <button type="button" role="menuitem" className="danger" onClick={() => setAsk(true)}>
                  Delete
                </button>
              )}
            </>
          )}
        </span>
      )}
    </span>
  );
}

// a deleted message, in place of the bubble's words
export const Deleted = () => <span className="msg-del">This message was deleted</span>;
// "(edited)" beside the time
export const Edited = ({ m }) => (m.edited_at && !m.deleted_at ? <span className="msg-ed"> (edited)</span> : null);
