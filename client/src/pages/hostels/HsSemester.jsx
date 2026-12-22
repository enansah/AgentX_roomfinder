import { useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { money } from '../../lib/rooms.js';
import { HS_PLANS, hsInitials, hsOwed, hsRoomOf } from '../../lib/hostels.js';
import { chargeOf, money2 } from '../../lib/plan.js';
import { cardText } from '../../components/RenewCard.jsx';
import { useBack } from '../../lib/back.js';
import SemesterFields, { semLabel, semProblem } from './SemesterFields.jsx';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0) + '%';
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const yy = (y) => y + '/' + String(y + 1).slice(-2);
// "Collected GH₵3,000 of GH₵9,000 · 4 students", or why it was cancelled
const recSum = (r, totals) =>
  r.cancelled
    ? 'Cancelled · its payments moved to ' + r.moved_to
    : (totals ? 'Collected ' + money(r.collected) + ' of ' + money(r.expected) + ' · ' : '') + plural(r.rows.length, 'student');

// Records by year: saved semesters grouped by academic year, newest first; tap one to open it
export function RecordsByYear({ h, onOpen }) {
  const [open, setOpen] = useState({});
  const totals = h.can.totals;
  const years = [...new Set(h.records.map((r) => r.year))].sort((a, b) => b - a);
  return (
    <>
      <h3 className="h3">Records by year</h3>
      <div className={'hs-yrs' + (years.length > 5 ? ' scroll' : '')}>
        {years.map((y) => {
          const list = h.records.filter((r) => r.year === y).sort((a, b) => b.sem_no - a.sem_no || new Date(b.ended_at) - new Date(a.ended_at));
          const live = list.filter((r) => !r.cancelled);
          const col = live.reduce((a, r) => a + r.collected, 0);
          const exp = live.reduce((a, r) => a + r.expected, 0);
          const op = !!open[y];
          return (
            <div key={y} className={'hs-yr' + (op ? ' open' : '')}>
              <button className="hs-yr-h hs-yr-tg" onClick={() => setOpen({ ...open, [y]: !op })} aria-expanded={op}>
                <span className="hs-yr-ic">
                  <Icon name="calendar" size={16} />
                </span>
                <span className="hs-grow">
                  <b>{yy(y)} academic year</b>
                  <small>
                    {plural(list.length, 'semester')}
                    {totals ? ' · Collected ' + money(col) + ' of ' + money(exp) : ''}
                  </small>
                </span>
                <Icon name="next" size={16} className="hs-yr-ch" />
              </button>
              {op && (
                <div className="hs-list">
                  {list.map((r) => (
                    <button key={r.id} className="hs-srow hs-hist" onClick={() => onOpen(r.id)}>
                      <span className="hs-grow">
                        <b>Semester {r.sem_no}</b>
                        <small>{recSum(r, totals)}</small>
                      </span>
                      <span className={'hs-chip' + (r.cancelled ? '' : r.owed ? ' warn' : ' ok')}>
                        {r.cancelled ? 'Cancelled' : r.owed ? (totals ? money(r.owed) + ' unpaid' : 'Some unpaid') : 'All paid'}
                      </span>
                      <Icon name="next" size={16} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

// a saved semester: totals, every student, and Reopen for the most recent one
export function RecordCard({ h, run, say, rid, onClose }) {
  // phone Back closes it
  useBack(onClose);
  const rec = h.records.find((r) => String(r.id) === String(rid));
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!rec) return null;
  const reopen = async () => {
    setBusy(true);
    setErr('');
    try {
      const d = await run('/semester/reopen', 'POST', { rid: rec.id });
      say(
        d.label +
          ' reopened. ' +
          (d.back ? (d.back === 1 ? '1 leaving student is back. ' : d.back + ' leaving students are back. ') : '') +
          (d.noBed ? d.noBed + (d.noBed === 1 ? ' of them needs' : ' of them need') + ' a new bed because theirs was taken. ' : '') +
          d.cancelled +
          ' is saved as cancelled.',
      );
      onClose();
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };
  const rows = [...rec.rows].sort((a, b) => b.owed - a.owed);

  return (
    <div className="hs-modal-bg" onClick={onClose}>
      <div className="hs-modal hs-cp" role="dialog" aria-modal="true" aria-label={rec.label} onClick={(e) => e.stopPropagation()}>
        <div className="hs-mh">
          <b>{rec.label}</b>
          <button className="ib gh" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {h.can.totals && (
          <div className="hs-card hs-fees">
            <div>
              <small>Collected</small>
              <b>{money(rec.collected)}</b>
              <small>
                of {money(rec.expected)} · {money(rec.owed)} unpaid
              </small>
            </div>
            <span className="hs-bar2 lg">
              <span style={{ width: pct(rec.collected, rec.expected) }} />
            </span>
          </div>
        )}
        <small className="hs-note">
          {rec.cancelled
            ? 'This semester was cancelled when ' + rec.moved_to + ' was reopened. Its payments moved there.'
            : 'Saved when the semester ended. This record cannot be changed.'}
        </small>
        {rec.can_reopen &&
          (ask ? (
            <div className="mo-ask">
              <b>Reopen {rec.label}?</b>
              <span>
                {h.semester} will be cancelled and kept in Records by year. Payments recorded in it move back to {rec.label}. Students who left come back to
                their beds. New students, notices and other changes stay.
              </span>
              <div className="mo-btns">
                <button className="btn ghost sm" onClick={() => setAsk(false)}>
                  Cancel
                </button>
                <button className="btn sm mo-yes" onClick={reopen} disabled={busy}>
                  Reopen semester
                </button>
              </div>
            </div>
          ) : (
            <button className="btn sec block" onClick={() => setAsk(true)}>
              <Icon name="calendar" size={16} /> Reopen this semester
            </button>
          ))}
        {err && <span className="err">{err}</span>}
        <div className="hs-cplist">
          {rows.map((r, i) => (
            <div key={i} className="hs-srow">
              <span className="hs-ava">{hsInitials(r.name)}</span>
              <span className="hs-grow">
                <b>
                  {r.name}
                  {r.left && <span className="hs-chip hs-left">Left</span>}
                </b>
                <small>
                  {r.room} · Paid {money(r.paid)} of {money(r.due)}
                </small>
              </span>
              <b className={r.owed ? 'hs-owe' : 'hs-paidok'}>{r.owed ? money(r.owed) : 'Paid'}</b>
            </div>
          ))}
          {!rows.length && <p className="hs-empty">No students in this semester.</p>}
        </div>
      </div>
    </div>
  );
}

// Semester: what is running, who is coming back, ask everyone, end the semester, and Records by year
export function SemesterTab({ h, run, say, onRecord, onBill }) {
  const isMgr = h.role === 'manager';
  const [ask, setAsk] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  // the next semester follows this one (Semester 1 → 2, Semester 2 → Semester 1 of the next year); its dates are optional
  const next = h.sem.no === 1 ? { year: h.sem.year, no: 2 } : { year: h.sem.year + 1, no: 1 };
  const [dates, setDates] = useState({ start: '', end: '' });
  const nv = { ...next, ...dates };
  const [err, setErr] = useState('');
  const planNext = Math.max(0, HS_PLANS[h.plan_next || h.plan].per * h.rooms.reduce((a, r) => a + r.beds, 0) - h.plan_info.credit); // the next plan bill, less what is already paid
  const S = h.students;
  const yes = S.filter((s) => s.coming_back === 'yes');
  const no = S.filter((s) => s.coming_back === 'no');
  const none = S.filter((s) => !s.coming_back);
  const stayOwe = S.filter((s) => s.coming_back !== 'no').reduce((a, s) => a + hsOwed(s), 0);
  const leaveOwe = no.reduce((a, s) => a + hsOwed(s), 0);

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
  const askAll = () =>
    act(async () => {
      const d = await run('/semester/ask', 'POST');
      say('Asked all ' + plural(d.n, 'student') + ' by app and SMS. ' + d.left + ' SMS left.');
    });
  const end = () => {
    const bad = semProblem(nv);
    if (bad) return setErr(bad[0]);
    return act(async () => {
      const d = await run('/semester/end', 'POST', { sure: true, sem_start: dates.start, sem_end: dates.end });
      setDates({ start: '', end: '' });
      setAsk(false);
      setSure(false);
      say('New semester started. ' + plural(d.left, 'student') + ' removed, ' + plural(d.left, 'bed') + ' free.');
      // the plan bill for the new one, unless the saved card paid it
      if (d.hostel?.plan_info?.paused) onBill?.();
    });
  };

  return (
    <>
      <h2 className="hs-h2 hs-h2i hs-h2d">
        <span className="hs-h2-ic">
          <Icon name="calendar" />
        </span>
        Semester
      </h2>
      <div className="hs-card hs-fees">
        <div>
          <small>Now running</small>
          <b>{h.sem.label}</b>
        </div>
      </div>
      <div className="hs-kpis three">
        {[
          ['Coming back', 'check', yes.length],
          ['Leaving', 'logout', no.length],
          ['No answer', 'info', none.length],
        ].map(([k, ic, v]) => (
          <div key={k} className="hs-kpi">
            <span className="hs-kpi-i">
              <Icon name={ic} size={16} />
            </span>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      {isMgr && (
        <button className={'btn sec block' + (h.sem.asked ? '' : ' hs-flash')} onClick={askAll} disabled={busy}>
          <Icon name="bell" size={16} /> Ask everyone: coming back next year?
        </button>
      )}

      {/* tablet and PC: the boxes above stay put while the rest scrolls */}
      <div className="hs-ovlist pin-fill">
        {/* students leaving when this semester ends */}
        {no.length > 0 && (
          <div className="hs-card hs-leave">
            <div className="hs-yr-h">
              <span className="hs-yr-ic">
                <Icon name="logout" size={16} />
              </span>
              <span className="hs-grow">
                <b>Leaving at the end of this semester</b>
                <small>{plural(no.length, 'student')} · their beds free up when the semester ends</small>
              </span>
            </div>
            <div className="hs-chips wrap">
              {no.map((s) => (
                <span key={s.id} className="hs-chip">
                  {s.name} · {hsRoomOf(h, s) ? hsRoomOf(h, s).name + ' · bed ' + s.bed : 'no bed'}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* end the semester: check first */}
        {isMgr && !ask && (
          <button className="btn block hs-btn" onClick={() => (setAsk(true), setSure(false))}>
            <Icon name="calendar" size={16} /> End semester and start the next
          </button>
        )}
        {isMgr && ask && (
          <div className="mo-ask hs-semwarn">
            <b className="hs-semwarn-h">
              <Icon name="info" size={16} /> Check before you end this semester
            </b>
            <span>
              End only when the semester is over. Leaving students are removed and fees reset for those who stay. You can reopen it from Records by year.
            </span>
            <span>
              {no.length ? plural(no.length, 'leaving student') + ' removed, beds freed.' : 'No one leaving.'}{' '}
              {yes.length + none.length ? 'Fees reset for ' + plural(yes.length + none.length, 'student') + '. ' : ''}Saved under {yy(h.sem.year)} in Records by year.
              {stayOwe ? ' ' + money(stayOwe) + ' still unpaid by students who stay moves to the new semester as old debt.' : ''}
              {leaveOwe ? ' ' + money(leaveOwe) + ' owed by leaving students stays on the record.' : ''}
            </span>
            {/* a saved card pays the new semester straight away */}
            {h.card?.on && (
              <span>
                Your {cardText(h.card)} then pays about {money2(planNext + chargeOf(planNext))} for the next semester. You can turn this off on the Plan page.
              </span>
            )}
            {/* the next semester's dates, optional */}
            <div className="hs-f hs-nextsem">
              <span className="lbl">Dates for the next semester, {semLabel(next.year, next.no)}</span>
              <SemesterFields datesOnly v={nv} set={(o) => setDates((x) => ({ ...x, ...o }))} />
            </div>
            <button className={'hs-agree hs-keep' + (sure ? ' on' : '')} onClick={() => setSure(!sure)} role="checkbox" aria-checked={sure}>
              <span className="hs-tick">
                <Icon name="check" size={16} />
              </span>
              <span className="hs-keep-t">I have checked that this semester is really over</span>
            </button>
            <div className="mo-btns">
              <button className="btn ghost sm" onClick={() => (setAsk(false), setSure(false))}>
                Not yet
              </button>
              <button className="btn sm mo-yes" onClick={end} disabled={!sure || busy}>
                End semester
              </button>
            </div>
          </div>
        )}
        {err && <span className="err">{err}</span>}

        {(isMgr || h.can.fees) && h.records.length > 0 && <RecordsByYear h={h} onOpen={onRecord} />}
      </div>
    </>
  );
}
