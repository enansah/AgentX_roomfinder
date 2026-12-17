import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { useBack } from '../lib/back.js';
import { agxSound } from '../lib/sound.js';

// The "are you sure?" pop before signing out (BizFlow's layout): the card springs up, the sign-out icon wiggles,
// one big Yes button and a quiet Stay button. Esc, phone Back or tapping outside keeps you signed in.
// all: offer "Also sign out on my other devices" (a lost or stolen phone); onOk gets true when it is ticked
export default function SignOutAsk({ text = 'You will need your phone number and a code to sign back in.', onCancel, onOk, all = false }) {
  const [busy, setBusy] = useState(false);
  const [every, setEvery] = useState(false);
  useBack(onCancel);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  const yes = async () => {
    agxSound('exit');
    setBusy(true);
    try {
      await onOk(all && every);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dlg-bg so-bg" onClick={onCancel}>
      <div className="so" role="alertdialog" aria-modal="true" aria-label="Sign out" onClick={(e) => e.stopPropagation()}>
        <span className="so-ic">
          <Icon name="logout" size={30} />
        </span>
        <h2>Are you sure you want to sign out?</h2>
        <p>{text}</p>
        {all && (
          <label className="so-all">
            <input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} />
            <span>
              Also sign out on my other devices
              <small>For a lost or stolen phone</small>
            </span>
          </label>
        )}
        <button className="so-yes" onClick={yes} disabled={busy}>
          {busy ? 'Signing out…' : every ? 'Yes, sign out everywhere' : 'Yes, sign out'}
        </button>
        <button className="so-no" onClick={onCancel} autoFocus>
          Stay signed in
        </button>
      </div>
    </div>
  );
}
