import { useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { api } from '../../lib/api.js';
import { staffInitials, staffWhen } from './staffUtil.js';

// the small icon on each entry, from what was done
const kindOf = (what) => {
  const t = what.toLowerCase();
  return /^signed (in|out)|^set to|password/.test(t)
    ? 'user'
    : /invite/.test(t)
      ? 'mail'
      : /joined|access|manager/.test(t)
        ? 'users'
        : /note/.test(t)
          ? 'file'
          : /chat|replied|solved|took/.test(t)
            ? 'chat'
            : /report|marked|kept|hid/.test(t)
              ? 'flag'
              : 'info';
};

// Activity log: every staff action, newest first, for everyone or one person
export default function StaffLog() {
  const [who, setWho] = useState('');
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/staff/log' + (who ? '?who=' + who : ''))
      .then(setD)
      .catch((e) => setErr(e.message));
  }, [who]);

  if (err) return <span className="err">{err}</span>;
  if (!d) return null;
  return (
    <>
      {/* whose actions to show */}
      <div className="sx-who" role="group" aria-label="Show actions by">
        {[{ id: '', name: 'Everyone' }, ...d.people].map((p) => (
          <button key={p.id} className={'seg' + (String(who) === String(p.id) ? ' on' : '')} onClick={() => setWho(p.id)}>
            {p.name}
          </button>
        ))}
      </div>
      <div className="sx-loglist fitlist">
        {d.log.length === 0 && <div className="card sx-none">Nothing here yet.</div>}
        {d.log.map((e) => (
          <div key={e.id} className="card sx-le">
            <span className="sx-lav">
              {e.photo ? <img className="av-img" src={e.photo} alt="" /> : staffInitials(e.name || 'AGENTX')}
              <span className="sx-lk">
                <Icon name={kindOf(e.what)} size={12} />
              </span>
            </span>
            <span className="sx-lt">
              <span>
                <b>{e.name || 'AGENTX'}</b>
                <small className={'sx-role ' + (e.role === 'manager' ? 'mgr' : 'sup')}>{e.role === 'manager' ? 'Manager' : 'Support team'}</small>
                <small className="sx-lw">{staffWhen(e.at)}</small>
              </span>
              <span>{e.what}</span>
            </span>
          </div>
        ))}
      </div>
      <span className="sx-fine">Every staff action is saved and can't be deleted, so mistakes can be traced.</span>
    </>
  );
}
