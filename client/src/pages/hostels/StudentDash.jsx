import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import AlertsAsk from '../../components/AlertsAsk.jsx';
import NewDevice from '../../components/NewDevice.jsx';
import DropCard from '../../components/DropCard.jsx';
import { DevicesCard } from '../../components/DevicesList.jsx';
import Logo from '../../components/Logo.jsx';
import SignOutAsk from '../../components/SignOutAsk.jsx';
import PhoneAlerts from '../../components/PhoneAlerts.jsx';
import AppearanceCard from '../../components/AppearanceCard.jsx';
import LegalCard from '../../components/LegalCard.jsx';
import { StayReviews } from '../../components/Reviews.jsx';
import { api, endAll } from '../../lib/api.js';
import { shortName } from '../../lib/names.js';
import { useToast } from '../../lib/toast.jsx';
import { uploadFile } from '../../lib/upload.js';
import { showPhone as typePhone } from '../../lib/phone.js';
import { StudentSignIn } from '../landlord/Account.jsx';
import { money } from '../../lib/rooms.js';
import { money2, chargeOf } from '../../lib/plan.js';
import { hsAgo, hsHowName, hsInitials, hsLook, hsToText, savedStudent, saveStudent, clearSide } from '../../lib/hostels.js';
import { HostelHelpSheet } from '../help/HelpSheets.jsx';
import { useFabDrag } from '../../lib/fabDrag.js';
import { EditMe } from './HsProfile.jsx';
import HsPaySheet, { payoutAcct } from './HsPay.jsx';
import '../../layouts/landlord.css';
import '../landlord/account.css';
import '../help/help.css';
import './hostels.css';
import { useBack, useBackTab } from '../../lib/back.js';
import { useIconPop } from '../../lib/iconPop.js';
import { agxSound, enterSound } from '../../lib/sound.js';

// the student's tabs; My profile opens from their card
const TABS = [
  ['home', 'Home', 'home'],
  ['notices', 'Notices', 'bell'],
  ['fees', 'Fees', 'cash'],
  ['issues', 'Complaints', 'flag'],
  ['rules', 'Rules', 'shield'],
];
const ALERTS = [
  ['notices', 'Notices', 'When the hostel posts a notice for you'],
  ['fees', 'Fees', 'Reminders before fees are due, and receipts'],
  ['issues', 'Complaints', 'When the hostel reads or fixes your complaint'],
];
const RAIL = 'agx-hsrail-pc';
// complaint kinds and their icons
const KINDS = [
  ['Water', 'water'],
  ['Light', 'bolt'],
  ['Plumbing', 'bath'],
  ['Furniture', 'sofa'],
  ['Security', 'shield'],
  ['Other', 'chat'],
];
const kindIc = (k) => (KINDS.find((x) => x[0] === k) || KINDS[5])[1];
const CLAIM = { waiting: ['Waiting for the hostel', 'info'], ok: ['Confirmed', 'ok'], no: ['Not found', 'warn'] };
const ISSUE = { sent: ['Sent', 'info'], seen: ['Seen by the hostel', 'warn'], fixed: ['Fixed', 'ok'] };
const DAY = { day: 'numeric', month: 'short', year: 'numeric' };
const pct = (a, b) => (b ? Math.round((Math.min(a, b) / b) * 100) : 0) + '%';
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clip = (t) => (t.length > 96 ? t.slice(0, 94).trim() + '…' : t);

// screen size: phone (bottom bar), tablet (icon rail that slides open) or PC (side menu that folds)
const sizeNow = () => (window.innerWidth >= 1100 ? 'pc' : window.innerWidth >= 768 ? 'tablet' : 'phone');
function useSize() {
  const [size, setSize] = useState(sizeNow);
  useEffect(() => {
    const on = () => setSize(sizeNow());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

// print a small page from a hidden frame (used for the receipts PDF)
function printPage(title, html) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentWindow.document;
  d.open();
  d.write(
    '<!doctype html><html><head><title>' +
      title +
      '</title><style>body{font:14px system-ui,sans-serif;color:#14212a;margin:32px}h1{font-size:22px;margin:0 0 4px}p{margin:0 0 18px;color:#5b6b75}' +
      'table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:8px 6px;border-bottom:1px solid #e3e8eb}th{font-size:12px;color:#5b6b75}td.r,th.r{text-align:right}</style></head><body>' +
      html +
      '</body></html>',
  );
  d.close();
  setTimeout(() => {
    f.contentWindow.focus();
    f.contentWindow.print();
    setTimeout(() => f.remove(), 1000);
  }, 200);
}

// Student side: sign-in check, then the dashboard, the left page, or the house rules to accept
export default function StudentDash() {
  const nav = useNavigate();
  const say = useToast();
  const [d, setD] = useState(null);

  const load = useCallback(
    () =>
      api('/student/me')
        .then((x) => {
          // not joined yet: accept the house rules first
          if (x.needRules) return nav('/hostels/join', { replace: true, state: { step: 3, rules: x.rules, hostel: x.hostel.name, me: x.me, first: true } });
          setD(x);
          // the phone remembers the semester they left, for "Your stay at" on the welcome page
          const k = savedStudent();
          if (x.left && k) saveStudent({ ...k, left: true, sem: x.left.sem });
          // and the student's number and name as they are now, for "Continue as"
          if (!x.left && k) saveStudent({ ...k, name: x.me.name, phone: x.me.phone });
        })
        .catch((e) => {
          if (/sign in/i.test(e.message)) nav('/hostels/join', { replace: true, state: { mode: 'signin' } });
          else say(e.message);
        }),
    [nav, say],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (!d) return <div className="hs-root" />;
  if (d.left) return <LeftPage L={d.left} />;
  return <Dash d={d} reload={load} />;
}

// a student who left at the end of a semester: what they still owe, their receipts, and what next
function LeftPage({ L }) {
  const nav = useNavigate();
  const say = useToast();
  const save = () => {
    const rows = L.pays
      .map(
        (p) =>
          '<tr><td>' +
          new Date(p.created_at).toLocaleDateString('en-GB', DAY) +
          '</td><td>' +
          hsHowName(p.how) +
          '</td><td class="r">' +
          money(p.amount) +
          '</td></tr>',
      )
      .join('');
    printPage(
      'Receipts · ' + esc(L.hostel),
      '<h1>Your receipts</h1><p>' +
        esc(L.hostel) +
        ' · ' +
        esc(L.sem) +
        '</p><table><tr><th>Date</th><th>How</th><th class="r">Amount</th></tr>' +
        rows +
        '<tr><th colspan="2">Paid ' +
        money(L.paid) +
        ' of ' +
        money(L.due) +
        '</th><th class="r">' +
        (L.owed > 0 ? 'Owed ' + money(L.owed) : 'Paid in full') +
        '</th></tr></table>',
    );
  };
  const notYou = () => {
    saveStudent(null);
    api('/student/logout', { method: 'POST' }).catch(() => {});
    nav('/hostels', { replace: true });
  };
  return (
    // hs-join: AGENTX teal and the sign-in look, not the hostel's dashboard colour
    <div className="hs-root hs-join">
      <div className="hs-page">
        <div className="hs-bar">
          <button className="hs-back" onClick={() => nav('/hostels')} aria-label="Back">
            <Icon name="back" />
          </button>
          <span className="hs-jn-logo">
            <Logo />
          </span>
          <b>{L.hostel}</b>
        </div>
        <div className="hs-scroll hs-flow-wrap">
          <div className="hs-in hs-narrow hs-flow hs-lf">
            <span className="hs-hero">
              <Icon name="logout" />
            </span>
            <h2 className="hs-h2">You left {L.hostel}</h2>
            <p className="hs-lead">
              You left at the end of {L.sem}. Your bed ({L.roomText}) is free for someone else now. Your notices and complaints from there are closed.
            </p>
            {L.owed > 0 && (
              <div className="hs-card hs-lf-owe">
                <small>You still owe</small>
                <b>{money(L.owed)}</b>
                <span>
                  Still owed to {L.hostel} for {L.sem}. Pay the hostel directly, or talk to the manager
                  {L.managerPhone ? ' on ' + typePhone(L.managerPhone) : ''}.
                </span>
              </div>
            )}
            <div className="hs-card hs-lf-pays">
              <div className="hs-lf-h">
                <b>Your receipts</b>
                <small>
                  Paid {money(L.paid)} of {money(L.due)}
                </small>
              </div>
              {L.pays.map((p, i) => (
                <div className="hs-lf-pay" key={i}>
                  <span className="hs-lf-ic">
                    <Icon name="cash" size={16} />
                  </span>
                  <span className="hs-grow">
                    <b>{money(p.amount)}</b>
                    <small>
                      {hsHowName(p.how)} · {hsAgo(p.created_at)}
                    </small>
                  </span>
                </div>
              ))}
              {!L.pays.length && <small className="hs-note">No payments were recorded for you.</small>}
              {L.pays.length > 0 && (
                <button className="btn ghost sm hs-lf-save" onClick={save}>
                  <Icon name="file" size={16} /> Save receipts as PDF
                </button>
              )}
            </div>
            <small className="hs-note hs-lf-note">Moving back to {L.hostel}? Ask the manager to add you again, then sign in with this number.</small>
            <button className="btn block hs-btn" onClick={() => nav('/hostels/find', { state: { back: '/hostels/student' } })}>
              <Icon name="search" /> Find a new hostel
            </button>
            <button className="btn block ghost" onClick={() => nav('/hostels/join')}>
              <Icon name="mail" /> Join a hostel with its code
            </button>
            <button className="hsw-notyou hs-lf-not" onClick={notYou}>
              Not you?
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// the dashboard: header, tabs (bottom bar on phone, side menu on tablet and PC) and each tab
function Dash({ d, reload }) {
  const nav = useNavigate();
  const say = useToast();
  const size = useSize();
  const { hostel: h, me } = d;
  const [tab, setTab] = useBackTab('home'); // phone Back goes to the tab before
  const popRef = useIconPop(tab, tab === 'home');
  const [modal, setModal] = useState(''); // 'out', 'me', 'look', 'chat', 'rate' or 'pay'
  const fab = useFabDrag('stu');
  useEffect(enterSound, []); // the student's page opened: the entry sound
  // a "New sign-in" alert opens My profile, at Your devices
  useEffect(() => void (new URLSearchParams(window.location.search).get('devices') && setTab('profile')), []);
  // Home's "Latest notice": fits its words, and a long one stops 24px above the bottom of the page and scrolls inside
  const noteRef = useRef(null);
  const noteKey = tab + ':' + (d.notices[0]?.id || '');
  useEffect(() => {
    const card = noteRef.current;
    const main = card?.closest('.hs-main');
    if (!card || !main) return;
    const fit = () => {
      // measured as if the page were scrolled to the top: room left from the card's top to the page's bottom
      const top = card.getBoundingClientRect().top + main.scrollTop;
      const room = Math.round(main.getBoundingClientRect().bottom - top - 24);
      // a card further down than one screen (phones): it may fill most of the screen once scrolled to
      card.style.setProperty('--note-max', (room >= 220 ? room : Math.max(main.clientHeight - 140, 180)) + 'px');
      const p = card.querySelector('p');
      card.classList.toggle('more', !!p && p.scrollHeight > p.clientHeight + 2 && p.scrollTop + p.clientHeight < p.scrollHeight - 2);
    };
    fit();
    const p = card.querySelector('p');
    const ro = new ResizeObserver(fit);
    ro.observe(main);
    window.addEventListener('resize', fit);
    p?.addEventListener('scroll', fit, { passive: true });
    const t = setTimeout(fit, 500); // after the cards' rise animation
    return () => (ro.disconnect(), window.removeEventListener('resize', fit), p?.removeEventListener('scroll', fit), clearTimeout(t));
  }, [noteKey]);
  // the bank deposit form and the complaint form
  const [bk, setBk] = useState({ amt: '', ref: '', slip: null, err: '' });
  const [paOn, setPaOn] = useState(true); // "Alerts on this device" is on: the choices under it can be changed
  const [rep, setRep] = useState({ kind: 'Water', text: '', err: '' });
  const [busy, setBusy] = useState(false);
  const [railOpen, setRailOpen] = useState(() => localStorage.getItem(RAIL) !== '0');
  const [drawer, setDrawer] = useState(false);
  useBack(() => setDrawer(false), drawer);
  const [push, setPush] = useState(null);
  const pushN = useRef(0);
  const pushT = useRef(0);
  useEffect(() => () => clearTimeout(pushT.current), []);

  // calls to the server, then the dashboard reloads
  const run = async (path, method = 'GET', body) => {
    const x = await api('/student' + path, { method, body });
    await reload();
    return x;
  };
  const act = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      say(e.message);
    }
    setBusy(false);
  };

  const [opened, setOpened] = useState(false); // Notices was opened, so its badge goes
  const unread = opened ? 0 : d.notices.filter((n) => !n.seen).length;
  const go = (k) => {
    setTab(k);
    setDrawer(false);
    document.querySelector('.hs-main')?.scrollTo(0, 0);
    // opening Notices marks them seen (the New tags stay until the next visit)
    if (k === 'notices' && unread) {
      setOpened(true);
      api('/student/seen', { method: 'POST' }).catch(() => {});
    }
  };
  const toggleRail = () => {
    if (size === 'pc') {
      localStorage.setItem(RAIL, railOpen ? '0' : '1');
      setRailOpen(!railOpen);
    } else setDrawer(!drawer);
  };
  const railCls = size === 'pc' ? (railOpen ? '' : ' hs-rshut') : size === 'tablet' ? (drawer ? ' hs-rdraw' : ' hs-rshut') : '';
  const out = async (all) => {
    if (all) await endAll('/student/logout-all');
    else await api('/student/logout', { method: 'POST' }).catch(() => {});
    const k = savedStudent();
    if (k) saveStudent({ ...k, keep: false });
    clearSide(); // the front page asks Homes or Hostels again
    say('Signed out.');
    nav('/hostels', { replace: true });
  };

  // numbers for Home and Fees
  const first = me.name.split(' ')[0];
  const due = me.fee + me.debt;
  const left = Math.max(0, due - me.paid);
  const parts = h.pay_parts || 1;
  const where = me.room ? 'Block ' + me.block + ' · Room ' + me.room + ' · Bed ' + me.bed : 'No room yet';
  const hr = new Date().getHours();
  const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const rulesDay = me.rules_at ? new Date(me.rules_at).toLocaleDateString('en-GB', DAY) : '';
  const debtText = 'Includes ' + money(me.debt) + ' you still owe from last semester';
  // the next part to pay (or what is left, if less), and bank transfers still waiting
  const nextPay = Math.min(left, Math.ceil(me.fee / parts));
  const waiting = me.claims.filter((c) => c.status === 'waiting').reduce((a, c) => a + c.amount, 0);
  const po = h.payout;

  // bank deposit: add or remove the slip photo, then send it to the hostel
  const slipPick = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    act(async () => {
      const up = await uploadFile(f, 'slip&as=student'); // kept private: only the hostel's fee staff see it
      setBk((b) => ({ ...b, slip: up.id, err: '' }));
    });
  };
  const claim = () => {
    const a = Number(bk.amt);
    if (!(a > 0)) return setBk((v) => ({ ...v, err: 'Enter the amount you paid' }));
    if (!bk.ref.trim()) return setBk((v) => ({ ...v, err: 'Enter the reference or slip number' }));
    act(async () => {
      await run('/claims', 'POST', { via: 'deposit', amount: a, ref: bk.ref, slip: bk.slip });
      setBk({ amt: '', ref: '', slip: null, err: '' });
      say('Sent. The hostel will check its bank account and confirm.');
    });
  };
  // complaints: send one to the hostel
  const report = () => {
    if (!rep.text.trim()) return setRep((v) => ({ ...v, err: 'Say what the problem is' }));
    act(async () => {
      await run('/issues', 'POST', { kind: rep.kind, text: rep.text });
      setRep((v) => ({ ...v, text: '', err: '' }));
      say('Sent to the hostel. You will see when they read it.');
    });
  };
  const latest = d.notices[0];
  const ava = (cls = 'hs-ava') => (
    <span className={cls}>
      {hsInitials(me.name)}
      {me.photo_url && <img className="av-img" src={me.photo_url} alt="" />}
    </span>
  );
  const logo = h.logo_url ? <img className="hs-logo" src={h.logo_url} alt="" /> : <span className="hs-logo">{hsInitials(h.name)}</span>;

  // phone alerts: the switches, what they look like on a locked phone, and a test alert
  const al = me.alerts || {};
  const prev = [];
  if (al.notices !== false)
    prev.push({
      t: 'New notice',
      b: latest ? clip(latest.text) : 'Water will be off on Saturday from 10am to 2pm for tank cleaning.',
      when: 'now',
      tab: 'notices',
    });
  if (al.fees !== false)
    prev.push(
      left > 0
        ? { t: 'Fees reminder', b: 'You still owe ' + money(left) + ' for ' + h.semester + '. Tap to pay by MoMo.', when: '1h ago', tab: 'fees' }
        : { t: 'Fees paid', b: 'Your fees for ' + h.semester + ' are fully paid. Your receipts are in the app.', when: '1h ago', tab: 'fees' },
    );
  if (al.issues !== false) prev.push({ t: 'Complaint update', b: 'The hostel read your complaint and is working on it.', when: 'yesterday', tab: 'issues' });
  const flip = (k) => act(() => run('/alerts', 'PUT', { ...al, [k]: al[k] === false }));
  const test = () => {
    if (!prev.length) return say('Turn on an alert above first.');
    const n = pushN.current++ % prev.length;
    clearTimeout(pushT.current);
    setPush(prev[n]);
    pushT.current = setTimeout(() => setPush(null), 6000);
  };

  // photo: upload, then save it on the student's card
  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    act(async () => {
      const up = await uploadFile(f, 'photo&as=student');
      await run('/me', 'PUT', { photo: up.id });
      say('Photo saved. The hostel sees it on your card.');
    });
  };
  const removePic = () =>
    act(async () => {
      await run('/me', 'PUT', { photo: null });
      say('Photo removed.');
    });
  const answer = (a) => act(() => run('/coming-back', 'PUT', { answer: a }));

  // the card at the top of a tab: icon, the hostel's name, a title and a line
  const head = (ic, title, p, cls = 'hs-card hs-rep hs-nhead') => (
    <div className={cls}>
      <div className="hs-gate-h">
        <span className="hs-gate-ic">
          <Icon name={ic} />
        </span>
        <span className="hs-gate-t">
          <small>{h.name}</small>
          <b>{title}</b>
          {p && <p>{p}</p>}
        </span>
      </div>
    </div>
  );

  return (
    <div className={'hs-root' + railCls} style={hsLook(h)}>
      {/* alerts on by default: turns them on, or asks once */}
      <AlertsAsk as="student" />
      <NewDevice as="student" />
      <div className="hs-stu">
        {/* header: menu button, logo, hostel name and school, your card, sign out */}
        <div className="hs-shead">
          <div className="hs-head">
            <button className="hs-rbtn" onClick={toggleRail} aria-label={size === 'pc' && railOpen ? 'Fold the menu' : 'Open the menu'}>
              <Icon name="menu" />
            </button>
            {logo}
            <span className="hs-head-t">
              <b>{h.name}</b>
              <small>{h.campus}</small>
            </span>
            <button
              className={'hs-ucard hs-stucard' + (tab === 'profile' ? ' on' : '')}
              onClick={() => go('profile')}
              title={me.name + ' · Your profile'}
              aria-label={'Open your profile, ' + me.name}
            >
              <span className="hs-ucard-t">
                <b>{shortName(me.name)}</b>
                <small>{me.room ? 'Room ' + me.room + ' · bed ' + me.bed : 'No room yet'}</small>
              </span>
              {ava()}
            </button>
            <button className="hs-out" onClick={() => setModal('out')} aria-label="Sign out">
              <Icon name="logout" />
            </button>
          </div>
        </div>

        <div className="hs-main" ref={popRef}>
          <div className="hs-in hs-narrow">
            {/* Home: hello, your room, the fee, next year and the latest notice */}
            {tab === 'home' && (
              <>
                <div className="hs-hello">
                  {ava('hs-hello-ava')}
                  <div className="hs-hello-l">
                    <span className="hs-greet">
                      <Icon name="sparkle" size={14} />
                      {greet}
                    </span>
                    <b>Hi {first}</b>
                    <small className="hs-hello-d">
                      <Icon name="calendar" size={14} />
                      {today}
                    </small>
                  </div>
                  <div className="hs-hello-r">
                    <span className="hs-hchip">
                      <Icon name="door" size={14} />
                      {where}
                    </span>
                    {me.rules_at && (
                      <span className="hs-hchip ok">
                        <Icon name="shield" size={14} />
                        House rules accepted
                      </span>
                    )}
                  </div>
                </div>
                {/* "How was your stay?" a month in or near the end of the semester */}
                <div className="hs-rv">
                  <StayReviews kind="hostel" />
                </div>
                <div className="hs-sgrid">
                  <div className="hs-card hs-myroom">
                    <small className="hs-lbl-i">
                      <Icon name="door" size={14} />
                      Your room
                    </small>
                    <b>{me.room ? 'Room ' + me.room + ' · Bed ' + me.bed : 'No room yet'}</b>
                    <small>{me.room ? 'Block ' + me.block : 'Ask your manager for a bed'}</small>
                  </div>
                  <div className="hs-card hs-fees">
                    <div>
                      <small className="hs-lbl-i">
                        <Icon name="cash" size={14} />
                        Semester fee
                      </small>
                      <b>{money(left)} left</b>
                      <small>
                        Paid {money(me.paid)} of {money(due)}
                      </small>
                      {me.debt > 0 && <small className="hs-debt">{debtText}</small>}
                    </div>
                    <span className="hs-bar2 lg">
                      <span style={{ width: pct(me.paid, due) }} />
                    </span>
                  </div>
                  <div className="hs-card hs-compose">
                    <small className="hs-lbl-i">
                      <Icon name="calendar" size={14} />
                      Next year
                    </small>
                    <b>Coming back next academic year?</b>
                    <div className="hs-row">
                      <button className={'hs-ret hs-ret-yes' + (me.coming_back === 'yes' ? ' on' : me.coming_back === 'no' ? ' off' : '')} onClick={() => answer('yes')} disabled={busy}>
                        <Icon name="check" size={16} />
                        Coming back
                      </button>
                      <button className={'hs-ret hs-ret-no' + (me.coming_back === 'no' ? ' on no' : me.coming_back === 'yes' ? ' off' : '')} onClick={() => answer('no')} disabled={busy}>
                        <Icon name="logout" size={16} />
                        Leaving
                      </button>
                    </div>
                    <small className="hs-note">
                      {me.coming_back === 'yes'
                        ? 'Your bed is kept for next year.'
                        : me.coming_back === 'no'
                          ? 'Your bed will be given to someone else next year.'
                          : 'Tell the hostel before the semester ends.'}
                    </small>
                  </div>
                  <div className="hs-card hs-notice hs-homenote" ref={noteRef}>
                    <small className="hs-meta hs-lbl-i">
                      <Icon name="bell" size={14} />
                      Latest notice{latest ? ' · ' + hsAgo(latest.created_at) : ''}
                    </small>
                    <p>{latest ? latest.text : 'No notices yet.'}</p>
                  </div>
                </div>
              </>
            )}

            {/* Notices: everything for everyone or your block, newest first */}
            {tab === 'notices' && (
              <>
                {head('bell', 'Notices', 'Messages from your manager and porters.', 'hs-card hs-rep hs-nhead hs-ntc')}
                {/* the list only when there are notices: an empty list box pushed "No notices yet" down the page */}
                {d.notices.length > 0 && (
                <div className="hs-nlist">
                  {d.notices.map((n) => (
                    <div key={n.id} className={'hs-card hs-notice hs-n2' + (!n.seen ? ' unread' : '')}>
                      <span className="hs-kind-ic">
                        <Icon name="speaker" />
                      </span>
                      <div className="hs-n-b">
                        <div className="hs-n-top">
                          <span className="hs-n-to">
                            <Icon name="users" size={14} />
                            {hsToText(n.to_block)}
                          </span>
                          {!n.seen && <span className="hs-chip warn">New</span>}
                          <span className="hs-meta hs-n-ago">{hsAgo(n.created_at)}</span>
                        </div>
                        <p>{n.text}</p>
                      </div>
                    </div>
                  ))}
                </div>
                )}
                {!d.notices.length && (
                  <div className="hs-iempty">
                    <span className="hs-kind-ic">
                      <Icon name="bell" />
                    </span>
                    <b>No notices yet</b>
                    <small>When your hostel posts a notice, it shows here.</small>
                  </div>
                )}
              </>
            )}

            {/* Fees: what's left to pay and your payments (paying in the app comes in the next part) */}
            {tab === 'fees' && (
              <div className="hs-fgrid">
                <div className="hs-fcol">
                  <div className="hs-fhero">
                    <small className="hs-fhero-k">
                      <Icon name="cash" size={14} />
                      Semester fee · {parts > 1 ? 'Pay in ' + parts + ' parts of ' + money(Math.ceil(me.fee / parts)) : 'Pay in full'}
                    </small>
                    <b>
                      {money(left)}
                      <span>left to pay</span>
                    </b>
                    <span className="hs-fhero-bar">
                      <span style={{ width: pct(me.paid, due) }} />
                    </span>
                    <div className="hs-fhero-row">
                      <span>
                        <small>Paid</small>
                        <b className="hs-cnt">{money(me.paid)}</b>
                      </span>
                      <span>
                        <small>Semester fee</small>
                        <b className="hs-cnt">{money(due)}</b>
                      </span>
                    </div>
                    {me.debt > 0 && <small className="hs-fhero-debt">{debtText}</small>}
                  </div>
                  {left > 0 &&
                    (po ? (
                      <>
                        <button className="btn block hs-btn hs-rep-send" onClick={() => setModal('pay')}>
                          <Icon name="cash" size={18} /> Pay {money2(nextPay + chargeOf(nextPay))} with MoMo
                        </button>
                        <span className="hs-payto">
                          <Icon name="shield" size={14} />
                          <span>
                            Paid to {h.name} · {payoutAcct(po)}
                          </span>
                        </span>
                      </>
                    ) : (
                      <span className="hs-payto">
                        <Icon name="info" size={14} />
                        <span>Paying in the app opens once the hostel adds where fees go. Pay at the hostel office for now.</span>
                      </span>
                    ))}
                  {left <= 0 && (
                    <div className="hs-free">
                      <Icon name="check" />
                      <span>You have paid this semester in full.</span>
                    </div>
                  )}
                  <div className="hs-card hs-phist">
                    <h3 className="h3">
                      <Icon name="list" size={16} />
                      Your payments
                    </h3>
                    {me.pays.length > 0 ? (
                      <div className="hs-pays">
                        {me.pays.map((q) => (
                          <div className="hs-pay" key={q.id}>
                            <span className="hs-kind-ic">
                              <Icon name="cash" />
                            </span>
                            <span className="hs-grow">
                              <span>
                                {hsHowName(q.how)} · {hsAgo(q.created_at)}
                              </span>
                              <small>{q.how === 'app' ? 'Paid by you' : 'Recorded by ' + q.by_name}</small>
                            </span>
                            <b>{money(q.amount)}</b>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <small className="hs-note">No payments yet. When you pay in the app, or the hostel records a cash or bank payment, it shows here.</small>
                    )}
                  </div>
                  <div className="trust">
                    <Icon name="shield" />
                    <span>Pay only in the app, at the office or into the hostel account here. Never to a number someone texts you.</span>
                  </div>
                </div>
                {/* paid at the bank: tell the hostel, and the bank payments you sent */}
                <div className="hs-fcol">
                  <div className="hs-card hs-compose hs-rep">
                    <div className="hs-gate-h">
                      <span className="hs-gate-ic">
                        <Icon name="bank" />
                      </span>
                      <span className="hs-gate-t">
                        <small>Bank deposit</small>
                        <b>Paid at the bank?</b>
                        <p>Tell the hostel here. It counts once they confirm it.</p>
                      </span>
                    </div>
                    {po?.kind === 'bank' && (
                      <div className="hs-kv">
                        <span>Hostel account</span>
                        <b>
                          {po.bank} · {po.number} · {h.name}
                        </b>
                      </div>
                    )}
                    <label className="hs-f">
                      <span className="lbl">Amount you paid</span>
                      <span className="hs-money">
                        GH₵
                        <input
                          inputMode="numeric"
                          value={bk.amt}
                          onChange={(e) => setBk((v) => ({ ...v, amt: e.target.value.replace(/\D/g, '').slice(0, 6), err: '' }))}
                          placeholder="0"
                        />
                      </span>
                    </label>
                    <label className="hs-f">
                      <span className="lbl">Reference or teller slip number</span>
                      <input
                        className="in"
                        value={bk.ref}
                        onChange={(e) => setBk((v) => ({ ...v, ref: e.target.value.slice(0, 30), err: '' }))}
                        placeholder="e.g. TT2611304452"
                      />
                    </label>
                    {bk.slip ? (
                      <button className="btn ghost block on" onClick={() => setBk((v) => ({ ...v, slip: null }))}>
                        <Icon name="camera" size={18} /> Slip photo added · tap to remove
                      </button>
                    ) : (
                      <label className="btn ghost block">
                        <Icon name="camera" size={18} /> Add a photo of the bank slip (optional)
                        <input type="file" accept="image/*" hidden onChange={slipPick} />
                      </label>
                    )}
                    {bk.err && <span className="err">{bk.err}</span>}
                    <button className="btn sec block" onClick={claim} disabled={busy}>
                      <Icon name="arrow" size={18} /> Send to the hostel
                    </button>
                  </div>
                  {me.claims.length > 0 && (
                    <>
                      <h3 className="h3">Bank payments you sent</h3>
                      <div className="hs-list">
                        {me.claims.map((c) => (
                          <div className="hs-srow" key={c.id}>
                            <span className="hs-grow">
                              <b>{money(c.amount)}</b>
                              <small>
                                Ref {c.ref} · {hsAgo(c.created_at)}
                              </small>
                            </span>
                            <span className={'hs-chip ' + CLAIM[c.status][1]}>{CLAIM[c.status][0]}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Complaints: report a problem, and what the hostel did about yours */}
            {tab === 'issues' && (
              <>
                <h2 className="hs-h2 hs-h2i hs-h2d">
                  <span className="hs-h2-ic">
                    <Icon name="flag" />
                  </span>
                  Complaints
                </h2>
                <div className="hs-igrid">
                  <div className="hs-card hs-compose hs-rep">
                    <div className="hs-gate-h">
                      <span className="hs-gate-ic">
                        <Icon name="flag" />
                      </span>
                      <span className="hs-gate-t">
                        <small>Something not working?</small>
                        <b>Report a problem</b>
                      </span>
                    </div>
                    <span className="hs-rep-l">What is it about?</span>
                    <div className="hs-kinds">
                      {KINDS.map(([k, ic]) => (
                        <button
                          key={k}
                          className={'hs-kind' + (rep.kind === k ? ' on' : '')}
                          onClick={() => setRep((v) => ({ ...v, kind: k }))}
                          aria-pressed={rep.kind === k}
                        >
                          <span className="hs-kind-ic">
                            <Icon name={ic} />
                          </span>
                          {k}
                        </button>
                      ))}
                    </div>
                    <span className="hs-rep-l">Tell them more</span>
                    <textarea
                      className="in hs-rep-t"
                      rows="3"
                      value={rep.text}
                      onChange={(e) => setRep((v) => ({ ...v, text: e.target.value.slice(0, 1000), err: '' }))}
                      placeholder="What is wrong and where? e.g. No water in the Block A washroom since morning"
                      style={{ resize: 'none' }}
                    />
                    {rep.err && <span className="err">{rep.err}</span>}
                    <button className="btn hs-btn hs-rep-send" onClick={report} disabled={busy}>
                      <Icon name="arrow" size={18} />
                      Send to the hostel
                    </button>
                  </div>
                  <div className="hs-ilist">
                    <h3 className="hs-ilist-h">
                      <Icon name="list" size={16} />
                      Your reports
                    </h3>
                    {me.issues.map((i) => (
                      <div className="hs-card hs-issue hs-issue2" key={i.id}>
                        <span className="hs-kind-ic">
                          <Icon name={kindIc(i.kind)} />
                        </span>
                        <div className="hs-issue-b">
                          <div className="hs-room-h">
                            <b>{i.kind}</b>
                            <span className={'hs-chip ' + ISSUE[i.status][1]}>{ISSUE[i.status][0]}</span>
                          </div>
                          <p>{i.text}</p>
                          <span className="hs-meta">{hsAgo(i.created_at)}</span>
                        </div>
                      </div>
                    ))}
                    {!me.issues.length && (
                      <div className="hs-iempty">
                        <span className="hs-kind-ic">
                          <Icon name="check" />
                        </span>
                        <b>Nothing reported yet</b>
                        <small>Problems you report show here, with what the hostel did about them.</small>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* Rules: read only, with the day you accepted them */}
            {tab === 'rules' && (
              <div className="hs-card hs-gate hs-rulescard">
                <div className="hs-gate-h">
                  <span className="hs-gate-ic">
                    <Icon name="shield" />
                  </span>
                  <span className="hs-gate-t">
                    <small>{h.name}</small>
                    <b>House rules</b>
                    <p>Everyone in the hostel follows these.</p>
                  </span>
                </div>
                <ol className="hs-ol hs-gate-ol">
                  {d.rules.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ol>
                {rulesDay && (
                  <div className="hs-rules-ok">
                    <Icon name="check" size={16} />
                    <span>You accepted these on {rulesDay}</span>
                  </div>
                )}
              </div>
            )}

            {/* My profile: your card, your details, phone alerts and Rate AGENTX */}
            {tab === 'profile' && (
              <div className="hs-profile">
                {head('user', 'My profile')}
                <div className="hs-card hs-you">
                  {ava('hs-ava lg')}
                  <span className="hs-grow">
                    <small className="hs-you-tag">
                      <Icon name="school" size={14} />
                      Student
                    </small>
                    <b>{me.name}</b>
                    {me.name_req && <small className="hs-chip warn hs-req">New name "{me.name_req}" is waiting for the manager</small>}
                  </span>
                  <div className="hs-you-b">
                    <button className="btn sec sm" onClick={() => setModal('me')}>
                      <Icon name="user" size={16} /> Edit my details
                    </button>
                    <label className="btn sec sm av-up">
                      <Icon name="camera" size={16} /> {me.photo_url ? 'Change photo' : 'Add a photo'}
                      <input type="file" accept="image/*" onChange={pick} disabled={busy} style={{ display: 'none' }} />
                    </label>
                    {me.photo_url && (
                      <button className="btn ghost sm" onClick={removePic} disabled={busy} style={{ color: '#c0392b' }}>
                        <Icon name="trash" size={16} />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                {/* your details and phone alerts: side by side on tablets and PCs */}
                <div className="hs-pgrid">
                {/* left: your details with Appearance (theme and text size on this device) under it, same width */}
                <div className="hs-pcol">
                <div className="hs-card hs-pdet">
                  <h3 className="h3">Your details</h3>
                  <div className="hs-pdrow">
                    <Icon name="phone" size={16} />
                    <span>Phone</span>
                    <b>{typePhone(me.phone)}</b>
                  </div>
                  <div className="hs-pdrow">
                    <Icon name="home" size={16} />
                    <span>Hostel</span>
                    <b>{h.name}</b>
                  </div>
                  <div className="hs-pdrow">
                    <Icon name="door" size={16} />
                    <span>Room</span>
                    <b>{where}</b>
                  </div>
                  <div className="hs-pdrow">
                    <Icon name="shield" size={16} />
                    <span>House rules</span>
                    <b>{rulesDay ? 'Accepted on ' + rulesDay : 'Not accepted yet'}</b>
                  </div>
                </div>
                {/* how you sign in: the number (changed in Edit my details), an email and Google */}
                <div className="hs-card hs-signin">
                  <StudentSignIn me={me} onPhone={() => setModal('me')} onDone={(msg) => (reload(), msg && say(msg))} />
                </div>
                {/* where they are signed in */}
                <DevicesCard as="student" className="hs-card" />
                <AppearanceCard className="hs-card" />
                <LegalCard who="student" className="hs-card" />
                </div>
                <DropCard icon="bell" title="Alerts" sub="Notices, fees and complaints" className="hs-card np-hs">
                  <PhoneAlerts as="student" url="/hostels/student" onState={(s) => setPaOn(s === 'on')} />
                  {/* greyed out while alerts are off on this device */}
                  <div className={'np-sw' + (paOn ? '' : ' np-off')} aria-disabled={!paOn}>
                    {ALERTS.map(([k, label, hint]) => (
                      <div className="srow" key={k}>
                        <span style={{ flex: 1 }}>
                          {label}
                          <small>{hint}</small>
                        </span>
                        <button
                          className={'tg' + (al[k] !== false ? ' on' : '')}
                          role="switch"
                          aria-checked={al[k] !== false}
                          aria-label={label}
                          onClick={() => flip(k)}
                          disabled={busy || !paOn}
                        >
                          <i />
                        </button>
                      </div>
                    ))}
                  </div>
                  {prev.length > 0 && (
                    <>
                      <button className="btn sec sm np-test" onClick={test}>
                        <Icon name="bell" size={16} /> Send me a test alert
                      </button>
                    </>
                  )}
                </DropCard>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* tabs: bottom bar on phone; side menu with you, Appearance and Sign out on tablet and PC */}
        {drawer && size === 'tablet' && <div className="hs-rscrim" onClick={() => setDrawer(false)} />}
        <nav className="hs-stabs" aria-label="Student menu">
          {TABS.map(([k, label, ic]) => (
            <button key={k} className={'hs-stab' + (tab === k ? ' on' : '')} onClick={() => go(k)} title={label}>
              <Icon name={ic} />
              <span>{label}</span>
              {k === 'notices' && unread > 0 && <em>{unread}</em>}
            </button>
          ))}
          <div className="hs-snfoot">
            <button
              className={'hs-navme' + (tab === 'profile' ? ' on' : '')}
              onClick={() => go('profile')}
              title={me.name + ' · My profile'}
              aria-label={'My profile, ' + me.name}
            >
              {ava()}
              <span className="hs-navme-t">
                <b>{shortName(me.name)}</b>
                <small>Student · {h.name}</small>
              </span>
            </button>
            <i className="nav-sep" aria-hidden="true" />
            <button className="hs-navout" onClick={() => setModal('out')}>
              <Icon name="logout" />
              <span>Sign out</span>
            </button>
          </div>
        </nav>
      </div>

      {/* help button (drag it anywhere): Live chat with the AGENTX team, Rate AGENTX and email, like the manager's */}
      <button className="ll-fab hs-fab" {...fab} onClick={() => (agxSound('msg'), setModal('help'))} aria-label="Help" title="Help">
        <Icon name="chatPen" size={22} />
      </button>

      {modal === 'me' && <EditMe h={{ me, role: 'student', name: h.name }} run={run} say={say} onClose={() => setModal('')} />}
      {modal === 'help' && <HostelHelpSheet as="student" ratePath="/student/feedback" onClose={() => (agxSound('exit'), setModal(''))} corner="up" />}
      {modal === 'pay' && <HsPaySheet h={h} me={me} amount={nextPay} waiting={waiting} onClose={() => setModal('')} onDone={reload} />}
      {modal === 'out' && <SignOutAsk as="student" onCancel={() => setModal('')} onOk={out} />}
      {/* a test alert, like it arrives on the phone; tap it to open its tab */}
      {push && (
        <div className="acc-push" role="status" onClick={() => (setPush(null), go(push.tab))}>
          <span className="np-app">A</span>
          <span className="grow">
            <small>AGENTX · {h.name} · now</small>
            <b>{push.t}</b>
            <span>{push.b}</span>
          </span>
        </div>
      )}
    </div>
  );
}
