import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { showPhone } from '../../lib/phone.js';
import { fmtD, initialsOf, firstOf } from '../../lib/tenants.js';
import { useToast } from '../../lib/toast.jsx';

// "3h ago" or "2d ago"
const ago = (t) => {
  const h = Math.round((Date.now() - new Date(t)) / 36e5);
  return h < 1 ? 'just now' : h < 24 ? h + 'h ago' : Math.round(h / 24) + 'd ago';
};

// Landlord Home card: people who booked a room or said they moved in. Accept texts them a link to join.
// readOnly: the plan is unpaid, so they see who asked, with Pay in place of the buttons
export default function RoomRequests({ list, readOnly, onChange }) {
  const nav = useNavigate();
  const say = useToast();
  const [busy, setBusy] = useState(0);
  if (!list.length) return null;

  const act = async (q, what) => {
    setBusy(q.id);
    const first = firstOf(q.name);
    try {
      const d = await api('/landlord/requests/' + q.id + '/' + what, { method: 'POST' });
      if (what === 'accept') say(d.joined ? 'Accepted. ' + first + ' is now your tenant on AGENTX.' : 'Accepted. We texted ' + first + ' a link to join. It works until ' + fmtD(new Date(d.until)) + '.');
      else if (what === 'decline') say('Declined. We texted ' + first + ' to let them know.');
      else say('New link texted to ' + first + '. It works until ' + fmtD(new Date(d.until)) + '.');
      await onChange();
    } catch (e) {
      say(e.message);
      if (e.code === 'plan_paused') nav('/landlord/plan', { state: { pay: 'plan' } });
    } finally {
      setBusy(0);
    }
  };

  return (
    <div className="card bq-card">
      <div className="bq-head">
        <b>Room requests</b>
        <small>People who booked a room. {readOnly ? 'Pay your plan to answer them.' : 'Accept to send them a link to join.'}</small>
      </div>
      {readOnly && (
        <div className="bq-pay">
          <span>
            <b>Pay your plan to answer</b>
            <small>Your account is read only until you pay.</small>
          </span>
          <button className="btn pri sm" onClick={() => nav('/landlord/plan', { state: { pay: 'plan' } })}>
            Pay GH₵49
          </button>
        </div>
      )}
      {list.map((q) => {
        const waiting = !q.tenant_id;
        const status = waiting
          ? (q.kind === 'movein' ? 'Says they moved in · ' : 'Waiting for you · ') + ago(q.created_at)
          : q.expired
            ? 'Link expired on ' + fmtD(new Date(q.link_until))
            : 'Link sent · works until ' + fmtD(new Date(q.link_until));
        return (
          <div key={q.id} className="bq-row">
            <span className="bq-av">{initialsOf(q.name)}</span>
            <span className="bq-who">
              <b>{q.name}</b>
              <small>
                {showPhone(q.phone)} · {q.type} · {q.area}
              </small>
              <small className={'bq-st' + (waiting ? '' : q.expired ? ' off' : ' ok')}>{status}</small>
            </span>
            {!readOnly && <span className="bq-acts">
              {waiting && (
                <>
                  <button className="btn ghost sm" onClick={() => act(q, 'decline')} disabled={busy === q.id}>
                    Decline
                  </button>
                  <button className="btn pri sm" onClick={() => act(q, 'accept')} disabled={busy === q.id}>
                    Accept
                  </button>
                </>
              )}
              {q.expired && (
                <button className="btn sec sm" onClick={() => act(q, 'resend')} disabled={busy === q.id}>
                  Send a new link
                </button>
              )}
            </span>}
          </div>
        );
      })}
    </div>
  );
}
