import { api } from './api.js';
import { hasHomes, hasSide } from './auth.jsx';
import { setSide } from './hostels.js';

// Switching between Homes and Hostels. One account works on both sides, but crossing to the other side
// asks for the code sent to the number once (until signing out).

// to Hostels: someone who runs a hostel goes to the manager sign-in at the code step; anyone else sees the Hostels cover
export async function toHostels(user, nav) {
  setSide('hostels');
  if (user && !hasSide(user, 'hostels')) {
    const d = await api('/hostels/mine').catch(() => ({ hostels: [] }));
    if (d.hostels.length) return nav('/hostels/sign-in', { replace: true, state: { phone: user.phone || user.email } });
  }
  nav('/hostels', { replace: true });
}

// to Homes: the same number's landlord or tenant account goes to the sign-in at the code step; anyone else sees the Homes cover
export function toHomes(user, nav) {
  setSide('homes');
  if (hasHomes(user) && !hasSide(user, 'homes')) nav('/sign-in', { replace: true, state: { phone: user.phone || user.email } });
  else nav('/', { replace: true });
}
