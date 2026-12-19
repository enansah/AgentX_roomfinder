import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import PhoneAlerts from './PhoneAlerts.jsx';
import { api } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';

// "Notify me when they reply": a small bell in a chat for the person who is waiting (someone who asked the AGENTX
// team for help, or a renter who wrote to a landlord). It opens a little box: phone alerts on this device, and/or
// one email when the first reply comes (server: lib/replyNotify.js).
// base: '/help' or '/chats/12'; q: '?as=student' for students; as: whose phone alerts; url: the page an alert opens;
// who: "the team" or the landlord's first name; check: changes when the chat changes, to ask the server again
export default function NotifyBell({ base, q = '', as = 'user', url = '/', who = 'they', check }) {
  const say = useToast();
  const [st, setSt] = useState(null); // { can, on, email }
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    let live = true;
    api(base + '/notify' + q)
      .then((d) => live && (setSt(d), setEmail((e) => e || d.email || '')))
      .catch(() => live && setSt(null)); // not set up on this server yet: no bell
    return () => {
      live = false;
    };
  }, [base, q, check]);

  // a tap outside the box closes it
  useEffect(() => {
    if (!open) return;
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  if (!st?.can) return null;

  const save = async (method) => {
    setBusy(true);
    setErr('');
    try {
      const d = await api(base + '/notify' + q, { method, ...(method === 'POST' ? { body: { email } } : {}) });
      setSt((s) => ({ ...s, ...d }));
      say(method === 'POST' ? `We'll email you once when ${who} replies.` : 'Email turned off for this chat.');
      if (method === 'POST') setOpen(false);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="nbell" ref={box}>
      <button
        className={'ib gh nbell-b' + (st.on ? ' on' : '')}
        onClick={() => setOpen(!open)}
        aria-label={st.on ? "We'll email you when they reply" : 'Notify me when they reply'}
        aria-expanded={open}
        title={st.on ? "We'll email you when they reply" : 'Notify me when they reply'}
      >
        <Icon name="bell" size={18} />
        {st.on && <i aria-hidden="true" />}
      </button>
      {open && (
        <div className="nbell-pop" role="dialog" aria-label="Notify me when they reply">
          <b className="nbell-h">Tell me when {who} replies</b>
          {/* phone alerts: every reply while the app is closed */}
          <PhoneAlerts as={as} url={url} />
          {/* or one email, for the first reply */}
          {st.on ? (
            <div className="nbell-on">
              <Icon name="mail" size={16} />
              <span>
                We'll email <b>{st.email}</b> once when {who} replies.
              </span>
              <button className="btn ghost sm" onClick={() => save('DELETE')} disabled={busy}>
                Stop
              </button>
            </div>
          ) : (
            <form className="nbell-mail" onSubmit={(e) => (e.preventDefault(), save('POST'))}>
              <label htmlFor="nbell-in">Or get one email when the first reply comes</label>
              <span>
                <input
                  id="nbell-in"
                  className="in"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="you@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <button className="btn pri sm" disabled={busy || !email.trim()}>
                  Email me
                </button>
              </span>
            </form>
          )}
          {err && <small className="nbell-err">{err}</small>}
        </div>
      )}
    </span>
  );
}
