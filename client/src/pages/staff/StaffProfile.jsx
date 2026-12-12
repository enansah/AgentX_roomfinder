import { useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import AppearanceCard from '../../components/AppearanceCard.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { uploadFile } from '../../lib/upload.js';
import { staffInitials } from './staffUtil.js';

// Your profile: photo, name and Online/Away; your details; change password; appearance; sign out
export default function StaffProfile({ me, setMe, toggleAway, askOut }) {
  const say = useToast();
  const [pw, setPw] = useState(null);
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
          <button className="spf-duty" onClick={toggleAway} title={me.away ? 'Set yourself to Online' : 'Set yourself to Away'}>
            <i className={me.away ? '' : 'on'} />
            {me.away ? 'Away' : 'Online'}
          </button>
        </div>
        <label className="btn sec sm spf-btn">
          <Icon name="camera" size={16} />
          {picBtn}
          <input type="file" accept="image/*" onChange={onPhoto} hidden />
        </label>
      </div>

      <div className="card spf-det">
        <h3 className="h3">Your details</h3>
        {rows.map(([ic, k, v]) => (
          <div key={k} className="spf-row">
            <Icon name={ic} size={18} />
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>

      {!isMgr && <PorterShare />}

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
              <input
                className="in"
                type="password"
                value={pw.current}
                onChange={(e) => setPw({ ...pw, current: e.target.value })}
                autoComplete="current-password"
                autoFocus
              />
            </label>
            <label className="sx-f">
              <span className="lbl">New password</span>
              <input
                className="in"
                type="password"
                value={pw.pw}
                onChange={(e) => setPw({ ...pw, pw: e.target.value })}
                placeholder="At least 8 characters"
                autoComplete="new-password"
              />
            </label>
            <label className="sx-f">
              <span className="lbl">Type the new password again</span>
              <input
                className="in"
                type="password"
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

      <AppearanceCard />

      <button className="btn sec spf-out" onClick={askOut}>
        <Icon name="logout" size={18} />
        Sign out
      </button>
    </div>
  );
}

const money2 = (n) => 'GH₵' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Support only: the fixed 5% from porters they added as marketers (paid with staff pay, later)
function PorterShare() {
  const [d, setD] = useState(null);
  useEffect(() => {
    api('/staff/my-share')
      .then(setD)
      .catch(() => {});
  }, []);
  if (!d) return null;
  return (
    <div className="card spf-det spf-share">
      <h3 className="h3">Your share from porters</h3>
      <small className="spf-sub">
        You earn {d.pct}% of what AGENTX earns from the accounts of each porter you add as a marketer, for each account's first 12 months.
      </small>
      {d.porters.map((p) => (
        <div key={p.id} className="spf-row">
          <Icon name="user" size={18} />
          <span>
            {p.name} · {p.code}
          </span>
          <b>{money2(p.earned)}</b>
        </div>
      ))}
      {d.porters.length === 0 && <p className="mx-empty">No porters yet. Add one from Porters asking to join on the Marketers page.</p>}
      {d.porters.length > 0 && (
        <div className="spf-row spf-tot">
          <Icon name="sparkle" size={18} />
          <span>Earned so far</span>
          <b>{money2(d.total)}</b>
        </div>
      )}
    </div>
  );
}
