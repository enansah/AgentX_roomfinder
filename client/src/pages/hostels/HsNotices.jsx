import { useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { hsAgo, hsRecipients } from '../../lib/hostels.js';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0) + '%';

// one notice: the text, who it went to, when, and how many have seen it
export function noticeRow(h, n) {
  const to = hsRecipients(h, n.to_block).length;
  return {
    text: n.text,
    toText: n.to_block === 'all' ? 'Everyone' : 'Block ' + n.to_block,
    ago: hsAgo(n.created_at),
    seen: 'Seen by ' + n.seen + ' of ' + to,
    bar: pct(n.seen, to),
  };
}
export const NoticeCard = ({ h, n }) => {
  const v = noticeRow(h, n);
  return (
    <div className="hs-card hs-notice">
      <p>{v.text}</p>
      <span className="hs-meta">
        {v.toText} · {v.ago} · {v.seen}
      </span>
      <span className="hs-bar2">
        <span style={{ width: v.bar }} />
      </span>
    </div>
  );
};

// Notices tab: write a notice to everyone or one block, in the app or by SMS too, and the list
export function NoticesTab({ h, run, say }) {
  const [text, setText] = useState('');
  const [to, setTo] = useState('all');
  const n = hsRecipients(h, to).length;
  const left = h.sms.left;
  const [via, setVia] = useState(left >= Math.max(1, h.students.length) ? 'sms' : 'app');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const blocks = [...new Set(h.rooms.map((r) => r.block))];
  const short = via === 'sms' && left < n;
  const isMgr = h.role === 'manager';

  const send = async () => {
    const t = text.trim();
    if (!t) return setErr('Write the notice first');
    if (via === 'sms' && left < n) return setErr('Not enough SMS. You need ' + n + ' and have ' + left + '. Buy more SMS or send in the app.');
    setBusy(true);
    setErr('');
    try {
      const d = await run('/notices', 'POST', { text: t, to, sms: via === 'sms' });
      setText('');
      say(
        'Notice sent to ' +
          d.n +
          (d.n === 1 ? ' student' : ' students') +
          (via === 'sms' ? ' in the app and by SMS. ' + d.left + ' SMS left.' : ' in the app.'),
      );
    } catch (e) {
      setErr(e.message);
    }
    setBusy(false);
  };

  return (
    <>
      <h2 className="hs-h2 hs-h2i hs-h2d">
        <span className="hs-h2-ic">
          <Icon name="bell" />
        </span>
        Notices
      </h2>
      {!h.can.notices && (
        <div className="hs-card hs-nopost">
          <small className="hs-note">Your manager has turned off posting notices for you. You can still read them here.</small>
        </div>
      )}
      {h.can.notices && (
        <div className="hs-card hs-compose">
          <textarea
            className="in"
            rows="3"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write a notice, e.g. Water off on Saturday from 10am"
            style={{ resize: 'none' }}
            aria-label="Notice"
          />
          <div className="segs">
            {['all', ...blocks].map((b) => (
              <button key={b} className={'seg' + (to === b ? ' on' : '')} onClick={() => setTo(b)} aria-pressed={to === b}>
                {b === 'all' ? 'Everyone · ' + h.students.length : 'Block ' + b + ' · ' + hsRecipients(h, b).length}
              </button>
            ))}
          </div>
          <div className="hs-via">
            <span className="lbl">Send by</span>
            <div className="segs">
              {[
                ['app', 'In the app', 'bell'],
                ['sms', 'App + SMS', 'phone'],
              ].map(([k, label, ic]) => (
                <button key={k} className={'seg' + (via === k ? ' on' : '')} onClick={() => setVia(k)} aria-pressed={via === k}>
                  <Icon name={ic} size={16} />
                  {label}
                </button>
              ))}
            </div>
          </div>
          {via === 'sms' && (
            <div className={'hs-smsm' + (short ? ' low' : '')}>
              <span className="hs-smsm-ic">
                <Icon name="chat" />
              </span>
              <span className="hs-smsm-t">
                <b>{left} SMS left this semester</b>
                <small>
                  {short
                    ? 'Needs ' + n + ' SMS, one per student. You have ' + left + '. Buy more or send in the app.'
                    : 'Uses ' + n + ' SMS, one per student. It also shows in the app.'}
                </small>
                <span className="hs-smsm-bar">
                  <span style={{ width: pct(left, h.sms.incl + h.sms.extra) }} />
                </span>
              </span>
              {isMgr && (
                <button className="btn ghost sm" onClick={() => say('Buying more SMS comes with the Plan page in the next part.')}>
                  Buy SMS
                </button>
              )}
            </div>
          )}
          <div className="hs-nt-go">
            <button className="btn hs-btn" onClick={send} disabled={busy}>
              <Icon name="bell" size={16} /> Send notice
            </button>
          </div>
          {err && <span className="err">{err}</span>}
        </div>
      )}
      {h.notices.map((x) => (
        <NoticeCard key={x.id} h={h} n={x} />
      ))}
      {!h.notices.length && <p className="hs-empty">No notices yet. Your first one goes to every student.</p>}
    </>
  );
}
