// The business details shown on About, Contact and the policy pages. Set them on Render (Environment), then rebuild:
//   VITE_BIZ_NAME     the registered name, as on the ORC certificate (e.g. "AGENTX Rent Ltd")
//   VITE_BIZ_REG      the ORC registration number
//   VITE_BIZ_ADDRESS  the office or postal address
//   VITE_BIZ_PHONE    the phone number people can call
// A detail that isn't set is left off the page (nothing shows a blank).
import { SUPPORT_EMAIL } from '../pages/help/HelpSheets.jsx';
import { LIVE_TEXT } from './liveHours.js';

const env = import.meta.env;
export const BIZ = {
  name: env.VITE_BIZ_NAME || 'AGENTX',
  reg: env.VITE_BIZ_REG || '',
  address: env.VITE_BIZ_ADDRESS || '',
  phone: env.VITE_BIZ_PHONE || '',
  email: SUPPORT_EMAIL,
  hours: LIVE_TEXT, // (lib/liveHours.js)
};
