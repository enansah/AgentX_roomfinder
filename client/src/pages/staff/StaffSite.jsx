import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import AlertsAsk from '../../components/AlertsAsk.jsx';
import Logo from '../../components/Logo.jsx';
import SignOutAsk from '../../components/SignOutAsk.jsx';
import { useIconPop } from '../../lib/iconPop.js';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import StaffSignIn from './StaffSignIn.jsx';
import StaffOverview from './StaffOverview.jsx';
import StaffTeam from './StaffTeam.jsx';
import StaffProfile from './StaffProfile.jsx';
import StaffLog from './StaffLog.jsx';
import StaffReports from './StaffReports.jsx';
import StaffRatings from './StaffRatings.jsx';
import StaffIds from './StaffIds.jsx';
import StaffChat from './StaffChat.jsx';
import StaffMoney from './StaffMoney.jsx';
import StaffMarketers from './StaffMarketers.jsx';
import { staffInitials } from './staffUtil.js';
import { shortName } from '../../lib/names.js';
import '../../layouts/landlord.css';
import '../landlord/roomform.css';
import '../auth/auth.css';
import '../help/help.css';
import './staff.css';
import { useBack } from '../../lib/back.js';
import { useRailShut } from '../../lib/railShut.js';
import { enterSound } from '../../lib/sound.js';
import { chatDing, isViewing } from '../../lib/staffAlert.js';
import { onStaffHost, staffPath, mainUrl, useNoIndex } from '../../lib/site.js';

// each page's title and header icon
const VIEWS = {
  home: ['Overview', 'home'],
  reports: ['Reports', 'flag'],
  chat: ['Live chat', 'chat'],
  money: ['Money', 'cash'],
  marketers: ['Marketers', 'speaker'],
  team: ['Team', 'users'],
  ratings: ['Ratings', 'star'],
  ids: ['ID checks', 'shield'], // (Landlord checks in the menu; shorter here so it fits beside Online on phones)
  log: ['Activity log', 'file'],
  profile: ['Your profile', 'user'],
  more: ['More', 'list'],
  'money-menu': ['Money', 'cash'],
};
// manager pages, each behind its area switch (the main manager can turn areas off for the other manager)
const MGR_ONLY = { money: 'money', 'money-menu': 'money', team: 'team' };
// pages whose count boxes stay at the top on tablets and PCs while their columns scroll
const PINNED = ['home', 'team', 'ids', 'marketers'];

// true on tablets and PCs (the menu becomes a side menu); useMedia(PHONE_SIDE): a phone turned sideways
const PHONE_SIDE = '(min-width: 768px) and (max-height: 500px) and (pointer: coarse)';
function useWide(q = '(min-width: 768px)') {
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return wide;
}

// The AGENTX staff site (/staff): sign-in page, or the team's pages inside the staff frame
export default function StaffSite() {
  const [me, setMe] = useState(undefined);
  useNoIndex(); // search engines leave the staff site out
  // on the staff address, a page that isn't a staff page at all (a landlord or hostel page) opens on the main site
  const page = useParams().view;
  const notStaff = onStaffHost && page && !VIEWS[page];
  useEffect(() => {
    if (notStaff) window.location.replace(mainUrl() + window.location.pathname + window.location.search);
  }, [notStaff]);

  // who is signed in to the staff site on this device (an hour with nothing done ends the sign-in on the server:
  // the sign-in page then says why)
  useEffect(() => {
    api('/staff/me')
      .then((d) => setMe(d.me))
      .catch(() => {
        if (Date.now() - (Number(localStorage.getItem(ACT)) || Date.now()) > IDLE_MS) sessionStorage.setItem(IDLE_NOTE, '1');
        localStorage.removeItem(ACT);
        setMe(null);
      });
  }, []);

  // a reset link from the manager always opens "a new password", even on a signed-in device
  const [resetLink, setResetLink] = useState(() => new URLSearchParams(window.location.search).has('reset'));
  // the sign-in shows at once; its button waits while we check who is signed in
  // the PC side menu folded to icons gives the page more room (remembered on this device)
  const [shut, toggleRail, peek, setPeek] = useRailShut('agx-staff-rail'); // peek: the menu opened over the page on tablets
  return (
    <div className={'sx-root' + (shut ? ' rail-shut' : '') + (peek ? ' rail-peek' : '')}>
      {me && !resetLink ? <StaffShell me={me} setMe={setMe} shut={shut} toggleRail={toggleRail} peek={peek} setPeek={setPeek} /> : <StaffSignIn wait={me === undefined} onIn={(m) => (setResetLink(false), setMe(m))} />}
    </div>
  );
}

// Signed-in frame: header with the page title, Online/Away and the name card; bottom bar on phones, side menu on tablets and PCs
// signed out after an hour with nothing done on the staff site (the server ends the sign-in too)
const IDLE_MS = 60 * 60 * 1000;
const ACT = 'agx-staff-act'; // when this device last did something on the staff site
export const IDLE_NOTE = 'agx-staff-idle'; // the sign-in page shows "You were signed out after an hour of no activity"

function StaffShell({ me, setMe, shut, toggleRail, peek, setPeek }) {
  const nav = useNavigate();
  useEffect(enterSound, []); // signed in to the staff site: the entry sound
  // taps, typing and scrolling count as activity; an hour without any signs this device out
  useEffect(() => {
    let last = Date.now();
    let out = false;
    localStorage.setItem(ACT, String(last));
    const idle = () => Date.now() - Math.max(last, Number(localStorage.getItem(ACT)) || 0) >= IDLE_MS; // another tab counts too
    const signOut = async (tellServer) => {
      if (out) return;
      out = true;
      if (tellServer) await api('/staff/sign-out', { method: 'POST' }).catch(() => {});
      localStorage.removeItem(ACT);
      sessionStorage.setItem(IDLE_NOTE, '1');
      setMe(null);
    };
    // a phone back from its lock screen: the hour is checked before the first tap counts, or the page would look
    // signed in while the server has already ended the sign-in (then every save said "Please sign in first")
    const mark = () => {
      if (idle()) return signOut(true);
      const now = Date.now();
      if (now - last > 15000) localStorage.setItem(ACT, String(now)); // (written at most every 15 seconds)
      last = now;
    };
    const back = () => document.visibilityState === 'visible' && idle() && signOut(true);
    // the server refused a staff call: its sign-in has ended, so show the sign-in page
    const refused = (e) => /\/staff\b|[?&]staff=1/.test(e.detail?.path || '') && signOut(false);
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    evs.forEach((e) => window.addEventListener(e, mark, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', back);
    window.addEventListener('agx-401', refused);
    const check = setInterval(() => idle() && signOut(true), 30000);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, mark, { capture: true }));
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('agx-401', refused);
      clearInterval(check);
    };
  }, [setMe]);
  const say = useToast();
  const wide = useWide();
  const sideways = useWide(PHONE_SIDE); // a phone on its side gets the side menu, but Money still opens its page like on a phone
  const isMgr = me.role === 'manager';
  const meId = me.id;
  const can = (area) => isMgr && me.can?.[area] !== false;
  const loc = useLocation();
  const param = useParams().view || 'home';
  // the More and Money pages (lists of pages) are for phones only; on tablets and PCs their pages are in the side menu
  const ok = VIEWS[param] && (!MGR_ONLY[param] || can(MGR_ONLY[param])) && (param !== 'ids' || !!me.can?.ids);
  const view = !ok || (param === 'more' && wide) ? 'home' : param === 'money-menu' && wide && !sideways ? 'money' : param;
  const popRef = useIconPop(view, view === 'home'); // page entry: every icon on Overview, cards slide in on every page
  const [menu, setMenu] = useState('');
  useBack(() => setMenu(''), !!menu); // phone Back closes the menu
  const [askOut, setAskOut] = useState(false);
  const [openReps, setOpenReps] = useState(0);
  const [socket, setSocket] = useState(null);
  const [chatNew, setChatNew] = useState(0);
  const [title, icon] = VIEWS[view];
  // open a page; the phone's pop-up list closes, the side menu's stays open
  const go = useCallback(
    (v) => {
      if (!wide) setMenu('');
      nav(staffPath(v));
    },
    [nav, wide],
  );

  // a page this person can't open goes back to Overview
  useEffect(() => {
    if (param !== view && (VIEWS[param] || !onStaffHost)) nav(staffPath(view), { replace: true }); // (the staff address sends the rest to the main site)
  }, [param, view, nav]);

  // the new reports count on the Reports button (reports nobody has opened yet)
  const countReps = useCallback(() => {
    api('/staff/overview')
      .then((d) => setOpenReps(d.kpis.fresh + (d.kpis.reviews || 0) + (d.kpis.photos || 0)))
      .catch(() => {});
  }, []);
  useEffect(() => {
    countReps();
  }, [view, countReps]);

  // landlord checks waiting, on the Landlord checks button (only for staff who review them)
  const [idsN, setIdsN] = useState(0);
  const mayIds = !!me.can?.ids;
  const countIds = useCallback(() => {
    if (mayIds)
      api('/staff/ids')
        .then((d) => setIdsN(d.waiting.length))
        .catch(() => {});
  }, [mayIds]);
  useEffect(() => {
    countIds();
  }, [view, countIds]);

  // both counts stay up to date without changing page: a check every minute while this tab is in front, and straight
  // away when the tab comes back (the live nudge from the server is set up with the connection below)
  const countAll = useCallback(() => {
    countReps();
    countIds();
  }, [countReps, countIds]);
  useEffect(() => {
    const seen = () => document.visibilityState === 'visible';
    const t = setInterval(() => seen() && countAll(), 60 * 1000);
    const back = () => seen() && countAll();
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', back);
    };
  }, [countAll]);

  // unread chats on the Chat button: chats waiting or with me that have new messages, plus Team chat
  const countChats = useCallback(() => {
    api('/staff/chats')
      .then((d) => setChatNew(d.chats.filter((c) => c.unread).length + (d.team.unread ? 1 : 0)))
      .catch(() => {});
  }, []);

  // live connection while the staff site is open: being connected is what makes this person "online" for chats
  useEffect(() => {
    const s = io('/help', { withCredentials: true, auth: { as: 'staff' } });
    setSocket(s);
    countChats();
    s.on('help:chat', countChats);
    s.on('team:msg', countChats);
    s.on('help:new', () => {
      countChats();
      say('A new chat came to you.');
      chatDing(meId);
    });
    // a message in one of my chats that I'm not looking at: a soft sound
    s.on('help:msg', ({ chatId } = {}) => {
      if (!isViewing(chatId)) chatDing(meId);
    });
    return () => s.disconnect();
  }, [countChats, say, meId]);

  // a new report or landlord check, or one answered by someone on the team: fetch the counts again
  useEffect(() => {
    if (!socket) return;
    socket.on('staff:counts', countAll);
    return () => socket.off('staff:counts', countAll);
  }, [socket, countAll]);

  // Online or Away
  const toggleAway = async () => {
    try {
      const d = await api('/staff/away', { method: 'POST', body: { away: !me.away } });
      setMe({ ...me, away: d.away });
      say(d.away ? 'You are Away. New chats will not come to you.' : 'You are Online. New chats can come to you.');
    } catch (e) {
      say(e.message);
    }
  };

  const signOut = async () => {
    await api('/staff/sign-out', { method: 'POST' }).catch(() => {});
    localStorage.removeItem(ACT);
    setAskOut(false);
    say('Signed out of the staff site.');
    nav(staffPath('home'), { replace: true });
    setMe(null);
  };

  // menu items in prototype order; groups open a small list (on phones it slides up over the bar)
  const it = (v, label, ic, n = 0) => ({ v, label, ic, n });
  const MONEY = {
    v: 'money',
    label: 'Money',
    ic: 'cash',
    kids: [
      ['money', 'All payments', 'list'],
      ['money?side=homes', 'Homes rent', 'home'],
      ['money?side=hostels', 'Hostel fees and plans', 'door'],
    ],
  };
  const more = (kids) => ({ v: 'more', label: 'More', ic: 'list', kids });
  const items = [
    it('home', 'Overview', 'home'),
    it('reports', 'Reports', 'flag', openReps),
    it('chat', 'Chat', 'chat', chatNew),
    ...(isMgr
      ? wide
        ? [
            ...(can('money') ? [MONEY] : []),
            it('marketers', 'Marketers', 'speaker'),
            ...(can('team') ? [it('team', 'Team', 'user')] : []),
            ...(mayIds ? [it('ids', 'Landlord checks', 'shield', idsN)] : []),
            it('ratings', 'Ratings', 'star'),
            it('log', 'Log', 'file'),
          ]
        : [
            ...(can('money') ? [MONEY] : []),
            more([
              ['marketers', 'Marketers', 'speaker'],
              ...(can('team') ? [['team', 'Team', 'user']] : []),
              ...(mayIds ? [['ids', 'Landlord checks', 'shield']] : []),
              ['ratings', 'Ratings', 'star'],
              ['log', 'Activity log', 'file'],
            ]),
          ]
      : wide
        ? [
            it('marketers', 'Marketers', 'speaker'),
            ...(mayIds ? [it('ids', 'Landlord checks', 'shield', idsN)] : []),
            it('ratings', 'Ratings', 'star'),
            it('log', 'Log', 'file'),
          ]
        : [
            it('marketers', 'Marketers', 'speaker'),
            more([
              ...(mayIds ? [['ids', 'Landlord checks', 'shield']] : []),
              ['ratings', 'Ratings', 'star'],
              ['log', 'Activity log', 'file'],
            ]),
          ]),
  ];
  const moreKids = items.find((x) => x.v === 'more')?.kids || [];
  const ini = staffInitials(me.name);
  const short = shortName(me.name); // beside the photo: first name, other names as initials
  const av = <span className="sp-av">{me.photo ? <img className="av-img" src={me.photo} alt="" /> : ini}</span>;
  const roleText = isMgr ? 'Manager' : 'Support team';

  return (
    <div className={'sx-shell' + (view === 'chat' ? ' onchat' : '') + (wide && view === 'chat' ? ' chatsplit' : '')}>
      {/* alerts on by default: turns them on, or asks once */}
      <AlertsAsk as="staff" />
      {/* header: page title, Online/Away, name card and the sign-out icon at the far right (asks first); on Chat only the photo, no name or sign-out */}
      <div className="sx-hero sx-top">
        <span className="sx-tic" key={view}>
          <Icon name={icon} size={18} />
        </span>
        <div className="sx-tt">
          <small>{isMgr ? 'AGENTX MANAGER' : 'AGENTX STAFF'}</small>
          <b>{title}</b>
        </div>
        {/* Online or Away: only managers can set themselves to Away; for Support it just shows (an Away one can come back) */}
        {isMgr || me.away ? (
          <button className="sx-duty" onClick={toggleAway} title={me.away ? 'Set yourself to Online' : 'Set yourself to Away'}>
            <i className={me.away ? '' : 'on'} />
            {me.away ? 'Away' : 'Online'}
          </button>
        ) : (
          <span className="sx-duty ro" title="You are Online">
            <i className="on" />
            Online
          </span>
        )}
        <button className="sp-card" onClick={() => go('profile')} title={me.name + (me.away ? ' · Away' : ' · Online') + ' · Your profile'} aria-label={'Open your profile, ' + me.name + (me.away ? ', Away' : ', Online')}>
          {/* the photo with a small dot: green Online, grey Away */}
          <span className="sp-avw">
            {av}
            <i className={'sp-st' + (me.away ? '' : ' on')} />
          </span>
          <span className="sp-card-t">
            <b>{short}</b>
            <small>{roleText}</small>
          </span>
        </button>
        <button className="sp-out-m" onClick={() => setAskOut(true)} aria-label="Sign out" title="Sign out">
          <Icon name="logout" size={18} />
        </button>
      </div>

      {/* the page */}
      <div className={'sx-scroll' + (view === 'log' || (view === 'money' && wide) ? ' fit' : PINNED.includes(view) ? ' pin-page' : '')} ref={popRef}>
        {view === 'home' && <StaffOverview me={me} go={go} />}
        {view === 'team' && <StaffTeam me={me} />}
        {view === 'profile' && <StaffProfile me={me} setMe={setMe} toggleAway={toggleAway} askOut={() => setAskOut(true)} />}
        {view === 'log' && <StaffLog />}
        {view === 'reports' && <StaffReports onChange={countReps} go={go} />}
        {view === 'chat' && <StaffChat me={me} socket={socket} wide={wide} onChange={countChats} />}
        {view === 'ratings' && <StaffRatings />}
        {view === 'ids' && <StaffIds onChange={setIdsN} />}
        {view === 'money' && <StaffMoney />}
        {view === 'marketers' && <StaffMarketers me={me} />}
        {(view === 'more' || view === 'money-menu') && (
          // phone More and Money pages: the pages that don't fit in the bottom bar, and Money's three lists
          <div className="card sx-more">
            {(view === 'more' ? moreKids : MONEY.kids).map(([k, label, ic]) => (
              <button key={k} onClick={() => go(k)}>
                <span className="sx-mi">
                  <Icon name={ic} size={18} />
                </span>
                {label}
                <Icon name="next" size={16} className="nchev" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* the menu */}
      {menu && !wide && <div className="nscrim" onClick={() => setMenu('')} />}
      {/* tablets: the menu opened over the page; a tap outside it closes it */}
      {peek && <div className="sx-pscrim" onClick={() => setPeek(false)} />}
      <nav
        className="snav"
        aria-label="Staff"
        onClick={(e) => {
          // tablets: picking a page closes the opened menu (a group with its own list, like Money, stays open)
          const t = peek && e.target.closest('.nb, .nsub button, .snav-user, .snav-out');
          if (t && !t.querySelector('.nchev')) setPeek(false);
        }}
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {/* fold button (PC only, as on the user side) and logo */}
        <div className="rail-logo">
          <button className="ll-railbtn" onClick={toggleRail} aria-label={shut || !peek ? 'Open the menu' : 'Fold the menu'} aria-expanded={peek || !shut} title={shut ? 'Open the menu' : 'Fold the menu'}>
            <Icon name="menu" size={20} />
          </button>
          <Logo />
        </div>
        {items.map((x) => {
          // on phones More and Money open their own page (a list like More); in the side menu Money opens its list in place
          const page = x.v === 'more' || (x.v === 'money' && (!wide || sideways));
          const kids = page ? null : x.kids || null;
          const to = x.v === 'money' && page ? 'money-menu' : x.v;
          const on = x.kids ? x.v === view || (view === 'money-menu' && x.v === 'money') || x.kids.some(([k]) => k.split('?')[0] === view) : view === x.v;
          const open = !!kids && menu === x.v;
          return (
            <div key={x.v} className="snav-it">
              <button
                className={'nb' + (on ? ' on' : '') + (kids ? ' grp' : '') + (open ? ' open' : '')}
                onClick={() => (kids ? setMenu(open ? '' : x.v) : go(to))}
                aria-expanded={kids ? open : undefined}
                aria-current={on && !kids ? 'page' : undefined}
                title={x.label}
              >
                <span className="pill">
                  <Icon name={x.ic} size={20} />
                  {x.n > 0 && <span className="snav-n">{x.n}</span>}
                </span>
                <span className="nt">{x.label}</span>
                {kids && <Icon name="next" size={16} className="nchev" />}
              </button>
              {open && (
                <div className="nsub">
                  {kids.map(([k, label, ic]) => (
                    <button key={label} className={k === view + loc.search ? 'on' : ''} onClick={() => go(k)}>
                      <Icon name={ic} size={18} />
                      <span className="nt">{label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        <div className="snav-foot">
          <button
            className={'snav-user' + (view === 'profile' ? ' on' : '')}
            onClick={() => go('profile')}
            title={me.name + ' · Your profile'}
            aria-label={'Open your profile, ' + me.name}
          >
            {av}
            <span className="nt">
              <b>{short}</b>
              <small>{roleText}</small>
            </span>
          </button>
          <i className="nav-sep" aria-hidden="true" />
          <button className="snav-out" onClick={() => setAskOut(true)} title="Sign out">
            <Icon name="logout" size={20} />
            <span className="nt">Sign out</span>
          </button>
        </div>
      </nav>

      {/* ask before signing out */}
      {askOut && <SignOutAsk text="Chats you are handling go back to the queue for the team." onCancel={() => setAskOut(false)} onOk={signOut} />}
    </div>
  );
}
