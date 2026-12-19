import { useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { staffInitials, staffWhen } from './staffUtil.js';

// what each kind of row in Needs attention looks like, and where a tap goes
const ATT = { report: ['flag', 'red', 'reports'], chat: ['chat', 'org', 'chat'], porter: ['speaker', 'org', 'marketers'] };

// sizes as people read them: 160 KB, 212 MB, 1 GB
const size = (b) =>
  b >= 1024 ** 3 ? +(b / 1024 ** 3).toFixed(b >= 10 * 1024 ** 3 ? 0 : 1) + ' GB' : b >= 1024 ** 2 ? Math.round(b / 1024 ** 2) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
// table names as words: support_messages → support messages
const words = (t) => t.replace(/_/g, ' ');

// Database space (managers): how full the database is, amber from 70%, red from 85%
function DbSpace({ db }) {
  const pct = Math.min(100, Math.round((db.used / db.limit) * 100));
  const lvl = pct >= 85 ? 'red' : pct >= 70 ? 'amber' : 'ok';
  return (
    <div className={'card sx-db ' + lvl}>
      <div className="sx-week-h">
        <b>Database space</b>
        <span className="sx-db-pct">{pct}%</span>
      </div>
      <span className="sx-db-n">
        <b>{size(db.used)}</b> used of {size(db.limit)}
      </span>
      <i className="sx-db-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Database space used">
        <i style={{ width: Math.max(pct, 2) + '%' }} />
      </i>
      {lvl === 'red' && <span className="sx-db-say">Getting full: plan to move to Render's database.</span>}
      {lvl === 'amber' && <span className="sx-db-say">Filling up: keep an eye on it.</span>}
      {db.tables?.length > 0 && (
        <small className="sx-db-top">Biggest: {db.tables.slice(0, 3).map((t) => words(t.name) + ' ' + size(t.bytes)).join(' · ')}</small>
      )}
    </div>
  );
}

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
    {
      label: 'Open reports',
      value: d.kpis.reports,
      icon: 'flag',
      cls: 'red',
      to: 'reports',
    },
    {
      label: 'Chats waiting',
      value: d.kpis.chats,
      icon: 'chat',
      cls: 'org',
      to: 'chat',
    },
    {
      label: 'Rooms hidden',
      value: d.kpis.hidden,
      icon: 'shield',
      cls: 'teal',
      to: 'reports?f=done',
    },
    {
      label: 'Average reply',
      value: d.kpis.reply || '—',
      icon: 'calendar',
      cls: 'grn',
      to: 'chat',
    },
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

      {/* the team this week (manager) on the left, what needs attention on the right; one column on phones */}
      <div className="sx-two pin-cols">
        {d.team && (
          <div className="sx-col">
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
                      <span>
                        {m.done} done · {m.reply ? m.reply + ' reply' : 'no chats yet'}
                      </span>
                    </span>
                    <i>
                      <i
                        style={{
                          width: Math.round((m.done / most) * 100) + '%',
                        }}
                      />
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
            {d.db && <DbSpace db={d.db} />}
          </div>
        )}

        {/* reports, chats waiting and porters asking to be marketers, newest first */}
        <div className="sx-col">
          <h3 className="h3">Needs attention</h3>
          {d.attention.length === 0 && <div className="card sx-none">All caught up. Nothing waiting.</div>}
          {d.attention.length > 0 && (
            <div className="card sx-att">
              {d.attention.map((a) => {
                const [ic, cls, to] = ATT[a.kind] || ATT.report;
                return (
                  <button key={a.id} onClick={() => go(to)}>
                    <span className={'sx-kic ' + cls}>
                      <Icon name={ic} size={18} />
                    </span>
                    <span className="sx-att-t">
                      <b>{a.title}</b>
                      <small>{a.sub}</small>
                    </span>
                    <small className="sx-att-w">{staffWhen(a.at)}</small>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
