import { nearestOfKind } from './geo.js';

// Search filters. An empty value means "Any".
export const EMPTY_FILTERS = {
  region: '',
  area: '',
  type: '',
  budget: '', // highest rent the user can pay
  period: 'month', // is the budget per month or per year?
  size: '',
  agreement: '',
  water: '', // '' | 'inside' | 'any' (any running water)
  meter: '',
  washroom: '',
  kitchen: '', // '' | 'private' | 'any' (private or shared)
  landlord: '', // '' | 'yes' | 'no'
  near: '', // '' | 'hospital' | 'school' | 'station' | 'market' (within 3 km)
};

// How close a landmark has to be for the "near" filter.
export const NEAR_KM = 3;

export function matches(l, f) {
  if (f.region && l.region !== f.region) return false;
  if (f.area && l.area !== f.area) return false;
  if (f.type && l.type !== f.type) return false;
  if (f.budget) {
    const price = f.period === 'year' ? l.price * 12 : l.price;
    if (price > Number(f.budget)) return false;
  }
  if (f.size && l.size !== f.size) return false;
  if (f.agreement && l.agreementMonths !== Number(f.agreement)) return false;
  if (f.water === 'inside' && l.water !== 'inside') return false;
  if (f.water === 'any' && l.water === 'none') return false;
  if (f.meter && l.meter !== f.meter) return false;
  if (f.washroom && l.washroom !== f.washroom) return false;
  if (f.kitchen === 'private' && l.kitchen !== 'private') return false;
  if (f.kitchen === 'any' && l.kitchen === 'none') return false;
  if (f.landlord === 'yes' && !l.landlordOnSite) return false;
  if (f.landlord === 'no' && l.landlordOnSite) return false;
  if (f.near && !nearestOfKind(l, f.near, NEAR_KM)) return false;
  return true;
}

// How many filters (not counting region/area, which have their own buttons) are on.
export function countActive(f) {
  return ['type', 'budget', 'size', 'agreement', 'water', 'meter', 'washroom', 'kitchen', 'landlord', 'near'].filter((k) => f[k] !== '').length;
}
