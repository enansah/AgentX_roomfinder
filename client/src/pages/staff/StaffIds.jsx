import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import Dialog from '../../components/Dialog.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { showPhone } from '../../lib/phone.js';
import { staffWhen } from './staffUtil.js';

// "2 h ago", "3 days ago"
const waited = (t) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(t)) / 60000));
  if (m < 60) return m < 1 ? 'just now' : m + ' min ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + ' h ago';
  const d = Math.round(h / 24);
  return d + (d === 1 ? ' day ago' : ' days ago');
};

// Landlord checks: landlords' Ghana Card photos and selfies to approve or send back (only staff switched on for it).
// The photos load only when a check is opened, and every look is written in the activity log.
export default function StaffIds({ onChange }) {
  const say = useToast();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null); // the check whose photos show
  const [ask, setAsk] = useState(null); // { u, kind: 'ok' | 'no', reason, other }
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api('/staff/ids')
        .then((x) => (setD(x), onChange?.(x.waiting.length)))
        .catch((e) => setErr(e.message)),
    [onChange],
  );
  useEffect(() => {
    load();
  }, [load]);

  const answer = async () => {
    const { u, kind } = ask;
    const reason = ask.reason === 'other' ? ask.other : ask.reason;
    if (kind === 'no' && String(reason || '').trim().length < 4) return setAsk({ ...ask, err: 'Pick or type a reason, so they know what to fix.' });
    setBusy(true);
    try {
      await api(`/staff/ids/${u.id}/${kind === 'ok' ? 'approve' : 'reject'}`, { method: 'POST', body: kind === 'no' ? { reason } : {} });
      say(kind === 'ok' ? u.name + ' is verified. We sent them an SMS.' : u.name + "'s check was sent back. We sent them an SMS with the reason.");
      setAsk(null);
      setOpen(null);
      load();
    } catch (e) {
      setAsk({ ...ask, err: e.message });
      if (/already answered/.test(e.message)) load();
    } finally {
      setBusy(false);
    }
  };

  if (err) return <div className="card sx-none">{err}</div>;
  if (!d) return null;
  return (
    <>
      <div className="sx-tk idc-tk">
        <div className="card">
          <b className="c1">{d.waiting.length}</b>
          <small>Waiting</small>
        </div>
        <div className="card">
          <b className="c2">{d.done.filter((x) => x.status === 'approved').length}</b>
          <small>Approved lately</small>
        </div>
        <div className="card">
          <b className="c3">{d.done.filter((x) => x.status === 'rejected').length}</b>
          <small>Sent back lately</small>
        </div>
      </div>

      <div className="sx-two pin-cols">
        <div className="sx-col">
          <h3 className="h3">Waiting for review</h3>
          {d.waiting.length === 0 && <div className="card sx-none">No landlord checks waiting. New ones show here.</div>}
          {d.waiting.map((u) => {
            const on = open === u.id;
            return (
              <div key={u.id} className={'card idc' + (on ? ' on' : '')}>
                <button className="idc-h" onClick={() => setOpen(on ? null : u.id)} aria-expanded={on}>
                  <span className="idc-ic">
                    <Icon name="shield" size={18} />
                  </span>
                  <span className="mx-mid">
                    <b>{u.name}</b>
                    <small>
                      {showPhone(u.phone)} · sent {waited(u.sent)}
                    </small>
                  </span>
                  <Icon name="down" size={18} className="idc-chev" />
                </button>
                {on && (
                  <div className="idc-b">
                    <div className="idc-facts">
                      <span>
                        <small>Ghana Card number</small>
                        <b>{u.card}</b>
                      </span>
                      <span>
                        <small>Sent</small>
                        <b>{staffWhen(u.sent)}</b>
                      </span>
                      <span>
                        <small>On AGENTX since</small>
                        <b>{new Date(u.joined).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</b>
                      </span>
                    </div>
                    {/* the card photo and the selfie side by side; check the face, the name and the number */}
                    <div className="idc-pics">
                      <figure>
                        <img src={`/api/staff/ids/${u.id}/card`} alt={'Ghana Card photo of ' + u.name} />
                        <figcaption>Ghana Card</figcaption>
                      </figure>
                      <figure>
                        <img src={`/api/staff/ids/${u.id}/face`} alt={'Selfie of ' + u.name} />
                        <figcaption>Selfie</figcaption>
                      </figure>
                    </div>
                    <small className="idc-tip">Check the face matches, the name on the card is {u.name}, and the number is {u.card}. Your look is saved in the activity log.</small>
                    <div className="idc-acts">
                      <button className="btn sec grow" onClick={() => setAsk({ u, kind: 'no', reason: '', other: '' })}>
                        <Icon name="close" size={16} /> Send back
                      </button>
                      <button className="btn pri grow" onClick={() => setAsk({ u, kind: 'ok' })}>
                        <Icon name="check" size={16} /> Approve
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="sx-col">
          <h3 className="h3">Answered lately</h3>
          {d.done.length === 0 && <div className="card sx-none">Nothing answered yet.</div>}
          {d.done.length > 0 && (
            <div className="card idc-done">
              {d.done.map((u) => (
                <div key={u.id} className="idc-drow">
                  <span className={'sx-st ' + (u.status === 'approved' ? 'grn' : 'red')}>{u.status === 'approved' ? 'Approved' : 'Sent back'}</span>
                  <span className="mx-mid">
                    <b>{u.name}</b>
                    <small>
                      {staffWhen(u.at)}
                      {u.by ? ' · by ' + u.by : ''}
                      {u.reason ? ' · ' + u.reason : ''}
                    </small>
                  </span>
                </div>
              ))}
            </div>
          )}
          <small className="idc-fine">Photos of approved checks are deleted after 30 days, and sent-back ones straight away. The result and who answered stay.</small>
        </div>
      </div>

      {ask?.kind === 'ok' && (
        <Dialog title={'Approve ' + ask.u.name + '?'} okLabel="Approve" busy={busy} onCancel={() => setAsk(null)} onOk={answer}>
          They become a verified landlord and can list rooms and add tenants. We send them an SMS.
          {ask.err && <span className="err">{ask.err}</span>}
        </Dialog>
      )}
      {ask?.kind === 'no' && (
        <Dialog title={'Send back ' + ask.u.name + "'s check?"} okLabel="Send back" danger busy={busy} onCancel={() => setAsk(null)} onOk={answer}>
          <div className="idc-why">
            <span>They get an SMS with the reason and can send new photos.</span>
            {d.reasons.map((r) => (
              <label key={r} className={'idc-r' + (ask.reason === r ? ' on' : '')}>
                <input type="radio" name="why" checked={ask.reason === r} onChange={() => setAsk({ ...ask, reason: r, err: '' })} />
                {r}
              </label>
            ))}
            <label className={'idc-r' + (ask.reason === 'other' ? ' on' : '')}>
              <input type="radio" name="why" checked={ask.reason === 'other'} onChange={() => setAsk({ ...ask, reason: 'other', err: '' })} />
              Something else
            </label>
            {ask.reason === 'other' && (
              <input
                className="in"
                autoFocus
                maxLength={200}
                value={ask.other}
                onChange={(e) => setAsk({ ...ask, other: e.target.value, err: '' })}
                placeholder="What should they fix?"
              />
            )}
            {ask.err && <span className="err">{ask.err}</span>}
          </div>
        </Dialog>
      )}
    </>
  );
}
