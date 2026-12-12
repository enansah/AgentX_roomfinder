import { useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { hsInitials, hsRoomOf } from '../../lib/hostels.js';
import { useBack } from '../../lib/back.js';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0) + '%';

// House rules tab: how many accepted, the list, add a rule, and who hasn't accepted yet
export function RulesTab({ h, run, say }) {
  const [text, setText] = useState('');
  const [na, setNa] = useState(false);
  useBack(() => setNa(false), na); // phone Back closes the list
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const isMgr = h.role === 'manager';
  const pending = h.students.filter((s) => !s.rules_at);
  const done = h.students.length - pending.length;

  const act = async (fn) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    }
    setBusy(false);
  };
  const add = () => {
    if (!text.trim()) return;
    act(async () => {
      await run('/rules', 'POST', { text });
      setText('');
      say('Rule added. Students see the updated rules in their Rules tab.');
    });
  };
  const remove = (r) =>
    act(async () => {
      await run('/rules/' + r.id, 'DELETE');
      say('Rule removed. Students see the updated rules in their Rules tab.');
    });
  const remind = () =>
    act(async () => {
      const d = await run('/rules/remind', 'POST');
      say('Reminder to accept the house rules sent to ' + d.n + ' students.');
    });

  return (
    <>
      <h2 className="hs-h2 hs-h2i hs-h2d">
        <span className="hs-h2-ic">
          <Icon name="shield" />
        </span>
        House rules
      </h2>
      <div className="hs-card hs-fees">
        <div>
          <small>Students must accept these before they get their room</small>
          <b>
            {done} of {h.students.length} students accepted
          </b>
        </div>
        <span className="hs-bar2 lg">
          <span style={{ width: pct(done, h.students.length) }} />
        </span>
      </div>
      <div className={'hs-list' + (h.rules.length > 6 ? ' hs-rl-scroll' : '')}>
        {h.rules.map((r, i) => (
          <div key={r.id} className="hs-srow">
            <span className="hs-num">{i + 1}</span>
            <span className="hs-grow">{r.text}</span>
            {isMgr && (
              <button className="ib gh" onClick={() => remove(r)} disabled={busy} aria-label="Remove rule">
                <Icon name="trash" size={18} />
              </button>
            )}
          </div>
        ))}
      </div>
      {isMgr && (
        <>
          <div className="hs-row">
            <input
              className="in"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
              placeholder="Add a rule, e.g. Gate closes at midnight"
              aria-label="New rule"
              maxLength={200}
            />
            <button className="btn sec" onClick={add} disabled={busy}>
              Add
            </button>
          </div>
          <small className="hs-note">Students see a new rule in their Rules tab. Nobody has to accept again.</small>
        </>
      )}
      {err && <span className="err">{err}</span>}
      {pending.length > 0 && (
        <div className="hs-na">
          <div className="hs-na-bar">
            <button className={'hs-na-btn' + (na ? ' on' : '')} onClick={() => setNa(!na)} aria-expanded={na}>
              <span className="hs-h2-ic">
                <Icon name="users" />
              </span>
              <span className="hs-grow">
                <b>Not accepted yet</b>
                <small>{na ? 'Tap outside to close' : 'Tap to see who'}</small>
              </span>
              <em>{pending.length}</em>
            </button>
            <button className="btn sec sm" onClick={remind} disabled={busy}>
              <Icon name="bell" size={16} /> Remind them
            </button>
          </div>
          {na && (
            <>
              <button className="hs-na-bg" onClick={() => setNa(false)} aria-label="Close the list" />
              <div className="hs-na-pop" role="dialog" aria-label="Students who have not accepted the rules">
                <div className="hs-na-list">
                  {pending.map((s) => (
                    <div key={s.id} className="hs-na-row">
                      <span className="hs-ava">{hsInitials(s.name)}</span>
                      <span className="hs-grow">
                        <b>{s.name}</b>
                        <small>Room {hsRoomOf(h, s)?.name}</small>
                      </span>
                      <span className="hs-chip warn">Not accepted</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
