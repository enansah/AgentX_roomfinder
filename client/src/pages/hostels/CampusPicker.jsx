import { useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import ClearX from '../../components/ClearX.jsx';
import { REGIONS } from '../../lib/roomForm.js';
import { HS_DIR, HS_TYPES, hsTypeName } from '../../lib/hostels.js';
import { useBack } from '../../lib/back.js';
import { rank, didYouMean } from '../../lib/guess.js';

// Pick the school a hostel is near: search, filter by kind, or add a school that isn't listed
// onPick({ name, type, lat, lng, added }). With counts (Find a hostel) it is "Pick a campus", shows hostels per school and has no Add.
export default function CampusPicker({ value, onPick, onClose, counts }) {
  // phone Back closes it
  useBack(onClose);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [adding, setAdding] = useState(false);
  const [add, setAdd] = useState({ name: '', town: '', region: '' });
  const [err, setErr] = useState('');

  // close with the Esc key
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // closest schools first; small spelling slips still match, and a guess when nothing does
  const ofType = HS_DIR.filter((c) => !type || c.type === type);
  const found = q.trim() ? rank(q, ofType, (c) => c.name + ' ' + c.short) : ofType;
  const guess = found.length
    ? ''
    : didYouMean(
        q,
        ofType.flatMap((c) => [c.short, c.name]),
      );

  // a new school goes in the middle of its region until our team checks it
  const saveAdd = () => {
    const name = add.name.trim(),
      town = add.town.trim();
    if (!name) return setErr("Enter the school's full name");
    if (!town) return setErr('Enter the town');
    if (!REGIONS[add.region]) return setErr('Pick the region');
    const [lat, lng] = REGIONS[add.region];
    onPick({ name: name + ', ' + town, type: 'other', lat, lng, added: true });
  };

  return (
    <div className="hs-modal-bg" onClick={onClose}>
      <div className="hs-modal hs-cp" role="dialog" aria-modal="true" aria-label="Pick a school" onClick={(e) => e.stopPropagation()}>
        <div className="hs-mh">
          <b>{counts ? 'Pick a campus' : 'Which school is your hostel near?'}</b>
          <button className="ib gh" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {!adding ? (
          <>
            <span className="hs-fx-q">
              <Icon name="search" size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a university, college or nursing school" autoFocus />
              <ClearX value={q} onClear={() => setQ('')} />
            </span>
            <div className="hs-fx-camp">
              {[['', 'All', 'list'], ...HS_TYPES.map((t) => [t[0], t[2], t[3]])].map(([k, label, ic]) => (
                <button key={k} className={'seg' + (type === k ? ' on' : '')} onClick={() => setType(k)}>
                  <Icon name={ic} size={16} />
                  {label}
                </button>
              ))}
            </div>
            <div className="hs-cplist">
              {found.slice(0, 40).map((c) => (
                <button key={c.name} className={'hs-cprow' + (value === c.name ? ' on' : '')} onClick={() => onPick(c)}>
                  <Icon name="school" />
                  <span className="hs-grow">
                    <b>{c.name}</b>
                    <small>
                      {hsTypeName(c.type)}
                      {counts?.[c.name] ? ' · ' + counts[c.name] + (counts[c.name] === 1 ? ' hostel' : ' hostels') : ''}
                    </small>
                  </span>
                </button>
              ))}
              {!found.length &&
                (guess ? (
                  <button className="hs-cprow hs-dym" onClick={() => setQ(guess)}>
                    <Icon name="search" />
                    <span className="hs-grow">
                      <b>Did you mean {guess}?</b>
                      <small>Tap to search for it</small>
                    </span>
                  </button>
                ) : (
                  <p className="hs-empty">No result found</p>
                ))}
              {found.length > 40 && <small className="hs-note">Keep typing to see more schools.</small>}
            </div>
            {!counts && (
              <button className="winv" onClick={() => (setAdding(true), setAdd({ name: q.trim(), town: '', region: '' }), setErr(''))}>
                <Icon name="plus" size={16} />
                <span>
                  My school isn&apos;t listed. <b>Add it</b>
                </span>
              </button>
            )}
          </>
        ) : (
          <>
            <label className="hs-f">
              <span className="lbl">School&apos;s full name</span>
              <input
                className="in"
                value={add.name}
                onChange={(e) => setAdd({ ...add, name: e.target.value })}
                placeholder="e.g. St Joseph's College of Education"
              />
            </label>
            <label className="hs-f">
              <span className="lbl">Town</span>
              <input className="in" value={add.town} onChange={(e) => setAdd({ ...add, town: e.target.value })} placeholder="e.g. Bechem" />
            </label>
            <div className="hs-f">
              <span className="lbl">Region</span>
              <div className="segs hs-regs">
                {Object.keys(REGIONS).map((r) => (
                  <button key={r} className={'seg' + (add.region === r ? ' on' : '')} onClick={() => setAdd({ ...add, region: r })}>
                    {r}
                  </button>
                ))}
              </div>
            </div>
            {err && <span className="err">{err}</span>}
            <small className="hs-note">Students see it once our team has checked it.</small>
            <div className="hs-foot">
              <button className="btn ghost" onClick={() => (setAdding(false), setErr(''))}>
                Back
              </button>
              <button className="btn grow hs-btn" onClick={saveAdd}>
                Add school
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
