import { useState } from 'react';
import Icon from '../../components/Icon.jsx';
import ClearX from '../../components/ClearX.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import { anyPhoneOk, showPhone } from '../../lib/phone.js';
import { money } from '../../lib/rooms.js';
import { HS_HOW, hsAgo, hsFloorName, hsFreeBeds, hsHowName, hsInBed, hsInitials, hsOwed, hsRoomOf, hsWhere } from '../../lib/hostels.js';
import { useBack } from '../../lib/back.js';

const clean = (p) => String(p || '').replace(/\s/g, '');
const first = (n) => n.split(' ')[0];
const typePhone = showPhone; // a Ghana number as 024 123 4567, one from abroad as +44 7700 9001 23
const BAD_NUM = 'Enter their phone number. A Ghana number has 10 digits starting with 0.';
// the join SMS went to the number they have now
const linkSent = (s) => s.sent_to === s.phone;

// a student's picture or initials
const Ava = ({ s }) => (
  <span className="hs-ava">
    {hsInitials(s.name)}
    {s.photo_url && <img className="av-img" src={s.photo_url} alt="" />}
  </span>
);

// the tags on a student: fees, coming back, join SMS, a new name waiting
function Chips({ s }) {
  const owes = hsOwed(s) > 0;
  return (
    <span className="hs-chips">
      <span className={'hs-chip ' + (owes ? 'warn' : 'ok')}>{owes ? 'Owes ' + money(hsOwed(s)) : 'Paid up'}</span>
      {s.coming_back && <span className="hs-chip info">{s.coming_back === 'yes' ? 'Coming back' : 'Leaving'}</span>}
      {!s.joined && <span className={'hs-chip' + (linkSent(s) ? '' : ' warn')}>{linkSent(s) ? 'Invite sent' : 'Not invited yet'}</span>}
      {s.name_req && <span className="hs-chip warn">New name asked</span>}
    </span>
  );
}

// Students tab: add, the join SMS to everyone, search, filters and the list
// A bed request from the hostel's page: Decline, or Give bed (a free bed of the type asked for, else any free bed).
// On Overview the name stands alone; on Students it reads "… wants a bed".
export function BedRequest({ h, q, run, say, wide }) {
  const [busy, setBusy] = useState(false);
  const free = hsFreeBeds(h);
  const fb = free.find((b) => b.room.beds === q.beds) || free[0];
  const want = q.beds === 1 ? '1 in a room' : q.beds + ' in a room';
  const bedText = fb ? 'Room ' + fb.room.name + ', bed ' + fb.bed : 'No free bed';
  const first = q.name.split(' ')[0];
  const act = async (what) => {
    setBusy(true);
    try {
      const d = await run('/requests/' + q.id + '/' + what, 'POST');
      say(
        what === 'accept'
          ? first + ' gets room ' + d.room + ', bed ' + d.bed + '. SMS with the hostel code sent.'
          : 'Request declined. ' + first + ' gets an SMS.',
      );
    } catch (e) {
      say(e.message);
    }
    setBusy(false);
  };
  return (
    <div className="hs-card hs-req">
      <span className="hs-ava">?</span>
      <span className="hs-grow">
        {wide ? (
          <>
            <b>{q.name} wants a bed</b>
            <small>
              {typePhone(q.phone)} · {want} · Free: {bedText}
            </small>
          </>
        ) : (
          <>
            <b>{q.name}</b>
            <small>
              {typePhone(q.phone)} · wants {want} · {hsAgo(q.created_at)}
            </small>
            <small>Free: {bedText}</small>
          </>
        )}
      </span>
      <button className="btn ghost sm" onClick={() => act('decline')} disabled={busy}>
        Decline
      </button>
      {fb && h.can.add && (
        <button className="btn sm hs-btn" onClick={() => act('accept')} disabled={busy}>
          Give bed
        </button>
      )}
    </div>
  );
}

export function StudentsTab({ h, run, say, onAdd, onOpen }) {
  const [q, setQ] = useState('');
  const [flt, setFlt] = useState('all');
  const [busy, setBusy] = useState(false);
  const S = h.students;
  const owing = S.filter((s) => hsOwed(s) > 0);
  const notAccepted = S.filter((s) => !s.rules_at);
  const leaving = S.filter((s) => s.coming_back === 'no');
  const neverSent = S.filter((s) => !s.joined && s.sent_to === '');
  const canBulk = !h.join_bulk_at && neverSent.length > 0;
  const bulkDone = !!h.join_bulk_at && S.some((s) => !s.joined);
  const text = q.trim().toLowerCase();
  const rows = S.filter(
    (s) =>
      (flt === 'owe' ? hsOwed(s) > 0 : flt === 'rules' ? !s.rules_at : flt === 'leaving' ? s.coming_back === 'no' : true) &&
      (!text || s.name.toLowerCase().includes(text) || (hsRoomOf(h, s)?.name || '').toLowerCase().includes(text)),
  );

  const sendAll = async () => {
    setBusy(true);
    try {
      const n = neverSent.length;
      await run('/join-sms', 'POST');
      say(
        n === 1
          ? 'Join SMS with the hostel code ' + h.code + ' sent to ' + neverSent[0].name + '.'
          : 'Join SMS with the hostel code ' + h.code + ' sent to ' + n + " students. It can't be sent to everyone again.",
      );
    } catch (e) {
      say(e.message);
    }
    setBusy(false);
  };

  return (
    <>
      <div className="hs-h2row">
        <h2 className="hs-h2 hs-h2i hs-h2d">
          <span className="hs-h2-ic">
            <Icon name="users" />
          </span>
          Students
        </h2>
        {h.can.add && (
          <button className="btn sm hs-btn" onClick={() => onAdd()}>
            <Icon name="plus" size={16} /> Add a student
          </button>
        )}
      </div>
      {h.requests.map((q) => (
        <BedRequest key={q.id} h={h} q={q} run={run} say={say} wide />
      ))}
      {canBulk && (
        <div className="hs-card hs-bulk">
          <span className="hs-bulk-ic">
            <Icon name="chat" />
          </span>
          <span className="hs-grow">
            <b>
              {neverSent.length === 1
                ? 'Send the join SMS to ' + neverSent[0].name
                : 'Send the join SMS to ' + neverSent.length + ' students who have not joined'}
            </b>
            <small>It has the hostel code so they can join. It goes once.</small>
          </span>
          <button className="btn sm hs-btn" onClick={sendAll} disabled={busy}>
            {neverSent.length === 1 ? 'Send' : 'Send to all'}
          </button>
        </div>
      )}
      {bulkDone && (
        <small className="hs-note hs-bulk-done">
          Join SMS sent to {h.join_bulk_n} {h.join_bulk_n === 1 ? 'student' : 'students'} {hsAgo(h.join_bulk_at)}. It goes once. Students added later can be
          sent it from their card.
        </small>
      )}
      <span className="q-wrap">
        <input className="in" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or room" aria-label="Search students" />
        <ClearX value={q} onClear={() => setQ('')} />
      </span>
      <div className="segs">
        {[
          ['all', 'All ' + S.length, 'users'],
          ['owe', 'Owing ' + owing.length, 'cash'],
          ['rules', 'Rules not accepted ' + notAccepted.length, 'shield'],
          ['leaving', 'Leaving ' + leaving.length, 'logout'],
        ].map(([k, label, ic]) => (
          <button key={k} className={'seg' + (flt === k ? ' on' : '')} onClick={() => setFlt(k)} aria-pressed={flt === k}>
            <Icon name={ic} size={16} />
            {label}
          </button>
        ))}
      </div>
      <div className="hs-list hs-slist">
        {rows.map((s) => (
          <button key={s.id} className="hs-srow" onClick={() => onOpen(s.id)}>
            <Ava s={s} />
            <span className="hs-grow">
              <b>{s.name}</b>
              <small>{hsWhere(h, s)}</small>
              <Chips s={s} />
            </span>
          </button>
        ))}
      </div>
      {!rows.length && <p className="hs-empty">No students here yet.</p>}
    </>
  );
}

// rooms sit 2 to a row in the bed picker; at most 3 rows show (3 cards when narrow), the rest scroll
const roomHeight = (r) => {
  const n = Math.ceil(r.beds / 4);
  return 49 + n * 48 + (n - 1) * 6;
};

// Add a student: name, phone, a free bed (block, floor, room and bed) and the join SMS.
// With mover, it only picks a free bed for a student who has none.
export function AddStudent({ h, run, say, bed0, mover, onClose }) {
  const free = hsFreeBeds(h);
  const blocks = [...new Set(h.rooms.map((r) => r.block))];
  const start = bed0 || (free[0] ? { roomId: free[0].room.id, bed: free[0].bed } : null);
  const [f, setF] = useState({ name: '', phone: '', bed: start, invite: true, pick: '', block: '', floor: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (o) => setF((x) => ({ ...x, ...o }));
  const room = f.bed && h.rooms.find((r) => String(r.id) === String(f.bed.roomId));
  const flName = (r) => (blocks.length > 1 ? 'Block ' + r.block + ' · ' : '') + hsFloorName(r.floor);
  const freeIn = (rs) => free.filter((x) => rs.some((r) => r.id === x.room.id)).length;
  const bedsIn = (rs) => rs.reduce((a, r) => a + r.beds, 0);

  const [fb, ff] = String(f.floor).split('|');
  const title =
    f.pick === 'blocks'
      ? 'Choose a block'
      : f.pick === 'floors'
        ? blocks.length > 1
          ? 'Block ' + f.block + ' · choose a floor'
          : 'Choose a floor'
        : f.pick === 'rooms'
          ? flName({ block: fb, floor: Number(ff) })
          : mover
            ? 'Give ' + first(mover.name) + ' a bed'
            : 'Add a student';
  const choose = () => set(blocks.length > 1 ? { pick: 'blocks' } : { pick: 'floors', block: blocks[0] });
  const back = () => set({ pick: f.pick === 'rooms' ? 'floors' : f.pick === 'floors' && blocks.length > 1 ? 'blocks' : '' });
  // phone Back closes it, or goes back one level of the bed picker
  useBack(onClose);
  useBack(back, f.pick || false);
  const floorRooms = h.rooms.filter((r) => r.block + '|' + r.floor === f.floor);
  const one = floorRooms.slice(0, 3);
  const pairs = [0, 2, 4]
    .filter((i) => i < floorRooms.length)
    .map((i) => Math.max(roomHeight(floorRooms[i]), floorRooms[i + 1] ? roomHeight(floorRooms[i + 1]) : 0));
  const maxes = floorRooms.length
    ? {
        '--m1': one.reduce((a, r) => a + roomHeight(r), 0) + (one.length - 1) * 10 + 4 + 'px',
        '--m2': pairs.reduce((a, x) => a + x, 0) + (pairs.length - 1) * 10 + 4 + 'px',
      }
    : {};

  const save = async () => {
    if (mover) {
      if (!f.bed) return setErr('Pick a free bed');
      setBusy(true);
      setErr('');
      try {
        await run('/students/' + mover.id + '/bed', 'PATCH', { roomId: f.bed.roomId, bed: f.bed.bed });
        say(first(mover.name) + ' now has bed ' + f.bed.bed + ' in ' + room.name + '.');
        onClose();
      } catch (e) {
        setErr(e.message);
        setBusy(false);
      }
      return;
    }
    if (!f.name.trim()) return setErr("Enter the student's full name");
    if (!anyPhoneOk(f.phone)) return setErr(BAD_NUM);
    if (h.students.some((s) => s.phone === clean(f.phone))) return setErr('This number is already in the hostel');
    if (!f.bed) return setErr('Pick a free bed');
    setBusy(true);
    setErr('');
    try {
      const d = await run('/students', 'POST', { name: f.name, phone: clean(f.phone), roomId: f.bed.roomId, bed: f.bed.bed, invite: f.invite });
      say(
        d.noSms
          ? 'Student added. The SMS goes to Ghana numbers only, so give them the hostel code ' + h.code + '.'
          : f.invite
            ? 'Student added. SMS sent with the hostel code ' + h.code + '.'
            : 'Student added.',
      );
      onClose();
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="hs-modal-bg" onClick={onClose}>
      <div className="hs-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="hs-mh">
          {f.pick && (
            <button className="ib gh" onClick={back} aria-label="Back">
              <Icon name="back" />
            </button>
          )}
          <b>{title}</b>
          <button className="ib gh" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        {!f.pick && (
          <>
            {!mover && (
              <div className="hs-row">
                <input
                  className="in"
                  value={f.name}
                  onChange={(e) => set({ name: e.target.value })}
                  placeholder="Student's full name"
                  aria-label="Student's full name"
                />
                {/* a Ghana number by default; the flag picks another country */}
                <PhoneField className="hs-add-ph" label="" hint="" value={f.phone} onChange={(phone) => set({ phone })} placeholder="Phone number" world />
              </div>
            )}
            <div className="hs-f">
              <span className="lbl">Bed</span>
              <button className="hs-bp-cur" onClick={choose} disabled={!free.length && !f.bed}>
                <span className="hs-bp-ic">
                  <Icon name="door" />
                </span>
                <span className="hs-grow">
                  <b>{room ? 'Room ' + room.name + ' · bed ' + f.bed.bed : 'No bed chosen'}</b>
                  <small>
                    {room ? flName(room) + ' · ' + money(room.fee) + ' a bed' : free.length ? 'Choose a block, floor and bed' : 'Every bed is taken'}
                  </small>
                </span>
                <span className="hs-bp-chg">{room ? 'Change' : 'Choose'}</span>
              </button>
            </div>
            {/* the join SMS goes to Ghana numbers only; a student from abroad gets the hostel code from the manager */}
            {!mover && !f.phone.startsWith('+') && (
              <button className={'pm' + (f.invite ? ' on' : '')} onClick={() => set({ invite: !f.invite })} aria-pressed={f.invite}>
                <span style={{ flex: 1 }}>Send them the hostel code by SMS</span>
                <span className="hs-tick">
                  <Icon name="check" />
                </span>
              </button>
            )}
            {err && <span className="err">{err}</span>}
            <button className="btn block hs-btn" onClick={save} disabled={busy}>
              {mover ? 'Give this bed' : 'Add student'}
            </button>
          </>
        )}

        {/* the bed picker: blocks (when more than one), floors, then rooms and beds */}
        {f.pick === 'blocks' && (
          <>
            <small className="hs-note">Pick a block to see its floors.</small>
            <div className="hs-bp-list">
              {blocks.map((b) => {
                const rs = h.rooms.filter((r) => r.block === b);
                const n = freeIn(rs);
                const nf = new Set(rs.map((r) => r.floor)).size;
                return (
                  <button key={b} className="hs-bp-row" onClick={() => set({ pick: 'floors', block: b })} disabled={!n}>
                    <span className="hs-bp-ic">{b}</span>
                    <span className="hs-grow">
                      <b>Block {b}</b>
                      <small>
                        {n ? n + ' free of ' + bedsIn(rs) + ' beds' : 'Full · ' + bedsIn(rs) + ' beds taken'} · {nf} {nf === 1 ? 'floor' : 'floors'}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
        {f.pick === 'floors' && (
          <>
            <small className="hs-note">Pick a floor to see its rooms and free beds.</small>
            <div className="hs-bp-list">
              {[...new Set(h.rooms.filter((r) => r.block === f.block).map((r) => r.floor))].map((fl) => {
                const rs = h.rooms.filter((r) => r.block === f.block && r.floor === fl);
                const n = freeIn(rs);
                return (
                  <button key={fl} className="hs-bp-row" onClick={() => set({ pick: 'rooms', floor: f.block + '|' + fl })} disabled={!n}>
                    <span className="hs-bp-ic">{fl === 0 ? 'G' : fl}</span>
                    <span className="hs-grow">
                      <b>{hsFloorName(fl)}</b>
                      <small>
                        {n
                          ? n + ' free of ' + bedsIn(rs) + ' beds · ' + rs.length + (rs.length === 1 ? ' room' : ' rooms')
                          : 'Full · ' + bedsIn(rs) + ' beds taken'}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
        {f.pick === 'rooms' && (
          <>
            <small className="hs-note">Tap a free bed. Grey beds are taken.</small>
            <div className="hs-bp-cq">
              <div className="hs-bp-rooms" style={maxes}>
                {floorRooms.map((r) => {
                  const beds = Array.from({ length: r.beds }, (_, i) => i + 1);
                  const n = beds.filter((b) => !hsInBed(h, r.id, b)).length;
                  return (
                    <div key={r.id} className="hs-bp-room">
                      <div className="hs-bp-rh">
                        <b>{r.name}</b>
                        <small>
                          {n ? n + ' free' : 'Full'} · {money(r.fee)}
                        </small>
                      </div>
                      <div className="hs-bp-beds">
                        {beds.map((b) => {
                          const s = hsInBed(h, r.id, b);
                          const on = f.bed && String(f.bed.roomId) === String(r.id) && f.bed.bed === b;
                          return (
                            <button
                              key={b}
                              className={'hs-bp-bed' + (s ? ' taken' : ' free') + (on ? ' on' : '')}
                              onClick={() => !s && set({ bed: { roomId: r.id, bed: b }, pick: '' })}
                              disabled={!!s}
                              aria-label={s ? 'Bed ' + b + ', taken by ' + s.name : 'Bed ' + b + ', free'}
                            >
                              <i>{s ? hsInitials(s.name) : b}</i>
                              <small>{s ? first(s.name) : 'Free'}</small>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// A student's card: details, join SMS, fees and payments, reminder, remove; Edit details opens on top
export function StudentCard({ h, run, say, sid, onClose, onBed }) {
  // phone Back closes it, or the edit box on top of it
  useBack(onClose);
  const s = h.students.find((x) => String(x.id) === String(sid));
  const [amount, setAmount] = useState('');
  const [how, setHow] = useState('cash');
  const [ask, setAsk] = useState(false);
  const [ed, setEd] = useState(null); // { name, phone } while editing
  useBack(() => setEd(null), !!ed);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (!s) return null;
  const r = hsRoomOf(h, s);
  const isMgr = h.role === 'manager';
  const parts = h.pay_parts || 1;
  const owes = hsOwed(s) > 0;

  // one call at a time; errors show on the card (or the edit pop-up)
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
  const base = '/students/' + s.id;
  const sendLink = () =>
    act(async () => {
      await run(base + '/join-sms', 'POST');
      say('Join SMS with the hostel code sent to ' + typePhone(s.phone) + '.');
    });
  const record = () => {
    const a = Number(amount);
    if (!(a > 0)) return setErr('Enter the amount paid');
    act(async () => {
      await run(base + '/payments', 'POST', { amount: a, how });
      setAmount('');
      say(
        'Payment of ' +
          money(a) +
          ' (' +
          (how === 'momo' ? 'MoMo to the hostel' : hsHowName(how).toLowerCase()) +
          ') recorded. Receipt sent to ' +
          first(s.name) +
          ' by SMS.',
      );
    });
  };
  const remind = () =>
    act(async () => {
      const d = await run('/remind', 'POST', { sid: s.id });
      say(
        d.sms
          ? 'Fee reminder sent to ' + first(s.name) + ' by SMS. ' + d.left + ' SMS left.'
          : h.plan_info.paused
            ? 'Your plan is unpaid, so the fee reminder went to ' + first(s.name) + ' in the app only.'
            : 'Not enough SMS left, so the fee reminder went to ' + first(s.name) + ' in the app only. Buy more SMS on the Plan page.',
      );
    });
  const remove = () =>
    act(async () => {
      await run(base, 'DELETE');
      say(first(s.name) + ' was removed. Bed ' + s.bed + ' in ' + (r?.name || '') + ' is free.');
      onClose();
    });
  const nameReq = (ok) =>
    act(async () => {
      await run(base + '/name', 'POST', { ok });
      say(ok ? 'Name changed to ' + s.name_req + '.' : 'Name change declined. ' + first(s.name) + ' keeps the old name.');
    });
  const saveEdit = () => {
    const n = ed.name.trim().replace(/\s+/g, ' ');
    const p = clean(ed.phone);
    if (n.split(' ').length < 2 || n.length < 5) return setErr('Type their first and last name');
    if (!anyPhoneOk(ed.phone)) return setErr(BAD_NUM);
    if (n === s.name && p === s.phone) return setEd(null);
    act(async () => {
      await run(base, 'PATCH', { name: n, phone: p });
      setEd(null);
      say(
        p !== s.phone
          ? s.joined
            ? 'Saved. ' + first(n) + ' now signs in with ' + typePhone(p) + '.'
            : s.sent_to === ''
              ? 'Saved.'
              : 'Saved. ' + first(n) + ' can join with ' + typePhone(p) + ' now. No new SMS is needed.'
          : 'Name saved.',
      );
    });
  };

  return (
    <>
      <div className="hs-modal-bg" onClick={onClose}>
        <div className="hs-modal" role="dialog" aria-modal="true" aria-label={s.name} onClick={(e) => e.stopPropagation()}>
          <div className="hs-mh">
            <Ava s={s} />
            <span className="hs-grow">
              <b>{s.name}</b>
              <small>
                {typePhone(s.phone)} · {hsWhere(h, s)}
              </small>
            </span>
            <button className="ib gh" onClick={onClose} aria-label="Close">
              <Icon name="close" />
            </button>
          </div>
          <div className="hs-chips">
            <span className={'hs-chip ' + (owes ? 'warn' : 'ok')}>{owes ? 'Owes ' + money(hsOwed(s)) : 'Paid up'}</span>
            {s.coming_back && <span className="hs-chip info">{s.coming_back === 'yes' ? 'Coming back' : 'Leaving'}</span>}
          </div>
          {/* back from a reopened semester, but someone else has their bed now */}
          {!s.room_id && (
            <div className="hs-row hs-between">
              <small className="hs-note">{first(s.name)} has no bed. Theirs was taken while they were away.</small>
              {h.can.add && (
                <button className="btn sm hs-btn" onClick={onBed}>
                  <Icon name="door" size={16} /> Give a bed
                </button>
              )}
            </div>
          )}
          <div className="hs-stu-acts">
            <button className="btn sec sm" onClick={() => (setErr(''), setEd({ name: s.name, phone: typePhone(s.phone) }))}>
              <Icon name="edit" size={16} /> Edit details
            </button>
            {!s.joined && !linkSent(s) && (
              <button className="btn sm hs-btn" onClick={sendLink} disabled={busy}>
                <Icon name="chat" size={16} /> Send join SMS
              </button>
            )}
            {!s.joined && linkSent(s) && (
              <button className="btn sec sm hs-sent" disabled>
                <Icon name="check" size={16} /> Join SMS sent
              </button>
            )}
          </div>
          {!s.joined && (
            <small className="hs-note">
              {linkSent(s) ? 'Join SMS sent. They join with ' + typePhone(s.phone) + '.' : 'This student has not had the join SMS yet.'}
            </small>
          )}

          {/* the student asked for a new name; only the manager decides */}
          {h.role === 'manager' && s.name_req && (
            <div className="hs-card hs-namereq">
              <span className="hs-grow">
                <b>Asked to change name</b>
                <small>
                  {s.name} → {s.name_req}
                </small>
              </span>
              <button className="btn ghost sm" onClick={() => nameReq(false)} disabled={busy}>
                Decline
              </button>
              <button className="btn sm hs-btn" onClick={() => nameReq(true)} disabled={busy}>
                Approve
              </button>
            </div>
          )}

          <div className="hs-kv">
            <span>Semester fee</span>
            <b>{money(s.fee)}</b>
          </div>
          {s.debt > 0 && (
            <div className="hs-kv warn">
              <span>Owed from last semester</span>
              <b>{money(s.debt)}</b>
            </div>
          )}
          <div className="hs-kv">
            <span>Paid</span>
            <b>{money(s.paid)}</b>
          </div>
          <div className="hs-kv">
            <span>Still owed</span>
            <b>{money(hsOwed(s))}</b>
          </div>
          <div className="hs-kv">
            <span>How they pay</span>
            <b>{parts > 1 ? parts + ' parts of ' + money(Math.ceil(s.fee / parts)) : 'Paid in full'}</b>
          </div>
          {s.pays.length > 0 && (
            <>
              <span className="lbl">Payments recorded</span>
              <div className="hs-pays">
                {s.pays.map((q) => (
                  <div key={q.id} className="hs-pay">
                    <b>{money(q.amount)}</b>
                    <span className="hs-grow">
                      <span>
                        {hsHowName(q.how)} · {hsAgo(q.created_at)}
                      </span>
                      <small>{q.how === 'app' ? 'Paid by the student' : 'Recorded by ' + q.by_name}</small>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
          {h.can.fees && (
            <>
              <span className="lbl">Record a payment made outside the app</span>
              <div className="segs">
                {HS_HOW.map(([k, label, ic]) => (
                  <button key={k} className={'seg' + (how === k ? ' on' : '')} onClick={() => setHow(k)} aria-pressed={how === k}>
                    <Icon name={ic} size={16} />
                    {label}
                  </button>
                ))}
              </div>
              <div className="hs-row hs-recrow">
                <span className="hs-money">
                  GH₵
                  <input
                    inputMode="numeric"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    onKeyDown={(e) => e.key === 'Enter' && record()}
                    placeholder="Amount paid"
                    aria-label="Amount paid"
                  />
                </span>
                <button className="btn sec hs-rec" onClick={record} disabled={busy}>
                  Record
                </button>
              </div>
              {owes && (
                <button className="btn ghost block" onClick={remind} disabled={busy}>
                  <Icon name="bell" size={16} /> Send fee reminder
                </button>
              )}
            </>
          )}
          {!ed && err && <span className="err">{err}</span>}
          {isMgr &&
            (ask ? (
              <div className="mo-ask">
                <span>Remove {s.name}? Their bed becomes free.</span>
                <div className="mo-btns">
                  <button className="btn ghost sm" onClick={() => setAsk(false)}>
                    No
                  </button>
                  <button className="btn sm mo-yes" onClick={remove} disabled={busy}>
                    Yes, remove
                  </button>
                </div>
              </div>
            ) : (
              <button className="btn ghost block mo-btn" onClick={() => setAsk(true)}>
                <Icon name="trash" size={16} /> Remove from the hostel
              </button>
            ))}
        </div>
      </div>

      {/* Edit details: name and number */}
      {ed && (
        <div className="hs-modal-bg hs-modal-top" onClick={() => setEd(null)}>
          <div className="hs-modal hs-edpop" role="dialog" aria-modal="true" aria-label="Edit details" onClick={(e) => e.stopPropagation()}>
            <div className="hs-mh">
              <Ava s={s} />
              <span className="hs-grow">
                <b>Edit details</b>
                <small>
                  {s.name} · {hsWhere(h, s)}
                </small>
              </span>
              <button className="ib gh" onClick={() => setEd(null)} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            <label className="hs-f">
              <span className="lbl">Full name</span>
              <input className="in" value={ed.name} onChange={(e) => setEd({ ...ed, name: e.target.value })} autoComplete="off" />
            </label>
            <div className="hs-f">
              <PhoneField className="hs-ed-ph" labelClass="lbl" hint="" value={ed.phone} onChange={(phone) => setEd({ ...ed, phone })} placeholder="024 123 4567" world />
              <small className="hs-ed-hint">
                {s.joined
                  ? 'They sign in with this number, so tell them before you change it.'
                  : s.sent_to === ''
                    ? 'The join SMS will go to the number saved here.'
                    : 'They can join with the new number straight away. No new SMS is needed.'}
              </small>
            </div>
            {err && <span className="err">{err}</span>}
            <div className="hs-row hs-end">
              <button className="btn ghost sm" onClick={() => setEd(null)}>
                Cancel
              </button>
              <button className="btn sm hs-btn" onClick={saveEdit} disabled={busy}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
