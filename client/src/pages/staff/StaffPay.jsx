import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import Dialog from '../../components/Dialog.jsx';
import Sheet from '../../components/Sheet.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { staffInitials } from './staffUtil.js';
import { typePhone } from '../../lib/phone.js';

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

// what a manager sees when the main manager has turned Money and pay off for them
const OFF = 'The main manager has turned Money off for you.';

// Team page (manager): the support bonus rule, and each Support member's monthly pay, bonus, share and chat access
// open: the Support member whose account shows (from ⋮ → Show account); member: their Team card's details; onClose shuts it
export default function StaffPay({ chat, locked, open, member, onClose }) {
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

  // save the bonus rule or a person's pay; keep: leave the Edit payout pop-up open (to pay straight after).
  // A person's pay is only sent when something changed. Returns true once saved.
  const save = async (keep = false) => {
    if (!edit.rule && !changed()) return keep || (setEdit(null), true);
    setBusy(true);
    try {
      if (edit.rule) await api('/staff/pay/rule', { method: 'PUT', body: { amount: edit.amount, stars: edit.stars, reply: edit.reply } });
      else await api('/staff/pay/' + edit.id, { method: 'PUT', body: { monthly: edit.monthly, on: edit.on, pct: edit.pct } });
      say(edit.rule ? 'Support bonus saved.' : first(edit.name) + "'s pay saved. Saved in the Activity log.");
      setEdit(keep ? { ...edit, err: '' } : null);
      await load();
      return true;
    } catch (e) {
      setEdit({ ...edit, err: e.message });
      return false;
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
  const p = open != null ? d.people.find((x) => String(x.id) === String(open)) : null;
  const m = p?.monthly;
  const b = p?.bonus;
  const sh = p?.share;
  // Edit payout: what changed from the saved pay
  function changed() {
    return !!p && (String(edit.monthly) !== String(m.amount) || edit.on !== m.on || Number(edit.pct) !== Number(sh.pct));
  }
  const openEdit = () => setEdit({ id: p.id, name: p.name, monthly: m.amount, on: m.on, pct: sh.pct, err: '' });
  // pay from Edit payout: save what changed first, then ask before sending money
  const payNow = async (kind, amount, what) => (await save(true)) && setAsk({ p, kind, amount, what });
  return (
    <>
      <h3 className="h3">Pay and chat access</h3>

      {/* one bonus rule for everyone */}
      <div className={'card pay-rule' + (locked ? ' locked' : '')}>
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
        <button
          className="btn ghost sm"
          disabled={locked}
          title={locked ? OFF : undefined}
          onClick={() => setEdit({ rule: true, amount: r.amount, stars: r.stars, reply: r.reply, err: '' })}
        >
          <Icon name="edit" size={16} /> {r.amount > 0 ? 'Edit' : 'Set amount'}
        </button>
      </div>

      {d.people.length === 0 && <div className="card sx-none">No Support members yet. Invite one with Invite a teammate.</div>}

      {/* a Support member's account, like the prototype: from ⋮ → Show account on their Team card.
          Edit payout takes its place, and Back or Done there brings it back */}
      {p && !edit && <Account p={p} mem={member} month={d.month} onClose={onClose} onEdit={openEdit} locked={locked} />}

      {/* Edit payout: in place of the account pop-up, with a back arrow; changes save on Done or Back, then the account shows again */}
      {edit && !edit.rule && p && !locked && (
        <EditPayout
          p={p}
          month={d.month}
          edit={edit}
          setEdit={setEdit}
          busy={busy}
          held={!!ask}
          chat={chat}
          load={load}
          done={() => save()}
          shutAll={() => save().then((ok) => ok && onClose())}
          payNow={payNow}
        />
      )}

      {/* edit the bonus rule */}
      {edit?.rule && !locked && (
        <Dialog title="Support bonus" okLabel="Save" busy={busy} onCancel={() => setEdit(null)} onOk={() => save()}>
          <div className="pay-form">
            <label className="sx-f">
              <span className="lbl">Bonus each month (GH₵, 0 for none)</span>
              <input className="in" inputMode="decimal" value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value, err: '' })} />
            </label>
            <label className="sx-f">
              <span className="lbl">Lowest average rating (stars)</span>
              {/* a gold star at the right of the box */}
              <span className="pay-star">
                <input className="in" inputMode="decimal" value={edit.stars} onChange={(e) => setEdit({ ...edit, stars: e.target.value, err: '' })} />
                <Icon name="star" size={18} />
              </span>
            </label>
            <label className="sx-f">
              <span className="lbl">Slowest average first reply (minutes)</span>
              <input className="in" inputMode="numeric" value={edit.reply} onChange={(e) => setEdit({ ...edit, reply: e.target.value, err: '' })} />
            </label>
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

// Edit payout pop-up (like the prototype): chat access, monthly pay, support bonus, share with − and +,
// a failed payout with Try again, and pay buttons. Chat access saves at once; pay saves on Done or Back.
// a Support member's account pop-up, like the prototype's: a short teal top with their photo beside their name, role and status,
// three numbers, then their details; Close and Edit payout at the foot
function Account({ p, mem, month, onClose, onEdit, locked }) {
  const m = p.monthly;
  const b = p.bonus;
  const sh = p.share;
  const on = !!mem?.online;
  const since = mem?.since ? new Date(mem.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const st = b.stats;
  const stats = [
    [String(mem?.done ?? 0), 'Done this week'],
    [st?.reply != null ? st.reply + ' min' : 'New', 'Average reply'],
    [st?.rated ? Number(st.stars).toFixed(1) + '★' : '—', 'Rating'],
  ];
  const paid = (last) => last?.status === 'success' || last?.status === 'pending';
  const fail = [
    [m.last, 'Monthly pay'],
    [b.last, 'Support bonus'],
    [sh.last, 'Share'],
  ].find(([last]) => last?.status === 'failed');
  const rows = [
    ['mail', 'Work email', mem?.email || '—'],
    ['phone', 'Phone', p.phone ? typePhone(p.phone) : 'Not added'],
    ['chat', 'Answers user chats', p.chat_access ? 'Yes' : 'No'],
    ['shield', 'Landlord checks', p.id_checks ? 'Yes' : 'No'],
    ['cash', 'Monthly pay', !m.on ? 'Off' : m.amount > 0 ? money2(m.amount) + (paid(m.last) ? ' · paid for ' + month : ' · not paid yet') : 'Not set'],
    ['star', 'Support bonus', paid(b.last) ? 'Paid for ' + month : b.meets ? 'Reached' : 'Not reached'],
    ['sparkle', 'Share', sh.pct + '%' + (sh.from.some((x) => x.porter) ? ' (' + sh.porterPct + '% on porters)' : '') + ' · earned ' + money2(sh.earned)],
    ['check', 'Share paid', money2(sh.paid)],
    ...(fail ? [['close', 'Last payout', 'Failed · ' + fail[1] + ' · ' + money2(fail[0].amount)]] : []),
    ['speaker', 'Marketers added', sh.from.length ? sh.from.map((x) => x.name).join(', ') : 'None yet'],
  ];
  return (
    <Sheet
      title={p.name}
      className="acpop"
      trap
      noClose
      onClose={onClose}
      head={
        <div className="acp-top">
          <button className="ib acp-x" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
          {/* the photo beside the name and status, as tall as those two lines, the group centred */}
          <div className="acp-who">
            <span className="acp-av">
              {p.photo ? <img className="av-img" src={p.photo} alt="" /> : staffInitials(p.name)}
              <i className={on ? 'on' : ''} />
            </span>
            <span className="acp-txt">
              <span className="acp-l1">
                <b>{p.name}</b>
                <span className="acp-role">Support team</span>
              </span>
              <small>{(on ? 'Online' : 'Away') + (since ? ' · joined ' + since : '')}</small>
            </span>
          </div>
        </div>
      }
      foot={
        <>
          <button className="btn sec grow" onClick={onClose}>
            Close
          </button>
          <button className="btn pri grow" onClick={onEdit} disabled={locked} title={locked ? OFF : undefined}>
            <Icon name="cash" size={16} /> Edit payout
          </button>
        </>
      }
    >
      <div className="acp-stats">
        {stats.map(([v, k]) => (
          <div key={k}>
            <b>{v}</b>
            <small>{k}</small>
          </div>
        ))}
      </div>
      <div className="acp-rows">
        {rows.map(([i, k, v]) => (
          <div key={k} className="spf-row">
            <Icon name={i} size={16} />
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

function EditPayout({ p, month, edit, setEdit, busy, held, chat, load, done, shutAll, payNow }) {
  const m = p.monthly;
  const b = p.bonus;
  const sh = p.share;
  const set = (x) => setEdit({ ...edit, ...x, err: '' });
  const amount = Number(edit.monthly) || 0;
  const pct = Number(edit.pct) || 0;
  const salPaid = m.last?.status === 'success' || m.last?.status === 'pending';
  const bonusPaid = b.last?.status === 'success' || b.last?.status === 'pending';
  // the first payout this month that didn't go through
  const fail = [
    ['monthly', m.last, 'Monthly pay', month + ' pay'],
    ['bonus', b.last, 'Support bonus', month + ' bonus'],
    ['share', sh.last, 'Share', 'share'],
  ].find(([, last]) => last?.status === 'failed');
  const salTxt = !edit.on
    ? 'Off. They get no monthly pay.'
    : m.last?.status === 'success'
      ? 'Paid for ' + month
      : m.last?.status === 'pending'
        ? 'On its way for ' + month
        : amount > 0
          ? 'Not paid for ' + month + ' yet'
          : 'Type their monthly pay';
  const bonusTag = b.last?.status === 'success' ? 'Paid for ' + month : b.meets ? 'Reached' : 'Not reached';
  return (
    <Sheet
      title="Edit payout"
      className="sx-msheet pe-sheet"
      trap
      noClose
      onClose={() => !busy && !held && done()}
      onDismiss={() => !busy && shutAll()}
      head={
        <span className="pe-head">
          <button className="ib gh" onClick={() => !busy && done()} aria-label="Back to account">
            <Icon name="back" />
          </button>
          <h2>Edit payout</h2>
        </span>
      }
      foot={
        <button className="btn pri grow" onClick={done} disabled={busy}>
          Done
        </button>
      }
    >
      <div className="pe-body">
        <div className="pe-who">
          <span className="pe-av">{p.photo ? <img className="av-img" src={p.photo} alt="" /> : staffInitials(p.name)}</span>
          <span className="mx-mid">
            <b>{p.name}</b>
            <small>
              {sh.from.length} marketer{sh.from.length === 1 ? '' : 's'} · {p.momo ? 'MoMo ' + p.phone : 'not a MoMo number, payouts will fail'}
            </small>
          </span>
        </div>

        <div className="pe-row">
          <span className="pe-k">
            <b>Answers user chats</b>
          </span>
          <button
            type="button"
            className={'pe-tgl' + (p.chat_access ? ' on' : '')}
            role="switch"
            aria-checked={!!p.chat_access}
            aria-label="Answers user chats"
            onClick={() => chat(p, !p.chat_access).then(load)}
          >
            <i />
          </button>
        </div>

        <div className="pe-row">
          <span className="pe-k">
            <b>Monthly pay</b>
            <small>{salTxt}</small>
          </span>
          <button
            type="button"
            className={'pe-tgl' + (edit.on ? ' on' : '')}
            role="switch"
            aria-checked={!!edit.on}
            aria-label="Monthly pay"
            onClick={() => set({ on: !edit.on })}
          >
            <i />
          </button>
        </div>
        {edit.on && (
          <label className="pe-amt">
            Amount each month · GH₵
            <input className="in" inputMode="decimal" value={edit.monthly} onChange={(e) => set({ monthly: e.target.value })} aria-label="Monthly pay" />
          </label>
        )}

        <div className="pe-row">
          <span className="pe-k">
            <b>Support bonus</b>
            <small>{b.stats?.rated ? `${b.stats.stars}★ average · ${b.stats.reply ?? '—'} min reply` : b.why}</small>
          </span>
          <span className={'pe-tag' + (b.last?.status === 'success' || b.meets ? ' ok' : '')}>{bonusTag}</span>
        </div>

        <div className="pe-row">
          <span className="pe-k">
            <b>Share of AGENTX earnings</b>
          </span>
          <span className="pe-step">
            <button type="button" className="ib gh" onClick={() => set({ pct: Math.max(0, pct - 1) })} disabled={pct <= 0} aria-label="Lower the share">
              <Icon name="minus" size={18} />
            </button>
            <b aria-live="polite">{pct}%</b>
            <button type="button" className="ib gh" onClick={() => set({ pct: Math.min(50, pct + 1) })} disabled={pct >= 50} aria-label="Raise the share">
              <Icon name="plus" size={18} />
            </button>
          </span>
        </div>

        {fail && (
          <div className="pe-fail">
            <span className="pe-fail-ic">
              <Icon name="close" size={16} />
            </span>
            <span className="mx-mid">
              <b>
                {fail[2]} · {money2(fail[1].amount)} failed
              </b>
              <small>{fail[1].reason || "MoMo didn't take it."}</small>
            </span>
            <button
              className="btn sm pe-retry"
              disabled={busy}
              onClick={() => payNow(fail[0], fail[0] === 'share' ? sh.owed || fail[1].amount : fail[1].amount, fail[3])}
            >
              Try again
            </button>
          </div>
        )}

        {edit.err && <span className="err">{edit.err}</span>}

        <div className="pe-pays">
          {fail?.[0] !== 'monthly' && edit.on && amount > 0 && !salPaid && (
            <button className="btn pri sm" disabled={busy} onClick={() => payNow('monthly', amount, month + ' pay')}>
              <Icon name="cash" size={16} /> Pay {money2(amount)} for {month}
            </button>
          )}
          {fail?.[0] !== 'bonus' && b.meets && !bonusPaid && (
            <button className="btn sec sm" disabled={busy} onClick={() => payNow('bonus', b.amount, month + ' bonus')}>
              <Icon name="star" size={16} /> Pay {money2(b.amount)} bonus
            </button>
          )}
          {fail?.[0] !== 'share' && sh.owed > 0 && (
            <button className="btn sec sm" disabled={busy} onClick={() => payNow('share', sh.owed, 'share')}>
              <Icon name="cash" size={16} /> Pay {money2(sh.owed)} share
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
