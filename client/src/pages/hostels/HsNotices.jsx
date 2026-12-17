import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../../components/Icon.jsx';
import { hsAgo, hsRecipients, hsToText } from '../../lib/hostels.js';
import { useBack } from '../../lib/back.js';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0) + '%';

// one notice: the text, who it went to, when, and how many have seen it
export function noticeRow(h, n) {
  const to = hsRecipients(h, n.to_block).length;
  return {
    text: n.text,
    toText: hsToText(n.to_block),
    ago: hsAgo(n.created_at),
    seen: 'Seen by ' + n.seen + ' of ' + to,
    bar: pct(n.seen, to),
  };
}
// onDelete (Notices tab, staff who may post): a bin button, then a Yes/No check before it goes
export const NoticeCard = ({ h, n, onDelete }) => {
  const v = noticeRow(h, n);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const del = async () => {
    setBusy(true);
    const ok = await onDelete(n);
    if (!ok) setBusy(false);
  };
  return (
    <div className={'hs-card hs-notice' + (onDelete ? ' hs-ndel' : '')}>
      {onDelete && !ask && (
        <button className="hs-nt-bin" onClick={() => setAsk(true)} aria-label="Delete this notice" title="Delete">
          <Icon name="trash" size={16} />
        </button>
      )}
      <p>{v.text}</p>
      <span className="hs-meta">
        {v.toText} · {v.ago} · {v.seen}
      </span>
      <span className="hs-bar2">
        <span style={{ width: v.bar }} />
      </span>
      {ask && (
        <div className="mo-ask">
          <span>
            Delete this notice? It leaves every student&apos;s list.{n.sms ? " SMS already sent can't be taken back." : " Phone alerts already sent can't be taken back."}
          </span>
          <div className="mo-btns">
            <button className="btn ghost sm" onClick={() => setAsk(false)} disabled={busy}>
              No
            </button>
            <button className="btn sm mo-yes" onClick={del} disabled={busy}>
              Yes, delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// the hostel's colours, for things drawn outside the page (pop-ups on document.body)
const hsVars = (el) => {
  const cs = el?.closest('.hs-root') && getComputedStyle(el.closest('.hs-root'));
  return cs ? { '--hc': cs.getPropertyValue('--hc'), '--hg': cs.getPropertyValue('--hg') || undefined } : undefined;
};

// the floating list of blocks: under the button, or above it when there is no room below; never cut off by the card
function BlockPick({ btn, blocks, h, pick, setPick, onClose }) {
  const [at, setAt] = useState(null);
  useBack(onClose, true);
  useLayoutEffect(() => {
    const place = () => {
      const b = btn.current?.getBoundingClientRect();
      if (!b) return;
      const vh = window.innerHeight,
        want = 5 * 48 + 100,
        below = vh - b.bottom - 12,
        above = b.top - 12;
      const up = below < Math.min(want, 200) && above > below;
      const w = Math.min(Math.max(b.width, 240), window.innerWidth - 16);
      const left = Math.min(Math.max(8, b.left), window.innerWidth - w - 8);
      setAt(up ? { left, width: w, bottom: vh - b.top + 8, maxH: Math.min(want, above) } : { left, width: w, top: b.bottom + 8, maxH: Math.min(want, below) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => (window.removeEventListener('resize', place), window.removeEventListener('scroll', place, true));
  }, [btn]);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  if (!at) return null;
  const flip = (b) => setPick(pick.includes(b) ? pick.filter((x) => x !== b) : [...pick, b].sort());
  return createPortal(
    <div className="hs-na-layer" style={hsVars(btn.current)}>
      <button className="hs-na-bg" onClick={onClose} aria-label="Close the list" />
      <div
        className={'hs-na-pop hs-na-float hs-bk-pop' + (at.bottom != null ? ' up' : '')}
        style={{ left: at.left, width: at.width, top: at.top, bottom: at.bottom }}
        role="dialog"
        aria-label="Pick blocks"
      >
        <b className="hs-bk-h">Send to blocks</b>
        <div className={'hs-bk-list' + (blocks.length > 5 ? ' scroll' : '')} style={{ maxHeight: Math.max(96, Math.min(5 * 48, at.maxH - 100)) }}>
          {blocks.map((b) => (
            <button key={b} className={'hs-bk' + (pick.includes(b) ? ' on' : '')} onClick={() => flip(b)} aria-pressed={pick.includes(b)}>
              <span className="hs-bk-box">{pick.includes(b) && <Icon name="check" size={14} />}</span>
              <span className="hs-grow">Block {b}</span>
              <small>{hsRecipients(h, b).length}</small>
            </button>
          ))}
        </div>
        <button className="btn hs-btn sm block hs-bk-done" onClick={onClose}>
          Done
        </button>
      </div>
    </div>,
    document.body,
  );
}

// Notices tab: write a notice to everyone or one block, in the app or by SMS too, and the list
export function NoticesTab({ h, run, say, onBuy }) {
  const [text, setText] = useState('');
  const [pick, setPick] = useState([]); // blocks picked; none = everyone
  const to = pick.length ? pick.join(',') : 'all';
  const [bkOpen, setBkOpen] = useState(false);
  const bkBtn = useRef(null);
  const closeBk = useRef(() => setBkOpen(false)).current;
  const n = hsRecipients(h, to).length;
  const left = h.sms.left;
  const [via, setVia] = useState(left >= Math.max(1, h.students.length) ? 'sms' : 'app');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const blocks = [...new Set(h.rooms.map((r) => r.block))].sort();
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
      setPick([]);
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
  // take back a notice sent by mistake
  const remove = async (x) => {
    try {
      await run('/notices/' + x.id, 'DELETE');
      say('Notice deleted');
      return true;
    } catch (e) {
      say(e.message);
      return false;
    }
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
            <button className={'seg' + (!pick.length ? ' on' : '')} onClick={() => setPick([])} aria-pressed={!pick.length}>
              Everyone · {h.students.length}
            </button>
            {blocks.length > 0 && (
              <button
                ref={bkBtn}
                className={'seg hs-bk-btn' + (pick.length ? ' on' : '')}
                onClick={() => setBkOpen(!bkOpen)}
                aria-expanded={bkOpen}
                aria-haspopup="dialog"
              >
                {pick.length ? hsToText(to) + ' · ' + n : 'Select block'}
                <Icon name="down" size={14} />
              </button>
            )}
          </div>
          {bkOpen && <BlockPick btn={bkBtn} blocks={blocks} h={h} pick={pick} setPick={setPick} onClose={closeBk} />}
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
                <button className="btn ghost sm" onClick={onBuy}>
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
        <NoticeCard key={x.id} h={h} n={x} onDelete={h.can.notices ? remove : null} />
      ))}
      {!h.notices.length && <p className="hs-empty">No notices yet. Your first one goes to every student.</p>}
    </>
  );
}
