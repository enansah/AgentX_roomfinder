import { typePhone } from './phone.js';

// MoMo networks, and the number prefixes that belong to each
export const NETWORKS = [
  ['mtn', 'MTN MoMo'],
  ['telecel', 'Telecel Cash'],
  ['at', 'AirtelTigo Money'],
];
const PREFIX = { mtn: ['024', '025', '053', '054', '055', '059'], telecel: ['020', '050'], at: ['026', '027', '056', '057'] };
export const networkFor = (phone) => Object.keys(PREFIX).find((k) => PREFIX[k].includes(String(phone || '').replace(/\D/g, '').slice(0, 3))) || '';

export const BANKS = [
  'Absa Bank Ghana', 'Access Bank Ghana', 'ADB (Agricultural Development Bank)', 'CalBank', 'Consolidated Bank Ghana', 'Ecobank Ghana',
  'Fidelity Bank Ghana', 'First Atlantic Bank', 'FBNBank Ghana', 'GCB Bank', 'GTBank Ghana', 'National Investment Bank', 'OmniBSIC Bank',
  'Prudential Bank', 'Republic Bank Ghana', 'Société Générale Ghana', 'Stanbic Bank Ghana', 'Standard Chartered Ghana', 'UBA Ghana',
  'UMB (Universal Merchant Bank)', 'Zenith Bank Ghana',
];

// small coloured letter marks for each network or bank: [text, background, text colour]
const MARKS = {
  mtn: ['MTN', '#ffcc00', '#111'], telecel: ['T', '#e30613', '#fff'], at: ['AT', '#0a5fb4', '#fff'],
  'Absa Bank Ghana': ['absa', '#dc0032', '#fff'], 'Access Bank Ghana': ['A', '#f58220', '#fff'], 'ADB (Agricultural Development Bank)': ['ADB', '#00843d', '#fff'],
  'Ecobank Ghana': ['E', '#005a8c', '#fff'], 'FBNBank Ghana': ['FBN', '#003b65', '#fff'], 'GTBank Ghana': ['GT', '#e05206', '#fff'],
  'Société Générale Ghana': ['SG', '#e60028', '#fff'], 'Stanbic Bank Ghana': ['S', '#0033a1', '#fff'], 'Standard Chartered Ghana': ['SC', '#0072aa', '#fff'],
  'UBA Ghana': ['UBA', '#d42e12', '#fff'], 'Zenith Bank Ghana': ['Z', '#e30613', '#fff'],
};
export function markFor(key) {
  if (MARKS[key]) return MARKS[key];
  const words = String(key || '').replace(/\(.*\)/, '').replace(/\b(Bank|Ghana)\b/g, '').trim().split(/\s+/).filter(Boolean);
  const text = words.length > 1 ? words.map((w) => w[0]).join('').slice(0, 3) : (words[0] || '?').slice(0, 3);
  return [text.toUpperCase(), '#e8eef1', '#38505c'];
}

// one line for the Account row, e.g. "MTN MoMo · 024 455 6677" or "GCB Bank ••4321"
export function payoutLine(p) {
  if (!p) return 'Not set yet';
  if (p.kind === 'bank') return p.bank + ' ••' + p.number.slice(-4);
  return (NETWORKS.find(([k]) => k === p.network) || NETWORKS[0])[1] + ' · ' + typePhone(p.number);
}
