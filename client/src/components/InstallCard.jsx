import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { canInstall, install, isInstalled, isIos, onAppChange } from '../lib/push.js';

// "Install AGENTX": a small card that drops in at the top right (full width on phones) once the app has been used a bit:
// on the second visit, or after two minutes on the first. Android and PC browsers that can install get an Install button;
// iPhone Safari gets the "Share, then Add to Home Screen" steps. Closing it hides it for 14 days; installing, for good.
const VISITS = 'agx-visits';
const OFF = 'agx-install-off'; // when it was closed (or 'done' once installed)
const COUNTED = 'agx-visit-counted';
const WAIT_MS = 2 * 60 * 1000;
const REST_DAYS = 14;

// Safari on an iPhone or iPad (other iPhone browsers have no Add to Home Screen)
const iosSafari = () => isIos() && /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios|opios/i.test(navigator.userAgent);
const resting = () => {
  const off = localStorage.getItem(OFF);
  return off === 'done' || (off && Date.now() - Number(off) < REST_DAYS * 864e5);
};

export default function InstallCard() {
  const [ready, setReady] = useState(false); // used enough to ask
  const [, bump] = useState(0);
  const [gone, setGone] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // count this visit once, then wait for the second visit or two minutes of use
  useEffect(() => {
    if (isInstalled() || resting()) return;
    if (!sessionStorage.getItem(COUNTED)) {
      sessionStorage.setItem(COUNTED, '1');
      localStorage.setItem(VISITS, String((Number(localStorage.getItem(VISITS)) || 0) + 1));
    }
    if (Number(localStorage.getItem(VISITS)) >= 2) {
      const t = setTimeout(() => setReady(true), 8000); // not in the first seconds of the visit
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setReady(true), WAIT_MS);
    return () => clearTimeout(t);
  }, []);
  // the browser's install offer can arrive late, and goes once the app is installed
  useEffect(
    () =>
      onAppChange(() => {
        if (isInstalled()) localStorage.setItem(OFF, 'done');
        bump((n) => n + 1);
      }),
    [],
  );

  const ios = iosSafari();
  if (!ready || gone || isInstalled() || resting() || !(canInstall() || ios)) return null;

  // slide away, then go
  const close = (mark = String(Date.now())) => {
    localStorage.setItem(OFF, mark);
    setLeaving(true);
    setTimeout(() => setGone(true), 260);
  };
  const go = async () => {
    const ok = await install();
    if (ok) close('done');
  };

  return (
    <div className={'ic-card' + (leaving ? ' out' : '')} role="dialog" aria-label="Install AGENTX">
      <img className="ic-logo" src="/app-icons/icon-192.png" alt="" width="44" height="44" />
      <div className="ic-t">
        <b>Install AGENTX</b>
        {ios ? (
          <small>
            Tap <Icon name="iosShare" size={14} /> Share, then <b>Add to Home Screen</b>.
          </small>
        ) : (
          <small>Open it from your home screen, like an app.</small>
        )}
      </div>
      {!ios && (
        <button className="btn pri sm ic-go" onClick={go}>
          Install
        </button>
      )}
      <button className="ib ic-x" onClick={() => close()} aria-label="Not now">
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
