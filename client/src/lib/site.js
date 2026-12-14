import { useEffect } from 'react';

// Where the staff site lives. Live: its own address, set as VITE_STAFF_URL (e.g. https://staff.agentxrent.com).
// Any address that starts with "staff." is the staff site, so https://staff.localhost:5173 works while developing.
// Without VITE_STAFF_URL, /staff on the main address keeps working as before.
export const STAFF_URL = (import.meta.env.VITE_STAFF_URL || '').replace(/\/$/, '');
export const onStaffHost = window.location.hostname.startsWith('staff.');

// a staff page's address: "/chats" on the staff address, "/staff/chats" on the main one
export const staffPath = (view) => {
  const base = onStaffHost ? '' : '/staff';
  return view && view !== 'home' ? base + '/' + view : base || '/';
};

// the main site, for anything that isn't a staff page opened on the staff address
export const mainUrl = () => (import.meta.env.VITE_SITE_URL || window.location.origin.replace('//staff.', '//')).replace(/\/$/, '');

// Private pages ask search engines not to list them (staff, marketer and hostel manager pages).
// The tag is added while the page is open and taken away when you leave it.
export function useNoIndex() {
  useEffect(() => {
    const m = document.createElement('meta');
    m.name = 'robots';
    m.content = 'noindex, nofollow';
    document.head.appendChild(m);
    return () => m.remove();
  }, []);
}
