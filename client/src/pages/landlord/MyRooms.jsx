import { useEffect, useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Dialog from '../../components/Dialog.jsx';
import RoomArt from '../../components/RoomArt.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { TYPE_COLOR, money, roomFacts, roomAvail } from '../../lib/rooms.js';
import { fmtD } from '../../lib/tenants.js';

// My rooms: the landlord's listings, with buttons to list, edit, remove and boost rooms
export default function MyRooms() {
  const { user } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  const [rooms, setRooms] = useState(null); // null while loading
  const [error, setError] = useState('');
  const [askVerify, setAskVerify] = useState(false);
  const [removing, setRemoving] = useState(null); // the room waiting for "Remove?" to be confirmed
  const [busy, setBusy] = useState(false);

  // load the rooms when the page opens (and again after a boost)
  const load = () =>
    api('/landlord/rooms')
      .then((d) => setRooms(d.rooms))
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  // landlords must finish the Ghana Card and face check before listing
  const startListing = (from) => {
    if (!user.verified) return setAskVerify(true);
    nav('/landlord/rooms/new' + (from ? '?from=' + from : ''));
  };

  // take a room off the map after the landlord says yes
  const remove = async () => {
    setBusy(true);
    try {
      await api('/landlord/rooms/' + removing.id, { method: 'DELETE' });
      setRooms((list) => list.filter((r) => r.id !== removing.id));
      say('Room removed.');
      setRemoving(null);
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-in">
      {/* banner with the main button */}
      <div className="hero">
        <div className="hero-top">
          <span className="hero-ic">
            <Icon name="home" size={26} />
          </span>
          <div>
            <h1>My rooms</h1>
            <p>List an empty room for free. Tenants find it on the map and call you directly, with no agents.</p>
          </div>
        </div>
        <button className="btn block" onClick={() => startListing()}>
          <Icon name="plus" /> List a room
        </button>
      </div>

      <h2 className="h3">Your listings</h2>

      {/* loading, error and empty states */}
      {rooms === null && !error && <p className="muted">Loading your rooms…</p>}
      {error && <p className="auth-err">{error}</p>}
      {rooms?.length === 0 && (
        <div className="empty">
          <span className="empty-ic">
            <Icon name="door" size={26} />
          </span>
          <b>No rooms yet</b>
          <span>Rooms you list show up here and on the map.</span>
        </div>
      )}

      {/* one card per room */}
      {rooms?.length > 0 && (
        <div className="cardgrid">
          {rooms.map((r) => {
            const av = roomAvail(r);
            return (
              <div className="minecard" key={r.id}>
                <Link to={'/landlord/rooms/' + r.id} className="mc-row">
                  {r.cover_url ? <img src={r.cover_url} alt="" /> : <RoomArt type={r.type} />}
                  <span className="mc-info">
                    <span>
                      <b className="mc-price">{money(r.price)}</b>
                      <span className="mc-per">/month</span>
                      {r.top && !av.full && (
                        <span className="top-tag">
                          <Icon name="up" size={12} />
                          Top
                        </span>
                      )}
                    </span>
                    <span className="mc-type">
                      <span className="dot" style={{ background: TYPE_COLOR[r.type] }} />
                      {r.type} · {r.area}
                    </span>
                    <span className="facts">{roomFacts(r)}</span>
                    {r.hidden_at && <span className="avail hid">Hidden after a report</span>}
                    {av.showChip && <span className={'avail' + (av.full ? ' off' : '')}>{av.chip}</span>}
                    {!r.hidden_at && (
                      <span className={'badge' + (av.full ? ' full' : '')}>
                        <Icon name="check" size={14} /> {av.badge}
                      </span>
                    )}
                  </span>
                </Link>

                <div className="mc-btns">
                  <Link to={`/landlord/rooms/${r.id}/edit`} className="btn sec sm">
                    <Icon name="edit" size={16} /> Edit
                  </Link>
                  <button className="btn ghost sm red" onClick={() => setRemoving(r)}>
                    <Icon name="trash" size={16} /> Remove
                  </button>
                  {!r.hidden_at && (
                    <Link to={`/landlord/rooms/${r.id}/boost`} className={'btn sm bst-btn wide' + (r.top ? ' on' : '')}>
                      <Icon name="up" size={16} /> {r.top ? 'Boosted until ' + fmtD(new Date(r.boosted_until)) + ' · add days' : 'Boost this room'}
                    </Link>
                  )}
                  <button className="btn sec sm wide" onClick={() => startListing(r.id)}>
                    <Icon name="plus" size={16} /> Add a different room here
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* a room's own page, when one is open */}
      <Outlet context={{ rooms, reload: load, onRemoved: (id) => setRooms((list) => list?.filter((x) => String(x.id) !== String(id))) }} />

      {/* "verify first" pop-up */}
      {askVerify && (
        <Dialog title="Verify your identity" okLabel="Verify now" onCancel={() => setAskVerify(false)} onOk={() => nav('/landlord/verify')}>
          Finish verifying before you list a room. Tenants trust verified landlords.
        </Dialog>
      )}

      {/* "remove this room?" pop-up */}
      {removing && (
        <Dialog title="Remove this room?" okLabel="Remove" danger busy={busy} onCancel={() => setRemoving(null)} onOk={remove}>
          {removing.type} in {removing.area} comes off the map. Tenants can no longer find it.
        </Dialog>
      )}
    </div>
  );
}
