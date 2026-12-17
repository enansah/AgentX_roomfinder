import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { useToast } from '../lib/toast.jsx';
import { alertState, alertsOff, alertsOn, canInstall, install, isIos, onAppChange, testAlert } from '../lib/push.js';
import './phonealerts.css';

// The "Alerts on this phone" switch, with help to add AGENTX to the home screen.
// as: whose page it is ('user', 'student', 'staff' or 'marketer'); url: the page a test alert opens
export default function PhoneAlerts({ as, url = '/' }) {
  const say = useToast();
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [, redraw] = useState(0);

  useEffect(() => {
    let live = true;
    alertState(as).then((s) => live && setState(s));
    const off = onAppChange(() => redraw((n) => n + 1));
    return () => {
      live = false;
      off();
    };
  }, [as]);

  const flip = async () => {
    setBusy(true);
    try {
      if (state === 'on') {
        await alertsOff();
        setState('off');
        say('Alerts are off on this phone.');
      } else {
        await alertsOn(as);
        setState('on');
        say('Alerts are on. You will get them even when AGENTX is closed.');
      }
    } catch (e) {
      say(e.message);
      setState(await alertState(as));
    } finally {
      setBusy(false);
    }
  };
  const test = async () => {
    setBusy(true);
    try {
      await testAlert(as, url);
      say('Test alert sent. It shows in a few seconds.');
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (state === null) return <div className="pa pa-wait" aria-hidden="true" />;
  return (
    <div className="pa">
      {state === 'ios' ? (
        <div className="pa-note">
          <Icon name="phone" size={18} />
          <span>
            <b>Add AGENTX to your Home Screen first</b>
            <small>
              {isIos() ? 'In Safari, tap Share' : 'In your browser menu, tap Share'} <Icon name="share" size={13} />, then <b>Add to Home Screen</b>. Open AGENTX from the new icon and turn
              alerts on here.
            </small>
          </span>
        </div>
      ) : state === 'nosupport' ? (
        <p className="pa-msg">This browser can't show phone alerts. Open AGENTX in Chrome, or add it to your home screen.</p>
      ) : state === 'nokey' ? (
        null
      ) : (
        <>
          <div className="pa-row">
            <span className="pa-t">
              Alerts on this phone
              <small>
                {state === 'blocked'
                  ? 'Blocked. Allow notifications for AGENTX in your phone settings, then come back.'
                  : 'They show even when AGENTX is closed.'}
              </small>
            </span>
            <button
              className={'pa-tg' + (state === 'on' ? ' on' : '')}
              role="switch"
              aria-checked={state === 'on'}
              aria-label="Alerts on this phone"
              onClick={flip}
              disabled={busy || state === 'blocked'}
            >
              <i />
            </button>
          </div>
          {state === 'on' && (
            <button className="btn sec sm pa-test" onClick={test} disabled={busy}>
              <Icon name="bell" size={16} /> Test on this phone
            </button>
          )}
        </>
      )}
      {canInstall() && (
        <button className="btn sec sm pa-add" onClick={install}>
          <Icon name="plus" size={16} /> Add AGENTX to your home screen
        </button>
      )}
    </div>
  );
}
