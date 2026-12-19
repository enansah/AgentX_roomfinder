import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import Dialog from '../../components/Dialog.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { staffInitials } from './staffUtil.js';

const money2 = (n) => 'GH₵' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ago = (t) => {
  const m = Math.round((Date.now() - new Date(t)) / 6e4);
  const d = Math.round(m / 1440);
  return m < 60 ? Math.max(1, m) + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : d + (d === 1 ? ' day ago' : ' days ago');
};
const typePhone = (p) => String(p).replace(/^(\d{3})(\d{3})(\d{0,4}).*/, '$1 $2 $3');
const first = (n) => String(n).split(' ')[0];
// the next Monday payout run: every Monday at 9:00 Ghana time (UTC), e.g. "Mon 21 Dec"
const nextRun = () => {
  const t = new Date();
  const n = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), 9));
  n.setUTCDate(n.getUTCDate() + ((8 - n.getUTCDay()) % 7));
  if (n <= t) n.setUTCDate(n.getUTCDate() + 7);
  return n.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
};
// months left of the 12 an account earns for
const monthsLeft = (at) => 12 - Math.floor((Date.now() - new Date(at)) / (30.4 * 864e5));

// Marketers: who brings landlords and hostels to AGENTX, what they earned and paying them (paying is manager only)
export default function StaffMarketers({ me }) {
  const say = useToast();
  const isMgr = me.role === 'manager' && me.can?.marketers !== false; // sees every marketer
  const canPay = me.role === 'manager' && me.can?.money !== false;
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null); // { name, phone, err }
  const [made, setMade] = useState(null); // { code, first } after adding
  const [ask, setAsk] = useState(null); // the marketer about to be paid
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api('/staff/marketers')
        .then(setD)
        .catch((e) => setErr(e.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  const add = async () => {
    setBusy(true);
    try {
      const r = await api('/staff/marketers', { method: 'POST', body: { name: form.name, phone: form.phone } });
      setForm(null);
      setMade({ code: r.code, first: first(r.name) });
      say(first(r.name) + ' was added. Their code is ' + r.code + '.');
      load();
    } catch (e) {
      setForm({ ...form, err: e.message });
    } finally {
      setBusy(false);
    }
  };
  const pay = async () => {
    const m = ask;
    setBusy(true);
    try {
      const r = await api('/staff/marketers/' + m.id + '/pay', { method: 'POST' });
      say(
        r.status === 'success'
          ? 'Paid ' + money2(r.amount) + ' to ' + first(m.name) + ' by MoMo. Saved in the Activity log.'
          : 'Sending ' + money2(r.amount) + ' to ' + first(m.name) + '. It shows as paid once MoMo confirms.',
      );
      setAsk(null);
      load();
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };

  // add or decline a porter's request (the first one on the team to act wins)
  const answer = async (q, act) => {
    setBusy(true);
    try {
      const r = await api('/staff/marketer-asks/' + q.id + '/' + act, { method: 'POST' });
      say(act === 'add' ? first(r.name) + ' was added. Their code is ' + r.code + '.' : first(r.name) + "'s request was declined.");
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
      load();
    }
  };

  if (err && !d) return <span className="err">{err}</span>;
  if (!d) return null;
  const kpis = [
    ['Marketers', String(d.kpis.marketers), 'speaker', '#fff1e3', '#a3520b'],
    ['Accounts brought in', String(d.kpis.accts), 'users', '#e4f3f7', '#0e6e8c'],
    ['Earned so far', money2(d.kpis.earned), 'sparkle', '#e9f7ef', '#1e7a48'],
    ['To pay now', money2(d.kpis.owed), 'cash', '#fdecea', '#c0392b'],
  ];
  const count = d.list.length + (d.list.length === 1 ? ' marketer' : ' marketers');

  // porters asking to join (whole team), like the prototype: above the totals on phones, at the top of the right column on tablet and PC.
  // It always shows, with a short line when nobody is asking
  const asksEl = (where) => (
    <div className={'card mk-reqs ' + where}>
      <h3 className="mk-rh">
        <span className="mx-bub" style={{ background: '#fff1e3', color: '#a3520b' }}>
          <Icon name="speaker" size={16} />
        </span>
        Porters asking to join · {d.asks.length}
      </h3>
      {d.asks.length === 0 && <p className="mk-rnone">No porters asking right now.</p>}
      {d.asks.map((q) => (
        <div key={q.id} className="mk-req">
          <span className="mk-ava">{staffInitials(q.name)}</span>
          <span className="mx-mid">
            <b>{q.name}</b>
            <small>{'Porter · ' + q.hostel + ' · ' + typePhone(q.phone) + ' · asked ' + ago(q.at)}</small>
          </span>
          <button className="btn pri sm" onClick={() => answer(q, 'add')} disabled={busy}>
            <Icon name="plus" size={16} /> Add
          </button>
          <button className="ib gh" onClick={() => answer(q, 'decline')} disabled={busy} aria-label={'Decline ' + q.name} title="Decline">
            <Icon name="close" size={18} />
          </button>
        </div>
      ))}
    </div>
  );

  return (
    <>
      {/* totals */}
      <div className="mx-kpis mk-kpis">
        {kpis.map(([label, value, ic, bg, fg]) => (
          <div key={label} className="mx-kpi">
            <span className="mx-ic" style={{ background: bg, color: fg }}>
              <Icon name={ic} size={16} />
            </span>
            <b>{value}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>
      {/* porters asking to join: under the totals */}
      {asksEl('')}

      <div className="mk-two pin-cols">
        {/* the marketers */}
        <div className="mk-col">
          <h3 className="h3">Marketers · {count}</h3>
          <div className="mk-auto">
            <Icon name="calendar" size={16} />
            <span>Paid by MoMo every Monday once it's GH₵10 or more. Next: {nextRun()}.</span>
          </div>
          {/* add a marketer, under the Monday payment line */}
          <div className="card mk-add">
            <button
              className="mk-addh"
              onClick={() => {
                setForm(form ? null : { name: '', phone: '', err: '' });
                setMade(null);
              }}
              aria-expanded={!!form}
            >
              <span className="mx-bub" style={{ background: '#e4f3f7', color: '#0e6e8c' }}>
                <Icon name="plus" size={16} />
              </span>
              <b>Add a marketer</b>
              <Icon name="next" size={16} className={'nchev' + (form ? ' up' : '')} />
            </button>
            {form && (
              <div className="mk-form">
                <label className="mk-f">
                  <span className="lbl">Full name</span>
                  <input className="in" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value, err: '' })} placeholder="Kojo Boateng" />
                </label>
                <label className="mk-f">
                  <span className="lbl">MoMo number</span>
                  <input
                    className="in"
                    type="tel"
                    inputMode="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: typePhone(e.target.value.replace(/\D/g, '').slice(0, 10)).trim(), err: '' })}
                    onKeyDown={(e) => e.key === 'Enter' && add()}
                    placeholder="024 123 4567"
                  />
                </label>
                <span className="mk-note">Every marketer earns a fixed 16% of what AGENTX earns from each account they bring in, for its first 12 months.</span>
                {form.err && <span className="err">{form.err}</span>}
                <button className="btn pri block" onClick={add} disabled={busy}>
                  Add marketer
                </button>
              </div>
            )}
            {made && (
              <p className="mk-new">
                <span className="mk-code">{made.code}</span> is {made.first}'s code. Landlords and hostel owners type it when they sign up.
              </p>
            )}
          </div>
          <div className="mk-list">
            {d.list.map((m) => {
              const isOpen = open === m.id;
              const nH = m.accts.filter((a) => a.side === 'homes').length;
              const nS = m.accts.length - nH;
              const acctText =
                [nH ? nH + (nH === 1 ? ' landlord' : ' landlords') : '', nS ? nS + (nS === 1 ? ' hostel' : ' hostels') : ''].filter(Boolean).join(' · ') ||
                'No accounts yet';
              return (
                <div key={m.id} className={'mk-item' + (isOpen ? ' open' : '')}>
                  <div className="mk-top">
                    <span className="mk-ava">{staffInitials(m.name)}</span>
                    <span className="mx-mid">
                      <b>{m.name}</b>
                      <small>{typePhone(m.phone) + ' · added ' + ago(m.at)}</small>
                    </span>
                    {m.failed && <span className="mx-tag fail">Didn't go through</span>}
                    <span className="mx-amt">
                      <b>{money2(m.owed)}</b>
                      <small>to pay</small>
                    </span>
                  </div>
                  <div className="mk-meta">
                    <span className="mk-code">{m.code}</span>
                    {m.porter && <span className="mx-tag mk-porter">Porter{m.shareBy ? ' · added by ' + first(m.shareBy) : ''}</span>}
                    <span>{acctText}</span>
                    <span>Earned {money2(m.earned)}</span>
                    {m.failed && <span className="mk-failw">{m.failed.reason || 'The MoMo payment did not go through.'}</span>}
                  </div>
                  <div className="mk-acts">
                    {canPay && m.owed > 0 && (
                      <button className="btn pri sm" onClick={() => setAsk(m)}>
                        <Icon name="cash" size={16} /> {m.failed ? 'Try again' : 'Pay ' + money2(m.owed) + ' by MoMo'}
                      </button>
                    )}
                    <button className="btn ghost sm" onClick={() => setOpen(isOpen ? null : m.id)} aria-expanded={isOpen}>
                      <Icon name="next" size={16} className="nchev" /> {isOpen ? 'Hide accounts' : 'Show accounts'}
                    </button>
                  </div>
                  {isOpen && (
                    <div className="mk-accts">
                      {m.accts.map((a) => {
                        const left = monthsLeft(a.at);
                        return (
                          <div key={a.side + a.id} className="mk-acct">
                            <span className="mx-bub sm">
                              <Icon name={a.side === 'homes' ? 'home' : 'door'} size={15} />
                            </span>
                            <span className="mx-mid">
                              <b>{a.name}</b>
                              <small>
                                {(a.side === 'homes' ? 'Landlord' : 'Hostel') +
                                  ' · joined ' +
                                  ago(a.at) +
                                  ' · ' +
                                  (left > 0 ? left + (left === 1 ? ' month' : ' months') + ' left' : '12 months ended')}
                              </small>
                            </span>
                            <b>{money2(a.earned)}</b>
                          </div>
                        );
                      })}
                      {m.accts.length === 0 && <p className="mx-empty">No accounts yet. They show here once a landlord or hostel signs up with {m.code}.</p>}
                    </div>
                  )}
                </div>
              );
            })}
            {d.list.length === 0 && (
              <div className="card sx-none">{isMgr ? 'No marketers yet. Add the first one.' : 'You have no marketers yet. Add your first one.'}</div>
            )}
          </div>
        </div>

        {/* how marketers earn */}
        <div className="mk-col">
          <div className="card mk-how">
            <b>
              <span className="mx-bub sm" style={{ background: '#e9f7ef', color: '#1e7a48' }}>
                <Icon name="sparkle" size={15} />
              </span>
              How marketers earn
            </b>
            <ul>
              <li>Each marketer gets a code. Landlords and hostel owners type it when they sign up, and the account is tied to that marketer.</li>
              <li>The marketer earns 16% of what AGENTX earns from that account in its first 12 months: the 2% rent fee and hostel plan payments.</li>
              <li>Hostel fees and free first semesters earn nothing, because AGENTX takes no money from them.</li>
              <li>
                Anyone on the team can add a marketer. Everyone owed GH₵10 or more is paid by MoMo every Monday; the manager can also pay now. Every payment is
                saved in the Activity log.
              </li>
              <li>
                Hostel porters can ask to join from their profile. A Support member who adds a porter earns 5% of what AGENTX earns from that porter's accounts;
                the manager earns none.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* ask before sending money */}
      {ask && (
        <Dialog
          title={'Pay ' + first(ask.name) + ' ' + money2(ask.owed) + '?'}
          cancelLabel="Not now"
          okLabel={busy ? 'Sending…' : 'Pay by MoMo'}
          onCancel={() => !busy && setAsk(null)}
          onOk={() => !busy && pay()}
        >
          {money2(ask.owed)} goes to {ask.name}'s MoMo number {typePhone(ask.phone)}. It is saved in the Activity log.
        </Dialog>
      )}
    </>
  );
}
