import { useEffect, useState } from 'react';
import { Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import Icon from '../components/Icon.jsx';
import SignOutAsk from '../components/SignOutAsk.jsx';
import Sheet from '../components/Sheet.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useLive } from '../lib/realtime.jsx';
import MessagesSheet from '../components/MessagesSheet.jsx';
import { useFabDrag } from '../lib/fabDrag.js';
import { useIconPop } from '../lib/iconPop.js';
import { agxSound, enterSound } from '../lib/sound.js';

// menu items, in prototype order. "on" says which paths light up each item.
// rail: only on the tablet and PC side menu (the phone bar has five places)
const HOME = { to: '/landlord', label: 'Home', icon: 'home', on: (p) => p === '/landlord' };
const TENANTS = { to: '/landlord/tenants', label: 'Tenants', icon: 'users', on: (p) => p.startsWith('/landlord/tenants') };
const ADD = { to: '', label: 'Add', icon: 'plus', mid: true, on: (p) => p === '/landlord/rooms/new' || p === '/landlord/tenants/new' };
const ROOMS = { to: '/landlord/rooms', label: 'My rooms', icon: 'door', on: (p) => p.startsWith('/landlord/rooms') && p !== '/landlord/rooms/new' };
const EXPLORE = { to: '/rooms', label: 'Explore', icon: 'search', on: (p) => p.startsWith('/rooms') };
const SAVED = { to: '/saved', label: 'Saved', icon: 'heart', on: (p) => p === '/saved' };
const RENT = { to: '/rent', label: 'My rent', icon: 'cash', on: (p) => p === '/rent' };
const HELP = { to: '/help', label: 'Help', icon: 'info', on: (p) => p === '/help' };
const ACCOUNT = (to) => ({ to, label: 'Account', icon: 'user', on: (p) => p === to });
const ITEMS = {
  landlord: [HOME, TENANTS, ADD, ROOMS, ACCOUNT('/landlord/account')],
  tenant: [EXPLORE, SAVED, RENT, HELP, ACCOUNT('/account')],
  both: [HOME, EXPLORE, { ...SAVED, rail: true }, ADD, RENT, { ...TENANTS, rail: true }, { ...ROOMS, rail: true }, ACCOUNT('/landlord/account')],
};
const ROLE_TEXT = { landlord: 'Landlord', tenant: 'Tenant', both: 'Tenant & landlord' };

// remember if the side menu was folded on this device
const readShut = () => {
  try {
    return localStorage.getItem('agx-rail') === 'shut';
  } catch {
    return false;
  }
};

// Frame for every signed-in page (landlord, tenant or both): bottom bar on phones, side menu on tablets and PCs
export default function LandlordLayout() {
  const { user, signOut } = useAuth();
  const nav = useNavigate();
  const path = useLocation().pathname.replace(/\/$/, '');
  // the page under a pop-up (a room, a tenant, Boost): opening or closing the pop-up doesn't replay the page
  const page = path.replace(/^(\/landlord\/rooms)\/(?!new$)[^/]+(\/boost)?$/, '$1').replace(/^(\/rooms|\/landlord\/tenants)\/[^/]+$/, '$1');
  const popRef = useIconPop(page, page === '/landlord' || page === '/rooms' || page === '/landlord/plan'); // every icon bounces on Home (landlord), Explore (tenant) and Your plan
  const [shut, setShut] = useState(readShut);
  const [askOut, setAskOut] = useState(false);
  const [addMenu, setAddMenu] = useState(false);
  const [msgs, setMsgs] = useState(false);
  const fab = useFabDrag('app');
  const { unread } = useLive();
  useEffect(enterSound, []); // signed in: the entry sound
  const openMsgs = () => (agxSound('msg'), setMsgs(true));
  const closeMsgs = () => (agxSound('exit'), setMsgs(false));

  // Add: a tenant (verified landlords) or an empty room
  const addTenant = () => {
    setAddMenu(false);
    nav(user.verified ? '/landlord/tenants/new' : '/landlord/verify', { state: { for: 'addTenant', from: path || '/landlord' } });
  };

  // fold or open the side menu
  const toggleRail = () => {
    setShut(!shut);
    try {
      localStorage.setItem('agx-rail', shut ? 'open' : 'shut');
    } catch {}
  };

  const out = async () => {
    await signOut();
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
  const shortName = user.name.split(' ')[0] + (user.name.split(' ')[1] ? ' ' + user.name.split(' ')[1][0] + '.' : '');

  return (
    <div className={'ll' + (shut ? ' rail-shut' : '')}>
      <nav className="ll-nav" aria-label="Main">
        {/* menu button and logo (side menu only) */}
        <div className="ll-top">
          <button className="ll-railbtn" onClick={toggleRail} aria-label={shut ? 'Open the menu' : 'Fold the menu'}>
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
          <Link to={acct} className="ll-me-card" title="Your account">
            <span className="ll-av">{user.photo_url ? <img src={user.photo_url} alt="" /> : initials}</span>
            <span className="ll-me-t nt">
              <b>{shortName}</b>
              <small>{ROLE_TEXT[role]}</small>
            </span>
          </Link>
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
        <Outlet context={{ askSignOut: () => setAskOut(true) }} />
      </main>

      {/* chat button (drag it anywhere): opens Messages & help, with a dot for unread chats (hidden on the Add and Edit room forms,
          where it would cover the Next button, on a room's own page, on the map and in a chat) */}
      {path !== '/landlord/rooms/new' && !/^\/landlord\/rooms\/\d+(\/edit)?$/.test(path) && !path.startsWith('/rooms') && !path.startsWith('/chats') && (
        <button className="ll-fab" {...fab} onClick={openMsgs} aria-label="Messages and help" title="Messages and help">
          <Icon name="chat" size={22} />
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
      {askOut && <SignOutAsk onCancel={() => setAskOut(false)} onOk={out} />}
    </div>
  );
}
