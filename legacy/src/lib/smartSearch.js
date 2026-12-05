// Prototype "AI search": reads a plain sentence and turns it into filters.
// It runs on the phone with simple word rules. A real AI model can replace
// parseRequest() later without changing the screens that use it.
import { AREAS, REGIONS } from '../data/regions.js';
import { EMPTY_FILTERS } from './filters.js';

const TYPE_WORDS = [
  [/chamber\s*(and|&|n)\s*hall|\bc\s*&\s*h\b/, 'Chamber & hall'],
  [/self[\s-]*contain(ed)?|\bs\/c\b/, 'Self-contained'],
  [/(2|two)[\s-]*bed(room)?s?/, '2-bedroom'],
  [/single\s*room|\bsingle\b/, 'Single room'],
];

const NEAR_WORDS = [
  [/hospital|clinic/, 'hospital', 'Near a hospital'],
  [/school|university|campus|college/, 'school', 'Near a school'],
  [/station|trotro|transport|lorry/, 'station', 'Near a trotro station'],
  [/market/, 'market', 'Near a market'],
];

// True when the place name appears as whole words ("Ho" must not match "hospital").
function hasWords(text, name) {
  const safe = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z])${safe}([^a-z]|$)`).test(text);
}

export function parseRequest(text) {
  const t = ` ${text.toLowerCase().replace(/,/g, '')} `;
  const f = { ...EMPTY_FILTERS };
  const understood = [];

  // Budget: "GHC 300", "300 cedis", "4200 per year", "under 500"
  const money = t.match(/(?:gh[c₵s]?|cedis?|₵)\s*(\d{2,6})|(\d{2,6})\s*(?:gh[c₵s]?|cedis?|₵)|(?:under|below|max(?:imum)?|up to|budget(?: of| is)?|less than)\s*(?:gh[c₵s]?\s*)?(\d{2,6})/);
  if (money) {
    const n = Number(money[1] || money[2] || money[3]);
    const yearly = /(per|a|each|\/)\s*(year|yr|annum)|yearly|annual/.test(t) || n >= 3000;
    f.period = yearly ? 'year' : 'month';
    f.budget = String(n);
    understood.push(`Up to GH₵${n.toLocaleString()} per ${f.period}`);
  }

  for (const [re, type] of TYPE_WORDS) {
    if (re.test(t)) {
      f.type = type;
      understood.push(type);
      break;
    }
  }

  // Place: town names first (more exact), then regions.
  const area = [...AREAS].sort((a, b) => b.name.length - a.name.length).find((a) => hasWords(t, a.name));
  if (area) {
    f.region = area.region;
    f.area = area.name;
    understood.push(area.name);
  } else {
    const region = REGIONS.find((r) => hasWords(t, r.name) || hasWords(t, r.capital));
    if (region) {
      f.region = region.name;
      understood.push(`${region.name} Region`);
    }
  }

  if (/small/.test(t)) (f.size = 'small'), understood.push('Small room');
  else if (/medium/.test(t)) (f.size = 'medium'), understood.push('Medium room');
  else if (/\bbig\b|large|spacious/.test(t)) (f.size = 'large'), understood.push('Large room');

  if (/water (inside|in the room)|tap (inside|in the room)/.test(t)) (f.water = 'inside'), understood.push('Tap in the room');
  else if (/water/.test(t)) (f.water = 'any'), understood.push('Has running water');

  if (/(own|separate|isolated|private|personal|prepaid) (electricity )?meter/.test(t)) (f.meter = 'own'), understood.push('Own meter');
  else if (/shared (electricity )?meter/.test(t)) (f.meter = 'shared'), understood.push('Shared meter');

  if (/en ?suite|own (washroom|bathroom|toilet)|private (washroom|bathroom|toilet)/.test(t)) (f.washroom = 'ensuite'), understood.push('En suite');
  else if (/shared (washroom|bathroom|toilet)/.test(t)) (f.washroom = 'shared'), understood.push('Shared washroom');

  if (/(own|private) kitchen/.test(t)) (f.kitchen = 'private'), understood.push('Private kitchen');
  else if (/kitchen/.test(t)) (f.kitchen = 'any'), understood.push('Has a kitchen');

  if (/landlord (doesn'?t|does not|not) (live|stay)|no landlord|without (the )?landlord|landlord away/.test(t)) (f.landlord = 'no'), understood.push('Landlord lives elsewhere');
  else if (/landlord (lives|stays|on site|in the house)/.test(t)) (f.landlord = 'yes'), understood.push('Landlord lives in the house');

  const agree = t.match(/(\d+|one|two)\s*(year|month)s?\s*(agreement|contract|lease)/);
  if (agree) {
    const n = { one: 1, two: 2 }[agree[1]] ?? Number(agree[1]);
    const months = agree[2] === 'year' ? n * 12 : n;
    if ([6, 12, 24].includes(months)) (f.agreement = String(months)), understood.push(`${months} month agreement`);
  }

  for (const [re, kind, label] of NEAR_WORDS) {
    if (re.test(t)) {
      f.near = kind;
      understood.push(label);
      break;
    }
  }

  return { filters: f, understood };
}

export const EXAMPLES = [
  'Single room in Madina under GHC 400 with water',
  'Self-contained near a hospital in Kumasi, own meter',
  'Chamber and hall in Tamale, 4200 per year, private kitchen',
  'Cheap room near the university in Cape Coast, landlord not living there',
];
