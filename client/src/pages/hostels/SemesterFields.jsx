import { useState } from 'react';
import Icon from '../../components/Icon.jsx';

// "2026/27 · Semester 1"
export const semLabel = (y, n) => y + '/' + String(y + 1).slice(-2) + ' · Semester ' + n;
const iso = (d) => d.toISOString().slice(0, 10);

// the semester we are in now: Aug to 15 Dec is Semester 1, 16 Dec to May is Semester 2, June and July the coming Semester 1
export function semNow(d = new Date()) {
  const y = d.getFullYear();
  const m = d.getMonth();
  if (m >= 7 && !(m === 11 && d.getDate() > 15)) return { year: y, no: 1 };
  if (m === 11) return { year: y, no: 2 };
  if (m <= 4) return { year: y - 1, no: 2 };
  return { year: y, no: 1 };
}

// the academic years to pick from: last year, this one and next
export const semYears = () => {
  const d = new Date();
  const y = d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1;
  return [y - 1, y, y + 1];
};

// the usual end: 15 December for Semester 1, 31 May the next year for Semester 2
export const usualEnd = (year, no) => (no === 2 ? Number(year) + 1 + '-05-31' : year + '-12-15');

// "15 December 2026"
export const dayText = (s) =>
  new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

// what's wrong with the semester picked, with the field it is about (the server checks the same)
export function semProblem(v) {
  const today = iso(new Date());
  if (v.start && v.end && v.end <= v.start) return ['The semester must end after it starts', 'semEnd'];
  if (v.end && v.end <= today) return ['The semester end date must be in the future', 'semEnd'];
  if (v.end) {
    const max = new Date((v.start || today) + 'T00:00:00Z');
    max.setUTCMonth(max.getUTCMonth() + 7);
    if (v.end > iso(max)) return ['A semester can be at most 7 months long. Check the end date.', 'semEnd'];
  }
  return null;
}

// the semester they are in now: year, Semester 1 or 2, and optional start and end dates (only the dates for the next semester)
export default function SemesterFields({ v, set, locked, datesOnly }) {
  return (
    <div className="hs-semf">
      {!datesOnly && (
        <div className="hs-semrow">
          <label className="hs-f">
            <span className="lbl">Academic year</span>
            <select className="in" value={v.year} disabled={locked} onChange={(e) => set({ year: Number(e.target.value) })}>
              {[...new Set([...semYears(), v.year])].sort().map((y) => (
                <option key={y} value={y}>
                  {y}/{String(y + 1).slice(-2)}
                </option>
              ))}
            </select>
          </label>
          <div className="hs-f">
            <span className="lbl">Semester</span>
            <div className="segs">
              {[1, 2].map((n) => (
                <button key={n} type="button" className={'seg' + (v.no === n ? ' on' : '')} disabled={locked} onClick={() => set({ no: n })}>
                  Semester {n}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <div className="hs-semrow">
        <label className="hs-f">
          <span className="lbl">Semester started (optional)</span>
          <input className="in" type="date" value={v.start} onChange={(e) => set({ start: e.target.value })} />
        </label>
        <label className="hs-f" data-err="semEnd">
          <span className="lbl">Semester ends (optional)</span>
          <input className="in" type="date" value={v.end} onChange={(e) => set({ end: e.target.value })} />
        </label>
      </div>
      <small className="hs-note">Note: If the start and end dates are not set, the semester ends on {dayText(usualEnd(v.year, v.no))} by default.</small>
    </div>
  );
}

// the manager fixes this semester: year and number only in the free first semester, the dates any time
export function SemesterSheet({ h, run, say, onClose }) {
  const s = h.sem;
  const [v, setV] = useState({
    year: s.year,
    no: s.no,
    start: s.start || '',
    end: s.end || '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = !h.trial;
  const save = async () => {
    const bad = semProblem(v);
    if (bad) return setErr(bad[0]);
    setErr('');
    setBusy(true);
    try {
      await run('/semester', 'PATCH', {
        sem_year: v.year,
        sem_no: v.no,
        sem_start: v.start,
        sem_end: v.end,
      });
      say('Semester saved: ' + semLabel(v.year, v.no) + '.');
      onClose();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="hs-modal-bg" onClick={onClose}>
      <div className="hs-modal hs-sempop" role="dialog" aria-modal="true" aria-label="Edit semester" onClick={(e) => e.stopPropagation()}>
        <div className="hs-mh">
          <b>Edit semester</b>
          <button className="ib gh" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <small className="hs-note">
          {locked
            ? 'The year and semester are set once your first semester is over. You can still change the dates.'
            : 'Fix the year or semester while your first semester is free. Bills and prices stay the same.'}
        </small>
        <SemesterFields v={v} set={(o) => setV((x) => ({ ...x, ...o }))} locked={locked} />
        {err && <span className="err">{err}</span>}
        <div className="hs-so-f">
          <button className="btn ghost grow" onClick={onClose}>
            Cancel
          </button>
          <button className="btn grow hs-btn" onClick={save} disabled={busy}>
            <Icon name="check" /> {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
