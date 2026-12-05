import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api } from './api.js';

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

  const signOut = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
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
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return children;
}

// Where each kind of account lands after signing in
export const homeFor = (user) => (user?.role === 'landlord' ? '/landlord' : '/');
