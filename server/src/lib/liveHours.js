// Live chat hours: Monday to Friday, 9am to 4pm, Ghana time (Africa/Accra is GMT, so UTC here).
// The app has the same numbers in client/src/lib/liveHours.js: change both together.
export const LIVE_DAYS = [1, 2, 3, 4, 5]; // Monday to Friday (Sunday is 0)
export const LIVE_FROM = 9; // 9am
export const LIVE_TO = 16; // until 4pm
export const LIVE_TEXT = 'Monday to Friday, 9am to 4pm';

export const liveOpen = (now = new Date()) => LIVE_DAYS.includes(now.getUTCDay()) && now.getUTCHours() >= LIVE_FROM && now.getUTCHours() < LIVE_TO;
export const CLOSED_MSG = `Live chat is open ${LIVE_TEXT} (Ghana time). You can email us any time.`;
