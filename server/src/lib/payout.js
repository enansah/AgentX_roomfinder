import { cleanPhone } from './phone.js';

// MoMo networks and Ghana banks that fees and rent can be paid out to
export const NETWORKS = ['mtn', 'telecel', 'at'];
export const BANKS = [
  'Absa Bank Ghana',
  'Access Bank Ghana',
  'ADB (Agricultural Development Bank)',
  'CalBank',
  'Consolidated Bank Ghana',
  'Ecobank Ghana',
  'Fidelity Bank Ghana',
  'First Atlantic Bank',
  'FBNBank Ghana',
  'GCB Bank',
  'GTBank Ghana',
  'National Investment Bank',
  'OmniBSIC Bank',
  'Prudential Bank',
  'Republic Bank Ghana',
  'Société Générale Ghana',
  'Stanbic Bank Ghana',
  'Standard Chartered Ghana',
  'UBA Ghana',
  'UMB (Universal Merchant Bank)',
  'Zenith Bank Ghana',
];

// checks payout details from a form: { error } or { kind, network, bank, number }
export function readPayout(b) {
  if (b?.kind === 'bank') {
    const number = String(b.number || '').replace(/\D/g, '');
    if (!BANKS.includes(b.bank)) return { error: 'Choose your bank.' };
    if (!/^\d{10,16}$/.test(number)) return { error: 'Enter your account number (10 to 16 digits).' };
    return { kind: 'bank', network: null, bank: b.bank, number };
  }
  const number = cleanPhone(b?.number);
  if (!NETWORKS.includes(b?.network)) return { error: 'Choose your network.' };
  if (!number) return { error: 'Enter a 10-digit MoMo number starting with 0.' };
  return { kind: 'momo', network: b.network, bank: null, number };
}
