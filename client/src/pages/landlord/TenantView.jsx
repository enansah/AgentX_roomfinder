import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import Sheet from '../../components/Sheet.jsx';
import Icon from '../../components/Icon.jsx';
import ReceiptCard, { SRC, shareReceipt } from '../../components/Receipt.jsx';
import { ReceiptPdfButton, StatementCard } from '../../components/RentPapers.jsx';
import { RepairRow } from '../../components/Repairs.jsx';
import RemindSheet from './RemindSheet.jsx';
import { api } from '../../lib/api.js';
import { money } from '../../lib/rooms.js';
import { typePhone } from '../../lib/phone.js';
import { tStat, initialsOf, firstOf, fromYmd, coverText, fmtD } from '../../lib/tenants.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { useBack } from '../../lib/back.js';

const METHODS = ['Cash', 'MoMo outside the app', 'Bank transfer'];

// A tenant's page: rent and status, record a payment, remind, invite, move out, payments and receipts
export default function TenantView() {
  const { id } = useParams();
  const nav = useNavigate();
  const say = useToast();
  const { user } = useAuth();
  const { reload, sms } = useOutletContext();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState('tenant'); // tenant | record | receipt | remind
  // phone Back from Record, a receipt or Remind goes back to the tenant
  useBack(() => setView('tenant'), view !== 'tenant' && view);
  const [rec, setRec] = useState({ months: 1, method: 'Cash' });
  const [receipt, setReceipt] = useState('');
  const [askOut, setAskOut] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api('/landlord/tenants/' + id)
        .then(setD)
        .catch((e) => setError(e.message)),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);
  // this tenant's repair requests (none before the repairs feature is switched on)
  const [fixes, setFixes] = useState([]);
  useEffect(() => {
    api('/repairs/landlord?tenant=' + id)
      .then((x) => setFixes(x.repairs))
      .catch(() => setFixes([]));
  }, [id]);

  const close = () => nav('/landlord/tenants');
  const back = () => (setView('tenant'), setError(''));

  if (!d)
    return error ? (
      <Sheet title="Tenant" onClose={close}>
        <p className="err">{error}</p>
      </Sheet>
    ) : null;

  const t = d.tenant;
  const s = tStat(t);
  const start = fromYmd(t.start);
  const first = firstOf(t.name);

  // tenant moved out or removed: off the list, receipts kept
  const leave = async (how) => {
    setBusy(true);
    try {
      await api('/landlord/tenants/' + t.id + (how === 'out' ? '/move-out' : ''), { method: how === 'out' ? 'POST' : 'DELETE' });
      await reload();
      say(how === 'out' ? first + ' moved out.' + (t.room_id ? ' The room shows as free again.' : '') : 'Tenant removed.');
      close();
    } catch (e) {
      say(e.message);
      setBusy(false);
    }
  };

  const invite = async () => {
    try {
      await api('/landlord/tenants/' + t.id + '/invite', { method: 'POST' });
      say('Invite sent by SMS to ' + typePhone(t.phone) + '.');
      load();
      reload();
    } catch (e) {
      say(e.message);
      if (e.code === 'plan_paused') nav('/landlord/plan', { state: { pay: 'plan' } });
    }
  };

  // confirm a bank transfer (it becomes a payment with a receipt) or mark it not found
  const answer = async (c, ok) => {
    setBusy(true);
    try {
      await api('/landlord/tenants/' + t.id + '/claims/' + c.id, { method: 'POST', body: { ok } });
      await Promise.all([load(), reload()]);
      say(ok ? 'Confirmed. ' + money(c.amount) + ' added to ' + first + '’s rent.' : 'Marked as not found. ' + first + ' will see it.');
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };

  // save a payment made outside the app, then show its receipt
  const saveRec = async () => {
    setBusy(true);
    try {
      const r = await api('/landlord/tenants/' + t.id + '/payments', { method: 'POST', body: rec });
      await Promise.all([load(), reload()]);
      setReceipt(r.ref);
      setView('receipt');
      setRec({ months: 1, method: 'Cash' });
      say('Payment recorded.');
    } catch (e) {
      if (e.code === 'plan_paused') return say(e.message), nav('/landlord/plan', { state: { pay: 'plan' } });
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // Record a payment
  if (view === 'record')
    return (
      <Sheet
        title="Record a payment"
        onClose={back}
        closeLabel="Back"
        foot={
          <div className="tn-foot">
            <button className="btn ghost" onClick={back}>
              Cancel
            </button>
            <button className="btn grow" onClick={saveRec} disabled={busy}>
              {busy ? 'Please wait…' : 'Save and make receipt'}
            </button>
          </div>
        }
      >
        <span className="tv-sub">For rent {first} paid you outside the app.</span>
        <div className="tv-grp">
          <span className="lbl">How many months?</span>
          <div className="segs tn-segs">
            {[1, 2, 3, 6].map((n) => (
              <button key={n} className={'seg' + (rec.months === n ? ' on' : '')} onClick={() => setRec((r) => ({ ...r, months: n }))}>
                {n === 1 ? '1 month' : n + ' months'}
              </button>
            ))}
          </div>
          <span className="hint">Covers {coverText(start, t.paid_months, rec.months)}</span>
        </div>
        <div className="tv-grp">
          <span className="lbl">How did they pay?</span>
          <div className="segs tn-segs">
            {METHODS.map((m) => (
              <button key={m} className={'seg' + (rec.method === m ? ' on' : '')} onClick={() => setRec((r) => ({ ...r, method: m }))}>
                {m}
              </button>
            ))}
          </div>
        </div>
        <div className="tv-amt">
          <b>Amount</b>
          <b>{money(t.rent * rec.months)}</b>
        </div>
        <div className="note">
          <Icon name="info" size={16} />
          <span>The receipt will say "Recorded by landlord" so it can't be mixed up with payments the provider confirmed.</span>
        </div>
        {error && <span className="err">{error}</span>}
      </Sheet>
    );

  // a receipt
  const p = view === 'receipt' && d.payments.find((x) => x.ref === receipt);
  if (p) {
    const rows = [
      ['Receipt no.', p.ref],
      ['Date', fmtD(new Date(p.paid_at))],
      ['Tenant', t.name],
      ['Landlord', user.name],
      ['Room', t.room],
      ['Months covered', coverText(start, p.from_month, p.months)],
      ['Paid with', p.method],
    ];
    // send it on through the phone's share menu, or copy it
    const share = async () => {
      if (await shareReceipt(p, rows)) say('Receipt copied. Paste it in an SMS or WhatsApp to ' + first + '.');
    };
    return (
      <Sheet
        title="Receipt"
        onClose={back}
        closeLabel="Back"
        foot={
          <div className="tn-foot">
            <button className="btn sec grow" onClick={share}>
              <Icon name="copy" size={18} /> Send to tenant
            </button>
            <ReceiptPdfButton refNo={p.ref} say={say} />
            <button className="btn grow" onClick={back}>
              Done
            </button>
          </div>
        }
      >
        <ReceiptCard rows={rows} amount={p.amount} source={p.source} />
      </Sheet>
    );
  }

  if (view === 'remind') return <RemindSheet tenants={[t]} sms={sms} onClose={back} onSent={reload} />;

  // the tenant
  return (
    <Sheet
      title={t.name}
      onClose={close}
      head={
        <div className="tv-head">
          <span className="tv-av">{initialsOf(t.name)}</span>
          <div>
            <h2>{t.name}</h2>
            <small>
              {typePhone(t.phone)} · {t.room}
            </small>
          </div>
        </div>
      }
    >
      <div className="tv-rent">
        <div>
          <small>Rent</small>
          <div>
            <b>{money(t.rent)}</b>
            <span>/month</span>
          </div>
          <small>Next due {fmtD(s.due)}</small>
        </div>
        <span className={'tn-st big ' + s.cls}>{s.label}</span>
      </div>

      <div className="tv-btns">
        <button className="btn" onClick={() => setView('record')}>
          <Icon name="cash" size={18} /> Record payment
        </button>
        <button className="btn sec" onClick={() => setView('remind')}>
          <Icon name="phone" size={18} /> Send reminder
        </button>
      </div>

      {/* bank transfers the tenant says they made: confirm once they show in the landlord's account */}
      {d.claims?.length > 0 && (
        <div className="rb-confirm">
          <b>Bank payments to confirm</b>
          <small>{first} says they paid into your account. Check your statement, then confirm.</small>
          {d.claims.map((c) => (
            <div key={c.id} className="rb-row">
              <span className="rb-grow">
                <b>{money(c.amount)}</b>
                <small>
                  {coverText(start, t.paid_months, c.months)} · Ref {c.ref} · {fmtD(new Date(c.created_at))}
                  {c.slip && (
                    <>
                      {' · '}
                      <a href={c.slip} target="_blank" rel="noreferrer">
                        slip photo
                      </a>
                    </>
                  )}
                </small>
              </span>
              <button className="btn ghost sm" onClick={() => answer(c, false)} disabled={busy}>
                Not found
              </button>
              <button className="btn pri sm" onClick={() => answer(c, true)} disabled={busy}>
                Confirm
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="tv-inv">
        <Icon name="user" size={18} />
        <span>{t.joined ? 'On AGENTX: pays in the app' : t.invited ? 'SMS invite sent, not joined yet' : 'Not on AGENTX yet'}</span>
        {!t.joined && (
          <button className="btn ghost sm" onClick={invite}>
            {t.invited ? 'Send again' : 'Invite'}
          </button>
        )}
      </div>

      {askOut ? (
        <div className="mo-ask">
          <span>
            Did {first} move out? {t.room_id ? 'Their listed room shows as free again on AGENTX.' : 'They will be removed from your tenants.'}
          </span>
          <div className="mo-btns">
            <button className="btn ghost sm" onClick={() => setAskOut(false)}>
              No
            </button>
            <button className="btn sm mo-yes" onClick={() => leave('out')} disabled={busy}>
              Yes, moved out
            </button>
          </div>
        </div>
      ) : (
        <button className="btn ghost block mo-btn" onClick={() => setAskOut(true)}>
          <Icon name="logout" size={18} /> Tenant moved out
        </button>
      )}

      <b className="tv-h">Payments</b>
      {!d.payments.length && <span className="tv-sub">No payments recorded yet.</span>}
      <div className="tv-pays">
        {d.payments.map((x) => (
          <button key={x.ref} className="tv-pay" onClick={() => (setReceipt(x.ref), setView('receipt'))}>
            <span className="tv-pay-t">
              <b>{money(x.amount)}</b>
              <small>
                {coverText(start, x.from_month, x.months)} · {fmtD(new Date(x.paid_at))}
              </small>
            </span>
            <span className={'tv-src ' + x.source}>{SRC[x.source]}</span>
            <Icon name="next" size={18} />
          </button>
        ))}
      </div>
      {/* the yearly statement, as a PDF */}
      <StatementCard tenantId={t.id} start={t.start} say={say} />

      {/* repairs this tenant asked for; each opens on the Repairs page */}
      <b className="tv-h">Repairs</b>
      {!fixes.length && <span className="tv-sub">No repair requests from {first}.</span>}
      {fixes.length > 0 && (
        <div className="card rq-list tv-fix">
          {fixes.slice(0, 5).map((r) => (
            <RepairRow key={r.id} r={r} onOpen={() => nav(`/landlord/repairs?tenant=${t.id}&open=${r.id}`)} />
          ))}
        </div>
      )}

      <button className="btn ghost block tv-rm" onClick={() => leave('remove')} disabled={busy}>
        <Icon name="trash" size={18} /> Remove tenant
      </button>
    </Sheet>
  );
}
