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
export function checkRoom(b) {
  const p = [];
  const lat = Number(b.lat), lng = Number(b.lng);
  // Ghana sits roughly between 4.5°N–11.2°N and 3.3°W–1.3°E
  if (!(lat > 4 && lat < 11.5 && lng > -3.5 && lng < 1.5)) p.push('Stand at the house and tap Use my current location');
  if (!REGIONS.includes(b.region)) p.push('Pick the region');
  if (!GPS_RE.test(String(b.gps || ''))) p.push('Enter the GPS address like GA-123-4567');
  if (!TYPES.includes(b.type)) p.push('Pick the room type');
  if (!ONE_OF.size.includes(b.size)) p.push('Pick the room size');
  const price = Number(b.price);
  if (!(Number.isInteger(price) && price > 0 && price < 1000000)) p.push('Enter the rent per month');
  if (![3, 6, 12, 24].includes(Number(b.adv))) p.push('Pick the advance');
  if (![6, 12, 24].includes(Number(b.agr))) p.push('Pick the agreement length');
  const rooms = Number(b.rooms);
  if (!(Number.isInteger(rooms) && rooms >= 1 && rooms <= 20)) p.push('Pick how many rooms like this');
  for (const k of ['water', 'meter', 'washroom', 'kitchen', 'onSite', 'road']) if (!ONE_OF[k].includes(b[k])) p.push('Answer every question on this page');
  if (!Array.isArray(b.photos?.room) || b.photos.room.length < 1) p.push('Add a photo of the room');
  if (!/^0\d{9}$/.test(String(b.phone || '').replace(/\s/g, ''))) p.push('Enter a 10-digit phone number starting with 0');

  return {
    problems: [...new Set(p)],
    room: { lat, lng, region: b.region, gps: b.gps, type: b.type, size: b.size, price, adv: Number(b.adv), agr: Number(b.agr), rooms,
      water: b.water, meter: b.meter, washroom: b.washroom, kitchen: b.kitchen, onSite: b.onSite === 'yes', road: b.road,
      phone: String(b.phone || '').replace(/\s/g, '') },
  };
}
