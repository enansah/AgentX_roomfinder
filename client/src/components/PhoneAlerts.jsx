import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { useToast } from '../lib/toast.jsx';
import { agxSound, setSoundOff, soundOff } from '../lib/sound.js';
import { alertState, alertsOff, alertsOn, canInstall, install, isInstalled, isIos, markOff, onAppChange, testAlert } from '../lib/push.js';
import './phonealerts.css';

// The "Alerts on this device" switch (phones and computers), with help to add AGENTX to the home screen.
// as: whose page it is ('user', 'student', 'staff' or 'marketer'); url: the page a test alert opens;
// onState: told how the switch stands ('on', 'ask', 'off', 'blocked'…), so a page can grey out its own alert choices.
// 'ask' (this browser was never asked) shows as off: a tap asks the browser, and the switch turns on once they allow it.
export default function PhoneAlerts({ as, url = '/', onState }) {
  const say = useToast();
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(() => !soundOff()); // the "Sounds" switch
  const [, redraw] = useState(0);

  useEffect(() => {
    let live = true;
    alertState(as).then((s) => live && setState(s));
    // alerts came on by themselves (lib/push.js autoAlerts), or the app was installed: look again
    const off = onAppChange(() => {
      redraw((n) => n + 1);
      alertState(as).then((s) => live && setState(s));
    });
    // coming back from the phone's settings (after allowing notifications there): look again
    const back = () => document.visibilityState === 'visible' && alertState(as).then((s) => live && setState(s));
    document.addEventListener('visibilitychange', back);
    return () => {
      live = false;
      off();
      document.removeEventListener('visibilitychange', back);
    };
  }, [as]);

  const flip = async () => {
    setBusy(true);
    try {
      if (state === 'on') {
        await alertsOff();
        markOff(as, true); // they chose off: we don't turn it back on by ourselves
        setState('off');
        say('Alerts are off on this device.');
      } else {
        await alertsOn(as);
        markOff(as, false);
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

  // tell the page how the switch stands
  useEffect(() => {
    if (state !== null) onState?.(state);
  }, [state, onState]);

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
        <p className="pa-msg">This browser can't show alerts. Open AGENTX in Chrome, Edge or Firefox, or add it to your home screen.</p>
      ) : state === 'nokey' ? (
        null
      ) : (
        <>
          {/* the main switch: a highlighted row with a bell, bigger than the choices under it, orange when on */}
          <div className={'pa-row pa-main' + (state === 'on' ? ' on' : '')}>
            <span className="pa-bell" aria-hidden="true">
              <Icon name="bell" size={18} />
            </span>
            <span className="pa-t">
              Alerts on this device
              {state === 'blocked' && <small>Blocked in browser settings</small>}
            </span>
            <button
              className={'pa-tg' + (state === 'on' ? ' on' : '') + (state === null ? ' wait' : '')}
              role="switch"
              aria-checked={state === 'on'}
              aria-label="Alerts on this device"
              onClick={flip}
              disabled={busy || state === 'blocked' || state === null /* still checking this device: shown off for a moment */}
            >
              <i />
            </button>
          </div>
          {/* blocked: only the phone or browser settings can undo it, so say where */}
          {state === 'blocked' && (
            <div className="pa-note pa-unblock">
              <Icon name="info" size={18} />
              <span>
                <b>How to allow alerts</b>
                <small>
                  {isInstalled()
                    ? 'Press and hold the AGENTX icon on your home screen, tap App info, then Notifications, and turn them on. Also check that notifications for Chrome are on in your phone settings.'
                    : 'Tap the icon at the left of the address bar, then Permissions (or Site settings), then Notifications, and choose Allow. Also check that notifications for your browser are on in your phone settings.'}{' '}
                  Then come back here.
                </small>
              </span>
            </div>
          )}
          {state === 'on' && (
            <button className="btn sec sm pa-test" onClick={test} disabled={busy}>
              <Icon name="bell" size={16} /> Test on this device
            </button>
          )}
        </>
      )}
      {/* Sounds: chat and voice note sounds on this device (works whether alerts are on or not) */}
      <div className={'pa-row pa-snd' + (sound ? ' on' : '')}>
        <span className="pa-bell" aria-hidden="true">
          <Icon name="speaker" size={18} />
        </span>
        <span className="pa-t">
          Sounds
          <small>Chat and voice note sounds</small>
        </span>
        <button
          className={'pa-tg' + (sound ? ' on' : '')}
          role="switch"
          aria-checked={sound}
          aria-label="Sounds"
          onClick={() => {
            setSoundOff(sound);
            setSound(!sound);
            if (!sound) agxSound('enter'); // turned on: a short chime to show it works
          }}
        >
          <i />
        </button>
      </div>
      {canInstall() && (
        <button className="btn sec sm pa-add" onClick={install}>
          <Icon name="plus" size={16} /> Add AGENTX to your home screen
        </button>
      )}
    </div>
  );
}
