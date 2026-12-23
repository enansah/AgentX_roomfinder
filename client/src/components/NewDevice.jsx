import { useCallback, useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { api } from '../lib/api.js';
import { useLiveEvent } from '../lib/realtime.jsx';
import { useToast } from '../lib/toast.jsx';
import { devicesChanged, endDevice, isPhone, whenText } from '../lib/devices.js';
import './devices.css';

// "New sign-in": this account was signed in on a device it never used before. Stays until it is answered on this device.
export default function NewDevice({ as }) {
  const say = useToast();
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api('/devices/new?as=' + as)
        .then((d) => setList(d.list))
        .catch(() => {}),
    [as],
  );
  // on opening, when the page is looked at again, and at once over the live connection
  useEffect(() => {
    load();
    const seen = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [load]);
  useLiveEvent('newdevice', () => (load(), devicesChanged()));

  const d = list[0];
  if (!d) return null;
  const answer = async (mine) => {
    setBusy(true);
    try {
      if (!mine && d.out) await endDevice(as, d.out);
      await api('/devices/new/' + d.id + '?as=' + as, { method: 'POST' });
      if (!mine) say('Signed out ' + d.name + '.');
      devicesChanged();
      setList((l) => l.slice(1));
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dv-new" role="alertdialog" aria-label="New sign-in">
      <span className="dv-ic">
        <Icon name={isPhone(d.name) ? 'mobile' : 'laptop'} size={18} />
      </span>
      <span className="dv-t">
        <b>New sign-in: {d.name}</b>
        <small>
          {whenText(d.at).replace(/^t/, 'T').replace(/^y/, 'Y')}. {d.out ? 'Not you? Sign it out.' : 'It is signed out now.'}
        </small>
      </span>
      <span className="dv-new-b">
        {d.out && (
          <button type="button" className="btn ghost red sm" onClick={() => answer(false)} disabled={busy}>
            Sign it out
          </button>
        )}
        <button type="button" className="btn pri sm" onClick={() => answer(true)} disabled={busy}>
          {d.out ? 'It was me' : 'OK'}
        </button>
      </span>
    </div>
  );
}
