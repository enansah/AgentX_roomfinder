// Every room detail from the AGENTX vision document, with the words shown to users.
// Used by the landlord portal, the filters and the room page, so they always match.

export const ROOM_SIZES = [
  { v: 'small', label: 'Small', hint: 'about 10 × 10 ft' },
  { v: 'medium', label: 'Medium', hint: 'about 12 × 12 ft' },
  { v: 'large', label: 'Large', hint: '14 × 14 ft or more' },
];

export const AGREEMENT_LENGTHS = [
  { v: 6, label: '6 months' },
  { v: 12, label: '1 year' },
  { v: 24, label: '2 years' },
];

export const ADVANCE_OPTIONS = [
  { v: 3, label: '3 months' },
  { v: 6, label: '6 months' },
  { v: 12, label: '1 year' },
  { v: 24, label: '2 years' },
];

export const WATER = [
  { v: 'inside', label: 'Tap in the room' },
  { v: 'compound', label: 'Tap in the compound' },
  { v: 'none', label: 'No running water' },
];

export const METER = [
  { v: 'own', label: 'Own meter' },
  { v: 'shared', label: 'Shared meter' },
];

export const WASHROOM = [
  { v: 'ensuite', label: 'En suite' },
  { v: 'shared', label: 'Shared' },
];

export const KITCHEN = [
  { v: 'private', label: 'Private kitchen' },
  { v: 'shared', label: 'Shared kitchen' },
  { v: 'none', label: 'No kitchen' },
];

export const ROAD = [
  { v: 'tarred', label: 'Tarred road' },
  { v: 'untarred', label: 'Untarred road' },
];

export const PHOTO_SLOTS = [
  { v: 'room', label: 'Room', required: true },
  { v: 'kitchen', label: 'Kitchen' },
  { v: 'washroom', label: 'Washroom' },
  { v: 'compound', label: 'Compound' },
];

export const REPORT_REASONS = [
  'The price is different',
  'The photos are not of this room',
  'The location is wrong',
  'The room is already taken',
  'An agent asked me for money',
  'I think this is a scam',
  'Something else',
];

export const labelOf = (list, v) => list.find((o) => o.v === v)?.label ?? '—';

export function monthsLabel(m) {
  if (m % 12 === 0) return `${m / 12} year${m > 12 ? 's' : ''}`;
  return `${m} month${m === 1 ? '' : 's'}`;
}
