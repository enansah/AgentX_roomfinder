import { useCallback, useEffect, useRef, useState } from 'react';
import DropCard from './DropCard.jsx';
import Icon from './Icon.jsx';
import { useToast } from '../lib/toast.jsx';
import { endDevice, getDevices, isPhone, whenText } from '../lib/devices.js';
import './devices.css';

// "Your devices" on a profile or account page: drops down from its heading; a "New sign-in" alert (?devices=1) opens it
export function DevicesCard({ as, className, row }) {
  const [start] = useState(() => !!new URLSearchParams(window.location.search).get('devices'));
  // opened once: coming back to this page later shows it closed
  useEffect(() => {
    if (start) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, [start]);
  return (
    <DropCard icon="mobile" title="Your devices" sub="Where you're signed in" className={className} row={row} start={start}>
      <DevicesList as={as} seek={start} />
    </DropCard>
  );
}

// every phone and computer signed in to this account, this one first. The others have a Sign out button.
function DevicesList({ as, seek }) {
  const say = useToast();
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const box = useRef(null);

  const load = useCallback(
    () =>
      getDevices(as)
        .then((d) => (setList(d), setErr('')))
        .catch((e) => setErr(e.message)),
    [as],
  );
  useEffect(() => {
    load();
    window.addEventListener('agx-devices', load);
    return () => window.removeEventListener('agx-devices', load);
  }, [load]);

  // seek: opened from a "New sign-in" alert, so bring the list into view
  const ready = !!list;
  useEffect(() => {
    if (ready && seek) box.current?.scrollIntoView({ block: 'center' });
  }, [ready, seek]);

  const out = async (d) => {
    setBusy(d.id);
    try {
      setList(await endDevice(as, d.id));
      say('Signed out ' + d.name + '.');
    } catch (e) {
      say(e.message);
    } finally {
      setBusy('');
    }
  };

  if (!list) return <p className="muted dv-wait">{err || 'Loading your devices…'}</p>;
  return (
    <ul className="dv" ref={box}>
      {list.map((d) => (
        <li key={d.id} className="dv-row">
          <span className="dv-ic">
            <Icon name={isPhone(d.name) ? 'mobile' : 'laptop'} size={18} />
          </span>
          <span className="dv-t">
            <b>{d.name}</b>
            <small>{d.here ? 'In use now' : 'Last used ' + whenText(d.at)}</small>
          </span>
          {d.here ? (
            <span className="dv-here">This device</span>
          ) : (
            <button type="button" className="btn ghost red sm" onClick={() => out(d)} disabled={!!busy} aria-label={'Sign out ' + d.name}>
              {busy === d.id ? 'Signing out…' : 'Sign out'}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
