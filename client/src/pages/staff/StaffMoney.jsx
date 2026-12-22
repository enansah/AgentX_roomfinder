import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import ClearX from '../../components/ClearX.jsx';
import { api } from '../../lib/api.js';

const money2 = (n) => 'GH₵' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (n) => 'GH₵' + Number(n).toLocaleString('en-GB');
const ago = (t) => {
  const m = Math.round((Date.now() - new Date(t)) / 6e4);
  const d = Math.round(m / 1440);
  return m < 60 ? Math.max(1, m) + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : d + (d === 1 ? ' day ago' : ' days ago');
};
const SIDES = [
  ['all', 'All', 'list', 'All payments'],
  ['homes', 'Homes', 'home', 'Homes rent'],
  ['hostels', 'Hostels', 'door', 'Hostel fees and plans'],
];
// icon and colours for each type of payment
const LOOK = {
  rent: ['home', '#e4f3f7', '#0e6e8c', 'Rent'],
  fee: ['door', '#efe8f7', '#6b3fa0', 'Hostel fee'],
  plan: ['tag', '#fff1e3', '#a3520b', 'Plan'],
  extra: ['sparkle', '#eef2f4', '#33434c', 'Extra'],
  payout: ['speaker', '#e9f7ef', '#1e7a48', 'Marketer payout'],
  staff: ['users', '#e4f3f7', '#0e6e8c', 'Staff payout'],
};
const TITLE = { plan: 'Landlord plan', sms: 'SMS', boost: 'Boost', credit: 'Call credit', hbill: 'Hostel plan', hpro: 'Hostel plan', hcard: 'Hostel plan', hsms: 'Hostel SMS' };

// the split shown under a payment when it is tapped
function split(t) {
  const dt = new Date(t.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const top = [
    ['Reference', t.ref],
    ['Date', dt],
  ];
  // the marketer who brought the account, when there is one
  const mk = t.mk
    ? [['Marketer', t.mk.ended ? t.mk.name + ' · 12 months ended, earns nothing' : t.mk.name + ' earns ' + money2(t.mk.earn) + ' (' + t.mk.rate + '%)']]
    : [];
  const how = t.auto ? [['Sent by', 'Monday payout run']] : [];
  if (t.kind === 'payout')
    return [...top, ['Paid to', t.to], ['Amount', money2(t.amount)], ['For', 'Marketer earnings (' + t.rate + '%)'], ['Paid with', t.method], ...how];
  // staff payouts: monthly pay, the support bonus or a share
  if (t.kind === 'staff')
    return [
      ...top,
      ['Paid to', t.to],
      ['Monthly pay', money2(t.pay === 'monthly' ? t.amount : 0)],
      ['Bonus', money2(t.pay === 'bonus' ? t.amount : 0)],
      ['Share', money2(t.pay === 'share' ? t.amount : 0)],
      ['Paid with', t.method],
      ...how,
    ];
  if (t.kind === 'rent')
    return [
      ...top,
      ['Rent', money(t.amount)],
      ['Tenant paid', money2(t.total)],
      ["Provider's 1.95%", money2(t.charge) + ' · tenant paid it'],
      ['AGENTX fee (2%)', t.agx > 0 ? money2(t.agx) : 'None · landlord plan is paid'],
      ['Landlord received', money2(t.net)],
      ['Paid with', t.method],
      ...mk,
    ];
  if (t.kind === 'fee')
    return [
      ...top,
      ['Fee', money(t.amount)],
      ['Student paid', money2(t.total)],
      ["Provider's 1.95%", money2(t.charge) + ' · student paid it'],
      ['AGENTX', 'No cut on hostel fees'],
      ['Hostel received', money2(t.net)],
      ['Paid with', t.method],
    ];
  return [
    ...top,
    [TITLE[t.purpose] + ' payment', money2(t.amount)],
    ["Provider's 1.95%", money2(t.charge) + ' · ' + t.payer + ' paid it'],
    ['AGENTX received', money2(t.net)],
    ['Paid with', t.method],
    ...mk,
  ];
}

// Money (manager only): what was paid through the app, what AGENTX earned and each payment's split
export default function StaffMoney() {
  const [params, setParams] = useSearchParams();
  const side = SIDES.some(([k]) => k === params.get('side')) ? params.get('side') : 'all';
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [dd, setDd] = useState(false);
  const [open, setOpen] = useState(null);
  const ddRef = useRef(null);

  // load (search waits a moment after typing stops)
  useEffect(() => {
    const t = setTimeout(
      () =>
        api('/staff/money?' + new URLSearchParams({ side, kind, q }))
          .then((x) => {
            setD(x);
            setErr('');
          })
          .catch((e) => setErr(e.message)),
      q ? 250 : 0,
    );
    return () => clearTimeout(t);
  }, [side, kind, q]);

  // the type list closes on a tap outside it
  useEffect(() => {
    if (!dd) return;
    const off = (e) => !ddRef.current?.contains(e.target) && setDd(false);
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, [dd]);

  const pickSide = (k) => {
    setKind('all');
    setOpen(null);
    setDd(false);
    setParams(k === 'all' ? {} : { side: k }, { replace: true });
  };

  if (err && !d) return <span className="err">{err}</span>;
  if (!d) return null;
  const kinds = d.kinds;
  const kindLabel = (kinds.find(([k]) => k === d.kind) || kinds[0])[1];
  const kpis = [
    ['Paid through the app', money2(d.kpis.paid), 'cash', '#e4f3f7', '#0e6e8c', 'paid'],
    ['AGENTX earned', money2(d.kpis.agx), 'sparkle', '#e9f7ef', '#1e7a48', 'agx'],
    ["Provider's 1.95%", money2(d.kpis.charge), 'shield', '#eef2f4', '#52626c', 'charge'],
    ['Paid to marketers', money2(d.kpis.marketers), 'speaker', '#fff1e3', '#a3520b', 'mk'],
    ['Paid to staff', money2(d.kpis.staff), 'users', '#e4f3f7', '#0e6e8c', 'staff'],
  ];

  return (
    <>
      {/* totals for this side */}
      <div className="mx-kpis">
        {kpis.map(([label, value, ic, bg, fg, k]) => (
          <div key={label} className={'mx-kpi k-' + k}>
            <span className="mx-ic" style={{ background: bg, color: fg }}>
              <Icon name={ic} size={16} />
            </span>
            <b>{value}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>

      {/* All / Homes / Hostels, type, search */}
      <div className="mx-bar">
        <div className="segs mx-sides" role="group" aria-label="Show payments for">
          {SIDES.map(([k, label, ic]) => (
            <button key={k} className={'seg' + (side === k ? ' on' : '')} onClick={() => pickSide(k)}>
              <Icon name={ic} size={16} />
              {label}
            </button>
          ))}
        </div>
        <div className={'mx-dd' + (dd ? ' open' : '')} ref={ddRef}>
          <button className="mx-ddb" onClick={() => setDd(!dd)} aria-expanded={dd} aria-haspopup="listbox">
            <Icon name="filter" size={16} />
            <span>{kindLabel}</span>
            <Icon name="next" size={16} className="nchev" />
          </button>
          {dd && (
            <div className="mx-ddm" role="listbox">
              {kinds.map(([k, label]) => (
                <button
                  key={k}
                  role="option"
                  aria-selected={d.kind === k}
                  className={d.kind === k ? 'on' : ''}
                  onClick={() => {
                    setKind(k);
                    setDd(false);
                    setOpen(null);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        <label className="mx-search">
          <Icon name="search" size={16} />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(null);
            }}
            placeholder="Search a name or reference"
            aria-label="Search a name or reference"
          />
          <ClearX value={q} onClear={() => (setQ(''), setOpen(null))} />
        </label>
      </div>

      <small className="mx-count">
        {SIDES.find(([k]) => k === side)[3]} · {d.count + (d.count === 1 ? ' payment' : ' payments')} · tap one to see the split
      </small>

      {/* the payments; tap one to see the split */}
      <div className="mx-list fitlist">
        {d.rows.map((t) => {
          const [ic, bg, fg, kl] = LOOK[t.kind];
          const isOpen = open === t.id;
          const title = (t.kind === 'plan' || t.kind === 'extra' ? TITLE[t.purpose] : kl) + ' · ' + t.from + ' → ' + t.to;
          return (
            <div key={t.id} className="mx-item">
              <button className={'mx-row' + (isOpen ? ' open' : '')} onClick={() => setOpen(isOpen ? null : t.id)} aria-expanded={isOpen}>
                <span className="mx-bub" style={{ background: bg, color: fg }}>
                  <Icon name={ic} size={16} />
                </span>
                <span className="mx-mid">
                  <b>{title}</b>
                  <small>{(t.place ? t.place + ' · ' : '') + t.method + ' · ' + ago(t.at)}</small>
                </span>
                <span className="mx-amt">
                  <b>{money2(t.total)}</b>
                  <span className={'mx-tag ' + (t.kind === 'payout' || t.kind === 'staff' ? 'out' : t.agx > 0 ? 'earn' : 'none')}>
                    {t.kind === 'payout' || t.kind === 'staff' ? 'Paid out' : t.agx > 0 ? 'AGENTX +' + money2(t.agx) : 'No AGENTX cut'}
                  </span>
                </span>
              </button>
              {isOpen && (
                <div className="mx-det">
                  {split(t).map(([k, v]) => (
                    <div key={k}>
                      <span>{k}</span>
                      <b>{v}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {d.count === 0 && <p className="mx-empty">No payments match.</p>}
        {d.count > d.rows.length && <p className="mx-empty">Showing the newest {d.rows.length}. Search to find older payments.</p>}
      </div>
      <span className="mx-foot">The one paying covers all of the provider's 1.95%. AGENTX keeps 2% of rent and takes nothing from hostel fees.</span>
    </>
  );
}
