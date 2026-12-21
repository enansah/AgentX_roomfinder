import { useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import PwInput from './PwInput.jsx';
import AppearanceCard from '../../components/AppearanceCard.jsx';
import PhoneAlerts from '../../components/PhoneAlerts.jsx';
import LegalCard from '../../components/LegalCard.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { uploadFile } from '../../lib/upload.js';
import { staffInitials } from './staffUtil.js';
import { OtpBoxes } from './StaffSignIn.jsx';

// Your profile: photo, name and Online/Away; your details; change password; appearance; sign out
export default function StaffProfile({ me, setMe, toggleAway, askOut }) {
  const say = useToast();
  const [pw, setPw] = useState(null);
  const [em, setEm] = useState(null);
  const [ph, setPh] = useState(null); // the change-phone card while open
  const [busy, setBusy] = useState(false);
  const isMgr = me.role === 'manager';
  const picBtn = me.photo ? 'Change photo' : 'Add a photo';

  // upload a new photo (staff photos go through the staff cookie)
  const onPhoto = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const up = await uploadFile(file, 'photo&staff=1');
      const d = await api('/staff/photo', { method: 'POST', body: { uploadId: up.id } });
      setMe({ ...me, photo: d.photo });
      say('Photo saved.');
    } catch (err) {
      say(err.message);
    }
  };

  // change the password; other devices are signed out
  const savePw = async () => {
    setBusy(true);
    try {
      await api('/staff/password', { method: 'POST', body: pw });
      setPw(null);
      say('Password changed. Your other devices were signed out.');
    } catch (err) {
      setPw({ ...pw, error: err.message });
    } finally {
      setBusy(false);
    }
  };

  // change the work email: step 1 sends a code to their phone, step 2 saves it
  const sendEmCode = async () => {
    setBusy(true);
    try {
      const d = await api('/staff/email/code', { method: 'POST', body: { email: em.email, pw: em.pw } });
      setEm({ ...em, step: 2, code: '', devCode: d.devCode || '', phoneEnd: d.phoneEnd, error: '' });
    } catch (err) {
      setEm({ ...em, error: err.message });
    } finally {
      setBusy(false);
    }
  };
  const saveEm = async () => {
    setBusy(true);
    try {
      const d = await api('/staff/email', { method: 'POST', body: { email: em.email, pw: em.pw, smsCode: em.code } });
      setMe({ ...me, email: d.me.email });
      setEm(null);
      say(`Your work email is now ${d.me.email}. Use it to sign in.`);
    } catch (err) {
      setEm({ ...em, error: err.message });
    } finally {
      setBusy(false);
    }
  };

  // change the phone: step 1 sends a code to the NEW number, step 2 saves it
  const sendPhCode = async () => {
    setBusy(true);
    try {
      const d = await api('/staff/phone/code', { method: 'POST', body: { phone: ph.phone, pw: ph.pw } });
      setPh({ ...ph, step: 2, code: '', devCode: d.devCode || '', phoneEnd: d.phoneEnd, error: '' });
    } catch (err) {
      setPh({ ...ph, error: err.message });
    } finally {
      setBusy(false);
    }
  };
  const savePh = async () => {
    setBusy(true);
    try {
      const d = await api('/staff/phone', { method: 'POST', body: { phone: ph.phone, pw: ph.pw, smsCode: ph.code } });
      setMe({ ...me, phone: d.me.phone });
      setPh(null);
      say('Phone number changed. Sign-in codes now go to the new number.');
    } catch (err) {
      setPh({ ...ph, error: err.message });
    } finally {
      setBusy(false);
    }
  };

  const rows = [
    ['user', 'Name', me.name],
    ['mail', 'Work email', me.email],
    ['phone', 'Phone', me.phone],
    ['shield', 'Role', isMgr ? 'Manager' : 'Support team'],
    ['file', 'Staff ID', 'AGX-S' + me.id],
  ];

  return (
    <div className="spf">
      <div className="card spf-top">
        <label className="spf-av" title={picBtn} aria-label={picBtn}>
          <span className="sp-av">{me.photo ? <img className="av-img" src={me.photo} alt="" /> : staffInitials(me.name)}</span>
          <span className="spf-cam">
            <Icon name="camera" size={16} />
          </span>
          <input type="file" accept="image/*" onChange={onPhoto} hidden />
        </label>
        <div className="spf-t">
          <small>{isMgr ? 'Manager' : 'Support team'}</small>
          <b>{me.name}</b>
          <span>AGENTX staff</span>
          {isMgr || me.away ? (
            <button className="spf-duty" onClick={toggleAway} title={me.away ? 'Set yourself to Online' : 'Set yourself to Away'}>
              <i className={me.away ? '' : 'on'} />
              {me.away ? 'Away' : 'Online'}
            </button>
          ) : (
            <span className="spf-duty ro" title="You are Online">
              <i className="on" />
              Online
            </span>
          )}
        </div>
        <label className="btn sec sm spf-btn">
          <Icon name="camera" size={16} />
          {picBtn}
          <input type="file" accept="image/*" onChange={onPhoto} hidden />
        </label>
      </div>

      {/* two columns on tablet and PC: your details and pay, then email, password, appearance and sign out */}
      <div className="spf-cols">
        <div className="spf-col">
          <div className="card spf-det">
            <h3 className="h3">Your details</h3>
            {rows.map(([ic, k, v]) => (
              <div key={k} className="spf-row">
                <Icon name={ic} size={18} />
                <span>{k}</span>
                <b>{v}</b>
                {k === 'Work email' && !em && !ph && (
                  <button className="btn sec sm spf-chg" onClick={() => setEm({ step: 1, email: '', pw: '', error: '' })}>
                    Change
                  </button>
                )}
                {k === 'Phone' && !ph && !em && (
                  <button className="btn sec sm spf-chg" onClick={() => setPh({ step: 1, phone: '', pw: '', error: '' })}>
                    Change
                  </button>
                )}
              </div>
            ))}
          </div>

          {!isMgr && <YourPay />}
        </div>

        <div className="spf-col">
          {/* change work email */}
          {em && (
            <div className="card spf-pw">
              <div className="ap-in-h">
                <span className="ap-in-ic">
                  <Icon name="mail" />
                </span>
                <span>
                  <b>Change work email</b>
                  <small>{em.step === 1 ? 'You will sign in with the new email.' : `Enter the code sent to your phone ending ${em.phoneEnd}.`}</small>
                </span>
              </div>
              {em.step === 1 ? (
                <>
                  <label className="sx-f">
                    <span className="lbl">New work email</span>
                    <input
                      className="in"
                      type="email"
                      value={em.email}
                      onChange={(e) => setEm({ ...em, email: e.target.value })}
                      autoComplete="email"
                      autoFocus
                    />
                  </label>
                  <label className="sx-f">
                    <span className="lbl">Current password</span>
                    <PwInput
                      value={em.pw}
                      onChange={(e) => setEm({ ...em, pw: e.target.value })}
                      onKeyDown={(e) => e.key === 'Enter' && sendEmCode()}
                      autoComplete="current-password"
                    />
                  </label>
                </>
              ) : (
                <OtpBoxes value={em.code} onChange={(code) => setEm({ ...em, code })} devCode={em.devCode} onResend={sendEmCode} />
              )}
              {em.error && <span className="err">{em.error}</span>}
              <div className="sx-btns">
                <button className="btn ghost" onClick={() => setEm(null)}>
                  Cancel
                </button>
                <button className="btn pri grow" onClick={em.step === 1 ? sendEmCode : saveEm} disabled={busy || (em.step === 2 && em.code.length < 6)}>
                  {busy ? 'Please wait…' : em.step === 1 ? 'Send code' : 'Save new email'}
                </button>
              </div>
            </div>
          )}

          {/* change phone: the code goes to the new number */}
          {ph && (
            <div className="card spf-pw">
              <div className="ap-in-h">
                <span className="ap-in-ic">
                  <Icon name="phone" />
                </span>
                <span>
                  <b>Change phone number</b>
                  <small>
                    {ph.step === 1 ? 'Sign-in codes will go to the new number.' : `Enter the code sent to your new number ending ${ph.phoneEnd}.`}
                  </small>
                </span>
              </div>
              {ph.step === 1 ? (
                <>
                  <label className="sx-f">
                    <span className="lbl">New phone number</span>
                    <input
                      className="in"
                      type="tel"
                      inputMode="tel"
                      placeholder="024 455 6677"
                      value={ph.phone}
                      onChange={(e) => setPh({ ...ph, phone: e.target.value })}
                      autoComplete="tel"
                      autoFocus
                    />
                  </label>
                  <label className="sx-f">
                    <span className="lbl">Current password</span>
                    <PwInput
                      value={ph.pw}
                      onChange={(e) => setPh({ ...ph, pw: e.target.value })}
                      onKeyDown={(e) => e.key === 'Enter' && sendPhCode()}
                      autoComplete="current-password"
                    />
                  </label>
                </>
              ) : (
                <OtpBoxes value={ph.code} onChange={(code) => setPh({ ...ph, code })} devCode={ph.devCode} onResend={sendPhCode} />
              )}
              {ph.error && <span className="err">{ph.error}</span>}
              <div className="sx-btns">
                <button className="btn ghost" onClick={() => setPh(null)}>
                  Cancel
                </button>
                <button
                  className="btn pri grow"
                  onClick={ph.step === 1 ? sendPhCode : savePh}
                  disabled={busy || (ph.step === 2 && ph.code.length < 6)}
                >
                  {busy ? 'Please wait…' : ph.step === 1 ? 'Send code' : 'Save new number'}
                </button>
              </div>
            </div>
          )}

          {/* change password */}
          <div className="card spf-pw">
            <div className="ap-in-h">
              <span className="ap-in-ic">
                <Icon name="lock" />
              </span>
              <span>
                <b>Password</b>
                <small>Change it any time. Your other devices are signed out.</small>
              </span>
              {!pw && (
                <button className="btn sec sm spf-pwb" onClick={() => setPw({ current: '', pw: '', pw2: '', error: '' })}>
                  Change
                </button>
              )}
            </div>
            {pw && (
              <>
                <label className="sx-f">
                  <span className="lbl">Current password</span>
                  <PwInput value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" autoFocus />
                </label>
                <label className="sx-f">
                  <span className="lbl">New password</span>
                  <PwInput
                    value={pw.pw}
                    onChange={(e) => setPw({ ...pw, pw: e.target.value })}
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                  />
                </label>
                <label className="sx-f">
                  <span className="lbl">Type the new password again</span>
                  <PwInput
                    value={pw.pw2}
                    onChange={(e) => setPw({ ...pw, pw2: e.target.value })}
                    onKeyDown={(e) => e.key === 'Enter' && savePw()}
                    autoComplete="new-password"
                  />
                </label>
                {pw.error && <span className="err">{pw.error}</span>}
                <div className="sx-btns">
                  <button className="btn ghost" onClick={() => setPw(null)}>
                    Cancel
                  </button>
                  <button className="btn pri grow" onClick={savePw} disabled={busy}>
                    {busy ? 'Please wait…' : 'Save new password'}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* phone alerts: laid out like the Password card */}
          <div className="card spf-pw">
            <div className="ap-in-h">
              <span className="ap-in-ic">
                <Icon name="bell" />
              </span>
              <span>
                <b>Alerts</b>
                <small>New help chats when nobody has the staff site open, and your payouts.</small>
              </span>
            </div>
            <PhoneAlerts as="staff" url="/chat" />
          </div>

          <AppearanceCard />

          {/* the staff terms and privacy policy (only on the staff site) */}
          <LegalCard who="staff" className="card spf-pw" sub="The rules for working at AGENTX, and what we keep about you." />

          <button className="btn sec spf-out" onClick={askOut}>
            <Icon name="logout" size={18} />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

const KIND_NAME = { monthly: 'Monthly pay', bonus: 'Support bonus', share: 'Share' };
const PAY_LOOK = { success: ['Paid', 'earn'], pending: ['On its way', 'none'], failed: ["Didn't go through", 'fail'] };

// Support only: monthly pay, this month's bonus, shares from marketers and porters, and past payments
function YourPay() {
  const [d, setD] = useState(null);
  useEffect(() => {
    api('/staff/my-pay')
      .then(setD)
      .catch(() => {});
  }, []);
  if (!d || d.none) return null;
  const m = d.monthly;
  const b = d.bonus;
  const sh = d.share;
  const paid = (last) => last && last.status !== 'failed';
  return (
    <div className="card spf-det spf-share">
      <h3 className="h3">Your pay</h3>
      <div className="spf-row">
        <Icon name="cash" size={18} />
        <span>
          Monthly pay
          <small>{m.amount > 0 && m.on ? (paid(m.last) ? d.month + ' paid' : d.month + ' not paid yet') : 'Not set'}</small>
        </span>
        <b>{m.amount > 0 && m.on ? money2(m.amount) : '—'}</b>
      </div>
      <div className="spf-row">
        <Icon name="star" size={18} />
        <span>
          {d.month} bonus
          <small>
            {paid(b.last) || d.rule.amount > 0
              ? paid(b.last)
                ? 'Paid'
                : (b.meets ? 'You qualify · ' : '') + b.why + ` (needs ${d.rule.stars}★ and a ${d.rule.reply} min reply)`
              : 'No bonus this month'}
          </small>
        </span>
        <b>{paid(b.last) ? money2(b.last.amount) : d.rule.amount > 0 ? money2(d.rule.amount) : '—'}</b>
      </div>
      <div className="spf-row">
        <Icon name="sparkle" size={18} />
        <span>
          Share · {sh.pct}% from your marketers, {sh.porterPct}% from porters
          <small>
            Earned {money2(sh.earned)} · paid {money2(sh.paid)} · paid every Monday once you have {money2(d.autoMin)} or more
          </small>
        </span>
        <b>{money2(sh.owed)}</b>
      </div>
      {sh.from.length > 0 && (
        <div className="spf-from">
          {sh.from.map((f) => (
            <span key={f.id}>
              {f.name} · {f.code}
              {f.porter ? ' · porter' : ''}
              <b>{money2(f.earned)}</b>
            </span>
          ))}
        </div>
      )}
      <h3 className="h3 spf-h">Payments to you</h3>
      {d.pays.length === 0 && <p className="mx-empty">No payments yet.</p>}
      {d.pays.map((p) => {
        const [label, cls] = PAY_LOOK[p.status];
        return (
          <div key={p.id} className="spf-row">
            <Icon name="bank" size={18} />
            <span>
              {KIND_NAME[p.kind]}
              {p.monthName ? ' · ' + p.monthName : ''}
              <small>
                {new Date(p.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                {p.status === 'failed' && p.fail_reason ? ' · ' + p.fail_reason : ''}
              </small>
            </span>
            <span className="spf-pa">
              <b>{money2(p.amount)}</b>
              <span className={'mx-tag ' + cls}>{label}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

const money2 = (n) => 'GH₵' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
