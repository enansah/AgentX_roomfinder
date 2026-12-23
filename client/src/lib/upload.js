import { noteError } from './errorBuzz.js';
import { hashOf } from './photoCheck.js';
import { signedOut } from './api.js';

// Uploads a photo or agreement. Photos are shrunk to 1600px JPEGs first, which saves the landlord's mobile data.
const MAX_SIDE = 1600;

// draw the photo smaller on a canvas and get a JPEG back, with its fingerprint (see photoCheck.js)
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw (noteError("That photo type isn't supported. Try a JPG or PNG."), new Error("That photo type isn't supported. Try a JPG or PNG."));
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  let hash = '';
  try {
    hash = hashOf(canvas);
  } catch {
    hash = '';
  }
  return { blob: await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.82)), hash };
}

// send one file; returns { id, url }. to: another address for it (the link for someone at the house)
export async function uploadFile(file, kind = 'photo', to = '/api/uploads?kind=' + kind) {
  const s = file.type === 'application/pdf' ? { blob: file, hash: '' } : await shrink(file);
  const fail = (msg) => (noteError(msg), new Error(msg));
  const url = to + (s.hash ? '&dh=' + s.hash : '');
  const res = await fetch(url, { method: 'POST', credentials: 'include', body: s.blob }).catch(() => null);
  if (!res) throw fail('The photo did not send. Check your internet and try again.');
  signedOut(res, url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(data.error || 'The upload failed. Try again.');
  return data;
}
