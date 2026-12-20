import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import RoomArt from '../../components/RoomArt.jsx';
import { api } from '../../lib/api.js';
import { money } from '../../lib/rooms.js';
import { useToast } from '../../lib/toast.jsx';
import { staffWhen } from './staffUtil.js';
import StaffReviews from './StaffReviews.jsx';
import StaffPhotos from './StaffPhotos.jsx';

const FILTERS = [
  ['open', 'Open', 'flag'],
  ['done', 'Done', 'check'],
  ['all', 'All', 'list'],
];

// the pill and side strip on each card
const look = (g) =>
  g.state === 'hidden'
    ? { pill: 'Hidden', cls: 'hid' }
    : g.state === 'open'
      ? { pill: 'Open', cls: 'open' }
      : g.gone
        ? { pill: 'Closed', cls: 'kept' }
        : g.fine
          ? { pill: 'Marked fine', cls: 'kept' }
          : { pill: 'Back on the map', cls: 'kept' };

// what the reporter (and landlord) were told
const told = (g) => {
  if (g.gone) return { rep: 'Thanks, that room is no longer on AGENTX.' };
  const hid = g.state === 'hidden' || !g.fine;
  // the reason saved when the room was hidden (the oldest report for a room put back since)
  const why = g.hiddenReason || [...g.reports].reverse().find((r) => r.outcome === 'hidden')?.reason || g.reports[g.reports.length - 1].reason;
  return {
    rep: hid ? 'Thanks, we checked and removed that room from the map.' : 'We checked and the room is real. Thanks for helping keep AGENTX safe.',
    land: hid ? 'Your room was hidden after a report (' + String(why).toLowerCase() + '). Chat with us and send proof to get it back.' : '',
  };
};

// Reports: reported rooms, reported reviews (Reviews tab) and matching photos on two accounts' listings (Photos tab)
const TABS = [
  ['', 'Rooms', 'home'],
  ['reviews', 'Reviews', 'star'],
  ['photos', 'Photos', 'camera'],
];
export default function StaffReports({ onChange, go }) {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k && k === params.get('tab')) ? params.get('tab') : '';
  return (
    <>
      <div className="segs sx-rtabs" role="tablist" aria-label="Reports about">
        {TABS.map(([k, label, ic]) => (
          <button key={label} role="tab" aria-selected={tab === k} className={'seg' + (tab === k ? ' on' : '')} onClick={() => setParams(k ? { tab: k } : {}, { replace: true })}>
            <Icon name={ic} size={15} />
            {label}
          </button>
        ))}
      </div>
      {tab === 'reviews' ? <StaffReviews onChange={onChange} /> : tab === 'photos' ? <StaffPhotos onChange={onChange} /> : <RoomReports onChange={onChange} go={go} />}
    </>
  );
}

// reported rooms grouped by room; hide them, mark them fine, or put them back
function RoomReports({ onChange, go }) {
  const say = useToast();
  const [params, setParams] = useSearchParams();
  const f = FILTERS.some(([k]) => k === params.get('f')) ? params.get('f') : 'open';
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(
    () =>
      api('/staff/reports')
        .then((d) => {
          setList(d.groups);
          onChange?.();
        })
        .catch((e) => setErr(e.message)),
    [onChange],
  );
  useEffect(() => {
    load();
  }, [load]);

  // hide, fine, restore or close, then reload the list
  const act = async (g, what, done) => {
    setBusy(g.key + what);
    try {
      await api(what === 'close' ? '/staff/reports/one/' + g.reports[0].id + '/close' : '/staff/reports/' + g.roomId + '/' + what, { method: 'POST' });
      say(done);
      await load();
    } catch (e) {
      say(e.message);
    } finally {
      setBusy('');
    }
  };

  // "Chat with reporter": opens (or starts) a help chat with the newest reporter who has an account
  const chatWith = async (g) => {
    const r = g.reports.find((x) => x.userId);
    if (!r) return say('These reports were sent without an account, so there is no one to chat with.');
    try {
      const d = await api('/staff/chats/start', { method: 'POST', body: { reportId: r.id } });
      go('chat?c=' + d.id);
    } catch (e) {
      say(e.message);
    }
  };

  if (err) return <span className="err">{err}</span>;
  if (!list) return null;
  const shown = list.filter((g) => f === 'all' || (f === 'open' ? g.state === 'open' : g.state !== 'open'));
  return (
    <>
      {/* Open, Done or All */}
      <div className="segs sx-rfilt" role="group" aria-label="Show reports">
        {FILTERS.map(([k, label, ic]) => (
          <button key={k} className={'seg' + (f === k ? ' on' : '')} onClick={() => setParams(k === 'open' ? {} : { f: k }, { replace: true })}>
            <Icon name={ic} size={15} />
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 && (
        <div className="card sx-none">
          <b className="sx-none-t">Nothing here</b>
          Reports people send show up here.
        </div>
      )}

      {/* one card per room */}
      <div className="sx-two">
        {shown.map((g) => {
          const l = look(g);
          const t = g.state !== 'open' ? told(g) : null;
          return (
            <div key={g.key} className={'card sx-rep ' + l.cls}>
              <div className="sx-rep-top">
                {g.cover ? <img src={g.cover} alt="" /> : <RoomArt type={g.type || 'Single room'} className="sx-rep-art" />}
                <div className="sx-rep-tt">
                  <div>
                    <b>{g.gone ? 'A room no longer on AGENTX' : money(g.price) + '/mo · ' + g.type}</b>
                    <span className={'sx-rep-pill ' + l.cls}>{l.pill}</span>
                  </div>
                  <small>{g.gone ? 'It was removed from AGENTX' : g.area + ', ' + g.region + ' · ' + g.landlord}</small>
                </div>
              </div>
              <div className="sx-rep-body">
                {g.reports.map((r) => (
                  <div key={r.id} className="sx-rep-it">
                    <b>{r.reason}</b>
                    <span>{r.note ? '"' + r.note + '"' : 'No details given'}</span>
                    <small>
                      From {r.who || 'someone without an account'} · {staffWhen(r.at)}
                    </small>
                  </div>
                ))}
                {t && (
                  <div className="sx-rep-told">
                    <b>Reporter told:</b> "{t.rep}"
                    {t.land && (
                      <>
                        <br />
                        <b>Landlord told:</b> "{t.land}"
                      </>
                    )}
                  </div>
                )}
                {g.state === 'open' && !g.gone && (
                  <>
                    <div className="sx-rep-acts">
                      <button className="btn danger sm" disabled={!!busy} onClick={() => act(g, 'hide', 'Room hidden. The reporter and landlord were told.')}>
                        Hide room
                      </button>
                      <button className="btn sec sm" disabled={!!busy} onClick={() => act(g, 'fine', 'Marked fine. The reporter was told.')}>
                        Looks fine
                      </button>
                    </div>
                    <button className="btn ghost sm" onClick={() => chatWith(g)}>
                      <Icon name="chat" size={16} /> Chat with reporter
                    </button>
                  </>
                )}
                {g.state === 'open' && g.gone && (
                  <button className="btn sec sm" disabled={!!busy} onClick={() => act(g, 'close', 'Report closed. The reporter was told.')}>
                    Close report
                  </button>
                )}
                {g.state === 'hidden' && (
                  <button className="btn sec sm" disabled={!!busy} onClick={() => act(g, 'restore', 'Room is back on the map.')}>
                    Put back on the map
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
