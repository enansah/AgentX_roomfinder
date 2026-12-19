import { useState } from 'react';
import Sheet from '../../components/Sheet.jsx';
import PaySheet from '../../components/PaySheet.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { firstOf } from '../../lib/tenants.js';

// Remind one or more tenants about rent: free in the app (only tenants on AGENTX see it) or by SMS
export default function RemindSheet({ tenants, sms, onClose, onSent }) {
  const say = useToast();
  const n = tenants.length;
  const joinedN = tenants.filter((t) => t.joined).length;
  const firsts = tenants.map((t) => firstOf(t.name));
  const who = n === 1 ? firsts[0] : n + ' tenants';
  const [via, setVia] = useState(joinedN === n ? 'app' : sms.left >= n ? 'sms' : 'app');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [buying, setBuying] = useState(false);

  const appBad = via === 'app' && !joinedN;
  const smsBad = via === 'sms' && sms.left < n;
  const note =
    via === 'app'
      ? joinedN === n
        ? 'Free. ' + (n === 1 ? firsts[0] + ' gets' : 'They get') + ' it in the AGENTX app.'
        : joinedN
          ? 'Free, but only ' + joinedN + ' of ' + n + (joinedN === 1 ? ' has' : ' have') + ' joined AGENTX. The others will not see it. Send by SMS to reach everyone.'
          : (n === 1 ? firsts[0] + ' has not joined AGENTX yet' : 'None of them have joined AGENTX yet') + ', so a reminder in the app cannot reach them. Send by SMS, or invite them first.'
      : smsBad
        ? 'You need ' + n + ' SMS and have ' + sms.left + '. Buy more SMS, or send in the app.'
        : 'Uses ' + n + ' SMS. You will have ' + (sms.left - n) + ' left.';

  const send = async () => {
    setErr('');
    if (via === 'app' && !joinedN) return setErr(n === 1 ? firsts[0] + ' is not on AGENTX yet. Choose By SMS.' : 'None of them are on AGENTX yet. Choose By SMS.');
    if (via === 'sms' && sms.left < n) return setErr('Not enough SMS. Buy more, or send in the app.');
    setBusy(true);
    try {
      const d = await api('/landlord/tenants/remind', { method: 'POST', body: { ids: tenants.map((t) => t.id), via } });
      onClose();
      onSent?.();
      say(
        via === 'app'
          ? 'Reminder sent in the app to ' + (joinedN === n ? who : joinedN + ' of ' + n + ' tenants (the ones on AGENTX)') + '.'
          : d.appOnly?.length
            ? (d.bySms ? 'Reminder sent by SMS to ' + d.bySms + (d.bySms === 1 ? ' tenant. ' : ' tenants. ') : '') +
                d.appOnly.join(', ') +
                (d.appOnly.length === 1 ? ' gets' : ' get') +
                ' notices in the app only, so no SMS was used for them. ' +
                d.sms.left +
                ' SMS left.'
            : 'Reminder sent by SMS to ' + who + '. ' + d.sms.left + ' SMS left.',
      );
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  // Buy SMS takes the place of this sheet, then comes back to it
  if (buying) return <PaySheet kind="sms" sms={sms} onClose={() => setBuying(false)} onPaid={() => onSent?.()} />;

  return (
    <Sheet
      title={n === 1 ? 'Remind ' + firsts[0] : 'Remind ' + n + ' tenants'}
      onClose={onClose}
      foot={
        <button className="btn block rm-send" onClick={send} disabled={busy}>
          {busy ? 'Please wait…' : via === 'app' ? 'Send in the app' : 'Send ' + n + ' SMS'}
        </button>
      }
    >
      <div className="rm-col">
        <small className="rm-who">To {firsts.join(', ')} · rent reminder</small>
        <span className="lbl">Send by</span>
        <div className="rm-opts">
          {[
            ['app', 'In the app', 'bell', 'Free'],
            ['sms', 'By SMS', 'phone', n + ' SMS'],
          ].map(([k, label, icon, cost]) => (
            <button key={k} className={'rm-opt' + (via === k ? ' on' : '')} onClick={() => (setVia(k), setErr(''))}>
              <span className="rm-ic">
                <Icon name={icon} size={18} />
              </span>
              <b>{label}</b>
              <small>{cost}</small>
            </button>
          ))}
        </div>
        <div className={'rm-note' + (appBad || smsBad ? ' bad' : '')}>
          <Icon name="info" size={18} />
          <span>{note}</span>
        </div>
        <div className="rm-left">
          <span className="rm-grow">
            <b>{sms.left} SMS left</b>
            <small>
              {sms.incl - sms.used} of {sms.incl} free this month
              {sms.extra ? ' + ' + sms.extra + ' bought' : ''}
            </small>
          </span>
          <button className="btn ghost sm" onClick={() => setBuying(true)}>
            Buy SMS
          </button>
        </div>
        {err && <span className="err">{err}</span>}
      </div>
    </Sheet>
  );
}
