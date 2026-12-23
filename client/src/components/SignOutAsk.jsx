import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { getDevices } from '../lib/devices.js';
import { useBack } from '../lib/back.js';
import { agxSound } from '../lib/sound.js';

// The "are you sure?" pop before signing out (BizFlow's layout): the card springs up, the sign-out icon wiggles,
// one big Yes button and a quiet Stay button. Esc, phone Back or tapping outside keeps you signed in.
// as: whose account ('user', 'student' or 'marketer'). Signed in on more than one device: a tick box offers to sign the
// others out too, and onOk gets true when it is ticked.
export default function SignOutAsk({
  text = 'You will need your phone number and a code to sign back in.',
  onCancel,
  onOk,
  as,
}) {
  const [busy, setBusy] = useState(false);
  const [every, setEvery] = useState(false);
  const [others, setOthers] = useState(0);
  const [err, setErr] = useState('');
  useBack(onCancel);
  useEffect(() => {
    let live = true;
    if (as)
      getDevices(as)
        .then((d) => live && setOthers(d.length - 1))
        .catch(() => {}); // can't tell: no box
    return () => {
      live = false;
    };
  }, [as]);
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
      await onOk(every);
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
        <h2>Are you sure you want to sign out?</h2>
        <p>{text}</p>
        {others > 0 && (
          <label className="so-all">
            <input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} />
            <span>
              Sign out on all devices
              <small>You're signed in on {others === 1 ? '1 other device' : others + ' other devices'}</small>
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
