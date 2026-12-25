// Words, choices and checks for the Add room form (same as the prototype)
import { anyPhoneOk, phoneOk } from './phone.js';

export const STEP_NAMES = ['Location', 'Room', 'Facilities', 'Photos', 'Check'];

// the big banner at the top of each step: icon, title, tip
export const STEP_HERO = [
  ['pin', 'Where is the room?', 'Pin the house on the map so tenants can find it.'],
  ['door', 'Tell us about the room', 'Its type, size and the rent each month.'],
  ['sparkle', 'What comes with it?', 'Water, light and the other things tenants ask about.'],
  ['camera', 'Show the room', 'Clear photos get more calls. Add at least one of the room.'],
  ['check', 'Check and publish', 'Make sure it all looks right before it goes on the map.'],
];

// Ghana's 16 regions with their capital (where the map opens before a pin is placed)
export const REGIONS = {
  Ahafo: [6.8036, -2.5172],
  Ashanti: [6.6885, -1.6244],
  Bono: [7.3399, -2.3268],
  'Bono East': [7.5862, -1.9381],
  Central: [5.1053, -1.2466],
  Eastern: [6.094, -0.2591],
  'Greater Accra': [5.6037, -0.187],
  'North East': [10.5271, -0.3698],
  Northern: [9.4008, -0.8393],
  Oti: [8.0662, 0.1795],
  Savannah: [9.0833, -1.8167],
  'Upper East': [10.7856, -0.8514],
  'Upper West': [10.0601, -2.5099],
  Volta: [6.6008, 0.4713],
  Western: [4.934, -1.7137],
  'Western North': [6.2058, -2.4894],
};

// "1 month", "6 months", "1 year", "2 years"
export const months = (m) => (m === 1 ? '1 month' : m % 12 === 0 ? (m === 12 ? '1 year' : m / 12 + ' years') : m + ' months');

// the most months a landlord can type under Other (the server checks the same limits)
export const MAX_MONTHS = { adv: 12, agr: 60 };

// drop-down choices: v is saved, label is shown, short is shown on the closed button
export const OPTIONS = {
  type: ['Single room', 'Chamber & hall', 'Self-contained', '2-bedroom apartment'].map((v) => ({ v, label: v })),
  size: [
    { v: 'small', label: 'Small · 10 × 10 ft', short: 'Small' },
    { v: 'medium', label: 'Medium · 12 × 12 ft', short: 'Medium' },
    { v: 'large', label: 'Large · 14 × 14 ft+', short: 'Large' },
  ],
  adv: [3, 6, 12].map((m) => ({ v: m, label: months(m) })),
  agr: [6, 12, 24].map((m) => ({ v: m, label: months(m) })),
  water: [
    { v: 'inside', label: 'Tap in the room' },
    { v: 'compound', label: 'Tap in the compound' },
    { v: 'none', label: 'No running water' },
  ],
  meter: [
    { v: 'own', label: 'Own meter' },
    { v: 'shared', label: 'Shared meter' },
  ],
  washroom: [
    { v: 'ensuite', label: 'En suite' },
    { v: 'shared', label: 'Shared' },
  ],
  kitchen: [
    { v: 'private', label: 'Private kitchen' },
    { v: 'shared', label: 'Shared kitchen' },
    { v: 'none', label: 'No kitchen' },
  ],
  onSite: [
    { v: 'yes', label: 'Yes' },
    { v: 'no', label: 'No' },
  ],
  road: [
    { v: 'tarred', label: 'Tarred road' },
    { v: 'untarred', label: 'Untarred road' },
  ],
};

// longer size words for the Check step
export const SIZE_LONG = { small: 'Small (about 10 × 10 ft)', medium: 'Medium (about 12 × 12 ft)', large: 'Large (14 × 14 ft or more)' };
export const labelOf = (key, v) => OPTIONS[key].find((o) => o.v === v)?.label || '';

// the blank form
export const FORM0 = {
  region: 'Greater Accra', pin: null, gps: '', type: '', size: '', price: '', adv: '', agr: '', rooms: 1,
  water: '', meter: '', washroom: '', kitchen: '', onSite: '', road: '',
  photos: { room: [], kitchen: null, washroom: null, compound: null }, agreement: null, phone: '', sameAs: '',
  // someone else at the house: null, or { name, phone, photos } (photos: '' not chosen yet, 'me' or 'them')
  helper: null,
};

// formats a Ghana Post GPS address as it's typed: "ga1234567" → "GA-123-4567"
export function typeGps(v) {
  const u = v.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const L = (u.match(/^[A-Z]{0,2}/) || [''])[0];
  const d = u.slice(L.length).replace(/\D/g, '').slice(0, 8);
  if (!d) return L + (L.length === 2 && u.slice(2).startsWith('-') ? '-' : '');
  return (L ? L + '-' : '') + (d.length <= 3 ? d : d.length < 8 ? d.slice(0, 3) + '-' + d.slice(3) : d.slice(0, 4) + '-' + d.slice(4));
}
export const gpsOk = (v) => /^[A-Z]{2}-\d{3,4}-\d{4}$/.test(v);

// how many photos are in the form
export const photoCount = (ph) => ph.room.length + ['kitchen', 'washroom', 'compound'].filter((k) => ph[k]).length;

// what still needs filling in on a step (empty list = ready for the next step)
export function stepProblems(step, f, uploading) {
  const p = [];
  if (step === 0) {
    // someone else at the house sets the location, and can type the GPS address too
    if (!f.helper && !f.pin) p.push('Stand at the house and tap Use my current location');
    if (f.helper && f.helper.name.trim().length < 2) p.push('Enter the name of the person at the house');
    if (f.helper && !phoneOk(f.helper.phone)) p.push("Enter the person's Ghana number, like 024 123 4567");
    if (!gpsOk(f.gps) && !(f.helper && !f.gps)) p.push('Enter the GPS address like GA-123-4567');
  }
  if (step === 1) {
    if (!f.type) p.push('Pick the room type');
    if (!f.size) p.push('Pick the room size');
    if (!(Number(f.price) > 0)) p.push('Enter the rent per month');
    if (!f.adv) p.push('Pick the advance');
    else if (f.adv > MAX_MONTHS.adv) p.push("The advance can't be more than 1 year");
    if (!f.agr) p.push('Pick the agreement length');
    if (f.adv && f.agr && f.adv > f.agr) p.push("The advance can't be longer than the agreement");
  }
  if (step === 2 && ['water', 'meter', 'washroom', 'kitchen', 'onSite', 'road'].some((k) => f[k] === '')) p.push('Answer every question on this page');
  if (step === 3) {
    if (uploading) p.push('Wait for the photos to finish uploading');
    if (f.helper && !f.helper.photos) p.push('Choose who adds the photos');
    else if (!f.photos.room.length && f.helper?.photos !== 'them') p.push('Add a photo of the room');
    if (!anyPhoneOk(f.phone)) p.push('Enter your phone number');
  }
  return p;
}
