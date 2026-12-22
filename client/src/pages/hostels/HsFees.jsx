import { useState } from 'react';
import Icon from '../../components/Icon.jsx';
import PayoutFields, { PayoutCode, payoutBody, payoutStart } from '../../components/PayoutFields.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { usePayoutCode } from '../../lib/usePayoutCode.js';
import { networkFor, payoutLine } from '../../lib/payout.js';
import { money } from '../../lib/rooms.js';
import { hsAgo, hsDue, hsInitials, hsOwed, hsRoomOf } from '../../lib/hostels.js';
import { RecordsByYear } from './HsSemester.jsx';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0) + '%';

// fee totals for the hostel: what's expected, collected and owed
export function feeTotals(h) {
  const expected = h.students.reduce((a, s) => a + hsDue(s), 0);
  const collected = h.students.reduce((a, s) => a + Math.min(s.paid, hsDue(s)), 0);
  const owing = h.students.filter((s) => hsOwed(s) > 0);
  return { expected, collected, owing, owed: owing.reduce((a, s) => a + hsOwed(s), 0) };
}

// Fees tab: totals, where fees are paid to, how students pay, and who owes
export function FeesTab({ h, run, say, onOpen, onRecord }) {
  const { user } = useAuth();
  const isMgr = h.role === 'manager';
  const { expected, collected, owing, owed } = feeTotals(h);
  const debt = h.students.reduce((a, s) => a + (s.debt || 0), 0);
  const [open, setOpen] = useState(false);
  const [po, setPo] = useState(null); // payout form while changing it
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const editing = isMgr && (po || !h.payout);
  const v = po || payoutStart(h.payout, user.phone, networkFor);
  const step = usePayoutCode((x) => run('/payout/code', 'POST', { ...payoutBody(v), ...x })); // a code before it is saved
  const rows = [...owing].sort((a, b) => hsOwed(b) - hsOwed(a));

  const act = async (fn) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
      say(e.message);
    }
    setBusy(false);
  };
  const savePo = () =>
    act(async () => {
      if (!step.sent) return step.ask();
      const d = await run('/payout', 'PUT', { ...payoutBody(v), ...step.body });
      setPo(null);
      step.reset();
      say('Saved. Fees paid in the app now go to ' + payoutLine(d.hostel.payout) + '.');
    });
  const setParts = (n) =>
    n !== h.pay_parts &&
    act(async () => {
      await run('/parts', 'PUT', { parts: n });
      say(n === 1 ? 'Students now pay in full.' : 'Students now pay in ' + n + ' parts.');
    });
  // a bank payment a student told us about: confirm it, or say it was not received
  const check = (c, ok) =>
    act(async () => {
      const d = await run('/claims/' + c.id, 'POST', { ok });
      say(
        ok
          ? money(d.amount) + ' from ' + d.first + ' confirmed and marked paid. Receipt sent by SMS.'
          : d.first + ' was told the payment was not found in your account.',
      );
    });
  const remind = (s) =>
    act(async () => {
      const d = await run('/remind', 'POST', s ? { sid: s.id } : {});
      const who = s ? s.name.split(' ')[0] : d.n + (d.n === 1 ? ' student' : ' students');
      say(
        d.sms
          ? 'Fee reminder sent to ' + who + ' by SMS. ' + d.left + ' SMS left.'
          : h.plan_info.paused
            ? 'Your plan is unpaid, so the fee reminder went to ' + who + ' in the app only.'
            : 'Not enough SMS left, so the fee reminder went to ' + who + ' in the app only. Buy more SMS on the Plan page.',
      );
    });

  return (
    <>
      <h2 className="hs-h2 hs-h2i hs-h2d">
        <span className="hs-h2-ic">
          <Icon name="cash" />
        </span>
        Fees
      </h2>
      {/* porters only see the money collected when the manager allows it */}
      {h.can.totals && (
        <div className="hs-card hs-fees">
          <div>
            <small>Collected this semester</small>
            <b className="hs-cnt">{money(collected)}</b>
            <small>
              of {money(expected)} · {money(owed)} still owed
            </small>
            {debt > 0 && <small className="hs-debt">Includes {money(debt)} carried from last semester</small>}
          </div>
          <span className="hs-bar2 lg">
            <span style={{ width: pct(collected, expected) }} />
          </span>
        </div>
      )}

      {/* where fees paid in the app go */}
      <div className="hs-card hs-compose">
        <b>Where fees are paid to</b>
        {!editing && (
          <div className="hs-row">
            <span className="hs-grow">{payoutLine(h.payout)}</span>
            {isMgr && (
              <button className="btn sec sm" onClick={() => setPo(payoutStart(h.payout, user.phone, networkFor))}>
                Change
              </button>
            )}
          </div>
        )}
        {editing && (
          <>
            {step.sent ? <PayoutCode step={step} onError={setErr} /> : <PayoutFields v={v} set={(o) => setPo({ ...v, ...o })} />}
            {err && <span className="err">{err}</span>}
            <div className="hs-row">
              {(h.payout || step.sent) && (
                <button className="btn ghost sm" onClick={() => (step.sent ? step.reset() : setPo(null), setErr(''))}>
                  Cancel
                </button>
              )}
              <button className="btn sm hs-btn" onClick={savePo} disabled={busy}>
                {busy ? 'Please wait…' : step.sent ? 'Save' : 'Send code'}
              </button>
            </div>
          </>
        )}
      </div>

      <div className="hs-f">
        <span className="lbl">{h.pay_parts > 1 ? 'Students pay in ' + h.pay_parts + ' parts' : 'Students pay in full'}</span>
        <div className="segs">
          {[
            [1, 'In full', 'cash'],
            [2, '2 parts', 'half'],
            [3, '3 parts', 'thirds'],
          ].map(([n, label, ic]) => (
            <button
              key={n}
              className={'seg' + (h.pay_parts === n ? ' on' : '')}
              onClick={() => isMgr && setParts(n)}
              aria-pressed={h.pay_parts === n}
              disabled={!isMgr}
            >
              <Icon name={ic} size={16} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* bank payments students say they made: check the statement, then confirm */}
      {h.claims.length > 0 && (
        <>
          <h3 className="h3">Bank payments to confirm</h3>
          <small className="hs-note">Students say they paid into your bank account. Check your statement, then confirm.</small>
          <div className="hs-list">
            {h.claims.map((c) => (
              <div key={c.id} className="hs-srow">
                <span className="hs-ava">
                  {hsInitials(c.name)}
                  {c.photo_url && <img className="av-img" src={c.photo_url} alt="" />}
                </span>
                <span className="hs-grow">
                  <b>
                    {c.name} · {money(c.amount)}
                  </b>
                  <small>
                    Ref {c.ref} · {hsAgo(c.created_at)}
                    {c.via === 'transfer' ? ' · bank app transfer' : ''}
                    {c.slip_url && (
                      <>
                        {' · '}
                        <a href={c.slip_url} target="_blank" rel="noreferrer">
                          slip photo
                        </a>
                      </>
                    )}
                  </small>
                </span>
                <button className="btn ghost sm" onClick={() => check(c, false)} disabled={busy}>
                  Not received
                </button>
                <button className="btn sm hs-btn" onClick={() => check(c, true)} disabled={busy}>
                  <Icon name="check" size={16} /> Confirm
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {/* who owes: folds open; more than 5 scroll inside */}
      <div className={'hs-yr' + (open ? ' open' : '')}>
        <div className="hs-h2row">
          <button className="hs-yr-h hs-yr-tg hs-owes-tg" onClick={() => setOpen(!open)} aria-expanded={open}>
            <span className="hs-yr-ic">
              <Icon name="users" />
            </span>
            <span className="hs-grow">
              <b>Who owes</b>
              <small>
                {owing.length
                  ? owing.length + (owing.length === 1 ? ' student owes ' : ' students owe ') + money(owed) + ' · tap to see them'
                  : 'Everyone has paid'}
              </small>
            </span>
            <Icon name="down" />
          </button>
          {h.can.fees && owing.length > 0 && (
            <button className="btn sec sm" onClick={() => remind(null)} disabled={busy}>
              <Icon name="bell" size={16} /> Remind all
            </button>
          )}
        </div>
        {open && (
          <div className={'hs-list' + (owing.length > 5 ? ' hs-owes-scroll' : '')}>
            {rows.map((s) => (
              <div key={s.id} className="hs-srow">
                <span className="hs-ava">{hsInitials(s.name)}</span>
                <span className="hs-grow">
                  <b>{s.name}</b>
                  <small>
                    {hsRoomOf(h, s) ? hsRoomOf(h, s).name + ' · bed ' + s.bed : 'No bed yet'} · Paid {money(s.paid)} of {money(hsDue(s))}
                    {s.debt > 0 ? ' · ' + money(s.debt) + ' from last semester' : ''}
                  </small>
                </span>
                <b className="hs-owe">{money(hsOwed(s))}</b>
                {h.can.fees && (
                  <button className="btn ghost sm" onClick={() => remind(s)} disabled={busy}>
                    Remind
                  </button>
                )}
                <button className="btn sec sm" onClick={() => onOpen(s.id)}>
                  Record
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {!owing.length && (
        <p className="hs-empty">{h.students.length ? 'Everyone has paid. Well done.' : 'No students yet. Fees show here once you add students.'}</p>
      )}
      {h.records.length > 0 && <RecordsByYear h={h} onOpen={onRecord} />}
    </>
  );
}
