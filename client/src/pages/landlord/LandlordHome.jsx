import { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import AutoPayCard from '../../components/AutoPayCard.jsx';
import Logo from '../../components/Logo.jsx';
import RemindSheet from './RemindSheet.jsx';
import RoomRequests from './RoomRequests.jsx';
import { api } from '../../lib/api.js';
import { money } from '../../lib/rooms.js';
import { tStat, initialsOf } from '../../lib/tenants.js';
import { planText } from '../../lib/plan.js';
import { useAuth } from '../../lib/auth.jsx';
import { shortName } from '../../lib/names.js';

// Landlord Home: this month's rent, who needs attention, the plan and rooms
export default function LandlordHome() {
  const nav = useNavigate();
  const { user } = useAuth();
  const { askSignOut } = useOutletContext();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [remind, setRemind] = useState(null);

  const load = () =>
    Promise.all([
      api('/landlord/tenants'),
      api('/landlord/rooms'),
      api('/landlord/plan'),
      api('/landlord/requests'),
      api('/repairs/landlord').catch(() => ({ fresh: 0, open: 0 })), // repairs never stop Home loading
    ])
      .then(([t, r, p, q, fix]) => (setD({ ...t, rooms: r.rooms, plan: p.plan, card: p.card, askCard: p.askCard, requests: q.requests, readOnly: q.readOnly, fix }), setError('')))
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  if (!d)
    return (
      <div className="page-in">
        <p className="err">{error}</p>
      </div>
    );

  const all = d.tenants.map((t) => ({ t, s: tStat(t) }));
  const att = all.filter((x) => x.s.late || x.s.soon).sort((a, b) => a.s.days - b.s.days);
  const expected = d.tenants.reduce((s, t) => s + t.rent, 0);
  const pct = expected ? Math.min(100, Math.round((d.received / expected) * 100)) : 0;
  const month = new Date().toLocaleDateString('en-GB', { month: 'long' });
  const plan = planText(d.plan);
  const toPlan = () => nav('/landlord/plan');
  // Not now: the automatic payment card goes away (it comes back once, 3 days before the free month ends)
  const later = () => {
    setD((x) => ({ ...x, askCard: false }));
    api('/landlord/plan/card/later', { method: 'POST' }).catch(() => {});
  };

  return (
    <div className="page-in">
      {/* people who booked a room or said they moved in */}
      <RoomRequests list={d.requests} readOnly={d.readOnly} onChange={load} />

      {/* plan due or unpaid: the banner is in the frame, on every landlord page (LandlordLayout) */}

      <div className="lh-two">
        <div className="lh-col">
          {/* greeting */}
          <div className="lh-top">
            <div className="lh-hi">
              <span className="tn-h1-ic">
                <Icon name="home" size={20} />
              </span>
              <div>
                <small>LANDLORD</small>
                <h1>Hi, {shortName(user.name)}</h1>
              </div>
            </div>
            <Logo />
          </div>

          {/* name card with sign out (phones; the side menu has it on bigger screens) */}
          <div className="card lh-me">
            {user.photo_url ? (
              <span className="lh-av pic">
                <Icon name="user" size={22} />
                <img src={user.photo_url} alt="" />
              </span>
            ) : (
              <span className="lh-av">{initialsOf(user.name)}</span>
            )}
            <div className="lh-grow" title={user.name}>
              <b>{shortName(user.name)}</b>
              <small>Landlord</small>
            </div>
            <button className="btn ghost lh-out" onClick={askSignOut} aria-label="Sign out">
              <Icon name="logout" size={18} />
              Sign out
            </button>
          </div>

          {/* this month's rent */}
          <div className="hero lh-hero">
            <small className="lh-hero-k">Rent received in {month}</small>
            <div>
              <b className="lh-hero-big">{money(d.received)}</b>
              <span className="lh-hero-of"> of {money(expected)} a month</span>
            </div>
            <div className="lh-bar">
              <i style={{ width: pct + '%' }} />
            </div>
            <div className="lh-counts">
              <div>
                <b>{all.filter((x) => !x.s.late && !x.s.soon).length}</b>
                <small>Paid up</small>
              </div>
              <div>
                <b>{all.filter((x) => x.s.soon).length}</b>
                <small>Due soon</small>
              </div>
              <div>
                <b>{all.filter((x) => x.s.late).length}</b>
                <small>Late</small>
              </div>
            </div>
          </div>

          {/* repair requests from tenants, with how many are new */}
          <Link to="/landlord/repairs" className="card lh-rooms lh-fix">
            <Icon name="tool" />
            <span className="lh-grow">
              Repairs
              <small>{d.fix.open ? d.fix.open + (d.fix.open === 1 ? ' repair open' : ' repairs open') : 'No repairs waiting'}</small>
            </span>
            {d.fix.fresh > 0 && <span className="rq-badge">{d.fix.fresh} new</span>}
            <Icon name="next" size={18} />
          </Link>
        </div>

        <div className="lh-col">
          {/* late or due soon */}
          <div className="lh-att-h">
            <h3 className="h3">Needs your attention</h3>
            <Link to="/landlord/tenants" className="btn ghost sm">
              All tenants
            </Link>
          </div>
          {!att.length ? (
            <div className="card lh-none">
              <span>
                <Icon name="check" />
              </span>
              Everyone is paid up. Nothing to do.
            </div>
          ) : (
            <div className="card tn-list">
              {att.map(({ t, s }) => (
                <div key={t.id} className="lh-att">
                  <Link to={'/landlord/tenants/' + t.id} className="lh-att-t">
                    <span className="tn-av">{initialsOf(t.name)}</span>
                    <span className="tn-row-t">
                      <b>{t.name}</b>
                      <small>
                        {t.room} · {money(t.rent)}/mo
                      </small>
                      <span className={'tn-st ' + s.cls}>{s.label}</span>
                    </span>
                  </Link>
                  <button className="btn sec sm" onClick={() => setRemind([t])}>
                    Remind
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* plan */}
          <button className="card lpl-link" onClick={toPlan}>
            <span className="lp-plan-ic">
              <Icon name="tag" />
            </span>
            <span className="lh-grow">
              <small>Your plan</small>
              <b>{plan.head}</b>
            </span>
            <span className={'lp-plan-tag ' + d.plan.state}>{plan.tag}</span>
            <Icon name="next" size={18} />
          </button>

          {/* set up automatic payment: optional, only in the free month */}
          {d.askCard && (
            <AutoPayCard
              text="Set up automatic payment and your card pays for your plan each month."
              onSetUp={() => nav('/landlord/plan', { state: { pay: 'card' } })}
              onLater={later}
            />
          )}

          {/* rooms */}
          <Link to="/landlord/rooms" className="card lh-rooms">
            <Icon name="door" />
            <span className="lh-grow">
              My rooms
              <small>{d.rooms.length ? d.rooms.length + (d.rooms.length === 1 ? ' room' : ' rooms') + ' on the map' : 'No empty rooms listed on the map'}</small>
            </span>
            <Icon name="next" size={18} />
          </Link>
        </div>
      </div>

      {remind && <RemindSheet tenants={remind} sms={d.sms} onClose={() => setRemind(null)} onSent={load} />}
    </div>
  );
}
