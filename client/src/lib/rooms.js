// Room words and colours shared by every room page (same as the prototype)
export const TYPE_COLOR = {
  'Single room': '#9e5317',
  'Chamber & hall': '#b8336a',
  'Self-contained': '#2a5f9e',
  '2-bedroom apartment': '#7a3596',
};
const METER = { own: 'Own meter', shared: 'Shared meter' };

// GH₵1,650
export const money = (n) => 'GH₵' + Number(n || 0).toLocaleString('en-GH');

// "Own meter · Shared washroom · Water inside"
export function roomFacts(r) {
  const water = r.water === 'inside' ? 'Water inside' : r.water === 'compound' ? 'Water in compound' : 'No running water';
  return [METER[r.meter] || 'Meter not set', r.washroom === 'ensuite' ? 'En suite' : 'Shared washroom', water].join(' · ');
}

// how many of the "rooms like this" are rented, and the labels that go with it
export function roomAvail(r) {
  const total = r.rooms_count || 1;
  const used = Math.min(total, r.rented || 0);
  const full = used >= total;
  return {
    full,
    showChip: full || (total > 1 && used > 0),
    chip: full ? 'Full' : `${total - used} of ${total} left`,
    badge: full ? `Full · ${used} of ${total} rented` : 'Live on the map' + (used ? ` · ${used} of ${total} rented` : ''),
  };
}
