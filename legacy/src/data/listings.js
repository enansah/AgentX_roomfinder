import { REGIONS, ROOM_TYPES } from './regions.js';

// Sample listings in every region so the map has something to show.
// A small seeded random generator keeps them the same on every load.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const PRICE_LEVEL = {
  'Greater Accra': 1, Ashanti: 0.8, Western: 0.75, Central: 0.65, Eastern: 0.6,
};
const TYPE_PRICE = {
  'Single room': 400, 'Chamber & hall': 800, 'Self-contained': 1300, '2-bedroom apartment': 2600,
};

export function makeSampleListings() {
  const rand = seeded(42);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const list = [];
  let id = 1;
  for (const region of REGIONS) {
    // More listings in the big cities.
    const perArea = region.name === 'Greater Accra' || region.name === 'Ashanti' ? 2 : 1;
    const areas = region.areas.slice(0, region.name === 'Greater Accra' ? 8 : 3);
    for (const [area, lat, lng] of areas) {
      for (let i = 0; i < perArea; i++) {
        const type = pick(ROOM_TYPES);
        const level = PRICE_LEVEL[region.name] ?? 0.45;
        const price = Math.round((TYPE_PRICE[type] * level * (0.8 + rand() * 0.5)) / 50) * 50;
        const selfContained = type === 'Self-contained' || type === '2-bedroom apartment';
        list.push({
          id: `s${id++}`,
          type,
          price,
          advanceMonths: pick([6, 6, 12, 12, 24]),
          agreementMonths: pick([6, 12, 12, 24]),
          size: pick(['small', 'medium', 'medium', 'large']),
          roomsAvailable: 1 + Math.floor(rand() * 3),
          water: pick(selfContained ? ['inside', 'inside', 'compound'] : ['compound', 'compound', 'inside', 'none']),
          meter: pick(['own', 'shared']),
          washroom: selfContained ? 'ensuite' : pick(['shared', 'shared', 'ensuite']),
          kitchen: selfContained ? pick(['private', 'private', 'shared']) : pick(['shared', 'none', 'private']),
          landlordOnSite: rand() > 0.5,
          road: pick(['tarred', 'tarred', 'untarred']),
          region: region.name,
          area,
          lat: lat + (rand() - 0.5) * 0.02,
          lng: lng + (rand() - 0.5) * 0.02,
          gps: `${region.gps}${'ABCEKMNST'[Math.floor(rand() * 9)]}-${100 + Math.floor(rand() * 900)}-${1000 + Math.floor(rand() * 9000)}`,
          photos: [
            { kind: 'room', label: 'Room' },
            { kind: 'kitchen', label: 'Kitchen' },
            { kind: 'washroom', label: 'Washroom' },
            { kind: 'compound', label: 'Compound' },
          ],
          agreement: { sample: true },
          phone: '',
          sample: true,
          createdAt: 0,
        });
      }
    }
  }
  return list;
}

// Made-up landlord names for sample rooms (used by the prototype call screen).
const FIRST = ['Akosua', 'Kwame', 'Abena', 'Yaw', 'Efua', 'Kofi', 'Ama', 'Kojo', 'Adwoa', 'Fiifi', 'Esi', 'Issah', 'Mawuli', 'Selasi'];
const LAST = ['Mensah', 'Owusu', 'Boateng', 'Asante', 'Addo', 'Quaye', 'Tetteh', 'Agyeman', 'Abdulai', 'Dzidzor', 'Nkansah'];
export function sampleLandlord(id) {
  const n = Number(String(id).replace(/\D/g, '')) || 0;
  return `${FIRST[n % FIRST.length]} ${LAST[(n * 7) % LAST.length]}`;
}
