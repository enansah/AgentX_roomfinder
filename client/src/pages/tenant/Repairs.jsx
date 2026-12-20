import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { RepairForm, RepairRow, RepairSheet, isOpen } from '../../components/Repairs.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import './tenant.css';

// The tenant's Repairs tab: ask the landlord for a repair, and follow each request (Sent → Seen → In progress → Fixed)
export default function Repairs() {
  const say = useToast();
  const [q, setQ] = useSearchParams();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [asking, setAsking] = useState(false);

  const load = useCallback(
    () =>
      api('/repairs/mine')
        .then((x) => (setD(x), setErr('')))
        .catch((e) => setErr(e.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  // the open request lives in the address (?open=12), so an alert can open it and phone Back closes it
  const openId = q.get('open');
  const shown = d?.repairs.find((r) => r.id === openId);
  const openOne = (r) => setQ({ open: r.id });
  const close = () => setQ({}, { replace: true });

  if (err) return <p className="err page-in">{err}</p>;
  if (!d) return <div className="page-in" />;
  const open = d.repairs.filter(isOpen);
  const past = d.repairs.filter((r) => !isOpen(r));

  return (
    <div className="page-in rq-page">
      <div className="rq-top">
        <span className="rq-top-ic">
          <Icon name="tool" size={20} />
        </span>
        <div>
          <small>REPAIRS</small>
          <h1>Repairs</h1>
        </div>
      </div>

      {!d.tenancy ? (
        <div className="card rq-empty">
          <Icon name="tool" size={28} />
          <b>No room yet</b>
          <span>When you rent a room through AGENTX, you can ask your landlord for repairs here and see when they're fixed.</span>
        </div>
      ) : (
        <>
          <button className="card rq-ask" onClick={() => setAsking(true)} disabled={d.ready === false}>
            <span className="rq-ask-ic">
              <Icon name="plus" size={22} />
            </span>
            <span className="rq-t">
              <b>Ask for a repair</b>
              <small>Water, power, plumbing, locks, leaks, pests… {d.tenancy.landlord} is told straight away.</small>
            </span>
            <Icon name="next" size={18} />
          </button>
          {d.ready === false && <p className="muted">Repairs are being switched on. Try again later.</p>}

          <h3 className="h3">Open{open.length ? ' · ' + open.length : ''}</h3>
          <div className="card rq-list">
            {!open.length && <p className="muted rq-none">Nothing open. Everything is working.</p>}
            {open.map((r) => (
              <RepairRow key={r.id} r={r} onOpen={openOne} />
            ))}
          </div>
          {past.length > 0 && (
            <>
              <h3 className="h3">Done</h3>
              <div className="card rq-list">
                {past.map((r) => (
                  <RepairRow key={r.id} r={r} onOpen={openOne} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {asking && (
        <RepairForm
          landlord={d.tenancy?.landlord}
          onClose={() => setAsking(false)}
          say={say}
          onSent={() => (setAsking(false), say('Sent. Your landlord has been told.'), load())}
        />
      )}
      {shown && <RepairSheet r={shown} side="tenant" onClose={close} onChanged={load} say={say} />}
    </div>
  );
}
