import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import Sheet from './Sheet.jsx';
import { api } from '../lib/api.js';
import { uploadFile } from '../lib/upload.js';

// Repair requests, shared by the tenant's Repairs tab and the landlord's Repairs list:
// the kinds, the status steps, a list row, the "Ask for a repair" form and the request's own pop-up.

export const CATS = [
  ['water', 'Water', 'water'],
  ['power', 'Power', 'bolt'],
  ['plumbing', 'Plumbing', 'bath'],
  ['doors', 'Doors & locks', 'lock'],
  ['roof', 'Roof & leaks', 'home'],
  ['pests', 'Pests', 'shield'],
  ['other', 'Other', 'tool'],
];
const CAT = Object.fromEntries(CATS.map(([k, label, icon]) => [k, { label, icon }]));
export const STATUS = { sent: 'Sent', seen: 'Seen', doing: 'In progress', fixed: 'Fixed', closed: 'Fixed', cancelled: 'Cancelled' };
const STEPS = ['sent', 'seen', 'doing', 'fixed'];
export const isOpen = (r) => ['sent', 'seen', 'doing', 'fixed'].includes(r.status);
const when = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const whenTime = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const RepairChip = ({ r }) => <span className={'rq-chip ' + r.status}>{r.status === 'closed' ? 'Fixed ✓' : STATUS[r.status]}</span>;

// one request in a list; who: the tenant's name (landlord side)
export function RepairRow({ r, who, onOpen }) {
  const c = CAT[r.category] || CAT.other;
  return (
    <button className={'rq-row' + (r.status === 'sent' && who ? ' new' : '')} onClick={() => onOpen(r)}>
      <span className={'rq-ic ' + r.category}>
        <Icon name={c.icon} size={18} />
      </span>
      <span className="rq-t">
        <b>
          {c.label}
          {r.urgent && <em className="rq-urgent">Urgent</em>}
        </b>
        <small>{who ? who + ' · ' + r.body : r.body}</small>
      </span>
      <span className="rq-end">
        <RepairChip r={r} />
        <small>{when(r.updatedAt)}</small>
      </span>
    </button>
  );
}

// Sent → Seen → In progress → Fixed
function Steps({ r }) {
  if (r.status === 'cancelled') return <p className="rq-cancelled">This request was cancelled.</p>;
  const at = r.status === 'closed' ? 3 : STEPS.indexOf(r.status);
  return (
    <ol className="rq-steps" aria-label={'Status: ' + STATUS[r.status]}>
      {STEPS.map((s, i) => (
        <li key={s} className={i < at ? 'done' : i === at ? 'now' : ''}>
          <i>{i < at || r.status === 'closed' ? <Icon name="check" size={12} /> : null}</i>
          <span>{STATUS[s]}</span>
        </li>
      ))}
    </ol>
  );
}

// what happened, oldest first
function Story({ r, side }) {
  const line = (n) => {
    const me = n.byLandlord === (side === 'landlord');
    const who = me ? 'You' : n.byLandlord ? 'Landlord' : 'Tenant';
    if (n.status === 'sent') return who + (r.reopened && n.body ? ' reopened it' : ' asked for the repair');
    if (n.status === 'closed') return who + ' confirmed it is fixed';
    if (n.status === 'cancelled') return who + ' cancelled it';
    if (n.status) return who + ' marked it ' + STATUS[n.status].toLowerCase();
    return who + ' added a note';
  };
  return (
    <ul className="rq-story">
      {r.notes.map((n, i) => (
        <li key={i} className={n.byLandlord ? 'rq-by-ll' : 'rq-by-tn'}>
          <small>
            {line(n)} · {whenTime(n.at)}
          </small>
          {n.body && <p>{n.body}</p>}
        </li>
      ))}
    </ul>
  );
}

// The request's pop-up. side: 'tenant' or 'landlord'. onChanged reloads the list; say shows a message.
export function RepairSheet({ r, side, onClose, onChanged, say }) {
  const nav = useNavigate();
  const [note, setNote] = useState('');
  const [want, setWant] = useState(r.status === 'sent' ? 'seen' : r.status);
  const [reopen, setReopen] = useState(false);
  const [busy, setBusy] = useState(false);
  const c = CAT[r.category] || CAT.other;
  const open = isOpen(r);

  // the landlord opening a new request marks it seen
  const marked = useRef(false);
  useEffect(() => {
    if (side !== 'landlord' || r.status !== 'sent' || marked.current) return;
    marked.current = true;
    api(`/repairs/${r.id}/status`, { method: 'POST', body: { status: 'seen' } })
      .then(onChanged)
      .catch(() => {});
  }, [side, r.id, r.status, onChanged]);

  const act = async (path, body, done) => {
    setBusy(true);
    try {
      await api(`/repairs/${r.id}/${path}`, { method: 'POST', body });
      say(done);
      setNote('');
      setReopen(false);
      onChanged();
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };
  const chat = async () => {
    try {
      const c = await api(`/repairs/${r.id}/chat`, { method: 'POST' });
      nav('/chats/' + c.id);
    } catch (e) {
      say(e.message);
    }
  };

  // the buttons at the foot
  let foot = null;
  if (side === 'landlord' && open)
    foot = (
      <button className="btn pri grow" disabled={busy || (want === r.status && !note.trim())} onClick={() => act('status', { status: want, note }, 'Saved. Your tenant has been told.')}>
        {busy ? 'Saving…' : want !== r.status ? 'Mark ' + STATUS[want].toLowerCase() : 'Send note'}
      </button>
    );
  if (side === 'tenant' && r.status === 'fixed')
    foot = reopen ? (
      <>
        <button className="btn sec grow" onClick={() => setReopen(false)} disabled={busy}>
          Back
        </button>
        <button className="btn pri grow" disabled={busy || !note.trim()} onClick={() => act('reopen', { note }, 'Reopened. Your landlord has been told.')}>
          Reopen
        </button>
      </>
    ) : (
      <>
        <button className="btn sec grow" onClick={() => setReopen(true)}>
          Not fixed
        </button>
        <button className="btn pri grow" disabled={busy} onClick={() => act('confirm', {}, 'Thanks! Marked as fixed.')}>
          <Icon name="check" size={18} /> It's fixed
        </button>
      </>
    );

  return (
    <Sheet title={c.label + ' repair'} onClose={onClose} foot={foot} className="rq-sheet">
      <div className="rq-head">
        <span className={'rq-ic big ' + r.category}>
          <Icon name={c.icon} size={22} />
        </span>
        <span className="rq-t">
          <b>
            {side === 'landlord' ? r.tenant : c.label}
            {r.urgent && <em className="rq-urgent">Urgent</em>}
          </b>
          <small>
            {side === 'landlord' ? r.room + ' · ' : 'To ' + r.landlord + ' · '}asked {whenTime(r.createdAt)}
          </small>
        </span>
        <RepairChip r={r} />
      </div>
      <Steps r={r} />
      <p className="rq-body">{r.body}</p>
      {r.photos.length > 0 && (
        <div className="rq-photos">
          {r.photos.map((src) => (
            <a key={src} href={src} target="_blank" rel="noreferrer">
              <img src={src} alt="Repair photo" />
            </a>
          ))}
        </div>
      )}
      <Story r={r} side={side} />

      {/* talk about it */}
      <div className="rq-talk">
        {r.canChat ? (
          <button className="btn sec sm" onClick={chat}>
            <Icon name="chat" size={16} /> Chat with {side === 'landlord' ? 'tenant' : 'landlord'}
          </button>
        ) : (
          side === 'landlord' &&
          r.phone &&
          !r.phone.includes('@') && (
            <a className="btn sec sm" href={'tel:' + r.phone}>
              <Icon name="phone" size={16} /> Call {r.tenant.split(' ')[0]}
            </a>
          )
        )}
        {side === 'tenant' && ['sent', 'seen', 'doing'].includes(r.status) && (
          <button className="btn ghost sm rq-cancel" disabled={busy} onClick={() => act('cancel', {}, 'Request cancelled.')}>
            Cancel request
          </button>
        )}
      </div>

      {/* landlord: move it along, with a note for the tenant */}
      {side === 'landlord' && open && (
        <div className="rq-move">
          <span className="lbl">Status</span>
          <div className="rq-seg" role="radiogroup" aria-label="Status">
            {['seen', 'doing', 'fixed'].map((s) => (
              <button key={s} role="radio" aria-checked={want === s} className={want === s ? 'on' : ''} onClick={() => setWant(s)}>
                {STATUS[s]}
              </button>
            ))}
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} rows={3} placeholder="A note for your tenant (optional): when you're coming, what was done…" />
        </div>
      )}
      {/* tenant: say what is still wrong */}
      {side === 'tenant' && reopen && (
        <div className="rq-move">
          <span className="lbl">What is still wrong?</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} rows={3} autoFocus placeholder="e.g. The tap still drips at night" />
        </div>
      )}
    </Sheet>
  );
}

// "Ask for a repair": kind, what's wrong, up to 3 photos, urgent or not
export function RepairForm({ landlord, onClose, onSent, say }) {
  const [cat, setCat] = useState('');
  const [body, setBody] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [photos, setPhotos] = useState([]); // { id, src } once uploaded, { busy, src } while uploading
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = useRef(null);

  const addPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const src = URL.createObjectURL(file);
    setPhotos((p) => [...p, { busy: true, src }]);
    try {
      const up = await uploadFile(file, 'repair');
      setPhotos((p) => p.map((x) => (x.src === src ? { id: up.id, src } : x)));
    } catch (er) {
      setPhotos((p) => p.filter((x) => x.src !== src));
      say(er.message);
    }
  };
  const send = async () => {
    setErr('');
    if (!cat) return setErr('Pick what kind of repair it is');
    if (!body.trim()) return setErr('Say what needs fixing');
    if (photos.some((p) => p.busy)) return setErr('Wait for the photos to finish');
    setBusy(true);
    try {
      await api('/repairs', { method: 'POST', body: { category: cat, body, urgent, photos: photos.map((p) => p.id) } });
      onSent();
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Ask for a repair"
      onClose={onClose}
      className="rq-sheet"
      foot={
        <button className="btn pri grow" onClick={send} disabled={busy}>
          <Icon name="send" size={18} /> {busy ? 'Sending…' : 'Send to ' + (landlord ? landlord.split(' ')[0] : 'landlord')}
        </button>
      }
    >
      <span className="lbl">What needs fixing?</span>
      <div className="rq-cats">
        {CATS.map(([k, label, icon]) => (
          <button key={k} className={'rq-cat' + (cat === k ? ' on' : '')} onClick={() => setCat(k)} aria-pressed={cat === k}>
            <Icon name={icon} size={20} />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <span className="lbl">Tell them about it</span>
      <textarea className="rq-text" value={body} onChange={(e) => setBody(e.target.value.slice(0, 600))} rows={4} placeholder="e.g. The kitchen tap has been dripping since Monday" />
      <small className="rq-count">{body.length}/600</small>

      <span className="lbl">How soon?</span>
      <div className="rq-seg" role="radiogroup" aria-label="How soon">
        <button role="radio" aria-checked={!urgent} className={!urgent ? 'on' : ''} onClick={() => setUrgent(false)}>
          Normal
        </button>
        <button role="radio" aria-checked={urgent} className={urgent ? 'on urgent' : ''} onClick={() => setUrgent(true)}>
          Urgent
        </button>
      </div>
      {urgent && <small className="rq-hint">Urgent is for things like no water or power, a leak or a broken lock.</small>}

      <span className="lbl">Photos (up to 3, only your landlord sees them)</span>
      <div className="rq-pics">
        {photos.map((p) => (
          <span key={p.src} className={'rq-pic' + (p.busy ? ' busy' : '')}>
            <img src={p.src} alt="" />
            {!p.busy && (
              <button onClick={() => setPhotos((x) => x.filter((y) => y.src !== p.src))} aria-label="Remove photo">
                <Icon name="close" size={14} />
              </button>
            )}
          </span>
        ))}
        {photos.length < 3 && (
          <button className="rq-pic add" onClick={() => pick.current?.click()}>
            <Icon name="camera" size={20} />
            <small>Add</small>
          </button>
        )}
        <input ref={pick} type="file" accept="image/*" hidden onChange={addPhoto} />
      </div>
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}
