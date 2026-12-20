import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { RepairRow, RepairSheet, isOpen } from '../../components/Repairs.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import '../tenant/tenant.css';

// The landlord's Repairs list: requests from current tenants, new and urgent first; ?tenant=ID shows one tenant's
export default function LandlordRepairs() {
  const say = useToast();
  const [q, setQ] = useSearchParams();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('open');
  const tenant = q.get('tenant');

  const load = useCallback(
    () =>
      api('/repairs/landlord' + (tenant ? '?tenant=' + tenant : ''))
        .then((x) => (setD(x), setErr('')))
        .catch((e) => setErr(e.message)),
    [tenant],
  );
  useEffect(() => {
    load();
  }, [load]);

  // the open request lives in the address (?open=12), so an alert can open it and phone Back closes it
  const openId = q.get('open');
  const shown = d?.repairs.find((r) => r.id === openId);
  const openOne = (r) => setQ({ ...(tenant ? { tenant } : {}), open: r.id });
  const close = () => setQ(tenant ? { tenant } : {}, { replace: true });

  if (err) return <p className="err page-in">{err}</p>;
  if (!d) return <div className="page-in" />;
  const list = d.repairs.filter((r) => (tab === 'open' ? isOpen(r) : !isOpen(r)));

  return (
    <div className="page-in rq-page">
      <div className="rq-top">
        <span className="rq-top-ic">
          <Icon name="tool" size={20} />
        </span>
        <div>
          <small>LANDLORD</small>
          <h1>Repairs</h1>
        </div>
        {d.fresh > 0 && <span className="rq-badge">{d.fresh} new</span>}
      </div>
      {tenant && d.repairs[0] && <p className="muted">Repairs from {d.repairs[0].tenant}</p>}

      <div className="rq-tabs" role="tablist">
        {[
          ['open', 'Open', d.open],
          ['done', 'Done', d.repairs.length - d.open],
        ].map(([k, label, n]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label} {n > 0 && <small>{n}</small>}
          </button>
        ))}
      </div>

      <div className="card rq-list">
        {!list.length && (
          <p className="muted rq-none">
            {d.ready === false
              ? 'Repairs are being switched on.'
              : tab === 'open'
                ? 'No repairs waiting. Tenants ask from their Repairs tab and you get an alert.'
                : 'No finished repairs yet.'}
          </p>
        )}
        {list.map((r) => (
          <RepairRow key={r.id} r={r} who={r.tenant} onOpen={openOne} />
        ))}
      </div>

      {shown && <RepairSheet r={shown} side="landlord" onClose={close} onChanged={load} say={say} />}
    </div>
  );
}
