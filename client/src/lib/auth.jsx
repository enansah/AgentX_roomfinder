import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, endAll } from './api.js';
import { clearSide } from './hostels.js';

const AuthContext = createContext(null);

// Holds the signed-in user for the whole app. Asks the server once on load.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  // sign out on this device, or with all on every device; the phone also forgets Homes or Hostels, so the front page asks again
  const signOut = async (all = false) => {
    if (all) await endAll('/auth/logout-all');
    else await api('/auth/logout', { method: 'POST' }).catch(() => {});
    clearSide();
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, setUser, loading, signOut }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

// Wrap a page with this to keep it for signed-in users (of one role, if given)
export function RequireUser({ role, children }) {
  const { user, loading } = useAuth();
  const here = useLocation();
  if (loading) return null;
  if (!user) return <Navigate to={'/sign-in?next=' + encodeURIComponent(here.pathname)} replace />;
  if (!hasRole(user, role)) return <Navigate to="/" replace />;
  // signed in on the Hostels side only: enter the code sent to this number first
  if (!hasSide(user, 'homes')) return <Navigate to="/sign-in" state={{ phone: user.phone || user.email, next: here.pathname }} replace />;
  return children;
}

// has this device entered the code for this side ('homes' or 'hostels')? One account works on both sides,
// but crossing to the other side asks for a code once
export const hasSide = (user, side) => !!user && (!user.sides || user.sides.includes(side));

// does this account have a Homes side at all (landlord, tenant or both)?
export const hasHomes = (user) => ['landlord', 'tenant', 'both'].includes(user?.role);

// does this account have the landlord or tenant side? ('both' has the two)
export const hasRole = (user, role) => !role || user?.role === role || user?.role === 'both';

// Where each kind of account lands after signing in
export const homeFor = (user) => (hasRole(user, 'landlord') ? '/landlord' : user?.role === 'tenant' ? '/rent' : user?.role === 'hostel' ? '/hostel' : '/');

// this phone remembers the last tenant who joined or signed in, for "Log in here" on the front page
const LAST = 'agx-last';
export const rememberTenant = (user) => {
  try {
    if (hasRole(user, 'tenant')) localStorage.setItem(LAST, JSON.stringify({ first: user.name.split(' ')[0] }));
  } catch {}
};
export const lastTenant = () => {
  try {
    return JSON.parse(localStorage.getItem(LAST) || 'null');
  } catch {
    return null;
  }
};
