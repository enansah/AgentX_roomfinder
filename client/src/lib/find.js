// Find a room: filters, the word search, saved rooms and map places (same rules as the prototype)
import { money } from './rooms.js';

// room types with the short names on the map key
export const TYPES = [
  { v: 'Single room', short: 'Single' },
  { v: 'Chamber & hall', short: 'C&H' },
  { v: 'Self-contained', short: 'S/C' },
  { v: '2-bedroom apartment', short: '2-bed' },
];

// middle of each region, where its bubble sits on the map of Ghana
export const REGION_MID = {
  'Upper West': [10.25, -2.15],
  'Upper East': [10.75, -0.9],
  'North East': [10.45, -0.4],
  Northern: [9.45, -0.55],
  Savannah: [9.05, -1.7],
  'Bono East': [7.8, -1.2],
  Bono: [7.6, -2.45],
  Ahafo: [7.0, -2.35],
  'Western North': [6.3, -2.65],
  Western: [5.35, -2.15],
  Central: [5.55, -1.2],
  Ashanti: [6.75, -1.5],
  Eastern: [6.35, -0.55],
  'Greater Accra': [5.75, -0.05],
  Oti: [8.2, 0.3],
  Volta: [6.6, 0.45],
};
// regional capitals, for the search box ("Capital: Kumasi")
export const CAPITALS = {
  Ahafo: 'Goaso', Ashanti: 'Kumasi', Bono: 'Sunyani', 'Bono East': 'Techiman', Central: 'Cape Coast', Eastern: 'Koforidua',
  'Greater Accra': 'Accra', 'North East': 'Nalerigu', Northern: 'Tamale', Oti: 'Dambai', Savannah: 'Damongo',
  'Upper East': 'Bolgatanga', 'Upper West': 'Wa', Volta: 'Ho', Western: 'Sekondi-Takoradi', 'Western North': 'Sefwi Wiawso',
};
export const REGION_NAMES = Object.keys(REGION_MID);

// no filters picked
export const F0 = { budget: '', type: '', water: '', meter: '', washroom: '', kitchen: '', landlord: '', near: '' };

// all rooms in a listing are rented
export const isShut = (r) => (r.rented || 0) >= (r.rooms_count || 1);

// does a room pass the place and the filters?
export function matches(r, { region, area, f }) {
  if (region && r.region !== region) return false;
  if (area && r.area !== area) return false;
  if (f.type && r.type !== f.type) return false;
  if (f.budget && r.price > Number(f.budget)) return false;
  if (f.water === 'inside' && r.water !== 'inside') return false;
  if (f.water === 'any' && r.water === 'none') return false;
  if (f.meter && r.meter !== f.meter) return false;
  if (f.washroom && r.washroom !== f.washroom) return false;
  if (f.kitchen === 'private' && r.kitchen !== 'private') return false;
  if (f.kitchen === 'any' && r.kitchen === 'none') return false;
  if (f.landlord === 'yes' && !r.landlord_on_site) return false;
  if (f.landlord === 'no' && r.landlord_on_site) return false;
  if (f.near && !(r.near?.[f.near] && r.near[f.near].km <= 3)) return false;
  return true;
}

// rooms that match, open ones before taken ones, and up to 3 boosted rooms on top
export function visibleRooms(rooms, place) {
  const v = rooms.filter((r) => matches(r, place)).sort((a, b) => isShut(a) - isShut(b));
  const top = v.filter((r) => !isShut(r) && r.boosted).slice(0, 3);
  return [...top, ...v.filter((r) => !top.includes(r))];
}

// how many filters are on (budget has its own button)
export const filterCount = (f) => Object.entries(f).filter(([k, v]) => k !== 'budget' && v !== '').length;

// the filter groups in the Budget and Filters pop-ups
export const FILTER_GROUPS = [
  { key: 'budget', title: 'Budget per month', icon: 'cash', opts: [] },
  { key: 'type', title: 'Room type', icon: 'home', opts: TYPES.map((t) => ({ v: t.v, label: t.v })) },
  { key: 'water', title: 'Water', icon: 'water', opts: [{ v: 'any', label: 'Has running water' }, { v: 'inside', label: 'Tap in the room' }] },
  { key: 'meter', title: 'Electricity meter', icon: 'bolt', opts: [{ v: 'own', label: 'Own meter' }, { v: 'shared', label: 'Shared meter' }] },
  { key: 'washroom', title: 'Washroom', icon: 'bath', opts: [{ v: 'ensuite', label: 'En suite' }, { v: 'shared', label: 'Shared' }] },
  { key: 'kitchen', title: 'Kitchen', icon: 'kitchen', opts: [{ v: 'any', label: 'Has a kitchen' }, { v: 'private', label: 'Private kitchen' }] },
  { key: 'landlord', title: 'Landlord lives in the house', icon: 'user', opts: [{ v: 'yes', label: 'Yes' }, { v: 'no', label: 'No' }] },
  {
    key: 'near',
    title: 'Close to (within 3 km)',
    icon: 'pin',
    opts: [{ v: 'hospital', label: 'Hospital' }, { v: 'school', label: 'School / university' }, { v: 'station', label: 'Trotro station' }, { v: 'market', label: 'Market' }],
  },
];

// "1 room", "18 rooms"
export const countText = (n) => n + (n === 1 ? ' room' : ' rooms');

// whole words in a sentence (for place names)
const hasWords = (t, name) => new RegExp('(^|[^a-z])' + name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z]|$)').test(t);

// Describe your room: reads the words with simple rules and picks filters (an AI model comes later)
export function parseAi(text, rooms) {
  const t = ' ' + text.toLowerCase().replace(/,/g, '') + ' ';
  const f = { ...F0 };
  let region = '';
  let area = '';
  const chips = [];
  const m = t.match(/(?:gh[c₵s]?|cedis?|₵)\s*(\d{2,6})|(\d{2,6})\s*(?:gh[c₵s]?|cedis?|₵)|(?:under|below|max|up to|budget|less than)\s*(?:gh[c₵s]?\s*)?(\d{2,6})/);
  if (m) {
    let n = Number(m[1] || m[2] || m[3]);
    const yearly = /(per|a|each)\s*(year|yr)|yearly|annual/.test(t) || n >= 3000;
    if (yearly) n = Math.round(n / 12);
    f.budget = String(n);
    chips.push('Up to ' + money(n) + ' per month');
  }
  const types = [[/chamber\s*(and|&|n)\s*hall/, 'Chamber & hall'], [/self[\s-]*contain(ed)?/, 'Self-contained'], [/(2|two)[\s-]*bed(room)?s?/, '2-bedroom apartment'], [/single/, 'Single room']];
  for (const [re, v] of types) {
    if (re.test(t)) {
      f.type = v;
      chips.push(v);
      break;
    }
  }
  const areas = [...new Set(rooms.map((r) => r.area + '|' + r.region))].map((s) => s.split('|')).sort((a, b) => b[0].length - a[0].length);
  const a = areas.find(([n]) => hasWords(t, n));
  if (a) {
    area = a[0];
    region = a[1];
    chips.push(a[0]);
  } else {
    const r = REGION_NAMES.find((n) => hasWords(t, n) || hasWords(t, CAPITALS[n]));
    if (r) {
      region = r;
      chips.push(r + ' Region');
    }
  }
  if (/water (inside|in the room)|tap in the room/.test(t)) {
    f.water = 'inside';
    chips.push('Tap in the room');
  } else if (/water/.test(t)) {
    f.water = 'any';
    chips.push('Has running water');
  }
  if (/(own|separate|private|prepaid) (electricity )?meter/.test(t)) {
    f.meter = 'own';
    chips.push('Own meter');
  } else if (/shared meter/.test(t)) {
    f.meter = 'shared';
    chips.push('Shared meter');
  }
  if (/en ?suite|own (washroom|bathroom|toilet)/.test(t)) {
    f.washroom = 'ensuite';
    chips.push('En suite');
  }
  if (/(own|private) kitchen/.test(t)) {
    f.kitchen = 'private';
    chips.push('Private kitchen');
  } else if (/kitchen/.test(t)) {
    f.kitchen = 'any';
    chips.push('Has a kitchen');
  }
  if (/landlord (not|doesn'?t|does not) (live|living|stay)|not living there|no landlord/.test(t)) {
    f.landlord = 'no';
    chips.push('Landlord lives elsewhere');
  } else if (/landlord (lives|on site)/.test(t)) {
    f.landlord = 'yes';
    chips.push('Landlord lives in the house');
  }
  const near = [[/hospital|clinic/, 'hospital', 'Near a hospital'], [/school|university|campus/, 'school', 'Near a school'], [/station|trotro/, 'station', 'Near a trotro station'], [/market/, 'market', 'Near a market']];
  for (const [re, k, label] of near) {
    if (re.test(t)) {
      f.near = k;
      chips.push(label);
      break;
    }
  }
  return { f, region, area, chips };
}

export const AI_EXAMPLES = [
  'Single room in Madina under GHC 400 with water',
  'Self-contained near a hospital in Kumasi, own meter',
  'Chamber and hall in Tamale, private kitchen',
  'Room near the university in Cape Coast, landlord not living there',
];

// saved rooms stay on this phone until the person signs in (moves to the account with the tenant side)
const SAVE_KEY = 'agx-saved';
export const savedIds = () => {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) || '[]').map(String);
  } catch {
    return [];
  }
};
export function toggleSaved(id) {
  const ids = savedIds();
  const on = !ids.includes(String(id));
  const next = on ? [...ids, String(id)] : ids.filter((x) => x !== String(id));
  localStorage.setItem(SAVE_KEY, JSON.stringify(next));
  return on;
}

// Google Maps directions to a room (opens their app for turn-by-turn)
export const googleDir = (r) => `https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`;

// a travel time: "45 min", "1 hr", "3 hr 24 min"
export const tripTime = (min) => {
  const m = Math.max(1, Math.round(Number(min) || 0));
  const h = Math.floor(m / 60),
    r = m % 60;
  return h ? h + ' hr' + (r ? ' ' + r + ' min' : '') : m + ' min';
};
