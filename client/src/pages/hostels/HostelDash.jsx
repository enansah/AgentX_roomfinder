import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import AlertsAsk from '../../components/AlertsAsk.jsx';
import NewDevice from '../../components/NewDevice.jsx';
import ClearX from '../../components/ClearX.jsx';
import SignOutAsk from '../../components/SignOutAsk.jsx';
import { api, endAll } from '../../lib/api.js';
import { shortName } from '../../lib/names.js';
import { useAuth, hasSide } from '../../lib/auth.jsx';
import { toHomes as switchHomes } from '../../lib/sides.js';
import { useToast } from '../../lib/toast.jsx';
import { money } from '../../lib/rooms.js';
import { curHostel, hsFloorName, hsInBed, hsInitials, hsLook, hsOwed, rememberManager, setCurHostel, sizeName } from '../../lib/hostels.js';
import { AddStudent, BedRequest, StudentCard, StudentsTab } from './HsStudents.jsx';
import { PageTab } from './HsPage.jsx';
import { NoticeCard, NoticesTab } from './HsNotices.jsx';
import { FeesTab, feeTotals } from './HsFees.jsx';
import { IssuesTab } from './HsIssues.jsx';
import { RulesTab } from './HsRules.jsx';
import { PhotosTab } from './HsPhotos.jsx';
import { StaffTab } from './HsStaff.jsx';
import { RecordCard, SemesterTab } from './HsSemester.jsx';
import { EditMe, MeAva, MeTab } from './HsProfile.jsx';
import { HsBuySheet, PlanTab, leftText } from './HsPlan.jsx';
import { SemesterSheet } from './SemesterFields.jsx';
import AutoPayCard from '../../components/AutoPayCard.jsx';
import { cardBack, CardResult } from '../../components/RenewCard.jsx';
import { HostelHelpSheet } from '../help/HelpSheets.jsx';
import { useFabDrag } from '../../lib/fabDrag.js';
import { AboutMeReviews } from '../../components/Reviews.jsx';
import '../../layouts/landlord.css';
import './hostels.css';
import PhoneField from '../../components/PhoneField.jsx';
import { BAD_OWNER, ownerOk, showPhone } from '../../lib/phone.js';
import { useBack, useBackTab } from '../../lib/back.js';
import { useIconPop } from '../../lib/iconPop.js';
import { agxSound, enterSound } from '../../lib/sound.js';
import { useNoIndex } from '../../lib/site.js';
import { HsChatList, useHsUnread } from './HsMessages.jsx';

// the 12 hostel tools; the first four sit in the phone's bottom bar, the rest under More
const NAV = [
  ['home', 'Overview', 'home', 'Overview'],
  ['rooms', 'Rooms and beds', 'door', 'Blocks, rooms and beds'],
  ['students', 'Students', 'users', 'Everyone in the hostel'],
  ['notices', 'Notices', 'bell', 'Messages to students'],
  ['fees', 'Fees', 'cash', 'Who owes, payments, records by year'],
  ['rules', 'House rules', 'shield', 'What students accept'],
  ['issues', 'Complaints', 'flag', 'Complaints from students'],
  ['semester', 'Semester', 'calendar', 'Coming back, end the semester'],
  ['staff', 'Staff and visitors', 'user', 'Porters and visitors'],
  ['photos', 'Photos', 'camera', 'Hostel and room pictures'],
  ['page', 'Page and QR', 'globe', 'Your hostel link and QR code'],
  ['plan', 'Plan', 'tag', 'Your AGENTX plan'],
];
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0) + '%';
// the tools built so far; the rest say they come in the next part
const BUILT = ['home', 'rooms', 'students', 'notices', 'fees', 'rules', 'issues', 'semester', 'staff', 'photos', 'page', 'plan', 'more', 'me'];
const RAIL = 'agx-hsrail-pc';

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

// Hostel dashboard: header, the 12 tools, Overview, Rooms and beds, Students, Notices, Fees, House rules and Photos
export default function HostelDash() {
  const { user, loading } = useAuth();
  if (loading) return null;
  // signed out: the manager sign-in
  if (!user) return <Navigate to="/hostels/sign-in" replace />;
  // signed in on the Homes side only: enter the code sent to this number first
  if (!hasSide(user, 'hostels')) return <Navigate to="/hostels/sign-in" state={{ phone: user.phone || user.email }} replace />;
  return <Dash />;
}

function Dash() {
  const { user, setUser, signOut } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  const size = useSize();
  const [mine, setMine] = useState(null);
  const [approve, setApprove] = useState([]); // hostels staff listed for this number, waiting for this owner
  const [h, setH] = useState(null);
  const [card, setCard] = useState(cardBack); // back from Paystack's card page
  const [cardAsk, setCardAsk] = useState(0);
  const [firstTab] = useState(card ? 'plan' : 'home'); // kept, so closing the answer stays on Plan
  const [tab, setTab] = useBackTab(firstTab);
  useEffect(() => {
    if (tab !== 'plan') setCardAsk(0); // coming back to Plan later doesn't open the card pop-up again
  }, [tab]); // phone Back goes to the tab before
  const popRef = useIconPop(tab, tab === 'home');
  const [modal, setModal] = useState(''); // 'switch', 'out', 'me' or a room id to rename
  // a "New review" alert opens the reviews
  useEffect(() => {
    if (card) nav('/hostel', { replace: true });
    if (new URLSearchParams(window.location.search).get('reviews')) setModal('reviews');
    if (new URLSearchParams(window.location.search).get('devices')) setTab('me'); // a "New sign-in" alert opens My profile
  }, []);
  const fab = useFabDrag('hs');
  useEffect(enterSound, []); // the manager's dashboard opened: the entry sound
  useNoIndex(); // search engines leave the manager's dashboard out
  const [sfOpen, setSfOpen] = useState(''); // which list Staff and visitors opens with
  const [rec, setRec] = useState(null); // the saved semester open from Records by year
  const [stu, setStu] = useState(null); // { add: true, bed } or { sid } while a student pop-up is open
  const [block, setBlock] = useState('');
  const [rq, setRq] = useState('');
  const [rename, setRename] = useState({ value: '', err: '', busy: false });
  const [railOpen, setRailOpen] = useState(() => localStorage.getItem(RAIL) !== '0');
  const [drawer, setDrawer] = useState(false);
  useBack(() => setDrawer(false), drawer);
  const [buy, setBuy] = useState(''); // the plan pay sheet: 'sms', 'bill' or 'pro'

  // the hostels this account runs, then the one this phone last opened
  useEffect(() => {
    api('/hostels/mine')
      .then((d) => (setApprove(d.approve || []), setMine(d.hostels)))
      .catch(() => setMine([]));
  }, []);
  const id = mine && (mine.find((x) => String(x.id) === curHostel()) || mine[0])?.id;
  // students' chats (no account): a dot on the chat button for messages nobody here has read
  const hsUnread = useHsUnread(id, !!h?.can?.chat);
  useEffect(() => {
    if (!id) return;
    setH(null);
    api('/hostels/' + id)
      .then((d) => {
        setH(d.hostel);
        setBlock(d.hostel.rooms[0]?.block || 'A');
      })
      .catch((e) => say(e.message));
  }, [id, say]);

  // phone Back closes the hostel switcher or the rename box (the other pop-ups close themselves)
  useBack(() => setModal(''), !!modal && !['out', 'me', 'help'].includes(modal));

  // no hostel yet, but one is waiting for this owner: straight to its approve page
  // the owner's approval SMS: sent at most once every 12 hours; the button says when it can go again
  const OWNER_WAIT = 12 * 3600 * 1000;
  const [sentAt, setSentAt] = useState(null); // when the owner's SMS last went, after a send from here
  const lastSent = sentAt || h?.pending?.sent_at;
  const againAt = lastSent ? new Date(new Date(lastSent).getTime() + OWNER_WAIT) : null;
  const [, tickOwner] = useState(0);
  const smsWait = !!againAt && againAt > new Date();
  useEffect(() => {
    if (!smsWait) return;
    const t = setTimeout(() => tickOwner((n) => n + 1), Math.min(againAt - new Date() + 500, 60 * 60 * 1000));
    return () => clearTimeout(t);
  }, [smsWait, againAt?.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  // the owner's number was typed wrong: { phone, err, busy } while that pop-up is open
  const [own, setOwn] = useState(null); // { phone, err, busy } while the pop-up is open
  if (mine && !mine.length) return <Navigate to={approve.length ? '/hostels/approve/' + approve[0].token : '/hostels'} replace />;
  if (!h) return <div className="hs-root" />;

  const go = (k) => {
    setTab(k);
    setSfOpen('');
    setDrawer(false);
    document.querySelector('.hs-main')?.scrollTo(0, 0);
  };
  const open = (x) => {
    setModal('');
    if (x.id === h.id) return;
    setCurHostel(x.id);
    setTab('home');
    setMine([...mine]);
  };
  // leave first, so the page doesn't bounce to sign-in while signing out
  const out = async (all) => {
    if (all) await endAll('/auth/logout-all'); // first, so a failure still shows in the pop-up
    rememberManager(true);
    nav('/hostels', { replace: true });
    await signOut();
  };
  // Switch to Homes: the same number's landlord or tenant account asks for its code first
  const toHomes = () => switchHomes(user, nav);
  // every change goes through here: call the server, then show the hostel it sends back (and keep your own details in step)
  const run = async (path, method = 'GET', body) => {
    const d = await api('/hostels/' + h.id + path, { method, body });
    if (d.hostel) {
      setH(d.hostel);
      const m = d.hostel.me;
      if (m && (m.name !== user.name || m.phone !== user.phone || m.photo_url !== user.photo_url))
        setUser({
          ...user,
          name: m.name,
          phone: m.phone,
          photo_url: m.photo_url,
        });
    }
    return d;
  };
  const can = h.can;
  // listed by staff and waiting for the owner: send the owner's SMS link again (once every 12 hours)

  const resendOwner = () =>
    run('/owner-sms', 'POST')
      .then((d) => {
        setSentAt(d.sent_at || new Date().toISOString());
        say('Link sent again to ' + showPhone(h.pending.phone) + '.');
      })
      .catch((e) => say(e.message));
  // the owner's number or email was typed wrong: change it (the old link stops working; the new one gets a link)
  const saveOwner = async () => {
    if (!ownerOk(own.phone)) return setOwn({ ...own, err: BAD_OWNER });
    setOwn({ ...own, busy: true, err: '' });
    try {
      await run('/owner-phone', 'PUT', { phone: own.phone.replace(/\s/g, '') });
      setSentAt(new Date().toISOString());
      say('Changed. The link went to ' + own.phone.trim() + '.');
      setOwn(null);
    } catch (e) {
      setOwn({ ...own, busy: false, err: e.message });
    }
  };
  const blocked = (what) => say('Your manager has turned off ' + what + ' for you');
  const addStudent = (bed) =>
    h.plan_info.paused
      ? say('Pay your plan to add students. You can pay on the Plan page.')
      : can.add
        ? setStu({ add: true, bed })
        : blocked('adding students');
  const openStudent = (sid) => setStu({ sid });

  // rail: PC folds it (remembered), tablet slides it open over the page
  const toggleRail = () => {
    if (size === 'pc') {
      localStorage.setItem(RAIL, railOpen ? '0' : '1');
      setRailOpen(!railOpen);
    } else setDrawer(!drawer);
  };
  const railCls = size === 'pc' ? (railOpen ? '' : ' hs-rshut') : size === 'tablet' ? (drawer ? ' hs-rdraw' : ' hs-rshut') : '';

  const isMgr = h.role === 'manager';
  const role = isMgr ? 'Manager' : 'Porter';
  // the tools this person sees: porters get no House rules or Plan, Fees only when they record payments
  const tools = NAV.filter(([k]) => (k === 'fees' ? can.fees : k === 'rules' || k === 'plan' ? isMgr : true)).map((n) =>
    isMgr ? n : n[0] === 'staff' ? ['staff', 'Visitors', n[2], 'Visitors at the gate'] : n[0] === 'page' ? ['page', 'Hostel QR', n[2], n[3]] : n,
  );
  const beds = h.rooms.reduce((a, r) => a + r.beds, 0);
  const fees = feeTotals(h);
  const inRoom = (r) => h.students.filter((s) => String(s.room_id) === String(r.id)).length;
  const logo = (cls = '') =>
    h.logo_url ? <img className={'hs-logo ' + cls} src={h.logo_url} alt="" /> : <span className={'hs-logo ' + cls}>{hsInitials(h.name)}</span>;
  const ava = <MeAva me={h.me} />;
  const tool = tools.find((n) => n[0] === tab) || NAV.find((n) => n[0] === tab);

  // rooms and beds: one block at a time, or search every block
  const blocks = [...new Set(h.rooms.map((r) => r.block))];
  const q = rq.trim().toLowerCase().replace(/[\s-]/g, '');
  const rooms = h.rooms.filter((r) =>
    q
      ? r.name.toLowerCase().replace(/[\s-]/g, '').includes(q) ||
        h.students.some((s) => String(s.room_id) === String(r.id) && s.name.toLowerCase().replace(/[\s-]/g, '').includes(q))
      : r.block === block,
  );
  const floors = [...new Set(h.rooms.filter((r) => r.block === block).map((r) => r.floor))];
  const editing = h.rooms.find((r) => String(r.id) === modal);
  const editingN = editing ? inRoom(editing) : 0;

  const saveName = async () => {
    const name = rename.value.trim().replace(/\s+/g, ' ');
    if (!name) return setRename({ ...rename, err: 'Type the new room name' });
    if (name === editing.name) return setModal('');
    setRename({ ...rename, busy: true, err: '' });
    try {
      const d = await api('/hostels/' + h.id + '/rooms/' + editing.id, {
        method: 'PATCH',
        body: { name },
      });
      setH({
        ...h,
        rooms: h.rooms.map((r) => (r.id === editing.id ? { ...r, name: d.room.name } : r)),
      });
      say('Room ' + editing.name + ' is now called ' + d.room.name + '.');
      setModal('');
    } catch (e) {
      setRename({ ...rename, busy: false, err: e.message });
    }
  };

  // badges: open complaints, bed requests, bank payments to confirm
  const badgeOf = (k) =>
    k === 'issues' ? h.issues.filter((i) => i.status !== 'fixed').length : k === 'students' ? h.requests.length : k === 'fees' ? h.claims.length : 0;
  const badge = (k) => (badgeOf(k) ? <em>{badgeOf(k)}</em> : null);
  const moreBadge = tools.slice(4).reduce((a, n) => a + badgeOf(n[0]), 0);
  const navBtn = ([k, label, ic]) => (
    <button key={k} className={'hs-nav' + (tab === k ? ' on' : '')} onClick={() => go(k)} title={label}>
      <Icon name={ic} />
      <span>{label}</span>
      {badge(k)}
    </button>
  );

  return (
    <div className={'hs-root' + railCls} style={hsLook(h)}>
      {/* alerts on by default: turns them on, or asks once */}
      <AlertsAsk as="user" />
      <NewDevice as="user" />
      <div className="hs-mgr">
        {/* header: menu button, logo, hostel name and semester, you, sign out */}
        <div className="hs-head">
          <button className="hs-rbtn" onClick={toggleRail} aria-label={size === 'pc' && railOpen ? 'Fold the menu' : 'Open the menu'}>
            <Icon name="menu" />
          </button>
          {logo()}
          <button className="hs-head-t hs-hsw" onClick={() => setModal('switch')} aria-label="Your hostels">
            <b>
              <span className="hs-ell">{h.name}</span>
              <Icon name="next" size={16} />
            </b>
            <small>
              {h.semester} · {role}
            </small>
          </button>
          <button
            className={'hs-ucard' + (tab === 'me' ? ' on' : '')}
            onClick={() => go('me')}
            title={h.me.name + ' · Your profile'}
            aria-label={'Open your profile, ' + h.me.name}
          >
            <span className="hs-ucard-t">
              <b>{shortName(h.me.name)}</b>
              <small>{role}</small>
            </span>
            {ava}
          </button>
          <button className="hs-out" onClick={() => setModal('out')} aria-label="Sign out">
            <Icon name="logout" />
          </button>
        </div>

        {/* side menu (tablet and PC) */}
        {drawer && size === 'tablet' && <div className="hs-rscrim" onClick={() => setDrawer(false)} />}
        <nav className="hs-navs">
          {tools.map(navBtn)}
          <div className="hs-navfoot">
            <button
              className={'hs-navme' + (tab === 'me' ? ' on' : '')}
              onClick={() => go('me')}
              title={h.me.name + ' · Your profile'}
              aria-label={'Open your profile, ' + h.me.name}
            >
              {ava}
              <span className="hs-navme-t">
                <b>{shortName(h.me.name)}</b>
                <small>
                  {role} · {h.name}
                </small>
              </span>
            </button>
            <i className="nav-sep" aria-hidden="true" />
            <button className="hs-navout" onClick={() => setModal('out')}>
              <Icon name="logout" />
              <span>Sign out</span>
            </button>
          </div>
        </nav>

        <div className={'hs-main' + (tab === 'students' || tab === 'staff' ? ' hs-fixed' : '')} ref={popRef}>
          <div className={'hs-in' + (tab === 'home' || tab === 'semester' ? ' pin-page' : '')}>
            {/* waiting for the owner to approve this hostel */}
            {h.pending && (
              <div className="hs-pend">
                <Icon name="shield" size={16} />
                <span className="hs-grow">
                  <b>Waiting for {h.pending.owner} to approve</b>
                  <small>
                    {h.pending.hidden
                      ? 'Hidden from students until the owner approves. They got a link; send it again if they lost it.'
                      : 'They got a link. Students can see the hostel but can\'t request a bed until it is approved. After a week it is hidden until then.'}
                  </small>
                </span>
                <span className="hs-pend-b">
                  <button className="btn sec sm" onClick={resendOwner} disabled={smsWait}>
                    {smsWait ? 'Link sent' : 'Send the link again'}
                  </button>
                  <button className="hs-pend-x" onClick={() => setOwn({ phone: '', err: '' })}>
                    Wrong number or email? <b>Change it</b>
                  </button>
                </span>
              </div>
            )}
            {/* staff listed another hostel for this owner */}
            {approve.map((a) => (
              <div key={a.token} className="hs-pend">
                <Icon name="shield" size={16} />
                <span className="hs-grow">
                  <b>{a.name} is waiting for you to approve</b>
                  <small>Your staff listed it for you. Check the details and fees, then approve it so students can request beds.</small>
                </span>
                <span className="hs-pend-b">
                  <Link className="btn sm hs-btn" to={'/hostels/approve/' + a.token}>
                    Review and approve
                  </Link>
                </span>
              </div>
            ))}
            {/* More (phone): the other tools, your hostels and sign out */}
            {tab === 'more' && (
              <>
                <h2 className="hs-h2 hs-h2i hs-h2d">
                  <span className="hs-h2-ic">
                    <Icon name="list" />
                  </span>
                  More
                </h2>
                <button className="hs-mcard" onClick={() => setModal('switch')}>
                  {logo('lg')}
                  <span className="hs-grow">
                    <b>{h.name}</b>
                    <small>
                      {h.campus} · {role}
                    </small>
                    <small className="hs-mcard-s">Switch or add a hostel</small>
                  </span>
                  <Icon name="next" />
                </button>
                <small className="hs-mgh">Hostel tools</small>
                <div className="hs-mlist">
                  {tools.slice(4).map(([k, label, ic, desc]) => (
                    <button key={k} className="hs-mrow" onClick={() => go(k)}>
                      <span className="hs-more-ic">
                        <Icon name={ic} />
                      </span>
                      <span className="hs-grow">
                        <b>{label}</b>
                        <small>{desc}</small>
                      </span>
                      {badge(k)}
                      <Icon name="next" />
                    </button>
                  ))}
                </div>
                <small className="hs-mgh">Account</small>
                <div className="hs-mlist">
                  <button className="hs-mrow" onClick={() => setModal('switch')}>
                    <span className="hs-more-ic">
                      <Icon name="users" />
                    </span>
                    <span className="hs-grow">
                      <b>Your hostels</b>
                      <small>Open another hostel or add one</small>
                    </span>
                    <Icon name="next" />
                  </button>
                  <button className="hs-mrow" onClick={toHomes}>
                    <span className="hs-more-ic">
                      <Icon name="home" />
                    </span>
                    <span className="hs-grow">
                      <b>Switch to Homes</b>
                      <small>Rooms and houses to rent</small>
                    </span>
                    <Icon name="next" />
                  </button>
                  <button className="hs-mrow out" onClick={() => setModal('out')}>
                    <span className="hs-more-ic">
                      <Icon name="logout" />
                    </span>
                    <span className="hs-grow">
                      <b>Sign out</b>
                      <small>Leave this hostel on this phone</small>
                    </span>
                  </button>
                </div>
              </>
            )}

            {/* Overview: beds, students and fees, then bed requests and notices */}
            {tab === 'home' && (
              <>
                <h2 className="hs-h2 hs-h2i hs-h2d">
                  <span className="hs-h2-ic">
                    <Icon name="home" />
                  </span>
                  Overview
                </h2>
                {/* the plan: unpaid (paid tools paused), or a bill coming soon */}
                {isMgr && h.plan_info.paused && (
                  <div className="hs-card hs-billcard">
                    <span className="hs-grow">
                      <b>Pay your plan to turn these back on</b>
                      <small>Sending SMS, fees in the app and adding students are paused until {money(h.plan_info.bill)} is paid.</small>
                    </span>
                    <button className="btn hs-btn" onClick={() => setBuy('bill')}>
                      <Icon name="cash" size={16} /> Pay {money(h.plan_info.bill)}
                    </button>
                  </div>
                )}
                {isMgr && !h.plan_info.paused && h.plan_info.remind && (
                  <div className="hs-card hs-billcard soon">
                    <span className="hs-grow">
                      <b>{h.trial ? 'Your free semester ends soon' : 'Your next bill is coming'}</b>
                      <small>{h.plan_info.remind}</small>
                    </span>
                    <button className="btn sec" onClick={() => go('plan')}>
                      See plan
                    </button>
                  </div>
                )}
                {/* set up automatic payment: optional, in the free semester */}
                {h.ask_card && (
                  <AutoPayCard
                    text="Set up automatic payment and your card pays for your plan each semester."
                    btn="hs-btn"
                    onSetUp={() => (go('plan'), setCardAsk(1))}
                    onLater={() => {
                      setH({ ...h, ask_card: false });
                      run('/plan/card/later', 'POST').catch(() => {});
                    }}
                  />
                )}
                {/* reviews from students: read them, reply once, report one */}
                {isMgr && (
                  <button className="hs-card hs-rvcard" onClick={() => setModal('reviews')}>
                    <span className="rv-ask-ic" aria-hidden="true">
                      <Icon name="star" size={18} />
                    </span>
                    <span className="hs-grow">
                      <b>Reviews from students</b>
                      <small>See what students say on your page and reply</small>
                    </span>
                    <Icon name="next" />
                  </button>
                )}
                {!isMgr && h.plan_info.paused && (
                  <div className="hs-card hs-billcard">
                    <span className="hs-grow">
                      <b>Some tools are paused</b>
                      <small>SMS, fees in the app and adding students are off until your manager pays the plan.</small>
                    </span>
                  </div>
                )}
                <div className="hs-kpis">
                  {[
                    ['Beds filled', 'door', h.students.length + ' / ' + beds, plural(h.rooms.length, 'room'), pct(h.students.length, beds), () => go('rooms')],
                    // porters only see the money collected when the manager allows it
                    can.totals && [
                      'Fees collected',
                      'cash',
                      money(fees.collected),
                      'of ' + money(fees.expected),
                      pct(fees.collected, fees.expected),
                      () => can.fees && go('fees'),
                    ],
                    [
                      'Students owing',
                      'users',
                      String(fees.owing.length),
                      money(fees.owed) + ' in all',
                      pct(fees.owing.length, h.students.length),
                      () => can.fees && go('fees'),
                    ],
                  ]
                    .filter(Boolean)
                    .map(([k, ic, v, sub, bar, fn]) => (
                      <button key={k} className="hs-kpi" onClick={fn}>
                        <span className="hs-kpi-ic">
                          <Icon name={ic} size={16} />
                        </span>
                        <small>{k}</small>
                        <b className="hs-cnt">{v}</b>
                        <small>{sub}</small>
                        <span className="hs-bar2">
                          <span style={{ width: bar }} />
                        </span>
                      </button>
                    ))}
                </div>
                <div className="hs-quick">
                  {[
                    ['Send a notice', 'bell', 'notices'],
                    can.add && ['Add a student', 'plus', 'students'],
                    can.fees && ['Record a payment', 'cash', 'fees'],
                    ['Log a visitor', 'user', 'staff'],
                  ]
                    .filter(Boolean)
                    .map(([label, ic, k]) => (
                      <button key={label} onClick={() => (k === 'students' ? addStudent() : k === 'staff' ? (go(k), setSfOpen('visitors')) : go(k))}>
                        <span className="hs-qi">
                          <Icon name={ic} />
                        </span>
                        <span className="hs-ql">{label}</span>
                      </button>
                    ))}
                </div>
                {/* tablet and PC: the boxes and buttons above stay put while requests and notices scroll */}
                <div className="hs-ovlist pin-fill">
                  <h3 className="h3">Bed requests</h3>
                  {h.requests.map((q) => (
                    <BedRequest key={q.id} h={h} q={q} run={run} say={say} />
                  ))}
                  {!h.requests.length && <p className="hs-empty">No bed requests yet. Students ask for a bed from your hostel&apos;s page.</p>}
                  <h3 className="h3">Latest notices</h3>
                  <div className={'hs-ovnotes' + (h.notices.length > 3 ? ' scroll' : '')}>
                    {h.notices.map((n) => (
                      <NoticeCard key={n.id} h={h} n={n} />
                    ))}
                    {!h.notices.length && <p className="hs-empty">No notices yet. Your first one goes to every student.</p>}
                  </div>
                </div>
              </>
            )}

            {/* Rooms and beds: the layout with free beds; rename a room */}
            {tab === 'rooms' && (
              <>
                <div className="hs-h2row">
                  <h2 className="hs-h2 hs-h2i hs-h2d">
                    <span className="hs-h2-ic">
                      <Icon name="door" />
                    </span>
                    Rooms and beds
                  </h2>
                  <label className="hs-rq">
                    <Icon name="search" size={16} />
                    <input value={rq} onChange={(e) => setRq(e.target.value)} placeholder="Search a room or student" aria-label="Search rooms" />
                    <ClearX value={rq} onClear={() => setRq('')} />
                  </label>
                </div>
                {!q && blocks.length > 1 && (
                  <div className="segs">
                    {blocks.map((b) => (
                      <button key={b} className={'seg' + (block === b ? ' on' : '')} onClick={() => setBlock(b)}>
                        Block {b} · {h.rooms.filter((r) => r.block === b).reduce((a, r) => a + inRoom(r), 0)}/
                        {h.rooms.filter((r) => r.block === b).reduce((a, r) => a + r.beds, 0)}
                      </button>
                    ))}
                  </div>
                )}
                <div className="hs-legend">
                  <span className="hs-meta">
                    {q ? plural(rooms.length, 'room') + ' found in all blocks' : plural(floors.length, 'floor') + ' · ' + plural(rooms.length, 'room')}
                  </span>
                  <span className="hs-lg ok">Paid up</span>
                  <span className="hs-lg owe">Owes fees</span>
                  <span className="hs-lg free">Free bed</span>
                </div>
                {q && !rooms.length && <p className="hs-empty">No room or student matches &quot;{rq}&quot;.</p>}
                <div className="hs-rooms">
                  {rooms.map((r) => (
                    <div key={r.id} className="hs-card hs-room">
                      <div className="hs-room-h">
                        <span className="hs-room-n">
                          <b>{r.name}</b>
                          {
                            <button
                              className="ib gh hs-room-ed"
                              onClick={() =>
                                can.rooms
                                  ? (setModal(String(r.id)),
                                    setRename({
                                      value: r.name,
                                      err: '',
                                      busy: false,
                                    }))
                                  : blocked('editing room names')
                              }
                              aria-label={'Edit the name of room ' + r.name}
                              title="Edit room name"
                            >
                              <Icon name="edit" size={16} />
                            </button>
                          }
                        </span>
                        <small>
                          {q && blocks.length > 1 ? 'Block ' + r.block + ' · ' : ''}
                          {hsFloorName(r.floor)} · {inRoom(r)} of {r.beds}
                        </small>
                      </div>
                      <small className="hs-meta">
                        {sizeName(r.beds)} · {money(r.fee)} a bed
                      </small>
                      <div className="hs-beds">
                        {Array.from({ length: r.beds }, (_, i) => {
                          const s = hsInBed(h, r.id, i + 1);
                          return (
                            <button
                              key={i}
                              className={'hs-bed' + (s ? (hsOwed(s) > 0 ? ' owe' : ' ok') : ' free')}
                              onClick={() => (s ? openStudent(s.id) : addStudent({ roomId: r.id, bed: i + 1 }))}
                              aria-label={'Bed ' + (i + 1)}
                            >
                              <i>{s ? hsInitials(s.name) : '+'}</i>
                              <small>{s ? s.name.split(' ')[0] : 'Free'}</small>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {tab === 'students' && <StudentsTab h={h} run={run} say={say} onAdd={addStudent} onOpen={openStudent} />}
            {tab === 'notices' && <NoticesTab h={h} run={run} say={say} onBuy={() => setBuy('sms')} />}
            {tab === 'fees' && <FeesTab h={h} run={run} say={say} onOpen={openStudent} onRecord={setRec} />}
            {tab === 'semester' && <SemesterTab h={h} run={run} say={say} onRecord={setRec} onBill={() => setBuy('bill')} />}
            {tab === 'rules' && <RulesTab h={h} run={run} say={say} />}
            {tab === 'issues' && <IssuesTab h={h} run={run} say={say} />}
            {tab === 'photos' && <PhotosTab h={h} run={run} say={say} />}
            {tab === 'page' && <PageTab h={h} run={run} say={say} onPlan={() => go('plan')} />}
            {tab === 'plan' && <PlanTab h={h} run={run} say={say} onPay={setBuy} ask={cardAsk} />}
            {tab === 'staff' && <StaffTab key={sfOpen} h={h} run={run} say={say} start={sfOpen} />}
            {tab === 'me' && <MeTab h={h} run={run} say={say} onEdit={() => setModal('me')} />}

            {/* the other tools come in the next part */}
            {!BUILT.includes(tab) && (
              <>
                <h2 className="hs-h2 hs-h2i hs-h2d">
                  <span className="hs-h2-ic">
                    <Icon name={tool[2]} />
                  </span>
                  {tool[1]}
                </h2>
                <div className="hs-card">
                  <p>
                    <b>{tool[3]}.</b> This comes in the next part of AGENTX Hostels.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        {/* phone: bottom bar with the first four tools and More */}
        {size === 'phone' && (
          <nav className="hs-bnav" aria-label="Hostel menu">
            {NAV.slice(0, 4).map(([k, label, ic]) => (
              <button key={k} className={'hs-bn' + (tab === k ? ' on' : '')} onClick={() => go(k)}>
                <Icon name={ic} />
                <span>{k === 'rooms' ? 'Rooms' : label}</span>
                {badge(k)}
              </button>
            ))}
            <button
              className={'hs-bn' + (tab === 'more' || tools.slice(4).some((n) => n[0] === tab) ? ' on' : '')}
              onClick={() => go('more')}
              aria-label="More hostel tools"
            >
              <Icon name="list" />
              <span>More</span>
              {moreBadge > 0 && <em>{moreBadge}</em>}
            </button>
          </nav>
        )}
      </div>

      {/* your hostels: open another, add one, or go to Homes */}
      {modal === 'switch' && (
        <div className="hs-modal-bg" onClick={() => setModal('')}>
          <div className="hs-modal" role="dialog" aria-modal="true" aria-label="Your hostels" onClick={(e) => e.stopPropagation()}>
            <div className="hs-mh">
              <b>Your hostels</b>
              <button className="ib gh" onClick={() => setModal('')} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            <small className="hs-note">
              {mine.length > 1
                ? 'You run ' + mine.length + ' hostels with this number. Tap one to open it.'
                : 'Run more than one hostel? Add the next one here. You sign in to all of them with the same number.'}
            </small>
            <div className="hs-cplist">
              {mine.map((x) => (
                <button key={x.id} className={'hs-cprow' + (x.id === h.id ? ' on' : '')} onClick={() => open(x)} style={hsLook(x)}>
                  {x.logo_url ? <img className="hs-logo" src={x.logo_url} alt="" /> : <span className="hs-logo">{hsInitials(x.name)}</span>}
                  <span className="hs-grow">
                    <b>{x.name}</b>
                    <small>
                      {x.campus} · {x.role === 'manager' ? 'Manager' : 'Porter'}
                    </small>
                  </span>
                  {x.id === h.id && <span className="hs-chip ok">Open</span>}
                </button>
              ))}
            </div>
            {isMgr && (
              <button className="winv" onClick={() => setModal('sem')}>
                <Icon name="calendar" size={16} />
                <span>
                  {h.semester} · <b>Edit semester</b>
                </span>
              </button>
            )}
            <button className="winv" onClick={() => nav('/hostels/list')}>
              <Icon name="plus" size={16} />
              <span>
                Run another hostel? <b>Add it</b>
              </span>
            </button>
            <button className="winv" onClick={toHomes}>
              <Icon name="home" size={16} />
              <span>
                Rooms and houses to rent? <b>Switch to Homes</b>
              </span>
            </button>
          </div>
        </div>
      )}

      {/* the owner's number or email was typed wrong */}
      {own && h.pending && (
        <div className="hs-modal-bg" onClick={() => setOwn(null)}>
          <div className="hs-modal hs-rnpop" role="dialog" aria-modal="true" aria-label="Change the owner's number or email" onClick={(e) => e.stopPropagation()}>
            <div className="hs-mh">
              <b>Change the owner&apos;s number or email</b>
              <button className="ib gh" onClick={() => setOwn(null)} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            <small className="hs-note">
              Now: {showPhone(h.pending.phone)}. The new one gets a fresh link, and the old link stops working.
            </small>
            <PhoneField
              className="hs-f"
              labelClass="lbl"
              label={h.pending.owner + "'s phone number or email"}
              value={own.phone}
              onChange={(phone) => setOwn({ ...own, phone, err: '' })}
              onKeyDown={(e) => e.key === 'Enter' && saveOwner()}
              hint="Is the owner outside Ghana? Use their email."
              email
              autoFocus
            />
            {own.err && <span className="err">{own.err}</span>}
            <div className="hs-so-f">
              <button className="btn ghost grow" onClick={() => setOwn(null)}>
                Cancel
              </button>
              <button className="btn grow hs-btn" onClick={saveOwner} disabled={own.busy}>
                <Icon name="send" /> Save and send
              </button>
            </div>
          </div>
        </div>
      )}

      {/* the manager fixes this semester's year, number or dates */}
      {modal === 'sem' && <SemesterSheet h={h} run={run} say={say} onClose={() => setModal('')} />}

      {/* rename a room */}
      {editing && (
        <div className="hs-modal-bg" onClick={() => setModal('')}>
          <div className="hs-modal hs-rnpop" role="dialog" aria-modal="true" aria-label={'Rename room ' + editing.name} onClick={(e) => e.stopPropagation()}>
            <div className="hs-mh">
              <b>Rename room {editing.name}</b>
              <button className="ib gh" onClick={() => setModal('')} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            <div className="hs-rn-cur">
              <span className="hs-bp-ic">
                <Icon name="door" />
              </span>
              <span className="hs-grow">
                <b>{editing.name}</b>
                <small>
                  {blocks.length > 1 ? 'Block ' + editing.block + ' · ' : ''}
                  {hsFloorName(editing.floor)} · {editingN} of {editing.beds} beds taken
                </small>
              </span>
            </div>
            <div className="hs-f">
              <span className="lbl">New name for {editing.name}</span>
              <input
                className="in hs-rn-in"
                value={rename.value}
                onChange={(e) => setRename({ ...rename, value: e.target.value.toUpperCase() })}
                onKeyDown={(e) => e.key === 'Enter' && saveName()}
                maxLength={12}
                aria-label={'New name for room ' + editing.name}
                placeholder={editing.name}
                autoFocus
              />
            </div>
            <small className="hs-note">
              {editingN
                ? 'The ' + plural(editingN, 'student') + ' in ' + editing.name + ' will see the new name. Their beds and fees stay the same.'
                : 'Nobody is in ' + editing.name + ' yet. Its beds and fee stay the same.'}
            </small>
            {rename.err && <span className="err">{rename.err}</span>}
            <div className="hs-so-f">
              <button className="btn ghost grow" onClick={() => setModal('')}>
                Cancel
              </button>
              <button className="btn grow hs-btn" onClick={saveName} disabled={rename.busy}>
                <Icon name="check" /> Save name
              </button>
            </div>
          </div>
        </div>
      )}

      {/* add a student, or a student's card */}
      {stu?.add && <AddStudent h={h} run={run} say={say} bed0={stu.bed} mover={stu.mover} onClose={() => setStu(null)} />}
      {stu?.sid && (
        <StudentCard
          h={h}
          run={run}
          say={say}
          sid={stu.sid}
          onClose={() => setStu(null)}
          onBed={() =>
            setStu({
              add: true,
              mover: h.students.find((x) => String(x.id) === String(stu.sid)),
            })
          }
        />
      )}
      {/* a saved semester from Records by year */}
      {rec && <RecordCard h={h} run={run} say={say} rid={rec} onClose={() => setRec(null)} />}

      {/* pay AGENTX: more SMS, this semester's plan, or moving up to Pro */}
      {buy && <HsBuySheet h={h} kind={buy} me={h.me} say={say} onClose={() => setBuy('')} onPaid={() => run('').catch(() => {})} />}

      {/* back from Paystack: the card payment's answer */}
      {card && (
        <CardResult
          back={card}
          btn="hs-btn"
          text={(p) =>
            (p.purpose === 'hcard' ? (p.cardSaved ? 'Card saved. ' : '') + money(1) + ' comes off your next bill.' : p.left != null ? leftText(p.left) : 'Plan paid. Everything is back on.') +
            (p.cardSaved ? ' Your card pays each new semester from now on.' : '')
          }
          onPaid={() => run('').catch(() => {})}
          onClose={() => setCard(null)}
          onRetry={() => (setCard(null), setTab('plan'), setCardAsk((n) => n + 1))}
        />
      )}

      {/* Edit my details */}
      {modal === 'me' && <EditMe h={h} run={run} say={say} onClose={() => setModal('')} />}

      {/* help button (drag it anywhere): live chat with the AGENTX team, Rate AGENTX, email (same round button as the rest of the app) */}
      <button
        className="ll-fab hs-fab"
        {...fab}
        onClick={() => (agxSound('msg'), setModal('help'))}
        aria-label={can.chat ? 'Messages and help' : 'Help'}
        title={can.chat ? 'Messages and help' : 'Help'}
      >
        <Icon name="chatPen" size={22} />
        {hsUnread > 0 && <i className="dot" />}
      </button>
      {modal === 'help' && (
        <HostelHelpSheet
          onClose={() => (agxSound('exit'), setModal(''))}
          corner="up"
          title={can.chat ? 'Messages & help' : 'Help'}
          top={can.chat && <HsChatList hid={h.id} onOpen={(c) => (setModal(''), nav('/hostel/messages/' + c.id))} />}
        />
      )}

      {/* ask before signing out */}
      {modal === 'reviews' && <AboutMeReviews only="hostel" onClose={() => setModal('')} />}
      {modal === 'out' && <SignOutAsk as="user" onCancel={() => setModal('')} onOk={out} />}
    </div>
  );
}

const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
