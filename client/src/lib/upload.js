import { noteError } from './errorBuzz.js';

// Uploads a photo or agreement. Photos are shrunk to 1600px JPEGs first, which saves the landlord's mobile data.
const MAX_SIDE = 1600;

// draw the photo smaller on a canvas and get a JPEG back
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw (noteError("That photo type isn't supported. Try a JPG or PNG."), new Error("That photo type isn't supported. Try a JPG or PNG."));
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.82));
}

// send one file; returns { id, url }
export async function uploadFile(file, kind = 'photo') {
  const body = file.type === 'application/pdf' ? file : await shrink(file);
  const fail = (msg) => (noteError(msg), new Error(msg));
  const res = await fetch('/api/uploads?kind=' + kind, { method: 'POST', credentials: 'include', body }).catch(() => null);
  if (!res) throw fail('The photo did not send. Check your internet and try again.');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(data.error || 'The upload failed. Try again.');
  return data;
}
