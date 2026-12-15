import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import Dialog from '../../components/Dialog.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { staffInitials } from './staffUtil.js';

export const money2 = (n) => 'GH₵' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const first = (n) => String(n).split(' ')[0];

// a payout's state: paid, on its way, or failed with Try again
export function PayState({ last, label, onPay, payLabel, busy }) {
  if (last?.status === 'success') return <span className="mx-tag earn">{label} paid</span>;
  if (last?.status === 'pending') return <span className="mx-tag">On its way</span>;
  return (
    <span className="pay-pay">
      {last?.status === 'failed' && <span className="pay-fail">Didn't go through{last.reason ? ': ' + last.reason : ''}</span>}
      {onPay && (
        <button className="btn pri sm" onClick={onPay} disabled={busy}>
          <Icon name="cash" size={16} /> {last?.status === 'failed' ? 'Try again' : payLabel}
        </button>
      )}
    </span>
  );
}

// Team page (manager): the support bonus rule, and each Support member's monthly pay, bonus, share and chat access
export default function StaffPay({ chat }) {
  const say = useToast();
  const [d, setD] = useState(null);
  const [edit, setEdit] = useState(null); // { id, name, monthly, on, pct, err } or { rule: true, amount, stars, reply, err }
  const [ask, setAsk] = useState(null); // { p, kind, amount, what } before paying
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api('/staff/pay')
        .then(setD)
        .catch((e) => say(e.message)),
    [say],
  );
  useEffect(() => {
    load();
  }, [load]);

  // save the bonus rule or a person's pay
  const save = async () => {
    setBusy(true);
    try {
      if (edit.rule) await api('/staff/pay/rule', { method: 'PUT', body: { amount: edit.amount, stars: edit.stars, reply: edit.reply } });
      else await api('/staff/pay/' + edit.id, { method: 'PUT', body: { monthly: edit.monthly, on: edit.on, pct: edit.pct } });
      say(edit.rule ? 'Support bonus saved.' : first(edit.name) + "'s pay saved. Saved in the Activity log.");
      setEdit(null);
      load();
    } catch (e) {
      setEdit({ ...edit, err: e.message });
    } finally {
      setBusy(false);
    }
  };
  // pay now by MoMo
  const pay = async () => {
    setBusy(true);
    try {
      const r = await api('/staff/pay/' + ask.p.id + '/' + ask.kind, { method: 'POST' });
      say(
        r.status === 'success'
          ? 'Paid ' + money2(r.amount) + ' to ' + first(ask.p.name) + ' by MoMo. Saved in the Activity log.'
          : 'Sending ' + money2(r.amount) + ' to ' + first(ask.p.name) + '. It shows as paid once MoMo confirms.',
      );
    } catch (e) {
      say(e.message);
    } finally {
      setAsk(null);
      setBusy(false);
      load();
    }
  };

  if (!d) return null;
  const r = d.rule;
  return (
    <>
      <h3 className="h3">Pay and chat access</h3>

      {/* one bonus rule for everyone */}
      <div className="card pay-rule">
        <span className="pay-ic">
          <Icon name="star" size={18} />
        </span>
        <span className="mx-mid">
          <b>Support bonus</b>
          <small>
            {r.amount > 0
              ? `${money2(r.amount)} a month to each person with ${r.stars}★ or more and a ${r.reply} min reply or faster, on their live chats`
              : 'Off · set an amount to reward good support'}
          </small>
        </span>
        <button className="btn ghost sm" onClick={() => setEdit({ rule: true, amount: r.amount, stars: r.stars, reply: r.reply, err: '' })}>
          <Icon name="edit" size={16} /> {r.amount > 0 ? 'Edit' : 'Set amount'}
        </button>
      </div>

      {d.people.length === 0 && <div className="card sx-none">No Support members yet. Invite one above.</div>}
      <div className="pay-list">
        {d.people.map((p) => {
          const m = p.monthly;
          const b = p.bonus;
          const sh = p.share;
          return (
            <div key={p.id} className="card pay-card">
              <div className="pay-top">
                <span className="sx-mav">{p.photo ? <img className="av-img" src={p.photo} alt="" /> : staffInitials(p.name)}</span>
                <span className="mx-mid">
                  <b>{p.name}</b>
                  <small>{p.momo ? 'MoMo ' + p.phone : p.phone + ' · not a MoMo number, payouts will fail'}</small>
                </span>
                <button className="btn ghost sm" onClick={() => setEdit({ id: p.id, name: p.name, monthly: m.amount, on: m.on, pct: sh.pct, err: '' })}>
                  <Icon name="edit" size={16} /> Edit pay
                </button>
              </div>

              {/* monthly pay */}
              <div className="pay-line">
                <span className="pay-k">
                  <b>Monthly pay</b>
                  <small>{m.amount > 0 ? money2(m.amount) + (m.on ? '' : ' · switched off') : 'Not set'}</small>
                </span>
                {m.amount > 0 && m.on && (
                  <PayState
                    last={m.last}
                    label={d.month}
                    payLabel={'Pay ' + money2(m.amount)}
                    busy={busy}
                    onPay={() => setAsk({ p, kind: 'monthly', amount: m.amount, what: d.month + ' pay' })}
                  />
                )}
              </div>

              {/* support bonus */}
              <div className="pay-line">
                <span className="pay-k">
                  <b>{d.month} bonus</b>
                  <small>
                    {b.stats?.rated
                      ? `Rating ${b.stats.stars} · reply ${b.stats.reply ?? '—'} min · ${b.stats.rated} rated chat${b.stats.rated === 1 ? '' : 's'}`
                      : b.why}
                  </small>
                </span>
                {b.last ? (
                  <PayState
                    last={b.last}
                    label={d.month}
                    payLabel={'Pay ' + money2(b.amount)}
                    busy={busy}
                    onPay={b.meets ? () => setAsk({ p, kind: 'bonus', amount: b.amount, what: d.month + ' bonus' }) : null}
                  />
                ) : b.meets ? (
                  <button className="btn pri sm" onClick={() => setAsk({ p, kind: 'bonus', amount: b.amount, what: d.month + ' bonus' })} disabled={busy}>
                    <Icon name="cash" size={16} /> Pay bonus
                  </button>
                ) : (
                  r.amount > 0 && <span className="mx-tag none">{b.why}</span>
                )}
              </div>

              {/* % share from their marketers (and the fixed porter share) */}
              <div className="pay-line">
                <span className="pay-k">
                  <b>Share · {sh.pct}%</b>
                  <small>
                    {sh.from.length
                      ? `From ${sh.from.length} marketer${sh.from.length === 1 ? '' : 's'} · earned ${money2(sh.earned)} · paid every Monday from ${money2(d.autoMin)}`
                      : 'No marketers added yet'}
                  </small>
                </span>
                {sh.owed > 0 || sh.last?.status === 'failed' ? (
                  <PayState
                    last={sh.last?.status === 'failed' ? sh.last : null}
                    label=""
                    payLabel={'Pay ' + money2(sh.owed) + ' now'}
                    busy={busy}
                    onPay={sh.owed > 0 ? () => setAsk({ p, kind: 'share', amount: sh.owed, what: 'share' }) : null}
                  />
                ) : (
                  sh.earned > 0 && <span className="mx-tag earn">All paid</span>
                )}
              </div>

              {/* chat access: who may answer people's chats (the manager always can) */}
              <div className="pay-line">
                <span className="pay-k">
                  <b>Chat access</b>
                  <small>{p.chat_access ? 'Answers people in live chat' : 'Team chat only'}</small>
                </span>
                <label className="sx-chatsw">
                  <input
                    type="checkbox"
                    checked={!!p.chat_access}
                    onChange={(e) => chat(p, e.target.checked).then(load)}
                    aria-label={'Chat access for ' + p.name}
                  />
                  <i aria-hidden="true" />
                </label>
              </div>
            </div>
          );
        })}
      </div>

      {/* edit a person's pay, or the bonus rule */}
      {edit && (
        <Dialog title={edit.rule ? 'Support bonus' : 'Pay for ' + first(edit.name)} okLabel="Save" busy={busy} onCancel={() => setEdit(null)} onOk={save}>
          <div className="pay-form">
            {edit.rule ? (
              <>
                <label className="sx-f">
                  <span className="lbl">Bonus each month (GH₵, 0 for none)</span>
                  <input className="in" inputMode="decimal" value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value, err: '' })} />
                </label>
                <label className="sx-f">
                  <span className="lbl">Lowest average rating (stars)</span>
                  <input className="in" inputMode="decimal" value={edit.stars} onChange={(e) => setEdit({ ...edit, stars: e.target.value, err: '' })} />
                </label>
                <label className="sx-f">
                  <span className="lbl">Slowest average first reply (minutes)</span>
                  <input className="in" inputMode="numeric" value={edit.reply} onChange={(e) => setEdit({ ...edit, reply: e.target.value, err: '' })} />
                </label>
              </>
            ) : (
              <>
                <label className="sx-f">
                  <span className="lbl">Monthly pay (GH₵)</span>
                  <input className="in" inputMode="decimal" value={edit.monthly} onChange={(e) => setEdit({ ...edit, monthly: e.target.value, err: '' })} />
                </label>
                <label className="sx-chatsw pay-on">
                  <input type="checkbox" checked={edit.on} onChange={(e) => setEdit({ ...edit, on: e.target.checked })} />
                  <i aria-hidden="true" />
                  Pay monthly pay
                </label>
                <label className="sx-f">
                  <span className="lbl">Share of what AGENTX earns from their marketers' accounts (%)</span>
                  <input className="in" inputMode="decimal" value={edit.pct} onChange={(e) => setEdit({ ...edit, pct: e.target.value, err: '' })} />
                  <span className="hint">A new % counts from the next payment. Porters they add always earn them 5%.</span>
                </label>
              </>
            )}
            {edit.err && <span className="err">{edit.err}</span>}
          </div>
        </Dialog>
      )}

      {/* ask before sending money */}
      {ask && (
        <Dialog
          title={`Pay ${first(ask.p.name)} ${money2(ask.amount)}?`}
          okLabel="Pay by MoMo"
          cancelLabel="Not now"
          busy={busy}
          onCancel={() => setAsk(null)}
          onOk={pay}
        >
          {money2(ask.amount)} ({ask.what}) goes to {ask.p.name}'s MoMo number {ask.p.phone}. It is saved in the Activity log.
        </Dialog>
      )}
    </>
  );
}
