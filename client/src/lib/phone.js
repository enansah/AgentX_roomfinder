// Formats a Ghana number as the user types: "0244556677" → "024 455 6677"
export function typePhone(value) {
  const d = String(value || '').replace(/\D/g, '').slice(0, 10);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(' ');
}

// true for 10 digits starting with 02, 03 or 05
export const phoneOk = (value) => /^0[235]\d{8}$/.test(String(value || '').replace(/\s/g, ''));

// Countries for the number box flag: Ghana first, then by name. Numbers outside Ghana get their codes by WhatsApp.
export const COUNTRIES = [
  ['GH', 'Ghana', '233'],
  ...[
    ['AU', 'Australia', '61'], ['AT', 'Austria', '43'], ['BE', 'Belgium', '32'], ['BJ', 'Benin', '229'], ['BR', 'Brazil', '55'],
    ['BF', 'Burkina Faso', '226'], ['CM', 'Cameroon', '237'], ['CA', 'Canada', '1'], ['CN', 'China', '86'], ['CI', "Côte d'Ivoire", '225'],
    ['DK', 'Denmark', '45'], ['EG', 'Egypt', '20'], ['FI', 'Finland', '358'], ['FR', 'France', '33'], ['GM', 'Gambia', '220'],
    ['DE', 'Germany', '49'], ['IN', 'India', '91'], ['IE', 'Ireland', '353'], ['IL', 'Israel', '972'], ['IT', 'Italy', '39'],
    ['JP', 'Japan', '81'], ['KE', 'Kenya', '254'], ['KW', 'Kuwait', '965'], ['LB', 'Lebanon', '961'], ['LR', 'Liberia', '231'],
    ['MY', 'Malaysia', '60'], ['MA', 'Morocco', '212'], ['NL', 'Netherlands', '31'], ['NZ', 'New Zealand', '64'], ['NG', 'Nigeria', '234'],
    ['NO', 'Norway', '47'], ['PL', 'Poland', '48'], ['PT', 'Portugal', '351'], ['QA', 'Qatar', '974'], ['RW', 'Rwanda', '250'],
    ['SA', 'Saudi Arabia', '966'], ['SN', 'Senegal', '221'], ['SL', 'Sierra Leone', '232'], ['SG', 'Singapore', '65'], ['ZA', 'South Africa', '27'],
    ['KR', 'South Korea', '82'], ['ES', 'Spain', '34'], ['SE', 'Sweden', '46'], ['CH', 'Switzerland', '41'], ['TZ', 'Tanzania', '255'],
    ['TG', 'Togo', '228'], ['TR', 'Türkiye', '90'], ['UG', 'Uganda', '256'], ['AE', 'United Arab Emirates', '971'], ['GB', 'United Kingdom', '44'],
    ['US', 'United States', '1'],
  ],
];

// the country a full number belongs to (longest dial code first); Ghana for a local number
export function countryOf(value, fallback = 'GH') {
  const v = String(value || '').replace(/\s/g, '');
  if (!v.startsWith('+')) return 'GH';
  const keep = COUNTRIES.find((c) => c[0] === fallback && v.startsWith('+' + c[2]));
  if (keep) return keep[0];
  const hit = [...COUNTRIES].sort((a, b) => b[2].length - a[2].length).find((c) => v.startsWith('+' + c[2]));
  return hit ? hit[0] : fallback;
}

// the digits typed after the dial code, grouped in fours: "7700 9001 23" (a first 0 is dropped, as people write it at home)
export function typeAbroad(dial, value) {
  const d = String(value || '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 15 - dial.length);
  return ('+' + dial + ' ' + d.replace(/(\d{4})(?=\d)/g, '$1 ')).trim();
}

// a Ghana number or any country's +number
export function anyPhoneOk(value) {
  const v = String(value || '').replace(/\s/g, '');
  return phoneOk(v) || (/^\+[1-9]\d{7,14}$/.test(v) && !v.startsWith('+233'));
}

// what the sign-in box holds: an email, or a number from any country
export const loginOk = (value) => (String(value || '').includes('@') ? /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(value).trim()) : anyPhoneOk(value));

// a hostel's owner: a Ghana number, or an email (the approval SMS can't reach a number abroad)
export const BAD_OWNER = "Enter the owner's Ghana number, or their email if they are outside Ghana";
export const ownerOk = (value) => (String(value || '').includes('@') ? loginOk(value) : phoneOk(value));

// a number for showing: Ghana as typed at home, another country as +44 7700 9001 23, and an email as it is
export function showPhone(p) {
  const v = String(p || '').replace(/\s/g, '');
  if (v.includes('@')) return v;
  if (!v.startsWith('+')) return typePhone(v);
  const dial = COUNTRIES.find((c) => c[0] === countryOf(v))?.[2] || '';
  return typeAbroad(dial, v.slice(1 + dial.length));
}
