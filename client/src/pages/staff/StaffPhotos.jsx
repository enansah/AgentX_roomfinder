import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { staffWhen } from './staffUtil.js';

const FILTERS = [
  ['open', 'To check', 'flag'],
  ['done', 'Done', 'check'],
];
const STATUS = { open: ['To check', 'open'], fine: ['Fine', 'kept'], hidden: ['Room hidden', 'hid'] };

// one side of a pair: the photo, and the room or hostel it is on (with a link to open it on the main site)
function Side({ s, tag }) {
  const room = s.room;
  const link = room ? '/rooms/' + room.roomId : s.hostel?.slug ? '/h/' + s.hostel.slug : null;
  return (
    <div className="sx-dp-side">
      <span className="sx-dp-tag">{tag}</span>
      <a href={s.url} target="_blank" rel="noreferrer" className="sx-dp-img">
        <img src={s.url} alt="" loading="lazy" />
      </a>
      <b>{room ? `${room.type} in ${room.area}` : s.hostel?.name || 'A hostel'}</b>
      <small>
        {room ? 'Landlord: ' + room.owner : 'Hostel page'}
        {room?.hidden ? ' · hidden' : ''} · added {staffWhen(s.at)}
      </small>
      {link && (
        <a className="sx-dp-open" href={link} target="_blank" rel="noreferrer">
          Open {room ? 'room' : 'hostel'} <Icon name="next" size={13} />
        </a>
      )}
    </div>
  );
}

// Reports → Photos: the same picture on listings of two different accounts. Mark it fine, or hide the newer room.
export default function StaffPhotos({ onChange }) {
  const say = useToast();
  const [f, setF] = useState('open');
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(
    () =>
      api('/staff/photos')
        .then((d) => {
          setList(d.pairs);
          onChange?.();
        })
        .catch((e) => setErr(e.message)),
    [onChange],
  );
  useEffect(() => {
    load();
  }, [load]);

  const act = async (id, what, done) => {
    setBusy(id + what);
    try {
      await api('/staff/photos/' + id + '/' + what, { method: 'POST' });
      say(done);
      await load();
    } catch (e) {
      say(e.message);
    } finally {
      setBusy('');
    }
  };

  if (err) return <span className="err">{err}</span>;
  if (!list) return null;
  const shown = list.filter((p) => (f === 'open' ? p.status === 'open' : p.status !== 'open'));
  return (
    <>
      <div className="segs sx-rfilt" role="group" aria-label="Show matching photos">
        {FILTERS.map(([k, label, ic]) => (
          <button key={k} className={'seg' + (f === k ? ' on' : '')} onClick={() => setF(k)}>
            <Icon name={ic} size={15} />
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 && (
        <div className="card sx-none">
          <b className="sx-none-t">Nothing here</b>
          When the same photo shows up on listings of two different accounts, it shows here.
        </div>
      )}

      <div className="sx-two">
        {shown.map((p) => {
          const [pill, cls] = STATUS[p.status];
          return (
            <div key={p.id} className={'card sx-rep ' + cls}>
              <div className="sx-rep-top">
                <div className="sx-rep-tt">
                  <div>
                    <b>{p.dist === 0 ? 'The same photo on two listings' : 'Nearly the same photo on two listings'}</b>
                    <span className={'sx-rep-pill ' + cls}>{pill}</span>
                  </div>
                  <small>
                    Found {staffWhen(p.at)}
                    {p.doneBy ? ' · checked by ' + p.doneBy : ''}
                  </small>
                </div>
              </div>
              <div className="sx-rep-body">
                <div className="sx-dp">
                  <Side s={p.a} tag="Newer" />
                  <Side s={p.b} tag="Older" />
                </div>
                {p.status === 'open' && (
                  <div className="sx-rep-acts">
                    {p.a.room && !p.a.room.hidden ? (
                      <button className="btn danger sm" disabled={!!busy} onClick={() => act(p.id, 'hide', 'Room hidden. The landlord was told by SMS.')}>
                        Hide newer room
                      </button>
                    ) : (
                      <span className="sx-dp-note">{p.a.room ? 'The newer room is already hidden.' : 'Hostel pictures: chat with the manager.'}</span>
                    )}
                    <button className="btn sec sm" disabled={!!busy} onClick={() => act(p.id, 'fine', 'Marked fine.')}>
                      Looks fine
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
