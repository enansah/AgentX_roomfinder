import { inGhana } from './ghana.js';
import { cleanAnyPhone } from './phone.js';

// The choices the Add room form offers. The server checks every room against these.
export const REGIONS = [
  'Ahafo', 'Ashanti', 'Bono', 'Bono East', 'Central', 'Eastern', 'Greater Accra', 'North East',
  'Northern', 'Oti', 'Savannah', 'Upper East', 'Upper West', 'Volta', 'Western', 'Western North',
];
export const TYPES = ['Single room', 'Chamber & hall', 'Self-contained', '2-bedroom apartment'];
const ONE_OF = {
  size: ['small', 'medium', 'large'],
  water: ['inside', 'compound', 'none'],
  meter: ['own', 'shared'],
  washroom: ['ensuite', 'shared'],
  kitchen: ['private', 'shared', 'none'],
  onSite: ['yes', 'no'],
  road: ['tarred', 'untarred'],
};
export const GPS_RE = /^[A-Z]{2}-\d{3,4}-\d{4}$/;

// check a room sent by the form; returns the problems (same wording as the form) and the clean values
// someone else at the house adds the location (place: true) and maybe the photos (photos: true): those can be empty
export function checkRoom(b, later = {}) {
  const p = [];
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!later.place) {
    if (b.lat == null || b.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) p.push('Stand at the house and tap Use my current location');
    else if (!inGhana(lat, lng)) p.push('The pin is not in Ghana. Set the location again at the house');
  }
  if (!REGIONS.includes(b.region)) p.push('Pick the region');
  if (!(later.place && !b.gps) && !GPS_RE.test(String(b.gps || ''))) p.push('Enter the GPS address like GA-123-4567');
  if (!TYPES.includes(b.type)) p.push('Pick the room type');
  if (!ONE_OF.size.includes(b.size)) p.push('Pick the room size');
  const price = Number(b.price);
  if (!(Number.isInteger(price) && price > 0 && price < 1000000)) p.push('Enter the rent per month');
  // whole months, from the list or typed under Other
  const adv = Number(b.adv), agr = Number(b.agr);
  const advOk = Number.isInteger(adv) && adv >= 1 && adv <= 12; // 1 year at most
  const agrOk = Number.isInteger(agr) && agr >= 1 && agr <= 60;
  if (!advOk) p.push(adv > 12 ? "The advance can't be more than 1 year" : 'Pick the advance');
  if (!agrOk) p.push('Pick the agreement length');
  if (advOk && agrOk && adv > agr) p.push("The advance can't be longer than the agreement");
  const rooms = Number(b.rooms);
  if (!(Number.isInteger(rooms) && rooms >= 1 && rooms <= 20)) p.push('Pick how many rooms like this');
  for (const k of ['water', 'meter', 'washroom', 'kitchen', 'onSite', 'road']) if (!ONE_OF[k].includes(b[k])) p.push('Answer every question on this page');
  if (!Array.isArray(b.photos?.room) || (!later.photos && b.photos.room.length < 1)) p.push('Add a photo of the room');
  const phone = cleanAnyPhone(b.phone); // a landlord abroad gives their number there
  if (!phone) p.push('Enter your phone number');

  return {
    problems: [...new Set(p)],
    room: { lat, lng, region: b.region, gps: b.gps, type: b.type, size: b.size, price, adv, agr, rooms,
      water: b.water, meter: b.meter, washroom: b.washroom, kitchen: b.kitchen, onSite: b.onSite === 'yes', road: b.road,
      phone },
  };
}
