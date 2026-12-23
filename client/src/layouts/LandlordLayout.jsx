import { useEffect, useState } from 'react';
import { Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import Icon from '../components/Icon.jsx';
import AlertsAsk from '../components/AlertsAsk.jsx';
import NewDevice from '../components/NewDevice.jsx';
import SignOutAsk from '../components/SignOutAsk.jsx';
import Sheet from '../components/Sheet.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useLive } from '../lib/realtime.jsx';
import MessagesSheet from '../components/MessagesSheet.jsx';
import { useFabDrag } from '../lib/fabDrag.js';
import { useRailShut } from '../lib/railShut.js';
import { shortName } from '../lib/names.js';
import { useIconPop } from '../lib/iconPop.js';
import { agxSound, enterSound } from '../lib/sound.js';
import { api } from '../lib/api.js';
import { planText } from '../lib/plan.js';

// menu items, in prototype order. "on" says which paths light up each item.
// rail: only on the tablet and PC side menu (the phone bar has five places)
const HOME = { to: '/landlord', label: 'Home', icon: 'home', on: (p) => p === '/landlord' };
const TENANTS = { to: '/landlord/tenants', label: 'Tenants', icon: 'users', on: (p) => p.startsWith('/landlord/tenants') };
const ADD = { to: '', label: 'Add', icon: 'plus', mid: true, on: (p) => p === '/landlord/rooms/new' || p === '/landlord/tenants/new' };
const ROOMS = { to: '/landlord/rooms', label: 'My rooms', icon: 'door', on: (p) => p.startsWith('/landlord/rooms') && p !== '/landlord/rooms/new' };
const EXPLORE = { to: '/rooms', label: 'Explore', icon: 'search', on: (p) => p.startsWith('/rooms') };
const SAVED = { to: '/saved', label: 'Saved', icon: 'heart', on: (p) => p === '/saved' };
const RENT = { to: '/rent', label: 'My rent', icon: 'cash', on: (p) => p === '/rent' };
// Repairs took the Help tab's place; Rent help is in My rent, Account and the chat pop-up
const REPAIRS = { to: '/repairs', label: 'Repairs', icon: 'tool', on: (p) => p === '/repairs' };
// tenants' repair requests, in the side menu on tablets and PCs (Home has a card on phones)
const LL_REPAIRS = { to: '/landlord/repairs', label: 'Tenant repairs', icon: 'tool', on: (p) => p === '/landlord/repairs', rail: true };
const ACCOUNT = (to) => ({ to, label: 'Account', icon: 'user', on: (p) => p === to });
const ITEMS = {
  landlord: [HOME, TENANTS, ADD, ROOMS, LL_REPAIRS, ACCOUNT('/landlord/account')],
  tenant: [EXPLORE, SAVED, RENT, REPAIRS, ACCOUNT('/account')],
  both: [HOME, EXPLORE, { ...SAVED, rail: true }, ADD, RENT, { ...REPAIRS, rail: true }, { ...TENANTS, rail: true }, { ...ROOMS, rail: true }, LL_REPAIRS, ACCOUNT('/landlord/account')],
};
const ROLE_TEXT = { landlord: 'Landlord', tenant: 'Tenant', both: 'Tenant & landlord' };

// Frame for every signed-in page (landlord, tenant or both): bottom bar on phones, side menu on tablets and PCs
export default function LandlordLayout() {
  const { user, signOut } = useAuth();
  const nav = useNavigate();
  const path = useLocation().pathname.replace(/\/$/, '');
  // the page under a pop-up (a room, a tenant, Boost): opening or closing the pop-up doesn't replay the page
  const page = path.replace(/^(\/landlord\/rooms)\/(?!new$)[^/]+(\/boost)?$/, '$1').replace(/^(\/rooms|\/landlord\/tenants|\/chats)\/[^/]+$/, '$1'); // (switching chats on the Chats page too)
  const popRef = useIconPop(page, page === '/landlord' || page === '/rooms' || page === '/landlord/plan'); // every icon bounces on Home (landlord), Explore (tenant) and Your plan
  const [shut, toggleRail, peek, setPeek] = useRailShut('agx-rail'); // the folded side menu is remembered on this device
  const [askOut, setAskOut] = useState(false);
  const [addMenu, setAddMenu] = useState(false);
  const [msgs, setMsgs] = useState(false);
  const fab = useFabDrag('app');
  const { unread } = useLive();
  useEffect(enterSound, []); // signed in: the entry sound
  // the landlord's plan, checked on each landlord page: due or unpaid shows a banner at the top of the page
  const [plan, setPlan] = useState(null);
  const landlordPage = path.startsWith('/landlord') && path !== '/landlord/plan';
  useEffect(() => {
    if (user.role === 'tenant' || !landlordPage) return;
    api('/landlord/plan')
      .then((d) => setPlan(d.plan))
      .catch(() => {});
  }, [path, user.role, landlordPage]);
  const planBan = landlordPage && plan && (plan.state === 'due' || plan.state === 'paused') ? planText(plan) : null;
  const openMsgs = () => (agxSound('msg'), setMsgs(true));
  const closeMsgs = () => (agxSound('exit'), setMsgs(false));

  // Add: a tenant (verified landlords) or an empty room
  const addTenant = () => {
    setAddMenu(false);
    nav(user.verified ? '/landlord/tenants/new' : '/landlord/verify', { state: { for: 'addTenant', from: path || '/landlord' } });
  };

  const out = async (all) => {
    await signOut(all);
    nav('/sign-in', { replace: true });
  };

  const initials = user.name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const role = ITEMS[user.role] ? user.role : 'landlord';
  const acct = role === 'tenant' ? '/account' : '/landlord/account';
  const short = shortName(user.name); // beside the photo: first name, other names as initials

  return (
    <div className={'ll' + (shut ? ' rail-shut' : '') + (peek ? ' rail-peek' : '')}>
      {/* tablets: the menu opened over the page; a tap outside it, or on a place in it, closes it */}
      {peek && <div className="ll-scrim" onClick={() => setPeek(false)} />}
      <nav className="ll-nav" aria-label="Main" onClick={(e) => peek && e.target.closest('.nb') && setPeek(false)}>
        {/* menu button and logo (side menu only) */}
        <div className="ll-top">
          <button className="ll-railbtn" onClick={toggleRail} aria-label={shut || !peek ? 'Open the menu' : 'Fold the menu'} aria-expanded={peek || !shut}>
            <Icon name="menu" size={20} />
          </button>
          <Logo />
        </div>
        <span className="ll-grp">Menu</span>

        {/* menu items */}
        {ITEMS[role].map((it) => {
          const inner = (
            <>
              <span className="pill">
                <Icon name={it.icon} size={20} />
              </span>
              <span className="nt">{it.label}</span>
            </>
          );
          const cls = 'nb' + (it.mid ? ' mid' : '') + (it.rail ? ' rail-only' : '') + (it.on(path) ? ' on' : '');
          // Add opens the chooser instead of a page
          return it.to ? (
            <Link key={it.label} to={it.to} className={cls} aria-current={it.on(path) ? 'page' : undefined} title={it.label}>
              {inner}
            </Link>
          ) : (
            <button key={it.label} className={cls} onClick={() => setAddMenu(true)} title={it.label} aria-haspopup="dialog">
              {inner}
            </button>
          );
        })}

        {/* name card and sign out at the bottom (side menu only) */}
        <div className="ll-me">
          <Link to={acct} className="ll-me-card" title={user.name + ' · Your account'} aria-label={'Your account, ' + user.name}>
            <span className="ll-av">{user.photo_url ? <img src={user.photo_url} alt="" /> : initials}</span>
            <span className="ll-me-t nt">
              <b>{short}</b>
              <small>{ROLE_TEXT[role]}</small>
            </span>
          </Link>
          <i className="nav-sep" aria-hidden="true" />
          <button className="nb ll-out" onClick={() => setAskOut(true)} title="Sign out">
            <span className="pill">
              <Icon name="logout" size={20} />
            </span>
            <span className="nt">Sign out</span>
          </button>
        </div>
      </nav>

      {/* the page itself */}
      <main className="ll-page" ref={popRef}>
        {/* plan due, or unpaid (read only): a warning that the rooms may be removed, with Pay */}
        {planBan && (
          <div className="ll-planban">
            <div className={'lp-ban ' + plan.state} role="status">
              <Icon name="info" />
              <span className="lh-grow">
                <b>{planBan.head}</b>
                <small>{planBan.sub}</small>
              </span>
              <button className="btn sm" onClick={() => nav('/landlord/plan', { state: { pay: 'plan' } })}>
                Pay GH₵49
              </button>
            </div>
          </div>
        )}
        <Outlet context={{ askSignOut: () => setAskOut(true) }} />
        {/* alerts on by default: turns them on, or asks once */}
        <AlertsAsk as="user" />
        <NewDevice as="user" />
      </main>

      {/* chat button (drag it anywhere): opens Messages & help, with a dot for unread chats (hidden on the Add and Edit room forms,
          where it would cover the Next button, on a room's own page, on the map and in a chat) */}
      {path !== '/landlord/rooms/new' && !/^\/landlord\/rooms\/\d+(\/edit)?$/.test(path) && !path.startsWith('/rooms') && !path.startsWith('/chats') && (
        <button className="ll-fab" {...fab} onClick={openMsgs} aria-label="Messages and help" title="Messages and help">
          <Icon name="chatPen" size={22} />
          {unread > 0 && <i className="dot" />}
        </button>
      )}
      {msgs && <MessagesSheet onClose={closeMsgs} helpPath={role === 'tenant' ? '/help' : '/landlord/help'} />}

      {/* What do you want to add? */}
      {addMenu && (
        <Sheet title="What do you want to add?" onClose={() => setAddMenu(false)} className="add-menu">
          <button className="card add-opt" onClick={addTenant}>
            <span className="add-ic">
              <Icon name="user" size={22} />
            </span>
            <span className="add-t">
              Add a tenant
              <small>Track rent for someone already living in your house</small>
            </span>
            <Icon name="next" size={18} />
          </button>
          <button className="card add-opt" onClick={() => (setAddMenu(false), nav('/landlord/rooms/new'))}>
            <span className="add-ic room">
              <Icon name="door" size={22} />
            </span>
            <span className="add-t">
              List an empty room
              <small>Put it on the map so tenants can call you</small>
            </span>
            <Icon name="next" size={18} />
          </button>
        </Sheet>
      )}

      {/* ask before signing out */}
      {askOut && <SignOutAsk as="user" onCancel={() => setAskOut(false)} onOk={out} />}
    </div>
  );
}
