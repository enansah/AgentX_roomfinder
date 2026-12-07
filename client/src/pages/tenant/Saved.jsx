import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { savedIds } from '../../lib/find.js';
import { RoomRow } from '../rooms/FindRooms.jsx';

// Saved rooms: the rooms hearted on this phone that are still on the map
export default function Saved() {
  const nav = useNavigate();
  const [rooms, setRooms] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const ids = savedIds();
    api('/rooms')
      .then((d) => setRooms(d.rooms.filter((r) => ids.includes(String(r.id)))))
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div className="page-in">
      <h1 className="tp-h1">
        <span className="tp-h1ic">
          <Icon name="heart" size={18} />
        </span>
        Saved rooms
      </h1>
      {error && <p className="err">{error}</p>}
      {rooms && !rooms.length && (
        <div className="sv-none">
          <span className="sv-none-ic">
            <Icon name="heart" size={26} />
          </span>
          <b>Nothing saved yet</b>
          <span>Tap the heart on a room to keep it here and compare later.</span>
          <button className="btn pri" onClick={() => nav('/rooms')}>
            <Icon name="search" /> Find rooms
          </button>
        </div>
      )}
      <div className="cardgrid">
        {rooms?.map((r) => (
          <RoomRow key={r.id} r={r} plain onOpen={() => nav('/rooms/' + r.id)} />
        ))}
      </div>
    </div>
  );
}
