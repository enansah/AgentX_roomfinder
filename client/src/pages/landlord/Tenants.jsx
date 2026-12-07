import { useCallback, useEffect, useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import RemindSheet from './RemindSheet.jsx';
import { api } from '../../lib/api.js';
import { money } from '../../lib/rooms.js';
import { tStat, initialsOf } from '../../lib/tenants.js';
import { useAuth } from '../../lib/auth.jsx';

// My tenants: rent received this month, who is late, and every tenant with their status.
// Add tenant and a tenant's own page open over it (child routes).
export default function Tenants() {
  const nav = useNavigate();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [remind, setRemind] = useState(null);

  const load = useCallback(
    () =>
      api('/landlord/tenants')
        .then((d) => (setData(d), setError('')))
        .catch((e) => setError(e.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  // unverified landlords verify first
  const add = () => (user.verified ? nav('/landlord/tenants/new') : nav('/landlord/verify', { state: { for: 'addTenant', from: '/landlord/tenants' } }));

  if (error && !data)
    return (
      <div className="page-in">
        <p className="err">{error}</p>
      </div>
    );
  if (!data) return <div className="page-in" />;

  const list = data.tenants;
  const expected = list.reduce((s, t) => s + t.rent, 0);
  const stats = list.map(tStat);
  const late = list.filter((t, i) => stats[i].late);
  const pct = expected ? Math.min(100, Math.round((data.received / expected) * 100)) : 0;
  const month = new Date().toLocaleDateString('en-GB', { month: 'long' });

  return (
    <div className="page-in">
      <div className="tn-top">
        <h1 className="h1 tn-h1">
          <span className="tn-h1-ic">
            <Icon name="users" size={20} />
          </span>
          My tenants
        </h1>
        <button className="btn sec sm" onClick={add}>
          <Icon name="plus" size={18} /> Add tenant
        </button>
      </div>

      {/* no tenants yet */}
      {!list.length && (
        <div className="card tn-empty">
          <span className="tn-empty-ic">
            <Icon name="user" size={24} />
          </span>
          <b>Track rent for tenants you already have</b>
          <span>Add each tenant's room, rent and the date they've paid up to. No listing on the map needed.</span>
          <button className="btn" onClick={add}>
            <Icon name="plus" size={18} /> Add your first tenant
          </button>
        </div>
      )}

      {!!list.length && (
        <div className="tn-two">
          {/* this month's rent */}
          <div className="card tn-sum">
            <div className="tn-sum-top">
              <div>
                <small>Received in {month}</small>
                <div>
                  <b className="tn-sum-big">{money(data.received)}</b>
                  <span className="tn-sum-of"> of {money(expected)} a month</span>
                </div>
              </div>
              <div className="tn-sum-side">
                <span className="tn-h1-ic">
                  <Icon name="cash" size={20} />
                </span>
                <span className="badge">
                  {list.length - stats.filter((s) => s.late || s.soon).length} of {list.length} paid up
                </span>
              </div>
            </div>
            <div className="tn-bar">
              <i style={{ width: pct + '%' }} />
            </div>
            {!!late.length && (
              <div className="tn-late">
                <Icon name="info" size={18} />
                <span>
                  {late.length} {late.length === 1 ? 'tenant is' : 'tenants are'} late
                </span>
                <button className="btn sm" onClick={() => setRemind(late)}>
                  Remind all
                </button>
              </div>
            )}
          </div>

          {/* every tenant */}
          <div className="tn-col">
            <div className="card tn-list">
              {list.map((t, i) => (
                <Link key={t.id} to={'/landlord/tenants/' + t.id} className="tn-row">
                  <span className="tn-av">
                    {initialsOf(t.name)}
                    {t.joined && (
                      <span className="tn-tick">
                        <Icon name="check" size={9} />
                      </span>
                    )}
                  </span>
                  <span className="tn-row-t">
                    <b>{t.name}</b>
                    <small>
                      {t.room} · {money(t.rent)}/mo
                    </small>
                  </span>
                  <span className={'tn-st ' + stats[i].cls}>{stats[i].label}</span>
                  <Icon name="next" size={18} />
                </Link>
              ))}
            </div>
            <span className="hint tn-key">
              <i />
              Tick = tenant is on AGENTX and pays in the app
            </span>
          </div>
        </div>
      )}

      {remind && <RemindSheet tenants={remind} sms={data.sms} onClose={() => setRemind(null)} onSent={load} />}

      <Outlet context={{ reload: load, sms: data.sms }} />
    </div>
  );
}
