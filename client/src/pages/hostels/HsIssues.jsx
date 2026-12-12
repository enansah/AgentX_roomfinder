import { useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { hsAgo, hsRoomOf } from '../../lib/hostels.js';

const ST = { sent: ['New', 'warn'], seen: ['Seen', 'info'], fixed: ['Fixed', 'ok'] };

// Complaints tab: open and fixed complaints from students; mark as seen or fixed (the student is told)
export function IssuesTab({ h, run, say }) {
  const [show, setShow] = useState('open');
  const [busy, setBusy] = useState(false);
  const open = h.issues.filter((i) => i.status !== 'fixed');
  const fixed = h.issues.filter((i) => i.status === 'fixed');
  const rows = show === 'open' ? open : fixed;

  // who sent it: name and room, or "A student" once they have left
  const who = (i) => {
    const s = h.students.find((x) => String(x.id) === String(i.student_id));
    if (!s) return 'A student';
    const r = hsRoomOf(h, s);
    return s.name + (r ? ' · ' + r.name : '');
  };
  const mark = async (i, status) => {
    setBusy(true);
    try {
      await run('/issues/' + i.id, 'POST', { status });
      say(status === 'fixed' ? 'Marked as fixed. The student is told.' : 'Marked as seen. The student is told it is being handled.');
    } catch (e) {
      say(e.message);
    }
    setBusy(false);
  };

  return (
    <>
      <h2 className="hs-h2 hs-h2i hs-h2d">
        <span className="hs-h2-ic">
          <Icon name="flag" />
        </span>
        Complaints
      </h2>
      <div className="segs">
        {[
          ['open', 'Open ' + open.length, 'flag'],
          ['fixed', 'Fixed ' + fixed.length, 'check'],
        ].map(([k, label, ic]) => (
          <button key={k} className={'seg' + (show === k ? ' on' : '')} onClick={() => setShow(k)} aria-pressed={show === k}>
            <Icon name={ic} size={16} />
            {label}
          </button>
        ))}
      </div>
      <div className="hs-list hs-slist">
        {rows.map((i) => {
          const hours = i.fixed_at ? Math.max(1, Math.round((new Date(i.fixed_at) - new Date(i.created_at)) / 36e5)) : 0;
          return (
            <div key={i.id} className="hs-card hs-issue">
              <div className="hs-room-h">
                <b>{i.kind}</b>
                <span className={'hs-chip ' + ST[i.status][1]}>{ST[i.status][0]}</span>
              </div>
              <p>{i.text}</p>
              <span className="hs-meta">
                {who(i)} · {hsAgo(i.created_at)} {hours ? 'Fixed in ' + hours + ' h' : ''}
              </span>
              {i.status !== 'fixed' && (
                <div className="hs-row">
                  {i.status === 'sent' && (
                    <button className="btn ghost sm" onClick={() => mark(i, 'seen')} disabled={busy}>
                      Mark as seen
                    </button>
                  )}
                  <button className="btn sm hs-btn" onClick={() => mark(i, 'fixed')} disabled={busy}>
                    Mark as fixed
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {!rows.length && <p className="hs-empty">Nothing here.</p>}
      </div>
    </>
  );
}
