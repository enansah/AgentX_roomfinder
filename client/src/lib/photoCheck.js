// Photo checks on the phone, before upload: too dark, blurry, and a small fingerprint (dHash) so the staff can
// spot the same photo on another landlord's listing. A bit dark or blurry: a note, and it can be kept.
// Nearly black or so blurry the room can't be made out: blocked, it has to be retaken.

export const DARK_LUMA = 50; // average brightness 0–255; normal indoor phone photos are about 90–140, a dim room about 40
export const BLUR_VAR = 6; // sharpness (spread of edges) at 256px wide: even a plain wall is about 30, a shaken photo 2–5
// blocked: even the brightest tenth of the photo is nearly black (dim room photos are 60 or more), or no edges at all
export const TOO_DARK_TOP = 30;
export const TOO_BLURRY = 2;

export const PHOTO_WARN = {
  dark: { title: 'Photo needs a bit more light ...', tip: 'Turn on the lights or open a window, then retake it.' },
  blurry: { title: 'Photo looks a bit blurry ...', tip: 'Hold the phone still and tap the screen to focus, then retake it.' },
  tooDark: { title: 'Photo is too dark to use. Please retake with more light ...', tip: 'Turn on the lights or open a window.', block: true },
  tooBlurry: { title: 'Photo is too blurry to use. Please retake ...', tip: 'Hold the phone still and tap the screen to focus.', block: true },
};
// a photo that can't be used (it isn't added)
export const isBlocked = (warn) => !!PHOTO_WARN[warn]?.block;

// grey pixels (0–255) of an image drawn w×h
function greys(src, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return out;
}

// average brightness of the grey pixels
export const brightness = (px) => px.reduce((a, v) => a + v, 0) / px.length;

// the brightness that only the brightest tenth of the pixels reach
export function topBrightness(px) {
  const n = new Uint32Array(256);
  for (const v of px) n[Math.min(255, v | 0)]++;
  let seen = 0;
  for (let v = 255; v >= 0; v--) if ((seen += n[v]) >= px.length / 10) return v;
  return 0;
}

// sharpness: how much the edges stand out (variance of the Laplacian); low means blurry
export function sharpness(px, w, h) {
  let sum = 0;
  let sq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = px[i - w] + px[i + w] + px[i - 1] + px[i + 1] - 4 * px[i];
      sum += v;
      sq += v * v;
      n++;
    }
  const mean = sum / n;
  return sq / n - mean * mean;
}

// 64-bit difference hash as 16 hex characters: each bit says if a pixel is brighter than the one to its right (9×8 grey)
export function dHash(px9x8) {
  let hex = '';
  for (let row = 0; row < 8; row++) {
    let byte = 0;
    for (let col = 0; col < 8; col++) byte = (byte << 1) | (px9x8[row * 9 + col] > px9x8[row * 9 + col + 1] ? 1 : 0);
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

// the fingerprint of a drawn image (a canvas or image bitmap)
export const hashOf = (src) => dHash(greys(src, 9, 8));

// the verdict on grey pixels: 'tooDark' | 'tooBlurry' (blocked), 'dark' | 'blurry' (a note), or null
export function verdict(px, w, h) {
  if (topBrightness(px) < TOO_DARK_TOP) return 'tooDark';
  const sharp = sharpness(px, w, h);
  if (sharp < TOO_BLURRY) return 'tooBlurry';
  if (brightness(px) < DARK_LUMA) return 'dark';
  if (sharp < BLUR_VAR) return 'blurry';
  return null;
}

// check a picked photo: { warn: one of the verdicts }. A photo that can't be read is let through.
export async function checkPhoto(file) {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return { warn: null };
  const w = 256;
  const h = Math.max(8, Math.round((img.height / img.width) * w));
  return { warn: verdict(greys(img, w, h), w, h) };
}
