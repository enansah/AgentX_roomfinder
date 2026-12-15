import { useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { staffInitials, staffWhen } from './staffUtil.js';

// Overview: hello line, four number tiles, the team this week (manager) and what needs attention
export default function StaffOverview({ me, go }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/staff/overview')
      .then(setD)
      .catch((e) => setErr(e.message));
  }, []);

  if (err) return <span className="err">{err}</span>;
  if (!d) return null;
  const tiles = [
    { label: 'Open reports', value: d.kpis.reports, icon: 'flag', cls: 'red', to: 'reports' },
    { label: 'Chats waiting', value: d.kpis.chats, icon: 'chat', cls: 'org', to: 'chat' },
    { label: 'Rooms hidden', value: d.kpis.hidden, icon: 'shield', cls: 'teal', to: 'reports?f=done' },
    { label: 'Average reply', value: d.kpis.reply || '—', icon: 'calendar', cls: 'grn', to: 'chat' },
  ];
  const most = Math.max(1, ...(d.team || []).map((m) => m.done));

  return (
    <>
      <span className="sx-hello">Good day, {me.name.split(' ')[0]}. Here is what needs you today.</span>
      <div className="sx-kpis">
        {tiles.map((k) => (
          <button key={k.label} className="card sx-kpi" onClick={() => go(k.to)}>
            <span className={'sx-kic ' + k.cls}>
              <Icon name={k.icon} size={18} />
            </span>
            <span>
              <b>{k.value}</b>
              <small>{k.label}</small>
            </span>
          </button>
        ))}
      </div>

      {/* the team this week (manager only) */}
      {d.team && (
        <div className="card sx-week">
          <div className="sx-week-h">
            <b>Team this week</b>
            <button className="btn ghost sm" onClick={() => go('team')}>
              Manage team
            </button>
          </div>
          {d.team.map((m) => (
            <div key={m.id} className="sx-wrow">
              {/* their picture when they have set one, else their initials */}
              <span className="sx-wav">
                {m.photo ? <img className="av-img" src={m.photo} alt="" /> : staffInitials(m.name)}
                <i className={m.online ? 'on' : ''} />
              </span>
              <span className="sx-wt">
                <span>
                  <b>{m.name}</b>
                  <span>{m.done} done · new</span>
                </span>
                <i>
                  <i style={{ width: Math.round((m.done / most) * 100) + '%' }} />
                </i>
              </span>
            </div>
          ))}
          {d.pending > 0 && (
            <button className="sx-pend" onClick={() => go('team')}>
              <Icon name="user" size={18} />
              <span>
                {d.pending} {d.pending === 1 ? 'invite is' : 'invites are'} waiting to be accepted
              </span>
              <b>View</b>
            </button>
          )}
        </div>
      )}

      <h3 className="h3">Needs attention</h3>
      {d.porters > 0 && (
        <button className="sx-pend sx-por" onClick={() => go('marketers')}>
          <Icon name="speaker" size={18} />
          <span>{d.porters === 1 ? '1 porter is asking to be a marketer' : d.porters + ' porters are asking to be marketers'}</span>
          <b>View</b>
        </button>
      )}
      {d.attention.length === 0 && !d.porters && <div className="card sx-none">All caught up. Nothing waiting.</div>}
      {d.attention.length > 0 && (
        <div className="card sx-att">
          {d.attention.map((a) => (
            <button key={a.id} onClick={() => go('reports')}>
              <span className="sx-kic red">
                <Icon name="flag" size={18} />
              </span>
              <span className="sx-att-t">
                <b>{a.title}</b>
                <small>{a.sub}</small>
              </span>
              <small className="sx-att-w">{staffWhen(a.at)}</small>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
