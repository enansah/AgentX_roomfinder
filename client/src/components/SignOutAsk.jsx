import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { useBack } from '../lib/back.js';
import { agxSound } from '../lib/sound.js';

// The "are you sure?" pop before signing out (BizFlow's layout): the card springs up, the sign-out icon wiggles,
// one big Yes button and a quiet Stay button. Esc, phone Back or tapping outside keeps you signed in.
// all: offer "Also sign out on my other devices" (a lost or stolen phone); onOk gets true when it is ticked.
// only: opened from "Sign out on all devices", so it asks about every device and has no tick box
export default function SignOutAsk({
  text = 'You will need your phone number and a code to sign back in.',
  onCancel,
  onOk,
  all = false,
  only = false,
}) {
  const [busy, setBusy] = useState(false);
  const [every, setEvery] = useState(only);
  const [err, setErr] = useState('');
  useBack(onCancel);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  const yes = async () => {
    agxSound('exit');
    setBusy(true);
    setErr('');
    try {
      await onOk((all || only) && every);
    } catch (e) {
      setErr(e.message);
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
        <h2>{only ? 'Sign out on all devices?' : 'Are you sure you want to sign out?'}</h2>
        <p>{only ? 'Every phone and computer is signed out, this one too, and their alerts stop. Use this for a lost or stolen phone.' : text}</p>
        {all && !only && (
          <label className="so-all">
            <input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} />
            <span>
              Also sign out on my other devices
              <small>For a lost or stolen phone</small>
            </span>
          </label>
        )}
        {err && (
          <p className="err" role="alert">
            {err}
          </p>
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
