import { useEffect, useState } from 'react';

// Live chat hours: Monday to Friday, 9am to 4pm, Ghana time (Africa/Accra is GMT, so UTC here, whatever the
// device's own time zone). The server has the same numbers in server/src/lib/liveHours.js: change both together.
export const LIVE_DAYS = [1, 2, 3, 4, 5]; // Monday to Friday (Sunday is 0)
export const LIVE_FROM = 9; // 9am
export const LIVE_TO = 16; // until 4pm
export const LIVE_TEXT = 'Monday to Friday, 9am to 4pm';
export const LIVE_SHORT = 'Mon–Fri, 9am–4pm';

export const liveOpen = (now = new Date()) => LIVE_DAYS.includes(now.getUTCDay()) && now.getUTCHours() >= LIVE_FROM && now.getUTCHours() < LIVE_TO;

// true while Live chat is open; looks again every minute, so buttons come and go on time without a reload
export function useLiveOpen() {
  const [open, setOpen] = useState(() => liveOpen());
  useEffect(() => {
    const t = setInterval(() => setOpen(liveOpen()), 60e3);
    return () => clearInterval(t);
  }, []);
  return open;
}
