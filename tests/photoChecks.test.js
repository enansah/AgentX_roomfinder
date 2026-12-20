// Photo checks: the duplicate photo rule (server) and the dark / blurry / fingerprint maths (phone)
import { describe, it, expect, vi } from 'vitest';

vi.mock('../server/src/db.js', () => ({ query: async () => ({ rows: [] }), pool: {} }));
const D = await import('../server/src/lib/photoDupes.js');
const P = await import('../client/src/lib/photoCheck.js');

// a photo on a listing; the same fingerprint unless told otherwise
const photo = (o) => ({ uploadId: 1, phash: 'f0f0f0f0f0f0f0f0', src: 'cld', userId: 10, landlordId: 10, hostelId: null, checked: false, at: 1000, ...o });

describe('duplicate photos', () => {
  it('counts the bits that differ', () => {
    expect(D.hamming('0000000000000000', '0000000000000000')).toBe(0);
    expect(D.hamming('0000000000000000', '000000000000000f')).toBe(4);
    expect(D.hamming('ffffffffffffffff', '0000000000000000')).toBe(64);
  });
  it("flags the same photo on another landlord's room", () => {
    expect(D.isDupe(photo({ uploadId: 1 }), photo({ uploadId: 2, userId: 20, landlordId: 20 }))).toBe(true);
  });
  it('flags a nearly identical photo, but not a different one', () => {
    expect(D.isDupe(photo({ uploadId: 1 }), photo({ uploadId: 2, userId: 20, landlordId: 20, phash: 'f0f0f0f0f0f0f03f' }))).toBe(true); // 4 bits
    expect(D.isDupe(photo({ uploadId: 1 }), photo({ uploadId: 2, userId: 20, landlordId: 20, phash: '0f0ff0f0f0f0f0f0' }))).toBe(false); // 16 bits
  });
  it("leaves one landlord's own rooms alone", () => {
    expect(D.isDupe(photo({ uploadId: 1 }), photo({ uploadId: 2 }))).toBe(false); // same uploader
    expect(D.isDupe(photo({ uploadId: 1, userId: 10 }), photo({ uploadId: 2, userId: 11, landlordId: 10 }))).toBe(false); // same landlord
  });
  it("leaves one hostel's own pictures alone (a manager and a porter)", () => {
    const a = photo({ uploadId: 1, userId: 30, landlordId: null, hostelId: 5 });
    expect(D.isDupe(a, photo({ uploadId: 2, userId: 31, landlordId: null, hostelId: 5 }))).toBe(false);
    expect(D.isDupe(a, photo({ uploadId: 2, userId: 31, landlordId: null, hostelId: 6 }))).toBe(true);
  });
  it('only compares fingerprints made the same way', () => {
    expect(D.isDupe(photo({ uploadId: 1 }), photo({ uploadId: 2, userId: 20, landlordId: 20, src: 'web' }))).toBe(false);
    expect(D.isDupe(photo({ uploadId: 1, phash: 'nope' }), photo({ uploadId: 2, userId: 20, landlordId: 20 }))).toBe(false);
  });
  it('reports each new pair once, newer photo first, and skips pairs already checked', () => {
    const old = photo({ uploadId: 1, checked: true, at: 1000 });
    const copy = photo({ uploadId: 2, userId: 20, landlordId: 20, at: 2000 });
    const pairs = D.newPairs([old, copy]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].a.uploadId).toBe(2);
    expect(pairs[0].b.uploadId).toBe(1);
    expect(D.newPairs([old, { ...copy, checked: true }])).toHaveLength(0);
  });
});

describe('dark, blurry and fingerprint maths', () => {
  it('a flat dark picture is dark and has no edges', () => {
    const px = new Float32Array(32 * 32).fill(30);
    expect(P.brightness(px)).toBeLessThan(P.DARK_LUMA);
    expect(P.sharpness(px, 32, 32)).toBe(0);
  });
  it('a sharp checkerboard is bright enough and sharp', () => {
    const px = new Float32Array(32 * 32).map((_, i) => (((i % 32) + Math.floor(i / 32)) % 2 ? 230 : 40));
    expect(P.brightness(px)).toBeGreaterThan(P.DARK_LUMA);
    expect(P.sharpness(px, 32, 32)).toBeGreaterThan(P.BLUR_VAR);
  });
  it('the fingerprint is 16 hex characters and the same for the same picture', () => {
    const px = new Float32Array(72).map((_, i) => (i * 37) % 255);
    expect(P.dHash(px)).toMatch(/^[0-9a-f]{16}$/);
    expect(P.dHash(px)).toBe(P.dHash(Float32Array.from(px)));
    expect(D.validHash(P.dHash(px))).toBe(true);
  });
});

describe('photos too dark or blurry to use', () => {
  const W = 32;
  it('blocks a nearly black photo, but only warns about a dim one with some light in it', () => {
    expect(P.verdict(new Float32Array(W * W).fill(12), W, W)).toBe('tooDark');
    // a dim room: mostly 30, with a brighter window (the brightest tenth is about 120)
    const dim = new Float32Array(W * W).map((_, i) => (i % W < 5 ? 120 : (i % 3) * 20 + 10));
    expect(P.verdict(dim, W, W)).toBe('dark');
  });
  it('blocks a photo with no edges at all, but only warns about a soft one', () => {
    const flat = new Float32Array(W * W).fill(140);
    expect(P.verdict(flat, W, W)).toBe('tooBlurry');
    const soft = new Float32Array(W * W).map((_, i) => 140 + ((i % W) % 2 ? 0.6 : -0.6));
    expect(P.verdict(soft, W, W)).toBe('blurry');
  });
  it('lets a clear photo through and marks only the two blocking kinds as blocked', () => {
    const clear = new Float32Array(W * W).map((_, i) => (((i % W) + Math.floor(i / W)) % 2 ? 220 : 60));
    expect(P.verdict(clear, W, W)).toBe(null);
    expect(['dark', 'blurry', 'tooDark', 'tooBlurry', null].map(P.isBlocked)).toEqual([false, false, true, true, false]);
  });
});
