import { useState } from 'react';
import { Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import Icon from '../components/Icon.jsx';
import Dialog from '../components/Dialog.jsx';
import Sheet from '../components/Sheet.jsx';
import { useAuth } from '../lib/auth.jsx';

// the five landlord menu items, in prototype order (Add sits in the middle)
// "on" says which paths light up each item (a room's own page counts as My rooms, but the Add form doesn't)
const ITEMS = [
  { to: '/landlord', label: 'Home', icon: 'home', on: (p) => p === '/landlord' },
  { to: '/landlord/tenants', label: 'Tenants', icon: 'users', on: (p) => p.startsWith('/landlord/tenants') },
  { to: '', label: 'Add', icon: 'plus', mid: true, on: (p) => p === '/landlord/rooms/new' || p === '/landlord/tenants/new' },
  { to: '/landlord/rooms', label: 'My rooms', icon: 'door', on: (p) => p.startsWith('/landlord/rooms') && p !== '/landlord/rooms/new' },
  { to: '/landlord/account', label: 'Account', icon: 'user', on: (p) => p.startsWith('/landlord/account') },
];

// remember if the side menu was folded on this device
const readShut = () => {
  try {
    return localStorage.getItem('agx-rail') === 'shut';
  } catch {
    return false;
  }
};

// Frame for every landlord page: bottom bar on phones, side menu on tablets and PCs
export default function LandlordLayout() {
  const { user, signOut } = useAuth();
  const nav = useNavigate();
  const path = useLocation().pathname.replace(/\/$/, '');
  const [shut, setShut] = useState(readShut);
  const [askOut, setAskOut] = useState(false);
  const [addMenu, setAddMenu] = useState(false);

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
        {ITEMS.map((it) => {
          const inner = (
            <>
              <span className="pill">
                <Icon name={it.icon} size={20} />
              </span>
              <span className="nt">{it.label}</span>
            </>
          );
          const cls = 'nb' + (it.mid ? ' mid' : '') + (it.on(path) ? ' on' : '');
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
          <Link to="/landlord/account" className="ll-me-card" title="Your account">
            <span className="ll-av">{user.photo_url ? <img src={user.photo_url} alt="" /> : initials}</span>
            <span className="ll-me-t nt">
              <b>{shortName}</b>
              <small>Landlord</small>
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
      <main className="ll-page">
        <Outlet context={{ askSignOut: () => setAskOut(true) }} />
      </main>

      {/* help chat button (hidden on the Add and Edit room forms, where it would cover the Next button, and on a room's own page) */}
      {path !== '/landlord/rooms/new' && !/^\/landlord\/rooms\/\d+(\/edit)?$/.test(path) && (
        <Link to="/landlord/help" className="ll-fab" aria-label="Chat with AGENTX">
          <Icon name="chat" size={22} />
        </Link>
      )}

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
      {askOut && (
        <Dialog title="Sign out of AGENTX?" cancelLabel="Stay signed in" okLabel="Sign out" onCancel={() => setAskOut(false)} onOk={out} danger>
          You will need your phone number and a code to sign back in.
        </Dialog>
      )}
    </div>
  );
}
