import { useEffect, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Sheet from '../../components/Sheet.jsx';
import Dropdown from '../../components/Dropdown.jsx';
import RoomArt from '../../components/RoomArt.jsx';
import ReceiptCard, { shareReceipt } from '../../components/Receipt.jsx';
import { ReceiptPdfButton, StatementCard } from '../../components/RentPapers.jsx';
import { AgreementSheet } from '../../components/RoomDetail.jsx';
import { api } from '../../lib/api.js';
import { money } from '../../lib/rooms.js';
import { months as monthsText } from '../../lib/roomForm.js';
import { uploadFile } from '../../lib/upload.js';
import { tStat, fromYmd, addM, coverText, fmtD, initialsOf } from '../../lib/tenants.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { useLive } from '../../lib/realtime.jsx';
import RentPaySheet from './RentPaySheet.jsx';
import { StayReviews } from '../../components/Reviews.jsx';
import { money2 } from '../../lib/plan.js';

const DAY = 864e5;
// a date as YYYY-MM-DD (the due date the landlord's reminder was about)
const ymdOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const BANK_MONTHS = [1, 2, 3, 6];
const CLAIM = { waiting: 'Waiting for your landlord', ok: 'Confirmed', no: 'Not found' };
const mText = (n) => (n === 1 ? '1 month' : n + ' months');

// My rent: your room, the next payment, bank transfers, payment history and your tenancy
export default function MyRent() {
  const nav = useNavigate();
  const say = useToast();
  const { user } = useAuth();
  const { askSignOut } = useOutletContext();
  const { startCall } = useLive();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [bank, setBank] = useState({ months: 1, ref: '', slip: null, error: '' });
  const [ddOpen, setDdOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [agr, setAgr] = useState(null);
  const [paying, setPaying] = useState(false);
  const [justPaid, setJustPaid] = useState(false);

  const load = () =>
    api('/rent')
      .then(setD)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  // paid by MoMo: refresh My rent and show the new receipt
  const paid = async (ref) => {
    setPaying(false);
    await load();
    if (ref) (setReceipt(ref), setJustPaid(true));
  };
  const closeReceipt = () => (setReceipt(''), setJustPaid(false));

  if (!d)
    return (
      <div className="page-in">
        <p className={error ? 'err' : 'muted'}>{error || 'Loading your rent…'}</p>
      </div>
    );

  const t = d.tenancy;

  // the name card at the top, with sign out
  const meCard = (
    <div className="card mecard">
      <span className="me-av">{user.photo_url ? <img src={user.photo_url} alt="" /> : initialsOf(user.name)}</span>
      <div className="me-t">
        <b>{user.name}</b>
        <small>{user.role === 'both' ? 'Tenant & landlord' : 'Tenant'}</small>
      </div>
      <button className="btn ghost me-out" onClick={askSignOut} aria-label="Sign out">
        <Icon name="logout" size={16} />
        Sign out
      </button>
    </div>
  );

  const head = (
    <h1 className="tp-h1">
      <span className="tp-h1ic">
        <Icon name="cash" size={18} />
      </span>
      My rent
    </h1>
  );

  // no room yet
  if (!t)
    return (
      <div className="page-in mr">
        {head}
        {meCard}
        <div className="card mr-none">
          <span className="mr-none-ic">
            <Icon name="home" size={28} />
          </span>
          <b>No room yet</b>
          <span>When you rent a room through AGENTX, your rent, receipts and tenancy agreement live here. Pay by MoMo or card, straight to the landlord.</span>
          <button className="btn pri block" onClick={() => nav('/rooms')}>
            <Icon name="search" /> Find a room
          </button>
        </div>
        {/* past stays can still be reviewed */}
        <StayReviews />
      </div>
    );

  const start = fromYmd(t.start);
  const s = tStat(t);
  const now = new Date();
  const ahead = Math.max(0, (s.due.getFullYear() - now.getFullYear()) * 12 + s.due.getMonth() - now.getMonth() - 1);
  const bar = s.late ? 100 : Math.max(6, Math.min(100, Math.round((s.days / 31) * 100)));
  const typeArea = t.type ? t.type + ' · ' + t.area : t.room;

  // free internet call to the landlord, through my chat about this room
  const callLandlord = async () => {
    if (!t.room_id) return say('Your landlord is not on AGENTX chat yet.');
    try {
      const c = await api('/chats/start', { method: 'POST', body: { roomId: t.room_id } });
      startCall?.({ chatId: c.id, who: t.landlord, sub: t.type + ' · ' + t.area });
    } catch (e) {
      say(e.message);
    }
  };

  // the agreement: the listed room's file, when the landlord added one
  const openAgreement = async () => {
    if (!t.room_id) return say('Your landlord has not added an agreement on AGENTX yet.');
    try {
      const r = (await api('/rooms/' + t.room_id)).room;
      if (!r.agreement) return say('Your landlord has not added an agreement on AGENTX yet.');
      setAgr(r);
    } catch (e) {
      say(e.message);
    }
  };

  // bank slip photo (optional): tap to add, tap again to remove
  const pickSlip = () => {
    if (bank.slip) return setBank({ ...bank, slip: null });
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      try {
        setBank((b) => ({ ...b, slip: { busy: true } }));
        const up = await uploadFile(f, 'slip');
        setBank((b) => ({ ...b, slip: up, error: '' }));
      } catch (e) {
        setBank((b) => ({ ...b, slip: null, error: e.message }));
      }
    };
    inp.click();
  };

  const sendBank = async () => {
    if (!bank.ref.trim()) return setBank({ ...bank, error: 'Enter the bank reference or transaction ID' });
    setBusy(true);
    try {
      await api('/rent/bank', { method: 'POST', body: { months: bank.months, ref: bank.ref.trim(), slipId: bank.slip?.id } });
      setBank({ months: 1, ref: '', slip: null, error: '' });
      say('Sent. Your landlord will check their account and confirm.');
      load();
    } catch (e) {
      setBank({ ...bank, error: e.message });
    } finally {
      setBusy(false);
    }
  };

  // a receipt
  const p = receipt && d.payments.find((x) => x.ref === receipt);
  const rows = p
    ? [
        ['Receipt no.', p.ref],
        ['Date', new Date(p.paid_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })],
        ['Paid by', user.name],
        ['Paid to', t.landlord + (t.landlord_verified ? ' (verified)' : '')],
        ['Room', t.type ? t.type + ', ' + t.area : t.room],
        ...(t.gps_address ? [['GPS address', t.gps_address]] : []),
        ['Months covered', coverText(start, p.from_month, p.months)],
        ['Paid with', p.method],
        ...(Number(p.charge)
          ? [
              ['Rent', money(p.amount)],
              ['Payment charge', money2(Number(p.charge))],
            ]
          : []),
      ]
    : [];

  return (
    <div className="page-in mr">
      {head}
      {meCard}

      {/* your room */}
      <button className="row mr-room" onClick={() => (t.room_id ? nav('/rooms/' + t.room_id) : null)}>
        {t.cover ? <img src={t.cover} alt="" /> : <RoomArt type={t.type} className="row-art" />}
        <span className="row-t">
          <small className="mr-kick">YOUR ROOM</small>
          <b>{typeArea}</b>
          {t.region && (
            <span className="row-g">
              {t.region} Region · {t.gps_address}
            </span>
          )}
          <span className="mr-ll">
            {t.landlord}
            {t.landlord_verified && (
              <span className="badge">
                <Icon name="shield" size={12} /> Verified
              </span>
            )}
          </span>
        </span>
      </button>

      {/* "How was your stay?", or the review you wrote */}
      <StayReviews />

      {/* the landlord's last reminder, until that month is paid (or after 14 days) */}
      {t.reminded_at &&
        String(t.reminded_due).slice(0, 10) === ymdOf(s.due) &&
        Date.now() - new Date(t.reminded_at) < 14 * DAY && (
          <div className="card mr-remind" role="status">
            <Icon name="bell" size={18} />
            <span>
              <b>{t.landlord} reminded you</b>
              <small>
                Rent of {money(t.rent)} is due on {fmtD(s.due)}. Reminded {fmtD(new Date(t.reminded_at))}.
              </small>
            </span>
          </div>
        )}

      {/* next payment */}
      <div className="card mr-next">
        <div className="mr-next-top">
          <div>
            <small>Next payment</small>
            <div className="mr-amt">
              <b>{money(t.rent)}</b>
              <span> /month</span>
            </div>
            <div className="mr-due">Due {fmtD(s.due)}</div>
          </div>
          <span className={'mr-st ' + s.cls}>{s.label}</span>
        </div>
        <div className="mr-bar">
          <i className={s.cls} style={{ width: bar + '%' }} />
        </div>
        <div className="mr-barlbl">
          <span>Paid until {fmtD(new Date(s.due.getTime() - DAY))}</span>
          <span>{ahead > 0 ? mText(ahead) + ' paid ahead' : s.late ? 'Past due' : s.days + ' days left'}</span>
        </div>
        <button className="btn acc block mr-pay" onClick={() => setPaying(true)}>
          <Icon name="cash" /> Pay rent
        </button>
        <span className="mr-safe">
          <Icon name="shield" size={16} />
          Paid straight to your landlord through the payment provider
        </span>
      </div>

      {/* call, agreement, repairs, rent help */}
      <div className="mr-acts">
        <button className="card mr-act" onClick={callLandlord}>
          <span className="mr-act-ic">
            <Icon name="phone" />
          </span>
          Call landlord
        </button>
        <button className="card mr-act" onClick={openAgreement}>
          <span className="mr-act-ic blue">
            <Icon name="file" />
          </span>
          Agreement
        </button>
        <button className="card mr-act" onClick={() => nav('/repairs')}>
          <span className="mr-act-ic green">
            <Icon name="tool" />
          </span>
          Repairs
        </button>
        <button className="card mr-act" onClick={() => nav('/help')}>
          <span className="mr-act-ic orange">
            <Icon name="scale" />
          </span>
          Rent help
        </button>
      </div>

      {/* paid by bank transfer? the landlord checks their account and confirms */}
      <div className="card rb-card">
        <div className="rb-h">
          <span className="rb-ic">
            <Icon name="bank" />
          </span>
          <span className="rb-grow">
            <b>Paid by bank transfer?</b>
            <small>Tell your landlord here. It counts once they check their account and confirm it.</small>
          </span>
        </div>
        <span className="lbl">Months it covers</span>
        <Dropdown
          label="Months it covers"
          text={mText(bank.months)}
          icon="calendar"
          open={ddOpen}
          onToggle={() => setDdOpen(!ddOpen)}
          onClose={() => setDdOpen(false)}
          options={BANK_MONTHS.map((n) => ({ v: n, label: mText(n) }))}
          value={bank.months}
          onPick={(n) => (setBank({ ...bank, months: n, error: '' }), setDdOpen(false))}
        />
        <div className="rb-amt">
          <span>Amount you sent</span>
          <b>{money(t.rent * bank.months)}</b>
        </div>
        <label className="rb-f">
          <span className="lbl">Bank reference or transaction ID</span>
          <input
            className="in"
            value={bank.ref}
            onChange={(e) => setBank({ ...bank, ref: e.target.value.slice(0, 30), error: '' })}
            placeholder="e.g. GCB-778812"
          />
        </label>
        <button className={'btn ghost block rb-slip' + (bank.slip?.id ? ' on' : '')} onClick={pickSlip} disabled={bank.slip?.busy}>
          <Icon name="camera" size={16} />{' '}
          {bank.slip?.busy ? 'Adding the photo…' : bank.slip?.id ? 'Slip photo added · tap to remove' : 'Add a photo of the bank slip (optional)'}
        </button>
        {bank.error && <span className="err">{bank.error}</span>}
        <button className="btn sec block" onClick={sendBank} disabled={busy}>
          <Icon name="arrow" size={16} /> Send to my landlord
        </button>
        {d.claims.length > 0 && (
          <div className="rb-list">
            <span className="lbl">Bank payments you sent</span>
            {d.claims.map((c) => (
              <div key={c.id} className="rb-row">
                <span className="rb-grow">
                  <b>{money(c.amount)}</b>
                  <small>
                    {mText(c.months)} · Ref {c.ref} · {fmtD(new Date(c.created_at))}
                  </small>
                </span>
                <span className={'rb-chip ' + c.status}>{CLAIM[c.status]}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* payment history */}
      <h3 className="h3">Payment history</h3>
      <div className="card mr-hist">
        {!d.payments.length && <p className="muted mr-terms">No payments yet.</p>}
        {d.payments.map((x) => (
          <button key={x.ref} className="mr-hrow" onClick={() => setReceipt(x.ref)}>
            <span className="mr-hic">
              <Icon name="check" size={16} />
            </span>
            <span className="mr-ht">
              <b>{money(x.amount)}</b>
              <small>
                {coverText(start, x.from_month, x.months)} · {x.method}
              </small>
            </span>
            <span className="mr-hd">
              {fmtD(new Date(x.paid_at))}
              <small>Receipt</small>
            </span>
          </button>
        ))}
      </div>
      {/* the yearly statement, as a PDF */}
      <StatementCard tenantId={t.id} start={t.start} say={say} />

      {/* your tenancy */}
      <h3 className="h3">Your tenancy</h3>
      <div className="card mr-terms">
        <div>
          <span>Moved in</span>
          <b>{fmtD(start)}</b>
        </div>
        {t.agreement_months > 0 && (
          <div>
            <span>Agreement</span>
            <b>
              {monthsText(t.agreement_months)}, ends {fmtD(new Date(addM(start, t.agreement_months).getTime() - DAY))}
            </b>
          </div>
        )}
        <div>
          <span>Rent</span>
          <b>{money(t.rent)} a month</b>
        </div>
        <div>
          <span>Notice to leave</span>
          <b>1 month, in writing</b>
        </div>
      </div>

      {/* pop-ups */}
      {p && (
        <Sheet
          title={justPaid ? 'Payment approved' : 'Receipt'}
          onClose={closeReceipt}
          foot={
            <>
              <button className="btn sec grow" onClick={async () => (await shareReceipt(p, rows)) && say('Receipt copied.')}>
                <Icon name="copy" size={18} /> Share
              </button>
              <ReceiptPdfButton refNo={p.ref} say={say} />
              <button className="btn pri grow" onClick={closeReceipt}>
                Done
              </button>
            </>
          }
        >
          {justPaid && (
            <div className="rc-done">
              <span className="rc-done-ic">
                <Icon name="check" size={36} />
              </span>
              <b>{money2(Number(p.amount) + Number(p.charge))} paid</b>
              <span>{t.landlord} has been told. Your receipt is saved below.</span>
            </div>
          )}
          <ReceiptCard rows={rows} amount={Number(p.charge) ? money2(Number(p.amount) + Number(p.charge)) : p.amount} source={p.source} />
        </Sheet>
      )}
      {paying && <RentPaySheet t={t} onClose={() => setPaying(false)} onPaid={paid} />}
      {agr && <AgreementSheet r={agr} onClose={() => setAgr(null)} />}
    </div>
  );
}
