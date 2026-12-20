import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { Stars } from '../../components/Reviews.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { staffWhen } from './staffUtil.js';

const FILTERS = [
  ['open', 'Reported', 'flag'],
  ['hidden', 'Hidden', 'eye'],
  ['all', 'All', 'list'],
];
const REASONS = ['Rude or abusive', 'Not true', 'Shares personal details', 'Not a real stay'];

// Reviews under Reports: reviews a landlord or hostel manager reported, and hidden ones. Hide with a reason, keep, or show again.
export default function StaffReviews({ onChange }) {
  const say = useToast();
  const [f, setF] = useState('open');
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [hiding, setHiding] = useState(null); // { id, reason }

  const load = useCallback(
    () =>
      api('/staff/reviews')
        .then((d) => {
          setList(d.reviews);
          onChange?.();
        })
        .catch((e) => setErr(e.message)),
    [onChange],
  );
  useEffect(() => {
    load();
  }, [load]);

  // hide, restore or keep, then reload the list
  const act = async (id, what, done, body) => {
    setBusy(id + what);
    try {
      await api('/staff/reviews/' + id + '/' + what, { method: 'POST', body });
      say(done);
      setHiding(null);
      await load();
    } catch (e) {
      say(e.message);
    } finally {
      setBusy('');
    }
  };

  if (err) return <span className="err">{err}</span>;
  if (!list) return null;
  const shown = list.filter((v) => f === 'all' || (f === 'open' ? v.open : v.hidden));
  return (
    <>
      <div className="segs sx-rfilt" role="group" aria-label="Show reviews">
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
          Reviews that landlords or hostel managers report show up here.
        </div>
      )}

      <div className="sx-two">
        {shown.map((v) => {
          const cls = v.open ? 'open' : v.hidden ? 'hid' : 'kept';
          return (
            <div key={v.id} className={'card sx-rep ' + cls}>
              <div className="sx-rep-top">
                <div className="sx-rep-tt">
                  <div>
                    <b>
                      {v.kind === 'hostel' ? 'Hostel' : 'Landlord'}: {v.about}
                    </b>
                    <span className={'sx-rep-pill ' + cls}>{v.open ? 'Reported' : v.hidden ? 'Hidden' : 'Kept'}</span>
                  </div>
                  <small>
                    {v.name} · {v.stay} · {staffWhen(v.at)}
                  </small>
                  <Stars k={v.stars} size={13} />
                </div>
              </div>
              <div className="sx-rep-body">
                <div className="sx-rv-text">{v.body ? '"' + v.body + '"' : 'Stars only, no words'}</div>
                {v.reply && (
                  <div className="sx-rep-told">
                    <b>Their reply:</b> "{v.reply}"
                  </div>
                )}
                {v.reason && (
                  <div className="sx-rep-it">
                    <b>Reported: {v.reason}</b>
                    <span>{v.note ? '"' + v.note + '"' : 'No details given'}</span>
                    <small>{staffWhen(v.reportedAt)}</small>
                  </div>
                )}
                {v.hidden && (
                  <div className="sx-rep-told">
                    <b>Hidden:</b> {v.hiddenReason} ({v.hiddenBy})
                  </div>
                )}
                {hiding?.id === v.id ? (
                  <div className="sx-rv-hide">
                    <div className="fb-tags">
                      {REASONS.map((r) => (
                        <button key={r} type="button" className={'fb-tag' + (hiding.reason === r ? ' on' : '')} onClick={() => setHiding({ ...hiding, reason: r })}>
                          {r}
                        </button>
                      ))}
                    </div>
                    <input className="in" value={hiding.reason} maxLength={200} onChange={(e) => setHiding({ ...hiding, reason: e.target.value })} placeholder="Why is it hidden?" />
                    <div className="sx-rep-acts">
                      <button className="btn sec sm" onClick={() => setHiding(null)}>
                        Cancel
                      </button>
                      <button
                        className="btn danger sm"
                        disabled={!!busy || !hiding.reason.trim()}
                        onClick={() => act(v.id, 'hide', 'Review hidden. Only its writer sees it now.', { reason: hiding.reason })}
                      >
                        Hide review
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="sx-rep-acts">
                    {!v.hidden && (
                      <button className="btn danger sm" disabled={!!busy} onClick={() => setHiding({ id: v.id, reason: v.reason || '' })}>
                        Hide
                      </button>
                    )}
                    {v.hidden && (
                      <button className="btn sec sm" disabled={!!busy} onClick={() => act(v.id, 'restore', 'Review shown again.')}>
                        Show again
                      </button>
                    )}
                    {v.open && !v.hidden && (
                      <button className="btn sec sm" disabled={!!busy} onClick={() => act(v.id, 'fine', 'Kept. The review stays up.')}>
                        Looks fine
                      </button>
                    )}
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
