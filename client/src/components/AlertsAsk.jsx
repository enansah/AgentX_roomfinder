import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { useToast } from '../lib/toast.jsx';
import { alertsOn, autoAlerts, markOff, notNow } from '../lib/push.js';
import './phonealerts.css';

// After sign-in: turns alerts on by itself where this browser already allows them, or shows a small
// "Turn on alerts?" card once (again at most once in 14 days after "Not now"). as: 'user', 'student', 'staff' or 'marketer'
export default function AlertsAsk({ as }) {
  const say = useToast();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => autoAlerts(as).then((r) => live && setAsk(r === 'ask')), 2500); // after the page settles
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [as]);

  if (!ask) return null;
  const yes = async () => {
    setBusy(true);
    try {
      await alertsOn(as);
      markOff(as, false);
      say('Alerts are on. You will get them even when AGENTX is closed.');
    } catch (e) {
      notNow(as);
      say(e.message);
    } finally {
      setBusy(false);
      setAsk(false);
    }
  };
  const later = () => (notNow(as), setAsk(false));

  return (
    <div className="pa-ask" role="dialog" aria-label="Turn on alerts?">
      <span className="pa-bell" aria-hidden="true">
        <Icon name="bell" size={18} />
      </span>
      <span className="pa-ask-t">
        <b>Turn on alerts?</b>
        <small>Know at once about messages, payments and notices.</small>
      </span>
      <span className="pa-ask-b">
        <button className="btn ghost sm" onClick={later} disabled={busy}>
          Not now
        </button>
        <button className="btn pri sm" onClick={yes} disabled={busy}>
          Turn on
        </button>
      </span>
    </div>
  );
}
