// Room pins must be in Ghana: real towns on both sides of each border, and what the room form accepts
import { describe, it, expect } from 'vitest';
import { inGhana } from '../server/src/lib/ghana.js';
import { checkRoom } from '../server/src/lib/roomRules.js';

const IN = { Accra: [5.56, -0.2], Aflao: [6.118, 1.192], Elubo: [5.283, -2.772], Paga: [10.9925, -1.1137], Bawku: [11.0596, -0.2417], Hamile: [10.997, -2.744], Keta: [5.918, 0.988], Axim: [4.87, -2.24], Tema: [5.63, 0.01], Dormaa: [7.28, -2.88] };
const OUT = { London: [51.5, -0.12], Lome: [6.1319, 1.2228], Kpalime: [6.9, 0.63], Abidjan: [5.35, -4], Po: [11.17, -1.145], Bittou: [11.257, -0.307], nowhere: [0, 0] };

describe('is it in Ghana?', () => {
  it.each(Object.entries(IN))('%s is', (_n, p) => expect(inGhana(...p)).toBe(true));
  it.each(Object.entries(OUT))('%s is not', (_n, p) => expect(inGhana(...p)).toBe(false));
  it('anything that is not two numbers is not', () => {
    for (const p of [[null, null], ['5.6', '-0.18'], [NaN, 1], [undefined, undefined]]) expect(inGhana(...p)).toBe(false);
  });
});

describe('the room form', () => {
  const room = { region: 'Greater Accra', gps: 'GA-123-4567', lat: 5.6, lng: -0.18, type: 'Single room', size: 'small', price: 400, adv: 6, agr: 12, rooms: 1, water: 'inside', meter: 'own', washroom: 'shared', kitchen: 'none', onSite: 'no', road: 'tarred', phone: '0244556677', photos: { room: ['1'] } };
  const bad = (x, later) => checkRoom({ ...room, ...x }, later).problems;
  it('takes a pin in Ghana, not one abroad or missing', () => {
    expect(bad({})).toEqual([]);
    expect(bad({ lat: 6.1319, lng: 1.2228 })[0]).toMatch(/not in Ghana/);
    expect(bad({ lat: null, lng: null })[0]).toMatch(/Stand at the house/);
  });
  it('takes the months typed under Other, within the limits', () => {
    for (const x of [{ adv: 9 }, { adv: 1, agr: 1 }, { adv: 12, agr: 60 }, { adv: 12, agr: 12 }]) expect(bad(x)).toEqual([]);
    for (const adv of [0, 1.5, -3, '', null, 'x']) expect(bad({ adv, agr: 60 })).toEqual(['Pick the advance']);
    for (const adv of [13, 24]) expect(bad({ adv, agr: 60 })).toEqual(["The advance can't be more than 1 year"]);
    for (const agr of [0, 61, 6.5, '', undefined]) expect(bad({ adv: 1, agr })).toEqual(['Pick the agreement length']);
  });
  it('does not take an advance longer than the agreement', () => {
    expect(bad({ adv: 12, agr: 6 })).toEqual(["The advance can't be longer than the agreement"]);
  });
  it("takes a landlord's number from abroad", () => {
    expect(bad({ phone: '+44 7700 9001 23' })).toEqual([]);
    expect(bad({ phone: '12' })).toHaveLength(1);
  });
  it('lets the person at the house add the location and photos later', () => {
    const x = { lat: null, lng: null, gps: '', photos: { room: [] } };
    expect(bad(x, { place: true, photos: true })).toEqual([]);
    expect(bad(x, { place: true })).toEqual(['Add a photo of the room']);
    expect(bad({ ...x, gps: 'nonsense' }, { place: true, photos: true })).toHaveLength(1);
  });
});
