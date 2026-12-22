// AGENTX Hostels: shared lists and helpers (from the prototype)

// hostel looks: AGENTX teal first (the default), then moving gradients, plain colours, then still gradients.
// A gradient's first colour is the hostel colour for text and borders.
// A moving gradient ends on its first colour, so it loops: linear-gradient(135deg, a, b, c, a).
// Anything that only reads the string (an <img>, a notification picture) still gets a plain still gradient.
export const HS_COLORS = ['#6b3fa0', '#0e6e8c', '#c0392b', '#1e8449', '#d35400', '#2c3e50', '#b7950b', '#c2185b'];
const HS_TEAL = ['#0e6e8c', '#22b0d0']; // AGENTX's own teal, light to bright
const HS_MOVING = [
  ['#0e6e8c', '#13917a', '#1592b8'], // AGENTX teal waves
  ['#6b3fa0', '#c2185b', '#1e3a8a'], // night sky
  ['#c0392b', '#d35400', '#c2185b'], // sunset
  ['#0b5345', '#1e8449', '#b7950b'], // forest gold
];
const HS_GRADS = [
  ['#6b3fa0', '#c2185b'],
  ['#0e6e8c', '#1e8449'],
  ['#c0392b', '#d35400'],
  ['#1e3a8a', '#0e6e8c'],
  ['#d35400', '#b7950b'],
  ['#2c3e50', '#6b3fa0'],
  ['#1e8449', '#0e8c7a'],
  ['#c2185b', '#e67e22'],
  ['#4a148c', '#0e6e8c'],
  ['#0b5345', '#b7950b'],
];
const hsGrad = (...c) => 'linear-gradient(135deg, ' + c.join(', ') + ')';
// a gradient that loops back to its first colour moves
export const hsMoving = (g) => {
  const c = String(g || '').match(/#[0-9a-f]{6}/gi) || [];
  return c.length > 2 && c[0].toLowerCase() === c[c.length - 1].toLowerCase();
};
export const HS_LOOKS = [
  { c: HS_TEAL[0], g: hsGrad(...HS_TEAL) },
  ...HS_MOVING.map((c) => ({ c: c[0], g: hsGrad(...c, c[0]), move: true })),
  ...HS_COLORS.map((c) => ({ c, g: '' })),
  ...HS_GRADS.map((c) => ({ c: c[0], g: hsGrad(...c) })),
];

export const HS_RULES0 = [
  'Visitors leave by 10pm',
  'Quiet hours from 10pm to 6am',
  'No cooking in rooms. Use the kitchen.',
  'Keep your room and corridor clean',
  'No smoking anywhere in the hostel',
  'Report any damage to the porter the same day',
];

// plans: launch prices per bed each semester, the old price struck through
export const HS_PLANS = {
  basic: {
    name: 'Basic',
    per: 4,
    was: 6,
    feats: [
      'Notices in the app, plus 2 SMS per bed each semester',
      'House rules students must accept',
      'Room and bed plan',
      'Porter accounts',
      'Porters can record payments',
      'Semester roll-over',
    ],
  },
  pro: {
    name: 'Pro',
    per: 8,
    was: 12,
    tag: 'Most popular',
    feats: ['Everything in Basic', '6 SMS per bed each semester', 'Fees by MoMo, with reminders', 'Branded page, link and QR', 'Semester report to download'],
  },
};
export const hsSave = (k) => 'Save ' + Math.round((1 - HS_PLANS[k].per / HS_PLANS[k].was) * 100) + '%';
// the fees line names part payments only when the hostel takes them
export const hsFeats = (k, parts) =>
  HS_PLANS[k].feats.map((t) => (parts > 1 && t === 'Fees by MoMo, with reminders' ? 'Fees by MoMo in ' + parts + ' parts, with reminders' : t));

// room names use the floor's letter: Ground G1 ...; First F1 ...; with more than one block the block letter goes first (AG1, BF2)
const FLOOR_CODE = ['G', 'F', 'S', 'T', 'FO', 'FI', 'SI', 'SE', 'E', 'N'];
const FLOOR_NAME = ['Ground', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth'];
export const hsFloorName = (f) => (FLOOR_NAME[f] ? FLOOR_NAME[f] + ' floor' : 'Floor ' + f);
export const hsRoomId = (bl, floor, r, many) => (many ? bl : '') + (FLOOR_CODE[floor] || floor + '-') + r;
export const sizeName = (n) => n + ' in a room';
export const hsInitials = (n) =>
  (n || '')
    .trim()
    .split(/\s+/)
    .map((w) => w[0] || '')
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'H';
// the hostel's colour, gradient and tint as CSS variables
// --hgm marks a moving gradient: hostels.css then slides the gradient along
export const hsLook = (h) => ({
  '--hc': h?.color || HS_COLORS[0],
  '--hg': h?.grad || h?.color || HS_COLORS[0],
  '--sc': h?.color || HS_COLORS[0],
  ...(hsMoving(h?.grad) ? { '--hgm': 1 } : {}),
});

// which side of AGENTX this phone shows first: 'homes' or 'hostels'.
// The choice is kept while the phone keeps coming back: 30 days without a visit, or signing out, forgets it,
// and the front page asks "What are you looking for?" again.
const SIDE = 'agx-side';
const SIDE_AT = 'agx-side-at'; // when this phone last used the remembered side
const SIDE_DAYS = 30;
const sideNow = () => {
  try {
    const s = localStorage.getItem(SIDE);
    if (s == null) return null;
    const at = Number(localStorage.getItem(SIDE_AT)) || 0;
    if (at && Date.now() - at > SIDE_DAYS * 864e5) {
      clearSide();
      return null;
    }
    localStorage.setItem(SIDE_AT, String(Date.now())); // a visit: the 30 days start again
    return s;
  } catch {
    return 'homes';
  }
};
export const getSide = () => (sideNow() === 'hostels' ? 'hostels' : 'homes');
// true while this phone has a remembered Homes or Hostels choice (otherwise the front page asks)
export const sidePicked = () => sideNow() != null;
export const setSide = (s) => {
  try {
    localStorage.setItem(SIDE, s);
    localStorage.setItem(SIDE_AT, String(Date.now()));
  } catch {}
};
// forget the choice (signing out)
export function clearSide() {
  try {
    localStorage.removeItem(SIDE);
    localStorage.removeItem(SIDE_AT);
  } catch {}
}

// the hostel this phone last opened, and the last manager who signed in here (for "Log in here")
const CUR = 'agx-hs-cur';
const LAST = 'agx-hs-last';
export const curHostel = () => {
  try {
    return localStorage.getItem(CUR) || '';
  } catch {
    return '';
  }
};
export const setCurHostel = (id) => {
  try {
    localStorage.setItem(CUR, String(id));
  } catch {}
};
export const lastManager = () => {
  try {
    return JSON.parse(localStorage.getItem(LAST) || 'null');
  } catch {
    return null;
  }
};
export const rememberManager = (on) => {
  try {
    if (on) localStorage.setItem(LAST, '1');
    else localStorage.removeItem(LAST);
  } catch {}
};

// kinds of school, and every campus students rent hostels near (name, short name, kind)
export const HS_TYPES = [
  ['uni', 'Public universities', 'University', 'school'],
  ['tech', 'Technical universities', 'Technical', 'bolt'],
  ['priv', 'Private universities', 'Private', 'shield'],
  ['coe', 'Colleges of education', 'College', 'users'],
  ['nmtc', 'Nursing and midwifery', 'Nursing', 'hospital'],
  ['other', 'Added by hostels', 'Other', 'pin'],
];
export const hsTypeName = (t) => (HS_TYPES.find((x) => x[0] === t) || HS_TYPES[5])[2];
export const HS_DIR = [
  ['University of Ghana, Legon', 'Legon', 'uni', 5.651, -0.187],
  ['KNUST, Kumasi', 'KNUST', 'uni', 6.673, -1.565],
  ['UCC, Cape Coast', 'UCC', 'uni', 5.115, -1.29],
  ['UEW, Winneba', 'UEW', 'uni', 5.351, -0.632],
  ['UDS, Tamale', 'UDS', 'uni', 9.407, -0.853],
  ['UHAS, Ho', 'UHAS', 'uni', 6.611, 0.455],
  ['UMaT, Tarkwa', 'UMaT', 'uni', 5.3, -1.996],
  ['UENR, Sunyani', 'UENR', 'uni', 7.354, -2.341],
  ['UPSA, Accra', 'UPSA', 'uni', 5.661, -0.166],
  ['GIMPA, Accra', 'GIMPA', 'uni', 5.64, -0.215],
  ['AAMUSTED, Kumasi', 'AAMUSTED', 'uni', 6.704, -1.615],
  ['SDD-UBIDS, Wa', 'UBIDS', 'uni', 10.06, -2.5],
  ['CKT-UTAS, Navrongo', 'CKT-UTAS', 'uni', 10.89, -1.09],
  ['UESD, Somanya', 'UESD', 'uni', 6.105, -0.015],
  ['UniMAC, Accra', 'UniMAC', 'uni', 5.57, -0.205],
  ['Accra Technical University', 'Accra TU', 'tech', 5.553, -0.207],
  ['Kumasi Technical University', 'Kumasi TU', 'tech', 6.69, -1.63],
  ['Takoradi Technical University', 'Takoradi TU', 'tech', 4.905, -1.76],
  ['Ho Technical University', 'Ho TU', 'tech', 6.598, 0.468],
  ['Koforidua Technical University', 'Koforidua TU', 'tech', 6.09, -0.258],
  ['Cape Coast Technical University', 'CCTU', 'tech', 5.11, -1.25],
  ['Sunyani Technical University', 'Sunyani TU', 'tech', 7.34, -2.328],
  ['Tamale Technical University', 'Tamale TU', 'tech', 9.398, -0.838],
  ['Bolgatanga Technical University', 'Bolga TU', 'tech', 10.787, -0.851],
  ['Dr Hilla Limann Technical University, Wa', 'DHLTU', 'tech', 10.05, -2.485],
  ['Kpando Technical University', 'Kpando TU', 'tech', 6.995, 0.293],
  ['Ashesi, Berekuso', 'Ashesi', 'priv', 5.759, -0.22],
  ['Central University, Miotso', 'Central', 'priv', 5.795, 0.025],
  ['Valley View University, Oyibi', 'Valley View', 'priv', 5.8, -0.115],
  ['Academic City University, Accra', 'Academic City', 'priv', 5.615, -0.175],
  ['Methodist University, Accra', 'Methodist', 'priv', 5.585, -0.225],
  ['Pentecost University, Accra', 'Pentecost', 'priv', 5.61, -0.27],
  ['Catholic University, Fiapre', 'CUG', 'priv', 7.365, -2.355],
  ['Christian Service University, Kumasi', 'CSUC', 'priv', 6.705, -1.6],
  ['Presbyterian University, Abetifi', 'PUG', 'priv', 6.672, -0.75],
  ['Accra College of Education', 'Accra CoE', 'coe', 5.64, -0.18],
  ['Wesley College of Education, Kumasi', 'Wesley', 'coe', 6.69, -1.61],
  ['OLA College of Education, Cape Coast', 'OLA', 'coe', 5.12, -1.27],
  ['Tamale College of Education', 'Tamale CoE', 'coe', 9.415, -0.84],
  ['Mount Mary College of Education, Somanya', 'Mount Mary', 'coe', 6.1, -0.02],
  ['Holy Child College of Education, Takoradi', 'Holy Child', 'coe', 4.915, -1.77],
  ['Korle Bu Nursing and Midwifery College', 'Korle Bu NMTC', 'nmtc', 5.537, -0.228],
  ['Kumasi Nursing and Midwifery College', 'Kumasi NMTC', 'nmtc', 6.695, -1.625],
  ['Tamale Nursing and Midwifery College', 'Tamale NMTC', 'nmtc', 9.405, -0.83],
  ['Ho Nursing and Midwifery College', 'Ho NMTC', 'nmtc', 6.605, 0.475],
  ['Cape Coast Nursing and Midwifery College', 'Cape Coast NMTC', 'nmtc', 5.105, -1.245],
].map(([name, short, type, lat, lng]) => ({ name, short, type, lat, lng }));

// ---- part 2: students, fees and notices ----

// how a payment made outside the app was paid: [key, label, icon]
export const HS_HOW = [
  ['cash', 'Cash', 'cash'],
  ['bank', 'Bank deposit', 'bank'],
  ['momo', 'MoMo to the hostel', 'phone'],
];
export const hsHowName = (k) => (k === 'app' ? 'MoMo in the app' : (HS_HOW.find((o) => o[0] === k) || HS_HOW[0])[1]);
// what a student must pay this semester (fee plus anything left from last semester), and what they still owe
export const hsDue = (s) => (s.fee || 0) + (s.debt || 0);
export const hsOwed = (s) => Math.max(0, hsDue(s) - (s.paid || 0));
// "just now", "5 min ago", "3 h ago", "2 days ago"
export const hsAgo = (t) => {
  const m = Math.round((Date.now() - new Date(t).getTime()) / 60000);
  return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + (m < 2880 ? ' day ago' : ' days ago');
};
// the room a student is in, and "Block A · Room A101 · Bed 2"
export const hsRoomOf = (h, s) => h.rooms.find((r) => String(r.id) === String(s.room_id));
export const hsWhere = (h, s) => {
  const r = hsRoomOf(h, s);
  return r ? 'Block ' + r.block + ' · Room ' + r.name + ' · Bed ' + s.bed : 'No bed yet';
};
// the student in a bed, if any
export const hsInBed = (h, roomId, bed) => h.students.find((s) => String(s.room_id) === String(roomId) && s.bed === bed);
// every free bed: { room, bed }
export const hsFreeBeds = (h) =>
  h.rooms.flatMap((r) =>
    Array.from({ length: r.beds }, (_, i) => i + 1)
      .filter((b) => !hsInBed(h, r.id, b))
      .map((bed) => ({ room: r, bed })),
  );
// students a notice goes to: everyone or one block
// who a notice goes to: 'all', or one or more blocks ("A" or "A,B")
const blocksOf = (to) => String(to || 'all').split(',');
export const hsRecipients = (h, to) => {
  if (to === 'all' || !to) return h.students;
  const bs = blocksOf(to);
  return h.students.filter((s) => bs.includes(hsRoomOf(h, s)?.block));
};
export const hsToText = (to) => {
  if (to === 'all' || !to) return 'Everyone';
  const bs = blocksOf(to);
  return (bs.length === 1 ? 'Block ' : 'Blocks ') + bs.join(', ');
};

// the student remembered on this phone: { sid, name, hostel, phone, keep, until, left }. keep = still signed in here;
// until = when that ends (12 hours), when "Keep me signed in" was not ticked
const ME = 'agx-hs-me';
export const savedStudent = () => {
  try {
    const v = JSON.parse(localStorage.getItem(ME) || 'null');
    if (v?.until && Date.now() > v.until) v.keep = false;
    return v && v.sid ? v : null;
  } catch {
    return null;
  }
};
export const saveStudent = (v) => {
  try {
    if (v) localStorage.setItem(ME, JSON.stringify(v));
    else localStorage.removeItem(ME);
  } catch {}
};
