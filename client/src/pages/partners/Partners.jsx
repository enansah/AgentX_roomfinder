import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Logo from '../../components/Logo.jsx';
import Arcs from '../../components/Arcs.jsx';
import LegalBox from '../../components/LegalBox.jsx';
import AppearanceBox from '../../components/AppearanceBox.jsx';
import AppearanceCard from '../../components/AppearanceCard.jsx';
import LegalCard from '../../components/LegalCard.jsx';
import DropCard from '../../components/DropCard.jsx';
import { DevicesCard } from '../../components/DevicesList.jsx';
import NewDevice from '../../components/NewDevice.jsx';
import SignOutAsk from '../../components/SignOutAsk.jsx';
import PhoneAlerts from '../../components/PhoneAlerts.jsx';
import { OtpBoxes } from '../staff/StaffSignIn.jsx';
import KeepBox from '../../components/KeepBox.jsx';
import GoogleBtn from '../../components/GoogleBtn.jsx';
import { StudentSignIn } from '../landlord/Account.jsx';
import { api, endAll } from '../../lib/api.js';
import { keepStart, saveKeep } from '../../lib/keep.js';
import { useToast } from '../../lib/toast.jsx';
import { useTheme } from '../../lib/theme.jsx';
import { typePhone } from '../../lib/phone.js';
import { useIconPop } from '../../lib/iconPop.js';
import '../../layouts/landlord.css';
import '../landlord/roomform.css';
import '../auth/auth.css';
import '../tenant/tenant.css';
import '../staff/staff.css';
import './partners.css';
import { enterSound } from '../../lib/sound.js';
import { useNoIndex, onPartnersHost, partnersPath, PARTNERS_URL, mainUrl } from '../../lib/site.js';

const money2 = (n) => 'GH₵' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ago = (t) => {
  const m = Math.round((Date.now() - new Date(t)) / 6e4);
  const d = Math.round(m / 1440);
  return m < 60 ? Math.max(1, m) + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : d + (d === 1 ? ' day ago' : ' days ago');
};
const when = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const initials = (n) =>
  String(n)
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
// months of the 12 an account has used
const usedOf = (at) => Math.min(12, Math.max(0, Math.floor((Date.now() - new Date(at)) / (30.4 * 864e5))));

const TABS = [
  ['home', 'Home', 'home'],
  ['accounts', 'Landlords and hostels', 'users'],
  ['money', 'Money', 'cash'],
  ['tips', 'Tips', 'sparkle'],
];
// the address shown under the logo: the Partners site's own once it has one
const HOST = onPartnersHost ? window.location.host : PARTNERS_URL ? PARTNERS_URL.replace(/^https?:\/\//, '') : window.location.host + '/partners';
const TIPS = [
  ['Start with people you know', 'Landlords, caretakers and hostel owners in your area trust you most. Begin there.'],
  ['Show it on your phone', 'Open AGENTX and show a room on the map. Most owners get it in a minute.'],
  ['Talk about what they get', 'Landlords care about rent on time and fewer empty rooms. Hostels care about fees, notices and a full house.'],
  ['Help list the first room', 'Sit with the owner for 10 minutes and add their first room or hostel. Owners who start well keep using it.'],
  ['Visit near the start of a semester', 'Hostels are busiest just before students arrive, and students search for rooms then too.'],
];

// Partners site (its own address when VITE_PARTNERS_URL is set, else /partners): marketers sign in with their MoMo number and see what they earn
export default function Partners() {
  const { tab = 'home' } = useParams();
  // on the partners address, a page that isn't a Partners tab (a room or hostel page) opens on the main site
  const notOurs = onPartnersHost && !TABS.some(([k]) => k === tab);
  useEffect(() => {
    if (notOurs) window.location.replace(mainUrl() + window.location.pathname + window.location.search);
  }, [notOurs]);
  const nav = useNavigate();
  const say = useToast();
  const { dark } = useTheme();
  const [d, setD] = useState(null); // { me, pays } or false when signed out
  const [look, setLook] = useState(false); // the Appearance button while its pop-up is open
  const [askOut, setAskOut] = useState(false); // asking before signing out
  useNoIndex(); // search engines leave the marketer page out

  const load = useCallback(
    () =>
      api('/partners/me')
        .then(setD)
        .catch(() => setD(false)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  const inNow = !!d?.me;
  useEffect(() => {
    if (inNow) enterSound(); // signed in to the marketer page: the entry sound
  }, [inNow]);

  const signOut = async (all) => {
    if (all) await endAll('/partners/sign-out-all');
    else await api('/partners/sign-out', { method: 'POST' }).catch(() => {});
    setAskOut(false);
    setD(false);
    nav(partnersPath('home'));
    say('Signed out of the marketer page.');
  };

  return (
    <div className="mp2-page">
      {!d && <Arcs />}
      <div className="mp2-frame">
        <div className={'mp2-top' + (d ? '' : ' cover')}>
          <span className="mp2-brand">
            <span className="mp2-logo">
              <Logo />
              <span className="mp2-tagname">Partners</span>
            </span>
            <small>{HOST}</small>
          </span>
          {/* Appearance and Sign out: only once signed in (the sign-in page has neither) */}
          <span className="mp2-acts">
            {d && (
              <button className="mp-link" onClick={(e) => setLook(e.currentTarget)} aria-haspopup="dialog" aria-label="Appearance" title="Appearance">
                <Icon name={dark ? 'moon' : 'sun'} /> <span className="mp-lbl">Appearance</span>
              </button>
            )}
            {d && (
              <button className="mp-link" onClick={() => setAskOut(true)} aria-label="Sign out" title="Sign out">
                <Icon name="logout" /> <span className="mp-lbl">Sign out</span>
              </button>
            )}
          </span>
        </div>
        {/* the sign-in shows at once; its button waits while we check who is signed in */}
        {!d && <Gate wait={d === null} onIn={() => load().then(() => say('Signed in.'))} />}
        {d && <NewDevice as="marketer" />}
        {d && <Pages d={d} tab={tab} go={(t) => nav(partnersPath(t))} reload={load} />}
      </div>
      {look && d && <AppearanceBox at={look} onClose={() => setLook(false)} />}
      {askOut && (
        <SignOutAsk
          as="marketer"
          text="You will need your MoMo number, email or Google to sign back in. Your code and earnings stay safe."
          onCancel={() => setAskOut(false)}
          onOk={signOut}
        />
      )}
    </div>
  );
}

// sign in: Continue with Google, or the MoMo number the team added (or an email they added), then the code (and the terms the first time).
// The code goes to the email first; "Try a different way" sends it by SMS.
function Gate({ onIn, wait }) {
  const [g, setG] = useState({ step: 'phone', phone: '', code: '', terms: false, needTerms: false, devCode: '', err: '', via: '', to: '', other: null });
  const popRef = useIconPop(g.step, false); // each step's pieces come in one after another
  const [legal, setLegal] = useState('');
  const [keep, setKeep] = useState(keepStart); // Keep me signed in
  const [busy, setBusy] = useState(false);
  const set = (x) => setG((o) => ({ ...o, ...x }));
  const isCode = g.step === 'code';

  const send = async (via = g.via) => {
    const r = await api('/partners/code', { method: 'POST', body: { login: g.phone, via } });
    set({ step: 'code', code: '', needTerms: r.needTerms, devCode: r.devCode || '', err: '', via: r.way, to: r.to, other: r.other });
  };
  // Google answered: signed in with no code (the Please wait screen shows meanwhile)
  const google = async (credential) => {
    try {
      await api('/partners/google', { method: 'POST', body: { credential, keep } });
      saveKeep(keep);
      await onIn();
    } catch (x) {
      set({ err: x.message });
    }
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (!isCode) await send('');
      else {
        if (g.needTerms && !g.terms) return set({ err: 'Tick the box to agree to the AGENTX terms' });
        await api('/partners/verify', { method: 'POST', body: { login: g.phone, via: g.via, code: g.code, terms: g.terms, keep } });
        saveKeep(keep);
        await onIn();
      }
    } catch (x) {
      set({ err: x.message, ...(isCode ? { code: '' } : {}) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mp2-gwrap">
      <div className="mp2-pitch">
        <b>
          Bring landlords and hostels to <span className="mp2-or">AGENTX</span>.
        </b>
        <span>Earn 16% of what AGENTX earns from each one, for their first year.</span>
        <span className="mp2-pts">
          {[
            ['tag', 'Share your own code or link'],
            ['sparkle', 'Earn from every payment for 12 months'],
            ['cash', 'Get paid to your MoMo number'],
          ].map(([ic, t]) => (
            <span key={ic} className="mp2-pt">
              <span className="mp2-pt-ic">
                <Icon name={ic} />
              </span>
              {t}
            </span>
          ))}
        </span>
      </div>
      <form className="card mp2-gate" onSubmit={submit} ref={popRef}>
        <div>
          <b className="mp2-gt">{isCode ? (g.via === 'email' ? 'Check your email' : 'Check your phone') : 'Marketer sign in'}</b>
          <div className="mp2-gs">
            {isCode ? 'Enter the 6-digit code sent to ' + g.to + '.' : 'Use the MoMo number the AGENTX team added you with, or the email you added.'}
          </div>
        </div>
        {/* two steps, like the staff sign-in: the number, then the code; each part turns teal once it's reached */}
        <div className="mp2-dots" role="progressbar" aria-label="Sign-in steps" aria-valuemin={1} aria-valuemax={2} aria-valuenow={isCode ? 2 : 1}>
          {[0, 1].map((i) => (
            <i key={i} className={'mp2-step' + (i <= (isCode ? 1 : 0) ? ' on' : '')} />
          ))}
        </div>
        {/* Google first, then the number or email box */}
        {!isCode && <GoogleBtn onToken={google} busy={busy} or="after" />}
        {!isCode && (
          <label className="sx-f">
            <span className="lbl">MoMo number or email</span>
            <input
              className="in"
              type="text"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              value={g.phone}
              onChange={(e) => set({ phone: /[a-z@]/i.test(e.target.value) ? e.target.value.trimStart() : typePhone(e.target.value), err: '' })}
              placeholder="024 123 4567 or you@gmail.com"
              autoComplete="username"
            />
          </label>
        )}
        {!isCode && <KeepBox on={keep} set={setKeep} />}
        {isCode && <OtpBoxes value={g.code} onChange={(code) => set({ code, err: '' })} devCode={g.devCode} onResend={() => send().catch((x) => set({ err: x.message }))} />}
        {/* the code went to the email: send it by SMS instead (or back) */}
        {isCode && g.other && (
          <button type="button" className="sx-forgot" onClick={() => send(g.other).catch((x) => set({ err: x.message }))}>
            Try a different way
          </button>
        )}
        {isCode && g.needTerms && (
          <label className="agree">
            <input type="checkbox" checked={g.terms} onChange={(e) => set({ terms: e.target.checked, err: '' })} />
            <span>
              I agree to the AGENTX{' '}
              <button type="button" className="agree-link" onClick={(e) => (e.preventDefault(), setLegal('terms'))}>
                Terms of use
              </button>{' '}
              and{' '}
              <button type="button" className="agree-link" onClick={(e) => (e.preventDefault(), setLegal('privacy'))}>
                Privacy policy
              </button>
            </span>
          </label>
        )}
        {g.err && <span className="err">{g.err}</span>}
        <button className="btn pri block" disabled={busy || wait}>
          {busy || wait ? 'Please wait…' : isCode ? 'Sign in' : 'Send code'}
        </button>
        {isCode && (
          <button type="button" className="sx-forgot" onClick={() => set({ step: 'phone', code: '', err: '', via: '' })}>
            Use a different number or email
          </button>
        )}
      </form>
      {legal && <LegalBox start={legal} who="marketer" onClose={() => setLegal('')} />}
    </div>
  );
}

// a total: label and icon on top, the amount, a line under it
function Kpi({ label, value, sub, icon, tone }) {
  return (
    <div className="mp2-kpi">
      <span className="mp2-ktop">
        <small>{label}</small>
        <span className={'mp2-kic ' + tone}>
          <Icon name={icon} />
        </span>
      </span>
      <b>{value}</b>
      <small>{sub}</small>
    </div>
  );
}

// the signed-in pages: Home, Landlords and hostels, Money, Tips
function Pages({ d, tab, go, reload }) {
  const say = useToast();
  const [flt, setFlt] = useState('all');
  const popRef = useIconPop(tab, tab === 'home'); // page entry: every icon on Home, cards slide in on every page
  const { me, pays, autoMin } = d;
  const phone = typePhone(me.phone);
  const link = mainUrl() + '/join/' + me.code; // join links always open the main site
  const rows = me.accts.map((a) => {
    const used = usedOf(a.at);
    const on = used < 12;
    return { ...a, used, on, left: on ? 12 - used + ' of 12 months left' : '12 months ended', kind: a.side === 'homes' ? 'Landlord' : 'Hostel' };
  });
  const onN = rows.filter((r) => r.on).length;
  const shown = rows.filter((r) => flt === 'all' || (flt === 'on' ? r.on : !r.on));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {}
    say('Link copied.');
  };
  const share = () => {
    const text = `Rent out your rooms or hostel on AGENTX. Sign up with my code ${me.code}: ${link}`;
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  };
  return (
    <>
      <div className="mp2-hello">
        <h1>Hi {me.name.split(' ')[0]}</h1>
        <p>Your AGENTX marketer page</p>
      </div>
      <nav className="mp2-nav" aria-label="Marketer pages">
        {TABS.map(([k, label, ic]) => (
          <button key={k} className={'mp2-tab' + (k === 'accounts' ? ' long' : '') + (tab === k ? ' on' : '')} aria-current={tab === k ? 'page' : 'false'} onClick={() => go(k)}>
            <Icon name={ic} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {tab === 'home' && (
        <div className="mp2-pg pin-page" ref={popRef}>
          <div className="mp2-kpis">
            <Kpi label="To be paid to you" value={money2(me.owed)} sub={'Sent to ' + phone + ' by MoMo'} icon="cash" tone="amber" />
            <Kpi label="Earned so far" value={money2(me.earned)} sub={'Paid to you: ' + money2(me.paid)} icon="sparkle" tone="green" />
            <Kpi label="Landlords and hostels" value={String(rows.length)} sub={onN + ' still earning'} icon="users" tone="teal" />
            <Kpi label="Your commission" value={me.rate + '%'} sub="Of what AGENTX earns, first 12 months" icon="tag" tone="grey" />
          </div>
          <div className="mp2-two pin-cols">
            <section className="card mp2-card mp2-code" aria-label="Your code">
              <h2 className="mp2-h2">
                <span className="mp2-bub">
                  <Icon name="tag" />
                </span>
                Your code
              </h2>
              <span className="mk-code mp-big">{me.code}</span>
              <p className="mp2-sub">
                Landlords and hostel owners type this code when they sign up, or open your link: <b>{link.replace(/^https?:\/\//, '')}</b>
              </p>
              <div className="mk-acts">
                <button className="btn pri sm" onClick={copy}>
                  <Icon name="copy" /> Copy link
                </button>
                <button className="btn ghost sm" onClick={share}>
                  <Icon name="chat" /> Share on WhatsApp
                </button>
              </div>
            </section>
            <section className="card mp2-card mp2-ask" aria-label="Get paid">
              <div className="mp2-ask-top">
                <span className="mp2-bub amber">
                  <Icon name="cash" />
                </span>
                <span className="mp2-grow">
                  <b>{me.owed > 0 ? money2(me.owed) + ' waiting to be paid' : 'Nothing to pay yet'}</b>
                  <small>
                    {me.owed > 0
                      ? me.owed >= autoMin
                        ? 'Paid to your MoMo, ' + phone + ', on Monday.'
                        : 'Paid every Monday once you have ' + money2(autoMin) + ' or more.'
                      : 'You earn when your landlords and hostels pay AGENTX.'}
                  </small>
                </span>
              </div>
            </section>
          </div>
          {/* MoMo number, email and Google: the ways this marketer signs in */}
          <section className="card mp2-card mp2-signin" aria-label="How you sign in">
            <StudentSignIn me={d.ways} base="/partners/me" phoneLabel="MoMo number" onDone={(msg) => (say(msg), reload())} />
          </section>
          {/* where they are signed in */}
          <DevicesCard as="marketer" className="card mp2-card" />
          {/* theme and text size on this device: drops down from its heading */}
          <AppearanceCard className="card mp2-card" />
          {/* the marketers' terms of use and privacy policy */}
          <LegalCard who="marketer" className="card mp2-card" />
        </div>
      )}

      {tab === 'accounts' && (
        <div className="mp2-pg" ref={popRef}>
          <section className="card mp2-card" aria-label="Landlords and hostels you brought">
            <h2 className="mp2-h2">
              <span className="mp2-bub">
                <Icon name="users" />
              </span>
              Landlords and hostels you brought
            </h2>
            <p className="mp2-sub">
              {rows.length + (rows.length === 1 ? ' account' : ' accounts') + ' · ' + onN + ' earning · ' + (rows.length - onN) + ' ended'}
            </p>
            <div className="mp2-chips" role="group" aria-label="Show">
              {[
                ['all', 'All'],
                ['on', 'Earning'],
                ['off', 'Ended'],
              ].map(([k, label]) => (
                <button key={k} className="mp2-chip" aria-pressed={flt === k} onClick={() => setFlt(k)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="mp2-list">
              {shown.map((x) => (
                <div key={x.side + x.id} className="mp2-row">
                  <div className="mp2-row-top">
                    <span className="mp2-ini" aria-hidden="true">
                      {initials(x.name)}
                    </span>
                    <span className="mp2-grow">
                      <b>{x.name}</b>
                      <small>{x.kind + ' · joined ' + ago(x.at)}</small>
                    </span>
                    <span className={'mp2-tag' + (x.on ? ' on' : '')}>{x.on ? 'Earning' : 'Ended'}</span>
                  </div>
                  <div className="mp2-bar" role="img" aria-label={x.left}>
                    <i style={{ width: Math.round((x.used / 12) * 100) + '%' }} />
                  </div>
                  <div className="mp2-row-foot">
                    <span>{x.left}</span>
                    <span>
                      You earned <b>{money2(x.earned)}</b>
                    </span>
                  </div>
                </div>
              ))}
            </div>
            {!shown.length && <p className="mp2-sub">None here yet. Share your code with landlords and hostel owners to start earning.</p>}
          </section>
        </div>
      )}

      {tab === 'money' && (
        <div className="mp2-pg pin-page" ref={popRef}>
          <div className="mp2-kpis three">
            <Kpi label="Earned so far" value={money2(me.earned)} sub={'From ' + rows.length + (rows.length === 1 ? ' account' : ' accounts')} icon="sparkle" tone="green" />
            <Kpi label="Paid to you" value={money2(me.paid)} sub={'Sent to ' + phone} icon="check" tone="grey" />
            <Kpi label="To be paid to you" value={money2(me.owed)} sub="Paid every Monday" icon="cash" tone="amber" />
          </div>
          <div className="mp2-two pin-cols">
            <section className="card mp2-card">
              <h2 className="mp2-h2">
                <span className="mp2-bub">
                  <Icon name="users" />
                </span>
                Money from each one
              </h2>
              <div className="mp2-lines">
                {rows.map((x) => (
                  <div key={x.side + x.id} className="mp2-line">
                    <span className="mp2-grow">
                      <b>{x.name}</b>
                      <small>{x.kind + ' · ' + x.used + ' of 12 months'}</small>
                    </span>
                    <b>{money2(x.earned)}</b>
                  </div>
                ))}
              </div>
              {!rows.length && <p className="mp2-sub">Nothing yet.</p>}
            </section>
            <section className="card mp2-card">
              <h2 className="mp2-h2">
                <span className="mp2-bub green">
                  <Icon name="cash" />
                </span>
                Payments to you
              </h2>
              <div className="mp2-lines">
                {pays.map((p) => (
                  <div key={p.id} className="mp2-line">
                    <span className="mp2-grow">
                      <b>{when(p.at)}</b>
                      <small>{(p.status === 'pending' ? 'On its way · ' : p.status === 'failed' ? "Didn't go through · " : '') + 'MoMo to ' + typePhone(p.phone)}</small>
                    </span>
                    <b>{money2(p.amount)}</b>
                  </div>
                ))}
              </div>
              {!pays.length && <p className="mp2-sub">No payments yet. You are paid every Monday once you have {money2(autoMin)} or more.</p>}
            </section>
          </div>
          <DropCard icon="bell" title="Alerts" sub="Know when your payout is sent to your MoMo, even when this page is closed" className="card mp2-card">
            <PhoneAlerts as="marketer" url="/money" />
          </DropCard>
          <p className="mp2-foot">You keep earning from each landlord or hostel while they pay AGENTX, for their first 12 months.</p>
        </div>
      )}

      {tab === 'tips' && (
        <div className="mp2-pg" ref={popRef}>
          <div className="mp2-two">
            <section className="card mp2-card">
              <h2 className="mp2-h2">
                <span className="mp2-bub green">
                  <Icon name="sparkle" />
                </span>
                How you earn
              </h2>
              <ul className="mp2-ul">
                <li>You earn {me.rate}% of what AGENTX earns from each landlord or hostel you bring in, for their first 12 months.</li>
                <li>Hostel fees and free first semesters earn nothing, because AGENTX takes no money from them.</li>
                <li>What you earn goes to your MoMo number every Monday, once you have {money2(autoMin)} or more.</li>
              </ul>
            </section>
            <section className="card mp2-card">
              <h2 className="mp2-h2">
                <span className="mp2-bub">
                  <Icon name="speaker" />
                </span>
                Tips to bring more landlords and hostels
              </h2>
              <p className="mp2-sub">Simple things that help owners say yes, and keep paying.</p>
              <div className="mp2-tips">
                {TIPS.map(([t, s]) => (
                  <div key={t} className="mp2-tip">
                    <b>{t}</b>
                    <span>{s}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </>
  );
}
