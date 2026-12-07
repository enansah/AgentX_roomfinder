import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useOutletContext } from 'react-router-dom';
import Sheet from '../../components/Sheet.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { typePhone } from '../../lib/phone.js';
import { addM, fmtD } from '../../lib/tenants.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';

const AGO = [
  [0, 'This month'],
  [1, '1 month ago'],
  [2, '2 months ago'],
  [3, '3 months ago'],
  [6, '6 months ago'],
  [12, '1 year ago'],
];
const F0 = { name: '', phone: '', room: '', roomId: '', rent: '', ago: 0, paid: 1, invite: true };

// Add a tenant: who, which room, rent, when they moved in and how many months they have paid
export default function AddTenant() {
  const nav = useNavigate();
  const say = useToast();
  const { user } = useAuth();
  const { reload } = useOutletContext();
  const [f, setF] = useState(F0);
  const [rooms, setRooms] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch) => (setF((x) => ({ ...x, ...patch })), setError(''));
  const close = () => nav('/landlord/tenants');

  // listed rooms, so the tenant can be matched to one
  useEffect(() => {
    api('/landlord/rooms')
      .then((d) => setRooms(d.rooms))
      .catch(() => {});
  }, []);

  if (!user.verified) return <Navigate to="/landlord/verify" replace state={{ for: 'addTenant', from: '/landlord/tenants' }} />;

  const start = addM(new Date(), -f.ago);
  const paidText = f.paid === 0 ? 'Nothing paid yet' : 'Paid until ' + fmtD(new Date(addM(start, f.paid).getTime() - 864e5));

  const save = async () => {
    setBusy(true);
    try {
      const d = await api('/landlord/tenants', { method: 'POST', body: { ...f, rent: Number(f.rent) } });
      await reload();
      say(f.invite ? 'Tenant added. SMS invite sent.' : 'Tenant added.');
      nav('/landlord/tenants/' + d.id, { replace: true });
    } catch (e) {
      if (e.code === 'plan_paused') return say(e.message), nav('/landlord/plan', { state: { pay: 'plan' } });
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Add a tenant"
      onClose={close}
      className="at-sheet"
      foot={
        <div className="tn-foot">
          <button className="btn ghost" onClick={close}>
            Cancel
          </button>
          <button className="btn grow" onClick={save} disabled={busy}>
            {busy ? 'Please wait…' : 'Add tenant'}
          </button>
        </div>
      }
    >
      <div className="at-pair">
        <label className="at-f">
          <span className="lbl">Tenant's full name</span>
          <input className="in" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Kofi Owusu" autoFocus />
        </label>
        <label className="at-f">
          <span className="lbl">Tenant's phone number</span>
          <input className="in" type="tel" inputMode="tel" value={f.phone} onChange={(e) => set({ phone: typePhone(e.target.value) })} placeholder="024 123 4567" />
        </label>
      </div>

      {/* match a listed room, so it shows as taken when full */}
      {!!rooms.length && (
        <div className="at-pick">
          <span className="lbl">Which listed room is it?</span>
          <div className="segs at-segs">
            {rooms.map((r) => {
              const free = r.rooms_count - Math.min(r.rooms_count, r.rented);
              return (
                <button key={r.id} className={'seg' + (String(f.roomId) === String(r.id) ? ' on' : '')} onClick={() => set({ roomId: r.id, rent: f.rent || String(r.price) })}>
                  {r.type} · {free ? free + ' free' : 'full'}
                </button>
              );
            })}
            <button className={'seg' + (f.roomId ? '' : ' on')} onClick={() => set({ roomId: '' })}>
              Not listed
            </button>
          </div>
          <small className="tf-hint">{f.roomId ? 'When every room in it has a tenant, it shows as taken on AGENTX.' : 'Pick the room so AGENTX can show people when it is full.'}</small>
        </div>
      )}

      <div className="at-pair">
        <label className="at-f">
          <span className="lbl">Room name or number</span>
          <input className="in" value={f.room} onChange={(e) => set({ room: e.target.value })} placeholder="Room 3, Adenta house" />
        </label>
        <label className="at-f">
          <span className="lbl">Rent per month</span>
          <span className="at-rent">
            GH₵
            <input inputMode="numeric" value={f.rent} onChange={(e) => set({ rent: e.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder="450" />
            /month
          </span>
        </label>
      </div>

      <div className="at-pick">
        <span className="lbl">When did they move in?</span>
        <div className="segs at-segs">
          {AGO.map(([v, label]) => (
            <button key={v} className={'seg' + (f.ago === v ? ' on' : '')} onClick={() => set({ ago: v })}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="at-paid">
        <span className="lbl">Months they have already paid</span>
        <div className="at-step">
          <button className="ib" onClick={() => set({ paid: Math.max(0, f.paid - 1) })} aria-label="Fewer months">
            <Icon name="minus" />
          </button>
          <b>{f.paid}</b>
          <button className="ib" onClick={() => set({ paid: Math.min(36, f.paid + 1) })} aria-label="More months">
            <Icon name="plus" />
          </button>
          <span className="hint">{paidText}</span>
        </div>
      </div>

      <button className={'pm at-inv' + (f.invite ? ' on' : '')} onClick={() => set({ invite: !f.invite })} aria-pressed={f.invite}>
        <i />
        <span>
          Send them an SMS invite to AGENTX
          <small>They can pay in the app and get receipts. They can remove themselves any time.</small>
        </span>
      </button>

      <div className="note">
        <Icon name="info" size={16} />
        <span>Add only tenants who agree. Their number is used for rent reminders and receipts, nothing else.</span>
      </div>
      {error && <span className="err">{error}</span>}
    </Sheet>
  );
}
