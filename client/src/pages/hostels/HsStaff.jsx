import { useState } from 'react';
import Icon from '../../components/Icon.jsx';
import Dialog from '../../components/Dialog.jsx';
import { phoneOk, typePhone } from '../../lib/phone.js';
import { hsAgo } from '../../lib/hostels.js';

// what the manager can let each porter do; all on to start
export const HS_DUTIES = [
  ['fees', 'Record payments', 'Record fee payments and send fee reminders.'],
  ['totals', 'See the money collected', 'See how much has been collected in all.'],
  ['notices', 'Post notices', 'Write notices to students.'],
  ['add', 'Add students', 'Add new students and give beds to bed requests.'],
  ['rooms', 'Edit room names', 'Change the name of a room, like A101 to A-101.'],
];
const first = (n) => String(n || '').split(' ')[0];
const low = (t) => t.charAt(0).toLowerCase() + t.slice(1);
// "Can record payments, post notices and add students", or "Basic duties only"
const canText = (d) => {
  const on = HS_DUTIES.filter(([k]) => d[k]).map(([, label]) => label.toLowerCase());
  return on.length ? 'Can ' + (on.length > 1 ? on.slice(0, -1).join(', ') + ' and ' + on[on.length - 1] : on[0]) : 'Basic duties only';
};

// Staff and visitors: porters with their duties and invites (manager), and the visitors book (everyone)
export function StaffTab({ h, run, say, start }) {
  const isMgr = h.role === 'manager';
  const [open, setOpen] = useState(start || (isMgr ? 'staff' : 'visitors'));
  const [duty, setDuty] = useState(''); // the porter whose duties are showing
  const [inv, setInv] = useState({ name: '', phone: '' });
  const [vis, setVis] = useState({ name: '', who: '' });
  const [drop, setDrop] = useState(null); // the porter to remove, while asking
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const inside = h.visitors.filter((v) => !v.out_at).length;

  // one call at a time; the error shows under the form it came from
  const act = async (fn) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    }
    setBusy(false);
  };
  const flip = (k) => {
    setErr('');
    setOpen(open === k ? '' : k);
  };
  const invite = () => {
    if (!inv.name.trim()) return setErr('Enter their full name');
    if (!phoneOk(inv.phone)) return setErr('Enter a 10-digit phone number starting with 0');
    act(async () => {
      await run('/staff', 'POST', { name: inv.name, phone: inv.phone.replace(/\s/g, '') });
      setInv({ name: '', phone: '' });
      say('Invite sent by SMS. They sign in with Manage my hostel.');
    });
  };
  const toggle = (p, k, label) =>
    act(async () => {
      const on = !p.duties[k];
      await run('/staff/' + p.id, 'PATCH', { duty: k, on });
      say(first(p.name) + (on ? ' can now ' : ' can no longer ') + low(label) + '.');
    });
  const remove = () =>
    act(async () => {
      await run('/staff/' + drop.id, 'DELETE');
      say(first(drop.name) + ' no longer has access.');
      setDrop(null);
    });
  const signIn = () => {
    if (!vis.name.trim() || !vis.who.trim()) return setErr('Enter the visitor and who they are visiting');
    act(async () => {
      await run('/visitors', 'POST', { name: vis.name, visiting: vis.who });
      setVis({ name: '', who: '' });
      say('Visitor signed in.');
    });
  };
  const signOut = (v) => act(() => run('/visitors/' + v.id + '/out', 'POST'));

  return (
    <>
      {/* two fold-out lists: Staff (manager only) and Visitors */}
      <div className="hs-ddbar">
        {isMgr && (
          <button className={'hs-dd' + (open === 'staff' ? ' on' : '')} onClick={() => flip('staff')} aria-expanded={open === 'staff'}>
            <span className="hs-h2-ic">
              <Icon name="user" />
            </span>
            <b>Staff</b>
            <em>{h.staff.length}</em>
            <Icon name="next" size={16} className="hs-dd-ch" />
          </button>
        )}
        <button className={'hs-dd' + (open === 'visitors' ? ' on' : '')} onClick={() => flip('visitors')} aria-expanded={open === 'visitors'}>
          <span className="hs-h2-ic">
            <Icon name="users" />
          </span>
          <b>Visitors</b>
          <em>{inside} in</em>
          <Icon name="next" size={16} className="hs-dd-ch" />
        </button>
      </div>

      <div className="hs-ddbody">
        {/* porters: duties fold out from each one; recent profile changes; invite */}
        {isMgr && open === 'staff' && (
          <>
            {h.staff.length > 0 && (
              <div className="hs-list">
                {h.staff.map((p) => {
                  const op = duty === String(p.id);
                  return (
                    <div key={p.id} className={'hs-sitem' + (op ? ' open' : '')}>
                      <div className="hs-srow">
                        <button
                          className="hs-sdd"
                          onClick={() => setDuty(op ? '' : String(p.id))}
                          aria-expanded={op}
                          aria-label={(op ? 'Hide' : 'Show') + ' what ' + first(p.name) + ' can do'}
                        >
                          <span className="hs-yr-ic">
                            <Icon name="shield" size={16} />
                            {p.photo_url && <img className="av-img" src={p.photo_url} alt="" />}
                          </span>
                          <span className="hs-grow">
                            <span className="hs-namerow">
                              <b>{p.name}</b>
                              <span className="hs-chip info">Porter</span>
                            </span>
                            <small>
                              {typePhone(p.phone)} · {canText(p.duties)}
                            </small>
                          </span>
                          <span className={'hs-chip ' + (p.joined ? 'ok' : 'info')}>{p.joined ? 'Active' : 'Invite sent'}</span>
                          <Icon name="next" size={16} className="hs-sdd-ch" />
                        </button>
                        <button className="ib gh" onClick={() => setDrop(p)} aria-label={'Remove ' + p.name}>
                          <Icon name="trash" size={16} />
                        </button>
                      </div>
                      {op && (
                        <div className="hs-duty">
                          <small className="hs-duty-h">What {first(p.name)} can do</small>
                          {HS_DUTIES.map(([k, label, text]) => (
                            <div key={k} className="hs-row hs-between">
                              <span className="hs-grow">
                                <b>{label}</b>
                                <small className="hs-note">{text}</small>
                              </span>
                              <button
                                className={'hs-tgl' + (p.duties[k] ? ' on' : '')}
                                onClick={() => toggle(p, k, label)}
                                role="switch"
                                aria-checked={p.duties[k]}
                                aria-label={label + ' for ' + p.name}
                                disabled={busy}
                              >
                                <i />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {h.changes.length > 0 && (
              <div className="hs-card hs-chg">
                <b>Recent profile changes</b>
                {h.changes.map((c) => (
                  <div key={c.id} className="hs-chg-row">
                    <span className="hs-yr-ic">
                      <Icon name="user" size={16} />
                    </span>
                    <span className="hs-grow">
                      <span>{c.text}</span>
                      <small>{hsAgo(c.created_at)}</small>
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="hs-card hs-compose">
              <b>Invite a porter</b>
              <div className="hs-row">
                <input
                  className="in"
                  value={inv.name}
                  onChange={(e) => setInv({ ...inv, name: e.target.value })}
                  placeholder="Full name"
                  aria-label="Full name"
                />
                <input
                  className="in"
                  type="tel"
                  inputMode="tel"
                  value={inv.phone}
                  onChange={(e) => setInv({ ...inv, phone: typePhone(e.target.value) })}
                  onKeyDown={(e) => e.key === 'Enter' && invite()}
                  placeholder="Phone number"
                  aria-label="Phone number"
                />
              </div>
              {err && <span className="err">{err}</span>}
              <div className="hs-row hs-end">
                <button className="btn hs-btn" onClick={invite} disabled={busy}>
                  <Icon name="mail" size={16} />
                  Send invite
                </button>
              </div>
            </div>
          </>
        )}

        {/* visitors: sign one in, then sign them out when they leave */}
        {open === 'visitors' && (
          <>
            <div className="hs-card hs-compose">
              <div className="hs-row">
                <input
                  className="in"
                  value={vis.name}
                  onChange={(e) => setVis({ ...vis, name: e.target.value })}
                  placeholder="Visitor's name"
                  aria-label="Visitor's name"
                />
                <input
                  className="in"
                  value={vis.who}
                  onChange={(e) => setVis({ ...vis, who: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && signIn()}
                  placeholder="Visiting who?"
                  aria-label="Visiting who?"
                />
              </div>
              <button className="btn hs-btn" onClick={signIn} disabled={busy}>
                Sign visitor in
              </button>
              {err && <span className="err">{err}</span>}
            </div>
            <div className="hs-list">
              {h.visitors.map((v) => (
                <div key={v.id} className="hs-srow">
                  <span className="hs-grow">
                    <b>{v.name}</b>
                    <small>
                      Visiting {v.visiting} · In {hsAgo(v.in_at)}
                    </small>
                  </span>
                  <span className={'hs-chip' + (v.out_at ? '' : ' warn')}>{v.out_at ? 'Left ' + hsAgo(v.out_at) : 'Still inside'}</span>
                  {!v.out_at && (
                    <button className="btn ghost sm" onClick={() => signOut(v)} disabled={busy}>
                      Sign out
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        {!open && <p className="hs-empty">Tap Staff or Visitors to open it.</p>}
      </div>

      {/* ask before taking a porter's access away */}
      {drop && (
        <Dialog title={'Remove ' + drop.name + '?'} okLabel="Remove" onCancel={() => setDrop(null)} onOk={remove} danger busy={busy}>
          They can no longer open {h.name}. You can invite them again later.
        </Dialog>
      )}
    </>
  );
}
